import { isRateLimitError } from '../auth.js';
import { I18N } from '../i18n.js';
import { waitForAppContext } from '../layout.js';
import { getSignedMediaUrl } from '../media.js';
import { connectCoupleChannel } from '../realtime.js';
import { supabase } from '../supabase.js';
import {
  createSkeleton,
  createSvgIcon,
  setButtonLoading,
  setFieldError,
  showToast,
} from '../ui.js';
import {
  formatDate,
  getGreetingByHour,
  getInitials,
  getNextAnniversaryCountdown,
  relationshipDuration,
  toDateOnlyString,
} from '../utils.js';

/**
 * Menampilkan foto kenangan favorit terbaru di hero dashboard jika tersedia.
 * @param {HTMLElement} heroEl
 * @param {object} coupleSpace
 */
async function renderHeroMemoryHook(heroEl, coupleSpace) {
  const { data: fav } = await supabase
    .from('memories')
    .select('storage_path, caption, taken_on')
    .eq('couple_space_id', coupleSpace.id)
    .eq('is_favorite', true)
    .eq('media_type', 'image')
    .order('taken_on', { ascending: false, nullsFirst: false })
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!fav?.storage_path) return;
  const signedUrl = await getSignedMediaUrl(fav.storage_path);
  if (!signedUrl) return;

  const link = document.createElement('a');
  link.href = 'memories.html';
  link.className = 'card-polaroid';
  link.style.width = 'min(100%, 240px)';
  link.setAttribute('aria-label', fav.caption || 'Lihat kenangan favorit');

  const frame = document.createElement('div');
  frame.className = 'card-polaroid__frame';
  const img = document.createElement('img');
  img.src = signedUrl;
  img.loading = 'lazy';
  img.decoding = 'async';
  img.alt = fav.caption || 'Kenangan favorit berdua';
  frame.appendChild(img);

  const caption = document.createElement('div');
  caption.className = 'card-polaroid__caption';
  if (fav.caption) {
    const title = document.createElement('p');
    title.className = 'card-polaroid__title';
    title.textContent = fav.caption;
    caption.appendChild(title);
  }
  if (fav.taken_on) {
    const meta = document.createElement('p');
    meta.className = 'card-polaroid__meta';
    meta.textContent = formatDate(fav.taken_on, 'short', coupleSpace.timezone || 'Asia/Jakarta');
    caption.appendChild(meta);
  }

  link.append(frame, caption);
  heroEl.appendChild(link);
}

function renderDashboardSkeleton(root) {
  root.textContent = '';

  const heroSk = document.createElement('div');
  heroSk.className = 'card';
  heroSk.appendChild(createSkeleton('line', 3));

  const metricsSk = document.createElement('div');
  metricsSk.className = 'dash-metrics';
  metricsSk.appendChild(createSkeleton('card', 2));

  const dailySk = document.createElement('div');
  dailySk.className = 'card';
  dailySk.appendChild(createSkeleton('line', 2));

  root.append(heroSk, metricsSk, dailySk);
}

function buildPartnerChip(profile) {
  const chip = document.createElement('div');
  chip.className = 'partner-chip';

  const avatar = document.createElement('div');
  avatar.className = 'partner-chip__avatar';
  avatar.textContent = getInitials(profile.nickname || profile.display_name);

  const name = document.createElement('span');
  name.className = 'partner-chip__name';
  name.textContent = profile.nickname || profile.display_name || 'Pasangan';

  chip.append(avatar, name);
  return chip;
}

function buildWaitingChip() {
  const chip = document.createElement('a');
  chip.href = 'couple.html';
  chip.className = 'partner-chip partner-chip--waiting';

  const text = document.createElement('span');
  text.className = 'partner-chip__name';
  text.textContent = I18N.dashboard.waitingPartner;

  chip.appendChild(text);
  return chip;
}

