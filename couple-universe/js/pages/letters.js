import { I18N } from '../i18n.js';
import { waitForAppContext } from '../layout.js';
import { supabase } from '../supabase.js';
import {
  createEmptyState,
  createFormModal,
  createSkeleton,
  createSvgIcon,
  openModal,
  setButtonLoading,
  setFieldError,
  showToast,
} from '../ui.js';
import { formatDateId } from '../utils.js';

const MAX_BODY_LEN = 3000;

function getOpenedStorageKey(userId) {
  return `olu_opened_letters_${userId}`;
}

function getOpenedIds(userId) {
  try {
    const raw = window.localStorage.getItem(getOpenedStorageKey(userId));
    const parsed = raw ? JSON.parse(raw) : [];
    return new Set(Array.isArray(parsed) ? parsed : []);
  } catch {
    return new Set();
  }
}

function markLetterOpened(userId, letterId) {
  const set = getOpenedIds(userId);
  set.add(letterId);
  try {
    window.localStorage.setItem(getOpenedStorageKey(userId), JSON.stringify(Array.from(set)));
  } catch {
    // Abaikan jika penyimpanan lokal dibatasi
  }
}

function toLocalDatetimeInputValue(isoString) {
  if (!isoString) return '';
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function buildStylePicker({ label, items, classPrefix, initialValue, onChange }) {
  const wrap = document.createElement('div');
  wrap.className = 'field';

  const lbl = document.createElement('span');
  lbl.className = 'field-label';
  lbl.textContent = label;

  const grid = document.createElement('div');
  grid.className = 'style-picker';
  grid.setAttribute('role', 'group');
  grid.setAttribute('aria-label', label);

  let current = Number(initialValue || 1);
  const buttons = items.map((item) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'style-swatch';
    btn.setAttribute('aria-pressed', String(item.id === current));

    const chip = document.createElement('span');
    chip.className = `style-swatch__chip ${classPrefix}-${item.id}`;
    chip.setAttribute('aria-hidden', 'true');

    const text = document.createElement('span');
    text.textContent = item.label;

    btn.append(chip, text);
    btn.addEventListener('click', () => {
      current = item.id;
      buttons.forEach((b, idx) => {
        b.setAttribute('aria-pressed', String(items[idx].id === current));
      });
      onChange(current);
    });
    grid.appendChild(btn);
    return btn;
  });

  wrap.append(lbl, grid);
  return wrap;
}

