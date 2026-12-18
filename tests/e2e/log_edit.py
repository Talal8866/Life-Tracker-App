"""Log page: every input (built-in or manual) must expose the same editor.
Usage: python3 tests/e2e/log_edit.py [shots_dir]   (blocks non-local http, 390px phone, pinned clock)"""
import sys, os, json, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(__file__))
import fixture

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PORT = 8766
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = "http://127.0.0.1:%d/index.html" % PORT
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None

CORE = ["wake", "meds", "ex", "pt", "sleep", "bed", "p0", "p1", "p2", "p3", "p4", "sn", "q", "am", "pm",
        "focus", "water", "sp", "br", "mood", "calm", "pain", "jn", "phone", "games", "pz"]
CUSTOM = ["cxcmorn", "cxcbody"]
HAS_TARGET = {"wake", "sleep", "phone", "games", "q", "sp", "br", "pz", "water", "focus", "cxcbody"}
fails = []
def check(c, msg):
    print(("ok   " if c else "FAIL ") + msg)
    if not c: fails.append(msg)

def seed(theme="zaytun"):
    s = fixture.state(theme)
    s["cx"] = [{"id": "cmorn", "sec": "morning", "l": "Stretch", "k": "y", "tg": 0, "sc": 1},
               {"id": "cbody", "sec": "body", "l": "Pushups", "k": "c", "tg": 20, "sc": 1}]
    s["set"] = {}
    s["mg1"] = 1   # skip the one-time migration that hides Games and adds "Family time"
    return s

def open_page(b, when, theme="zaytun"):
    pg = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2).new_page()
    pg.route("**/*", lambda r: r.continue_() if r.request.url.startswith(BASE[:21]) else r.abort())
    errs = []; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.clock.set_fixed_time(when)
    pg.goto(BASE)
    pg.evaluate("s=>localStorage.setItem('tracker-v1',JSON.stringify(s))", seed(theme))
    pg.goto(BASE + "#log"); pg.reload(); pg.wait_for_timeout(500)
    pg.click("button[data-a=ledit]"); pg.wait_for_timeout(200)
    return pg, errs

def state(pg):
    pg.wait_for_timeout(350)
    return pg.evaluate("JSON.parse(localStorage.getItem('tracker-v1'))")

def tabs(pg):
    return pg.evaluate("[...document.querySelectorAll('[data-a=lgtab]')].map(b=>b.dataset.i)")

def open_tab(pg, t):
    on = pg.evaluate("t=>{const b=document.querySelector('[data-a=lgtab][data-i=\"'+t+'\"]');return b&&b.getAttribute('aria-pressed')==='true'}", t)
    if on: return
    pg.evaluate("t=>document.querySelector('[data-a=lgtab][data-i=\"'+t+'\"]').click()", t); pg.wait_for_timeout(200)

def has(pg, a, i):
    return pg.evaluate("([a,i])=>!!document.querySelector('[data-a=\"'+a+'\"][data-i=\"'+i+'\"]')", [a, i])

def js_click(pg, a, i):
    if not has(pg, a, i):
        for t in tabs(pg):
            open_tab(pg, t)
            if has(pg, a, i): break
    pg.evaluate("([a,i])=>document.querySelector('[data-a=\"'+a+'\"][data-i=\"'+i+'\"]').click()", [a, i])
    pg.wait_for_timeout(200)

def anywhere(pg, sel):
    for t in tabs(pg):
        open_tab(pg, t)
        if pg.evaluate("s=>!!document.querySelector(s)", sel): return True
    return False

def form(pg):
    return pg.evaluate("""()=>{const f=[...document.querySelectorAll('.ie-f')].filter(x=>x.querySelector('#ien'));if(f.length!==1)return {n:f.length};
      const x=f[0];return {n:1,labels:[...x.querySelectorAll('label')].map(l=>l.textContent.replace(/\\s+/g,' ').trim().split(',')[0].split(' blank')[0]),
      btns:[...x.querySelectorAll('button')].map(b=>b.textContent)}}""")

def strips(pg):
    o = {}
    for t in tabs(pg):
        open_tab(pg, t)
        o.update(pg.evaluate("""()=>{const o={};document.querySelectorAll('.ie').forEach(e=>{const b=[...e.querySelectorAll('button')];
          o[b[0].dataset.i]=b.map(x=>x.textContent+':'+x.dataset.a).join('|')});return o}"""))
    return o

