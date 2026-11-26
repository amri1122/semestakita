-- ============================================================================
-- Migration 008: Realtime Synchronization & In-App Notifications
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Notification Preferences on Profiles
-- ----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists notification_preferences jsonb not null default '{
    "new_memory": true,
    "new_letter": true,
    "special_day_soon": true,
    "bucket_done": true,
    "question_answered": true,
    "game_started": true,
    "surprise_received": true,
    "new_comment": true
  }'::jsonb;

-- ----------------------------------------------------------------------------
-- 2. Notifications Table & RLS (No sensitive content in payload)
-- ----------------------------------------------------------------------------
create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  recipient_id uuid not null references auth.users(id) on delete cascade,
  actor_id uuid references auth.users(id) on delete set null,
  type text not null check (
    type in (
      'new_memory',
      'new_letter',
      'special_day_soon',
      'bucket_done',
      'question_answered',
      'game_started',
      'surprise_received',
      'new_comment'
    )
  ),
  payload jsonb not null default '{}'::jsonb,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists notifications_recipient_idx
  on public.notifications (recipient_id, is_read, created_at desc);

create unique index if not exists notifications_special_day_once_per_day_idx
  on public.notifications (
    recipient_id,
    (payload ->> 'special_day_id'),
    (payload ->> 'occurrence_date')
  )
  where (type = 'special_day_soon');

-- Guard UPDATE so recipients can only toggle is_read
create or replace function public.guard_notifications_update_read_only()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.couple_space_id is distinct from old.couple_space_id
     or new.recipient_id is distinct from old.recipient_id
     or new.actor_id is distinct from old.actor_id
     or new.type is distinct from old.type
     or new.payload is distinct from old.payload
     or new.created_at is distinct from old.created_at then
    raise exception 'notification_immutable' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_notifications_update_read_only on public.notifications;
create trigger trg_guard_notifications_update_read_only
  before update on public.notifications
  for each row
  execute function public.guard_notifications_update_read_only();

alter table public.notifications enable row level security;

drop policy if exists "notifications_select_recipient" on public.notifications;
create policy "notifications_select_recipient"
  on public.notifications
  for select
  to authenticated
  using (
    recipient_id = auth.uid()
    and public.is_couple_member(couple_space_id)
  );

drop policy if exists "notifications_update_recipient_read" on public.notifications;
create policy "notifications_update_recipient_read"
  on public.notifications
  for update
  to authenticated
  using (
    recipient_id = auth.uid()
    and public.is_couple_member(couple_space_id)
  )
  with check (
    recipient_id = auth.uid()
    and public.is_couple_member(couple_space_id)
  );

