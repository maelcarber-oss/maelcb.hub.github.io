-- NEXUS SYNC v1 — only encrypted client-side payloads are stored here.
-- Run this in Supabase SQL Editor only after reviewing it with a parent/guardian.
-- Never use the legacy public.maelhub_user_data table for NEXUS SYNC.

create table if not exists public.nexus_sync_v1 (
  user_id uuid primary key references auth.users(id) on delete cascade,
  envelope jsonb not null,
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now()
);

alter table public.nexus_sync_v1 enable row level security;

drop policy if exists "NEXUS sync: read own envelope" on public.nexus_sync_v1;
create policy "NEXUS sync: read own envelope"
  on public.nexus_sync_v1
  for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "NEXUS sync: insert own envelope" on public.nexus_sync_v1;
create policy "NEXUS sync: insert own envelope"
  on public.nexus_sync_v1
  for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "NEXUS sync: update own envelope" on public.nexus_sync_v1;
create policy "NEXUS sync: update own envelope"
  on public.nexus_sync_v1
  for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update on public.nexus_sync_v1 to authenticated;
revoke all on public.nexus_sync_v1 from anon;