with sync_playwright() as p:
    b = p.chromium.launch()
    # ---- Friday: Jumu'ah row, no job day
    pg, errs = open_page(b, "2026-12-11T10:00:00+03:00")
    st = strips(pg)
    want = CORE + CUSTOM + ["jm"]
    check(sorted(st) == sorted(want), "every input has a strip: missing=%s extra=%s" % (sorted(set(want) - set(st)), sorted(set(st) - set(want))))
    check(len(set(st.values())) == 1, "all strips identical: %s" % set(st.values()))
    # editor identical on every input
    shapes = {}
    for i in want:
        js_click(pg, "ied", i)
        f = form(pg); shapes[i] = f
        ok = f.get("n") == 1 and f["labels"][0] == "Name" and "Count in score" in f["labels"][-1] and f["btns"] == ["Save", "Cancel"]
        if i in HAS_TARGET: ok = ok and any(l.startswith("Target") or l.startswith("Wake target") for l in f["labels"])
        else: ok = ok and not any(l.startswith("Target") or l.startswith("Wake target") for l in f["labels"])
        check(ok, "editor shape %s %s" % (i, f))
        js_click(pg, "ied", i)
    # rename built-in + manual through the same panel
    js_click(pg, "ied", "meds"); pg.fill("#ien", "Pills"); js_click(pg, "iesave", "meds")
    js_click(pg, "ied", "cxcmorn"); pg.fill("#ien", "Stretch 5 min"); js_click(pg, "iesave", "cxcmorn")
    s = state(pg)
    check(s["lbl"].get("meds") == "Pills" and [c["l"] for c in s["cx"]][0] == "Stretch 5 min", "rename saves for built-in and manual")
    check("Pills" in pg.inner_text("body") and "Stretch 5 min" in pg.inner_text("body"), "renamed labels show in the log")
    # count in score
    open_tab(pg, "lg-faith"); eff0 = pg.inner_text(".pgc")
    js_click(pg, "ied", "p2"); pg.evaluate("document.getElementById('iesc').click()"); js_click(pg, "iesave", "p2")
    js_click(pg, "ied", "cxcbody"); pg.evaluate("document.getElementById('iesc').click()"); js_click(pg, "iesave", "cxcbody")
    s = state(pg)
    check(s["nsc"].get("p2") == 1 and s["cx"][1]["sc"] == 0, "count-in-score off stores for built-in (nsc) and manual (sc)")
    eff1 = pg.inner_text(".pgc")
    check(eff1 != eff0, "effort changes when an input stops counting: %s -> %s" % (eff0.replace("\n", " ")[-12:], eff1.replace("\n", " ")[-12:]))
    # target validation: nothing partially saved
    js_click(pg, "ied", "sleep"); pg.fill("#ien", "Sleep X"); pg.fill("#iet", "0"); js_click(pg, "iesave", "sleep")
    s = state(pg)
    check("sleep" not in s.get("lbl", {}), "invalid target saves nothing (label untouched)")
    pg.evaluate("document.querySelector('[data-a=alertx],.alert,.dlg')&&0")
    # remove / restore built-in and manual
    pg.reload(); pg.wait_for_timeout(400); pg.click("button[data-a=ledit]")
    js_click(pg, "hide", "p3"); js_click(pg, "hide", "cxcmorn"); js_click(pg, "hide", "mood"); js_click(pg, "hide", "sn")
    s = state(pg)
    check(all(s["hide"].get(k) == 1 for k in ["p3", "cxcmorn", "mood", "sn"]), "remove hides built-in, manual, scale and sunnah the same way")
    check(all(anywhere(pg, '[data-a=unhide][data-i="%s"]' % k) for k in ["p3", "cxcmorn", "mood", "sn"]), "removed rows show Restore in edit mode")
    pg.click("button[data-a=ledit]"); pg.wait_for_timeout(200)
    check(not anywhere(pg, ".ie-off") and not anywhere(pg, "[data-a=cxt][data-k=cmorn]") and not anywhere(pg, "[data-a=sc][data-k=mood]"),
          "edit mode off: removed inputs are gone from the log")
    open_tab(pg, "lg-faith")
    check(pg.evaluate("document.querySelectorAll('.pcard').length") == 4, "removed prayer leaves 4 prayer cards")
    pg.click("button[data-a=ledit]")
    for k in ["p3", "cxcmorn", "mood", "sn"]: js_click(pg, "unhide", k)
    s = state(pg)
    check(not s["hide"], "restore clears them all")
    check(not errs, "no page errors %s" % errs)
    if SHOTS:
        os.makedirs(SHOTS, exist_ok=True)
        for th in ["zaytun", "rumman", "fayrouz", "lazuward"]:
            q, e2 = open_page(b, "2026-12-11T10:00:00+03:00", th)
            js_click(q, "ied", "meds")
            q.evaluate("document.querySelector('[data-i=meds]').scrollIntoView({block:'center'})")
            q.screenshot(path="%s/log-edit-%s-builtin.png" % (SHOTS, th))
            js_click(q, "ied", "meds"); js_click(q, "ied", "cxcbody")
            q.evaluate("document.querySelector('[data-i=cxcbody]').scrollIntoView({block:'center'})")
            q.screenshot(path="%s/log-edit-%s-manual.png" % (SHOTS, th))
            check(not e2, "no errors in %s" % th)
    pg.close()
    # ---- Thursday: job day, Work input
    pg, errs = open_page(b, "2026-12-10T10:00:00+03:00")
    st = strips(pg)
    check("work" in st and st["work"] == list(strips(pg).values())[0], "Work has the same strip")
    js_click(pg, "ied", "work"); f = form(pg)
    check(f.get("labels", [None])[0] == "Name" and f.get("btns") == ["Save", "Cancel"], "Work editor shape %s" % f)
    js_click(pg, "ied", "work"); js_click(pg, "hide", "work")
    check(state(pg)["hide"].get("work") == 1, "Work removable")
    pg.click("button[data-a=ledit]"); pg.wait_for_timeout(200)
    check(not anywhere(pg, "[data-c=wki]"), "removed Work disappears from the log")
    check(not errs, "no page errors (job day) %s" % errs)
    b.close()
print("\nFAILED: %d" % len(fails) if fails else "\nALL PASSED")
sys.exit(1 if fails else 0)
