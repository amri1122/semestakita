import { signOut } from '../auth.js';
import { I18N } from '../i18n.js';
import { waitForAppContext } from '../layout.js';
import { supabase } from '../supabase.js';
import { createSkeleton, setButtonLoading, showToast } from '../ui.js';
import { formatDate } from '../utils.js';

const NOTIF_TYPES = [
  'new_memory',
  'new_letter',
  'special_day_soon',
  'bucket_done',
  'question_answered',
  'game_started',
  'surprise_received',
  'new_comment',
];

async function initSettingsPage() {
  const root = document.getElementById('settings-root');
  if (!root) return;

  root.appendChild(createSkeleton('card', 3));

  const authState = await waitForAppContext();
  if (!authState) return;

  const { session, coupleSpace } = authState;
  const currentUserId = session.user.id;
  const timeZone = coupleSpace.timezone || 'Asia/Jakarta';

  const { data: profile } = await supabase
    .from('profiles')
    .select('display_name, nickname, notification_preferences')
    .eq('id', currentUserId)
    .maybeSingle();

  const prefs = {
    new_memory: true,
    new_letter: true,
    special_day_soon: true,
    bucket_done: true,
    question_answered: true,
    game_started: true,
    surprise_received: true,
    new_comment: true,
    ...(profile?.notification_preferences || {}),
  };

  root.textContent = '';

  const header = document.createElement('div');
  header.className = 'page-header';
  header.style.marginBottom = '0';

  const h1 = document.createElement('h1');
  h1.className = 'page-header__title';
  h1.textContent = I18N.pages.settings.title;

  const sub = document.createElement('p');
  sub.className = 'page-header__subtitle';
  sub.textContent = I18N.pages.settings.subtitle;

  header.append(h1, sub);
  root.appendChild(header);

  // Profile Card
  const profileCard = document.createElement('section');
  profileCard.className = 'card auth-form';
  profileCard.setAttribute('aria-labelledby', 'settings-profile-title');

  const pTitle = document.createElement('h2');
  pTitle.id = 'settings-profile-title';
  pTitle.style.fontSize = 'var(--text-lg)';
  pTitle.textContent = I18N.settings.profileTitle;

  const pForm = document.createElement('form');
  pForm.className = 'auth-form';

  const nameField = document.createElement('div');
  nameField.className = 'field';
  const nameLbl = document.createElement('label');
  nameLbl.className = 'field-label';
  nameLbl.htmlFor = 'set-display-name';
  nameLbl.textContent = 'Nama tampilan';
  const nameInput = document.createElement('input');
  nameInput.id = 'set-display-name';
  nameInput.type = 'text';
  nameInput.className = 'input';
  nameInput.maxLength = 80;
  nameInput.value = profile?.display_name || '';
  nameField.append(nameLbl, nameInput);

  const nickField = document.createElement('div');
  nickField.className = 'field';
  const nickLbl = document.createElement('label');
  nickLbl.className = 'field-label';
  nickLbl.htmlFor = 'set-nickname';
  nickLbl.textContent = 'Nama panggilan (opsional)';
  const nickInput = document.createElement('input');
  nickInput.id = 'set-nickname';
  nickInput.type = 'text';
  nickInput.className = 'input';
  nickInput.maxLength = 40;
  nickInput.value = profile?.nickname || '';
  nickField.append(nickLbl, nickInput);

  const saveProfileBtn = document.createElement('button');
  saveProfileBtn.type = 'submit';
  saveProfileBtn.className = 'btn btn-primary';
  saveProfileBtn.style.alignSelf = 'flex-start';
  saveProfileBtn.textContent = I18N.settings.saveProfile;

  pForm.append(nameField, nickField, saveProfileBtn);
  pForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    setButtonLoading(saveProfileBtn, true);
    const { error } = await supabase
      .from('profiles')
      .update({
        display_name: nameInput.value.trim(),
        nickname: nickInput.value.trim() || null,
      })
      .eq('id', currentUserId);
    setButtonLoading(saveProfileBtn, false);

    if (error) {
      showToast({ message: I18N.auth.errors.generic, type: 'error' });
      return;
    }
    showToast({ message: I18N.settings.savedProfileToast, type: 'success' });
  });

  profileCard.append(pTitle, pForm);
  root.appendChild(profileCard);

  // Notification Preferences Card
  const prefsCard = document.createElement('section');
  prefsCard.className = 'card auth-form';
  prefsCard.setAttribute('aria-labelledby', 'settings-prefs-title');

  const prefsTitle = document.createElement('h2');
  prefsTitle.id = 'settings-prefs-title';
  prefsTitle.style.fontSize = 'var(--text-lg)';
  prefsTitle.textContent = I18N.settings.prefsTitle;

  const prefsSub = document.createElement('p');
  prefsSub.className = 'field-hint';
  prefsSub.textContent = I18N.settings.prefsSubtitle;

  const prefsList = document.createElement('div');
  prefsList.style.display = 'flex';
  prefsList.style.flexDirection = 'column';
  prefsList.style.gap = 'var(--space-2)';

  for (const type of NOTIF_TYPES) {
    const label = document.createElement('label');
    label.style.display = 'flex';
    label.style.alignItems = 'center';
    label.style.justifyContent = 'space-between';
    label.style.gap = 'var(--space-3)';
    label.style.padding = 'var(--space-2) var(--space-3)';
    label.style.borderRadius = 'var(--radius-md)';
    label.style.border = '1px solid var(--rose-soft)';
    label.style.backgroundColor = 'var(--cream)';
    label.style.fontSize = 'var(--text-sm)';
    label.style.color = 'var(--ink)';

    const span = document.createElement('span');
    span.textContent = I18N.notifications.prefLabels[type] || type;

    const checkbox = document.createElement('input');
    checkbox.type = 'checkbox';
    checkbox.checked = prefs[type] !== false;
    checkbox.addEventListener('change', async () => {
      prefs[type] = checkbox.checked;
      const { error } = await supabase
        .from('profiles')
        .update({ notification_preferences: prefs })
        .eq('id', currentUserId);

      if (error) {
        checkbox.checked = !checkbox.checked;
        prefs[type] = checkbox.checked;
        showToast({ message: I18N.auth.errors.generic, type: 'error' });
        return;
      }
      showToast({ message: I18N.settings.savedPrefsToast, type: 'success', single: true });
    });

    label.append(span, checkbox);
    prefsList.appendChild(label);
  }

  prefsCard.append(prefsTitle, prefsSub, prefsList);
  root.appendChild(prefsCard);

  // Couple Space & Account Card
  const spaceCard = document.createElement('section');
  spaceCard.className = 'card auth-form';
  spaceCard.setAttribute('aria-labelledby', 'settings-space-title');

  const sTitle = document.createElement('h2');
  sTitle.id = 'settings-space-title';
  sTitle.style.fontSize = 'var(--text-lg)';
  sTitle.textContent = I18N.settings.spaceTitle;

  const sInfo = document.createElement('p');
  sInfo.className = 'field-hint';
  const parts = [coupleSpace.name];
  if (coupleSpace.relationship_start_date) {
    parts.push(`Sejak ${formatDate(coupleSpace.relationship_start_date, 'long', timeZone)}`);
  }
  parts.push(`Zona waktu: ${timeZone}`);
  sInfo.textContent = parts.join(' · ');

  const actions = document.createElement('div');
  actions.style.display = 'flex';
  actions.style.flexWrap = 'wrap';
  actions.style.gap = 'var(--space-2)';

  const manageSpaceLink = document.createElement('a');
  manageSpaceLink.href = 'couple.html';
  manageSpaceLink.className = 'btn btn-secondary';
  manageSpaceLink.textContent = 'Kelola Ruang Berdua';

  const signOutBtn = document.createElement('button');
  signOutBtn.type = 'button';
  signOutBtn.className = 'btn btn-ghost';
  signOutBtn.textContent = I18N.nav.signOut;
  signOutBtn.addEventListener('click', () => signOut());

  actions.append(manageSpaceLink, signOutBtn);
  spaceCard.append(sTitle, sInfo, actions);
  root.appendChild(spaceCard);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initSettingsPage);
} else {
  initSettingsPage();
}
