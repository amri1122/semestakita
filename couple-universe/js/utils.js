/**
 * Utilitas bersama: escaping HTML, kalkulasi tanggal akurat kalender (sadar zona waktu),
 * format tanggal lokal id-ID, validasi berkas foto, dan helper DOM.
 */

const HTML_ESCAPE_MAP = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const MS_PER_DAY = 86_400_000;

/**
 * Mengubah karakter khusus HTML menjadi entity yang aman.
 * @param {unknown} value
 * @returns {string}
 */
export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch]);
}

/**
 * Mengambil jumlah hari dalam satu bulan kalender (month: 1..12).
 * @param {number} year
 * @param {number} month
 * @returns {number}
 */
export function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Mengambil bagian tanggal/jam dari sebuah Date pada zona waktu tertentu.
 * @param {Date|string|number} [input=new Date()]
 * @param {string} [timeZone='Asia/Jakarta']
 * @returns {{ year: number, month: number, day: number, hour: number, minute: number, second: number }}
 */
export function getZonedDateParts(input = new Date(), timeZone = 'Asia/Jakarta') {
  const date = input instanceof Date ? input : new Date(input);
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });

  const parts = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') {
      parts[part.type] = Number(part.value);
    }
  }

  return {
    year: parts.year,
    month: parts.month,
    day: parts.day,
    hour: parts.hour === 24 ? 0 : parts.hour,
    minute: parts.minute,
    second: parts.second,
  };
}

/**
 * Mengubah input tanggal ('YYYY-MM-DD', Date, atau ISO timestamp) menjadi { year, month, day }
 * tanpa pergeseran hari akibat perbedaan zona waktu lokal.
 * @param {Date|string|number|{ year: number, month: number, day: number }} input
 * @param {string} [timeZone='Asia/Jakarta']
 * @returns {{ year: number, month: number, day: number } | null}
 */
export function parseDateOnly(input, timeZone = 'Asia/Jakarta') {
  if (!input) return null;

  if (typeof input === 'object' && !(input instanceof Date) && 'year' in input) {
    return {
      year: Number(input.year),
      month: Number(input.month),
      day: Number(input.day),
    };
  }

  if (typeof input === 'string') {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input.trim());
    if (match) {
      return {
        year: Number(match[1]),
        month: Number(match[2]),
        day: Number(match[3]),
      };
    }
  }

  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return null;
  const parts = getZonedDateParts(date, timeZone);
  return { year: parts.year, month: parts.month, day: parts.day };
}

/**
 * Menghitung selisih hari kalender murni antara dua tanggal (sadar zona waktu).
 * @param {Date|string|number|{ year: number, month: number, day: number }} startDate
 * @param {Date|string|number|{ year: number, month: number, day: number }} endDate
 * @param {string} [timeZone='Asia/Jakarta']
 * @returns {number}
 */
export function daysBetween(startDate, endDate, timeZone = 'Asia/Jakarta') {
  const start = parseDateOnly(startDate, timeZone);
  const end = parseDateOnly(endDate, timeZone);
  if (!start || !end) return 0;

  const startUtc = Date.UTC(start.year, start.month - 1, start.day);
  const endUtc = Date.UTC(end.year, end.month - 1, end.day);
  return Math.round((endUtc - startUtc) / MS_PER_DAY);
}

/**
 * Menghitung durasi akurat kalender dalam tahun, bulan, dan sisa hari (serta total hari).
 * Tidak memakai pembagian 30 hari rata-rata.
 * @param {Date|string|number|{ year: number, month: number, day: number }} startDate
 * @param {Date|string|number|{ year: number, month: number, day: number }} endDate
 * @param {string} [timeZone='Asia/Jakarta']
 * @returns {{ years: number, months: number, days: number, totalDays: number }}
 */
export function relationshipDuration(startDate, endDate, timeZone = 'Asia/Jakarta') {
  const start = parseDateOnly(startDate, timeZone);
  const end = parseDateOnly(endDate, timeZone);
  if (!start || !end) {
    return { years: 0, months: 0, days: 0, totalDays: 0 };
  }

  const totalDays = daysBetween(start, end, timeZone);
  if (totalDays <= 0) {
    return { years: 0, months: 0, days: 0, totalDays: 0 };
  }

  let totalMonths = (end.year - start.year) * 12 + (end.month - start.month);

  const monthAnchor = (monthsOffset) => {
    const zeroBased = start.month - 1 + monthsOffset;
    const year = start.year + Math.floor(zeroBased / 12);
    const month = (zeroBased % 12) + 1;
    const day = Math.min(start.day, daysInMonth(year, month));
    return { year, month, day };
  };

  let anchor = monthAnchor(totalMonths);
  if (daysBetween(anchor, end, timeZone) < 0) {
    totalMonths -= 1;
    anchor = monthAnchor(totalMonths);
  }

  const years = Math.floor(totalMonths / 12);
  const months = totalMonths % 12;
  const days = daysBetween(anchor, end, timeZone);

  return { years, months, days, totalDays };
}

