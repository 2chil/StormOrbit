#!/usr/bin/env python3
"""StormOrbit Pro E2E test (local static server + headless Chromium + PyMuPDF)."""
import asyncio
import functools
import http.server
import io
import json
import pathlib
import re
import sys
import threading
import warnings
import zipfile
import xml.etree.ElementTree as ET
from urllib.parse import parse_qs, unquote

warnings.filterwarnings("ignore")
import fitz
from PIL import Image, ImageDraw
from playwright.async_api import async_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT.parent / "test-output"
OUT.mkdir(parents=True, exist_ok=True)

PRODUCT_URL = "https://2chil.gumroad.com/l/stormorbit-pro"
PRODUCT_ID = "4We_bL-EpM1EpVSNPIARFQ=="

results = []
BUCKET = {"page_errors": [], "console_errors": [], "verify_requests": []}


def check(name, ok, detail=""):
    results.append((name, bool(ok), detail))
    print(("PASS " if ok else "FAIL ") + name + (f" — {detail}" if detail else ""), flush=True)


def attach(page):
    page.on("pageerror", lambda e: BUCKET["page_errors"].append(str(e)))
    page.on("console", lambda m: BUCKET["console_errors"].append(m.text) if m.type == "error" else None)


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def start_server():
    handler = functools.partial(QuietHandler, directory=str(ROOT))
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


def make_logo(path):
    img = Image.new("RGB", (240, 80), (16, 60, 72))
    d = ImageDraw.Draw(img)
    d.rectangle((8, 8, 231, 71), outline=(245, 200, 80), width=4)
    d.text((24, 30), "TIDEWATER CIVIL", fill=(255, 255, 255))
    img.save(path)
    return path


async def make_verify_response(route, request, valid_key):
    body = request.post_data or ""
    BUCKET["verify_requests"].append(body)
    q = parse_qs(body)
    key = (q.get("license_key") or [""])[0]
    pid = (q.get("product_id") or [""])[0]
    if key == valid_key and pid == PRODUCT_ID:
        await route.fulfill(status=200, content_type="application/json", body=json.dumps({
            "success": True,
            "purchase": {"email": "buyer@example.com", "product_id": PRODUCT_ID, "refunded": False,
                         "chargebacked": False, "disputed": False, "license_key": key}
        }))
    else:
        await route.fulfill(status=404, content_type="application/json", body=json.dumps({
            "success": False, "message": "That license does not exist for the provided product."
        }))


async def download_via(page, selector, dest_name):
    async with page.expect_download(timeout=60000) as dl:
        await page.click(selector)
    d = await dl.value
    path = OUT / dest_name
    await d.save_as(str(path))
    return d.suggested_filename, path


async def text(page, sel):
    return (await page.text_content(sel)) or ""


def pdf_text(path):
    d = fitz.open(str(path))
    pages = [p.get_text("text") for p in d]
    imgs = [len(p.get_images()) for p in d]
    d.close()
    return [" ".join(p.split()) for p in pages], imgs


