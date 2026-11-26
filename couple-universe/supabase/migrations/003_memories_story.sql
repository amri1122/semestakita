-- ============================================================================
-- Migration 003: Memories (Gallery, Albums, Comments), Our Story & Storage
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Private Storage Bucket & Policies ("memories")
-- ----------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('memories', 'memories', false)
on conflict (id) do update set public = false;

drop policy if exists "memories_storage_select_member" on storage.objects;
create policy "memories_storage_select_member"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'memories'
    and exists (
      select 1
      from public.couple_members cm
      where cm.user_id = auth.uid()
        and cm.left_at is null
        and cm.couple_space_id::text = (storage.foldername(name))[1]
    )
  );

drop policy if exists "memories_storage_insert_member" on storage.objects;
create policy "memories_storage_insert_member"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'memories'
    and auth.uid() is not null
    and exists (
      select 1
      from public.couple_members cm
      where cm.user_id = auth.uid()
        and cm.left_at is null
        and cm.couple_space_id::text = (storage.foldername(name))[1]
    )
  );

drop policy if exists "memories_storage_delete_uploader" on storage.objects;
create policy "memories_storage_delete_uploader"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'memories'
    and owner = auth.uid()
    and exists (
      select 1
      from public.couple_members cm
      where cm.user_id = auth.uid()
        and cm.left_at is null
        and cm.couple_space_id::text = (storage.foldername(name))[1]
    )
  );

-- ----------------------------------------------------------------------------
-- 2. Albums
-- ----------------------------------------------------------------------------
create table if not exists public.albums (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 80),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists albums_space_idx
  on public.albums (couple_space_id, created_at desc);

alter table public.albums enable row level security;

drop policy if exists "albums_select_member" on public.albums;
create policy "albums_select_member"
  on public.albums
  for select
  to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "albums_insert_member" on public.albums;
create policy "albums_insert_member"
  on public.albums
  for insert
  to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  );

drop policy if exists "albums_update_member" on public.albums;
create policy "albums_update_member"
  on public.albums
  for update
  to authenticated
  using (public.is_couple_member(couple_space_id))
  with check (public.is_couple_member(couple_space_id));

drop policy if exists "albums_delete_member" on public.albums;
create policy "albums_delete_member"
  on public.albums
  for delete
  to authenticated
  using (public.is_couple_member(couple_space_id));

-- ----------------------------------------------------------------------------
-- 3. Memories
-- ----------------------------------------------------------------------------
create table if not exists public.memories (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  album_id uuid references public.albums(id) on delete set null,
  uploaded_by uuid references auth.users(id) on delete set null,
  storage_path text not null unique,
  media_type text not null check (media_type in ('image', 'video')),
  caption text not null default '' check (char_length(caption) <= 1000),
  taken_on date,
  location text not null default '' check (char_length(location) <= 160),
  is_favorite boolean not null default false,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists memories_space_taken_idx
  on public.memories (couple_space_id, taken_on desc, created_at desc);

drop trigger if exists set_memories_updated_at on public.memories;
create trigger set_memories_updated_at
  before update on public.memories
  for each row
  execute function public.set_updated_at();

alter table public.memories enable row level security;

drop policy if exists "memories_select_member" on public.memories;
create policy "memories_select_member"
  on public.memories
  for select
  to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "memories_insert_member" on public.memories;
create policy "memories_insert_member"
  on public.memories
  for insert
  to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and uploaded_by = auth.uid()
    and (
      album_id is null
      or exists (
        select 1
        from public.albums a
        where a.id = album_id
          and a.couple_space_id = couple_space_id
      )
    )
  );

drop policy if exists "memories_update_member" on public.memories;
create policy "memories_update_member"
  on public.memories
  for update
  to authenticated
  using (public.is_couple_member(couple_space_id))
  with check (
    public.is_couple_member(couple_space_id)
    and (
      album_id is null
      or exists (
        select 1
        from public.albums a
        where a.id = album_id
          and a.couple_space_id = couple_space_id
      )
    )
  );

drop policy if exists "memories_delete_uploader" on public.memories;
create policy "memories_delete_uploader"
  on public.memories
  for delete
  to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and uploaded_by = auth.uid()
  );

-- ----------------------------------------------------------------------------
-- 4. Memory Comments
-- ----------------------------------------------------------------------------
create table if not exists public.memory_comments (
  id uuid primary key default gen_random_uuid(),
  memory_id uuid not null references public.memories(id) on delete cascade,
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists memory_comments_memory_idx
  on public.memory_comments (memory_id, created_at asc);

alter table public.memory_comments enable row level security;

drop policy if exists "memory_comments_select_member" on public.memory_comments;
create policy "memory_comments_select_member"
  on public.memory_comments
  for select
  to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "memory_comments_insert_member" on public.memory_comments;
create policy "memory_comments_insert_member"
  on public.memory_comments
  for insert
  to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and author_id = auth.uid()
    and exists (
      select 1
      from public.memories m
      where m.id = memory_id
        and m.couple_space_id = couple_space_id
    )
  );

drop policy if exists "memory_comments_update_author" on public.memory_comments;
create policy "memory_comments_update_author"
  on public.memory_comments
  for update
  to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and author_id = auth.uid()
  )
  with check (
    public.is_couple_member(couple_space_id)
    and author_id = auth.uid()
  );

drop policy if exists "memory_comments_delete_author" on public.memory_comments;
create policy "memory_comments_delete_author"
  on public.memory_comments
  for delete
  to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and author_id = auth.uid()
  );

-- ----------------------------------------------------------------------------
-- 5. Relationship Events (Our Story Timeline)
-- ----------------------------------------------------------------------------
create table if not exists public.relationship_events (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 120),
  description text not null default '' check (char_length(description) <= 2000),
  event_date date not null,
  location text not null default '' check (char_length(location) <= 160),
  photo_path text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists relationship_events_space_date_idx
  on public.relationship_events (couple_space_id, event_date desc, created_at desc);

drop trigger if exists set_relationship_events_updated_at on public.relationship_events;
create trigger set_relationship_events_updated_at
  before update on public.relationship_events
  for each row
  execute function public.set_updated_at();

alter table public.relationship_events enable row level security;

drop policy if exists "relationship_events_select_member" on public.relationship_events;
create policy "relationship_events_select_member"
  on public.relationship_events
  for select
  to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "relationship_events_insert_member" on public.relationship_events;
create policy "relationship_events_insert_member"
  on public.relationship_events
  for insert
  to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  );

drop policy if exists "relationship_events_update_author" on public.relationship_events;
create policy "relationship_events_update_author"
  on public.relationship_events
  for update
  to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  )
  with check (
    public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  );

drop policy if exists "relationship_events_delete_author" on public.relationship_events;
create policy "relationship_events_delete_author"
  on public.relationship_events
  for delete
  to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  );
