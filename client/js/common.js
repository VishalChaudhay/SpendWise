import { apiRequest, clearAuthSession, getToken, setStoredUser } from './api.js';

export async function initAuthenticatedPage(activeNavKey) {
  const token = getToken();
  if (!token) {
    window.location.href = '/login.html';
    return null;
  }

  let user = null;
  try {
    const data = await apiRequest('/api/auth/me');
    user = data.user;
    setStoredUser(user);
  } catch {
    return null;
  }

  // Populate sidebar user info
  const nameEl = document.getElementById('sidebar-user-name');
  const emailEl = document.getElementById('sidebar-user-email');
  if (nameEl) nameEl.textContent = user.full_name;
  if (emailEl) emailEl.textContent = user.email;

  // Highlight active nav link
  document.querySelectorAll('.nav-link[data-nav]').forEach((link) => {
    if (link.getAttribute('data-nav') === activeNavKey) {
      link.classList.add('active');
    } else {
      link.classList.remove('active');
    }
  });

  // Mobile drawer toggle
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');
  const menuBtn = document.getElementById('menu-toggle-btn');

  function closeSidebar() {
    if (sidebar) sidebar.classList.remove('open');
    if (backdrop) backdrop.classList.remove('open');
  }

  if (menuBtn && sidebar && backdrop) {
    menuBtn.addEventListener('click', () => {
      sidebar.classList.toggle('open');
      backdrop.classList.toggle('open');
    });
    backdrop.addEventListener('click', closeSidebar);
  }

  // Logout
  const logoutBtn = document.getElementById('logout-btn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', () => {
      clearAuthSession();
      window.location.href = '/login.html';
    });
  }

  return user;
}
