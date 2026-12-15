import test from "node:test";
import assert from "node:assert/strict";
import { generateSingleElim, generateDoubleElim, generatePooledRoundRobin, generateRoundRobin } from "./brackets.mjs";
import { buildBracketSVG, resolveTeam, slotLabel, layoutSection, rrGamesWithKeys, standings } from "./bracket-image.mjs";
import { THEME_DEFAULTS } from "./theme.mjs";

const T = (n) => Array.from({ length: n }, (_, i) => `Team ${i + 1}`);
const C = THEME_DEFAULTS;
const index = (data) => {
  const g = {};
  const add = (x) => x && x.id && (g[x.id] = x);
  (data.rounds || []).forEach((r) => r.games.forEach(add));
  (data.wbRounds || []).forEach((r) => r.games.forEach(add));
  (data.lbRounds || []).forEach((r) => r.games.forEach(add));
  add(data.grandFinal);
  return g;
};

test("every format and size 2-16 draws without throwing and names every game", () => {
  for (let n = 2; n <= 16; n++) {
    for (const [type, data] of [["singleElim", generateSingleElim(T(n))], ["doubleElim", n >= 3 ? generateDoubleElim(T(n)) : null]]) {
      if (!data) continue;
      const { svg, width, height } = buildBracketSVG({ type, data, colors: C, title: "X" });
      assert.ok(width > 0 && height > 0);
      for (const id of Object.keys(index(data))) assert.ok(svg.includes(`>${id}<`), `${type} ${n}: ${id} missing`);
      assert.ok(!/NaN|undefined/.test(svg), `${type} ${n}: bad value in SVG`);
    }
  }
});

test("winners and losers flow into later slots", () => {
  const de = generateDoubleElim(T(4));
  const g = index(de);
  const res = { G1: { winner: "A" }, G2: { winner: "B" } };
  assert.equal(resolveTeam({ winnerOf: "G1" }, g, res), resolveTeam(g.G1.teamA, g, res));
  assert.equal(resolveTeam({ from: "L(G2)" }, g, res), resolveTeam(g.G2.teamA, g, res));
  assert.equal(resolveTeam({ winnerOf: "G3" }, g, res), null);
  assert.equal(slotLabel({ winnerOf: "G3" }, g, res), "Winner of G3");
  assert.equal(slotLabel({ from: "L(G3)" }, g, res), "Loser of G3");
});

test("columns follow feeds even when every game says round 1 (9/10-team double elim)", () => {
  const de = generateDoubleElim(T(10));
  const lay = layoutSection(de.wbRounds);
  const col = Object.fromEntries(lay.items.map((x) => [x.game.id, x.col]));
  for (const { game } of lay.items)
    for (const s of [game.teamA, game.teamB]) if (s && s.winnerOf && col[s.winnerOf] != null) assert.ok(col[game.id] > col[s.winnerOf], `${game.id} after ${s.winnerOf}`);
});

test("round robin standings count scores, ties and run differential", () => {
  const games = [
    { home: "A", away: "B", key: "k1" }, { home: "B", away: "C", key: "k2" }, { home: "C", away: "A", key: "k3" },
  ];
  const t = standings(["A", "B", "C"], games, { k1: { scoreHome: 10, scoreAway: 2 }, k2: { scoreHome: 5, scoreAway: 5 } });
  assert.deepEqual(t.map((r) => [r.team, r.w, r.l, r.tie, r.rf, r.ra]), [["A", 1, 0, 0, 10, 2], ["C", 0, 0, 1, 5, 5], ["B", 0, 1, 1, 7, 15]]);
});

test("pooled keys are unique and prefixed with the pool", () => {
  const pp = generatePooledRoundRobin(T(12), 3);
  const keys = rrGamesWithKeys("roundRobinPools", pp).map((g) => g.key);
  assert.equal(new Set(keys).size, keys.length);
  assert.ok(keys.every((k) => /^(Pool .+|X):R\d+-\d+$/.test(k)));
  const rr = generateRoundRobin(T(6));
  const data = { rounds: rr.map((r, i) => ({ round: i + 1, games: r.games })), seeds: T(6) };
  const rk = rrGamesWithKeys("roundRobin", data).map((g) => g.key);
  assert.equal(new Set(rk).size, rk.length);
  assert.ok(buildBracketSVG({ type: "roundRobin", data, colors: C }).svg.includes("STANDINGS"));
});

test("team names are escaped", () => {
  const se = generateSingleElim(["<b>Bad & Co</b>", "Ok"]);
  const { svg } = buildBracketSVG({ type: "singleElim", data: se, colors: C, title: "A & B" });
  assert.ok(!svg.includes("<b>"));
  assert.ok(svg.includes("&amp;"));
});

test("no bracket yet throws a clear message", () => {
  assert.throws(() => buildBracketSVG({ type: "singleElim", data: null, colors: C }), /No bracket/);
});

test("every team shows its seed number, and winners carry their seed forward", () => {
  const de = generateDoubleElim(T(8));
  const { svg } = buildBracketSVG({ type: "doubleElim", data: de, colors: C, results: { G1: { winner: "B" } } });
  // Team 8 (seed 8) beat Team 1, so seed 8 now also appears in G5
  const seeds = [...svg.matchAll(/font-weight="700" fill="[^"]+">(\d+)<\/text>/g)].map((m) => Number(m[1]));
  for (let n = 1; n <= 8; n++) assert.ok(seeds.includes(n), `seed ${n} missing`);
  assert.equal(seeds.filter((n) => n === 8).length, 2);
});

import { fmtWhen, fmtSchedule, allBracketGames } from "./bracket-image.mjs";
test("game times read as written and show on the image", () => {
  assert.equal(fmtWhen("2026-12-19T09:30"), "Sat 9:30 AM");
  assert.equal(fmtWhen("2026-12-20T00:05"), "Sun 12:05 AM");
  assert.equal(fmtWhen("2026-12-20T13:00"), "Sun 1:00 PM");
  assert.equal(fmtWhen(""), "");
  assert.equal(fmtSchedule({ when: "2026-12-19T09:30", field: "2" }), "Sat 9:30 AM · Field 2");
  assert.equal(fmtSchedule({ field: "Diamond A" }), "Diamond A");
  const de = generateDoubleElim(T(8));
  const { svg } = buildBracketSVG({ type: "doubleElim", data: de, colors: C, schedule: { G1: { when: "2026-12-19T09:30", field: "2" } } });
  assert.ok(svg.includes("Sat 9:30 AM · Field 2"));
  const pp = generatePooledRoundRobin(T(8), 2);
  const key = rrGamesWithKeys("roundRobinPools", pp)[0].key;
  assert.ok(buildBracketSVG({ type: "roundRobinPools", data: pp, colors: C, schedule: { [key]: { when: "2026-12-19T10:00" } } }).svg.includes("Sat 10:00 AM"));
});
test("game list covers every game once, in game-number order", () => {
  const de = generateDoubleElim(T(8));
  const list = allBracketGames("doubleElim", de);
  assert.deepEqual(list.map((g) => g.key), Array.from({ length: 15 }, (_, i) => `G${i + 1}`));
  assert.equal(list[0].label, "Team 1 vs Team 8");
  const pp = generatePooledRoundRobin(T(8), 2);
  assert.equal(allBracketGames("roundRobinPools", pp).length, 12);
});
