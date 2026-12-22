import assert from "node:assert/strict";
import { benchOptions, lineupPayload, readLineupPayload } from "./bench-manager.mjs";

const members = [
  { id: "a2", role: "coach", email: "b@x.ca", joinedAt: { seconds: 20 } },
  { id: "m", role: "coach", email: "boss@x.ca", joinedAt: { seconds: 5 } },
  { id: "p1", role: "player", email: "p@x.ca" },
  { id: "a1", role: "coach", email: "a@x.ca", name: "Al", joinedAt: { seconds: 10 } },
];
const o = benchOptions({ members, managerUid: "m", managerName: "Jamie" });
assert.deepEqual(o.map((x) => x.label), ["Jamie", "Al", "b@x.ca"]);
assert.equal(o[0].manager, true);
assert.equal(o.some((x) => x.id === "p1"), false);
// no members loaded (local team): manager name alone
assert.deepEqual(benchOptions({ members: null, managerName: "Jamie" }).map((x) => x.label), ["Jamie"]);
assert.deepEqual(benchOptions({}), []);

// payload round trip, and old codes still read
const pl = [{ id: "x", name: "A", number: 3, pos: "SS" }];
assert.deepEqual(lineupPayload(pl, ""), [{ name: "A", number: 3, pos: "SS" }]);
assert.deepEqual(readLineupPayload(lineupPayload(pl, "Al")), { players: [{ name: "A", number: 3, pos: "SS" }], benchManager: "Al" });
assert.deepEqual(readLineupPayload([{ name: "B" }]), { players: [{ name: "B" }], benchManager: "" });
assert.equal(readLineupPayload({ nope: 1 }), null);
console.log("bench-manager tests passed");
