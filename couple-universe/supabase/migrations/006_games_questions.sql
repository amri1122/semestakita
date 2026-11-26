-- ============================================================================
-- Migration 006: Mini Games & Daily Questions
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Question Bank (global + couple-custom)
-- ----------------------------------------------------------------------------
create table if not exists public.question_bank (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid references public.couple_spaces(id) on delete cascade,
  category text not null check (category in ('memories', 'dreams', 'preferences', 'appreciation', 'fun', 'reflection')),
  body text not null check (char_length(trim(body)) between 1 and 500),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists question_bank_scope_cat_idx
  on public.question_bank (couple_space_id, category);

alter table public.question_bank enable row level security;

drop policy if exists "question_bank_select_global_or_member" on public.question_bank;
create policy "question_bank_select_global_or_member"
  on public.question_bank
  for select
  to authenticated
  using (
    couple_space_id is null
    or public.is_couple_member(couple_space_id)
  );

drop policy if exists "question_bank_insert_custom_member" on public.question_bank;
create policy "question_bank_insert_custom_member"
  on public.question_bank
  for insert
  to authenticated
  with check (
    couple_space_id is not null
    and public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  );

drop policy if exists "question_bank_update_author" on public.question_bank;
create policy "question_bank_update_author"
  on public.question_bank
  for update
  to authenticated
  using (
    couple_space_id is not null
    and public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  )
  with check (
    couple_space_id is not null
    and public.is_couple_member(couple_space_id)
  );

drop policy if exists "question_bank_delete_author" on public.question_bank;
create policy "question_bank_delete_author"
  on public.question_bank
  for delete
  to authenticated
  using (
    couple_space_id is not null
    and public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  );

-- ----------------------------------------------------------------------------
-- 2. Daily Questions & Answers
-- ----------------------------------------------------------------------------
create table if not exists public.daily_questions (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  question_id uuid not null references public.question_bank(id) on delete restrict,
  question_date date not null,
  created_at timestamptz not null default now(),
  constraint daily_questions_one_per_day unique (couple_space_id, question_date)
);

alter table public.daily_questions enable row level security;

drop policy if exists "daily_questions_select_member" on public.daily_questions;
create policy "daily_questions_select_member"
  on public.daily_questions
  for select
  to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "daily_questions_insert_member" on public.daily_questions;
create policy "daily_questions_insert_member"
  on public.daily_questions
  for insert
  to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and exists (
      select 1
      from public.question_bank qb
      where qb.id = question_id
        and (qb.couple_space_id is null or qb.couple_space_id = couple_space_id)
    )
  );

create table if not exists public.question_answers (
  id uuid primary key default gen_random_uuid(),
  daily_question_id uuid not null references public.daily_questions(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 500),
  created_at timestamptz not null default now(),
  constraint question_answers_one_per_author unique (daily_question_id, author_id)
);

-- Helper used inside RLS to avoid infinite self-recursion on question_answers
create or replace function public.has_answered_daily_question(p_daily_question_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.question_answers qa
    where qa.daily_question_id = p_daily_question_id
      and qa.author_id = auth.uid()
  );
$$;

revoke all on function public.has_answered_daily_question(uuid) from public;
grant execute on function public.has_answered_daily_question(uuid) to authenticated;

alter table public.question_answers enable row level security;

-- Member can read partner's answer ONLY if they have also answered the same question
drop policy if exists "question_answers_select_after_answering" on public.question_answers;
create policy "question_answers_select_after_answering"
  on public.question_answers
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.daily_questions dq
      where dq.id = question_answers.daily_question_id
        and public.is_couple_member(dq.couple_space_id)
    )
    and (
      author_id = auth.uid()
      or public.has_answered_daily_question(question_answers.daily_question_id)
    )
  );

drop policy if exists "question_answers_insert_member" on public.question_answers;
create policy "question_answers_insert_member"
  on public.question_answers
  for insert
  to authenticated
  with check (
    author_id = auth.uid()
    and exists (
      select 1
      from public.daily_questions dq
      where dq.id = question_answers.daily_question_id
        and public.is_couple_member(dq.couple_space_id)
    )
  );

