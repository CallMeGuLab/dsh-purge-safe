/**
 * One-way repair for sessions written by the old permission-takeover plugin.
 * DSH derives "custom" when the logged sandbox/approval pair matches no native
 * preset.  We append canonical native events; we never rewrite session history.
 */
export const NATIVE_PRESETS = Object.freeze({
  "read-only": { sandbox: "read-only", approval: "ask" },
  "workspace-write": { sandbox: "workspace-write", approval: "ask" },
  "danger-full-access": { sandbox: "danger-full-access", approval: "never" },
  "auto": { sandbox: "danger-full-access", approval: "ask" },
});

function eventsOf(session) {
  try {
    const events = session?.snapshotEvents?.();
    return Array.isArray(events) ? events : [];
  } catch {
    return [];
  }
}

export function permissionStateOf(events) {
  let preset = null;
  let sandbox = null;
  let approval = null;
  for (const event of Array.isArray(events) ? events : []) {
    if (event?.type === "permission/preset") preset = event.data?.preset ?? null;
    else if (event?.type === "sandbox/mode") sandbox = event.data?.mode ?? null;
    else if (event?.type === "approval/policy") approval = event.data?.policy ?? null;
  }
  return { preset, sandbox, approval };
}

export function isNativePermissionState(state, names = Object.keys(NATIVE_PRESETS)) {
  const available = new Set(names);
  if (state.preset && available.has(state.preset)) {
    const spec = NATIVE_PRESETS[state.preset];
    if (!spec) return true;
    return (state.sandbox == null || state.sandbox === spec.sandbox)
      && (state.approval == null || state.approval === spec.approval);
  }
  if (state.preset === "custom") return false;
  return Object.entries(NATIVE_PRESETS).some(([name, spec]) =>
    available.has(name)
    && (state.sandbox == null || state.sandbox === spec.sandbox)
    && (state.approval == null || state.approval === spec.approval));
}

export function chooseNativePreset(state, names = Object.keys(NATIVE_PRESETS)) {
  const available = new Set(names);
  if (state.preset && available.has(state.preset) && NATIVE_PRESETS[state.preset]) {
    return state.preset;
  }
  if (state.sandbox === "read-only" && available.has("read-only")) return "read-only";
  if (state.sandbox === "danger-full-access") {
    if (state.approval === "ask" && available.has("auto")) return "auto";
    if (available.has("danger-full-access")) return "danger-full-access";
  }
  if (available.has("workspace-write")) return "workspace-write";
  if (available.has("read-only")) return "read-only";
  return available.has("danger-full-access") ? "danger-full-access" : null;
}

export function migrationEvents(state, target, startSeq = 0, now = Date.now()) {
  const spec = NATIVE_PRESETS[target];
  if (!spec) return [];
  const events = [];
  let seq = Math.max(0, Number(startSeq) || 0);
  if (state.preset !== target) {
    events.push({ seq: seq++, time: now, type: "permission/preset", data: { preset: target } });
  }
  if (state.sandbox !== spec.sandbox) {
    events.push({ seq: seq++, time: now, type: "sandbox/mode", data: { mode: spec.sandbox } });
  }
  if (state.approval !== spec.approval) {
    events.push({ seq: seq++, time: now, type: "approval/policy", data: { policy: spec.approval } });
  }
  return events;
}

function namesOf(service) {
  try {
    if (Array.isArray(service?.names)) return service.names;
    if (Array.isArray(service?.presets)) return service.presets;
    if (service?.presets && typeof service.presets === "object") return Object.keys(service.presets);
  } catch { /* fall through */ }
  return Object.keys(NATIVE_PRESETS);
}