/**
 * Menghitung jumlah bulan kalender penuh antara dua tanggal.
 */
export function monthsBetween(startDate, endDate, timeZone = 'Asia/Jakarta') {
  const dur = relationshipDuration(startDate, endDate, timeZone);
  return dur.years * 12 + dur.months;
}

/**
 * Menghitung jumlah tahun kalender penuh antara dua tanggal.
 */
export function yearsBetween(startDate, endDate, timeZone = 'Asia/Jakarta') {
  return relationshipDuration(startDate, endDate, timeZone).years;
}

/**
 * Menghitung hitung mundur menuju ulang tahun hubungan berikutnya pada zona waktu pasangan.
 * @param {Date|string|number|{ year: number, month: number, day: number }} startDate
 * @param {Date|string|number|{ year: number, month: number, day: number }} [nowDate=new Date()]
 * @param {string} [timeZone='Asia/Jakarta']
 * @returns {{ daysLeft: number, isToday: boolean, nextDate: { year: number, month: number, day: number }, anniversaryNumber: number } | null}
 */
export function getNextAnniversaryCountdown(
  startDate,
  nowDate = new Date(),
  timeZone = 'Asia/Jakarta'
) {
  const start = parseDateOnly(startDate, timeZone);
  const today = parseDateOnly(nowDate, timeZone);
  if (!start || !today) return null;

  const occurrenceInYear = (year) => ({
    year,
    month: start.month,
    day: Math.min(start.day, daysInMonth(year, start.month)),
  });

  let target = occurrenceInYear(today.year);
  let diff = daysBetween(today, target, timeZone);

  if (diff < 0) {
    target = occurrenceInYear(today.year + 1);
    diff = daysBetween(today, target, timeZone);
  }

  return {
    daysLeft: diff,
    isToday: diff === 0,
    nextDate: target,
    anniversaryNumber: Math.max(0, target.year - start.year),
  };
}

/**
 * Mengembalikan format YYYY-MM-DD pada zona waktu tertentu.
 * @param {Date|string|number} [input=new Date()]
 * @param {string} [timeZone='Asia/Jakarta']
 * @returns {string}
 */
export function toDateOnlyString(input = new Date(), timeZone = 'Asia/Jakarta') {
  const parts = parseDateOnly(input, timeZone);
  if (!parts) return '';
  const mm = String(parts.month).padStart(2, '0');
  const dd = String(parts.day).padStart(2, '0');
  return `${parts.year}-${mm}-${dd}`;
}

/**
 * Memformat tanggal ke lokal Indonesia (id-ID) dengan gaya 'long' atau 'short'.
 * @param {Date|string|number|{ year: number, month: number, day: number }} input
 * @param {'long'|'short'} [variant='long']
 * @param {string} [timeZone='Asia/Jakarta']
 * @returns {string}
 */
export function formatDate(input, variant = 'long', timeZone = 'Asia/Jakarta') {
  const parsed = parseDateOnly(input, timeZone);
  if (!parsed) return '';

  const utcMidday = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day, 12, 0, 0));
  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: variant === 'short' ? 'short' : 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(utcMidday);
}

/**
 * Memformat tanggal/waktu ke lokal Indonesia (id-ID) secara sadar zona waktu.
 * @param {Date|string|number} input
 * @param {Intl.DateTimeFormatOptions} [options]
 * @param {string} [timeZone]
 * @returns {string}
 */
export function formatDateId(
  input,
  options = { day: 'numeric', month: 'long', year: 'numeric' },
  timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Jakarta'
) {
  if (typeof input === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(input.trim())) {
    return formatDate(input, options.month === 'short' ? 'short' : 'long', timeZone);
  }
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat('id-ID', {
    ...options,
    timeZone,
  }).format(date);
}

/**
 * Mengembalikan sapaan berdasarkan jam lokal browser.
 * @param {number} [hour=new Date().getHours()]
 * @returns {'Selamat pagi'|'Selamat siang'|'Selamat sore'|'Selamat malam'}
 */
export function getGreetingByHour(hour = new Date().getHours()) {
  if (hour >= 4 && hour < 10) return 'Selamat pagi';
  if (hour >= 10 && hour < 15) return 'Selamat siang';
  if (hour >= 15 && hour < 18) return 'Selamat sore';
  return 'Selamat malam';
}

