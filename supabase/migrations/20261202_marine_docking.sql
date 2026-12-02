-- Separate private Marine centre. Apply only after review; does not change reader/journal tables.
begin;
create table if not exists public.docking_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('learner','editor')), created_at timestamptz not null default now()
);
alter table public.docking_members enable row level security;
revoke all on public.docking_members from anon, authenticated;
grant select on public.docking_members to authenticated;
grant all on public.docking_members to service_role;
drop policy if exists docking_member_self on public.docking_members;
create policy docking_member_self on public.docking_members for select to authenticated using (user_id = (select auth.uid()));
create or replace function public.docking_is_member() returns boolean language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.docking_members where user_id = auth.uid()); $$;
create or replace function public.docking_is_editor() returns boolean language sql stable security definer set search_path = '' as $$
 select exists(select 1 from public.docking_members where user_id = auth.uid() and role = 'editor'); $$;
revoke all on function public.docking_is_member() from public, anon;
revoke all on function public.docking_is_editor() from public, anon;
grant execute on function public.docking_is_member(), public.docking_is_editor() to authenticated, service_role;

create table if not exists public.docking_content (
  id text primary key check (id ~ '^[a-z0-9][a-z0-9_-]{0,99}$'),
  kind text not null check (kind in ('module','article','source','term','reference','case')),
  module_id text, title text not null check (length(title) between 1 and 200), position integer not null default 0,
  data jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now()
);
create index if not exists docking_content_kind_module on public.docking_content(kind,module_id);
create table if not exists public.docking_assets (
  id text primary key, source_id text not null references public.docking_content(id),
  module_id text, title text not null, title_cn text not null default '', category text not null,
  description_en text not null default '', description_cn text not null default '',
  filename text not null, pages integer[] not null default '{}', figure_number text, original_caption text,
  object_key text not null unique, mime text not null, width integer, height integer,
  original_id text, verification text not null default 'needs_verification', metadata jsonb not null default '{}'::jsonb
);
create table if not exists public.docking_versions (
  id text primary key, article_id text not null references public.docking_content(id), parent_id text references public.docking_versions(id),
  status text not null check (status in ('draft','needs_verification','reviewed','published','archived')),
  data jsonb not null, created_at timestamptz not null default now()
);
create index if not exists docking_versions_article on public.docking_versions(article_id,created_at desc);
create or replace function public.docking_version_guard() returns trigger language plpgsql set search_path = '' as $$
begin
 if tg_op = 'UPDATE' then
  if new.data is distinct from old.data or new.article_id is distinct from old.article_id or new.parent_id is distinct from old.parent_id or new.id is distinct from old.id or new.created_at is distinct from old.created_at then
   raise exception 'Content versions are immutable; create a new version';
  end if;
  if new.status <> old.status and not (
   (old.status = 'draft' and new.status in ('needs_verification','archived')) or
   (old.status = 'needs_verification' and new.status in ('reviewed','archived')) or
   (old.status = 'reviewed' and new.status in ('published','needs_verification','archived')) or
   (old.status = 'published' and new.status = 'archived') or (old.status = 'archived' and new.status = 'needs_verification')
  ) then raise exception 'Invalid content review transition'; end if;
 end if;
 return new;
end; $$;
drop trigger if exists docking_version_guard on public.docking_versions;
create trigger docking_version_guard before update on public.docking_versions for each row execute function public.docking_version_guard();

