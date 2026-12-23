#!/usr/bin/env python3
"""StormOrbit Pro — live E2E (https://stormorbit.runlocaltools.com/ + Gumroad)."""
import asyncio
import json
import pathlib
import sys
import urllib.parse
import urllib.request
import warnings
import zipfile

warnings.filterwarnings("ignore")
import fitz
from PIL import Image, ImageDraw
from playwright.async_api import async_playwright

BASE = "https://stormorbit.runlocaltools.com/"
GUMROAD_URL = "https://2chil.gumroad.com/l/stormorbit-pro"
PRODUCT_ID = "4We_bL-EpM1EpVSNPIARFQ=="
SITE = pathlib.Path(__file__).resolve().parent.parent
SHOTS = SITE.parent / "screenshots"
OUT = SITE.parent / "test-output"
SHOTS.mkdir(parents=True, exist_ok=True)
OUT.mkdir(parents=True, exist_ok=True)

results = []
BUCKET = {"page_errors": [], "console_errors": []}


def check(name, ok, detail=""):
    results.append((name, bool(ok), detail))
    print(("PASS " if ok else "FAIL ") + name + (f" — {detail}" if detail else ""), flush=True)


def http_get(url, timeout=30):
    req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 StormOrbit-live-pro-test"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, r.read().decode("utf-8", errors="ignore")
    except Exception as e:  # noqa
        return 0, str(e)


def verify_dummy_key(product_id):
    data = urllib.parse.urlencode({"product_id": product_id, "license_key": "DUMMY-KEY-0000-0000", "increment_uses_count": "false"}).encode()
    req = urllib.request.Request("https://api.gumroad.com/v2/licenses/verify", data=data,
                                 headers={"Content-Type": "application/x-www-form-urlencoded", "User-Agent": "Mozilla/5.0"})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            return r.status, json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        return e.code, json.loads(e.read().decode())


def attach(page):
    page.on("pageerror", lambda e: BUCKET["page_errors"].append(str(e)))
    page.on("console", lambda m: BUCKET["console_errors"].append(m.text) if m.type == "error" else None)


def make_logo(path):
    img = Image.new("RGB", (240, 80), (16, 60, 72))
    d = ImageDraw.Draw(img)
    d.rectangle((8, 8, 231, 71), outline=(245, 200, 80), width=4)
    d.text((24, 30), "TIDEWATER CIVIL", fill=(255, 255, 255))
    img.save(path)
    return path


async def text(page, sel):
    return (await page.text_content(sel)) or ""


async def download_via(page, selector, dest_name):
    async with page.expect_download(timeout=60000) as dl:
        await page.click(selector)
    d = await dl.value
    path = OUT / dest_name
    await d.save_as(str(path))
    return d.suggested_filename, path


def pdf_text(path):
    d = fitz.open(str(path))
    pages = [" ".join(p.get_text("text").split()) for p in d]
    imgs = [len(p.get_images()) for p in d]
    d.close()
    return pages, imgs


