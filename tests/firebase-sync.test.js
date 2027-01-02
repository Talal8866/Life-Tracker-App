import test from "node:test";
import assert from "node:assert/strict";
import { createFirebaseSync } from "../js/services/firebase-sync.js";

const disk = new Map();
globalThis.localStorage = {
  getItem: (k) => (disk.has(k) ? disk.get(k) : null),
  setItem: (k, v) => disk.set(k, String(v)),
  removeItem: (k) => disk.delete(k),
};
globalThis.document = { hidden: false, addEventListener() {} };
globalThis.window = { addEventListener() {} };
let queued = [];
globalThis.setTimeout = (fn) => (queued.push(fn), queued.length);
globalThis.clearTimeout = () => { queued = []; };
globalThis.setInterval = () => 0;
globalThis.clearInterval = () => {};

const tick = () => new Promise((r) => setImmediate(r));
async function flush() {
  for (let i = 0; i < 5; i++) {
    await tick();
    queued.splice(0).forEach((fn) => fn());
  }
}

function server() {
  const docs = new Map();
  const s = {
    docs,
    down: false,
    failWrites: false,
    request(method, path, body) {
      if (s.down || (s.failWrites && method === "PATCH"))
        return Promise.reject(new Error("offline"));
      if (method === "PATCH") {
        docs.set(path.split("/").pop(), {
          p: body.fields.p.stringValue,
          u: +body.fields.u.integerValue,
        });
        return Promise.resolve({});
      }
      if (method === "GET") {
        const d = docs.get(path.split("/").pop());
        return d
          ? Promise.resolve({ fields: { p: { stringValue: d.p }, u: { integerValue: String(d.u) } } })
          : Promise.reject({ http: 404 });
      }
      return Promise.resolve(
        [...docs].map(([id, d]) => ({
          document: {
            name: "x/" + id,
            fields: { p: { stringValue: d.p }, u: { integerValue: String(d.u) } },
          },
        })),
      );
    },
  };
  return s;
}

const entry = { d: "2027-01-01", a: 5, n: "bread", k: "out" };
const blank = () => ({ days: {}, reports: {}, money: { log: [] } });
const full = () => ({ days: {}, reports: {}, money: { log: [{ ...entry }] } });

function device(client, state, extra) {
  const box = { state };
  box.sync = createFirebaseSync({
    client,
    getAuth: () => ({ uid: "u1" }),
    getState: () => box.state,
    setState: (v) => { box.state = v; },
    normalize: (v) => v,
    saveLocal() {},
    setStatus() {},
    afterLoad() {},
    render() {},
    isEditing: () => false,
    setPending() {},
    ...extra,
  });
  return box;
}

async function synced() {
  disk.clear();
  queued = [];
  const srv = server();
  const a = device(srv, full());
  await a.sync.startSync();
  await flush();
  assert.notEqual(srv.docs.get("m-2027-01").p, "");
  return { srv, a };
}

test("a failed delete is retried on the next pull", async () => {
  const { srv, a } = await synced();
  a.state.money.log = [];
  srv.failWrites = true;
  a.sync.push();
  await flush();
  srv.failWrites = false;
  await a.sync.pull();
  await flush();
  assert.equal(srv.docs.get("m-2027-01").p, "");
  assert.equal(a.state.money.log.length, 0);
});

test("a delete made offline survives an app restart", async () => {
  const { srv, a } = await synced();
  srv.down = true;
  a.state.money.log = [];
  a.sync.push();
  await flush();
  a.sync.reset();
  srv.down = false;
  const b = device(srv, a.state);
  await b.sync.startSync();
  await flush();
  assert.equal(b.state.money.log.length, 0);
  assert.equal(srv.docs.get("m-2027-01").p, "");
});

test("another device drops the deleted month", async () => {
  const { srv, a } = await synced();
  const other = device(srv, full());
  await other.sync.startSync();
  await flush();
  await new Promise((r) => setImmediate(r));
  const later = Date.now() + 1000;
  const realNow = Date.now;
  Date.now = () => later;
  a.state.money.log = [];
  a.sync.push();
  await flush();
  Date.now = realNow;
  await other.sync.pull();
  await flush();
  assert.equal(other.state.money.log.length, 0);
  assert.equal(srv.docs.get("m-2027-01").p, "");
});

