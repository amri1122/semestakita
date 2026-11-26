import { I18N } from './i18n.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Daftar path ikon vektor inline (tanpa emoji).
 * Semua ikon memakai stroke 1.75 pada viewBox 0 0 24 24.
 */
const ICON_PATHS = {
  universe: [
    ['circle', { cx: '12', cy: '12', r: '4.5' }],
    ['ellipse', { cx: '12', cy: '12', rx: '9.5', ry: '4', transform: 'rotate(-22 12 12)' }],
    ['circle', { cx: '18.5', cy: '7', r: '1', fill: 'currentColor', stroke: 'none' }],
  ],
  dashboard: [
    ['path', { d: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5.5v-6h-5v6H4a1 1 0 0 1-1-1z' }],
  ],
  story: [
    ['path', { d: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21z' }],
    ['path', { d: 'M4 18.5V5.5' }],
    ['path', { d: 'M8 8h8' }],
    ['path', { d: 'M8 12h6' }],
  ],
  memories: [
    ['rect', { x: '3', y: '5', width: '18', height: '14', rx: '2.5' }],
    ['circle', { cx: '8.5', cy: '10', r: '1.5' }],
    ['path', { d: 'm21 15-4.5-4.5a1.5 1.5 0 0 0-2.1 0L7 18' }],
  ],
  letters: [
    ['rect', { x: '3', y: '5', width: '18', height: '14', rx: '2' }],
    ['path', { d: 'm4 7 8 6 8-6' }],
  ],
  diary: [
    ['path', { d: 'M6 3h11a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z' }],
    ['path', { d: 'M8 7h7' }],
    ['path', { d: 'M8 11h7' }],
    ['path', { d: 'M8 15h4' }],
  ],
  calendar: [
    ['rect', { x: '3', y: '4.5', width: '18', height: '16', rx: '2' }],
    ['path', { d: 'M16 2.5v4' }],
    ['path', { d: 'M8 2.5v4' }],
    ['path', { d: 'M3 9.5h18' }],
  ],
  bucket: [
    ['path', { d: 'M9 6h11' }],
    ['path', { d: 'M9 12h11' }],
    ['path', { d: 'M9 18h11' }],
    ['path', { d: 'm4 6 1.2 1.2L7.5 5' }],
    ['circle', { cx: '5.5', cy: '12', r: '1.2' }],
    ['circle', { cx: '5.5', cy: '18', r: '1.2' }],
  ],
  games: [
    ['rect', { x: '3', y: '7', width: '18', height: '10', rx: '5' }],
    ['path', { d: 'M8 10v4' }],
    ['path', { d: 'M6 12h4' }],
    ['circle', { cx: '15.5', cy: '11', r: '0.9', fill: 'currentColor', stroke: 'none' }],
    ['circle', { cx: '17.5', cy: '13', r: '0.9', fill: 'currentColor', stroke: 'none' }],
  ],
  questions: [
    ['circle', { cx: '12', cy: '12', r: '9' }],
    ['path', { d: 'M9.5 9.5a2.5 2.5 0 0 1 4.8.8c0 1.7-2.3 2.2-2.3 3.7' }],
    ['circle', { cx: '12', cy: '17', r: '0.8', fill: 'currentColor', stroke: 'none' }],
  ],
  surprises: [
    ['rect', { x: '3.5', y: '9.5', width: '17', height: '11', rx: '2' }],
    ['path', { d: 'M3.5 9.5h17' }],
    ['path', { d: 'M12 9.5v11' }],
    ['path', { d: 'M12 9.5H8.5a2 2 0 1 1 0-4c1.8 0 3.5 4 3.5 4z' }],
    ['path', { d: 'M12 9.5h3.5a2 2 0 1 0 0-4c-1.8 0-3.5 4-3.5 4z' }],
  ],
  soundtrack: [
    ['path', { d: 'M9 18V6l10-2v12' }],
    ['circle', { cx: '6.5', cy: '18', r: '2.5' }],
    ['circle', { cx: '16.5', cy: '16', r: '2.5' }],
  ],
  settings: [
    ['circle', { cx: '12', cy: '12', r: '3' }],
    ['path', { d: 'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z' }],
  ],
  more: [
    ['circle', { cx: '6', cy: '12', r: '1.5', fill: 'currentColor', stroke: 'none' }],
    ['circle', { cx: '12', cy: '12', r: '1.5', fill: 'currentColor', stroke: 'none' }],
    ['circle', { cx: '18', cy: '12', r: '1.5', fill: 'currentColor', stroke: 'none' }],
  ],
  bell: [
    ['path', { d: 'M18 8a6 6 0 1 0-12 0c0 7-3 9-3 9h18s-3-2-3-9' }],
    ['path', { d: 'M13.73 21a2 2 0 0 1-3.46 0' }],
  ],
  profile: [
    ['circle', { cx: '12', cy: '8.5', r: '3.5' }],
    ['path', { d: 'M5 20a7 7 0 0 1 14 0' }],
  ],
  close: [
    ['path', { d: 'M18 6 6 18' }],
    ['path', { d: 'm6 6 12 12' }],
  ],
  heart: [
    ['path', { d: 'M12 20.5s-7-4.6-9.2-8.8C1.2 8.7 2.8 5 6.4 4.5c2-.3 3.9.7 5.6 2.5 1.7-1.8 3.6-2.8 5.6-2.5 3.6.5 5.2 4.2 3.6 7.2-2.2 4.2-9.2 8.8-9.2 8.8z' }],
  ],
  upload: [
    ['path', { d: 'M12 16V4' }],
    ['path', { d: 'm7 9 5-5 5 5' }],
    ['path', { d: 'M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2' }],
  ],
  grid: [
    ['rect', { x: '3', y: '3', width: '7.5', height: '7.5', rx: '1.5' }],
    ['rect', { x: '13.5', y: '3', width: '7.5', height: '7.5', rx: '1.5' }],
    ['rect', { x: '3', y: '13.5', width: '7.5', height: '7.5', rx: '1.5' }],
    ['rect', { x: '13.5', y: '13.5', width: '7.5', height: '7.5', rx: '1.5' }],
  ],
  polaroid: [
    ['rect', { x: '4', y: '3', width: '16', height: '18', rx: '2' }],
    ['rect', { x: '6.5', y: '5.5', width: '11', height: '9.5', rx: '1' }],
  ],
  chevronLeft: [
    ['path', { d: 'm15 18-6-6 6-6' }],
  ],
  chevronRight: [
    ['path', { d: 'm9 18 6-6-6-6' }],
  ],
  edit: [
    ['path', { d: 'M12 20h9' }],
    ['path', { d: 'M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z' }],
  ],
  trash: [
    ['path', { d: 'M3 6h18' }],
    ['path', { d: 'M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2' }],
    ['path', { d: 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6' }],
  ],
  plus: [
    ['path', { d: 'M12 5v14' }],
    ['path', { d: 'M5 12h14' }],
  ],
  play: [
    ['polygon', { points: '7 5 19 12 7 19 7 5', fill: 'currentColor', stroke: 'none' }],
  ],
  mapPin: [
    ['path', { d: 'M12 21s-6-5.3-6-10a6 6 0 1 1 12 0c0 4.7-6 10-6 10z' }],
    ['circle', { cx: '12', cy: '11', r: '2' }],
  ],
  lock: [
    ['rect', { x: '4', y: '11', width: '16', height: '10', rx: '2' }],
    ['path', { d: 'M8 11V7a4 4 0 0 1 8 0v4' }],
  ],
  mailOpen: [
    ['path', { d: 'M4 9.5 12 4l8 5.5V19a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z' }],
    ['path', { d: 'm4 10 8 5 8-5' }],
  ],
  send: [
    ['path', { d: 'm22 2-7 20-4-9-9-4z' }],
    ['path', { d: 'M22 2 11 13' }],
  ],
  tag: [
    ['path', { d: 'M12 2H4a2 2 0 0 0-2 2v8l9.5 9.5a2 2 0 0 0 2.8 0l6.2-6.2a2 2 0 0 0 0-2.8z' }],
    ['circle', { cx: '7.5', cy: '7.5', r: '1.2', fill: 'currentColor', stroke: 'none' }],
  ],
  list: [
    ['path', { d: 'M8 6h13' }],
    ['path', { d: 'M8 12h13' }],
    ['path', { d: 'M8 18h13' }],
    ['circle', { cx: '4', cy: '6', r: '1', fill: 'currentColor', stroke: 'none' }],
    ['circle', { cx: '4', cy: '12', r: '1', fill: 'currentColor', stroke: 'none' }],
    ['circle', { cx: '4', cy: '18', r: '1', fill: 'currentColor', stroke: 'none' }],
  ],
};

/**
 * Membuat elemen SVG inline secara aman tanpa innerHTML.
 * @param {string} name
 * @param {number} [size=20]
 * @returns {SVGSVGElement}
 */
export function createSvgIcon(name, size = 20) {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.75');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');

  const primitives = ICON_PATHS[name] || ICON_PATHS.universe;
  for (const [tag, attrs] of primitives) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [key, val] of Object.entries(attrs)) {
      el.setAttribute(key, val);
    }
    svg.appendChild(el);
  }
  return svg;
}

/**
 * Mengembalikan kontainer toast, membuat baru jika belum ada.
 * @returns {HTMLElement}
 */
function ensureToastRegion() {
  let region = document.querySelector('.toast-region');
  if (!region) {
    region = document.createElement('div');
    region.className = 'toast-region';
    region.setAttribute('aria-live', 'polite');
    region.setAttribute('aria-atomic', 'true');
    document.body.appendChild(region);
  }
  return region;
}

/**
 * Menampilkan notifikasi toast singkat.
 * @param {{ message: string, type?: 'info'|'success'|'error', duration?: number, single?: boolean }} opts
 */
export function showToast({ message, type = 'info', duration = 3500, single = false }) {
  const region = ensureToastRegion();
  if (single) {
    region.querySelectorAll('.toast[data-single="true"]').forEach((el) => el.remove());
  }
  const toast = document.createElement('div');
  toast.className = `toast toast--${type}`;
  if (single) {
    toast.dataset.single = 'true';
  }
  toast.setAttribute('role', 'status');

  const text = document.createElement('span');
  text.textContent = message;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'toast__close';
  closeBtn.setAttribute('aria-label', I18N.shell.closeToast);
  closeBtn.appendChild(createSvgIcon('close', 16));

  const dismiss = () => toast.remove();
  closeBtn.addEventListener('click', dismiss);

  toast.append(text, closeBtn);
  region.appendChild(toast);

  if (duration > 0) {
    window.setTimeout(dismiss, duration);
  }
}

let activeModalBackdrop = null;
let lastFocusedBeforeModal = null;

/**
 * Menutup modal aktif jika terbuka.
 */
export function closeModal() {
  if (!activeModalBackdrop) return;
  activeModalBackdrop.remove();
  activeModalBackdrop = null;
  if (lastFocusedBeforeModal instanceof HTMLElement) {
    lastFocusedBeforeModal.focus();
  }
  lastFocusedBeforeModal = null;
}

/**
 * Membuka modal aksesibel dengan konten teks aman.
 * @param {{ title: string, message: string, confirmLabel?: string, cancelLabel?: string, onConfirm?: () => void }} opts
 */
export function openModal({
  title,
  message,
  confirmLabel = I18N.shell.confirmDefault,
  cancelLabel = I18N.shell.cancelDefault,
  onConfirm,
}) {
  closeModal();
  lastFocusedBeforeModal = document.activeElement;

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';

  const dialog = document.createElement('div');
  dialog.className = 'modal';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'ui-modal-title');

  const header = document.createElement('div');
  header.className = 'modal__header';

  const titleEl = document.createElement('h2');
  titleEl.id = 'ui-modal-title';
  titleEl.className = 'modal__title';
  titleEl.textContent = title;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn-icon';
  closeBtn.setAttribute('aria-label', I18N.shell.closeModal);
  closeBtn.appendChild(createSvgIcon('close', 18));
  closeBtn.addEventListener('click', closeModal);

  header.append(titleEl, closeBtn);

  const body = document.createElement('div');
  body.className = 'modal__body';
  const p = document.createElement('p');
  p.textContent = message;
  body.appendChild(p);

  const footer = document.createElement('div');
  footer.className = 'modal__footer';

  const cancelBtn = document.createElement('button');
  cancelBtn.type = 'button';
  cancelBtn.className = 'btn btn-ghost';
  cancelBtn.textContent = cancelLabel;
  cancelBtn.addEventListener('click', closeModal);

  const confirmBtn = document.createElement('button');
  confirmBtn.type = 'button';
  confirmBtn.className = 'btn btn-primary';
  confirmBtn.textContent = confirmLabel;
  confirmBtn.addEventListener('click', () => {
    if (typeof onConfirm === 'function') {
      onConfirm();
    }
    closeModal();
  });

  footer.append(cancelBtn, confirmBtn);
  dialog.append(header, body, footer);
  backdrop.appendChild(dialog);

  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) {
      closeModal();
    }
  });

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      document.removeEventListener('keydown', onKeyDown);
      closeModal();
    }
  };
  document.addEventListener('keydown', onKeyDown);

  document.body.appendChild(backdrop);
  activeModalBackdrop = backdrop;
  closeBtn.focus();
}

