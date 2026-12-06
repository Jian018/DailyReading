begin;

create table if not exists public.scrollmind_custom_articles (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null,
  title text not null default '' check (char_length(title) <= 160),
  content text not null default '' check (char_length(content) <= 16000),
  draft boolean not null default true,
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  check (draft or char_length(trim(content)) > 0)
);
create index if not exists scrollmind_custom_articles_owner_time on public.scrollmind_custom_articles(user_id, updated_at desc);

create table if not exists public.scrollmind_learning_history (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null,
  article_id text not null check (char_length(article_id) between 1 and 80),
  batch_no int check (batch_no between 1 and 999),
  title text not null check (char_length(title) between 1 and 300),
  reading_seconds integer not null check (reading_seconds between 0 and 86400),
  pronunciation_completed boolean not null default false,
  completed_at timestamptz not null default now(),
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 1400000),
  primary key (user_id, id)
);
create index if not exists scrollmind_learning_history_owner_time on public.scrollmind_learning_history(user_id, completed_at desc, id desc);

alter table public.scrollmind_custom_articles enable row level security;
alter table public.scrollmind_learning_history enable row level security;
revoke all on public.scrollmind_custom_articles, public.scrollmind_learning_history from public, anon, authenticated;
grant select, insert, update, delete on public.scrollmind_custom_articles to authenticated;
grant select, insert on public.scrollmind_learning_history to authenticated;

drop policy if exists scrollmind_custom_owner on public.scrollmind_custom_articles;
create policy scrollmind_custom_owner on public.scrollmind_custom_articles for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists scrollmind_history_select on public.scrollmind_learning_history;
create policy scrollmind_history_select on public.scrollmind_learning_history for select to authenticated
  using ((select auth.uid()) = user_id);
drop policy if exists scrollmind_history_insert on public.scrollmind_learning_history;
create policy scrollmind_history_insert on public.scrollmind_learning_history for insert to authenticated
  with check ((select auth.uid()) = user_id);

commit;
