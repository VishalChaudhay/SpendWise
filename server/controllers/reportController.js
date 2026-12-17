const db = require('../config/db');
const {
  ALLOWED_PAYMENT_MODES,
  ALLOWED_TYPES,
  isValidDate,
  isValidMonthYear,
  parsePositiveInt
} = require('../middleware/validateInput');

function buildDateAndFilterClause(userId, query) {
  const { month_year, startDate, endDate, category_id, payment_mode, type, search } = query;
  const conditions = ['t.user_id = ?'];
  const params = [userId];

  if (month_year) {
    if (!isValidMonthYear(month_year)) {
      return { error: 'Invalid month_year format (YYYY-MM).' };
    }
    conditions.push("strftime('%Y-%m', t.txn_date) = ?");
    params.push(month_year);
  } else {
    if (startDate) {
      if (!isValidDate(startDate)) {
        return { error: 'Invalid startDate format (YYYY-MM-DD).' };
      }
      conditions.push('t.txn_date >= ?');
      params.push(startDate);
    }
    if (endDate) {
      if (!isValidDate(endDate)) {
        return { error: 'Invalid endDate format (YYYY-MM-DD).' };
      }
      conditions.push('t.txn_date <= ?');
      params.push(endDate);
    }
  }

  if (type) {
    if (!ALLOWED_TYPES.includes(type)) {
      return { error: 'Invalid type filter.' };
    }
    conditions.push('t.type = ?');
    params.push(type);
  }

  if (category_id) {
    const catId = parsePositiveInt(category_id);
    if (!catId) {
      return { error: 'Invalid category_id filter.' };
    }
    conditions.push('t.category_id = ?');
    params.push(catId);
  }

  if (payment_mode) {
    if (!ALLOWED_PAYMENT_MODES.includes(payment_mode)) {
      return { error: 'Invalid payment_mode filter.' };
    }
    conditions.push('t.payment_mode = ?');
    params.push(payment_mode);
  }

  if (search && typeof search === 'string' && search.trim()) {
    const term = `%${search.trim().slice(0, 100)}%`;
    conditions.push("(LOWER(COALESCE(t.note, '')) LIKE LOWER(?) OR LOWER(c.name) LIKE LOWER(?))");
    params.push(term, term);
  }

  return { whereClause: conditions.join(' AND '), params };
}

function getSummary(req, res) {
  try {
    const userId = req.user.user_id;
    const filterResult = buildDateAndFilterClause(userId, req.query);
    if (filterResult.error) {
      return res.status(400).json({ error: filterResult.error });
    }

    const { whereClause, params } = filterResult;

    const totals = db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE 0 END), 0) AS total_income,
           COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END), 0) AS total_expenses,
           COUNT(*) AS transaction_count
         FROM transactions t
         JOIN categories c ON c.category_id = t.category_id
         WHERE ${whereClause}`
      )
      .get(...params);

    const totalIncome = Number(totals.total_income || 0);
    const totalExpenses = Number(totals.total_expenses || 0);
    const netSavings = Math.round((totalIncome - totalExpenses) * 100) / 100;

    const categoryRows = db
      .prepare(
        `SELECT
           c.category_id,
           c.name AS category_name,
           t.type,
           COALESCE(SUM(t.amount), 0) AS total_amount,
           COUNT(*) AS txn_count
         FROM transactions t
         JOIN categories c ON c.category_id = t.category_id
         WHERE ${whereClause}
         GROUP BY c.category_id, c.name, t.type
         ORDER BY total_amount DESC`
      )
      .all(...params);

    const categoryBreakdown = categoryRows.map((row) => {
      const denom = row.type === 'expense' ? totalExpenses : totalIncome;
      const share = denom > 0 ? Math.round((Number(row.total_amount) / denom) * 1000) / 10 : 0;
      return {
        category_id: row.category_id,
        category_name: row.category_name,
        type: row.type,
        total_amount: Number(row.total_amount),
        txn_count: row.txn_count,
        percent_share: share
      };
    });

    // Trend series grouped by date (or month if span > 45 days)
    const spanRow = db
      .prepare(
        `SELECT MIN(t.txn_date) AS min_date, MAX(t.txn_date) AS max_date
         FROM transactions t
         JOIN categories c ON c.category_id = t.category_id
         WHERE ${whereClause}`
      )
      .get(...params);

    let groupExpr = 't.txn_date';
    if (spanRow && spanRow.min_date && spanRow.max_date) {
      const diffMs = new Date(spanRow.max_date) - new Date(spanRow.min_date);
      const diffDays = diffMs / (1000 * 60 * 60 * 24);
      if (diffDays > 45) {
        groupExpr = "strftime('%Y-%m', t.txn_date)";
      }
    }

    const trendSeries = db
      .prepare(
        `SELECT
           ${groupExpr} AS period,
           COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE 0 END), 0) AS income,
           COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END), 0) AS expense
         FROM transactions t
         JOIN categories c ON c.category_id = t.category_id
         WHERE ${whereClause}
         GROUP BY ${groupExpr}
         ORDER BY period ASC`
      )
      .all(...params);

    return res.status(200).json({
      total_income: totalIncome,
      total_expenses: totalExpenses,
      net_savings: netSavings,
      transaction_count: totals.transaction_count,
      category_breakdown: categoryBreakdown,
      trend_series: trendSeries
    });
  } catch (err) {
    console.error('Report summary error:', err);
    return res.status(500).json({ error: 'Failed to generate report summary.' });
  }
}

function escapeCsvField(value) {
  if (value === null || value === undefined) return '';
  let str = String(value);
  // Mitigate CSV formula injection in spreadsheet apps
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function exportCsv(req, res) {
  try {
    const userId = req.user.user_id;
    const filterResult = buildDateAndFilterClause(userId, req.query);
    if (filterResult.error) {
      return res.status(400).json({ error: filterResult.error });
    }

    const { whereClause, params } = filterResult;

    const rows = db
      .prepare(
        `SELECT t.txn_id, t.txn_date, t.type, c.name AS category_name,
                t.amount, t.payment_mode, t.note
         FROM transactions t
         JOIN categories c ON c.category_id = t.category_id
         WHERE ${whereClause}
         ORDER BY t.txn_date DESC, t.txn_id DESC`
      )
      .all(...params);

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="spendwise-transactions.csv"');

    // UTF-8 BOM for Excel compatibility
    res.write('\uFEFF');
    res.write('ID,Date,Type,Category,Amount,Payment Mode,Note\r\n');

    for (const row of rows) {
      const line = [
        escapeCsvField(row.txn_id),
        escapeCsvField(row.txn_date),
        escapeCsvField(row.type),
        escapeCsvField(row.category_name),
        escapeCsvField(Number(row.amount).toFixed(2)),
        escapeCsvField(row.payment_mode),
        escapeCsvField(row.note || '')
      ].join(',');
      res.write(`${line}\r\n`);
    }

    return res.end();
  } catch (err) {
    console.error('Export CSV error:', err);
    return res.status(500).json({ error: 'Failed to export transactions.' });
  }
}

module.exports = {
  getSummary,
  exportCsv
};
