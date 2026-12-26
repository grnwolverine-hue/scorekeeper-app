import assert from "node:assert/strict";
import * as G from "./game-lineups.mjs";
let n = 0; const t = async (name, f) => { await f(); n++; };
const P = (name, number, pos) => ({ id: name, name, number, pos }), A = [P("Ann", 1, "SS"), P("Bo", 2, "—")];
const fb = (DB) => ({ db: null, doc: (_, ...p) => p.join("/"), getDoc: async (r) => ({ exists: () => r in DB, data: () => DB[r] && structuredClone(DB[r]) }), setDoc: async (r, v) => { if (DB.fail && r.startsWith(DB.fail)) throw new Error("no"); DB[r] = { ...DB[r], ...v }; } });
await t("status compares what matters", () => {
  assert.equal(G.lineupStatus([], A), "none"); assert.equal(G.lineupStatus(undefined, A), "none"); assert.equal(G.lineupStatus([{ name: "Ann", number: "1", pos: "SS" }, { name: "Bo", number: 2, pos: "" }], A), "sent");
  assert.equal(G.lineupStatus([A[1], A[0]], A), "changed"); assert.equal(G.lineupStatus(A, [P("Ann", 1, "2B"), A[1]]), "changed");
});
await t("league send writes only our side, whichever side that is; already sent is skipped", async () => {
  const DB = { "teams/me": { lineup: A, spares: [P("Cy", 3, "LF")] }, "leagues/l/schedule/g": { homeTeamId: "x", awayTeamId: "me", homeLineup: [P("Z", 9, "P")] } }, game = { kind: "league", leagueId: "l", id: "g" };
  const r = await G.sendGameLineup(fb(DB), { teamId: "me", game, bench: "Al", now: 5, today: "2026-07-10" }); assert.equal(r.status, "sent"); const g = DB["leagues/l/schedule/g"];
  assert.deepEqual([g.awayLineup.map((p) => p.name), g.homeLineup.length, g.awayLineup[1].pos], [["Ann", "Bo"], 1, ""]); const m = DB["teams/me"]; assert.deepEqual([m.lineupsSent.league_l_g.at, m.lineupsSent.league_l_g.spares[0].name, m.lineupShare], [5, "Cy", { bench: "Al", date: "2026-07-10" }]);
  assert.equal((await G.sendGameLineup(fb(DB), { teamId: "me", game, onlyIfNeeded: true })).status, "already"); assert.equal((await G.sendGameLineup(fb(DB), { teamId: "me", game, lineup: [A[0]], onlyIfNeeded: true })).status, "sent"); assert.equal(DB["leagues/l/schedule/g"].awayLineup.length, 1);
  assert.equal((await G.sendGameLineup(fb(DB), { teamId: "other", game, lineup: A })).status, "gone"); assert.equal((await G.sendGameLineup(fb(DB), { teamId: "none", game })).status, "empty");
});
await t("league: failing to save the time doesn't lose the lineup, failing to save the lineup is an error", async () => {
  const DB = { fail: "teams", "teams/me": { lineup: A }, "leagues/l/schedule/g": { homeTeamId: "me" } }, game = { kind: "league", leagueId: "l", id: "g" }; const was = console.error; console.error = () => {};
  assert.equal((await G.sendGameLineup(fb(DB), { teamId: "me", game })).status, "sent"); console.error = was; DB.fail = "leagues"; await assert.rejects(G.sendGameLineup(fb(DB), { teamId: "me", game }));
});
await t("tournament send goes on our own team doc, oldest games drop off", async () => {
  const old = Object.fromEntries(Array.from({ length: 8 }, (_, i) => ["k" + i, { at: i + 1, lineup: A }])), DB = { "teams/me": { lineup: A, lineupsSent: old } }, game = { kind: "tournament", tournamentId: "t", id: "G1" };
  assert.equal((await G.sendGameLineup(fb(DB), { teamId: "me", game, now: 99 })).status, "sent"); const m = DB["teams/me"].lineupsSent; assert.equal(Object.keys(m).length, 8); assert.ok(m.tour_t_G1 && !m.k0 && m.k1); assert.equal(DB["teams/me"].lineupShare, undefined);
  assert.equal((await G.sendGameLineup(fb(DB), { teamId: "me", game, onlyIfNeeded: true })).status, "already");
});
await t("contact: only what the manager picked, and only when it's usable", () => {
  const d = { managerPhone: "(250) 555-0100", managerEmail: "a@b.ca" }; assert.equal(G.contactOf(d), null, "an old phone number isn't shown until the manager says so"); assert.equal(G.contactOf({ ...d, contactBy: "none" }), null);
  assert.deepEqual(G.contactOf({ ...d, contactBy: "text" }), { by: "text", value: "(250) 555-0100", to: "2505550100" }); assert.equal(G.contactOf({ managerPhone: "+1 250-555-0100", contactBy: "call" }).to, "+12505550100"); assert.equal(G.contactOf({ ...d, contactBy: "email" }).to, "a@b.ca");
  assert.equal(G.contactOf({ contactBy: "text", managerPhone: "12" }), null); assert.ok(G.contactProblem({ contactBy: "email", managerEmail: "x" })); assert.equal(G.contactProblem({ contactBy: "none" }), null); assert.equal(G.contactProblem({}), null);
  assert.equal(G.smsHref("250", "a b\nhttps://x/?l=1"), "sms:250?body=a%20b%0Ahttps%3A%2F%2Fx%2F%3Fl%3D1"); assert.ok(G.smsHref("250", "a", "iPhone").startsWith("sms:250&body="));
});
await t("Messenger: whatever a manager pastes", () => {
  for (const [v, want] of [["bea.boss", "bea.boss"], [" @bea.boss ", "bea.boss"], ["https://m.me/bea.boss", "bea.boss"], ["m.me/bea.boss?ref=x", "bea.boss"], ["https://www.facebook.com/bea.boss/", "bea.boss"], ["https://m.facebook.com/bea.boss?mibextid=abc", "bea.boss"], ["facebook.com/profile.php?id=100012345", "100012345"], ["https://www.messenger.com/t/100012345/", "100012345"], ["https://www.facebook.com/people/Bea-Boss/100012345/", "100012345"],
    ["", null], ["Bea Boss", null], ["https://www.facebook.com/share/1AbCdEf/", null], ["https://www.facebook.com/groups/slopitch", null], ["https://evil.example/bea", null], ["facebook.com", null], ["https://facebook.com/", null], ["bea@x.com", null], ["..", null]]) assert.equal(G.messengerId(v), want, v);
  assert.deepEqual(G.contactOf({ contactBy: "messenger", managerMessenger: "fb.com/bea.boss" }), { by: "messenger", value: "bea.boss", to: "bea.boss" }); assert.equal(G.messengerHref("bea.boss"), "https://m.me/bea.boss");
  assert.ok(G.contactProblem({ contactBy: "messenger" }).startsWith("Add your Facebook")); assert.ok(G.contactProblem({ contactBy: "messenger", managerMessenger: "Bea Boss" }).startsWith("That doesn't")); assert.equal(G.contactProblem({ contactBy: "messenger", managerMessenger: "bea.boss" }), null);
  assert.deepEqual(G.CONTACT_WAYS.map(([k]) => k), ["email", "text", "messenger", "none"]); assert.deepEqual([G.contactLabel("call"), G.contactLabel("messenger"), G.contactLabel("")], ["Call", "Messenger", ""]);
});
await t("opponent ids and keys", () => {
  assert.deepEqual(G.withOpponentIds([{ opp: " moose " }, { opp: "Seed 1" }], { m: "Moose" }).map((r) => r.oppTeamId), ["m", null]); assert.equal(G.gameLineupKey({ kind: "league", id: "g" }), null); assert.equal(G.gameLineupKey({ kind: "manual", id: "u" }), null); assert.equal(G.gameLineupKey(null), null);
});
console.log(`${n} tests passed`);
