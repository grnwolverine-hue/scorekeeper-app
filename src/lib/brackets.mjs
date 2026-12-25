// Tournament bracket generators: round robin, pools, single and double elimination.
// Moved out of scorekeeper-live-game.jsx on Dec 11 so they can be unit tested (brackets.test.mjs).
// Changes from the Dec 9 version:
//  - Round robin balances home and away (seed 1 used to be home every game).
//  - Pools are filled snake-style (A,B,C,C,B,A...) so each pool gets an even mix of seeds.
//  - Games are numbered G1, G2 ... in the order they can be played, the way printed brackets read.
//  - Bracket data carries the seed list so the screen can show it.
// Stored shapes are unchanged (Firestore can't hold nested arrays, so rounds stay {round, games}).

export function generateRoundRobin(teamNames) {
  const teams = [...teamNames];
  const hasBye = teams.length % 2 !== 0;
  if (hasBye) teams.push("BYE");
  const n = teams.length;
  const rounds = [];
  const arr = [...teams];
  for (let round = 0; round < n - 1; round++) {
    const roundGames = [];
    let byeTeam = null;
    for (let i = 0; i < n / 2; i++) {
      // Circle method. The rotation already alternates home and away for every team except the
      // fixed one (i = 0), so only the fixed team's game swaps, on odd rounds. Every team ends up
      // with home and away counts within one of each other.
      const swap = i === 0 && round % 2 === 1;
      const home = swap ? arr[n - 1 - i] : arr[i];
      const away = swap ? arr[i] : arr[n - 1 - i];
      if (home === "BYE") byeTeam = away;
      else if (away === "BYE") byeTeam = home;
      else roundGames.push({ round: round + 1, home, away });
    }
    rounds.push({ games: roundGames, byeTeam });
    const fixed = arr[0];
    const rest = arr.slice(1);
    rest.unshift(rest.pop());
    arr.splice(0, arr.length, fixed, ...rest);
  }
  return rounds;
}

// Splits teams (in seed order) into P pools snake-style: A,B,C then C,B,A and so on, so pool sizes
// differ by at most 1 (10 teams into 3 pools -> 4,3,3) and each pool gets an even mix of strong and
// weak seeds (3 pools of 3: A gets 1,6,7, B gets 2,5,8, C gets 3,4,9).
export function splitIntoPools(teamNames, poolCount) {
  const pools = Array.from({ length: poolCount }, () => []);
  teamNames.forEach((name, i) => {
    const lap = Math.floor(i / poolCount);
    const pos = i % poolCount;
    pools[lap % 2 === 0 ? pos : poolCount - 1 - pos].push(name);
  });
  return pools;
}

// Generates independent round-robin schedules for each pool, then — the
// actual fix for the "more than one team with a bye" problem — checks
// every round for multiple pools each having a team sitting idle at the
// same time, and matches those idle teams against each other in an extra
// cross-pool game instead of leaving them both sitting out. A round should
// never have more than one team simultaneously idle when there's another
// idle team it could play instead. Verified: no team is ever double-booked
// between a pool game and a cross-pool game, and no cross-pool pairing
// ever repeats across the schedule.
export function generatePooledRoundRobin(teamNames, poolCount) {
  const poolTeams = splitIntoPools(teamNames, poolCount);
  const pools = poolTeams.map((teams, i) => ({
    name: `Pool ${String.fromCharCode(65 + i)}`,
    teams,
    schedule: generateRoundRobin(teams),
  }));
  const maxRounds = Math.max(...pools.map((p) => p.schedule.length));
  const crossPoolGamesByRound = {};
  for (let r = 0; r < maxRounds; r++) {
    const byeTeamsThisRound = [];
    pools.forEach((p) => {
      const round = p.schedule[r];
      if (round && round.byeTeam) byeTeamsThisRound.push(round.byeTeam);
    });
    const gamesThisRound = [];
    for (let i = 0; i + 1 < byeTeamsThisRound.length; i += 2) {
      gamesThisRound.push({ home: byeTeamsThisRound[i], away: byeTeamsThisRound[i + 1] });
    }
    if (gamesThisRound.length > 0) crossPoolGamesByRound[String(r + 1)] = gamesThisRound;
  }
  return {
    pools: pools.map((p) => ({
      name: p.name,
      teams: p.teams,
      rounds: p.schedule.map((r, i) => ({ round: i + 1, games: r.games })),
    })),
    crossPoolGamesByRound,
    maxRounds,
  };
}

