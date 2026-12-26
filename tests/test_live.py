#!/usr/bin/env python3
"""StormOrbit live end-to-end test against the deployed GitHub Pages URL.

Run:
    FONTCONFIG_FILE=/workspace/work/ocr-tool/tests_dev/fonts.conf \\
    LD_LIBRARY_PATH=/workspace/.tmp/sysroot/usr/lib/x86_64-linux-gnu \\
    python3 tests/test_live.py
"""
import asyncio
import json
import pathlib
import re
import sys
import urllib.parse
import urllib.request
import warnings
import xml.etree.ElementTree as ET

warnings.filterwarnings("ignore")
import fitz  # PyMuPDF
from PIL import Image, ImageDraw
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
SHOTS = ROOT.parent / "screenshots"
OUT = ROOT.parent / "test-output"
SHOTS.mkdir(parents=True, exist_ok=True)
OUT.mkdir(parents=True, exist_ok=True)

LIVE = "https://stormorbit.runlocaltools.com/"
LEGACY = "http://2chil.github.io/StormOrbit/"
CANON = "https://stormorbit.runlocaltools.com/"
DISCLAIMER = "DRAFT SWPPP & inspection log builder — not engineering advice, legal opinion, or EPA/state stormwater permit certification. Verify requirements against your applicable federal EPA CGP or state NPDES general permit."
DISCLAIMER_PDF = DISCLAIMER.replace("—", "-")

results = []


def check(name, cond, extra=""):
    ok = bool(cond)
    results.append((name, ok, extra))
    print(("PASS " if ok else "FAIL ") + name + ((" :: " + str(extra)) if (extra and not ok) else ""))
    return ok


def norm(s):
    return re.sub(r"\s+", " ", s or "").strip()


def http_get(url, follow=True):
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            return None
    opener = urllib.request.build_opener() if follow else urllib.request.build_opener(NoRedirect)
    try:
        with opener.open(url, timeout=30) as r:
            return r.status, r.read(), r.geturl()
    except urllib.error.HTTPError as e:
        return e.code, b"", url
    except Exception:
        return 0, b"", url



def legacy_chain(url, max_hops=5):
    """Follow redirects hop by hop (no auto-follow); return (final status, final URL)."""
    class _NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, req, fp, code, msg, headers, newurl):
            return None

    loc = url
    st = 0
    for _ in range(max_hops):
        opener = urllib.request.build_opener(_NoRedirect)
        try:
            with opener.open(loc, timeout=30) as r:
                return r.status, r.geturl()
        except urllib.error.HTTPError as e:
            st = e.code
            nxt = e.headers.get("Location", "")
            if st in (301, 302, 303, 307, 308) and nxt:
                loc = urllib.parse.urljoin(loc, nxt)
                continue
            return st, loc
        except Exception:
            return 0, loc
    return st, loc


