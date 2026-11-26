import { requireCouple, signOut } from './auth.js';
import { I18N } from './i18n.js';
import {
  ensureNotificationsChannel,
  getRealtimeStatusLabel,
  onRealtimeNotification,
  onRealtimeStatus,
} from './realtime.js';
import { supabase } from './supabase.js';
import { createEmptyState, createSvgIcon, showToast } from './ui.js';
import { formatDateId } from './utils.js';

/**
 * Daftar 12 ruang utama aplikasi.
 * Urutan menentukan daftar sidebar desktop; 3 item pertama + Lainnya tampil di bottom nav mobile.
 */
export const APP_SECTIONS = [
  { id: 'dashboard', href: 'dashboard.html', icon: 'dashboard' },
  { id: 'story', href: 'story.html', icon: 'story' },
  { id: 'memories', href: 'memories.html', icon: 'memories' },
  { id: 'letters', href: 'letters.html', icon: 'letters' },
  { id: 'diary', href: 'diary.html', icon: 'diary' },
  { id: 'calendar', href: 'calendar.html', icon: 'calendar' },
  { id: 'bucket', href: 'bucket.html', icon: 'bucket' },
  { id: 'games', href: 'games.html', icon: 'games' },
  { id: 'questions', href: 'questions.html', icon: 'questions' },
  { id: 'surprises', href: 'surprises.html', icon: 'surprises' },
  { id: 'soundtrack', href: 'soundtrack.html', icon: 'soundtrack' },
  { id: 'settings', href: 'settings.html', icon: 'settings' },
];

const MOBILE_PRIMARY_IDS = ['dashboard', 'memories', 'diary'];

function getSectionLabel(id) {
  return I18N.nav.sections[id] || id;
}

function buildNavLink(section, currentPage, className, iconSize = 18) {
  const link = document.createElement('a');
  link.href = section.href;
  link.className = className;
  if (section.id === currentPage) {
    link.setAttribute('aria-current', 'page');
  }

  link.appendChild(createSvgIcon(section.icon, iconSize));

  const label = document.createElement('span');
  label.textContent = getSectionLabel(section.id);
  link.appendChild(label);

  return link;
}

function buildSidebar(currentPage) {
  const aside = document.createElement('aside');
  aside.className = 'app-sidebar';
  aside.setAttribute('aria-label', 'Navigasi utama');

  const logo = document.createElement('a');
  logo.href = 'index.html';
  logo.className = 'sidebar-logo';

  const mark = document.createElement('span');
  mark.className = 'sidebar-logo__mark';
  mark.appendChild(createSvgIcon('universe', 20));

  const title = document.createElement('span');
  title.className = 'sidebar-logo__title';
  title.textContent = I18N.brand.name;

  logo.append(mark, title);

  const nav = document.createElement('nav');
  nav.className = 'sidebar-nav';
  nav.setAttribute('aria-label', 'Menu ruang berdua');

  for (const section of APP_SECTIONS) {
    nav.appendChild(buildNavLink(section, currentPage, 'sidebar-nav__link', 18));
  }

  const signOutBtn = document.createElement('button');
  signOutBtn.type = 'button';
  signOutBtn.className = 'btn btn-ghost btn--sm';
  signOutBtn.style.marginTop = 'var(--space-4)';
  signOutBtn.style.justifyContent = 'flex-start';
  signOutBtn.textContent = I18N.nav.signOut;
  signOutBtn.addEventListener('click', () => {
    signOut();
  });

  aside.append(logo, nav, signOutBtn);
  return aside;
}

function formatNotificationText(notif) {
  const base = I18N.notifications.types[notif.type] || 'Pembaruan baru.';
  if (notif.type === 'special_day_soon' && notif.payload?.days_left !== undefined) {
    const days = Number(notif.payload.days_left);
    return days === 0
      ? 'Hari spesial kalian berlangsung hari ini.'
      : `Hari spesial kalian tinggal ${days} hari lagi.`;
  }
  return base;
}

