// Dompet — UI: rendering, events, navigation, service worker registration.
// All money maths, formatting and validation go through js/logic.js.

import {
  formatIDR, parseAmount, monthKey, filterByMonth, summarize,
  byCategory, budgetStatus, validateTransaction, toCSV, parseBackup,
  EXPENSE_CATEGORIES, INCOME_CATEGORIES, todayKey, newId,
} from './logic.js';
import { loadState, saveState, emptyState } from './store.js';

const APP_VERSION = '1.0.0';
const VIEWS = ['home', 'transactions', 'budgets', 'settings'];

// ---------- state ----------
let state = loadState();
let selectedMonth = monthKey(todayKey());
let activeFilter = 'all';
let editingId = null;      // null = adding
let sheetType = 'expense'; // type shown in the sheet

const $ = (id) => document.getElementById(id);

function persist() {
  saveState(state);
}

// ---------- routing ----------
function currentView() {
  const m = /^#\/(\w+)/.exec(location.hash);
  return m && VIEWS.includes(m[1]) ? m[1] : 'home';
}

function navigate(view) {
  const target = `#/${view}`;
  if (location.hash !== target) location.hash = target;
  else render();
}

window.addEventListener('hashchange', () => render());

// ---------- month switcher ----------
function shiftMonth(delta) {
  const [y, m] = selectedMonth.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  selectedMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  render();
}

function monthTitle(key) {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' });
}

// ---------- rendering ----------
function render() {
  const view = currentView();
  for (const v of VIEWS) {
    $('view-' + v).classList.toggle('active', v === view);
    const tab = $('tab-' + v);
    if (v === view) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  $('fab-add').hidden = !(view === 'home' || view === 'transactions');
  $('month-switcher').style.visibility = view === 'settings' ? 'hidden' : 'visible';
  $('month-label').textContent = monthTitle(selectedMonth);

  const monthTxs = filterByMonth(state.transactions, selectedMonth);

  if (view === 'home') renderHome(monthTxs);
  if (view === 'transactions') renderTransactions(monthTxs);
  if (view === 'budgets') renderBudgets(monthTxs);
}

function renderHome(monthTxs) {
  const s = summarize(monthTxs);
  $('home-balance').textContent = formatIDR(s.balance);
  $('home-income').textContent = formatIDR(s.income);
  $('home-expense').textContent = formatIDR(s.expense);

  const cats = byCategory(monthTxs, 'expense');
  const catBox = $('home-categories');
  catBox.textContent = '';
  if (cats.length === 0) {
    catBox.innerHTML = '<p class="hint">No expenses this month.</p>';
  } else {
    for (const c of cats) {
      const row = document.createElement('div');
      row.className = 'cat-row';
      const head = document.createElement('div');
      head.className = 'cat-head';
      const name = document.createElement('span');
      name.className = 'cat-name';
      name.textContent = `${c.category} (${c.percent}%)`;
      const amt = document.createElement('span');
      amt.className = 'cat-amt';
      amt.textContent = formatIDR(c.total);
      head.append(name, amt);
      const bar = document.createElement('div');
      bar.className = 'bar';
      const fill = document.createElement('div');
      fill.className = 'bar-fill';
      fill.style.width = Math.min(100, c.percent) + '%';
      bar.appendChild(fill);
      row.append(head, bar);
      catBox.appendChild(row);
    }
  }

  const recent = $('home-recent');
  recent.textContent = '';
  if (monthTxs.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.innerHTML = '<p><strong>No transactions yet this month.</strong></p><p>Tap the + button to add your first income or expense.</p>';
    recent.appendChild(empty);
    return;
  }
  const newest = [...monthTxs]
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt))
    .slice(0, 5);
  for (const t of newest) recent.appendChild(txRow(t));
}

function txRow(t) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'tx-row';
  const main = document.createElement('span');
  main.className = 'tx-main';
  const cat = document.createElement('span');
  cat.className = 'tx-cat';
  cat.textContent = t.category;
  main.appendChild(cat);
  if (t.note) {
    const note = document.createElement('span');
    note.className = 'tx-note';
    note.textContent = t.note;
    main.appendChild(note);
  }
  const amt = document.createElement('span');
  amt.className = 'tx-amount ' + t.type;
  amt.textContent = (t.type === 'income' ? '+' : '-') + formatIDR(t.amount);
  btn.append(main, amt);
  btn.addEventListener('click', () => openSheet(t.id));
  return btn;
}