-- ----------------------------------------------------------------------------
-- 3. Internal Notification Emitter (respects partner preferences)
-- ----------------------------------------------------------------------------
create or replace function public._notify_user_if_enabled(
  p_couple_space_id uuid,
  p_recipient_id uuid,
  p_actor_id uuid,
  p_type text,
  p_payload jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prefs jsonb;
  v_enabled boolean;
begin
  if p_recipient_id is null then
    return;
  end if;

  select p.notification_preferences
  into v_prefs
  from public.profiles p
  where p.id = p_recipient_id;

  v_enabled := coalesce((v_prefs ->> p_type)::boolean, true);
  if not v_enabled then
    return;
  end if;

  insert into public.notifications (couple_space_id, recipient_id, actor_id, type, payload)
  values (p_couple_space_id, p_recipient_id, p_actor_id, p_type, coalesce(p_payload, '{}'::jsonb))
  on conflict do nothing;
end;
$$;

create or replace function public._notify_partner(
  p_couple_space_id uuid,
  p_actor_id uuid,
  p_type text,
  p_payload jsonb default '{}'::jsonb
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_partner_id uuid;
begin
  select cm.user_id
  into v_partner_id
  from public.couple_members cm
  where cm.couple_space_id = p_couple_space_id
    and cm.left_at is null
    and cm.user_id is distinct from p_actor_id
  limit 1;

  if v_partner_id is not null then
    perform public._notify_user_if_enabled(
      p_couple_space_id,
      v_partner_id,
      p_actor_id,
      p_type,
      p_payload
    );
  end if;
end;
$$;

revoke all on function public._notify_user_if_enabled(uuid, uuid, uuid, text, jsonb) from public, anon, authenticated;
revoke all on function public._notify_partner(uuid, uuid, text, jsonb) from public, anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. Triggers (IDs and short non-sensitive labels only)
-- ----------------------------------------------------------------------------
create or replace function public._trg_notify_new_memory()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._notify_partner(
    new.couple_space_id,
    new.uploaded_by,
    'new_memory',
    jsonb_build_object('memory_id', new.id, 'media_type', new.media_type)
  );
  return new;
end;
$$;

drop trigger if exists trg_notify_new_memory on public.memories;
create trigger trg_notify_new_memory
  after insert on public.memories
  for each row
  execute function public._trg_notify_new_memory();

create or replace function public._trg_notify_new_letter()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'sent' and (tg_op = 'INSERT' or old.status is distinct from 'sent') then
    perform public._notify_user_if_enabled(
      new.couple_space_id,
      new.recipient_id,
      new.sender_id,
      'new_letter',
      jsonb_build_object('letter_id', new.id)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notify_new_letter on public.love_letters;
create trigger trg_notify_new_letter
  after insert or update on public.love_letters
  for each row
  execute function public._trg_notify_new_letter();

create or replace function public._trg_notify_bucket_done()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor uuid := coalesce(auth.uid(), new.created_by);
begin
  if new.is_done = true and old.is_done = false then
    perform public._notify_partner(
      new.couple_space_id,
      v_actor,
      'bucket_done',
      jsonb_build_object('bucket_item_id', new.id, 'category', new.category)
    );
  end if;
  return new;
end;
$$;

drop trigger if exists trg_notify_bucket_done on public.bucket_items;
create trigger trg_notify_bucket_done
  after update on public.bucket_items
  for each row
  execute function public._trg_notify_bucket_done();

create or replace function public._trg_notify_question_answered()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_dq record;
  v_partner_answered boolean;
begin
  select dq.couple_space_id, dq.question_date
  into v_dq
  from public.daily_questions dq
  where dq.id = new.daily_question_id;

  if not found then
    return new;
  end if;

  select exists (
    select 1
    from public.question_answers qa
    where qa.daily_question_id = new.daily_question_id
      and qa.author_id <> new.author_id
  ) into v_partner_answered;

  if not v_partner_answered then
    perform public._notify_partner(
      v_dq.couple_space_id,
      new.author_id,
      'question_answered',
      jsonb_build_object('daily_question_id', new.daily_question_id, 'question_date', v_dq.question_date)
    );
  end if;

  return new;
end;
$$;

drop trigger if exists trg_notify_question_answered on public.question_answers;
create trigger trg_notify_question_answered
  after insert on public.question_answers
  for each row
  execute function public._trg_notify_question_answered();

create or replace function public._trg_notify_game_started()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._notify_partner(
    new.couple_space_id,
    new.created_by,
    'game_started',
    jsonb_build_object('session_id', new.id, 'game_type', new.game_type)
  );
  return new;
end;
$$;

drop trigger if exists trg_notify_game_started on public.game_sessions;
create trigger trg_notify_game_started
  after insert on public.game_sessions
  for each row
  execute function public._trg_notify_game_started();

create or replace function public._trg_notify_surprise_received()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._notify_user_if_enabled(
    new.couple_space_id,
    new.recipient_id,
    new.sender_id,
    'surprise_received',
    jsonb_build_object('surprise_id', new.id, 'category', new.category)
  );
  return new;
end;
$$;

drop trigger if exists trg_notify_surprise_received on public.surprises;
create trigger trg_notify_surprise_received
  after insert on public.surprises
  for each row
  execute function public._trg_notify_surprise_received();

create or replace function public._trg_notify_new_comment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public._notify_partner(
    new.couple_space_id,
    new.author_id,
    'new_comment',
    jsonb_build_object('memory_id', new.memory_id, 'comment_id', new.id)
  );
  return new;
end;
$$;

drop trigger if exists trg_notify_new_comment on public.memory_comments;
create trigger trg_notify_new_comment
  after insert on public.memory_comments
  for each row
  execute function public._trg_notify_new_comment();

-- ----------------------------------------------------------------------------
-- 5. Scheduled Special-Day Reminders (run daily via pg_cron or Edge Function)
-- ----------------------------------------------------------------------------
create or replace function public.dispatch_special_day_reminders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row record;
  v_today date;
  v_target_year integer;
  v_occ_month integer;
  v_occ_day integer;
  v_max_day integer;
  v_occ_date date;
  v_member record;
  v_inserted integer := 0;
begin
  for v_row in
    select sd.id, sd.couple_space_id, sd.category, sd.event_date, sd.recurs_yearly, sd.reminder_days, cs.timezone
    from public.special_days sd
    join public.couple_spaces cs on cs.id = sd.couple_space_id
  loop
    v_today := (now() at time zone coalesce(nullif(v_row.timezone, ''), 'Asia/Jakarta'))::date;

    if not v_row.recurs_yearly then
      v_occ_date := v_row.event_date;
    else
      v_occ_month := extract(month from v_row.event_date)::integer;
      v_occ_day := extract(day from v_row.event_date)::integer;
      v_target_year := extract(year from v_today)::integer;

      -- Check current year occurrence, or next year if already passed
      v_max_day := extract(day from (date_trunc('month', make_date(v_target_year, v_occ_month, 1)) + interval '1 month - 1 day'))::integer;
      v_occ_date := make_date(v_target_year, v_occ_month, least(v_occ_day, v_max_day));

      if v_occ_date < v_today then
        v_target_year := v_target_year + 1;
        v_max_day := extract(day from (date_trunc('month', make_date(v_target_year, v_occ_month, 1)) + interval '1 month - 1 day'))::integer;
        v_occ_date := make_date(v_target_year, v_occ_month, least(v_occ_day, v_max_day));
      end if;
    end if;

    if (v_occ_date - v_today) = v_row.reminder_days then
      for v_member in
        select cm.user_id
        from public.couple_members cm
        where cm.couple_space_id = v_row.couple_space_id
          and cm.left_at is null
      loop
        perform public._notify_user_if_enabled(
          v_row.couple_space_id,
          v_member.user_id,
          null,
          'special_day_soon',
          jsonb_build_object(
            'special_day_id', v_row.id,
            'category', v_row.category,
            'occurrence_date', v_occ_date::text,
            'days_left', v_row.reminder_days
          )
        );
        v_inserted := v_inserted + 1;
      end loop;
    end if;
  end loop;

  return v_inserted;
end;
$$;

revoke all on function public.dispatch_special_day_reminders() from public, anon, authenticated;

-- Optional pg_cron schedule (uncomment if pg_cron extension is enabled on your Supabase plan):
-- select cron.schedule(
--   'daily-special-day-reminders',
--   '5 0 * * *',
--   $$select public.dispatch_special_day_reminders();$$
-- );

-- ----------------------------------------------------------------------------
-- 6. Enable Supabase Realtime Publication
-- ----------------------------------------------------------------------------
do $$
declare
  v_table text;
  v_tables text[] := array[
    'memories',
    'memory_comments',
    'game_sessions',
    'game_answers',
    'notifications',
    'bucket_items',
    'question_answers',
    'daily_messages'
  ];
begin
  foreach v_table in array v_tables loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    exception when duplicate_object then
      null;
    end;
  end loop;
end;
$$;
