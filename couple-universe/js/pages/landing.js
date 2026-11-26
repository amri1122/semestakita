import { I18N } from '../i18n.js';
import { createSvgIcon } from '../ui.js';

/**
 * Mengisi elemen dinamis halaman landing dari kamus i18n
 * agar seluruh copy dan ikon tetap terpusat.
 */
function initLanding() {
  const featuresGrid = document.getElementById('landing-features-grid');
  if (!featuresGrid) return;

  const fragment = document.createDocumentFragment();
  for (const item of I18N.landing.features) {
    const card = document.createElement('article');
    card.className = 'card feature-card';

    const iconWrap = document.createElement('div');
    iconWrap.className = 'feature-card__icon';
    iconWrap.appendChild(createSvgIcon(item.key, 20));

    const title = document.createElement('h3');
    title.className = 'feature-card__title';
    title.textContent = item.title;

    const desc = document.createElement('p');
    desc.className = 'feature-card__desc';
    desc.textContent = item.description;

    card.append(iconWrap, title, desc);
    fragment.appendChild(card);
  }

  featuresGrid.appendChild(fragment);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initLanding);
} else {
  initLanding();
}
