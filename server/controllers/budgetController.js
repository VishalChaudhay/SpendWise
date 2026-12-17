const db = require('../config/db');
const { isValidMonthYear, parsePositiveAmount, parsePositiveInt } = require('../middleware/validateInput');

function getCurrentMonthYear() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

function getBudgets(req, res) {
  try {
    const userId = req.user.user_id;
    const monthYear = req.query.month_year || getCurrentMonthYear();

    if (!isValidMonthYear(monthYear)) {
      return res.status(400).json({ error: 'Invalid month_year format. Expected YYYY-MM.' });
    }

    const rows = db
      .prepare(
        `SELECT
           c.category_id,
           c.name AS category_name,
           c.is_default,
           b.budget_id,
           b.monthly_limit,
           ? AS month_year,
           COALESCE(
             (
               SELECT SUM(t.amount)
               FROM transactions t
               WHERE t.user_id = ?
                 AND t.category_id = c.category_id
                 AND t.type = 'expense'
                 AND strftime('%Y-%m', t.txn_date) = ?
             ),
             0
           ) AS current_spend
         FROM categories c
         LEFT JOIN budgets b
           ON b.category_id = c.category_id
          AND b.user_id = ?
          AND b.month_year = ?
         WHERE c.type = 'expense'
           AND (c.user_id IS NULL OR c.user_id = ?)
         ORDER BY c.is_default DESC, c.name ASC`
      )
      .all(monthYear, userId, monthYear, userId, monthYear, userId);

    const budgets = rows.map((row) => {
      const limit = row.monthly_limit !== null ? Number(row.monthly_limit) : null;
      const spend = Number(row.current_spend || 0);
      const percentUsed = limit && limit > 0 ? Math.round((spend / limit) * 1000) / 10 : 0;

      let alertLevel = 'Unset';
      if (limit !== null) {
        if (percentUsed >= 100) alertLevel = 'Exceeded';
        else if (percentUsed >= 80) alertLevel = 'Warning';
        else alertLevel = 'Normal';
      }

      return {
        budget_id: row.budget_id,
        category_id: row.category_id,
        category_name: row.category_name,
        is_default: Boolean(row.is_default),
        month_year: row.month_year,
        monthly_limit: limit,
        current_spend: spend,
        remaining: limit !== null ? Math.round((limit - spend) * 100) / 100 : null,
        percent_used: percentUsed,
        alert_level: alertLevel
      };
    });

    return res.status(200).json({ month_year: monthYear, budgets });
  } catch (err) {
    console.error('Get budgets error:', err);
    return res.status(500).json({ error: 'Failed to fetch budgets.' });
  }
}

function upsertBudget(req, res) {
  try {
    const userId = req.user.user_id;
    const categoryId = parsePositiveInt(req.body.category_id);
    const monthlyLimit = parsePositiveAmount(req.body.monthly_limit);
    const monthYear = req.body.month_year || getCurrentMonthYear();

    if (!categoryId) {
      return res.status(400).json({ error: 'Valid category_id is required.' });
    }
    if (monthlyLimit === null) {
      return res.status(400).json({ error: 'monthly_limit must be a positive number.' });
    }
    if (!isValidMonthYear(monthYear)) {
      return res.status(400).json({ error: 'Invalid month_year format. Expected YYYY-MM.' });
    }

    const category = db
      .prepare(
        `SELECT category_id, name, type
         FROM categories
         WHERE category_id = ? AND (user_id IS NULL OR user_id = ?)`
      )
      .get(categoryId, userId);

    if (!category) {
      return res.status(404).json({ error: 'Category not found.' });
    }
    if (category.type !== 'expense') {
      return res.status(400).json({ error: 'Budgets can only be set for expense categories.' });
    }

    db.prepare(
      `INSERT INTO budgets (user_id, category_id, monthly_limit, month_year)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(user_id, category_id, month_year)
       DO UPDATE SET monthly_limit = excluded.monthly_limit`
    ).run(userId, categoryId, monthlyLimit, monthYear);

    const spendRow = db
      .prepare(
        `SELECT COALESCE(SUM(amount), 0) AS current_spend
         FROM transactions
         WHERE user_id = ?
           AND category_id = ?
           AND type = 'expense'
           AND strftime('%Y-%m', txn_date) = ?`
      )
      .get(userId, categoryId, monthYear);

    const currentSpend = Number(spendRow.current_spend || 0);
    const percentUsed = Math.round((currentSpend / monthlyLimit) * 1000) / 10;
    let alertLevel = 'Normal';
    if (percentUsed >= 100) alertLevel = 'Exceeded';
    else if (percentUsed >= 80) alertLevel = 'Warning';

    return res.status(200).json({
      budget: {
        category_id: categoryId,
        category_name: category.name,
        month_year: monthYear,
        monthly_limit: monthlyLimit,
        current_spend: currentSpend,
        remaining: Math.round((monthlyLimit - currentSpend) * 100) / 100,
        percent_used: percentUsed,
        alert_level: alertLevel
      }
    });
  } catch (err) {
    console.error('Upsert budget error:', err);
    return res.status(500).json({ error: 'Failed to save budget.' });
  }
}

module.exports = {
  getBudgets,
  upsertBudget
};
