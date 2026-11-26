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
import {
  daysInMonth,
  formatDate,
  toDateOnlyString,
} from '../utils.js';

const PAGE_SIZE = 30;
const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const MOOD_KEYS = ['happy', 'grateful', 'excited', 'calm', 'thoughtful', 'tired', 'sad'];

function parseTags(raw) {
  return String(raw || '')
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
}

async function initDiaryPage() {
  const root = document.getElementById('diary-root');
  if (!root) return;

  root.appendChild(createSkeleton('card', 3));

  const authState = await waitForAppContext();
  if (!authState) return;

  const { session, coupleSpace } = authState;
  const currentUserId = session.user.id;
  const timeZone = coupleSpace.timezone || 'Asia/Jakarta';
  const todayStr = toDateOnlyString(new Date(), timeZone);
  const [initY, initM] = todayStr.split('-').map(Number);

  const state = {
    entries: [],
    commentsByEntry: new Map(),
    profilesById: new Map(),
    viewMode: 'list', // list | calendar
    search: '',
    hasMore: false,
    offset: 0,
    calYear: initY,
    calMonth: initM, // 1..12
    selectedDate: '',
  };

  async function loadProfiles() {
    const { data: members } = await supabase
      .from('couple_members')
      .select('user_id')
      .eq('couple_space_id', coupleSpace.id)
      .is('left_at', null);

    const ids = (members || []).map((m) => m.user_id);
    if (ids.length === 0) return;

    const { data: profiles } = await supabase
      .from('profiles')
      .select('id, display_name, nickname')
      .in('id', ids);

    for (const p of profiles || []) {
      state.profilesById.set(p.id, p.nickname || p.display_name || 'Pasangan');
    }
  }

  async function loadEntries({ reset = false } = {}) {
    if (reset) {
      state.offset = 0;
      state.entries = [];
      state.commentsByEntry.clear();
    }

    const from = state.offset;
    const to = from + PAGE_SIZE - 1;

    const { data, error } = await supabase
      .from('diary_entries')
      .select('id, author_id, entry_date, mood, title, body, tags, visibility, created_at, updated_at')
      .eq('couple_space_id', coupleSpace.id)
      .order('entry_date', { ascending: false })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      showToast({ message: I18N.auth.errors.generic, type: 'error' });
      return;
    }

    const rows = data || [];
    state.entries = reset ? rows : [...state.entries, ...rows];
    state.offset += rows.length;
    state.hasMore = rows.length === PAGE_SIZE;

    const sharedIds = rows.filter((e) => e.visibility === 'shared').map((e) => e.id);
    if (sharedIds.length > 0) {
      const { data: comments } = await supabase
        .from('diary_comments')
        .select('id, entry_id, author_id, body, created_at')
        .in('entry_id', sharedIds)
        .order('created_at', { ascending: true });

      for (const id of sharedIds) {
        state.commentsByEntry.set(id, []);
      }
      for (const c of comments || []) {
        const list = state.commentsByEntry.get(c.entry_id) || [];
        list.push(c);
        state.commentsByEntry.set(c.entry_id, list);
      }
    }
  }

  function getFilteredEntries() {
    const term = state.search.trim().toLowerCase();
    return state.entries.filter((entry) => {
      if (state.viewMode === 'calendar' && state.selectedDate && entry.entry_date !== state.selectedDate) {
        return false;
      }
      if (!term) return true;
      const tagsText = (entry.tags || []).join(' ').toLowerCase();
      return (
        entry.title.toLowerCase().includes(term) ||
        entry.body.toLowerCase().includes(term) ||
        tagsText.includes(term)
      );
    });
  }

  function openEntryModal(existing = null) {
    const isEdit = Boolean(existing);
    const { body, close } = createFormModal({
      title: isEdit ? 'Ubah Catatan Jurnal' : I18N.diary.newEntryBtn,
    });

    const form = document.createElement('form');
    form.className = 'auth-form';
    form.noValidate = true;

    const dateField = document.createElement('div');
    dateField.className = 'field';
    const dateLabel = document.createElement('label');
    dateLabel.className = 'field-label';
    dateLabel.htmlFor = 'diary-date';
    dateLabel.textContent = 'Tanggal';
    const dateInput = document.createElement('input');
    dateInput.id = 'diary-date';
    dateInput.type = 'date';
    dateInput.className = 'input';
    dateInput.required = true;
    dateInput.value = existing?.entry_date || todayStr;
    dateField.append(dateLabel, dateInput);

    let selectedMood = existing?.mood || 'calm';
    const moodField = document.createElement('div');
    moodField.className = 'field';
    const moodLabel = document.createElement('span');
    moodLabel.className = 'field-label';
    moodLabel.textContent = 'Suasana hati';
    const moodPicker = document.createElement('div');
    moodPicker.className = 'mood-picker';
    moodPicker.setAttribute('role', 'group');
    moodPicker.setAttribute('aria-label', 'Suasana hati');

    const moodButtons = MOOD_KEYS.map((key) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'mood-chip';
      btn.setAttribute('aria-pressed', String(key === selectedMood));
      btn.textContent = I18N.diary.moods[key];
      btn.addEventListener('click', () => {
        selectedMood = key;
        moodButtons.forEach((b, idx) => {
          b.setAttribute('aria-pressed', String(MOOD_KEYS[idx] === selectedMood));
        });
      });
      moodPicker.appendChild(btn);
      return btn;
    });
    moodField.append(moodLabel, moodPicker);

    const titleField = document.createElement('div');
    titleField.className = 'field';
    const titleLabel = document.createElement('label');
    titleLabel.className = 'field-label';
    titleLabel.htmlFor = 'diary-title';
    titleLabel.textContent = 'Judul';
    const titleInput = document.createElement('input');
    titleInput.id = 'diary-title';
    titleInput.type = 'text';
    titleInput.className = 'input';
    titleInput.maxLength = 150;
    titleInput.required = true;
    titleInput.value = existing?.title || '';
    titleInput.placeholder = 'Ringkasan hari ini...';
    const titleErr = document.createElement('p');
    titleErr.className = 'field-error';
    titleErr.hidden = true;
    titleField.append(titleLabel, titleInput, titleErr);

    const bodyField = document.createElement('div');
    bodyField.className = 'field';
    const bodyLabel = document.createElement('label');
    bodyLabel.className = 'field-label';
    bodyLabel.htmlFor = 'diary-body';
    bodyLabel.textContent = 'Catatan';
    const bodyInput = document.createElement('textarea');
    bodyInput.id = 'diary-body';
    bodyInput.className = 'textarea';
    bodyInput.style.minHeight = '140px';
    bodyInput.maxLength = 5000;
    bodyInput.required = true;
    bodyInput.value = existing?.body || '';
    bodyInput.placeholder = 'Tulis dengan jujur dan tenang...';
    const bodyErr = document.createElement('p');
    bodyErr.className = 'field-error';
    bodyErr.hidden = true;
    bodyField.append(bodyLabel, bodyInput, bodyErr);

    const tagsField = document.createElement('div');
    tagsField.className = 'field';
    const tagsLabel = document.createElement('label');
    tagsLabel.className = 'field-label';
    tagsLabel.htmlFor = 'diary-tags';
    tagsLabel.textContent = 'Tag (pisahkan dengan koma, maks. 5)';
    const tagsInput = document.createElement('input');
    tagsInput.id = 'diary-tags';
    tagsInput.type = 'text';
    tagsInput.className = 'input';
    tagsInput.value = (existing?.tags || []).join(', ');
    tagsInput.placeholder = 'Contoh: syukur, kerja, akhir pekan';
    const tagsErr = document.createElement('p');
    tagsErr.className = 'field-error';
    tagsErr.hidden = true;
    tagsField.append(tagsLabel, tagsInput, tagsErr);

    let visibility = existing?.visibility || 'private';
    const visField = document.createElement('div');
    visField.className = 'field';
    const visLabel = document.createElement('span');
    visLabel.className = 'field-label';
    visLabel.textContent = 'Privasi catatan';

    const visToggle = document.createElement('div');
    visToggle.className = 'tabs-list';
    visToggle.style.marginBottom = '0';

    const visPrivBtn = document.createElement('button');
    visPrivBtn.type = 'button';
    visPrivBtn.className = 'tab-btn';
    visPrivBtn.setAttribute('aria-pressed', String(visibility === 'private'));
    visPrivBtn.textContent = I18N.diary.visibilityPrivate;
    visPrivBtn.disabled = isEdit;

    const visSharedBtn = document.createElement('button');
    visSharedBtn.type = 'button';
    visSharedBtn.className = 'tab-btn';
    visSharedBtn.setAttribute('aria-pressed', String(visibility === 'shared'));
    visSharedBtn.textContent = I18N.diary.visibilityShared;
    visSharedBtn.disabled = isEdit;

    if (!isEdit) {
      visPrivBtn.addEventListener('click', () => {
        visibility = 'private';
        visPrivBtn.setAttribute('aria-pressed', 'true');
        visSharedBtn.setAttribute('aria-pressed', 'false');
      });
      visSharedBtn.addEventListener('click', () => {
        visibility = 'shared';
        visPrivBtn.setAttribute('aria-pressed', 'false');
        visSharedBtn.setAttribute('aria-pressed', 'true');
      });
    }

    visToggle.append(visPrivBtn, visSharedBtn);
    const visNote = document.createElement('p');
    visNote.className = 'field-hint';
    visNote.textContent = I18N.diary.visibilityNote;
    visField.append(visLabel, visToggle, visNote);

    const submitBtn = document.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.className = 'btn btn-primary';
    submitBtn.textContent = isEdit ? 'Simpan Perubahan' : 'Simpan Catatan';

    form.append(dateField, moodField, titleField, bodyField, tagsField, visField, submitBtn);
    body.appendChild(form);
    titleInput.focus();

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      let hasErr = false;

      const title = titleInput.value.trim();
      const textBody = bodyInput.value;
      const tags = parseTags(tagsInput.value);

      if (!title) {
        setFieldError(titleInput, titleErr, 'Judul catatan tidak boleh kosong.');
        hasErr = true;
      } else {
        setFieldError(titleInput, titleErr, '');
      }

      if (!textBody.trim()) {
        setFieldError(bodyInput, bodyErr, 'Isi catatan tidak boleh kosong.');
        hasErr = true;
      } else {
        setFieldError(bodyInput, bodyErr, '');
      }

      if (tags.length > 5) {
        setFieldError(tagsInput, tagsErr, 'Maksimal 5 tag.');
        hasErr = true;
      } else {
        setFieldError(tagsInput, tagsErr, '');
      }

      if (hasErr) return;

      setButtonLoading(submitBtn, true);

      const res = isEdit
        ? await supabase
            .from('diary_entries')
            .update({
              entry_date: dateInput.value || todayStr,
              mood: selectedMood,
              title,
              body: textBody,
              tags,
            })
            .eq('id', existing.id)
        : await supabase.from('diary_entries').insert({
            couple_space_id: coupleSpace.id,
            author_id: currentUserId,
            entry_date: dateInput.value || todayStr,
            mood: selectedMood,
            title,
            body: textBody,
            tags,
            visibility,
          });

      setButtonLoading(submitBtn, false);

      if (res.error) {
        showToast({ message: I18N.auth.errors.generic, type: 'error' });
        return;
      }

      showToast({ message: I18N.diary.savedToast, type: 'success' });
      await loadEntries({ reset: true });
      renderPage();
      close();
    });
  }

  function buildEntryCard(entry) {
    const isOwn = entry.author_id === currentUserId;
    const card = document.createElement('article');
    card.className = 'card diary-card';

    const head = document.createElement('div');
    head.className = 'diary-card__head';

    const badges = document.createElement('div');
    badges.className = 'diary-card__badges';

    const dateBadge = document.createElement('span');
    dateBadge.className = 'field-hint';
    dateBadge.textContent = formatDate(entry.entry_date, 'long', timeZone);

    const moodBadge = document.createElement('span');
    moodBadge.className = 'diary-badge';
    moodBadge.textContent = I18N.diary.moods[entry.mood] || entry.mood;

    const visBadge = document.createElement('span');
    visBadge.className = `diary-badge${entry.visibility === 'private' ? ' diary-badge--private' : ''}`;
    if (entry.visibility === 'private') {
      visBadge.appendChild(createSvgIcon('lock', 12));
    }
    const visText = document.createElement('span');
    visText.textContent = entry.visibility === 'private' ? 'Pribadi' : 'Dibagikan';
    visBadge.appendChild(visText);

    badges.append(dateBadge, moodBadge, visBadge);

    if (!isOwn && entry.visibility === 'shared') {
      const fromLabel = document.createElement('span');
      fromLabel.className = 'field-hint';
      fromLabel.textContent = `dari ${state.profilesById.get(entry.author_id) || 'Pasangan'}`;
      badges.appendChild(fromLabel);
    }

    head.appendChild(badges);

    if (isOwn) {
      const actions = document.createElement('div');
      actions.style.display = 'flex';
      actions.style.gap = 'var(--space-1)';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-ghost btn--sm';
      editBtn.appendChild(createSvgIcon('edit', 14));
      const editTxt = document.createElement('span');
      editTxt.textContent = 'Ubah';
      editBtn.appendChild(editTxt);
      editBtn.addEventListener('click', () => openEntryModal(entry));

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-ghost btn--sm';
      delBtn.appendChild(createSvgIcon('trash', 14));
      const delTxt = document.createElement('span');
      delTxt.textContent = 'Hapus';
      delBtn.appendChild(delTxt);
      delBtn.addEventListener('click', () => {
        openModal({
          title: I18N.diary.deleteTitle,
          message: I18N.diary.deleteBody,
          confirmLabel: 'Ya, Hapus',
          onConfirm: async () => {
            const { error } = await supabase.from('diary_entries').delete().eq('id', entry.id);
            if (error) {
              showToast({ message: I18N.auth.errors.generic, type: 'error' });
              return;
            }
            showToast({ message: I18N.diary.deletedToast, type: 'info' });
            await loadEntries({ reset: true });
            renderPage();
          },
        });
      });

      actions.append(editBtn, delBtn);
      head.appendChild(actions);
    }

    const title = document.createElement('h2');
    title.className = 'diary-card__title';
    title.textContent = entry.title;

    const body = document.createElement('p');
    body.className = 'diary-card__body';
    body.textContent = entry.body;

    card.append(head, title, body);

    if (Array.isArray(entry.tags) && entry.tags.length > 0) {
      const tagsWrap = document.createElement('div');
      tagsWrap.className = 'diary-tags';
      for (const tag of entry.tags) {
        const chip = document.createElement('span');
        chip.className = 'diary-tag';
        chip.appendChild(createSvgIcon('tag', 12));
        const txt = document.createElement('span');
        txt.textContent = tag;
        chip.appendChild(txt);
        tagsWrap.appendChild(chip);
      }
      card.appendChild(tagsWrap);
    }

    // Shared entries show comments; private entries show NO comment box.
    if (entry.visibility === 'shared') {
      const commentsWrap = document.createElement('div');
      commentsWrap.className = 'diary-comments';

      const list = document.createElement('div');
      list.className = 'comments-list';

      const paintComments = () => {
        list.textContent = '';
        const items = state.commentsByEntry.get(entry.id) || [];
        for (const c of items) {
          const cItem = document.createElement('div');
          cItem.className = 'diary-comment-item';

          const cHead = document.createElement('div');
          cHead.className = 'diary-comment-item__head';

          const author = document.createElement('span');
          author.style.fontWeight = '600';
          author.style.color = 'var(--ink)';
          author.textContent = state.profilesById.get(c.author_id) || 'Pasangan';

          cHead.appendChild(author);

          if (c.author_id === currentUserId) {
            const delCommentBtn = document.createElement('button');
            delCommentBtn.type = 'button';
            delCommentBtn.className = 'btn btn-ghost btn--sm';
            delCommentBtn.textContent = 'Hapus';
            delCommentBtn.addEventListener('click', async () => {
              await supabase.from('diary_comments').delete().eq('id', c.id);
              const next = (state.commentsByEntry.get(entry.id) || []).filter((x) => x.id !== c.id);
              state.commentsByEntry.set(entry.id, next);
              paintComments();
            });
            cHead.appendChild(delCommentBtn);
          }

          const cBody = document.createElement('p');
          cBody.style.overflowWrap = 'anywhere';
          cBody.textContent = c.body;

          cItem.append(cHead, cBody);
          list.appendChild(cItem);
        }
      };

      paintComments();

      const commentForm = document.createElement('form');
      commentForm.style.display = 'flex';
      commentForm.style.gap = 'var(--space-2)';

      const commentInput = document.createElement('input');
      commentInput.type = 'text';
      commentInput.className = 'input';
      commentInput.maxLength = 500;
      commentInput.required = true;
      commentInput.placeholder = 'Tulis komentar...';
      commentInput.setAttribute('aria-label', 'Tulis komentar');

      const commentBtn = document.createElement('button');
      commentBtn.type = 'submit';
      commentBtn.className = 'btn btn-secondary';
      commentBtn.textContent = 'Kirim';

      commentForm.append(commentInput, commentBtn);
      commentForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const text = commentInput.value.trim();
        if (!text) return;

        setButtonLoading(commentBtn, true);
        const { data, error } = await supabase
          .from('diary_comments')
          .insert({
            entry_id: entry.id,
            couple_space_id: coupleSpace.id,
            author_id: currentUserId,
            body: text,
          })
          .select('id, entry_id, author_id, body, created_at')
          .single();
        setButtonLoading(commentBtn, false);

        if (error) {
          showToast({ message: I18N.auth.errors.generic, type: 'error' });
          return;
        }

        const listForEntry = state.commentsByEntry.get(entry.id) || [];
        listForEntry.push(data);
        state.commentsByEntry.set(entry.id, listForEntry);
        commentInput.value = '';
        paintComments();
      });

      commentsWrap.append(list, commentForm);
      card.appendChild(commentsWrap);
    }

    return card;
  }

  function buildCalendarPanel() {
    const card = document.createElement('section');
    card.className = 'card diary-calendar';

    const nav = document.createElement('div');
    nav.className = 'diary-calendar__nav';

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'btn-icon';
    prevBtn.setAttribute('aria-label', 'Bulan sebelumnya');
    prevBtn.appendChild(createSvgIcon('chevronLeft', 18));
    prevBtn.addEventListener('click', () => {
      if (state.calMonth === 1) {
        state.calMonth = 12;
        state.calYear -= 1;
      } else {
        state.calMonth -= 1;
      }
      renderPage();
    });

    const monthTitle = document.createElement('h2');
    monthTitle.className = 'diary-calendar__month';
    const labelDate = new Date(Date.UTC(state.calYear, state.calMonth - 1, 15));
    monthTitle.textContent = new Intl.DateTimeFormat('id-ID', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(labelDate);

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'btn-icon';
    nextBtn.setAttribute('aria-label', 'Bulan berikutnya');
    nextBtn.appendChild(createSvgIcon('chevronRight', 18));
    nextBtn.addEventListener('click', () => {
      if (state.calMonth === 12) {
        state.calMonth = 1;
        state.calYear += 1;
      } else {
        state.calMonth += 1;
      }
      renderPage();
    });

    nav.append(prevBtn, monthTitle, nextBtn);

    const grid = document.createElement('div');
    grid.className = 'diary-calendar__grid';

    for (const wd of WEEKDAYS) {
      const el = document.createElement('div');
      el.className = 'diary-calendar__weekday';
      el.textContent = wd;
      grid.appendChild(el);
    }

    // Dates with entries visible to the viewer only (partner's private rows are absent from state.entries)
    const datesWithVisibleEntries = new Set(state.entries.map((e) => e.entry_date));

    const firstWeekday = (new Date(Date.UTC(state.calYear, state.calMonth - 1, 1)).getUTCDay() + 6) % 7;
    for (let i = 0; i < firstWeekday; i += 1) {
      const spacer = document.createElement('div');
      grid.appendChild(spacer);
    }

    const totalDays = daysInMonth(state.calYear, state.calMonth);
    const mm = String(state.calMonth).padStart(2, '0');

    for (let day = 1; day <= totalDays; day += 1) {
      const dd = String(day).padStart(2, '0');
      const ymd = `${state.calYear}-${mm}-${dd}`;
      const hasEntry = datesWithVisibleEntries.has(ymd);

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'diary-calendar__day';
      btn.setAttribute('aria-pressed', String(state.selectedDate === ymd));
      btn.setAttribute('aria-label', `${day} ${monthTitle.textContent}${hasEntry ? ', ada catatan' : ''}`);

      const num = document.createElement('span');
      num.textContent = String(day);
      btn.appendChild(num);

      if (hasEntry) {
        const dot = document.createElement('span');
        dot.className = 'diary-calendar__dot';
        dot.setAttribute('aria-hidden', 'true');
        btn.appendChild(dot);
      }

      btn.addEventListener('click', () => {
        state.selectedDate = state.selectedDate === ymd ? '' : ymd;
        renderPage();
      });

      grid.appendChild(btn);
    }

    card.append(nav, grid);
    return card;
  }

  function renderPage() {
    root.textContent = '';

    const header = document.createElement('div');
    header.className = 'diary-header';

    const titleWrap = document.createElement('div');
    const h1 = document.createElement('h1');
    h1.className = 'page-header__title';
    h1.textContent = I18N.pages.diary.title;
    const sub = document.createElement('p');
    sub.className = 'page-header__subtitle';
    sub.textContent = I18N.pages.diary.subtitle;
    titleWrap.append(h1, sub);

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'btn btn-primary';
    addBtn.appendChild(createSvgIcon('plus', 16));
    const addTxt = document.createElement('span');
    addTxt.textContent = I18N.diary.newEntryBtn;
    addBtn.appendChild(addTxt);
    addBtn.addEventListener('click', () => openEntryModal());

    header.append(titleWrap, addBtn);
    root.appendChild(header);

    const toolbar = document.createElement('section');
    toolbar.className = 'card diary-toolbar';
    toolbar.setAttribute('aria-label', 'Pencarian dan tampilan jurnal');

    const searchWrap = document.createElement('div');
    searchWrap.className = 'diary-search-wrap';

    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.className = 'input';
    searchInput.value = state.search;
    searchInput.placeholder = I18N.diary.searchPlaceholder;
    searchInput.setAttribute('aria-label', I18N.diary.searchPlaceholder);

    const searchHint = document.createElement('p');
    searchHint.className = 'field-hint';
    searchHint.textContent = `Pencarian memeriksa ${state.entries.length} catatan yang sudah dimuat.`;

    searchWrap.append(searchInput, searchHint);

    const viewToggle = document.createElement('div');
    viewToggle.className = 'layout-toggle';
    viewToggle.setAttribute('role', 'group');
    viewToggle.setAttribute('aria-label', 'Mode tampilan jurnal');

    const listBtn = document.createElement('button');
    listBtn.type = 'button';
    listBtn.className = 'layout-toggle__btn';
    listBtn.setAttribute('aria-pressed', String(state.viewMode === 'list'));
    listBtn.appendChild(createSvgIcon('list', 14));
    const listSpan = document.createElement('span');
    listSpan.textContent = I18N.diary.viewList;
    listBtn.appendChild(listSpan);

    const calBtn = document.createElement('button');
    calBtn.type = 'button';
    calBtn.className = 'layout-toggle__btn';
    calBtn.setAttribute('aria-pressed', String(state.viewMode === 'calendar'));
    calBtn.appendChild(createSvgIcon('calendar', 14));
    const calSpan = document.createElement('span');
    calSpan.textContent = I18N.diary.viewCalendar;
    calBtn.appendChild(calSpan);

    viewToggle.append(listBtn, calBtn);
    toolbar.append(searchWrap, viewToggle);
    root.appendChild(toolbar);

    if (state.viewMode === 'calendar') {
      root.appendChild(buildCalendarPanel());
    }

    const entriesContainer = document.createElement('div');
    entriesContainer.className = 'diary-entries';
    root.appendChild(entriesContainer);

    const paintEntries = () => {
      entriesContainer.textContent = '';
      const visible = getFilteredEntries();

      if (state.entries.length === 0) {
        entriesContainer.appendChild(
          createEmptyState({
            icon: 'diary',
            title: I18N.diary.emptyTitle,
            message: I18N.diary.emptyBody,
            actionLabel: I18N.diary.newEntryBtn,
            onAction: () => openEntryModal(),
          })
        );
        return;
      }

      if (visible.length === 0) {
        const emptyFiltered = document.createElement('p');
        emptyFiltered.className = 'field-hint';
        emptyFiltered.textContent = 'Tidak ada catatan yang cocok dengan pencarian atau tanggal ini.';
        entriesContainer.appendChild(emptyFiltered);
        return;
      }

      for (const entry of visible) {
        entriesContainer.appendChild(buildEntryCard(entry));
      }

      if (state.hasMore) {
        const moreWrap = document.createElement('div');
        moreWrap.style.display = 'flex';
        moreWrap.style.justifyContent = 'center';
        const moreBtn = document.createElement('button');
        moreBtn.type = 'button';
        moreBtn.className = 'btn btn-secondary';
        moreBtn.textContent = I18N.memories.loadMore;
        moreBtn.addEventListener('click', async () => {
          setButtonLoading(moreBtn, true);
          await loadEntries({ reset: false });
          setButtonLoading(moreBtn, false);
          renderPage();
        });
        moreWrap.appendChild(moreBtn);
        entriesContainer.appendChild(moreWrap);
      }
    };

    searchInput.addEventListener('input', () => {
      state.search = searchInput.value;
      paintEntries();
    });

    listBtn.addEventListener('click', () => {
      state.viewMode = 'list';
      state.selectedDate = '';
      renderPage();
    });

    calBtn.addEventListener('click', () => {
      state.viewMode = 'calendar';
      renderPage();
    });

    paintEntries();
  }

  await Promise.all([loadProfiles(), loadEntries({ reset: true })]);
  renderPage();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initDiaryPage);
} else {
  initDiaryPage();
}
