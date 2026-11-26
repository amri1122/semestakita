-- ============================================================================
-- Migration 007: Surprise Box & Soundtrack
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Surprises
-- ----------------------------------------------------------------------------
create table if not exists public.surprises (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  category text not null check (category in ('encouragement', 'missing_you', 'birthday', 'apology', 'thanks', 'other')),
  title text not null check (char_length(trim(title)) between 1 and 120),
  message text not null check (char_length(trim(message)) between 1 and 500),
  opens_at timestamptz,
  opened_at timestamptz,
  created_at timestamptz not null default now(),
  constraint surprises_distinct_parties check (sender_id <> recipient_id)
);

create index if not exists surprises_space_created_idx
  on public.surprises (couple_space_id, created_at desc);

create or replace function public.guard_surprise_open_once()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.couple_space_id is distinct from old.couple_space_id
     or new.sender_id is distinct from old.sender_id
     or new.recipient_id is distinct from old.recipient_id
     or new.category is distinct from old.category
     or new.title is distinct from old.title
     or new.message is distinct from old.message
     or new.opens_at is distinct from old.opens_at
     or new.created_at is distinct from old.created_at then
    raise exception 'surprise_content_immutable' using errcode = 'P0001';
  end if;

  if old.opened_at is not null then
    raise exception 'surprise_already_opened' using errcode = 'P0001';
  end if;

  if old.opens_at is not null and old.opens_at > now() then
    raise exception 'surprise_locked' using errcode = 'P0001';
  end if;

  if new.opened_at is null then
    new.opened_at := now();
  end if;

  return new;
end;
$$;

drop trigger if exists trg_guard_surprise_open_once on public.surprises;
create trigger trg_guard_surprise_open_once
  before update on public.surprises
  for each row
  execute function public.guard_surprise_open_once();

alter table public.surprises enable row level security;

drop policy if exists "surprises_select_sender" on public.surprises;
create policy "surprises_select_sender"
  on public.surprises
  for select
  to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and sender_id = auth.uid()
  );

drop policy if exists "surprises_select_recipient_unlocked" on public.surprises;
create policy "surprises_select_recipient_unlocked"
  on public.surprises
  for select
  to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and recipient_id = auth.uid()
    and (opens_at is null or opens_at <= now())
  );

drop policy if exists "surprises_insert_sender" on public.surprises;
create policy "surprises_insert_sender"
  on public.surprises
  for insert
  to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and sender_id = auth.uid()
    and recipient_id <> auth.uid()
    and opened_at is null
    and exists (
      select 1
      from public.couple_members cm
      where cm.couple_space_id = couple_space_id
        and cm.user_id = recipient_id
        and cm.left_at is null
    )
  );

drop policy if exists "surprises_update_recipient_open_once" on public.surprises;
create policy "surprises_update_recipient_open_once"
  on public.surprises
  for update
  to authenticated
  using (
    public.is_couple_member(couple_space_id)
    and recipient_id = auth.uid()
    and opened_at is null
    and (opens_at is null or opens_at <= now())
  )
  with check (
    public.is_couple_member(couple_space_id)
    and recipient_id = auth.uid()
    and opened_at is not null
  );

-- Recipient-facing RPC: returns title and message as NULL while locked
create or replace function public.surprises_inbox()
returns table (
  id uuid,
  sender_name text,
  category text,
  opens_at timestamptz,
  opened_at timestamptz,
  is_locked boolean,
  title text,
  message text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    s.id,
    coalesce(nullif(p.nickname, ''), nullif(p.display_name, ''), 'Pasangan') as sender_name,
    s.category,
    s.opens_at,
    s.opened_at,
    (s.opens_at is not null and s.opens_at > now()) as is_locked,
    case
      when s.opens_at is null or s.opens_at <= now() then s.title
      else null
    end as title,
    case
      when s.opens_at is null or s.opens_at <= now() then s.message
      else null
    end as message,
    s.created_at
  from public.surprises s
  left join public.profiles p on p.id = s.sender_id
  where s.recipient_id = auth.uid()
    and public.is_couple_member(s.couple_space_id)
  order by s.created_at desc;
$$;

-- Server-side atomic open once for recipient
create or replace function public.open_surprise(surprise_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_row public.surprises%rowtype;
  v_now timestamptz := now();
begin
  if v_user_id is null then
    return jsonb_build_object('ok', false, 'error', 'unauthenticated');
  end if;

  select *
  into v_row
  from public.surprises s
  where s.id = surprise_id
    and s.recipient_id = v_user_id
    and public.is_couple_member(s.couple_space_id)
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', 'not_found');
  end if;

  if v_row.opens_at is not null and v_row.opens_at > v_now then
    return jsonb_build_object('ok', false, 'error', 'locked');
  end if;

  if v_row.opened_at is not null then
    return jsonb_build_object('ok', false, 'error', 'already_opened', 'opened_at', v_row.opened_at);
  end if;

  update public.surprises
  set opened_at = v_now
  where id = v_row.id;

  return jsonb_build_object(
    'ok', true,
    'opened_at', v_now,
    'title', v_row.title,
    'message', v_row.message
  );
end;
$$;

revoke all on function public.surprises_inbox() from public, anon;
grant execute on function public.surprises_inbox() to authenticated;

revoke all on function public.open_surprise(uuid) from public, anon;
grant execute on function public.open_surprise(uuid) to authenticated;

-- ----------------------------------------------------------------------------
-- 2. Soundtrack Songs
-- ----------------------------------------------------------------------------
create table if not exists public.songs (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 140),
  artist text not null check (char_length(trim(artist)) between 1 and 140),
  cover_path text,
  link_url text not null,
  provider text not null check (provider in ('spotify', 'youtube')),
  note text not null default '' check (char_length(note) <= 500),
  category text not null check (category in ('first_song', 'happy', 'special', 'relaxing')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint songs_valid_provider_host check (
    (
      provider = 'spotify'
      and link_url ~* '^https://open\.spotify\.com/(intl-[a-z-]+/)?(track|album|playlist|episode|show)/[A-Za-z0-9]+([/?#].*)?$'
    )
    or (
      provider = 'youtube'
      and (
        link_url ~* '^https://(www\.|m\.|music\.)?youtube\.com/(watch\?.*v=[A-Za-z0-9_-]{11}|shorts/[A-Za-z0-9_-]{11}|embed/[A-Za-z0-9_-]{11})([&#/?].*)?$'
        or link_url ~* '^https://youtu\.be/[A-Za-z0-9_-]{11}([?#].*)?$'
      )
    )
  )
);

create index if not exists songs_space_cat_idx
  on public.songs (couple_space_id, category, created_at desc);

alter table public.songs enable row level security;

drop policy if exists "songs_select_member" on public.songs;
create policy "songs_select_member"
  on public.songs
  for select
  to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "songs_insert_member" on public.songs;
create policy "songs_insert_member"
  on public.songs
  for insert
  to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  );

drop policy if exists "songs_update_member" on public.songs;
create policy "songs_update_member"
  on public.songs
  for update
  to authenticated
  using (public.is_couple_member(couple_space_id))
  with check (public.is_couple_member(couple_space_id));

drop policy if exists "songs_delete_member" on public.songs;
create policy "songs_delete_member"
  on public.songs
  for delete
  to authenticated
  using (public.is_couple_member(couple_space_id));
