"""A failed local save must be visible and retryable. Usage: python3 tests/e2e/save_fail.py [shots_dir]"""
import os, sys, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PORT = 8768
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = "http://127.0.0.1:%d/index.html" % PORT
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None

fails = []
def check(name, cond):
    print(("PASS " if cond else "FAIL ") + name)
    if not cond: fails.append(name)

INIT = """const real=Storage.prototype.setItem;
Storage.prototype.setItem=function(k,v){
  if(window.__full&&k==='tracker-v1')throw new DOMException('full','QuotaExceededError');
  return real.call(this,k,v)};"""

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 390, "height": 844}, accept_downloads=True)
    ctx.add_init_script(INIT)
    pg = ctx.new_page()
    pg.route("**/*", lambda r: r.continue_() if r.request.url.startswith(BASE[:21]) else r.abort())
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.clock.install(time="2027-01-01T10:00:00+03:00")
    pg.goto(BASE)

    def boot(theme="zaytun", lang="en"):
        pg.evaluate("""([t,l])=>{window.__full=0;const s=JSON.parse(localStorage.getItem('tracker-v1')||'{}');
          s.ui=s.ui||{};s.ui.setupDone=1;s.ui.theme=t;s.ui.lang=l;localStorage.setItem('tracker-v1',JSON.stringify(s));
          localStorage.setItem('tracker-gate','1')}""", [theme, lang])
        pg.goto(BASE + "#now"); pg.reload(); pg.wait_for_timeout(500)

    def act(a):
        pg.evaluate("""a=>{const b=document.createElement('button');b.dataset.a=a;b.dataset.i='0';
          document.body.appendChild(b);b.click();b.remove()}""", a)
        pg.wait_for_timeout(100)

    toast = pg.locator('.toast.t-err[data-key="save"]')

    boot()
    check("no warning when saves work", toast.count() == 0)
    pg.evaluate("()=>{window.__full=1}")
    pg.goto(BASE + "#log"); pg.wait_for_timeout(300)
    water = pg.locator('#view [data-a="wset"][data-i="3"]')
    water.click(); pg.wait_for_timeout(200)
    check("failed save shows a warning", toast.count() == 1)
    check("warning is an alert", toast.get_attribute("role") == "alert" if toast.count() else False)
    pg.clock.run_for(120000)
    check("warning stays after two minutes", toast.count() == 1)
    for i in range(6):
        act("ntest")
    check("other toasts do not push it out", toast.count() == 1)
    retry = toast.locator('[data-a="lretry"]')
    check("warning has Retry", retry.count() == 1)
    if retry.count():
        retry.click(); pg.wait_for_timeout(200)
        check("retry while still full keeps one warning", toast.count() == 1)
        today = lambda: pg.evaluate("()=>(JSON.parse(localStorage.getItem('tracker-v1')).days||{})['2027-01-01']||{}")
        before = today().get("water", 0)
        pg.evaluate("()=>{window.__full=0}")
        toast.locator('[data-a="lretry"]').click(); pg.wait_for_timeout(200)
        check("retry writes the unsaved change", today().get("water", 0) > before)
        check("warning clears after success", toast.count() == 0)
        pg.evaluate("()=>{window.__full=1}")
        water.click(); pg.wait_for_timeout(200)
        with pg.expect_download() as dl:
            toast.locator('[data-a="bk"]').click()
        check("backup downloads while storage is full", bool(dl.value.suggested_filename))
        pg.wait_for_timeout(200)
        check("warning survives the backup", toast.count() == 1)
        toast.locator(".x").click(); pg.wait_for_timeout(200)
        check("close dismisses the warning", toast.count() == 0)
        pg.locator('#view [data-a="wset"][data-i="4"]').click(); pg.wait_for_timeout(200)
        check("next failed save warns again", toast.count() == 1)
        if SHOTS:
            for theme in ["zaytun", "rumman", "fayrouz", "lazuward"]:
                boot(theme, "ar" if theme == "lazuward" else "en")
                pg.evaluate("()=>{window.__full=1}")
                pg.goto(BASE + "#log"); pg.wait_for_timeout(300)
                pg.locator('#view [data-a="wset"][data-i="3"]').click(); pg.wait_for_timeout(300)
                pg.screenshot(path="%s/save-%s.png" % (SHOTS, theme))
    check("no page errors", not errs)
    if errs: print(errs)
    b.close()

print("\nALL PASS" if not fails else "\n%d FAILED" % len(fails))
sys.exit(1 if fails else 0)
