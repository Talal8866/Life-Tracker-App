/**
 * Health Connect reader. Works only inside the Android app (Capacitor shell);
 * in a normal browser it does nothing and the Health page shows synced data.
 * Records are stored per day in state.health[YYYY-MM-DD] and sync through the core shard.
 */
var READ = [
  "steps", "distance", "calories", "totalCalories", "heartRate", "restingHeartRate",
  "oxygenSaturation", "weight", "bloodPressure", "sleep", "workouts",
  "heartRateVariability", "respiratoryRate",
];
var KEEP_DAYS = 120;
var GAP_MIN = 90; /* sleep pieces further apart than this are separate sessions */

function r1(n) { return Math.round(n * 10) / 10; }
function r0(n) { return Math.round(n); }

export function createHealth({ getState, save, render, iso, after }) {
  var busy = false;

  function plugin() {
    var c = typeof window !== "undefined" && window.Capacitor;
    if (!c || !c.Plugins || !c.Plugins.Health) return null;
    if (typeof c.isNativePlatform === "function" && !c.isNativePlatform()) return null;
    return c.Plugins.Health;
  }
  function native() { return !!plugin(); }

  function store() {
    var S = getState();
    if (!S.health || typeof S.health !== "object") S.health = { days: {}, last: 0, err: {} };
    S.health.days = S.health.days || {};
    S.health.err = S.health.err || {};
    return S.health;
  }
  function day(k) {
    var h = store();
    return (h.days[k] = h.days[k] || {});
  }
  function keyOf(date) { return iso(new Date(date)); }
  function stamp(d, h, m) { return new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m, 0, 0); }

  /* ----- one metric, never lets a failure stop the others ----- */
  async function guard(name, fn) {
    var h = store();
    try {
      await fn();
      delete h.err[name];
    } catch (e) {
      h.err[name] = String((e && e.message) || e).slice(0, 120);
    }
  }

  async function aggregated(P, type, aggs, from, to) {
    var r = await P.queryAggregated({
      dataType: type, startDate: from.toISOString(), endDate: to.toISOString(),
      bucket: "day", aggregation: aggs,
    });
    return (r && r.samples) || [];
  }

  async function readSteps(P, from, to) {
    (await aggregated(P, "steps", ["sum"], from, to)).forEach(function (s) {
      var v = s.values && s.values.sum != null ? s.values.sum : s.value;
      if (v > 0) day(keyOf(s.startDate)).st = r0(v);
    });
  }
  async function readDistance(P, from, to) {
    (await aggregated(P, "distance", ["sum"], from, to)).forEach(function (s) {
      var v = s.values && s.values.sum != null ? s.values.sum : s.value;
      if (v > 0) day(keyOf(s.startDate)).di = r0(v); /* metres */
    });
  }
  async function readCal(P, type, field, from, to) {
    (await aggregated(P, type, ["sum"], from, to)).forEach(function (s) {
      var v = s.values && s.values.sum != null ? s.values.sum : s.value;
      if (v > 0) day(keyOf(s.startDate))[field] = r0(v);
    });
  }
  async function readHr(P, from, to) {
    (await aggregated(P, "heartRate", ["average", "min", "max"], from, to)).forEach(function (s) {
      var v = s.values || {};
      if (v.average > 0) {
        day(keyOf(s.startDate)).hr = { a: r0(v.average), lo: r0(v.min), hi: r0(v.max) };
      }
    });
  }
  async function readRest(P, from, to) {
    (await aggregated(P, "restingHeartRate", ["average"], from, to)).forEach(function (s) {
      var v = s.values && s.values.average != null ? s.values.average : s.value;
      if (v > 0) day(keyOf(s.startDate)).rh = r0(v);
    });
  }
  async function samples(P, type, from, to, limit) {
    var r = await P.readSamples({
      dataType: type, startDate: from.toISOString(), endDate: to.toISOString(),
      limit: limit || 100000, ascending: true,
    });
    return (r && r.samples) || [];
  }
  /* Health Connect cannot aggregate these, so group the raw samples by day */
  async function byDay(P, type, from, to) {
    var by = {};
    (await samples(P, type, from, to)).forEach(function (s) {
      if (!(s.value > 0)) return;
      var k = keyOf(s.startDate);
      (by[k] = by[k] || []).push(s);
    });
    return by;
  }
  function mean(L) { return L.reduce(function (t, s) { return t + s.value; }, 0) / L.length; }
  async function readSpo2(P, from, to) {
    var by = await byDay(P, "oxygenSaturation", from, to);
    Object.keys(by).forEach(function (k) {
      var lo = by[k].reduce(function (m, s) { return Math.min(m, s.value); }, 100);
      day(k).o2 = { a: r1(mean(by[k])), lo: r1(lo) };
    });
  }
  async function readAvgOnly(P, type, field, from, to) {
    var by = await byDay(P, type, from, to);
    Object.keys(by).forEach(function (k) { day(k)[field] = r1(mean(by[k])); });
  }
  /* one source per day, never two apps added together: Gadgetbridge first */
  async function readTotalCal(P, from, to) {
    var by = await byDay(P, "totalCalories", from, to);
    Object.keys(by).forEach(function (k) {
      var src = {};
      by[k].forEach(function (s) { var id = s.sourceId || ""; src[id] = (src[id] || 0) + s.value; });
      var gb = Object.keys(src).filter(function (id) { return /gadgetbridge/i.test(id); })[0];
      day(k).tc = r0(gb != null ? src[gb] : Math.max.apply(null, Object.values(src)));
    });
  }
  async function readWeight(P, from, to) {
    (await samples(P, "weight", from, to, 500)).forEach(function (s) {
      if (s.value > 0) day(keyOf(s.startDate)).wt = r1(s.value); /* kg, last sample of the day wins */
    });
  }
  async function readBp(P, from, to) {
    var by = {};
    (await samples(P, "bloodPressure", from, to, 500)).forEach(function (s) {
      if (!(s.systolic > 0 && s.diastolic > 0)) return;
      var k = keyOf(s.startDate);
      (by[k] = by[k] || []).push(s);
    });
    Object.keys(by).forEach(function (k) {
      var L = by[k], n = L.length, sy = 0, di = 0;
      L.forEach(function (s) { sy += s.systolic; di += s.diastolic; });
      day(k).bp = { s: r0(sy / n), d: r0(di / n), n: n };
    });
  }
  async function readWorkouts(P, from, to) {
    var r = await P.queryWorkouts({
      startDate: from.toISOString(), endDate: to.toISOString(), limit: 300, ascending: true,
    });
    var by = {};
    ((r && r.workouts) || []).forEach(function (w) {
      var k = keyOf(w.startDate), d = new Date(w.startDate);
      (by[k] = by[k] || []).push({
        t: w.workoutType, m: r0((w.duration || 0) / 60),
        k: w.totalEnergyBurned ? r0(w.totalEnergyBurned) : 0,
        di: w.totalDistance ? r0(w.totalDistance) : 0,
        at: ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2),
      });
    });
    Object.keys(by).forEach(function (k) { day(k).ex = by[k]; });
  }

  /* ----- sleep: collect every interval, group into sessions ----- */
  function sleepSessions(list) {
    var iv = [];
    list.forEach(function (s) {
      if (s.stages && s.stages.length) {
        s.stages.forEach(function (g) {
          iv.push({ st: g.stage, a: +new Date(g.startDate), b: +new Date(g.endDate) });
        });
      } else {
        iv.push({ st: s.sleepState || "asleep", a: +new Date(s.startDate), b: +new Date(s.endDate) });
      }
    });
    iv = iv.filter(function (x) { return x.b > x.a; }).sort(function (x, y) { return x.a - y.a; });
    var sessions = [], cur = null;
    iv.forEach(function (x) {
      if (!cur || x.a - cur.end > GAP_MIN * 60000) {
        cur = { start: x.a, end: x.b, iv: [] };
        sessions.push(cur);
      }
      cur.iv.push(x);
      if (x.b > cur.end) cur.end = x.b;
    });
    return sessions;
  }
  function sessionStats(se) {
    return sleepDay([se]);
  }
  function sleepDay(list) {
    var m = { asleep: 0, light: 0, deep: 0, rem: 0, awake: 0, inBed: 0 };
    var span = 0, se = list[0];
    list.forEach(function (s) {
      s.iv.forEach(function (x) { m[x.st] = (m[x.st] || 0) + (x.b - x.a) / 60000; });
      span += (s.end - s.start) / 60000;
      if (s.end - s.start > se.end - se.start) se = s; /* bed and wake times: longest block */
    });
    var staged = m.light + m.deep + m.rem;
    var slept = staged + m.asleep;
    var hasStages = staged > 0;
    var eff = span > 0 ? Math.min(1, slept / span) : 0;
    /* our own estimate, not the watch's score: duration 50, deep+rem 30, efficiency 20 */
    var q = Math.min(slept / 450, 1) * 50 + Math.min(eff / 0.9, 1) * 20;
    q += hasStages ? Math.min((m.deep + m.rem) / Math.max(slept, 1) / 0.35, 1) * 30 : 15;
    q = Math.min(q, Math.min(slept / 450, 1) * 100); /* short sleep caps the score */
    var b = new Date(se.start), w = new Date(se.end);
    return {
      bed: ("0" + b.getHours()).slice(-2) + ":" + ("0" + b.getMinutes()).slice(-2),
      wk: ("0" + w.getHours()).slice(-2) + ":" + ("0" + w.getMinutes()).slice(-2),
      m: r0(slept), sp: r0(span), de: r0(m.deep), re: r0(m.rem), li: r0(m.light),
      aw: r0(m.awake), ef: r0(eff * 100), q: r0(q), g: hasStages ? 1 : 0, n: list.length,
    };
  }
  /* A sleep day runs noon to noon, as in Gadgetbridge. Every block in it adds up. */
  async function readSleep(P, from, to) {
    var list = await samples(P, "sleep", new Date(from.getTime() - 36 * 3600000), to);
    var first = keyOf(from), by = {};
    sleepSessions(list).forEach(function (se) {
      if ((se.end - se.start) / 60000 < 20) return;
      var k = keyOf((se.start + se.end) / 2 + 12 * 3600000);
      if (k >= first) (by[k] = by[k] || []).push(se);
    });
    /* drop old values first: a block may have moved to another day */
    var days = store().days;
    Object.keys(days).forEach(function (k) { if (k >= first) delete days[k].sl; });
    Object.keys(by).forEach(function (k) { day(k).sl = sleepDay(by[k]); });
  }

  /* ----- public ----- */
  async function connect() {
    var P = plugin();
    if (!P) return { ok: false, why: "Open this page in the Android app." };
    var a = await P.isAvailable();
    if (!a || !a.available) return { ok: false, why: (a && a.reason) || "Health Connect is not available." };
    var st = await P.requestAuthorization({ read: READ, requestHistoryAccess: true });
    return { ok: true, status: st };
  }

  async function sync(days) {
    var P = plugin();
    if (!P || busy) return { ok: false, why: busy ? "Already syncing." : "Open this page in the Android app." };
    busy = true;
    try {
      var h = store();
      var n = Math.max(1, Math.min(days || (h.last ? 7 : 30), 90));
      var to = new Date();
      var from = stamp(new Date(Date.now() - (n - 1) * 86400000), 0, 0);
      await guard("steps", function () { return readSteps(P, from, to); });
      await guard("distance", function () { return readDistance(P, from, to); });
      await guard("calories", function () { return readCal(P, "calories", "ac", from, to); });
      await guard("totalCalories", function () { return readTotalCal(P, from, to); });
      await guard("heartRate", function () { return readHr(P, from, to); });
      await guard("restingHeartRate", function () { return readRest(P, from, to); });
      await guard("oxygenSaturation", function () { return readSpo2(P, from, to); });
      await guard("heartRateVariability", function () { return readAvgOnly(P, "heartRateVariability", "hv", from, to); });
      await guard("respiratoryRate", function () { return readAvgOnly(P, "respiratoryRate", "rr", from, to); });
      await guard("weight", function () { return readWeight(P, from, to); });
      await guard("bloodPressure", function () { return readBp(P, from, to); });
      await guard("sleep", function () { return readSleep(P, from, to); });
      await guard("workouts", function () { return readWorkouts(P, from, to); });
      h.last = Date.now();
      /* keep the synced state small: newest KEEP_DAYS days only */
      Object.keys(h.days).sort().slice(0, -KEEP_DAYS).forEach(function (k) { delete h.days[k]; });
      if (after) after(getState());
      save();
      render();
      return { ok: true, errors: Object.keys(h.err).length };
    } catch (e) {
      return { ok: false, why: String((e && e.message) || e) };
    } finally {
      busy = false;
    }
  }

  /* Opens Health Connect's own settings so permissions can be fixed. */
  async function settings() {
    var P = plugin();
    if (P && P.openHealthConnectSettings) await P.openHealthConnectSettings();
  }

  return { native, connect, sync, settings, store, sessionStats, sleepSessions };
}
