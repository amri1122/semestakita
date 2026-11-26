-- ============================================================================
-- RLS & Trigger Tests for Love Letters & Diary (Stage 5)
-- Run inside Supabase SQL Editor or psql; rolls back cleanly.
-- ============================================================================

begin;

do $$
declare
  v_user_1 uuid := '11111111-1111-4111-8111-111111111111';
  v_user_2 uuid := '22222222-2222-4222-8222-222222222222';
  v_space_id uuid;
  v_code text;
  v_letter_id uuid;
  v_diary_priv uuid;
  v_diary_shared uuid;
  v_inbox_row record;
  v_count integer;
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, raw_user_meta_data, created_at, updated_at)
  values
    (v_user_1, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'a@example.test', 'x', '{"display_name":"Andi"}'::jsonb, now(), now()),
    (v_user_2, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'b@example.test', 'x', '{"display_name":"Bela"}'::jsonb, now(), now())
  on conflict (id) do nothing;

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_1::text, 'role', 'authenticated')::text, true);

  select (res ->> 'couple_space_id')::uuid, res ->> 'code'
  into v_space_id, v_code
  from (select public.create_couple_space('Ruang Surat', date '2024-02-14') as res) t;

  perform set_config('request.jwt.claims', json_build_object('sub', v_user_2::text, 'role', 'authenticated')::text, true);
  perform public.join_couple_space(v_code);

  -- 1. User 1 sends a letter scheduled for tomorrow
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_1::text, 'role', 'authenticated')::text, true);
  insert into public.love_letters (couple_space_id, sender_id, recipient_id, title, body, status, opens_at)
  values (v_space_id, v_user_1, v_user_2, 'Rahasia Besok', 'Isi surat besok', 'sent', now() + interval '1 day')
  returning id into v_letter_id;

  -- Direct table SELECT by recipient must return 0 rows
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_2::text, 'role', 'authenticated')::text, true);
  select count(*) into v_count from public.love_letters where id = v_letter_id;
  if v_count <> 0 then
    raise exception 'RLS failure: recipient read locked letter directly';
  end if;

  -- letters_inbox() must return id, sender_name, opens_at, is_locked=true, and NULL title/body
  select * into v_inbox_row from public.letters_inbox() where id = v_letter_id;
  if v_inbox_row.is_locked is not true or v_inbox_row.title is not null or v_inbox_row.body is not null then
    raise exception 'letters_inbox leaked locked letter content: %', v_inbox_row;
  end if;

  -- 2. Private vs shared diary & visibility immutability
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_1::text, 'role', 'authenticated')::text, true);
  insert into public.diary_entries (couple_space_id, author_id, entry_date, mood, title, body, visibility)
  values
    (v_space_id, v_user_1, current_date, 'calm', 'Catatan Pribadi', 'Hanya aku', 'private')
  returning id into v_diary_priv;

  insert into public.diary_entries (couple_space_id, author_id, entry_date, mood, title, body, visibility)
  values
    (v_space_id, v_user_1, current_date, 'grateful', 'Catatan Bersama', 'Untuk berdua', 'shared')
  returning id into v_diary_shared;

  -- Changing visibility shared -> private must fail
  begin
    update public.diary_entries set visibility = 'private' where id = v_diary_shared;
    raise exception 'Trigger failed to block visibility change';
  exception when others then
    if sqlerrm <> 'diary_visibility_immutable' then
      raise;
    end if;
  end;

  -- Partner cannot read private diary entry
  perform set_config('request.jwt.claims', json_build_object('sub', v_user_2::text, 'role', 'authenticated')::text, true);
  select count(*) into v_count from public.diary_entries where id = v_diary_priv;
  if v_count <> 0 then
    raise exception 'RLS failure: partner read private diary entry';
  end if;

  -- Partner CAN read shared diary entry and comment on it
  select count(*) into v_count from public.diary_entries where id = v_diary_shared;
  if v_count <> 1 then
    raise exception 'Partner should read shared diary entry';
  end if;

  insert into public.diary_comments (entry_id, couple_space_id, author_id, body)
  values (v_diary_shared, v_space_id, v_user_2, 'Terima kasih sudah berbagi.');

  raise notice 'ALL STAGE 5 LETTERS & DIARY RLS TESTS PASSED';
end;
$$;

rollback;
