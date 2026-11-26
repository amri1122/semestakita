-- ============================================================================
-- Migration 002: Dashboard & Daily Messages
-- ============================================================================

create table if not exists public.daily_messages (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  body text not null check (char_length(trim(body)) between 1 and 500),
  message_date date not null,
  created_at timestamptz not null default now(),
  constraint daily_messages_one_per_day unique (couple_space_id, message_date)
);

create index if not exists daily_messages_space_date_idx
  on public.daily_messages (couple_space_id, message_date desc);

alter table public.daily_messages enable row level security;

drop policy if exists "daily_messages_select_member" on public.daily_messages;
create policy "daily_messages_select_member"
  on public.daily_messages
  for select
  to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "daily_messages_insert_member" on public.daily_messages;
create policy "daily_messages_insert_member"
  on public.daily_messages
  for insert
  to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and author_id = auth.uid()
  );
