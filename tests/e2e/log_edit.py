"""Inputs and targets screen: the only place inputs are edited. Usage: python3 tests/e2e/log_edit.py [shots_dir]"""
import sys, shot
from playwright.sync_api import sync_playwright
B = shot.BASE
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
fails = []
def check(n, ok, info=""):
    print("ok  " if ok else "FAIL", n, info)
    if not ok: fails.append(n)
SEED = """t=>localStorage.setItem('tracker-v1',JSON.stringify({start:'2026-12-01',mg1:1,
 set:{water:4,sleep:8,focus:30,qp:3,rest:0,mods:{faith:1,digital:1},job:{on:1,days:[0,1,2,3,4],a:'08:30',b:'16:00',c:20,from:'2026-11-01',jf:120}},
 cx:[{id:'c1',sec:'body',l:'Pushups',k:'c',tg:20,sc:1}],ui:{setupDone:1,lang:'en',theme:t},days:{}}))"""
with sync_playwright() as p:
    b = p.chromium.launch()
    for th in ["zaytun", "rumman", "fayrouz", "lazuward"]:
        pg = b.new_context(viewport={"width": 390, "height": 844}).new_page()
        pg.route("**/*", lambda r: r.continue_() if r.request.url.startswith(B[:21]) else r.abort())
        errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.clock.set_fixed_time("2027-01-03T18:00:00+03:00")  # Sunday, a work day
        pg.goto(B); pg.evaluate(SEED, th); pg.goto(B + "#log"); pg.reload(); pg.wait_for_timeout(500)
        S = lambda: pg.evaluate("JSON.parse(localStorage.getItem('tracker-v1'))")
        def click(s): pg.locator(s).first.click(); pg.wait_for_timeout(200)
        check(th + " no edit strips in the Log", pg.locator(".ie").count() == 0)
        check(th + " no rest day on a work day", "Rest day. No focus" not in pg.inner_text("#view"))
        click('[data-a="sso"][data-i="targets"]')
        ids = pg.eval_on_selector_all('.ie [data-a="ied"]', "e=>e.map(x=>x.dataset.i)")
        check(th + " every input listed once", len(ids) == len(set(ids)) and {"sleep", "focus", "work", "p0", "mood", "cxc1"} <= set(ids), len(ids))
        if SHOTS: pg.screenshot(path="%s/inputs-%s.png" % (SHOTS, th), full_page=True)
        click('[data-a="ied"][data-i="focus"]')
        pg.fill("#iet", "45"); pg.locator("#iet").dispatch_event("change"); pg.fill("#iet2", "90")
        check(th + " typing is not saved before Save", S()["set"]["focus"] == 30)
        click('[data-a="iesave"][data-i="focus"]')
        s = S()["set"]
        check(th + " both focus targets saved", s["focus"] == 45 and s["job"]["jf"] == 90)
        click('[data-a="hide"][data-i="meds"]'); check(th + " remove", S()["hide"].get("meds") == 1)
        click('[data-a="unhide"][data-i="meds"]'); check(th + " restore", not S()["hide"].get("meds"))
        click(".addx summary"); pg.fill("#cxl-body", "Stretch"); click('[data-a="cxadd"][data-i="body"]')
        check(th + " add input", [c["l"] for c in S()["cx"]] == ["Pushups", "Stretch"])
        check(th + " no page errors", not errs, errs)
    b.close()
print("FAILED" if fails else "ALL PASSED", len(fails)); sys.exit(1 if fails else 0)
