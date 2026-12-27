"""Shared seeded history for e2e screenshots (Oct 17 -> Dec 9 2026, money + learning included)."""
import random
from datetime import date, timedelta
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


random.seed(11)
_now = 1765440000000
money = {"cur": "USD", "budget": 0, "target": 0, "goal": 0, "anc": None, "tgm": {}, "log": [
    {"d": "2026-12-01", "k": "in", "a": 400, "c": "", "n": "Salary", "t": _now},
    {"d": "2026-12-03", "k": "out", "a": 42.5, "c": "Food", "n": "Groceries", "t": _now + 1},
    {"d": "2026-12-05", "k": "out", "a": 18, "c": "Transport", "n": "", "t": _now + 2},
    {"d": "2026-12-08", "k": "out", "a": 65, "c": "Bills", "n": "Internet", "t": _now + 3},
]}

def state(theme="zaytun", rich=True):
    s = {"start": "2026-10-17", "ui": {"setupDone": 1, "lang": "en", "theme": theme}, "set": {}}
    if rich:
        s["days"] = days
        s["money"] = money
    return s
