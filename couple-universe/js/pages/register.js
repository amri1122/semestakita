import {
  evaluatePassword,
  getActiveCoupleSpace,
  getSessionSafe,
  signUp,
} from '../auth.js';
import { I18N } from '../i18n.js';
import {
  setButtonLoading,
  setFieldError,
  setFormAlert,
  updatePasswordMeter,
} from '../ui.js';
import { qs } from '../utils.js';

async function initRegister() {
  const { session } = await getSessionSafe();
  if (session) {
    const space = await getActiveCoupleSpace();
    window.location.replace(space ? 'dashboard.html' : 'couple.html');
    return;
  }

  const formView = qs('#register-form-view');
  const successView = qs('#register-success-view');
  const sentEmailEl = qs('#register-sent-email');

  const form = qs('#register-form');
  const alertEl = qs('#register-alert');
  const nameInput = qs('#register-name');
  const nameErr = qs('#register-name-error');
  const emailInput = qs('#register-email');
  const emailErr = qs('#register-email-error');
  const passwordInput = qs('#register-password');
  const passwordErr = qs('#register-password-error');
  const confirmInput = qs('#register-confirm');
  const confirmErr = qs('#register-confirm-error');
  const meterFill = qs('#password-meter-fill');
  const meterHint = qs('#password-meter-hint');
  const submitBtn = qs('#register-submit');

  if (!form) return;

  passwordInput.addEventListener('input', () => {
    const evaluation = evaluatePassword(passwordInput.value);
    updatePasswordMeter(meterFill, meterHint, evaluation);
    if (evaluation.valid) {
      setFieldError(passwordInput, passwordErr, '');
    }
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    setFormAlert(alertEl, '');

    const displayName = nameInput.value.trim();
    const email = emailInput.value.trim();
    const password = passwordInput.value;
    const confirm = confirmInput.value;

    let hasError = false;

    if (!displayName) {
      setFieldError(nameInput, nameErr, I18N.auth.validation.nameRequired);
      hasError = true;
    } else {
      setFieldError(nameInput, nameErr, '');
    }

    if (!email || !emailInput.checkValidity()) {
      setFieldError(emailInput, emailErr, I18N.auth.validation.emailRequired);
      hasError = true;
    } else {
      setFieldError(emailInput, emailErr, '');
    }

    const pwEval = evaluatePassword(password);
    if (!pwEval.valid) {
      setFieldError(passwordInput, passwordErr, I18N.auth.validation.passwordMin);
      hasError = true;
    } else {
      setFieldError(passwordInput, passwordErr, '');
    }

    if (confirm !== password || !confirm) {
      setFieldError(confirmInput, confirmErr, I18N.auth.validation.passwordMismatch);
      hasError = true;
    } else {
      setFieldError(confirmInput, confirmErr, '');
    }

    if (hasError) return;

    setButtonLoading(submitBtn, true, I18N.auth.register.submitting);
    const { error } = await signUp(email, password, displayName);
    setButtonLoading(submitBtn, false);

    if (error) {
      setFormAlert(alertEl, error.message, 'error');
      return;
    }

    sentEmailEl.textContent = email;
    formView.hidden = true;
    successView.hidden = false;
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initRegister);
} else {
  initRegister();
}
