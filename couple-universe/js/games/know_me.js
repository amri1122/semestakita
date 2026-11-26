import { I18N } from '../i18n.js';
import { supabase } from '../supabase.js';
import { setButtonLoading, showToast } from '../ui.js';
import {
  calculateQuizScore,
  createGameSessionWithQuestions,
  loadGameSessionBundle,
  safeJsonParse,
} from './scoring.js';

const KNOW_ME_PROMPTS = [
  'Minuman favorit saat sedang ingin menenangkan diri?',
  'Hal kecil yang paling cepat membuat suasana hati membaik?',
  'Kebiasaan sebelum tidur yang jarang terlewat?',
  'Tempat impian untuk berlibur santai selama seminggu?',
  'Makanan rumahan yang selalu dirindukan?',
];

export async function startKnowMeSession({ coupleSpaceId, userId }) {
  return createGameSessionWithQuestions({
    coupleSpaceId,
    userId,
    gameType: 'know_me',
    status: 'waiting',
    questions: KNOW_ME_PROMPTS.map((prompt) => ({ prompt, options: {} })),
  });
}

export async function renderKnowMeSession({ container, session, ctx, onRefresh }) {
  container.textContent = '';
  const { questions, answers } = await loadGameSessionBundle(session.id);

  const myAnswers = new Map();
  const partnerAnswers = new Map();

  for (const row of answers) {
    const parsed = safeJsonParse(row.answer, { self: '', guess: '' });
    if (row.author_id === ctx.currentUserId) {
      myAnswers.set(row.question_id, parsed);
    } else {
      partnerAnswers.set(row.question_id, parsed);
    }
  }

  const myComplete = questions.length > 0 && questions.every((q) => myAnswers.has(q.id));
  const partnerComplete = questions.length > 0 && questions.every((q) => partnerAnswers.has(q.id));

  if (myComplete && partnerComplete) {
    if (session.status !== 'finished') {
      await supabase.from('game_sessions').update({ status: 'finished' }).eq('id', session.id);
      session.status = 'finished';
    }

    const myGuessItems = questions.map((q) => ({
      guess: myAnswers.get(q.id)?.guess,
      expected: partnerAnswers.get(q.id)?.self,
    }));
    const partnerGuessItems = questions.map((q) => ({
      guess: partnerAnswers.get(q.id)?.guess,
      expected: myAnswers.get(q.id)?.self,
    }));

    const myScore = calculateQuizScore(myGuessItems);
    const partnerScore = calculateQuizScore(partnerGuessItems);

    const summary = document.createElement('section');
    summary.className = 'card game-score-card';

    const title = document.createElement('h2');
    title.className = 'page-header__title';
    title.textContent = `Skor: Kamu ${myScore.correct}/${myScore.total} · ${ctx.partnerName} ${partnerScore.correct}/${partnerScore.total}`;
    summary.appendChild(title);
    container.appendChild(summary);

    const list = document.createElement('div');
    list.className = 'game-compare-list';

    questions.forEach((q, idx) => {
      const mine = myAnswers.get(q.id);
      const theirs = partnerAnswers.get(q.id);

      const card = document.createElement('article');
      card.className = 'card game-compare-item';

      const promptEl = document.createElement('h3');
      promptEl.textContent = `${idx + 1}. ${q.prompt}`;

      const rowA = document.createElement('p');
      rowA.className = 'field-hint';
      rowA.textContent = `Jawabanmu: ${mine.self} · Tebakan ${ctx.partnerName}: ${theirs.guess}`;

      const rowB = document.createElement('p');
      rowB.className = 'field-hint';
      rowB.textContent = `Jawaban ${ctx.partnerName}: ${theirs.self} · Tebakanmu: ${mine.guess}`;

      card.append(promptEl, rowA, rowB);
      list.appendChild(card);
    });

    container.appendChild(list);
    return;
  }

  if (myComplete && !partnerComplete) {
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
    card.className = 'card auth-form';

    const prompt = document.createElement('h3');
    prompt.textContent = `${idx + 1}. ${q.prompt}`;

    const selfField = document.createElement('div');
    selfField.className = 'field';
    const selfLbl = document.createElement('label');
    selfLbl.className = 'field-label';
    selfLbl.htmlFor = `km-self-${q.id}`;
    selfLbl.textContent = 'Jawaban tentang dirimu';
    const selfInput = document.createElement('input');
    selfInput.id = `km-self-${q.id}`;
    selfInput.type = 'text';
    selfInput.className = 'input';
    selfInput.required = true;
    selfInput.maxLength = 200;
    selfField.append(selfLbl, selfInput);

    const guessField = document.createElement('div');
    guessField.className = 'field';
    const guessLbl = document.createElement('label');
    guessLbl.className = 'field-label';
    guessLbl.htmlFor = `km-guess-${q.id}`;
    guessLbl.textContent = `Tebakanmu untuk ${ctx.partnerName}`;
    const guessInput = document.createElement('input');
    guessInput.id = `km-guess-${q.id}`;
    guessInput.type = 'text';
    guessInput.className = 'input';
    guessInput.required = true;
    guessInput.maxLength = 200;
    guessField.append(guessLbl, guessInput);

    card.append(prompt, selfField, guessField);
    form.appendChild(card);
    return { questionId: q.id, selfInput, guessInput };
  });

  const submitBtn = document.createElement('button');
  submitBtn.type = 'submit';
  submitBtn.className = 'btn btn-primary';
  submitBtn.textContent = 'Simpan Jawaban';
  form.appendChild(submitBtn);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const rows = [];
    for (const item of inputs) {
      const self = item.selfInput.value.trim();
      const guess = item.guessInput.value.trim();
      if (!self || !guess) {
        showToast({ message: 'Lengkapi semua jawaban dan tebakan.', type: 'error' });
        return;
      }
      rows.push({
        session_id: session.id,
        question_id: item.questionId,
        author_id: ctx.currentUserId,
        answer: JSON.stringify({ self, guess }),
      });
    }

    setButtonLoading(submitBtn, true);
    const { error } = await supabase.from('game_answers').upsert(rows, {
      onConflict: 'question_id,author_id',
    });
    if (!error) {
      const nextStatus = partnerComplete ? 'finished' : 'active';
      await supabase.from('game_sessions').update({ status: nextStatus }).eq('id', session.id);
    }
    setButtonLoading(submitBtn, false);

    if (error) {
      showToast({ message: I18N.auth.errors.generic, type: 'error' });
      return;
    }

    showToast({ message: 'Jawaban tersimpan.', type: 'success' });
    await onRefresh();
  });

  container.appendChild(form);
}