/**
 * Mengambil inisial maksimal 2 huruf dari nama tampilan.
 * @param {string} name
 * @returns {string}
 */
export function getInitials(name) {
  const parts = String(name || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const ALLOWED_MEDIA_LIMITS = {
  image: 10 * 1024 * 1024, // 10 MB
  video: 50 * 1024 * 1024, // 50 MB
};

const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'mif1', 'msf1']);
const MP4_BRANDS = new Set(['isom', 'iso2', 'mp41', 'mp42', 'avc1', 'M4V ', 'm4v ', 'f4v ']);

/**
 * Mendeteksi tipe MIME asli berdasarkan magic bytes (header biner) berkas.
 * @param {Uint8Array} bytes
 * @returns {{ mimeType: string, mediaType: 'image'|'video' } | null}
 */
export function detectMimeByMagicBytes(bytes) {
  if (!bytes || bytes.length < 4) return null;

  // JPEG: FF D8 FF
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { mimeType: 'image/jpeg', mediaType: 'image' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { mimeType: 'image/png', mediaType: 'image' };
  }

  // WebP: RIFF....WEBP
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { mimeType: 'image/webp', mediaType: 'image' };
  }

  // ISO BMFF (HEIC / MP4 / QuickTime MOV): 'ftyp' at bytes 4..7
  if (
    bytes.length >= 12 &&
    bytes[4] === 0x66 &&
    bytes[5] === 0x74 &&
    bytes[6] === 0x79 &&
    bytes[7] === 0x70
  ) {
    const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
    if (HEIC_BRANDS.has(brand)) {
      return { mimeType: 'image/heic', mediaType: 'image' };
    }
    if (brand === 'qt  ') {
      return { mimeType: 'video/quicktime', mediaType: 'video' };
    }
    if (MP4_BRANDS.has(brand)) {
      return { mimeType: 'video/mp4', mediaType: 'video' };
    }
  }

  return null;
}

/**
 * Memvalidasi file gambar/video berdasarkan magic bytes, MIME, dan ukuran.
 * Gambar maks 10 MB, video maks 50 MB.
 * @param {File|null|undefined} file
 * @returns {Promise<{ valid: boolean, mediaType?: 'image'|'video', mimeType?: string, error: string }>}
 */
export async function validateMedia(file) {
  if (!file) {
    return { valid: false, error: 'Pilih berkas gambar atau video terlebih dahulu.' };
  }

  let headerBytes;
  try {
    const buffer = await file.slice(0, 16).arrayBuffer();
    headerBytes = new Uint8Array(buffer);
  } catch {
    return { valid: false, error: 'Berkas tidak dapat dibaca.' };
  }

  const detected = detectMimeByMagicBytes(headerBytes);
  if (!detected) {
    return {
      valid: false,
      error: 'Format berkas tidak didukung atau isi berkas tidak valid.',
    };
  }

  const declared = String(file.type || '').toLowerCase();
  if (declared && declared !== detected.mimeType) {
    const compatibleHeic =
      detected.mimeType === 'image/heic' &&
      (declared === 'image/heif' || declared === 'image/heic-sequence');
    if (!compatibleHeic) {
      return {
        valid: false,
        error: 'Jenis berkas tidak cocok dengan isi aslinya.',
      };
    }
  }

  const maxBytes = ALLOWED_MEDIA_LIMITS[detected.mediaType];
  if (file.size > maxBytes) {
    const limitLabel = detected.mediaType === 'video' ? '50 MB' : '10 MB';
    const kindLabel = detected.mediaType === 'video' ? 'video' : 'gambar';
    return {
      valid: false,
      error: `Ukuran ${kindLabel} maksimal ${limitLabel}.`,
    };
  }

  return {
    valid: true,
    mediaType: detected.mediaType,
    mimeType: detected.mimeType,
    error: '',
  };
}

/**
 * Menghapus metadata EXIF/GPS pada JPEG dengan menggambar ulang ke kanvas.
 * Untuk HEIC dan video, mengembalikan berkas asli dengan penanda stripped=false.
 * @param {File} file
 * @param {string} [mimeType]
 * @returns {Promise<{ file: File, stripped: boolean }>}
 */
