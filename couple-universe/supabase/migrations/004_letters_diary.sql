-- ============================================================================
-- Migration 004: Love Letters & Diary
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Love Letters
-- ----------------------------------------------------------------------------
create table if not exists public.love_letters (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 150),
  body text not null check (char_length(body) between 1 and 3000),
  envelope_style smallint not null default 1 check (envelope_style in (1, 2, 3)),
  paper_style smallint not null default 1 check (paper_style in (1, 2, 3)),
  status text not null default 'draft' check (status in ('draft', 'sent')),
  opens_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint love_letters_distinct_parties check (sender_id <> recipient_id)
);

create index if not exists love_letters_space_created_idx
  on public.love_letters (couple_space_id, created_at desc);

create index if not exists love_letters_recipient_idx
  on public.love_letters (recipient_id, status, opens_at);

drop trigger if exists set_love_letters_updated_at on public.love_letters;
create trigger set_love_letters_updated_at
  before update on public.love_letters
  for each row
  execute function public.set_updated_at();

alter table public.love_letters enable row level security;

-- Sender can read all letters they authored (drafts and sent)
drop policy if exists "love_letters_select_sender" on public.love_letters;
create policy "love_letters_select_sender"
  on public.love_letters
  for select
  to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and sender_id = auth.uid()
  );

-- Recipient can read ONLY sent letters whose opens_at is null or already reached
drop policy if exists "love_letters_select_recipient_unlocked" on public.love_letters;
create policy "love_letters_select_recipient_unlocked"
  on public.love_letters
  for select
  to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and recipient_id = auth.uid()
    and status = 'sent'
    and (opens_at is null or opens_at <= now())
  );

-- Insert: caller must be active member & sender; recipient must be active partner in same space
drop policy if exists "love_letters_insert_member" on public.love_letters;
create policy "love_letters_insert_member"
  on public.love_letters
  for insert
  to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and sender_id = auth.uid()
    and recipient_id <> auth.uid()
    and exists (
      select 1
      from public.couple_members cm
      where cm.couple_space_id = couple_space_id
        and cm.user_id = recipient_id
        and cm.left_at is null
    )
  );

-- Update: sender only, and only while status = 'draft'
drop policy if exists "love_letters_update_sender_draft" on public.love_letters;
create policy "love_letters_update_sender_draft"
  on public.love_letters
  for update
  to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and sender_id = auth.uid()
    and status = 'draft'
  )
  with check (
    public.is_couple_member(couple_space_id)
    and sender_id = auth.uid()
    and recipient_id <> auth.uid()
    and exists (
      select 1
      from public.couple_members cm
      where cm.couple_space_id = couple_space_id
        and cm.user_id = recipient_id
        and cm.left_at is null
    )
  );

-- Delete: sender only, and only while status = 'draft'
drop policy if exists "love_letters_delete_sender_draft" on public.love_letters;
create policy "love_letters_delete_sender_draft"
  on public.love_letters
  for delete
  to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and sender_id = auth.uid()
    and status = 'draft'
  );

-- Recipient inbox RPC: locked letters expose ONLY id, sender_name, opens_at (+ envelope_style/is_locked/created_at),
-- with title, body, and paper_style explicitly NULL so locked content never leaks.
create or replace function public.letters_inbox()
returns table (
  id uuid,
  sender_name text,
  opens_at timestamptz,
  is_locked boolean,
  envelope_style smallint,
  paper_style smallint,
  title text,
  body text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    l.id,
    coalesce(nullif(p.nickname, ''), nullif(p.display_name, ''), 'Pasangan') as sender_name,
    l.opens_at,
    (l.opens_at is not null and l.opens_at > now()) as is_locked,
    l.envelope_style,
    case
      when l.opens_at is null or l.opens_at <= now() then l.paper_style
      else null
    end as paper_style,
    case
      when l.opens_at is null or l.opens_at <= now() then l.title
      else null
    end as title,
    case
      when l.opens_at is null or l.opens_at <= now() then l.body
      else null
    end as body,
    l.created_at
  from public.love_letters l
  left join public.profiles p on p.id = l.sender_id
  where l.recipient_id = auth.uid()
    and l.status = 'sent'
    and public.is_couple_member(l.couple_space_id)
  order by l.created_at desc;
$$;

revoke all on function public.letters_inbox() from public, anon;
grant execute on function public.letters_inbox() to authenticated;

-- ----------------------------------------------------------------------------
-- 2. Diary Entries & Comments
-- ----------------------------------------------------------------------------
create table if not exists public.diary_entries (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  entry_date date not null,
  mood text not null check (mood in ('happy', 'grateful', 'excited', 'calm', 'thoughtful', 'tired', 'sad')),
  title text not null check (char_length(trim(title)) between 1 and 150),
  body text not null check (char_length(body) between 1 and 5000),
  tags text[] not null default '{}'::text[] check (coalesce(array_length(tags, 1), 0) <= 5),
  visibility text not null default 'private' check (visibility in ('private', 'shared')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists diary_entries_space_date_idx
  on public.diary_entries (couple_space_id, entry_date desc, created_at desc);

drop trigger if exists set_diary_entries_updated_at on public.diary_entries;
create trigger set_diary_entries_updated_at
  before update on public.diary_entries
  for each row
  execute function public.set_updated_at();

create or replace function public.prevent_diary_visibility_change()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.visibility is distinct from old.visibility then
    raise exception 'diary_visibility_immutable' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prevent_diary_visibility_change on public.diary_entries;
create trigger trg_prevent_diary_visibility_change
  before update on public.diary_entries
  for each row
  execute function public.prevent_diary_visibility_change();

alter table public.diary_entries enable row level security;

drop policy if exists "diary_entries_select_visible" on public.diary_entries;
create policy "diary_entries_select_visible"
  on public.diary_entries
  for select
  to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and (
      author_id = auth.uid()
      or visibility = 'shared'
    )
  );

drop policy if exists "diary_entries_insert_author" on public.diary_entries;
create policy "diary_entries_insert_author"
  on public.diary_entries
  for insert
  to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and author_id = auth.uid()
  );

drop policy if exists "diary_entries_update_author" on public.diary_entries;
create policy "diary_entries_update_author"
  on public.diary_entries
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

drop policy if exists "diary_entries_delete_author" on public.diary_entries;
create policy "diary_entries_delete_author"
  on public.diary_entries
  for delete
  to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and author_id = auth.uid()
  );

create table if not exists public.diary_comments (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null references public.diary_entries(id) on delete cascade,
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now()
);

create index if not exists diary_comments_entry_idx
  on public.diary_comments (entry_id, created_at asc);

alter table public.diary_comments enable row level security;

drop policy if exists "diary_comments_select_shared" on public.diary_comments;
create policy "diary_comments_select_shared"
  on public.diary_comments
  for select
  to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and exists (
      select 1
      from public.diary_entries de
      where de.id = entry_id
        and de.couple_space_id = couple_space_id
        and de.visibility = 'shared'
    )
  );

drop policy if exists "diary_comments_insert_shared" on public.diary_comments;
create policy "diary_comments_insert_shared"
  on public.diary_comments
  for insert
  to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and author_id = auth.uid()
    and exists (
      select 1
      from public.diary_entries de
      where de.id = entry_id
        and de.couple_space_id = couple_space_id
        and de.visibility = 'shared'
    )
  );

drop policy if exists "diary_comments_delete_author" on public.diary_comments;
create policy "diary_comments_delete_author"
  on public.diary_comments
  for delete
  to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and author_id = auth.uid()
  );
