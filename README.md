# StormOrbit

**DRAFT SWPPP & inspection log builder — not engineering advice, legal opinion, or EPA/state stormwater permit certification. Verify requirements against your applicable federal EPA CGP or state NPDES general permit.**

A free, 100% browser-local drafting tool for construction stormwater paperwork:

- **SWPPP draft**: project & permit information, site description and receiving waters, eligibility check, 20-control BMP library checklist (location, quantity, editable inspection criteria), spill prevention & response, training & delegation, corrective action log, permit-specific inspection schedule, signature block.
- **EPA CGP-style inspection report**: date/time, rainfall, weather, inspector, Pass/Fail/N/A per BMP and general site condition, corrective actions with due dates, captioned site photos (auto-resized in-browser), certification.
- **Exports**: Letter-size vector PDFs via pdf-lib (no watermark, unlimited re-export), JSON backup/restore, localStorage autosave.
- **Offline**: web app manifest + service worker (`sw.js`).
- **Privacy**: no upload, no account, no advertising and no cookies of its own. Optional Google Analytics 4 (measurement ID `G-TLBLYSXQL2`) runs only after the visitor presses Accept — Consent Mode v2 is denied by default and sends anonymous page and button events only (`pdf_export`, `pro_gate_click`, `pro_buy_click`, `pro_activate`; consent choice in `localStorage` key `stormorbit_consent`).
- **Pro ($19 one-time, lifetime license)**: unlimited saved sites in a local site library (free: 1), annual inspection ZIP (one PDF per saved inspection), custom company logo and signature block on the SWPPP and inspection PDFs. Sold on Gumroad at https://2chil.gumroad.com/l/stormorbit-pro; activated in the Pro tab with “Already bought? Activate license” (Gumroad license API, key kept in localStorage).

## Structure

```
index.html            builder (tabs: SWPPP Draft · Inspection Log · Pro)
about.html faq.html privacy.html 404.html
swppp-template.html swppp-inspection-checklist.html stormwater-inspection-report-template.html free-swppp-builder.html sw2-alternative.html safetyculture-alternative.html
assets/app.js         UI, state, PDF builders, photos, JSON
assets/library.js     permit reference summaries + BMP library
assets/style.css
assets/ga-init.js     Consent Mode v2 default + GA4 init (G-TLBLYSXQL2)
assets/consent.js     cookie banner + footer Cookie settings
assets/vendor/pdf-lib.min.js   pdf-lib 1.17.1 (MIT)
assets/og-image.png  1200×630 social card
manifest.webmanifest · sw.js · robots.txt · sitemap.xml
tests/e2e.py          local E2E (Playwright + PyMuPDF)
tests/test_live.py    live E2E
```

## Verify locally

```bash
cd site
FONTCONFIG_FILE=/workspace/work/ocr-tool/tests_dev/fonts.conf \
LD_LIBRARY_PATH=/workspace/.tmp/sysroot/usr/lib/x86_64-linux-gnu python3 tests/e2e.py
```

License: MIT (project code). Third-party notices in `THIRD_PARTY_LICENSES.md`.
