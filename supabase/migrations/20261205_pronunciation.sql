begin;

create table if not exists public.pronunciation_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  operation text not null check (operation in ('realtime', 'analyze', 'demo')),
  created_at timestamptz not null default now()
);
create index if not exists pronunciation_usage_operation_time on public.pronunciation_usage(operation, created_at);
create index if not exists pronunciation_usage_user_time on public.pronunciation_usage(user_id, created_at);

create table if not exists public.pronunciation_demo_cache (
  cache_key text primary key,
  audio text,
  lease uuid,
  updated_at timestamptz not null default now(),
  check (length(audio) <= 800000)
);

alter table public.pronunciation_usage enable row level security;
alter table public.pronunciation_demo_cache enable row level security;
revoke all on public.pronunciation_usage, public.pronunciation_demo_cache from public, anon, authenticated;
grant all on public.pronunciation_usage, public.pronunciation_demo_cache to service_role;

create or replace function public.pronunciation_claim(owner_id uuid, op text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare daily_limit int; global_limit int;
begin
  daily_limit := case op when 'realtime' then 20 when 'analyze' then 100 when 'demo' then 40 else 0 end;
  global_limit := daily_limit * 10;
  if daily_limit = 0 then return false; end if;
  perform pg_advisory_xact_lock(hashtextextended('scrollmind:pronunciation:usage', 0));
  delete from public.pronunciation_usage where created_at < now() - interval '24 hours';
  if (select count(*) from public.pronunciation_usage where operation = op) >= global_limit
     or (select count(*) from public.pronunciation_usage where user_id = owner_id and operation = op) >= daily_limit
     or (select count(*) from public.pronunciation_usage where user_id = owner_id and created_at > now() - interval '1 minute') >= 18
  then return false; end if;
  insert into public.pronunciation_usage(user_id, operation) values (owner_id, op);
  return true;
end; $$;

create or replace function public.pronunciation_claim_demo(key text, lease_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare cached text;
begin
  delete from public.pronunciation_demo_cache where updated_at < now() - interval '30 days';
  insert into public.pronunciation_demo_cache(cache_key, lease) values (key, lease_id)
    on conflict (cache_key) do update set lease = lease_id, updated_at = now()
    where pronunciation_demo_cache.audio is null and pronunciation_demo_cache.updated_at < now() - interval '1 minute';
  if found then return jsonb_build_object('status', 'claimed'); end if;
  select audio into cached from public.pronunciation_demo_cache where cache_key = key;
  return case when cached is null then jsonb_build_object('status', 'busy')
    else jsonb_build_object('status', 'cached', 'audio', cached) end;
end; $$;

revoke all on function public.pronunciation_claim(uuid,text), public.pronunciation_claim_demo(text,uuid) from public, anon, authenticated;
grant execute on function public.pronunciation_claim(uuid,text), public.pronunciation_claim_demo(text,uuid) to service_role;

commit;
