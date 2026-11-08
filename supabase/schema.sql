-- Run once in Supabase SQL Editor. Never run from the public browser.
create table if not exists public.scrollmind_batches (
  batch_no integer primary key check (batch_no between 1 and 999),
  status text not null check (status in ('generating', 'ready')),
  articles jsonb,
  lease_id uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint valid_ready_articles check (status <> 'ready' or (jsonb_typeof(articles) = 'array' and jsonb_array_length(articles) = 30))
);

-- Migration for installations created before the shared initial article set.
alter table public.scrollmind_batches drop constraint if exists scrollmind_batches_batch_no_check;
alter table public.scrollmind_batches
  add constraint scrollmind_batches_batch_no_check check (batch_no between 1 and 999);

create table if not exists public.scrollmind_read_progress (
  batch_no integer not null references public.scrollmind_batches(batch_no) on delete cascade,
  article_id text not null check (char_length(article_id) between 1 and 80),
  completed_at timestamptz not null default now(),
  primary key (batch_no, article_id)
);

alter table public.scrollmind_batches enable row level security;
revoke all on public.scrollmind_batches from anon, authenticated;
grant all on public.scrollmind_batches to service_role;

alter table public.scrollmind_read_progress enable row level security;
revoke all on public.scrollmind_read_progress from anon, authenticated;
grant all on public.scrollmind_read_progress to service_role;

-- Atomic lock: concurrent requests never generate the same batch twice.
create or replace function public.scrollmind_claim_batch(target_no integer)
returns table(action text, lease_id uuid)
language plpgsql security definer set search_path = public
as $$
declare current_row public.scrollmind_batches%rowtype;
begin
  if target_no < 2 or target_no > 999 then raise exception 'Batch out of bounds'; end if;
  perform pg_advisory_xact_lock(203601106);
  select * into current_row from public.scrollmind_batches where batch_no = target_no;

  if found then
    if current_row.status = 'ready' then
      return query select 'ready'::text, current_row.lease_id;
      return;
    end if;
    if current_row.updated_at > now() - interval '8 minutes' then
      return query select 'working'::text, current_row.lease_id;
      return;
    end if;
  end if;

  -- Cap API spending. Default: at most two NEW batches in any rolling 24 hours.
  if (select count(*) from public.scrollmind_batches
      where batch_no > 1 and created_at > now() - interval '24 hours') >= 2 and current_row.batch_no is null then
    return query select 'daily_limit'::text, null::uuid;
    return;
  end if;

  if current_row.batch_no is null then
    insert into public.scrollmind_batches(batch_no, status, articles)
    values (target_no, 'generating', null)
    returning * into current_row;
  else
    update public.scrollmind_batches
       set updated_at = now(), lease_id = gen_random_uuid(), status = 'generating', articles = null
     where batch_no = target_no returning * into current_row;
  end if;
  return query select 'claimed'::text, current_row.lease_id;
end;
$$;

create or replace function public.scrollmind_publish_batch(
  target_no integer, target_lease uuid, new_articles jsonb
)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare saved_no integer;
begin
  if jsonb_typeof(new_articles) <> 'array' or jsonb_array_length(new_articles) <> 30 then
    raise exception 'Exactly 30 articles required';
  end if;
  update public.scrollmind_batches
     set status = 'ready', articles = new_articles, updated_at = now()
   where batch_no = target_no and lease_id = target_lease and status = 'generating'
   returning batch_no into saved_no;
  return saved_no is not null;
end;
$$;

revoke all on function public.scrollmind_claim_batch(integer) from public, anon, authenticated;
revoke all on function public.scrollmind_publish_batch(integer,uuid,jsonb) from public, anon, authenticated;
grant execute on function public.scrollmind_claim_batch(integer) to service_role;
grant execute on function public.scrollmind_publish_batch(integer,uuid,jsonb) to service_role;