function buildHeroSection(coupleSpace, profiles, currentUserId) {
  const hero = document.createElement('section');
  hero.className = 'dash-hero';
  hero.setAttribute('aria-labelledby', 'dash-greeting-title');

  const textWrap = document.createElement('div');

  const greeting = document.createElement('p');
  greeting.className = 'dash-hero__greeting';
  greeting.textContent = getGreetingByHour(new Date().getHours());

  const title = document.createElement('h1');
  title.id = 'dash-greeting-title';
  title.className = 'dash-hero__title';
  title.textContent = coupleSpace.name || I18N.brand.couplePlaceholder;

  const subtitle = document.createElement('p');
  subtitle.className = 'dash-hero__subtitle';
  subtitle.textContent = I18N.dashboard.heroSubtitleDefault;

  textWrap.append(greeting, title, subtitle);

  const pair = document.createElement('div');
  pair.className = 'couple-pair';

  const sortedProfiles = [...profiles].sort((a, b) => {
    if (a.id === currentUserId) return -1;
    if (b.id === currentUserId) return 1;
    return 0;
  });

  for (const profile of sortedProfiles) {
    pair.appendChild(buildPartnerChip(profile));
  }

  if (sortedProfiles.length < 2) {
    pair.appendChild(buildWaitingChip());
  }

  hero.append(textWrap, pair);
  return hero;
}

function buildCounterSection(coupleSpace) {
  const timeZone = coupleSpace.timezone || 'Asia/Jakarta';
  const startDate = coupleSpace.relationship_start_date;

  const grid = document.createElement('div');
  grid.className = 'dash-metrics';

  // Relationship Counter Card
  const counterCard = document.createElement('section');
  counterCard.className = 'card';
  counterCard.setAttribute('aria-labelledby', 'counter-heading');

  const counterHeading = document.createElement('h2');
  counterHeading.id = 'counter-heading';
  counterHeading.className = 'counter-card__heading';
  counterHeading.textContent = I18N.dashboard.counterHeading;
  counterCard.appendChild(counterHeading);

  let yearsEl;
  let monthsEl;
  let daysEl;

  if (startDate) {
    const counterGrid = document.createElement('div');
    counterGrid.className = 'counter-grid';

    const makeUnit = (label) => {
      const box = document.createElement('div');
      box.className = 'counter-unit';

      const val = document.createElement('div');
      val.className = 'counter-unit__value';
      val.textContent = '0';

      const lbl = document.createElement('div');
      lbl.className = 'counter-unit__label';
      lbl.textContent = label;

      box.append(val, lbl);
      return { box, val };
    };

    const y = makeUnit(I18N.dashboard.yearsLabel);
    const m = makeUnit(I18N.dashboard.monthsLabel);
    const d = makeUnit(I18N.dashboard.daysLabel);
    yearsEl = y.val;
    monthsEl = m.val;
    daysEl = d.val;

    counterGrid.append(y.box, m.box, d.box);

    const since = document.createElement('p');
    since.className = 'counter-card__since';
    since.textContent = `Sejak ${formatDate(startDate, 'long', timeZone)}`;

    counterCard.append(counterGrid, since);
  } else {
    const emptyText = document.createElement('p');
    emptyText.className = 'countdown-card__sentence';
    emptyText.textContent = I18N.dashboard.noStartDate;
    counterCard.appendChild(emptyText);
  }

  // Anniversary Countdown Card
  const countdownCard = document.createElement('section');
  countdownCard.className = 'card';
  countdownCard.setAttribute('aria-labelledby', 'countdown-heading');

  const countdownHeading = document.createElement('h2');
  countdownHeading.id = 'countdown-heading';
  countdownHeading.className = 'countdown-card__heading';
  countdownHeading.textContent = I18N.dashboard.countdownHeading;

  const countdownVal = document.createElement('p');
  countdownVal.className = 'countdown-card__value';

  const countdownSentence = document.createElement('p');
  countdownSentence.className = 'countdown-card__sentence';

  countdownCard.append(countdownHeading, countdownVal, countdownSentence);

  const updateTimeDisplays = () => {
    if (!startDate) {
      countdownVal.textContent = '—';
      countdownSentence.textContent = I18N.dashboard.anniversaryNoDate;
      return;
    }

    const now = new Date();
    const dur = relationshipDuration(startDate, now, timeZone);
    if (yearsEl && monthsEl && daysEl) {
      yearsEl.textContent = String(dur.years);
      monthsEl.textContent = String(dur.months);
      daysEl.textContent = String(dur.days);
    }

    const countdown = getNextAnniversaryCountdown(startDate, now, timeZone);
    if (!countdown) return;

    if (countdown.isToday) {
      countdownVal.textContent = I18N.dashboard.anniversaryToday;
      countdownSentence.textContent = I18N.dashboard.anniversaryTodaySentence;
    } else {
      countdownVal.textContent = `${countdown.daysLeft} hari lagi`;
      const formattedNext = formatDate(countdown.nextDate, 'long', timeZone);
      countdownSentence.textContent = `Menuju tanggal ${formattedNext}.`;
    }
  };

  updateTimeDisplays();
  if (startDate) {
    window.setInterval(updateTimeDisplays, 60_000);
  }

  grid.append(counterCard, countdownCard);
  return grid;
}

