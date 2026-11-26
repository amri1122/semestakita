import {
  createCoupleSpace,
  disconnectCoupleSpace,
  getActiveCoupleSpace,
  joinCoupleSpace,
  normalizeInviteCode,
  regenerateInvitation,
  requireAuth,
  signOut,
} from '../auth.js';
import { I18N } from '../i18n.js';
import {
  openModal,
  setButtonLoading,
  setFieldError,
  setFormAlert,
  showToast,
} from '../ui.js';
import { formatDateId, qs } from '../utils.js';

function getJoinErrorMessage(code) {
  if (code === 'rate_limit') return I18N.auth.errors.rateLimit;
  if (code === 'not_configured') return I18N.auth.errors.notConfigured;
  return I18N.auth.couple.joinErrors[code] || I18N.auth.errors.generic;
}

function setupTabs(tabs, panels) {
  const activateTab = (targetTab) => {
    tabs.forEach((tab) => {
      const selected = tab === targetTab;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    panels.forEach((panel) => {
      panel.hidden = panel.id !== targetTab.getAttribute('aria-controls');
    });
  };

  tabs.forEach((tab, index) => {
    tab.addEventListener('click', () => activateTab(tab));
    tab.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
        event.preventDefault();
        const nextIndex =
          event.key === 'ArrowRight'
            ? (index + 1) % tabs.length
            : (index - 1 + tabs.length) % tabs.length;
        activateTab(tabs[nextIndex]);
        tabs[nextIndex].focus();
      }
    });
  });
}

async function copyToClipboard(text) {
  if (navigator.clipboard && window.isSecureContext) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const temp = document.createElement('textarea');
  temp.value = text;
  temp.style.position = 'fixed';
  temp.style.opacity = '0';
  document.body.appendChild(temp);
  temp.select();
  document.execCommand('copy');
  temp.remove();
}

