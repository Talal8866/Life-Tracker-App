"""Undo toasts + removed Learn timer / Week learning card.
Usage: python3 tests/e2e/undo_toasts.py"""
import os, threading, functools, http.server, socketserver, json, sys
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PORT = 8766
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = "http://127.0.0.1:%d/index.html" % PORT
TODAY, YEST = "2026-12-11", "2026-12-10"

SEED = """([today,yest])=>{
 const s=JSON.parse(localStorage.getItem('tracker-v1')||'{}');
 s.ui=s.ui||{}; s.ui.setupDone=1;s.ui.lang='en';
 const base=JSON.parse(JSON.stringify(s.days[today]));
 const d=s.days[today];
 d.plan=[{t:'09:00',x:'Plan item A',d:0},{t:'10:00',x:'Plan item B',d:0}];
 d.fs=[{t:'10:00',m:25,x:'JS'}];
 const y=s.days[yest]=JSON.parse(JSON.stringify(base)); y.plan=[{t:'08:00',x:'Archived thing',d:1}];
 s.tasks=[{x:'Task one',d:0},{x:'Task two',d:0}];
 s.od=[{x:'Overdue one',k:yest},{x:'Overdue two',k:yest}];
 s.up=[{k:'2026-12-20',t:'09:00',x:'Future thing'}];
 s.pins=[{id:11,t:'07:00',x:'Pinned thing'}];
 s.hide={};
 s.money=s.money||{}; s.money.log=[{n:'Tea',a:5,c:'Food',k:'out',d:'2026-12-11'}];
 s.wt={t:[{id:5,x:'Work thing'}],seq:6,seed:1};
 localStorage.setItem('tracker-v1',JSON.stringify(s));}"""
STATE = "()=>JSON.parse(localStorage.getItem('tracker-v1'))"

fails = []
def any_od(st, x): return any(o["x"] == x for o in st["od"])
def check(name, cond, extra=""):
    print(("PASS " if cond else "FAIL ") + name + (" " + str(extra) if (extra and not cond) else ""))
    if not cond: fails.append(name)

