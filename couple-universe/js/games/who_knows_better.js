import { I18N } from '../i18n.js';
import { supabase } from '../supabase.js';
import { setButtonLoading, showToast } from '../ui.js';
import {
  calculateQuizScore,
  createGameSessionWithQuestions,
  loadGameSessionBundle,
  safeJsonParse,
} from './scoring.js';

const WHO_KNOWS_PROMPTS = [
  'Warna pakaian yang paling sering dipilih?',
  'Hal pertama yang dicari saat bangun tidur?',
  'Camilan yang paling susah ditolak?',
  'Film atau tontonan yang bisa diulang berkali-kali?',
  'Cara favorit menghabiskan satu jam waktu luang?',
  'Kota yang paling ingin dikunjungi tahun depan?',
];

export async function startWhoKnowsBetterSession({ coupleSpaceId, userId, partnerId }) {
  const questions = WHO_KNOWS_PROMPTS.map((prompt, idx) => ({
    prompt,
    options: {
      target_user_id: idx % 2 === 0 ? userId : partnerId || userId,
    },
  }));

  return createGameSessionWithQuestions({
    coupleSpaceId,
    userId,
    gameType: 'who_knows_better',
    status: 'waiting',
    questions,
  });
}

export async function renderWhoKnowsBetterSession({ container, session, ctx, onRefresh }) {
  container.textContent = '';
  const { questions, answers } = await loadGameSessionBundle(session.id);

  const myMap = new Map();
  const partnerMap = new Map();

  for (const row of answers) {
    const parsed = safeJsonParse(row.answer, { value: '' });
    if (row.author_id === ctx.currentUserId) myMap.set(row.question_id, parsed.value);
    else partnerMap.set(row.question_id, parsed.value);
  }

  const myDone = questions.length > 0 && questions.every((q) => myMap.has(q.id));
  const partnerDone = questions.length > 0 && questions.every((q) => partnerMap.has(q.id));

  if (myDone && partnerDone) {
    if (session.status !== 'finished') {
      await supabase.from('game_sessions').update({ status: 'finished' }).eq('id', session.id);
      session.status = 'finished';
    }

    const myGuessPairs = [];
    const partnerGuessPairs = [];

    for (const q of questions) {
      const targetId = q.options?.target_user_id;
      if (targetId === ctx.currentUserId) {
        partnerGuessPairs.push({ guess: partnerMap.get(q.id), expected: myMap.get(q.id) });
      } else {
        myGuessPairs.push({ guess: myMap.get(q.id), expected: partnerMap.get(q.id) });
      }
    }

    const myScore = calculateQuizScore(myGuessPairs);
    const partnerScore = calculateQuizScore(partnerGuessPairs);

    const summary = document.createElement('section');
    summary.className = 'card game-score-card';
    const title = document.createElement('h2');
    title.className = 'page-header__title';
    title.textContent = `Ringkasan: Kamu ${myScore.correct}/${myScore.total} · ${ctx.partnerName} ${partnerScore.correct}/${partnerScore.total}`;
    summary.appendChild(title);
    container.appendChild(summary);

    const list = document.createElement('div');
    list.className = 'game-compare-list';

    questions.forEach((q, idx) => {
      const targetIsMe = q.options?.target_user_id === ctx.currentUserId;
      const card = document.createElement('article');
      card.className = 'card game-compare-item';

      const prompt = document.createElement('h3');
      prompt.textContent = `${idx + 1}. ${q.prompt} (Tentang ${targetIsMe ? 'kamu' : ctx.partnerName})`;

      const detail = document.createElement('p');
      detail.className = 'field-hint';
      detail.textContent = targetIsMe
        ? `Jawabanmu: ${myMap.get(q.id)} · Tebakan ${ctx.partnerName}: ${partnerMap.get(q.id)}`
        : `Jawaban ${ctx.partnerName}: ${partnerMap.get(q.id)} · Tebakanmu: ${myMap.get(q.id)}`;

      card.append(prompt, detail);
      list.appendChild(card);
    });

    container.appendChild(list);
    return;
  }

  if (myDone && !partnerDone) {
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

  const fields = questions.map((q, idx) => {
    const targetIsMe = q.options?.target_user_id === ctx.currentUserId;
    const card = document.createElement('div');
    card.className = 'card field';

    const label = document.createElement('label');
    label.className = 'field-label';
    label.htmlFor = `wkb-${q.id}`;
    label.textContent = `${idx + 1}. ${q.prompt} (${targetIsMe ? 'Jawab untuk dirimu' : `Tebak jawaban ${ctx.partnerName}`})`;

    const input = document.createElement('input');
    input.id = `wkb-${q.id}`;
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
  submitBtn.textContent = 'Simpan Jawaban';
  form.appendChild(submitBtn);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const rows = [];
    for (const f of fields) {
      const val = f.input.value.trim();
      if (!val) {
        showToast({ message: 'Isi semua pertanyaan terlebih dahulu.', type: 'error' });
        return;
      }
      rows.push({
        session_id: session.id,
        question_id: f.questionId,
        author_id: ctx.currentUserId,
        answer: JSON.stringify({ value: val }),
      });
    }

    setButtonLoading(submitBtn, true);
    const { error } = await supabase.from('game_answers').upsert(rows, {
      onConflict: 'question_id,author_id',
    });
    if (!error) {
      await supabase
        .from('game_sessions')
        .update({ status: partnerDone ? 'finished' : 'active' })
        .eq('id', session.id);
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