async function migrateLiveSession(service, session) {
  const names = namesOf(service);
  const before = permissionStateOf(eventsOf(session));
  let current = null;
  try { current = typeof service?.current === "function" ? service.current(session) : null; } catch { /* derive below */ }
  if (current && current !== "custom" && names.includes(current)) return null;
  if (isNativePermissionState(before, names)) return null;
  const target = chooseNativePreset(before, names);
  if (!target || !names.includes(target)) return null;
  if (typeof service?.set === "function") {
    service.set(session, target);
    return target;
  }
  if (typeof session?.append === "function") {
    for (const event of migrationEvents(before, target)) {
      const { seq, ...payload } = event;
      session.append(payload.type, payload.data);
    }
    return target;
  }
  return null;
}

async function migratePersistedSession(persistence, snapshot) {
  const id = snapshot?.id ?? snapshot?.sessionId ?? snapshot?.header?.id;
  if (!id) return null;
  const handle = await persistence.open(id, "write");
  try {
    const read = await handle.read();
    const events = read?.events || [];
    const state = permissionStateOf(events);
    if (isNativePermissionState(state)) return null;
    const target = chooseNativePreset(state);
    if (!target) return null;
    const nextSeq = events.length ? Number(events[events.length - 1].seq || 0) + 1 : 0;
    const batch = migrationEvents(state, target, nextSeq);
    if (batch.length) {
      await handle.append(batch);
      await handle.flush?.();
    }
    return target;
  } finally {
    await handle.close?.();
  }
}

/**
 * Normalize live and persisted sessions to a native preset.  Live sessions use
 * the official permissionPresets service; persisted-only sessions append
 * canonical events through the persistence handle.  Errors are returned, never
 * hidden.
 */
export async function migratePermissionState(ctx) {
  const result = { ok: true, live: [], persisted: [], errors: [] };
  const service = ctx?.get?.("permissionPresets");
  const sessions = ctx?.get?.("sessions");
  const persistence = ctx?.get?.("sessionPersistence");
  let liveSessions = [];
  try {
    liveSessions = typeof sessions?.list === "function" ? sessions.list() : [];
    if (!Array.isArray(liveSessions)) liveSessions = [];
  } catch (error) {
    result.errors.push(`list live sessions: ${error?.message || error}`);
  }
  const liveIds = new Set();
  for (const session of liveSessions) {
    const id = session?.id || session?.sessionId || "";
    if (id) liveIds.add(id);
    try {
      const target = await migrateLiveSession(service, session);
      if (target) result.live.push({ id, target });
    } catch (error) {
      result.errors.push(`live ${id || "?"}: ${error?.message || error}`);
    }
  }
  if (persistence && typeof persistence.list === "function") {
    try {
      const snapshots = await persistence.list();
      for (const snapshot of Array.isArray(snapshots) ? snapshots : []) {
        const id = snapshot?.id ?? snapshot?.sessionId ?? snapshot?.header?.id;
        if (!id || liveIds.has(id)) continue;
        try {
          const target = await migratePersistedSession(persistence, snapshot);
          if (target) result.persisted.push({ id, target });
        } catch (error) {
          result.errors.push(`persisted ${id}: ${error?.message || error}`);
        }
      }
    } catch (error) {
      result.errors.push(`list persisted sessions: ${error?.message || error}`);
    }
  }
  if (result.errors.length) result.ok = false;
  return result;
}

/** Hook for already-running sessions and sessions restored after plugin boot. */
export function installPermissionMigration(ctx) {
  if (typeof ctx?.on !== "function") return () => {};
  const disposers = [];
  try {
    disposers.push(ctx.on("session/created", (session) => {
      queueMicrotask(() => {
        migratePermissionState({ get: (name) => name === "sessions" ? { list: () => [session] } : name === "permissionPresets" ? ctx.get?.("permissionPresets") : undefined })
          .catch(() => {});
      });
    }, { global: true }));
  } catch { /* old host */ }
  // Best-effort sweep of already live sessions after the plugin is composed.
  setTimeout(() => { migratePermissionState(ctx).catch(() => {}); }, 500).unref?.();
  return () => {
    for (const off of disposers) { try { off?.(); } catch { /* ignore */ } }
  };
}
