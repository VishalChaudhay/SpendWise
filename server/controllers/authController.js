const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../config/db');
const { JWT_SECRET } = require('../middleware/authMiddleware');
const {
  ALLOWED_CURRENCIES,
  sanitizeText,
  isValidEmail
} = require('../middleware/validateInput');

const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';

function signToken(user) {
  return jwt.sign(
    { user_id: user.user_id, role: user.role },
    JWT_SECRET,
    { expiresIn: JWT_EXPIRES_IN }
  );
}

function register(req, res) {
  try {
    const fullName = sanitizeText(req.body.full_name, 100);
    const email = sanitizeText(req.body.email, 150).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!fullName || fullName.length < 2) {
      return res.status(400).json({ error: 'Full name must be at least 2 characters.' });
    }
    if (!isValidEmail(email)) {
      return res.status(400).json({ error: 'Please provide a valid email address.' });
    }
    if (password.length < 8) {
      return res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    }

    const existing = db.prepare('SELECT user_id FROM users WHERE LOWER(email) = LOWER(?)').get(email);
    if (existing) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = bcrypt.hashSync(password, 10);
    const result = db
      .prepare(
        `INSERT INTO users (full_name, email, password_hash, role, currency_code)
         VALUES (?, ?, ?, 'user', 'INR')`
      )
      .run(fullName, email, passwordHash);

    const user = db
      .prepare('SELECT user_id, full_name, email, role, currency_code, created_at FROM users WHERE user_id = ?')
      .get(result.lastInsertRowid);

    const token = signToken(user);
    return res.status(201).json({ token, user });
  } catch (err) {
    console.error('Register error:', err);
    return res.status(500).json({ error: 'Failed to register user.' });
  }
}

function login(req, res) {
  try {
    const email = sanitizeText(req.body.email, 150).toLowerCase();
    const password = typeof req.body.password === 'string' ? req.body.password : '';

    if (!isValidEmail(email) || !password) {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const userRow = db
      .prepare('SELECT user_id, full_name, email, password_hash, role, currency_code, created_at FROM users WHERE LOWER(email) = LOWER(?)')
      .get(email);

    if (!userRow || !bcrypt.compareSync(password, userRow.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = {
      user_id: userRow.user_id,
      full_name: userRow.full_name,
      email: userRow.email,
      role: userRow.role,
      currency_code: userRow.currency_code,
      created_at: userRow.created_at
    };

    const token = signToken(user);
    return res.status(200).json({ token, user });
  } catch (err) {
    console.error('Login error:', err);
    return res.status(500).json({ error: 'Failed to sign in.' });
  }
}

function getMe(req, res) {
  return res.status(200).json({ user: req.user });
}

function updateProfile(req, res) {
  try {
    const fullName = sanitizeText(req.body.full_name, 100);
    const currencyCode = sanitizeText(req.body.currency_code, 5).toUpperCase();
    const currentPassword = typeof req.body.current_password === 'string' ? req.body.current_password : '';
    const newPassword = typeof req.body.new_password === 'string' ? req.body.new_password : '';

    if (fullName && fullName.length < 2) {
      return res.status(400).json({ error: 'Full name must be at least 2 characters.' });
    }
    if (currencyCode && !ALLOWED_CURRENCIES.includes(currencyCode)) {
      return res.status(400).json({ error: `Unsupported currency code. Allowed: ${ALLOWED_CURRENCIES.join(', ')}` });
    }

    const existing = db
      .prepare('SELECT user_id, full_name, currency_code, password_hash FROM users WHERE user_id = ?')
      .get(req.user.user_id);

    if (!existing) {
      return res.status(404).json({ error: 'User not found.' });
    }

    let updatedHash = existing.password_hash;
    if (newPassword) {
      if (!currentPassword) {
        return res.status(400).json({ error: 'Current password is required to set a new password.' });
      }
      if (!bcrypt.compareSync(currentPassword, existing.password_hash)) {
        return res.status(401).json({ error: 'Current password is incorrect.' });
      }
      if (newPassword.length < 8) {
        return res.status(400).json({ error: 'New password must be at least 8 characters long.' });
      }
      updatedHash = bcrypt.hashSync(newPassword, 10);
    }

    const nextName = fullName || existing.full_name;
    const nextCurrency = currencyCode || existing.currency_code;

    db.prepare(
      'UPDATE users SET full_name = ?, currency_code = ?, password_hash = ? WHERE user_id = ?'
    ).run(nextName, nextCurrency, updatedHash, req.user.user_id);

    const updatedUser = db
      .prepare('SELECT user_id, full_name, email, role, currency_code, created_at FROM users WHERE user_id = ?')
      .get(req.user.user_id);

    return res.status(200).json({
      message: 'Profile updated successfully.',
      user: updatedUser
    });
  } catch (err) {
    console.error('Update profile error:', err);
    return res.status(500).json({ error: 'Failed to update profile.' });
  }
}

module.exports = {
  register,
  login,
  getMe,
  updateProfile
};
