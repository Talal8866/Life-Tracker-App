
function learnCard(ctx, ws, td, cur) {
  var plan = ctx.currentPlan();
  if (!plan) return "";
  var weeks = ctx.planWeeks(),
    L = ctx.S.learn,
    w = Math.max(0, Math.min(Math.max(0, weeks.length - 1), L.w || 0)),
    entry = weeks[w],
    current = entry && entry.week,
    days = ctx.weekDays(ws),
    study = days.filter(function (k) { return !ctx.isRest(k); }),
    mins = 0,
    active = 0;
  days.forEach(function (k) {
    var m = 0;
    ((ctx.S.days[k] && ctx.S.days[k].fs) || []).forEach(function (x) {
      if (x.lp === plan.id || (!x.lp && plan.id === "advanced-frontend")) m += x.m || 0;
    });
    mins += m;
    if (m) active++;
  });
  var perDay = +plan.dailyMinutes || 30,
    goal = perDay * study.length,
    left = study.filter(function (k) { return k >= td; }).length,
    pct = goal ? Math.min(100, Math.round((100 * mins) / goal)) : 0,
    due = ctx.dueQs().length,
    names = ["Learn", "Practice", "Make"],
    steps = current ? current.done : [0, 0, 0],
    next = steps.indexOf(0),
    pace = "";
  if (cur && mins < goal)
    pace = left
      ? "Needs " + ctx.dshort(Math.ceil((goal - mins) / left)) + " a day for " + left + " more " + (left === 1 ? "day" : "days")
      : "Week ended below target";
  else if (mins >= goal && goal) pace = "Target reached";
  var chips = steps.map(function (d, i) {
    return '<li class="wl-s' + (d ? " on" : i === next ? " nx" : "") + '">' + names[i] + "</li>";
  }).join("");
  var cta = "";
  if (cur && current)
    cta = next < 0
      ? (w < weeks.length - 1 ? '<button class="btn" data-a="lmv" data-i="1">Start week ' + (w + 2) + "</button>" : "")
      : '<button class="btn" data-a="pg" data-i="learn"><b>' + names[next] + "</b> " + ctx.esc((current[["learn", "practice", "ship"][next]] || "").slice(0, 80)) + "</button>";
  return (
    '<section class="wl" aria-label="Learning"><div class="wl-h"><div><span class="wl-k">' + ctx.esc(plan.title) + "</span>" +
    (current ? '<b class="wl-t">Week ' + (w + 1) + " · " + ctx.esc(current.title) + "</b>" : "") + "</div>" +
    '<div class="wl-m"><b>' + ctx.dshort(mins) + "</b><span>of " + ctx.dshort(goal) + "</span></div></div>" +
    '<div class="pl-bar"><i style="width:' + pct + '%"></i></div>' +
    '<p class="wl-p">' + active + " of " + study.length + " study days" + (pace ? " · " + pace : "") + (due ? " · " + due + " recall due" : "") + "</p>" +
    (current && cur ? '<ul class="wl-ss">' + chips + "</ul>" : "") + cta + "</section>"
  );
}

function cnt(n, w) {
  return n + " " + w + (n === 1 ? "" : "s");
}

