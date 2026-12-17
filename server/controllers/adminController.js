const db = require('../config/db');
const { ALLOWED_TYPES, sanitizeText, parsePositiveInt } = require('../middleware/validateInput');

function getUsers(req, res) {
  try {
    const users = db
      .prepare(
        `SELECT
           u.user_id,
           u.full_name,
           u.email,
           u.role,
           u.currency_code,
           u.created_at,
           COUNT(t.txn_id) AS txn_count,
           COALESCE(SUM(CASE WHEN t.type = 'income' THEN t.amount ELSE 0 END), 0) AS total_income,
           COALESCE(SUM(CASE WHEN t.type = 'expense' THEN t.amount ELSE 0 END), 0) AS total_expenses
         FROM users u
         LEFT JOIN transactions t ON t.user_id = u.user_id
         GROUP BY u.user_id
         ORDER BY u.created_at DESC`
      )
      .all();

    return res.status(200).json({ users });
  } catch (err) {
    console.error('Admin getUsers error:', err);
    return res.status(500).json({ error: 'Failed to fetch users.' });
  }
}

function createDefaultCategory(req, res) {
  try {
    const name = sanitizeText(req.body.name, 60);
    const type = req.body.type;

    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Category name must be at least 2 characters.' });
    }
    if (!ALLOWED_TYPES.includes(type)) {
      return res.status(400).json({ error: 'Category type must be income or expense.' });
    }

    const duplicate = db
      .prepare(
        'SELECT category_id FROM categories WHERE user_id IS NULL AND LOWER(name) = LOWER(?) AND type = ?'
      )
      .get(name, type);

    if (duplicate) {
      return res.status(409).json({ error: `Default ${type} category "${name}" already exists.` });
    }

    const result = db
      .prepare('INSERT INTO categories (user_id, name, type, is_default) VALUES (NULL, ?, ?, 1)')
      .run(name, type);

    const category = db
      .prepare('SELECT category_id, user_id, name, type, is_default FROM categories WHERE category_id = ?')
      .get(result.lastInsertRowid);

    return res.status(201).json({ category });
  } catch (err) {
    console.error('Admin createDefaultCategory error:', err);
    return res.status(500).json({ error: 'Failed to create default category.' });
  }
}

function updateDefaultCategory(req, res) {
  try {
    const categoryId = parsePositiveInt(req.params.id);
    if (!categoryId) {
      return res.status(400).json({ error: 'Invalid category ID.' });
    }

    const existing = db
      .prepare('SELECT category_id, type FROM categories WHERE category_id = ? AND user_id IS NULL AND is_default = 1')
      .get(categoryId);

    if (!existing) {
      return res.status(404).json({ error: 'Global default category not found.' });
    }

    const name = sanitizeText(req.body.name, 60);
    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Category name must be at least 2 characters.' });
    }

    const duplicate = db
      .prepare(
        'SELECT category_id FROM categories WHERE user_id IS NULL AND LOWER(name) = LOWER(?) AND type = ? AND category_id != ?'
      )
      .get(name, existing.type, categoryId);

    if (duplicate) {
      return res.status(409).json({ error: `Default ${existing.type} category "${name}" already exists.` });
    }

    db.prepare('UPDATE categories SET name = ? WHERE category_id = ? AND user_id IS NULL').run(name, categoryId);

    const category = db
      .prepare('SELECT category_id, user_id, name, type, is_default FROM categories WHERE category_id = ?')
      .get(categoryId);

    return res.status(200).json({ category });
  } catch (err) {
    console.error('Admin updateDefaultCategory error:', err);
    return res.status(500).json({ error: 'Failed to update default category.' });
  }
}

module.exports = {
  getUsers,
  createDefaultCategory,
  updateDefaultCategory
};
