-- ============================================================================
-- RLS & Concurrency/Constraint Verification Tests for Couple Space
-- Run inside a transaction in Supabase SQL Editor or psql; rolls back cleanly.
-- ============================================================================

begin;

do $$
declare
  v_user_1 uuid := '11111111-1111-4111-8111-111111111111';
  v_user_2 uuid := '22222222-2222-4222-8222-222222222222';
  v_user_3 uuid := '33333333-3333-4333-8333-333333333333';
  v_create_res jsonb;
  v_join_res jsonb;
  v_regen_res jsonb;
  v_code text;
  v_old_code text;
  v_space_id uuid;
  v_count integer;
begin
  -- 1. Seed three test auth users (trigger auto-creates profiles)
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_user_meta_data, created_at, updated_at)
  values
    (v_user_1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'u1@example.test', 'x', '{"display_name":"Pengguna Satu"}'::jsonb, now(), now()),
    (v_user_2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'u2@example.test', 'x', '{"display_name":"Pengguna Dua"}'::jsonb, now(), now()),
    (v_user_3, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'u3@example.test', 'x', '{"display_name":"Pengguna Tiga"}'::jsonb, now(), now())
  on conflict (id) do nothing;

  select count(*) into v_count from public.profiles where id in (v_user_1, v_user_2, v_user_3);
  if v_count <> 3 then
    raise exception 'Expected 3 auto-created profiles, got %', v_count;
  end if;

  -- 2. User 1 creates a couple space
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_1::text, 'role', 'authenticated')::text, true);

  v_create_res := public.create_couple_space('Ruang Uji', date '2024-02-14');
  if coalesce((v_create_res ->> 'ok')::boolean, false) is not true then
    raise exception 'create_couple_space failed: %', v_create_res;
  end if;

  v_space_id := (v_create_res ->> 'couple_space_id')::uuid;
  v_old_code := v_create_res ->> 'code';

  if v_old_code !~ '^[23456789ABCDEFGHJKMNPQRSTUVWXYZ]{10}$' then
    raise exception 'Invalid code format returned: %', v_old_code;
  end if;

  -- 3. Regenerate code and verify old code becomes invalid
  v_regen_res := public.regenerate_invitation();
  if coalesce((v_regen_res ->> 'ok')::boolean, false) is not true then
    raise exception 'regenerate_invitation failed: %', v_regen_res;
  end if;
  v_code := v_regen_res ->> 'code';

  -- 4. Non-member (User 3) CANNOT read the couple space, members, invitations, or User 1 profile
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_3::text, 'role', 'authenticated')::text, true);

  select count(*) into v_count from public.couple_spaces where id = v_space_id;
  if v_count <> 0 then
    raise exception 'RLS failure: non-member read couple_spaces';
  end if;

  select count(*) into v_count from public.couple_members where couple_space_id = v_space_id;
  if v_count <> 0 then
    raise exception 'RLS failure: non-member read couple_members';
  end if;

  select count(*) into v_count from public.invitations where couple_space_id = v_space_id;
  if v_count <> 0 then
    raise exception 'RLS failure: non-member read invitations';
  end if;

  select count(*) into v_count from public.profiles where id = v_user_1;
  if v_count <> 0 then
    raise exception 'RLS failure: non-member read User 1 profile';
  end if;

  -- Old regenerated code must return invalid
  v_join_res := public.join_couple_space(v_old_code);
  if (v_join_res ->> 'error') <> 'invalid' then
    raise exception 'Expected revoked code to return invalid, got %', v_join_res;
  end if;

  -- 5. User 2 joins with the active code
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_2::text, 'role', 'authenticated')::text, true);
  v_join_res := public.join_couple_space(v_code);
  if coalesce((v_join_res ->> 'ok')::boolean, false) is not true then
    raise exception 'User 2 join failed: %', v_join_res;
  end if;

  -- User 2 can now read the space and User 1 profile
  select count(*) into v_count from public.couple_spaces where id = v_space_id;
  if v_count <> 1 then
    raise exception 'Partner should read couple_spaces';
  end if;

  select count(*) into v_count from public.profiles where id = v_user_1;
  if v_count <> 1 then
    raise exception 'Partner should read partner profile';
  end if;

  -- 6. User 3 tries the already-used code -> must return 'used'
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_3::text, 'role', 'authenticated')::text, true);
  v_join_res := public.join_couple_space(v_code);
  if (v_join_res ->> 'error') <> 'used' then
    raise exception 'Expected used error, got %', v_join_res;
  end if;

  -- 7. Third user cannot join a full space even with a valid unused invitation
  reset role;
  insert into public.invitations (couple_space_id, code_hash, created_by, expires_at)
  values (v_space_id, public._hash_invite_code('ABCDEFGHJK'), v_user_1, now() + interval '1 day');

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_3::text, 'role', 'authenticated')::text, true);
  v_join_res := public.join_couple_space('ABCDEFGHJK');
  if (v_join_res ->> 'error') <> 'full' then
    raise exception 'Expected full error for 3rd user, got %', v_join_res;
  end if;

  -- Direct insert trigger guard test
  reset role;
  begin
    insert into public.couple_members (couple_space_id, user_id) values (v_space_id, v_user_3);
    raise exception 'Trigger failed to block 3rd active member';
  exception when others then
    if sqlerrm <> 'space_full' then
      raise;
    end if;
  end;

  -- 8. Expired code returns 'expired'
  insert into public.invitations (couple_space_id, code_hash, created_by, expires_at)
  values (v_space_id, public._hash_invite_code('ZZZZZZZZZZ'), v_user_1, now() - interval '1 minute');

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_3::text, 'role', 'authenticated')::text, true);
  v_join_res := public.join_couple_space('ZZZZZZZZZZ');
  if (v_join_res ->> 'error') <> 'expired' then
    raise exception 'Expected expired error, got %', v_join_res;
  end if;

  -- 9. User 1 already_in_space check & disconnect check
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_1::text, 'role', 'authenticated')::text, true);
  v_join_res := public.join_couple_space('ZZZZZZZZZZ');
  if (v_join_res ->> 'error') <> 'already_in_space' then
    raise exception 'Expected already_in_space error, got %', v_join_res;
  end if;

  perform set_config('request.jwt.claims', json_build_object('sub', v_user_2::text, 'role', 'authenticated')::text, true);
  if coalesce((public.disconnect_couple_space() ->> 'ok')::boolean, false) is not true then
    raise exception 'disconnect_couple_space failed';
  end if;

  select count(*) into v_count from public.couple_spaces where id = v_space_id;
  if v_count <> 0 then
    raise exception 'RLS failure: disconnected member still read couple_spaces';
  end if;

  raise notice 'ALL RLS AND COUPLE SPACE TESTS PASSED';
end;
$$;

rollback;