function buildTopBar(coupleSpace, timeZone) {
  const header = document.createElement('header');
  header.className = 'app-topbar';

  const brand = document.createElement('div');
  brand.className = 'topbar-brand';

  const mobileMark = document.createElement('a');
  mobileMark.href = 'dashboard.html';
  mobileMark.className = 'topbar-brand__mark';
  mobileMark.setAttribute('aria-label', I18N.brand.name);
  mobileMark.appendChild(createSvgIcon('universe', 18));

  const coupleInfo = document.createElement('div');
  coupleInfo.className = 'topbar-couple';

  const coupleName = document.createElement('span');
  coupleName.className = 'topbar-couple__name';
  coupleName.textContent = coupleSpace?.name || I18N.brand.couplePlaceholder;

  const coupleMeta = document.createElement('span');
  coupleMeta.className = 'topbar-couple__meta';
  if (coupleSpace?.relationship_start_date) {
    coupleMeta.textContent = formatDateId(
      `${coupleSpace.relationship_start_date}T00:00:00`,
      { day: 'numeric', month: 'long', year: 'numeric' },
      timeZone
    );
  } else {
    coupleMeta.textContent = I18N.brand.coupleMeta;
  }

  coupleInfo.append(coupleName, coupleMeta);
  brand.append(mobileMark, coupleInfo);

  const actions = document.createElement('div');
  actions.className = 'topbar-actions';

  const syncPill = document.createElement('span');
  syncPill.className = 'sync-indicator';
  syncPill.setAttribute('aria-live', 'polite');

  const syncDot = document.createElement('span');
  syncDot.className = 'sync-indicator__dot';
  syncDot.setAttribute('aria-hidden', 'true');

  const syncText = document.createElement('span');
  syncText.className = 'sync-indicator__text';
  syncText.textContent = I18N.realtime.reconnecting;
  syncPill.append(syncDot, syncText);

  onRealtimeStatus((status) => {
    syncPill.classList.toggle('is-reconnecting', status !== 'synced');
    syncText.textContent = getRealtimeStatusLabel(status);
  });

  const bellBtn = document.createElement('button');
  bellBtn.type = 'button';
  bellBtn.className = 'btn-icon notif-trigger';
  bellBtn.setAttribute('aria-label', I18N.nav.notifications);
  bellBtn.setAttribute('aria-expanded', 'false');
  bellBtn.setAttribute('aria-controls', 'notif-center-panel');
  bellBtn.appendChild(createSvgIcon('bell', 20));

  const badge = document.createElement('span');
  badge.className = 'notif-badge';
  badge.hidden = true;
  bellBtn.appendChild(badge);

  const profileLink = document.createElement('a');
  profileLink.href = 'settings.html';
  profileLink.className = 'btn-icon';
  profileLink.setAttribute('aria-label', I18N.nav.profile);
  profileLink.appendChild(createSvgIcon('profile', 20));

  actions.append(syncPill, bellBtn, profileLink);
  header.append(brand, actions);
  return { header, bellBtn, badge };
}

