/**
 * Outlook Calendar (Microsoft Graph), read-only, runs entirely in this browser.
 * Sign-in is OAuth 2.0 code flow with PKCE. There is no client secret.
 * Tokens and meeting titles live in their own localStorage key on this device.
 * They are never put into tracker state, so Firestore sync never sees them.
 */
var CLIENT_ID = "2feb41ab-fb58-4eac-b9d8-fa1224ef915f";
var TENANT_ID = "37f25963-3378-4d81-b8eb-877f96dfe2a8";
var SCOPE = "Calendars.Read offline_access";
var STORE = "tracker-outlook-v1";
var PKCE_KEY = "tracker-outlook-pkce";
var OFFSET = 108e5; // Homs, UTC+3
var DAY = 864e5;
var FRESH = 15 * 60 * 1000;
var RETRY = 5 * 60 * 1000;
var DAYS = 8;

function b64url(bytes) {
  var s = "";
  for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function localMs(s) {
  var t = String(s || "").replace(/Z$/, "").replace(/(\.\d{3})\d*$/, "$1");
  return Date.parse(t + "Z") + OFFSET;
}

function dayKey(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

/** Turn Graph events into { "YYYY-MM-DD": [{ a, b, x, l }] } in Homs minutes. */
export function buildDays(events) {
  var days = {};
  (events || []).forEach(function (e) {
    if (!e || e.isCancelled || e.isAllDay || e.showAs === "free") return;
    var a = localMs(e.start && e.start.dateTime),
      b = localMs(e.end && e.end.dateTime);
    if (!(a < b)) return;
    var title = (e.subject || "Meeting").slice(0, 80),
      loc = ((e.location && e.location.displayName) || "").slice(0, 40);
    for (
      var d = Math.floor(a / DAY) * DAY;
      d < b && d - a < 3 * DAY;
      d += DAY
    ) {
      var s = Math.max(a, d),
        f = Math.min(b, d + DAY);
      (days[dayKey(d)] = days[dayKey(d)] || []).push({
        a: Math.round((s - d) / 6e4),
        b: Math.round((f - d) / 6e4),
        x: title,
        l: loc,
      });
    }
  });
  Object.keys(days).forEach(function (k) {
    days[k].sort(function (p, q) {
      return p.a - q.a;
    });
  });
  return days;
}

function oauthError(body) {
  var code = (body && body.error) || "",
    text = String((body && body.error_description) || "");
  if (code === "invalid_grant" || code === "interaction_required")
    return { reauth: 1, msg: "Session ended. Tap Reconnect." };
  if (/AADSTS(65001|90094|90008|500011)|consent|admin/i.test(text))
    return { msg: "Needs admin approval from AHF IT." };
  if (/AADSTS50011/.test(text))
    return { msg: "Redirect address does not match the app registration." };
  if (/AADSTS9002326/.test(text))
    return { msg: "App registration must be type Single-page application." };
  var m = text.match(/AADSTS\d+/);
  return { msg: "Microsoft sign-in failed" + (m ? " (" + m[0] + ")" : "") + "." };
}

export function createOutlookCalendar(env) {
  var storage = env.storage,
    session = env.session,
    http = env.fetch,
    loc = env.location,
    hist = env.history,
    cr = env.crypto,
    clock = env.now || Date.now,
    st = { tok: null, sync: null, err: "", reauth: 0 },
    busy = false,
    nextTry = 0,
    renderCb = null,
    pending = false;

  function load() {
    try {
      var o = JSON.parse(storage.getItem(STORE) || "null");
      if (o && typeof o === "object") st = Object.assign(st, o);
    } catch (e) {}
  }
  function save() {
    try {
      storage.setItem(STORE, JSON.stringify(st));
    } catch (e) {}
  }
  function paint() {
    if (renderCb) renderCb();
    else pending = true;
  }
  function redirectUri() {
    return loc.origin + loc.pathname.replace(/index\.html$/, "");
  }
  function base() {
    return "https://login.microsoftonline.com/" + TENANT_ID + "/oauth2/v2.0/";
  }
  function form(o) {
    return Object.keys(o)
      .map(function (k) {
        return encodeURIComponent(k) + "=" + encodeURIComponent(o[k]);
      })
      .join("&");
  }

  async function connect() {
    try {
      var rnd = function (n) {
          return b64url(cr.getRandomValues(new Uint8Array(n)));
        },
        verifier = rnd(48),
        state = rnd(16),
        hash = await cr.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(verifier),
        );
      session.setItem(
        PKCE_KEY,
        JSON.stringify({ v: verifier, s: state, h: loc.hash || "" }),
      );
      loc.assign(
        base() +
          "authorize?" +
          form({
            client_id: CLIENT_ID,
            response_type: "code",
            redirect_uri: redirectUri(),
            response_mode: "query",
            scope: SCOPE,
            state: state,
            code_challenge: b64url(new Uint8Array(hash)),
            code_challenge_method: "S256",
          }),
      );
    } catch (e) {
      st.err = "This browser cannot start the sign-in.";
      save();
      paint();
    }
  }

  async function tokenCall(params) {
    var r = await http(base() + "token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: form(Object.assign({ client_id: CLIENT_ID, scope: SCOPE }, params)),
    });
    var body = await r.json().catch(function () {
      return {};
    });
    if (!r.ok || !body.access_token) throw { oauth: oauthError(body) };
    st.tok = {
      a: body.access_token,
      r: body.refresh_token || (st.tok && st.tok.r) || "",
      x: clock() + Math.max(60, (body.expires_in || 3600) - 120) * 1000,
    };
    st.reauth = 0;
    save();
  }

  /** Call once at page load: finishes a sign-in redirect if one just happened. */
  async function handleRedirect() {
    var q = new URLSearchParams(loc.search || "");
    if (!q.has("code") && !q.has("error")) return;
    var saved = null;
    try {
      saved = JSON.parse(session.getItem(PKCE_KEY) || "null");
    } catch (e) {}
    if (!saved || q.get("state") !== saved.s) return;
    session.removeItem(PKCE_KEY);
    hist.replaceState(null, "", redirectUri() + (saved.h || ""));
    if (q.has("error")) {
      st.err = oauthError({
        error: q.get("error"),
        error_description: q.get("error_description"),
      }).msg;
      save();
      return paint();
    }
    try {
      await tokenCall({
        grant_type: "authorization_code",
        code: q.get("code"),
        redirect_uri: redirectUri(),
        code_verifier: saved.v,
      });
      st.err = "";
      save();
      await sync();
    } catch (e) {
      st.err = (e && e.oauth && e.oauth.msg) || "Could not finish the sign-in.";
      save();
      paint();
    }
  }

  async function accessToken() {
    if (!st.tok) throw { oauth: { reauth: 1, msg: "Not connected." } };
    if (st.tok.a && clock() < st.tok.x) return st.tok.a;
    if (!st.tok.r) throw { oauth: { reauth: 1, msg: "Session ended. Tap Reconnect." } };
    await tokenCall({ grant_type: "refresh_token", refresh_token: st.tok.r });
    return st.tok.a;
  }

  async function sync() {
    if (busy || !st.tok) return;
    busy = true;
    nextTry = clock() + RETRY;
    try {
      var token = await accessToken(),
        t0 = Math.floor((clock() + OFFSET) / DAY) * DAY - OFFSET,
        url =
          "https://graph.microsoft.com/v1.0/me/calendarView?" +
          form({
            startDateTime: new Date(t0).toISOString(),
            endDateTime: new Date(t0 + DAYS * DAY).toISOString(),
          }) +
          "&$select=subject,start,end,isAllDay,isCancelled,showAs,location&$orderby=start/dateTime&$top=100",
        all = [];
      for (var page = 0; url && page < 3; page++) {
        var r = await http(url, {
          headers: {
            Authorization: "Bearer " + token,
            Prefer: 'outlook.timezone="UTC"',
          },
        });
        if (r.status === 401 || r.status === 403)
          throw {
            oauth: {
              reauth: r.status === 401,
              msg:
                r.status === 401
                  ? "Session ended. Tap Reconnect."
                  : "Microsoft refused calendar access. AHF IT must approve the app.",
            },
          };
        if (!r.ok) throw { msg: "Outlook answered with an error (" + r.status + ")." };
        var body = await r.json();
        all = all.concat(body.value || []);
        url = body["@odata.nextLink"] || "";
      }
      st.sync = { at: clock(), days: buildDays(all) };
      st.err = "";
      st.reauth = 0;
      nextTry = clock() + FRESH;
    } catch (e) {
      if (e && e.oauth) {
        st.err = e.oauth.msg;
        st.reauth = e.oauth.reauth ? 1 : 0;
      } else st.err = (e && e.msg) || "Could not reach Microsoft. Is the VPN on?";
    }
    busy = false;
    save();
    paint();
  }

  /** Cheap to call on every render: syncs only when the data is stale. */
  function ensureFresh() {
    if (busy || !st.tok || st.reauth || clock() < nextTry) return;
    if (!st.sync || clock() - st.sync.at > FRESH) sync();
  }

  function disconnect() {
    st = { tok: null, sync: null, err: "", reauth: 0 };
    try {
      storage.removeItem(STORE);
    } catch (e) {}
  }

  function day(k) {
    return st.tok && st.sync && st.sync.days[k] ? st.sync.days[k] : [];
  }

  function info() {
    var state = !st.tok ? "off" : st.reauth ? "reconnect" : "on",
      text = "Not connected";
    if (state !== "off") {
      var at = st.sync && new Date(st.sync.at + OFFSET);
      text = st.err
        ? st.err
        : at
          ? "Synced " +
            ("0" + at.getUTCHours()).slice(-2) +
            ":" +
            ("0" + at.getUTCMinutes()).slice(-2)
          : "Connected";
    } else if (st.err) text = st.err;
    return { state: state, text: text, busy: busy };
  }

  load();
  return {
    connect: connect,
    handleRedirect: handleRedirect,
    sync: sync,
    ensureFresh: ensureFresh,
    disconnect: disconnect,
    day: day,
    info: info,
    bind: function (fn) {
      renderCb = fn;
      if (pending && fn) {
        pending = false;
        fn();
      }
    },
  };
}

export var calendar =
  typeof window !== "undefined" && window.localStorage
    ? createOutlookCalendar({
        storage: window.localStorage,
        session: window.sessionStorage,
        fetch: window.fetch.bind(window),
        location: window.location,
        history: window.history,
        crypto: window.crypto,
      })
    : null;

if (calendar) calendar.handleRedirect();
