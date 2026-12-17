import assert from "node:assert/strict";
import { accountPassRows } from "./account-home.mjs";
const T = "2026-12-16";

// Nothing held: no rows
assert.deepEqual(accountPassRows({}, null, {}, T), []);
assert.deepEqual(accountPassRows(null, null, {}, T), []);

// Coach Pro covering 3 teams, Player Core, League Core, owned tournaments
const rows = accountPassRows(
  {
    passes: { coach: { tier: "pro", status: "active", expiresAt: null }, league: { tier: "core", status: "active" } },
    playerSubscriptionStatus: "active",
  },
  { tier: "pro", status: "active", teamIds: ["a", "b", "c"] },
  { ownedTournaments: 2 },
  T
);
assert.deepEqual(rows.map((r) => r.area), ["coach", "player", "league", "tournament"]);
assert.equal(rows[0].title, "Coach Pro");
assert.equal(rows[0].detail, "Covers 3 of 5 teams");
assert.equal(rows[2].title, "League Core");
assert.equal(rows[3].detail, "2 tournaments");
assert.ok(rows.every((r) => r.active));

// Ended week pass shows its end date; still listed so it opens the area to renew
const ended = accountPassRows({ passes: { coach: { tier: "core", status: "active", expiresAt: "2026-12-01" } } }, null, {}, T);
assert.equal(ended[0].active, false);
assert.equal(ended[0].detail, "Ended 2026-12-01");

// Tournament pass with no tournaments yet
const tp = accountPassRows({ passes: { tournament: { tier: "core", status: "active" } } }, null, {}, T);
assert.equal(tp[0].detail, "Create a tournament");

// Player promo that ran out
const pr = accountPassRows({ playerSubscriptionStatus: "promo", playerPromoExpiresAt: "2026-11-30" }, null, {}, T);
assert.equal(pr[0].active, false);
console.log("account-home ok");
