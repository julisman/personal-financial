# PRD: Dompet — personal finance tracker (PWA, mobile first)

## 1. Goal

A personal finance tracker that one person uses on their phone to record income and expenses,
see where the money went this month, and keep spending inside category budgets. It installs to the
home screen as a PWA and works fully offline. All data stays on the device.

Done means: `bash verify.sh` prints `VERIFY: PASS`, and every item in section 7 is implemented.

## 2. Hard constraints

- **No build step, no dependencies.** Plain HTML, CSS and JavaScript (ES modules). No npm packages,
  no frameworks, no CDN links, no web fonts, no external requests of any kind.
- **Do not edit** `PRD.md`, `verify.sh`, `package.json` or `tests/acceptance.test.mjs`.
  You may add more test files under `tests/`.
- Money is always an **integer number of rupiah** (no decimals, no floats).
- Dates are strings in `YYYY-MM-DD` form, in the device's local time zone.
- UI text is in English. Currency is Indonesian rupiah, shown as `Rp 1.250.000`.
- Runs from any static file server: `python3 -m http.server 5173`, then open `http://localhost:5173`.
  All paths in HTML, the manifest and the service worker are **relative** (`./js/app.js`, not `/js/app.js`).

## 3. Files to create

```
index.html              single page, app shell
styles.css              all styles
manifest.webmanifest    PWA manifest
sw.js                   service worker (offline cache)
icons/icon.svg          app icon, square, simple wallet or "Rp" mark
js/logic.js             pure functions, no DOM, no localStorage (section 5)
js/store.js             load/save state in localStorage
js/app.js               UI: rendering, events, navigation, service worker registration
README.md               how to run, test and install on a phone (short)
```

## 4. Data model

State is one object, saved under the localStorage key `dompet:v1` after every change:

```js
{
  version: 1,
  transactions: [
    { id: "t_lx3k9a", type: "expense", amount: 50000, category: "Food",
      date: "2026-12-03", note: "lunch", createdAt: 1796450000000 }
  ],
  budgets: { "Food": 600000, "Transport": 300000 }   // monthly limit per expense category
}
```

- `type` is `"income"` or `"expense"`. `amount` is an integer greater than 0. `note` may be empty.
- `id` is unique (for example `"t_" + Date.now().toString(36) + random suffix`).
- Budgets are monthly limits that apply to every month. A category with no budget has no limit.
- Fixed categories. Expense: Food, Transport, Bills, Shopping, Health, Entertainment, Education, Other.
  Income: Salary, Freelance, Gift, Other.
- If localStorage is empty or holds invalid JSON, start with `{ version: 1, transactions: [], budgets: {} }`.

## 5. `js/logic.js` — exact API

`tests/acceptance.test.mjs` imports these named exports and defines the exact behaviour. Read it first.

| Function | Behaviour |
|---|---|
| `formatIDR(n)` | `1250000` → `"Rp 1.250.000"`, `0` → `"Rp 0"`, `-5000` → `"-Rp 5.000"`. A plain space after `Rp`, dots as thousands separators. |
| `parseAmount(v)` | Keeps only digits: `"Rp 25.000"` → `25000`, `""` or `"abc"` → `0`. A number is returned as an integer. |
| `monthKey(date)` | `"2026-12-06"` → `"2026-12"`. |
| `filterByMonth(txs, key)` | Transactions whose date is in that month, original order kept. |
| `summarize(txs)` | `{ income, expense, balance }` where `balance = income - expense`. |
| `byCategory(txs, type = "expense")` | `[{ category, total, percent }]` for that type. `percent` is `Math.round` of the share of the type's total. Sorted by `total` descending, ties by category name A→Z. Empty input → `[]`. |
| `budgetStatus(budgets, txs)` | One row per budget, sorted by category name A→Z: `{ category, limit, spent, remaining, percent, over }`. `spent` counts expenses only. `remaining = limit - spent`. `percent = Math.round(spent * 100 / limit)`, or `0` when `limit` is 0. `over = spent > limit`. |
| `validateTransaction(input)` | `{ ok, errors }`. `errors` has a string message under `type`, `amount`, `category` or `date` for each invalid field. Amount must be an integer > 0. Category must be non-blank. Date must be a real calendar date in `YYYY-MM-DD`. |
| `toCSV(txs)` | Header `date,type,category,amount,note`, then one row per transaction sorted by date ascending. Lines joined with `\n`, no trailing newline. A field containing a comma, double quote or newline is wrapped in double quotes with inner quotes doubled. |
| `parseBackup(text)` | Parses a backup file. Returns `{ ok: true, data }` when it is an object with `version: 1`, a `transactions` array where every item passes `validateTransaction`, and a `budgets` object. Otherwise `{ ok: false, error: "<message>" }`. Never throws. |

