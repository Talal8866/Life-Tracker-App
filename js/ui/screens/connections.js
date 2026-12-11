import { calendar } from "../../services/outlook-calendar.js";

export function vConn(ctx) {
  var s = calendar.info(),
    btns =
      s.state === "off"
        ? '<button class="btn alt" data-a="olc">Connect</button>'
        : '<span class="acts">' +
          (s.state === "reconnect"
            ? '<button class="btn" data-a="olc">Reconnect</button>'
            : '<button class="btn alt" data-a="ols"' +
              (s.busy ? " disabled" : "") +
              ">" +
              (s.busy ? "Syncing…" : "Sync") +
              "</button>") +
          '<button class="btn alt" data-a="old">Disconnect</button></span>';
  return ctx.pbox(
    "Connections",
    ctx.row("Outlook", "Calendar · " + ctx.esc(s.text), btns),
    "Work meetings show on Now. Read-only. Kept on this device only.",
  );
}
