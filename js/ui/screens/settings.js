import { vConn } from "./connections.js";
import { calendar } from "../../services/outlook-calendar.js";

var IC = {
  look: '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor"/>',
  areas: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  targets: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><path d="M12 12l5-5"/>',
  prayers: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  work: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3 13h18"/>',
  alerts: '<path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z"/><path d="M10 21h4"/>',
  conn: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  data: '<ellipse cx="12" cy="6" rx="7" ry="3"/><path d="M5 6v6c0 1.7 3.1 3 7 3s7-1.3 7-3V6M5 12v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6"/>',
};
function ico(id) {
  return (
    '<svg viewBox="0 0 24 24" aria-hidden="true">' + IC[id] + "</svg>"
  );
}
function hm(min) {
  var h = Math.floor(min / 60),
    m = min % 60;
  return h ? h + "h" + (m ? " " + m + "m" : "") : m + "m";
}

/* Sections, in display order. `on` hides a section when its area is off. */
function sections(ctx) {
  var s = ctx.S.set,
    nt = s.nt || {},
    jb = s.job || {},
    th = ctx.THEMES.filter(function (x) {
      return x[0] === ((ctx.S.ui && ctx.S.ui.theme) || "zaytun");
    })[0],
    ol = calendar.info(),
    days = (jb.days || [])
      .map(function (i) {
        return ctx.DN[i];
      })
      .join(", ");
  return [
    {
      id: "look",
      t: "Appearance",
      sum: (th ? th[1] : "Zaytun") + " · sounds " + (s.snd !== 0 ? "on" : "off"),
      view: vLook,
    },
    {
      id: "areas",
      t: "Areas",
      sum:
        ["faith", "work", "learn", "money", "digital"].filter(ctx.areaOn)
          .length + " of 5 optional on",
      view: vAreas,
    },
    {
      id: "targets",
      t: "Daily targets",
      sum:
        "Sleep " +
        s.sleep +
        "h · Water " +
        s.water +
        " · Focus " +
        hm(s.focus),
      view: vTargets,
    },
    {
      id: "prayers",
      t: "Prayers",
      sum: "Time shifts and sunnah counts",
      on: ctx.areaOn("faith"),
      view: vPrayers,
    },
    {
      id: "work",
      t: "Work schedule",
      sum: jb.on ? days + " · " + jb.a + "–\u2060" + jb.b : "Off",
      on: ctx.areaOn("work"),
      view: vWork,
    },
    {
      id: "alerts",
      t: "Alerts",
      sum: nt.on ? "On" : "Off",
      view: vAlerts,
    },
    {
      id: "conn",
      t: "Connections",
      sum: ol.state === "off" ? "Outlook not connected" : "Outlook connected",
      view: vConn,
    },
    {
      id: "data",
      t: "Data and backup",
      sum: "Backup, restore, sync",
      view: vData,
    },
  ].filter(function (x) {
    return x.on !== false;
  });
}

function num(l, id, v, sub) {
  return (
    '<div class="row"><span>' +
    l +
    (sub ? "<small>" + sub + "</small>" : "") +
    '</span><input type="number" class="num" id="' +
    id +
    '" value="' +
    v +
    '" min="0" inputmode="decimal" aria-label="' +
    l +
    '"></div>'
  );
}
function chk(ctx, l, id, v, sub) {
  return ctx.row(
    l,
    sub || "",
    '<input type="checkbox" id="' +
      id +
      '"' +
      (v ? " checked" : "") +
      ' class="sw" aria-label="' +
      l +
      '">',
  );
}