-- Atomic assignment of today's question so both partners always see the same row
create or replace function public.get_or_assign_daily_question(p_date date)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_space_id uuid;
  v_existing_id uuid;
  v_picked_qid uuid;
begin
  if v_user_id is null then
    return null;
  end if;

  select cm.couple_space_id
  into v_space_id
  from public.couple_members cm
  where cm.user_id = v_user_id
    and cm.left_at is null
  limit 1;

  if v_space_id is null then
    return null;
  end if;

  select dq.id
  into v_existing_id
  from public.daily_questions dq
  where dq.couple_space_id = v_space_id
    and dq.question_date = p_date;

  if v_existing_id is not null then
    return v_existing_id;
  end if;

  -- Prefer an unused question from global or couple bank
  select qb.id
  into v_picked_qid
  from public.question_bank qb
  where (qb.couple_space_id is null or qb.couple_space_id = v_space_id)
    and not exists (
      select 1
      from public.daily_questions dq
      where dq.couple_space_id = v_space_id
        and dq.question_id = qb.id
    )
  order by random()
  limit 1;

  if v_picked_qid is null then
    select qb.id
    into v_picked_qid
    from public.question_bank qb
    where qb.couple_space_id is null or qb.couple_space_id = v_space_id
    order by random()
    limit 1;
  end if;

  if v_picked_qid is null then
    return null;
  end if;

  insert into public.daily_questions (couple_space_id, question_id, question_date)
  values (v_space_id, v_picked_qid, p_date)
  on conflict (couple_space_id, question_date) do nothing;

  select dq.id
  into v_existing_id
  from public.daily_questions dq
  where dq.couple_space_id = v_space_id
    and dq.question_date = p_date;

  return v_existing_id;
end;
$$;

revoke all on function public.get_or_assign_daily_question(date) from public, anon;
grant execute on function public.get_or_assign_daily_question(date) to authenticated;

-- ----------------------------------------------------------------------------
-- 3. Mini Game Sessions, Questions & Answers
-- ----------------------------------------------------------------------------
create table if not exists public.game_sessions (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  game_type text not null check (game_type in ('know_me', 'this_or_that', 'who_knows_better', 'topics', 'guess_favorite', 'daily_challenge')),
  status text not null default 'waiting' check (status in ('waiting', 'active', 'finished')),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists game_sessions_space_idx
  on public.game_sessions (couple_space_id, created_at desc);

alter table public.game_sessions enable row level security;

drop policy if exists "game_sessions_select_member" on public.game_sessions;
create policy "game_sessions_select_member"
  on public.game_sessions
  for select
  to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "game_sessions_insert_member" on public.game_sessions;
create policy "game_sessions_insert_member"
  on public.game_sessions
  for insert
  to authenticated
  with check (
    public.is_couple_member(couple_space_id)
    and created_by = auth.uid()
  );

drop policy if exists "game_sessions_update_member" on public.game_sessions;
create policy "game_sessions_update_member"
  on public.game_sessions
  for update
  to authenticated
  using (public.is_couple_member(couple_space_id))
  with check (public.is_couple_member(couple_space_id));

create table if not exists public.game_questions (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.game_sessions(id) on delete cascade,
  position integer not null check (position >= 1),
  prompt text not null check (char_length(trim(prompt)) between 1 and 500),
  options jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  constraint game_questions_unique_pos unique (session_id, position)
);

alter table public.game_questions enable row level security;

drop policy if exists "game_questions_select_member" on public.game_questions;
create policy "game_questions_select_member"
  on public.game_questions
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.game_sessions gs
      where gs.id = game_questions.session_id
        and public.is_couple_member(gs.couple_space_id)
    )
  );

drop policy if exists "game_questions_insert_member" on public.game_questions;
create policy "game_questions_insert_member"
  on public.game_questions
  for insert
  to authenticated
  with check (
    exists (
      select 1
      from public.game_sessions gs
      where gs.id = game_questions.session_id
        and public.is_couple_member(gs.couple_space_id)
    )
  );

