-- ============================================================================
-- Migration 001: Authentication Profiles & Couple Space
-- ============================================================================

create extension if not exists pgcrypto with schema extensions;

-- ----------------------------------------------------------------------------
-- 1. Profiles
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  nickname text,
  avatar_path text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists set_profiles_updated_at on public.profiles;
create trigger set_profiles_updated_at
  before update on public.profiles
  for each row
  execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, nickname)
  values (
    new.id,
    coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
      nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
      'Pengguna'
    ),
    nullif(trim(new.raw_user_meta_data ->> 'nickname'), '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row
  execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 2. Couple Spaces & Members
-- ----------------------------------------------------------------------------
create table if not exists public.couple_spaces (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 80),
  relationship_start_date date,
  timezone text not null default 'Asia/Jakarta',
  created_by uuid not null references auth.users(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table if not exists public.couple_members (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  left_at timestamptz
);

-- At most one active couple space per user
create unique index if not exists couple_members_one_active_per_user
  on public.couple_members (user_id)
  where (left_at is null);

create index if not exists couple_members_active_space_idx
  on public.couple_members (couple_space_id)
  where (left_at is null);

-- Enforce max 2 active members per space at database level
create or replace function public.enforce_max_two_couple_members()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_active_count integer;
begin
  if new.left_at is null then
    perform 1
    from public.couple_spaces cs
    where cs.id = new.couple_space_id
    for update;

    select count(*)
    into v_active_count
    from public.couple_members cm
    where cm.couple_space_id = new.couple_space_id
      and cm.left_at is null
      and cm.id is distinct from new.id;

    if v_active_count >= 2 then
      raise exception 'space_full' using errcode = 'P0001';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_enforce_max_two_couple_members on public.couple_members;
create trigger trg_enforce_max_two_couple_members
  before insert or update on public.couple_members
  for each row
  execute function public.enforce_max_two_couple_members();

-- ----------------------------------------------------------------------------
-- 3. Invitations (SHA-256 hash only)
-- ----------------------------------------------------------------------------
create table if not exists public.invitations (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  code_hash text not null unique,
  created_by uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null,
  used_by uuid references auth.users(id) on delete set null,
  used_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists invitations_space_active_idx
  on public.invitations (couple_space_id)
  where (used_at is null and revoked_at is null);

-- ----------------------------------------------------------------------------
-- 4. RLS Helper & Policies
-- ----------------------------------------------------------------------------
create or replace function public.is_couple_member(space_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.couple_members cm
    where cm.couple_space_id = space_id
      and cm.user_id = auth.uid()
      and cm.left_at is null
  );
$$;

alter table public.profiles enable row level security;
alter table public.couple_spaces enable row level security;
alter table public.couple_members enable row level security;
alter table public.invitations enable row level security;

-- Profiles: readable by self and active partner; updatable by self only
drop policy if exists "profiles_select_self_or_partner" on public.profiles;
create policy "profiles_select_self_or_partner"
  on public.profiles
  for select
  to authenticated
  using (
    id = auth.uid()
    or exists (
      select 1
      from public.couple_members cm_self
      join public.couple_members cm_partner
        on cm_partner.couple_space_id = cm_self.couple_space_id
      where cm_self.user_id = auth.uid()
        and cm_self.left_at is null
        and cm_partner.user_id = profiles.id
        and cm_partner.left_at is null
    )
  );

drop policy if exists "profiles_update_self" on public.profiles;
create policy "profiles_update_self"
  on public.profiles
  for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- Couple spaces: readable and updatable only by active members
drop policy if exists "couple_spaces_select_member" on public.couple_spaces;
create policy "couple_spaces_select_member"
  on public.couple_spaces
  for select
  to authenticated
  using (public.is_couple_member(id));

drop policy if exists "couple_spaces_update_member" on public.couple_spaces;
create policy "couple_spaces_update_member"
  on public.couple_spaces
  for update
  to authenticated
  using (public.is_couple_member(id))
  with check (public.is_couple_member(id));

-- Couple members: readable only by members of the same space; mutations via RPC only
drop policy if exists "couple_members_select_same_space" on public.couple_members;
create policy "couple_members_select_same_space"
  on public.couple_members
  for select
  to authenticated
  using (public.is_couple_member(couple_space_id));

-- Invitations: metadata readable only by members of the same space; mutations via RPC only
drop policy if exists "invitations_select_member" on public.invitations;
create policy "invitations_select_member"
  on public.invitations
  for select
  to authenticated
  using (public.is_couple_member(couple_space_id));

-- ----------------------------------------------------------------------------
-- 5. Internal Code Helpers & Couple RPC Functions
-- ----------------------------------------------------------------------------
create or replace function public._generate_invite_code()
returns text
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_alphabet constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  v_bytes bytea;
  v_code text := '';
  v_idx integer;
  i integer;
begin
  v_bytes := extensions.gen_random_bytes(10);
  for i in 0..9 loop
    v_idx := (get_byte(v_bytes, i) % length(v_alphabet)) + 1;
    v_code := v_code || substr(v_alphabet, v_idx, 1);
  end loop;
  return v_code;
end;
$$;

create or replace function public._hash_invite_code(raw_code text)
returns text
language sql
immutable
set search_path = public, extensions
as $$
  select encode(extensions.digest(convert_to(upper(trim(raw_code)), 'UTF8'), 'sha256'), 'hex');
$$;

-- Create a new couple space, add caller as member, and return invite code once
create or replace function public.create_couple_space(
  name text,
  start_date date default null,
  invite_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid := auth.uid();
  v_clean_name text := trim(coalesce(name, ''));
  v_code text;
  v_hash text;
  v_space_id uuid;
  v_expires_at timestamptz := now() + interval '7 days';
begin
  if v_user_id is null then
    return jsonb_build_object('ok', false, 'error', 'unauthenticated');
  end if;

  if char_length(v_clean_name) = 0 or char_length(v_clean_name) > 80 then
    return jsonb_build_object('ok', false, 'error', 'invalid_name');
  end if;

  if exists (
    select 1
    from public.couple_members cm
    where cm.user_id = v_user_id
      and cm.left_at is null
  ) then
    return jsonb_build_object('ok', false, 'error', 'already_in_space');
  end if;

  if invite_code is not null and trim(invite_code) <> '' then
    v_code := upper(regexp_replace(trim(invite_code), '[^A-Za-z0-9]', '', 'g'));
    if v_code !~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}$' then
      return jsonb_build_object('ok', false, 'error', 'invalid_code_format');
    end if;
  else
    v_code := public._generate_invite_code();
  end if;

  v_hash := public._hash_invite_code(v_code);

  insert into public.couple_spaces (name, relationship_start_date, created_by)
  values (v_clean_name, start_date, v_user_id)
  returning id into v_space_id;

  insert into public.couple_members (couple_space_id, user_id)
  values (v_space_id, v_user_id);

  insert into public.invitations (couple_space_id, code_hash, created_by, expires_at)
  values (v_space_id, v_hash, v_user_id, v_expires_at);

  return jsonb_build_object(
    'ok', true,
    'couple_space_id', v_space_id,
    'name', v_clean_name,
    'relationship_start_date', start_date,
    'code', v_code,
    'expires_at', v_expires_at
  );
end;
$$;

-- Join an existing couple space atomically using FOR UPDATE lock
create or replace function public.join_couple_space(code text)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid := auth.uid();
  v_clean_code text := upper(regexp_replace(coalesce(code, ''), '[^A-Za-z0-9]', '', 'g'));
  v_hash text;
  v_inv public.invitations%rowtype;
  v_member_count integer;
begin
  if v_user_id is null then
    return jsonb_build_object('ok', false, 'error', 'unauthenticated');
  end if;

  if exists (
    select 1
    from public.couple_members cm
    where cm.user_id = v_user_id
      and cm.left_at is null
  ) then
    return jsonb_build_object('ok', false, 'error', 'already_in_space');
  end if;

  if v_clean_code !~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  v_hash := public._hash_invite_code(v_clean_code);

  select *
  into v_inv
  from public.invitations i
  where i.code_hash = v_hash
  for update;

  if not found or v_inv.revoked_at is not null then
    return jsonb_build_object('ok', false, 'error', 'invalid');
  end if;

  if v_inv.used_at is not null or v_inv.used_by is not null then
    return jsonb_build_object('ok', false, 'error', 'used');
  end if;

  if v_inv.expires_at <= now() then
    return jsonb_build_object('ok', false, 'error', 'expired');
  end if;

  perform 1
  from public.couple_spaces cs
  where cs.id = v_inv.couple_space_id
  for update;

  select count(*)
  into v_member_count
  from public.couple_members cm
  where cm.couple_space_id = v_inv.couple_space_id
    and cm.left_at is null;

  if v_member_count >= 2 then
    return jsonb_build_object('ok', false, 'error', 'full');
  end if;

  insert into public.couple_members (couple_space_id, user_id)
  values (v_inv.couple_space_id, v_user_id);

  update public.invitations
  set used_by = v_user_id,
      used_at = now()
  where id = v_inv.id;

  return jsonb_build_object(
    'ok', true,
    'couple_space_id', v_inv.couple_space_id
  );
end;
$$;

-- Invalidate previous active codes and issue a fresh 7-day invitation code
create or replace function public.regenerate_invitation(invite_code text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid := auth.uid();
  v_space_id uuid;
  v_member_count integer;
  v_code text;
  v_hash text;
  v_expires_at timestamptz := now() + interval '7 days';
begin
  if v_user_id is null then
    return jsonb_build_object('ok', false, 'error', 'unauthenticated');
  end if;

  select cm.couple_space_id
  into v_space_id
  from public.couple_members cm
  where cm.user_id = v_user_id
    and cm.left_at is null
  limit 1;

  if v_space_id is null then
    return jsonb_build_object('ok', false, 'error', 'no_active_space');
  end if;

  perform 1
  from public.couple_spaces cs
  where cs.id = v_space_id
  for update;

  select count(*)
  into v_member_count
  from public.couple_members cm
  where cm.couple_space_id = v_space_id
    and cm.left_at is null;

  if v_member_count >= 2 then
    return jsonb_build_object('ok', false, 'error', 'full');
  end if;

  if invite_code is not null and trim(invite_code) <> '' then
    v_code := upper(regexp_replace(trim(invite_code), '[^A-Za-z0-9]', '', 'g'));
    if v_code !~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}$' then
      return jsonb_build_object('ok', false, 'error', 'invalid_code_format');
    end if;
  else
    v_code := public._generate_invite_code();
  end if;

  v_hash := public._hash_invite_code(v_code);

  update public.invitations
  set revoked_at = now()
  where couple_space_id = v_space_id
    and used_at is null
    and revoked_at is null;

  insert into public.invitations (couple_space_id, code_hash, created_by, expires_at)
  values (v_space_id, v_hash, v_user_id, v_expires_at);

  return jsonb_build_object(
    'ok', true,
    'couple_space_id', v_space_id,
    'code', v_code,
    'expires_at', v_expires_at
  );
end;
$$;

-- Disconnect caller from their active couple space
create or replace function public.disconnect_couple_space()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_space_id uuid;
begin
  if v_user_id is null then
    return jsonb_build_object('ok', false, 'error', 'unauthenticated');
  end if;

  update public.couple_members
  set left_at = now()
  where user_id = v_user_id
    and left_at is null
  returning couple_space_id into v_space_id;

  if v_space_id is null then
    return jsonb_build_object('ok', false, 'error', 'no_active_space');
  end if;

  update public.invitations
  set revoked_at = now()
  where couple_space_id = v_space_id
    and created_by = v_user_id
    and used_at is null
    and revoked_at is null;

  return jsonb_build_object(
    'ok', true,
    'couple_space_id', v_space_id
  );
end;
$$;

-- Permissions: revoke internal helpers, grant public RPCs to authenticated role
revoke all on function public._generate_invite_code() from public, anon, authenticated;
revoke all on function public._hash_invite_code(text) from public, anon, authenticated;

revoke all on function public.is_couple_member(uuid) from public;
grant execute on function public.is_couple_member(uuid) to authenticated;

revoke all on function public.create_couple_space(text, date, text) from public, anon;
grant execute on function public.create_couple_space(text, date, text) to authenticated;

revoke all on function public.join_couple_space(text) from public, anon;
grant execute on function public.join_couple_space(text) to authenticated;

revoke all on function public.regenerate_invitation(text) from public, anon;
grant execute on function public.regenerate_invitation(text) to authenticated;

revoke all on function public.disconnect_couple_space() from public, anon;
grant execute on function public.disconnect_couple_space() to authenticated;
