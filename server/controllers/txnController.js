const db = require('../config/db');
const {
  ALLOWED_PAYMENT_MODES,
  ALLOWED_TYPES,
  sanitizeText,
  isValidDate,
  parsePositiveAmount,
  parsePositiveInt
} = require('../middleware/validateInput');

/**
 * Compute budget status packet for a given user, expense category, and YYYY-MM month.
 */
function evaluateBudgetAlert(userId, categoryId, monthYear) {
  const budget = db
    .prepare(
      `SELECT b.monthly_limit, c.name AS category_name
       FROM budgets b
       JOIN categories c ON c.category_id = b.category_id
       WHERE b.user_id = ? AND b.category_id = ? AND b.month_year = ?`
    )
    .get(userId, categoryId, monthYear);

  if (!budget) {
    return null;
  }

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

  const monthlyLimit = Number(budget.monthly_limit);
  const currentSpend = Number(spendRow.current_spend || 0);
  const percentUsed = monthlyLimit > 0 ? Math.round((currentSpend / monthlyLimit) * 1000) / 10 : 0;

  let alertLevel = 'Normal';
  if (percentUsed >= 100) {
    alertLevel = 'Exceeded';
  } else if (percentUsed >= 80) {
    alertLevel = 'Warning';
  }

  return {
    category_name: budget.category_name,
    monthly_limit: monthlyLimit,
    current_spend: currentSpend,
    percent_used: percentUsed,
    alert_level: alertLevel
  };
}

function getTransactions(req, res) {
  try {
    const userId = req.user.user_id;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const requestedLimit = parseInt(req.query.limit, 10) || 20;
    const limit = Math.min(50, Math.max(1, requestedLimit));
    const offset = (page - 1) * limit;

    const { startDate, endDate, type, category_id, payment_mode, search } = req.query;

    const conditions = ['t.user_id = ?'];
    const params = [userId];

    if (startDate) {
      if (!isValidDate(startDate)) {
        return res.status(400).json({ error: 'Invalid startDate format (YYYY-MM-DD).' });
      }
      conditions.push('t.txn_date >= ?');
      params.push(startDate);
    }

    if (endDate) {
      if (!isValidDate(endDate)) {
        return res.status(400).json({ error: 'Invalid endDate format (YYYY-MM-DD).' });
      }
      conditions.push('t.txn_date <= ?');
      params.push(endDate);
    }

    if (type) {
      if (!ALLOWED_TYPES.includes(type)) {
        return res.status(400).json({ error: 'Invalid transaction type filter.' });
      }
      conditions.push('t.type = ?');
      params.push(type);
    }

    if (category_id) {
      const catId = parsePositiveInt(category_id);
      if (!catId) {
        return res.status(400).json({ error: 'Invalid category_id filter.' });
      }
      conditions.push('t.category_id = ?');
      params.push(catId);
    }

    if (payment_mode) {
      if (!ALLOWED_PAYMENT_MODES.includes(payment_mode)) {
        return res.status(400).json({ error: 'Invalid payment_mode filter.' });
      }
      conditions.push('t.payment_mode = ?');
      params.push(payment_mode);
    }

    if (search && typeof search === 'string' && search.trim()) {
      const term = `%${search.trim().slice(0, 100)}%`;
      conditions.push('(LOWER(COALESCE(t.note, \'\')) LIKE LOWER(?) OR LOWER(c.name) LIKE LOWER(?))');
      params.push(term, term);
    }

    const whereClause = conditions.join(' AND ');

    const countRow = db
      .prepare(
        `SELECT COUNT(*) AS total
         FROM transactions t
         JOIN categories c ON c.category_id = t.category_id
         WHERE ${whereClause}`
      )
      .get(...params);

    const rows = db
      .prepare(
        `SELECT t.txn_id, t.user_id, t.category_id, c.name AS category_name,
                t.type, t.amount, t.payment_mode, t.txn_date, t.note, t.created_at
         FROM transactions t
         JOIN categories c ON c.category_id = t.category_id
         WHERE ${whereClause}
         ORDER BY t.txn_date DESC, t.txn_id DESC
         LIMIT ? OFFSET ?`
      )
      .all(...params, limit, offset);

    const total = countRow ? countRow.total : 0;
    const totalPages = Math.max(1, Math.ceil(total / limit));

    return res.status(200).json({
      transactions: rows,
      pagination: {
        page,
        limit,
        total,
        totalPages
      }
    });
  } catch (err) {
    console.error('Get transactions error:', err);
    return res.status(500).json({ error: 'Failed to fetch transactions.' });
  }
}

