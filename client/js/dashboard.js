import {
  apiRequest,
  escapeHtml,
  formatCurrency,
  getCurrentMonthYear,
  getTodayDate,
  showBudgetAlertToast,
  showToast
} from './api.js';
import { initAuthenticatedPage } from './common.js';

let currentUser = null;
let allCategories = [];
let doughnutChart = null;

const monthInput = document.getElementById('dashboard-month');
const modal = document.getElementById('txn-modal');
const txnForm = document.getElementById('txn-form');
const txnTypeSelect = document.getElementById('txn-type');
const txnCategorySelect = document.getElementById('txn-category');
const txnModalError = document.getElementById('txn-modal-error');

function populateCategoryOptions(type) {
  const filtered = allCategories.filter((c) => c.type === type);
  txnCategorySelect.innerHTML = filtered
    .map((c) => `<option value="${c.category_id}">${escapeHtml(c.name)}</option>`)
    .join('');
}

function openModal() {
  txnModalError.classList.add('hidden');
  txnForm.reset();
  txnTypeSelect.value = 'expense';
  document.getElementById('txn-date').value = getTodayDate();
  populateCategoryOptions('expense');
  modal.classList.remove('hidden');
}

function closeModal() {
  modal.classList.add('hidden');
}

function renderBudgetBars(budgets) {
  const container = document.getElementById('budget-progress-list');
  const activeBudgets = budgets.filter((b) => b.monthly_limit !== null);

  document.getElementById('kpi-budgets').textContent = String(activeBudgets.length);

  if (activeBudgets.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="padding: 24px 12px;">
        <p>No monthly budgets set for this month.</p>
        <a href="/budgets.html" class="btn btn-secondary btn-sm">Set Monthly Budgets</a>
      </div>
    `;
    return;
  }

  container.innerHTML = activeBudgets
    .map((b) => {
      const pct = b.percent_used;
      const clampedWidth = Math.min(100, Math.max(0, pct));
      let fillClass = 'progress-normal';
      let badgeClass = 'badge-normal';
      let statusLabel = `${pct}% - On Track`;

      if (b.alert_level === 'Exceeded') {
        fillClass = 'progress-exceeded';
        badgeClass = 'badge-exceeded';
        statusLabel = `${pct}% - Exceeded`;
      } else if (b.alert_level === 'Warning') {
        fillClass = 'progress-warning';
        badgeClass = 'badge-warning';
        statusLabel = `${pct}% - Near Limit`;
      }

      return `
        <div class="budget-item">
          <div class="budget-meta">
            <strong>${escapeHtml(b.category_name)}</strong>
            <span>
              ${formatCurrency(b.current_spend, currentUser.currency_code)} / ${formatCurrency(b.monthly_limit, currentUser.currency_code)}
              <span class="badge ${badgeClass}" style="margin-left:6px;">${statusLabel}</span>
            </span>
          </div>
          <div class="progress-track" role="progressbar" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100">
            <div class="progress-fill ${fillClass}" style="width: ${clampedWidth}%;"></div>
          </div>
        </div>
      `;
    })
    .join('');
}

function renderExpenseChart(categoryBreakdown) {
  const expenses = categoryBreakdown.filter((c) => c.type === 'expense');
  const canvas = document.getElementById('expense-doughnut-chart');
  const emptyMsg = document.getElementById('chart-empty-msg');

  if (doughnutChart) {
    doughnutChart.destroy();
    doughnutChart = null;
  }

  if (expenses.length === 0) {
    canvas.classList.add('hidden');
    emptyMsg.classList.remove('hidden');
    return;
  }

  canvas.classList.remove('hidden');
  emptyMsg.classList.add('hidden');

  const palette = [
    '#0f766e', '#0284c7', '#d97706', '#dc2626',
    '#7c3aed', '#db2777', '#16a34a', '#475569', '#ea580c'
  ];

  doughnutChart = new window.Chart(canvas, {
    type: 'doughnut',
    data: {
      labels: expenses.map((e) => e.category_name),
      datasets: [
        {
          data: expenses.map((e) => e.total_amount),
          backgroundColor: expenses.map((_, idx) => palette[idx % palette.length]),
          borderWidth: 2,
          borderColor: '#ffffff'
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: 'bottom'
        }
      }
    }
  });
}

function renderRecentTransactions(txns) {
  const tbody = document.getElementById('recent-txns-body');
  if (txns.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);">No transactions found for this month.</td></tr>';
    return;
  }

  tbody.innerHTML = txns
    .map((t) => {
      const sign = t.type === 'income' ? '+' : '-';
      const cls = t.type === 'income' ? 'amount-income' : 'amount-expense';
      return `
        <tr>
          <td>${escapeHtml(t.txn_date)}</td>
          <td>${escapeHtml(t.category_name)}</td>
          <td>${escapeHtml(t.payment_mode)}</td>
          <td>${escapeHtml(t.note || '—')}</td>
          <td class="text-right ${cls}">${sign}${formatCurrency(t.amount, currentUser.currency_code)}</td>
        </tr>
      `;
    })
    .join('');
}

async function loadDashboard() {
  const monthYear = monthInput.value || getCurrentMonthYear();
  const [year, month] = monthYear.split('-').map(Number);
  const startDate = `${monthYear}-01`;
  const lastDay = new Date(year, month, 0).getDate();
  const endDate = `${monthYear}-${String(lastDay).padStart(2, '0')}`;

  const [summary, budgetData, txnData] = await Promise.all([
    apiRequest(`/api/reports/summary?month_year=${encodeURIComponent(monthYear)}`),
    apiRequest(`/api/budgets?month_year=${encodeURIComponent(monthYear)}`),
    apiRequest(`/api/transactions?startDate=${startDate}&endDate=${endDate}&limit=5&page=1`)
  ]);

  document.getElementById('kpi-income').textContent = formatCurrency(summary.total_income, currentUser.currency_code);
  document.getElementById('kpi-expenses').textContent = formatCurrency(summary.total_expenses, currentUser.currency_code);

  const balanceEl = document.getElementById('kpi-balance');
  balanceEl.textContent = formatCurrency(summary.net_savings, currentUser.currency_code);
  balanceEl.className = `kpi-value ${summary.net_savings >= 0 ? 'kpi-income' : 'kpi-expense'}`;

  const emptyEl = document.getElementById('dashboard-empty');
  if (summary.transaction_count === 0) {
    emptyEl.classList.remove('hidden');
  } else {
    emptyEl.classList.add('hidden');
  }

  renderExpenseChart(summary.category_breakdown);
  renderBudgetBars(budgetData.budgets);
  renderRecentTransactions(txnData.transactions);
}

async function init() {
  currentUser = await initAuthenticatedPage('dashboard');
  if (!currentUser) return;

  monthInput.value = getCurrentMonthYear();

  const catRes = await apiRequest('/api/categories');
  allCategories = catRes.categories;

  monthInput.addEventListener('change', loadDashboard);
  document.getElementById('open-add-txn-btn').addEventListener('click', openModal);
  document.getElementById('empty-add-txn-btn').addEventListener('click', openModal);
  document.getElementById('close-txn-modal').addEventListener('click', closeModal);
  document.getElementById('cancel-txn-modal').addEventListener('click', closeModal);
  txnTypeSelect.addEventListener('change', (e) => populateCategoryOptions(e.target.value));

  txnForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    txnModalError.classList.add('hidden');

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
      const res = await apiRequest('/api/transactions', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      closeModal();
      showToast('Transaction added successfully.', 'success');
      if (res.budgetAlert) {
        showBudgetAlertToast(res.budgetAlert, currentUser.currency_code);
      }
      await loadDashboard();
    } catch (err) {
      txnModalError.textContent = err.message;
      txnModalError.classList.remove('hidden');
    } finally {
      saveBtn.disabled = false;
    }
  });

  await loadDashboard();
}

init();
