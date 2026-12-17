import {
  apiRequest,
  escapeHtml,
  formatCurrency,
  getTodayDate,
  showBudgetAlertToast,
  showToast
} from './api.js';
import { initAuthenticatedPage } from './common.js';

let currentUser = null;
let allCategories = [];
let currentPage = 1;
let totalPages = 1;
let pendingDeleteId = null;

const modal = document.getElementById('txn-modal');
const deleteModal = document.getElementById('delete-modal');
const txnForm = document.getElementById('txn-form');
const txnTypeSelect = document.getElementById('txn-type');
const txnCategorySelect = document.getElementById('txn-category');
const modalError = document.getElementById('txn-modal-error');

function populateModalCategories(type, selectedId = null) {
  const filtered = allCategories.filter((c) => c.type === type);
  txnCategorySelect.innerHTML = filtered
    .map((c) => `<option value="${c.category_id}">${escapeHtml(c.name)}</option>`)
    .join('');
  if (selectedId) {
    txnCategorySelect.value = String(selectedId);
  }
}

function populateFilterCategories() {
  const select = document.getElementById('filter-category');
  select.innerHTML = '<option value="">All Categories</option>' +
    allCategories
      .map((c) => `<option value="${c.category_id}">${escapeHtml(c.name)} (${c.type})</option>`)
      .join('');
}

function openAddModal() {
  modalError.classList.add('hidden');
  document.getElementById('txn-modal-title').textContent = 'Add Transaction';
  document.getElementById('txn-id').value = '';
  txnForm.reset();
  txnTypeSelect.value = 'expense';
  document.getElementById('txn-date').value = getTodayDate();
  populateModalCategories('expense');
  modal.classList.remove('hidden');
}

function openEditModal(txn) {
  modalError.classList.add('hidden');
  document.getElementById('txn-modal-title').textContent = 'Edit Transaction';
  document.getElementById('txn-id').value = txn.txn_id;
  txnTypeSelect.value = txn.type;
  populateModalCategories(txn.type, txn.category_id);
  document.getElementById('txn-amount').value = Number(txn.amount).toFixed(2);
  document.getElementById('txn-date').value = txn.txn_date;
  document.getElementById('txn-mode').value = txn.payment_mode;
  document.getElementById('txn-note').value = txn.note || '';
  modal.classList.remove('hidden');
}

function closeModal() {
  modal.classList.add('hidden');
}

function openDeleteModal(txnId) {
  pendingDeleteId = txnId;
  deleteModal.classList.remove('hidden');
}

function closeDeleteModal() {
  pendingDeleteId = null;
  deleteModal.classList.add('hidden');
}

function buildFilterQuery() {
  const params = new URLSearchParams();
  params.set('page', String(currentPage));
  params.set('limit', '20');

  const search = document.getElementById('filter-search').value.trim();
  const type = document.getElementById('filter-type').value;
  const cat = document.getElementById('filter-category').value;
  const mode = document.getElementById('filter-mode').value;
  const start = document.getElementById('filter-start').value;
  const end = document.getElementById('filter-end').value;

  if (search) params.set('search', search);
  if (type) params.set('type', type);
  if (cat) params.set('category_id', cat);
  if (mode) params.set('payment_mode', mode);
  if (start) params.set('startDate', start);
  if (end) params.set('endDate', end);

  return params.toString();
}

