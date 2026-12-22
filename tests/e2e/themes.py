"""Screenshot every route in all four themes at phone size, plus a computed-style fingerprint.
Usage: [RICH=1] python3 tests/e2e/themes.py OUTDIR [route,route,...]  (RICH=1 seeds 8 weeks of history)
Needs: pip install playwright && playwright install chromium"""
import sys, os, json, threading, functools, http.server, socketserver
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PORT = 8766
THEMES = ["zaytun", "rumman", "fayrouz", "lazuward"]
ROUTES = ["#now", "#log", "#week", "#learn", "#archive", "#adhkar", "#money", "#set"]
PROBE = ["#top", ".top", ".ring", ".ring b", "body", "h1", ".pgc", ".chk", ".chip"]
PROPS = ["backgroundColor", "color", "borderRadius", "borderBottomWidth", "borderTopWidth",
         "boxShadow", "padding", "fontSize", "fontFamily", "minHeight", "width", "height"]

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = "http://127.0.0.1:%d/index.html" % PORT

RICH = bool(os.environ.get("RICH"))
sys.path.insert(0, os.path.dirname(__file__))
def seed(pg, theme, extra=None):
    if RICH:
        import fixture
        pg.evaluate("s=>localStorage.setItem('tracker-v1',JSON.stringify(s))", fixture.state(theme))
        return
    pg.evaluate("""([t,x])=>{const s=JSON.parse(localStorage.getItem('tracker-v1')||'{}');
      s.ui=s.ui||{}; s.ui.setupDone=1; s.ui.lang='en'; s.ui.theme=t; if(x) Object.assign(s,x);
      localStorage.setItem('tracker-v1',JSON.stringify(s));}""", [theme, extra])

def run(outdir, routes, extra=None):
    os.makedirs(outdir, exist_ok=True)
    finger, errs_all, overflow = {}, {}, {}
    with sync_playwright() as p:
        b = p.chromium.launch()
        for th in THEMES:
            ctx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=1)
            pg = ctx.new_page()
            pg.route("**/*", lambda r: r.continue_() if r.request.url.startswith(BASE[:21]) else r.abort())
            errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)))
            pg.clock.set_fixed_time("2026-12-11T10:00:00+03:00")
            pg.goto(BASE); seed(pg, th, extra)
            for r in routes:
                pg.goto(BASE + r); pg.reload(); pg.wait_for_timeout(500)
                name = "%s_%s.png" % (th, r.lstrip("#").replace("/", "-"))
                pg.screenshot(path=os.path.join(outdir, name), full_page=True)
                ov = pg.evaluate("""()=>{const W=document.documentElement.clientWidth,o=[];
                  if(document.documentElement.scrollWidth>W+1) o.push('PAGE scrollWidth '+document.documentElement.scrollWidth);
                  document.querySelectorAll('#view *, #hero *').forEach(e=>{const b=e.getBoundingClientRect();
                    if(b.width&&(b.right>W+1||b.left<-1)&&getComputedStyle(e).position!=='fixed') o.push((e.className||e.tagName)+' '+Math.round(b.left)+'..'+Math.round(b.right))});
                  return o.slice(0,6)}""")
                if ov: overflow["%s|%s" % (th, r)] = ov
                finger["%s|%s" % (th, r)] = pg.evaluate("""([sel,props])=>{const o={};
                  for(const s of sel){const e=document.querySelector(s); if(!e){o[s]=null;continue}
                    const c=getComputedStyle(e); o[s]={}; for(const p of props) o[s][p]=c[p];}
                  return o}""", [PROBE, PROPS])
            errs_all[th] = errs
            ctx.close()
        b.close()
    json.dump(finger, open(os.path.join(outdir, "fingerprint.json"), "w"), indent=1, sort_keys=True)
    print("overflow:", json.dumps(overflow, indent=1) if overflow else "none")
    print("done", outdir, "errors:", {k: v for k, v in errs_all.items() if v} or "none")

if __name__ == "__main__":
    out = sys.argv[1]
    routes = [x for x in (sys.argv[2].split(",") if len(sys.argv) > 2 and not sys.argv[2].startswith("--") else ROUTES)]
    run(out, routes)
