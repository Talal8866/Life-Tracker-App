"""Seeds a realistic history, opens the Week page at 390px and saves screenshots.
Run: python3 tests/e2e/week_shot.py  (serves the repo on :8000 itself)."""
import json, random, subprocess, sys, time
from datetime import date, timedelta
from playwright.sync_api import sync_playwright

random.seed(7)
days = {}
d0, last = date(2026, 10, 17), date(2026, 12, 9)
d = d0
while d <= last:
    k = d.isoformat(); i = (d - d0).days
    good = random.random() < 0.55
    wd = (d.weekday() + 1) % 7            # JS getDay: Sun=0
    job = d >= date(2026, 11, 1) and wd in (0, 1, 2, 3, 4)
    rec = {
        "wake": "05:%02d" % random.choice([10, 20, 40, 55]) if good else "06:%02d" % random.choice([20, 40, 55]),
        "p": [1, 1, 1, 1, 1] if random.random() < 0.85 else [1, 1, 0, 1, 1],
        "sleep": round(random.uniform(7.8, 8.8) if good else random.uniform(5.2, 7.2), 1),
        "water": random.choice([3, 4, 5]) if good else random.choice([2, 3]),
        "mood": random.choice([4, 5]) if good else random.choice([2, 3]),
        "nv": random.choice([1, 2]) if good else random.choice([3, 4]),
        "pain": random.choice([1, 2]) if good else random.choice([2, 3, 4]),
        "phone": random.randint(90, 220) if good else random.randint(240, 420),
        "sp": 1 if random.random() < 0.4 else 0, "spm": 30, "br": 1 if good else 0,
        "jn": "ok" if random.random() < 0.5 else "", "q": 10 if random.random() < 0.6 else 0,
        "fs": [{"m": random.randint(60, 110) if good else random.randint(10, 45), "t": "x"}],
        "ad": [1, 1] if good else [1, 0], "plan": [], "sn": [0] * 7, "bed": "22:30",
    }
    if job:
        home = random.random() < 0.5
        rec["wk"] = {"m": "h" if home else "o", "i": "08:%02d" % random.choice([25, 30, 40, 55]),
                     "o": "16:%02d" % random.choice([0, 5, 20]), "n": "",
                     "dn": [{"i": 1, "x": "task"}] if random.random() < 0.5 else []}
    days[k] = rec
    d += timedelta(days=1)

themes = sys.argv[1:] or ["zaytun"]
proc = subprocess.Popen(["python3", "-m", "http.server", "8000"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        for th in themes:
            state = {"start": "2026-10-17", "days": days, "ui": {"setupDone": 1, "theme": th}, "set": {}}
            ctx = b.new_context(viewport={"width": 390, "height": 844}, timezone_id="Asia/Damascus")
            ctx.route("**/*", lambda r: r.continue_() if r.request.url.startswith("http://localhost") else r.abort())
            ctx.add_init_script("localStorage.setItem('tracker-v1', %s)" % json.dumps(json.dumps(state)))
            pg = ctx.new_page(); errs = []
            pg.on("pageerror", lambda e: errs.append(str(e)))
            pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "ERR_FAILED" not in m.text and "Failed to load" not in m.text else None)
            pg.clock.set_fixed_time("2026-12-10T14:00:00+03:00")
            pg.goto("http://localhost:8000/index.html#week"); pg.wait_for_timeout(800)
            pg.evaluate("document.querySelectorAll('details.sx').forEach(x=>x.open=true)")
            pg.screenshot(path="/tmp/week_%s.png" % th, full_page=True)
            print(th, "errors:", errs[:5])
            html = pg.inner_text("#view")
            open("/tmp/week_%s.txt" % th, "w").write(html)
            ctx.close()
        b.close()
finally:
    proc.kill()
