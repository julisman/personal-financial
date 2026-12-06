#!/usr/bin/env bash
# Objective check for the PRD. DO NOT EDIT. Run from the project root: bash verify.sh
cd "$(dirname "$0")" || exit 1
fail=0
ok()  { printf '  ok    %s\n' "$1"; }
bad() { printf '  FAIL  %s\n' "$1"; fail=1; }
has() { if grep -q -E -- "$2" "$1" 2>/dev/null; then ok "$3"; else bad "$3"; fi; }

echo "1. Files"
for f in index.html styles.css manifest.webmanifest sw.js icons/icon.svg js/logic.js js/store.js js/app.js README.md; do
  if [ -s "$f" ]; then ok "$f"; else bad "$f is missing or empty"; fi
done

echo "2. Protected files unchanged"
sum() { shasum -a 256 "$1" 2>/dev/null | cut -d' ' -f1; }
[ "$(sum PRD.md)" = "53e76dc79c3ef32b56dc88fb7f3fc555c0e46a0a0318412f7f1c7e45a4ffbbb8" ] && ok "PRD.md" || bad "PRD.md was modified"
[ "$(sum package.json)" = "33b3369982e3b6039e28b7e8d1a388feec178b62e64427af03bdec0f84984cc8" ] && ok "package.json" || bad "package.json was modified"
[ "$(sum tests/acceptance.test.mjs)" = "5f7144b90e271b0dcfc50d60f7bf81272862e670df298c228fe6f6a64b1c0654" ] && ok "tests/acceptance.test.mjs" || bad "tests/acceptance.test.mjs was modified"

echo "3. JavaScript syntax"
for f in js/logic.js js/store.js js/app.js sw.js; do
  if [ -f "$f" ] && node --check "$f" 2>/dev/null; then ok "$f parses"; else bad "$f has a syntax error (node --check $f)"; fi
done

echo "4. No dependencies or external requests"
[ ! -d node_modules ] && ok "no node_modules" || bad "node_modules exists"
if grep -n -E "(src|href)=[\"']https?://|@import|url\([\"']?https?://|from [\"']https?://|fetch\([\"']https?://" index.html styles.css js/*.js sw.js 2>/dev/null; then
  bad "external URL found (lines above)"; else ok "no external URLs"; fi
if grep -n -E "(src|href)=[\"']/[^/]" index.html 2>/dev/null; then bad "absolute path in index.html (use ./relative)"; else ok "relative paths in index.html"; fi
if grep -q -E "localStorage|document\.|window\." js/logic.js 2>/dev/null; then bad "js/logic.js must be pure (no DOM, no localStorage)"; else ok "js/logic.js is pure"; fi

echo "5. HTML"
has index.html 'name="viewport"[^>]*viewport-fit=cover' "viewport meta with viewport-fit=cover"
has index.html 'rel="manifest"' "manifest link"
has index.html 'name="theme-color"' "theme-color meta"
has index.html 'type="module"' "module script"
has index.html 'inputmode="numeric"' "numeric amount input"
has index.html 'aria-current|aria-label' "aria attributes"

echo "6. CSS"
has styles.css 'prefers-color-scheme' "dark theme via prefers-color-scheme"
has styles.css 'safe-area-inset-bottom' "safe-area inset"
has styles.css '--[a-z]' "CSS custom properties"
has styles.css '@media[^{]*min-width' "wide-screen layout"

echo "7. App wiring"
has js/app.js "serviceWorker" "service worker registration"
has js/app.js "from ['\"]\./logic\.js['\"]" "app.js imports logic.js"
has js/app.js "hashchange" "hash routing"
has js/store.js "dompet:v1" "storage key dompet:v1"
for fn in formatIDR validateTransaction byCategory budgetStatus toCSV parseBackup summarize; do
  has js/app.js "$fn" "app.js uses $fn"
done

echo "8. Manifest"
if node -e '
const m = JSON.parse(require("fs").readFileSync("manifest.webmanifest", "utf8"));
const miss = ["name","short_name","start_url","theme_color","background_color"].filter(k => !m[k]);
if (m.display !== "standalone") miss.push("display=standalone");
if (!Array.isArray(m.icons) || !m.icons.some(i => String(i.src).includes("icons/icon.svg"))) miss.push("icons[] with icons/icon.svg");
if (String(m.start_url).startsWith("/")) miss.push("relative start_url");
if (miss.length) { console.log("     missing: " + miss.join(", ")); process.exit(1); }
' 2>/dev/null; then ok "manifest fields"; else bad "manifest.webmanifest invalid or incomplete"; fi

echo "9. Service worker"
for f in index.html styles.css manifest.webmanifest icons/icon.svg js/app.js js/logic.js js/store.js; do
  has sw.js "$f" "sw.js caches $f"
done
has sw.js "install" "install handler"
has sw.js "activate" "activate handler"
has sw.js "fetch" "fetch handler"
has sw.js "caches\.delete" "old caches deleted"

echo "10. Acceptance tests"
if out=$(node --test tests/*.test.mjs 2>&1); then ok "node --test tests/*.test.mjs"; else echo "$out" | grep -E "^(✖|not ok)|Error|expected|actual" | head -30; bad "tests failed (node --test tests/*.test.mjs)"; fi

echo
if [ "$fail" -eq 0 ]; then echo "VERIFY: PASS"; else echo "VERIFY: FAIL"; fi
exit "$fail"
