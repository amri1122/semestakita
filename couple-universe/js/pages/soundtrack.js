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
  parseMusicEmbedUrl,
  stripExif,
  validateMedia,
} from '../utils.js';

const CATEGORY_KEYS = ['first_song', 'happy', 'special', 'relaxing'];

async function initSoundtrackPage() {
  const root = document.getElementById('soundtrack-root');
  if (!root) return;

  root.appendChild(createSkeleton('card', 3));

  const authState = await waitForAppContext();
  if (!authState) return;

  const { session, coupleSpace } = authState;
  const currentUserId = session.user.id;

  const state = {
    songs: [],
    activeSongId: null,
    activeEmbedSlot: null,
    activePlayBtn: null,
    activePlayBtnLabel: '',
  };

  function clearActiveEmbed() {
    if (state.activeEmbedSlot) {
      state.activeEmbedSlot.textContent = '';
      state.activeEmbedSlot.hidden = true;
    }
    if (state.activePlayBtn) {
      state.activePlayBtn.setAttribute('aria-pressed', 'false');
      state.activePlayBtn.textContent = state.activePlayBtnLabel;
    }
    state.activeSongId = null;
    state.activeEmbedSlot = null;
    state.activePlayBtn = null;
    state.activePlayBtnLabel = '';
  }

  async function loadSongs() {
    const { data, error } = await supabase
      .from('songs')
      .select('id, title, artist, cover_path, link_url, provider, note, category, created_by, created_at')
      .eq('couple_space_id', coupleSpace.id)
      .order('created_at', { ascending: false });

    if (error) {
      showToast({ message: I18N.auth.errors.generic, type: 'error' });
      return;
    }

    state.songs = data || [];
  }

  function openSongModal(existing = null) {
    const isEdit = Boolean(existing);
    const { body, close } = createFormModal({
      title: isEdit ? I18N.soundtrack.editSong : I18N.soundtrack.addSong,
    });

    const form = document.createElement('form');
    form.className = 'auth-form';
    form.noValidate = true;

    const titleField = document.createElement('div');
    titleField.className = 'field';
    const titleLabel = document.createElement('label');
    titleLabel.className = 'field-label';
    titleLabel.htmlFor = 'song-title';
    titleLabel.textContent = 'Judul lagu';
    const titleInput = document.createElement('input');
    titleInput.id = 'song-title';
    titleInput.type = 'text';
    titleInput.className = 'input';
    titleInput.maxLength = 140;
    titleInput.required = true;
    titleInput.value = existing?.title || '';
    const titleErr = document.createElement('p');
    titleErr.className = 'field-error';
    titleErr.hidden = true;
    titleField.append(titleLabel, titleInput, titleErr);

    const artistField = document.createElement('div');
    artistField.className = 'field';
    const artistLabel = document.createElement('label');
    artistLabel.className = 'field-label';
    artistLabel.htmlFor = 'song-artist';
    artistLabel.textContent = 'Artis / penyanyi';
    const artistInput = document.createElement('input');
    artistInput.id = 'song-artist';
    artistInput.type = 'text';
    artistInput.className = 'input';
    artistInput.maxLength = 140;
    artistInput.required = true;
    artistInput.value = existing?.artist || '';
    const artistErr = document.createElement('p');
    artistErr.className = 'field-error';
    artistErr.hidden = true;
    artistField.append(artistLabel, artistInput, artistErr);

    const row = document.createElement('div');
    row.style.display = 'grid';
    row.style.gridTemplateColumns = 'repeat(auto-fit, minmax(150px, 1fr))';
    row.style.gap = 'var(--space-3)';

    const catField = document.createElement('div');
    catField.className = 'field';
    const catLabel = document.createElement('label');
    catLabel.className = 'field-label';
    catLabel.htmlFor = 'song-cat';
    catLabel.textContent = 'Kategori';
    const catSelect = document.createElement('select');
    catSelect.id = 'song-cat';
    catSelect.className = 'select';
    for (const key of CATEGORY_KEYS) {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = I18N.soundtrack.categories[key];
      if ((existing?.category || 'special') === key) opt.selected = true;
      catSelect.appendChild(opt);
    }
    catField.append(catLabel, catSelect);

    const provField = document.createElement('div');
    provField.className = 'field';
    const provLabel = document.createElement('label');
    provLabel.className = 'field-label';
    provLabel.htmlFor = 'song-provider';
    provLabel.textContent = 'Platform';
    const provSelect = document.createElement('select');
    provSelect.id = 'song-provider';
    provSelect.className = 'select';
    [
      { value: 'spotify', label: 'Spotify' },
      { value: 'youtube', label: 'YouTube' },
    ].forEach((p) => {
      const opt = document.createElement('option');
      opt.value = p.value;
      opt.textContent = p.label;
      if ((existing?.provider || 'spotify') === p.value) opt.selected = true;
      provSelect.appendChild(opt);
    });
    provField.append(provLabel, provSelect);

    row.append(catField, provField);

    const linkField = document.createElement('div');
    linkField.className = 'field';
    const linkLabel = document.createElement('label');
    linkLabel.className = 'field-label';
    linkLabel.htmlFor = 'song-link';
    linkLabel.textContent = 'Tautan lagu';
    const linkInput = document.createElement('input');
    linkInput.id = 'song-link';
    linkInput.type = 'url';
    linkInput.className = 'input';
    linkInput.required = true;
    linkInput.value = existing?.link_url || '';
    linkInput.placeholder = 'https://open.spotify.com/track/... atau https://youtu.be/...';
    const linkErr = document.createElement('p');
    linkErr.className = 'field-error';
    linkErr.hidden = true;
    linkField.append(linkLabel, linkInput, linkErr);

    const coverField = document.createElement('div');
    coverField.className = 'field';
    const coverLabel = document.createElement('label');
    coverLabel.className = 'field-label';
    coverLabel.htmlFor = 'song-cover';
    coverLabel.textContent = isEdit ? 'Ganti foto sampul (opsional)' : 'Foto sampul (opsional)';
    const coverInput = document.createElement('input');
    coverInput.id = 'song-cover';
    coverInput.type = 'file';
    coverInput.className = 'input';
    coverInput.accept = 'image/jpeg,image/png,image/webp,image/heic';
    const coverErr = document.createElement('p');
    coverErr.className = 'field-error';
    coverErr.hidden = true;
    coverField.append(coverLabel, coverInput, coverErr);

    const noteField = document.createElement('div');
    noteField.className = 'field';
    const noteLabel = document.createElement('label');
    noteLabel.className = 'field-label';
    noteLabel.htmlFor = 'song-note';
    noteLabel.textContent = 'Catatan pribadi (opsional)';
    const noteInput = document.createElement('textarea');
    noteInput.id = 'song-note';
    noteInput.className = 'textarea';
    noteInput.style.minHeight = '76px';
    noteInput.maxLength = 500;
    noteInput.value = existing?.note || '';
    noteInput.placeholder = 'Kenapa lagu ini berarti buat kalian?';
    noteField.append(noteLabel, noteInput);

    const submitBtn = document.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.className = 'btn btn-primary';
    submitBtn.textContent = isEdit ? 'Simpan Perubahan' : 'Simpan Lagu';

    form.append(titleField, artistField, row, linkField, coverField, noteField, submitBtn);
    body.appendChild(form);
    titleInput.focus();

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      let hasErr = false;

      const title = titleInput.value.trim();
      const artist = artistInput.value.trim();
      const provider = provSelect.value;
      const linkCheck = parseMusicEmbedUrl(linkInput.value, provider);

      if (!title) {
        setFieldError(titleInput, titleErr, 'Judul lagu tidak boleh kosong.');
        hasErr = true;
      } else {
        setFieldError(titleInput, titleErr, '');
      }

      if (!artist) {
        setFieldError(artistInput, artistErr, 'Nama artis tidak boleh kosong.');
        hasErr = true;
      } else {
        setFieldError(artistInput, artistErr, '');
      }

      if (!linkCheck.valid) {
        setFieldError(linkInput, linkErr, linkCheck.error);
        hasErr = true;
      } else {
        setFieldError(linkInput, linkErr, '');
      }

      const rawCover = coverInput.files?.[0] || null;
      let cleanCover = null;
      let coverMime = '';
      if (rawCover) {
        const validation = await validateMedia(rawCover);
        if (!validation.valid || validation.mediaType !== 'image') {
          setFieldError(
            coverInput,
            coverErr,
            validation.error || 'Sampul harus berformat JPG, PNG, WebP, atau HEIC.'
          );
          hasErr = true;
        } else {
          setFieldError(coverInput, coverErr, '');
          const stripped = await stripExif(rawCover, validation.mimeType);
          cleanCover = stripped.file;
          coverMime = validation.mimeType;
        }
      }

      if (hasErr) return;

      setButtonLoading(submitBtn, true);

      let nextCoverPath = existing?.cover_path || null;
      let uploadedNewPath = null;
      if (cleanCover) {
        uploadedNewPath = buildMemoryStoragePath(coupleSpace.id, coverMime, 'music');
        const { error: upErr } = await uploadMemoryFile({
          storagePath: uploadedNewPath,
          file: cleanCover,
        });
        if (upErr) {
          setButtonLoading(submitBtn, false);
          showToast({ message: upErr.message, type: 'error' });
          return;
        }
        nextCoverPath = uploadedNewPath;
      }

      const payload = {
        title,
        artist,
        category: catSelect.value,
        provider,
        link_url: linkInput.value.trim(),
        cover_path: nextCoverPath,
        note: noteInput.value.trim(),
      };

      const res = isEdit
        ? await supabase.from('songs').update(payload).eq('id', existing.id)
        : await supabase.from('songs').insert({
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

      if (isEdit && uploadedNewPath && existing?.cover_path) {
        await deleteMemoryFile(existing.cover_path);
      }

      showToast({ message: I18N.soundtrack.savedToast, type: 'success' });
      clearActiveEmbed();
      await loadSongs();
      renderPage();
      close();
    });
  }

  function buildSongCard(song) {
    const catLabel = I18N.soundtrack.categories[song.category] || song.category;
    const card = document.createElement('article');
    card.className = 'card song-card';

    const top = document.createElement('div');
    top.className = 'song-card__top';

    const cover = document.createElement('div');
    cover.className = 'song-card__cover';
    if (song.cover_path) {
      const img = document.createElement('img');
      img.loading = 'lazy';
      img.decoding = 'async';
      img.alt = `Sampul ${song.title}`;
      cover.appendChild(img);
      getSignedMediaUrl(song.cover_path).then((url) => {
        if (url) img.src = url;
      });
    } else {
      cover.appendChild(createSvgIcon('soundtrack', 22));
    }

    const info = document.createElement('div');
    info.className = 'song-card__info';

    const title = document.createElement('h3');
    title.className = 'song-card__title';
    title.textContent = song.title;

    const artist = document.createElement('p');
    artist.className = 'song-card__artist';
    artist.textContent = `${song.artist} · ${song.provider === 'spotify' ? 'Spotify' : 'YouTube'}`;

    info.append(title, artist);
    top.append(cover, info);
    card.appendChild(top);

    if (song.note) {
      const note = document.createElement('p');
      note.className = 'song-card__note';
      note.textContent = song.note;
      card.appendChild(note);
    }

    const embedSlot = document.createElement('div');
    embedSlot.className = `song-embed-slot song-embed-slot--${song.provider}`;
    embedSlot.hidden = true;

    const actions = document.createElement('div');
    actions.className = 'song-card__actions';

    const playLabel = `${I18N.soundtrack.playBtn} ${catLabel}: ${song.title}`;
    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'btn btn-secondary btn--sm';
    playBtn.setAttribute('aria-pressed', 'false');
    playBtn.setAttribute('aria-label', playLabel);
    playBtn.textContent = `${I18N.soundtrack.playBtn} ${song.title}`;

    playBtn.addEventListener('click', () => {
      if (state.activeSongId === song.id) {
        clearActiveEmbed();
        return;
      }

      const parsed = parseMusicEmbedUrl(song.link_url, song.provider);
      if (!parsed.valid || !parsed.embedUrl) {
        showToast({ message: parsed.error || I18N.auth.errors.generic, type: 'error' });
        return;
      }

      clearActiveEmbed();

      const iframe = document.createElement('iframe');
      iframe.src = parsed.embedUrl;
      iframe.title = `${song.title} — ${song.artist}`;
      iframe.loading = 'lazy';
      iframe.allow =
        song.provider === 'spotify'
          ? 'encrypted-media'
          : 'encrypted-media; picture-in-picture';
      if (song.provider === 'youtube') {
        iframe.setAttribute('allowfullscreen', '');
      }

      embedSlot.appendChild(iframe);
      embedSlot.hidden = false;

      state.activeSongId = song.id;
      state.activeEmbedSlot = embedSlot;
      state.activePlayBtn = playBtn;
      state.activePlayBtnLabel = `${I18N.soundtrack.playBtn} ${song.title}`;

      playBtn.setAttribute('aria-pressed', 'true');
      playBtn.textContent = I18N.soundtrack.stopBtn;
    });

    const rightBtns = document.createElement('div');
    rightBtns.style.display = 'flex';
    rightBtns.style.gap = '4px';

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'btn btn-ghost btn--sm';
    editBtn.setAttribute('aria-label', `Ubah ${song.title}`);
    editBtn.appendChild(createSvgIcon('edit', 14));
    editBtn.addEventListener('click', () => openSongModal(song));

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-ghost btn--sm';
    delBtn.setAttribute('aria-label', `Hapus ${song.title}`);
    delBtn.appendChild(createSvgIcon('trash', 14));
    delBtn.addEventListener('click', () => {
      openModal({
        title: I18N.soundtrack.deleteTitle,
        message: I18N.soundtrack.deleteBody,
        confirmLabel: 'Ya, Hapus',
        onConfirm: async () => {
          if (state.activeSongId === song.id) clearActiveEmbed();
          if (song.cover_path) await deleteMemoryFile(song.cover_path);
          const { error } = await supabase.from('songs').delete().eq('id', song.id);
          if (error) {
            showToast({ message: I18N.auth.errors.generic, type: 'error' });
            return;
          }
          showToast({ message: I18N.soundtrack.deletedToast, type: 'info' });
          await loadSongs();
          renderPage();
        },
      });
    });

    rightBtns.append(editBtn, delBtn);
    actions.append(playBtn, rightBtns);
    card.append(actions, embedSlot);
    return card;
  }

  function renderPage() {
    root.textContent = '';

    const header = document.createElement('div');
    header.className = 'soundtrack-header';

    const titleWrap = document.createElement('div');
    const h1 = document.createElement('h1');
    h1.className = 'page-header__title';
    h1.textContent = I18N.pages.soundtrack.title;
    const sub = document.createElement('p');
    sub.className = 'page-header__subtitle';
    sub.textContent = I18N.pages.soundtrack.subtitle;
    titleWrap.append(h1, sub);

    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'btn btn-primary';
    addBtn.appendChild(createSvgIcon('plus', 16));
    const addTxt = document.createElement('span');
    addTxt.textContent = I18N.soundtrack.addSong;
    addBtn.appendChild(addTxt);
    addBtn.addEventListener('click', () => openSongModal());

    header.append(titleWrap, addBtn);
    root.appendChild(header);

    if (state.songs.length === 0) {
      root.appendChild(
        createEmptyState({
          icon: 'soundtrack',
          title: I18N.soundtrack.emptyTitle,
          message: I18N.soundtrack.emptyBody,
          actionLabel: I18N.soundtrack.addSong,
          onAction: () => openSongModal(),
        })
      );
      return;
    }

    for (const key of CATEGORY_KEYS) {
      const groupSongs = state.songs.filter((s) => s.category === key);
      if (groupSongs.length === 0) continue;

      const sec = document.createElement('section');
      sec.className = 'song-group';

      const heading = document.createElement('h2');
      heading.className = 'song-group__title';
      heading.textContent = I18N.soundtrack.categories[key];

      const grid = document.createElement('div');
      grid.className = 'songs-grid';
      for (const song of groupSongs) {
        grid.appendChild(buildSongCard(song));
      }

      sec.append(heading, grid);
      root.appendChild(sec);
    }
  }

  await loadSongs();
  renderPage();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initSoundtrackPage);
} else {
  initSoundtrackPage();
}