function buildDailyMessageSection({ coupleSpace, currentUserId, profiles, initialMessage }) {
  const timeZone = coupleSpace.timezone || 'Asia/Jakarta';
  const todayStr = toDateOnlyString(new Date(), timeZone);

  const card = document.createElement('section');
  card.className = 'card';
  card.setAttribute('aria-labelledby', 'daily-heading');

  const heading = document.createElement('h2');
  heading.id = 'daily-heading';
  heading.className = 'daily-card__heading';
  heading.textContent = I18N.dashboard.dailyHeading;

  const contentWrap = document.createElement('div');
  card.append(heading, contentWrap);

  const resolveAuthorName = (authorId) => {
    if (!authorId) return I18N.dashboard.dailySystemAuthor;
    const found = profiles.find((p) => p.id === authorId);
    if (found) return found.nickname || found.display_name;
    return authorId === currentUserId ? 'Kamu' : 'Pasangan';
  };

  const renderMessage = (msg) => {
    contentWrap.textContent = '';

    const quote = document.createElement('blockquote');
    quote.className = 'daily-card__quote';
    quote.textContent = msg.body;

    const meta = document.createElement('p');
    meta.className = 'daily-card__meta';
    meta.textContent = `${resolveAuthorName(msg.author_id)} · ${formatDate(msg.message_date, 'long', timeZone)}`;

    contentWrap.append(quote, meta);
  };

  const renderForm = () => {
    contentWrap.textContent = '';

    const form = document.createElement('form');
    form.className = 'daily-card__form';
    form.noValidate = true;

    const field = document.createElement('div');
    field.className = 'field';

    const label = document.createElement('label');
    label.className = 'field-label';
    label.htmlFor = 'daily-message-input';
    label.textContent = I18N.dashboard.dailyCta;

    const textarea = document.createElement('textarea');
    textarea.id = 'daily-message-input';
    textarea.className = 'textarea';
    textarea.maxLength = 500;
    textarea.required = true;
    textarea.placeholder = I18N.dashboard.dailyPlaceholder;

    const errEl = document.createElement('p');
    errEl.className = 'field-error';
    errEl.hidden = true;

    field.append(label, textarea, errEl);

    const actions = document.createElement('div');
    actions.className = 'daily-card__form-actions';

    const submitBtn = document.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.className = 'btn btn-primary';
    submitBtn.textContent = I18N.dashboard.dailySave;

    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-ghost';
    cancelBtn.textContent = I18N.dashboard.dailyCancel;
    cancelBtn.addEventListener('click', () => renderEmpty());

    actions.append(submitBtn, cancelBtn);
    form.append(field, actions);

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const body = textarea.value.trim();
      if (!body) {
        setFieldError(textarea, errEl, I18N.dashboard.dailyValidation);
        return;
      }
      setFieldError(textarea, errEl, '');

      setButtonLoading(submitBtn, true);
      const { data, error } = await supabase
        .from('daily_messages')
        .insert({
          couple_space_id: coupleSpace.id,
          author_id: currentUserId,
          body,
          message_date: todayStr,
        })
        .select('id, author_id, body, message_date, created_at')
        .single();
      setButtonLoading(submitBtn, false);

      if (error) {
        if (error.code === '23505') {
          const { data: existing } = await supabase
            .from('daily_messages')
            .select('id, author_id, body, message_date, created_at')
            .eq('couple_space_id', coupleSpace.id)
            .eq('message_date', todayStr)
            .maybeSingle();

          if (existing) {
            showToast({ message: I18N.dashboard.dailyConflictToast, type: 'info' });
            renderMessage(existing);
            return;
          }
        }
        const msg = isRateLimitError(error)
          ? I18N.auth.errors.rateLimit
          : I18N.auth.errors.generic;
        showToast({ message: msg, type: 'error' });
        return;
      }

      showToast({ message: I18N.dashboard.dailySavedToast, type: 'success' });
      renderMessage(data);
    });

    contentWrap.appendChild(form);
    textarea.focus();
  };

  const renderEmpty = () => {
    contentWrap.textContent = '';

    const empty = document.createElement('div');
    empty.className = 'daily-card__empty';

    const note = document.createElement('p');
    note.className = 'countdown-card__sentence';
    note.textContent = I18N.dashboard.dailyEmpty;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'btn btn-secondary';
    btn.textContent = I18N.dashboard.dailyCta;
    btn.addEventListener('click', renderForm);

    empty.append(note, btn);
    contentWrap.appendChild(empty);
  };

  if (initialMessage) {
    renderMessage(initialMessage);
  } else {
    renderEmpty();
  }

  return card;
}

