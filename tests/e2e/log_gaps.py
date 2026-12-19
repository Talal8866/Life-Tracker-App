"""Log edit gaps: strip shows the input name, bedtime target is editable, no Tasks done row in the Work box.
Usage: python3 tests/e2e/log_gaps.py"""
import sys, os, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(__file__))
import fixture

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(("127.0.0.1", 8768), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = "http://127.0.0.1:8768/index.html"
fails = []
def check(c, msg):
    print(("ok   " if c else "FAIL ") + msg)
    if not c: fails.append(msg)

def open_log(b, when, seed=None):
    pg = b.new_context(viewport={"width": 390, "height": 844}).new_page()
    pg.route("**/*", lambda r: r.continue_() if r.request.url.startswith("http://127") else r.abort())
    pg.errs = []; pg.on("pageerror", lambda e: pg.errs.append(str(e)))
    pg.clock.set_fixed_time(when); pg.goto(BASE)
    s = fixture.state("zaytun"); s["cx"] = []; s["mg1"] = 1
    if not seed: s["set"] = {}
    if seed: seed(s)
    pg.evaluate("s=>localStorage.setItem('tracker-v1',JSON.stringify(s))", s)
    pg.goto(BASE + "#log"); pg.reload(); pg.wait_for_timeout(500)
    return pg

def walk(pg, want):
    if pg.evaluate(want): return True   # the open tab collapses if clicked again, so look first
    for t in pg.evaluate("[...document.querySelectorAll('[data-a=lgtab]')].map(b=>b.dataset.i)"):
        pg.evaluate("t=>document.querySelector('[data-a=lgtab][data-i=\"'+t+'\"]').click()", t); pg.wait_for_timeout(200)
        if pg.evaluate(want): return True
    return False

with sync_playwright() as p:
    b = p.chromium.launch()
    off = open_log(b, "2026-12-11T10:00:00+03:00")   # Friday, day off
    off.click("button[data-a=ledit]"); off.wait_for_timeout(200)
    check(walk(off, "!!document.querySelector('[data-a=ied][data-i=sp]')"), "found Home workout strip")
    name = off.evaluate("document.querySelector('[data-a=ied][data-i=sp]').parentElement.querySelector('.ie-n').textContent")
    check(name == "Home workout", "strip is labelled with its input: %r" % name)
    check(walk(off, "!!document.querySelector('[data-a=ied][data-i=bed]')"), "found Bedtime strip")
    off.evaluate("document.querySelector('[data-a=ied][data-i=bed]').click()"); off.wait_for_timeout(200)
    check(off.evaluate("!!document.getElementById('iet') && !!document.getElementById('iet2')"), "bedtime editor has two target fields")
    off.fill("#iet", "23:30"); off.fill("#iet2", "22:00")
    off.evaluate("document.querySelector('[data-a=iesave][data-i=bed]').click()"); off.wait_for_timeout(400)
    st = off.evaluate("JSON.parse(localStorage.getItem('tracker-v1')).set")
    check(st.get("bku") == "23:30" and st.get("bkw") == "22:00", "saved bku/bkw: %s" % {k: st.get(k) for k in ("bku", "bkw")})
    off.reload(); off.wait_for_timeout(500)
    off.click("button[data-a=ledit]"); off.wait_for_timeout(200)
    found = walk(off, "!!document.querySelector('[data-a=ied][data-i=bed]')")
    bedtxt = off.evaluate("document.querySelector('[data-a=ied][data-i=bed]') ? document.querySelector('[data-a=ied][data-i=bed]').parentElement.previousElementSibling.innerText : 'NOT FOUND'")
    check("11:30" in bedtxt or "23:30" in bedtxt, "day off shows the 23:30 bedtime target")
    # a Settings save must not wipe the bedtime targets
    off.evaluate("(()=>{const b=document.createElement('button');b.dataset.a='sets';document.body.appendChild(b);b.click()})()"); off.wait_for_timeout(500)
    st = off.evaluate("JSON.parse(localStorage.getItem('tracker-v1')).set")
    check(st.get("bku") == "23:30" and st.get("bkw") == "22:00", "Settings save keeps bedtime targets: %s" % {k: st.get(k) for k in ("bku", "bkw", "wku")})
    check(not off.errs, "no page errors (day off): %s" % off.errs)

    def seed(s):
        s["wt"] = {"t": [{"id": 1, "x": "Zed filing", "due": "", "p": 0, "cr": "2026-12-10", "st": 0, "dd": ""}], "seq": 2, "seed": 1}
    job = open_log(b, "2026-12-10T10:00:00+03:00", seed)   # Thursday, job day
    job.evaluate("(()=>{const b=document.createElement('button');b.dataset.a='wtdn';b.dataset.i='1';document.body.appendChild(b);b.click()})()"); job.wait_for_timeout(400)
    check(job.evaluate("JSON.parse(localStorage.getItem('tracker-v1')).days['2026-12-10'].wk.dn.length") == 1, "task marked done through the app")
    ok = walk(job, "/Worked/.test(document.body.innerText)")
    txt = job.evaluate("document.body.innerText")
    check(ok and "Tasks done" not in txt and "Zed filing" not in txt, "Work box in Log has no Tasks done row (work box found: %s)" % ok)
    check(not job.errs, "no page errors (job day): %s" % job.errs)
    b.close()
print("FAILED: %s" % fails if fails else "ALL PASS"); sys.exit(1 if fails else 0)
