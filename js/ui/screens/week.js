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
        t: "Nothing logged",
        s: "Nothing was logged this week.",
      }) +
      '<div class="add"><button class="btn alt" data-a="wview" data-i="reports">All reports</button></div>'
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
  h += ctx.secPil(r, pe, R, ws, td);
  h += ctx.box(
    "Patterns",
    pat.rows.length
      ? pat.rows.map(tone).join("")
      : '<div class="pad mut">Needs 5 or more days both with and without a habit. You have ' +
          pat.n +
          " check-in days.</div>",
    pat.rows.length ? "Across your last 90 days. Patterns, not proof." : "",
  );
  if (cmb.length) h += ctx.box("This week, combined", cmb.map(plain).join(""));
  if (trn.length)
    h +=
      "<h2>History</h2>" +
      ctx.sxg(
        "wk-trend",
        "Against your last 4 weeks",
        "",
        trn.map(plain).join(""),
        0,
      );
  if (rec.length)
    h += ctx.sxg("wk-rec", "Streaks and records", "", rec.map(plain).join(""), 0);
  h +=
    '<div class="add sx-foot"><button class="btn" data-a="rsave">' +
    (saved ? "Regenerate report" : "Save report now") +
    '</button><button class="btn alt" data-a="rdl">Download report</button><button class="btn alt" data-a="wview" data-i="reports">All reports</button></div>';
  return h;
}