/**
 * Membuat blok skeleton loader.
 * @param {'line'|'card'|'avatar'} [variant='line']
 * @param {number} [count=1]
 * @returns {DocumentFragment}
 */
export function createSkeleton(variant = 'line', count = 1) {
  const fragment = document.createDocumentFragment();
  for (let i = 0; i < count; i += 1) {
    const el = document.createElement('div');
    const variantClass =
      variant === 'card'
        ? 'skeleton-card'
        : variant === 'avatar'
        ? 'skeleton-avatar'
        : i === count - 1 && count > 1
        ? 'skeleton-line skeleton-line--short'
        : 'skeleton-line';
    el.className = `skeleton ${variantClass}`;
    el.setAttribute('aria-hidden', 'true');
    fragment.appendChild(el);
  }
  return fragment;
}

/**
 * Membuat blok empty-state dengan satu pesan dan satu aksi.
 * @param {{ icon?: string, title: string, message: string, actionLabel: string, actionHref?: string, onAction?: () => void }} opts
 * @returns {HTMLElement}
 */
export function createEmptyState({
  icon = 'universe',
  title,
  message,
  actionLabel,
  actionHref,
  onAction,
}) {
  const wrapper = document.createElement('section');
  wrapper.className = 'empty-state';

  const iconWrap = document.createElement('div');
  iconWrap.className = 'empty-state__icon';
  iconWrap.appendChild(createSvgIcon(icon, 24));

  const heading = document.createElement('h2');
  heading.className = 'empty-state__title';
  heading.textContent = title;

  const desc = document.createElement('p');
  desc.className = 'empty-state__message';
  desc.textContent = message;

  let actionEl;
  if (actionHref) {
    actionEl = document.createElement('a');
    actionEl.href = actionHref;
  } else {
    actionEl = document.createElement('button');
    actionEl.type = 'button';
    if (typeof onAction === 'function') {
      actionEl.addEventListener('click', onAction);
    }
  }
  actionEl.className = 'btn btn-secondary';
  actionEl.textContent = actionLabel;

  wrapper.append(iconWrap, heading, desc, actionEl);
  return wrapper;
}

