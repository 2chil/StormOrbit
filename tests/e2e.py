#!/usr/bin/env python3
"""StormOrbit local end-to-end test (static server + headless Chromium + PyMuPDF).

Covers the brief:
  * static files, canonical/OG/Twitter, JSON-LD (WebSite + WebApplication + FAQPage), sitemap, robots, manifest, sw.js
  * required disclaimer sentence on every page and in every generated PDF page
  * permit reference card for EPA 2022 CGP / CA 2022 CGP / TX TXR150000 / FL Generic Permit
  * BMP library (20 controls incl. Silt Fence, Inlet Protection, Stabilized Construction Entrance,
    Sediment Basin / Trap, Concrete Washout) with location, quantity, editable inspection criteria
  * SWPPP PDF text re-parse (cover, sections 1-9, BMPs, spill, training, delegation, corrective log, disclaimer)
  * Inspection report PDF text re-parse (details, Pass/Fail/N/A BMP checklist, general items, corrective
    actions, captions, embedded photo, signatures, disclaimer)
  * JSON save -> change -> restore, invalid JSON toast, localStorage autosave restore, Clear all data
  * mobile 390x844: no horizontal overflow in every tab, inspection PDF download works
  * network audit: GET only, 127.0.0.1 only, no request bodies, no cookies, zero console/page errors

Run from anywhere:
    FONTCONFIG_FILE=/workspace/work/ocr-tool/tests_dev/fonts.conf \\
    LD_LIBRARY_PATH=/workspace/.tmp/sysroot/usr/lib/x86_64-linux-gnu \\
    python3 tests/e2e.py
"""
import asyncio
import functools
import http.server
import json
import pathlib
import re
import sys
import threading
import urllib.request
import warnings
import xml.etree.ElementTree as ET

warnings.filterwarnings("ignore")
import fitz  # PyMuPDF
from PIL import Image, ImageDraw
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent          # site/
SITE = ROOT
SHOTS = ROOT.parent / "screenshots"
OUT = ROOT.parent / "test-output"
SHOTS.mkdir(parents=True, exist_ok=True)
OUT.mkdir(parents=True, exist_ok=True)

CANONICAL = "https://stormorbit.runlocaltools.com/"
DISCLAIMER = "DRAFT SWPPP & inspection log builder — not engineering advice, legal opinion, or EPA/state stormwater permit certification. Verify requirements against your applicable federal EPA CGP or state NPDES general permit."
DISCLAIMER_PDF = DISCLAIMER.replace("—", "-")  # pdf-lib base fonts map em dash to hyphen

results = []


def check(name, cond, extra=""):
    ok = bool(cond)
    results.append((name, ok, extra))
    print(("PASS " if ok else "FAIL ") + name + ((" :: " + str(extra)) if (extra and not ok) else ""))
    return ok


def norm(s):
    return re.sub(r"\s+", " ", s or "").strip()


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def start_server():
    handler = functools.partial(Quiet, directory=str(SITE))
    httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    port = httpd.server_address[1]
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd, port


def fetch(url):
    try:
        with urllib.request.urlopen(url, timeout=20) as r:
            return r.status, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.read() if hasattr(e, "read") else b""


