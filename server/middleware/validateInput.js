const ALLOWED_PAYMENT_MODES = ['UPI', 'Cash', 'Debit Card', 'Credit Card', 'Net Banking'];
const ALLOWED_TYPES = ['income', 'expense'];
const ALLOWED_CURRENCIES = ['INR', 'USD', 'EUR', 'GBP', 'JPY', 'AUD', 'CAD', 'SGD'];

function sanitizeText(value, maxLength = 255) {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLength);
}

function isValidEmail(email) {
  if (typeof email !== 'string') return false;
  const trimmed = email.trim();
  return trimmed.length <= 150 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

function isValidDate(dateStr) {
  if (typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

function isValidMonthYear(monthStr) {
  if (typeof monthStr !== 'string' || !/^\d{4}-\d{2}$/.test(monthStr)) {
    return false;
  }
  const month = Number(monthStr.slice(5, 7));
  return month >= 1 && month <= 12;
}

function parsePositiveAmount(value) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) {
    return null;
  }
  return Math.round(num * 100) / 100;
}

function parsePositiveInt(value) {
  const num = Number(value);
  if (!Number.isInteger(num) || num <= 0) {
    return null;
  }
  return num;
}

module.exports = {
  ALLOWED_PAYMENT_MODES,
  ALLOWED_TYPES,
  ALLOWED_CURRENCIES,
  sanitizeText,
  isValidEmail,
  isValidDate,
  isValidMonthYear,
  parsePositiveAmount,
  parsePositiveInt
};
