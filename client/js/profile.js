import { apiRequest, escapeHtml, formatCurrency, setStoredUser, showToast } from './api.js';
import { initAuthenticatedPage } from './common.js';

let currentUser = null;
const profileAlert = document.getElementById('profile-alert');

function showProfileAlert(msg, isError = false) {
  profileAlert.textContent = msg;
  profileAlert.className = `alert ${isError ? 'alert-error' : 'alert-success'}`;
  profileAlert.classList.remove('hidden');
}

function switchTab(tabName) {
  const tabProf = document.getElementById('tab-profile');
  const tabAdmin = document.getElementById('tab-admin');
  const panelProf = document.getElementById('panel-profile');
  const panelAdmin = document.getElementById('panel-admin');

  if (tabName === 'admin' && currentUser.role === 'admin') {
    tabAdmin.classList.add('active');
    tabProf.classList.remove('active');
    panelAdmin.classList.remove('hidden');
    panelProf.classList.add('hidden');
    loadAdminData();
  } else {
    tabProf.classList.add('active');
    tabAdmin.classList.remove('active');
    panelProf.classList.remove('hidden');
    panelAdmin.classList.add('hidden');
  }
}

async function loadAdminData() {
  const [usersRes, catsRes] = await Promise.all([
    apiRequest('/api/admin/users'),
    apiRequest('/api/categories')
  ]);

  const usersTbody = document.getElementById('admin-users-tbody');
  usersTbody.innerHTML = usersRes.users
    .map((u) => {
      const roleBadge = u.role === 'admin' ? 'badge-admin' : 'badge-muted';
      return `
        <tr>
          <td><strong>${escapeHtml(u.full_name)}</strong></td>
          <td>${escapeHtml(u.email)}</td>
          <td><span class="badge ${roleBadge}">${escapeHtml(u.role)}</span></td>
          <td>${escapeHtml(u.currency_code)}</td>
          <td class="text-right">${u.txn_count}</td>
          <td class="text-right amount-income">${formatCurrency(u.total_income, u.currency_code)}</td>
          <td class="text-right amount-expense">${formatCurrency(u.total_expenses, u.currency_code)}</td>
        </tr>
      `;
    })
    .join('');

  const defaultCats = catsRes.categories.filter((c) => Boolean(c.is_default));
  const catsTbody = document.getElementById('admin-cats-tbody');
  catsTbody.innerHTML = defaultCats
    .map((c) => {
      const badgeClass = c.type === 'income' ? 'badge-income' : 'badge-expense';
      return `
        <tr>
          <td>
            <input type="text" class="form-control admin-cat-input" data-id="${c.category_id}" value="${escapeHtml(c.name)}" style="max-width:260px;" />
          </td>
          <td><span class="badge ${badgeClass}">${escapeHtml(c.type)}</span></td>
          <td class="text-right">
            <button type="button" class="btn btn-secondary btn-sm admin-save-cat-btn" data-id="${c.category_id}">Update</button>
          </td>
        </tr>
      `;
    })
    .join('');

  catsTbody.querySelectorAll('.admin-save-cat-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-id');
      const input = catsTbody.querySelector(`.admin-cat-input[data-id="${id}"]`);
      const name = input.value.trim();
      if (!name) return;

      try {
        await apiRequest(`/api/admin/categories/${id}`, {
          method: 'PUT',
          body: JSON.stringify({ name })
        });
        showToast('Global default category updated.', 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  });
}

async function init() {
  currentUser = await initAuthenticatedPage('profile');
  if (!currentUser) return;

  document.getElementById('prof-name').value = currentUser.full_name;
  document.getElementById('prof-email').value = currentUser.email;
  document.getElementById('prof-currency').value = currentUser.currency_code;

  if (currentUser.role === 'admin') {
    document.getElementById('tab-admin').classList.remove('hidden');
  }

  document.getElementById('tab-profile').addEventListener('click', () => switchTab('profile'));
  document.getElementById('tab-admin').addEventListener('click', () => switchTab('admin'));

  document.getElementById('profile-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    profileAlert.classList.add('hidden');

    const fullName = document.getElementById('prof-name').value.trim();
    const currencyCode = document.getElementById('prof-currency').value;

    try {
      const res = await apiRequest('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({ full_name: fullName, currency_code: currencyCode })
      });
      currentUser = res.user;
      setStoredUser(currentUser);
      document.getElementById('sidebar-user-name').textContent = currentUser.full_name;
      showProfileAlert('Preferences updated successfully.');
      showToast('Profile updated.', 'success');
    } catch (err) {
      showProfileAlert(err.message, true);
    }
  });

  document.getElementById('password-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    profileAlert.classList.add('hidden');

    const currentPassword = document.getElementById('curr-password').value;
    const newPassword = document.getElementById('new-password').value;

    try {
      await apiRequest('/api/auth/profile', {
        method: 'PUT',
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword })
      });
      document.getElementById('password-form').reset();
      showProfileAlert('Password changed successfully.');
      showToast('Password updated.', 'success');
    } catch (err) {
      showProfileAlert(err.message, true);
    }
  });

  document.getElementById('admin-cat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('admin-cat-name').value.trim();
    const type = document.getElementById('admin-cat-type').value;

    try {
      await apiRequest('/api/admin/categories', {
        method: 'POST',
        body: JSON.stringify({ name, type })
      });
      document.getElementById('admin-cat-name').value = '';
      showToast('Global default category created.', 'success');
      await loadAdminData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });
}

init();