create table if not exists public.docking_records (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('progress','bookmark','vocabulary','preferences','recent_image')),
  key text not null, data jsonb not null, updated_at timestamptz not null default now(), primary key(user_id,kind,key)
);
create table if not exists public.docking_attempts (
  id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
  article_id text not null references public.docking_content(id), version_id text not null references public.docking_versions(id),
  score integer not null check (score between 0 and 100), passed boolean not null, critical_error boolean not null,
  results jsonb not null, created_at timestamptz not null default now()
);
create table if not exists public.docking_tutor_messages (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 question text not null, context jsonb not null, answer jsonb not null, created_at timestamptz not null default now()
);
create table if not exists public.docking_jobs (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check (kind in ('ingest','generate')),
 status text not null check (status in ('awaiting_upload','queued','running','complete','failed','needs_review')),
 payload jsonb not null, result jsonb, error text, attempts integer not null default 0, lease_id uuid, lease_until timestamptz,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.docking_settings (
 id boolean primary key default true check (id), tutor_daily_limit integer not null default 10 check (tutor_daily_limit between 1 and 100),
 generation_daily_limit integer not null default 3 check (generation_daily_limit between 1 and 100)
);
insert into public.docking_settings(id) values (true) on conflict do nothing;
create table if not exists public.docking_usage (
 id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
 kind text not null check (kind in ('tutor','generation')), created_at timestamptz not null default now()
);
create index if not exists docking_usage_user_time on public.docking_usage(user_id,kind,created_at);

do $$ declare relation text; begin
 foreach relation in array array['docking_content','docking_assets','docking_versions','docking_records','docking_attempts','docking_tutor_messages','docking_jobs','docking_settings','docking_usage'] loop
  execute format('alter table public.%I enable row level security',relation);
  execute format('revoke all on public.%I from anon,authenticated',relation);
  execute format('grant all on public.%I to service_role',relation);
 end loop;
end; $$;
grant select on public.docking_content,public.docking_assets,public.docking_versions,public.docking_settings to authenticated;
grant insert,update on public.docking_content,public.docking_assets,public.docking_versions to authenticated;
drop policy if exists docking_content_read on public.docking_content;
drop policy if exists docking_content_edit on public.docking_content;
drop policy if exists docking_assets_read on public.docking_assets;
drop policy if exists docking_assets_edit on public.docking_assets;
drop policy if exists docking_versions_read on public.docking_versions;
drop policy if exists docking_versions_edit on public.docking_versions;
drop policy if exists docking_settings_read on public.docking_settings;
drop policy if exists docking_records_owner on public.docking_records;
drop policy if exists docking_usage_owner on public.docking_usage;
drop policy if exists docking_attempts_owner on public.docking_attempts;
drop policy if exists docking_tutor_owner on public.docking_tutor_messages;
drop policy if exists docking_jobs_editor on public.docking_jobs;
create policy docking_content_read on public.docking_content for select to authenticated using (public.docking_is_member());
create policy docking_content_edit on public.docking_content for all to authenticated using (public.docking_is_editor()) with check (public.docking_is_editor());
create policy docking_assets_read on public.docking_assets for select to authenticated using (public.docking_is_member());
create policy docking_assets_edit on public.docking_assets for all to authenticated using (public.docking_is_editor()) with check (public.docking_is_editor());
create policy docking_versions_read on public.docking_versions for select to authenticated using (public.docking_is_editor());
create policy docking_versions_edit on public.docking_versions for all to authenticated using (public.docking_is_editor()) with check (public.docking_is_editor());
create policy docking_settings_read on public.docking_settings for select to authenticated using (public.docking_is_member());
grant select on public.docking_records,public.docking_usage to authenticated;
create policy docking_records_owner on public.docking_records for all to authenticated using (public.docking_is_member() and user_id = (select auth.uid())) with check (public.docking_is_member() and user_id = (select auth.uid()));
create policy docking_usage_owner on public.docking_usage for select to authenticated using (public.docking_is_member() and user_id = (select auth.uid()));
grant select on public.docking_attempts to authenticated;
grant select,insert on public.docking_tutor_messages to authenticated;
create policy docking_attempts_owner on public.docking_attempts for select to authenticated using (public.docking_is_member() and user_id = (select auth.uid()));
create policy docking_tutor_owner on public.docking_tutor_messages for all to authenticated using (public.docking_is_member() and user_id = (select auth.uid())) with check (public.docking_is_member() and user_id = (select auth.uid()));

-- The definer view is intentionally narrow: membership + published rows only,
-- with answer keys and explanations removed inside PostgreSQL, including REST access.
create or replace view public.docking_readings with (security_barrier=true) as
 select v.id,v.article_id,v.parent_id,v.status,v.created_at,
 jsonb_set(v.data,'{quizzes}',coalesce((select jsonb_agg(q - array['answer','accepted_answers','explanation_en','explanation_cn','incorrect_explanations'])
 from jsonb_array_elements(coalesce(v.data->'quizzes','[]'::jsonb)) as q),'[]'::jsonb)) as data
 from public.docking_versions v
 where v.status='published' and public.docking_is_member();
revoke all on public.docking_readings from public,anon,authenticated;
grant select on public.docking_readings to authenticated;
grant select,insert on public.docking_jobs to authenticated;
grant update(status) on public.docking_jobs to authenticated;
create policy docking_jobs_editor on public.docking_jobs for all to authenticated using (public.docking_is_editor()) with check (public.docking_is_editor() and user_id = (select auth.uid()));

create or replace function public.docking_save_record(record_kind text, record_key text, record_data jsonb, remove_record boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare old_data jsonb; final_data jsonb; row_data public.docking_records%rowtype; owner uuid := auth.uid();
begin
 if owner is null or not public.docking_is_member() then raise exception 'Docking membership required'; end if;
 if record_kind not in ('progress','bookmark','vocabulary','preferences','recent_image') or record_key !~ '^[a-z0-9][a-z0-9_-]{0,99}$' or jsonb_typeof(record_data) <> 'object' then raise exception 'Invalid record'; end if;
 perform pg_advisory_xact_lock(hashtextextended(owner::text || record_kind || record_key,0));
 if remove_record then delete from public.docking_records where user_id=owner and kind=record_kind and key=record_key; return null; end if;
 select data into old_data from public.docking_records where user_id=owner and kind=record_kind and key=record_key;
 final_data := coalesce(old_data,'{}'::jsonb) || record_data;
 if record_kind='progress' then
  if (record_data->>'position')::numeric not between 0 and 1 or coalesce((record_data->>'seconds_delta')::integer,0) not between 0 and 120 then raise exception 'Invalid reading progress'; end if;
  final_data := (final_data - 'seconds_delta') || jsonb_build_object('seconds',coalesce((old_data->>'seconds')::integer,0)+coalesce((record_data->>'seconds_delta')::integer,0),
   'completed',coalesce((old_data->>'completed')::boolean,false) or (coalesce((record_data->>'completed')::boolean,false) and (record_data->>'position')::numeric >= 0.98));
 end if;
 insert into public.docking_records(user_id,kind,key,data) values(owner,record_kind,record_key,final_data)
 on conflict(user_id,kind,key) do update set data=excluded.data,updated_at=clock_timestamp() returning * into row_data;
 return to_jsonb(row_data);
end; $$;
revoke all on function public.docking_save_record(text,text,jsonb,boolean) from public,anon;
grant execute on function public.docking_save_record(text,text,jsonb,boolean) to authenticated;

create or replace function public.docking_reserve_usage(owner_id uuid,usage_kind text) returns boolean
language plpgsql security definer set search_path='' as $$
declare ceiling integer;
begin
 if usage_kind not in ('tutor','generation') or not exists(select 1 from public.docking_members where user_id=owner_id) then return false; end if;
 perform pg_advisory_xact_lock(hashtextextended(owner_id::text || usage_kind,2));
 select case when usage_kind='tutor' then tutor_daily_limit else generation_daily_limit end into ceiling from public.docking_settings where id;
 if (select count(*) from public.docking_usage where user_id=owner_id and kind=usage_kind and created_at>now()-interval '24 hours') >= ceiling then return false; end if;
 insert into public.docking_usage(user_id,kind) values(owner_id,usage_kind); return true;
end; $$;
revoke all on function public.docking_reserve_usage(uuid,text) from public,anon,authenticated;
grant execute on function public.docking_reserve_usage(uuid,text) to service_role;
create or replace function public.docking_claim_ai(usage_kind text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.docking_is_member() or usage_kind <> 'tutor' then return false; end if;
 return public.docking_reserve_usage(auth.uid(),usage_kind);
end; $$;
revoke all on function public.docking_claim_ai(text) from public,anon;
grant execute on function public.docking_claim_ai(text) to authenticated;

create or replace function public.docking_worker_claim() returns jsonb language plpgsql security definer set search_path='' as $$
declare job public.docking_jobs%rowtype;
begin
 select * into job from public.docking_jobs where (status='queued' or (status='running' and lease_until<now())) and attempts<3 order by created_at for update skip locked limit 1;
 if not found then return null; end if;
 if job.kind='generate' and not public.docking_reserve_usage(job.user_id,'generation') then return null; end if;
 update public.docking_jobs set status='running',attempts=attempts+1,lease_id=gen_random_uuid(),lease_until=now()+interval '10 minutes',updated_at=clock_timestamp() where id=job.id returning * into job;
 return to_jsonb(job);
end; $$;
create or replace function public.docking_worker_finish(job_id uuid,worker_lease uuid,new_status text,job_result jsonb,error_message text default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare changed uuid;
begin
 if new_status not in ('complete','needs_review','failed') then raise exception 'Invalid worker result'; end if;
 update public.docking_jobs set status=new_status,result=job_result,error=left(error_message,500),lease_until=null,updated_at=clock_timestamp()
 where id=job_id and lease_id=worker_lease and status='running' and lease_until>now() returning id into changed;
 return changed is not null;
end; $$;
revoke all on function public.docking_worker_claim() from public,anon,authenticated;
revoke all on function public.docking_worker_finish(uuid,uuid,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.docking_worker_claim(),public.docking_worker_finish(uuid,uuid,text,jsonb,text) to service_role;

-- Supabase Storage is optional in isolated SQL tests; required for remote private assets.
do $$ begin
 if to_regclass('storage.buckets') is not null then
  insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
   values('docking-private','docking-private',false,209715200,array['image/jpeg','image/png','image/webp','application/pdf','application/zip']) on conflict(id) do nothing;
  execute 'drop policy if exists docking_private_read on storage.objects';
  execute 'drop policy if exists docking_private_insert on storage.objects';
  execute 'create policy docking_private_read on storage.objects for select to authenticated using (bucket_id = ''docking-private'' and public.docking_is_member())';
  execute 'create policy docking_private_insert on storage.objects for insert to authenticated with check (bucket_id = ''docking-private'' and public.docking_is_editor())';
 end if;
end; $$;
commit;