/**
 * Mengatur status loading pada tombol form secara aksesibel.
 * @param {HTMLButtonElement|null} button
 * @param {boolean} loading
 * @param {string} [loadingLabel]
 */
export function setButtonLoading(button, loading, loadingLabel) {
  if (!button) return;
  if (loading) {
    if (!button.dataset.originalLabel) {
      button.dataset.originalLabel = button.textContent || '';
    }
    button.disabled = true;
    button.classList.add('is-loading');
    button.textContent = '';

    const spinner = document.createElement('span');
    spinner.className = 'btn__spinner';
    spinner.setAttribute('aria-hidden', 'true');

    const label = document.createElement('span');
    label.textContent = loadingLabel || button.dataset.originalLabel;

    button.append(spinner, label);
  } else {
    button.disabled = false;
    button.classList.remove('is-loading');
    if (button.dataset.originalLabel) {
      button.textContent = button.dataset.originalLabel;
    }
  }
}

/**
 * Menampilkan atau menghapus pesan error pada field input.
 * @param {HTMLElement|null} input
 * @param {HTMLElement|null} errorEl
 * @param {string} [message='']
 */
export function setFieldError(input, errorEl, message = '') {
  if (input) {
    if (message) {
      input.setAttribute('aria-invalid', 'true');
      input.classList.add('input--error');
    } else {
      input.removeAttribute('aria-invalid');
      input.classList.remove('input--error');
    }
  }
  if (errorEl) {
    errorEl.textContent = message;
    errorEl.hidden = !message;
  }
}

