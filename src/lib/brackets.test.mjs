import assert from "node:assert/strict";
import { generateRoundRobin, splitIntoPools, generatePooledRoundRobin, generateSingleElim, generateDoubleElim, standardSeedOrder } from "./brackets.mjs";

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log("ok -", name); };
const names = (n) => Array.from({ length: n }, (_, i) => `S${i + 1}`);
const num = (id) => Number(id.slice(1));
function rng(a) { return () => { a = (a + 0x6d2b79f5) | 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }

// Plays a bracket out with random winners. Returns the games in the order played, and checks
// that every game only waits on games with a lower number.
function playOut(games, rand) {
  const winners = {}, losers = {}, losses = {};
  const who = (s) => (typeof s === "string" ? s : s.winnerOf ? winners[s.winnerOf] : losers[s.from.slice(2, -1)]);
  for (const g of [...games].sort((x, y) => num(x.id) - num(y.id))) {
    for (const s of [g.teamA, g.teamB]) if (typeof s !== "string") assert.ok(num(s.winnerOf || s.from.slice(2, -1)) < num(g.id), `${g.id} waits on a later game`);
    const a = who(g.teamA), b = who(g.teamB);
    assert.ok(a && b && a !== b, `${g.id} has two different teams (${a}, ${b})`);
    const w = rand() < 0.5 ? a : b, l = w === a ? b : a;
    winners[g.id] = w; losers[g.id] = l; losses[l] = (losses[l] || 0) + 1;
  }
  return { winners, losses };
}

t("round robin: everyone plays everyone once, never twice in a round, home and away balanced", () => {
  for (let n = 2; n <= 16; n++) {
    const rounds = generateRoundRobin(names(n));
    const met = new Set(), home = {}, away = {};
    rounds.forEach((r) => {
      const seen = new Set();
      r.games.forEach((g) => {
        for (const x of [g.home, g.away]) { assert.ok(!seen.has(x), `n=${n} ${x} twice in a round`); seen.add(x); }
        const key = [g.home, g.away].sort().join("|");
        assert.ok(!met.has(key), `n=${n} repeat ${key}`); met.add(key);
        home[g.home] = (home[g.home] || 0) + 1; away[g.away] = (away[g.away] || 0) + 1;
      });
    });
    assert.equal(met.size, (n * (n - 1)) / 2);
    names(n).forEach((x) => assert.ok(Math.abs((home[x] || 0) - (away[x] || 0)) <= 1, `n=${n} ${x} home ${home[x]} away ${away[x]}`));
  }
});

t("pools: snake fill, sizes within one", () => {
  assert.deepEqual(splitIntoPools(names(9), 3), [["S1", "S6", "S7"], ["S2", "S5", "S8"], ["S3", "S4", "S9"]]);
  assert.deepEqual(splitIntoPools(names(10), 3).map((p) => p.length).sort(), [3, 3, 4]);
  assert.deepEqual(splitIntoPools(names(8), 2), [["S1", "S4", "S5", "S8"], ["S2", "S3", "S6", "S7"]]);
  const p = generatePooledRoundRobin(names(10), 3);
  assert.equal(p.pools[0].name, "Pool A");
});

t("standard seed order", () => {
  assert.deepEqual(standardSeedOrder(8), [1, 8, 4, 5, 2, 7, 3, 6]);
  assert.deepEqual(standardSeedOrder(4), [1, 4, 2, 3]);
});

t("single elim: standard first round, top seeds get the byes", () => {
  const r1 = (n) => generateSingleElim(names(n)).rounds[0].games.map((g) => `${g.teamA}v${g.teamB}`).sort().join(" ");
  assert.equal(r1(7), "S2vS7 S3vS6 S4vS5");
  assert.equal(r1(6), "S3vS6 S4vS5");
  assert.equal(r1(11), "S6vS11 S7vS10 S8vS9");
  assert.equal(r1(14), "S3vS14 S4vS13 S5vS12 S6vS11 S7vS10 S8vS9");
  assert.equal(r1(8), "S1vS8 S2vS7 S3vS6 S4vS5");
  const se8 = generateSingleElim(names(8));
  assert.deepEqual(se8.rounds[1].games.map((g) => [g.teamA.winnerOf, g.teamB.winnerOf]), [["G1", "G2"], ["G3", "G4"]]);
  assert.deepEqual(se8.seeds, names(8));
});

t("single elim: n-1 games numbered G1.. in playable order, one champion", () => {
  for (let n = 2; n <= 33; n++) {
    const se = generateSingleElim(names(n));
    const games = se.rounds.flatMap((r) => r.games);
    assert.equal(games.length, n - 1);
    assert.deepEqual(games.map((g) => g.id), games.map((_, i) => `G${i + 1}`));
    for (let s = 1; s <= 20; s++) {
      const { losses } = playOut(games, rng(s * n));
      assert.equal(Object.keys(losses).length, n - 1);
    }
  }
});

t("double elim: playable for 3 to 32 teams, everyone but the champion loses twice", () => {
  for (let n = 3; n <= 32; n++) {
    const de = generateDoubleElim(names(n));
    const games = [...de.wbRounds.flatMap((r) => r.games), ...de.lbRounds.flatMap((r) => r.games), de.grandFinal];
    assert.equal(games.length, 2 * n - 2, `n=${n} game count`);
    assert.deepEqual(games.map((g) => num(g.id)).sort((a, b) => a - b), games.map((_, i) => i + 1), `n=${n} numbering`);
    assert.equal(de.bracketReset.id, `G${2 * n - 1}`);
    assert.ok(de.bracketReset.note.includes(de.grandFinal.id));
    for (let s = 1; s <= 40; s++) {
      const { winners, losses } = playOut(games, rng(s * 100 + n));
      const champ = winners[de.grandFinal.id];
      const twice = names(n).filter((x) => x !== champ && losses[x] !== 2);
      // When the losers-bracket champion wins the grand final, both finalists have one loss until the reset game.
      const lbChampWon = losses[champ] === 1;
      assert.ok(twice.length === 0 || (lbChampWon && twice.length === 1 && losses[twice[0]] === 1), `n=${n} losses ${JSON.stringify(losses)}`);
    }
  }
});

console.log(`${passed} tests passed`);
