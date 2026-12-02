import { calendar } from "../services/outlook-calendar.js";

/** Click actions for the Outlook Calendar connection (data-a="olc" | "ols" | "old"). */
export function createCalendarActions(ctx) {
  calendar.bind(function () {
    ctx.render();
  });
  return {
    olc: function () {
      calendar.connect();
      return false;
    },
    ols: function (i, k, t) {
      if (t) {
        t.disabled = true;
        t.textContent = "Syncing…";
      }
      calendar.sync();
      return false;
    },
    old: function () {
      calendar.disconnect();
    },
  };
}
