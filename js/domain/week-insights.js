/**
 * Week-page intelligence: patterns that merge two or more logs, combined
 * weekly numbers, trends against recent weeks, streaks and records, and the
 * Work pillar. Pure functions over tracker state; no DOM, no storage.
 */
export function createWeekInsights(env) {
  var WDAYS = [
    "Sunday",
    "Monday",
    "Tuesday",
    "Wednesday",
    "Thursday",
    "Friday",
    "Saturday",
  ];
  var HIST = 90;

  function st() {
    return env.getState();
  }
  function today() {
    return env.iso(new Date());
  }
  function addDays(k, n) {
    var d = env.parse(k);
    d.setDate(d.getDate() + n);
    return env.iso(d);
  }
  function mean(a) {
    return a.length
      ? a.reduce(function (p, q) {
          return p + q;
        }, 0) / a.length
      : null;
  }
  function vari(a, m) {
    return a.length > 1
      ? a.reduce(function (p, q) {
          return p + (q - m) * (q - m);
        }, 0) /
          (a.length - 1)
      : 0;
  }
  function r1(x) {
    return Math.round(x * 10) / 10;
  }
  function sgn(x, s) {
    return (x > 0 ? "+" : x < 0 ? "−" : "") + s;
  }
  function closedDays() {
    var td = today();
    return Object.keys(st().days)
      .filter(function (k) {
        return k <= td && !env.openDay(k);
      })
      .sort();
  }
  function hist() {
    return closedDays().slice(-HIST);
  }

  /* ---------- outcomes: what we measure ---------- */
  var OUT = {
    wb: {
      src: "wb",
      l: "Wellbeing",
      min: 0.06,
      good: 1,
      f: function (d) {
        return env.wb(d);
      },
      fv: function (x) {
        return Math.round(x * 100) + "%";
      },
      fd: function (x) {
        return sgn(x, Math.round(Math.abs(x) * 100) + " pts");
      },
    },
    mood: {
      src: "mood",
      l: "Mood",
      min: 0.4,
      good: 1,
      f: function (d) {
        return d.mood > 0 ? d.mood : null;
      },
      fv: function (x) {
        return r1(x) + " of 5";
      },
      fd: function (x) {
        return sgn(x, r1(Math.abs(x)));
      },
    },
    calm: {
      src: "calm",
      l: "Calm",
      min: 0.4,
      good: 1,
      f: function (d) {
        return d.nv > 0 ? 6 - d.nv : null;
      },
      fv: function (x) {
        return r1(x) + " of 5";
      },
      fd: function (x) {
        return sgn(x, r1(Math.abs(x)));
      },
    },
    pain: {
      src: "pain",
      l: "Low pain",
      min: 0.4,
      good: 1,
      f: function (d) {
        return d.pain > 0 ? 6 - d.pain : null;
      },
      fv: function (x) {
        return r1(x) + " of 5";
      },
      fd: function (x) {
        return sgn(x, r1(Math.abs(x)));
      },
    },
    focus: {
      src: "focus",
      l: "Focus",
      min: 10,
      good: 1,
      f: function (d) {
        return env.fsum(d);
      },
      fv: function (x) {
        return env.dshort(x);
      },
      fd: function (x) {
        return sgn(x, Math.round(Math.abs(x)) + " min");
      },
    },
    phone: {
      src: "phone",
      l: "Phone time",
      min: 20,
      good: -1,
      f: function (d) {
        return d.phone > 0 && d.phone <= 1440 ? d.phone : null;
      },
      fv: function (x) {
        return Math.round(x) + " min";
      },
      fd: function (x) {
        return sgn(x, Math.round(Math.abs(x)) + " min");
      },
    },
    sleep: {
      src: "sleep",
      l: "Sleep",
      min: 0.4,
      good: 1,
      f: function (d) {
        return d.sleep > 0 ? d.sleep : null;
      },
      fv: function (x) {
        return r1(x) + "h";
      },
      fd: function (x) {
        return sgn(x, r1(Math.abs(x)) + "h");
      },
    },
    prayers: {
      src: "prayers",
      l: "Prayers",
      min: 0.5,
      good: 1,
      f: function (d) {
        return (d.p || []).reduce(function (a, b) {
          return a + (b ? 1 : 0);
        }, 0);
      },
      fv: function (x) {
        return r1(x) + " of 5";
      },
      fd: function (x) {
        return sgn(x, r1(Math.abs(x)));
      },
    },
  };
  var OUT_HIDE = {
    mood: "mood",
    calm: "calm",
    pain: "pain",
    phone: "phone",
    sleep: "sleep",
  };

  /* ---------- conditions: what you did ---------- */
  function C(id, src, hide, v, vs, f) {
    return { id: id, src: src, hide: hide, v: v, vs: vs, f: f };
  }
  function conditions() {
    var S0 = st().set,
      o = {};
    o.sleepOk = C(
      "sleepOk",
      "sleep",
      "sleep",
      "days with sleep at target",
      "other days",
      function (d) {
        return d.sleep > 0 ? d.sleep >= S0.sleep : null;
      },
    );
    o.wakeOk = C(
      "wakeOk",
      "wake",
      "",
      "days you woke on time",
      "late wake days",
      function (d, k) {
        return d.wake ? env.mins(d.wake) <= env.target(k) : null;
      },
    );
    o.workout = C(
      "workout",
      "sp",
      "sp",
      "workout days",
      "days without one",
      function (d) {
        return d.sp ? true : false;
      },
    );
    o.breath = C(
      "breath",
      "br",
      "br",
      "days with breathing",
      "days without",
      function (d) {
        return d.br >= 1;
      },
    );
    o.water = C(
      "water",
      "water",
      "water",
      "days at the water goal",
      "other days",
      function (d) {
        return d.water > 0 ? d.water >= S0.water : null;
      },
    );
    o.prayers = C(
      "prayers",
      "prayers",
      "",
      "days with all 5 prayers",
      "other days",
      function (d) {
        return (d.p || []).every(function (x) {
          return x;
        });
      },
    );
    o.quran = C(
      "quran",
      "q",
      "q",
      "days with Quran",
      "days without",
      function (d) {
        return d.q > 0 || d.qp > 0;
      },
    );
    o.journal = C(
      "journal",
      "jn",
      "jn",
      "journaling days",
      "days without",
      function (d) {
        return !!(d.jp || (d.jn || "").trim());
      },
    );
    o.phoneOk = C(
      "phoneOk",
      "phone",
      "phone",
      "days under the phone limit",
      "days over it",
      function (d) {
        return d.phone > 0 && d.phone <= 1440 ? d.phone <= S0.phone : null;
      },
    );
    o.focusOk = C(
      "focusOk",
      "focus",
      "",
      "days at the focus goal",
      "other days",
      function (d, k) {
        return env.isRest(k) ? null : env.fsum(d) >= env.fgoal(k);
      },
    );
    o.physio = C(
      "physio",
      "ex",
      "ex",
      "days with physical exercises",
      "days without",
      function (d) {
        return d.ex ? true : false;
      },
    );
    o.office = C(
      "office",
      "work",
      "",
      "office days",
      "home days",
      function (d, k) {
        var w = env.wkR(k);
        return env.wkOn(k) && w.i ? w.m !== "h" : null;
      },
    );
    o.workday = C(
      "workday",
      "work",
      "",
      "work days",
      "days off",
      function (d, k) {
        if (k < st().set.job.from) return null;
        return env.wkOn(k) ? true : env.jobDay(k) || env.isRest(k) ? null : false;
      },
    );
    return o;
  }

  /* Curated pairs [condition, outcome, lag]. Each has a plausible mechanism;
     testing every combination would manufacture false patterns. */
  var PAIRS = [
    ["sleepOk", "focus", 0],
    ["sleepOk", "wb", 0],
    ["sleepOk", "phone", 0],
    ["sleepOk", "mood", 0],
    ["wakeOk", "focus", 0],
    ["wakeOk", "prayers", 0],
    ["wakeOk", "wb", 0],
    ["workout", "wb", 0],
    ["workout", "sleep", 1],
    ["workout", "pain", 1],
    ["breath", "calm", 0],
    ["breath", "wb", 0],
    ["water", "pain", 0],
    ["water", "focus", 0],
    ["prayers", "wb", 0],
    ["prayers", "focus", 0],
    ["quran", "calm", 0],
    ["quran", "wb", 0],
    ["journal", "sleep", 1],
    ["journal", "calm", 1],
    ["phoneOk", "focus", 0],
    ["phoneOk", "sleep", 1],
    ["phoneOk", "wb", 0],
    ["focusOk", "wb", 0],
    ["focusOk", "sleep", 1],
    ["physio", "pain", 0],
    ["physio", "pain", 1],
    ["office", "focus", 0],
    ["office", "phone", 0],
    ["office", "wb", 0],
    ["office", "sleep", 1],
    ["office", "prayers", 0],
    ["workday", "focus", 0],
    ["workday", "wb", 0],
    ["workday", "phone", 0],
    ["workday", "sleep", 1],
  ];

  function compare(days, closed, cond, out, lag) {
    var a = [],
      b = [];
    days.forEach(function (k) {
      var d = env.D(k),
        c = cond.f(d, k),
        k2 = lag ? addDays(k, 1) : k;
      if (c === null || c === undefined || !closed[k2]) return;
      var v = out.f(env.D(k2), k2);
      if (v === null || v === undefined || isNaN(v)) return;
      (c ? a : b).push(v);
    });
    if (a.length < 5 || b.length < 5) return null;
    var ma = mean(a),
      mb = mean(b),
      sp = Math.sqrt(
        ((a.length - 1) * vari(a, ma) + (b.length - 1) * vari(b, mb)) /
          (a.length + b.length - 2),
      );
    sp = Math.max(sp, out.min / 2);
    var df = ma - mb,
      eff = df / sp;
    if (Math.abs(eff) < 0.5 || Math.abs(df) < out.min) return null;
    return { ma: ma, mb: mb, df: df, d: eff, na: a.length, nb: b.length };
  }

  /** Strongest cross-log patterns over the recent history. */
  function patterns(limit) {
    var days = hist(),
      closed = {},
      cs = conditions(),
      pairs = PAIRS.slice(),
      found = [];
    closedDays().forEach(function (k) {
      closed[k] = 1;
    });
    (st().cx || []).forEach(function (c) {
      if (c.k === "s") return;
      var id = "cx" + c.id;
      cs[id] = C(
        id,
        id,
        "",
        "days with " + env.esc(c.l),
        "days without",
        function (d) {
          var v = +(d.cx && d.cx[c.id]) || 0;
          return c.k === "y" ? v > 0 : c.tg > 0 ? v >= c.tg : v > 0;
        },
      );
      pairs.push([id, "wb", 0], [id, "focus", 0]);
    });
    pairs.forEach(function (p) {
      var cond = cs[p[0]],
        out = OUT[p[1]];
      if (!cond || !out) return;
      if (cond.hide && env.hidn(cond.hide)) return;
      if (OUT_HIDE[p[1]] && env.hidn(OUT_HIDE[p[1]])) return;
      var r = compare(days, closed, cond, out, p[2]);
      if (r) found.push({ c: cond, o: out, lag: p[2], r: r });
    });
    found.sort(function (x, y) {
      return Math.abs(y.r.d) - Math.abs(x.r.d);
    });
    var perC = {},
      perO = {},
      pick = [];
    found.forEach(function (x) {
      if (pick.length >= (limit || 4)) return;
      if ((perC[x.c.id] || 0) >= 2 || (perO[x.o.src] || 0) >= 2) return;
      perC[x.c.id] = (perC[x.c.id] || 0) + 1;
      perO[x.o.src] = (perO[x.o.src] || 0) + 1;
      pick.push(x);
    });
    return {
      n: days.length,
      rows: pick.map(function (x) {
        var up = x.r.df > 0,
          good = (up ? 1 : -1) * x.o.good > 0,
          head = x.lag
            ? "Next-day " +
              x.o.l.toLowerCase() +
              " is " +
              (up ? "higher" : "lower") +
              " after " +
              x.c.v
            : x.o.l + " is " + (up ? "higher" : "lower") + " on " + x.c.v;
        return {
          l: head,
          s:
            x.o.fv(x.r.ma) +
            " vs " +
            x.o.fv(x.r.mb) +
            " on " +
            x.c.vs +
            " · " +
            x.r.na +
            " vs " +
            x.r.nb +
            " days",
          r: x.o.fd(x.r.df),
          good: good,
        };
      }),
    };
  }

  /* ---------- combined numbers for one week ---------- */
  function weekKeys(ws) {
    var td = today();
    return env.weekDays(ws).filter(function (k) {
      return k <= td && !!st().days[k] && !env.openDay(k);
    });
  }
  function combined(ws) {
    var S0 = st().set,
      ks = weekKeys(ws),
      out = [];
    if (!ks.length) return out;

    /* sleep + focus: short nights and what followed */
    var sh = [],
      ok = [],
      debt = 0;
    ks.forEach(function (k) {
      var d = env.D(k);
      if (!(d.sleep > 0) || env.hidn("sleep")) return;
      if (d.sleep < S0.sleep) {
        debt += S0.sleep - d.sleep;
        sh.push(env.fsum(d));
      } else ok.push(env.fsum(d));
    });
    if (sh.length || ok.length) {
      out.push({
        l: "Sleep debt",
        s:
          sh.length +
          " short night" +
          (sh.length === 1 ? "" : "s") +
          (sh.length && ok.length
            ? " · focus " +
              env.dshort(mean(sh)) +
              " after short, " +
              env.dshort(mean(ok)) +
              " after full"
            : ""),
        r: '<b class="wk-n">' + r1(debt) + "h</b>",
      });
    }

    /* phone + focus */
    var ph = 0,
      fo = 0;
    ks.forEach(function (k) {
      var d = env.D(k);
      if (d.phone > 0 && d.phone <= 1440) ph += d.phone;
      fo += env.fsum(d);
    });
    if (ph > 0 && fo > 0 && !env.hidn("phone"))
      out.push({
        l: "Phone per hour of focus",
        s: "Phone " + env.dshort(ph) + " · focus " + env.dshort(fo),
        r: '<b class="wk-n">' + env.dshort((ph / fo) * 60) + "</b>",
      });

    /* work + focus + phone + wake: home vs office */
    var G = { h: [], o: [] },
      F = { h: [], o: [] },
      P = { h: [], o: [] };
    ks.forEach(function (k) {
      var w = env.wkR(k);
      if (!env.wkOn(k) || !w.i) return;
      var g = w.m === "h" ? "h" : "o",
        d = env.D(k);
      G[g].push(k);
      F[g].push(env.fsum(d));
      if (d.phone > 0 && d.phone <= 1440) P[g].push(d.phone);
    });
    if (G.h.length && G.o.length)
      out.push({
        l: "Home vs office",
        s:
          "Focus " +
          env.dshort(mean(F.h)) +
          " vs " +
          env.dshort(mean(F.o)) +
          (P.h.length && P.o.length
            ? " · phone " +
              Math.round(mean(P.h)) +
              " vs " +
              Math.round(mean(P.o)) +
              " min"
            : ""),
        r: '<b class="wk-n">' + G.h.length + " / " + G.o.length + "</b>",
      });

    /* work days vs days off: personal focus left over */
    var wf = [],
      df = [];
    ks.forEach(function (k) {
      if (env.isRest(k)) return;
      var d = env.D(k);
      (env.wkOn(k) ? wf : df).push(env.fsum(d));
    });
    if (wf.length && df.length)
      out.push({
        l: "Focus: work vs off days",
        s:
          wf.length +
          " work day" +
          (wf.length === 1 ? "" : "s") +
          " · " +
          df.length +
          " day" +
          (df.length === 1 ? "" : "s") +
          " off",
        r: '<b class="wk-n">' + env.dshort(mean(wf)) + " / " + env.dshort(mean(df)) + "</b>",
      });

    /* prayer + wake: Fajr after waking on time */
    var fa = [],
      fb = [];
    ks.forEach(function (k) {
      var d = env.D(k);
      if (!d.wake) return;
      (env.mins(d.wake) <= env.target(k) ? fa : fb).push(d.p[0] ? 1 : 0);
    });
    if (fa.length && fb.length)
      out.push({
        l: "Fajr and waking on time",
        s:
          "Fajr on " +
          fa.filter(Boolean).length +
          " of " +
          fa.length +
          " on-time days · " +
          fb.filter(Boolean).length +
          " of " +
          fb.length +
          " late days",
        r: "",
      });

    /* where the logged time went */
    var wm = 0,
      fm = 0,
      sm = 0,
      gm = 0;
    ks.forEach(function (k) {
      var d = env.D(k);
      wm += env.wkMin(k);
      fm += env.fsum(d);
      sm += d.spm || 0;
      gm += d.leis || 0;
    });
    var tot = wm + fm + sm + gm;
    if (tot > 0) {
      var parts = [];
      if (wm) parts.push("Work " + env.dshort(wm));
      if (fm) parts.push("Focus " + env.dshort(fm));
      if (sm) parts.push("Workouts " + env.dshort(sm));
      if (gm && !env.hidn("games")) parts.push("Games " + env.dshort(gm));
      out.push({
        l: "Logged time",
        s: parts.join(" · "),
        r: '<b class="wk-n">' + env.dshort(tot) + "</b>",
      });
    }
    return out;
  }

  /* ---------- trends against the last four weeks ---------- */
  function trends(ws, r) {
    var pv = [];
    for (var i = 1; i <= 4; i++) {
      var p = env.parse(ws);
      p.setDate(p.getDate() - 7 * i);
      var b = env.buildReport(env.iso(p));
      if (b.has && b.n >= 3) pv.push(b);
    }
    if (pv.length < 2 || !r || !r.n) return [];
    var ph = function (x) {
        var a = ((x.rec && x.rec.ph) || []).filter(function (v) {
          return v <= 1440;
        });
        return a.length ? mean(a) : null;
      },
      avg = function (x) {
        return x.rec && x.rec.sl && x.rec.sl.length ? mean(x.rec.sl) : null;
      },
      M = [
        {
          l: "Effort",
          good: 1,
          f: function (x) {
            return x.n ? x.eff : null;
          },
          v: function (x) {
            return String(Math.round(x));
          },
        },
        {
          l: "Wellbeing",
          good: 1,
          f: function (x) {
            return x.wel;
          },
          v: function (x) {
            return Math.round(x) + "%";
          },
        },
        {
          l: "Sleep",
          good: 1,
          hide: "sleep",
          f: avg,
          v: function (x) {
            return r1(x) + "h";
          },
        },
        {
          l: "Focus a day",
          good: 1,
          f: function (x) {
            return x.n ? x.focus / x.n : null;
          },
          v: function (x) {
            return env.dshort(x);
          },
        },
        {
          l: "Prayers a day",
          good: 1,
          f: function (x) {
            return x.n ? x.pr / x.n : null;
          },
          v: function (x) {
            return r1(x) + " of 5";
          },
        },
        {
          l: "Phone a day",
          good: -1,
          hide: "phone",
          f: ph,
          v: function (x) {
            return Math.round(x) + " min";
          },
        },
      ],
      rows = [];
    M.forEach(function (m) {
      if (m.hide && env.hidn(m.hide)) return;
      var cur = m.f(r),
        base = pv
          .map(m.f)
          .filter(function (x) {
            return x !== null && x !== undefined;
          });
      if (cur === null || cur === undefined || base.length < 2) return;
      var bm = mean(base),
        df = cur - bm,
        rel = bm ? Math.abs(df) / Math.abs(bm) : 0,
        tone = rel < 0.05 ? "" : df * m.good > 0 ? "up" : "dn";
      rows.push({
        l: m.l,
        s: "Last " + pv.length + " weeks: " + m.v(bm),
        r:
          '<span class="wk-r"><b>' +
          m.v(cur) +
          "</b>" +
          (tone
            ? '<em class="wk-d ' +
              tone +
              '">' +
              (df > 0 ? "▲" : "▼") +
              " " +
              Math.round(rel * 100) +
              "%</em>"
            : "") +
          "</span>",
      });
    });
    return rows;
  }

  /* ---------- streaks, records, weekday profile ---------- */
  function run(flag) {
    var td = today(),
      ks = closedDays();
    if (!ks.length) return { cur: 0, best: 0 };
    var first = ks[0],
      last = ks[ks.length - 1],
      best = 0,
      n = 0,
      k = first,
      guard = 0;
    while (k <= last && guard++ < 4000) {
      if (st().days[k] && !env.openDay(k) && flag(env.D(k), k)) {
        n++;
        if (n > best) best = n;
      } else n = 0;
      k = addDays(k, 1);
    }
    return { cur: last >= addDays(td, -1) ? n : 0, best: best };
  }
  function records() {
    var ks = closedDays(),
      S0 = st().set,
      out = [];
    if (ks.length < 3) return out;
    var lg = run(function () {
      return true;
    });
    out.push({
      l: "Logging streak",
      s: "Best " + lg.best + " days",
      r: '<b class="wk-n">' + lg.cur + "</b>",
    });
    var pr = run(function (d) {
      return (d.p || []).every(function (x) {
        return x;
      });
    });
    out.push({
      l: "All 5 prayers streak",
      s: "Best " + pr.best + " days",
      r: '<b class="wk-n">' + pr.cur + "</b>",
    });
    if (!env.hidn("sleep")) {
      var sl = run(function (d) {
        return d.sleep >= S0.sleep;
      });
      out.push({
        l: "Sleep at target streak",
        s: "Best " + sl.best + " days",
        r: '<b class="wk-n">' + sl.cur + "</b>",
      });
    }
    if (!env.hidn("phone")) {
      var pp = run(function (d) {
        return d.phone > 0 && d.phone <= S0.phone;
      });
      out.push({
        l: "Under phone limit streak",
        s: "Best " + pp.best + " days",
        r: '<b class="wk-n">' + pp.cur + "</b>",
      });
    }
    if (!env.hidn("sp")) {
      var last = null;
      ks.forEach(function (k) {
        if (env.D(k).sp) last = k;
      });
      if (last) {
        var ago = Math.round(
          (env.parse(today()) - env.parse(last)) / 864e5,
        );
        out.push({
          l: "Last workout",
          s: "",
          r: '<b class="wk-n">' + (ago === 0 ? "Today" : ago + " d ago") + "</b>",
        });
      }
    }
    var bf = null,
      bs = null;
    ks.forEach(function (k) {
      var d = env.D(k);
      if (!d.min) {
        var f = env.fsum(d);
        if (!bf || f > bf.v) bf = { v: f, k: k };
        var s = env.pc(k);
        if (!bs || s > bs.v) bs = { v: s, k: k };
      }
    });
    var fd = function (k) {
      return env
        .parse(k)
        .toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    };
    if (bf && bf.v > 0)
      out.push({
        l: "Best focus day",
        s: fd(bf.k),
        r: '<b class="wk-n">' + env.dshort(bf.v) + "</b>",
      });
    if (bs)
      out.push({
        l: "Best day score",
        s: fd(bs.k),
        r: '<b class="wk-n">' + Math.round(bs.v) + "</b>",
      });
    var by = {};
    ks.forEach(function (k) {
      if (env.D(k).min) return;
      var w = env.parse(k).getDay();
      (by[w] = by[w] || []).push(env.pc(k));
    });
    var wk = Object.keys(by)
      .filter(function (w) {
        return by[w].length >= 3;
      })
      .map(function (w) {
        return { w: +w, m: mean(by[w]), n: by[w].length };
      })
      .sort(function (p, q) {
        return q.m - p.m;
      });
    if (wk.length >= 3) {
      var hi = wk[0],
        lo = wk[wk.length - 1];
      out.push({
        l: "Strongest weekday",
        s: "Average score " + Math.round(hi.m) + " over " + hi.n + " days",
        r: '<b class="wk-n">' + WDAYS[hi.w] + "</b>",
      });
      out.push({
        l: "Weakest weekday",
        s: "Average score " + Math.round(lo.m) + " over " + lo.n + " days",
        r: '<b class="wk-n">' + WDAYS[lo.w] + "</b>",
      });
    }
    var wv = ks
      .slice(-14)
      .map(function (k) {
        return env.D(k).wake ? env.mins(env.D(k).wake) : null;
      })
      .filter(function (x) {
        return x !== null;
      });
    if (wv.length >= 5) {
      var wm = mean(wv);
      out.push({
        l: "Wake-time spread",
        s: "Last " + wv.length + " logged days",
        r: "<b>±" + Math.round(Math.sqrt(vari(wv, wm))) + " min</b>",
      });
    }
    return out;
  }

  /* ---------- Work pillar ---------- */
  function workPillar(ws) {
    var td = today(),
      J = st().set.job,
      ds = env.weekDays(ws).filter(function (k) {
        return env.jobDay(k);
      });
    if (!ds.length) return null;
    var on = ds.filter(function (k) {
        return env.wkOn(k);
      }),
      due = on.filter(function (k) {
        return k <= td;
      }),
      worked = due.filter(function (k) {
        return env.wkR(k).i;
      }),
      sched = Math.max(1, env.mins(J.b) - env.mins(J.a)),
      m = 0,
      tk = 0,
      h = 0,
      o = 0,
      late = 0,
      a = [],
      b = [];
    on.forEach(function (k) {
      var q = env.wkR(k);
      m += env.wkMin(k);
      tk += q.dn.length;
      if (q.i) {
        a.push(env.mins(q.i));
        if (q.o) b.push(env.mins(q.o));
        if (q.m === "h") h++;
        else o++;
        if (env.mins(q.i) > env.mins(J.a) + 10) late++;
      }
    });
    var att = due.length ? worked.length / due.length : null,
      hrs = worked.length ? Math.min(1, m / (sched * worked.length)) : 0,
      p = att === null ? 0 : Math.round(100 * ((att + hrs) / 2)),
      wt = (st().wt && st().wt.t) || [],
      over = wt.filter(function (x) {
        return !x.st && x.due && x.due < td;
      }).length,
      open = wt.filter(function (x) {
        return !x.st;
      }).length,
      T = [];
    T.push([worked.length + "/" + due.length, "Days worked"]);
    T.push([env.dshort(m), "Hours · plan " + env.dshort(sched * on.length)]);
    T.push([tk, "Tasks done"]);
    if (h || o) T.push([h + "/" + o, "Home / Office"]);
    if (a.length) {
      var dl = Math.round(mean(a) - env.mins(J.a));
      T.push([
        env.fmt(mean(a)),
        "Avg start" + (dl > 0 ? " · +" + dl + "m" : dl < 0 ? " · " + dl + "m" : ""),
      ]);
    }
    if (b.length) T.push([env.fmt(mean(b)), "Avg finish"]);
    if (open) T.push([open, "Open tasks" + (over ? " · " + over + " overdue" : "")]);
    return {
      p: p,
      has: due.length > 0,
      ps: late
        ? late + " late start" + (late === 1 ? "" : "s")
        : worked.length + " of " + due.length + " days clocked",
      ok: p >= 80 && !over,
      tiles: T,
    };
  }

  return {
    patterns: patterns,
    combined: combined,
    trends: trends,
    records: records,
    workPillar: workPillar,
  };
}
