import {
  apiRequest,
  downloadCsvReport,
  escapeHtml,
  formatCurrency,
  getCurrentMonthYear,
  showToast
} from './api.js';
import { initAuthenticatedPage } from './common.js';

let currentUser = null;
let barChart = null;

function setDefaultMonthRange() {
  const ym = getCurrentMonthYear();
  const [y, m] = ym.split('-').map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  document.getElementById('rep-start').value = `${ym}-01`;
  document.getElementById('rep-end').value = `${ym}-${String(lastDay).padStart(2, '0')}`;
}

function getFilterParams() {
  return {
    startDate: document.getElementById('rep-start').value,
    endDate: document.getElementById('rep-end').value,
    category_id: document.getElementById('rep-category').value,
    payment_mode: document.getElementById('rep-mode').value
  };
}

function renderBarChart(trendSeries) {
  const canvas = document.getElementById('trend-bar-chart');
  const emptyMsg = document.getElementById('trend-empty-msg');

  if (barChart) {
    barChart.destroy();
    barChart = null;
  }

  if (!trendSeries || trendSeries.length === 0) {
    canvas.classList.add('hidden');
    emptyMsg.classList.remove('hidden');
    return;
  }

  canvas.classList.remove('hidden');
  emptyMsg.classList.add('hidden');

  barChart = new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels: trendSeries.map((r) => r.period),
      datasets: [
        {
          label: 'Income',
          data: trendSeries.map((r) => Number(r.income)),
          backgroundColor: '#16a34a',
          borderRadius: 4
        },
        {
          label: 'Expense',
          data: trendSeries.map((r) => Number(r.expense)),
          backgroundColor: '#dc2626',
          borderRadius: 4
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        y: { beginAtZero: true }
      }
    }
  });
}

function renderBreakdownTable(rows) {
  const tbody = document.getElementById('breakdown-tbody');
  if (!rows || rows.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center;color:var(--text-muted);padding:24px;">No data for the selected filters.</td></tr>';
    return;
  }

  tbody.innerHTML = rows
    .map((r) => {
      const badgeClass = r.type === 'income' ? 'badge-income' : 'badge-expense';
      const amtClass = r.type === 'income' ? 'amount-income' : 'amount-expense';
      return `
        <tr>
          <td><strong>${escapeHtml(r.category_name)}</strong></td>
          <td><span class="badge ${badgeClass}">${escapeHtml(r.type)}</span></td>
          <td class="text-right">${r.txn_count}</td>
          <td class="text-right ${amtClass}">${formatCurrency(r.total_amount, currentUser.currency_code)}</td>
          <td class="text-right">${r.percent_share}%</td>
        </tr>
      `;
    })
    .join('');
}

async function loadReport() {
  const params = getFilterParams();
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v) qs.set(k, v);
  });

  const data = await apiRequest(`/api/reports/summary?${qs.toString()}`);

  document.getElementById('rep-income').textContent = formatCurrency(data.total_income, currentUser.currency_code);
  document.getElementById('rep-expenses').textContent = formatCurrency(data.total_expenses, currentUser.currency_code);

  const savingsEl = document.getElementById('rep-savings');
  savingsEl.textContent = formatCurrency(data.net_savings, currentUser.currency_code);
  savingsEl.className = `kpi-value ${data.net_savings >= 0 ? 'kpi-income' : 'kpi-expense'}`;

  document.getElementById('rep-count').textContent = String(data.transaction_count);

  renderBarChart(data.trend_series);
  renderBreakdownTable(data.category_breakdown);
}

async function init() {
  currentUser = await initAuthenticatedPage('reports');
  if (!currentUser) return;

  setDefaultMonthRange();

  const catRes = await apiRequest('/api/categories');
  const catSelect = document.getElementById('rep-category');
  catSelect.innerHTML = '<option value="">All Categories</option>' +
    catRes.categories
      .map((c) => `<option value="${c.category_id}">${escapeHtml(c.name)} (${c.type})</option>`)
      .join('');

  document.getElementById('report-filter-form').addEventListener('submit', (e) => {
    e.preventDefault();
    loadReport();
  });

  document.getElementById('rep-reset-btn').addEventListener('click', () => {
    setDefaultMonthRange();
    document.getElementById('rep-category').value = '';
    document.getElementById('rep-mode').value = '';
    loadReport();
  });

  document.getElementById('download-csv-btn').addEventListener('click', async () => {
    try {
      await downloadCsvReport(getFilterParams());
      showToast('CSV report downloaded.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  });

  document.getElementById('print-report-btn').addEventListener('click', () => {
    window.print();
  });

  await loadReport();
}

init();