export async function stripExif(file, mimeType = file?.type) {
  const normalized = String(mimeType || '').toLowerCase();
  if (normalized !== 'image/jpeg') {
    return { file, stripped: false };
  }

  const imgUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal memuat gambar JPEG'));
      el.src = imgUrl;
    });

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext('2d');
    if (!ctx) return { file, stripped: false };
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Gagal mengonversi JPEG'))),
        'image/jpeg',
        0.92
      );
    });

    const cleanName = file.name.replace(/\.[^.]+$/, '') + '.jpg';
    const cleanFile = new File([blob], cleanName, {
      type: 'image/jpeg',
      lastModified: Date.now(),
    });
    return { file: cleanFile, stripped: true };
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}

/**
 * Mengubah ukuran gambar untuk pratinjau cepat tanpa mengubah berkas tersimpan.
 * @param {File} file
 * @param {number} [maxWidth=1600]
 * @returns {Promise<Blob|File>}
 */
export async function resizeImageForPreview(file, maxWidth = 1600) {
  const mime = String(file?.type || '').toLowerCase();
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) {
    return file;
  }

  const imgUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal memuat pratinjau gambar'));
      el.src = imgUrl;
    });

    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (srcW <= maxWidth) {
      return file;
    }

    const scale = maxWidth / srcW;
    const targetW = Math.round(srcW * scale);
    const targetH = Math.round(srcH * scale);

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const outMime = mime === 'image/png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise((resolve) => {
      canvas.toBlob((b) => resolve(b || file), outMime, 0.85);
    });
    return blob;
  } finally {
    URL.revokeObjectURL(imgUrl);
  }
}

/**
 * Memvalidasi file gambar sebelum diunggah (kompatibilitas helper sederhana).
 * @param {File|null|undefined} file
 * @param {{ maxBytes?: number, allowedTypes?: string[] }} [opts]
 * @returns {{ valid: boolean, error: string }}
 */
export function validateImageFile(file, opts = {}) {
  const maxBytes = opts.maxBytes ?? ALLOWED_MEDIA_LIMITS.image;
  const allowedTypes = opts.allowedTypes ?? ['image/jpeg', 'image/png', 'image/webp'];

  if (!file) {
    return { valid: false, error: 'Pilih berkas gambar terlebih dahulu.' };
  }
  if (!allowedTypes.includes(file.type)) {
    return { valid: false, error: 'Format gambar harus JPG, PNG, atau WebP.' };
  }
  if (file.size > maxBytes) {
    return { valid: false, error: 'Ukuran gambar maksimal 10 MB.' };
  }
  return { valid: true, error: '' };
}

/**
 * Selector ringkas.
 * @param {string} selector
 * @param {ParentNode} [root=document]
 */
export function qs(selector, root = document) {
  return root.querySelector(selector);
}

/**
 * Selector jamak dalam bentuk array.
 * @param {string} selector
 * @param {ParentNode} [root=document]
 */
export function qsa(selector, root = document) {
  return Array.from(root.querySelectorAll(selector));
}

/**
 * Mengembangkan daftar acara special_days untuk tahun-tahun target.
 * Acara tahunan pada 29 Feb otomatis jatuh pada 28 Feb di tahun non-kabisat
 * dengan penanda isLeapAdjusted = true.
 * @param {Array<{ event_date: string, recurs_yearly?: boolean }>} events
 * @param {number[]} targetYears
 * @returns {Array<{ event: object, occurrenceDate: string, originalDate: string, isLeapAdjusted: boolean }>}
 */