`js/app.js` must use these functions for all formatting, totals, validation and export. Do not
re-implement the maths in the UI code.

## 6. Screens

One page with four views and a bottom tab bar. The view is chosen by the URL hash, so the back
button works: `#/home`, `#/transactions`, `#/budgets`, `#/settings`. Default is `#/home`.

**Month switcher** (shown on Home, Transactions and Budgets): previous / next buttons around a label
like "December 2026". Starts on the current month. All three views show the selected month.

**Home**
- Balance for the month (large), with income and expense totals below it.
- "Spending by category": one row per category with name, amount, percent and a horizontal bar
  (plain CSS width, no chart library).
- The five most recent transactions of the month.
- Empty state when the month has no transactions, with a hint to add the first one.

**Transactions**
- All transactions of the month, newest date first, grouped under date headings.
- Filter chips: All, Income, Expense.
- Each row: category, note (if any), amount. Income is green with `+`, expense is red with `-`.
- Tapping a row opens the form to edit it. The edit form has a Delete button that asks for confirmation.

**Add / edit form** (opens as a bottom sheet from a floating "+" button that is visible on Home and Transactions)
- Type toggle (Expense default / Income), amount, category (list changes with the type), date
  (default today), note (optional).
- Amount input uses `inputmode="numeric"` and shows thousands separators as the user types.
- Save validates with `validateTransaction`. Errors appear next to the field; nothing is saved while invalid.
- After saving, the sheet closes and the current view updates without a page reload.

**Budgets**
- One row per expense category: an editable monthly limit, and for categories with a limit a
  progress bar with "spent of limit" and the amount remaining.
- The bar is green below 80%, amber from 80% to 100%, red when over. Over-budget rows say by how much.
- Clearing a limit (empty or 0) removes that budget.

**Settings**
- Export backup: downloads the whole state as `dompet-backup-YYYY-MM-DD.json`.
- Import backup: pick a JSON file, validate it with `parseBackup`, confirm, then replace all data.
  An invalid file shows the error and changes nothing.
- Export CSV: downloads all transactions as `dompet-YYYY-MM-DD.csv` using `toCSV`.
- Delete all data: asks for confirmation first.
- App version text.

## 7. Acceptance checklist

1. Add, edit and delete a transaction; totals on Home update immediately.
2. Data is still there after a page reload.
3. Month switcher changes Home, Transactions and Budgets together.
4. Category breakdown and budget bars match the numbers from `byCategory` and `budgetStatus`.
5. Invalid form input (empty amount, no category) shows field errors and saves nothing.
6. Backup export then import restores the same data; a broken file is rejected with a message.
7. CSV export downloads a file that opens in a spreadsheet.
8. PWA: `manifest.webmanifest` has `name`, `short_name`, `start_url`, `display: "standalone"`,
   `theme_color`, `background_color` and an icon entry for `icons/icon.svg`. `index.html` links the
   manifest and sets `theme-color`. `js/app.js` registers `./sw.js`.
9. Offline: `sw.js` pre-caches `./`, `index.html`, `styles.css`, `manifest.webmanifest`,
   `icons/icon.svg`, `js/app.js`, `js/logic.js` and `js/store.js` on install, serves them cache-first,
   and deletes old caches on activate. The cache name contains a version string.
10. Mobile first: designed for a 360–430 px wide screen, usable with one thumb. Tap targets are at
    least 44 px. Bottom tab bar and the "+" button respect `env(safe-area-inset-bottom)`.
    On screens wider than 640 px the content is centred with a maximum width of 480 px.
11. Viewport meta is `width=device-width, initial-scale=1, viewport-fit=cover`.
12. Light and dark themes follow `prefers-color-scheme`, using CSS custom properties.
13. Accessibility: buttons are real `<button>` elements, form fields have labels, the active tab has
    `aria-current="page"`, and colour is never the only signal (amounts also carry `+` / `-`).
14. No errors in the browser console on load or during normal use.
15. `bash verify.sh` ends with `VERIFY: PASS`.

## 8. Out of scope

Accounts or login, cloud sync, multiple currencies, recurring transactions, custom categories,
charts beyond the CSS bars, notifications, receipt photos.

## 9. How to work

1. Read this file and `tests/acceptance.test.mjs` fully.
2. Write `js/logic.js` first and run `node --test tests/acceptance.test.mjs` until it passes.
3. Build `js/store.js`, then `index.html`, `styles.css` and `js/app.js`.
4. Add `manifest.webmanifest`, `icons/icon.svg` and `sw.js`.
5. Run `bash verify.sh`. Fix what it reports and run it again until it prints `VERIFY: PASS`.
6. Go through section 7 item by item and state for each one where it is implemented.
