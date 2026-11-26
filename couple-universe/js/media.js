import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config.js';
import { supabase } from './supabase.js';

const MEMORIES_BUCKET = 'memories';
const SIGNED_URL_TTL = 3600; // 1 jam sesuai spesifikasi
const REFRESH_MARGIN_MS = 60_000;

/** Cache signed URL di memori: path -> { url, expiresAtMs } */
const signedUrlCache = new Map();

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'video/mp4': 'mp4',
  'video/quicktime': 'mov',
};

/**
 * Membangun path Storage unik di dalam prefix ruang berdua.
 * @param {string} coupleSpaceId
 * @param {string} mimeType
 * @param {string} [subfolder='']
 * @returns {string}
 */
export function buildMemoryStoragePath(coupleSpaceId, mimeType, subfolder = '') {
  const ext = MIME_TO_EXT[mimeType] || 'bin';
  const id = window.crypto.randomUUID();
  const prefix = subfolder ? `${coupleSpaceId}/${subfolder}` : coupleSpaceId;
  return `${prefix}/${id}.${ext}`;
}

/**
 * Mengambil signed URL dari bucket privat 'memories' dengan cache di memori
 * dan pembaruan otomatis sebelum masa berlaku habis.
 * @param {string} storagePath
 * @param {number} [ttlSeconds=3600]
 * @returns {Promise<string>}
 */
export async function getSignedMediaUrl(storagePath, ttlSeconds = SIGNED_URL_TTL) {
  if (!storagePath) return '';

  const cached = signedUrlCache.get(storagePath);
  if (cached && cached.expiresAtMs - Date.now() > REFRESH_MARGIN_MS) {
    return cached.url;
  }

  const { data, error } = await supabase.storage
    .from(MEMORIES_BUCKET)
    .createSignedUrl(storagePath, ttlSeconds);

  if (error || !data?.signedUrl) {
    return '';
  }

  signedUrlCache.set(storagePath, {
    url: data.signedUrl,
    expiresAtMs: Date.now() + ttlSeconds * 1000,
  });

  return data.signedUrl;
}

/**
 * Menghapus cache signed URL untuk path tertentu.
 * @param {string} storagePath
 */
export function invalidateSignedMediaUrl(storagePath) {
  if (storagePath) {
    signedUrlCache.delete(storagePath);
  }
}

/**
 * Mengunggah berkas ke bucket privat 'memories' dengan progres per berkas.
 * @param {{ storagePath: string, file: File, onProgress?: (percent: number) => void }} opts
 * @returns {Promise<{ error: Error | null }>}
 */
export async function uploadMemoryFile({ storagePath, file, onProgress }) {
  const { data: sessionData } = await supabase.auth.getSession();
  const accessToken = sessionData?.session?.access_token;

  if (!accessToken) {
    return { error: new Error('Sesi tidak aktif.') };
  }

  if (typeof onProgress !== 'function') {
    const { error } = await supabase.storage
      .from(MEMORIES_BUCKET)
      .upload(storagePath, file, {
        contentType: file.type || 'application/octet-stream',
        upsert: false,
      });
    return { error: error || null };
  }

  const encodedPath = storagePath
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/');
  const endpoint = `${SUPABASE_URL.replace(/\/$/, '')}/storage/v1/object/${MEMORIES_BUCKET}/${encodedPath}`;

  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', endpoint, true);
    xhr.setRequestHeader('Authorization', `Bearer ${accessToken}`);
    xhr.setRequestHeader('apikey', SUPABASE_ANON_KEY);
    xhr.setRequestHeader('x-upsert', 'false');
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve({ error: null });
      } else {
        resolve({ error: new Error(`Unggah gagal (${xhr.status})`) });
      }
    };

    xhr.onerror = () => {
      resolve({ error: new Error('Koneksi terputus saat mengunggah berkas.') });
    };

    xhr.send(file);
  });
}

/**
 * Menghapus objek media dari bucket privat 'memories'.
 * @param {string} storagePath
 * @returns {Promise<{ error: Error | null }>}
 */
export async function deleteMemoryFile(storagePath) {
  if (!storagePath) return { error: null };
  invalidateSignedMediaUrl(storagePath);
  const { error } = await supabase.storage.from(MEMORIES_BUCKET).remove([storagePath]);
  return { error: error || null };
}