function buildQuickLinksSection() {
  const section = document.createElement('section');
  section.setAttribute('aria-labelledby', 'quick-links-heading');

  const heading = document.createElement('h2');
  heading.id = 'quick-links-heading';
  heading.className = 'quick-links-heading';
  heading.textContent = I18N.dashboard.quickLinksHeading;

  const grid = document.createElement('div');
  grid.className = 'quick-links-grid';

  for (const item of I18N.dashboard.quickLinks) {
    const card = document.createElement('a');
    card.href = item.href;
    card.className = 'quick-link-card';

    const iconWrap = document.createElement('div');
    iconWrap.className = 'quick-link-card__icon';
    iconWrap.appendChild(createSvgIcon(item.id, 18));

    const title = document.createElement('span');
    title.className = 'quick-link-card__title';
    title.textContent = item.title;

    const desc = document.createElement('span');
    desc.className = 'quick-link-card__desc';
    desc.textContent = item.desc;

    card.append(iconWrap, title, desc);
    grid.appendChild(card);
  }

  section.append(heading, grid);
  return section;
}

async function initDashboard() {
  const root = document.getElementById('dashboard-root');
  if (!root) return;

  renderDashboardSkeleton(root);

  const authState = await waitForAppContext();
  if (!authState) return;

  const { session, coupleSpace } = authState;
  const currentUserId = session.user.id;
  const timeZone = coupleSpace.timezone || 'Asia/Jakarta';
  const todayStr = toDateOnlyString(new Date(), timeZone);

  const [membersRes, dailyRes] = await Promise.all([
    supabase
      .from('couple_members')
      .select('user_id, joined_at')
      .eq('couple_space_id', coupleSpace.id)
      .is('left_at', null),
    supabase
      .from('daily_messages')
      .select('id, author_id, body, message_date, created_at')
      .eq('couple_space_id', coupleSpace.id)
      .eq('message_date', todayStr)
      .maybeSingle(),
  ]);

  const userIds = (membersRes.data || []).map((m) => m.user_id);
  let profiles = [];
  if (userIds.length > 0) {
    const profilesRes = await supabase
      .from('profiles')
      .select('id, display_name, nickname, avatar_path')
      .in('id', userIds);
    profiles = profilesRes.data || [];
  }

  root.textContent = '';

  const hero = buildHeroSection(coupleSpace, profiles, currentUserId);
  await renderHeroMemoryHook(hero, coupleSpace);
  root.appendChild(hero);

  if (profiles.length < 2 && !dailyRes.data) {
    const welcome = document.createElement('div');
    welcome.className = 'welcome-note';

    const text = document.createElement('span');
    text.textContent = I18N.dashboard.newSpaceWelcome;

    const inviteLink = document.createElement('a');
    inviteLink.href = 'couple.html';
    inviteLink.className = 'text-link';
    inviteLink.textContent = I18N.dashboard.invitePartnerAction;

    welcome.append(text, inviteLink);
    root.appendChild(welcome);
  }

  root.appendChild(buildCounterSection(coupleSpace));
  const dailySection = buildDailyMessageSection({
    coupleSpace,
    currentUserId,
    profiles,
    initialMessage: dailyRes.data || null,
  });
  root.appendChild(dailySection);
  root.appendChild(buildQuickLinksSection());

  const refreshDailyMessage = async () => {
    const { data: latestMsg } = await supabase
      .from('daily_messages')
      .select('id, author_id, body, message_date, created_at')
      .eq('couple_space_id', coupleSpace.id)
      .eq('message_date', todayStr)
      .maybeSingle();

    if (latestMsg) {
      const replacement = buildDailyMessageSection({
        coupleSpace,
        currentUserId,
        profiles,
        initialMessage: latestMsg,
      });
      dailySection.replaceWith(replacement);
    }
  };

  connectCoupleChannel({
    coupleSpaceId: coupleSpace.id,
    userId: currentUserId,
    pageId: 'dashboard',
    subscriptions: [
      {
        table: 'daily_messages',
        event: 'INSERT',
        handler: () => refreshDailyMessage(),
      },
    ],
    onReconnect: refreshDailyMessage,
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initDashboard);
} else {
  initDashboard();
}