export function vWeek(ctx) {
  if (ctx.WVIEW === "reports") return ctx.vReports();
  var td = ctx.iso(new Date()),
    cw = ctx.weekDays(td)[0],
    ws = ctx.weekDays(ctx.WS)[0],
    pd = ctx.parse(ws);
  pd.setDate(pd.getDate() - 7);
  var pw = ctx.iso(pd),
    saved = ctx.S.reports[ws],
    r = ws < cw && saved ? saved : ctx.buildReport(ws),
    pv = ctx.S.reports[pw] || ctx.buildReport(pw),
    h = "",
    chip =
      ws === cw
        ? "In progress"
        : saved
          ? "Report saved"
          : r.has
            ? "Not saved yet"
            : "No data";

  if (!r.has)
    return (
      h +
      ctx.pcard({
        nav: ctx.wkNav(ws, cw, chip, saved && ws < cw),
        k: "This week",
        t: ws === cw ? "Nothing logged yet" : "No days logged",
        s: ws === cw ? "Log a day and your week builds here." : "Nothing was logged this week.",
      }) +
      '<div class="add">' +
      (ws === cw ? '<button class="btn" data-a="tab" data-i="log">Open today’s log</button>' : "") +
      '<button class="btn alt" data-a="wview" data-i="reports">All reports</button></div>'
    );
  var pe = pv.has ? pv : null,
    R = r.rec || ctx.weekRec(ws),
    cur = ws === cw,
    wbx =
      r.wel !== null
        ? '<div class="pc-wb"><div><span>Wellbeing</span><span><b>' +
          r.wel +
          "%</b>" +
          (pe && pe.wel != null && Math.round(r.wel - pe.wel) !== 0
            ? "<em>" +
              (r.wel > pe.wel ? "+" : "−") +
              Math.abs(Math.round(r.wel - pe.wel)) +
              " vs last week</em>"
            : "") +
          '</span></div><i><u style="width:' +
          r.wel +
          '%"></u></i></div>'
        : "";
  h += ctx
    .pcard({
      nav: ctx.wkNav(ws, cw, chip, saved && ws < cw),
      k: "This week · " + chip,
      t: ctx.esc(r.head),
      s: cur
        ? "Day " +
          r.days.filter(function (x) {
            return !x.fut;
          }).length +
          " of 7 · " +
          r.days.filter(function (x) {
            return x.fut;
          }).length +
          " left"
        : "",
      r: r.n ? r.eff : null,
      rl: "Effort",
    })
    .replace(/<\/section>$/, wbx + "</section>");
  var bd = r.best
      ? ctx
          .parse(r.best)
          .toLocaleDateString("en-GB", {
            weekday: "long",
            day: "numeric",
            month: "short",
          })
      : "",
    hd = r.hard
      ? ctx
          .parse(r.hard)
          .toLocaleDateString("en-GB", {
            weekday: "long",
            day: "numeric",
            month: "short",
          })
      : "",
    dg = "";
  if (r.hard) {
    var ws2 = ctx
      .items(r.hard)
      .filter(function (x) {
        return !x.bonus && x.v < 0.6;
      })
      .sort(function (p, q) {
        return p.v - q.v;
      })
      .slice(0, 3)
      .map(function (x) {
        return ctx.idName(x.id);
      });
    if (ws2.length)
      dg =
        '<p class="wk-drag"><b>' +
        ctx.parse(r.hard).toLocaleDateString("en-GB", { weekday: "long" }) +
        " dragged by:</b> " +
        ws2.join(", ") +
        "</p>";
  }
  h += ctx.box(
    "Week",
    '<div class="cols">' +
      r.days
        .map(function (x) {
          return (
            '<button class="col' +
            (x.fut ? " fut" : x.k === td ? " cur" : "") +
            (x.mn ? " mn" : "") +
            '" data-a="opday" data-i="' +
            x.k +
            '"' +
            (x.fut ? " disabled" : "") +
            ' aria-label="Open ' +
            x.k +
            '"><small>' +
            (x.fut || !x.has ? "" : x.opn ? "open" : x.mn ? "min" : x.sc) +
            '</small><i style="height:' +
            (x.fut || x.opn || !x.has
              ? 4
              : Math.max(4, Math.round(x.sc * 0.8))) +
            "px;" +
            (x.sc >= 80 ? "background:var(--ok)" : "") +
            '"></i><span>' +
            ctx.DN[ctx.parse(x.k).getDay()] +
            "</span></button>"
          );
        })
        .join("") +
      "</div>" +
      (bd
        ? '<p class="sx-v">Best day: ' +
          bd +
          (hd ? ". Hardest: " + hd : "") +
          ".</p>"
        : "") +
      dg,
    r.solid + " of " + r.n + " solid days",
  );
  var ins = ctx.weekIntel,
    pat = ins.patterns(4),
    cmb = ins.combined(ws),
    trn = ins.trends(ws, r),
    rec = ins.records(),
    plain = function (x) {
      return ctx.row(x.l, x.s, x.r);
    },
    tone = function (x) {
      return ctx.row(
        x.l,
        x.s,
        '<b class="wk-d ' + (x.good ? "up" : "dn") + '">' + x.r + "</b>",
      );
    };
  h += learnCard(ctx, ws, td, cur);
  h += ctx.secPil(r, pe, R, ws, td);
  var sub = function (t, note, rows) {
      return '<h3 class="in-h">' + t + "</h3>" + (note ? '<p class="note">' + note + "</p>" : "") + rows;
    },
    inner = "";
  inner += sub(
    "Patterns",
    pat.rows.length ? "Across your last 90 days. Patterns, not proof." : "",
    pat.rows.length
      ? pat.rows.map(tone).join("")
      : '<div class="pad mut">Needs 5 or more days both with and without a habit. You have ' + pat.n + " check-in days.</div>",
  );
  if (cmb.length) inner += sub("This week, combined", "", cmb.map(plain).join(""));
  if (trn.length) inner += sub("Against your last 4 weeks", "", trn.map(plain).join(""));
  if (rec.length) inner += sub("Streaks and records", "", rec.map(plain).join(""));
  h += ctx.sxg("wk-insights", "Insights", pat.rows.length ? cnt(pat.rows.length, "pattern") : "", inner, 0);
  h +=
    '<div class="add sx-foot"><button class="btn" data-a="rsave">' +
    (saved ? "Regenerate report" : "Save report now") +
    '</button><button class="btn alt" data-a="rdl">Download report</button><button class="btn alt" data-a="wview" data-i="reports">All reports</button></div>';
  return h;
}