function buildNotificationCenter({ session, timeZone, bellBtn, badge, drawerBadge }) {
  const userId = session.user.id;
  let notifications = [];
  let preferences = {};

  const panel = document.createElement('section');
  panel.id = 'notif-center-panel';
  panel.className = 'notif-panel';
  panel.setAttribute('aria-label', I18N.notifications.title);
  panel.hidden = true;

  const panelHeader = document.createElement('div');
  panelHeader.className = 'notif-panel__header';

  const heading = document.createElement('h2');
  heading.style.fontSize = 'var(--text-base)';
  heading.textContent = I18N.notifications.title;

  const markAllBtn = document.createElement('button');
  markAllBtn.type = 'button';
  markAllBtn.className = 'btn btn-ghost btn--sm';
  markAllBtn.textContent = I18N.notifications.markAllRead;

  panelHeader.append(heading, markAllBtn);

  const list = document.createElement('div');
  list.className = 'notif-panel__list';

  panel.append(panelHeader, list);
  document.body.appendChild(panel);

  const isTypeEnabled = (type) => preferences[type] !== false;

  const updateBadgesAndList = () => {
    const visible = notifications.filter((n) => isTypeEnabled(n.type));
    const unreadCount = visible.filter((n) => !n.is_read).length;
    const badgeLabel = unreadCount > 9 ? '9+' : String(unreadCount);

    badge.hidden = unreadCount === 0;
    badge.textContent = badgeLabel;
    if (drawerBadge) {
      drawerBadge.hidden = unreadCount === 0;
      drawerBadge.textContent = badgeLabel;
    }

    list.textContent = '';
    if (visible.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'field-hint';
      empty.style.padding = 'var(--space-5)';
      empty.style.textAlign = 'center';
      empty.textContent = I18N.notifications.empty;
      list.appendChild(empty);
      markAllBtn.hidden = true;
      return;
    }

    markAllBtn.hidden = unreadCount === 0;

    for (const notif of visible) {
      const itemBtn = document.createElement('button');
      itemBtn.type = 'button';
      itemBtn.className = `notif-item${notif.is_read ? '' : ' is-unread'}`;

      const text = document.createElement('span');
      text.className = 'notif-item__text';
      text.textContent = formatNotificationText(notif);

      const time = document.createElement('span');
      time.className = 'notif-item__time';
      time.textContent = formatDateId(
        notif.created_at,
        { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' },
        timeZone
      );

      itemBtn.append(text, time);
      itemBtn.addEventListener('click', async () => {
        if (!notif.is_read) {
          notif.is_read = true;
          updateBadgesAndList();
          await supabase
            .from('notifications')
            .update({ is_read: true })
            .eq('id', notif.id);
        }
        const target = I18N.notifications.routes[notif.type] || 'dashboard.html';
        window.location.href = target;
      });
      list.appendChild(itemBtn);
    }
  };

  const loadNotifications = async () => {
    const [profRes, notifRes] = await Promise.all([
      supabase
        .from('profiles')
        .select('notification_preferences')
        .eq('id', userId)
        .maybeSingle(),
      supabase
        .from('notifications')
        .select('id, type, payload, is_read, created_at')
        .eq('recipient_id', userId)
        .order('created_at', { ascending: false })
        .limit(30),
    ]);

    preferences = profRes.data?.notification_preferences || {};
    notifications = notifRes.data || [];
    updateBadgesAndList();
  };

  const setPanelOpen = (open) => {
    panel.hidden = !open;
    bellBtn.setAttribute('aria-expanded', String(open));
  };

  bellBtn.addEventListener('click', () => {
    setPanelOpen(panel.hidden);
  });

  document.addEventListener('click', (event) => {
    if (
      !panel.hidden &&
      !panel.contains(event.target) &&
      !bellBtn.contains(event.target)
    ) {
      setPanelOpen(false);
    }
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) {
      setPanelOpen(false);
      bellBtn.focus();
    }
  });

  markAllBtn.addEventListener('click', async () => {
    const unreadIds = notifications.filter((n) => !n.is_read).map((n) => n.id);
    if (unreadIds.length === 0) return;

    notifications = notifications.map((n) => ({ ...n, is_read: true }));
    updateBadgesAndList();

    await supabase
      .from('notifications')
      .update({ is_read: true })
      .in('id', unreadIds);
  });

  onRealtimeNotification((newNotif) => {
    if (!isTypeEnabled(newNotif.type)) return;
    if (notifications.some((n) => n.id === newNotif.id)) return;
    notifications = [newNotif, ...notifications].slice(0, 30);
    updateBadgesAndList();
    showToast({
      message: formatNotificationText(newNotif),
      type: 'info',
      single: true,
    });
  });

  loadNotifications();

  return {
    openPanel: () => setPanelOpen(true),
    reloadNotifications: loadNotifications,
  };
}