def static_checks():
    st, body, final = http_get(LIVE)
    check("live URL 200", st == 200 and len(body) > 5000, st)
    check("live final URL is stormorbit.runlocaltools.com/", final.rstrip("/") == LIVE.rstrip("/"), final)
    idx = body.decode("utf-8", "ignore")
    check("live canonical", f'<link rel="canonical" href="{CANON}"' in idx)
    check("live JSON-LD WebSite + WebApplication + FAQPage", '"WebSite"' in idx and '"WebApplication"' in idx and '"FAQPage"' in idx)
    check("live disclaimer", DISCLAIMER in norm(idx.replace("&amp;", "&")))

    st0, _, _ = http_get(LIVE, follow=False)
    check("live direct 200 (no redirect)", st0 == 200, st0)

    stl, finall = legacy_chain(LEGACY)
    check("legacy github.io URL chain ends at stormorbit.runlocaltools.com", stl == 200 and finall.rstrip("/") == LIVE.rstrip("/"), (stl, finall))
    stop, finallp = legacy_chain("https://runlocaltools.com/StormOrbit/")
    check("old runlocaltools.com/StormOrbit/ path redirects to stormorbit subdomain", stop == 200 and finallp.rstrip("/") == LIVE.rstrip("/"), (stop, finallp))

    for p in ["about.html", "faq.html", "privacy.html", "404.html", "robots.txt", "sitemap.xml", "manifest.webmanifest", "sw.js",
              "THIRD_PARTY_LICENSES.md", "README.md",
              "swppp-template.html", "swppp-inspection-checklist.html", "stormwater-inspection-report-template.html", "free-swppp-builder.html", "sw2-alternative.html", "safetyculture-alternative.html",
              "assets/style.css", "assets/library.js", "assets/app.js", "assets/pro.js", "assets/consent.js", "assets/ga-init.js",
              "assets/vendor/pdf-lib.min.js", "assets/og-image.png", "assets/favicon.svg", "assets/icon-192.png", "assets/icon-512.png"]:
        st, b, _ = http_get(LIVE + p)
        check("live static 200: " + p, st == 200 and len(b) > 0, st)

    st, sm, _ = http_get(LIVE + "sitemap.xml")
    smt = sm.decode("utf-8", "ignore")
    root = ET.fromstring(sm)
    ns = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
    locs = [e.text for e in root.findall("s:url/s:loc", ns)]
    check("live sitemap 10 URLs", len(locs) == 10 and CANON in smt and CANON + "faq.html" in locs, locs)
    check("live sitemap has pSEO pages", all(CANON + s in locs for s in ["swppp-template.html", "swppp-inspection-checklist.html", "stormwater-inspection-report-template.html", "free-swppp-builder.html", "sw2-alternative.html", "safetyculture-alternative.html"]), locs)

    st, scb, _ = http_get(LIVE + "safetyculture-alternative.html")
    sch = scb.decode("utf-8", "ignore")
    sct = re.search(r"<title>([^<]+)</title>", sch).group(1)
    scd = re.search(r'<meta name="description" content="([^"]+)"', sch).group(1)
    sc_ld = json.loads(re.findall(r'<script type="application/ld\+json">(.*?)</script>', sch, re.S)[0])
    sc_types = [n.get("@type") for n in sc_ld.get("@graph", [])]
    sc_faq = [n for n in sc_ld.get("@graph", []) if n.get("@type") == "FAQPage"][0]["mainEntity"]
    check("live safetyculture title 55-62 / desc 135-158", 55 <= len(sct) <= 62 and 135 <= len(scd.replace("&amp;", "&")) <= 158, (len(sct), len(scd)))
    check("live safetyculture JSON-LD WebPage+BreadcrumbList+FAQPage 6", all(t in sc_types for t in ["WebPage", "BreadcrumbList", "FAQPage"]) and len(sc_faq) == 6, sc_types)
    check("live safetyculture 2 pro-cta + Gumroad $19 + Qualified Inspector", sch.count('class="pro-cta"') == 2 and sch.count("https://2chil.gumroad.com/l/stormorbit-pro") == 2 and "Qualified Inspector" in sch)
    check("live safetyculture linked from home + sw2", 'href="safetyculture-alternative.html"' in idx and 'href="safetyculture-alternative.html"' in (http_get(LIVE + "sw2-alternative.html")[1]).decode("utf-8", "ignore"))

    st, rb, _ = http_get(LIVE + "robots.txt")
    check("live robots sitemap", b"Sitemap: https://stormorbit.runlocaltools.com/sitemap.xml" in rb)

    st, og, _ = http_get(LIVE + "assets/og-image.png")
    check("live og-image 1200x630", og[:8] == b"\x89PNG\r\n\x1a\n" and int.from_bytes(og[16:20], "big") == 1200 and int.from_bytes(og[20:24], "big") == 630)

    st, ab, _ = http_get(LIVE + "about.html")
    check("live about has non-affiliation note", "not an official epa" in ab.decode("utf-8", "ignore").lower())

    st, mf, _ = http_get(LIVE + "manifest.webmanifest")
    m = json.loads(mf)
    check("live manifest PWA", m.get("display") == "standalone" and m.get("start_url") == "./" and len(m.get("icons", [])) >= 2)

    st, sw, _ = http_get(LIVE + "sw.js")
    check("live sw.js caches local assets + v4", "caches.open" in sw.decode() and "./assets/app.js" in sw.decode() and "stormorbit-v4" in sw.decode() and "./assets/consent.js" in sw.decode())

    for name, canon in {"about.html": CANON + "about.html", "faq.html": CANON + "faq.html", "privacy.html": CANON + "privacy.html"}.items():
        st, b, _ = http_get(LIVE + name)
        h = b.decode("utf-8", "ignore")
        check("live " + name + " canonical + disclaimer", f'<link rel="canonical" href="{canon}"' in h and DISCLAIMER in norm(h.replace("&amp;", "&")))


