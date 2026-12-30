export function vMoney(ctx) {
  var m = ctx.S.money, c = m.cur, ym = ctx.MM, s = ctx.mStats(ym),
    y = +ym.slice(0, 4), mo = +ym.slice(5, 7) - 1,
    dim = new Date(y, mo + 1, 0).getDate(),
    today = ctx.iso(new Date()),
    isNow = ym === today.slice(0, 7),
    dl = isNow ? dim - new Date().getDate() + 1 : dim;
  var f = function (n) { return ctx.mf(n) + " " + c; };
  var r2 = function (n) { return Math.round(n * 100) / 100; };
  var short = function (d) {
    return ctx.parse(d).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  };

  /* Budget: this month's income, else (current month only) the latest earlier one. */
  var bud = s.bud, from = "";
  if (bud === null && isNow) {
    var prevIn = m.log
      .filter(function (e) { return e.k === "in" && e.d.slice(0, 7) < ym; })
      .map(function (e) { return e.d.slice(0, 7); })
      .sort()
      .pop();
    if (prevIn) {
      bud = r2(ctx.mStats(prevIn).i - s.plan);
      from = ctx.parse(prevIn + "-01").toLocaleDateString("en-GB", { month: "short" });
    }
  }
  var left = bud === null ? null : r2(bud - s.o), big, sx = "", cls = "";
  if (bud === null) {
    big = ctx.mf(s.o) + " <small>" + ctx.esc(c) + " spent</small>";
    sx = "Log income to get a budget";
  } else if (left >= 0) {
    big = ctx.mf(left) + " <small>" + ctx.esc(c) + " left</small>";
    sx = isNow && left > 0 ? "about " + f(r2(left / dl)) + " a day for " + dl + " days" : "of " + f(bud) + " budget";
  } else {
    big = "−" + ctx.mf(-left) + " <small>" + ctx.esc(c) + " over</small>";
    cls = 1;
    sx = "Budget was " + f(bud);
  }
  if (from) sx += " · Based on " + from + " income";
  var h = ctx.pcard({
    nav: ctx.moNav(),
    t: big,
    s: ctx.esc(sx),
    r: bud > 0 ? Math.min(100, Math.round((s.o / bud) * 100)) : null,
    rl: "Spent",
    st: [[ctx.mf(s.i), "Income"], [ctx.mf(s.o), "Spent"], [ctx.mf(s.v), "Saved"]],
  });

  /* Real shortfall: only once income is logged, or the month is over. */
  if (s.free < 0 && (s.i > 0 || !isNow))
    h += '<div class="mny-gap"><span>Gap of ' + f(-s.free) +
      '</span><button class="btn alt" data-a="fillgap" data-i="' + -s.free + '">Log as Withdraw</button></div>';

  var py = ctx.iso(new Date(y, mo - 1, 1)).slice(0, 7),
    cut = isNow ? new Date().getDate() : 31,
    prev = 0;
  m.log.forEach(function (e) {
    if (e.k === "out" && e.d.slice(0, 7) === py && +e.d.slice(8) <= cut) prev += e.a;
  });
  if (prev > 0) {
    var df = r2(s.o - prev);
    h += '<p class="mny-cmp">' +
      (df === 0 ? "Same spending as last month" : f(Math.abs(df)) + (df > 0 ? " more" : " less") + " than last month") +
      (isNow ? " by this day" : "") + "</p>";
  }

  h += ctx.mAdd();
  h += ctx.mTop();

  var cats = Object.keys(s.cat).sort(function (a, b) { return s.cat[b] - s.cat[a]; });
  var flt = cats.indexOf(ctx.MF) < 0 ? "" : ctx.MF;
  if (cats.length)
    h += ctx.box("Where it went", cats.map(function (n) {
      var p = s.spent ? Math.round((s.cat[n] / s.spent) * 100) : 0;
      return '<button class="mny-cat" data-a="mfilter" data-i="' + ctx.esc(n) + '" aria-pressed="' + (flt === n) +
        '"><span>' + ctx.esc(n) + '</span><div class="bar"><i style="width:' + p + '%"></i></div><b>' +
        ctx.mf(s.cat[n]) + "</b></button>";
    }).join(""));

  var TL = { out: "Spent", in: "Income", sv: "To savings", wd: "From savings" },
    TS = { out: "", in: "+", sv: "↓ ", wd: "↑ " };
  var rec = m.log
    .map(function (e, i) { return { e: e, i: i }; })
    .filter(function (o) {
      return o.e.d.slice(0, 7) === ym && (!flt || (o.e.k === "out" && (o.e.c || "Other") === flt));
    })
    .sort(function (a, b) { return a.e.d < b.e.d ? 1 : a.e.d > b.e.d ? -1 : b.i - a.i; });

  /* Weeks start on Saturday and are clipped to the shown month. */
  var weeks = [];
  rec.forEach(function (o) {
    var d = ctx.parse(o.e.d), a = new Date(d);
    a.setDate(d.getDate() - ((d.getDay() + 1) % 7));
    var k = ctx.iso(a), w = weeks[weeks.length - 1];
    if (!w || w.k !== k) {
      var z = new Date(a);
      z.setDate(a.getDate() + 6);
      var lo = k < ym + "-01" ? ym + "-01" : k,
        hi = ctx.iso(z) > ctx.iso(new Date(y, mo, dim)) ? ctx.iso(new Date(y, mo, dim)) : ctx.iso(z);
      weeks.push((w = { k: k, lo: lo, hi: hi, list: [], sum: 0, days: {} }));
    }
    w.list.push(o);
    if (o.e.k === "out") {
      w.sum += o.e.a;
      w.days[o.e.d] = (w.days[o.e.d] || 0) + o.e.a;
    }
  });

  var list = "";
  weeks.forEach(function (w, n) {
    var open = flt ? true : ctx.MW[w.k] === undefined ? n === 0 : ctx.MW[w.k];
    list += '<button class="mny-wk" data-a="mwk" data-i="' + w.k + '" aria-expanded="' + open + '"><span>' +
      short(w.lo) + " to " + short(w.hi) + "</span><b>" + ctx.mf(w.sum) + "</b></button>";
    if (!open) return;
    var day = "";
    list += '<div class="mny-open">';
    w.list.forEach(function (o) {
      var e = o.e;
      if (e.d !== day) {
        if (day) list += "</div></div>";
        day = e.d;
        var dd = ctx.parse(e.d);
        list += '<div class="mny-d"><div class="mny-dt"><b>' + dd.getDate() + "</b><span>" +
          dd.toLocaleDateString("en-GB", { weekday: "short" }) + '</span></div><div class="mny-di">';
      }
      if (ctx.ME === e) {
        list += editor(ctx, e, ym, dim);
        return;
      }
      var cat = e.k === "out" ? e.c || "Other" : TL[e.k];
      list += '<button class="mny-r ' + e.k + '" data-a="medit" data-i="' + o.i + '"><span>' +
        (e.n ? "<span data-noi18n>" + ctx.esc(e.n) + "</span><small>" + ctx.esc(cat) + "</small>" : "<span>" + ctx.esc(cat) + "</span>") +
        "</span><b>" + TS[e.k] + ctx.mf(e.a) + "</b></button>";
    });
    list += "</div></div></div>";
  });
  if (!rec.length) list = '<p class="note">Nothing here for this month yet.</p>';
  h += "<h2>Entries</h2>" +
    (flt ? '<button class="mny-clear" data-a="mfilter" data-i="' + ctx.esc(flt) + '"><span>' + ctx.esc(flt) + "</span> ✕</button>" : "") +
    '<div class="mny-list">' + list + "</div>";

  var bal = ctx.mBal(),
    num = function (id, label, v) {
      return '<input type="number" id="' + id + '" class="num" inputmode="decimal" min="0" value="' + v + '" aria-label="' + label + '">';
    };
  h += ctx.sbox(
    "Settings",
    ctx.row("Currency", "", '<input type="text" id="mcur" class="num" value="' + ctx.esc(c) + '" maxlength="5" aria-label="Currency">') +
      ctx.row("Save target", "Set aside from this month's income", num("mtar", "Save target", s.plan || "")) +
      ctx.row("Savings goal", "Total you are aiming for", num("mgoal", "Savings goal", m.goal || "")) +
      ctx.row(bal === null ? "Savings now" : "Savings balance", "Changing it restarts the count from now", num("mbal", "Savings balance", bal === null ? "" : bal)) +
      '<div class="add"><button class="btn" data-a="setm">Save</button><button class="btn alt" data-a="setbal">Update balance</button><button class="btn alt" data-a="csv">Export CSV</button></div>',
  );
  return h;
}

function editor(ctx, e, ym, dim) {
  return '<div class="mny-ed"><div class="mny-row"><input type="number" class="num" id="eamt" inputmode="decimal" min="0" step="any" value="' +
    e.a + '" aria-label="Amount"><input type="text" id="enote" maxlength="40" placeholder="Note (optional)" value="' + ctx.esc(e.n || "") +
    '" aria-label="Note"></div><div class="mny-row"><input type="date" id="edate" value="' + e.d + '" min="' + ym + '-01" max="' +
    (ym === ctx.iso(new Date()).slice(0, 7) ? ctx.iso(new Date()) : ym + "-" + dim) + '" aria-label="Date">' +
    (e.k === "out"
      ? '<select id="ecat" aria-label="Category">' + ctx.CATS.map(function (x) {
          return '<option value="' + x + '"' + (x === e.c ? " selected" : "") + ">" + x + "</option>";
        }).join("") + "</select>"
      : "") +
    '</div><div class="mny-act"><button class="btn" data-a="msave">Save</button><button class="btn alt" data-a="mcancel">Cancel</button><button class="btn alt" data-a="delm" data-i="' +
    ctx.S.money.log.indexOf(e) + '">Delete</button></div></div>';
}
