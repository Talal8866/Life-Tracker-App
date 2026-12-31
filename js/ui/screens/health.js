/** The collapsed Watch row in Log > Body and mind. Edits are kept in day.hw, which sync never touches. */
var F = [
  ["st", "Steps"], ["di", "Distance, km"], ["ac", "Active calories"], ["rh", "Resting heart rate"], ["hv", "HRV, ms"],
  ["o2", "Oxygen %"], ["bp", "Blood pressure"], ["wt", "Weight, kg"], ["rr", "Breathing / min"],
];

function dur(m) {
  m = Math.round(m || 0);
  return Math.floor(m / 60) + "h " + ("0" + (m % 60)).slice(-2) + "m";
}
function watch(x, f) {
  var v = x && x[f];
  if (v == null) return "";
  if (f === "di") return +(v / 1000).toFixed(2);
  if (f === "o2") return v.a;
  if (f === "bp") return v.s + "/" + v.d;
  return v;
}
function wname(t) {
  return String(t || "Workout").replace(/([A-Z])/g, " $1").replace(/^./, function (c) { return c.toUpperCase(); });
}

export function createHealthUi(health) {
  /* watch values live inside the Log sections: "sleep" note, "steps" row, "measure" box */
  function box(c, part) {
    var x = c.days[c.k] || {}, hw = (c.day && c.day.hw) || {}, s = x.sl, h = "";
    function val(f) { return hw[f] != null ? hw[f] : watch(x, f); }
    function line(l, v) { h += '<p class="hw-i"><span>' + l + '</span> <b dir="ltr">' + v + "</b></p>"; }
    /* previous 7 days, so a lone number means something */
    function avg(f) {
      var L = Object.keys(c.days).filter(function (k) { return k < c.k && c.days[k][f] > 0; }).sort().slice(-7);
      if (L.length < 3) return "";
      return "<span>7-day average</span> <span dir=\"ltr\">" + Math.round(L.reduce(function (t, k) { return t + c.days[k][f]; }, 0) / L.length) + "</span>";
    }
    function field(p) {
      var f = p[0], a = f === "rh" || f === "hv" ? avg(f) : "";
      h += '<label class="hw-r"><span>' + p[1] + (a ? "<small>" + a + "</small>" : "") + "</span><input " +
        (f === "bp" ? 'type="text" placeholder="\u2014"' : 'type="number" min="0" step="any" inputmode="decimal" placeholder="\u2014"') +
        ' class="num" dir="ltr" data-c="hw" data-k="' + f + '" value="' + c.esc(String(val(f))) + '"></label>';
    }
    if (part === "sleep") {
      if (s) {
        line("In bed", dur(s.sp));
        if (s.g) { line("Deep", dur(s.de)); line("REM", dur(s.re)); }
        line("Awake", dur(s.aw));
      }
      return h;
    }
    if (part === "steps") {
      h = '<div class="hw">'; field(F[0]); h += "</div>";
      return h;
    }
    h = '<div class="box hw msr"><h2>Measurements</h2>';
    ["wt", "bp", "rh", "hv", "o2", "rr", "di", "ac"].forEach(function (id) {
      field(F.filter(function (p) { return p[0] === id; })[0]);
    });
    if (x.hr) line("Heart range", x.hr.lo + "\u2013" + x.hr.hi);
    (x.ex || []).forEach(function (w) {
      line(c.esc(wname(w.t)), w.at + " \u00B7 " + w.m + " min" +
        (w.di ? " \u00B7 " + (w.di / 1000).toFixed(2) + " km" : "") + (w.k ? " \u00B7 " + w.k + " kcal" : ""));
    });
    var st = health.store(), errs = Object.keys(st.err);
    if (health.native() || st.last)
      h += '<div class="hw-s">' +
        (health.native() ? '<button class="btn alt" data-a="hlsync">Sync now</button><button class="btn alt" data-a="hlperm">Permissions</button>' : "") +
        (st.last ? "<small>Synced " + new Date(st.last).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) + "</small>" : "") + "</div>";
    if (errs.length) h += '<p class="hw-i" data-noi18n>No data: ' + c.esc(errs.join(", ")) + "</p>";
    return h + "</div>";
  }

  return { box: box };
}