function renderTransactions(monthTxs) {
  const box = $('tx-list');
  box.textContent = '';
  const visible = monthTxs.filter((t) => activeFilter === 'all' || t.type === activeFilter);
  if (visible.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'empty-state';
    empty.innerHTML = '<p><strong>Nothing here.</strong></p><p>No transactions match this month and filter.</p>';
    box.appendChild(empty);
    return;
  }
  const sorted = [...visible].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt));
  let lastDate = null;
  for (const t of sorted) {
    if (t.date !== lastDate) {
      lastDate = t.date;
      const label = document.createElement('p');
      label.className = 'tx-group-label';
      label.textContent = new Date(t.date + 'T00:00:00').toLocaleDateString('en-GB', {
        weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
      });
      box.appendChild(label);
    }
    box.appendChild(txRow(t));
  }
}

function renderBudgets(monthTxs) {
  const box = $('budget-list');
  box.textContent = '';
  const cats = [...EXPENSE_CATEGORIES];
  for (const extra of Object.keys(state.budgets)) {
    if (!cats.includes(extra)) cats.push(extra);
  }
  const statusBy = new Map(budgetStatus(state.budgets, monthTxs).map((r) => [r.category, r]));
  for (const category of cats) {
    const row = document.createElement('div');
    row.className = 'budget-row';

    const head = document.createElement('div');
    head.className = 'budget-head';
    const name = document.createElement('span');
    name.className = 'budget-cat';
    name.textContent = category;
    const input = document.createElement('input');
    input.className = 'budget-input';
    input.type = 'text';
    input.inputMode = 'numeric';
    input.setAttribute('aria-label', `Monthly limit for ${category}`);
    const current = state.budgets[category];
    input.value = current ? formatIDR(current).replace('Rp ', '') : '';
    input.placeholder = 'No limit';
    input.addEventListener('change', () => {
      const value = parseAmount(input.value);
      if (value === 0) delete state.budgets[category];
      else state.budgets[category] = value;
      persist();
      render();
    });
    head.append(name, input);
    row.appendChild(head);

    const st = statusBy.get(category);
    if (st && st.limit > 0) {
      const meta = document.createElement('p');
      meta.className = 'budget-meta';
      meta.textContent = `${formatIDR(st.spent)} of ${formatIDR(st.limit)} (${st.percent}%)`;
      row.appendChild(meta);
      const bar = document.createElement('div');
      bar.className = 'bar';
      const fill = document.createElement('div');
      fill.className = 'bar-fill';
      if (st.over) fill.classList.add('over');
      else if (st.percent >= 80) fill.classList.add('warn');
      fill.style.width = Math.min(100, st.percent) + '%';
      bar.appendChild(fill);
      row.appendChild(bar);
      const remaining = document.createElement('p');
      remaining.className = 'budget-meta';
      if (st.over) {
        remaining.classList.add('budget-over');
        remaining.textContent = `Over budget by ${formatIDR(st.spent - st.limit)}`;
      } else {
        remaining.classList.add('budget-remaining');
        remaining.textContent = `${formatIDR(st.remaining)} remaining`;
      }
      row.appendChild(remaining);
    }
    box.appendChild(row);
  }
}

// ---------- bottom sheet (add / edit) ----------
function fillCategories() {
  const sel = $('f-category');
  sel.textContent = '';
  const list = sheetType === 'income' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
  for (const c of list) {
    const opt = document.createElement('option');
    opt.value = c;
    opt.textContent = c;
    sel.appendChild(opt);
  }
}

function setSheetType(type) {
  sheetType = type;
  $('type-expense').setAttribute('aria-pressed', String(type === 'expense'));
  $('type-income').setAttribute('aria-pressed', String(type === 'income'));
  fillCategories();
}

function clearErrors() {
  for (const k of ['type', 'amount', 'category', 'date']) $('err-' + k).textContent = '';
}

function openSheet(txId = null) {
  editingId = txId;
  clearErrors();
  if (txId) {
    const t = state.transactions.find((x) => x.id === txId);
    if (!t) return;
    $('sheet-title').textContent = 'Edit transaction';
    setSheetType(t.type);
    $('f-amount').value = formatIDR(t.amount).replace('Rp ', '');
    $('f-category').value = t.category;
    $('f-date').value = t.date;
    $('f-note').value = t.note || '';
    $('btn-delete-tx').hidden = false;
  } else {
    $('sheet-title').textContent = 'Add transaction';
    setSheetType('expense');
    $('f-amount').value = '';
    $('f-date').value = todayKey();
    $('f-note').value = '';
    $('btn-delete-tx').hidden = true;
  }
  $('sheet-backdrop').hidden = false;
  $('tx-sheet').hidden = false;
  $('f-amount').focus();
}

function closeSheet() {
  $('sheet-backdrop').hidden = true;
  $('tx-sheet').hidden = true;
  editingId = null;
}