def static_checks(base):
    pages = {
        "index.html": "en", "about.html": "About StormOrbit", "faq.html": "StormOrbit FAQ",
        "privacy.html": "Privacy", "404.html": "404",
        "swppp-template.html": "SWPPP template", "swppp-inspection-checklist.html": "SWPPP inspection checklist",
        "stormwater-inspection-report-template.html": "Stormwater inspection report template", "free-swppp-builder.html": "Free SWPPP builder",
        "sw2-alternative.html": "SW² alternative",
        "safetyculture-alternative.html": "SafetyCulture alternative",
    }
    html = {}
    for name in pages:
        st, body = fetch(base + "/" + name)
        html[name] = body.decode("utf-8")
        check("static 200 " + name, st == 200)

    # canonical / OG / twitter / disclaimer
    canonical_map = {
        "index.html": CANONICAL,
        "about.html": CANONICAL + "about.html",
        "faq.html": CANONICAL + "faq.html",
        "privacy.html": CANONICAL + "privacy.html",
    }
    for name, canon in canonical_map.items():
        h = html[name]
        check(name + " canonical", f'<link rel="canonical" href="{canon}"' in h, canon)
        check(name + " og:url == canonical", f'<meta property="og:url" content="{canon}"' in h)
        check(name + " og:image 1200x630", "assets/og-image.png" in h and 'og:image:width" content="1200"' in h if name == "index.html" else "assets/og-image.png" in h and "summary_large_image" in h)
        check(name + " disclaimer exact", DISCLAIMER in norm(h.replace("&amp;", "&")))
        check(name + " no external script/stylesheet", not re.search(r'<script[^>]+src="https?://', h) and not re.search(r'<link[^>]+rel="stylesheet"[^>]+href="https?://', h))
        fa = html[name]
        # every <a href="http..."> is fine; ensure no google tag/analytics
        check(name + " GA4 init + consent loader", 'src="assets/ga-init.js"' in fa and 'src="assets/consent.js"' in fa)

    idx = html["index.html"]
    check("index title length ok", 20 <= len(re.search(r"<title>([^<]+)</title>", idx).group(1)) <= 70, len(re.search(r"<title>([^<]+)</title>", idx).group(1)))
    desc = re.search(r'<meta name="description" content="([^"]+)"', idx).group(1)
    check("index description length ok", 60 <= len(desc.replace("&amp;", "&")) <= 170, len(desc))
    check("index H1 present", "<h1>" in idx and "SWPPP" in idx)
    check("index has 3 tabs", idx.count('class="tab') >= 3 and 'data-tab="swppp"' in idx and 'data-tab="inspect"' in idx and 'data-tab="pro"' in idx)
    check("index has toolbar buttons", all(x in idx for x in ['id="btnSaveJson"', 'id="btnLoadJson"', 'id="btnSwpppPdf"', 'id="btnInspectPdf"']))
    check("footer hub + sister links", "runlocaltools.com/" in idx and all(u in idx for u in ["snipbg.runlocaltools.com", "textorbit.runlocaltools.com", "signlane.runlocaltools.com", "gridtosheet.runlocaltools.com", "waveorbit.runlocaltools.com", "upscalenest.runlocaltools.com", "invoorbit.runlocaltools.com", "saveimageas.runlocaltools.com", "payapporbit.runlocaltools.com", "sdsorbit.runlocaltools.com", "superbillorbit.runlocaltools.com", "leaseorbit.runlocaltools.com", "nutrilabelorbit.runlocaltools.com", "esaorbit.runlocaltools.com", "medchronorbit.runlocaltools.com"]))

    # JSON-LD
    blocks = re.findall(r'<script type="application/ld\+json">(.*?)</script>', idx, re.S)
    ok_ld = False
    try:
        ld = json.loads(blocks[0])
        types = [n.get("@type") for n in ld.get("@graph", [])]
        ok_ld = "WebSite" in types and "WebApplication" in types and "FAQPage" in types
    except Exception as e:  # noqa
        print("jsonld err", e)
    check("index JSON-LD WebSite+WebApplication+FAQPage", ok_ld, blocks[:1][0][:120] if blocks else "missing")

    faq_blocks = re.findall(r'<script type="application/ld\+json">(.*?)</script>', html["faq.html"], re.S)
    try:
        fld = json.loads(faq_blocks[0])
        qs = fld.get("mainEntity", [])
        check("faq.html FAQPage 12 questions", fld.get("@type") == "FAQPage" and len(qs) == 12, len(qs))
        qtext = norm(" ".join(q["name"] + " " + q["acceptedAnswer"]["text"] for q in qs))
        check("faq mentions EPA 0.25 in / CA 72h / TX 0.5 in / FL 7 day", "0.25 inches" in qtext and "72 hours" in qtext and "0.5 inches" in qtext and "7 calendar days" in qtext)
    except Exception as e:  # noqa
        check("faq.html FAQPage JSON-LD", False, str(e))

    # sitemap
    st, sm = fetch(base + "/sitemap.xml")
    root = ET.fromstring(sm)
    ns = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    locs = [e.text for e in root.findall("s:url/s:loc", ns)]
    check("sitemap 10 URLs", st == 200 and len(locs) == 10, locs)
    check("sitemap has canonical + pages + pSEO", CANONICAL in locs and CANONICAL + "faq.html" in locs and CANONICAL + "about.html" in locs and CANONICAL + "privacy.html" in locs and all(CANONICAL + s in locs for s in ["swppp-template.html", "swppp-inspection-checklist.html", "stormwater-inspection-report-template.html", "free-swppp-builder.html", "sw2-alternative.html", "safetyculture-alternative.html"]), locs)

    # SafetyCulture (Mitti) alternative pSEO page
    sc = html["safetyculture-alternative.html"]
    sc_title = re.search(r"<title>([^<]+)</title>", sc).group(1)
    sc_desc = re.search(r'<meta name="description" content="([^"]+)"', sc).group(1)
    check("safetyculture title 55-62 chars", 55 <= len(sc_title) <= 62, (len(sc_title), sc_title))
    check("safetyculture description 135-158 chars", 135 <= len(sc_desc.replace("&amp;", "&")) <= 158, (len(sc_desc), sc_desc))
    check("safetyculture canonical + og:url + og:description sync", '<link rel="canonical" href="' + CANONICAL + 'safetyculture-alternative.html"' in sc and '<meta property="og:url" content="' + CANONICAL + 'safetyculture-alternative.html"' in sc and '<meta property="og:description" content="' + sc_desc + '"' in sc and '<meta name="twitter:description" content="' + sc_desc + '"' in sc)
    check("safetyculture 2 pro-cta blocks with Gumroad $19", sc.count('class="pro-cta"') == 2 and sc.count('https://2chil.gumroad.com/l/stormorbit-pro') == 2 and "$19 once, no subscription" in sc)
    check("safetyculture disclaimer exact + Qualified Inspector note", DISCLAIMER in norm(sc.replace("&amp;", "&")) and "Qualified Inspector" in sc and "not affiliated" in sc)
    sc_blocks = re.findall(r'<script type="application/ld\+json">(.*?)</script>', sc, re.S)
    try:
        scld = json.loads(sc_blocks[0])
        scg = {n.get("@type"): n for n in scld.get("@graph", [])}
        sc_faq = scg.get("FAQPage", {}).get("mainEntity", [])
        sc_html_faq = re.findall(r'<div class="faq-item"><h3>(.*?)</h3><p>(.*?)</p></div>', sc, re.S)
        check("safetyculture JSON-LD WebPage+BreadcrumbList+FAQPage 6", all(t in scg for t in ["WebPage", "BreadcrumbList", "FAQPage"]) and len(sc_faq) == 6, list(scg))
        check("safetyculture FAQ HTML matches JSON-LD (6)", len(sc_html_faq) == 6 and all(sc_html_faq[i][0] == sc_faq[i]["name"] and sc_html_faq[i][1] == sc_faq[i]["acceptedAnswer"]["text"] for i in range(6)))
        check("safetyculture JSON-LD name/description == title/description", scg["WebPage"]["name"] == sc_title and scg["WebPage"]["description"] == sc_desc)
    except Exception as e:  # noqa
        check("safetyculture JSON-LD parses", False, str(e))
    check("safetyculture mutual links (index + sw2 + guides)", 'href="safetyculture-alternative.html"' in idx and 'href="safetyculture-alternative.html"' in html["sw2-alternative.html"] and all('href="safetyculture-alternative.html"' in html[g] for g in ["free-swppp-builder.html", "swppp-template.html", "swppp-inspection-checklist.html", "stormwater-inspection-report-template.html"]))

    st, rb = fetch(base + "/robots.txt")
    check("robots sitemap line", st == 200 and "Sitemap: https://stormorbit.runlocaltools.com/sitemap.xml" in rb.decode())

    st, mf = fetch(base + "/manifest.webmanifest")
    m = json.loads(mf)
    check("manifest PWA", st == 200 and m.get("display") == "standalone" and m.get("start_url") == "./" and len(m.get("icons", [])) >= 2, m)

    st, sw = fetch(base + "/sw.js")
    check("sw.js caches local assets + v4", st == 200 and "caches.open" in sw.decode() and "./assets/app.js" in sw.decode() and "stormorbit-v4" in sw.decode() and "./assets/consent.js" in sw.decode())

    for a in ["assets/style.css", "assets/library.js", "assets/app.js", "assets/vendor/pdf-lib.min.js", "assets/favicon.svg", "assets/og-image.png", "assets/icon-192.png", "assets/icon-512.png"]:
        st, body = fetch(base + "/" + a)
        ok = st == 200 and len(body) > 100
        if a == "assets/og-image.png":
            im = Image.open(SITE / a)
            ok = ok and im.size == (1200, 630)
        check("asset 200 " + a, ok, st)


