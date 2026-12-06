// Dompet — pure functions. No environment access, no side effects.

const MONTH_RE = /^\d{4}-\d{2}$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function groupDots(digits) {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function formatIDR(n) {
  const value = Math.trunc(Number(n) || 0);
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  return `${sign}Rp ${groupDots(String(abs))}`;
}

export function parseAmount(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? Math.trunc(v) : 0;
  const digits = String(v ?? '').replace(/\D/g, '');
  return digits === '' ? 0 : parseInt(digits, 10);
}

export function monthKey(date) {
  return String(date ?? '').slice(0, 7);
}

export function filterByMonth(txs, key) {
  return (txs || []).filter((t) => monthKey(t.date) === key);
}

export function summarize(txs) {
  let income = 0;
  let expense = 0;
  for (const t of txs || []) {
    if (t.type === 'income') income += t.amount;
    else if (t.type === 'expense') expense += t.amount;
  }
  return { income, expense, balance: income - expense };
}

export function byCategory(txs, type = 'expense') {
  const totals = new Map();
  let grand = 0;
  for (const t of txs || []) {
    if (t.type !== type) continue;
    totals.set(t.category, (totals.get(t.category) || 0) + t.amount);
    grand += t.amount;
  }
  const rows = [...totals.entries()].map(([category, total]) => ({
    category,
    total,
    percent: grand === 0 ? 0 : Math.round((total * 100) / grand),
  }));
  rows.sort((a, b) => b.total - a.total || (a.category < b.category ? -1 : a.category > b.category ? 1 : 0));
  return rows;
}

export function budgetStatus(budgets, txs) {
  const spentBy = new Map();
  for (const t of txs || []) {
    if (t.type !== 'expense') continue;
    spentBy.set(t.category, (spentBy.get(t.category) || 0) + t.amount);
  }
  const rows = Object.keys(budgets || {})
    .sort()
    .map((category) => {
      const limit = budgets[category];
      const spent = spentBy.get(category) || 0;
      return {
        category,
        limit,
        spent,
        remaining: limit - spent,
        percent: limit === 0 ? 0 : Math.round((spent * 100) / limit),
        over: spent > limit,
      };
    });
  return rows;
}

function isRealDate(dateStr) {
  const m = DATE_RE.exec(dateStr);
  if (!m) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1) return false;
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day;
}

export function validateTransaction(input) {
  const errors = {};
  const t = input || {};

  if (t.type !== 'income' && t.type !== 'expense') {
    errors.type = 'Type must be income or expense.';
  }

  const amount = typeof t.amount === 'number' ? t.amount : Number(String(t.amount ?? '').trim());
  if (!Number.isInteger(amount) || amount <= 0) {
    errors.amount = 'Amount must be a whole number greater than 0.';
  }

  if (typeof t.category !== 'string' || t.category.trim() === '') {
    errors.category = 'Category is required.';
  }

  if (typeof t.date !== 'string' || !isRealDate(t.date)) {
    errors.date = 'Date must be a real calendar date as YYYY-MM-DD.';
  }

  return { ok: Object.keys(errors).length === 0, errors };
}

function csvField(value) {
  const s = String(value ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

export function toCSV(txs) {
  const sorted = [...(txs || [])].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const lines = ['date,type,category,amount,note'];
  for (const t of sorted) {
    lines.push([t.date, t.type, csvField(t.category), t.amount, csvField(t.note)].join(','));
  }
  return lines.join('\n');
}

export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'File is not valid JSON.' };
  }
  if (typeof data !== 'object' || data === null || Array.isArray(data)) {
    return { ok: false, error: 'Backup must be a JSON object.' };
  }
  if (data.version !== 1) {
    return { ok: false, error: 'Unsupported backup version (expected 1).' };
  }
  if (!Array.isArray(data.transactions)) {
    return { ok: false, error: 'Missing transactions array.' };
  }
  for (const t of data.transactions) {
    const v = validateTransaction(t);
    if (!v.ok) {
      return { ok: false, error: 'One or more transactions are invalid: ' + Object.entries(v.errors).map(([k, msg]) => `${k}: ${msg}`).join('; ') };
    }
  }
  if (typeof data.budgets !== 'object' || data.budgets === null || Array.isArray(data.budgets)) {
    return { ok: false, error: 'Missing budgets object.' };
  }
  return { ok: true, data: { version: 1, transactions: data.transactions, budgets: data.budgets } };
}

export const EXPENSE_CATEGORIES = ['Food', 'Transport', 'Bills', 'Shopping', 'Health', 'Entertainment', 'Education', 'Other'];
export const INCOME_CATEGORIES = ['Salary', 'Freelance', 'Gift', 'Other'];

export function todayKey() {
  const d = new Date();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

export function newId() {
  return 't_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
}

export { MONTH_RE };