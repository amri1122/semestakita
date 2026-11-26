import { I18N } from './i18n.js';
import { isSupabaseConfigured, supabase } from './supabase.js';

const INVITE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const INVITE_LENGTH = 10;

/**
 * Membangun URL absolut ke halaman di direktori aplikasi yang sama.
 * @param {string} pageName
 * @returns {string}
 */
export function getPageUrl(pageName) {
  return new URL(pageName, window.location.href).href;
}

/**
 * Menghasilkan kode undangan 10 karakter menggunakan Web Crypto API
 * dengan alfabet bebas karakter ambigu (tanpa 0, O, 1, I, L).
 * @returns {string}
 */
export function generateInviteCode() {
  const bytes = new Uint8Array(INVITE_LENGTH * 2);
  const limit = Math.floor(256 / INVITE_ALPHABET.length) * INVITE_ALPHABET.length;
  let code = '';

  while (code.length < INVITE_LENGTH) {
    window.crypto.getRandomValues(bytes);
    for (let i = 0; i < bytes.length && code.length < INVITE_LENGTH; i += 1) {
      if (bytes[i] < limit) {
        code += INVITE_ALPHABET[bytes[i] % INVITE_ALPHABET.length];
      }
    }
  }
  return code;
}

/**
 * Normalisasi kode undangan yang diketik pengguna.
 * @param {string} raw
 * @returns {string}
 */
export function normalizeInviteCode(raw) {
  return String(raw || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

/**
 * Mengecek apakah error berasal dari pembatasan laju (rate limit) server.
 * @param {unknown} error
 * @returns {boolean}
 */
export function isRateLimitError(error) {
  if (!error || typeof error !== 'object') return false;
  const status = Number(error.status);
  const msg = String(error.message || '').toLowerCase();
  return status === 429 || msg.includes('rate limit') || msg.includes('too many requests');
}

/**
 * Validasi minimum 8 karakter + indikator kekuatan kata sandi untuk UI.
 * Validasi otoritatif tetap dijalankan oleh server Supabase.
 * @param {string} password
 * @returns {{ valid: boolean, score: number, label: string, hint: string }}
 */
export function evaluatePassword(password) {
  const value = String(password || '');
  const hasMinLen = value.length >= 8;
  const hasUpper = /[A-Z]/.test(value);
  const hasLower = /[a-z]/.test(value);
  const hasDigit = /\d/.test(value);
  const hasSymbol = /[^A-Za-z0-9]/.test(value);

  if (!value) {
    return {
      valid: false,
      score: 0,
      label: '',
      hint: I18N.auth.passwordHints.empty,
    };
  }

  if (!hasMinLen) {
    return {
      valid: false,
      score: 1,
      label: I18N.auth.passwordStrength.short,
      hint: I18N.auth.passwordHints.tooShort,
    };
  }

  let variety = 0;
  if (hasLower) variety += 1;
  if (hasUpper) variety += 1;
  if (hasDigit) variety += 1;
  if (hasSymbol) variety += 1;
  if (value.length >= 12) variety += 1;

  if (variety <= 2) {
    return {
      valid: true,
      score: 2,
      label: I18N.auth.passwordStrength.weak,
      hint: I18N.auth.passwordHints.weak,
    };
  }
  if (variety <= 3) {
    return {
      valid: true,
      score: 3,
      label: I18N.auth.passwordStrength.fair,
      hint: I18N.auth.passwordHints.fair,
    };
  }
  return {
    valid: true,
    score: 4,
    label: I18N.auth.passwordStrength.strong,
    hint: I18N.auth.passwordHints.strong,
  };
}

/**
 * Mengambil sesi aktif secara aman tanpa melempar error saat offline/unconfigured.
 */
export async function getSessionSafe() {
  if (!isSupabaseConfigured()) {
    return { session: null, configured: false };
  }
  try {
    const { data, error } = await supabase.auth.getSession();
    if (error) return { session: null, configured: true, error };
    return { session: data?.session || null, configured: true };
  } catch (err) {
    return { session: null, configured: true, error: err };
  }
}

/**
 * Mendaftar akun baru dengan verifikasi email.
 */
export async function signUp(email, password, displayName) {
  if (!isSupabaseConfigured()) {
    return { error: { message: I18N.auth.errors.notConfigured } };
  }

  const { data, error } = await supabase.auth.signUp({
    email: email.trim(),
    password,
    options: {
      data: {
        display_name: displayName.trim(),
      },
      emailRedirectTo: getPageUrl('verify.html'),
    },
  });

  if (error) {
    if (isRateLimitError(error)) {
      return { error: { message: I18N.auth.errors.rateLimit } };
    }
    return { error: { message: error.message || I18N.auth.errors.generic } };
  }

  return { data, error: null };
}

/**
 * Masuk menggunakan email dan kata sandi.
 * Mengembalikan pesan generik agar tidak membocorkan keberadaan email.
 */
export async function signIn(email, password) {
  if (!isSupabaseConfigured()) {
    return { error: { message: I18N.auth.errors.notConfigured } };
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });

  if (error) {
    if (isRateLimitError(error)) {
      return { error: { message: I18N.auth.errors.rateLimit } };
    }
    const msg = String(error.message || '').toLowerCase();
    if (msg.includes('email not confirmed')) {
      return { error: { message: I18N.auth.errors.emailNotConfirmed } };
    }
    return { error: { message: I18N.auth.errors.invalidCredentials } };
  }

  return { data, error: null };
}

/**
 * Keluar dari sesi dan kembali ke halaman masuk.
 */
export async function signOut() {
  if (isSupabaseConfigured()) {
    try {
      await supabase.auth.signOut();
    } catch {
      // Tetap arahkan ke login jika klien gagal membersihkan sesi jarak jauh
    }
  }
  window.location.replace('login.html');
}

/**
 * Mengirim tautan atur ulang kata sandi ke email pengguna.
 */
export async function sendPasswordReset(email) {
  if (!isSupabaseConfigured()) {
    return { error: { message: I18N.auth.errors.notConfigured } };
  }

  const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), {
    redirectTo: getPageUrl('reset.html'),
  });

  if (error) {
    if (isRateLimitError(error)) {
      return { error: { message: I18N.auth.errors.rateLimit } };
    }
    return { error: { message: I18N.auth.errors.generic } };
  }

  return { error: null };
}

