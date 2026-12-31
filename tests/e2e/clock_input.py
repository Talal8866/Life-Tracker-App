"""Log page: a manual input of type Clock. Add it, log a time, clear it, open its editor.
Usage: python3 tests/e2e/clock_input.py [shot.png]"""
import sys, os, json, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(__file__))
import fixture

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PORT = 8767
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = "http://127.0.0.1:%d/index.html" % PORT
fails = []
def check(c, msg):
    print(("ok   " if c else "FAIL ") + msg)
    if not c: fails.append(msg)

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2).new_page()
    pg.route("**/*", lambda r: r.continue_() if r.request.url.startswith(BASE[:21]) else r.abort())
    errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.clock.set_fixed_time("2026-12-11T10:00:00+03:00")
    pg.goto(BASE)
    s = fixture.state("zaytun"); s["cx"] = []; s["set"] = {}; s["mg1"] = 1
    pg.evaluate("s=>localStorage.setItem('tracker-v1',JSON.stringify(s))", s)
    pg.goto(BASE + "#log"); pg.reload(); pg.wait_for_timeout(500)
    pg.click("button[data-a=sso][data-i=targets]"); pg.wait_for_timeout(200)
    st = lambda: (pg.wait_for_timeout(350), pg.evaluate("JSON.parse(localStorage.getItem('tracker-v1'))"))[1]
    pg.click(".addx summary")
    opts = pg.evaluate("[...document.querySelector('[id^=cxk-]').options].map(o=>o.textContent)")
    check("Clock" in opts, "Add form offers Clock: %s" % opts)
    # add with a target typed: target must be ignored for Clock
    pg.fill("[id^=cxl-]", "Left home"); pg.select_option("[id^=cxk-]", "t"); pg.fill("[id^=cxg-]", "9")
    pg.click("[data-a=cxadd]"); pg.wait_for_timeout(300)
    c = (st().get("cx") or [{}])[0]
    check(c.get("k") == "t" and c.get("tg") == 0 and c.get("l") == "Left home", "saved as clock, target ignored: %s" % c)
    pg.goto(BASE + "#log"); pg.wait_for_timeout(300)
    pg.evaluate("[...document.querySelectorAll('[data-a=lgtab]')].forEach(b=>{if(!document.querySelector('[data-c=cxtm]'))document.querySelector('[data-a=lgtab][data-i='+b.dataset.i+']').click()})"); pg.wait_for_timeout(200)
    check(pg.evaluate("!!document.querySelector('input[type=time][data-c=cxtm]')"), "row renders a time input")
    # log 07:05, then midnight
    for val, want in (("07:05", 7 * 60 + 5 + 1), ("00:00", 1)):
        pg.fill("input[data-c=cxtm]", val); pg.dispatch_event("input[data-c=cxtm]", "change"); pg.wait_for_timeout(300)
        d = st()["days"]["2026-12-11"]["cx"][c["id"]]
        check(d == want, "%s stored as %s (got %s)" % (val, want, d))
    shown = pg.input_value("input[data-c=cxtm]")
    check(shown == "00:00", "midnight round-trips and stays 'logged': %s" % shown)
    pg.fill("input[data-c=cxtm]", ""); pg.dispatch_event("input[data-c=cxtm]", "change")
    check(st()["days"]["2026-12-11"]["cx"][c["id"]] == 0, "clearing resets to not logged")
    # editor: name + count in score only (no target)
    pg.goto(BASE + "#more-set-targets"); pg.wait_for_timeout(300)
    pg.evaluate("i=>document.querySelector('[data-a=ied][data-i=\"'+i+'\"]').click()", "cx" + c["id"]); pg.wait_for_timeout(200)
    labels = pg.evaluate("[...document.querySelectorAll('.ie-f label')].map(l=>l.textContent.trim())")
    check(not any(l.startswith("Target") for l in labels), "clock editor has no target field: %s" % labels)
    if len(sys.argv) > 1: pg.screenshot(path=sys.argv[1])
    check(not errs, "no page errors: %s" % errs)
    b.close()
print("FAILED: %s" % fails if fails else "ALL PASS"); sys.exit(1 if fails else 0)