async function loadTransactions() {
  const qs = buildFilterQuery();
  const data = await apiRequest(`/api/transactions?${qs}`);
  const { transactions, pagination } = data;
  currentPage = pagination.page;
  totalPages = pagination.totalPages;

  const tbody = document.getElementById('txns-tbody');
  if (transactions.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center;color:var(--text-muted);padding:28px;">No transactions match your filters.</td></tr>';
  } else {
    tbody.innerHTML = transactions
      .map((t) => {
        const sign = t.type === 'income' ? '+' : '-';
        const amtClass = t.type === 'income' ? 'amount-income' : 'amount-expense';
        const badgeClass = t.type === 'income' ? 'badge-income' : 'badge-expense';
        return `
          <tr>
            <td>${escapeHtml(t.txn_date)}</td>
            <td><span class="badge ${badgeClass}">${escapeHtml(t.type)}</span></td>
            <td>${escapeHtml(t.category_name)}</td>
            <td>${escapeHtml(t.payment_mode)}</td>
            <td>${escapeHtml(t.note || '—')}</td>
            <td class="text-right ${amtClass}">${sign}${formatCurrency(t.amount, currentUser.currency_code)}</td>
            <td class="text-right">
              <button type="button" class="btn btn-secondary btn-sm edit-btn" data-id="${t.txn_id}">Edit</button>
              <button type="button" class="btn btn-danger btn-sm delete-btn" data-id="${t.txn_id}">Delete</button>
            </td>
          </tr>
        `;
      })
      .join('');

    tbody.querySelectorAll('.edit-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.getAttribute('data-id'));
        const txn = transactions.find((x) => x.txn_id === id);
        if (txn) openEditModal(txn);
      });
    });

    tbody.querySelectorAll('.delete-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        openDeleteModal(Number(btn.getAttribute('data-id')));
      });
    });
  }

  document.getElementById('pagination-info').textContent =
    `Page ${pagination.page} of ${pagination.totalPages} (${pagination.total} total)`;
  document.getElementById('prev-page-btn').disabled = pagination.page <= 1;
  document.getElementById('next-page-btn').disabled = pagination.page >= pagination.totalPages;
}

async function init() {
  currentUser = await initAuthenticatedPage('transactions');
  if (!currentUser) return;

  const catRes = await apiRequest('/api/categories');
  allCategories = catRes.categories;
  populateFilterCategories();

  document.getElementById('open-add-txn-btn').addEventListener('click', openAddModal);
  document.getElementById('close-txn-modal').addEventListener('click', closeModal);
  document.getElementById('cancel-txn-modal').addEventListener('click', closeModal);
  txnTypeSelect.addEventListener('change', (e) => populateModalCategories(e.target.value));

  document.getElementById('close-delete-modal').addEventListener('click', closeDeleteModal);
  document.getElementById('cancel-delete-btn').addEventListener('click', closeDeleteModal);

  document.getElementById('confirm-delete-btn').addEventListener('click', async () => {
    if (!pendingDeleteId) return;
    try {
      await apiRequest(`/api/transactions/${pendingDeleteId}`, { method: 'DELETE' });
      closeDeleteModal();
      showToast('Transaction deleted.', 'success');
      await loadTransactions();
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  txnForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    modalError.classList.add('hidden');

    const editId = document.getElementById('txn-id').value;
    const payload = {
      type: txnTypeSelect.value,
      category_id: Number(txnCategorySelect.value),
      amount: Number(document.getElementById('txn-amount').value),
      txn_date: document.getElementById('txn-date').value,
      payment_mode: document.getElementById('txn-mode').value,
      note: document.getElementById('txn-note').value.trim()
    };

    const saveBtn = document.getElementById('save-txn-btn');
    saveBtn.disabled = true;
    try {
      const endpoint = editId ? `/api/transactions/${editId}` : '/api/transactions';
      const method = editId ? 'PUT' : 'POST';
      const res = await apiRequest(endpoint, { method, body: JSON.stringify(payload) });

      closeModal();
      showToast(editId ? 'Transaction updated.' : 'Transaction added.', 'success');
      if (res.budgetAlert) {
        showBudgetAlertToast(res.budgetAlert, currentUser.currency_code);
      }
      await loadTransactions();
    } catch (err) {
      modalError.textContent = err.message;
      modalError.classList.remove('hidden');
    } finally {
      saveBtn.disabled = false;
    }
  });

  document.getElementById('filter-form').addEventListener('submit', (e) => {
    e.preventDefault();
    currentPage = 1;
    loadTransactions();
  });

  document.getElementById('reset-filters-btn').addEventListener('click', () => {
    document.getElementById('filter-form').reset();
    currentPage = 1;
    loadTransactions();
  });

  document.getElementById('prev-page-btn').addEventListener('click', () => {
    if (currentPage > 1) {
      currentPage -= 1;
      loadTransactions();
    }
  });

  document.getElementById('next-page-btn').addEventListener('click', () => {
    if (currentPage < totalPages) {
      currentPage += 1;
      loadTransactions();
    }
  });

  await loadTransactions();
}

init();
