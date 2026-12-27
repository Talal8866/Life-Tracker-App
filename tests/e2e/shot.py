"""Screenshot a hash route at phone size. Usage: python3 tests/e2e/shot.py "#more-set" out.png"""
import sys, os, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PORT = 8765
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = "http://127.0.0.1:%d/index.html" % PORT

def run(hash_, out, theme=None, lang="en"):
    with sync_playwright() as p:
        b = p.chromium.launch()
        pg = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2).new_page()
        pg.route("**/*", lambda r: r.continue_() if r.request.url.startswith(BASE[:21]) else r.abort())
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.clock.set_fixed_time("2026-12-11T10:00:00+03:00")
        pg.goto(BASE)
        pg.evaluate("""([t,l])=>{const s=JSON.parse(localStorage.getItem('tracker-v1')||'{}');
          s.ui=s.ui||{}; s.ui.setupDone=1; s.ui.lang=l; if(t) s.ui.theme=t;
          localStorage.setItem('tracker-v1',JSON.stringify(s));}""", [theme, lang])
        pg.goto(BASE + hash_); pg.reload(); pg.wait_for_timeout(600)
        pg.screenshot(path=out, full_page=True)
        print(out, "errors:", errs)
        b.close()

if __name__ == "__main__":
    run(sys.argv[1], sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None)