function buildMobileNavigation(currentPage) {
  const drawerSections = APP_SECTIONS.filter((s) => !MOBILE_PRIMARY_IDS.includes(s.id));
  const isMoreActive = drawerSections.some((s) => s.id === currentPage);

  const bottomNav = document.createElement('nav');
  bottomNav.className = 'app-bottom-nav';
  bottomNav.setAttribute('aria-label', 'Navigasi bawah');

  for (const id of MOBILE_PRIMARY_IDS) {
    const section = APP_SECTIONS.find((s) => s.id === id);
    if (section) {
      bottomNav.appendChild(buildNavLink(section, currentPage, 'bottom-nav__item', 20));
    }
  }

  const moreBtn = document.createElement('button');
  moreBtn.type = 'button';
  moreBtn.className = `bottom-nav__item${isMoreActive ? ' is-active' : ''}`;
  moreBtn.setAttribute('aria-expanded', 'false');
  moreBtn.setAttribute('aria-controls', 'app-nav-drawer');
  moreBtn.appendChild(createSvgIcon('more', 20));

  const moreLabel = document.createElement('span');
  moreLabel.textContent = I18N.nav.more;
  moreBtn.appendChild(moreLabel);
  bottomNav.appendChild(moreBtn);

  const backdrop = document.createElement('div');
  backdrop.className = 'nav-drawer-backdrop';
  backdrop.setAttribute('aria-hidden', 'true');

  const drawer = document.createElement('div');
  drawer.id = 'app-nav-drawer';
  drawer.className = 'nav-drawer';
  drawer.setAttribute('role', 'dialog');
  drawer.setAttribute('aria-modal', 'true');
  drawer.setAttribute('aria-labelledby', 'nav-drawer-title');
  drawer.setAttribute('hidden', '');

  const drawerHeader = document.createElement('div');
  drawerHeader.className = 'nav-drawer__header';

  const drawerTitle = document.createElement('h2');
  drawerTitle.id = 'nav-drawer-title';
  drawerTitle.className = 'nav-drawer__title';
  drawerTitle.textContent = I18N.nav.drawerTitle;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn-icon';
  closeBtn.setAttribute('aria-label', I18N.nav.closeMenu);
  closeBtn.appendChild(createSvgIcon('close', 20));

  drawerHeader.append(drawerTitle, closeBtn);

  const grid = document.createElement('nav');
  grid.className = 'nav-drawer__grid';
  grid.setAttribute('aria-label', I18N.nav.drawerTitle);

  for (const section of drawerSections) {
    grid.appendChild(buildNavLink(section, currentPage, 'nav-drawer__link', 18));
  }

  // Notification quick button inside mobile Lainnya drawer
  const drawerNotifBtn = document.createElement('button');
  drawerNotifBtn.type = 'button';
  drawerNotifBtn.className = 'nav-drawer__link';
  drawerNotifBtn.appendChild(createSvgIcon('bell', 18));
  const dnLabel = document.createElement('span');
  dnLabel.textContent = I18N.nav.notifications;
  const drawerBadge = document.createElement('span');
  drawerBadge.className = 'diary-badge';
  drawerBadge.hidden = true;
  drawerNotifBtn.append(dnLabel, drawerBadge);
  grid.appendChild(drawerNotifBtn);

  const mobileSignOutBtn = document.createElement('button');
  mobileSignOutBtn.type = 'button';
  mobileSignOutBtn.className = 'btn btn-ghost btn--sm';
  mobileSignOutBtn.style.marginTop = 'var(--space-4)';
  mobileSignOutBtn.style.width = '100%';
  mobileSignOutBtn.textContent = I18N.nav.signOut;
  mobileSignOutBtn.addEventListener('click', () => {
    signOut();
  });

  drawer.append(drawerHeader, grid, mobileSignOutBtn);

  const setDrawerOpen = (open) => {
    moreBtn.setAttribute('aria-expanded', String(open));
    if (open) {
      drawer.removeAttribute('hidden');
      window.requestAnimationFrame(() => {
        backdrop.classList.add('is-open');
        drawer.classList.add('is-open');
        closeBtn.focus();
      });
    } else {
      backdrop.classList.remove('is-open');
      drawer.classList.remove('is-open');
      drawer.setAttribute('hidden', '');
      moreBtn.focus();
    }
  };

  moreBtn.addEventListener('click', () => {
    const isOpen = moreBtn.getAttribute('aria-expanded') === 'true';
    setDrawerOpen(!isOpen);
  });

  closeBtn.addEventListener('click', () => setDrawerOpen(false));
  backdrop.addEventListener('click', () => setDrawerOpen(false));

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !drawer.hasAttribute('hidden')) {
      setDrawerOpen(false);
    }
  });

  return { bottomNav, backdrop, drawer, drawerNotifBtn, drawerBadge, closeDrawer: () => setDrawerOpen(false) };
}

