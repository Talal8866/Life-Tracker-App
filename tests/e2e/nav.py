"""Navigation between Now, Log and Week. Usage: python3 tests/e2e/nav.py"""
import sys, os, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(("127.0.0.1", 8768), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = "http://127.0.0.1:8768/index.html"
fails = []

def check(name, ok, info=""):
    print("ok  " if ok else "FAIL", name, "" if ok else info)
    if not ok: fails.append(name)

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_context(viewport={"width": 390, "height": 760}, has_touch=True).new_page()
    pg.route("**/*", lambda r: r.continue_() if r.request.url.startswith(BASE[:21]) else r.abort())
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.clock.set_fixed_time("2026-12-31T14:00:00+03:00")

    def wait(): pg.wait_for_timeout(300)
    def boot(lang, hash_=""):
        pg.goto(BASE)
        pg.evaluate("""l=>localStorage.setItem('tracker-v1',JSON.stringify({start:'2026-12-01',
          set:{water:4,sleep:8,qm:10,qp:3,focus:30,bn:2,wm:20,mods:{faith:1,digital:1},job:{on:1,a:'08:30',b:'16:00',d:[0,1,2,3,4],from:'2026-11-01'}},
          ui:{setupDone:1,lang:l},days:{'2026-12-27':{wake:'08:00',p:[1,1,1,1,1]}}}))""", lang)
        pg.goto(BASE + hash_); pg.reload(); pg.wait_for_timeout(700)
    def click(s): pg.locator(s).first.click(); wait()
    def h(): return pg.evaluate("location.hash")
    def text(s): return pg.locator(s).first.inner_text() if pg.locator(s).count() else None
    def day(): return text("#view .pc-lab span")
    def name(): return text("#dkl")
    def openg(): return text(".lgtab[aria-pressed=true] b")
    def back(): pg.go_back(); wait()
    def step(n): click('.dk-a[data-i="%s"]' % n)
    def col(): click('.col[data-a="opday"][data-i="2026-12-27"]')
    def menu(i): click('[data-a="pgopen"]'); click('.pgt[data-i="%s"]' % i)
    def top_of(sec): return pg.evaluate("s=>{const e=document.querySelector('.lsx[data-sec=\"'+s+'\"]');return e?Math.round(e.getBoundingClientRect().top):null}", sec)
    def swipe(dx):
        pg.evaluate("""dx=>{const t=document.querySelector('#view'),f=(n,x)=>{const o=new Touch({identifier:1,target:t,clientX:x,clientY:300});
          t.dispatchEvent(new TouchEvent(n,{bubbles:true,touches:n==='touchend'?[]:[o],changedTouches:[o]}))};
          f('touchstart',200);f('touchend',200+dx)}""", dx); wait()

    boot("en", "#now")
    check("dock names the page", name() == "Now", name())
    step(1); step(1); col()
    check("week column opens that day", "27" in day(), day())
    check("address follows", h() == "#log", h())
    check("first unfinished group is open", text(".lgtab[aria-pressed=true] small") != "Done", openg())
    check("past day button says back to today", pg.locator(".pc-pill").text_content() == "Back to today", text(".pc-pill"))
    back(); check("Back returns to Week", h() == "#week" and name() == "Week", (h(), name()))
    col(); step(-1); step(1)
    check("dock opens today, not the old day", "31" in day(), day())
    step(1); col(); menu("log")
    check("tapping Log in menu returns to today", "31" in day(), day())
    menu("week"); click('[data-a="wnav"][data-i="-7"]'); step(-1); step(1)
    check("dock opens this week", "26 Dec" in day(), day())
    click('[data-a="wview"][data-i="reports"]')
    check("reports has an address", h() == "#week-reports", h())
    menu("week")
    check("Week in menu leaves reports", h() == "#week" and "26 Dec" in day(), (h(), day()))
    back(); check("Back reaches reports", h() == "#week-reports", h())
    back(); check("Back again reaches the week", h() == "#week", h())
    menu("now")
    click(".tli.pt button.tn")
    y = top_of("faith")
    check("prayer opens Faith, scrolled to it", openg() == "Faith" and h() == "#log" and y is not None and abs(y) < 90, (openg(), h(), y))
    back(); check("Back returns to Now", h() == "#now" and name() == "Now", (h(), name()))
    swipe(-150); check("English swipe left goes forward", name() == "Log", name())
    swipe(150); check("English swipe right goes back", name() == "Now", name())
    boot("ar", "#now")
    swipe(150); check("Arabic swipe right goes forward", h() == "#log", h())
    swipe(-150); check("Arabic swipe left goes back", h() == "#now", h())
    check("Arabic dock name", name() == "الآن", name())
    step(1); step(1); col()
    check("Arabic back to today", text(".pc-pill") == "العودة لليوم", text(".pc-pill"))
    check("no page errors", not errs, errs)
    b.close()
print("ALL PASS" if not fails else "FAILED %s" % fails)
sys.exit(1 if fails else 0)
