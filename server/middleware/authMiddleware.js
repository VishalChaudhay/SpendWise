const jwt = require('jsonwebtoken');
const db = require('../config/db');

const JWT_SECRET = process.env.JWT_SECRET || 'spendwise-dev-secret-change-in-production';

/**
 * Verify JWT from Authorization Bearer header and attach current user to req.user.
 */
function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const user = db
      .prepare('SELECT user_id, full_name, email, role, currency_code, created_at FROM users WHERE user_id = ?')
      .get(decoded.user_id);

    if (!user) {
      return res.status(401).json({ error: 'Session is invalid. Please sign in again.' });
    }

    req.user = user;
    return next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token. Please sign in again.' });
  }
}

/**
 * Restrict route access to admin users only.
 */
function requireAdmin(req, res, next) {
  if (!req.user || req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Forbidden: Administrator access required.' });
  }
  return next();
}

module.exports = {
  JWT_SECRET,
  authenticateToken,
  requireAdmin
};
