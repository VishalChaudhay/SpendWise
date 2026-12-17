import {
  apiRequest,
  escapeHtml,
  formatCurrency,
  getCurrentMonthYear,
  showToast
} from './api.js';
import { initAuthenticatedPage } from './common.js';

let currentUser = null;
const monthInput = document.getElementById('budget-month');
const budgetsList = document.getElementById('budgets-list');

async function loadBudgets() {
  const monthYear = monthInput.value || getCurrentMonthYear();
  const data = await apiRequest(`/api/budgets?month_year=${encodeURIComponent(monthYear)}`);
  const { budgets } = data;

  if (budgets.length === 0) {
    budgetsList.innerHTML = '<p style="color:var(--text-muted);">No expense categories available.</p>';
    return;
  }

  budgetsList.innerHTML = budgets
    .map((b) => {
      const hasLimit = b.monthly_limit !== null;
      const pct = b.percent_used;
      const clampedWidth = Math.min(100, Math.max(0, pct));

      let fillClass = 'progress-normal';
      let badgeClass = 'badge-muted';
      let statusText = 'No Limit Set';

      if (hasLimit) {
        if (b.alert_level === 'Exceeded') {
          fillClass = 'progress-exceeded';
          badgeClass = 'badge-exceeded';
          statusText = `${pct}% - Exceeded`;
        } else if (b.alert_level === 'Warning') {
          fillClass = 'progress-warning';
          badgeClass = 'badge-warning';
          statusText = `${pct}% - Near Limit`;
        } else {
          fillClass = 'progress-normal';
          badgeClass = 'badge-normal';
          statusText = `${pct}% - On Track`;
        }
      }

      const remainingText = hasLimit
        ? b.remaining >= 0
          ? `${formatCurrency(b.remaining, currentUser.currency_code)} remaining`
          : `${formatCurrency(Math.abs(b.remaining), currentUser.currency_code)} overspent`
        : 'Set a monthly cap to track';

      return `
        <div class="card" style="margin-bottom:14px;padding:16px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:10px;">
            <div>
              <strong style="font-size:1.05rem;">${escapeHtml(b.category_name)}</strong>
              <span class="badge ${badgeClass}" style="margin-left:8px;">${statusText}</span>
              <div style="font-size:0.88rem;color:var(--text-muted);margin-top:4px;">
                Spent: <strong>${formatCurrency(b.current_spend, currentUser.currency_code)}</strong>
                ${hasLimit ? `of ${formatCurrency(b.monthly_limit, currentUser.currency_code)}` : ''}
                &middot; ${remainingText}
              </div>
            </div>
            <form class="budget-save-form" data-category-id="${b.category_id}" style="display:flex;gap:8px;align-items:center;">
              <input
                type="number"
                step="0.01"
                min="1"
                class="form-control budget-limit-input"
                style="width:150px;"
                placeholder="Monthly limit"
                value="${hasLimit ? Number(b.monthly_limit).toFixed(2) : ''}"
                aria-label="Monthly limit for ${escapeHtml(b.category_name)}"
                required
              />
              <button type="submit" class="btn btn-primary btn-sm">Save</button>
            </form>
          </div>
          ${
            hasLimit
              ? `<div class="progress-track" role="progressbar" aria-valuenow="${Math.round(pct)}" aria-valuemin="0" aria-valuemax="100">
                   <div class="progress-fill ${fillClass}" style="width:${clampedWidth}%;"></div>
                 </div>`
              : ''
          }
        </div>
      `;
    })
    .join('');

  budgetsList.querySelectorAll('.budget-save-form').forEach((form) => {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const categoryId = Number(form.getAttribute('data-category-id'));
      const limitVal = Number(form.querySelector('.budget-limit-input').value);
      const btn = form.querySelector('button[type="submit"]');
      btn.disabled = true;

      try {
        await apiRequest('/api/budgets', {
          method: 'PUT',
          body: JSON.stringify({
            category_id: categoryId,
            monthly_limit: limitVal,
            month_year: monthInput.value || getCurrentMonthYear()
          })
        });
        showToast('Monthly budget saved.', 'success');
        await loadBudgets();
      } catch (err) {
        showToast(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    });
  });
}

async function init() {
  currentUser = await initAuthenticatedPage('budgets');
  if (!currentUser) return;

  monthInput.value = getCurrentMonthYear();
  monthInput.addEventListener('change', loadBudgets);
  await loadBudgets();
}

init();