function createTransaction(req, res) {
  try {
    const userId = req.user.user_id;
    const categoryId = parsePositiveInt(req.body.category_id);
    const type = req.body.type;
    const amount = parsePositiveAmount(req.body.amount);
    const paymentMode = req.body.payment_mode;
    const txnDate = req.body.txn_date;
    const note = sanitizeText(req.body.note || '', 255);

    if (!categoryId) {
      return res.status(400).json({ error: 'Valid category_id is required.' });
    }
    if (!ALLOWED_TYPES.includes(type)) {
      return res.status(400).json({ error: 'Type must be either income or expense.' });
    }
    if (amount === null) {
      return res.status(400).json({ error: 'Amount must be a positive number.' });
    }
    if (!ALLOWED_PAYMENT_MODES.includes(paymentMode)) {
      return res.status(400).json({ error: 'Invalid payment mode.' });
    }
    if (!isValidDate(txnDate)) {
      return res.status(400).json({ error: 'Valid txn_date (YYYY-MM-DD) is required.' });
    }

    const category = db
      .prepare(
        `SELECT category_id, name, type
         FROM categories
         WHERE category_id = ? AND (user_id IS NULL OR user_id = ?)`
      )
      .get(categoryId, userId);

    if (!category) {
      return res.status(404).json({ error: 'Selected category does not exist.' });
    }
    if (category.type !== type) {
      return res.status(400).json({ error: `Category "${category.name}" is for ${category.type}, not ${type}.` });
    }

    const result = db
      .prepare(
        `INSERT INTO transactions (user_id, category_id, type, amount, payment_mode, txn_date, note)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(userId, categoryId, type, amount, paymentMode, txnDate, note || null);

    const transaction = db
      .prepare(
        `SELECT t.txn_id, t.user_id, t.category_id, c.name AS category_name,
                t.type, t.amount, t.payment_mode, t.txn_date, t.note, t.created_at
         FROM transactions t
         JOIN categories c ON c.category_id = t.category_id
         WHERE t.txn_id = ? AND t.user_id = ?`
      )
      .get(result.lastInsertRowid, userId);

    let budgetAlert = null;
    if (type === 'expense') {
      const monthYear = txnDate.slice(0, 7);
      budgetAlert = evaluateBudgetAlert(userId, categoryId, monthYear);
    }

    return res.status(201).json({ transaction, budgetAlert });
  } catch (err) {
    console.error('Create transaction error:', err);
    return res.status(500).json({ error: 'Failed to create transaction.' });
  }
}

function updateTransaction(req, res) {
  try {
    const userId = req.user.user_id;
    const txnId = parsePositiveInt(req.params.id);
    if (!txnId) {
      return res.status(400).json({ error: 'Invalid transaction ID.' });
    }

    const existing = db
      .prepare('SELECT txn_id FROM transactions WHERE txn_id = ? AND user_id = ?')
      .get(txnId, userId);

    if (!existing) {
      return res.status(404).json({ error: 'Transaction not found.' });
    }

    const categoryId = parsePositiveInt(req.body.category_id);
    const type = req.body.type;
    const amount = parsePositiveAmount(req.body.amount);
    const paymentMode = req.body.payment_mode;
    const txnDate = req.body.txn_date;
    const note = sanitizeText(req.body.note || '', 255);

    if (!categoryId) {
      return res.status(400).json({ error: 'Valid category_id is required.' });
    }
    if (!ALLOWED_TYPES.includes(type)) {
      return res.status(400).json({ error: 'Type must be either income or expense.' });
    }
    if (amount === null) {
      return res.status(400).json({ error: 'Amount must be a positive number.' });
    }
    if (!ALLOWED_PAYMENT_MODES.includes(paymentMode)) {
      return res.status(400).json({ error: 'Invalid payment mode.' });
    }
    if (!isValidDate(txnDate)) {
      return res.status(400).json({ error: 'Valid txn_date (YYYY-MM-DD) is required.' });
    }

    const category = db
      .prepare(
        `SELECT category_id, name, type
         FROM categories
         WHERE category_id = ? AND (user_id IS NULL OR user_id = ?)`
      )
      .get(categoryId, userId);

    if (!category) {
      return res.status(404).json({ error: 'Selected category does not exist.' });
    }
    if (category.type !== type) {
      return res.status(400).json({ error: `Category "${category.name}" is for ${category.type}, not ${type}.` });
    }

    db.prepare(
      `UPDATE transactions
       SET category_id = ?, type = ?, amount = ?, payment_mode = ?, txn_date = ?, note = ?
       WHERE txn_id = ? AND user_id = ?`
    ).run(categoryId, type, amount, paymentMode, txnDate, note || null, txnId, userId);

    const transaction = db
      .prepare(
        `SELECT t.txn_id, t.user_id, t.category_id, c.name AS category_name,
                t.type, t.amount, t.payment_mode, t.txn_date, t.note, t.created_at
         FROM transactions t
         JOIN categories c ON c.category_id = t.category_id
         WHERE t.txn_id = ? AND t.user_id = ?`
      )
      .get(txnId, userId);

    let budgetAlert = null;
    if (type === 'expense') {
      budgetAlert = evaluateBudgetAlert(userId, categoryId, txnDate.slice(0, 7));
    }

    return res.status(200).json({ transaction, budgetAlert });
  } catch (err) {
    console.error('Update transaction error:', err);
    return res.status(500).json({ error: 'Failed to update transaction.' });
  }
}

function deleteTransaction(req, res) {
  try {
    const userId = req.user.user_id;
    const txnId = parsePositiveInt(req.params.id);
    if (!txnId) {
      return res.status(400).json({ error: 'Invalid transaction ID.' });
    }

    const result = db
      .prepare('DELETE FROM transactions WHERE txn_id = ? AND user_id = ?')
      .run(txnId, userId);

    if (result.changes === 0) {
      return res.status(404).json({ error: 'Transaction not found.' });
    }

    return res.status(200).json({ message: 'Transaction deleted successfully.' });
  } catch (err) {
    console.error('Delete transaction error:', err);
    return res.status(500).json({ error: 'Failed to delete transaction.' });
  }
}

module.exports = {
  getTransactions,
  createTransaction,
  updateTransaction,
  deleteTransaction
};
