import assert from "node:assert/strict";
import {
  NATIVE_PRESETS,
  chooseNativePreset,
  isNativePermissionState,
  migrationEvents,
  permissionStateOf,
} from "../lib/permission-migrate.js";

const cases = [];
assert.deepEqual(NATIVE_PRESETS["workspace-write"], { sandbox: "workspace-write", approval: "ask" });
assert.equal(isNativePermissionState({ preset: "workspace-write", sandbox: "workspace-write", approval: "ask" }), true);
assert.equal(isNativePermissionState({ preset: "workspace-write", sandbox: "danger-full-access", approval: "ask" }), false);
assert.equal(chooseNativePreset({ preset: null, sandbox: "danger-full-access", approval: "ask" }, ["read-only", "workspace-write", "danger-full-access", "auto"]), "auto");
assert.equal(chooseNativePreset({ preset: "custom", sandbox: "danger-full-access", approval: "ask" }, ["read-only", "workspace-write", "danger-full-access"]), "danger-full-access");
assert.equal(chooseNativePreset({ preset: "custom", sandbox: "workspace-write", approval: "never" }), "workspace-write");
const events = migrationEvents({ preset: "custom", sandbox: "danger-full-access", approval: "ask" }, "danger-full-access", 10);
assert.deepEqual(events.map((e) => e.type), ["permission/preset", "approval/policy"]);
assert.equal(events[0].seq, 10);
assert.equal(permissionStateOf(events).preset, "danger-full-access");
cases.push("native preset derivation and canonical migration events");

const fake = {
  names: Object.keys(NATIVE_PRESETS),
  current: () => "custom",
  set(session, target) { session.target = target; },
};
const session = { id: "old", snapshotEvents: () => [
  { type: "permission/preset", data: { preset: "custom" } },
  { type: "sandbox/mode", data: { mode: "workspace-write" } },
  { type: "approval/policy", data: { policy: "never" } },
] };
const { migratePermissionState } = await import("../lib/permission-migrate.js");
const result = await migratePermissionState({
  get(name) {
    if (name === "permissionPresets") return fake;
    if (name === "sessions") return { list: () => [session] };
    return undefined;
  },
});
assert.equal(result.ok, true);
assert.deepEqual(result.live, [{ id: "old", target: "workspace-write" }]);
assert.equal(session.target, "workspace-write");
cases.push("old live session is migrated through permissionPresets.set");

for (const [i, name] of cases.entries()) console.log(`ok ${i + 1} - ${name}`);
console.log(`${cases.length} passed`);