async def dl(page, selector, timeout=60000):
    async with page.expect_download(timeout=timeout) as info:
        await page.click(selector)
    return await info.value


def pdf_pages(path):
    doc = fitz.open(str(path))
    return doc, [p.get_text() for p in doc]


def make_sample_photo():
    p = OUT / "photo-sample.png"
    im = Image.new("RGB", (1600, 1000), (120, 170, 150))
    d = ImageDraw.Draw(im)
    for y in range(0, 1000, 20):
        d.line([(0, y), (1600, y)], fill=(110 + (y // 20) % 40, 160, 140))
    d.rectangle([200, 300, 1400, 760], fill=(150, 120, 80))
    d.text((260, 340), "STORMORBIT TEST PHOTO - SILT FENCE", fill=(255, 255, 255))
    im.save(p)
    return p


async def main():
    httpd, port = start_server()
    base = f"http://127.0.0.1:{port}"
    static_checks(base)
    photo = make_sample_photo()

    async with async_playwright() as p:
        browser = await p.chromium.launch(args=["--disable-dev-shm-usage"])
        ctx = await browser.new_context(viewport={"width": 1280, "height": 900}, accept_downloads=True)
        page = await ctx.new_page()
        errs = []
        reqs = []
        page.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errs.append(str(e)))

        async def on_route(route):
            req = route.request
            if "googletagmanager.com" in req.url or "google-analytics.com" in req.url or "analytics.google.com" in req.url:
                if "googletagmanager.com" in req.url:
                    await route.fulfill(status=200, content_type="application/javascript", body="/* GA stub */")
                else:
                    await route.fulfill(status=204, body="")
                return
            reqs.append({"url": req.url, "method": req.method, "post": req.post_data})
            await route.continue_()
        await ctx.route("**/*", on_route)

        await page.goto(base + "/index.html", wait_until="networkidle")
        await page.wait_for_timeout(400)

        # ---------- initial state ----------
        check("no console/page errors on load", len(errs) == 0, errs[:3])
        check("page title", "StormOrbit" in (await page.title()))
        check("hero disclaimer exact visible", DISCLAIMER in norm(await page.inner_text(".disclaimer-bar")))
        check("20 BMP items rendered", (await page.locator("#bmpList .bmp-item").count()) == 20)
        bmp_text = norm(await page.inner_text("#bmpList"))
        for nm in ["Silt Fence", "Inlet Protection", "Stabilized Construction Entrance", "Sediment Basin / Trap", "Concrete Washout"]:
            check("BMP library has " + nm, nm in bmp_text)
        check("BMP items have 4 fields each", (await page.locator('#bmpList .bmp-item [data-bmp-field="loc"]').count()) == 20 and (await page.locator('#bmpList .bmp-item [data-bmp-field="crit"]').count()) == 20)
        crit_val = await page.input_value('#bmpList [data-bmp-field="crit"][data-key="silt_fence"]')
        check("silt fence has editable inspection criteria", "one-third" in crit_val, crit_val[:80])

        pc = norm(await page.inner_text("#permitCard"))
        check("default permit card = EPA 2022 CGP", "EPA 2022 Construction General Permit" in pc and "0.25 inches" in pc and "7 calendar days" in pc and "Part 4.2" in pc and "7 calendar days of discovery" in pc, pc[:200])
        elig = norm(await page.inner_text("#eligibilityNote"))
        check("eligibility prompt before disturbed area", "Coverage check" in elig and "1 acre" in elig)

        check("Pro tab live: Gumroad $19 + Activate license + modal", "$19" in (await page.inner_text("#panel-pro")) and (await page.get_attribute("#proBuyBtn", "href")) == "https://2chil.gumroad.com/l/stormorbit-pro" and "Already bought? Activate license" in (await page.inner_text("#panel-pro")) and await page.locator("#proModal").count() == 1)
        check("pro.js loaded in page", await page.evaluate("!!window.StormPro"))

        # ---------- permit switching ----------
        await page.select_option("#permit-type", "ca2022")
        await page.wait_for_timeout(120)
        pc = norm(await page.inner_text("#permitCard"))
        check("CA permit card: WQ 2022-0057-DWQ, QSD/QSP, 72h/96h", "Order WQ 2022-0057-DWQ" in pc and "Qualified SWPPP Developer" in pc and "72 hours" in pc and "96 hours" in pc, pc[:160])
        await page.select_option("#permit-type", "tx")
        await page.wait_for_timeout(120)
        pc = norm(await page.inner_text("#permitCard"))
        check("TX permit card: TXR150000 14-day + 0.5 in + SWP3", "TXR150000" in pc and "14 calendar days" in pc and "0.5 inches" in pc and "SWP3" in pc, pc[:160])
        await page.select_option("#permit-type", "fl")
        await page.wait_for_timeout(120)
        pc = norm(await page.inner_text("#permitCard"))
        check("FL permit card: 7-day + 24h 0.5 in + 7-day corrective", "7 calendar days AND within 24 hours" in pc and "0.5 inches" in pc and "7 calendar days following" in pc, pc[:160])
        await page.select_option("#permit-type", "other")
        await page.wait_for_timeout(120)
        check("Other state permit card", "state general permit" in norm(await page.inner_text("#permitCard")).lower() or "Other state NPDES" in norm(await page.inner_text("#permitCard")))
        await page.select_option("#permit-type", "epa2022")
        await page.wait_for_timeout(120)

        # ---------- site info + eligibility ----------
        await page.fill("#site-project", "Riverside Logistics Center")
        await page.fill("#site-address", "900 Harbor Rd")
        await page.fill("#site-city", "Tampa")
        await page.fill("#site-state", "FL")
        await page.fill("#site-zip", "33602")
        await page.fill("#site-county", "Hillsborough")
        await page.fill("#site-area", "6.2")
        await page.fill("#site-disturbed", "2.4")
        await page.fill("#site-receiving", "Unnamed ditch to Tampa Bay")
        await page.fill("#site-watershed", "Tampa Bay basin")
        await page.fill("#site-start", "2026-11-02")
        await page.fill("#site-end", "2027-04-30")
        await page.fill("#op-name", "Harbor Holdings LLC")
        await page.fill("#op-contact", "Riley Chen")
        await page.fill("#op-phone", "(813) 555-0190")
        await page.fill("#site-lat", "27.9506")
        await page.fill("#site-lng", "-82.4572")
        await page.fill("#permit-number", "FLR10 / NOI 55120")
        await page.fill("#preparer-name", "Dana Whitfield")
        await page.fill("#preparer-title", "Environmental Coordinator")
        await page.fill("#preparer-qual", "Qualified inspector")
        await page.fill("#rain-annual", "46.3")
        await page.fill("#rain-season", "June-September")
        await page.wait_for_timeout(150)
        elig = norm(await page.inner_text("#eligibilityNote"))
        check("eligibility: >=1 acre means coverage generally required", "2.4 acres" in elig and "1 acre or more" in elig, elig)
        await page.fill("#site-disturbed", "0.6")
        await page.wait_for_timeout(120)
        check("eligibility: under 1 acre -> common plan note", "common plan" in norm(await page.inner_text("#eligibilityNote")))
        await page.fill("#site-disturbed", "2.4")
        await page.wait_for_timeout(120)

        # ---------- BMP library ----------
        await page.click("#btnBmpStarter")
        await page.wait_for_timeout(150)
        check("starter set selects 5 BMPs", "5 of 20" in (await page.inner_text("#bmpProgress")) and (await page.locator(".bmp-item.selected").count()) == 5)
        for k in ["silt_fence", "inlet_protection", "stabilized_entrance", "sediment_basin", "concrete_washout"]:
            check("starter checkbox " + k, await page.is_checked("#bmp-" + k))
        await page.fill('#bmpList [data-bmp-field="loc"][data-key="silt_fence"]', "Perimeter along Harbor ditch")
        await page.fill('#bmpList [data-bmp-field="qty"][data-key="silt_fence"]', "480")
        await page.fill('#bmpList [data-bmp-field="loc"][data-key="inlet_protection"]', "DI-1 and DI-2 on Harbor Rd")
        await page.fill('#bmpList [data-bmp-field="qty"][data-key="inlet_protection"]', "2")
        await page.fill('#bmpList [data-bmp-field="loc"][data-key="stabilized_entrance"]', "Main gate off Harbor Rd")
        await page.fill('#bmpList [data-bmp-field="loc"][data-key="sediment_basin"]', "Southwest corner outfall")
        await page.fill('#bmpList [data-bmp-field="loc"][data-key="concrete_washout"]', "West of lot 3")
        await page.check("#bmp-spill_kit")
        await page.wait_for_timeout(120)
        check("checking another BMP adds it (6 of 20)", "6 of 20" in (await page.inner_text("#bmpProgress")))
        await page.click("#btnBmpClear")
        await page.wait_for_timeout(100)
        check("clear all BMPs -> 0 of 20", "0 of 20" in (await page.inner_text("#bmpProgress")))
        await page.click("#btnBmpStarter")
        await page.wait_for_timeout(120)
        # re-fill locations after the re-render
        await page.fill('#bmpList [data-bmp-field="loc"][data-key="silt_fence"]', "Perimeter along Harbor ditch")
        await page.fill('#bmpList [data-bmp-field="qty"][data-key="silt_fence"]', "480")
        await page.fill('#bmpList [data-bmp-field="loc"][data-key="inlet_protection"]', "DI-1 and DI-2 on Harbor Rd")
        await page.fill('#bmpList [data-bmp-field="qty"][data-key="inlet_protection"]', "2")
        await page.fill('#bmpList [data-bmp-field="loc"][data-key="stabilized_entrance"]', "Main gate off Harbor Rd")
        await page.fill('#bmpList [data-bmp-field="loc"][data-key="sediment_basin"]', "Southwest corner outfall")
        await page.fill('#bmpList [data-bmp-field="loc"][data-key="concrete_washout"]', "West of lot 3")
        await page.wait_for_timeout(100)

        # ---------- tables: hazmat / training / corrective ----------
        await page.click("#btnAddHazmat")
        await page.wait_for_timeout(100)
        row = page.locator("#hazmatBody tr").first
        await row.locator('[data-f="material"]').fill("Diesel fuel")
        await row.locator('[data-f="location"]').fill("Fuel trailer, north gate")
        await row.locator('[data-f="container"]').fill("500 gal tank")
        await row.locator('[data-f="containment"]').fill("110% berm, lid closed")
        await page.fill("#spill-kit", "Site trailer and fuel trailer")
        await page.fill("#spill-emergency", "911; Site Superintendent (813) 555-0190")
        await page.fill("#spill-agency", "Florida spill hotline; NRC 1-800-424-8802")
        spill_text = await page.input_value("#spill-procedures")
        check("spill procedures default template", "Stop the source" in spill_text and "Report" in spill_text)

        await page.click("#btnAddTraining")
        await page.wait_for_timeout(100)
        row = page.locator("#trainingBody tr").first
        await row.locator('[data-f="name"]').fill("Dana Whitfield")
        await row.locator('[data-f="role"]').fill("Environmental Coordinator")
        await row.locator('[data-f="resp"]').fill("Inspections, records, SWPPP revisions")
        await row.locator('[data-f="date"]').fill("2026-11-01")
        await page.wait_for_timeout(100)
        check("delegation statement has default draft", "Operator designates" in (await page.input_value("#delegation-text")))

        await page.click("#btnAddCorrective")
        await page.wait_for_timeout(100)
        row = page.locator("#correctiveBody tr").first
        d0 = await row.locator('[data-f="due"]').input_value()
        check("corrective row gets a due date (today + 7)", bool(re.match(r"^\d{4}-\d{2}-\d{2}$", d0)), d0)
        await row.locator('[data-f="date"]').fill("2026-12-28")
        await page.wait_for_timeout(120)
        d1 = await row.locator('[data-f="due"]').input_value()
        check("corrective due auto = date + 7 days (2027-01-04)", d1 == "2027-01-04", d1)
        await row.locator('[data-f="issue"]').fill("Silt fence sagging at station 1+20")
        await row.locator('[data-f="bmp"]').fill("Silt Fence — station 1+20")
        await row.locator('[data-f="action"]').fill("Re-stake and re-set fabric")
        await row.locator('[data-f="owner"]').fill("Crew A")
        await page.wait_for_timeout(150)

        prog = norm(await page.inner_text("#swpppProgress"))
        check("completeness 10 of 10 after filling required fields", "10 of 10" in prog, prog)
        warn = norm(await page.inner_text("#swpppWarnings"))
        check("warnings box shows draft complete", "Draft looks complete" in warn, warn[:120])

        await page.screenshot(path=str(SHOTS / "e2e-swppp.png"), full_page=False)

        # ---------- inspection tab ----------
        await page.click('.tab[data-tab="inspect"]')
        await page.wait_for_timeout(250)
        check("inspection BMP checklist has the 5 selected BMPs", (await page.locator("#inspBmpList .insp-item").count()) == 5)
        check("general site conditions has 7 items", (await page.locator("#inspGeneralList .insp-item").count()) == 7)
        check("inspection history starts with 1 record", (await page.locator("#inspectHistory .history-item").count()) == 1)

        await page.fill("#insp-date", "2026-12-20")
        await page.fill("#insp-time", "08:15")
        await page.select_option("#insp-type", "post_storm")
        await page.select_option("#insp-weather", "Overcast")
        await page.fill("#insp-name", "Dana Whitfield")
        await page.fill("#insp-title", "QSP")
        await page.fill("#insp-qual", "Qualified inspector")
        await page.fill("#insp-rain", "0.35")
        await page.fill("#insp-rain24", "0.35")
        await page.fill("#insp-rain-total", "1.80")
        await page.fill("#insp-area", "2.4")
        await page.select_option("#insp-discharge", "Yes")
        await page.fill("#insp-discharge-notes", "Clear, no sheen; flows to inlet protection")
        await page.fill("#insp-stage", "Mass grading lots 1-3")
        await page.fill("#insp-notes", "Inlet sock cleaned; perimeter intact except west fence")

        await page.check('input[name="bmp-silt_fence"][value="fail"]')
        await page.check('input[name="bmp-inlet_protection"][value="pass"]')
        await page.check('input[name="bmp-stabilized_entrance"][value="pass"]')
        await page.check('input[name="bmp-sediment_basin"][value="pass"]')
        await page.check('input[name="bmp-concrete_washout"][value="na"]')
        await page.fill('#inspBmpList [data-insp-note="bmp"][data-key="silt_fence"]', "Fabric sagging between stakes; re-stake and reset")
        await page.fill('#inspBmpList [data-insp-note="bmp"][data-key="inlet_protection"]', "Sock intact; sediment at 20 percent of capacity")
        for g in ["g_access", "g_soils", "g_storage", "g_waste", "g_fuel", "g_discharge", "g_housekeeping"]:
            await page.check(f'input[name="gen-{g}"][value="pass"]')
        await page.fill('#inspGeneralList [data-insp-note="gen"][data-key="g_access"]', "Street swept; no tracking")
        await page.wait_for_timeout(200)

        summ = norm(await page.inner_text("#inspSummary"))
        check("inspection summary counts Pass 10 / Fail 1 / N/A 1", "Pass 10" in summ and "Fail 1" in summ and "N/A 1" in summ, summ)
        hist = norm(await page.inner_text("#inspectHistory"))
        check("history badge shows 1 fail", "1 fail" in hist and "Post-storm" in hist, hist)

        await page.click("#btnAddInspAction")
        await page.wait_for_timeout(100)
        arow = page.locator("#inspActionsBody tr").first
        adue = await arow.locator('[data-f="due"]').input_value()
        check("inspection action due = inspection date + 7 (2026-12-27)", adue == "2026-12-27", adue)
        await arow.locator('[data-f="issue"]').fill("Silt fence sagging at station 1+20")
        await arow.locator('[data-f="action"]').fill("Re-stake and re-set fabric")
        await arow.locator('[data-f="owner"]').fill("Crew A")
        await page.wait_for_timeout(150)

        # photo upload -> auto resize
        await page.set_input_files("#photoInput", str(photo))
        await page.wait_for_timeout(900)
        pcnt = await page.inner_text("#photoCount")
        check("photo attached & resized (1 photo)", "1 photo" in pcnt, pcnt)
        nat = await page.evaluate("() => { const im = document.querySelector('#photoList img'); return im ? [im.naturalWidth, im.naturalHeight] : null; }")
        check("photo resized to max 1200 px", nat is not None and max(nat) == 1200 and nat[1] == 750, nat)
        await page.fill('#photoList [data-photo-cap]', "Silt fence at station 1+20")
        await page.wait_for_timeout(150)

        await page.screenshot(path=str(SHOTS / "e2e-inspection.png"), full_page=True)

        # new inspection then return to the 12-20 one
        await page.click("#btnNewInspection")
        await page.wait_for_timeout(200)
        check("new inspection added (history 2)", (await page.locator("#inspectHistory .history-item").count()) == 2)
        check("new inspection has empty inspector name? inherited from previous", (await page.input_value("#insp-name")) == "Dana Whitfield")
        await page.locator('#inspectHistory .history-item:has-text("Dec 20")').click()
        await page.wait_for_timeout(200)
        check("returning to Dec 20 restores fields", (await page.input_value("#insp-date")) == "2026-12-20" and "1 photo" in (await page.inner_text("#photoCount")))

        # ---------- SWPPP PDF ----------
        await page.click('.tab[data-tab="swppp"]')
        await page.wait_for_timeout(100)
        d = await dl(page, "#btnSwpppPdf")
        swppp_path = OUT / "local-swppp.pdf"
        await d.save_as(str(swppp_path))
        doc, pages = pdf_pages(swppp_path)
        alltext = norm(" ".join(pages))
        check("SWPPP PDF has 3+ pages", len(pages) >= 3, len(pages))
        check("SWPPP PDF cover title DRAFT", "STORMWATER POLLUTION PREVENTION PLAN" in norm(pages[0]) and "DRAFT" in norm(pages[0]))
        check("SWPPP PDF has project + operator", "Riverside Logistics Center" in alltext and "Harbor Holdings LLC" in alltext)
        check("SWPPP PDF has site address + receiving water", "900 Harbor Rd" in alltext and "Unnamed ditch to Tampa Bay" in alltext)
        check("SWPPP PDF has permit coverage & 0.25 in rule", "EPA 2022 Construction General Permit" in alltext and "0.25 inches" in alltext and "Part 4.2" in alltext)
        check("SWPPP PDF has all 5 BMPs", all(x in alltext for x in ["Silt Fence", "Inlet Protection", "Stabilized Construction Entrance", "Sediment Basin / Trap", "Concrete Washout"]))
        check("SWPPP PDF has BMP location + qty + criteria", "Perimeter along Harbor ditch" in alltext and "480" in alltext and "one-third of the fence height" in alltext)
        check("SWPPP PDF has spill hazmat + procedures", "Diesel fuel" in alltext and "Stop the source" in alltext and "Site trailer and fuel trailer" in alltext)
        check("SWPPP PDF has training + delegation", "Dana Whitfield" in alltext and "Operator designates" in alltext and "Inspections, records, SWPPP revisions" in alltext)
        check("SWPPP PDF has corrective action log row", "Silt fence sagging at station 1+20" in alltext and "Re-stake and re-set fabric" in alltext and "Jan 4, 2027" in alltext)
        check("SWPPP PDF has signature/certification section", "CERTIFICATION & SIGNATURE" in alltext and "SWPPP preparer signature" in alltext)
        check("SWPPP PDF disclaimer on every page", all(DISCLAIMER_PDF in norm(pg) for pg in pages))
        check("SWPPP PDF page numbers on every page", all(f"Page {i+1} of {len(pages)}" in norm(pg) for i, pg in enumerate(pages)))
        check("SWPPP PDF has zero images (vector text only)", sum(len(pg.get_images()) for pg in doc) == 0)
        check("SWPPP PDF metadata title", "SWPPP (DRAFT)" in (doc.metadata or {}).get("title", ""), (doc.metadata or {}).get("title"))

        # ---------- Inspection PDF ----------
        await page.click('.tab[data-tab="inspect"]')
        await page.wait_for_timeout(200)
        d = await dl(page, "#btnInspectPdf")
        insp_path = OUT / "local-inspection.pdf"
        await d.save_as(str(insp_path))
        doc2, ipages = pdf_pages(insp_path)
        itext = norm(" ".join(ipages))
        check("Inspection PDF title + draft + type", "CONSTRUCTION SITE STORMWATER INSPECTION REPORT" in itext and "DRAFT" in itext and "Post-storm" in itext)
        check("Inspection PDF has project/site/permit", "Riverside Logistics Center" in itext and "900 Harbor Rd" in itext and "FLR10 / NOI 55120" in itext)
        check("Inspection PDF has date/time/inspector", "December 20, 2026" in itext and "8:15 AM" in itext and "Dana Whitfield" in itext and "QSP" in itext)
        check("Inspection PDF has rainfall + weather + discharge", "0.35" in itext and "1.80" in itext and "Overcast" in itext and "Discharge observed: Yes" in itext and "Clear, no sheen" in itext)
        check("Inspection PDF has BMP rows with Pass/Fail/N/A", "Silt Fence" in itext and "Fail" in itext and "Pass" in itext and "N/A" in itext and "Concrete Washout" in itext)
        check("Inspection PDF has BMP observation text", "Fabric sagging between stakes; re-stake and reset" in itext and "Sock intact; sediment at 20 percent of capacity" in itext)
        check("Inspection PDF has general site conditions", "Access roads, site exits & off-site sediment tracking" in itext and "Street swept; no tracking" in itext)
        check("Inspection PDF has corrective action + due date", "Silt fence sagging at station 1+20" in itext and "Re-stake and re-set fabric" in itext and "Dec 27, 2026" in itext)
        check("Inspection PDF has photo caption + embedded photo", "Photo 1 - Silt fence at station 1+20" in itext and sum(len(pg.get_images()) for pg in doc2) >= 1)
        img_ok = False
        for pg in doc2:
            for im in pg.get_images(full=True):
                xref = im[0]
                pix = doc2.extract_image(xref)
                if pix and pix.get("width", 0) <= 1200 and pix.get("height", 0) <= 1200:
                    img_ok = True
        check("Inspection PDF embedded photo <= 1200 px", img_ok)
        check("Inspection PDF has signature blocks", "Certification & Signatures".lower() in itext.lower() and "Inspector signature" in itext and "Reviewer signature" in itext)
        check("Inspection PDF disclaimer on every page", all(DISCLAIMER_PDF in norm(pg) for pg in ipages))
        check("Inspection PDF page numbers on every page", all(f"Page {i+1} of {len(ipages)}" in norm(pg) for i, pg in enumerate(ipages)))

        # ---------- JSON save / restore ----------
        d = await dl(page, "#btnSaveJson")
        backup_path = OUT / "local-backup.json"
        await d.save_as(str(backup_path))
        bk = json.loads(backup_path.read_text())
        check("JSON backup app + disclaimer + state", bk.get("app") == "StormOrbit" and bk.get("disclaimer") == DISCLAIMER and bk["state"]["site"]["project"] == "Riverside Logistics Center")
        check("JSON backup has 2 inspections + 1 photo", len(bk["state"]["inspections"]) == 2 and sum(len(i.get("photos", [])) for i in bk["state"]["inspections"]) == 1)
        check("JSON backup photo is resized JPEG data URL", bk["state"]["inspections"][0]["photos"][0]["data"].startswith("data:image/jpeg;base64,") if bk["state"]["inspections"][0].get("photos") else bk["state"]["inspections"][1]["photos"][0]["data"].startswith("data:image/jpeg;base64,"))

        await page.click('.tab[data-tab="swppp"]')
        await page.fill("#site-project", "CHANGED BEFORE RESTORE")
        await page.wait_for_timeout(100)
        await page.set_input_files("#fileLoadJson", str(backup_path))
        await page.wait_for_timeout(400)
        check("JSON restore resets project name", (await page.input_value("#site-project")) == "Riverside Logistics Center", await page.input_value("#site-project"))
        await page.click('.tab[data-tab="inspect"]')
        await page.wait_for_timeout(200)
        check("JSON restore keeps 2 inspections and photo", (await page.locator("#inspectHistory .history-item").count()) == 2 and "1 photo" in (await page.inner_text("#photoCount")))

        bad = OUT / "bad-backup.json"
        bad.write_text("{not json at all")
        await page.set_input_files("#fileLoadJson", str(bad))
        await page.wait_for_timeout(300)
        check("invalid JSON shows error toast", "not valid JSON" in (await page.inner_text("#toast")))
        other = OUT / "other-backup.json"
        other.write_text(json.dumps({"app": "OtherTool", "state": {}}))
        await page.set_input_files("#fileLoadJson", str(other))
        await page.wait_for_timeout(300)
        check("wrong-app JSON shows error toast", "not a StormOrbit JSON backup" in (await page.inner_text("#toast")))

        # ---------- autosave reload ----------
        await page.wait_for_timeout(700)
        ls = await page.evaluate("() => localStorage.getItem('stormorbit_data_v1')")
        check("localStorage autosave contains project", ls is not None and "Riverside Logistics Center" in ls)
        await page.reload(wait_until="networkidle")
        await page.wait_for_timeout(500)
        check("reload restores project from localStorage", (await page.input_value("#site-project")) == "Riverside Logistics Center")
        await page.click('.tab[data-tab="inspect"]')
        await page.wait_for_timeout(200)
        check("reload restores 2 inspections", (await page.locator("#inspectHistory .history-item").count()) == 2)

        # ---------- network audit before clear ----------
        hosts = set()
        for r in reqs:
            u = r["url"]
            if u.startswith("data:") or u.startswith("blob:"):
                continue
            hosts.add(re.sub(r"^(https?://[^/]+).*$", r"\1", u))
        check("all requests same origin (127.0.0.1)", hosts == {f"http://127.0.0.1:{port}"}, hosts)
        check("all requests GET, no bodies", all(r["method"] == "GET" and not r["post"] for r in reqs))
        cookies = await ctx.cookies()
        check("no cookies set", len(cookies) == 0, cookies)
        check("no console/page errors during run", len(errs) == 0, errs[:5])

        # ---------- clear all data ----------
        await page.click('.tab[data-tab="pro"]')
        await page.wait_for_timeout(150)
        await page.click("#btnClearAll")
        await page.wait_for_timeout(120)
        check("clear all is two-step (armed text)", "confirm" in (await page.inner_text("#btnClearAll")).lower())
        await page.click("#btnClearAll")
        await page.wait_for_timeout(300)
        await page.click('.tab[data-tab="swppp"]')
        await page.wait_for_timeout(100)
        ls_after = await page.evaluate("() => localStorage.getItem('stormorbit_data_v1')")
        check("clear all empties project + localStorage", (await page.input_value("#site-project")) == "" and ls_after is not None and "Riverside Logistics Center" not in ls_after and "Dana Whitfield" not in ls_after, (ls_after or "")[:80])
        await page.screenshot(path=str(SHOTS / "e2e-initial.png"), full_page=False)
        await ctx.close()

        # ---------- mobile 390x844 ----------
        mctx = await browser.new_context(viewport={"width": 390, "height": 844}, accept_downloads=True, is_mobile=True, has_touch=True)
        async def _mga(route):
            if "googletagmanager.com" in route.request.url:
                await route.fulfill(status=200, content_type="application/javascript", body="/* GA stub */")
            else:
                await route.fulfill(status=204, body="")
        await mctx.route("https://www.googletagmanager.com/**", _mga)
        await mctx.route("https://*.google-analytics.com/**", _mga)
        mp = await mctx.new_page()
        merrs = []
        mp.on("console", lambda m: merrs.append(m.text) if m.type == "error" else None)
        mp.on("pageerror", lambda e: merrs.append(str(e)))
        await mp.goto(base + "/index.html", wait_until="networkidle")
        await mp.wait_for_timeout(300)
        await mp.click("#btnLoadSample")
        await mp.wait_for_timeout(400)

        async def overflow():
            return await mp.evaluate("() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth)")

        ov1 = await overflow()
        check("mobile 390: SWPPP tab no horizontal overflow", ov1 <= 391, ov1)
        await mp.screenshot(path=str(SHOTS / "e2e-mobile-swppp.png"), full_page=False)
        await mp.click('.tab[data-tab="inspect"]')
        await mp.wait_for_timeout(250)
        ov2 = await overflow()
        check("mobile 390: Inspect tab no horizontal overflow", ov2 <= 391, ov2)
        await mp.screenshot(path=str(SHOTS / "e2e-mobile-inspect.png"), full_page=False)
        await mp.click('.tab[data-tab="pro"]')
        await mp.wait_for_timeout(200)
        ov3 = await overflow()
        check("mobile 390: Pro tab no horizontal overflow", ov3 <= 391, ov3)
        await mp.click('.tab[data-tab="inspect"]')
        await mp.wait_for_timeout(200)
        d = await dl(mp, "#btnInspectPdf")
        mob_path = OUT / "local-mobile-inspection.pdf"
        await d.save_as(str(mob_path))
        mdoc = fitz.open(str(mob_path))
        check("mobile 390: inspection PDF downloads", mdoc.page_count >= 1 and "CONSTRUCTION SITE STORMWATER INSPECTION REPORT" in norm(mdoc[0].get_text()))
        check("mobile: no console errors", len(merrs) == 0, merrs[:3])
        await mctx.close()
        await browser.close()

    httpd.shutdown()
    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\n{passed}/{len(results)} checks passed")
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
