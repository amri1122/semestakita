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
  expandSpecialDaysForYears,
  formatDate,
  getNextSpecialDayCountdown,
  getTodaySpecialReminders,
  toDateOnlyString,
} from '../utils.js';

const WEEKDAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];
const CATEGORY_KEYS = ['anniversary', 'birthday', 'first_date', 'holiday', 'personal', 'memory'];

function shiftDateString(ymd, deltaDays) {
  const [y, m, d] = ymd.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

async function initCalendarPage() {
  const root = document.getElementById('calendar-root');
  if (!root) return;

  root.appendChild(createSkeleton('card', 3));

  const authState = await waitForAppContext();
  if (!authState) return;

  const { session, coupleSpace } = authState;
  const currentUserId = session.user.id;
  const timeZone = coupleSpace.timezone || 'Asia/Jakarta';
  const todayStr = toDateOnlyString(new Date(), timeZone);
  const [todayY, todayM] = todayStr.split('-').map(Number);

  const state = {
    events: [],
    viewYear: todayY,
    viewMonth: todayM, // 1..12
    selectedDate: todayStr,
    focusedDate: todayStr,
    remindersNotified: false,
  };

  async function loadEvents() {
    const { data, error } = await supabase
      .from('special_days')
      .select('id, title, category, description, event_date, recurs_yearly, reminder_days, created_by, created_at')
      .eq('couple_space_id', coupleSpace.id)
      .order('event_date', { ascending: true });

    if (error) {
      showToast({ message: I18N.auth.errors.generic, type: 'error' });
      return;
    }

    state.events = data || [];
  }

  function notifyTodayRemindersOnce() {
    if (state.remindersNotified) return;
    state.remindersNotified = true;

    const reminders = getTodaySpecialReminders(state.events, new Date(), timeZone);
    for (const rem of reminders) {
      const daysLeft = Number(rem.event.reminder_days ?? 1);
      const msg =
        daysLeft === 0
          ? `Hari ini: ${rem.event.title}.`
          : `Pengingat: ${daysLeft} hari lagi menuju ${rem.event.title}.`;
      showToast({ message: msg, type: 'info', duration: 5000 });
    }
  }

  function openEventModal({ existing = null, defaultDate = state.selectedDate } = {}) {
    const isEdit = Boolean(existing);
    const { body, close } = createFormModal({
      title: isEdit ? 'Ubah Hari Spesial' : I18N.calendar.addEvent,
    });

    const form = document.createElement('form');
    form.className = 'auth-form';
    form.noValidate = true;

    const titleField = document.createElement('div');
    titleField.className = 'field';
    const titleLabel = document.createElement('label');
    titleLabel.className = 'field-label';
    titleLabel.htmlFor = 'cal-title';
    titleLabel.textContent = 'Nama acara';
    const titleInput = document.createElement('input');
    titleInput.id = 'cal-title';
    titleInput.type = 'text';
    titleInput.className = 'input';
    titleInput.maxLength = 120;
    titleInput.required = true;
    titleInput.value = existing?.title || '';
    titleInput.placeholder = 'Contoh: Hari jadi kita';
    const titleErr = document.createElement('p');
    titleErr.className = 'field-error';
    titleErr.hidden = true;
    titleField.append(titleLabel, titleInput, titleErr);

    const row = document.createElement('div');
    row.style.display = 'grid';
    row.style.gridTemplateColumns = 'repeat(auto-fit, minmax(150px, 1fr))';
    row.style.gap = 'var(--space-3)';

    const catField = document.createElement('div');
    catField.className = 'field';
    const catLabel = document.createElement('label');
    catLabel.className = 'field-label';
    catLabel.htmlFor = 'cal-cat';
    catLabel.textContent = 'Kategori';
    const catSelect = document.createElement('select');
    catSelect.id = 'cal-cat';
    catSelect.className = 'select';
    for (const key of CATEGORY_KEYS) {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = I18N.calendar.categories[key];
      if ((existing?.category || 'anniversary') === key) opt.selected = true;
      catSelect.appendChild(opt);
    }
    catField.append(catLabel, catSelect);

    const dateField = document.createElement('div');
    dateField.className = 'field';
    const dateLabel = document.createElement('label');
    dateLabel.className = 'field-label';
    dateLabel.htmlFor = 'cal-date';
    dateLabel.textContent = 'Tanggal';
    const dateInput = document.createElement('input');
    dateInput.id = 'cal-date';
    dateInput.type = 'date';
    dateInput.className = 'input';
    dateInput.required = true;
    dateInput.value = existing?.event_date || defaultDate || todayStr;
    const dateErr = document.createElement('p');
    dateErr.className = 'field-error';
    dateErr.hidden = true;
    dateField.append(dateLabel, dateInput, dateErr);

    row.append(catField, dateField);

    const recurWrap = document.createElement('label');
    recurWrap.style.display = 'flex';
    recurWrap.style.alignItems = 'center';
    recurWrap.style.gap = 'var(--space-2)';
    recurWrap.style.fontSize = 'var(--text-sm)';
    recurWrap.style.color = 'var(--ink)';
    const recurCheck = document.createElement('input');
    recurCheck.type = 'checkbox';
    recurCheck.checked = Boolean(existing?.recurs_yearly);
    const recurText = document.createElement('span');
    recurText.textContent = 'Berulang setiap tahun (29 Feb otomatis menjadi 28 Feb di tahun non-kabisat)';
    recurWrap.append(recurCheck, recurText);

    const remField = document.createElement('div');
    remField.className = 'field';
    const remLabel = document.createElement('label');
    remLabel.className = 'field-label';
    remLabel.htmlFor = 'cal-reminder';
    remLabel.textContent = 'Pengingat sebelum acara (0–30 hari)';
    const remInput = document.createElement('input');
    remInput.id = 'cal-reminder';
    remInput.type = 'number';
    remInput.min = '0';
    remInput.max = '30';
    remInput.className = 'input';
    remInput.value = String(existing?.reminder_days ?? 1);
    remField.append(remLabel, remInput);

    const descField = document.createElement('div');
    descField.className = 'field';
    const descLabel = document.createElement('label');
    descLabel.className = 'field-label';
    descLabel.htmlFor = 'cal-desc';
    descLabel.textContent = 'Catatan (opsional)';
    const descInput = document.createElement('textarea');
    descInput.id = 'cal-desc';
    descInput.className = 'textarea';
    descInput.style.minHeight = '80px';
    descInput.maxLength = 1000;
    descInput.value = existing?.description || '';
    descField.append(descLabel, descInput);

    const submitBtn = document.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.className = 'btn btn-primary';
    submitBtn.textContent = isEdit ? 'Simpan Perubahan' : 'Simpan Acara';

    form.append(titleField, row, recurWrap, remField, descField, submitBtn);
    body.appendChild(form);
    titleInput.focus();

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      let hasErr = false;

      const title = titleInput.value.trim();
      const eventDate = dateInput.value;
      const reminderDays = Math.min(30, Math.max(0, Number.parseInt(remInput.value || '1', 10) || 0));

      if (!title) {
        setFieldError(titleInput, titleErr, 'Nama acara tidak boleh kosong.');
        hasErr = true;
      } else {
        setFieldError(titleInput, titleErr, '');
      }

      if (!eventDate) {
        setFieldError(dateInput, dateErr, 'Pilih tanggal acara.');
        hasErr = true;
      } else {
        setFieldError(dateInput, dateErr, '');
      }

      if (hasErr) return;

      const payload = {
        title,
        category: catSelect.value,
        event_date: eventDate,
        recurs_yearly: recurCheck.checked,
        reminder_days: reminderDays,
        description: descInput.value.trim(),
      };

      setButtonLoading(submitBtn, true);
      const res = isEdit
        ? await supabase.from('special_days').update(payload).eq('id', existing.id)
        : await supabase.from('special_days').insert({
            ...payload,
            couple_space_id: coupleSpace.id,
            created_by: currentUserId,
          });
      setButtonLoading(submitBtn, false);

      if (res.error) {
        showToast({ message: I18N.auth.errors.generic, type: 'error' });
        return;
      }

      showToast({ message: I18N.calendar.savedToast, type: 'success' });
      await loadEvents();
      renderPage();
      close();
    });
  }

  function renderPage({ restoreFocusToCalendar = false } = {}) {
    root.textContent = '';

    const header = document.createElement('div');
    header.className = 'calendar-header';

    const titleWrap = document.createElement('div');
    const h1 = document.createElement('h1');
    h1.className = 'page-header__title';
    h1.textContent = I18N.pages.calendar.title;
    const sub = document.createElement('p');
    sub.className = 'page-header__subtitle';
    sub.textContent = I18N.pages.calendar.subtitle;
    titleWrap.append(h1, sub);

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'btn btn-primary';
    addBtn.appendChild(createSvgIcon('plus', 16));
    const addTxt = document.createElement('span');
    addTxt.textContent = I18N.calendar.addEvent;
    addBtn.appendChild(addTxt);
    addBtn.addEventListener('click', () => openEventModal());

    header.append(titleWrap, addBtn);
    root.appendChild(header);

    // Countdown banner for the next upcoming event
    const nextOcc = getNextSpecialDayCountdown(state.events, new Date(), timeZone);
    if (nextOcc) {
      const countdownCard = document.createElement('section');
      countdownCard.className = 'card calendar-countdown';
      countdownCard.setAttribute('aria-label', 'Hitung mundur acara berikutnya');

      const left = document.createElement('div');
      const mainLine = document.createElement('p');
      mainLine.className = 'calendar-countdown__text';
      mainLine.textContent =
        nextOcc.daysLeft === 0
          ? `Hari ini — ${nextOcc.event.title}`
          : `${nextOcc.daysLeft} hari lagi menuju ${nextOcc.event.title}`;

      const subLine = document.createElement('p');
      subLine.className = 'field-hint';
      subLine.textContent = formatDate(nextOcc.occurrenceDate, 'long', timeZone) +
        (nextOcc.isLeapAdjusted ? ` · ${I18N.calendar.leapNote}` : '');

      left.append(mainLine, subLine);

      const catBadge = document.createElement('span');
      catBadge.className = `cat-tag cat-tag--${nextOcc.event.category}`;
      catBadge.textContent = I18N.calendar.categories[nextOcc.event.category] || nextOcc.event.category;

      countdownCard.append(left, catBadge);
      root.appendChild(countdownCard);
    }

    if (state.events.length === 0) {
      root.appendChild(
        createEmptyState({
          icon: 'calendar',
          title: I18N.calendar.emptyTitle,
          message: I18N.calendar.emptyBody,
          actionLabel: I18N.calendar.emptyAction,
          onAction: () => openEventModal(),
        })
      );
      return;
    }

    // Expand recurring yearly events across current year, next year, and viewed year
    const expanded = expandSpecialDaysForYears(state.events, [
      todayY,
      todayY + 1,
      state.viewYear,
    ]);

    const byDate = new Map();
    for (const occ of expanded) {
      const list = byDate.get(occ.occurrenceDate) || [];
      list.push(occ);
      byDate.set(occ.occurrenceDate, list);
    }

    const layout = document.createElement('div');
    layout.className = 'calendar-layout';

    // Left: Calendar Grid
    const calCard = document.createElement('section');
    calCard.className = 'card';
    calCard.setAttribute('aria-label', 'Kalender bulanan');

    const monthNav = document.createElement('div');
    monthNav.className = 'cal-month-nav';

    const prevMonthBtn = document.createElement('button');
    prevMonthBtn.type = 'button';
    prevMonthBtn.className = 'btn-icon';
    prevMonthBtn.setAttribute('aria-label', 'Bulan sebelumnya');
    prevMonthBtn.appendChild(createSvgIcon('chevronLeft', 18));
    prevMonthBtn.addEventListener('click', () => {
      if (state.viewMonth === 1) {
        state.viewMonth = 12;
        state.viewYear -= 1;
      } else {
        state.viewMonth -= 1;
      }
      state.focusedDate = `${state.viewYear}-${String(state.viewMonth).padStart(2, '0')}-01`;
      renderPage();
    });

    const monthTitle = document.createElement('h2');
    monthTitle.className = 'cal-month-title';
    monthTitle.textContent = new Intl.DateTimeFormat('id-ID', {
      month: 'long',
      year: 'numeric',
      timeZone: 'UTC',
    }).format(new Date(Date.UTC(state.viewYear, state.viewMonth - 1, 15)));

    const nextMonthBtn = document.createElement('button');
    nextMonthBtn.type = 'button';
    nextMonthBtn.className = 'btn-icon';
    nextMonthBtn.setAttribute('aria-label', 'Bulan berikutnya');
    nextMonthBtn.appendChild(createSvgIcon('chevronRight', 18));
    nextMonthBtn.addEventListener('click', () => {
      if (state.viewMonth === 12) {
        state.viewMonth = 1;
        state.viewYear += 1;
      } else {
        state.viewMonth += 1;
      }
      state.focusedDate = `${state.viewYear}-${String(state.viewMonth).padStart(2, '0')}-01`;
      renderPage();
    });

    monthNav.append(prevMonthBtn, monthTitle, nextMonthBtn);

    const grid = document.createElement('div');
    grid.className = 'cal-grid';
    grid.setAttribute('role', 'grid');
    grid.setAttribute('aria-label', monthTitle.textContent);

    for (const wd of WEEKDAYS) {
      const el = document.createElement('div');
      el.className = 'cal-weekday';
      el.setAttribute('role', 'columnheader');
      el.textContent = wd;
      grid.appendChild(el);
    }

    const totalDays = daysInMonth(state.viewYear, state.viewMonth);
    const firstWeekday = (new Date(Date.UTC(state.viewYear, state.viewMonth - 1, 1)).getUTCDay() + 6) % 7;

    for (let i = 0; i < firstWeekday; i += 1) {
      const spacer = document.createElement('div');
      spacer.setAttribute('aria-hidden', 'true');
      grid.appendChild(spacer);
    }

    const mm = String(state.viewMonth).padStart(2, '0');
    const viewPrefix = `${state.viewYear}-${mm}-`;
    if (!state.focusedDate.startsWith(viewPrefix)) {
      state.focusedDate = `${viewPrefix}01`;
    }

    for (let day = 1; day <= totalDays; day += 1) {
      const dd = String(day).padStart(2, '0');
      const ymd = `${viewPrefix}${dd}`;
      const occs = byDate.get(ymd) || [];

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `cal-day${ymd === todayStr ? ' is-today' : ''}`;
      btn.dataset.date = ymd;
      btn.tabIndex = ymd === state.focusedDate ? 0 : -1;
      btn.setAttribute('aria-selected', String(ymd === state.selectedDate));
      btn.setAttribute(
        'aria-label',
        `${formatDate(ymd, 'long', timeZone)}${occs.length > 0 ? `, ${occs.length} acara` : ''}`
      );

      const num = document.createElement('span');
      num.textContent = String(day);
      btn.appendChild(num);

      if (occs.length > 0) {
        const dots = document.createElement('span');
        dots.className = 'cal-day__dots';
        dots.setAttribute('aria-hidden', 'true');
        const dotCount = Math.min(3, occs.length);
        for (let k = 0; k < dotCount; k += 1) {
          const dot = document.createElement('span');
          dot.className = 'cal-day__dot';
          dots.appendChild(dot);
        }
        btn.appendChild(dots);
      }

      btn.addEventListener('click', () => {
        state.focusedDate = ymd;
        state.selectedDate = ymd;
        renderPage({ restoreFocusToCalendar: true });
      });

      btn.addEventListener('keydown', (event) => {
        let delta = 0;
        if (event.key === 'ArrowRight') delta = 1;
        else if (event.key === 'ArrowLeft') delta = -1;
        else if (event.key === 'ArrowDown') delta = 7;
        else if (event.key === 'ArrowUp') delta = -7;
        else if (event.key === 'Home') {
          event.preventDefault();
          state.focusedDate = `${viewPrefix}01`;
          renderPage({ restoreFocusToCalendar: true });
          return;
        } else if (event.key === 'End') {
          event.preventDefault();
          state.focusedDate = `${viewPrefix}${String(totalDays).padStart(2, '0')}`;
          renderPage({ restoreFocusToCalendar: true });
          return;
        } else if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          state.selectedDate = ymd;
          state.focusedDate = ymd;
          renderPage({ restoreFocusToCalendar: true });
          return;
        }

        if (delta !== 0) {
          event.preventDefault();
          const nextYmd = shiftDateString(ymd, delta);
          const [ny, nm] = nextYmd.split('-').map(Number);
          state.viewYear = ny;
          state.viewMonth = nm;
          state.focusedDate = nextYmd;
          renderPage({ restoreFocusToCalendar: true });
        }
      });

      grid.appendChild(btn);
    }

    calCard.append(monthNav, grid);

    // Right / Below: Agenda List for selected date + month summary
    const agendaCard = document.createElement('section');
    agendaCard.className = 'card agenda-card';
    agendaCard.setAttribute('aria-label', 'Agenda hari spesial');

    const agendaHead = document.createElement('div');
    agendaHead.className = 'agenda-card__head';

    const agendaTitle = document.createElement('h2');
    agendaTitle.className = 'agenda-card__title';
    agendaTitle.textContent = formatDate(state.selectedDate, 'long', timeZone);

    const addDayBtn = document.createElement('button');
    addDayBtn.type = 'button';
    addDayBtn.className = 'btn btn-secondary btn--sm';
    addDayBtn.textContent = 'Tambah di tanggal ini';
    addDayBtn.addEventListener('click', () => openEventModal({ defaultDate: state.selectedDate }));

    agendaHead.append(agendaTitle, addDayBtn);
    agendaCard.appendChild(agendaHead);

    const selectedOccs = byDate.get(state.selectedDate) || [];
    const listWrap = document.createElement('div');
    listWrap.className = 'agenda-list';

    if (selectedOccs.length === 0) {
      const emptyDay = document.createElement('p');
      emptyDay.className = 'field-hint';
      emptyDay.textContent = I18N.calendar.noEventsDay;
      listWrap.appendChild(emptyDay);
    } else {
      for (const occ of selectedOccs) {
        listWrap.appendChild(buildAgendaItem(occ));
      }
    }

    // Also list all events in the currently viewed month so recurring dates are visible at a glance
    const monthOccs = expanded.filter((o) => o.occurrenceDate.startsWith(viewPrefix));
    if (monthOccs.length > 0) {
      const monthHeading = document.createElement('h3');
      monthHeading.style.fontSize = 'var(--text-sm)';
      monthHeading.style.marginTop = 'var(--space-2)';
      monthHeading.textContent = `Semua acara di ${monthTitle.textContent}`;
      listWrap.appendChild(monthHeading);

      for (const occ of monthOccs) {
        listWrap.appendChild(buildAgendaItem(occ, { showDate: true }));
      }
    }

    agendaCard.appendChild(listWrap);
    layout.append(calCard, agendaCard);
    root.appendChild(layout);

    if (restoreFocusToCalendar) {
      const targetBtn = calCard.querySelector(`[data-date="${state.focusedDate}"]`);
      if (targetBtn instanceof HTMLElement) {
        targetBtn.focus();
      }
    }
  }

  function buildAgendaItem(occ, { showDate = false } = {}) {
    const ev = occ.event;
    const box = document.createElement('article');
    box.className = 'agenda-item';

    const top = document.createElement('div');
    top.className = 'agenda-item__top';

    const left = document.createElement('div');
    const title = document.createElement('h4');
    title.className = 'agenda-item__title';
    title.textContent = ev.title;

    const badges = document.createElement('div');
    badges.style.display = 'flex';
    badges.style.flexWrap = 'wrap';
    badges.style.gap = 'var(--space-1)';
    badges.style.marginTop = '4px';

    const catTag = document.createElement('span');
    catTag.className = `cat-tag cat-tag--${ev.category}`;
    catTag.textContent = I18N.calendar.categories[ev.category] || ev.category;
    badges.appendChild(catTag);

    if (showDate) {
      const dateTag = document.createElement('span');
      dateTag.className = 'field-hint';
      dateTag.textContent = formatDate(occ.occurrenceDate, 'short', timeZone);
      badges.appendChild(dateTag);
    }

    if (ev.recurs_yearly) {
      const recTag = document.createElement('span');
      recTag.className = 'field-hint';
      recTag.textContent = 'Tahunan';
      badges.appendChild(recTag);
    }

    left.append(title, badges);

    const actions = document.createElement('div');
    actions.style.display = 'flex';
    actions.style.gap = '4px';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-ghost btn--sm';
    editBtn.setAttribute('aria-label', `Ubah ${ev.title}`);
    editBtn.appendChild(createSvgIcon('edit', 14));
    editBtn.addEventListener('click', () => openEventModal({ existing: ev }));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-ghost btn--sm';
    delBtn.setAttribute('aria-label', `Hapus ${ev.title}`);
    delBtn.appendChild(createSvgIcon('trash', 14));
    delBtn.addEventListener('click', () => {
      openModal({
        title: I18N.calendar.deleteTitle,
        message: I18N.calendar.deleteBody,
        confirmLabel: 'Ya, Hapus',
        onConfirm: async () => {
          const { error } = await supabase.from('special_days').delete().eq('id', ev.id);
          if (error) {
            showToast({ message: I18N.auth.errors.generic, type: 'error' });
            return;
          }
          showToast({ message: I18N.calendar.deletedToast, type: 'info' });
          await loadEvents();
          renderPage();
        },
      });
    });

    actions.append(editBtn, delBtn);
    top.append(left, actions);
    box.appendChild(top);

    if (ev.description) {
      const desc = document.createElement('p');
      desc.className = 'agenda-item__desc';
      desc.textContent = ev.description;
      box.appendChild(desc);
    }

    if (occ.isLeapAdjusted) {
      const leapNote = document.createElement('p');
      leapNote.className = 'field-hint';
      leapNote.textContent = I18N.calendar.leapNote;
      box.appendChild(leapNote);
    }

    return box;
  }

  await loadEvents();
  notifyTodayRemindersOnce();
  renderPage();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initCalendarPage);
} else {
  initCalendarPage();
}