test("a newer edit from another device beats an old pending delete", async () => {
  const { srv, a } = await synced();
  srv.failWrites = true;
  a.state.money.log = [];
  a.sync.push();
  await flush();
  srv.failWrites = false;
  srv.docs.set("m-2027-01", {
    p: JSON.stringify([{ ...entry, n: "newer" }]),
    u: Date.now() + 60000,
  });
  await a.sync.pull();
  await flush();
  assert.equal(a.state.money.log[0].n, "newer");
  assert.notEqual(srv.docs.get("m-2027-01").p, "");
});

test("a blank local state never deletes cloud data", async () => {
  const { srv, a } = await synced();
  a.sync.reset();
  const b = device(srv, blank());
  await b.sync.startSync();
  await flush();
  assert.equal(b.state.money.log.length, 1);
  assert.notEqual(srv.docs.get("m-2027-01").p, "");
});

const day = (v) => ({ days: { "2027-01-01": v }, reports: {}, money: { log: [] }, set: { water: 4 } });
const K = "2027-01-01";
const copy = (v) => JSON.parse(JSON.stringify(v));
async function open(srv, state, extra) {
  const d = device(srv, state, extra);
  await d.sync.startSync();
  await flush();
  return d;
}
async function started(state) {
  disk.clear();
  queued = [];
  const srv = server();
  return { srv, a: await open(srv, state) };
}

test("an unsent edit survives an app restart", async () => {
  const { srv, a } = await started(day({ water: 1 }));
  srv.down = true;
  a.state.days[K].water = 5;
  a.sync.push();
  await flush();
  a.sync.reset();
  srv.down = false;
  const b = await open(srv, copy(a.state));
  assert.equal(b.state.days[K].water, 5);
  assert.equal(JSON.parse(srv.docs.get("d-" + K).p).water, 5);
});

test("a closed device does not bring back a deleted month", async () => {
  const { srv, a } = await started(full());
  const closed = copy(a.state);
  const disk0 = new Map(disk);
  a.state.money.log = [];
  a.sync.push();
  await flush();
  disk.clear();
  disk0.forEach((v, k) => disk.set(k, v));
  const b = await open(srv, closed);
  assert.equal(b.state.money.log.length, 0);
  assert.equal(srv.docs.get("m-2027-01").p, "");
});

test("a clean device takes the cloud's newer value", async () => {
  const { srv, a } = await started(day({ water: 1 }));
  a.sync.reset();
  srv.docs.set("d-" + K, { p: JSON.stringify({ water: 7 }), u: Date.now() + 1000 });
  const b = await open(srv, copy(a.state));
  assert.equal(b.state.days[K].water, 7);
});

test("edits to different fields of one record are both kept", async () => {
  const { srv, a } = await started(day({ water: 1, mood: 0 }));
  a.sync.reset();
  a.state.days[K].water = 5;
  srv.docs.set("d-" + K, { p: JSON.stringify({ water: 1, mood: 4 }), u: Date.now() + 1000 });
  const b = await open(srv, copy(a.state));
  assert.deepEqual(b.state.days[K], { water: 5, mood: 4 });
});

test("a blank day opened offline does not wipe the cloud's day", async () => {
  const { srv, a } = await started(day({ water: 1 }));
  a.sync.reset();
  a.state.days["2027-01-02"] = { water: 0, note: "" };
  srv.docs.set("d-2027-01-02", { p: JSON.stringify({ water: 6, note: "x" }), u: Date.now() + 1000 });
  const b = await open(srv, copy(a.state));
  assert.deepEqual(b.state.days["2027-01-02"], { water: 6, note: "x" });
});

const row = (n) => ({ ...entry, n });
const names = (list) => list.map((e) => e.n).sort().join(",");
const cloud = (srv) => { const p = srv.docs.get("m-2027-01").p; return p ? names(JSON.parse(p)) : ""; };
const remoteWrites = (srv, list) =>
  srv.docs.set("m-2027-01", { p: list.length ? JSON.stringify(list) : "", u: Date.now() + 1000 });
