import assert from "node:assert/strict";
import { buildGameRecord, maybeSaveGameRecord } from "./game-record.mjs";

let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log("ok -", name); };
const tick = () => new Promise((r) => setTimeout(r, 0));

const state = () => ({
  teamId: "T1", teamName: "Sluggers", gameDate: "2026-06-03", gameTime: "18:30", opponentName: "Hawks", isHome: true,
  location: { city: "Prince George", ballpark: "Nechako", field: "Field 2" },
  usRuns: [0, 2, 1, 0, 0], themRuns: [1, 0, 0, 0, 0],
  lineup: [{ id: "p1", name: "Jordan", number: 22, pos: "SS" }, { id: "p2", name: "Sam", number: 7 }],
  spares: [{ id: "p3", name: "Lee", number: 3, pos: "OF" }],
  ourStats: { p1: { AB: 3, H: 2, "2B": 1, HR: 0, BB: 1, R: 2, RBI: 1 }, p2: { AB: 0, BB: 0 }, p3: { AB: 1, H: 0 } },
  paLedger: [{ id: "p1", outcome: "1B", rbi: 1, adr: undefined, xbs: ["p2"] }, { id: "p3", outcome: "K" }],
  spray: [{ id: "p1", x: 120.4, y: 40, c: "hit", o: "1B" }],
  leagueId: "L1", divisionId: "D1", scheduleGameId: "S9", myScheduleId: null, tournamentId: null,
});

const hasUndefined = (v) => v === undefined || (v && typeof v === "object" && Object.values(v).some(hasUndefined));
const hasNestedArray = (v) => Array.isArray(v) ? v.some((x) => Array.isArray(x) || hasNestedArray(x)) : v && typeof v === "object" ? Object.values(v).some(hasNestedArray) : false;

await t("record has score, line score, result, lineup order and subs", () => {
  const r = buildGameRecord(state());
  assert.equal(r.runsFor, 3); assert.equal(r.runsAgainst, 1); assert.equal(r.result, "W");
  assert.deepEqual(r.lineScore, { us: [0, 2, 1, 0, 0], them: [1, 0, 0, 0, 0] });
  assert.deepEqual(r.lineup.map((p) => p.id), ["p1", "p2"]);
  assert.equal(r.lineup[0].pos, "SS"); assert.equal(r.lineup[1].pos, "");
  assert.equal(r.lineup[0].number, "22");
  assert.deepEqual(r.spares.map((p) => p.name), ["Lee"]);
});

await t("playerStats keeps only players who batted and includes 2B/3B/HR columns", () => {
  const r = buildGameRecord(state());
  assert.deepEqual(r.playerStats.map((p) => p.id), ["p1", "p3"]);
  assert.equal(r.playerStats[0]["2B"], 1); assert.equal(r.playerStats[0]["3B"], 0); assert.equal(r.playerStats[0].HR, 0);
  assert.equal(r.playerStats[0].name, "Jordan");
});

await t("result is L and T correctly", () => {
  const s = state(); s.usRuns = [0]; s.themRuns = [4];
  assert.equal(buildGameRecord(s).result, "L");
  s.usRuns = [2]; s.themRuns = [2];
  assert.equal(buildGameRecord(s).result, "T");
});

await t("record is Firestore-safe: no undefined, no nested arrays, ledger fields default", () => {
  const r = buildGameRecord(state());
  assert.equal(hasUndefined(r), false);
  assert.equal(hasNestedArray(r), false);
  assert.deepEqual(r.paLedger[0], { id: "p1", outcome: "1B", rbi: 1, adr: 0, xbs: ["p2"] });
  assert.deepEqual(r.paLedger[1], { id: "p3", outcome: "K", rbi: 0, adr: 0, xbs: [] });
  assert.equal(r.spray[0].x, 120.4);
});

await t("empty/missing inputs do not throw (manual entry game)", () => {
  const r = buildGameRecord({ teamId: "T1", isHome: false });
  assert.equal(r.runsFor, 0); assert.equal(r.result, "T"); assert.equal(r.opponentName, "Opponent");
  assert.deepEqual(r.playerStats, []); assert.equal(r.leagueId, null); assert.equal(hasUndefined(r), false);
});

