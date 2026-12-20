import test from "node:test";
import assert from "node:assert/strict";
import { generateDoubleElim, generatePooledRoundRobin, generateRoundRobin, generateSingleElim } from "./brackets.mjs";
import { stagesOf, stagePatch, seedsFromRoundRobin, renameTeam, swapTeams, teamsWithResults, stageTeams, MAX_GENERATIONS } from "./tournament-stages.mjs";
import { rrGamesWithKeys, allBracketGames, gameSides } from "./bracket-image.mjs";

const T = (n) => Array.from({ length: n }, (_, i) => `Team ${i + 1}`);

test("old tournaments with only bracketType still show their stage", () => {
  const de = generateDoubleElim(T(8));
  assert.equal(stagesOf({ bracketType: "doubleElim", bracketData: de }).elim.type, "doubleElim");
  assert.equal(stagesOf({ bracketType: "doubleElim", bracketData: de }).rr, null);
  const pp = generatePooledRoundRobin(T(8), 2);
  assert.equal(stagesOf({ bracketType: "roundRobinPools", bracketData: pp }).rr.type, "roundRobinPools");
});

test("stage patch keeps both stages and mirrors the playoffs into bracketType", () => {
  const pp = { ...generatePooledRoundRobin(T(8), 2), seeds: T(8) };
  const t0 = { bracketType: "roundRobinPools", bracketData: pp };
  const de = generateDoubleElim(T(8));
  const p = stagePatch(t0, "elim", "doubleElim", de, 1);
  assert.equal(p.rrType, "roundRobinPools"); // carried over from the legacy field
  assert.equal(p.bracketType, "doubleElim");
  const t1 = { ...t0, ...p };
  const s = stagesOf(t1);
  assert.ok(s.rr && s.elim);
  const p2 = stagePatch(t1, "rr", "roundRobinPools", pp, 2);
  assert.equal(p2.bracketType, "doubleElim"); // playoffs stay the mirror
  assert.equal(MAX_GENERATIONS, 3);
});

test("round robin standings seed the playoffs", () => {
  const rr = generateRoundRobin(T(4));
  const data = { rounds: rr.map((r, i) => ({ round: i + 1, games: r.games })), seeds: T(4) };
  const res = {};
  // Team 4 wins every game, Team 1 loses every game
  rrGamesWithKeys("roundRobin", data).forEach((g) => {
    const rank = (t) => ({ "Team 4": 4, "Team 3": 3, "Team 2": 2, "Team 1": 1 })[t];
    res[g.key] = rank(g.home) > rank(g.away) ? { scoreHome: 10, scoreAway: 2 } : { scoreHome: 2, scoreAway: 10 };
  });
  const out = seedsFromRoundRobin("roundRobin", data, res);
  assert.deepEqual(out.seeds, ["Team 4", "Team 3", "Team 2", "Team 1"]);
  assert.equal(out.played, out.total);
  // no games yet: original seeds
  assert.deepEqual(seedsFromRoundRobin("roundRobin", data, {}).seeds, T(4));
  // pools: pool winners first
  const pp = { ...generatePooledRoundRobin(T(8), 2), seeds: T(8) };
  const s = seedsFromRoundRobin("roundRobinPools", pp, {}).seeds;
  assert.equal(s.length, 8);
  const winners = pp.pools.map((p) => p.teams[0]);
  assert.deepEqual(s.slice(0, 2).sort(), winners.sort());
});

test("rename, swap seeds and swap places", () => {
  const de = generateDoubleElim(T(8));
  const r = renameTeam(de, "Team 6", "Liquor Box");
  assert.ok(stageTeams("doubleElim", r).includes("Liquor Box"));
  assert.ok(!stageTeams("doubleElim", r).includes("Team 6"));
  assert.equal(r.seeds[5], "Liquor Box");
  // swap seeds: Team 1 and Team 2 trade seed numbers and games
  const s = swapTeams(de, "Team 1", "Team 2", true);
  assert.equal(s.seeds[0], "Team 2");
  assert.equal(gameSides("doubleElim", s, "G1", {}).first, "Team 2");
  // swap places: they trade games but keep seeds
  const m = swapTeams(de, "Team 1", "Team 2", false);
  assert.equal(m.seeds[0], "Team 1");
  assert.equal(gameSides("doubleElim", m, "G1", {}).first, "Team 2");
  assert.equal(allBracketGames("doubleElim", m).length, allBracketGames("doubleElim", de).length);
  // pools
  const pp = generatePooledRoundRobin(T(8), 2);
  const a = pp.pools[0].teams[0], b = pp.pools[1].teams[0];
  const pm = swapTeams(pp, a, b, false);
  assert.ok(pm.pools[0].teams.includes(b) && pm.pools[1].teams.includes(a));
  assert.ok(rrGamesWithKeys("roundRobinPools", pm).filter((g) => g.group === pp.pools[0].name).some((g) => g.home === b || g.away === b));
  // teams with results are known
  const se = generateSingleElim(T(4));
  assert.deepEqual([...teamsWithResults("singleElim", se, { G1: { winner: "A" } })].sort(), [gameSides("singleElim", se, "G1", {}).first, gameSides("singleElim", se, "G1", {}).second].sort());
});

test("a placeholder rename reaches pools, games and seeds", () => {
  const pp = { ...generatePooledRoundRobin(T(8), 2), seeds: T(8) };
  const r = renameTeam(pp, "Team 3", "Liquor Box");
  assert.ok(r.pools.some((p) => p.teams.includes("Liquor Box")));
  assert.ok(rrGamesWithKeys("roundRobinPools", r).some((g) => g.home === "Liquor Box" || g.away === "Liquor Box"));
  assert.ok(!JSON.stringify(r).includes('"Team 3"'));
  assert.equal(r.seeds[2], "Liquor Box");
});

import { defaultTournamentTab } from "./tournament-stages.mjs";
test("tournament page opens on Setup until a bracket exists, then the bracket's tab (Dec 20)", () => {
  const teams = ["A", "B", "C", "D"];
  assert.equal(defaultTournamentTab(null), "setup");
  assert.equal(defaultTournamentTab({ name: "Winter" }), "setup");
  assert.equal(defaultTournamentTab({ rrType: "roundRobin", rrData: generateRoundRobin(teams) }), "rr");
  assert.equal(defaultTournamentTab({ elimType: "singleElim", elimData: generateSingleElim(teams) }), "elim");
  assert.equal(defaultTournamentTab({ rrType: "roundRobin", rrData: generateRoundRobin(teams), elimType: "singleElim", elimData: generateSingleElim(teams) }), "rr");
  assert.equal(defaultTournamentTab({ bracketType: "doubleElim", bracketData: generateDoubleElim(teams) }), "elim", "older tournaments too");
});