async function initLettersPage() {
  const root = document.getElementById('letters-root');
  if (!root) return;

  root.appendChild(createSkeleton('card', 3));

  const authState = await waitForAppContext();
  if (!authState) return;

  const { session, coupleSpace } = authState;
  const currentUserId = session.user.id;
  const viewerTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || coupleSpace.timezone || 'Asia/Jakarta';

  const state = {
    activeTab: 'inbox', // inbox | sent | drafts | collection
    inbox: [],
    authored: [],
    partnerId: null,
    partnerName: 'Pasangan',
  };

  async function loadPartner() {
    const { data: members } = await supabase
      .from('couple_members')
      .select('user_id')
      .eq('couple_space_id', coupleSpace.id)
      .is('left_at', null);

    const partnerRow = (members || []).find((m) => m.user_id !== currentUserId);
    if (!partnerRow) {
      state.partnerId = null;
      return;
    }

    state.partnerId = partnerRow.user_id;
    const { data: profile } = await supabase
      .from('profiles')
      .select('display_name, nickname')
      .eq('id', partnerRow.user_id)
      .maybeSingle();

    if (profile) {
      state.partnerName = profile.nickname || profile.display_name || 'Pasangan';
    }
  }

  async function loadLetters() {
    const [inboxRes, authoredRes] = await Promise.all([
      supabase.rpc('letters_inbox'),
      supabase
        .from('love_letters')
        .select('id, recipient_id, title, body, envelope_style, paper_style, status, opens_at, created_at, updated_at')
        .eq('couple_space_id', coupleSpace.id)
        .eq('sender_id', currentUserId)
        .order('created_at', { ascending: false }),
    ]);

    if (inboxRes.error || authoredRes.error) {
      showToast({ message: I18N.auth.errors.generic, type: 'error' });
      return;
    }

    state.inbox = inboxRes.data || [];
    state.authored = authoredRes.data || [];
  }

  function openComposeModal(existingDraft = null) {
    const isDraftEdit = Boolean(existingDraft);
    const { body, close } = createFormModal({
      title: isDraftEdit ? 'Sunting Draf Surat' : I18N.letters.composeBtn,
    });

    const form = document.createElement('form');
    form.className = 'auth-form';
    form.noValidate = true;

    if (!state.partnerId) {
      const notice = document.createElement('p');
      notice.className = 'form-alert';
      notice.textContent = I18N.letters.waitingPartner;
      form.appendChild(notice);
    }

    const titleField = document.createElement('div');
    titleField.className = 'field';
    const titleLabel = document.createElement('label');
    titleLabel.className = 'field-label';
    titleLabel.htmlFor = 'letter-title';
    titleLabel.textContent = 'Judul surat';
    const titleInput = document.createElement('input');
    titleInput.id = 'letter-title';
    titleInput.type = 'text';
    titleInput.className = 'input';
    titleInput.maxLength = 150;
    titleInput.required = true;
    titleInput.value = existingDraft?.title || '';
    titleInput.placeholder = 'Contoh: Untuk hari ketika kamu lelah';
    const titleErr = document.createElement('p');
    titleErr.className = 'field-error';
    titleErr.hidden = true;
    titleField.append(titleLabel, titleInput, titleErr);

    const bodyField = document.createElement('div');
    bodyField.className = 'field';
    const bodyLabel = document.createElement('label');
    bodyLabel.className = 'field-label';
    bodyLabel.htmlFor = 'letter-body';
    bodyLabel.textContent = 'Isi surat';
    const bodyInput = document.createElement('textarea');
    bodyInput.id = 'letter-body';
    bodyInput.className = 'textarea';
    bodyInput.style.minHeight = '140px';
    bodyInput.maxLength = MAX_BODY_LEN;
    bodyInput.required = true;
    bodyInput.value = existingDraft?.body || '';
    bodyInput.placeholder = 'Tulis surat dengan tenang dan tulus...';

    const charCount = document.createElement('p');
    charCount.className = 'field-hint';
    const updateCounter = () => {
      charCount.textContent = `${bodyInput.value.length} / ${MAX_BODY_LEN} karakter`;
    };
    updateCounter();
    bodyInput.addEventListener('input', updateCounter);

    const bodyErr = document.createElement('p');
    bodyErr.className = 'field-error';
    bodyErr.hidden = true;
    bodyField.append(bodyLabel, bodyInput, charCount, bodyErr);

    let envelopeStyle = existingDraft?.envelope_style || 1;
    let paperStyle = existingDraft?.paper_style || 1;

    const envPicker = buildStylePicker({
      label: 'Gaya amplop',
      items: I18N.letters.envelopes,
      classPrefix: 'swatch-env',
      initialValue: envelopeStyle,
      onChange: (val) => { envelopeStyle = val; },
    });

    const paperPicker = buildStylePicker({
      label: 'Gaya kertas',
      items: I18N.letters.papers,
      classPrefix: 'swatch-paper',
      initialValue: paperStyle,
      onChange: (val) => { paperStyle = val; },
    });

    const scheduleField = document.createElement('div');
    scheduleField.className = 'field';
    const schedLabel = document.createElement('label');
    schedLabel.className = 'field-label';
    schedLabel.htmlFor = 'letter-opens-at';
    schedLabel.textContent = 'Jadwalkan waktu buka (opsional)';
    const schedInput = document.createElement('input');
    schedInput.id = 'letter-opens-at';
    schedInput.type = 'datetime-local';
    schedInput.className = 'input';
    schedInput.value = toLocalDatetimeInputValue(existingDraft?.opens_at);
    const schedHint = document.createElement('p');
    schedHint.className = 'field-hint';
    schedHint.textContent = 'Waktu lokal kamu akan dikonversi ke UTC. Kosongkan jika langsung terbuka.';
    scheduleField.append(schedLabel, schedInput, schedHint);

    const actions = document.createElement('div');
    actions.style.display = 'flex';
    actions.style.flexWrap = 'wrap';
    actions.style.gap = 'var(--space-2)';

    const draftBtn = document.createElement('button');
    draftBtn.type = 'button';
    draftBtn.className = 'btn btn-secondary';
    draftBtn.textContent = I18N.letters.saveDraft;
    draftBtn.disabled = !state.partnerId;

    const sendBtn = document.createElement('button');
    sendBtn.type = 'submit';
    sendBtn.className = 'btn btn-primary';
    sendBtn.appendChild(createSvgIcon('send', 16));
    const sendLabel = document.createElement('span');
    sendLabel.textContent = I18N.letters.sendNow;
    sendBtn.appendChild(sendLabel);
    sendBtn.disabled = !state.partnerId;

    actions.append(draftBtn, sendBtn);

    if (isDraftEdit) {
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-ghost';
      delBtn.textContent = 'Hapus Draf';
      delBtn.addEventListener('click', () => {
        openModal({
          title: I18N.letters.deleteDraftTitle,
          message: I18N.letters.deleteDraftBody,
          confirmLabel: 'Ya, Hapus',
          onConfirm: async () => {
            const { error } = await supabase
              .from('love_letters')
              .delete()
              .eq('id', existingDraft.id);
            if (error) {
              showToast({ message: I18N.auth.errors.generic, type: 'error' });
              return;
            }
            showToast({ message: I18N.letters.deletedToast, type: 'info' });
            await loadLetters();
            renderPage();
            close();
          },
        });
      });
      actions.appendChild(delBtn);
    }

    form.append(titleField, bodyField, envPicker, paperPicker, scheduleField, actions);
    body.appendChild(form);
    titleInput.focus();

    const submitWithStatus = async (status, triggerBtn) => {
      let hasErr = false;
      const title = titleInput.value.trim();
      const letterBody = bodyInput.value;

      if (!title) {
        setFieldError(titleInput, titleErr, 'Judul surat tidak boleh kosong.');
        hasErr = true;
      } else {
        setFieldError(titleInput, titleErr, '');
      }

      if (!letterBody.trim()) {
        setFieldError(bodyInput, bodyErr, 'Isi surat tidak boleh kosong.');
        hasErr = true;
      } else {
        setFieldError(bodyInput, bodyErr, '');
      }

      if (hasErr || !state.partnerId) return;

      let opensAtIso = null;
      if (schedInput.value) {
        const parsed = new Date(schedInput.value);
        if (!Number.isNaN(parsed.getTime())) {
          opensAtIso = parsed.toISOString();
        }
      }

      const payload = {
        couple_space_id: coupleSpace.id,
        sender_id: currentUserId,
        recipient_id: state.partnerId,
        title,
        body: letterBody,
        envelope_style: envelopeStyle,
        paper_style: paperStyle,
        status,
        opens_at: opensAtIso,
      };

      setButtonLoading(triggerBtn, true);
      const res = isDraftEdit
        ? await supabase.from('love_letters').update(payload).eq('id', existingDraft.id)
        : await supabase.from('love_letters').insert(payload);
      setButtonLoading(triggerBtn, false);

      if (res.error) {
        showToast({ message: I18N.auth.errors.generic, type: 'error' });
        return;
      }

      showToast({
        message: status === 'draft' ? I18N.letters.draftSavedToast : I18N.letters.sentToast,
        type: 'success',
      });
      state.activeTab = status === 'draft' ? 'drafts' : 'sent';
      await loadLetters();
      renderPage();
      close();
    };

    draftBtn.addEventListener('click', () => submitWithStatus('draft', draftBtn));
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      submitWithStatus('sent', sendBtn);
    });
  }

  function openLetterViewer(letter, { animateEnvelope = false } = {}) {
    const { body } = createFormModal({
      title: `Dari ${letter.sender_name || state.partnerName}`,
    });

    const renderSheet = (reveal) => {
      body.textContent = '';
      const sheet = document.createElement('article');
      sheet.className = `letter-sheet letter-sheet--${letter.paper_style || 1}${reveal ? ' letter-sheet--reveal' : ''}`;

      const title = document.createElement('h3');
      title.className = 'letter-sheet__title';
      title.textContent = letter.title || '';

      const meta = document.createElement('p');
      meta.className = 'letter-sheet__meta';
      meta.textContent = formatDateId(letter.created_at, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }, viewerTimeZone);

      const content = document.createElement('div');
      content.className = 'letter-sheet__body';
      content.textContent = letter.body || '';

      sheet.append(title, meta, content);
      body.appendChild(sheet);
    };

    if (!animateEnvelope) {
      renderSheet(false);
      return;
    }

    const stage = document.createElement('div');
    stage.className = 'envelope-stage';

    const envBtn = document.createElement('button');
    envBtn.type = 'button';
    envBtn.className = `envelope-trigger envelope-trigger--${letter.envelope_style || 1}`;
    envBtn.setAttribute('aria-label', I18N.letters.openPrompt);

    const flap = document.createElement('span');
    flap.className = 'envelope-flap';
    flap.setAttribute('aria-hidden', 'true');

    const icon = createSvgIcon('mailOpen', 28);
    const promptText = document.createElement('span');
    promptText.className = 'field-label';
    promptText.textContent = I18N.letters.openPrompt;

    envBtn.append(flap, icon, promptText);
    stage.appendChild(envBtn);
    body.appendChild(stage);
    envBtn.focus();

    let opening = false;
    const triggerOpen = () => {
      if (opening) return;
      opening = true;
      envBtn.classList.add('is-opening');

      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const delayMs = reduced ? 160 : 500;

      window.setTimeout(() => {
        markLetterOpened(currentUserId, letter.id);
        renderSheet(true);
        renderPage();
      }, delayMs);
    };

    envBtn.addEventListener('click', triggerOpen);
    envBtn.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        triggerOpen();
      }
    });
  }

  function renderPage() {
    root.textContent = '';

    const header = document.createElement('div');
    header.className = 'letters-header';

    const titleWrap = document.createElement('div');
    const h1 = document.createElement('h1');
    h1.className = 'page-header__title';
    h1.textContent = I18N.pages.letters.title;
    const sub = document.createElement('p');
    sub.className = 'page-header__subtitle';
    sub.textContent = I18N.pages.letters.subtitle;
    titleWrap.append(h1, sub);

    const composeBtn = document.createElement('button');
    composeBtn.type = 'button';
    composeBtn.className = 'btn btn-primary';
    composeBtn.appendChild(createSvgIcon('plus', 16));
    const composeTxt = document.createElement('span');
    composeTxt.textContent = I18N.letters.composeBtn;
    composeBtn.appendChild(composeTxt);
    composeBtn.addEventListener('click', () => openComposeModal());

    header.append(titleWrap, composeBtn);
    root.appendChild(header);

    const tabs = [
      { id: 'inbox', label: I18N.letters.tabs.inbox },
      { id: 'sent', label: I18N.letters.tabs.sent },
      { id: 'drafts', label: I18N.letters.tabs.drafts },
      { id: 'collection', label: I18N.letters.tabs.collection },
    ];

    const tabList = document.createElement('div');
    tabList.className = 'letters-tabs';
    tabList.setAttribute('role', 'tablist');
    tabList.setAttribute('aria-label', 'Kategori surat');

    tabs.forEach((t, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'tab-btn';
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', String(state.activeTab === t.id));
      btn.tabIndex = state.activeTab === t.id ? 0 : -1;
      btn.textContent = t.label;
      btn.addEventListener('click', () => {
        state.activeTab = t.id;
        renderPage();
      });
      btn.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
          event.preventDefault();
          const next = event.key === 'ArrowRight'
            ? (idx + 1) % tabs.length
            : (idx - 1 + tabs.length) % tabs.length;
          state.activeTab = tabs[next].id;
          renderPage();
        }
      });
      tabList.appendChild(btn);
    });
    root.appendChild(tabList);

    const openedIds = getOpenedIds(currentUserId);
    const panel = document.createElement('div');
    panel.setAttribute('role', 'tabpanel');

    if (state.activeTab === 'inbox') {
      const items = state.inbox.filter((l) => l.is_locked || !openedIds.has(l.id));
      if (items.length === 0) {
        panel.appendChild(
          createEmptyState({
            icon: 'letters',
            title: I18N.letters.emptyInboxTitle,
            message: I18N.letters.emptyInboxBody,
            actionLabel: I18N.letters.composeBtn,
            onAction: () => openComposeModal(),
          })
        );
      } else {
        const grid = document.createElement('div');
        grid.className = 'letters-grid';
        for (const item of items) {
          if (item.is_locked) {
            const card = document.createElement('article');
            card.className = `letter-card letter-card--env-${item.envelope_style || 1}`;

            const seal = document.createElement('div');
            seal.className = 'letter-card__seal';
            seal.appendChild(createSvgIcon('lock', 15));
            const sealTxt = document.createElement('span');
            sealTxt.textContent = `Dari ${item.sender_name}`;
            seal.appendChild(sealTxt);

            const lockedNote = document.createElement('p');
            lockedNote.className = 'letter-card__title';
            const formatted = formatDateId(item.opens_at, {
              day: 'numeric',
              month: 'long',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            }, viewerTimeZone);
            lockedNote.textContent = `${I18N.letters.lockedLabel} ${formatted}`;

            card.append(seal, lockedNote);
            grid.appendChild(card);
          } else {
            const card = document.createElement('button');
            card.type = 'button';
            card.className = `letter-card letter-card--env-${item.envelope_style || 1}`;

            const seal = document.createElement('div');
            seal.className = 'letter-card__seal';
            seal.appendChild(createSvgIcon('mailOpen', 15));
            const sealTxt = document.createElement('span');
            sealTxt.textContent = `Dari ${item.sender_name}`;
            seal.appendChild(sealTxt);

            const title = document.createElement('h2');
            title.className = 'letter-card__title';
            title.textContent = item.title || 'Surat untukmu';

            const meta = document.createElement('p');
            meta.className = 'letter-card__meta';
            meta.textContent = I18N.letters.openPrompt;

            card.append(seal, title, meta);
            card.addEventListener('click', () => openLetterViewer(item, { animateEnvelope: true }));
            grid.appendChild(card);
          }
        }
        panel.appendChild(grid);
      }
    } else if (state.activeTab === 'collection') {
      const items = state.inbox.filter((l) => !l.is_locked && openedIds.has(l.id));
      if (items.length === 0) {
        panel.appendChild(
          createEmptyState({
            icon: 'letters',
            title: I18N.letters.emptyCollectionTitle,
            message: I18N.letters.emptyCollectionBody,
            actionLabel: I18N.letters.tabs.inbox,
            onAction: () => {
              state.activeTab = 'inbox';
              renderPage();
            },
          })
        );
      } else {
        const grid = document.createElement('div');
        grid.className = 'letters-grid';
        for (const item of items) {
          const card = document.createElement('button');
          card.type = 'button';
          card.className = `letter-card letter-card--env-${item.envelope_style || 1}`;

          const seal = document.createElement('div');
          seal.className = 'letter-card__seal';
          seal.appendChild(createSvgIcon('mailOpen', 15));
          const sealTxt = document.createElement('span');
          sealTxt.textContent = `Dari ${item.sender_name}`;
          seal.appendChild(sealTxt);

          const title = document.createElement('h2');
          title.className = 'letter-card__title';
          title.textContent = item.title || '';

          const meta = document.createElement('p');
          meta.className = 'letter-card__meta';
          meta.textContent = formatDateId(item.created_at, { day: 'numeric', month: 'long', year: 'numeric' }, viewerTimeZone);

          card.append(seal, title, meta);
          card.addEventListener('click', () => openLetterViewer(item, { animateEnvelope: false }));
          grid.appendChild(card);
        }
        panel.appendChild(grid);
      }
    } else if (state.activeTab === 'sent') {
      const items = state.authored.filter((l) => l.status === 'sent');
      if (items.length === 0) {
        panel.appendChild(
          createEmptyState({
            icon: 'letters',
            title: I18N.letters.emptySentTitle,
            message: I18N.letters.emptySentBody,
            actionLabel: I18N.letters.composeBtn,
            onAction: () => openComposeModal(),
          })
        );
      } else {
        const grid = document.createElement('div');
        grid.className = 'letters-grid';
        for (const item of items) {
          const card = document.createElement('button');
          card.type = 'button';
          card.className = `letter-card letter-card--env-${item.envelope_style || 1}`;

          const seal = document.createElement('div');
          seal.className = 'letter-card__seal';
          seal.appendChild(createSvgIcon('send', 14));
          const sealTxt = document.createElement('span');
          sealTxt.textContent = `Untuk ${state.partnerName}`;
          seal.appendChild(sealTxt);

          const title = document.createElement('h2');
          title.className = 'letter-card__title';
          title.textContent = item.title;

          const meta = document.createElement('p');
          meta.className = 'letter-card__meta';
          if (item.opens_at && new Date(item.opens_at) > new Date()) {
            const sched = formatDateId(item.opens_at, {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
            }, viewerTimeZone);
            meta.textContent = `${I18N.letters.lockedLabel} ${sched}`;
          } else {
            meta.textContent = formatDateId(item.created_at, { day: 'numeric', month: 'long', year: 'numeric' }, viewerTimeZone);
          }

          card.append(seal, title, meta);
          card.addEventListener('click', () =>
            openLetterViewer({ ...item, sender_name: 'Kamu' }, { animateEnvelope: false })
          );
          grid.appendChild(card);
        }
        panel.appendChild(grid);
      }
    } else {
      const items = state.authored.filter((l) => l.status === 'draft');
      if (items.length === 0) {
        panel.appendChild(
          createEmptyState({
            icon: 'letters',
            title: I18N.letters.emptyDraftsTitle,
            message: I18N.letters.emptyDraftsBody,
            actionLabel: I18N.letters.composeBtn,
            onAction: () => openComposeModal(),
          })
        );
      } else {
        const grid = document.createElement('div');
        grid.className = 'letters-grid';
        for (const item of items) {
          const card = document.createElement('button');
          card.type = 'button';
          card.className = `letter-card letter-card--env-${item.envelope_style || 1}`;

          const seal = document.createElement('div');
          seal.className = 'letter-card__seal';
          seal.appendChild(createSvgIcon('edit', 14));
          const sealTxt = document.createElement('span');
          sealTxt.textContent = 'Draf';
          seal.appendChild(sealTxt);

          const title = document.createElement('h2');
          title.className = 'letter-card__title';
          title.textContent = item.title;

          const meta = document.createElement('p');
          meta.className = 'letter-card__meta';
          meta.textContent = `Diperbarui ${formatDateId(item.updated_at, { day: 'numeric', month: 'short' }, viewerTimeZone)}`;

          card.append(seal, title, meta);
          card.addEventListener('click', () => openComposeModal(item));
          grid.appendChild(card);
        }
        panel.appendChild(grid);
      }
    }

    root.appendChild(panel);
  }

  await loadPartner();
  await loadLetters();
  renderPage();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initLettersPage);
} else {
  initLettersPage();
}
