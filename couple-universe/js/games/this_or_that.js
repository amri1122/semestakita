import { I18N } from '../i18n.js';
import { supabase } from '../supabase.js';
import { setButtonLoading, showToast } from '../ui.js';
import {
  calculateMatchScore,
  createGameSessionWithQuestions,
  loadGameSessionBundle,
} from './scoring.js';

const THIS_OR_THAT_PAIRS = [
  { prompt: 'Suasana kencan', a: 'Kopi pagi yang tenang', b: 'Makan malam hangat' },
  { prompt: 'Akhir pekan ideal', a: 'Jalan santai di alam', b: 'Maraton film di rumah' },
  { prompt: 'Cuaca favorit', a: 'Hujan rintik sore', b: 'Cerah berangin' },
  { prompt: 'Liburan impian', a: 'Pantai yang sepi', b: 'Pegunungan berkabut' },
  { prompt: 'Camilan nonton', a: 'Popcorn asin', b: 'Camilan manis' },
  { prompt: 'Saat lelah', a: 'Pelukan diam-diam', b: 'Cerita panjang lebar' },
  { prompt: 'Musik perjalanan', a: 'Akustik santai', b: 'Pop ceria' },
  { prompt: 'Sarapan favorit', a: 'Roti & selai', b: 'Nasi hangat & lauk' },
  { prompt: 'Waktu paling produktif', a: 'Pagi hari', b: 'Malam hari' },
  { prompt: 'Bentuk perhatian kecil', a: 'Catatan tulisan tangan', b: 'Kejutan makanan' },
];

export async function startThisOrThatSession({ coupleSpaceId, userId }) {
  return createGameSessionWithQuestions({
    coupleSpaceId,
    userId,
    gameType: 'this_or_that',
    status: 'waiting',
    questions: THIS_OR_THAT_PAIRS.map((item) => ({
      prompt: item.prompt,
      options: { a: item.a, b: item.b },
    })),
  });
}

export async function renderThisOrThatSession({ container, session, ctx, onRefresh }) {
  container.textContent = '';
  const { questions, answers } = await loadGameSessionBundle(session.id);

  const myChoices = new Map();
  const partnerChoices = new Map();

  for (const row of answers) {
    if (row.author_id === ctx.currentUserId) {
      myChoices.set(row.question_id, row.answer);
    } else {
      partnerChoices.set(row.question_id, row.answer);
    }
  }

  const myComplete = questions.length > 0 && questions.every((q) => myChoices.has(q.id));
  const partnerComplete = questions.length > 0 && questions.every((q) => partnerChoices.has(q.id));

  if (myComplete && partnerComplete) {
    if (session.status !== 'finished') {
      await supabase.from('game_sessions').update({ status: 'finished' }).eq('id', session.id);
      session.status = 'finished';
    }

    const match = calculateMatchScore(
      questions.map((q) => ({
        a: myChoices.get(q.id),
        b: partnerChoices.get(q.id),
      }))
    );

    const summary = document.createElement('section');
    summary.className = 'card game-score-card';
    const title = document.createElement('h2');
    title.className = 'page-header__title';
    title.textContent = `Kecocokan pilihan: ${match.percentage}% (${match.matched}/${match.total} sama)`;
    summary.appendChild(title);
    container.appendChild(summary);

    const list = document.createElement('div');
    list.className = 'game-compare-list';

    questions.forEach((q, idx) => {
      const mine = myChoices.get(q.id);
      const theirs = partnerChoices.get(q.id);
      const opt = q.options || {};
      const labelFor = (val) => (val === 'A' ? opt.a : opt.b) || val;

      const card = document.createElement('article');
      card.className = 'card game-compare-item';

      const prompt = document.createElement('h3');
      prompt.textContent = `${idx + 1}. ${q.prompt}`;

      const detail = document.createElement('p');
      detail.className = 'field-hint';
      detail.textContent = `Kamu: ${labelFor(mine)} · ${ctx.partnerName}: ${labelFor(theirs)}`;

      card.append(prompt, detail);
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
  const selected = new Map();

  questions.forEach((q, idx) => {
    const opt = q.options || {};
    const card = document.createElement('div');
    card.className = 'card auth-form';

    const prompt = document.createElement('h3');
    prompt.textContent = `${idx + 1}. ${q.prompt}`;

    const btnRow = document.createElement('div');
    btnRow.className = 'ab-choice-grid';

    const btnA = document.createElement('button');
    btnA.type = 'button';
    btnA.className = 'btn btn-secondary';
    btnA.textContent = opt.a || 'Pilihan A';
    btnA.setAttribute('aria-pressed', 'false');

    const btnB = document.createElement('button');
    btnB.type = 'button';
    btnB.className = 'btn btn-secondary';
    btnB.textContent = opt.b || 'Pilihan B';
    btnB.setAttribute('aria-pressed', 'false');

    btnA.addEventListener('click', () => {
      selected.set(q.id, 'A');
      btnA.setAttribute('aria-pressed', 'true');
      btnB.setAttribute('aria-pressed', 'false');
    });

    btnB.addEventListener('click', () => {
      selected.set(q.id, 'B');
      btnA.setAttribute('aria-pressed', 'false');
      btnB.setAttribute('aria-pressed', 'true');
    });

    btnRow.append(btnA, btnB);
    card.append(prompt, btnRow);
    form.appendChild(card);
  });

  const submitBtn = document.createElement('button');
  submitBtn.type = 'submit';
  submitBtn.className = 'btn btn-primary';
  submitBtn.textContent = 'Kirim Pilihan';
  form.appendChild(submitBtn);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (selected.size < questions.length) {
      showToast({ message: 'Pilih satu opsi untuk semua 10 pasangan.', type: 'error' });
      return;
    }

    const rows = questions.map((q) => ({
      session_id: session.id,
      question_id: q.id,
      author_id: ctx.currentUserId,
      answer: selected.get(q.id),
    }));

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

    showToast({ message: 'Pilihan tersimpan.', type: 'success' });
    await onRefresh();
  });

  container.appendChild(form);
}
