import { I18N } from '../i18n.js';
import { supabase } from '../supabase.js';
import { setButtonLoading, showToast } from '../ui.js';
import {
  calculateQuizScore,
  createGameSessionWithQuestions,
  loadGameSessionBundle,
} from './scoring.js';

export async function startGuessFavoriteBuilder({ container, coupleSpaceId, userId, onCreated }) {
  container.textContent = '';

  const form = document.createElement('form');
  form.className = 'card auth-form';

  const heading = document.createElement('h2');
  heading.className = 'page-header__title';
  heading.textContent = 'Buat 3 Pertanyaan Tebak Favoritku';

  const pairs = [0, 1, 2].map((idx) => {
    const wrap = document.createElement('div');
    wrap.className = 'auth-form';
    wrap.style.paddingTop = 'var(--space-2)';
    wrap.style.borderTop = '1px solid var(--rose-soft)';

    const qInput = document.createElement('input');
    qInput.type = 'text';
    qInput.className = 'input';
    qInput.required = true;
    qInput.maxLength = 200;
    qInput.placeholder = `Pertanyaan ${idx + 1} (mis. Makanan favoritku?)`;

    const aInput = document.createElement('input');
    aInput.type = 'text';
    aInput.className = 'input';
    aInput.required = true;
    aInput.maxLength = 200;
    aInput.placeholder = `Jawaban benar ${idx + 1}`;

    wrap.append(qInput, aInput);
    return { wrap, qInput, aInput };
  });

  const submitBtn = document.createElement('button');
  submitBtn.type = 'submit';
  submitBtn.className = 'btn btn-primary';
  submitBtn.textContent = 'Buat Sesi Tebak Favoritku';

  form.append(heading, ...pairs.map((p) => p.wrap), submitBtn);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const questions = [];
    for (const p of pairs) {
      const prompt = p.qInput.value.trim();
      const expected = p.aInput.value.trim();
      if (!prompt || !expected) {
        showToast({ message: 'Isi seluruh pertanyaan dan jawaban benar.', type: 'error' });
        return;
      }
      questions.push({
        prompt,
        options: { creator_id: userId, correct_answer: expected },
      });
    }

    setButtonLoading(submitBtn, true);
    const { session, error } = await createGameSessionWithQuestions({
      coupleSpaceId,
      userId,
      gameType: 'guess_favorite',
      status: 'waiting',
      questions,
    });
    setButtonLoading(submitBtn, false);

    if (error || !session) {
      showToast({ message: I18N.auth.errors.generic, type: 'error' });
      return;
    }

    await onCreated(session);
  });

  container.appendChild(form);
}

export async function renderGuessFavoriteSession({ container, session, ctx, onRefresh }) {
  container.textContent = '';
  const { questions, answers } = await loadGameSessionBundle(session.id);

  const isCreator = session.created_by === ctx.currentUserId;
  const guesserAnswers = new Map();
  for (const row of answers) {
    if (row.author_id !== session.created_by) {
      guesserAnswers.set(row.question_id, row.answer);
    }
  }

  const guessComplete = questions.length > 0 && questions.every((q) => guesserAnswers.has(q.id));

  if (guessComplete) {
    if (session.status !== 'finished') {
      await supabase.from('game_sessions').update({ status: 'finished' }).eq('id', session.id);
      session.status = 'finished';
    }

    const score = calculateQuizScore(
      questions.map((q) => ({
        guess: guesserAnswers.get(q.id),
        expected: q.options?.correct_answer,
      }))
    );

    const summary = document.createElement('section');
    summary.className = 'card game-score-card';
    const title = document.createElement('h2');
    title.className = 'page-header__title';
    title.textContent = `Skor Tebakan: ${score.correct}/${score.total} (${score.percentage}%)`;
    summary.appendChild(title);
    container.appendChild(summary);

    const list = document.createElement('div');
    list.className = 'game-compare-list';
    questions.forEach((q, idx) => {
      const card = document.createElement('article');
      card.className = 'card game-compare-item';
      const p = document.createElement('h3');
      p.textContent = `${idx + 1}. ${q.prompt}`;
      const d = document.createElement('p');
      d.className = 'field-hint';
      d.textContent = `Jawaban benar: ${q.options?.correct_answer || ''} · Tebakan: ${guesserAnswers.get(q.id) || ''}`;
      card.append(p, d);
      list.appendChild(card);
    });
    container.appendChild(list);
    return;
  }

  if (isCreator) {
    const waitCard = document.createElement('div');
    waitCard.className = 'card';
    const msg = document.createElement('p');
    msg.textContent = I18N.games.waitingPartner;
    waitCard.appendChild(msg);
    container.appendChild(waitCard);
    return;
  }

  const form = document.createElement('form');
  form.className = 'auth-form';

  const inputs = questions.map((q, idx) => {
    const card = document.createElement('div');
    card.className = 'card field';
    const label = document.createElement('label');
    label.className = 'field-label';
    label.htmlFor = `gf-${q.id}`;
    label.textContent = `${idx + 1}. ${q.prompt}`;
    const input = document.createElement('input');
    input.id = `gf-${q.id}`;
    input.type = 'text';
    input.className = 'input';
    input.required = true;
    input.maxLength = 200;
    card.append(label, input);
    form.appendChild(card);
    return { questionId: q.id, input };
  });

  const submitBtn = document.createElement('button');
  submitBtn.type = 'submit';
  submitBtn.className = 'btn btn-primary';
  submitBtn.textContent = 'Kirim Tebakan';
  form.appendChild(submitBtn);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const rows = [];
    for (const item of inputs) {
      const ans = item.input.value.trim();
      if (!ans) {
        showToast({ message: 'Isi semua tebakan terlebih dahulu.', type: 'error' });
        return;
      }
      rows.push({
        session_id: session.id,
        question_id: item.questionId,
        author_id: ctx.currentUserId,
        answer: ans,
      });
    }

    setButtonLoading(submitBtn, true);
    const { error } = await supabase.from('game_answers').upsert(rows, {
      onConflict: 'question_id,author_id',
    });
    if (!error) {
      await supabase.from('game_sessions').update({ status: 'finished' }).eq('id', session.id);
    }
    setButtonLoading(submitBtn, false);

    if (error) {
      showToast({ message: I18N.auth.errors.generic, type: 'error' });
      return;
    }

    await onRefresh();
  });

  container.appendChild(form);
}
