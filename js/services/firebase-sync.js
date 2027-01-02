/** Firestore shard sync and merge workflow. */
export function createFirebaseSync({
  client,
  getAuth,
  getState,
  setState,
  normalize,
  saveLocal,
  isStored = () => true,
  setStatus,
  afterLoad,
  render,
  isEditing,
  setPending,
}) {
  let sent = {};
  let versions = {};
  let timer = null;
  let poll = null;
  let firstSnapshot = false;
  let subscribed = false;
  let pulling = false;
  let lastUpdate = 0;
  let lastPull = 0;
  let syncListenersBound = false;
  let prevIds = null;
  let pending = {};
  /* Fingerprints of each shard as this device and the server last agreed on it. */
  let synced = {};
  let queue = {};

  function stable(value) {
    return JSON.stringify(value, (k, v) =>
      v && typeof v === "object" && !Array.isArray(v)
        ? Object.keys(v).sort().reduce((o, key) => ((o[key] = v[key]), o), {})
        : v,
    );
  }

  function hash(value) {
    const text = stable(value) || "";
    let h = 2166136261;
    for (let i = 0; i < text.length; i++)
      h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return (h >>> 0).toString(36) + "." + text.length;
  }

  function mark(value) {
    /* Money months are lists: one fingerprint per entry. */
    if (Array.isArray(value)) return value.map(hash);
    const marks = {};
    Object.keys(value).forEach((key) => (marks[key] = hash(value[key])));
    return marks;
  }

  function syncedKey() {
    return "tracker-v1-sync-" + getAuth().uid;
  }

  function saveSynced() {
    /* Never record as synced what is not on disk: a restart would push the old copy back. */
    if (!isStored()) return;
    try {
      localStorage.setItem(syncedKey(), JSON.stringify(synced));
    } catch {
      /* Still held in memory for this session. */
    }
  }

  function isEmpty(v) {
    return !v || (typeof v === "object" && Object.values(v).every(isEmpty));
  }

  /* Entry by entry, so entries added on two devices are both kept. */
  function mergeList(local, remote, base) {
    if (typeof base === "string") {
      /* Saved by the previous version as one fingerprint for the month. */
      if (hash(local) === base) return remote;
      base = null;
    }
    const count = (hashes) =>
      hashes.reduce((o, h) => ((o[h] = (o[h] || 0) + 1), o), {});
    const mine = count(local.map(hash));
    const theirs = count(remote.map(hash));
    const known = count(base || []);
    const out = [];
    const taken = {};
    remote.concat(local).forEach((entry) => {
      const h = hash(entry);
      const l = mine[h] || 0;
      const r = theirs[h] || 0;
      const b = known[h] || 0;
      let want;
      if (l === b) want = r;
      else if (r === b) want = l;
      else if (l > b && r > b) want = Math.max(l, r);
      else if (l < b && r < b) want = Math.min(l, r);
      else want = Math.max(0, l + r - b);
      if ((taken[h] || 0) < want) {
        taken[h] = (taken[h] || 0) + 1;
        out.push(entry);
      }
    });
    return out;
  }

  function monthOf(id) {
    const month = id.slice(2);
    return getState().money.log.filter((entry) => entry.d.slice(0, 7) === month);
  }

  /* Puts a merged month into the state. Returns true if it changed. */
  function setMonth(id, entries) {
    if (stable(monthOf(id)) === stable(entries)) return false;
    const state = getState();
    const month = id.slice(2);
    state.money.log = state.money.log
      .filter((entry) => entry.d.slice(0, 7) !== month)
      .concat(entries);
    return true;
  }

  function redraw() {
    saveLocal();
    if (isEditing()) setPending();
    else render();
  }

  /* A money month is read and merged before it is written. */
  function writeMonth(id, deletedAt) {
    const path = "/users/" + getAuth().uid + "/docs/" + id;
    const job = (queue[id] || Promise.resolve())
      .catch(() => {})
      .then(() =>
        client.request("GET", path).catch((error) => {
          if (error && error.http === 404) return null;
          throw error;
        }),
      )
      .then((doc) => {
        if (!getAuth()) return null;
        const stored = doc && doc.fields.p.stringValue;
        const local = monthOf(id);
        const entries = doc
          ? mergeList(local, stored ? JSON.parse(stored) : [], synced[id])
          : local;
        track();
        const changed = setMonth(id, entries);
        baseline();
        if (changed) redraw();
        const serialized = entries.length ? JSON.stringify(entries) : "";
        const timestamp = Date.now();
        const done = () => {
          synced[id] = mark(entries);
          saveSynced();
          if (deletedAt && pending[id] === deletedAt) {
            delete pending[id];
            savePending();
          }
        };
        sent[id] = serialized;
        if (serialized === stored) return done();
        versions[id] = timestamp;
        return setDocument(id, serialized, timestamp).then(() => {
          done();
          if (timestamp > lastUpdate) lastUpdate = timestamp;
        });
      })
      .catch((error) => {
        delete sent[id];
        sent.__force = true;
        throw error;
      });
    queue[id] = job;
    return job;
  }

  function unchanged(local, base) {
    return stable(mark(local)) === stable(base);
  }

  /* Field by field: a field changed here since the last sync stays,
     everything else comes from the server. */
  function merge(local, remote, base) {
    if (local === undefined) return remote;
    if (Array.isArray(local) || Array.isArray(remote))
      return base && unchanged(local, base) ? remote : local;
    const out = {};
    Object.keys(Object.assign({}, remote, local)).forEach((key) => {
      const known = base && base[key];
      const mine = known
        ? !(key in local) || hash(local[key]) !== known
        : key in local && (!(key in remote) || !isEmpty(local[key]));
      const from = mine ? local : remote;
      if (key in from) out[key] = from[key];
    });
    return out;
  }

  function shardsOf(state) {
    const shards = {};
    const core = Object.assign({}, state);
    delete core.days;
    delete core.reports;
    core.money = Object.assign({}, state.money);
    delete core.money.log;
    shards.core = core;
    Object.keys(state.days).forEach((key) => {
      shards["d-" + key] = state.days[key];
    });
    state.money.log.forEach((entry) => {
      const id = "m-" + entry.d.slice(0, 7);
      (shards[id] = shards[id] || []).push(entry);
    });
    Object.keys(state.reports).forEach((week) => {
      const id = "r-" + week.slice(0, 4);
      (shards[id] = shards[id] || {})[week] = state.reports[week];
    });
    return shards;
  }

  /* Deletes the server has not confirmed yet, kept across restarts. */
  function pendingKey() {
    return "tracker-v1-del-" + getAuth().uid;
  }

  function savePending() {
    try {
      localStorage.setItem(pendingKey(), JSON.stringify(pending));
    } catch {
      /* Still held in memory for this session. */
    }
  }

  function baseline() {
    prevIds = Object.keys(shardsOf(getState()));
  }

  /* A shard that was here a moment ago and is gone now was deleted here.
     Comparing with this session only means a blank state deletes nothing. */
  function track() {
    if (!getAuth() || !prevIds) return;
    const shards = shardsOf(getState());
    prevIds.forEach((id) => {
      if (id !== "core" && !(id in shards)) pending[id] = Date.now();
    });
    Object.keys(pending).forEach((id) => {
      if (id in shards) delete pending[id];
    });
    prevIds = Object.keys(shards);
    savePending();
  }

  function applyRemote(id, serialized) {
    let incoming;
    try {
      incoming = JSON.parse(serialized);
    } catch {
      return false;
    }
    let state = getState();
    const remote = mark(incoming);
    if (id.slice(0, 2) === "m-") {
      const local = monthOf(id);
      /* No entries and no delete here means there is nothing to merge. */
      const entries =
        local.length || pending[id]
          ? mergeList(local, incoming, synced[id])
          : incoming;
      setMonth(id, entries);
      synced[id] = remote;
      if (stable(entries) !== stable(incoming)) sent.__force = true;
      else if (pending[id]) {
        delete pending[id];
        savePending();
      }
      return true;
    }
    /* A device that has never synced takes the server's copy whole. */
    if (Object.keys(synced).length)
      incoming = merge(shardsOf(state)[id], incoming, synced[id]);
    if (id === "core") {
      const merged = Object.assign({}, incoming);
      const moneyLog = state.money.log;
      merged.days = state.days;
      merged.reports = state.reports;
      merged.money = Object.assign({}, incoming.money || {});
      merged.money.log = moneyLog;
      if (
        incoming.money &&
        Array.isArray(incoming.money.log) &&
        incoming.money.log.length
      ) {
        incoming.money.log.forEach((entry) => {
          if (
            !moneyLog.some(
              (item) =>
                item.d === entry.d &&
                item.a === entry.a &&
                item.n === entry.n &&
                item.k === entry.k,
            )
          )
            moneyLog.push(entry);
        });
      }
      setState(normalize(merged));
    } else if (id.slice(0, 2) === "r-") Object.assign(state.reports, incoming);
    else if (id.slice(0, 2) === "d-") state.days[id.slice(2)] = incoming;
    else return false;
    synced[id] = remote;
    return true;
  }

  function onSnapshot(snapshot) {
    const isFirst = !firstSnapshot;
    let dirty = false;
    firstSnapshot = true;
    track();
    const known = Object.keys(synced).length > 0;
    const changes = snapshot.docChanges
      ? snapshot.docChanges()
      : snapshot.docs.map((doc) => ({ type: "added", doc }));
    changes.forEach((change) => {
      let state = getState();
      const doc = change.doc;
      const id = doc.id;
      const value = doc.data() || {};
      if (id.slice(0, 2) === "m-" && change.type === "removed") {
        /* Cleared elsewhere: drop what both had, keep what only we have. */
        const entries = mergeList(monthOf(id), [], synced[id]);
        if (setMonth(id, entries)) dirty = true;
        synced[id] = [];
        delete sent[id];
        if (entries.length) sent.__force = true;
        else if (pending[id]) {
          delete pending[id];
          savePending();
        }
        versions[id] = value.t || 0;
        return;
      }
      if (pending[id] && id.slice(0, 2) !== "m-") {
        if (change.type !== "removed" && !(value.t > pending[id])) return;
        delete pending[id];
        savePending();
      }
      if (change.type === "removed" && known) {
        const local = shardsOf(state)[id];
        if (local === undefined) delete synced[id];
        /* Never synced or edited since: keep it, the push sends it back. */
        else if (!synced[id] || !unchanged(local, synced[id])) delete sent[id];
        else {
          const key = id.slice(2);
          if (id.slice(0, 2) === "d-") delete state.days[key];
          else if (id.slice(0, 2) === "r-")
            Object.keys(state.reports).forEach((week) => {
              if (week.slice(0, 4) === key) delete state.reports[week];
            });
          delete synced[id];
          delete sent[id];
          versions[id] = value.t || 0;
          dirty = true;
        }
        return;
      }
      if (change.type === "removed") {
        /* Report shards: only if this session already had them,
           so unsynced reports are never dropped after a restart. */
        const older = versions[id] && versions[id] < (value.t || 0);
        const kind = id.slice(0, 2);
        if (older && kind === "r-") {
          Object.keys(state.reports).forEach((week) => {
              if (week.slice(0, 4) === id.slice(2)) delete state.reports[week];
            });
          delete sent[id];
          versions[id] = value.t;
          dirty = true;
          return;
        }
        if (
          id.slice(0, 2) === "d-" &&
          state.days[id.slice(2)] &&
          (!versions[id] || versions[id] < (value.t || 0))
        ) {
          delete state.days[id.slice(2)];
          delete sent[id];
          versions[id] = value.t || 0;
          dirty = true;
        }
        return;
      }
      if (value.j === undefined || sent[id] === value.j) return;
      if (versions[id] && value.t && value.t < versions[id]) return;
      if (applyRemote(id, value.j)) {
        sent[id] = value.j;
        versions[id] = value.t || 0;
        dirty = true;
      }
    });
    if (dirty) saveLocal();
    saveSynced();
    baseline();
    if (isFirst || sent.__force || Object.keys(pending).length) {
      delete sent.__force;
      push();
    }
    setStatus("Synced across your devices");
    afterLoad();
    if (dirty) {
      if (isEditing()) setPending();
      else render();
    }
  }

  function setDocument(id, serialized, timestamp) {
    const auth = getAuth();
    return client.request("PATCH", "/users/" + auth.uid + "/docs/" + id, {
      fields: {
        p: { stringValue: serialized },
        u: { integerValue: String(timestamp) },
      },
    });
  }

  function errorStatus(error) {
    return error && error.http === 403
      ? "Sync was refused by the server."
      : "Sync paused. Saved on this device.";
  }

  function push() {
    track();
    if (!getAuth() || !subscribed) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!getAuth() || !subscribed) return;
      const shards = shardsOf(getState());
      const jobs = [];
      Object.keys(shards).forEach((id) => {
        const serialized = JSON.stringify(shards[id]);
        if (sent[id] === serialized) return;
        sent[id] = serialized;
        if (id.slice(0, 2) === "m-") {
          jobs.push(writeMonth(id));
          return;
        }
        const timestamp = Date.now();
        versions[id] = timestamp;
        jobs.push(
          setDocument(id, serialized, timestamp).then(
            () => {
              synced[id] = mark(JSON.parse(serialized));
              saveSynced();
              if (timestamp > lastUpdate) lastUpdate = timestamp;
            },
            (error) => {
              delete sent[id];
              throw error;
            },
          ),
        );
      });
      Object.keys(pending).forEach((id) => {
        delete sent[id];
        const deletedAt = pending[id];
        if (id.slice(0, 2) === "m-") {
          jobs.push(writeMonth(id, deletedAt));
          return;
        }
        const timestamp = Date.now();
        versions[id] = timestamp;
        jobs.push(
          setDocument(id, "", timestamp).then(() => {
            delete synced[id];
            saveSynced();
            if (pending[id] !== deletedAt) return;
            delete pending[id];
            savePending();
          }),
        );
      });
      if (!jobs.length) return;
      Promise.all(jobs).then(
        () => setStatus("Synced across your devices"),
        (error) => setStatus(errorStatus(error)),
      );
    }, 4000);
  }

  function pull() {
    const auth = getAuth();
    if (!auth || pulling) return Promise.resolve();
    pulling = true;
    const since = Math.max(0, lastUpdate - 300000);
    return client
      .request("POST", "/users/" + auth.uid + ":runQuery", {
        structuredQuery: {
          from: [{ collectionId: "docs" }],
          where: {
            fieldFilter: {
              field: { fieldPath: "u" },
              op: "GREATER_THAN",
              value: { integerValue: String(since) },
            },
          },
          orderBy: [{ field: { fieldPath: "u" }, direction: "ASCENDING" }],
        },
      })
      .then((rows) => {
        const list = [];
        (rows || []).forEach((row) => {
          const document = row.document;
          if (!document) return;
          const fields = document.fields || {};
          const id = document.name.split("/").pop();
          const serialized = fields.p && fields.p.stringValue;
          const timestamp = fields.u && +fields.u.integerValue;
          if (serialized === undefined || !(timestamp >= 0)) return;
          if (timestamp > lastUpdate) lastUpdate = timestamp;
          list.push({
            type: serialized === "" ? "removed" : "added",
            doc: { id, data: () => ({ j: serialized, t: timestamp }) },
          });
        });
        subscribed = true;
        lastPull = Date.now();
        onSnapshot({ docChanges: () => list });
      })
      .catch((error) => setStatus(errorStatus(error)))
      .then(() => {
        pulling = false;
      });
  }

  function startSync() {
    clearInterval(poll);
    try {
      pending = JSON.parse(localStorage.getItem(pendingKey())) || {};
    } catch {
      pending = {};
    }
    try {
      synced = JSON.parse(localStorage.getItem(syncedKey())) || {};
    } catch {
      synced = {};
    }
    /* A blank device has synced nothing, whatever an older record says. */
    const state = getState();
    if (
      !Object.keys(state.days).length &&
      !state.money.log.length &&
      !Object.keys(pending).length
    )
      synced = {};
    baseline();
    poll = setInterval(() => {
      if (!document.hidden) pull();
    }, 180000);
    if (!syncListenersBound) {
      syncListenersBound = true;
      const refresh = () => {
        if (getAuth() && !document.hidden && Date.now() - lastPull > 30000)
          pull();
      };
      document.addEventListener("visibilitychange", refresh);
      window.addEventListener("focus", refresh);
    }
    return pull();
  }

  function syncNow() {
    setStatus("Syncing...");
    return pull().then(() => push());
  }

  function initialize() {
    afterLoad();
    if (!getAuth()) {
      setStatus("Saved on this device only");
      return Promise.resolve();
    }
    setStatus("Connecting...");
    startSync();
    return Promise.resolve();
  }

  function reset() {
    clearInterval(poll);
    clearTimeout(timer);
    subscribed = false;
    firstSnapshot = false;
    pulling = false;
    sent = {};
    versions = {};
    prevIds = null;
    pending = {};
    synced = {};
    queue = {};
    lastUpdate = 0;
    lastPull = 0;
  }

  return { initialize, push, pull, startSync, syncNow, reset };
}