function isPow2(n) {
  return n > 0 && (n & (n - 1)) === 0;
}
function nextPowerOf2(n) {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}
function buildFirstRoundSlots(n, size) {
  const byeCount = size - n;
  const byeSeeds = Array.from({ length: byeCount }, (_, i) => i + 1);
  let remaining = Array.from({ length: n - byeCount }, (_, i) => byeCount + i + 1);
  const worstPairs = [];
  while (!isPow2(remaining.length) && remaining.length > 0) {
    const b = remaining.pop();
    const a = remaining.pop();
    worstPairs.push([a, b]);
  }
  const mirrored = [];
  let r = [...remaining];
  while (r.length > 1) {
    mirrored.push([r[0], r[r.length - 1]]);
    r = r.slice(1, -1);
  }
  return { byeSeeds, worstPairs, mirrored };
}
// Seeding rule confirmed by Jamie against real brackets for 4 to 10 teams (see the Aug 20 technical
// reference): top seeds get the byes, the worst remaining seeds are peeled off into their own games
// until a power of 2 is left, the rest is mirrored best vs worst, and the same rule repeats each round.
// This is deliberately NOT the textbook "mirror the padded bracket" placement. Don't change it
// without Jamie's say-so.
function buildSingleElim(teamNames) {
  const n = teamNames.length;
  const size = nextPowerOf2(n);
  const teamAt = (seed) => teamNames[seed - 1];
  const { byeSeeds, worstPairs, mirrored } = buildFirstRoundSlots(n, size);
  const rounds = [];
  let roundNum = 1;
  const round1Games = [];
  const feedsInto = {};
  let entries = [
    ...byeSeeds.map((s) => ({ bestSeed: s, slot: teamAt(s) })),
    ...worstPairs.map(([a, b]) => ({ bestSeed: a, teamA: teamAt(a), teamB: teamAt(b) })),
    ...mirrored.map(([a, b]) => ({ bestSeed: a, teamA: teamAt(a), teamB: teamAt(b) })),
  ].sort((x, y) => x.bestSeed - y.bestSeed);
  entries.forEach((e) => {
    if (e.slot !== undefined) return;
    const id = `R1M${round1Games.length + 1}`;
    round1Games.push({ round: 1, id, teamA: e.teamA, teamB: e.teamB, bestSeed: e.bestSeed });
    e.slot = { winnerOf: id };
  });
  if (round1Games.length > 0) rounds.push({ round: 1, games: round1Games });
  entries = entries.map((e) => ({ bestSeed: e.bestSeed, slot: e.slot }));
  roundNum = 2;
  while (entries.length > 1) {
    let rem = [...entries];
    const worst = [];
    while (!isPow2(rem.length) && rem.length > 0) {
      const b = rem.pop();
      const a = rem.pop();
      worst.push([a, b]);
    }
    const mir = [];
    let r2 = [...rem];
    while (r2.length > 1) {
      mir.push([r2[0], r2[r2.length - 1]]);
      r2 = r2.slice(1, -1);
    }
    const roundGames = [];
    const nextEntries = [];
    [...worst, ...mir].forEach(([a, b]) => {
      const id = `R${roundNum}M${roundGames.length + 1}`;
      roundGames.push({ round: roundNum, id, teamA: a.slot, teamB: b.slot, bestSeed: a.bestSeed });
      if (a.slot && a.slot.winnerOf) feedsInto[a.slot.winnerOf] = id;
      if (b.slot && b.slot.winnerOf) feedsInto[b.slot.winnerOf] = id;
      nextEntries.push({ bestSeed: a.bestSeed, slot: { winnerOf: id } });
    });
    rounds.push({ round: roundNum, games: roundGames });
    entries = nextEntries.sort((x, y) => x.bestSeed - y.bestSeed);
    roundNum++;
  }
  return { bracketSize: size, rounds, feedsInto };
}

export function generateSingleElim(teamNames) {
  return renumberGames({ ...buildSingleElim(teamNames), seeds: [...teamNames] });
}

