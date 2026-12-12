import assert from "node:assert/strict";
import test from "node:test";
import { createWeekInsights } from "../js/domain/week-insights.js";
import { iso, parse, mins, fmt, esc } from "../js/core/date-time.js";

function dshort(m) {
  m = Math.round(m);
  var h = Math.floor(m / 60);
  return h ? h + "h" + (m % 60 ? " " + (m % 60) + "m" : "") : m + "m";
}
function blank() {
  return { wake: "", ex: 0, p: [1, 1, 1, 1, 1], fs: [], water: 0, sp: 0, spm: 0, br: 0, sleep: 0, mood: 0, nv: 0, pain: 0, jn: "", phone: 0, leis: 0, q: 0, qp: 0, plan: [] };
}
function makeEnv(state, todayKey) {
  const RealDate = Date;
  const env = {
    getState: () => state,
    D: (k) => Object.assign(blank(), state.days[k] || {}),
    iso, parse, mins, fmt, esc, dshort,
    wb: (d) => {
      const a = [];
      if (d.mood) a.push((d.mood - 1) / 4);
      return a.length ? a[0] : null;
    },
    fsum: (d) => (d.fs || []).reduce((p, x) => p + (x.m || 0), 0),
    fgoal: () => 30,
    isRest: (k) => parse(k).getDay() === state.set.rest,
    jobDay: (k) => state.set.job.on && k >= state.set.job.from && state.set.job.days.includes(parse(k).getDay()),
    target: () => 480,
    wkR: (k) => Object.assign({ m: "o", i: "", o: "", n: "", dn: [] }, (state.days[k] || {}).wk || {}),
    wkOn: (k) => env.jobDay(k) && env.wkR(k).m !== "x",
    wkMin: (k) => { const w = env.wkR(k); return w.i && w.o ? mins(w.o) - mins(w.i) : 0; },
    openDay: () => false,
    pc: () => 70,
    hidn: () => false,
    weekDays: (ws) => { const o = []; for (let i = 0; i < 7; i++) { const d = parse(ws); d.setDate(d.getDate() + i); o.push(iso(d)); } return o; },
    buildReport: () => ({ has: 0 }),
  };
  env.__today = todayKey;
  return env;
}
function seed(n) {
  const days = {};
  const start = parse("2026-10-01");
  for (let i = 0; i < n; i++) {
    const d = new Date(start); d.setDate(d.getDate() + i);
    const good = i % 2 === 0;
    days[iso(d)] = { sleep: good ? 8.5 : 5.5, fs: [{ m: (good ? 80 : 30) + (i % 5) * 3 }], mood: 3, phone: 120, p: [1, 1, 1, 1, 1] };
  }
  return days;
}
const SET = { sleep: 8, water: 4, phone: 300, rest: 5, focus: 30, job: { on: true, from: "2026-11-01", days: [0, 1, 2, 3, 4], a: "08:30", b: "16:00" } };

test("finds the sleep to focus pattern and ranks it first", () => {
  const RealDate = Date;
  const fixed = new RealDate("2026-11-20T12:00:00").getTime();
  global.Date = class extends RealDate { constructor(...a) { return a.length ? new RealDate(...a) : new RealDate(fixed); } static now() { return fixed; } };
  try {
    const state = { days: seed(40), set: SET, cx: [], wt: { t: [] } };
    const w = createWeekInsights(makeEnv(state));
    const p = w.patterns(4);
    assert.ok(p.rows.length >= 1);
    assert.match(p.rows[0].l, /Focus is higher on days with sleep at target/);
    assert.equal(p.rows[0].good, true);
    assert.match(p.rows[0].s, /1h 2\dm vs 3\dm/);
  } finally { global.Date = RealDate; }
});

test("stays silent when there is no real difference", () => {
  const RealDate = Date;
  const fixed = new RealDate("2026-11-20T12:00:00").getTime();
  global.Date = class extends RealDate { constructor(...a) { return a.length ? new RealDate(...a) : new RealDate(fixed); } static now() { return fixed; } };
  try {
    const days = seed(40);
    Object.keys(days).forEach((k) => { days[k].fs = [{ m: 50 }]; });
    const state = { days, set: SET, cx: [], wt: { t: [] } };
    const p = createWeekInsights(makeEnv(state)).patterns(4);
    assert.equal(p.rows.filter((r) => /Focus/.test(r.l)).length, 0);
  } finally { global.Date = RealDate; }
});

test("Work pillar counts days, hours, tasks and overdue items", () => {
  const RealDate = Date;
  const fixed = new RealDate("2026-11-05T18:00:00").getTime();
  global.Date = class extends RealDate { constructor(...a) { return a.length ? new RealDate(...a) : new RealDate(fixed); } static now() { return fixed; } };
  try {
    const days = {
      "2026-11-01": { wk: { m: "h", i: "08:30", o: "16:00", dn: [{ i: 1 }] } },
      "2026-11-02": { wk: { m: "o", i: "08:50", o: "16:00", dn: [] } },
      "2026-11-03": { wk: { m: "o", i: "", o: "", dn: [] } },
    };
    const state = { days, set: SET, cx: [], wt: { t: [{ st: 0, due: "2026-11-02" }, { st: 1 }] } };
    const w = createWeekInsights(makeEnv(state)).workPillar("2026-10-31");
    assert.ok(w.has);
    assert.equal(w.tiles[0][0], "2/5");
    assert.equal(w.ok, false);
    assert.ok(w.tiles.some((t) => /overdue/.test(t[1])));
    assert.match(w.ps, /1 late start/);
  } finally { global.Date = RealDate; }
});

test("streaks reset on a missing day", () => {
  const RealDate = Date;
  const fixed = new RealDate("2026-11-20T12:00:00").getTime();
  global.Date = class extends RealDate { constructor(...a) { return a.length ? new RealDate(...a) : new RealDate(fixed); } static now() { return fixed; } };
  try {
    const days = seed(20);
    delete days["2026-10-10"];
    const state = { days, set: SET, cx: [], wt: { t: [] } };
    const r = createWeekInsights(makeEnv(state)).records();
    const lg = r.find((x) => x.l === "Logging streak");
    assert.match(lg.s, /Best 10 days/);
  } finally { global.Date = RealDate; }
});
