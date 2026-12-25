import assert from "node:assert/strict";
import fs from "node:fs";
import { LEAGUE_TEAM_PRICES, OVERCAP, leagueTier, leagueTeamPrice, overCapDue, seasonKey, currentRosterLock, rosterRows, dollars } from "./league-billing.mjs";

assert.equal(leagueTeamPrice("core", true), 6000);
assert.equal(leagueTeamPrice("core", false), 10000);
assert.equal(leagueTeamPrice("pro", true), 9000);
assert.equal(leagueTeamPrice("pro", false), 15000);
assert.equal(leagueTier({ billing: { tier: "pro" } }), "pro");
assert.equal(leagueTier({}), "core");
assert.deepEqual(overCapDue({ a: 22, b: 20, c: 25 }, {}), { due: { a: 2, c: 5 }, players: 7, amount: 7000 });
assert.deepEqual(overCapDue({ a: 23, b: 21 }, { a: 2 }), { due: { a: 1, b: 1 }, players: 2, amount: 2000 });
assert.equal(seasonKey({ activeSeasonId: "s1" }), "s1");
assert.equal(seasonKey({ activeSeasonId: "a.b" }), "default");
assert.equal(currentRosterLock({ activeSeasonId: "s1", rosterLocks: { s1: { players: 3 } } }).players, 3);
assert.equal(currentRosterLock({ activeSeasonId: "s2", rosterLocks: { s1: { players: 3 } } }), null);
const rows = rosterRows([{ id: "a", teamName: "Aces" }, { id: "b", teamName: "Bats" }, { id: "c", teamName: "Cubs" }], { a: 22, b: 18, c: 25 }, { paid: { c: 5 } });
assert.deepEqual(rows.map((r) => [r.name, r.count, r.over, r.paid, r.due]), [["Cubs", 25, 5, 5, 0], ["Aces", 22, 2, 0, 2], ["Bats", 18, 0, 0, 0]]);
assert.equal(dollars(6000), "$60");
assert.equal(dollars(1050), "$10.50");

// same numbers as the server copy (DA-functions leagueBilling.js), when it's next to this repo
const server = "/home/claude/da-functions/functions/leagueBilling.js";
if (fs.existsSync(server)) {
  const src = fs.readFileSync(server, "utf8");
  assert.match(src, new RegExp(`core: \\{ early: ${LEAGUE_TEAM_PRICES.core.early}, regular: ${LEAGUE_TEAM_PRICES.core.regular} \\}`));
  assert.match(src, new RegExp(`pro: \\{ early: ${LEAGUE_TEAM_PRICES.pro.early}, regular: ${LEAGUE_TEAM_PRICES.pro.regular} \\}`));
  assert.match(src, new RegExp(`OVERCAP = \\{ cap: ${OVERCAP.cap}, price: ${OVERCAP.price} \\}`));
}
console.log("league-billing tests passed");
