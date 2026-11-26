import { I18N } from '../i18n.js';
import { supabase } from '../supabase.js';
import { setButtonLoading, showToast } from '../ui.js';
import { formatDate, toDateOnlyString } from '../utils.js';
import { calculateChallengeStreak } from './scoring.js';

const FALLBACK_CHALLENGES = [
  'Kirimkan satu foto hal kecil yang mengingatkanmu pada pasangan hari ini.',
  'Ucapkan terima kasih untuk satu kebiasaan baik pasanganmu.',
  'Luangkan 15 menit tanpa layar untuk mengobrol santai bersama.',
];

export async function renderDailyChallengeView({ container, ctx }) {
  container.textContent = '';

  const timeZone = ctx.coupleSpace.timezone || 'Asia/Jakarta';
  const todayStr = toDateOnlyString(new Date(), timeZone);

  const loadAndRender = async () => {
    container.textContent = '';

    const { data: todayRow } = await supabase
      .from('daily_challenges')
      .select('id, body, challenge_date, created_at')
      .eq('couple_space_id', ctx.coupleSpace.id)
      .eq('challenge_date', todayStr)
      .maybeSingle();

    const { data: allChallenges } = await supabase
      .from('daily_challenges')
      .select('id, challenge_date, challenge_completions(completed_by)')
      .eq('couple_space_id', ctx.coupleSpace.id)
      .order('challenge_date', { ascending: false })
      .limit(60);

    const completedDates = (allChallenges || [])
      .filter((c) => (c.challenge_completions || []).length > 0)
      .map((c) => c.challenge_date);
    const streak = calculateChallengeStreak(completedDates, todayStr);

    const streakCard = document.createElement('div');
    streakCard.className = 'card game-score-card';
    const streakTitle = document.createElement('h2');
    streakTitle.className = 'page-header__title';
    streakTitle.textContent = `Streak tantangan: ${streak} hari beruntun`;
    streakCard.appendChild(streakTitle);
    container.appendChild(streakCard);

    if (!todayRow) {
      const setupCard = document.createElement('div');
      setupCard.className = 'card auth-form';

      const info = document.createElement('p');
      info.className = 'field-label';
      info.textContent = `Tantangan untuk ${formatDate(todayStr, 'long', timeZone)} belum dipilih.`;

      const pickRandomBtn = document.createElement('button');
      pickRandomBtn.type = 'button';
      pickRandomBtn.className = 'btn btn-primary';
      pickRandomBtn.textContent = 'Ambil Tantangan Hari Ini';
      pickRandomBtn.addEventListener('click', async () => {
        setButtonLoading(pickRandomBtn, true);
        const { data: bank } = await supabase.from('challenge_bank').select('body').limit(20);
        const pool = bank && bank.length > 0 ? bank.map((b) => b.body) : FALLBACK_CHALLENGES;
        const chosen = pool[Math.floor(Math.random() * pool.length)];
        await supabase.from('daily_challenges').insert({
          couple_space_id: ctx.coupleSpace.id,
          body: chosen,
          challenge_date: todayStr,
        });
        setButtonLoading(pickRandomBtn, false);
        await loadAndRender();
      });

      const customForm = document.createElement('form');
      customForm.className = 'auth-form';
      const customInput = document.createElement('input');
      customInput.type = 'text';
      customInput.className = 'input';
      customInput.maxLength = 300;
      customInput.placeholder = 'Atau tulis tantangan kustom untuk hari ini...';
      const customBtn = document.createElement('button');
      customBtn.type = 'submit';
      customBtn.className = 'btn btn-secondary';
      customBtn.textContent = 'Gunakan Tantangan Kustom';
      customForm.append(customInput, customBtn);

      customForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const text = customInput.value.trim();
        if (!text) return;
        setButtonLoading(customBtn, true);
        await supabase.from('daily_challenges').insert({
          couple_space_id: ctx.coupleSpace.id,
          body: text,
          challenge_date: todayStr,
        });
        setButtonLoading(customBtn, false);
        await loadAndRender();
      });

      setupCard.append(info, pickRandomBtn, customForm);
      container.appendChild(setupCard);
      return;
    }

    const { data: completions } = await supabase
      .from('challenge_completions')
      .select('completed_by, completed_at')
      .eq('challenge_id', todayRow.id);

    const compList = completions || [];
    const iCompleted = compList.some((c) => c.completed_by === ctx.currentUserId);
    const partnerCompleted = compList.some((c) => c.completed_by !== ctx.currentUserId);

    const card = document.createElement('article');
    card.className = 'card auth-form';

    const dateMeta = document.createElement('p');
    dateMeta.className = 'field-hint';
    dateMeta.textContent = formatDate(todayRow.challenge_date, 'long', timeZone);

    const bodyEl = document.createElement('p');
    bodyEl.className = 'question-prompt';
    bodyEl.textContent = todayRow.body;

    const statusEl = document.createElement('p');
    statusEl.className = 'field-hint';
    statusEl.textContent = `Kamu: ${iCompleted ? 'Selesai' : 'Belum'} · ${ctx.partnerName}: ${partnerCompleted ? 'Selesai' : 'Belum'}`;

    card.append(dateMeta, bodyEl, statusEl);

    if (!iCompleted) {
      const doneBtn = document.createElement('button');
      doneBtn.type = 'button';
      doneBtn.className = 'btn btn-primary';
      doneBtn.textContent = 'Tandai Selesai';
      doneBtn.addEventListener('click', async () => {
        setButtonLoading(doneBtn, true);
        const { error } = await supabase.from('challenge_completions').insert({
          challenge_id: todayRow.id,
          completed_by: ctx.currentUserId,
        });
        setButtonLoading(doneBtn, false);
        if (error) {
          showToast({ message: I18N.auth.errors.generic, type: 'error' });
          return;
        }
        showToast({ message: 'Tantangan hari ini selesai.', type: 'success' });
        await loadAndRender();
      });
      card.appendChild(doneBtn);
    }

    container.appendChild(card);
  };

  await loadAndRender();
}