def make_photo():
    im = Image.new("RGB", (2000, 1400), (110, 130, 150))
    d = ImageDraw.Draw(im)
    d.rectangle([300, 300, 1700, 1000], outline=(255, 255, 255), width=10)
    d.text((340, 340), "STORMORBIT LIVE TEST PHOTO - SILT FENCE", fill=(255, 255, 255))
    p = OUT / "live-photo.jpg"
    im.save(p, quality=85)
    return str(p)


async def dl(page, selector, timeout=60000):
    async with page.expect_download(timeout=timeout) as info:
        await page.click(selector)
    return await info.value


async def main():
    static_checks()
    photo = make_photo()

    async with async_playwright() as p:
        browser = await p.chromium.launch(args=["--disable-dev-shm-usage"])
        ctx = await browser.new_context(viewport={"width": 1280, "height": 900}, accept_downloads=True)
        page = await ctx.new_page()
        errs, reqs = [], []
        page.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: errs.append(str(e)))

        async def on_route(route):
            r = route.request
            reqs.append({"url": r.url, "method": r.method, "post": r.post_data})
            await route.continue_()

        await ctx.route("**/*", on_route)
        await page.goto(LIVE, wait_until="networkidle")
        await page.wait_for_timeout(600)

        check("live: no console/page errors on load", len(errs) == 0, errs[:3])
        check("live: page title", "StormOrbit" in (await page.title()))
        check("live: hero disclaimer exact visible", DISCLAIMER in norm(await page.inner_text(".disclaimer-bar")))
        check("live: 20 BMP items rendered", (await page.locator("#bmpList .bmp-item").count()) == 20)
        bmp_text = norm(await page.inner_text("#bmpList"))
        for nm in ["Silt Fence", "Inlet Protection", "Stabilized Construction Entrance", "Sediment Basin / Trap", "Concrete Washout"]:
            check("live: BMP library has " + nm, nm in bmp_text)
        check("live: BMP items have 4 fields each", (await page.locator('#bmpList .bmp-item [data-bmp-field="loc"]').count()) == 20 and (await page.locator('#bmpList .bmp-item [data-bmp-field="crit"]').count()) == 20)
        crit_val = await page.input_value('#bmpList [data-bmp-field="crit"][data-key="silt_fence"]')
        check("live: silt fence has editable inspection criteria", "one-third" in crit_val, crit_val[:80])

        pc = norm(await page.inner_text("#permitCard"))
        check("live: default permit card = EPA 2022 CGP", "EPA 2022 Construction General Permit" in pc and "0.25 inches" in pc and "7 calendar days" in pc and "Part 4.2" in pc, pc[:200])
        check("live: Pro tab live: Gumroad $19 + Activate license + modal", "$19" in (await page.inner_text("#panel-pro")) and (await page.get_attribute("#proBuyBtn", "href")) == "https://2chil.gumroad.com/l/stormorbit-pro" and "Already bought? Activate license" in (await page.inner_text("#panel-pro")) and await page.locator("#proModal").count() == 1)
        check("live: pro.js loaded in page", await page.evaluate("!!window.StormPro"))

        # permit switching
        await page.select_option("#permit-type", "ca2022")
        await page.wait_for_timeout(120)
        pc = norm(await page.inner_text("#permitCard"))
        check("live: CA permit card (WQ 2022-0057-DWQ, QSD/QSP, 72h/96h)", "Order WQ 2022-0057-DWQ" in pc and "Qualified SWPPP Developer" in pc and "72 hours" in pc and "96 hours" in pc, pc[:160])
        await page.select_option("#permit-type", "tx")
        await page.wait_for_timeout(120)
        pc = norm(await page.inner_text("#permitCard"))
        check("live: TX permit card (TXR150000, 14-day, 0.5 in, SWP3)", "TXR150000" in pc and "14 calendar days" in pc and "0.5 inches" in pc and "SWP3" in pc, pc[:160])
        await page.select_option("#permit-type", "fl")
        await page.wait_for_timeout(120)
        pc = norm(await page.inner_text("#permitCard"))
        check("live: FL permit card (7-day + 24h 0.5 in + 7-day corrective)", "7 calendar days AND within 24 hours" in pc and "0.5 inches" in pc and "7 calendar days following" in pc, pc[:160])
        await page.select_option("#permit-type", "epa2022")
        await page.wait_for_timeout(120)

        # site info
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
        check("live: eligibility >= 1 acre note", "2.4 acres" in elig and "1 acre or more" in elig, elig)

        # BMPs
        await page.click("#btnBmpStarter")
        await page.wait_for_timeout(150)
        check("live: starter set selects 5 BMPs", "5 of 20" in (await page.inner_text("#bmpProgress")) and (await page.locator(".bmp-item.selected").count()) == 5)
        await page.fill('#bmpList [data-bmp-field="loc"][data-key="silt_fence"]', "Perimeter along Harbor ditch")
        await page.fill('#bmpList [data-bmp-field="qty"][data-key="silt_fence"]', "480")
        await page.fill('#bmpList [data-bmp-field="loc"][data-key="inlet_protection"]', "DI-1 and DI-2 on Harbor Rd")
        await page.fill('#bmpList [data-bmp-field="qty"][data-key="inlet_protection"]', "2")
        await page.fill('#bmpList [data-bmp-field="loc"][data-key="stabilized_entrance"]', "Main gate off Harbor Rd")
        await page.fill('#bmpList [data-bmp-field="loc"][data-key="sediment_basin"]', "Southwest corner outfall")
        await page.fill('#bmpList [data-bmp-field="loc"][data-key="concrete_washout"]', "West of lot 3")
        await page.wait_for_timeout(150)

        # tables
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

        await page.click("#btnAddTraining")
        await page.wait_for_timeout(100)
        row = page.locator("#trainingBody tr").first
        await row.locator('[data-f="name"]').fill("Dana Whitfield")
        await row.locator('[data-f="role"]').fill("Environmental Coordinator")
        await row.locator('[data-f="resp"]').fill("Inspections, records, SWPPP revisions")
        await row.locator('[data-f="date"]').fill("2026-11-01")
        await page.wait_for_timeout(100)

        await page.click("#btnAddCorrective")
        await page.wait_for_timeout(100)
        row = page.locator("#correctiveBody tr").first
        await row.locator('[data-f="date"]').fill("2026-12-28")
        await page.wait_for_timeout(120)
        d1 = await row.locator('[data-f="due"]').input_value()
        check("live: corrective due auto = date + 7 days (2027-01-04)", d1 == "2027-01-04", d1)
        await row.locator('[data-f="issue"]').fill("Silt fence sagging at station 1+20")
        await row.locator('[data-f="bmp"]').fill("Silt Fence — station 1+20")
        await row.locator('[data-f="action"]').fill("Re-stake and re-set fabric")
        await row.locator('[data-f="owner"]').fill("Crew A")
        await page.wait_for_timeout(150)

        prog = norm(await page.inner_text("#swpppProgress"))
        check("live: completeness 10 of 10", "10 of 10" in prog, prog)
        await page.screenshot(path=str(SHOTS / "live-swppp.png"), full_page=False)

        # inspection tab
        await page.click('.tab[data-tab="inspect"]')
        await page.wait_for_timeout(250)
        check("live: inspection BMP checklist has 5 selected BMPs", (await page.locator("#inspBmpList .insp-item").count()) == 5)
        check("live: general site conditions has 7 items", (await page.locator("#inspGeneralList .insp-item").count()) == 7)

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
        check("live: inspection summary Pass 10 / Fail 1 / N/A 1", "Pass 10" in summ and "Fail 1" in summ and "N/A 1" in summ, summ)

        await page.click("#btnAddInspAction")
        await page.wait_for_timeout(100)
        arow = page.locator("#inspActionsBody tr").first
        adue = await arow.locator('[data-f="due"]').input_value()
        check("live: inspection action due = inspection date + 7 (2026-12-27)", adue == "2026-12-27", adue)
        await arow.locator('[data-f="issue"]').fill("Silt fence sagging at station 1+20")
        await arow.locator('[data-f="action"]').fill("Re-stake and re-set fabric")
        await arow.locator('[data-f="owner"]').fill("Crew A")
        await page.wait_for_timeout(150)

        await page.set_input_files("#photoInput", photo)
        await page.wait_for_timeout(900)
        pcnt = await page.inner_text("#photoCount")
        check("live: photo attached & resized (1 photo)", "1 photo" in pcnt, pcnt)
        nat = await page.evaluate("() => { const im = document.querySelector('#photoList img'); return im ? [im.naturalWidth, im.naturalHeight] : null; }")
        check("live: photo resized to max 1200 px", nat is not None and max(nat) == 1200 and nat[1] == 840, nat)
        await page.fill("#photoList [data-photo-cap]", "Silt fence at station 1+20")
        await page.wait_for_timeout(150)
        await page.screenshot(path=str(SHOTS / "live-inspection.png"), full_page=True)

        # SWPPP PDF
        await page.click('.tab[data-tab="swppp"]')
        await page.wait_for_timeout(100)
        d = await dl(page, "#btnSwpppPdf")
        swppp_path = OUT / "live-swppp.pdf"
        await d.save_as(str(swppp_path))
        doc = fitz.open(str(swppp_path))
        pages = [norm(pg.get_text()) for pg in doc]
        alltext = " ".join(pages)
        check("live PDF: SWPPP has 3+ pages", len(pages) >= 3, len(pages))
        check("live PDF: SWPPP cover title DRAFT", "STORMWATER POLLUTION PREVENTION PLAN" in pages[0] and "DRAFT" in pages[0])
        check("live PDF: SWPPP project + operator", "Riverside Logistics Center" in alltext and "Harbor Holdings LLC" in alltext)
        check("live PDF: SWPPP site address + receiving water", "900 Harbor Rd" in alltext and "Unnamed ditch to Tampa Bay" in alltext)
        check("live PDF: SWPPP permit coverage & 0.25 in rule", "EPA 2022 Construction General Permit" in alltext and "0.25 inches" in alltext and "Part 4.2" in alltext)
        check("live PDF: SWPPP all 5 BMPs", all(x in alltext for x in ["Silt Fence", "Inlet Protection", "Stabilized Construction Entrance", "Sediment Basin / Trap", "Concrete Washout"]))
        check("live PDF: SWPPP BMP location + qty + criteria", "Perimeter along Harbor ditch" in alltext and "480" in alltext and "one-third of the fence height" in alltext)
        check("live PDF: SWPPP spill hazmat + procedures", "Diesel fuel" in alltext and "Stop the source" in alltext and "Site trailer and fuel trailer" in alltext)
        check("live PDF: SWPPP training + delegation", "Dana Whitfield" in alltext and "Operator designates" in alltext and "Inspections, records, SWPPP revisions" in alltext)
        check("live PDF: SWPPP corrective action log row", "Silt fence sagging at station 1+20" in alltext and "Re-stake and re-set fabric" in alltext and "Jan 4, 2027" in alltext)
        check("live PDF: SWPPP signature/certification", "CERTIFICATION & SIGNATURE" in alltext and "SWPPP preparer signature" in alltext)
        check("live PDF: SWPPP disclaimer on every page", all(DISCLAIMER_PDF in pg for pg in pages))
        check("live PDF: SWPPP page numbers on every page", all(f"Page {i+1} of {len(pages)}" in pg for i, pg in enumerate(pages)))
        check("live PDF: SWPPP zero embedded images (vector text)", sum(len(pg.get_images()) for pg in doc) == 0)
        check("live PDF: SWPPP metadata title", "SWPPP (DRAFT)" in (doc.metadata or {}).get("title", ""), (doc.metadata or {}).get("title"))
        doc.close()

        # Inspection PDF
        await page.click('.tab[data-tab="inspect"]')
        await page.wait_for_timeout(200)
        d = await dl(page, "#btnInspectPdf")
        insp_path = OUT / "live-inspection.pdf"
        await d.save_as(str(insp_path))
        doc2 = fitz.open(str(insp_path))
        ipages = [norm(pg.get_text()) for pg in doc2]
        itext = " ".join(ipages)
        check("live PDF: inspection title + draft + type", "CONSTRUCTION SITE STORMWATER INSPECTION REPORT" in itext and "DRAFT" in itext and "Post-storm" in itext)
        check("live PDF: inspection project/site/permit", "Riverside Logistics Center" in itext and "900 Harbor Rd" in itext and "FLR10 / NOI 55120" in itext)
        check("live PDF: inspection date/time/inspector", "December 20, 2026" in itext and "8:15 AM" in itext and "Dana Whitfield" in itext and "QSP" in itext)
        check("live PDF: inspection rainfall + weather + discharge", "0.35" in itext and "1.80" in itext and "Overcast" in itext and "Discharge observed: Yes" in itext and "Clear, no sheen" in itext)
        check("live PDF: inspection BMP rows Pass/Fail/N/A", "Silt Fence" in itext and "Fail" in itext and "Pass" in itext and "N/A" in itext and "Concrete Washout" in itext)
        check("live PDF: inspection BMP observations", "Fabric sagging between stakes; re-stake and reset" in itext and "Sock intact; sediment at 20 percent of capacity" in itext)
        check("live PDF: inspection general site conditions", "Access roads, site exits & off-site sediment tracking" in itext and "Street swept; no tracking" in itext)
        check("live PDF: inspection corrective action + due date", "Silt fence sagging at station 1+20" in itext and "Re-stake and re-set fabric" in itext and "Dec 27, 2026" in itext)
        check("live PDF: inspection photo caption + embedded photo", "Photo 1 - Silt fence at station 1+20" in itext and sum(len(pg.get_images()) for pg in doc2) >= 1)
        img_ok = False
        for pg in doc2:
            for im in pg.get_images(full=True):
                pix = doc2.extract_image(im[0])
                if pix and pix.get("width", 0) <= 1200 and pix.get("height", 0) <= 1200:
                    img_ok = True
        check("live PDF: inspection embedded photo <= 1200 px", img_ok)
        check("live PDF: inspection signatures", "Inspector signature" in itext and "Reviewer signature" in itext)
        check("live PDF: inspection disclaimer on every page", all(DISCLAIMER_PDF in pg for pg in ipages))
        check("live PDF: inspection page numbers on every page", all(f"Page {i+1} of {len(ipages)}" in pg for i, pg in enumerate(ipages)))
        doc2.close()

        # JSON save / restore
        d = await dl(page, "#btnSaveJson")
        backup_path = OUT / "live-backup.json"
        await d.save_as(str(backup_path))
        bk = json.loads(backup_path.read_text())
        check("live JSON: app + disclaimer + state", bk.get("app") == "StormOrbit" and bk.get("disclaimer") == DISCLAIMER and bk["state"]["site"]["project"] == "Riverside Logistics Center")
        check("live JSON: 1 inspection + 1 photo", len(bk["state"]["inspections"]) == 1 and len(bk["state"]["inspections"][0].get("photos", [])) == 1)
        check("live JSON: photo is resized JPEG data URL", bk["state"]["inspections"][0]["photos"][0]["data"].startswith("data:image/jpeg;base64,"))

        await page.click('.tab[data-tab="swppp"]')
        await page.fill("#site-project", "CHANGED BEFORE RESTORE")
        await page.wait_for_timeout(100)
        await page.set_input_files("#fileLoadJson", str(backup_path))
        await page.wait_for_timeout(500)
        check("live: JSON restore resets project name", (await page.input_value("#site-project")) == "Riverside Logistics Center", await page.input_value("#site-project"))
        await page.click('.tab[data-tab="inspect"]')
        await page.wait_for_timeout(250)
        check("live: JSON restore keeps photo", "1 photo" in (await page.inner_text("#photoCount")))

        # autosave reload
        await page.wait_for_timeout(700)
        ls = await page.evaluate("() => localStorage.getItem('stormorbit_data_v1')")
        check("live: localStorage autosave contains project", ls is not None and "Riverside Logistics Center" in ls)
        await page.reload(wait_until="networkidle")
        await page.wait_for_timeout(600)
        check("live: reload restores project from localStorage", (await page.input_value("#site-project")) == "Riverside Logistics Center")
        await page.click('.tab[data-tab="inspect"]')
        await page.wait_for_timeout(250)
        check("live: reload restores inspection", "1 photo" in (await page.inner_text("#photoCount")))

        # network audit
        def _ga(u):
            return ("googletagmanager.com" in u) or ("google-analytics.com" in u) or ("analytics.google.com" in u)
        bad_host = [r for r in reqs if not (r["url"].startswith("https://stormorbit.runlocaltools.com/") or r["url"].startswith("data:") or r["url"].startswith("blob:") or _ga(r["url"]))]
        check("live network: only stormorbit.runlocaltools.com + GA4 requests", len(bad_host) == 0, bad_host[:3])
        check("live network: GET only, no bodies (non-GA)", all(r["method"] == "GET" and r["post"] is None for r in reqs if not _ga(r["url"])))
        check("live: no console/page errors", len(errs) == 0, errs[:5])
        await ctx.close()

        # mobile 390x844
        mctx = await browser.new_context(viewport={"width": 390, "height": 844}, accept_downloads=True, is_mobile=True, has_touch=True)
        mp = await mctx.new_page()
        merrs = []
        mp.on("console", lambda m: merrs.append(m.text) if m.type == "error" else None)
        mp.on("pageerror", lambda e: merrs.append(str(e)))
        await mp.goto(LIVE, wait_until="networkidle")
        await mp.wait_for_timeout(400)
        await mp.click("#btnLoadSample")
        await mp.wait_for_timeout(500)

        async def overflow():
            return await mp.evaluate("() => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth)")

        ov1 = await overflow()
        check("live mobile 390: SWPPP tab no horizontal overflow", ov1 <= 391, ov1)
        await mp.screenshot(path=str(SHOTS / "live-mobile-swppp.png"), full_page=False)
        await mp.click('.tab[data-tab="inspect"]')
        await mp.wait_for_timeout(250)
        ov2 = await overflow()
        check("live mobile 390: Inspect tab no horizontal overflow", ov2 <= 391, ov2)
        await mp.click('.tab[data-tab="pro"]')
        await mp.wait_for_timeout(200)
        ov3 = await overflow()
        check("live mobile 390: Pro tab no horizontal overflow", ov3 <= 391, ov3)
        await mp.click('.tab[data-tab="inspect"]')
        await mp.wait_for_timeout(250)
        d = await dl(mp, "#btnInspectPdf")
        mob_path = OUT / "live-mobile-inspection.pdf"
        await d.save_as(str(mob_path))
        md = fitz.open(str(mob_path))
        check("live mobile: inspection PDF downloads", md.page_count >= 1 and "CONSTRUCTION SITE STORMWATER INSPECTION REPORT" in norm(md[0].get_text()))
        md.close()
        check("live mobile: console errors 0", len(merrs) == 0, merrs[:3])
        await mp.screenshot(path=str(SHOTS / "live-mobile-inspect.png"), full_page=False)
        await mctx.close()
        await browser.close()

    passed = sum(1 for _, ok, _ in results if ok)
    total = len(results)
    print("\n==== %d/%d checks passed ====" % (passed, total))
    failed = [n for n, ok, _ in results if not ok]
    if failed:
        print("FAILED:")
        for n in failed:
            print("  -", n)
    return 0 if passed == total else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