function explicitBracket9or10(teamNames) {
  const n = teamNames.length;
  const s = (seed) => teamNames[seed - 1];
  const wb = [];
  const wbGame = (id, teamA, teamB) => {
    wb.push({ id, teamA, teamB });
    return { winnerOf: id };
  };
  const lb = [];
  const lbGame = (id, teamA, teamB, kind) => {
    lb.push({ id, teamA, teamB, kind });
    return { winnerOf: id };
  };
  const L = (id) => ({ from: `L(${id})` });
  let grandFinal, bracketReset;
  if (n === 9) {
    const w1 = wbGame("G1", s(9), s(8));
    const w2 = wbGame("G2", s(6), s(3));
    const w3 = wbGame("G3", s(2), s(7));
    const w4 = wbGame("G4", s(5), s(4));
    const w5 = wbGame("G5", w1, s(1));
    const w9 = wbGame("G9", w3, w2);
    const w10 = wbGame("G10", w4, w5);
    const w13 = wbGame("G13", w10, w9);
    const l6 = lbGame("G6", L("G1"), L("G2"), "consolidation");
    const l7 = lbGame("G7", L("G3"), L("G4"), "consolidation");
    const l8 = lbGame("G8", L("G5"), l6, "drop-down");
    const l11 = lbGame("G11", l7, L("G9"), "drop-down");
    const l12 = lbGame("G12", l8, L("G10"), "drop-down");
    const l14 = lbGame("G14", l11, l12, "drop-down");
    const l15 = lbGame("G15", l14, L("G13"), "drop-down");
    grandFinal = { id: "G16", teamA: w13, teamB: l15, note: "WB champion vs LB champion" };
    bracketReset = { id: "G17", note: "Only played if the LB champion wins G16 — the WB champion's first loss" };
  } else {
    const w1 = wbGame("G1", s(9), s(10));
    const w2 = wbGame("G2", s(8), s(7));
    const w3 = wbGame("G3", s(5), s(4));
    const w4 = wbGame("G4", s(6), s(3));
    const w5 = wbGame("G5", w1, s(1));
    const w6 = wbGame("G6", s(2), w2);
    const w11 = wbGame("G11", w3, w5);
    const w12 = wbGame("G12", w6, w4);
    const w16 = wbGame("G16", w11, w12);
    const l7 = lbGame("G7", L("G2"), L("G5"), "consolidation");
    const l8 = lbGame("G8", L("G6"), L("G1"), "consolidation");
    const l9 = lbGame("G9", l7, L("G3"), "drop-down");
    const l10 = lbGame("G10", l8, L("G4"), "drop-down");
    const l13 = lbGame("G13", l9, L("G12"), "drop-down");
    const l14 = lbGame("G14", l10, L("G11"), "drop-down");
    const l15 = lbGame("G15", l14, l13, "drop-down");
    const l17 = lbGame("G17", l15, L("G16"), "drop-down");
    grandFinal = { id: "G18", teamA: w16, teamB: l17, note: "WB champion vs LB champion" };
    bracketReset = { id: "G19", note: "Only played if the LB champion wins G18 — the WB champion's first loss" };
  }
  return { bracketSize: 16, wbRounds: [{ round: 1, games: wb }], lbRounds: [{ round: 1, games: lb }], grandFinal, bracketReset };
}