create table if not exists public.game_answers (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.game_sessions(id) on delete cascade,
  question_id uuid not null references public.game_questions(id) on delete cascade,
  author_id uuid not null references auth.users(id) on delete cascade,
  answer text not null check (char_length(trim(answer)) between 1 and 500),
  created_at timestamptz not null default now(),
  constraint game_answers_unique_per_author unique (question_id, author_id)
);

create index if not exists game_answers_session_idx
  on public.game_answers (session_id, created_at asc);

alter table public.game_answers enable row level security;

drop policy if exists "game_answers_select_member" on public.game_answers;
create policy "game_answers_select_member"
  on public.game_answers
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.game_sessions gs
      where gs.id = game_answers.session_id
        and public.is_couple_member(gs.couple_space_id)
    )
  );

drop policy if exists "game_answers_insert_member" on public.game_answers;
create policy "game_answers_insert_member"
  on public.game_answers
  for insert
  to authenticated
  with check (
    author_id = auth.uid()
    and exists (
      select 1
      from public.game_sessions gs
      where gs.id = game_answers.session_id
        and public.is_couple_member(gs.couple_space_id)
    )
  );

drop policy if exists "game_answers_update_author" on public.game_answers;
create policy "game_answers_update_author"
  on public.game_answers
  for update
  to authenticated
  using (
    author_id = auth.uid()
    and exists (
      select 1
      from public.game_sessions gs
      where gs.id = game_answers.session_id
        and public.is_couple_member(gs.couple_space_id)
    )
  )
  with check (author_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 4. Challenge Bank, Daily Challenges & Completions
-- ----------------------------------------------------------------------------
create table if not exists public.challenge_bank (
  id uuid primary key default gen_random_uuid(),
  body text not null unique check (char_length(trim(body)) between 1 and 300),
  created_at timestamptz not null default now()
);

alter table public.challenge_bank enable row level security;

drop policy if exists "challenge_bank_select_auth" on public.challenge_bank;
create policy "challenge_bank_select_auth"
  on public.challenge_bank
  for select
  to authenticated
  using (true);

create table if not exists public.daily_challenges (
  id uuid primary key default gen_random_uuid(),
  couple_space_id uuid not null references public.couple_spaces(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 300),
  challenge_date date not null,
  created_at timestamptz not null default now(),
  constraint daily_challenges_one_per_day unique (couple_space_id, challenge_date)
);

alter table public.daily_challenges enable row level security;

drop policy if exists "daily_challenges_select_member" on public.daily_challenges;
create policy "daily_challenges_select_member"
  on public.daily_challenges
  for select
  to authenticated
  using (public.is_couple_member(couple_space_id));

drop policy if exists "daily_challenges_insert_member" on public.daily_challenges;
create policy "daily_challenges_insert_member"
  on public.daily_challenges
  for insert
  to authenticated
  with check (public.is_couple_member(couple_space_id));

create table if not exists public.challenge_completions (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.daily_challenges(id) on delete cascade,
  completed_by uuid not null references auth.users(id) on delete cascade,
  completed_at timestamptz not null default now(),
  constraint challenge_completions_unique_member unique (challenge_id, completed_by)
);

alter table public.challenge_completions enable row level security;

drop policy if exists "challenge_completions_select_member" on public.challenge_completions;
create policy "challenge_completions_select_member"
  on public.challenge_completions
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.daily_challenges dc
      where dc.id = challenge_completions.challenge_id
        and public.is_couple_member(dc.couple_space_id)
    )
  );

drop policy if exists "challenge_completions_insert_member" on public.challenge_completions;
create policy "challenge_completions_insert_member"
  on public.challenge_completions
  for insert
  to authenticated
  with check (
    completed_by = auth.uid()
    and exists (
      select 1
      from public.daily_challenges dc
      where dc.id = challenge_completions.challenge_id
        and public.is_couple_member(dc.couple_space_id)
    )
  );
