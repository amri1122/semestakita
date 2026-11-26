import { renderDailyChallengeView } from '../games/daily_challenge.js';
import { renderGuessFavoriteSession, startGuessFavoriteBuilder } from '../games/guess_favorite.js';
import { renderKnowMeSession, startKnowMeSession } from '../games/know_me.js';
import { renderThisOrThatSession, startThisOrThatSession } from '../games/this_or_that.js';
import { renderTopicsSession, startTopicsSession } from '../games/topics.js';
import { renderWhoKnowsBetterSession, startWhoKnowsBetterSession } from '../games/who_knows_better.js';
import { I18N } from '../i18n.js';
import { waitForAppContext } from '../layout.js';
import { connectCoupleChannel } from '../realtime.js';
import { supabase } from '../supabase.js';
import { createSkeleton, setButtonLoading, showToast } from '../ui.js';
import { formatDateId } from '../utils.js';

const GAME_TYPES = [
  'know_me',
  'this_or_that',
  'who_knows_better',
  'topics',
  'guess_favorite',
  'daily_challenge',
];

const STATUS_LABELS = {
  waiting: 'Menunggu pasangan',
  active: 'Berlangsung',
  finished: 'Selesai',
};

async function initGamesPage() {
  const root = document.getElementById('games-root');
  if (!root) return;

  root.appendChild(createSkeleton('card', 3));

  const authState = await waitForAppContext();
  if (!authState) return;

  const { session, coupleSpace } = authState;
  const currentUserId = session.user.id;
  const timeZone = coupleSpace.timezone || 'Asia/Jakarta';

  const ctx = {
    currentUserId,
    coupleSpace,
    partnerId: null,
    partnerName: 'Pasangan',
  };

  const state = {
    sessions: [],
    activeView: 'lobby', // lobby | session | daily_challenge | guess_builder
    currentSession: null,
  };

  async function loadPartnerAndSessions() {
    const [membersRes, sessionsRes] = await Promise.all([
      supabase
        .from('couple_members')
        .select('user_id')
        .eq('couple_space_id', coupleSpace.id)
        .is('left_at', null),
      supabase
        .from('game_sessions')
        .select('id, game_type, status, created_by, created_at')
        .eq('couple_space_id', coupleSpace.id)
        .order('created_at', { ascending: false })
        .limit(30),
    ]);

    const partnerRow = (membersRes.data || []).find((m) => m.user_id !== currentUserId);
    if (partnerRow) {
      ctx.partnerId = partnerRow.user_id;
      const { data: profile } = await supabase
        .from('profiles')
        .select('display_name, nickname')
        .eq('id', partnerRow.user_id)
        .maybeSingle();
      if (profile) {
        ctx.partnerName = profile.nickname || profile.display_name || 'Pasangan';
      }
    }

    state.sessions = sessionsRes.data || [];
    if (state.currentSession) {
      const updated = state.sessions.find((s) => s.id === state.currentSession.id);
      if (updated) state.currentSession = updated;
    }
  }

  async function handleStartGame(gameType, buttonEl) {
    if (gameType === 'daily_challenge') {
      state.activeView = 'daily_challenge';
      renderPage();
      return;
    }

    if (gameType === 'guess_favorite') {
      state.activeView = 'guess_builder';
      renderPage();
      return;
    }

    setButtonLoading(buttonEl, true);
    let res;
    if (gameType === 'know_me') {
      res = await startKnowMeSession({ coupleSpaceId: coupleSpace.id, userId: currentUserId });
    } else if (gameType === 'this_or_that') {
      res = await startThisOrThatSession({ coupleSpaceId: coupleSpace.id, userId: currentUserId });
    } else if (gameType === 'who_knows_better') {
      res = await startWhoKnowsBetterSession({
        coupleSpaceId: coupleSpace.id,
        userId: currentUserId,
        partnerId: ctx.partnerId,
      });
    } else if (gameType === 'topics') {
      res = await startTopicsSession({ coupleSpaceId: coupleSpace.id, userId: currentUserId });
    }
    setButtonLoading(buttonEl, false);

    if (!res || res.error || !res.session) {
      showToast({ message: I18N.auth.errors.generic, type: 'error' });
      return;
    }

    await loadPartnerAndSessions();
    state.currentSession = res.session;
    state.activeView = 'session';
    renderPage();
  }

  async function renderPage() {
    root.textContent = '';

    const header = document.createElement('div');
    header.className = 'questions-header';

    const titleWrap = document.createElement('div');
    const h1 = document.createElement('h1');
    h1.className = 'page-header__title';
    h1.textContent = I18N.pages.games.title;
    const sub = document.createElement('p');
    sub.className = 'page-header__subtitle';
    sub.textContent = I18N.pages.games.subtitle;
    titleWrap.append(h1, sub);
    header.appendChild(titleWrap);

    if (state.activeView !== 'lobby') {
      const backBtn = document.createElement('button');
      backBtn.type = 'button';
      backBtn.className = 'btn btn-secondary';
      backBtn.textContent = I18N.games.backToLobby;
      backBtn.addEventListener('click', async () => {
        state.activeView = 'lobby';
        state.currentSession = null;
        await loadPartnerAndSessions();
        renderPage();
      });
      header.appendChild(backBtn);
    }

    root.appendChild(header);

    const bodyContainer = document.createElement('div');
    bodyContainer.className = 'games-stack';
    root.appendChild(bodyContainer);

    if (state.activeView === 'daily_challenge') {
      await renderDailyChallengeView({ container: bodyContainer, ctx });
      return;
    }

    if (state.activeView === 'guess_builder') {
      await startGuessFavoriteBuilder({
        container: bodyContainer,
        coupleSpaceId: coupleSpace.id,
        userId: currentUserId,
        onCreated: async (newSess) => {
          await loadPartnerAndSessions();
          state.currentSession = newSess;
          state.activeView = 'session';
          renderPage();
        },
      });
      return;
    }

    if (state.activeView === 'session' && state.currentSession) {
      const sess = state.currentSession;
      const meta = I18N.games.types[sess.game_type];
      if (meta) {
        const subTitle = document.createElement('h2');
        subTitle.style.fontSize = 'var(--text-lg)';
        subTitle.textContent = `${meta.title} · ${STATUS_LABELS[sess.status] || sess.status}`;
        root.insertBefore(subTitle, bodyContainer);
      }

      const onRefresh = async () => {
        await loadPartnerAndSessions();
        renderPage();
      };

      if (sess.game_type === 'know_me') {
        await renderKnowMeSession({ container: bodyContainer, session: sess, ctx, onRefresh });
      } else if (sess.game_type === 'this_or_that') {
        await renderThisOrThatSession({ container: bodyContainer, session: sess, ctx, onRefresh });
      } else if (sess.game_type === 'who_knows_better') {
        await renderWhoKnowsBetterSession({ container: bodyContainer, session: sess, ctx, onRefresh });
      } else if (sess.game_type === 'topics') {
        await renderTopicsSession({ container: bodyContainer, session: sess });
      } else if (sess.game_type === 'guess_favorite') {
        await renderGuessFavoriteSession({ container: bodyContainer, session: sess, ctx, onRefresh });
      }
      return;
    }

    // Lobby View
    const lobbyHeading = document.createElement('h2');
    lobbyHeading.style.fontSize = 'var(--text-lg)';
    lobbyHeading.textContent = I18N.games.lobbyTitle;

    const gamesGrid = document.createElement('div');
    gamesGrid.className = 'games-grid';

    for (const type of GAME_TYPES) {
      const info = I18N.games.types[type];
      const card = document.createElement('article');
      card.className = 'card game-type-card';

      const title = document.createElement('h3');
      title.className = 'game-type-card__title';
      title.textContent = info.title;

      const desc = document.createElement('p');
      desc.className = 'game-type-card__desc';
      desc.textContent = info.desc;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn btn-primary';
      btn.textContent = type === 'daily_challenge' ? 'Buka Tantangan' : I18N.games.startNew;
      btn.addEventListener('click', () => handleStartGame(type, btn));

      card.append(title, desc, btn);
      gamesGrid.appendChild(card);
    }

    bodyContainer.append(lobbyHeading, gamesGrid);

    const activeSessions = state.sessions.filter((s) => s.status !== 'finished');
    const finishedSessions = state.sessions.filter((s) => s.status === 'finished');

    const renderSessionGroup = (headingText, list) => {
      const sec = document.createElement('section');
      sec.className = 'sessions-list';

      const h2 = document.createElement('h2');
      h2.style.fontSize = 'var(--text-lg)';
      h2.textContent = headingText;
      sec.appendChild(h2);

      if (list.length === 0) {
        const p = document.createElement('p');
        p.className = 'field-hint';
        p.textContent = I18N.games.emptySessions;
        sec.appendChild(p);
        return sec;
      }

      for (const s of list) {
        const row = document.createElement('div');
        row.className = 'card session-row';

        const left = document.createElement('div');
        const name = document.createElement('p');
        name.style.fontWeight = '600';
        name.style.color = 'var(--ink)';
        name.textContent = I18N.games.types[s.game_type]?.title || s.game_type;

        const meta = document.createElement('p');
        meta.className = 'field-hint';
        meta.textContent = `${STATUS_LABELS[s.status] || s.status} · ${formatDateId(s.created_at, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }, timeZone)}`;

        left.append(name, meta);

        const openBtn = document.createElement('button');
        openBtn.type = 'button';
        openBtn.className = 'btn btn-secondary btn--sm';
        openBtn.textContent = s.status === 'finished' ? I18N.games.viewResult : I18N.games.resume;
        openBtn.addEventListener('click', () => {
          state.currentSession = s;
          state.activeView = 'session';
          renderPage();
        });

        row.append(left, openBtn);
        sec.appendChild(row);
      }

      return sec;
    };

    bodyContainer.appendChild(renderSessionGroup(I18N.games.activeSessionsTitle, activeSessions));
    if (finishedSessions.length > 0) {
      bodyContainer.appendChild(renderSessionGroup(I18N.games.finishedSessionsTitle, finishedSessions));
    }
  }

  await loadPartnerAndSessions();
  await renderPage();

  const reloadGames = async () => {
    await loadPartnerAndSessions();
    await renderPage();
  };

  connectCoupleChannel({
    coupleSpaceId: coupleSpace.id,
    userId: currentUserId,
    pageId: 'games',
    subscriptions: [
      {
        table: 'game_sessions',
        event: '*',
        handler: reloadGames,
      },
      {
        table: 'game_answers',
        event: '*',
        filter: null,
        handler: (payload) => {
          const sessId = payload?.new?.session_id || payload?.old?.session_id;
          if (!state.currentSession || state.currentSession.id === sessId) {
            reloadGames();
          }
        },
      },
    ],
    onReconnect: reloadGames,
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initGamesPage);
} else {
  initGamesPage();
}
