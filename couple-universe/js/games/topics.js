import { I18N } from '../i18n.js';
import { supabase } from '../supabase.js';
import { createGameSessionWithQuestions, loadGameSessionBundle } from './scoring.js';

const FALLBACK_TOPICS = [
  { category: 'memories', body: 'Ceritakan satu momen kecil yang membuatmu merasa dekat minggu ini.' },
  { category: 'dreams', body: 'Tempat tenang mana yang ingin kita kunjungi berdua tahun depan?' },
  { category: 'preferences', body: 'Jika boleh memilih rutinitas akhir pekan baru, apa yang ingin kamu coba?' },
  { category: 'appreciation', body: 'Satu hal dari pasanganmu yang paling kamu syukuri hari ini?' },
  { category: 'fun', body: 'Jika kita membuka kedai kopi kecil, sudut mana yang akan kamu atur?' },
  { category: 'reflection', body: 'Hal apa yang paling banyak berubah dari cara kita berkomunikasi sejak awal?' },
];

export async function startTopicsSession({ coupleSpaceId, userId }) {
  const { data } = await supabase
    .from('question_bank')
    .select('category, body')
    .or(`couple_space_id.is.null,couple_space_id.eq.${coupleSpaceId}`)
    .limit(30);

  const pool = data && data.length > 0 ? data : FALLBACK_TOPICS;
  const shuffled = [...pool].sort(() => Math.random() - 0.5).slice(0, 12);

  return createGameSessionWithQuestions({
    coupleSpaceId,
    userId,
    gameType: 'topics',
    status: 'active',
    questions: shuffled.map((item) => ({
      prompt: item.body,
      options: { category: item.category },
    })),
  });
}

export async function renderTopicsSession({ container, session }) {
  container.textContent = '';
  const { questions } = await loadGameSessionBundle(session.id);

  let selectedCat = '';
  let index = 0;

  const card = document.createElement('section');
  card.className = 'card auth-form';

  const filterSelect = document.createElement('select');
  filterSelect.className = 'select';
  filterSelect.setAttribute('aria-label', 'Filter kategori topik');

  const allOpt = document.createElement('option');
  allOpt.value = '';
  allOpt.textContent = 'Semua Kategori';
  filterSelect.appendChild(allOpt);

  for (const [key, label] of Object.entries(I18N.questions.categories)) {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = label;
    filterSelect.appendChild(opt);
  }

  const promptBox = document.createElement('div');
  promptBox.className = 'today-question-card card';

  const catBadge = document.createElement('span');
  catBadge.className = 'diary-badge';

  const promptEl = document.createElement('p');
  promptEl.className = 'question-prompt';

  promptBox.append(catBadge, promptEl);

  const nextBtn = document.createElement('button');
  nextBtn.type = 'button';
  nextBtn.className = 'btn btn-primary';
  nextBtn.textContent = 'Pertanyaan Berikutnya';

  const getPool = () =>
    questions.filter((q) => !selectedCat || q.options?.category === selectedCat);

  const paintPrompt = () => {
    const pool = getPool();
    if (pool.length === 0) {
      catBadge.textContent = 'Topik';
      promptEl.textContent = 'Belum ada topik untuk kategori ini pada sesi ini.';
      nextBtn.disabled = true;
      return;
    }
    nextBtn.disabled = false;
    const item = pool[index % pool.length];
    const cat = item.options?.category || 'reflection';
    catBadge.textContent = I18N.questions.categories[cat] || cat;
    promptEl.textContent = item.prompt;
  };

  filterSelect.addEventListener('change', () => {
    selectedCat = filterSelect.value;
    index = 0;
    paintPrompt();
  });

  nextBtn.addEventListener('click', () => {
    index += 1;
    paintPrompt();
  });

  paintPrompt();
  card.append(filterSelect, promptBox, nextBtn);
  container.appendChild(card);
}
