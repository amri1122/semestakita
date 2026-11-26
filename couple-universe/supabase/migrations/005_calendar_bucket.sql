-- ============================================================================
-- Migration 005: Special Days Calendar & Bucket List
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Special Days
-- ----------------------------------------------------------------------------
create table if not exists public.special_days (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  category text not null check (category in ('anniversary', 'birthday', 'first_date', 'holiday', 'personal', 'memory')),
  description text not null default '' check (char_length(description) <= 1000),
  event_date date not null,
  recurs_yearly boolean not null default false,
  reminder_days integer not null default 1 check (reminder_days between 0 and 30),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists special_days_space_date_idx
  on public.special_days (couple_space_id, event_date asc);

drop trigger if exists set_special_days_updated_at on public.special_days;
create trigger set_special_days_updated_at
  before update on public.special_days
  for each row
  execute function public.set_updated_at();

alter table public.special_days enable row level security;

drop policy if exists "special_days_select_member" on public.special_days;
create policy "special_days_select_member"
  on public.special_days
  for select
  to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "special_days_insert_member" on public.special_days;
create policy "special_days_insert_member"
  on public.special_days
  for insert
  to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  );

drop policy if exists "special_days_update_member" on public.special_days;
create policy "special_days_update_member"
  on public.special_days
  for update
  to authenticated
  using (public.is_couple_member(couple_space_id))
  with check (public.is_couple_member(couple_space_id));

drop policy if exists "special_days_delete_member" on public.special_days;
create policy "special_days_delete_member"
  on public.special_days
  for delete
  to authenticated
  using (public.is_couple_member(couple_space_id));

-- ----------------------------------------------------------------------------
-- 2. Bucket List Items
-- ----------------------------------------------------------------------------
create table if not exists public.bucket_items (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 140),
  category text not null check (category in ('travel', 'food', 'movie', 'activity', 'personal', 'experience')),
  description text not null default '' check (char_length(description) <= 1000),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  reference_path text,
  is_done boolean not null default false,
  done_on date,
  completion_path text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint bucket_items_done_on_consistency check (
    (is_done = true and done_on is not null)
    or (is_done = false and done_on is null)
  )
);

create index if not exists bucket_items_space_created_idx
  on public.bucket_items (couple_space_id, is_done asc, created_at desc);

drop trigger if exists set_bucket_items_updated_at on public.bucket_items;
create trigger set_bucket_items_updated_at
  before update on public.bucket_items
  for each row
  execute function public.set_updated_at();

alter table public.bucket_items enable row level security;

drop policy if exists "bucket_items_select_member" on public.bucket_items;
create policy "bucket_items_select_member"
  on public.bucket_items
  for select
  to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "bucket_items_insert_member" on public.bucket_items;
create policy "bucket_items_insert_member"
  on public.bucket_items
  for insert
  to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  );

drop policy if exists "bucket_items_update_member" on public.bucket_items;
create policy "bucket_items_update_member"
  on public.bucket_items
  for update
  to authenticated
  using (public.is_couple_member(couple_space_id))
  with check (public.is_couple_member(couple_space_id));

drop policy if exists "bucket_items_delete_member" on public.bucket_items;
create policy "bucket_items_delete_member"
  on public.bucket_items
  for delete
  to authenticated
  using (public.is_couple_member(couple_space_id));