function vLook(ctx) {
  var cur = (ctx.S.ui && ctx.S.ui.theme) || "zaytun";
  return (
    '<div class="thms">' +
    ctx.THEMES.map(function (x) {
      return (
        '<button class="thm" data-a="theme" data-i="' +
        x[0] +
        '" aria-pressed="' +
        (cur === x[0]) +
        '"><i style="background:linear-gradient(135deg,' +
        x[2] +
        " 50%," +
        x[3] +
        ' 50%)"></i>' +
        x[1] +
        "</button>"
      );
    }).join("") +
    "</div>" +
    ctx.pbox(
      "Text size",
      '<div class="tsz" dir="ltr">' +
        [80, 85, 90, 95, 100, 105, 110].map(function (n) {
          return '<button data-a="tsize" data-i="' + n + '" aria-pressed="' + (ctx.textSize() === n) + '">' + n + "</button>";
        }).join("") +
        "</div>",
    ) +
    ctx.pbox(
      "Language",
      '<div class="langx" data-noi18n>' +
        [["ar", "العربية"], ["en", "English"]].map(function (x) {
          return (
            '<button data-a="lang" data-i="' + x[0] + '" lang="' + x[0] + '" aria-pressed="' +
            (((ctx.S.ui && ctx.S.ui.lang) || "ar") === x[0]) + '">' + x[1] + "</button>"
          );
        }).join("") +
        "</div>",
    ) +
    ctx.pbox("Sound", chk(ctx, "Calm sounds", "snd", ctx.S.set.snd !== 0))
  );
}
function vAreas(ctx) {
  return '<div class="box">' + ctx.areaSettings() + "</div>";
}
function vTargets(ctx) {
  var h = ctx.tgRows(ctx.S.set, num),
    cut = h.indexOf('<div class="row"><span>Wake time, days off'),
    rest = h.indexOf('<div class="row"><span>Rest day');
  var w =
    chk(ctx, "Count steps in score", "hsc", ctx.S.set.hsc) +
    num("Daily steps target", "sst", ctx.S.set.steps || 8000);
  if (cut < 0 || rest < 0) return '<div class="box">' + h + w + "</div>";
  return (
    '<div class="box">' + h.slice(0, cut) + w + "</div>" +
    ctx.pbox("Daily rhythm", h.slice(cut))
  );
}
function vPrayers(ctx) {
  var s = ctx.S.set,
    po = s.po || [0, 0, 0, 0, 0],
    sn = [
      "سنة الفجر قبله",
      "سنة الظهر قبله",
      "سنة الظهر بعده",
      "سنة العصر قبله",
      "سنة المغرب بعده",
      "سنة العشاء بعده",
      "الوتر",
    ];
  return (
    ctx.pbox(
      "Time shifts, min",
      ctx.PN.map(function (n, i) {
        return num(n, "p" + "fdami"[i], po[i]);
      }).join(""),
    ) +
    ctx.pbox(
      "Sunnah counts",
      sn
        .map(function (l, i) {
          return num(l, "sn" + i, s.sn[i]);
        })
        .join(""),
      "0 hides one",
    )
  );
}
function vWork(ctx) {
  var jb = ctx.S.set.job;
  return (
    ctx.pbox(
      "Schedule",
      chk(ctx, "Job schedule", "jon", jb.on) +
        '<div class="row dayrow"><span class="dl">Work days</span><span class="dchips">' +
        ctx.DN.map(function (n, i) {
          return (
            '<label><input type="checkbox" id="jd' +
            i +
            '"' +
            (jb.days.indexOf(i) >= 0 ? " checked" : "") +
            ' aria-label="' + n + '"><span>' +
            n +
            "</span></label>"
          );
        }).join("") +
        "</span></div>" +
        ctx.row(
          "Starts",
          "",
          '<input type="time" id="jsa" value="' + jb.a + '" aria-label="Work starts">',
        ) +
        ctx.row(
          "Ends",
          "",
          '<input type="time" id="jsb" value="' + jb.b + '" aria-label="Work ends">',
        ) +
        num("Commute one way, min", "jsc", jb.c) +
        ctx.row(
          "From date",
          "",
          '<input type="date" id="jfr" value="' + jb.from + '" aria-label="From date">',
        ),
    ) + ctx.pbox("Focus", num("Focus on work days, min", "jfo", jb.jf))
  );
}
function vAlerts(ctx) {
  var nt = ctx.S.set.nt;
  return (
    ctx.pbox(
      "Alerts",
      chk(ctx, "Alerts on", "nton", nt.on) +
        (nt.on
          ? (ctx.areaOn("faith") ? chk(ctx, "Prayer times", "ntp", nt.prayer) : "") +
            chk(ctx, "Focus goal reached", "ntf", nt.focus) +
            chk(ctx, "Evening close-out", "nte", nt.evening) +
            ctx.row(
              "Remind me before a plan",
              "",
              '<select id="ntl" aria-label="Lead time">' +
                [0, 5, 10, 15]
                  .map(function (m) {
                    return (
                      '<option value="' + m + '"' + (+nt.lead === m ? " selected" : "") + ">" +
                      (m ? m + " min before" : "At the start") +
                      "</option>"
                    );
                  })
                  .join("") +
                "</select>",
            )
          : ""),
      "Alerts only work while the app is open.",
    ) +
    '<div class="add"><button class="btn alt" data-a="nperm">Allow phone notifications</button><button class="btn alt" data-a="ics">Download today’s timeline (.ics)</button></div><p class="note" id="ntst"></p>'
  );
}
function vData(ctx) {
  return ctx.pbox("Backup and sync", ctx.acUI()) + ctx.adpView();
}

export function vSet(ctx) {
  var list = sections(ctx),
    cur = list.filter(function (x) {
      return x.id === ctx.setSec;
    })[0];
  if (!cur) {
    if (ctx.setSec) ctx.setSec = "";
    var acc = ctx.S.ui && ctx.S.ui.name;
    return (
      ctx.pcard({ t: "Settings" }) +
      '<div class="sl">' +
      list
        .map(function (x) {
          return (
            '<button class="sl-r" data-a="sso" data-i="' +
            x.id +
            '"><span class="sl-i">' +
            ico(x.id) +
            '</span><span class="sl-t"><b>' +
            x.t +
            "</b><small>" +
            ctx.esc(x.sum) +
            '</small></span><span class="sl-c" aria-hidden="true">›</span></button>'
          );
        })
        .join("") +
      "</div>"
    );
  }
  return (
    '<section class="pgc pgc-s"><div class="pc-nav"><button data-a="ssb" aria-label="Back to settings">‹</button><div class="pc-lab"><span>' +
    cur.t +
    '</span><small class="svd" id="svd">Saved</small></div></div></section>' +
    '<div class="setpg">' +
    cur.view(ctx) +
    "</div>"
  );
}
