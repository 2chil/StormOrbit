# StormOrbit

**DRAFT SWPPP & inspection log builder — not engineering advice, legal opinion, or EPA/state stormwater permit certification. Verify requirements against your applicable federal EPA CGP or state NPDES general permit.**

A free, 100% browser-local drafting tool for construction stormwater paperwork:

- **SWPPP draft**: project & permit information, site description and receiving waters, eligibility check, 20-control BMP library checklist (location, quantity, editable inspection criteria), spill prevention & response, training & delegation, corrective action log, permit-specific inspection schedule, signature block.
- **EPA CGP-style inspection report**: date/time, rainfall, weather, inspector, Pass/Fail/N/A per BMP and general site condition, corrective actions with due dates, captioned site photos (auto-resized in-browser), certification.
- **Exports**: Letter-size vector PDFs via pdf-lib (no watermark, unlimited re-export), JSON backup/restore, localStorage autosave.
- **Offline**: web app manifest + service worker (`sw.js`).
- **Privacy**: no upload, no account, no analytics, no cookies, no external requests.
- **Pro ($29, planned — not on sale yet)**: unlimited sites, annual inspection ZIP, custom logo & signature block, state-specific templates.

## Structure

```
index.html            builder (tabs: SWPPP Draft · Inspection Log · Pro)
about.html faq.html privacy.html 404.html
assets/app.js         UI, state, PDF builders, photos, JSON
assets/library.js     permit reference summaries + BMP library
assets/style.css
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
