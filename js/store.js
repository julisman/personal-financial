// Dompet — persistence layer. Loads and saves state under localStorage key dompet:v1.

import { validateTransaction } from './logic.js';

export const STORAGE_KEY = 'dompet:v1';

export function emptyState() {
  return { version: 1, transactions: [], budgets: {} };
}

function saneTransaction(t) {
  return t && typeof t === 'object' && typeof t.id === 'string'
    && (t.type === 'income' || t.type === 'expense')
    && Number.isInteger(t.amount) && t.amount > 0
    && typeof t.category === 'string' && t.category.trim() !== ''
    && typeof t.date === 'string'
    && validateTransaction(t).ok;
}

function saneBudgets(b) {
  if (!b || typeof b !== 'object' || Array.isArray(b)) return {};
  const out = {};
  for (const [k, v] of Object.entries(b)) {
    if (Number.isInteger(v) && v > 0) out[k] = v;
  }
  return out;
}

export function loadState() {
  let raw = null;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    return emptyState();
  }
  if (!raw) return emptyState();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return emptyState();
  }
  if (!data || typeof data !== 'object' || !Array.isArray(data.transactions)) {
    return emptyState();
  }
  return {
    version: 1,
    transactions: data.transactions.filter(saneTransaction),
    budgets: saneBudgets(data.budgets),
  };
}

export function saveState(state) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage full or unavailable; state stays in memory.
  }
}