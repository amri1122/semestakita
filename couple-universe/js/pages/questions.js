import { I18N } from '../i18n.js';
import { waitForAppContext } from '../layout.js';
import { connectCoupleChannel } from '../realtime.js';
import { supabase } from '../supabase.js';
import {
  createEmptyState,
  createFormModal,
  createSkeleton,
  createSvgIcon,
  setButtonLoading,
  setFieldError,
  showToast,
} from '../ui.js';
import { formatDate, toDateOnlyString } from '../utils.js';

const CATEGORY_KEYS = ['memories', 'dreams', 'preferences', 'appreciation', 'fun', 'reflection'];

async function initQuestionsPage() {
  const root = document.getElementById('questions-root');
  if (!root) return;

  root.appendChild(createSkeleton('card', 3));

  const authState = await waitForAppContext();
  if (!authState) return;

  const { session, coupleSpace } = authState;
  const currentUserId = session.user.id;
  const timeZone = coupleSpace.timezone || 'Asia/Jakarta';
  const todayStr = toDateOnlyString(new Date(), timeZone);

  const state = {
    profilesById: new Map(),
    dailyQuestions: [],
    answersByDailyId: new Map(),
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

  async function loadQuestionsData() {
    await supabase.rpc('get_or_assign_daily_question', { p_date: todayStr });

    const { data: rows, error } = await supabase
      .from('daily_questions')
      .select('id, question_date, question_bank(id, category, body, couple_space_id)')
      .eq('couple_space_id', coupleSpace.id)
      .order('question_date', { ascending: false })
      .limit(30);

    if (error) {
      showToast({ message: I18N.auth.errors.generic, type: 'error' });
      return;
    }

    state.dailyQuestions = rows || [];
    state.answersByDailyId.clear();

    const dqIds = state.dailyQuestions.map((r) => r.id);
    if (dqIds.length > 0) {
      // RLS returns only own answers until caller has answered each daily_question_id
      const { data: ansRows } = await supabase
        .from('question_answers')
        .select('id, daily_question_id, author_id, body, created_at')
        .in('daily_question_id', dqIds);

      for (const ans of ansRows || []) {
        const list = state.answersByDailyId.get(ans.daily_question_id) || [];
        list.push(ans);
        state.answersByDailyId.set(ans.daily_question_id, list);
      }
    }
  }

  function openCustomQuestionModal() {
    const { body, close } = createFormModal({ title: I18N.questions.addCustom });

    const form = document.createElement('form');
    form.className = 'auth-form';
    form.noValidate = true;

    const catField = document.createElement('div');
    catField.className = 'field';
    const catLabel = document.createElement('label');
    catLabel.className = 'field-label';
    catLabel.htmlFor = 'custom-q-cat';
    catLabel.textContent = 'Kategori';
    const catSelect = document.createElement('select');
    catSelect.id = 'custom-q-cat';
    catSelect.className = 'select';
    for (const key of CATEGORY_KEYS) {
      const opt = document.createElement('option');
      opt.value = key;
      opt.textContent = I18N.questions.categories[key];
      catSelect.appendChild(opt);
    }
    catField.append(catLabel, catSelect);

    const bodyField = document.createElement('div');
    bodyField.className = 'field';
    const bodyLabel = document.createElement('label');
    bodyLabel.className = 'field-label';
    bodyLabel.htmlFor = 'custom-q-body';
    bodyLabel.textContent = 'Pertanyaan';
    const bodyInput = document.createElement('textarea');
    bodyInput.id = 'custom-q-body';
    bodyInput.className = 'textarea';
    bodyInput.maxLength = 500;
    bodyInput.required = true;
    bodyInput.placeholder = 'Tulis pertanyaan hangat untuk berdua...';
    const bodyErr = document.createElement('p');
    bodyErr.className = 'field-error';
    bodyErr.hidden = true;
    bodyField.append(bodyLabel, bodyInput, bodyErr);

    const submitBtn = document.createElement('button');
    submitBtn.type = 'submit';
    submitBtn.className = 'btn btn-primary';
    submitBtn.textContent = 'Simpan Pertanyaan';

    form.append(catField, bodyField, submitBtn);
    body.appendChild(form);
    bodyInput.focus();

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      const text = bodyInput.value.trim();
      if (!text) {
        setFieldError(bodyInput, bodyErr, 'Pertanyaan tidak boleh kosong.');
        return;
      }
      setFieldError(bodyInput, bodyErr, '');

      setButtonLoading(submitBtn, true);
      const { error } = await supabase.from('question_bank').insert({
        couple_space_id: coupleSpace.id,
        category: catSelect.value,
        body: text,
        created_by: currentUserId,
      });
      setButtonLoading(submitBtn, false);

      if (error) {
        showToast({ message: I18N.auth.errors.generic, type: 'error' });
        return;
      }

      showToast({ message: I18N.questions.savedCustomToast, type: 'success' });
      await loadQuestionsData();
      renderPage();
      close();
    });
  }

  function buildAnswersPair(dqId) {
    const answers = state.answersByDailyId.get(dqId) || [];
    const myAnswer = answers.find((a) => a.author_id === currentUserId);
    const partnerAnswer = answers.find((a) => a.author_id !== currentUserId);

    const pair = document.createElement('div');
    pair.className = 'answers-pair';

    const myBox = document.createElement('div');
    myBox.className = 'answer-box';
    const myAuthor = document.createElement('p');
    myAuthor.className = 'answer-box__author';
    myAuthor.textContent = state.profilesById.get(currentUserId) || 'Kamu';
    const myBody = document.createElement('p');
    myBody.className = 'answer-box__body';
    myBody.textContent = myAnswer ? myAnswer.body : 'Kamu belum menjawab pertanyaan ini.';
    myBox.append(myAuthor, myBody);
    pair.appendChild(myBox);

    if (myAnswer && partnerAnswer) {
      const pBox = document.createElement('div');
      pBox.className = 'answer-box';
      const pAuthor = document.createElement('p');
      pAuthor.className = 'answer-box__author';
      pAuthor.textContent = state.profilesById.get(partnerAnswer.author_id) || 'Pasangan';
      const pBody = document.createElement('p');
      pBody.className = 'answer-box__body';
      pBody.textContent = partnerAnswer.body;
      pBox.append(pAuthor, pBody);
      pair.appendChild(pBox);
    } else {
      const waitBox = document.createElement('div');
      waitBox.className = 'answer-box answer-box--waiting';
      const waitTxt = document.createElement('p');
      waitTxt.className = 'field-hint';
      waitTxt.textContent = I18N.questions.waitingPartner;
      waitBox.appendChild(waitTxt);
      pair.appendChild(waitBox);
    }

    return { pair, myAnswer };
  }

  function renderPage() {
    root.textContent = '';

    const header = document.createElement('div');
    header.className = 'questions-header';

    const titleWrap = document.createElement('div');
    const h1 = document.createElement('h1');
    h1.className = 'page-header__title';
    h1.textContent = I18N.pages.questions.title;
    const sub = document.createElement('p');
    sub.className = 'page-header__subtitle';
    sub.textContent = I18N.pages.questions.subtitle;
    titleWrap.append(h1, sub);

    const addCustomBtn = document.createElement('button');
    addCustomBtn.type = 'button';
    addCustomBtn.className = 'btn btn-secondary';
    addCustomBtn.appendChild(createSvgIcon('plus', 16));
    const addTxt = document.createElement('span');
    addTxt.textContent = I18N.questions.addCustom;
    addCustomBtn.appendChild(addTxt);
    addCustomBtn.addEventListener('click', openCustomQuestionModal);

    header.append(titleWrap, addCustomBtn);
    root.appendChild(header);

    const todayRow = state.dailyQuestions.find((q) => q.question_date === todayStr);

    if (!todayRow) {
      root.appendChild(
        createEmptyState({
          icon: 'questions',
          title: I18N.questions.noBankTitle,
          message: I18N.questions.noBankBody,
          actionLabel: I18N.questions.addCustom,
          onAction: openCustomQuestionModal,
        })
      );
      return;
    }

    // Today's Question Card
    const todayCard = document.createElement('section');
    todayCard.className = 'card today-question-card';
    todayCard.setAttribute('aria-labelledby', 'today-q-heading');

    const topMeta = document.createElement('div');
    topMeta.style.display = 'flex';
    topMeta.style.flexWrap = 'wrap';
    topMeta.style.alignItems = 'center';
    topMeta.style.justifyContent = 'space-between';
    topMeta.style.gap = 'var(--space-2)';

    const todayTag = document.createElement('span');
    todayTag.className = 'field-hint';
    todayTag.textContent = `${I18N.questions.todayLabel} · ${formatDate(todayStr, 'long', timeZone)}`;

    const catTag = document.createElement('span');
    catTag.className = 'diary-badge';
    const catKey = todayRow.question_bank?.category || 'reflection';
    catTag.textContent = I18N.questions.categories[catKey] || catKey;

    topMeta.append(todayTag, catTag);

    const prompt = document.createElement('h2');
    prompt.id = 'today-q-heading';
    prompt.className = 'question-prompt';
    prompt.textContent = todayRow.question_bank?.body || '';

    todayCard.append(topMeta, prompt);

    const { pair, myAnswer } = buildAnswersPair(todayRow.id);

    if (!myAnswer) {
      const note = document.createElement('p');
      note.className = 'field-hint';
      note.textContent = I18N.questions.answerPrompt;

      const form = document.createElement('form');
      form.className = 'auth-form';
      form.noValidate = true;

      const field = document.createElement('div');
      field.className = 'field';
      const label = document.createElement('label');
      label.className = 'field-label';
      label.htmlFor = 'today-answer-input';
      label.textContent = 'Jawabanmu';
      const textarea = document.createElement('textarea');
      textarea.id = 'today-answer-input';
      textarea.className = 'textarea';
      textarea.maxLength = 500;
      textarea.required = true;
      textarea.placeholder = 'Tulis jawabanmu dengan jujur...';
      const errEl = document.createElement('p');
      errEl.className = 'field-error';
      errEl.hidden = true;
      field.append(label, textarea, errEl);

      const submitBtn = document.createElement('button');
      submitBtn.type = 'submit';
      submitBtn.className = 'btn btn-primary';
      submitBtn.textContent = I18N.questions.submitAnswer;

      form.append(field, submitBtn);
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const text = textarea.value.trim();
        if (!text) {
          setFieldError(textarea, errEl, 'Tulis jawaban terlebih dahulu.');
          return;
        }
        setFieldError(textarea, errEl, '');

        setButtonLoading(submitBtn, true);
        const { error } = await supabase.from('question_answers').insert({
          daily_question_id: todayRow.id,
          author_id: currentUserId,
          body: text,
        });
        setButtonLoading(submitBtn, false);

        if (error) {
          showToast({ message: I18N.auth.errors.generic, type: 'error' });
          return;
        }

        showToast({ message: I18N.questions.savedAnswerToast, type: 'success' });
        await loadQuestionsData();
        renderPage();
      });

      const lockedNote = document.createElement('div');
      lockedNote.className = 'answer-box answer-box--waiting';
      const lockedText = document.createElement('p');
      lockedText.className = 'field-hint';
      lockedText.textContent = I18N.questions.waitingPartner;
      lockedNote.appendChild(lockedText);

      todayCard.append(note, form, lockedNote);
    } else {
      todayCard.appendChild(pair);
    }

    root.appendChild(todayCard);

    // History list
    const past = state.dailyQuestions.filter((q) => q.question_date !== todayStr);
    const historySection = document.createElement('section');
    historySection.className = 'history-list';
    historySection.setAttribute('aria-labelledby', 'history-q-heading');

    const histTitle = document.createElement('h2');
    histTitle.id = 'history-q-heading';
    histTitle.style.fontSize = 'var(--text-lg)';
    histTitle.textContent = 'Riwayat Pertanyaan';
    historySection.appendChild(histTitle);

    if (past.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'field-hint';
      empty.textContent = I18N.questions.emptyHistory;
      historySection.appendChild(empty);
    } else {
      for (const row of past) {
        const card = document.createElement('article');
        card.className = 'card history-item';

        const meta = document.createElement('p');
        meta.className = 'field-hint';
        const cKey = row.question_bank?.category || 'reflection';
        meta.textContent = `${formatDate(row.question_date, 'long', timeZone)} · ${I18N.questions.categories[cKey] || cKey}`;

        const qText = document.createElement('h3');
        qText.className = 'history-item__prompt';
        qText.textContent = row.question_bank?.body || '';

        const { pair: histPair } = buildAnswersPair(row.id);
        card.append(meta, qText, histPair);
        historySection.appendChild(card);
      }
    }

    root.appendChild(historySection);
  }

  await Promise.all([loadProfiles(), loadQuestionsData()]);
  renderPage();

  const reloadQuestions = async () => {
    await loadQuestionsData();
    renderPage();
  };

  connectCoupleChannel({
    coupleSpaceId: coupleSpace.id,
    userId: currentUserId,
    pageId: 'questions',
    subscriptions: [
      {
        table: 'question_answers',
        event: 'INSERT',
        filter: null,
        handler: reloadQuestions,
      },
    ],
    onReconnect: reloadQuestions,
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initQuestionsPage);
} else {
  initQuestionsPage();
}
