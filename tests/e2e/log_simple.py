"""Simplified daily logging. Usage: python3 tests/e2e/log_simple.py [shots_dir]"""
import sys, os, json, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(("127.0.0.1", 8767), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = "http://127.0.0.1:8767/index.html"
K = "2026-12-10"
fails = []

def check(name, ok, info=""):
    print("ok  " if ok else "FAIL", name, info)
    if not ok: fails.append(name)

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_context(viewport={"width": 390, "height": 844}).new_page()
    pg.route("**/*", lambda r: r.continue_() if r.request.url.startswith(BASE[:21]) else r.abort())
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.clock.set_fixed_time(K + "T21:00:00+03:00")
    pg.goto(BASE)
    pg.evaluate("""()=>localStorage.setItem('tracker-v1',JSON.stringify({start:'2026-12-01',
      set:{water:4,sleep:8,qm:10,qp:3,focus:30,bn:2,wm:20,mods:{faith:1,digital:1},job:{on:0}},
      ui:{setupDone:1,lang:'en'},days:{}}))""")
    pg.goto(BASE + "#log"); pg.reload(); pg.wait_for_timeout(600)

    day = lambda: pg.evaluate("JSON.parse(localStorage.getItem('tracker-v1')).days['%s']||{}" % K)
    def tab(t):
        el = pg.locator('[data-a="lgtab"][data-i="lg-%s"]' % t)
        if el.get_attribute("aria-pressed") != "true": el.click()
    def status(name):
        return pg.evaluate("""n=>{const s=[...document.querySelectorAll('.lsx')].find(e=>e.querySelector('.ln b').textContent===n);
          return s?s.querySelector('.ln small').textContent:null}""", name)
    def fill(sel, v):
        pg.locator(sel).fill(v); pg.locator(sel).dispatch_event("change"); pg.wait_for_timeout(120)
    def click(sel):
        pg.locator(sel).click(); pg.wait_for_timeout(120)

    tab("body")
    fill('input[data-c="bed"]', "01:00"); fill('input[data-c="wake"]', "07:40")
    check("sleep worked out from bed and wake", day().get("sleep") == 6.7, day().get("sleep"))
    fill('input[data-c="wake"]', "08:00")
    check("worked-out sleep follows wake", day()["sleep"] == 7)
    fill('input[data-c="num"][data-k="sleep"]', "4.5"); fill('input[data-c="wake"]', "07:00")
    check("typed sleep is kept", day()["sleep"] == 4.5)
    click('[data-a="tg"][data-k="meds"]')
    check("short night still closes Morning", status("Sleep") == "Done", status("Sleep"))

    tab("faith")
    check("no Quran minutes field with a page target", pg.locator('input[data-k="q"]').count() == 0)
    click('[data-a="all5"]')
    check("Faith done with fard only", status("Faith and adhkar") in (None, "Done") and
          "Done" in pg.locator('[data-i="lg-faith"]').inner_text())

    tab("work")
    check("no Focus status", status("Focus") == "", status("Focus"))
    check("focus is one row", pg.locator("#fsx").count() == 0)
    click('[data-a="fq"][data-i="25"]')
    check("+25 logs a session", sum(x["m"] for x in day()["fs"]) == 25)
    click('[data-a="more"][data-k="focus%s"]' % K)
    check("More opens topic and custom", pg.locator("#fsx").count() == 1 and pg.locator("#fsm").count() == 1)
    tab("body")
    click('.stp [data-k="spm"][data-i="5"]')
    check("workout minutes tick the workout", day()["sp"] == 1 and day()["spm"] == 5)
    click('.stp [data-k="spm"][data-i="-5"]')
    check("zero minutes unticks it", day()["sp"] == 0 and day()["spm"] == 0)
    click('[data-a="wset"][data-i="1"]'); click('[data-a="sc"][data-k="pain"][data-i="3"]')
    check("one glass closes Body", status("Health and movement") == "Done", status("Health and movement"))
    tab("mind")
    check("journal text box hidden", pg.locator("#jn").count() == 0)
    click('[data-a="tg"][data-k="jp"]')
    check("journal tick saved", day().get("jp") == 1)
    click('[data-a="more"][data-k="jn%s"]' % K)
    fill("#jn", "note")
    check("journal note saved and stays open", day()["jn"] == "note" and pg.locator("#jn").count() == 1)
    for k in ("mood", "nv"): click('[data-a="sc"][data-k="%s"][data-i="3"]' % k)
    check("Mind done without the journal", status("Mind") == "Done", status("Mind"))
    if len(sys.argv) > 1: pg.screenshot(path=os.path.join(sys.argv[1], "body.png"), full_page=True)

    pg.evaluate("""k=>{const s=JSON.parse(localStorage.getItem('tracker-v1'));s.days[k].q=10;s.set.job={on:1,days:[0,1,2,3,4],a:'08:30',b:'16:00',from:'2026-11-01'};
      localStorage.setItem('tracker-v1',JSON.stringify(s))}""", K)
    pg.reload(); pg.wait_for_timeout(600)
    tab("faith")
    check("old minutes stay editable", pg.locator('input[data-k="q"]').count() == 1)
    tab("work")
    check("work note hidden", pg.locator('input[data-c="wkn"]').count() == 0)
    click('[data-a="more"][data-k="wkn%s"]' % K)
    check("work note opens", pg.locator('input[data-c="wkn"]').count() == 1)

    r = pg.evaluate("""async()=>{const m=await import('./js/domain/health-fill.js');
      const S={health:{from:'2026-12-01',days:{'2026-12-10':{sl:{m:390,sp:400,bed:'01:10',wk:'08:00'}}}}};
      const a={bed:'01:00',wake:'08:00',sleep:0};m.fillSleep(a);
      m.fillFromWatch(S,()=>a,'2026-12-10');
      const t={sleep:5};m.fillFromWatch(S,()=>t,'2026-12-10');
      const odd={bed:'14:00',wake:'07:00',sleep:0};m.fillSleep(odd);
      return [a.sleep,a.sa||0,t.sleep,odd.sleep]}""")
    check("watch beats worked-out, typed beats watch, odd times ignored", r == [6.5, 0, 5, 0], r)
    check("no page errors", not errs, errs)
    b.close()
print("ALL PASS" if not fails else "FAILED %s" % fails)