async function initCouplePage() {
  const mainEl = qs('#main-content');
  const session = await requireAuth();
  if (!session) return;
  if (mainEl) mainEl.hidden = false;

  const signOutBtn = qs('#couple-signout-btn');
  if (signOutBtn) {
    signOutBtn.addEventListener('click', () => signOut());
  }

  const setupView = qs('#couple-setup-view');
  const activeView = qs('#couple-active-view');

  const tabCreate = qs('#tab-create');
  const tabJoin = qs('#tab-join');
  const panelCreate = qs('#panel-create');
  const panelJoin = qs('#panel-join');
  setupTabs([tabCreate, tabJoin], [panelCreate, panelJoin]);

  const createForm = qs('#create-space-form');
  const createAlert = qs('#create-space-alert');
  const spaceNameInput = qs('#space-name');
  const spaceNameErr = qs('#space-name-error');
  const startDateInput = qs('#space-start-date');
  const createSubmit = qs('#create-space-submit');

  const joinForm = qs('#join-space-form');
  const joinAlert = qs('#join-space-alert');
  const codeInput = qs('#invite-code-input');
  const codeErr = qs('#invite-code-error');
  const joinSubmit = qs('#join-space-submit');

  const activeNameEl = qs('#active-space-name');
  const activeMetaEl = qs('#active-space-meta');
  const inviteBox = qs('#invite-result-box');
  const codeDisplay = qs('#invite-code-display');
  const expiryDisplay = qs('#invite-expiry-display');
  const copyBtn = qs('#copy-code-btn');
  const shareBtn = qs('#share-code-btn');
  const regenBtn = qs('#regenerate-code-btn');
  const disconnectBtn = qs('#disconnect-space-btn');

  let currentInviteCode = '';

  const showInviteResult = (code, expiresAt) => {
    currentInviteCode = code;
    codeDisplay.textContent = code;
    const formattedExpiry = formatDateId(expiresAt, {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
    expiryDisplay.textContent = formattedExpiry
      ? `Berlaku hingga ${formattedExpiry}`
      : 'Berlaku selama 7 hari';
    inviteBox.hidden = false;
  };

  const renderActiveSpace = (space, freshInvite = null) => {
    setupView.hidden = true;
    activeView.hidden = false;
    activeNameEl.textContent = space.name;

    const parts = [];
    if (space.relationship_start_date) {
      const dateStr = formatDateId(`${space.relationship_start_date}T00:00:00`, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
      parts.push(`Dimulai ${dateStr}`);
    }
    const count = space.member_count ?? 1;
    parts.push(`${count}/2 anggota terhubung`);
    activeMetaEl.textContent = parts.join(' · ');

    if (freshInvite) {
      showInviteResult(freshInvite.code, freshInvite.expires_at);
    } else {
      inviteBox.hidden = true;
    }

    regenBtn.hidden = count >= 2;
  };

  const existingSpace = await getActiveCoupleSpace();
  if (existingSpace) {
    renderActiveSpace(existingSpace);
  }

  if (codeInput) {
    codeInput.addEventListener('input', () => {
      codeInput.value = normalizeInviteCode(codeInput.value);
    });
  }

  if (createForm) {
    createForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      setFormAlert(createAlert, '');

      const name = spaceNameInput.value.trim();
      const startDate = startDateInput.value;

      if (!name) {
        setFieldError(spaceNameInput, spaceNameErr, I18N.auth.validation.spaceNameRequired);
        return;
      }
      setFieldError(spaceNameInput, spaceNameErr, '');

      setButtonLoading(createSubmit, true, I18N.auth.login.submitting);
      const res = await createCoupleSpace(name, startDate);
      setButtonLoading(createSubmit, false);

      if (!res.ok) {
        setFormAlert(createAlert, getJoinErrorMessage(res.error), 'error');
        return;
      }

      renderActiveSpace(
        {
          id: res.couple_space_id,
          name: res.name,
          relationship_start_date: res.relationship_start_date,
          member_count: 1,
        },
        { code: res.code, expires_at: res.expires_at }
      );
    });
  }

  if (joinForm) {
    joinForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      setFormAlert(joinAlert, '');

      const cleaned = normalizeInviteCode(codeInput.value);
      if (cleaned.length !== 10) {
        setFieldError(codeInput, codeErr, I18N.auth.validation.codeRequired);
        return;
      }
      setFieldError(codeInput, codeErr, '');

      setButtonLoading(joinSubmit, true, I18N.auth.login.submitting);
      const res = await joinCoupleSpace(cleaned);
      setButtonLoading(joinSubmit, false);

      if (!res.ok) {
        setFormAlert(joinAlert, getJoinErrorMessage(res.error), 'error');
        return;
      }

      showToast({ message: 'Berhasil bergabung ke ruang berdua.', type: 'success' });
      window.location.replace('dashboard.html');
    });
  }

  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      if (!currentInviteCode) return;
      await copyToClipboard(currentInviteCode);
      showToast({ message: I18N.auth.couple.copiedToast, type: 'success' });
    });
  }

  if (shareBtn) {
    shareBtn.addEventListener('click', async () => {
      if (!currentInviteCode) return;
      const shareText = `${I18N.auth.couple.shareText}${currentInviteCode}`;
      if (navigator.share) {
        try {
          await navigator.share({
            title: I18N.brand.name,
            text: shareText,
          });
          return;
        } catch {
          // Abaikan jika pengguna membatalkan dialog share bawaan
        }
      }
      await copyToClipboard(shareText);
      showToast({ message: I18N.auth.couple.copiedToast, type: 'success' });
    });
  }

  if (regenBtn) {
    regenBtn.addEventListener('click', async () => {
      setButtonLoading(regenBtn, true, I18N.auth.login.submitting);
      const res = await regenerateInvitation();
      setButtonLoading(regenBtn, false);

      if (!res.ok) {
        showToast({ message: getJoinErrorMessage(res.error), type: 'error' });
        return;
      }

      showInviteResult(res.code, res.expires_at);
      showToast({ message: I18N.auth.couple.regeneratedToast, type: 'success' });
    });
  }

  if (disconnectBtn) {
    disconnectBtn.addEventListener('click', () => {
      openModal({
        title: I18N.auth.couple.disconnectModalTitle,
        message: I18N.auth.couple.disconnectModalBody,
        confirmLabel: I18N.auth.couple.disconnectModalConfirm,
        cancelLabel: I18N.shell.cancelDefault,
        onConfirm: async () => {
          const res = await disconnectCoupleSpace();
          if (!res.ok) {
            showToast({ message: getJoinErrorMessage(res.error), type: 'error' });
            return;
          }
          currentInviteCode = '';
          inviteBox.hidden = true;
          activeView.hidden = true;
          setupView.hidden = false;
          showToast({ message: I18N.auth.couple.disconnectedToast, type: 'info' });
        },
      });
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initCouplePage);
} else {
  initCouplePage();
}
