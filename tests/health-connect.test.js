import { test } from "node:test";
import assert from "node:assert/strict";
import { createHealth } from "../js/services/health-connect.js";

const iso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const at = (ago, h, m = 0) => {
  const d = new Date();
  d.setDate(d.getDate() - ago);
  d.setHours(h, m, 0, 0);
  return d;
};
const sample = (ago, h, value, sourceId) => ({ startDate: at(ago, h).toISOString(), value, sourceId });
const night = (ago, h, m, mins) => ({
  startDate: at(ago, h, m).toISOString(),
  endDate: new Date(+at(ago, h, m) + mins * 60000).toISOString(),
  sleepState: "asleep",
});

/* Same aggregation rules as @capgo/capacitor-health 8.14.1 on Android */
const AGG = {
  steps: ["sum"], distance: ["sum"], calories: ["sum"],
  heartRate: ["average", "min", "max"], weight: ["average", "min", "max"],
  restingHeartRate: ["average", "min", "max"],
};
function run(data, state = {}) {
  globalThis.window = { Capacitor: { Plugins: { Health: {
    async queryAggregated({ dataType, aggregation }) {
      if (!aggregation.every((a) => (AGG[dataType] || []).includes(a))) throw new Error("Unsupported aggregation");
      return { samples: [] };
    },
    async readSamples({ dataType }) { return { samples: data[dataType] || [] }; },
    async queryWorkouts() { return { workouts: [] }; },
  } } } };
  const svc = createHealth({ getState: () => state, save() {}, render() {}, iso });
  return svc.sync(30).then(() => state.health);
}

test("every metric loads under the plugin's real rules", async () => {
  const GB = "nodomain.freeyourgadget.gadgetbridge";
  const h = await run({
    oxygenSaturation: [sample(2, 9, 96), sample(2, 10, 92)],
    heartRateVariability: [sample(2, 9, 40), sample(2, 10, 50)],
    respiratoryRate: [sample(2, 9, 16)],
    totalCalories: [sample(2, 9, 900, GB), sample(2, 10, 600, GB), sample(2, 9, 1700, "other")],
  });
  const d = h.days[iso(at(2, 12))];
  assert.deepEqual(h.err, {});
  assert.deepEqual(d.o2, { a: 94, lo: 92 });
  assert.equal(d.hv, 45);
  assert.equal(d.rr, 16);
  assert.equal(d.tc, 1500);
});

test("a sleep day runs noon to noon and adds every block", async () => {
  const h = await run({ sleep: [night(3, 15, 0, 420), night(2, 3, 44, 180)] });
  const d = h.days[iso(at(2, 12))];
  assert.equal(d.sl.m, 600);
  assert.equal(d.sl.n, 2);
  assert.equal(h.days[iso(at(3, 12))], undefined);
});

test("short sleep cannot score high", async () => {
  const h = await run({ sleep: [night(2, 3, 0, 156)] });
  assert.ok(h.days[iso(at(2, 12))].sl.q <= 35);
});

test("a resync clears sleep that belongs to another day", async () => {
  const old = iso(at(3, 12));
  const h = await run({ sleep: [night(3, 15, 0, 420)] }, { health: { days: { [old]: { st: 5, sl: { m: 1 } } }, err: {} } });
  assert.equal(h.days[old].sl, undefined);
  assert.equal(h.days[old].st, 5);
});
