import { I18N } from '../i18n.js';
import { waitForAppContext } from '../layout.js';
import {
  buildMemoryStoragePath,
  deleteMemoryFile,
  getSignedMediaUrl,
  uploadMemoryFile,
} from '../media.js';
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
  formatDate,
  stripExif,
  validateMedia,
} from '../utils.js';

async function initStoryPage() {
  const root = document.getElementById('story-root');
  if (!root) return;

  root.appendChild(createSkeleton('card', 3));

  const authState = await waitForAppContext();
  if (!authState) return;

  const { session, coupleSpace } = authState;
  const currentUserId = session.user.id;
  const timeZone = coupleSpace.timezone || 'Asia/Jakarta';

  const state = {
    events: [],
    sortAsc: false,
  };

  async function loadEvents() {
    const { data, error } = await supabase
      .from('relationship_events')
      .select('id, title, description, event_date, location, photo_path, created_by, created_at')
      .eq('couple_space_id', coupleSpace.id)
      .order('event_date', { ascending: state.sortAsc })
      .order('created_at', { ascending: state.sortAsc });

    if (error) {
      showToast({ message: I18N.auth.errors.generic, type: 'error' });
      return;
    }
    state.events = data || [];
  }

  function openEventModal(existingEvent = null) {
    const isEdit = Boolean(existingEvent);
    const { body, close } = createFormModal({
      title: isEdit ? 'Ubah Momen' : I18N.story.addEvent,
    });

    const form = document.createElement('form');
    form.className = 'auth-form';
    form.noValidate = true;

    const titleField = document.createElement('div');
    titleField.className = 'field';
    const titleLabel = document.createElement('label');
    titleLabel.className = 'field-label';
    titleLabel.htmlFor = 'event-title';
    titleLabel.textContent = 'Judul momen';
    const titleInput = document.createElement('input');
    titleInput.id = 'event-title';
    titleInput.type = 'text';
    titleInput.className = 'input';
    titleInput.maxLength = 120;
    titleInput.required = true;
    titleInput.value = existingEvent?.title || '';
    titleInput.placeholder = 'Contoh: Pertama kali jalan sore bersama';
    const titleErr = document.createElement('p');
    titleErr.className = 'field-error';
    titleErr.hidden = true;
    titleField.append(titleLabel, titleInput, titleErr);

    const metaRow = document.createElement('div');
    metaRow.style.display = 'grid';
    metaRow.style.gridTemplateColumns = 'repeat(auto-fit, minmax(150px, 1fr))';
    metaRow.style.gap = 'var(--space-3)';

    const dateField = document.createElement('div');
    dateField.className = 'field';
    const dateLabel = document.createElement('label');
    dateLabel.className = 'field-label';
    dateLabel.htmlFor = 'event-date';
    dateLabel.textContent = 'Tanggal';
    const dateInput = document.createElement('input');
    dateInput.id = 'event-date';
    dateInput.type = 'date';
    dateInput.className = 'input';
    dateInput.required = true;
    dateInput.value = existingEvent?.event_date || '';
    const dateErr = document.createElement('p');
    dateErr.className = 'field-error';
    dateErr.hidden = true;
    dateField.append(dateLabel, dateInput, dateErr);

    const locField = document.createElement('div');
    locField.className = 'field';
    const locLabel = document.createElement('label');
    locLabel.className = 'field-label';
    locLabel.htmlFor = 'event-location';
    locLabel.textContent = 'Lokasi (opsional)';
    const locInput = document.createElement('input');
    locInput.id = 'event-location';
    locInput.type = 'text';
    locInput.className = 'input';
    locInput.maxLength = 160;
    locInput.value = existingEvent?.location || '';
    locInput.placeholder = 'Contoh: Yogyakarta';
    locField.append(locLabel, locInput);

    metaRow.append(dateField, locField);

    const descField = document.createElement('div');
    descField.className = 'field';
    const descLabel = document.createElement('label');
    descLabel.className = 'field-label';
    descLabel.htmlFor = 'event-desc';
    descLabel.textContent = 'Cerita singkat (opsional)';
    const descInput = document.createElement('textarea');
    descInput.id = 'event-desc';
    descInput.className = 'textarea';
    descInput.maxLength = 2000;
    descInput.value = existingEvent?.description || '';
    descInput.placeholder = 'Apa yang paling berkesan dari hari itu?';
    descField.append(descLabel, descInput);

    const photoField = document.createElement('div');
    photoField.className = 'field';
    const photoLabel = document.createElement('label');
    photoLabel.className = 'field-label';
    photoLabel.htmlFor = 'event-photo';
    photoLabel.textContent = isEdit
      ? 'Ganti foto (opsional)'
      : 'Foto momen (opsional)';
    const photoInput = document.createElement('input');
    photoInput.id = 'event-photo';
    photoInput.type = 'file';
    photoInput.className = 'input';
    photoInput.accept = 'image/jpeg,image/png,image/webp,image/heic';
    const photoErr = document.createElement('p');
    photoErr.className = 'field-error';
    photoErr.hidden = true;
    photoField.append(photoLabel, photoInput, photoErr);

    const submitBtn = document.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.className = 'btn btn-primary';
    submitBtn.textContent = isEdit ? 'Simpan Perubahan' : 'Simpan Momen';

    form.append(titleField, metaRow, descField, photoField, submitBtn);
    body.appendChild(form);
    titleInput.focus();

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      let hasErr = false;

      const title = titleInput.value.trim();
      const eventDate = dateInput.value;

      if (!title) {
        setFieldError(titleInput, titleErr, 'Judul momen tidak boleh kosong.');
        hasErr = true;
      } else {
        setFieldError(titleInput, titleErr, '');
      }

      if (!eventDate) {
        setFieldError(dateInput, dateErr, 'Pilih tanggal momen.');
        hasErr = true;
      } else {
        setFieldError(dateInput, dateErr, '');
      }

      const rawPhoto = photoInput.files?.[0] || null;
      let cleanPhoto = null;
      let photoMime = '';

      if (rawPhoto) {
        const validation = await validateMedia(rawPhoto);
        if (!validation.valid || validation.mediaType !== 'image') {
          setFieldError(
            photoInput,
            photoErr,
            validation.error || 'Foto harus berformat JPG, PNG, WebP, atau HEIC.'
          );
          hasErr = true;
        } else {
          setFieldError(photoInput, photoErr, '');
          const stripped = await stripExif(rawPhoto, validation.mimeType);
          cleanPhoto = stripped.file;
          photoMime = validation.mimeType;
        }
      }

      if (hasErr) return;

      setButtonLoading(submitBtn, true);

      let nextPhotoPath = existingEvent?.photo_path || null;
      let uploadedNewPath = null;

      if (cleanPhoto) {
        uploadedNewPath = buildMemoryStoragePath(coupleSpace.id, photoMime, 'timeline');
        const { error: upErr } = await uploadMemoryFile({
          storagePath: uploadedNewPath,
          file: cleanPhoto,
        });
        if (upErr) {
          setButtonLoading(submitBtn, false);
          showToast({ message: upErr.message, type: 'error' });
          return;
        }
        nextPhotoPath = uploadedNewPath;
      }

      const payload = {
        title,
        event_date: eventDate,
        location: locInput.value.trim(),
        description: descInput.value.trim(),
        photo_path: nextPhotoPath,
      };

      const res = isEdit
        ? await supabase
            .from('relationship_events')
            .update(payload)
            .eq('id', existingEvent.id)
        : await supabase.from('relationship_events').insert({
            ...payload,
            couple_space_id: coupleSpace.id,
            created_by: currentUserId,
          });

      setButtonLoading(submitBtn, false);

      if (res.error) {
        if (uploadedNewPath) await deleteMemoryFile(uploadedNewPath);
        showToast({ message: I18N.auth.errors.generic, type: 'error' });
        return;
      }

      if (isEdit && uploadedNewPath && existingEvent?.photo_path) {
        await deleteMemoryFile(existingEvent.photo_path);
      }

      showToast({ message: I18N.story.savedToast, type: 'success' });
      await loadEvents();
      renderPage();
      close();
    });
  }

  function observeTimelineItems(items) {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || !('IntersectionObserver' in window)) {
      items.forEach((el) => el.classList.add('is-visible'));
      return;
    }

    const observer = new IntersectionObserver(
      (entries, obs) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            obs.unobserve(entry.target);
          }
        }
      },
      { threshold: 0.1 }
    );

    items.forEach((el) => observer.observe(el));
  }

  function renderPage() {
    root.textContent = '';

    const header = document.createElement('div');
    header.className = 'story-header';

    const titleWrap = document.createElement('div');
    const h1 = document.createElement('h1');
    h1.className = 'page-header__title';
    h1.textContent = I18N.pages.story.title;
    const sub = document.createElement('p');
    sub.className = 'page-header__subtitle';
    sub.textContent = I18N.pages.story.subtitle;
    titleWrap.append(h1, sub);

    const actions = document.createElement('div');
    actions.className = 'story-header__actions';

    const sortBtn = document.createElement('button');
    sortBtn.type = 'button';
    sortBtn.className = 'btn btn-secondary';
    sortBtn.textContent = state.sortAsc ? I18N.story.sortOldest : I18N.story.sortNewest;
    sortBtn.addEventListener('click', async () => {
      state.sortAsc = !state.sortAsc;
      await loadEvents();
      renderPage();
    });

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'btn btn-primary';
    addBtn.appendChild(createSvgIcon('plus', 16));
    const addLabel = document.createElement('span');
    addLabel.textContent = I18N.story.addEvent;
    addBtn.appendChild(addLabel);
    addBtn.addEventListener('click', () => openEventModal());

    actions.append(sortBtn, addBtn);
    header.append(titleWrap, actions);
    root.appendChild(header);

    if (state.events.length === 0) {
      root.appendChild(
        createEmptyState({
          icon: 'story',
          title: I18N.story.emptyTitle,
          message: I18N.story.emptyMessage,
          actionLabel: I18N.story.emptyAction,
          onAction: () => openEventModal(),
        })
      );
      return;
    }

    const list = document.createElement('ol');
    list.className = 'timeline';
    const itemEls = [];

    for (const ev of state.events) {
      const li = document.createElement('li');
      li.className = 'timeline-item';

      const dot = document.createElement('span');
      dot.className = 'timeline-item__dot';
      dot.setAttribute('aria-hidden', 'true');

      const card = document.createElement('article');
      card.className = 'card timeline-card';

      const top = document.createElement('div');
      top.className = 'timeline-card__top';

      const headInfo = document.createElement('div');
      const dateEl = document.createElement('p');
      dateEl.className = 'timeline-card__date';
      dateEl.textContent = formatDate(ev.event_date, 'long', timeZone);

      const titleEl = document.createElement('h2');
      titleEl.className = 'timeline-card__title';
      titleEl.textContent = ev.title;

      headInfo.append(dateEl, titleEl);

      if (ev.location) {
        const locEl = document.createElement('p');
        locEl.className = 'timeline-card__location';
        locEl.appendChild(createSvgIcon('mapPin', 14));
        const locTxt = document.createElement('span');
        locTxt.textContent = ev.location;
        locEl.appendChild(locTxt);
        headInfo.appendChild(locEl);
      }

      top.appendChild(headInfo);

      if (ev.created_by === currentUserId) {
        const itemActions = document.createElement('div');
        itemActions.className = 'timeline-card__actions';

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn btn-ghost btn--sm';
        editBtn.appendChild(createSvgIcon('edit', 15));
        const editSpan = document.createElement('span');
        editSpan.textContent = 'Ubah';
        editBtn.appendChild(editSpan);
        editBtn.addEventListener('click', () => openEventModal(ev));

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-ghost btn--sm';
        delBtn.appendChild(createSvgIcon('trash', 15));
        const delSpan = document.createElement('span');
        delSpan.textContent = 'Hapus';
        delBtn.appendChild(delSpan);
        delBtn.addEventListener('click', () => {
          openModal({
            title: I18N.story.deleteTitle,
            message: I18N.story.deleteBody,
            confirmLabel: I18N.story.deleteConfirm,
            onConfirm: async () => {
              if (ev.photo_path) {
                await deleteMemoryFile(ev.photo_path);
              }
              const { error } = await supabase
                .from('relationship_events')
                .delete()
                .eq('id', ev.id);
              if (error) {
                showToast({ message: I18N.auth.errors.generic, type: 'error' });
                return;
              }
              showToast({ message: I18N.story.deletedToast, type: 'info' });
              await loadEvents();
              renderPage();
            },
          });
        });

        itemActions.append(editBtn, delBtn);
        top.appendChild(itemActions);
      }

      card.appendChild(top);

      if (ev.description) {
        const desc = document.createElement('p');
        desc.className = 'timeline-card__desc';
        desc.textContent = ev.description;
        card.appendChild(desc);
      }

      if (ev.photo_path) {
        const figure = document.createElement('figure');
        figure.className = 'card-polaroid timeline-card__photo';
        const frame = document.createElement('div');
        frame.className = 'card-polaroid__frame';
        const img = document.createElement('img');
        img.loading = 'lazy';
        img.decoding = 'async';
        img.alt = ev.title;
        frame.appendChild(img);
        figure.appendChild(frame);
        card.appendChild(figure);

        getSignedMediaUrl(ev.photo_path).then((url) => {
          if (url) img.src = url;
        });
      }

      li.append(dot, card);
      list.appendChild(li);
      itemEls.push(li);
    }

    root.appendChild(list);
    observeTimelineItems(itemEls);
  }

  await loadEvents();
  renderPage();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initStoryPage);
} else {
  initStoryPage();
}
