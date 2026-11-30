-- Apply manually AFTER schema.sql. This migration does not change shared articles.
begin;

create table if not exists public.journal_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  journal_date date not null,
  title text not null default '' check (char_length(title) <= 120),
  mood smallint check (mood between 1 and 5),
  original_text text not null default '' check (char_length(original_text) <= 3000),
  corrected_text text,
  natural_text text,
  ai_feedback jsonb,
  word_count integer not null default 0,
  correction_count integer not null default 0,
  review_status text not null default 'draft' check (review_status in ('draft', 'reviewed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default clock_timestamp(),
  unique (user_id, journal_date)
);
alter table public.journal_entries enable row level security;
drop policy if exists journal_owner on public.journal_entries;
create policy journal_owner on public.journal_entries for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.journal_entries from anon, authenticated;
-- Writes use narrowly scoped RPCs with optimistic concurrency and auth.uid().
grant select on public.journal_entries to authenticated;
grant all on public.journal_entries to service_role;

create or replace function public.journal_derive_fields() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.word_count := (select count(*) from regexp_matches(new.original_text, '[A-Za-z]+([''’][A-Za-z]+)*', 'g'));
  if tg_op = 'INSERT' or new.original_text is distinct from old.original_text then
    new.title := ''; new.corrected_text := null; new.natural_text := null;
    new.ai_feedback := null; new.correction_count := 0; new.review_status := 'draft';
  end if;
  new.updated_at := clock_timestamp();
  return new;
end; $$;
drop trigger if exists journal_derive_fields on public.journal_entries;
create trigger journal_derive_fields before insert or update on public.journal_entries
for each row execute function public.journal_derive_fields();

create or replace function public.journal_save(target_date date, new_text text, new_mood smallint, expected_updated_at timestamptz)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare entry public.journal_entries%rowtype; owner uuid := auth.uid();
begin
  if owner is null then raise exception 'Authentication required'; end if;
  if new_text is null or char_length(new_text) > 3000 or new_mood not between 1 and 5 then
    raise exception 'Invalid journal';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(owner::text || target_date::text, 0));
  select * into entry from public.journal_entries where user_id = owner and journal_date = target_date for update;
  if found then
    if expected_updated_at is distinct from entry.updated_at then return null; end if;
    if entry.original_text = new_text and entry.mood is not distinct from new_mood then return to_jsonb(entry); end if;
    update public.journal_entries set original_text = new_text, mood = new_mood
      where id = entry.id and user_id = owner returning * into entry;
  else
    if expected_updated_at is not null then return null; end if;
    insert into public.journal_entries(user_id, journal_date, original_text, mood)
      values (owner, target_date, new_text, new_mood) returning * into entry;
  end if;
  return to_jsonb(entry);
end; $$;

create or replace function public.journal_delete(target_date date, expected_updated_at timestamptz)
returns boolean language plpgsql security definer set search_path = '' as $$
declare deleted uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  delete from public.journal_entries where user_id = auth.uid() and journal_date = target_date
    and updated_at = expected_updated_at returning id into deleted;
  return deleted is not null;
end; $$;

create or replace function public.journal_history(search_text text, page_number integer, calendar_month date)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'entries', (select coalesce(jsonb_agg(to_jsonb(e) order by e.journal_date desc), '[]'::jsonb) from (
      select id, journal_date, title, mood, word_count, correction_count, review_status, updated_at
      from public.journal_entries where user_id = auth.uid()
      and (strpos(lower(title), lower(search_text)) > 0 or strpos(journal_date::text, search_text) > 0)
      order by journal_date desc limit 30 offset greatest(page_number, 0) * 30
    ) e),
    'matching_count', (select count(*) from public.journal_entries where user_id = auth.uid()
      and (strpos(lower(title), lower(search_text)) > 0 or strpos(journal_date::text, search_text) > 0)),
    'calendar_dates', (select coalesce(jsonb_agg(journal_date order by journal_date), '[]'::jsonb)
      from public.journal_entries where user_id = auth.uid() and journal_date >= calendar_month
      and journal_date < calendar_month + interval '1 month' and original_text ~ '[^[:space:]]'),
    'stats', (select jsonb_build_object('journals', count(*), 'words', coalesce(sum(word_count), 0),
      'corrections', coalesce(sum(correction_count), 0), 'active_days', count(distinct journal_date))
      from public.journal_entries where user_id = auth.uid() and original_text ~ '[^[:space:]]')
  );
