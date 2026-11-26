import { getSessionSafe } from '../auth.js';
import { I18N } from '../i18n.js';
import { isSupabaseConfigured, supabase } from '../supabase.js';
import { qs } from '../utils.js';

function applyVerifiedState(messageEl, actionEl) {
  messageEl.textContent = I18N.auth.verify.subtitleSuccess;
  actionEl.href = 'couple.html';
  actionEl.textContent = I18N.auth.verify.toCouple;
}

async function initVerify() {
  const messageEl = qs('#verify-message');
  const actionEl = qs('#verify-primary-action');
  if (!messageEl || !actionEl) return;

  const { session } = await getSessionSafe();
  if (session) {
    applyVerifiedState(messageEl, actionEl);
    return;
  }

  if (isSupabaseConfigured()) {
    supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (nextSession) {
        applyVerifiedState(messageEl, actionEl);
      }
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initVerify);
} else {
  initVerify();
}