export function expandSpecialDaysForYears(events, targetYears) {
  const years = Array.from(new Set(targetYears.map(Number))).sort((a, b) => a - b);
  const occurrences = [];

  for (const ev of events || []) {
    const parsed = parseDateOnly(ev.event_date);
    if (!parsed) continue;

    if (!ev.recurs_yearly) {
      if (years.includes(parsed.year)) {
        occurrences.push({
          event: ev,
          occurrenceDate: toDateOnlyString(parsed),
          originalDate: ev.event_date,
          isLeapAdjusted: false,
        });
      }
      continue;
    }

    for (const yr of years) {
      if (yr < parsed.year) continue;
      const maxDay = daysInMonth(yr, parsed.month);
      const day = Math.min(parsed.day, maxDay);
      const isLeapAdjusted = parsed.month === 2 && parsed.day === 29 && day === 28;
      occurrences.push({
        event: ev,
        occurrenceDate: `${yr}-${String(parsed.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
        originalDate: ev.event_date,
        isLeapAdjusted,
      });
    }
  }

  occurrences.sort((a, b) => a.occurrenceDate.localeCompare(b.occurrenceDate));
  return occurrences;
}

/**
 * Mencari acara terdekat berikutnya dan sisa hari menuju tanggal tersebut.
 */
export function getNextSpecialDayCountdown(events, nowDate = new Date(), timeZone = 'Asia/Jakarta') {
  const today = parseDateOnly(nowDate, timeZone);
  if (!today) return null;
  const todayStr = toDateOnlyString(today);

  const years = [today.year, today.year + 1];
  for (const ev of events || []) {
    const p = parseDateOnly(ev.event_date);
    if (p && !ev.recurs_yearly && p.year > today.year + 1) {
      years.push(p.year);
    }
  }

  const upcoming = expandSpecialDaysForYears(events, years).filter(
    (occ) => occ.occurrenceDate >= todayStr
  );

  if (upcoming.length === 0) return null;
  const next = upcoming[0];
  return {
    ...next,
    daysLeft: daysBetween(todayStr, next.occurrenceDate, timeZone),
  };
}

/**
 * Mengembalikan acara yang jendela pengingatnya dimulai hari ini (daysLeft === reminder_days).
 */
export function getTodaySpecialReminders(events, nowDate = new Date(), timeZone = 'Asia/Jakarta') {
  const today = parseDateOnly(nowDate, timeZone);
  if (!today) return [];
  const todayStr = toDateOnlyString(today);

  return expandSpecialDaysForYears(events, [today.year, today.year + 1]).filter((occ) => {
    if (occ.occurrenceDate < todayStr) return false;
    const daysLeft = daysBetween(todayStr, occ.occurrenceDate, timeZone);
    return daysLeft === Number(occ.event.reminder_days ?? 1);
  });
}

const YOUTUBE_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
]);

/**
 * Memvalidasi tautan Spotify / YouTube berdasarkan hostname resmi dan
 * menghasilkan URL embed resmi tanpa autoplay.
 * @param {string} rawUrl
 * @param {'spotify'|'youtube'} [expectedProvider]
 * @returns {{ valid: boolean, provider?: 'spotify'|'youtube', embedUrl?: string, normalizedUrl?: string, error: string }}
 */
export function parseMusicEmbedUrl(rawUrl, expectedProvider) {
  let parsed;
  try {
    parsed = new URL(String(rawUrl || '').trim());
  } catch {
    return { valid: false, error: 'Masukkan tautan URL yang valid.' };
  }

  if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
    return { valid: false, error: 'Tautan harus menggunakan HTTPS tanpa kredensial.' };
  }

  const host = parsed.hostname.toLowerCase();

  if (host === 'open.spotify.com') {
    if (expectedProvider && expectedProvider !== 'spotify') {
      return { valid: false, error: 'Tautan bukan berasal dari YouTube.' };
    }
    const match = /^\/(?:intl-[a-z-]+\/)?(track|album|playlist|episode|show)\/([A-Za-z0-9]+)(?:\/|$)/.exec(
      parsed.pathname
    );
    if (!match) {
      return {
        valid: false,
        error: 'Gunakan tautan lagu, album, atau playlist dari open.spotify.com.',
      };
    }
    const [, kind, id] = match;
    return {
      valid: true,
      provider: 'spotify',
      normalizedUrl: `https://open.spotify.com/${kind}/${id}`,
      embedUrl: `https://open.spotify.com/embed/${kind}/${id}`,
      error: '',
    };
  }

  if (host === 'youtu.be' || YOUTUBE_HOSTS.has(host)) {
    if (expectedProvider && expectedProvider !== 'youtube') {
      return { valid: false, error: 'Tautan harus berasal dari open.spotify.com.' };
    }
    let videoId = '';
    if (host === 'youtu.be') {
      const m = /^\/([A-Za-z0-9_-]{11})(?:\/|$)/.exec(parsed.pathname);
      if (m) videoId = m[1];
    } else if (parsed.pathname === '/watch') {
      const v = parsed.searchParams.get('v') || '';
      if (/^[A-Za-z0-9_-]{11}$/.test(v)) videoId = v;
    } else {
      const m = /^\/(?:shorts|embed)\/([A-Za-z0-9_-]{11})(?:\/|$)/.exec(parsed.pathname);
      if (m) videoId = m[1];
    }

    if (!videoId) {
      return {
        valid: false,
        error: 'Tautan YouTube harus merujuk ke satu video yang valid.',
      };
    }

    return {
      valid: true,
      provider: 'youtube',
      normalizedUrl: parsed.href,
      embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
      error: '',
    };
  }

  return {
    valid: false,
    error:
      expectedProvider === 'spotify'
        ? 'Tautan Spotify harus berasal dari open.spotify.com.'
        : expectedProvider === 'youtube'
        ? 'Tautan YouTube harus berasal dari youtube.com atau youtu.be.'
        : 'Host tidak dikenali. Gunakan open.spotify.com, youtube.com, atau youtu.be.',
  };
}