let appContextPromise = null;

/**
 * Mengembalikan konteks sesi & ruang berdua yang sudah terverifikasi dari initLayout().
 * @returns {Promise<{ session: object, coupleSpace: object } | null>}
 */
export function waitForAppContext() {
  if (!appContextPromise) {
    appContextPromise = initLayout();
  }
  return appContextPromise;
}

/**
 * Memastikan sesi dan ruang berdua aktif, lalu merender shell aplikasi.
 */
export async function initLayout() {
  if (document.body.dataset.layout !== 'app') return null;

  const existingMain = document.getElementById('main-content');
  if (existingMain) {
    existingMain.hidden = true;
  }

  const authState = await requireCouple();
  if (!authState) return null;

  const { session, coupleSpace } = authState;
  const currentPage = document.body.dataset.page || 'dashboard';
  const timeZone = coupleSpace.timezone || 'Asia/Jakarta';
  if (!existingMain) return authState;

  existingMain.hidden = false;

  if (!existingMain.querySelector('[data-page-content]')) {
    const pageMeta = I18N.pages[currentPage] || {
      title: getSectionLabel(currentPage),
      subtitle: I18N.brand.coupleMeta,
    };

    const header = document.createElement('div');
    header.className = 'page-header';

    const title = document.createElement('h1');
    title.className = 'page-header__title';
    title.textContent = pageMeta.title;

    const subtitle = document.createElement('p');
    subtitle.className = 'page-header__subtitle';
    subtitle.textContent = pageMeta.subtitle;

    header.append(title, subtitle);

    const emptyBlock = createEmptyState({
      icon: currentPage,
      title: I18N.shell.stageNoticeTitle,
      message: I18N.shell.stageNoticeBody,
      actionLabel: currentPage === 'dashboard' ? I18N.nav.sections.memories : I18N.shell.backToHome,
      actionHref: currentPage === 'dashboard' ? 'memories.html' : 'dashboard.html',
    });

    existingMain.append(header, emptyBlock);
  }

  const skipLink = document.createElement('a');
  skipLink.href = '#main-content';
  skipLink.className = 'skip-link';
  skipLink.textContent = I18N.nav.skipToContent;

  const shell = document.createElement('div');
  shell.className = 'app-shell';

  const sidebar = buildSidebar(currentPage);
  const bodyWrap = document.createElement('div');
  bodyWrap.className = 'app-body';

  const { header: topBar, bellBtn, badge } = buildTopBar(coupleSpace, timeZone);
  existingMain.classList.add('app-main', 'page-transition');
  existingMain.setAttribute('tabindex', '-1');

  const {
    bottomNav,
    backdrop,
    drawer,
    drawerNotifBtn,
    drawerBadge,
    closeDrawer,
  } = buildMobileNavigation(currentPage);

  const notifCenter = buildNotificationCenter({
    session,
    timeZone,
    bellBtn,
    badge,
    drawerBadge,
  });

  drawerNotifBtn.addEventListener('click', () => {
    closeDrawer();
    notifCenter.openPanel();
  });

  bodyWrap.append(topBar, existingMain);
  shell.append(sidebar, bodyWrap);

  document.body.prepend(skipLink, shell);
  document.body.append(bottomNav, backdrop, drawer);

  // Buka channel notifikasi default bila modul halaman tidak mendaftarkan listener sendiri
  window.setTimeout(() => {
    ensureNotificationsChannel({
      coupleSpaceId: coupleSpace.id,
      userId: session.user.id,
      pageId: currentPage,
    });
  }, 50);

  return authState;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    waitForAppContext();
  });
} else {
  waitForAppContext();
}
