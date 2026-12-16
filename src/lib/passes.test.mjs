import assert from "node:assert/strict";
import {
  COACH_TEAM_LIMITS, FREE_ASSISTANT_COACHES, passActive, coachTeamLimit, coveredTeamIds,
  coachPassCoversTeam, legacyTeamActive, teamCoachAccess, leaguePassActive, tournamentPassActive, coachSeatCovered, toggleCoveredTeam,
} from "./passes.mjs";

let n = 0;
const t = (name, fn) => { fn(); n++; };
const D = "2026-12-15";

t("Jamie's numbers", () => {
  assert.deepEqual({ ...COACH_TEAM_LIMITS }, { core: 2, pro: 5 });
  assert.equal(FREE_ASSISTANT_COACHES, 3);
});

t("passActive", () => {
  assert.equal(passActive(null, D), false);
  assert.equal(passActive({ status: "inactive" }, D), false);
  assert.equal(passActive({ status: "active" }, D), true);
  assert.equal(passActive({ status: "active", expiresAt: "2026-12-15" }, D), true);
  assert.equal(passActive({ status: "active", expiresAt: "2026-12-14" }, D), false);
  assert.equal(passActive({ status: "promo", promoExpiresAt: "2027-12-31" }, D), true);
  assert.equal(passActive({ status: "promo", promoExpiresAt: "2026-12-14" }, D), false);
  assert.equal(passActive({ status: "promo" }, D), false); // no date fails closed
  assert.equal(passActive({ status: "promo", promoExpiresAt: "soon" }, D), false);
});

t("team limits by tier", () => {
  assert.equal(coachTeamLimit("core"), 2);
  assert.equal(coachTeamLimit("pro"), 5);
  assert.equal(coachTeamLimit(undefined), 2);
  assert.equal(coachTeamLimit("gold"), 2);
});

t("coveredTeamIds caps and cleans", () => {
  assert.deepEqual(coveredTeamIds({ tier: "core", teamIds: ["a", "b", "c"] }), ["a", "b"]);
  assert.deepEqual(coveredTeamIds({ tier: "pro", teamIds: ["a", "a", "", null, "b", "c", "d", "e", "f"] }), ["a", "b", "c", "d", "e"]);
  assert.deepEqual(coveredTeamIds({ tier: "pro" }), []);
  assert.deepEqual(coveredTeamIds(null), []);
});

t("coachPassCoversTeam", () => {
  const core = { tier: "core", status: "active", teamIds: ["t1", "t2", "t3"] };
  assert.equal(coachPassCoversTeam(core, "t1", D), true);
  assert.equal(coachPassCoversTeam(core, "t3", D), false); // over the Core limit of 2
  assert.equal(coachPassCoversTeam({ ...core, tier: "pro" }, "t3", D), true);
  assert.equal(coachPassCoversTeam({ ...core, status: "inactive" }, "t1", D), false);
  assert.equal(coachPassCoversTeam(core, "", D), false);
  assert.equal(coachPassCoversTeam(null, "t1", D), false);
});

t("legacy team plan still counts during the switch", () => {
  assert.equal(legacyTeamActive({ subscriptionStatus: "active" }, D), true);
  assert.equal(legacyTeamActive({ subscriptionStatus: "promo", promoExpiresAt: "2027-01-01" }, D), true);
  assert.equal(legacyTeamActive({ subscriptionStatus: "promo", promoExpiresAt: "2026-01-01" }, D), false);
  assert.equal(legacyTeamActive({}, D), false);
  assert.equal(legacyTeamActive(null, D), false);
});

t("teamCoachAccess: new pass OR old team plan", () => {
  const card = { tier: "core", status: "active", teamIds: ["liquor"] };
  assert.equal(teamCoachAccess({ team: {}, teamId: "liquor", managerCard: card }, D), true);
  assert.equal(teamCoachAccess({ team: { subscriptionStatus: "active" }, teamId: "x", managerCard: null }, D), true);
  assert.equal(teamCoachAccess({ team: {}, teamId: "x", managerCard: card }, D), false);
  assert.equal(teamCoachAccess({ team: null, teamId: "x", managerCard: null }, D), false);
});