$$;

-- Attempts survive journal deletion, so deleting/recreating cannot reset the quota.
create table if not exists public.journal_review_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_id uuid references public.journal_entries(id) on delete set null,
  created_at timestamptz not null default clock_timestamp(),
  released_at timestamptz
);
create index if not exists journal_review_attempts_user_time on public.journal_review_attempts(user_id, created_at);
alter table public.journal_review_attempts enable row level security;
revoke all on public.journal_review_attempts from anon, authenticated;
grant all on public.journal_review_attempts to service_role;

create or replace function public.journal_claim_review(owner_id uuid, target_id uuid, expected_updated_at timestamptz, review_limit integer)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare attempt uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(owner_id::text, 1));
  perform 1 from public.journal_entries where id = target_id and user_id = owner_id and updated_at = expected_updated_at for update;
  if not found then return jsonb_build_object('action', 'changed'); end if;
  if exists (select 1 from public.journal_review_attempts where entry_id = target_id and user_id = owner_id
    and released_at is null and created_at > clock_timestamp() - interval '2 minutes') then
    return jsonb_build_object('action', 'busy');
  end if;
  -- Rolling 24h is deliberately stricter than a calendar reset: timezone changes cannot buy extra reviews.
  if (select count(*) from public.journal_review_attempts where user_id = owner_id
    and created_at > clock_timestamp() - interval '24 hours') >= greatest(1, least(review_limit, 100)) then
    return jsonb_build_object('action', 'limit');
  end if;
  insert into public.journal_review_attempts(user_id, entry_id) values (owner_id, target_id) returning id into attempt;
  return jsonb_build_object('action', 'claimed', 'attempt_id', attempt);
end; $$;

create or replace function public.journal_finish_review(owner_id uuid, target_id uuid, attempt_id uuid, expected_updated_at timestamptz, feedback jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare entry public.journal_entries%rowtype;
begin
  if not exists (select 1 from public.journal_review_attempts where id = attempt_id and user_id = owner_id
    and entry_id = target_id and released_at is null and created_at > clock_timestamp() - interval '2 minutes') then return null; end if;
  update public.journal_entries set title = feedback->>'journal_title', corrected_text = feedback->>'corrected_text',
    natural_text = feedback->>'natural_text', ai_feedback = feedback,
    correction_count = jsonb_array_length(feedback->'grammar_corrections'), review_status = 'reviewed'
    where id = target_id and user_id = owner_id and updated_at = expected_updated_at returning * into entry;
  if not found then return null; end if;
  return to_jsonb(entry);
end; $$;

create or replace function public.journal_release_review(owner_id uuid, attempt_id uuid)
returns void language sql security definer set search_path = '' as $$
  update public.journal_review_attempts set released_at = clock_timestamp() where id = attempt_id and user_id = owner_id;
$$;

revoke all on function public.journal_save(date,text,smallint,timestamptz) from public, anon;
revoke all on function public.journal_delete(date,timestamptz) from public, anon;
revoke all on function public.journal_history(text,integer,date) from public, anon;
grant execute on function public.journal_save(date,text,smallint,timestamptz) to authenticated;
grant execute on function public.journal_delete(date,timestamptz) to authenticated;
grant execute on function public.journal_history(text,integer,date) to authenticated;
revoke all on function public.journal_claim_review(uuid,uuid,timestamptz,integer) from public, anon, authenticated;
revoke all on function public.journal_finish_review(uuid,uuid,uuid,timestamptz,jsonb) from public, anon, authenticated;
revoke all on function public.journal_release_review(uuid,uuid) from public, anon, authenticated;
grant execute on function public.journal_claim_review(uuid,uuid,timestamptz,integer) to service_role;
grant execute on function public.journal_finish_review(uuid,uuid,uuid,timestamptz,jsonb) to service_role;
grant execute on function public.journal_release_review(uuid,uuid) to service_role;
commit;