export function generateDoubleElim(teamNames) {
  if (teamNames.length === 9 || teamNames.length === 10) return { ...explicitBracket9or10(teamNames), seeds: [...teamNames] };
  const { bracketSize, rounds: wbRounds, feedsInto } = buildSingleElim(teamNames);
  const lbRounds = [];
  let lbCounter = 0;
  function makeGame(a, b, kind, roundBucket, newTarget) {
    lbCounter++;
    const id = `LB${lbCounter}`;
    roundBucket.push({ id, teamA: a.source, teamB: b.source, kind });
    const seeds = [a.bestSeed, b.bestSeed].filter((s) => s !== undefined);
    return { source: { winnerOf: id }, bestSeed: seeds.length ? Math.min(...seeds) : undefined, lineageTarget: newTarget || null };
  }
  function selfConsolidate(waiting) {
    let changed = true;
    while (changed) {
      changed = false;
      const groups = {};
      waiting.forEach((w, i) => {
        if (!w.lineageTarget) return;
        (groups[w.lineageTarget] = groups[w.lineageTarget] || []).push(i);
      });
      for (const key of Object.keys(groups)) {
        const idxs = groups[key];
        if (idxs.length >= 2) {
          idxs.sort((a, b) => waiting[a].bestSeed - waiting[b].bestSeed);
          const a = waiting[idxs[0]];
          const b = waiting[idxs[1]];
          const bucket = [];
          const winner = makeGame(a, b, "drop-down", bucket, key);
          lbRounds.push({ round: lbRounds.length + 1, games: bucket, kind: "drop-down" });
          waiting = waiting.filter((_, i) => i !== idxs[0] && i !== idxs[1]);
          waiting.push(winner);
          changed = true;
          break;
        }
      }
    }
    return waiting;
  }
  let waiting = [];
  for (let wbRoundIdx = 0; wbRoundIdx < wbRounds.length; wbRoundIdx++) {
    const wbRound = wbRounds[wbRoundIdx];
    const kind = wbRoundIdx === 0 ? "consolidation" : "drop-down";
    let pool = wbRound.games.map((g) => ({
      source: { from: `L(${g.id})` },
      lineageTarget: feedsInto[g.id] || null,
      bestSeed: g.bestSeed,
      originGameId: g.id,
    }));
    const bucket = [];
    const resolvedThisRound = [];
    const directMatches = waiting
      .map((w) => ({ w, dropIdx: pool.findIndex((p) => p.originGameId === w.lineageTarget) }))
      .filter((m) => m.dropIdx >= 0);
    if (directMatches.length >= 2) {
      const sorted = [...directMatches].sort((x, y) => x.w.bestSeed - y.w.bestSeed);
      for (let i = 0; i + 1 < sorted.length; i += 2) {
        const m1 = sorted[i];
        const m2 = sorted[i + 1];
        const drop1 = pool[m1.dropIdx];
        const drop2 = pool[m2.dropIdx];
        resolvedThisRound.push(makeGame(m1.w, drop2, kind, bucket, drop2.lineageTarget));
        resolvedThisRound.push(makeGame(m2.w, drop1, kind, bucket, drop1.lineageTarget));
      }
      if (sorted.length % 2 === 1) {
        const last = sorted[sorted.length - 1];
        const drop = pool[last.dropIdx];
        resolvedThisRound.push(makeGame(last.w, drop, kind, bucket, drop.lineageTarget));
      }
      const usedIds = new Set(directMatches.map((m) => pool[m.dropIdx].originGameId));
      pool = pool.filter((p) => !usedIds.has(p.originGameId));
      waiting = waiting.filter((w) => !directMatches.some((m) => m.w === w));
    } else if (directMatches.length === 1) {
      const { w, dropIdx } = directMatches[0];
      const dropper = pool[dropIdx];
      pool = pool.filter((_, i) => i !== dropIdx);
      resolvedThisRound.push(makeGame(w, dropper, kind, bucket, dropper.lineageTarget));
      waiting = waiting.filter((x) => x !== w);
    }
    const groups = {};
    pool.forEach((p) => {
      const key = p.lineageTarget || `solo-${p.originGameId}`;
      (groups[key] = groups[key] || []).push(p);
    });
    const leftoverDrops = [];
    Object.values(groups).forEach((group) => {
      group.sort((x, y) => x.bestSeed - y.bestSeed);
      while (group.length > 1) {
        const a = group.shift();
        const b = group.shift();
        resolvedThisRound.push(makeGame(a, b, kind, bucket, a.lineageTarget));
      }
      if (group.length === 1) leftoverDrops.push(group[0]);
    });
    if (bucket.length > 0) lbRounds.push({ round: lbRounds.length + 1, games: bucket, kind });
    waiting = selfConsolidate([...waiting, ...leftoverDrops, ...resolvedThisRound]);
  }
  const wbChampGame = wbRounds[wbRounds.length - 1].games[0];
  const wbChampion = { winnerOf: wbChampGame.id };
  const lbChampion = waiting[0].source;
  const grandFinal = { id: "GF1", teamA: wbChampion, teamB: lbChampion, note: "WB champion vs LB champion" };
  const bracketReset = { id: "GF2", note: "Only played if the LB champion wins GF1 — the WB champion's first loss" };
  const out = renumberGames({ bracketSize, wbRounds, lbRounds, grandFinal, bracketReset, seeds: [...teamNames] });
  out.bracketReset.note = `Only played if the LB champion wins ${out.grandFinal.id} — the WB champion's first loss`;
  return out;
}