t("organizer passes", () => {
  assert.equal(leaguePassActive({ league: { tier: "core", status: "active" } }, D), true);
  assert.equal(leaguePassActive({ coach: { status: "active" } }, D), false);
  assert.equal(tournamentPassActive({ tournament: { tier: "pro", status: "promo", promoExpiresAt: "2027-03-15" } }, D), true);
  assert.equal(tournamentPassActive(undefined, D), false);
});

t("coachSeatCovered: manager + first 3 assistants by joinedAt", () => {
  const m = [
    { id: "mgr", role: "coach", joinedAt: 1 },
    { id: "a4", role: "coach", joinedAt: 50 },
    { id: "a1", role: "coach", joinedAt: { seconds: 0.01 } },
    { id: "p1", role: "player", joinedAt: 2 },
    { id: "a2", role: "coach", joinedAt: 20 },
    { id: "a3", role: "coach", joinedAt: 30 },
    { id: "a5", role: "coach" },
  ];
  assert.equal(coachSeatCovered({ members: m, uid: "mgr", managerUid: "mgr" }), true);
  for (const id of ["a1", "a2", "a3"]) assert.equal(coachSeatCovered({ members: m, uid: id, managerUid: "mgr" }), true, id);
  assert.equal(coachSeatCovered({ members: m, uid: "a4", managerUid: "mgr" }), false);
  assert.equal(coachSeatCovered({ members: m, uid: "a5", managerUid: "mgr" }), false);
  assert.equal(coachSeatCovered({ members: m, uid: "p1", managerUid: "mgr" }), false);
  // an assistant leaving frees the seat
  assert.equal(coachSeatCovered({ members: m.filter((x) => x.id !== "a2"), uid: "a4", managerUid: "mgr" }), true);
  assert.equal(coachSeatCovered({ members: [], uid: null, managerUid: "mgr" }), false);
});

t("toggleCoveredTeam: tick up to the tier limit, untick frees a spot", () => {
  const core = { tier: "core", teamIds: ["a"] };
  assert.deepEqual(toggleCoveredTeam(core, "b"), { teamIds: ["a", "b"], full: false });
  assert.deepEqual(toggleCoveredTeam({ tier: "core", teamIds: ["a", "b"] }, "c"), { teamIds: ["a", "b"], full: true });
  assert.deepEqual(toggleCoveredTeam({ tier: "core", teamIds: ["a", "b"] }, "a"), { teamIds: ["b"], full: false });
  assert.deepEqual(toggleCoveredTeam({ tier: "pro", teamIds: ["a", "b", "c", "d"] }, "e").full, false);
  assert.deepEqual(toggleCoveredTeam({ tier: "pro", teamIds: ["a", "b", "c", "d", "e"] }, "f").full, true);
  assert.deepEqual(toggleCoveredTeam(null, "a"), { teamIds: ["a"], full: false });
});

console.log(`${n} tests passed`);

// Stripe step 4 (Dec 16): coach checkout plans and their early bird prices.
{
  const { COACH_PLANS } = await import("./passes.mjs");
  const { earlyBird } = await import("../earlybird.mjs");
  const keys = (t) => COACH_PLANS[t].map((p) => p.key);
  assert.deepEqual(keys("core"), ["coach_tourny_pass", "coach_monthly", "coach_yearly"]);
  assert.deepEqual(keys("pro"), ["coach_pro_monthly", "coach_pro_yearly"]); // no Pro week pass
  const before = new Date("2027-01-10T12:00:00Z");
  assert.equal(earlyBird("coach_pro_monthly", before).sale, 31.5);
  assert.equal(earlyBird("coach_pro_yearly", before).sale, 105);
  assert.equal(earlyBird("coach_monthly", before).sale, 21);
  assert.equal(earlyBird("coach_pro_yearly", new Date("2027-03-20T12:00:00Z")), null);
}