/**
 * Memperbarui kata sandi pengguna yang sedang dalam sesi pemulihan.
 */
export async function updatePassword(newPassword) {
  if (!isSupabaseConfigured()) {
    return { error: { message: I18N.auth.errors.notConfigured } };
  }

  const { data, error } = await supabase.auth.updateUser({
    password: newPassword,
  });

  if (error) {
    if (isRateLimitError(error)) {
      return { error: { message: I18N.auth.errors.rateLimit } };
    }
    return { error: { message: error.message || I18N.auth.errors.generic } };
  }

  return { data, error: null };
}

/**
 * Mengambil ruang berdua aktif milik pengguna saat ini (via RLS).
 */
export async function getActiveCoupleSpace() {
  if (!isSupabaseConfigured()) return null;

  const { data: membership, error } = await supabase
    .from('couple_members')
    .select('couple_space_id, joined_at, couple_spaces(id, name, relationship_start_date, timezone)')
    .is('left_at', null)
    .maybeSingle();

  if (error || !membership || !membership.couple_spaces) {
    return null;
  }

  const space = membership.couple_spaces;

  const { count } = await supabase
    .from('couple_members')
    .select('id', { count: 'exact', head: true })
    .eq('couple_space_id', space.id)
    .is('left_at', null);

  return {
    ...space,
    joined_at: membership.joined_at,
    member_count: count ?? 1,
  };
}

/**
 * Membuat ruang berdua baru dan mengembalikan kode undangan sekali tampil.
 */
export async function createCoupleSpace(name, startDate) {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: 'not_configured' };
  }

  const inviteCode = generateInviteCode();
  const { data, error } = await supabase.rpc('create_couple_space', {
    name: name.trim(),
    start_date: startDate || null,
    invite_code: inviteCode,
  });

  if (error) {
    if (isRateLimitError(error)) {
      return { ok: false, error: 'rate_limit' };
    }
    return { ok: false, error: 'generic' };
  }

  return data || { ok: false, error: 'generic' };
}

/**
 * Bergabung ke ruang berdua menggunakan kode undangan.
 */
export async function joinCoupleSpace(rawCode) {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: 'not_configured' };
  }

  const code = normalizeInviteCode(rawCode);
  const { data, error } = await supabase.rpc('join_couple_space', { code });

  if (error) {
    if (isRateLimitError(error)) {
      return { ok: false, error: 'rate_limit' };
    }
    return { ok: false, error: 'generic' };
  }

  return data || { ok: false, error: 'invalid' };
}

/**
 * Membuat ulang kode undangan (membatalkan kode lama).
 */
export async function regenerateInvitation() {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: 'not_configured' };
  }

  const inviteCode = generateInviteCode();
  const { data, error } = await supabase.rpc('regenerate_invitation', {
    invite_code: inviteCode,
  });

  if (error) {
    if (isRateLimitError(error)) {
      return { ok: false, error: 'rate_limit' };
    }
    return { ok: false, error: 'generic' };
  }

  return data || { ok: false, error: 'generic' };
}

/**
 * Memutuskan keanggotaan pengguna dari ruang berdua aktif.
 */
export async function disconnectCoupleSpace() {
  if (!isSupabaseConfigured()) {
    return { ok: false, error: 'not_configured' };
  }

  const { data, error } = await supabase.rpc('disconnect_couple_space');
  if (error) {
    if (isRateLimitError(error)) {
      return { ok: false, error: 'rate_limit' };
    }
    return { ok: false, error: 'generic' };
  }

  return data || { ok: false, error: 'generic' };
}

/**
 * Penjaga halaman terautentikasi: mengarahkan ke login.html jika belum masuk.
 */
export async function requireAuth() {
  const { session } = await getSessionSafe();
  if (!session) {
    window.location.replace('login.html');
    return null;
  }
  return session;
}

/**
 * Penjaga halaman ruang berdua: memastikan pengguna sudah masuk dan punya couple space aktif.
 */
export async function requireCouple() {
  const session = await requireAuth();
  if (!session) return null;

  const coupleSpace = await getActiveCoupleSpace();
  if (!coupleSpace) {
    window.location.replace('couple.html');
    return null;
  }

  return { session, coupleSpace };
}
