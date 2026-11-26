import { I18N } from '../i18n.js';
import { waitForAppContext } from '../layout.js';
import { supabase } from '../supabase.js';
import {
  createEmptyState,
  createFormModal,
  createSkeleton,
  createSvgIcon,
  setButtonLoading,
  setFieldError,
  showToast,
} from '../ui.js';
import { formatDateId } from '../utils.js';

const CATEGORY_KEYS = ['encouragement', 'missing_you', 'birthday', 'apology', 'thanks', 'other'];
const MAX_MSG_LEN = 500;

async function initSurprisesPage() {
  const root = document.getElementById('surprises-root');
  if (!root) return;

  root.appendChild(createSkeleton('card', 3));

  const authState = await waitForAppContext();
  if (!authState) return;

  const { session, coupleSpace } = authState;
  const currentUserId = session.user.id;
  const viewerTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || coupleSpace.timezone || 'Asia/Jakarta';

  const state = {
    activeTab: 'inbox', // inbox | sent
    inbox: [],
    sent: [],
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

  async function loadSurprises() {
    const [inboxRes, sentRes] = await Promise.all([
      supabase.rpc('surprises_inbox'),
      supabase
        .from('surprises')
        .select('id, category, title, message, opens_at, opened_at, created_at')
        .eq('couple_space_id', coupleSpace.id)
        .eq('sender_id', currentUserId)
        .order('created_at', { ascending: false }),
    ]);

    if (inboxRes.error || sentRes.error) {
      showToast({ message: I18N.auth.errors.generic, type: 'error' });
      return;
    }

    state.inbox = inboxRes.data || [];
    state.sent = sentRes.data || [];
  }

  function openComposeModal() {
    const { body, close } = createFormModal({ title: I18N.surprises.createBtn });

    const formWrap = document.createElement('div');
    const previewWrap = document.createElement('div');
    previewWrap.hidden = true;

    const form = document.createElement('form');
    form.className = 'auth-form';
    form.noValidate = true;

    if (!state.partnerId) {
      const notice = document.createElement('p');
      notice.className = 'form-alert';
      notice.textContent = I18N.surprises.waitingPartner;
      form.appendChild(notice);
    }

    const catField = document.createElement('div');
    catField.className = 'field';
    const catLabel = document.createElement('label');
    catLabel.className = 'field-label';
    catLabel.htmlFor = 'surp-cat';
    catLabel.textContent = 'Kategori';
    const catSelect = document.createElement('select');
    catSelect.id = 'surp-cat';
    catSelect.className = 'select';
    for (const key of CATEGORY_KEYS) {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = I18N.surprises.categories[key];
      catSelect.appendChild(opt);
    }
    catField.append(catLabel, catSelect);

    const titleField = document.createElement('div');
    titleField.className = 'field';
    const titleLabel = document.createElement('label');
    titleLabel.className = 'field-label';
    titleLabel.htmlFor = 'surp-title';
    titleLabel.textContent = 'Judul kejutan';
    const titleInput = document.createElement('input');
    titleInput.id = 'surp-title';
    titleInput.type = 'text';
    titleInput.className = 'input';
    titleInput.maxLength = 120;
    titleInput.required = true;
    titleInput.placeholder = 'Contoh: Buka saat hari terasa berat';
    const titleErr = document.createElement('p');
    titleErr.className = 'field-error';
    titleErr.hidden = true;
    titleField.append(titleLabel, titleInput, titleErr);

    const msgField = document.createElement('div');
    msgField.className = 'field';
    const msgLabel = document.createElement('label');
    msgLabel.className = 'field-label';
    msgLabel.htmlFor = 'surp-msg';
    msgLabel.textContent = 'Pesan';
    const msgInput = document.createElement('textarea');
    msgInput.id = 'surp-msg';
    msgInput.className = 'textarea';
    msgInput.maxLength = MAX_MSG_LEN;
    msgInput.required = true;
    msgInput.placeholder = 'Tulis pesan tulus untuk pasanganmu...';
    const msgCount = document.createElement('p');
    msgCount.className = 'field-hint';
    msgCount.textContent = `0 / ${MAX_MSG_LEN} karakter`;
    msgInput.addEventListener('input', () => {
      msgCount.textContent = `${msgInput.value.length} / ${MAX_MSG_LEN} karakter`;
    });
    const msgErr = document.createElement('p');
    msgErr.className = 'field-error';
    msgErr.hidden = true;
    msgField.append(msgLabel, msgInput, msgCount, msgErr);

    const schedField = document.createElement('div');
    schedField.className = 'field';
    const schedLabel = document.createElement('label');
    schedLabel.className = 'field-label';
    schedLabel.htmlFor = 'surp-opens-at';
    schedLabel.textContent = 'Jadwalkan waktu buka (opsional)';
    const schedInput = document.createElement('input');
    schedInput.id = 'surp-opens-at';
    schedInput.type = 'datetime-local';
    schedInput.className = 'input';
    schedField.append(schedLabel, schedInput);

    const previewBtn = document.createElement('button');
    previewBtn.type = 'submit';
    previewBtn.className = 'btn btn-primary';
    previewBtn.textContent = I18N.surprises.previewBtn;
    previewBtn.disabled = !state.partnerId;

    form.append(catField, titleField, msgField, schedField, previewBtn);
    formWrap.appendChild(form);
    body.append(formWrap, previewWrap);
    titleInput.focus();

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      let hasErr = false;
      const title = titleInput.value.trim();
      const message = msgInput.value.trim();

      if (!title) {
        setFieldError(titleInput, titleErr, 'Judul kejutan tidak boleh kosong.');
        hasErr = true;
      } else {
        setFieldError(titleInput, titleErr, '');
      }

      if (!message) {
        setFieldError(msgInput, msgErr, 'Pesan tidak boleh kosong.');
        hasErr = true;
      } else {
        setFieldError(msgInput, msgErr, '');
      }

      if (hasErr || !state.partnerId) return;

      previewWrap.textContent = '';

      const previewCard = document.createElement('article');
      previewCard.className = 'surprise-preview-card';

      const badge = document.createElement('span');
      badge.className = 'diary-badge';
      badge.style.alignSelf = 'flex-start';
      badge.textContent = I18N.surprises.categories[catSelect.value] || catSelect.value;

      const pTitle = document.createElement('h3');
      pTitle.className = 'surprise-box-card__title';
      pTitle.textContent = title;

      const pMsg = document.createElement('p');
      pMsg.className = 'surprise-reveal-card__message';
      pMsg.textContent = message;

      previewCard.append(badge, pTitle, pMsg);

      if (schedInput.value) {
        const pSched = document.createElement('p');
        pSched.className = 'field-hint';
        pSched.textContent = `${I18N.surprises.lockedPrefix} ${formatDateId(new Date(schedInput.value), {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }, viewerTimeZone)}`;
        previewCard.appendChild(pSched);
      }

      const actions = document.createElement('div');
      actions.style.display = 'flex';
      actions.style.flexWrap = 'wrap';
      actions.style.gap = 'var(--space-2)';
      actions.style.marginTop = 'var(--space-4)';

      const backEditBtn = document.createElement('button');
      backEditBtn.type = 'button';
      backEditBtn.className = 'btn btn-ghost';
      backEditBtn.textContent = 'Kembali Ubah';
      backEditBtn.addEventListener('click', () => {
        previewWrap.hidden = true;
        formWrap.hidden = false;
      });

      const sendBtn = document.createElement('button');
      sendBtn.type = 'button';
      sendBtn.className = 'btn btn-primary';
      sendBtn.textContent = I18N.surprises.sendBtn;
      sendBtn.addEventListener('click', async () => {
        let opensAtIso = null;
        if (schedInput.value) {
          const d = new Date(schedInput.value);
          if (!Number.isNaN(d.getTime())) opensAtIso = d.toISOString();
        }

        setButtonLoading(sendBtn, true);
        const { error } = await supabase.from('surprises').insert({
          couple_space_id: coupleSpace.id,
          sender_id: currentUserId,
          recipient_id: state.partnerId,
          category: catSelect.value,
          title,
          message,
          opens_at: opensAtIso,
        });
        setButtonLoading(sendBtn, false);

        if (error) {
          showToast({ message: I18N.auth.errors.generic, type: 'error' });
          return;
        }

        showToast({ message: I18N.surprises.sentToast, type: 'success' });
        state.activeTab = 'sent';
        await loadSurprises();
        renderPage();
        close();
      });

      actions.append(backEditBtn, sendBtn);
      previewWrap.append(previewCard, actions);

      formWrap.hidden = true;
      previewWrap.hidden = false;
      sendBtn.focus();
    });
  }

  function openSurpriseBoxModal(item) {
    const { body } = createFormModal({
      title: `${I18N.surprises.categories[item.category] || item.category} · Dari ${item.sender_name}`,
    });

    const renderRevealed = (titleText, msgText, openedAt) => {
      body.textContent = '';
      const card = document.createElement('article');
      card.className = 'surprise-reveal-card';

      const title = document.createElement('h3');
      title.className = 'surprise-box-card__title';
      title.textContent = titleText;

      const msg = document.createElement('p');
      msg.className = 'surprise-reveal-card__message';
      msg.textContent = msgText;

      const meta = document.createElement('p');
      meta.className = 'field-hint';
      meta.textContent = `${I18N.surprises.openedLabel} · ${formatDateId(openedAt, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }, viewerTimeZone)}`;

      card.append(title, msg, meta);
      body.appendChild(card);
    };

    if (item.opened_at) {
      renderRevealed(item.title || '', item.message || '', item.opened_at);
      return;
    }

    const stage = document.createElement('div');
    stage.className = 'gift-stage';

    const boxBtn = document.createElement('button');
    boxBtn.type = 'button';
    boxBtn.className = 'gift-box-btn';
    boxBtn.setAttribute('aria-label', I18N.surprises.openPrompt);

    const lid = document.createElement('span');
    lid.className = 'gift-box-lid';
    lid.setAttribute('aria-hidden', 'true');

    const boxBody = document.createElement('span');
    boxBody.className = 'gift-box-body';
    boxBody.appendChild(createSvgIcon('surprises', 28));

    boxBtn.append(lid, boxBody);

    const prompt = document.createElement('p');
    prompt.className = 'field-hint';
    prompt.textContent = I18N.surprises.openPrompt;

    stage.append(boxBtn, prompt);
    body.appendChild(stage);
    boxBtn.focus();

    let opening = false;
    const triggerOpen = async () => {
      if (opening) return;
      opening = true;
      boxBtn.classList.add('is-opening');

      const { data, error } = await supabase.rpc('open_surprise', { surprise_id: item.id });
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const delay = reduced ? 160 : 480;

      window.setTimeout(async () => {
        if (error || !data || !data.ok) {
          if (data?.error === 'already_opened') {
            showToast({ message: I18N.surprises.alreadyOpenedToast, type: 'info' });
            renderRevealed(item.title || '', item.message || '', data.opened_at || new Date());
            await loadSurprises();
            renderPage();
            return;
          }
          showToast({ message: I18N.auth.errors.generic, type: 'error' });
          opening = false;
          boxBtn.classList.remove('is-opening');
          return;
        }

        renderRevealed(data.title, data.message, data.opened_at);
        await loadSurprises();
        renderPage();
      }, delay);
    };

    boxBtn.addEventListener('click', triggerOpen);
    boxBtn.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        triggerOpen();
      }
    });
  }

  function renderPage() {
    root.textContent = '';

    const header = document.createElement('div');
    header.className = 'surprises-header';

    const titleWrap = document.createElement('div');
    const h1 = document.createElement('h1');
    h1.className = 'page-header__title';
    h1.textContent = I18N.pages.surprises.title;
    const sub = document.createElement('p');
    sub.className = 'page-header__subtitle';
    sub.textContent = I18N.pages.surprises.subtitle;
    titleWrap.append(h1, sub);

    const createBtn = document.createElement('button');
    createBtn.type = 'button';
    createBtn.className = 'btn btn-primary';
    createBtn.appendChild(createSvgIcon('plus', 16));
    const createTxt = document.createElement('span');
    createTxt.textContent = I18N.surprises.createBtn;
    createBtn.appendChild(createTxt);
    createBtn.addEventListener('click', openComposeModal);

    header.append(titleWrap, createBtn);
    root.appendChild(header);

    const tabs = document.createElement('div');
    tabs.className = 'tabs-list';
    tabs.setAttribute('role', 'tablist');

    const tabInbox = document.createElement('button');
    tabInbox.type = 'button';
    tabInbox.className = 'tab-btn';
    tabInbox.setAttribute('role', 'tab');
    tabInbox.setAttribute('aria-selected', String(state.activeTab === 'inbox'));
    tabInbox.textContent = I18N.surprises.tabInbox;
    tabInbox.addEventListener('click', () => {
      state.activeTab = 'inbox';
      renderPage();
    });

    const tabSent = document.createElement('button');
    tabSent.type = 'button';
    tabSent.className = 'tab-btn';
    tabSent.setAttribute('role', 'tab');
    tabSent.setAttribute('aria-selected', String(state.activeTab === 'sent'));
    tabSent.textContent = I18N.surprises.tabSent;
    tabSent.addEventListener('click', () => {
      state.activeTab = 'sent';
      renderPage();
    });

    tabs.append(tabInbox, tabSent);
    root.appendChild(tabs);

    if (state.activeTab === 'inbox') {
      if (state.inbox.length === 0) {
        root.appendChild(
          createEmptyState({
            icon: 'surprises',
            title: I18N.surprises.emptyInboxTitle,
            message: I18N.surprises.emptyInboxBody,
            actionLabel: I18N.surprises.createBtn,
            onAction: openComposeModal,
          })
        );
        return;
      }

      const grid = document.createElement('div');
      grid.className = 'surprises-grid';

      for (const item of state.inbox) {
        const catLabel = I18N.surprises.categories[item.category] || item.category;

        if (item.is_locked) {
          const card = document.createElement('article');
          card.className = 'surprise-box-card';

          const badge = document.createElement('span');
          badge.className = 'diary-badge';
          badge.style.alignSelf = 'flex-start';
          badge.appendChild(createSvgIcon('lock', 12));
          const bTxt = document.createElement('span');
          bTxt.textContent = `${catLabel} · Dari ${item.sender_name}`;
          badge.appendChild(bTxt);

          const locked = document.createElement('p');
          locked.className = 'surprise-box-card__title';
          const dt = formatDateId(item.opens_at, {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
          }, viewerTimeZone);
          locked.textContent = `${I18N.surprises.lockedPrefix} ${dt}`;

          card.append(badge, locked);
          grid.appendChild(card);
        } else {
          const isOpened = Boolean(item.opened_at);
          const card = document.createElement('button');
          card.type = 'button';
          card.className = `surprise-box-card${isOpened ? ' surprise-box-card--opened' : ''}`;

          const badge = document.createElement('span');
          badge.className = 'diary-badge';
          badge.style.alignSelf = 'flex-start';
          badge.textContent = `${catLabel} · Dari ${item.sender_name}`;

          const title = document.createElement('h2');
          title.className = 'surprise-box-card__title';
          title.textContent = isOpened ? (item.title || '') : I18N.surprises.openPrompt;

          const meta = document.createElement('p');
          meta.className = 'field-hint';
          meta.textContent = isOpened ? I18N.surprises.openedLabel : 'Kotak tertutup';

          card.append(badge, title, meta);
          card.addEventListener('click', () => openSurpriseBoxModal(item));
          grid.appendChild(card);
        }
      }

      root.appendChild(grid);
      return;
    }

    // Sent tab
    if (state.sent.length === 0) {
      root.appendChild(
        createEmptyState({
          icon: 'surprises',
          title: I18N.surprises.emptySentTitle,
          message: I18N.surprises.emptySentBody,
          actionLabel: I18N.surprises.createBtn,
          onAction: openComposeModal,
        })
      );
      return;
    }

    const grid = document.createElement('div');
    grid.className = 'surprises-grid';

    for (const item of state.sent) {
      const card = document.createElement('article');
      card.className = 'surprise-box-card surprise-box-card--opened';

      const badge = document.createElement('span');
      badge.className = 'diary-badge';
      badge.style.alignSelf = 'flex-start';
      badge.textContent = `${I18N.surprises.categories[item.category] || item.category} · Untuk ${state.partnerName}`;

      const title = document.createElement('h2');
      title.className = 'surprise-box-card__title';
      title.textContent = item.title;

      const status = document.createElement('p');
      status.className = 'field-hint';
      if (item.opened_at) {
        status.textContent = `${I18N.surprises.openedLabel} pada ${formatDateId(item.opened_at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }, viewerTimeZone)}`;
      } else if (item.opens_at && new Date(item.opens_at) > new Date()) {
        status.textContent = `${I18N.surprises.lockedPrefix} ${formatDateId(item.opens_at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }, viewerTimeZone)}`;
      } else {
        status.textContent = 'Menunggu dibuka';
      }

      card.append(badge, title, status);
      grid.appendChild(card);
    }

    root.appendChild(grid);
  }

  await loadPartner();
  await loadSurprises();
  renderPage();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initSurprisesPage);
} else {
  initSurprisesPage();
}
