# Dompet

A personal finance tracker that runs fully offline as a PWA. All data stays on your
device (localStorage). Money is stored as whole rupiah.

## Run

```sh
python3 -m http.server 5173
```

Open http://localhost:5173 in a browser.

## Test

```sh
npm test          # node --test tests/*.test.mjs
bash verify.sh    # full objective check, ends with VERIFY: PASS
```

## Install on a phone

1. Serve the folder from any static server reachable from your phone (same Wi-Fi,
   or deploy it to any static host).
2. Open the URL in your phone's browser (Chrome on Android, Safari on iOS).
3. **Android/Chrome:** menu → *Install app* / *Add to Home screen*.
   **iOS/Safari:** Share → *Add to Home Screen*.
4. Launch Dompet from the home screen — it works offline after the first load.

## Backup

Settings → *Export backup* saves a JSON file; *Import backup* restores it.
Settings → *Export CSV* downloads all transactions for spreadsheets.