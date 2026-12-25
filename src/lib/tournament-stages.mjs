// Tournament stages (Dec 15, 2026). A tournament can have a round robin (pool play) AND a playoff bracket.
// Each is generated in its own tab on the organizer dashboard; the round robin standings seed the playoffs.
//
// Stored on tournaments/{id}:
//   rrType ("roundRobin" | "roundRobinPools"), rrData, rrGenerations
//   elimType ("singleElim" | "doubleElim" | "tripleElim"), elimData, elimGenerations
//   bracketType / bracketData: a mirror of the playoffs (or the round robin if there are no playoffs yet), so
//   older code and the live site keep showing something.
// Game keys never collide between stages (round robin "R1-2" / "Pool A:R1-2", brackets "G1"), so both stages share
// tournaments/{id}/schedule and /gameResults.
// Each stage can be generated MAX_GENERATIONS times in all (the first time plus 2 redos, Jamie: "allowed only
// twice"); after that it can only be edited.

import { rrGamesWithKeys, standings, allBracketGames, gameSides } from "./bracket-image.mjs";

export const MAX_GENERATIONS = 3;
const RR = ["roundRobin", "roundRobinPools"];
const ELIM = ["singleElim", "doubleElim", "tripleElim"];
export const isRR = (type) => RR.includes(type);

export function stagesOf(t) {
  if (!t) return { rr: null, elim: null };
  let rr = t.rrData && RR.includes(t.rrType) ? { key: "rr", type: t.rrType, data: t.rrData, generations: Number(t.rrGenerations) || 1 } : null;
  let elim = t.elimData && ELIM.includes(t.elimType) ? { key: "elim", type: t.elimType, data: t.elimData, generations: Number(t.elimGenerations) || 1 } : null;
  // older tournaments only have bracketType / bracketData
  if (!rr && !elim && t.bracketData) {
    if (RR.includes(t.bracketType)) rr = { key: "rr", type: t.bracketType, data: t.bracketData, generations: Number(t.rrGenerations) || 1 };
    if (ELIM.includes(t.bracketType)) elim = { key: "elim", type: t.bracketType, data: t.bracketData, generations: Number(t.elimGenerations) || 1 };
  }
  return { rr, elim };
}

export const stageList = (t) => {
  const s = stagesOf(t);
  return [s.rr, s.elim].filter(Boolean);
};

// The tournament with one stage put in bracketType / bracketData, for code that draws one bracket at a time.
export const withStage = (t, stage) => ({ ...t, bracketType: stage.type, bracketData: stage.data });

// Fields to write after generating or editing a stage.
export function stagePatch(t, key, type, data, generations) {
  const cur = stagesOf(t);
  const patch = key === "rr" ? { rrType: type, rrData: data, rrGenerations: generations } : { elimType: type, elimData: data, elimGenerations: generations };
  const mirror = key === "elim" ? { type, data } : cur.elim ? { type: cur.elim.type, data: cur.elim.data } : { type, data };
  // carry a legacy-only stage over into its own fields so it isn't lost when the mirror changes
  if (key === "elim" && cur.rr && !t.rrData) Object.assign(patch, { rrType: cur.rr.type, rrData: cur.rr.data, rrGenerations: cur.rr.generations });
  if (key === "rr" && cur.elim && !t.elimData) Object.assign(patch, { elimType: cur.elim.type, elimData: cur.elim.data, elimGenerations: cur.elim.generations });
  return { ...patch, bracketType: mirror.type, bracketData: mirror.data };
}

// Playoff seeds from round robin results. One pool: the standings. Pools: every pool's 1st place, ranked
// against each other by record, then every pool's 2nd place, and so on. Ties: wins, losses, run difference,
// then the original seed. Returns { seeds, played, total }.
export function seedsFromRoundRobin(type, data, results = {}) {
  const games = rrGamesWithKeys(type, data);
  const played = games.filter((g) => {
    const r = results[g.key];
    return r && Number.isFinite(Number(r.scoreHome)) && Number.isFinite(Number(r.scoreAway)) && r.scoreHome !== "" && r.scoreAway !== "";
  }).length;
  const orig = Array.isArray(data.seeds) ? data.seeds : [];
  const seedNo = (n) => {
    const i = orig.indexOf(n);
    return i < 0 ? 999 : i;
  };
  const cmp = (a, b) => b.w - a.w || a.l - b.l || b.rf - b.ra - (a.rf - a.ra) || seedNo(a.team) - seedNo(b.team);
  let seeds;
  if (type === "roundRobinPools" && Array.isArray(data.pools)) {
    const tables = data.pools.map((p) => standings(p.teams, games.filter((g) => g.group === p.name), results).sort(cmp));
    const most = Math.max(0, ...tables.map((t) => t.length));
    seeds = [];
    for (let i = 0; i < most; i++) seeds.push(...tables.map((t) => t[i]).filter(Boolean).sort(cmp).map((r) => r.team));
  } else {
    const teams = orig.length ? orig : [...new Set(games.flatMap((g) => [g.home, g.away]))];
    seeds = standings(teams, games, results).sort(cmp).map((r) => r.team);
  }
  return { seeds, played, total: games.length };
}

// ---------- edits after generating ----------
const TEAM_KEYS = ["teamA", "teamB", "home", "away", "byeTeam"];

function mapTeams(data, fn, { includeSeeds }) {
  const walk = (v, key) => {
    if (Array.isArray(v)) {
      if (key === "seeds" && !includeSeeds) return v.slice();
      if (key === "seeds" || key === "teams") return v.map((x) => (typeof x === "string" ? fn(x) : walk(x)));
      return v.map((x) => walk(x));
    }
    if (v && typeof v === "object") {
      const o = {};
      for (const [k, x] of Object.entries(v)) o[k] = TEAM_KEYS.includes(k) && typeof x === "string" ? fn(x) : walk(x, k);
      return o;
    }
    return v;
  };
  return walk(data, "");
}

// Put a different team name in a seed (e.g. a team that joined after the bracket was made).
export const renameTeam = (data, from, to) => mapTeams(data, (x) => (x === from ? to : x), { includeSeeds: true });

// Two teams trade places. withSeeds: they also trade seed numbers ("swap seeds"); without: only their
// games / pools change and each keeps its seed ("change matchups").
export const swapTeams = (data, a, b, withSeeds) => {
  const swapped = mapTeams(data, (x) => (x === a ? b : x === b ? a : x), { includeSeeds: true });
  if (withSeeds) return swapped;
  return { ...swapped, seeds: Array.isArray(data.seeds) ? data.seeds.slice() : data.seeds };
};

// Teams that already have a score in this stage (editing them would change a finished game).
export function teamsWithResults(type, data, results = {}) {
  const out = new Set();
  allBracketGames(type, data).forEach((g) => {
    if (!results[g.key]) return;
    const s = gameSides(type, data, g.key, results);
    if (s) [s.first, s.second].forEach((t) => t && out.add(t));
  });
  return out;
}

// Every team name that appears in the stage, in seed order where known.
export function stageTeams(type, data) {
  const seeds = Array.isArray(data && data.seeds) ? data.seeds : [];
  const found = new Set(seeds);
  mapTeams(data || {}, (x) => (found.add(x), x), { includeSeeds: true });
  return [...found];
}

// Tournament page tabs (Jamie, Dec 20): Setup | Round robin | Playoffs. Opens on Setup until a bracket exists,
// then on the round robin (or Playoffs when there's only a playoff bracket).
export function defaultTournamentTab(t) {
  const st = stagesOf(t);
  if (!st.rr && !st.elim) return "setup";
  return st.elim && !st.rr ? "elim" : "rr";
}
