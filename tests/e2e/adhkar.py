"""Adhkar inside Log > Faith. Usage: python3 tests/e2e/adhkar.py [shots_dir]"""
import sys, os, json, shot
from playwright.sync_api import sync_playwright
out = sys.argv[1] if len(sys.argv) > 1 else None
BASE = shot.BASE
TODAY, PAST = "2026-12-11", "2026-12-10"
state = "()=>JSON.parse(localStorage.getItem('tracker-v1'))"
with sync_playwright() as p:
    b = p.chromium.launch()
    for theme in ["zaytun", "rumman", "fayrouz", "lazuward"]:
        pg = b.new_context(viewport={"width": 390, "height": 844}).new_page()
        pg.route("**/*", lambda r: r.continue_() if r.request.url.startswith(BASE[:21]) else r.abort())
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.clock.set_fixed_time(TODAY + "T10:00:00+03:00")
        pg.goto(BASE)
        pg.evaluate("t=>localStorage.setItem('tracker-v1',JSON.stringify({ui:{setupDone:1,theme:t,lang:'en'}}))", theme)
        pg.goto(BASE + "#adhkar"); pg.reload(); pg.wait_for_timeout(500)
        assert pg.locator(".akp").count() == 1, "old link opens the morning list in Log"
        assert pg.locator('[data-i="adhkar"]').count() == 0, "Adhkar page is gone"
        assert pg.evaluate("document.documentElement.scrollWidth") <= 390, "no sideways scroll"
        if out: pg.locator(".akp").scroll_into_view_if_needed(); pg.screenshot(path=os.path.join(out, theme + ".png"))
        pg.locator('.akm[data-k="m"]').nth(3).scroll_into_view_if_needed()
        y = pg.evaluate("scrollY")
        pg.locator('.akm[data-k="m"]').nth(3).click()
        assert abs(pg.evaluate("scrollY") - y) < 5, ("counting must not jump", y, pg.evaluate("scrollY"))
        assert pg.evaluate(state)["days"][TODAY]["ak"]["m"][3] == 1
        if theme == "zaytun":
            for j in range(pg.locator(".akc").count()):
                for _ in range(120):
                    card = pg.locator(".akc").nth(j)
                    if "done" in card.get_attribute("class"): break
                    ten = card.locator('[data-s="10"]')
                    (ten if ten.count() else card.locator(".akm")).first.click()
            assert pg.evaluate(state)["days"][TODAY]["ad"][0] == 1, "finishing ticks the row"
            pg.locator(".akc .del").first.click()
            assert pg.evaluate(state)["days"][TODAY]["ad"][0] == 0, "reset unticks"
            pg.locator('.akp-x').click()
            assert pg.locator(".akp").count() == 0, "Close hides the list"
            pg.locator('[data-a="dprev"]').click()
            if not pg.locator('[data-a="akopen"]').count(): pg.locator('[data-i="lg-faith"]').click()
            pg.locator('[data-a="akopen"][data-i="e"]').click()
            pg.locator('.akm[data-k="e"]').first.click()
            d = pg.evaluate(state)["days"]
            assert [k for k in d if (d[k].get("ak") or {}).get("e")] == [PAST], ("past day count", list(d))
        assert not errs, errs
        print("ok", theme)
    b.close()
