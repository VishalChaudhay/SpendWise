import { apiRequest, getToken, setAuthSession } from './api.js';

if (getToken()) {
  window.location.href = '/dashboard.html';
}

const tabLogin = document.getElementById('tab-login');
const tabRegister = document.getElementById('tab-register');
const loginForm = document.getElementById('login-form');
const registerForm = document.getElementById('register-form');
const errorBanner = document.getElementById('auth-error');
const successBanner = document.getElementById('auth-success');

function clearBanners() {
  errorBanner.classList.add('hidden');
  errorBanner.textContent = '';
  successBanner.classList.add('hidden');
  successBanner.textContent = '';
}

function showError(msg) {
  errorBanner.textContent = msg;
  errorBanner.classList.remove('hidden');
}

function switchTab(mode) {
  clearBanners();
  if (mode === 'register') {
    tabRegister.classList.add('active');
    tabRegister.setAttribute('aria-selected', 'true');
    tabLogin.classList.remove('active');
    tabLogin.setAttribute('aria-selected', 'false');
    registerForm.classList.remove('hidden');
    loginForm.classList.add('hidden');
  } else {
    tabLogin.classList.add('active');
    tabLogin.setAttribute('aria-selected', 'true');
    tabRegister.classList.remove('active');
    tabRegister.setAttribute('aria-selected', 'false');
    loginForm.classList.remove('hidden');
    registerForm.classList.add('hidden');
  }
}

tabLogin.addEventListener('click', () => switchTab('login'));
tabRegister.addEventListener('click', () => switchTab('register'));

const urlParams = new URLSearchParams(window.location.search);
if (urlParams.get('tab') === 'register') {
  switchTab('register');
}

loginForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearBanners();

  const email = document.getElementById('login-email').value.trim();
  const password = document.getElementById('login-password').value;
  const emailErr = document.getElementById('login-email-err');
  const passErr = document.getElementById('login-password-err');
  emailErr.textContent = '';
  passErr.textContent = '';

  let valid = true;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    emailErr.textContent = 'Please enter a valid email address.';
    valid = false;
  }
  if (!password) {
    passErr.textContent = 'Please enter your password.';
    valid = false;
  }
  if (!valid) return;

  const btn = document.getElementById('login-submit');
  btn.disabled = true;
  try {
    const data = await apiRequest('/api/auth/login', {
      method: 'POST',
      skipAuthRedirect: true,
      body: JSON.stringify({ email, password })
    });
    setAuthSession(data.token, data.user);
    window.location.href = '/dashboard.html';
  } catch (err) {
    showError(err.message);
  } finally {
    btn.disabled = false;
  }
});

registerForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  clearBanners();

  const fullName = document.getElementById('reg-name').value.trim();
  const email = document.getElementById('reg-email').value.trim();
  const password = document.getElementById('reg-password').value;

  const nameErr = document.getElementById('reg-name-err');
  const emailErr = document.getElementById('reg-email-err');
  const passErr = document.getElementById('reg-password-err');
  nameErr.textContent = '';
  emailErr.textContent = '';
  passErr.textContent = '';

  let valid = true;
  if (fullName.length < 2) {
    nameErr.textContent = 'Full name must be at least 2 characters.';
    valid = false;
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    emailErr.textContent = 'Please enter a valid email address.';
    valid = false;
  }
  if (password.length < 8) {
    passErr.textContent = 'Password must be at least 8 characters long.';
    valid = false;
  }
  if (!valid) return;

  const btn = document.getElementById('reg-submit');
  btn.disabled = true;
  try {
    const data = await apiRequest('/api/auth/register', {
      method: 'POST',
      skipAuthRedirect: true,
      body: JSON.stringify({ full_name: fullName, email, password })
    });
    setAuthSession(data.token, data.user);
    window.location.href = '/dashboard.html';
  } catch (err) {
    showError(err.message);
  } finally {
    btn.disabled = false;
  }
});
