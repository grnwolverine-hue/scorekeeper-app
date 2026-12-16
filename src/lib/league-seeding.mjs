// League-hosted tournaments (Jamie, Dec 16): a league manager hosts an icebreaker or a year-end
// tournament for one division. The division's teams fill the seeds in standings order.
// Year-end = this season's standings; icebreaker = last season's final standings, with teams
// that didn't play last season at the bottom. The manager can still swap seeds afterwards.

// Price per team, CAD before GST (Jamie, Dec 16: "teams and coaches will already have passes so
// cost is all admin"). No coach-pass option: league coaches already hold passes.
export const LEAGUE_HOSTED_PRICE = Object.freeze({ core: 20, pro: 30 });

export const HOSTED_TYPES = Object.freeze({
  icebreaker: "Icebreaker",
  yearEnd: "Year-end",
});

// Which season's standings seed this tournament. seasons is the league's list in the order they
// were created; activeSeasonId the current one. Icebreaker = the season before the active one.
// Returns null when there is none (a brand-new league's icebreaker): seeds then fall back to name order.
export function seedingSeasonId(type, seasons, activeSeasonId) {
  const list = Array.isArray(seasons) ? seasons : [];
  const active = activeSeasonId || (list.length ? list[list.length - 1].id : null);
  if (type === "yearEnd") return active;
  const i = list.findIndex((s) => s.id === active);
  return i > 0 ? list[i - 1].id : null;
}

const games = (r) => (r.w || 0) + (r.l || 0) + (r.t || 0);
const pct = (r) => (games(r) ? ((r.w || 0) + 0.5 * (r.t || 0)) / games(r) : 0);
const diff = (r) => (r.rf || 0) - (r.ra || 0);

// Standings order with tiebreaks: win % (a tie counts half), then run differential, then fewest
// runs allowed, then name. Rows: { teamId, teamName, w, l, t, rf, ra }.
export function rankStandings(rows) {
  return [...(rows || [])].sort(
    (a, b) =>
      pct(b) - pct(a) ||
      diff(b) - diff(a) ||
      (a.ra || 0) - (b.ra || 0) ||
      String(a.teamName || "").localeCompare(String(b.teamName || ""))
  );
}

// Seeds for one division. teams: the league's registered teams [{ id, teamName, divisionId }].
// rows: standings rows for the seeding season (any division; filtered here by team).
// Returns [{ teamId, teamName, seed, record }] — seed 1 first. Teams with no games in that
// season go last, in name order, with record null.
export function seedDivision({ teams, rows, divisionId }) {
  const mine = (teams || []).filter((t) => !divisionId || t.divisionId === divisionId);
  const ids = new Set(mine.map((t) => t.id));
  const played = rankStandings((rows || []).filter((r) => ids.has(r.teamId) && games(r) > 0));
  const playedIds = new Set(played.map((r) => r.teamId));
  const name = (id) => (mine.find((t) => t.id === id) || {}).teamName || "";
  const rest = mine
    .filter((t) => !playedIds.has(t.id))
    .sort((a, b) => String(a.teamName || "").localeCompare(String(b.teamName || "")));
  return [
    ...played.map((r) => ({ teamId: r.teamId, teamName: name(r.teamId) || r.teamName, record: { w: r.w || 0, l: r.l || 0, t: r.t || 0, rf: r.rf || 0, ra: r.ra || 0 } })),
    ...rest.map((t) => ({ teamId: t.id, teamName: t.teamName, record: null })),
  ].map((x, i) => ({ ...x, seed: i + 1 }));
}

// Total for checkout: per-team price × number of teams.
export function hostedTotal(tier, teamCount) {
  return (LEAGUE_HOSTED_PRICE[tier === "pro" ? "pro" : "core"] || 0) * Math.max(0, teamCount | 0);
}
