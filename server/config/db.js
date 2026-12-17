const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');

const rawDbPath = process.env.DB_PATH || path.join(__dirname, '..', '..', 'data', 'spendwise.db');
const dbPath = path.isAbsolute(rawDbPath) ? rawDbPath : path.resolve(process.cwd(), rawDbPath);
const dbDir = path.dirname(dbPath);

if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

const db = new Database(dbPath);

// Enforce foreign key constraints and use WAL mode for reliability
db.pragma('foreign_keys = ON');
db.pragma('journal_mode = WAL');

/**
 * Initialize SQLite schema, indexes, and seed data idempotently.
 */
function initializeDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      user_id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name VARCHAR(100) NOT NULL,
      email VARCHAR(150) NOT NULL UNIQUE,
      password_hash VARCHAR(255) NOT NULL,
      role VARCHAR(10) NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
      currency_code VARCHAR(5) NOT NULL DEFAULT 'INR',
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS categories (
      category_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NULL,
      name VARCHAR(60) NOT NULL,
      type VARCHAR(10) NOT NULL CHECK (type IN ('income', 'expense')),
      is_default BOOLEAN NOT NULL DEFAULT 0,
      FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS transactions (
      txn_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      category_id INTEGER NOT NULL,
      type VARCHAR(10) NOT NULL CHECK (type IN ('income', 'expense')),
      amount DECIMAL(10,2) NOT NULL CHECK (amount > 0),
      payment_mode VARCHAR(25) NOT NULL CHECK (payment_mode IN ('UPI', 'Cash', 'Debit Card', 'Credit Card', 'Net Banking')),
      txn_date DATE NOT NULL,
      note VARCHAR(255),
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
      FOREIGN KEY (category_id) REFERENCES categories(category_id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS budgets (
      budget_id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      category_id INTEGER NOT NULL,
      monthly_limit DECIMAL(10,2) NOT NULL CHECK (monthly_limit > 0),
      month_year CHAR(7) NOT NULL,
      UNIQUE (user_id, category_id, month_year),
      FOREIGN KEY (user_id) REFERENCES users(user_id) ON DELETE CASCADE,
      FOREIGN KEY (category_id) REFERENCES categories(category_id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_txn_user_date ON transactions (user_id, txn_date);
    CREATE INDEX IF NOT EXISTS idx_txn_user_cat_date ON transactions (user_id, category_id, txn_date);
  `);

  seedDefaultCategories();
  seedDemoAdmin();
}

function seedDefaultCategories() {
  const defaultIncome = ['Salary', 'Allowance', 'Freelance', 'Scholarship', 'Other Income'];
  const defaultExpense = [
    'Food',
    'Rent',
    'Travel',
    'Utilities',
    'Academics',
    'Entertainment',
    'Groceries',
    'Other Expense'
  ];

  const existsStmt = db.prepare(
    'SELECT category_id FROM categories WHERE user_id IS NULL AND LOWER(name) = LOWER(?) AND type = ?'
  );
  const insertStmt = db.prepare(
    'INSERT INTO categories (user_id, name, type, is_default) VALUES (NULL, ?, ?, 1)'
  );

  const seedMany = db.transaction((items, type) => {
    for (const name of items) {
      const existing = existsStmt.get(name, type);
      if (!existing) {
        insertStmt.run(name, type);
      }
    }
  });

  seedMany(defaultIncome, 'income');
  seedMany(defaultExpense, 'expense');
}

function seedDemoAdmin() {
  const adminEmail = 'admin@spendwise.app';
  const existing = db.prepare('SELECT user_id FROM users WHERE email = ?').get(adminEmail);
  if (!existing) {
    const passwordHash = bcrypt.hashSync('Admin@1234', 10);
    db.prepare(
      `INSERT INTO users (full_name, email, password_hash, role, currency_code)
       VALUES (?, ?, ?, 'admin', 'INR')`
    ).run('SpendWise Admin', adminEmail, passwordHash);
  }
}

initializeDatabase();

module.exports = db;
