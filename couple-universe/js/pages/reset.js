import {
  evaluatePassword,
  sendPasswordReset,
  updatePassword,
} from '../auth.js';
import { I18N } from '../i18n.js';
import { isSupabaseConfigured, supabase } from '../supabase.js';
import {
  setButtonLoading,
  setFieldError,
  setFormAlert,
  updatePasswordMeter,
} from '../ui.js';
import { qs } from '../utils.js';

function hasRecoveryParams() {
  const hash = window.location.hash || '';
  const search = window.location.search || '';
  return (
    hash.includes('type=recovery') ||
    search.includes('type=recovery') ||
    search.includes('code=')
  );
}

async function initReset() {
  const requestView = qs('#reset-request-view');
  const updateView = qs('#reset-update-view');

  const reqForm = qs('#reset-request-form');
  const reqAlert = qs('#reset-request-alert');
  const reqEmail = qs('#reset-email');
  const reqEmailErr = qs('#reset-email-error');
  const reqSubmit = qs('#reset-request-submit');

  const updForm = qs('#reset-update-form');
  const updAlert = qs('#reset-update-alert');
  const newPw = qs('#reset-new-password');
  const newPwErr = qs('#reset-new-password-error');
  const confirmPw = qs('#reset-confirm-password');
  const confirmPwErr = qs('#reset-confirm-password-error');
  const meterFill = qs('#reset-meter-fill');
  const meterHint = qs('#reset-meter-hint');
  const updSubmit = qs('#reset-update-submit');

  const showUpdateView = () => {
    requestView.hidden = true;
    updateView.hidden = false;
  };

  if (hasRecoveryParams()) {
    showUpdateView();
  }

  if (isSupabaseConfigured()) {
    supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        showUpdateView();
      }
    });
  }

  if (reqForm) {
    reqForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      setFormAlert(reqAlert, '');

      const email = reqEmail.value.trim();
      if (!email || !reqEmail.checkValidity()) {
        setFieldError(reqEmail, reqEmailErr, I18N.auth.validation.emailRequired);
        return;
      }
      setFieldError(reqEmail, reqEmailErr, '');

      setButtonLoading(reqSubmit, true, I18N.auth.login.submitting);
      const { error } = await sendPasswordReset(email);
      setButtonLoading(reqSubmit, false);

      if (error) {
        setFormAlert(reqAlert, error.message, 'error');
        return;
      }

      setFormAlert(reqAlert, I18N.auth.reset.sentMessage, 'success');
      reqForm.reset();
    });
  }

  if (newPw) {
    newPw.addEventListener('input', () => {
      const evaluation = evaluatePassword(newPw.value);
      updatePasswordMeter(meterFill, meterHint, evaluation);
      if (evaluation.valid) {
        setFieldError(newPw, newPwErr, '');
      }
    });
  }

  if (updForm) {
    updForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      setFormAlert(updAlert, '');

      const password = newPw.value;
      const confirm = confirmPw.value;
      let hasError = false;

      const pwEval = evaluatePassword(password);
      if (!pwEval.valid) {
        setFieldError(newPw, newPwErr, I18N.auth.validation.passwordMin);
        hasError = true;
      } else {
        setFieldError(newPw, newPwErr, '');
      }

      if (confirm !== password || !confirm) {
        setFieldError(confirmPw, confirmPwErr, I18N.auth.validation.passwordMismatch);
        hasError = true;
      } else {
        setFieldError(confirmPw, confirmPwErr, '');
      }

      if (hasError) return;

      setButtonLoading(updSubmit, true, I18N.auth.login.submitting);
      const { error } = await updatePassword(password);
      setButtonLoading(updSubmit, false);

      if (error) {
        setFormAlert(updAlert, error.message, 'error');
        return;
      }

      setFormAlert(updAlert, I18N.auth.reset.updatedMessage, 'success');
      updForm.reset();
      updatePasswordMeter(meterFill, meterHint, evaluatePassword(''));
    });
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initReset);
} else {
  initReset();
}
