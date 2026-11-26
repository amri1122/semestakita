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
  showToast,
} from '../ui.js';
import {
  formatDate,
  resizeImageForPreview,
  stripExif,
  validateMedia,
} from '../utils.js';

const PAGE_SIZE = 24;
const LAYOUT_STORAGE_KEY = 'olu_memories_layout';
const MONTH_NAMES = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

function getStoredLayout() {
  try {
    const val = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
    return val === 'polaroid' ? 'polaroid' : 'grid';
  } catch {
    return 'grid';
  }
}

function setStoredLayout(mode) {
  try {
    window.localStorage.setItem(LAYOUT_STORAGE_KEY, mode);
  } catch {
    // Abaikan jika penyimpanan lokal dibatasi
  }
}

function trapFocus(container, event) {
  if (event.key !== 'Tab') return;
  const focusable = Array.from(
    container.querySelectorAll(
      'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
    )
  ).filter((el) => !el.hasAttribute('hidden') && el.offsetParent !== null);

  if (focusable.length === 0) return;
  const first = focusable[0];
  const last = focusable[focusable.length - 1];

  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

async function initMemoriesPage() {
  const root = document.getElementById('memories-root');
  if (!root) return;

  root.appendChild(createSkeleton('card', 3));

  const authState = await waitForAppContext();
  if (!authState) return;

  const { session, coupleSpace } = authState;
  const currentUserId = session.user.id;
  const timeZone = coupleSpace.timezone || 'Asia/Jakarta';
  let activeLightboxRefresh = null;

  const state = {
    memories: [],
    albums: [],
    profilesById: new Map(),
    layout: getStoredLayout(),
    search: '',
    month: '',
    year: '',
    albumId: '',
    favoritesOnly: false,
    hasMore: false,
    offset: 0,
    loadingMore: false,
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

  async function loadAlbums() {
    const { data } = await supabase
      .from('albums')
      .select('id, name, created_by, created_at')
      .eq('couple_space_id', coupleSpace.id)
      .order('created_at', { ascending: false });
    state.albums = data || [];
  }

  async function loadMemories({ reset = false } = {}) {
    if (reset) {
      state.offset = 0;
      state.memories = [];
    }

    const from = state.offset;
    const to = from + PAGE_SIZE - 1;

    const { data, error } = await supabase
      .from('memories')
      .select('id, album_id, uploaded_by, storage_path, media_type, caption, taken_on, location, is_favorite, mime_type, size_bytes, created_at')
      .eq('couple_space_id', coupleSpace.id)
      .order('taken_on', { ascending: false, nullsFirst: false })
      .order('created_at', { ascending: false })
      .range(from, to);

    if (error) {
      showToast({ message: I18N.auth.errors.generic, type: 'error' });
      return;
    }

    const rows = data || [];
    state.memories = reset ? rows : [...state.memories, ...rows];
    state.offset += rows.length;
    state.hasMore = rows.length === PAGE_SIZE;
  }

  function getMemoryYearMonth(memory) {
    const raw = memory.taken_on || (memory.created_at ? memory.created_at.slice(0, 10) : '');
    const match = /^(\d{4})-(\d{2})/.exec(raw);
    if (!match) return { year: '', month: '' };
    return { year: match[1], month: String(Number(match[2])) };
  }

  function getFilteredMemories() {
    const term = state.search.trim().toLowerCase();
    return state.memories.filter((item) => {
      if (state.favoritesOnly && !item.is_favorite) return false;

      if (state.albumId === '__none__' && item.album_id !== null) return false;
      if (state.albumId && state.albumId !== '__none__' && item.album_id !== state.albumId) {
        return false;
      }

      const ym = getMemoryYearMonth(item);
      if (state.year && ym.year !== state.year) return false;
      if (state.month && ym.month !== state.month) return false;

      if (term) {
        const hay = `${item.caption || ''} ${item.location || ''}`.toLowerCase();
        if (!hay.includes(term)) return false;
      }

      return true;
    });
  }

  function openUploadModal() {
    const { body, close } = createFormModal({ title: I18N.memories.uploadBtn });
    const queue = [];

    const form = document.createElement('form');
    form.className = 'auth-form';
    form.noValidate = true;

    const dropzone = document.createElement('div');
    dropzone.className = 'upload-dropzone';

    const dropIcon = createSvgIcon('upload', 24);
    const dropText = document.createElement('p');
    dropText.className = 'field-label';
    dropText.textContent = I18N.memories.dropzoneText;

    const dropHint = document.createElement('p');
    dropHint.className = 'field-hint';
    dropHint.textContent = I18N.memories.dropzoneHint;

    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.multiple = true;
    fileInput.accept = 'image/jpeg,image/png,image/webp,image/heic,video/mp4,video/quicktime';
    fileInput.className = 'sr-only';

    const pickBtn = document.createElement('button');
    pickBtn.type = 'button';
    pickBtn.className = 'btn btn-secondary btn--sm';
    pickBtn.textContent = I18N.memories.pickFiles;
    pickBtn.addEventListener('click', () => fileInput.click());

    dropzone.append(dropIcon, dropText, dropHint, fileInput, pickBtn);

    const queueList = document.createElement('div');
    queueList.className = 'upload-queue';
    queueList.hidden = true;

    const captionField = document.createElement('div');
    captionField.className = 'field';
    const captionLabel = document.createElement('label');
    captionLabel.className = 'field-label';
    captionLabel.htmlFor = 'up-caption';
    captionLabel.textContent = 'Keterangan (opsional)';
    const captionInput = document.createElement('textarea');
    captionInput.id = 'up-caption';
    captionInput.className = 'textarea';
    captionInput.style.minHeight = '76px';
    captionInput.maxLength = 1000;
    captionInput.placeholder = 'Ceritakan sedikit tentang momen ini...';
    captionField.append(captionLabel, captionInput);

    const metaGrid = document.createElement('div');
    metaGrid.style.display = 'grid';
    metaGrid.style.gridTemplateColumns = 'repeat(auto-fit, minmax(150px, 1fr))';
    metaGrid.style.gap = 'var(--space-3)';

    const dateField = document.createElement('div');
    dateField.className = 'field';
    const dateLabel = document.createElement('label');
    dateLabel.className = 'field-label';
    dateLabel.htmlFor = 'up-date';
    dateLabel.textContent = 'Tanggal momen';
    const dateInput = document.createElement('input');
    dateInput.id = 'up-date';
    dateInput.type = 'date';
    dateInput.className = 'input';
    dateField.append(dateLabel, dateInput);

    const locField = document.createElement('div');
    locField.className = 'field';
    const locLabel = document.createElement('label');
    locLabel.className = 'field-label';
    locLabel.htmlFor = 'up-location';
    locLabel.textContent = 'Lokasi (opsional)';
    const locInput = document.createElement('input');
    locInput.id = 'up-location';
    locInput.type = 'text';
    locInput.className = 'input';
    locInput.maxLength = 160;
    locInput.placeholder = 'Contoh: Bandung';
    locField.append(locLabel, locInput);

    metaGrid.append(dateField, locField);

    const albumField = document.createElement('div');
    albumField.className = 'field';
    const albumLabel = document.createElement('label');
    albumLabel.className = 'field-label';
    albumLabel.htmlFor = 'up-album';
    albumLabel.textContent = 'Album (opsional)';
    const albumSelect = document.createElement('select');
    albumSelect.id = 'up-album';
    albumSelect.className = 'select';
    const noneOpt = document.createElement('option');
    noneOpt.value = '';
    noneOpt.textContent = I18N.memories.noAlbum;
    albumSelect.appendChild(noneOpt);
    for (const album of state.albums) {
      const opt = document.createElement('option');
      opt.value = album.id;
      opt.textContent = album.name;
      albumSelect.appendChild(opt);
    }
    albumField.append(albumLabel, albumSelect);

    const submitBtn = document.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.className = 'btn btn-primary';
    submitBtn.textContent = I18N.memories.startUpload;
    submitBtn.disabled = true;

    form.append(dropzone, queueList, captionField, metaGrid, albumField, submitBtn);
    body.appendChild(form);

    async function enqueueFiles(fileList) {
      const files = Array.from(fileList || []);
      if (files.length === 0) return;

      queueList.hidden = false;

      for (const rawFile of files) {
        const row = document.createElement('div');
        row.className = 'upload-queue__item';

        const top = document.createElement('div');
        top.className = 'upload-queue__top';

        const nameEl = document.createElement('span');
        nameEl.className = 'upload-queue__name';
        nameEl.textContent = rawFile.name;

        const statusEl = document.createElement('span');
        statusEl.textContent = 'Memeriksa...';

        top.append(nameEl, statusEl);

        const progressEl = document.createElement('progress');
        progressEl.className = 'upload-queue__progress';
        progressEl.max = 100;
        progressEl.value = 0;

        row.append(top, progressEl);
        queueList.appendChild(row);

        const validation = await validateMedia(rawFile);
        if (!validation.valid) {
          statusEl.textContent = validation.error;
          statusEl.style.color = 'var(--danger)';
          progressEl.hidden = true;
          continue;
        }

        let processedFile = rawFile;
        let note = '';
        if (validation.mediaType === 'image') {
          await resizeImageForPreview(rawFile, 1600);
          const stripped = await stripExif(rawFile, validation.mimeType);
          processedFile = stripped.file;
          note = stripped.stripped
            ? I18N.memories.exifStripped
            : validation.mimeType === 'image/heic'
            ? I18N.memories.exifLimited
            : 'Siap diunggah';
        } else {
          note = I18N.memories.exifLimited;
        }

        statusEl.textContent = note;
        queue.push({
          file: processedFile,
          mediaType: validation.mediaType,
          mimeType: validation.mimeType,
          statusEl,
          progressEl,
          uploaded: false,
        });
      }

      submitBtn.disabled = queue.filter((q) => !q.uploaded).length === 0;
    }

    fileInput.addEventListener('change', () => enqueueFiles(fileInput.files));

    dropzone.addEventListener('dragover', (event) => {
      event.preventDefault();
      dropzone.classList.add('is-dragover');
    });
    dropzone.addEventListener('dragleave', () => {
      dropzone.classList.remove('is-dragover');
    });
    dropzone.addEventListener('drop', (event) => {
      event.preventDefault();
      dropzone.classList.remove('is-dragover');
      enqueueFiles(event.dataTransfer?.files);
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const pending = queue.filter((item) => !item.uploaded);
      if (pending.length === 0) return;

      setButtonLoading(submitBtn, true);
      let successCount = 0;

      for (const item of pending) {
        item.statusEl.textContent = 'Mengunggah...';
        const storagePath = buildMemoryStoragePath(coupleSpace.id, item.mimeType);

        const { error: uploadErr } = await uploadMemoryFile({
          storagePath,
          file: item.file,
          onProgress: (pct) => {
            item.progressEl.value = pct;
          },
        });

        if (uploadErr) {
          item.statusEl.textContent = uploadErr.message;
          item.statusEl.style.color = 'var(--danger)';
          continue;
        }

        const { error: dbErr } = await supabase.from('memories').insert({
          couple_space_id: coupleSpace.id,
          album_id: albumSelect.value || null,
          uploaded_by: currentUserId,
          storage_path: storagePath,
          media_type: item.mediaType,
          caption: captionInput.value.trim(),
          taken_on: dateInput.value || null,
          location: locInput.value.trim(),
          mime_type: item.mimeType,
          size_bytes: item.file.size,
        });

        if (dbErr) {
          await deleteMemoryFile(storagePath);
          item.statusEl.textContent = 'Gagal menyimpan data.';
          item.statusEl.style.color = 'var(--danger)';
          continue;
        }

        item.uploaded = true;
        item.statusEl.textContent = 'Selesai';
        item.statusEl.style.color = 'var(--success)';
        successCount += 1;
      }

      setButtonLoading(submitBtn, false);
      if (successCount > 0) {
        showToast({ message: `${successCount} kenangan berhasil diunggah.`, type: 'success' });
        await loadMemories({ reset: true });
        renderPage();
        close();
      }
    });
  }

  function openAlbumsModal() {
    const { body } = createFormModal({ title: I18N.memories.albumsBtn });

    const renderAlbumModalContent = () => {
      body.textContent = '';

      const createForm = document.createElement('form');
      createForm.className = 'auth-form';
      createForm.style.marginBottom = 'var(--space-4)';

      const row = document.createElement('div');
      row.style.display = 'flex';
      row.style.gap = 'var(--space-2)';

      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'input';
      nameInput.maxLength = 80;
      nameInput.required = true;
      nameInput.placeholder = 'Nama album baru...';
      nameInput.setAttribute('aria-label', 'Nama album baru');

      const addBtn = document.createElement('button');
      addBtn.type = 'submit';
      addBtn.className = 'btn btn-primary';
      addBtn.textContent = 'Buat';

      row.append(nameInput, addBtn);
      createForm.appendChild(row);

      createForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const name = nameInput.value.trim();
        if (!name) return;

        setButtonLoading(addBtn, true);
        const { error } = await supabase.from('albums').insert({
          couple_space_id: coupleSpace.id,
          name,
          created_by: currentUserId,
        });
        setButtonLoading(addBtn, false);

        if (error) {
          showToast({ message: I18N.auth.errors.generic, type: 'error' });
          return;
        }

        await loadAlbums();
        renderAlbumModalContent();
        renderPage();
      });

      const list = document.createElement('div');
      list.className = 'album-list';

      if (state.albums.length === 0) {
        const empty = document.createElement('p');
        empty.className = 'field-hint';
        empty.textContent = I18N.memories.noAlbumsYet;
        list.appendChild(empty);
      } else {
        for (const album of state.albums) {
          const item = document.createElement('div');
          item.className = 'album-row';

          const label = document.createElement('span');
          label.textContent = album.name;
          label.style.fontWeight = '500';
          label.style.color = 'var(--ink)';

          const actions = document.createElement('div');
          actions.style.display = 'flex';
          actions.style.gap = 'var(--space-1)';

          const renameBtn = document.createElement('button');
          renameBtn.type = 'button';
          renameBtn.className = 'btn btn-ghost btn--sm';
          renameBtn.textContent = 'Ubah nama';
          renameBtn.addEventListener('click', () => {
            item.textContent = '';
            const editForm = document.createElement('form');
            editForm.style.display = 'flex';
            editForm.style.gap = 'var(--space-2)';
            editForm.style.width = '100%';

            const editInput = document.createElement('input');
            editInput.type = 'text';
            editInput.className = 'input';
            editInput.value = album.name;
            editInput.maxLength = 80;

            const saveBtn = document.createElement('button');
            saveBtn.type = 'submit';
            saveBtn.className = 'btn btn-primary btn--sm';
            saveBtn.textContent = 'Simpan';

            editForm.addEventListener('submit', async (ev) => {
              ev.preventDefault();
              const nextName = editInput.value.trim();
              if (!nextName) return;
              await supabase
                .from('albums')
                .update({ name: nextName })
                .eq('id', album.id);
              await loadAlbums();
              renderAlbumModalContent();
              renderPage();
            });

            editForm.append(editInput, saveBtn);
            item.appendChild(editForm);
            editInput.focus();
          });

          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'btn btn-ghost btn--sm';
          delBtn.textContent = 'Hapus';
          delBtn.addEventListener('click', () => {
            openModal({
              title: I18N.memories.albumDeleteTitle,
              message: I18N.memories.albumDeleteBody,
              confirmLabel: I18N.memories.deleteConfirm,
              onConfirm: async () => {
                await supabase.from('albums').delete().eq('id', album.id);
                if (state.albumId === album.id) state.albumId = '';
                await loadAlbums();
                await loadMemories({ reset: true });
                renderAlbumModalContent();
                renderPage();
              },
            });
          });

          actions.append(renameBtn, delBtn);
          item.append(label, actions);
          list.appendChild(item);
        }
      }

      body.append(createForm, list);
    };

    renderAlbumModalContent();
  }

  function openLightbox(visibleItems, startIndex, returnFocusEl) {
    let activeIndex = startIndex;
    let touchStartX = 0;
    let touchStartY = 0;

    const backdrop = document.createElement('div');
    backdrop.className = 'lightbox-backdrop';

    const dialog = document.createElement('div');
    dialog.className = 'lightbox';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-label', 'Pratinjau kenangan');

    const stage = document.createElement('div');
    stage.className = 'lightbox__stage';

    const mediaContainer = document.createElement('div');
    mediaContainer.style.display = 'contents';

    const prevBtn = document.createElement('button');
    prevBtn.type = 'button';
    prevBtn.className = 'lightbox__nav-btn lightbox__nav-btn--prev';
    prevBtn.setAttribute('aria-label', 'Sebelumnya');
    prevBtn.appendChild(createSvgIcon('chevronLeft', 20));

    const nextBtn = document.createElement('button');
    nextBtn.type = 'button';
    nextBtn.className = 'lightbox__nav-btn lightbox__nav-btn--next';
    nextBtn.setAttribute('aria-label', 'Berikutnya');
    nextBtn.appendChild(createSvgIcon('chevronRight', 20));

    stage.append(mediaContainer, prevBtn, nextBtn);

    const sidebar = document.createElement('div');
    sidebar.className = 'lightbox__sidebar';

    dialog.append(stage, sidebar);
    backdrop.appendChild(dialog);

    const closeLightbox = () => {
      activeLightboxRefresh = null;
      document.removeEventListener('keydown', onKeyDown);
      backdrop.remove();
      if (returnFocusEl instanceof HTMLElement) {
        returnFocusEl.focus();
      }
    };

    const navigate = (delta) => {
      if (visibleItems.length <= 1) return;
      activeIndex = (activeIndex + delta + visibleItems.length) % visibleItems.length;
      renderItem();
    };

    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        closeLightbox();
      } else if (event.key === 'ArrowLeft') {
        navigate(-1);
      } else if (event.key === 'ArrowRight') {
        navigate(1);
      } else {
        trapFocus(dialog, event);
      }
    };

    prevBtn.addEventListener('click', () => navigate(-1));
    nextBtn.addEventListener('click', () => navigate(1));

    stage.addEventListener(
      'touchstart',
      (event) => {
        if (event.touches.length === 1) {
          touchStartX = event.touches[0].clientX;
          touchStartY = event.touches[0].clientY;
        }
      },
      { passive: true }
    );

    stage.addEventListener('touchend', (event) => {
      if (event.changedTouches.length !== 1) return;
      const dx = event.changedTouches[0].clientX - touchStartX;
      const dy = event.changedTouches[0].clientY - touchStartY;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy)) {
        navigate(dx > 0 ? -1 : 1);
      }
    });

    backdrop.addEventListener('click', (event) => {
      if (event.target === backdrop) closeLightbox();
    });

    async function renderComments(memory, container) {
      container.textContent = '';

      const heading = document.createElement('h3');
      heading.textContent = 'Komentar';
      heading.style.fontSize = 'var(--text-sm)';
      container.appendChild(heading);

      const list = document.createElement('div');
      list.className = 'comments-list';
      container.appendChild(list);

      const loadAndPaintComments = async () => {
        list.textContent = '';
        const { data } = await supabase
          .from('memory_comments')
          .select('id, author_id, body, created_at')
          .eq('memory_id', memory.id)
          .order('created_at', { ascending: true });

        const rows = data || [];
        if (rows.length === 0) {
          const empty = document.createElement('p');
          empty.className = 'field-hint';
          empty.textContent = I18N.memories.commentEmpty;
          list.appendChild(empty);
          return;
        }

        for (const comment of rows) {
          const item = document.createElement('div');
          item.className = 'comment-item';

          const head = document.createElement('div');
          head.className = 'comment-item__head';

          const author = document.createElement('span');
          author.className = 'comment-item__author';
          author.textContent = state.profilesById.get(comment.author_id) || 'Pasangan';

          const right = document.createElement('div');
          right.style.display = 'flex';
          right.style.alignItems = 'center';
          right.style.gap = 'var(--space-2)';

          const dateSpan = document.createElement('span');
          dateSpan.textContent = formatDate(comment.created_at, 'short', timeZone);
          right.appendChild(dateSpan);

          if (comment.author_id === currentUserId) {
            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'btn btn-ghost btn--sm';
            delBtn.textContent = 'Hapus';
            delBtn.addEventListener('click', async () => {
              await supabase.from('memory_comments').delete().eq('id', comment.id);
              await loadAndPaintComments();
            });
            right.appendChild(delBtn);
          }

          head.append(author, right);

          const body = document.createElement('p');
          body.className = 'comment-item__body';
          body.textContent = comment.body;

          item.append(head, body);
          list.appendChild(item);
        }
      };

      activeLightboxRefresh = loadAndPaintComments;
      await loadAndPaintComments();

      const commentForm = document.createElement('form');
      commentForm.style.display = 'flex';
      commentForm.style.gap = 'var(--space-2)';

      const input = document.createElement('input');
      input.type = 'text';
      input.className = 'input';
      input.maxLength = 500;
      input.required = true;
      input.placeholder = I18N.memories.commentPlaceholder;
      input.setAttribute('aria-label', I18N.memories.commentPlaceholder);

      const sendBtn = document.createElement('button');
      sendBtn.type = 'submit';
      sendBtn.className = 'btn btn-secondary';
      sendBtn.textContent = I18N.memories.commentSend;

      commentForm.append(input, sendBtn);
      commentForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        const text = input.value.trim();
        if (!text) return;

        setButtonLoading(sendBtn, true);
        const { error } = await supabase.from('memory_comments').insert({
          memory_id: memory.id,
          couple_space_id: coupleSpace.id,
          author_id: currentUserId,
          body: text,
        });
        setButtonLoading(sendBtn, false);

        if (error) {
          showToast({ message: I18N.auth.errors.generic, type: 'error' });
          return;
        }

        input.value = '';
        await loadAndPaintComments();
      });

      container.appendChild(commentForm);
    }

    async function renderItem() {
      const memory = visibleItems[activeIndex];
      if (!memory) return;

      prevBtn.hidden = visibleItems.length <= 1;
      nextBtn.hidden = visibleItems.length <= 1;

      mediaContainer.textContent = '';
      const signedUrl = await getSignedMediaUrl(memory.storage_path);
      if (signedUrl) {
        if (memory.media_type === 'video') {
          const video = document.createElement('video');
          video.src = signedUrl;
          video.controls = true;
          video.playsInline = true;
          mediaContainer.appendChild(video);
        } else {
          const img = document.createElement('img');
          img.src = signedUrl;
          img.alt = memory.caption || 'Kenangan berdua';
          mediaContainer.appendChild(img);
        }
      }

      sidebar.textContent = '';

      const top = document.createElement('div');
      top.className = 'lightbox__top';

      const actions = document.createElement('div');
      actions.className = 'lightbox__actions';

      const favBtn = document.createElement('button');
      favBtn.type = 'button';
      favBtn.className = 'btn btn-ghost btn--sm';
      favBtn.setAttribute('aria-pressed', String(Boolean(memory.is_favorite)));
      favBtn.appendChild(createSvgIcon('heart', 16));
      const favText = document.createElement('span');
      favText.textContent = memory.is_favorite ? 'Favorit' : 'Suka';
      favBtn.appendChild(favText);
      favBtn.addEventListener('click', async () => {
        const nextFav = !memory.is_favorite;
        const { error } = await supabase
          .from('memories')
          .update({ is_favorite: nextFav })
          .eq('id', memory.id);
        if (!error) {
          memory.is_favorite = nextFav;
          renderItem();
          renderPage();
        }
      });

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-ghost btn--sm';
      editBtn.appendChild(createSvgIcon('edit', 16));
      const editTxt = document.createElement('span');
      editTxt.textContent = 'Ubah';
      editBtn.appendChild(editTxt);

      actions.append(favBtn, editBtn);

      if (memory.uploaded_by === currentUserId) {
        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-ghost btn--sm';
        delBtn.appendChild(createSvgIcon('trash', 16));
        const delTxt = document.createElement('span');
        delTxt.textContent = 'Hapus';
        delBtn.appendChild(delTxt);

        delBtn.addEventListener('click', () => {
          openModal({
            title: I18N.memories.deleteTitle,
            message: I18N.memories.deleteBody,
            confirmLabel: I18N.memories.deleteConfirm,
            onConfirm: async () => {
              await deleteMemoryFile(memory.storage_path);
              const { error } = await supabase.from('memories').delete().eq('id', memory.id);
              if (error) {
                showToast({ message: I18N.auth.errors.generic, type: 'error' });
                return;
              }
              state.memories = state.memories.filter((m) => m.id !== memory.id);
              visibleItems.splice(activeIndex, 1);
              showToast({ message: I18N.memories.deletedToast, type: 'info' });
              closeLightbox();
              renderPage();
            },
          });
        });

        actions.appendChild(delBtn);
      }

      const closeBtn = document.createElement('button');
      closeBtn.type = 'button';
      closeBtn.className = 'btn-icon';
      closeBtn.setAttribute('aria-label', I18N.shell.closeModal);
      closeBtn.appendChild(createSvgIcon('close', 18));
      closeBtn.addEventListener('click', closeLightbox);

      top.append(actions, closeBtn);

      const detailsBox = document.createElement('div');
      detailsBox.style.display = 'flex';
      detailsBox.style.flexDirection = 'column';
      detailsBox.style.gap = 'var(--space-2)';

      const renderDetailsReadOnly = () => {
        detailsBox.textContent = '';

        const caption = document.createElement('p');
        caption.className = 'lightbox__caption';
        caption.textContent = memory.caption || 'Tanpa keterangan';

        const metaParts = [];
        if (memory.taken_on) metaParts.push(formatDate(memory.taken_on, 'long', timeZone));
        if (memory.location) metaParts.push(memory.location);
        const albumObj = state.albums.find((a) => a.id === memory.album_id);
        if (albumObj) metaParts.push(`Album: ${albumObj.name}`);
        metaParts.push(`Oleh ${state.profilesById.get(memory.uploaded_by) || 'Pasangan'}`);

        const meta = document.createElement('p');
        meta.className = 'lightbox__meta';
        meta.textContent = metaParts.join(' · ');

        detailsBox.append(caption, meta);
      };

      editBtn.addEventListener('click', () => {
        detailsBox.textContent = '';
        const editForm = document.createElement('form');
        editForm.className = 'auth-form';

        const capInput = document.createElement('textarea');
        capInput.className = 'textarea';
        capInput.style.minHeight = '76px';
        capInput.maxLength = 1000;
        capInput.value = memory.caption || '';
        capInput.placeholder = 'Keterangan...';

        const dtInput = document.createElement('input');
        dtInput.type = 'date';
        dtInput.className = 'input';
        dtInput.value = memory.taken_on || '';

        const lcInput = document.createElement('input');
        lcInput.type = 'text';
        lcInput.className = 'input';
        lcInput.maxLength = 160;
        lcInput.value = memory.location || '';
        lcInput.placeholder = 'Lokasi...';

        const alSelect = document.createElement('select');
        alSelect.className = 'select';
        const emptyOpt = document.createElement('option');
        emptyOpt.value = '';
        emptyOpt.textContent = I18N.memories.noAlbum;
        alSelect.appendChild(emptyOpt);
        for (const a of state.albums) {
          const opt = document.createElement('option');
          opt.value = a.id;
          opt.textContent = a.name;
          if (a.id === memory.album_id) opt.selected = true;
          alSelect.appendChild(opt);
        }

        const btnRow = document.createElement('div');
        btnRow.style.display = 'flex';
        btnRow.style.gap = 'var(--space-2)';

        const saveBtn = document.createElement('button');
        saveBtn.type = 'submit';
        saveBtn.className = 'btn btn-primary btn--sm';
        saveBtn.textContent = 'Simpan';

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'btn btn-ghost btn--sm';
        cancelBtn.textContent = 'Batal';
        cancelBtn.addEventListener('click', renderDetailsReadOnly);

        btnRow.append(saveBtn, cancelBtn);
        editForm.append(capInput, dtInput, lcInput, alSelect, btnRow);

        editForm.addEventListener('submit', async (event) => {
          event.preventDefault();
          const patch = {
            caption: capInput.value.trim(),
            taken_on: dtInput.value || null,
            location: lcInput.value.trim(),
            album_id: alSelect.value || null,
          };
          const { error } = await supabase.from('memories').update(patch).eq('id', memory.id);
          if (error) {
            showToast({ message: I18N.auth.errors.generic, type: 'error' });
            return;
          }
          Object.assign(memory, patch);
          showToast({ message: I18N.memories.savedToast, type: 'success' });
          renderDetailsReadOnly();
          renderPage();
        });

        detailsBox.appendChild(editForm);
        capInput.focus();
      });

      renderDetailsReadOnly();

      const commentsWrap = document.createElement('div');
      commentsWrap.className = 'comments-section';
      sidebar.append(top, detailsBox, commentsWrap);

      await renderComments(memory, commentsWrap);
      closeBtn.focus();
    }

    document.addEventListener('keydown', onKeyDown);
    document.body.appendChild(backdrop);
    renderItem();
  }

  function renderPage() {
    root.textContent = '';

    // Header
    const header = document.createElement('div');
    header.className = 'memories-header';

    const titleWrap = document.createElement('div');
    const h1 = document.createElement('h1');
    h1.className = 'page-header__title';
    h1.textContent = I18N.pages.memories.title;
    const sub = document.createElement('p');
    sub.className = 'page-header__subtitle';
    sub.textContent = I18N.pages.memories.subtitle;
    titleWrap.append(h1, sub);

    const headerActions = document.createElement('div');
    headerActions.className = 'memories-header__actions';

    const albumsBtn = document.createElement('button');
    albumsBtn.type = 'button';
    albumsBtn.className = 'btn btn-secondary';
    albumsBtn.textContent = I18N.memories.albumsBtn;
    albumsBtn.addEventListener('click', openAlbumsModal);

    const uploadBtn = document.createElement('button');
    uploadBtn.type = 'button';
    uploadBtn.className = 'btn btn-primary';
    uploadBtn.appendChild(createSvgIcon('upload', 16));
    const uploadLabel = document.createElement('span');
    uploadLabel.textContent = I18N.memories.uploadBtn;
    uploadBtn.appendChild(uploadLabel);
    uploadBtn.addEventListener('click', openUploadModal);

    headerActions.append(albumsBtn, uploadBtn);
    header.append(titleWrap, headerActions);
    root.appendChild(header);

    // Filter Toolbar
    const toolbar = document.createElement('section');
    toolbar.className = 'card memories-toolbar';
    toolbar.setAttribute('aria-label', 'Filter kenangan');

    const filters = document.createElement('div');
    filters.className = 'memories-filters';

    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.className = 'input';
    searchInput.value = state.search;
    searchInput.placeholder = I18N.memories.searchPlaceholder;
    searchInput.setAttribute('aria-label', I18N.memories.searchPlaceholder);

    const monthSelect = document.createElement('select');
    monthSelect.className = 'select';
    monthSelect.setAttribute('aria-label', 'Filter bulan');
    const allM = document.createElement('option');
    allM.value = '';
    allM.textContent = I18N.memories.allMonths;
    monthSelect.appendChild(allM);
    MONTH_NAMES.forEach((mName, idx) => {
      const opt = document.createElement('option');
      opt.value = String(idx + 1);
      opt.textContent = mName;
      if (state.month === opt.value) opt.selected = true;
      monthSelect.appendChild(opt);
    });

    const yearSelect = document.createElement('select');
    yearSelect.className = 'select';
    yearSelect.setAttribute('aria-label', 'Filter tahun');
    const allY = document.createElement('option');
    allY.value = '';
    allY.textContent = I18N.memories.allYears;
    yearSelect.appendChild(allY);
    const years = Array.from(
      new Set(state.memories.map((m) => getMemoryYearMonth(m).year).filter(Boolean))
    ).sort((a, b) => Number(b) - Number(a));
    for (const yr of years) {
      const opt = document.createElement('option');
      opt.value = yr;
      opt.textContent = yr;
      if (state.year === yr) opt.selected = true;
      yearSelect.appendChild(opt);
    }

    const albumSelect = document.createElement('select');
    albumSelect.className = 'select';
    albumSelect.setAttribute('aria-label', 'Filter album');
    const allAlb = document.createElement('option');
    allAlb.value = '';
    allAlb.textContent = I18N.memories.allAlbums;
    const noAlb = document.createElement('option');
    noAlb.value = '__none__';
    noAlb.textContent = I18N.memories.noAlbum;
    if (state.albumId === '__none__') noAlb.selected = true;
    albumSelect.append(allAlb, noAlb);
    for (const alb of state.albums) {
      const opt = document.createElement('option');
      opt.value = alb.id;
      opt.textContent = alb.name;
      if (state.albumId === alb.id) opt.selected = true;
      albumSelect.appendChild(opt);
    }

    filters.append(searchInput, monthSelect, yearSelect, albumSelect);

    const subbar = document.createElement('div');
    subbar.className = 'memories-subbar';

    const favFilterBtn = document.createElement('button');
    favFilterBtn.type = 'button';
    favFilterBtn.className = 'btn btn-secondary btn--sm fav-filter-btn';
    favFilterBtn.setAttribute('aria-pressed', String(state.favoritesOnly));
    favFilterBtn.appendChild(createSvgIcon('heart', 14));
    const favLabel = document.createElement('span');
    favLabel.textContent = I18N.memories.favoritesOnly;
    favFilterBtn.appendChild(favLabel);

    const layoutToggle = document.createElement('div');
    layoutToggle.className = 'layout-toggle';
    layoutToggle.setAttribute('role', 'group');
    layoutToggle.setAttribute('aria-label', 'Pilih tata letak galeri');

    const gridBtn = document.createElement('button');
    gridBtn.type = 'button';
    gridBtn.className = 'layout-toggle__btn';
    gridBtn.setAttribute('aria-pressed', String(state.layout === 'grid'));
    gridBtn.appendChild(createSvgIcon('grid', 14));
    const gridTxt = document.createElement('span');
    gridTxt.textContent = I18N.memories.layoutGrid;
    gridBtn.appendChild(gridTxt);

    const polaroidBtn = document.createElement('button');
    polaroidBtn.type = 'button';
    polaroidBtn.className = 'layout-toggle__btn';
    polaroidBtn.setAttribute('aria-pressed', String(state.layout === 'polaroid'));
    polaroidBtn.appendChild(createSvgIcon('polaroid', 14));
    const polTxt = document.createElement('span');
    polTxt.textContent = I18N.memories.layoutPolaroid;
    polaroidBtn.appendChild(polTxt);

    layoutToggle.append(gridBtn, polaroidBtn);
    subbar.append(favFilterBtn, layoutToggle);
    toolbar.append(filters, subbar);
    root.appendChild(toolbar);

    const galleryContainer = document.createElement('div');
    root.appendChild(galleryContainer);

    const paintGallery = () => {
      galleryContainer.textContent = '';
      const visible = getFilteredMemories();

      if (state.memories.length === 0) {
        galleryContainer.appendChild(
          createEmptyState({
            icon: 'memories',
            title: I18N.memories.emptyTitle,
            message: I18N.memories.emptyMessage,
            actionLabel: I18N.memories.uploadBtn,
            onAction: openUploadModal,
          })
        );
        return;
      }

      if (visible.length === 0) {
        galleryContainer.appendChild(
          createEmptyState({
            icon: 'memories',
            title: I18N.memories.emptyFilteredTitle,
            message: I18N.memories.emptyFilteredMessage,
            actionLabel: I18N.memories.clearFilters,
            onAction: () => {
              state.search = '';
              state.month = '';
              state.year = '';
              state.albumId = '';
              state.favoritesOnly = false;
              renderPage();
            },
          })
        );
        return;
      }

      const grid = document.createElement('div');
      grid.className = `memories-grid${state.layout === 'polaroid' ? ' is-polaroid' : ''}`;

      visible.forEach((memory, index) => {
        const card = document.createElement('article');
        card.className = 'memory-card';

        const trigger = document.createElement('button');
        trigger.type = 'button';
        trigger.className = 'memory-card__trigger';
        trigger.setAttribute('aria-label', memory.caption || 'Buka kenangan');

        const mediaBox = document.createElement('div');
        mediaBox.className = 'memory-card__media';

        if (memory.media_type === 'video') {
          const video = document.createElement('video');
          video.muted = true;
          video.playsInline = true;
          video.preload = 'metadata';
          mediaBox.appendChild(video);

          const badge = document.createElement('span');
          badge.className = 'memory-card__video-badge';
          badge.setAttribute('aria-hidden', 'true');
          badge.appendChild(createSvgIcon('play', 14));
          mediaBox.appendChild(badge);

          getSignedMediaUrl(memory.storage_path).then((url) => {
            if (url) video.src = url;
          });
        } else {
          const img = document.createElement('img');
          img.loading = 'lazy';
          img.decoding = 'async';
          img.alt = memory.caption || 'Foto kenangan berdua';
          mediaBox.appendChild(img);

          getSignedMediaUrl(memory.storage_path).then((url) => {
            if (url) img.src = url;
          });
        }

        const body = document.createElement('div');
        body.className = 'memory-card__body';

        if (memory.caption) {
          const cap = document.createElement('p');
          cap.className = 'memory-card__caption';
          cap.textContent = memory.caption;
          body.appendChild(cap);
        }

        const metaParts = [];
        if (memory.taken_on) metaParts.push(formatDate(memory.taken_on, 'short', timeZone));
        if (memory.location) metaParts.push(memory.location);
        if (metaParts.length > 0) {
          const meta = document.createElement('p');
          meta.className = 'memory-card__meta';
          meta.textContent = metaParts.join(' · ');
          body.appendChild(meta);
        }

        trigger.append(mediaBox, body);
        trigger.addEventListener('click', () => openLightbox(visible, index, trigger));

        const favBtn = document.createElement('button');
        favBtn.type = 'button';
        favBtn.className = 'memory-card__fav';
        favBtn.setAttribute('aria-label', memory.is_favorite ? 'Hapus dari favorit' : 'Tandai favorit');
        favBtn.setAttribute('aria-pressed', String(Boolean(memory.is_favorite)));
        favBtn.appendChild(createSvgIcon('heart', 16));
        favBtn.addEventListener('click', async (event) => {
          event.stopPropagation();
          const next = !memory.is_favorite;
          const { error } = await supabase
            .from('memories')
            .update({ is_favorite: next })
            .eq('id', memory.id);
          if (!error) {
            memory.is_favorite = next;
            favBtn.setAttribute('aria-pressed', String(next));
            if (state.favoritesOnly && !next) paintGallery();
          }
        });

        card.append(trigger, favBtn);
        grid.appendChild(card);
      });

      galleryContainer.appendChild(grid);

      if (state.hasMore) {
        const moreWrap = document.createElement('div');
        moreWrap.className = 'memories-load-more';
        const moreBtn = document.createElement('button');
        moreBtn.type = 'button';
        moreBtn.className = 'btn btn-secondary';
        moreBtn.textContent = I18N.memories.loadMore;
        moreBtn.addEventListener('click', async () => {
          setButtonLoading(moreBtn, true);
          await loadMemories({ reset: false });
          setButtonLoading(moreBtn, false);
          renderPage();
        });
        moreWrap.appendChild(moreBtn);
        galleryContainer.appendChild(moreWrap);
      }
    };

    searchInput.addEventListener('input', () => {
      state.search = searchInput.value;
      paintGallery();
    });
    monthSelect.addEventListener('change', () => {
      state.month = monthSelect.value;
      paintGallery();
    });
    yearSelect.addEventListener('change', () => {
      state.year = yearSelect.value;
      paintGallery();
    });
    albumSelect.addEventListener('change', () => {
      state.albumId = albumSelect.value;
      paintGallery();
    });
    favFilterBtn.addEventListener('click', () => {
      state.favoritesOnly = !state.favoritesOnly;
      favFilterBtn.setAttribute('aria-pressed', String(state.favoritesOnly));
      paintGallery();
    });
    gridBtn.addEventListener('click', () => {
      state.layout = 'grid';
      setStoredLayout('grid');
      gridBtn.setAttribute('aria-pressed', 'true');
      polaroidBtn.setAttribute('aria-pressed', 'false');
      paintGallery();
    });
    polaroidBtn.addEventListener('click', () => {
      state.layout = 'polaroid';
      setStoredLayout('polaroid');
      gridBtn.setAttribute('aria-pressed', 'false');
      polaroidBtn.setAttribute('aria-pressed', 'true');
      paintGallery();
    });

    paintGallery();
  }

  await Promise.all([loadProfiles(), loadAlbums(), loadMemories({ reset: true })]);
  renderPage();

  connectCoupleChannel({
    coupleSpaceId: coupleSpace.id,
    userId: currentUserId,
    pageId: 'memories',
    subscriptions: [
      {
        table: 'memories',
        event: '*',
        handler: (payload) => {
          if (payload.eventType === 'INSERT' && payload.new) {
            if (!state.memories.some((m) => m.id === payload.new.id)) {
              state.memories = [payload.new, ...state.memories];
              state.offset += 1;
              renderPage();
            }
          } else if (payload.eventType === 'UPDATE' && payload.new) {
            state.memories = state.memories.map((m) =>
              m.id === payload.new.id ? { ...m, ...payload.new } : m
            );
            renderPage();
          } else if (payload.eventType === 'DELETE' && payload.old) {
            state.memories = state.memories.filter((m) => m.id !== payload.old.id);
            renderPage();
          }
        },
      },
      {
        table: 'memory_comments',
        event: '*',
        handler: () => {
          if (typeof activeLightboxRefresh === 'function') {
            activeLightboxRefresh();
          }
        },
      },
    ],
    onReconnect: async () => {
      await Promise.all([loadAlbums(), loadMemories({ reset: true })]);
      renderPage();
    },
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initMemoriesPage);
} else {
  initMemoriesPage();
}