async def main():
    srv, port = start_server()
    base = f"http://127.0.0.1:{port}/"
    valid_key = "VALID-KEY-1234-ABCD"
    logo_path = make_logo(OUT / "storm-pro-logo-test.png")

    # ---------- static ----------
    idx = (ROOT / "index.html").read_text(encoding="utf-8")
    projs = (ROOT / "assets/pro.js").read_text(encoding="utf-8")
    check("static: index Pro section Gumroad URL", PRODUCT_URL in idx and "Buy StormOrbit Pro — $19" in idx)
    check("static: Activate license button + modal", 'id="proActivateBtn"' in idx and 'id="proModal"' in idx and "Already bought? Activate license" in idx and "Activate license</button>" in idx)
    check("static: pro.js PRODUCT_ID matches Gumroad", f"'{PRODUCT_ID}'" in projs)
    check("static: pro.js PRODUCT_URL matches", f"'{PRODUCT_URL}'" in projs)
    check("static: Gumroad verify endpoint", "https://api.gumroad.com/v2/licenses/verify" in projs)
    ld = json.loads(re.search(r'<script type="application/ld\+json">(.*?)</script>', idx, re.S).group(1))
    app = [g for g in ld["@graph"] if g["@type"] == "WebApplication"][0]
    check("static: JSON-LD Pro offer $19 live", any(o.get("price") == "19" and o.get("url") == PRODUCT_URL for o in app["offers"]))
    check("static: no 'not on sale' / 'Planned' left in index", "not on sale" not in idx and "Planned" not in idx)
    check("static: index loads pro.js before app.js", idx.index('src="assets/pro.js"') < idx.index('src="assets/app.js"'))
    check("static: Pro tools present in panel", all(x in idx for x in ['id="proSaveSiteBtn"', 'id="proLogoBtn"', 'id="proSignSaveBtn"', 'id="proInspectionZipBtn"']))
    sw = (ROOT / "sw.js").read_text(encoding="utf-8")
    check("static: sw.js caches pro.js and bumped cache", "./assets/pro.js" in sw and "stormorbit-v4" in sw)

    async with async_playwright() as pw:
        browser = await pw.chromium.launch()
        ctx = await browser.new_context(viewport={"width": 1280, "height": 900}, accept_downloads=True)
        page = await ctx.new_page()
        attach(page)
        await ctx.route("https://api.gumroad.com/v2/licenses/verify", lambda route, request: make_verify_response(route, request, valid_key))
        await page.goto(base + "index.html", wait_until="load")
        await page.wait_for_selector("#proStateText", state="attached")

        # ---------- free state ----------
        check("free: Pro inactive", "not active" in (await text(page, "#proStateText")))
        await page.click('.tab[data-tab="pro"]')
        await page.wait_for_selector("#panel-pro:not([hidden])")
        hint = await text(page, "#proLibraryHint")
        check("free: library hint mentions 1 site slot", "1 site slot" in hint, hint)
        # load sample site (on SWPPP tab) then save
        await page.click('.tab[data-tab="swppp"]')
        await page.click("#btnLoadSample")
        await page.wait_for_timeout(400)
        proj_name = await page.input_value("#site-project")
        proj_pdf = proj_name.replace("—", "-")
        check("free: sample site loaded", "Elm Creek" in proj_name, proj_name)
        await page.click('.tab[data-tab="pro"]')
        await page.fill("#proSiteName", "First Free Site")
        await page.click("#proSaveSiteBtn")
        await page.wait_for_timeout(300)
        check("free: 1 saved site allowed", await page.locator("#proSiteList .pro-item").count() == 1)
        await page.fill("#proSiteName", "Second Site Should Gate")
        await page.click("#proSaveSiteBtn")
        await page.wait_for_selector("#proModal:not([hidden])")
        check("free: second site opens license modal", await page.is_visible("#proModal") and "Pro" in (await text(page, "#proModalTitle")))
        check("free: second site not saved", await page.locator("#proSiteList .pro-item").count() == 1)
        await page.click("#btnProClose")
        await page.wait_for_selector("#proModal", state="hidden")
        # free gates: logo, signature, ZIP
        await page.click("#proLogoBtn")
        await page.wait_for_selector("#proModal:not([hidden])")
        check("free: logo button gated", await page.is_visible("#proModal"))
        await page.click("#btnProClose")
        await page.wait_for_selector("#proModal", state="hidden")
        await page.fill("#proSignName", "Gated Signer")
        await page.click("#proSignSaveBtn")
        await page.wait_for_selector("#proModal:not([hidden])")
        check("free: signature gated", await page.is_visible("#proModal"))
        await page.click("#btnProClose")
        await page.wait_for_selector("#proModal", state="hidden")
        await page.click("#proInspectionZipBtn")
        await page.wait_for_selector("#proModal:not([hidden])")
        check("free: inspection ZIP gated", await page.is_visible("#proModal"))
        await page.click("#btnProClose")
        await page.wait_for_selector("#proModal", state="hidden")
        check("free: no license stored yet", await page.evaluate("localStorage.getItem('stormorbit_pro_license')") is None)

        # ---------- license modal ----------
        await page.click("#proActivateBtn")
        await page.wait_for_selector("#proModal:not([hidden])")
        await page.click("#btnActivate")
        await page.wait_for_timeout(150)
        check("modal: empty key error", "Paste your Gumroad license key" in (await text(page, "#licenseStatus")))
        await page.fill("#licenseKeyInput", "abc")
        await page.click("#btnActivate")
        await page.wait_for_timeout(150)
        check("modal: short key error", "look like" in (await text(page, "#licenseStatus")) or "doesn" in (await text(page, "#licenseStatus")))
        await page.fill("#licenseKeyInput", "INVALID-KEY-0000-0000")
        await page.click("#btnActivate")
        await page.wait_for_timeout(600)
        st = await text(page, "#licenseStatus")
        check("modal: invalid key error shown", "recognized" in st, st)
        check("modal: verify called with product_id", any(PRODUCT_ID in unquote(r) for r in BUCKET["verify_requests"]))
        check("modal: still inactive after invalid key", await page.evaluate("localStorage.getItem('stormorbit_pro_license')") is None)

        await page.fill("#licenseKeyInput", valid_key)
        await page.click("#btnActivate")
        await page.wait_for_timeout(700)
        check("modal: valid key unlocks Pro", "Pro unlocked" in (await text(page, "#licenseStatus")))
        stored = await page.evaluate("localStorage.getItem('stormorbit_pro_license')")
        check("modal: license stored in localStorage", stored is not None and valid_key in stored and PRODUCT_ID in stored)
        check("modal: masked key shown", await page.locator("#modalActive").is_visible() and valid_key not in (await text(page, "#modalActiveKey")) and "…" in (await text(page, "#modalActiveKey")))
        check("modal: body pro-active class", await page.evaluate("document.body.classList.contains('pro-active')"))
        await page.click("#btnProClose")
        await page.wait_for_selector("#proModal", state="hidden")
        check("pro: state text updated", "active" in (await text(page, "#proStateText")).lower() and (await text(page, "#proActivateBtn")) == "Manage license")

        # ---------- unlimited sites ----------
        await page.fill("#proSiteName", "Second Pro Site")
        await page.click("#proSaveSiteBtn")
        await page.wait_for_timeout(300)
        await page.fill("#proSiteName", "Third Pro Site")
        await page.click("#proSaveSiteBtn")
        await page.wait_for_timeout(300)
        check("pro: 3 saved sites", await page.locator("#proSiteList .pro-item").count() == 3)
        # load first after changing the current site
        await page.click('.tab[data-tab="swppp"]')
        await page.fill("#site-project", "CHANGED SITE NAME")
        await page.click('.tab[data-tab="pro"]')
        await page.locator("#proSiteList .pro-item", has_text="First Free Site").locator("[data-pro-load]").click()
        await page.wait_for_timeout(500)
        await page.click('.tab[data-tab="swppp"]')
        check("pro: load site restores project name", (await page.input_value("#site-project")) == proj_name, await page.input_value("#site-project"))
        await page.click('.tab[data-tab="pro"]')
        await page.locator("#proSiteList .pro-item", has_text="Third Pro Site").locator("[data-pro-del]").click()
        await page.wait_for_timeout(300)
        check("pro: delete removes site", await page.locator("#proSiteList .pro-item").count() == 2)

        # ---------- logo + signature ----------
        await page.set_input_files("#proLogoInput", str(logo_path))
        await page.wait_for_function("document.getElementById('proLogoPreview') && !document.getElementById('proLogoPreview').hidden")
        check("pro: logo preview visible", await page.locator("#proLogoPreview").is_visible())
        brand = await page.evaluate("localStorage.getItem('stormorbit_brand_v1')")
        check("pro: logo stored in localStorage", brand is not None and "data:image/png" in brand)
        await page.fill("#proSignName", "Jordan Lee, QSP")
        await page.fill("#proSignTitle", "Qualified Stormwater Professional")
        await page.click("#proSignSaveBtn")
        await page.wait_for_timeout(150)
        brand2 = json.loads(await page.evaluate("localStorage.getItem('stormorbit_brand_v1')"))
        check("pro: signature saved", brand2.get("signName") == "Jordan Lee, QSP" and brand2.get("signTitle") == "Qualified Stormwater Professional", str(brand2.get("signName")))

        # SWPPP PDF with logo + signature
        await page.click('.tab[data-tab="swppp"]')
        fname, swppp_path = await download_via(page, "#btnSwpppPdf", "storm-pro-swppp.pdf")
        pages, imgs = pdf_text(swppp_path)
        alltext = " ".join(pages)
        check("pro: SWPPP PDF downloaded", fname.startswith("SWPPP-DRAFT-") and fname.endswith(".pdf"), fname)
        check("pro: logo image drawn on SWPPP page 1", imgs[0] >= 1, str(imgs))
        check("pro: signature block drawn on SWPPP PDF", "Jordan Lee, QSP, Qualified Stormwater Professional" in alltext)
        check("pro: SWPPP text intact (project / plan)", proj_pdf in alltext and "STORMWATER POLLUTION PREVENTION PLAN" in alltext)

        # make a second inspection so the ZIP has 2 PDFs
        await page.click('.tab[data-tab="inspect"]')
        await page.click("#btnNewInspection")
        await page.wait_for_timeout(250)
        await page.fill("#insp-date", "2026-12-22")
        await page.fill("#insp-name", "Dana Whitfield")
        await page.wait_for_timeout(150)
        n_hist = await page.locator("#inspectHistory .history-item").count()
        check("pro: second inspection created", n_hist >= 2, str(n_hist))
        fname_i, insp_path = await download_via(page, "#btnInspectPdf", "storm-pro-inspection.pdf")
        ipages, iimgs = pdf_text(insp_path)
        itext = " ".join(ipages)
        check("pro: inspection PDF has logo on page 1", iimgs[0] >= 1, str(iimgs))
        check("pro: inspection PDF has signature block", "Jordan Lee, QSP, Qualified Stormwater Professional" in itext)
        check("pro: inspection PDF text intact", "CONSTRUCTION SITE STORMWATER INSPECTION REPORT" in itext and proj_pdf in itext)

        # ---------- inspection ZIP ----------
        await page.click('.tab[data-tab="pro"]')
        fname_z, zip_path = await download_via(page, "#proInspectionZipBtn", "storm-pro-inspections.zip")
        check("pro: inspection ZIP filename", fname_z == "stormorbit-inspections.zip", fname_z)
        zz = zipfile.ZipFile(str(zip_path))
        names = zz.namelist()
        pdfs = [n for n in names if n.endswith(".pdf")]
        check("pro: ZIP has one PDF per inspection + manifest", len(pdfs) == n_hist and "manifest.json" in names, str(names))
        check("pro: ZIP integrity", zz.testzip() is None)
        man = json.loads(zz.read("manifest.json").decode("utf-8"))
        check("pro: manifest lists inspections", man.get("app") == "StormOrbit" and len(man.get("inspections", [])) == n_hist and proj_name in man.get("project", ""))
        zdoc = fitz.open(stream=zz.read(pdfs[0]), filetype="pdf")
        ztxt = " ".join(zdoc[0].get_text("text").split())
        zdoc.close()
        zz.close()
        check("pro: ZIP PDF parses", "STORMWATER POLLUTION PREVENTION PLAN" in ztxt or "CONSTRUCTION SITE STORMWATER INSPECTION REPORT" in ztxt, ztxt[:80])

        # ---------- deactivate ----------
        await page.click("#proActivateBtn")
        await page.wait_for_selector("#proModal:not([hidden])")
        await page.click("#btnDeactivate")
        await page.wait_for_timeout(200)
        check("deactivate: license removed", await page.evaluate("localStorage.getItem('stormorbit_pro_license')") is None)
        check("deactivate: state text inactive", "not active" in (await text(page, "#proStateText")))
        await page.click("#btnProClose")
        await page.wait_for_selector("#proModal", state="hidden")
        await page.click('.tab[data-tab="swppp"]')
        _, swppp2 = await download_via(page, "#btnSwpppPdf", "storm-pro-swppp-nologo.pdf")
        pages2, imgs2 = pdf_text(swppp2)
        check("deactivate: logo not drawn on SWPPP", imgs2[0] == 0, str(imgs2))
        check("deactivate: signature not drawn", "Jordan Lee, QSP, Qualified Stormwater Professional" not in " ".join(pages2))
        await page.click('.tab[data-tab="pro"]')
        await page.click("#proInspectionZipBtn")
        await page.wait_for_selector("#proModal:not([hidden])")
        check("deactivate: ZIP gated again", await page.is_visible("#proModal"))
        await page.click("#btnProClose")

        # reactivate → reload persists
        await page.click("#proActivateBtn")
        await page.wait_for_selector("#proModal:not([hidden])")
        await page.fill("#licenseKeyInput", valid_key)
        await page.click("#btnActivate")
        await page.wait_for_timeout(600)
        await page.reload(wait_until="load")
        await page.wait_for_selector("#proStateText", state="attached")
        check("reload: Pro stays active from localStorage", "active" in (await text(page, "#proStateText")).lower())
        check("reload: saved sites listed", await page.locator("#proSiteList .pro-item").count() == 2)

        # free core regression: site sample -> SWPPP PDF, inspection PDF
        await page.click('.tab[data-tab="swppp"]')
        await page.click("#btnLoadSample")
        await page.wait_for_timeout(300)
        _, reg = await download_via(page, "#btnSwpppPdf", "storm-pro-regression.pdf")
        rp, ri = pdf_text(reg)
        check("regression: sample SWPPP PDF built (3+ pages)", len(rp) >= 3 and "STORMWATER POLLUTION PREVENTION PLAN" in rp[0])

        check("errors: zero page errors", len(BUCKET["page_errors"]) == 0, str(BUCKET["page_errors"][:3]))
        console_left = [m for m in BUCKET["console_errors"] if "404" not in m]
        check("errors: zero console errors (expected 404 stub filtered)", len(console_left) == 0, str(console_left[:3]))
        await browser.close()

    srv.shutdown()
    passed = sum(1 for _, ok, _ in results if ok)
    print(f"\n==== {passed}/{len(results)} checks passed ====", flush=True)
    fails = [n for n, ok, _ in results if not ok]
    if fails:
        print("FAILED:", flush=True)
        for n in fails:
            print("  -", n, flush=True)
    sys.exit(0 if passed == len(results) else 1)


if __name__ == "__main__":
    asyncio.run(main())
