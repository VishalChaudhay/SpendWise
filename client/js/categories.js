import { apiRequest, escapeHtml, showToast } from './api.js';
import { initAuthenticatedPage } from './common.js';

const catError = document.getElementById('cat-error');
const renameModal = document.getElementById('rename-modal');
const renameError = document.getElementById('rename-error');

function renderCategorySection(containerId, items) {
  const container = document.getElementById(containerId);
  if (items.length === 0) {
    container.innerHTML = '<p style="color:var(--text-muted);">No categories found.</p>';
    return;
  }

  container.innerHTML = `
    <div class="table-responsive">
      <table>
        <thead>
          <tr>
            <th>Name</th>
            <th>Scope</th>
            <th class="text-right">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${items
            .map((c) => {
              const isDefault = Boolean(c.is_default);
              return `
                <tr>
                  <td><strong>${escapeHtml(c.name)}</strong></td>
                  <td>
                    ${
                      isDefault
                        ? '<span class="badge badge-muted">Default (Read-Only)</span>'
                        : '<span class="badge badge-income">Custom</span>'
                    }
                  </td>
                  <td class="text-right">
                    ${
                      isDefault
                        ? '<span style="color:var(--text-muted);font-size:0.85rem;">System</span>'
                        : `
                          <button type="button" class="btn btn-secondary btn-sm rename-btn" data-id="${c.category_id}" data-name="${escapeHtml(c.name)}">Rename</button>
                          <button type="button" class="btn btn-danger btn-sm delete-btn" data-id="${c.category_id}">Delete</button>
                        `
                    }
                  </td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;

  container.querySelectorAll('.rename-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      renameError.classList.add('hidden');
      document.getElementById('rename-cat-id').value = btn.getAttribute('data-id');
      document.getElementById('rename-cat-name').value = btn.getAttribute('data-name');
      renameModal.classList.remove('hidden');
    });
  });

  container.querySelectorAll('.delete-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.getAttribute('data-id');
      catError.classList.add('hidden');
      try {
        await apiRequest(`/api/categories/${id}`, { method: 'DELETE' });
        showToast('Custom category deleted.', 'success');
        await loadCategories();
      } catch (err) {
        if (err.status === 409) {
          catError.textContent = err.message;
          catError.classList.remove('hidden');
        }
        showToast(err.message, 'error');
      }
    });
  });
}

async function loadCategories() {
  const data = await apiRequest('/api/categories');
  const categories = data.categories;
  renderCategorySection('expense-categories-list', categories.filter((c) => c.type === 'expense'));
  renderCategorySection('income-categories-list', categories.filter((c) => c.type === 'income'));
}

async function init() {
  const user = await initAuthenticatedPage('categories');
  if (!user) return;

  document.getElementById('create-cat-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    catError.classList.add('hidden');

    const name = document.getElementById('new-cat-name').value.trim();
    const type = document.getElementById('new-cat-type').value;
    const btn = document.getElementById('create-cat-btn');
    btn.disabled = true;

    try {
      await apiRequest('/api/categories', {
        method: 'POST',
        body: JSON.stringify({ name, type })
      });
      document.getElementById('new-cat-name').value = '';
      showToast('Category created.', 'success');
      await loadCategories();
    } catch (err) {
      catError.textContent = err.message;
      catError.classList.remove('hidden');
    } finally {
      btn.disabled = false;
    }
  });

  document.getElementById('close-rename-modal').addEventListener('click', () => renameModal.classList.add('hidden'));
  document.getElementById('cancel-rename-btn').addEventListener('click', () => renameModal.classList.add('hidden'));

  document.getElementById('rename-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    renameError.classList.add('hidden');
    const id = document.getElementById('rename-cat-id').value;
    const name = document.getElementById('rename-cat-name').value.trim();

    try {
      await apiRequest(`/api/categories/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ name })
      });
      renameModal.classList.add('hidden');
      showToast('Category renamed.', 'success');
      await loadCategories();
    } catch (err) {
      renameError.textContent = err.message;
      renameError.classList.remove('hidden');
    }
  });

  await loadCategories();
}

init();
