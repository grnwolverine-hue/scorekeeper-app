import assert from "node:assert/strict";
import { generateRoundRobin, splitIntoPools, generatePooledRoundRobin, generateSingleElim, generateDoubleElim, generateTripleElim } from "./brackets.mjs";
import { tripleFinals } from "./bracket-image.mjs";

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

t("single elim: Jamie's confirmed seeding rule (top seeds get byes, worst seeds peeled off, rest mirrored)", () => {
  const r1 = (n) => generateSingleElim(names(n)).rounds[0].games.map((g) => `${g.teamA}v${g.teamB}`).join(" ");
  assert.equal(r1(4), "S1vS4 S2vS3");
  assert.equal(r1(5), "S4vS5");
  assert.equal(r1(6), "S3vS6 S4vS5");
  assert.equal(r1(7), "S2vS5 S3vS4 S6vS7");
  assert.equal(r1(8), "S1vS8 S2vS7 S3vS6 S4vS5");
  assert.equal(r1(10), "S7vS10 S8vS9");
  const se8 = generateSingleElim(names(8));
  assert.deepEqual(se8.rounds[1].games.map((g) => [g.teamA.winnerOf, g.teamB.winnerOf]), [["G1", "G4"], ["G2", "G3"]]);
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

t("triple elim: 3 to 16 teams, playable, everyone but the champion loses 3 times, finals stop at 3 losses", () => {
  for (let n = 3; n <= 16; n++) {
    const te = generateTripleElim(names(n));
    const games = [...te.wbRounds, ...te.lbRounds, ...te.lb2Rounds].flatMap((r) => r.games);
    assert.equal(games.length, 3 * n - 6, `n=${n} bracket games before the finals (WB n-1, 1-loss n-2, 2-loss n-3)`);
    assert.equal(te.lb2Rounds.flatMap((r) => r.games).length, n - 3, `n=${n} 2-loss games`);
    const ids = [...games.map((g) => num(g.id)), ...te.finals.map((f) => num(f.id))].sort((a, b) => a - b);
    assert.deepEqual(ids, ids.map((_, i) => i + 1), `n=${n} numbering G1..`);
    for (let s = 1; s <= 60; s++) {
      const rand = rng(s * 1000 + n);
      const { winners, losses } = playOut(games, rand);
      const lost = { ...losses };
      const who = (slot) => (typeof slot === "string" ? slot : slot.winnerOf ? winners[slot.winnerOf] : null);
      const loserOf = {};
      games.forEach((g) => { const a = typeof g.teamA === "string" ? g.teamA : g.teamA.winnerOf ? winners[g.teamA.winnerOf] : loserOf[g.teamA.from.slice(2, -1)]; const b = typeof g.teamB === "string" ? g.teamB : g.teamB.winnerOf ? winners[g.teamB.winnerOf] : loserOf[g.teamB.from.slice(2, -1)]; loserOf[g.id] = winners[g.id] === a ? b : a; });
      const fr = {};
      const fwin = {};
      const resolve = (slot) =>
        typeof slot === "string" ? slot
        : slot.survivorOf ? (fr[slot.survivorOf[0]] === "A" ? fwin[slot.survivorOf[0]] : fwin[slot.survivorOf[1]])
        : slot.winnerOf ? winners[slot.winnerOf] || fwin[slot.winnerOf]
        : loserOf[slot.from.slice(2, -1)];
      // play the finals through tripleFinals
      let played = 0, state;
      for (let guard = 0; guard < 10; guard++) {
        state = tripleFinals(te, (id) => fr[id] || null);
        const next = state.games.find((g) => g.status === "on" && !fr[g.id]);
        if (!next) break;
        const a = resolve(next.a), b = resolve(next.b);
        assert.ok(a && b && a !== b, `n=${n} finals ${next.label} has two teams`);
        const w = rand() < 0.5 ? "A" : "B";
        fr[next.id] = w;
        fwin[next.id] = w === "A" ? a : b;
        lost[w === "A" ? b : a] = (lost[w === "A" ? b : a] || 0) + 1;
        played++;
      }
      assert.ok(state.champion, `n=${n} has a champion`);
      state.games.forEach((g) => { const f = te.finals.find((x) => x.id === g.id); assert.deepEqual([g.a, g.b], [f.teamA, f.teamB], "finals sides are the stored slots"); });
      const champ = resolve(state.champion);
      for (const x of names(n)) {
        if (x === champ) assert.ok((lost[x] || 0) < 3, `n=${n} champion ${x} has ${lost[x]} losses`);
        else assert.equal(lost[x], 3, `n=${n} ${x} should have 3 losses`);
      }
      const total = games.length + played;
      assert.equal(total, 3 * (n - 1) + (lost[champ] || 0), `n=${n} game count`);
      assert.ok(state.games.every((g) => g.status !== "if"), "nothing left as if-needed once decided");
    }
  }
  assert.throws(() => generateTripleElim(names(17)), /3 to 16/);
  // before any finals results: F1 on, F2 maybe, GF1 on, GF2-GF4 maybe
  const te8 = generateTripleElim(names(8));
  assert.deepEqual(tripleFinals(te8, () => null).games.map((g) => g.status), ["on", "if", "on", "if", "if", "if"]);
  // 1-loss champion wins F1: F2 off, series can take at most 4 games
  assert.deepEqual(tripleFinals(te8, (id) => (id === te8.finals[0].id ? "A" : null)).games.map((g) => g.status), ["on", "off", "on", "if", "if", "if"]);
});

t("triple elim: from 6 teams up, no straight rematch in the 2-loss bracket", () => {
  for (let n = 6; n <= 16; n++) {
    const te = generateTripleElim(names(n));
    const side2 = new Set(te.lb2Rounds.flatMap((r) => r.games.map((g) => g.id)));
    const games = [...te.wbRounds, ...te.lbRounds, ...te.lb2Rounds].flatMap((r) => r.games).sort((a, b) => num(a.id) - num(b.id));
    for (let s = 1; s <= 200; s++) {
      const rand = rng(s * 77 + n);
      const win = {}, lose = {}, last = {};
      const who = (sl) => (typeof sl === "string" ? sl : sl.winnerOf ? win[sl.winnerOf] : lose[sl.from.slice(2, -1)]);
      games.forEach((g) => {
        const a = who(g.teamA), b = who(g.teamB);
        if (side2.has(g.id)) assert.ok(last[a] !== b && last[b] !== a, `n=${n} ${g.id}: ${a} and ${b} just played each other`);
        const w = rand() < 0.5 ? a : b;
        win[g.id] = w; lose[g.id] = w === a ? b : a;
        last[a] = b; last[b] = a;
      });
    }
  }
});

console.log(`${passed} tests passed`);
