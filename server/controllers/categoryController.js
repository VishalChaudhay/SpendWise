const db = require('../config/db');
const { ALLOWED_TYPES, sanitizeText, parsePositiveInt } = require('../middleware/validateInput');

function getCategories(req, res) {
  try {
    const userId = req.user.user_id;
    const typeFilter = req.query.type;

    if (typeFilter && !ALLOWED_TYPES.includes(typeFilter)) {
      return res.status(400).json({ error: 'Invalid category type filter.' });
    }

    let query = `
      SELECT category_id, user_id, name, type, is_default
      FROM categories
      WHERE (user_id IS NULL OR user_id = ?)
    `;
    const params = [userId];

    if (typeFilter) {
      query += ' AND type = ?';
      params.push(typeFilter);
    }

    query += ' ORDER BY type ASC, is_default DESC, name ASC';

    const categories = db.prepare(query).all(...params);
    return res.status(200).json({ categories });
  } catch (err) {
    console.error('Get categories error:', err);
    return res.status(500).json({ error: 'Failed to fetch categories.' });
  }
}

function createCategory(req, res) {
  try {
    const userId = req.user.user_id;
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
        `SELECT category_id FROM categories
         WHERE (user_id IS NULL OR user_id = ?) AND LOWER(name) = LOWER(?) AND type = ?`
      )
      .get(userId, name, type);

    if (duplicate) {
      return res.status(409).json({ error: `A ${type} category named "${name}" already exists.` });
    }

    const result = db
      .prepare('INSERT INTO categories (user_id, name, type, is_default) VALUES (?, ?, ?, 0)')
      .run(userId, name, type);

    const category = db
      .prepare('SELECT category_id, user_id, name, type, is_default FROM categories WHERE category_id = ?')
      .get(result.lastInsertRowid);

    return res.status(201).json({ category });
  } catch (err) {
    console.error('Create category error:', err);
    return res.status(500).json({ error: 'Failed to create category.' });
  }
}

function updateCategory(req, res) {
  try {
    const userId = req.user.user_id;
    const categoryId = parsePositiveInt(req.params.id);
    if (!categoryId) {
      return res.status(400).json({ error: 'Invalid category ID.' });
    }

    const existing = db
      .prepare('SELECT category_id, user_id, name, type, is_default FROM categories WHERE category_id = ?')
      .get(categoryId);

    if (!existing) {
      return res.status(404).json({ error: 'Category not found.' });
    }
    if (existing.is_default || existing.user_id === null) {
      return res.status(403).json({ error: 'Global default categories cannot be modified by users.' });
    }
    if (existing.user_id !== userId) {
      return res.status(404).json({ error: 'Category not found.' });
    }

    const name = sanitizeText(req.body.name, 60);
    if (!name || name.length < 2) {
      return res.status(400).json({ error: 'Category name must be at least 2 characters.' });
    }

    const duplicate = db
      .prepare(
        `SELECT category_id FROM categories
         WHERE (user_id IS NULL OR user_id = ?) AND LOWER(name) = LOWER(?) AND type = ? AND category_id != ?`
      )
      .get(userId, name, existing.type, categoryId);

    if (duplicate) {
      return res.status(409).json({ error: `A ${existing.type} category named "${name}" already exists.` });
    }

    db.prepare('UPDATE categories SET name = ? WHERE category_id = ? AND user_id = ?').run(name, categoryId, userId);

    const updated = db
      .prepare('SELECT category_id, user_id, name, type, is_default FROM categories WHERE category_id = ?')
      .get(categoryId);

    return res.status(200).json({ category: updated });
  } catch (err) {
    console.error('Update category error:', err);
    return res.status(500).json({ error: 'Failed to update category.' });
  }
}

function deleteCategory(req, res) {
  try {
    const userId = req.user.user_id;
    const categoryId = parsePositiveInt(req.params.id);
    if (!categoryId) {
      return res.status(400).json({ error: 'Invalid category ID.' });
    }

    const existing = db
      .prepare('SELECT category_id, user_id, is_default FROM categories WHERE category_id = ?')
      .get(categoryId);

    if (!existing) {
      return res.status(404).json({ error: 'Category not found.' });
    }
    if (existing.is_default || existing.user_id === null) {
      return res.status(403).json({ error: 'Global default categories cannot be deleted.' });
    }
    if (existing.user_id !== userId) {
      return res.status(404).json({ error: 'Category not found.' });
    }

    const linkedTxn = db
      .prepare('SELECT txn_id FROM transactions WHERE category_id = ? AND user_id = ? LIMIT 1')
      .get(categoryId, userId);

    if (linkedTxn) {
      return res.status(409).json({
        error: 'Cannot delete this category because it has linked transactions. Reassign or delete those transactions first.'
      });
    }

    db.prepare('DELETE FROM categories WHERE category_id = ? AND user_id = ?').run(categoryId, userId);
    return res.status(200).json({ message: 'Category deleted successfully.' });
  } catch (err) {
    console.error('Delete category error:', err);
    return res.status(500).json({ error: 'Failed to delete category.' });
  }
}

module.exports = {
  getCategories,
  createCategory,
  updateCategory,
  deleteCategory
};