function saveFromSheet() {
  clearErrors();
  const input = {
    type: sheetType,
    amount: parseAmount($('f-amount').value),
    category: $('f-category').value.trim(),
    date: $('f-date').value,
    note: $('f-note').value.trim(),
  };
  const result = validateTransaction(input);
  if (!result.ok) {
    for (const [field, message] of Object.entries(result.errors)) {
      const el = $('err-' + field);
      if (el) el.textContent = message;
    }
    return; // nothing is saved while invalid
  }
  if (editingId) {
    const t = state.transactions.find((x) => x.id === editingId);
    if (t) Object.assign(t, { type: input.type, amount: input.amount, category: input.category, date: input.date, note: input.note });
  } else {
    state.transactions.push({
      id: newId(),
      type: input.type,
      amount: input.amount,
      category: input.category,
      date: input.date,
      note: input.note,
      createdAt: Date.now(),
    });
  }
  persist();
  selectedMonth = monthKey(input.date); // make the saved transaction visible
  closeSheet();
  render();
}

function deleteFromSheet() {
  if (!editingId) return;
  const t = state.transactions.find((x) => x.id === editingId);
  if (!t) return;
  if (!confirm(`Delete this ${t.type} of ${formatIDR(t.amount)} in ${t.category}?`)) return;
  state.transactions = state.transactions.filter((x) => x.id !== editingId);
  persist();
  closeSheet();
  render();
}

// Live thousands separators while typing.
function onAmountInput(e) {
  const el = e.target;
  const digits = String(el.value).replace(/\D/g, '');
  const formatted = digits === '' ? '' : formatIDR(parseInt(digits, 10)).replace('Rp ', '');
  if (el.value !== formatted) {
    const pos = el.selectionStart;
    const before = el.value.length;
    el.value = formatted;
    const diff = formatted.length - before;
    el.setSelectionRange(Math.max(0, pos + diff), Math.max(0, pos + diff));
  }
}

// ---------- settings actions ----------
function todayFile() {
  return todayKey();
}

function download(filename, text, mime) {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function settingsMessage(text) {
  $('settings-message').textContent = text;
}

function exportBackup() {
  download(`dompet-backup-${todayFile()}.json`, JSON.stringify(state, null, 2), 'application/json');
  settingsMessage('Backup exported.');
}

function exportCSV() {
  download(`dompet-${todayFile()}.csv`, toCSV(state.transactions), 'text/csv');
  settingsMessage('CSV exported.');
}

function importBackup(text) {
  const result = parseBackup(text);
  if (!result.ok) {
    settingsMessage('Import failed: ' + result.error);
    return;
  }
  if (!confirm(`Replace all current data with the backup (${result.data.transactions.length} transactions)?`)) {
    settingsMessage('Import cancelled.');
    return;
  }
  state = { version: 1, transactions: result.data.transactions, budgets: result.data.budgets };
  persist();
  settingsMessage('Backup imported.');
  render();
}

function deleteAll() {
  if (!confirm('Delete ALL transactions and budgets? This cannot be undone.')) return;
  state = emptyState();
  persist();
  settingsMessage('All data deleted.');
  render();
}

// ---------- wiring ----------
function wire() {
  $('month-prev').addEventListener('click', () => shiftMonth(-1));
  $('month-next').addEventListener('click', () => shiftMonth(1));

  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => navigate(tab.dataset.view));
  });

  document.querySelectorAll('.chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      activeFilter = chip.dataset.filter;
      document.querySelectorAll('.chip').forEach((c) => c.setAttribute('aria-pressed', String(c === chip)));
      render();
    });
  });

  $('fab-add').addEventListener('click', () => openSheet(null));
  $('btn-cancel').addEventListener('click', closeSheet);
  $('sheet-backdrop').addEventListener('click', closeSheet);
  $('btn-delete-tx').addEventListener('click', deleteFromSheet);
  $('type-expense').addEventListener('click', () => setSheetType('expense'));
  $('type-income').addEventListener('click', () => setSheetType('income'));
  $('tx-form').addEventListener('submit', (e) => { e.preventDefault(); saveFromSheet(); });
  $('f-amount').addEventListener('input', onAmountInput);

  $('btn-export-backup').addEventListener('click', exportBackup);
  $('btn-export-csv').addEventListener('click', exportCSV);
  $('btn-delete-all').addEventListener('click', deleteAll);
  $('btn-import-backup').addEventListener('click', () => $('import-file').click());
  $('import-file').addEventListener('change', async (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    importBackup(text);
  });

  $('app-version').textContent = `Dompet v${APP_VERSION} — data stays on this device.`;

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {
        // Offline caching unavailable (e.g. file://); the app still works.
      });
    });
  }
}

// ---------- boot ----------
wire();
if (!location.hash) location.replace('#/home');
render();