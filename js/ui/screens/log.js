export function vLog(ctx) {
  var k = ctx.sel,
    h = "",
    pr = ctx.secProg(k),
    list = ctx.secList(k),
    pe = ctx.pcT(k, "e"),
    pw = ctx.pcT(k, "w");
  var lft = list.filter(function (id) {
    return ctx.secLeft(pr, id);
  }).length;
  if (ctx.LAUTO) {
    ctx.LAUTO = false;
    ctx.LGT = ctx.lgFirstOpen(list, pr);
  }
  h += ctx.pcard({
    nav: ctx.dayNav(),
    k: k === ctx.iso(new Date()) ? "Today’s log" : ctx.arcDay(k),
    t: lft
      ? lft + (lft === 1 ? " section left" : " sections left")
      : "All sections done",
    s: "Wellbeing " + pw + "%",
    r: pe,
    rl: "Effort",
  });
  var gp = ctx.gapDays().filter(function (g) {
      return g[0] !== k;
    }),
    gh = "";
  if (gp.length === 1)
    gh =
      '<button class="lgap" data-a="day" data-i="' +
      gp[0][0] +
      '"><span>' +
      (gp[0][0] === ctx.iso(new Date(Date.now() - 864e5)) &&
      gp[0][1] === "Not logged"
        ? "Yesterday isn’t logged"
        : ctx.gday(gp[0][0]) + ": " + gp[0][1].toLowerCase()) +
      '</span><i aria-hidden="true">›</i></button>';
  else if (gp.length > 1) {
    gh =
      '<button class="lgap" data-a="gaps" aria-pressed="' +
      (ctx.GAPS ? "true" : "false") +
      '" aria-expanded="' +
      (ctx.GAPS ? "true" : "false") +
      '"><span>' +
      gp.length +
      ' days need filling</span><i aria-hidden="true">›</i></button>';
    if (ctx.GAPS)
      gh +=
        '<div class="box">' +
        gp
          .map(function (g) {
            return ctx.row(
              ctx.gday(g[0]),
              g[1],
              '<button class="btn alt" data-a="day" data-i="' +
                g[0] +
                '">Open</button>',
            );
          })
          .join("") +
        "</div>";
  }
  h +=
    '<div class="lsum"><div class="wk">' +
    ctx
      .weekDays(ctx.sel)
      .map(function (x) {
        var q = ctx.openDay(x) ? 0 : ctx.pc(x),
          n = ctx.DN[ctx.parse(x).getDay()];
        return (
          '<button data-a="day" data-i="' +
          x +
          '" aria-pressed="' +
          (x === ctx.sel ? "true" : "false") +
          '" aria-label="' +
          n +
          ", " +
          q +
          ' percent"><span>' +
          n +
          '</span><i style="height:' +
          Math.max(3, Math.round(q * 0.22)) +
          'px"></i></button>'
        );
      })
      .join("") +
    "</div>" +
    gh +
    "</div>";
  h += ctx.lgStrip(list, pr);
  ctx.LGRP.forEach(function (g) {
    var ids = g[1].filter(function (id) {
      return list.indexOf(id) >= 0;
    });
    if (!ids.length) {
      if (g[0] === "Start") h += ctx.workDoneBox();
      if (g[0] === "Body and mind") h += ctx.watchBox(k);
      return;
    }
    var h0 = h;
    h = "";
    ids.forEach(function (id) {
      var p = pr[id],
        q = p[1] ? Math.round((100 * p[0]) / p[1]) : 100,
        dn = q >= 100 && p[1] > 0,
        left = Math.max(1, Math.ceil(p[1] - p[0] - 0.001));
      h +=
        '<section class="lsx' +
        (dn ? " done" : "") +
        '" data-sec="' +
        id +
        '"><div class="lsh"><span class="ln"><b>' +
        ctx.SECN[id] +
        "</b><small>" +
        (!p[1] ? "" : dn ? "Done" : left + " left") +
        '</small></span></div><div class="lb">' +
        ctx.secBody(id, k).replace("<h2>" + ctx.SECN[id] + "</h2>", "") +
        "</div></section>";
    });
    if (g[0] === "Start") h += ctx.workDoneBox();
    if (g[0] === "Body and mind") h += ctx.watchBox(k);
    var nl = ids.filter(function (id) {
      return ctx.secLeft(pr, id);
    }).length;
    h =
      h0 +
      ctx.lgg(
        "lg-" + g[0].toLowerCase().replace(/\W+/g, "-"),
        g[0],
        nl ? nl + " left" : "Done",
        h,
      );
  });
  var isToday = k === ctx.iso(new Date()),
    fa = "";
  if (isToday)
    fa +=
      '<button class="lbtn' +
      (ctx.openDay(k) ? " pri" : "") +
      '" data-a="fin" aria-pressed="' +
      (ctx.openDay(k) ? "false" : "true") +
      '">' +
      (ctx.openDay(k) ? "Finish today" : "Reopen today") +
      "</button>";
  fa +=
    '<button class="lbtn" data-a="ledit" aria-pressed="' +
    (ctx.LEDIT ? "true" : "false") +
    '">' +
    (ctx.LEDIT ? "Done editing" : "Edit inputs") +
    "</button>";
  return h + '<div class="lact' + (isToday ? "" : " one") + '">' + fa + "</div>";
}