// Renames every game to G1, G2 ... in the order games can be played. Single elimination goes round
// by round. In double elimination a game comes after every game it waits on, and at the same depth winners-bracket games come before losers-bracket games (how
// printed double-elimination brackets are numbered). The grand final and the reset game come last.
function renumberGames(bracket) {
  const groups = bracket.wbRounds ? [["wbRounds", 0], ["lbRounds", 1]] : [["rounds", 0]];
  const all = [];
  groups.forEach(([key, side]) => bracket[key].forEach((r, ri) => r.games.forEach((g, gi) => all.push({ g, side, ri, gi }))));
  const byId = Object.fromEntries(all.map((x) => [x.g.id, x]));
  const refOf = (slot) => (slot && slot.winnerOf) || (slot && slot.from && slot.from.slice(2, -1)) || null;
  const depth = {};
  const depthOf = (id) => {
    if (depth[id] !== undefined) return depth[id];
    const { g } = byId[id];
    const deps = [refOf(g.teamA), refOf(g.teamB)].filter((d) => d && byId[d]);
    depth[id] = deps.length ? 1 + Math.max(...deps.map(depthOf)) : 0;
    return depth[id];
  };
  // Single elimination simply numbers round by round, top of the bracket down.
  if (bracket.wbRounds) all.sort((x, y) => depthOf(x.g.id) - depthOf(y.g.id) || x.side - y.side || x.ri - y.ri || x.gi - y.gi);
  const map = {};
  all.forEach((x, i) => (map[x.g.id] = `G${i + 1}`));
  if (bracket.grandFinal) map[bracket.grandFinal.id] = `G${all.length + 1}`;
  if (bracket.bracketReset) map[bracket.bracketReset.id] = `G${all.length + 2}`;
  const fix = (slot) => {
    if (!slot || typeof slot === "string") return slot;
    if (slot.winnerOf) return { winnerOf: map[slot.winnerOf] };
    if (slot.from) return { from: `L(${map[slot.from.slice(2, -1)]})` };
    return slot;
  };
  const fixGame = (g) => ({ ...g, id: map[g.id], teamA: fix(g.teamA), teamB: fix(g.teamB) });
  const out = { ...bracket };
  groups.forEach(([key]) => (out[key] = bracket[key].map((r) => ({ ...r, games: r.games.map(fixGame) }))));
  if (bracket.feedsInto) out.feedsInto = Object.fromEntries(Object.entries(bracket.feedsInto).map(([k, v]) => [map[k], map[v]]));
  if (bracket.grandFinal) out.grandFinal = fixGame(bracket.grandFinal);
  if (bracket.bracketReset) out.bracketReset = { ...bracket.bracketReset, id: map[bracket.bracketReset.id] };
  return out;
}


