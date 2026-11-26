import { I18N } from '../i18n.js';
import { waitForAppContext } from '../layout.js';
import {
  buildMemoryStoragePath,
  deleteMemoryFile,
  getSignedMediaUrl,
  uploadMemoryFile,
} from '../media.js';
import { connectCoupleChannel } from '../realtime.js';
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
  toDateOnlyString,
  validateMedia,
} from '../utils.js';

const CATEGORY_KEYS = ['travel', 'food', 'movie', 'activity', 'personal', 'experience'];
const PRIORITY_KEYS = ['high', 'medium', 'low'];

async function initBucketPage() {
  const root = document.getElementById('bucket-root');
  if (!root) return;

  root.appendChild(createSkeleton('card', 3));

  const authState = await waitForAppContext();
  if (!authState) return;

  const { session, coupleSpace } = authState;
  const currentUserId = session.user.id;
  const timeZone = coupleSpace.timezone || 'Asia/Jakarta';
  const todayStr = toDateOnlyString(new Date(), timeZone);

  const state = {
    items: [],
    categoryFilter: '',
    priorityFilter: '',
  };

  async function loadItems() {
    const { data, error } = await supabase
      .from('bucket_items')
      .select('id, title, category, description, priority, reference_path, is_done, done_on, completion_path, created_by, created_at')
      .eq('couple_space_id', coupleSpace.id)
      .order('is_done', { ascending: true })
      .order('created_at', { ascending: false });

    if (error) {
      showToast({ message: I18N.auth.errors.generic, type: 'error' });
      return;
    }

    state.items = data || [];
  }

  async function uploadOptionalImage(file, inputEl, errorEl) {
    if (!file) return { path: null, ok: true };
    const validation = await validateMedia(file);
    if (!validation.valid || validation.mediaType !== 'image') {
      setFieldError(
        inputEl,
        errorEl,
        validation.error || 'Foto harus berformat JPG, PNG, WebP, atau HEIC.'
      );
      return { path: null, ok: false };
    }
    setFieldError(inputEl, errorEl, '');

    const stripped = await stripExif(file, validation.mimeType);
    const storagePath = buildMemoryStoragePath(coupleSpace.id, validation.mimeType, 'bucket');
    const { error } = await uploadMemoryFile({
      storagePath,
      file: stripped.file,
    });

    if (error) {
      setFieldError(inputEl, errorEl, error.message);
      return { path: null, ok: false };
    }
    return { path: storagePath, ok: true };
  }

  function openItemModal(existing = null) {
    const isEdit = Boolean(existing);
    const { body, close } = createFormModal({
      title: isEdit ? 'Ubah Impian' : I18N.bucket.addItem,
    });

    const form = document.createElement('form');
    form.className = 'auth-form';
    form.noValidate = true;

    const titleField = document.createElement('div');
    titleField.className = 'field';
    const titleLabel = document.createElement('label');
    titleLabel.className = 'field-label';
    titleLabel.htmlFor = 'bucket-title';
    titleLabel.textContent = 'Judul impian';
    const titleInput = document.createElement('input');
    titleInput.id = 'bucket-title';
    titleInput.type = 'text';
    titleInput.className = 'input';
    titleInput.maxLength = 140;
    titleInput.required = true;
    titleInput.value = existing?.title || '';
    titleInput.placeholder = 'Contoh: Melihat matahari terbit di Bromo';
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
    catLabel.htmlFor = 'bucket-cat';
    catLabel.textContent = 'Kategori';
    const catSelect = document.createElement('select');
    catSelect.id = 'bucket-cat';
    catSelect.className = 'select';
    for (const key of CATEGORY_KEYS) {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = I18N.bucket.categories[key];
      if ((existing?.category || 'travel') === key) opt.selected = true;
      catSelect.appendChild(opt);
    }
    catField.append(catLabel, catSelect);

    const prioField = document.createElement('div');
    prioField.className = 'field';
    const prioLabel = document.createElement('label');
    prioLabel.className = 'field-label';
    prioLabel.htmlFor = 'bucket-prio';
    prioLabel.textContent = 'Prioritas';
    const prioSelect = document.createElement('select');
    prioSelect.id = 'bucket-prio';
    prioSelect.className = 'select';
    for (const key of PRIORITY_KEYS) {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = I18N.bucket.priorities[key];
      if ((existing?.priority || 'medium') === key) opt.selected = true;
      prioSelect.appendChild(opt);
    }
    prioField.append(prioLabel, prioSelect);

    row.append(catField, prioField);

    const descField = document.createElement('div');
    descField.className = 'field';
    const descLabel = document.createElement('label');
    descLabel.className = 'field-label';
    descLabel.htmlFor = 'bucket-desc';
    descLabel.textContent = 'Catatan rencana (opsional)';
    const descInput = document.createElement('textarea');
    descInput.id = 'bucket-desc';
    descInput.className = 'textarea';
    descInput.style.minHeight = '80px';
    descInput.maxLength = 1000;
    descInput.value = existing?.description || '';
    descField.append(descLabel, descInput);

    const refField = document.createElement('div');
    refField.className = 'field';
    const refLabel = document.createElement('label');
    refLabel.className = 'field-label';
    refLabel.htmlFor = 'bucket-ref-photo';
    refLabel.textContent = isEdit ? 'Ganti foto referensi (opsional)' : 'Foto referensi (opsional)';
    const refInput = document.createElement('input');
    refInput.id = 'bucket-ref-photo';
    refInput.type = 'file';
    refInput.className = 'input';
    refInput.accept = 'image/jpeg,image/png,image/webp,image/heic';
    const refErr = document.createElement('p');
    refErr.className = 'field-error';
    refErr.hidden = true;
    refField.append(refLabel, refInput, refErr);

    const submitBtn = document.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.className = 'btn btn-primary';
    submitBtn.textContent = isEdit ? 'Simpan Perubahan' : 'Simpan Impian';

    form.append(titleField, row, descField, refField, submitBtn);
    body.appendChild(form);
    titleInput.focus();

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const title = titleInput.value.trim();
      if (!title) {
        setFieldError(titleInput, titleErr, 'Judul impian tidak boleh kosong.');
        return;
      }
      setFieldError(titleInput, titleErr, '');

      setButtonLoading(submitBtn, true);
      const uploadRes = await uploadOptionalImage(refInput.files?.[0] || null, refInput, refErr);
      if (!uploadRes.ok) {
        setButtonLoading(submitBtn, false);
        return;
      }

      const payload = {
        title,
        category: catSelect.value,
        priority: prioSelect.value,
        description: descInput.value.trim(),
        reference_path: uploadRes.path || existing?.reference_path || null,
      };

      const res = isEdit
        ? await supabase.from('bucket_items').update(payload).eq('id', existing.id)
        : await supabase.from('bucket_items').insert({
            ...payload,
            couple_space_id: coupleSpace.id,
            created_by: currentUserId,
          });
      setButtonLoading(submitBtn, false);

      if (res.error) {
        if (uploadRes.path) await deleteMemoryFile(uploadRes.path);
        showToast({ message: I18N.auth.errors.generic, type: 'error' });
        return;
      }

      if (isEdit && uploadRes.path && existing?.reference_path) {
        await deleteMemoryFile(existing.reference_path);
      }

      showToast({ message: I18N.bucket.savedToast, type: 'success' });
      await loadItems();
      renderPage();
      close();
    });
  }

  function openMarkDoneModal(item) {
    const { body, close } = createFormModal({ title: I18N.bucket.markDone });

    const form = document.createElement('form');
    form.className = 'auth-form';
    form.noValidate = true;

    const dateField = document.createElement('div');
    dateField.className = 'field';
    const dateLabel = document.createElement('label');
    dateLabel.className = 'field-label';
    dateLabel.htmlFor = 'bucket-done-on';
    dateLabel.textContent = 'Tanggal tercapai';
    const dateInput = document.createElement('input');
    dateInput.id = 'bucket-done-on';
    dateInput.type = 'date';
    dateInput.className = 'input';
    dateInput.required = true;
    dateInput.value = todayStr;
    const dateErr = document.createElement('p');
    dateErr.className = 'field-error';
    dateErr.hidden = true;
    dateField.append(dateLabel, dateInput, dateErr);

    const photoField = document.createElement('div');
    photoField.className = 'field';
    const photoLabel = document.createElement('label');
    photoLabel.className = 'field-label';
    photoLabel.htmlFor = 'bucket-done-photo';
    photoLabel.textContent = 'Foto kenangan saat tercapai (opsional)';
    const photoInput = document.createElement('input');
    photoInput.id = 'bucket-done-photo';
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
    submitBtn.textContent = 'Simpan';

    form.append(dateField, photoField, submitBtn);
    body.appendChild(form);
    dateInput.focus();

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const doneOn = dateInput.value;
      if (!doneOn) {
        setFieldError(dateInput, dateErr, I18N.bucket.doneDateRequired);
        return;
      }
      setFieldError(dateInput, dateErr, '');

      setButtonLoading(submitBtn, true);
      const uploadRes = await uploadOptionalImage(photoInput.files?.[0] || null, photoInput, photoErr);
      if (!uploadRes.ok) {
        setButtonLoading(submitBtn, false);
        return;
      }

      const completionPath = uploadRes.path || item.completion_path || null;
      const { error } = await supabase
        .from('bucket_items')
        .update({
          is_done: true,
          done_on: doneOn,
          completion_path: completionPath,
        })
        .eq('id', item.id);
      setButtonLoading(submitBtn, false);

      if (error) {
        if (uploadRes.path) await deleteMemoryFile(uploadRes.path);
        showToast({ message: I18N.auth.errors.generic, type: 'error' });
        return;
      }

      item.is_done = true;
      item.done_on = doneOn;
      item.completion_path = completionPath;
      showToast({ message: `${item.title} — ${I18N.bucket.doneLabel}.`, type: 'success' });
      renderPage();
      close();
    });
  }

  function renderPage() {
    root.textContent = '';

    const header = document.createElement('div');
    header.className = 'bucket-header';

    const titleWrap = document.createElement('div');
    const h1 = document.createElement('h1');
    h1.className = 'page-header__title';
    h1.textContent = I18N.pages.bucket.title;
    const sub = document.createElement('p');
    sub.className = 'page-header__subtitle';
    sub.textContent = I18N.pages.bucket.subtitle;
    titleWrap.append(h1, sub);

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'btn btn-primary';
    addBtn.appendChild(createSvgIcon('plus', 16));
    const addTxt = document.createElement('span');
    addTxt.textContent = I18N.bucket.addItem;
    addBtn.appendChild(addTxt);
    addBtn.addEventListener('click', () => openItemModal());

    header.append(titleWrap, addBtn);
    root.appendChild(header);

    // Progress summary card
    const totalCount = state.items.length;
    const doneCount = state.items.filter((i) => i.is_done).length;
    const pct = totalCount > 0 ? Math.round((doneCount / totalCount) * 100) : 0;

    const progressCard = document.createElement('section');
    progressCard.className = 'card bucket-progress';
    progressCard.setAttribute('aria-label', 'Progres daftar impian');

    const pTop = document.createElement('div');
    pTop.className = 'bucket-progress__top';

    const pLabel = document.createElement('h2');
    pLabel.className = 'bucket-progress__label';
    pLabel.textContent = `${doneCount} dari ${totalCount} impian tercapai`;

    const pPct = document.createElement('span');
    pPct.className = 'field-hint';
    pPct.textContent = `${pct}%`;

    pTop.append(pLabel, pPct);

    const track = document.createElement('div');
    track.className = 'bucket-progress__track';
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', String(Math.max(1, totalCount)));
    track.setAttribute('aria-valuenow', String(doneCount));

    const fill = document.createElement('div');
    fill.className = 'bucket-progress__fill';
    fill.style.width = `${pct}%`;
    track.appendChild(fill);

    const catCounts = document.createElement('div');
    catCounts.className = 'bucket-cat-counts';
    for (const key of CATEGORY_KEYS) {
      const catItems = state.items.filter((i) => i.category === key);
      if (catItems.length === 0) continue;
      const catDone = catItems.filter((i) => i.is_done).length;
      const chip = document.createElement('span');
      chip.className = 'bucket-cat-chip';
      chip.textContent = `${I18N.bucket.categories[key]}: ${catDone}/${catItems.length}`;
      catCounts.appendChild(chip);
    }

    progressCard.append(pTop, track, catCounts);
    root.appendChild(progressCard);

    // Filters
    const filters = document.createElement('section');
    filters.className = 'card bucket-filters';
    filters.setAttribute('aria-label', 'Filter daftar impian');

    const catFilter = document.createElement('select');
    catFilter.className = 'select';
    catFilter.setAttribute('aria-label', 'Filter kategori');
    const allCat = document.createElement('option');
    allCat.value = '';
    allCat.textContent = I18N.bucket.allCategories;
    catFilter.appendChild(allCat);
    for (const key of CATEGORY_KEYS) {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = I18N.bucket.categories[key];
      if (state.categoryFilter === key) opt.selected = true;
      catFilter.appendChild(opt);
    }

    const prioFilter = document.createElement('select');
    prioFilter.className = 'select';
    prioFilter.setAttribute('aria-label', 'Filter prioritas');
    const allPrio = document.createElement('option');
    allPrio.value = '';
    allPrio.textContent = I18N.bucket.allPriorities;
    prioFilter.appendChild(allPrio);
    for (const key of PRIORITY_KEYS) {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = I18N.bucket.priorities[key];
      if (state.priorityFilter === key) opt.selected = true;
      prioFilter.appendChild(opt);
    }

    filters.append(catFilter, prioFilter);
    root.appendChild(filters);

    const gridWrap = document.createElement('div');
    root.appendChild(gridWrap);

    const paintGrid = () => {
      gridWrap.textContent = '';

      if (state.items.length === 0) {
        gridWrap.appendChild(
          createEmptyState({
            icon: 'bucket',
            title: I18N.bucket.emptyTitle,
            message: I18N.bucket.emptyBody,
            actionLabel: I18N.bucket.addItem,
            onAction: () => openItemModal(),
          })
        );
        return;
      }

      const visible = state.items.filter((item) => {
        if (state.categoryFilter && item.category !== state.categoryFilter) return false;
        if (state.priorityFilter && item.priority !== state.priorityFilter) return false;
        return true;
      });

      if (visible.length === 0) {
        const msg = document.createElement('p');
        msg.className = 'field-hint';
        msg.textContent = 'Tidak ada impian yang cocok dengan filter ini.';
        gridWrap.appendChild(msg);
        return;
      }

      const grid = document.createElement('div');
      grid.className = 'bucket-grid';

      for (const item of visible) {
        const card = document.createElement('article');
        card.className = `card bucket-card${item.is_done ? ' bucket-card--done' : ''}`;

        const badges = document.createElement('div');
        badges.className = 'bucket-card__badges';

        const catBadge = document.createElement('span');
        catBadge.className = 'bucket-badge';
        catBadge.textContent = I18N.bucket.categories[item.category] || item.category;

        const prioBadge = document.createElement('span');
        prioBadge.className = 'bucket-badge';
        prioBadge.textContent = I18N.bucket.priorities[item.priority] || item.priority;

        badges.append(catBadge, prioBadge);

        if (item.is_done) {
          const doneBadge = document.createElement('span');
          doneBadge.className = 'bucket-badge bucket-badge--done';
          doneBadge.textContent = I18N.bucket.doneLabel;
          badges.appendChild(doneBadge);
        }

        const title = document.createElement('h3');
        title.className = 'bucket-card__title';
        title.textContent = item.title;

        card.append(badges, title);

        if (item.description) {
          const desc = document.createElement('p');
          desc.className = 'bucket-card__desc';
          desc.textContent = item.description;
          card.appendChild(desc);
        }

        if (item.is_done && item.done_on) {
          const doneDate = document.createElement('p');
          doneDate.className = 'field-hint';
          doneDate.textContent = `${I18N.bucket.doneLabel} pada ${formatDate(item.done_on, 'long', timeZone)}`;
          card.appendChild(doneDate);
        }

        const photoPath = (item.is_done && item.completion_path) || item.reference_path;
        if (photoPath) {
          const photoWrap = document.createElement('div');
          photoWrap.className = 'bucket-card__photo';
          const img = document.createElement('img');
          img.loading = 'lazy';
          img.decoding = 'async';
          img.alt = item.title;
          photoWrap.appendChild(img);
          card.appendChild(photoWrap);

          getSignedMediaUrl(photoPath).then((url) => {
            if (url) img.src = url;
          });
        }

        const footer = document.createElement('div');
        footer.className = 'bucket-card__footer';

        if (!item.is_done) {
          const doneBtn = document.createElement('button');
          doneBtn.type = 'button';
          doneBtn.className = 'btn btn-secondary btn--sm';
          doneBtn.textContent = I18N.bucket.markDone;
          doneBtn.addEventListener('click', () => openMarkDoneModal(item));
          footer.appendChild(doneBtn);
        } else {
          const undoBtn = document.createElement('button');
          undoBtn.type = 'button';
          undoBtn.className = 'btn btn-ghost btn--sm';
          undoBtn.textContent = I18N.bucket.unmarkDone;
          undoBtn.addEventListener('click', async () => {
            const { error } = await supabase
              .from('bucket_items')
              .update({ is_done: false, done_on: null })
              .eq('id', item.id);
            if (!error) {
              item.is_done = false;
              item.done_on = null;
              renderPage();
            }
          });
          footer.appendChild(undoBtn);
        }

        const rightBtns = document.createElement('div');
        rightBtns.style.display = 'flex';
        rightBtns.style.gap = '4px';

        const editBtn = document.createElement('button');
        editBtn.type = 'button';
        editBtn.className = 'btn btn-ghost btn--sm';
        editBtn.setAttribute('aria-label', `Ubah ${item.title}`);
        editBtn.appendChild(createSvgIcon('edit', 14));
        editBtn.addEventListener('click', () => openItemModal(item));

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-ghost btn--sm';
        delBtn.setAttribute('aria-label', `Hapus ${item.title}`);
        delBtn.appendChild(createSvgIcon('trash', 14));
        delBtn.addEventListener('click', () => {
          openModal({
            title: I18N.bucket.deleteTitle,
            message: I18N.bucket.deleteBody,
            confirmLabel: 'Ya, Hapus',
            onConfirm: async () => {
              if (item.reference_path) await deleteMemoryFile(item.reference_path);
              if (item.completion_path) await deleteMemoryFile(item.completion_path);
              const { error } = await supabase.from('bucket_items').delete().eq('id', item.id);
              if (error) {
                showToast({ message: I18N.auth.errors.generic, type: 'error' });
                return;
              }
              showToast({ message: I18N.bucket.deletedToast, type: 'info' });
              await loadItems();
              renderPage();
            },
          });
        });

        rightBtns.append(editBtn, delBtn);
        footer.appendChild(rightBtns);
        card.appendChild(footer);
        grid.appendChild(card);
      }

      gridWrap.appendChild(grid);
    };

    catFilter.addEventListener('change', () => {
      state.categoryFilter = catFilter.value;
      paintGrid();
    });
    prioFilter.addEventListener('change', () => {
      state.priorityFilter = prioFilter.value;
      paintGrid();
    });

    paintGrid();
  }

  await loadItems();
  renderPage();

  const reloadAndRender = async () => {
    await loadItems();
    renderPage();
  };

  connectCoupleChannel({
    coupleSpaceId: coupleSpace.id,
    userId: currentUserId,
    pageId: 'bucket',
    subscriptions: [
      {
        table: 'bucket_items',
        event: '*',
        handler: reloadAndRender,
      },
    ],
    onReconnect: reloadAndRender,
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initBucketPage);
} else {
  initBucketPage();
}
