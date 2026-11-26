import {
  getActiveCoupleSpace,
  getSessionSafe,
  signIn,
} from '../auth.js';
import { I18N } from '../i18n.js';
import { setButtonLoading, setFieldError, setFormAlert } from '../ui.js';
import { qs } from '../utils.js';

async function initLogin() {
  const { session } = await getSessionSafe();
  if (session) {
    const space = await getActiveCoupleSpace();
    window.location.replace(space ? 'dashboard.html' : 'couple.html');
    return;
  }

  const form = qs('#login-form');
  const alertEl = qs('#login-alert');
  const emailInput = qs('#login-email');
  const emailErr = qs('#login-email-error');
  const passwordInput = qs('#login-password');
  const passwordErr = qs('#login-password-error');
  const submitBtn = qs('#login-submit');

  if (!form) return;

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    setFormAlert(alertEl, '');

    const email = emailInput.value.trim();
    const password = passwordInput.value;
    let hasError = false;

    if (!email || !emailInput.checkValidity()) {
      setFieldError(emailInput, emailErr, I18N.auth.validation.emailRequired);
      hasError = true;
    } else {
      setFieldError(emailInput, emailErr, '');
    }

    if (!password) {
      setFieldError(passwordInput, passwordErr, I18N.auth.validation.passwordMin);
      hasError = true;
    } else {
      setFieldError(passwordInput, passwordErr, '');
    }

    if (hasError) return;

    setButtonLoading(submitBtn, true, I18N.auth.login.submitting);
    const { error } = await signIn(email, password);
    setButtonLoading(submitBtn, false);

    if (error) {
      setFormAlert(alertEl, error.message, 'error');
      return;
    }

    const coupleSpace = await getActiveCoupleSpace();
    window.location.replace(coupleSpace ? 'dashboard.html' : 'couple.html');
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initLogin);
} else {
  initLogin();
}