const money = (...n) => ({ days: {}, reports: {}, money: { log: n.map(row) } });
async function save(d) { d.sync.push(); await flush(); }

test("unsent and remote money entries are both kept after a restart", async () => {
  const { srv, a } = await started(money("a"));
  a.sync.reset();
  a.state.money.log.push(row("phone"));
  remoteWrites(srv, [row("a"), row("laptop")]);
  const b = await open(srv, copy(a.state));
  assert.equal(names(b.state.money.log), "a,laptop,phone");
  assert.equal(cloud(srv), "a,laptop,phone");
});

test("an upload does not overwrite entries this device has not seen", async () => {
  const { srv, a } = await started(money("a"));
  remoteWrites(srv, [row("a"), row("laptop")]);
  a.state.money.log.push(row("phone"));
  await save(a);
  assert.equal(cloud(srv), "a,laptop,phone");
  assert.equal(names(a.state.money.log), "a,laptop,phone");
});

test("deleting one entry keeps the other device's new one", async () => {
  const { srv, a } = await started(money("a", "b"));
  remoteWrites(srv, [row("a"), row("b"), row("laptop")]);
  a.state.money.log.splice(0, 1);
  await save(a);
  assert.equal(cloud(srv), "b,laptop");
});

test("clearing a month keeps an entry added elsewhere", async () => {
  const { srv, a } = await started(money("a"));
  remoteWrites(srv, [row("a"), row("laptop")]);
  a.state.money.log = [];
  await save(a);
  assert.equal(cloud(srv), "laptop");
  assert.equal(names(a.state.money.log), "laptop");
});

test("a write that arrived but was not confirmed is not duplicated", async () => {
  const { srv, a } = await started(money("a"));
  a.sync.reset();
  a.state.money.log.push(row("b"));
  remoteWrites(srv, [row("a"), row("b")]);
  const b = await open(srv, copy(a.state));
  assert.equal(names(b.state.money.log), "a,b");
});

test("signing back in on a wiped device does not delete cloud money", async () => {
  const { srv, a } = await started(money("a", "b"));
  a.sync.reset();
  const b = await open(srv, blank());
  b.state.money.log.push(row("c"));
  await save(b);
  assert.equal(cloud(srv), "a,b,c");
});

test("a failed money upload is retried on the next pull", async () => {
  const { srv, a } = await started(money("a"));
  srv.failWrites = true;
  a.state.money.log.push(row("b"));
  await save(a);
  srv.failWrites = false;
  await a.sync.pull();
  await flush();
  assert.equal(cloud(srv), "a,b");
});

/* A device whose storage is full keeps its last good copy on disk. */
test("a change this device could not store is not rolled back after a restart", async () => {
  const { srv, a } = await started(day({ water: 1 }));
  const onDisk = copy(a.state);
  a.sync.reset();
  let full = true;
  const b = device(srv, copy(onDisk), { saveLocal: () => !full, isStored: () => !full });
  srv.docs.set("d-" + K, { p: JSON.stringify({ water: 7 }), u: Date.now() + 1000 });
  await b.sync.startSync();
  await flush();
  assert.equal(b.state.days[K].water, 7);
  b.sync.reset();
  full = false;
  const c = await open(srv, copy(onDisk));
  assert.equal(c.state.days[K].water, 7);
  assert.equal(JSON.parse(srv.docs.get("d-" + K).p).water, 7);
});

test("an upload of an unstored edit is not rolled back after a restart", async () => {
  const { srv, a } = await started(day({ water: 1 }));
  const onDisk = copy(a.state);
  a.sync.reset();
  const b = await open(srv, copy(onDisk), { isStored: () => false });
  b.state.days[K].water = 9;
  await save(b);
  b.sync.reset();
  const c = await open(srv, copy(onDisk));
  assert.equal(c.state.days[K].water, 9);
  assert.equal(JSON.parse(srv.docs.get("d-" + K).p).water, 9);
});