// ---------------------------------------------------------------------------------------------------------
// Triple elimination (Jamie, Dec 24: "true triple knockout", out after the 3rd loss). 3 to 12 teams
// (Jamie, Dec 25: "12 teams is enough").
// - Winners bracket and 1-loss bracket: exactly the double-elimination bracket (same seeding, same losers
//   bracket rules, same hand-built 9-10 team layout).
// - 2-loss bracket: every 1-loss-bracket loser drops in, in waves (one per 1-loss round). When survivors
//   outnumber the new arrivals they play each other first; then survivors play arrivals, best seed against
//   worst; leftover arrivals play each other and an odd one waits. NOT yet checked against a real triple-
//   elimination bracket (claude/BIG_TOURNAMENTS_PLAN_DEC24.md).
// - Finals until someone has 3 losses: F1 = 1-loss champion vs 2-loss champion, F2 only if the 2-loss
//   champion wins F1 (both then have 2 losses); then the championship series against the winners-bracket
//   champion (0 losses): GF1, and GF2-GF4 only if needed. tripleFinals() works out which are played.
// Games = 3 x (teams - 1) + the champion's losses (0-2).
export const TRIPLE_MIN = 3, TRIPLE_MAX = 12;
export function generateTripleElim(teamNames) {
  const n = teamNames.length;
  if (n < TRIPLE_MIN || n > TRIPLE_MAX) throw new Error(`Triple elimination needs ${TRIPLE_MIN} to ${TRIPLE_MAX} teams.`);
  const d = generateDoubleElim(teamNames);
  const all = {};
  [...d.wbRounds, ...d.lbRounds].forEach((r) => r.games.forEach((g) => (all[g.id] = g)));
  // Rough strength of whoever comes out of a slot: a seed number (lower = better). A game's winner is the
  // better of its two sides, its loser the worse.
  const seedNo = (name) => {
    const i = teamNames.indexOf(name);
    return i < 0 ? 99 : i + 1;
  };
  const memo = {};
  const sides = (id) => {
    if (memo[id]) return memo[id];
    const g = all[id];
    const a = slotSeed(g.teamA), b = slotSeed(g.teamB);
    return (memo[id] = { win: Math.min(a, b), lose: Math.max(a, b) });
  };
  function slotSeed(slot) {
    if (typeof slot === "string") return seedNo(slot);
    if (slot && slot.winnerOf) return sides(slot.winnerOf).win;
    if (slot && slot.from) return sides(slot.from.slice(2, -1)).lose;
    return 99;
  }
  let tCounter = 0;
  const lb2Rounds = [];
  const game = (a, b, bucket) => {
    const id = `T${++tCounter}`;
    const [x, y] = a.seed <= b.seed ? [a, b] : [b, a];
    bucket.push({ id, teamA: x.source, teamB: y.source });
    return { source: { winnerOf: id }, seed: x.seed, drop: null };
  };
  // No straight rematch: a team that dropped from 1-loss game G and hasn't played since never meets the loser of
  // a later 1-loss game H that the winner of G went on to (that loser could be the team that just beat it).
  const ledTo = (g, h) => {
    const x = all[h];
    return !!x && [x.teamA, x.teamB].some((sl) => sl && sl.winnerOf && (sl.winnerOf === g || ledTo(g, sl.winnerOf)));
  };
  const clash = (p, q) => !!(p.drop && q.drop) && (ledTo(p.drop, q.drop) || ledTo(q.drop, p.drop));
  // take the worst-seeded entry of list that doesn't clash with p (the worst one if they all do)
  const pickFor = (p, list) => {
    for (let i = list.length - 1; i >= 0; i--) if (!clash(p, list[i])) return list.splice(i, 1)[0];
    return list.pop();
  };
  const consolidate = (waiting) => {
    const bucket = [];
    const w = [...waiting].sort((p, q) => p.seed - q.seed);
    const out = [];
    while (w.length >= 2) {
      const p = w.shift();
      out.push(game(p, pickFor(p, w), bucket));
    }
    out.push(...w);
    lb2Rounds.push({ round: lb2Rounds.length + 1, games: bucket });
    return out;
  };
  // Waves follow when each 1-loss game can be played (after the 1-loss games that feed it), not the stored round:
  // the hand-built 9- and 10-team brackets keep every game in "round 1".
  const lbIds = new Set(d.lbRounds.flatMap((r) => r.games.map((g) => g.id)));
  const colOf = {};
  const lbCol = (g, ri) => {
    if (colOf[g.id] != null) return colOf[g.id];
    const feeds = [g.teamA, g.teamB].filter((x) => x && x.winnerOf && lbIds.has(x.winnerOf)).map((x) => all[x.winnerOf]);
    return (colOf[g.id] = Math.max(ri, ...feeds.map((f) => 1 + lbCol(f, 0))));
  };
  const waves = [];
  d.lbRounds.forEach((r, ri) => r.games.forEach((g) => (waves[lbCol(g, ri)] = waves[lbCol(g, ri)] || []).push(g)));
  let waiting = [];
  waves.filter(Boolean).forEach((games) => {
    const pool = games.map((g) => ({ source: { from: `L(${g.id})` }, seed: sides(g.id).lose, drop: g.id })).sort((p, q) => p.seed - q.seed);
    while (waiting.length > pool.length && waiting.length >= 2) waiting = consolidate(waiting);
    const bucket = [];
    const next = [];
    const surv = [...waiting].sort((p, q) => p.seed - q.seed);
    while (surv.length && pool.length) {
      const p = surv.shift();
      next.push(game(p, pickFor(p, pool), bucket));
    }
    while (pool.length >= 2) {
      const p = pool.shift();
      next.push(game(p, pickFor(p, pool), bucket));
    }
    next.push(...surv, ...pool);
    if (bucket.length) lb2Rounds.push({ round: lb2Rounds.length + 1, games: bucket });
    waiting = next;
  });
  while (waiting.length > 1) waiting = consolidate(waiting);
  const wbChampion = d.grandFinal.teamA;
  const lbChampion = d.grandFinal.teamB;
  const lb2Champion = waiting[0].source;
  // Every finals game has fixed slots: F1 and F2 are the same two teams; GF1-GF4 are the winners-bracket
  // champion against whoever comes through F1/F2 ({ survivorOf: [F1, F2] }: F1's winner, or F2's if it was played).
  const surv = { survivorOf: ["F1", "F2"] };
  const finals = [
    { id: "F1", teamA: lbChampion, teamB: lb2Champion, note: "1-loss champion vs 2-loss champion" },
    { id: "F2", teamA: lbChampion, teamB: lb2Champion, note: "Only if the 2-loss champion wins F1" },
    { id: "GF1", teamA: wbChampion, teamB: surv, note: "Championship" },
    { id: "GF2", teamA: wbChampion, teamB: surv, note: "Only if needed" },
    { id: "GF3", teamA: wbChampion, teamB: surv, note: "Only if needed" },
    { id: "GF4", teamA: wbChampion, teamB: surv, note: "Only if needed" },
  ];
  // Renumber everything G1.. in playable order (winners, then 1-loss, then 2-loss at the same depth), finals last.
  const groups = [["wbRounds", 0, d.wbRounds], ["lbRounds", 1, d.lbRounds], ["lb2Rounds", 2, lb2Rounds]];
  const list = [];
  groups.forEach(([, side, rounds]) => rounds.forEach((r, ri) => r.games.forEach((g, gi) => list.push({ g, side, ri, gi }))));
  const byId = Object.fromEntries(list.map((x) => [x.g.id, x]));
  const refOf = (slot) => (slot && slot.winnerOf) || (slot && slot.from && slot.from.slice(2, -1)) || null;
  const depth = {};
  const depthOf = (id) => {
    if (depth[id] !== undefined) return depth[id];
    const { g } = byId[id];
    const deps = [refOf(g.teamA), refOf(g.teamB)].filter((x) => x && byId[x]);
    return (depth[id] = deps.length ? 1 + Math.max(...deps.map(depthOf)) : 0);
  };
  list.sort((x, y) => depthOf(x.g.id) - depthOf(y.g.id) || x.side - y.side || x.ri - y.ri || x.gi - y.gi);
  const map = {};
  list.forEach((x, i) => (map[x.g.id] = `G${i + 1}`));
  finals.forEach((f, i) => (map[f.id] = `G${list.length + i + 1}`));
  const fix = (slot) => {
    if (!slot || typeof slot === "string") return slot;
    if (slot.survivorOf) return { survivorOf: slot.survivorOf.map((x) => map[x]) };
    if (slot.winnerOf) return { winnerOf: map[slot.winnerOf] };
    if (slot.from) return { from: `L(${map[slot.from.slice(2, -1)]})` };
    return slot;
  };
  const fixGame = (g) => ({ ...g, id: map[g.id], teamA: fix(g.teamA), teamB: fix(g.teamB) });
  const out = {
    bracketSize: d.bracketSize,
    wbRounds: d.wbRounds.map((r) => ({ ...r, games: r.games.map(fixGame) })),
    lbRounds: d.lbRounds.map((r) => ({ ...r, games: r.games.map(fixGame) })),
    lb2Rounds: lb2Rounds.map((r) => ({ ...r, games: r.games.map(fixGame) })),
    finals: finals.map((f) => ({ ...f, id: map[f.id], label: f.id, teamA: fix(f.teamA), teamB: fix(f.teamB) })),
    wbChampion: fix(wbChampion),
    seeds: [...teamNames],
  };
  out.finals[1].note = `Only if the 2-loss champion wins ${out.finals[0].id}`;
  return out;
}

// Which finals games get played: tripleFinals() in bracket-image.mjs (kept there so the push function's copy has it).
