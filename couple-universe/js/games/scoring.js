import { supabase } from '../supabase.js';

/**
 * Normalisasi jawaban teks untuk perbandingan skor yang adil.
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeAnswerText(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

/**
 * Menghitung persentase kecocokan untuk permainan pilihan berpasangan (This or That).
 * @param {Array<{ a: unknown, b: unknown }>} pairs
 * @returns {{ matched: number, total: number, percentage: number }}
 */
export function calculateMatchScore(pairs) {
  const list = Array.isArray(pairs) ? pairs : [];
  const total = list.length;
  if (total === 0) return { matched: 0, total: 0, percentage: 0 };

  let matched = 0;
  for (const pair of list) {
    if (
      normalizeAnswerText(pair.a) !== '' &&
      normalizeAnswerText(pair.a) === normalizeAnswerText(pair.b)
    ) {
      matched += 1;
    }
  }
  return {
    matched,
    total,
    percentage: Math.round((matched / total) * 100),
  };
}

/**
 * Menghitung skor tebakan benar (Know Me, Who Knows Better, Guess Favorite).
 * @param {Array<{ guess: unknown, expected: unknown }>} items
 * @returns {{ correct: number, total: number, percentage: number }}
 */
export function calculateQuizScore(items) {
  const list = Array.isArray(items) ? items : [];
  const total = list.length;
  if (total === 0) return { correct: 0, total: 0, percentage: 0 };

  let correct = 0;
  for (const item of list) {
    const g = normalizeAnswerText(item.guess);
    const e = normalizeAnswerText(item.expected);
    if (g !== '' && g === e) {
      correct += 1;
    }
  }
  return {
    correct,
    total,
    percentage: Math.round((correct / total) * 100),
  };
}

function prevDateStr(ymd) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d - 1));
  return `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

/**
 * Menghitung jumlah hari beruntun (streak) tantangan harian.
 * @param {string[]} completedDates Array of YYYY-MM-DD strings
 * @param {string} todayStr Today YYYY-MM-DD in couple timezone
 * @returns {number}
 */
export function calculateChallengeStreak(completedDates, todayStr) {
  const dateSet = new Set((completedDates || []).filter(Boolean));
  if (dateSet.size === 0 || !todayStr) return 0;

  let cursor = dateSet.has(todayStr) ? todayStr : prevDateStr(todayStr);
  if (!dateSet.has(cursor)) return 0;

  let streak = 0;
  while (dateSet.has(cursor)) {
    streak += 1;
    cursor = prevDateStr(cursor);
  }
  return streak;
}

/**
 * Membuat sesi baru sekaligus menyalin seluruh pertanyaan ke game_questions
 * agar isi pertanyaan tidak berubah meski bank pertanyaan disunting nanti.
 */
export async function createGameSessionWithQuestions({
  coupleSpaceId,
  userId,
  gameType,
  status = 'active',
  questions,
}) {
  const { data: sessionRow, error: sessErr } = await supabase
    .from('game_sessions')
    .insert({
      couple_space_id: coupleSpaceId,
      game_type: gameType,
      status,
      created_by: userId,
    })
    .select('id, game_type, status, created_by, created_at')
    .single();

  if (sessErr || !sessionRow) {
    return { session: null, error: sessErr || new Error('Gagal membuat sesi') };
  }

  if (questions.length > 0) {
    const rows = questions.map((q, idx) => ({
      session_id: sessionRow.id,
      position: idx + 1,
      prompt: q.prompt,
      options: q.options || {},
    }));

    const { error: qErr } = await supabase.from('game_questions').insert(rows);
    if (qErr) {
      return { session: null, error: qErr };
    }
  }

  return { session: sessionRow, error: null };
}

/**
 * Mengambil seluruh pertanyaan dan jawaban untuk satu sesi permainan.
 */
export async function loadGameSessionBundle(sessionId) {
  const [qRes, aRes] = await Promise.all([
    supabase
      .from('game_questions')
      .select('id, position, prompt, options')
      .eq('session_id', sessionId)
      .order('position', { ascending: true }),
    supabase
      .from('game_answers')
      .select('id, question_id, author_id, answer, created_at')
      .eq('session_id', sessionId),
  ]);

  return {
    questions: qRes.data || [],
    answers: aRes.data || [],
  };
}

export function safeJsonParse(raw, fallback = {}) {
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}