with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_context(viewport={"width": 390, "height": 844}).new_page()
    pg.route("**/*", lambda r: r.continue_() if r.request.url.startswith(BASE[:21]) else r.abort())
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e) + " @ " + (e.stack or "").split("\n")[1].strip()[:140]))
    pg.clock.set_fixed_time("%sT10:00:00+03:00" % TODAY)
    pg.goto(BASE)
    pg.evaluate("()=>{const s=JSON.parse(localStorage.getItem('tracker-v1')||'{}');s.ui=s.ui||{};s.ui.setupDone=1;s.ui.lang='en';localStorage.setItem('tracker-v1',JSON.stringify(s));}")
    pg.goto(BASE + "#now"); pg.reload(); pg.wait_for_timeout(500)

    def fire(a, i="0", k=None):
        pg.evaluate("""([a,i,k])=>{const b=document.createElement('button');b.dataset.a=a;b.dataset.i=i;
          if(k)b.dataset.k=k;document.body.appendChild(b);b.click();b.remove();}""", [a, i, k])
        pg.wait_for_timeout(120)
    fire("wnow")  # makes the app create a real blank day record
    pg.evaluate(SEED, [TODAY, YEST]); pg.reload(); pg.wait_for_timeout(500)
    SEL = '#toasts .toast .btn[data-a="undox"], #toasts .toast .btn[data-a="pnx"]'
    def toast():
        bs = pg.query_selector_all(SEL)  # ignore the app's own timeline alerts
        if not bs: return None
        btn = bs[-1]
        t = btn.evaluate_handle("e=>e.closest('.toast')").as_element()
        return (t.query_selector("b").inner_text(), btn.inner_text())
    def undo():
        pg.query_selector_all(SEL)[-1].click(); pg.wait_for_timeout(150)
    def S(): return pg.evaluate(STATE)
    def clear(): pg.evaluate("document.getElementById('toasts').innerHTML=''")

    # 1 hide a Log input
    fire("hide", "water"); check("hide toast", toast() == ("Removed from Log", "Restore"), toast())
    check("hide state", S()["hide"].get("water") == 1); undo(); check("hide restored", not S()["hide"].get("water")); clear()
    # 2 timeline delete
    fire("delpl", "0"); check("delpl toast", toast() == ("Removed from timeline", "Undo"), toast())
    check("delpl removed", [x["x"] for x in S()["days"][TODAY]["plan"]] == ["Plan item B"])
    undo(); check("delpl restored in place", [x["x"] for x in S()["days"][TODAY]["plan"]] == ["Plan item A", "Plan item B"]); clear()
    # 3 task
    fire("deltk", "0"); check("deltk toast", toast() == ("Task deleted", "Undo"), toast())
    undo(); check("deltk restored", [t["x"] for t in S()["tasks"]] == ["Task one", "Task two"]); clear()
    # 4 focus session
    fire("delfs", "0", TODAY); check("delfs toast", toast()[1] == "Undo" and toast()[0] == "Focus session deleted", toast())
    undo(); check("delfs restored", len(S()["days"][TODAY]["fs"]) == 1); clear()
    # 5 work task
    fire("wtdel", "5"); check("wtdel toast", toast() == ("Work task deleted", "Undo"), toast())
    undo(); check("wtdel restored", len(S()["wt"]["t"]) == 1); clear()
    # 6 overdue: dismiss / move / move all / done
    fire("odx", "0"); check("odx toast", toast() == ("Dismissed", "Undo"), toast())
    undo(); check("odx restored", [o["x"] for o in S()["od"]] == ["Overdue one", "Overdue two"]); clear()
    fire("otd", "0"); check("otd toast", toast() == ("Moved to today", "Back to overdue"), toast())
    check("otd moved", len(S()["od"]) == 1 and len(S()["days"][TODAY]["plan"]) == 3)
    undo(); check("otd undone", len(S()["od"]) == 2 and len(S()["days"][TODAY]["plan"]) == 2); clear()
    fire("otda"); check("otda toast", toast() == ("2 items moved to today", "Back to overdue"), toast())
    undo(); check("otda undone", len(S()["od"]) == 2 and len(S()["days"][TODAY]["plan"]) == 2); clear()
    fire("odn", "0"); check("odn toast", toast() == ("Marked done", "Undo"), toast())
    check("odn done", len(S()["od"]) == 1 and S()["days"][TODAY]["plan"][-1]["d"] == 1)
    undo(); check("odn undone", len(S()["od"]) == 2 and len(S()["days"][TODAY]["plan"]) == 2); clear()
    # 7 upcoming
    fire("upx", "0"); check("upx toast", toast() == ("Upcoming item removed", "Undo"), toast())
    undo(); check("upx restored", len(S()["up"]) == 1); clear()
    # 8 pin / unpin
    fire("pnx", "11"); check("unpin toast", toast() == ("Unpinned", "Pin again"), toast())
    check("unpin state", S()["pins"] == [])
    undo(); check("pin again", [x["x"] for x in S()["pins"]] == ["Pinned thing"]); clear()
    # 9 archive undo -> redo
    fire("arr", "0", YEST); check("arr toast", toast() == ("Back in Overdue", "Mark done again"), toast())
    check("arr state", any_od(S(), "Archived thing"))
    undo(); check("arr redo", S()["days"][YEST]["plan"][0]["d"] == 1 and not any_od(S(), "Archived thing")); clear()
    # 10 money
    fire("delm", "0"); check("delm toast", toast()[0] == "Entry deleted" and toast()[1] == "Undo", toast())
    undo(); check("delm restored", len(S()["money"]["log"]) == 1); clear()
    # 10b learning plan delete -> undo (needs more than one plan)
    n0 = len(S()["learn"]["plans"])
    fire("lpnew"); fire("lpdelete")
    t = toast(); check("plan delete toast", t is not None and t[0] == "Plan deleted" and t[1] == "Undo", t)
    n1 = len(S()["learn"]["plans"]); undo(); n2 = len(S()["learn"]["plans"])
    check("plan delete undone", n2 == n1 + 1, (n0, n1, n2)); clear()
    # 11 stale undo does nothing, one toast closes itself
    fire("deltk", "0"); undo()
    check("toast closes after Undo", pg.query_selector(SEL) is None)

    # 12 removed UI
    pg.goto(BASE + "#learn"); pg.reload(); pg.wait_for_timeout(500)
    html = pg.content()
    check("learn: no Focus timer", "Focus timer" not in html and 'id="ftime"' not in html and "Start focus" not in html)
    pg.screenshot(path="/tmp/learn.png", full_page=True)
    pg.goto(BASE + "#week"); pg.reload(); pg.wait_for_timeout(500)
    html = pg.content()
    check("week: no learning card", 'aria-label="Learning"' not in html and 'class="wl"' not in html)
    check("week still renders", "pw" in html or "Effort" in html)
    pg.screenshot(path="/tmp/week.png", full_page=True)
    check("no page errors", not errs, errs)
    b.close()
print("FAILED:" if fails else "ALL PASS", fails)
sys.exit(1 if fails else 0)