/**
 * Menampilkan atau menyembunyikan banner pesan pada form.
 * @param {HTMLElement|null} alertEl
 * @param {string} [message='']
 * @param {'error'|'success'|'info'} [type='error']
 */
export function setFormAlert(alertEl, message = '', type = 'error') {
  if (!alertEl) return;
  alertEl.textContent = message;
  alertEl.hidden = !message;
  alertEl.className = `form-alert form-alert--${type}`;
}

/**
 * Memperbarui indikator kekuatan kata sandi pada UI.
 * @param {HTMLElement|null} fillEl
 * @param {HTMLElement|null} hintEl
 * @param {{ score: number, label: string, hint: string }} evaluation
 */
export function updatePasswordMeter(fillEl, hintEl, evaluation) {
  if (fillEl) {
    fillEl.dataset.score = String(evaluation.score);
  }
  if (hintEl) {
    hintEl.textContent = evaluation.label
      ? `${evaluation.label} — ${evaluation.hint}`
      : evaluation.hint;
  }
}

/**
 * Membuka modal kustom dengan area konten bebas dan pengembalian fokus saat ditutup.
 * @param {{ title: string, onClose?: () => void }} opts
 * @returns {{ body: HTMLElement, close: () => void }}
 */
export function createFormModal({ title, onClose } = {}) {
  const previousFocus = document.activeElement;
  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';

  const dialog = document.createElement('div');
  dialog.className = 'modal';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'form-modal-title');

  const header = document.createElement('div');
  header.className = 'modal__header';

  const heading = document.createElement('h2');
  heading.id = 'form-modal-title';
  heading.className = 'modal__title';
  heading.textContent = title || '';

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn-icon';
  closeBtn.setAttribute('aria-label', I18N.shell.closeModal);
  closeBtn.appendChild(createSvgIcon('close', 18));

  const body = document.createElement('div');
  body.className = 'modal__body';
  body.style.marginBottom = '0';

  header.append(heading, closeBtn);
  dialog.append(header, body);
  backdrop.appendChild(dialog);

  const close = () => {
    document.removeEventListener('keydown', onKey);
    backdrop.remove();
    if (previousFocus instanceof HTMLElement) {
      previousFocus.focus();
    }
    if (typeof onClose === 'function') onClose();
  };

  const onKey = (event) => {
    if (event.key === 'Escape') {
      close();
    }
  };

  closeBtn.addEventListener('click', close);
  backdrop.addEventListener('click', (event) => {
    if (event.target === backdrop) close();
  });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(backdrop);
  closeBtn.focus();

  return { body, close };
}

