"""Toast system: auth, sync, backup/restore, validation, tones, cap.
Usage: python3 tests/e2e/toast_system.py"""
import os, threading, functools, http.server, socketserver, json
from playwright.sync_api import sync_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
PORT = 8767
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
socketserver.TCPServer.allow_reuse_address = True
srv = socketserver.TCPServer(("127.0.0.1", PORT), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = "http://127.0.0.1:%d/index.html" % PORT
TODAY = "2026-12-11"

fails = []
def check(name, cond, extra=""):
    print(("PASS " if cond else "FAIL ") + name + (" " + str(extra) if (extra and not cond) else ""))
    if not cond: fails.append(name)

MODE = {"fs": "ok", "id": "ok", "refresh": "ok"}
def handler(route):
    u = route.request.url
    if u.startswith(BASE[:21]): return route.continue_()
    def js(status, body): route.fulfill(status=status, content_type="application/json", body=json.dumps(body))
    if "identitytoolkit" in u:
        if MODE["id"] == "bad": return js(400, {"error": {"message": "INVALID_LOGIN_CREDENTIALS"}})
        return js(200, {"localId": "u1", "refreshToken": "rt", "idToken": "tok", "expiresIn": MODE.get("exp", "3600"), "displayName": ""})
    if "securetoken" in u:
        if MODE["refresh"] == "expired": return js(400, {"error": {"message": "TOKEN_EXPIRED"}})
        return js(200, {"id_token": "tok2", "expires_in": "3600", "refresh_token": "rt"})
    if "firestore" in u:
        if MODE["fs"] == "down": return js(503, {"error": {"message": "UNAVAILABLE"}})
        return js(200, [{}])
    return route.abort()

INIT = """window.__notif=0;
window.Notification=function(){window.__notif++};
window.Notification.permission='granted';
window.Notification.requestPermission=()=>Promise.resolve('granted');"""

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 390, "height": 844}, accept_downloads=True)
    ctx.add_init_script(INIT)
    pg = ctx.new_page()
    pg.route("**/*", handler)
    errs = []
    pg.on("pageerror", lambda e: errs.append(str(e)))
    dialogs = []
    pg.on("dialog", lambda d: (dialogs.append(d.message), d.accept()))
    pg.clock.set_fixed_time("%sT10:00:00+03:00" % TODAY)
    pg.goto(BASE)
    pg.evaluate("()=>{const s=JSON.parse(localStorage.getItem('tracker-v1')||'{}');s.ui=s.ui||{};s.ui.setupDone=1;s.ui.lang='en';localStorage.setItem('tracker-v1',JSON.stringify(s));localStorage.setItem('tracker-agseen','1');}")
    pg.goto(BASE + "#now"); pg.reload(); pg.wait_for_timeout(500)

    def fire(a, i="0", k=None):
        pg.evaluate("""([a,i,k])=>{const b=document.createElement('button');b.dataset.a=a;b.dataset.i=i;
          if(k)b.dataset.k=k;document.body.appendChild(b);b.click();b.remove();}""", [a, i, k])
        pg.wait_for_timeout(150)
    def toasts():
        return pg.evaluate("""()=>[...document.querySelectorAll('#toasts .toast')].map(t=>({
          t:t.querySelector('b').innerText, s:t.querySelector('small').innerText,
          cls:t.className, role:t.getAttribute('role'), btn:(t.querySelector('.btn')||{}).innerText||''}))""")
    def last(): 
        x = toasts(); return x[-1] if x else None
    def clear(): pg.evaluate("document.getElementById('toasts').innerHTML=''")
    def notif(): return pg.evaluate("window.__notif")
    clk = [0]
    def focus():
        clk[0] += 120
        h, m, sec = 10 + clk[0] // 3600, (clk[0] // 60) % 60, clk[0] % 60
        pg.clock.set_fixed_time("%sT%02d:%02d:%02d+03:00" % (TODAY, h, m, sec))
        pg.evaluate("()=>window.dispatchEvent(new Event('focus'))"); pg.wait_for_timeout(350)

    fire("wnow")  # real blank day first
    clear()

    # 1 validation toast is an error tone, role=alert, silent
    fire("addm")
    t = last()
    check("validation toast shown", t is not None and t["t"].startswith("Enter"), t)
    check("validation is err tone + role alert", t and "t-err" in t["cls"] and t["role"] == "alert", t)
    clear()

    # 2 sign in: failure stays inline (no toast), success toasts once
    pg.evaluate("()=>location.hash='#more-set-data'"); pg.wait_for_timeout(300)
    fire("agin"); pg.wait_for_timeout(300)
    pg.fill("#acm", "tester@example.com"); pg.fill("#acp", "wrongpass1")
    MODE["id"] = "bad"; fire("acin"); pg.wait_for_timeout(300)
    check("wrong password: inline error, no toast", len(toasts()) == 0 and "Wrong email" in pg.inner_text("#acmsg"), toasts())
    MODE["id"] = "ok"; fire("acin"); pg.wait_for_timeout(800)
    t = [x for x in toasts() if x["t"] == "Signed in"]
    check("sign in toast", len(t) == 1 and t[0]["s"] == "Tester" and "t-ok" in t[0]["cls"], toasts())
    check("no extra Synced toast after sign in", not any(x["t"] in ("Synced", "Back in sync") for x in toasts()), toasts())

    # 3 sync failure episode: one toast, retry action, dedup, recovery
    clear(); MODE["fs"] = "down"
    for _ in range(3):
        focus()
    f = [x for x in toasts() if x["t"] == "Sync paused"]
    check("sync failure: exactly one toast over 3 failed polls", len(f) == 1, toasts())
    check("sync failure has Retry + alert role", f and f[0]["btn"] == "Retry" and f[0]["role"] == "alert", f)
    clear(); MODE["fs"] = "ok"
    focus()
    check("recovery toast", [x["t"] for x in toasts()] == ["Back in sync"], toasts())
    clear(); fire("acsync"); pg.wait_for_timeout(600)
    check("manual Sync now shows result", [x["t"] for x in toasts()] == ["Synced"], toasts())
    clear(); MODE["fs"] = "down"; fire("acsync"); pg.wait_for_timeout(600)
    check("manual Sync now failure shows result", any(x["t"] == "Sync paused" for x in toasts()), toasts())
    MODE["fs"] = "ok"; clear()

    # 4 backup download + restore
    with pg.expect_download() as dl:
        fire("bk")
    check("backup toast", last() and last()["t"] == "File downloaded" and last()["s"] == "tracker-backup.json", toasts())
    good = pg.evaluate("()=>localStorage.getItem('tracker-v1')")
    clear()
    pg.set_input_files("#rs", files=[{"name": "x.json", "mimeType": "application/json", "buffer": b"not json"}])
    pg.wait_for_timeout(400)
    check("bad backup: toast, no native alert", last() and last()["t"] == "Not a Life Tracker backup" and "t-err" in last()["cls"] and not any("not a Life Tracker" in d for d in dialogs), (toasts(), dialogs))
    clear()
    pg.set_input_files("#rs", files=[{"name": "x.json", "mimeType": "application/json", "buffer": good.encode()}])
    pg.wait_for_timeout(500)
    check("restore: confirm kept + success toast", any("Replace everything" in d for d in dialogs) and last() and last()["t"] == "Backup restored", (toasts(), dialogs))
    clear()

    # 5 sign out
    fire("acout"); pg.wait_for_timeout(300)
    check("sign out toast", last() and last()["t"] == "Signed out" and "stays on this device" in last()["s"], toasts())
    clear()

    # 6 session expiry (token refresh rejected)
    MODE["exp"] = "1"; MODE["fs"] = "ok"
    pg.evaluate("()=>location.hash='#more-set-data'"); pg.wait_for_timeout(300)
    fire("agin"); pg.wait_for_timeout(300)
    pg.fill("#acm", "tester@example.com"); pg.fill("#acp", "rightpass1"); fire("acin"); pg.wait_for_timeout(800)
    clear(); MODE["refresh"] = "expired"
    clk[0] += 2 * 3600  # push past the refreshed token's one hour life
    focus()
    t = [x for x in toasts() if x["t"] == "Session expired"]
    check("session expired toast with Sign in action", len(t) == 1 and t[0]["btn"] == "Sign in" and "t-err" in t[0]["cls"], toasts())
    clear()

    # 7 stack cap and same-key replacement
    for i in range(7):
        pg.evaluate("([i])=>window.__c&&0", [i])
    pg.evaluate("""()=>{for(let i=0;i<7;i++){const b=document.createElement('button');b.dataset.a='addm';document.body.appendChild(b);b.click();b.remove();}}""")
    pg.wait_for_timeout(200)
    check("stack capped", len(toasts()) <= 4, len(toasts()))
    check("same-key form toasts replace each other", len([x for x in toasts() if x["t"].startswith("Enter")]) == 1, toasts())

    # 8 no system notification or page error from any feedback toast
    check("no OS notification fired by feedback toasts", notif() == 0, notif())
    check("no page errors", not errs, errs)
    b.close()

print("\nFAILED: %s" % fails if fails else "\nALL PASS")
raise SystemExit(1 if fails else 0)
