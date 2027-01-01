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

function device(client, state) {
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
