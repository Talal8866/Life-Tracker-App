/**
 * Copies watch data into the normal Log inputs. A typed value always wins:
 * d.hk remembers what was auto-filled, so only empty or untouched fields change.
 */
var HOME = /strength|weightlifting|highIntensity|yoga|pilates/i;

function put(d, f, v) {
  if (!v) return;
  var hk = d.hk || {};
  if (f in hk ? d[f] !== hk[f] : d[f]) return;
  d.hk = hk;
  d[f] = hk[f] = v;
}

export function fillFromWatch(S, day, today) {
  var h = S.health;
  if (!h || !h.days) return;
  h.from = h.from || today; /* no backfill: past scores stay as they were */
  Object.keys(h.days).forEach(function (k) {
    if (k < h.from || k > today) return;
    var x = h.days[k], s = x.sl,
      ex = (x.ex || []).filter(function (w) { return HOME.test(w.t); });
    if (!s && !ex.length) return;
    var d = day(k);
    if (s) {
      put(d, "sleep", Math.round(s.m / 6) / 10);
      if (s.sp >= 180) { /* a nap is not a bedtime */
        put(d, "bed", s.bed);
        put(d, "wake", s.wk);
      }
    }
    if (ex.length) {
      var mine = d.sp && !(d.hk && "sp" in d.hk);
      put(d, "sp", 1);
      if (!mine && d.sp) put(d, "spm", ex.reduce(function (t, w) { return t + w.m; }, 0));
    }
  });
}
