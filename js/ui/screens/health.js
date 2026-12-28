/** Health page. Reads state.health (filled by services/health-connect.js). */
var WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
var WORK = {
  walking: "Walking", running: "Running", cycling: "Cycling", hiking: "Hiking", swimming: "Swimming",
  strengthTraining: "Strength", traditionalStrengthTraining: "Strength", weightlifting: "Weights",
  yoga: "Yoga", soccer: "Football", highIntensityIntervalTraining: "HIIT", other: "Workout",
  stretching: "Stretching", pilates: "Pilates", runningTreadmill: "Treadmill", bikingStationary: "Bike",
};

function dur(m) {
  m = Math.round(m || 0);
  return Math.floor(m / 60) + "h " + ("0" + (m % 60)).slice(-2) + "m";
}
function num(n) { return Math.round(n).toLocaleString("en-US"); }
function km(m) { return (m / 1000).toFixed(m >= 10000 ? 1 : 2); }
function wname(t) {
  return WORK[t] || String(t || "Workout").replace(/([A-Z])/g, " $1").replace(/^./, function (c) { return c.toUpperCase(); });
}

export function createHealthUi(health) {
  var pickKey = "";

  function days() { return health.store().days; }
  function keysDesc() { return Object.keys(days()).sort().reverse(); }
  function selected() {
    var ks = keysDesc();
    if (pickKey && days()[pickKey]) return pickKey;
    /* afternoon sleep is filed under tomorrow: still open on today */
    var n = new Date(), today = n.getFullYear() + "-" + ("0" + (n.getMonth() + 1)).slice(-2) + "-" + ("0" + n.getDate()).slice(-2);
    return ks.filter(function (k) { return k <= today; })[0] || ks[0] || "";
  }
  function pick(k) { pickKey = k; }

  function row(label, value, sub) {
    return '<div class="hl-r"><span>' + label + '</span><b dir="ltr">' + value + "</b>" +
      (sub ? "<small>" + sub + "</small>" : "") + "</div>";
  }
  function box(title, body) {
    return body ? '<section class="card hl-c"><h3>' + title + "</h3>" + body + "</section>" : "";
  }

  function sleepBody(d) {
    var s = d.sl;
    if (!s) return "";
    var h = '<div class="hl-big">' + dur(s.m) + "</div>" +
      '<div class="hl-sub"><span>' + s.bed + "</span><span>\u2192</span><span>" + s.wk + "</span></div>" +
      row("Quality", s.q + " / 100", "Our estimate") +
      row("Efficiency", s.ef + "%");
    if (s.g) {
      h += row("Deep", dur(s.de)) + row("REM", dur(s.re)) + row("Light", dur(s.li));
    }
    h += row("Awake", dur(s.aw));
    return h;
  }
  function activityBody(d) {
    var h = "";
    if (d.st != null) h += '<div class="hl-big">' + num(d.st) + "</div>" + '<div class="hl-sub"><span>Steps</span></div>';
    if (d.di) h += row("Distance", km(d.di) + " km");
    if (d.ac) h += row("Active calories", num(d.ac) + " kcal");
    if (d.tc) h += row("Total calories", num(d.tc) + " kcal");
    return h;
  }
  function heartBody(d) {
    var h = "";
    if (d.hr) h += row("Average", d.hr.a + " bpm") + row("Range", d.hr.lo + "\u2013" + d.hr.hi + " bpm");
    if (d.rh) h += row("Resting", d.rh + " bpm");
    if (d.hv) h += row("HRV", Math.round(d.hv) + " ms");
    return h;
  }
  function bodyBody(d) {
    var h = "";
    if (d.o2) h += row("Oxygen", d.o2.a + "%", "<span>Low</span> <span dir=\"ltr\">" + d.o2.lo + "%</span>");
    if (d.bp) h += row("Blood pressure", d.bp.s + "/" + d.bp.d, d.bp.n > 1 ? '<span dir="ltr">' + d.bp.n + "</span> <span>readings</span>" : "");
    if (d.wt) h += row("Weight", d.wt.toFixed(1) + " kg");
    if (d.rr) h += row("Breathing", Math.round(d.rr) + " /min");
    return h;
  }
  function workoutBody(d) {
    return (d.ex || []).map(function (w) {
      return row(wname(w.t), w.m + " min", '<span dir="ltr">' + w.at + (w.k ? " \u00B7 " + w.k + " kcal" : "") + "</span>");
    }).join("");
  }

  function strip(sel) {
    var ks = keysDesc().slice(0, 7).reverse();
    if (!ks.length) return "";
    return '<div class="hl-days" role="group">' + ks.map(function (k) {
      var dt = new Date(k + "T12:00:00");
      return '<button class="hl-d' + (k === sel ? " on" : "") + '" data-a="hlday" data-i="' + k + '">' +
        "<span>" + WD[dt.getDay()] + "</span><b>" + dt.getDate() + "</b></button>";
    }).join("") + "</div>";
  }

  function trend() {
    var ks = keysDesc().slice(0, 7);
    if (ks.length < 2) return "";
    var h = '<div class="hl-t hl-th"><span>Day</span><span>Sleep</span><span>Steps</span><span>Rest HR</span></div>';
    ks.forEach(function (k) {
      var d = days()[k], dt = new Date(k + "T12:00:00");
      h += '<div class="hl-t"><span><span>' + WD[dt.getDay()] + "</span> " + dt.getDate() + "</span><span>" +
        (d.sl ? dur(d.sl.m) : "\u2014") + "</span><span>" + (d.st != null ? num(d.st) : "\u2014") +
        "</span><span>" + (d.rh || "\u2014") + "</span></div>";
    });
    return box("Last 7 days", h);
  }

  function syncBar(ctx) {
    var h = health.store(), parts = [];
    if (health.native()) {
      parts.push('<button class="btn" data-a="hlsync">Sync now</button>');
      parts.push('<button class="btn alt" data-a="hlperm">Permissions</button>');
    }
    var errs = Object.keys(h.err);
    var info = h.last ? "Synced " + new Date(h.last).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "";
    return '<div class="hl-bar">' + parts.join("") + (info ? "<small>" + info + "</small>" : "") + "</div>" +
      (errs.length ? '<p class="note" data-noi18n>No data: ' + ctx.esc(errs.join(", ")) + "</p>" : "");
  }

  function view(ctx) {
    var sel = selected(), d = sel ? days()[sel] : null;
    var h = syncBar(ctx);
    if (!d) {
      return h + '<p class="note">' + (health.native() ? "Tap Sync now to load your data." : "Open the Android app to sync.") + "</p>";
    }
    return h + strip(sel) +
      box("Sleep", sleepBody(d)) + box("Activity", activityBody(d)) + box("Heart", heartBody(d)) +
      box("Body", bodyBody(d)) + box("Workouts", workoutBody(d)) + trend();
  }

  /* top card for the page */
  function card(ctx) {
    var sel = selected(), d = sel ? days()[sel] : null, st = [];
    if (d) {
      if (d.sl) st.push([dur(d.sl.m), "sleep"]);
      if (d.st != null) st.push([num(d.st), "steps"]);
      if (d.rh) st.push([d.rh, "resting"]);
    }
    return ctx.pcard({
      k: "Health",
      t: d ? (sel === ctx.iso(new Date()) ? "Today" : new Date(sel + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" })) : "No data yet",
      st: st.length ? st : null,
    });
  }

  /* one line for the More menu */
  function stat() {
    var ks = keysDesc(), d = ks.length ? days()[ks[0]] : null;
    if (!d) return "Sleep, steps, heart";
    var p = [];
    if (d.sl) p.push(dur(d.sl.m));
    if (d.st != null) p.push(num(d.st) + " steps");
    return p.join(" \u00B7 ") || "Sleep, steps, heart";
  }

  return { view: view, card: card, stat: stat, pick: pick };
}