async def main():
    code, idx = http_get(BASE)
    check("live: index 200", code == 200, str(code))
    c2, projs = http_get(BASE + "assets/pro.js")
    check("live: pro.js 200", c2 == 200, str(c2))
    check("live: pro.js PRODUCT_ID == Gumroad product ID", f"'{PRODUCT_ID}'" in projs)
    check("live: pro.js PRODUCT_URL == Gumroad URL", f"'{GUMROAD_URL}'" in projs)
    check("live: index has Buy button + Activate license modal", "Buy StormOrbit Pro — $19" in idx and 'id="proModal"' in idx and "Already bought? Activate license" in idx)
    check("live: index JSON-LD paid offer", '"price": "19"' in idx and GUMROAD_URL in idx)
    c3, ghtml = http_get(GUMROAD_URL)
    check("gumroad: product page 200", c3 == 200, str(c3))
    check("gumroad: $19 + title", "$19" in ghtml and "StormOrbit Pro — Lifetime License" in ghtml)
    check("gumroad: description points to live subdomain + Activate license", "stormorbit.runlocaltools.com" in ghtml and "Already bought? Activate license" in ghtml and "Activate license" in ghtml)
    check("gumroad: no old path URL / fake zip", "/StormOrbit/" not in ghtml and ".zip" not in ghtml)
    st, body = verify_dummy_key(PRODUCT_ID)
    check("gumroad: license API accepts product_id (dummy key 404)", st == 404 and body.get("success") is False and "license does not exist" in body.get("message", ""), str(body))

    valid_key = "VALID-KEY-1234-ABCD"
    logo_path = make_logo(OUT / "storm-live-pro-logo.png")

    async with async_playwright() as pw:
        browser = await pw.chromium.launch()
        ctx = await browser.new_context(viewport={"width": 1280, "height": 900}, accept_downloads=True)
        page = await ctx.new_page()
        attach(page)
        page.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
        await page.goto(BASE, wait_until="load")
        await page.wait_for_selector("#proStateText", state="attached")

        check("live: pro inactive initially", await page.evaluate("window.StormPro.isActive()") is False)
        check("live: Buy link href", await page.get_attribute("#proBuyBtn", "href") == GUMROAD_URL)

        await page.click('.tab[data-tab="pro"]')
        check("live: Pro tab visible", await page.is_visible("#panel-pro"))
        # sample site from SWPPP tab
        await page.click('.tab[data-tab="swppp"]')
        await page.click("#btnLoadSample")
        await page.wait_for_timeout(400)
        proj_name = await page.input_value("#site-project")
        proj_pdf = proj_name.replace("—", "-")
        await page.click('.tab[data-tab="pro"]')
        await page.fill("#proSiteName", "Live free site")
        await page.click("#proSaveSiteBtn")
        await page.wait_for_timeout(300)
        check("live free: first save ok", await page.locator("#proSiteList .pro-item").count() == 1)
        await page.fill("#proSiteName", "Live second site")
        await page.click("#proSaveSiteBtn")
        await page.wait_for_timeout(300)
        check("live free: second save opens modal", await page.is_visible("#proModal"))

        await page.fill("#licenseKeyInput", "DUMMY-KEY-0000-0000")
        await page.click("#btnActivate")
        await page.wait_for_timeout(1800)
        status = await text(page, "#licenseStatus")
        check("live: real dummy key rejected by Gumroad", "recognized" in status or "Couldn" in status, status)
        check("live: still inactive after dummy key", await page.evaluate("window.StormPro.isActive()") is False)

        async def handle(route, request):
            q = urllib.parse.parse_qs(request.post_data or "")
            key = (q.get("license_key") or [""])[0]
            pid = (q.get("product_id") or [""])[0]
            if key == valid_key and pid == PRODUCT_ID:
                await route.fulfill(status=200, content_type="application/json", body=json.dumps({
                    "success": True, "purchase": {"email": "buyer@example.com", "product_id": PRODUCT_ID, "refunded": False, "chargebacked": False, "disputed": False}}))
            else:
                await route.fulfill(status=404, content_type="application/json", body=json.dumps({"success": False, "message": "That license does not exist for the provided product."}))

        await ctx.route("https://api.gumroad.com/v2/licenses/verify", handle)
        await page.fill("#licenseKeyInput", valid_key)
        await page.click("#btnActivate")
        await page.wait_for_timeout(700)
        check("live: valid (stubbed) key activates Pro", await page.evaluate("window.StormPro.isActive()") is True)
        check("live: localStorage license saved", await page.evaluate("JSON.parse(localStorage.getItem('stormorbit_pro_license')||'null')?.productId") == PRODUCT_ID)
        await page.screenshot(path=str(SHOTS / "live-pro-active.png"))
        await page.click("#btnProClose")
        await page.wait_for_timeout(150)

        await page.fill("#proSiteName", "Live second site")
        await page.click("#proSaveSiteBtn")
        await page.wait_for_timeout(300)
        check("live pro: second saved site", await page.locator("#proSiteList .pro-item").count() == 2)

        await page.set_input_files("#proLogoInput", str(logo_path))
        await page.wait_for_timeout(500)
        check("live pro: logo preview", await page.is_visible("#proLogoPreview"))
        await page.fill("#proSignName", "Jordan Lee, QSP")
        await page.fill("#proSignTitle", "Qualified Stormwater Professional")
        await page.click("#proSignSaveBtn")
        await page.wait_for_timeout(200)

        await page.click('.tab[data-tab="swppp"]')
        fn, pdf_path = await download_via(page, "#btnSwpppPdf", "live-pro-storm.pdf")
        pages, imgs = pdf_text(pdf_path)
        check("live pro: SWPPP PDF has logo on page 1", imgs[0] >= 1 and "STORMWATER POLLUTION PREVENTION PLAN" in pages[0], str(imgs[:3]))
        check("live pro: SWPPP PDF has signature block", "Jordan Lee, QSP, Qualified Stormwater Professional" in " ".join(pages) and proj_pdf in " ".join(pages))

        await page.click('.tab[data-tab="inspect"]')
        await page.wait_for_timeout(200)
        await page.fill("#insp-name", "Dana Whitfield")
        await page.wait_for_timeout(150)
        await page.click('.tab[data-tab="pro"]')
        fnz, zpath = await download_via(page, "#proInspectionZipBtn", "live-pro-storm.zip")
        zz = zipfile.ZipFile(str(zpath))
        names = zz.namelist()
        check("live pro: inspection ZIP (PDFs + manifest)", fnz == "stormorbit-inspections.zip" and len([n for n in names if n.endswith(".pdf")]) >= 1 and "manifest.json" in names, str(names))
        zz.close()

        await page.click("#proActivateBtn")
        await page.wait_for_timeout(200)
        await page.click("#btnDeactivate")
        await page.wait_for_timeout(200)
        check("live: deactivate clears Pro", await page.evaluate("window.StormPro.isActive()") is False and await page.evaluate("localStorage.getItem('stormorbit_pro_license')") is None)

        errs = [m for m in BUCKET["console_errors"] if "404" not in m and "Failed to load resource" not in m]
        check("live: zero page errors", not BUCKET["page_errors"], str(BUCKET["page_errors"][:3]))
        check("live: zero console errors (expected Gumroad 404 excluded)", not errs, str(errs[:3]))
        await ctx.close()
        await browser.close()

    passed = sum(1 for r in results if r[1])
    print(f"\nLIVE PRO SUMMARY: {passed}/{len(results)} checks passed")
    fails = [r for r in results if not r[1]]
    for name, _, detail in fails:
        print("FAILED:", name, "—", detail)
    return 0 if not fails else 1


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
