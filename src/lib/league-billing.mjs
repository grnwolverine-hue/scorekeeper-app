// League checkout extras (Dec 25, 2026): adding teams after paying, and $10 per player over 20 at roster lock.
// Jamie's decisions: an added team costs the full season price, charged now ($60 self-serve / $90 managed
// when paid by Mar 15, 2027, then $100 / $150) and renews with the league. Players over 20 on a team are
// $10 each, charged when the organizer taps "Lock rosters" (no early bird).
//
// The server decides what's charged (DA-functions leagueBilling.js); this copy is for showing prices and
// counts. KEEP IN SYNC with leagueBilling.js (prices, cap, the over-20 maths).

export const LEAGUE_TEAM_PRICES = {
  core: { early: 6000, regular: 10000 }, // cents CAD, before GST
  pro: { early: 9000, regular: 15000 },
};
export const OVERCAP = { cap: 20, price: 1000 };
export const MAX_ADD_TEAMS = 50;

const intOr0 = (v) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Math.floor(Number(v)) : 0);

// Managed leagues carry billing.tier "pro" (set in the Console); everything else is self-serve.
export const leagueTier = (league) => (league && league.billing && league.billing.tier === "pro" ? "pro" : "core");

export function leagueTeamPrice(tier, early) {
  const p = LEAGUE_TEAM_PRICES[tier === "pro" ? "pro" : "core"];
  return early ? p.early : p.regular;
}

// counts: { teamId: roster size }, paid: { teamId: players over 20 already paid for }
// -> { due: { teamId: n }, players, amount }: only players over 20 not yet paid for.
export function overCapDue(counts, paid) {
  const due = {};
  let players = 0;
  for (const [teamId, n] of Object.entries(counts || {})) {
    const over = Math.max(0, intOr0(n) - OVERCAP.cap);
    const owe = Math.max(0, over - intOr0((paid || {})[teamId]));
    if (owe > 0) {
      due[teamId] = owe;
      players += owe;
    }
  }
  return { due, players, amount: players * OVERCAP.price };
}

export function seasonKey(league) {
  const s = league && league.activeSeasonId;
  return typeof s === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(s) ? s : "default";
}

// This season's lock, or null.
export const currentRosterLock = (league) => ((league && league.rosterLocks) || {})[seasonKey(league)] || null;

// One row per team for the Rosters list: { id, name, count, over, paid, due }.
export function rosterRows(teams, counts, lock) {
  const paid = (lock && lock.paid) || {};
  const { due } = overCapDue(counts, paid);
  return (teams || [])
    .map((t) => {
      const count = intOr0((counts || {})[t.id]);
      return { id: t.id, name: t.teamName || "Team", count, over: Math.max(0, count - OVERCAP.cap), paid: intOr0(paid[t.id]), due: due[t.id] || 0 };
    })
    .sort((a, b) => b.over - a.over || a.name.localeCompare(b.name));
}

export const dollars = (cents) => "$" + (cents % 100 ? (cents / 100).toFixed(2) : String(cents / 100));