await t("links are carried through; non-league game has nulls", () => {
  const r = buildGameRecord(state());
  assert.equal(r.leagueId, "L1"); assert.equal(r.scheduleGameId, "S9"); assert.equal(r.tournamentId, null);
  const s = state(); s.leagueId = undefined; s.scheduleGameId = "";
  const r2 = buildGameRecord(s); assert.equal(r2.leagueId, null); assert.equal(r2.scheduleGameId, null);
});

await t("1 game = 1 write with a stable id, even if called many times; mid-game writes nothing", async () => {
  const ref = { id: null, done: false }; const writes = []; let k = 0;
  const args = (ended) => ({ ended, teamId: "T1", ref, getState: state, write: async (id, rec) => { writes.push({ id, rec }); }, makeId: () => "g" + ++k });
  maybeSaveGameRecord(args(false)); await tick();
  assert.equal(writes.length, 0);
  maybeSaveGameRecord(args(true)); maybeSaveGameRecord(args(true)); await tick();
  maybeSaveGameRecord(args(true)); maybeSaveGameRecord(args(true)); await tick();
  assert.equal(writes.length, 1); assert.equal(writes[0].id, "g1"); assert.equal(writes[0].rec.runsFor, 3);
});

await t("a new game after the old one gets a new id and writes again", async () => {
  const ref = { id: null, done: false }; const ids = []; let k = 0;
  const a = (ended) => ({ ended, teamId: "T1", ref, getState: state, write: async (id) => { ids.push(id); }, makeId: () => "g" + ++k });
  maybeSaveGameRecord(a(true)); await tick();
  maybeSaveGameRecord(a(false)); maybeSaveGameRecord(a(true)); await tick();
  assert.deepEqual(ids, ["g1", "g2"]);
});

await t("a failed write reports the error, never throws, and retries with the SAME id", async () => {
  const ref = { id: null, done: false }; const errs = []; const ids = []; let fail = true;
  const a = () => ({ ended: true, teamId: "T1", ref, getState: state, makeId: () => "gX", onError: (e) => errs.push(String(e.message)),
    write: async (id) => { ids.push(id); if (fail) throw new Error("permission-denied"); } });
  maybeSaveGameRecord(a()); await tick();
  assert.deepEqual(errs, ["permission-denied"]);
  fail = false; maybeSaveGameRecord(a()); await tick();
  assert.deepEqual(ids, ["gX", "gX"]); assert.equal(ref.done, true);
  maybeSaveGameRecord(a()); await tick(); assert.equal(ids.length, 2);
});

await t("a throwing getState or write is swallowed (cannot break scoring)", async () => {
  const ref = { id: null, done: false }; const errs = [];
  maybeSaveGameRecord({ ended: true, teamId: "T1", ref, getState: () => { throw new Error("boom"); }, write: async () => {}, makeId: () => "g", onError: (e) => errs.push(e.message) });
  assert.deepEqual(errs, ["boom"]);
  maybeSaveGameRecord({ ended: true, teamId: "T1", ref: { id: null }, getState: state, write: () => { throw new Error("sync-throw"); }, makeId: () => "g", onError: (e) => errs.push(e.message) });
  assert.deepEqual(errs, ["boom", "sync-throw"]);
});

await t("a courtesy runner who only scored is kept in playerStats with no at-bat", () => {
  const st = state(); st.ourStats = { ...st.ourStats, p2: { AB: 0, BB: 0, R: 1 } };
  const r = buildGameRecord(st); const row = r.playerStats.find((x) => x.id === "p2");
  assert.ok(row); assert.equal(row.AB, 0); assert.equal(row.R, 1);
});
await t("no team = no write", async () => {
  const w = []; maybeSaveGameRecord({ ended: true, teamId: "", ref: { id: null }, getState: state, write: async (...a) => w.push(a), makeId: () => "g" });
  await tick(); assert.equal(w.length, 0);
});

await t("a player whose only plate appearance was a sac fly is kept, with SF saved", () => {
  const s = state();
  s.lineup = [...s.lineup, { id: "p9", name: "Flyer", number: 9 }];
  s.ourStats = { ...s.ourStats, p9: { AB: 0, H: 0, BB: 0, R: 0, RBI: 1, SF: 1 } };
  const row = buildGameRecord(s).playerStats.find((p) => p.id === "p9");
  assert.ok(row); assert.equal(row.SF, 1); assert.equal(row.SH, 0); assert.equal(row.RBI, 1);
});

console.log(`\n${n} tests passed`);
