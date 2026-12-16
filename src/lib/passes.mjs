// Account-based passes (step 1 of ACCOUNT_PASSES_PLAN_DEC15.md). Pure logic, no Firebase.
//
// Data (written only by the Stripe webhook, the migration, or by hand in the Firebase Console):
//   users/{uid}.passes = {
//     coach:      { tier: "core" | "pro", status, expiresAt?, promoExpiresAt?, source? },
//     league:     { tier: "core" | "pro", status, expiresAt?, promoExpiresAt?, source? },
//     tournament: { tier: "core" | "pro", status, teamCount?, expiresAt?, promoExpiresAt?, source? },
//   }
//   (Player Core keeps its existing users/{uid}.playerSubscription* fields for now.)
//
// Public card so assistant coaches can see the manager's pass (users docs are owner-only):
//   users/{uid}/public/coachPass = { tier, status, expiresAt?, promoExpiresAt?, teamIds: [] }
//   tier/status/dates: server or Console only. teamIds: the manager picks the teams the pass covers,
//   at most COACH_TEAM_LIMITS[tier] (rules enforce the cap).
//
// Team: teams/{teamId}.managerUid = the person whose Coach pass unlocks the team (set at creation,
// filled in for older teams by the migration; coaches can't change it).
//
// status: "active" (paid; optional expiresAt "YYYY-MM-DD") | "promo" (free until promoExpiresAt) | "inactive".

export const PASS_TIERS = Object.freeze(["core", "pro"]);
export const COACH_TEAM_LIMITS = Object.freeze({ core: 2, pro: 5 }); // Jamie, Dec 15
export const FREE_ASSISTANT_COACHES = 3; // per team, on top of the manager (Jamie, Dec 15)

const today0 = () => new Date().toISOString().slice(0, 10);
const isDay = (v) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

// Coach checkout plans (Stripe step 4, Dec 16). Core = up to 2 teams, Pro = up to 5; Pro has no week pass.
// Prices confirmed by Jamie Dec 15 (CAD, before GST). The server decides the real charge.
export const COACH_PLANS = Object.freeze({
  core: [
    { key: "coach_tourny_pass", name: "1 Week Pass", sub: "One-time", price: 20, unit: "" },
    { key: "coach_monthly", name: "Monthly", sub: "Renews monthly", price: 30, unit: "/mo" },
    { key: "coach_yearly", name: "Annual", sub: "Renews yearly", price: 100, unit: "/yr", featured: true },
  ],
  pro: [
    { key: "coach_pro_monthly", name: "Monthly", sub: "Renews monthly", price: 45, unit: "/mo" },
    { key: "coach_pro_yearly", name: "Annual", sub: "Renews yearly", price: 150, unit: "/yr", featured: true },
  ],
});

// Is a pass usable today? "active" passes count until expiresAt (if set, inclusive);
// "promo" passes need a promoExpiresAt today or later (no date = not usable, fails closed).
export function passActive(pass, today) {
  if (!pass || typeof pass !== "object") return false;
  const day = today || today0();
  if (pass.status === "active") return !isDay(pass.expiresAt) || pass.expiresAt >= day;
  if (pass.status === "promo") return isDay(pass.promoExpiresAt) && pass.promoExpiresAt >= day;
  return false;
}

export const coachTeamLimit = (tier) => COACH_TEAM_LIMITS[tier] || COACH_TEAM_LIMITS.core;

// The teams a public coach pass card actually covers: its teamIds, cut to the tier's limit.
export function coveredTeamIds(card) {
  const ids = Array.isArray(card?.teamIds) ? card.teamIds.filter((x) => typeof x === "string" && x) : [];
  return [...new Set(ids)].slice(0, coachTeamLimit(card?.tier));
}

// Does the manager's public card unlock this team today?
export function coachPassCoversTeam(card, teamId, today) {
  return !!teamId && passActive(card, today) && coveredTeamIds(card).includes(teamId);
}

// Old model (until the migration is finished): the plan stored on the team itself.
export function legacyTeamActive(team, today) {
  if (!team) return false;
  const day = today || today0();
  if (team.subscriptionStatus === "active") return true;
  return team.subscriptionStatus === "promo" && isDay(team.promoExpiresAt) && team.promoExpiresAt >= day;
}

// Coach access to a team: the manager's pass covers it, OR the team's old plan is still active
// (kept during the switch so nobody loses access). Owners and enforcement-off are handled by the caller.
export function teamCoachAccess({ team, teamId, managerCard }, today) {
  return coachPassCoversTeam(managerCard, teamId, today) || legacyTeamActive(team, today);
}

// Organizer passes (league / tournament) from the private passes map.
export const leaguePassActive = (passes, today) => passActive(passes?.league, today);
export const tournamentPassActive = (passes, today) => passActive(passes?.tournament, today);

// Assistant cap (step 3b): the manager's pass covers the manager plus the first FREE_ASSISTANT_COACHES
// other coaches on the team, oldest joinedAt first (ties by id). members: [{ id, role, joinedAt }].
// joinedAt may be a Firestore Timestamp, a Date, a number (ms) or missing (sorted last).
const joinedMs = (t) => {
  if (t == null) return Infinity;
  if (typeof t === "number") return t;
  if (t instanceof Date) return t.getTime();
  if (typeof t.toMillis === "function") return t.toMillis();
  if (typeof t.seconds === "number") return t.seconds * 1000;
  return Infinity;
};
export function coachSeatCovered({ members, uid, managerUid }) {
  if (!uid) return false;
  if (uid === managerUid) return true;
  const assistants = (Array.isArray(members) ? members : [])
    .filter((m) => m && m.role === "coach" && m.id !== managerUid)
    .sort((x, y) => joinedMs(x.joinedAt) - joinedMs(y.joinedAt) || String(x.id).localeCompare(String(y.id)));
  const i = assistants.findIndex((m) => m.id === uid);
  return i >= 0 && i < FREE_ASSISTANT_COACHES;
}

// Step 3c: the manager ticks or unticks a team on their pass. Returns { teamIds, full }:
// full = true when ticking would go past the tier's limit (teamIds then unchanged).
export function toggleCoveredTeam(card, teamId) {
  const current = coveredTeamIds(card);
  if (current.includes(teamId)) return { teamIds: current.filter((x) => x !== teamId), full: false };
  if (current.length >= coachTeamLimit(card?.tier)) return { teamIds: current, full: true };
  return { teamIds: [...current, teamId], full: false };
}
