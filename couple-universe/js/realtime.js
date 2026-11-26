import { I18N } from './i18n.js';
import { isSupabaseConfigured, supabase } from './supabase.js';

let activeChannel = null;
let currentStatus = 'connecting';
let hadDisconnect = false;

const statusListeners = new Set();
const notificationListeners = new Set();
let activeReconnectCb = null;

function notifyStatus(status) {
  currentStatus = status;
  for (const fn of statusListeners) {
    fn(status);
  }
}

/**
 * Mendaftarkan listener status koneksi Realtime ('synced' | 'reconnecting' | 'connecting').
 */
export function onRealtimeStatus(listener) {
  statusListeners.add(listener);
  listener(currentStatus);
  return () => statusListeners.delete(listener);
}

/**
 * Mendaftarkan listener notifikasi baru dari Realtime.
 */
export function onRealtimeNotification(listener) {
  notificationListeners.add(listener);
  return () => notificationListeners.delete(listener);
}

/**
 * Menghapus channel Realtime aktif jika ada.
 */
export async function disconnectCoupleChannel() {
  if (!activeChannel) return;
  const ch = activeChannel;
  activeChannel = null;
  try {
    await supabase.removeChannel(ch);
  } catch {
    // Abaikan error saat cleanup unload
  }
}

/**
 * Membuka SATU channel Realtime per halaman, difilter oleh couple_space_id,
 * untuk mendengarkan tabel notifications dan tabel khusus halaman terkait.
 *
 * @param {{
 *   coupleSpaceId: string,
 *   userId: string,
 *   pageId: string,
 *   subscriptions?: Array<{ table: string, event?: '*'|'INSERT'|'UPDATE'|'DELETE', filter?: string, handler: (payload: object) => void }>,
 *   onReconnect?: () => void | Promise<void>
 * }} opts
 */
export async function connectCoupleChannel({
  coupleSpaceId,
  userId,
  pageId,
  subscriptions = [],
  onReconnect,
}) {
  if (!isSupabaseConfigured() || !coupleSpaceId) return null;

  await disconnectCoupleChannel();
  activeReconnectCb = typeof onReconnect === 'function' ? onReconnect : null;
  notifyStatus('connecting');

  const channel = supabase.channel(`space:${coupleSpaceId}:${pageId}`);

  // Listener notifikasi untuk penerima di ruang ini
  channel.on(
    'postgres_changes',
    {
      event: 'INSERT',
      schema: 'public',
      table: 'notifications',
      filter: `couple_space_id=eq.${coupleSpaceId}`,
    },
    (payload) => {
      const row = payload?.new;
      if (row && row.recipient_id === userId) {
        for (const fn of notificationListeners) {
          fn(row);
        }
      }
    }
  );

  // Listener tambahan khusus halaman (dalam channel yang sama)
  for (const sub of subscriptions) {
    const config = {
      event: sub.event || '*',
      schema: 'public',
      table: sub.table,
    };
    if (sub.filter !== null) {
      config.filter = sub.filter || `couple_space_id=eq.${coupleSpaceId}`;
    }
    channel.on('postgres_changes', config, (payload) => {
      sub.handler(payload);
    });
  }

  channel.subscribe((status) => {
    if (status === 'SUBSCRIBED') {
      const shouldRefetch = hadDisconnect;
      hadDisconnect = false;
      notifyStatus('synced');
      if (shouldRefetch && typeof activeReconnectCb === 'function') {
        activeReconnectCb();
      }
    } else if (
      status === 'CHANNEL_ERROR' ||
      status === 'TIMED_OUT' ||
      status === 'CLOSED'
    ) {
      hadDisconnect = true;
      notifyStatus('reconnecting');
    }
  });

  activeChannel = channel;
  return channel;
}

/**
 * Membuka channel notifikasi standar bila halaman belum mendaftarkan listener sendiri.
 */
export function ensureNotificationsChannel({ coupleSpaceId, userId, pageId }) {
  if (activeChannel) return;
  connectCoupleChannel({ coupleSpaceId, userId, pageId, subscriptions: [] });
}

export function getRealtimeStatusLabel(status) {
  return status === 'synced' ? I18N.realtime.synced : I18N.realtime.reconnecting;
}

window.addEventListener('offline', () => {
  hadDisconnect = true;
  notifyStatus('reconnecting');
});

window.addEventListener('online', () => {
  if (activeChannel && typeof activeReconnectCb === 'function') {
    activeReconnectCb();
  }
});

window.addEventListener('pagehide', () => {
  disconnectCoupleChannel();
});
