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

import { computeSchedule } from "./bracket-image.mjs";
test("round 1 times fill the rest of the bracket by game number, field by field", () => {
  const de = generateDoubleElim(T(8));
  const e = {
    G1: { when: "2026-12-19T09:00", field: "1" }, G2: { when: "2026-12-19T09:00", field: "2" },
    G3: { when: "2026-12-19T10:15", field: "1" }, G4: { when: "2026-12-19T10:15", field: "2" },
  };
  const s = computeSchedule("doubleElim", de, e, 75);
  // G5 = winner G1 vs winner G4: G4 ends 11:30; G6 (G2 v G3) also 11:30; G7 (losers of G1,G4) 11:30 too
  assert.equal(s.G5.when, "2026-12-19T11:30");
  assert.equal(s.G6.when, "2026-12-19T11:30");
  // G4's winner just finished on Field 2, so G5 goes there (no back-to-back field change); G3's winner keeps Field 1
  assert.deepEqual([s.G5.field, s.G6.field], ["2", "1"]);
  assert.equal(s.G7.when, "2026-12-19T12:45"); // both fields busy until 12:45
  for (let i = 1; i <= 15; i++) assert.ok(s[`G${i}`] && s[`G${i}`].when, `G${i} has a time`);
  // every game starts after the games that feed it end
  assert.ok(s.G14.when > s.G13.when && s.G15.when > s.G14.when);
  assert.ok(Object.values(s).every((x) => !x.changed));
});

test("a game running long pushes later games on its field and down the bracket, never earlier", () => {
  const de = generateDoubleElim(T(8));
  const e = {
    G1: { when: "2026-12-19T09:00", field: "1" }, G2: { when: "2026-12-19T09:00", field: "2" },
    G3: { when: "2026-12-19T10:00", field: "1" }, G4: { when: "2026-12-19T10:00", field: "2" },
  };
  const before = computeSchedule("doubleElim", de, e, 60);
  const late = computeSchedule("doubleElim", de, { ...e, G3: { ...e.G3, actualWhen: "2026-12-19T10:40" } }, 60);
  assert.equal(late.G3.when, "2026-12-19T10:40");
  assert.ok(late.G3.changed && late.G3.late);
  assert.equal(late.G4.when, before.G4.when); // other field unaffected
  assert.ok(!late.G4.changed);
  assert.equal(late.G6.when, "2026-12-19T11:40"); // G6 waits for G3 (winner of G3)
  assert.ok(late.G6.changed);
  assert.equal(late.G6.planWhen, before.G6.when);
  for (const k of Object.keys(before)) assert.ok(late[k].when >= before[k].when, `${k} moved earlier`);
});

test("round robin: a team never plays two games at once", () => {
  const pp = generatePooledRoundRobin(T(8), 2);
  const list = allBracketGames("roundRobinPools", pp);
  const e = { [list[0].key]: { when: "2026-12-19T09:00", field: "1" }, [list[1].key]: { when: "2026-12-19T09:00", field: "2" } };
  const s = computeSchedule("roundRobinPools", pp, e, 60);
  const busy = {};
  for (const g of list) {
    const t = s[g.key].when;
    for (const team of [g.home, g.away]) {
      assert.ok(!(busy[team] || []).some((u) => Math.abs(new Date(u + "Z") - new Date(t + "Z")) < 3600e3), `${team} double-booked`);
      (busy[team] = busy[team] || []).push(t);
    }
  }
});

import { placings } from "./bracket-image.mjs";
test("double-elim placings: one row per team, filled in as teams are knocked out", () => {
  const de = generateDoubleElim(T(8));
  const g = index(de);
  const empty = placings(de, g, {});
  assert.equal(empty.length, 8);
  assert.deepEqual(empty.map((r) => r.place), ["1st", "2nd", "3rd", "4th", "5th–6th", "5th–6th", "7th–8th", "7th–8th"]);
  assert.equal(empty[2].pending, "Loser of G13");
  // G1: Team 8 beats Team 1, G4: Team 4 wins; G7 = L(G1) Team 1 vs L(G4) Team 5, Team 1 wins → Team 5 is 7th–8th
  const res = { G1: { winner: "B" }, G4: { winner: "A" }, G7: { winner: "A" } };
  const p = placings(de, g, res);
  assert.equal(p.find((r) => r.pending === "Loser of G7").team, "Team 5");
  for (const n of [4, 5, 6, 7, 9, 10, 12, 16]) {
    const d = generateDoubleElim(T(n));
    assert.equal(placings(d, index(d), {}).length, n, `${n} teams`);
  }
});

test("no team plays back to back on a different field; winners keep their field", () => {
  for (const n of [4, 6, 8, 12, 16]) {
    const de = generateDoubleElim(T(n));
    const list = allBracketGames("doubleElim", de);
    const g = index(de);
    const e = {};
    list.slice(0, 2).forEach((x, i) => (e[x.key] = { when: "2026-12-19T09:00", field: String(i + 1) }));
    const s = computeSchedule("doubleElim", de, e, 60);
    const min = (w) => new Date(w + ":00Z").getTime() / 60000;
    for (const x of list) {
      const game = g[x.key];
      if (!game) continue;
      for (const slot of [game.teamA, game.teamB]) {
        const src = slot && (slot.winnerOf || (slot.from && slot.from.slice(2, -1)));
        if (!src || !s[src]) continue;
        const gap = min(s[x.key].when) - (min(s[src].when) + 60);
        assert.ok(gap >= 0, `${n}: ${x.key} starts before ${src} ends`);
        if (s[src].field !== s[x.key].field) assert.ok(gap >= 15, `${n}: ${x.key} back to back on a new field after ${src}`);
      }
    }
  }
});

import { gameSides, resultFromScore, openGamesFor } from "./bracket-image.mjs";
test("result entry helpers", () => {
  const de = generateDoubleElim(T(8));
  assert.equal(gameSides("doubleElim", de, "G5", {}).ready, false);
  const res = { G1: { winner: "B" }, G4: { winner: "A" } };
  const s = gameSides("doubleElim", de, "G5", res);
  assert.deepEqual([s.first, s.second, s.ready], ["Team 8", "Team 4", true]);
  assert.deepEqual(resultFromScore("elim", 9, 4), { scoreA: 9, scoreB: 4, winner: "A" });
  assert.equal(resultFromScore("elim", 5, 5), null);
  assert.deepEqual(resultFromScore("rr", 5, 5), { scoreAway: 5, scoreHome: 5 });
  assert.equal(resultFromScore("elim", "", 3), null);
  assert.deepEqual(openGamesFor("doubleElim", de, res, "team 8").map((g) => g.key), ["G5"]);
  assert.deepEqual(openGamesFor("doubleElim", de, res, "Team 1").map((g) => g.key), ["G7"]); // losers of G1 and G4
  assert.ok(gameSides("doubleElim", de, "G15", {}));
});

import { rollToDay } from "./bracket-image.mjs";
test("two-day tournaments: games past the last start roll to the next morning", () => {
  const t = (w) => new Date(w + ":00Z").getTime() / 60000;
  const day = { lastStart: "21:00", firstStart: "08:00" };
  assert.equal(rollToDay(t("2026-12-19T21:30"), day), t("2026-12-20T08:00"));
  assert.equal(rollToDay(t("2026-12-19T21:00"), day), t("2026-12-19T21:00"));
  assert.equal(rollToDay(t("2026-12-20T06:00"), day), t("2026-12-20T08:00"));
  const de = generateDoubleElim(T(8));
  const e = { G1: { when: "2026-12-19T17:00", field: "1" }, G2: { when: "2026-12-19T17:00", field: "2" } };
  const s = computeSchedule("doubleElim", de, e, 75, day);
  const times = Object.values(s).map((x) => x.when);
  assert.ok(times.some((w) => w.startsWith("2026-12-20")), "some games roll to Sunday");
  assert.ok(times.every((w) => { const h = +w.slice(11, 13), m = +w.slice(14, 16); return h * 60 + m <= 21 * 60 && h >= 8; }));
});

import { placingsSingle } from "./bracket-image.mjs";
test("single-elim placings have one row per team", () => {
  for (const n of [2, 3, 4, 5, 6, 8, 9, 12, 16]) {
    const se = generateSingleElim(T(n));
    const p = placingsSingle(se, index(se), {});
    assert.equal(p.length, n, `${n} teams`);
  }
  const se = generateSingleElim(T(4));
  const p = placingsSingle(se, index(se), { G1: { winner: "A" }, G2: { winner: "A" }, G3: { winner: "B" } });
  assert.deepEqual(p.map((r) => r.team), ["Team 2", "Team 1", "Team 3", "Team 4"]); // semifinal losers placed by seed
});

import { buildFieldScheduleSVG } from "./bracket-image.mjs";
test("schedule by field lists every timed game once", () => {
  const de = generateDoubleElim(T(8));
  const e = { G1: { when: "2026-12-19T17:00", field: "1" }, G2: { when: "2026-12-19T17:00", field: "2", actualWhen: "2026-12-19T17:20" } };
  const { svg } = buildFieldScheduleSVG({ type: "doubleElim", data: de, schedule: e, gameLengthMin: 75, day: { lastStart: "21:00", firstStart: "08:00" }, colors: C, title: "W" });
  for (let i = 1; i <= 15; i++) assert.equal((svg.match(new RegExp(`>G${i}<`, "g")) || []).length, 1, `G${i}`);
  assert.ok(svg.includes("SATURDAY") && svg.includes("SUNDAY"));
  assert.ok(svg.includes("Orange = time moved"));
  assert.throws(() => buildFieldScheduleSVG({ type: "doubleElim", data: de, schedule: {}, colors: C }), /No game times/);
});

import { computeUmps } from "./bracket-image.mjs";
test("self umps: the winner of the last game on that field umps the next one, unless they play right away", () => {
  const de = generateDoubleElim(T(8));
  const e = { G1: { when: "2026-12-19T09:00", field: "1" }, G2: { when: "2026-12-19T09:00", field: "2" } };
  const sched = computeSchedule("doubleElim", de, e, 60);
  const u = computeUmps("doubleElim", de, sched, {}, { mode: "self" }, e, 60);
  assert.equal(u.G1.ump, "TBD");
  // G3 follows G1 on Field 1 at 10:00; nobody from G1 plays at 10:00 (G5/G7 wait for G3/G4) -> winner of G1
  assert.equal(sched.G3.field, "1");
  assert.equal(u.G3.ump, "Winner of G1");
  const res = { G1: { winner: "B" } };
  assert.equal(computeUmps("doubleElim", de, sched, res, { mode: "self" }, e, 60).G3.ump, "Team 8");
  // winner plays right away -> loser umps: G6 (W G2 v W G3) follows G3 on Field 1, so G3's winner is busy
  const u2 = computeUmps("doubleElim", de, sched, {}, { mode: "self" }, e, 60);
  const after3 = allBracketGames("doubleElim", de).find((x) => sched[x.key].field === sched.G3.field && sched[x.key].when > sched.G3.when);
  if (after3 && after3.key === "G6") assert.equal(u2.G6.ump, "Loser of G3");
  assert.equal(computeUmps("doubleElim", de, sched, res, { mode: "self" }, { ...e, G3: { ump: "Bob" } }, 60).G3.ump, "Bob");
});

test("paid umps: a crew does `run` games on its field, then takes a break before moving", () => {
  const de = generateDoubleElim(T(8));
  const e = { G1: { when: "2026-12-19T09:00", field: "1" }, G2: { when: "2026-12-19T09:00", field: "2" } };
  const sched = computeSchedule("doubleElim", de, e, 60);
  const u = computeUmps("doubleElim", de, sched, {}, { mode: "paid", names: ["A", "B", "C"], run: 3, breakGames: 1 }, e, 60);
  const byCrew = {};
  allBracketGames("doubleElim", de).forEach((g) => {
    if (!u[g.key] || u[g.key].needs) return;
    (byCrew[u[g.key].ump] = byCrew[u[g.key].ump] || []).push({ start: sched[g.key].when, field: sched[g.key].field });
  });
  for (const [crew, gs] of Object.entries(byCrew)) {
    gs.sort((a, b) => (a.start < b.start ? -1 : 1));
    let streak = 1;
    for (let i = 1; i < gs.length; i++) {
      const gap = (new Date(gs[i].start + ":00Z") - new Date(gs[i - 1].start + ":00Z")) / 60000 - 60;
      assert.ok(gap >= 0, `${crew} double-booked`);
      if (gap < 60) {
        assert.equal(gs[i].field, gs[i - 1].field, `${crew} changed fields without a break`);
        streak++;
        assert.ok(streak <= 3, `${crew} worked more than 3 in a row`);
      } else streak = 1;
    }
  }
  assert.ok(Object.keys(byCrew).length >= 2);
  const short = computeUmps("doubleElim", de, sched, {}, { mode: "paid", names: ["A"], run: 2, breakGames: 1 }, e, 60);
  assert.ok(Object.values(short).some((x) => x.needs), "one crew can't cover two fields");
});

test("teams out in the same round are placed by seed once the round is done", () => {
  const de = generateDoubleElim(T(8));
  const g = index(de);
  // LB round 1: G7 = L(G1) v L(G4), G8 = L(G2) v L(G3). Seeds 1,4 lose then lose again; 2,3 lose then lose again
  const res = { G1: { winner: "B" }, G2: { winner: "B" }, G3: { winner: "B" }, G4: { winner: "B" }, G7: { winner: "A" } };
  let p = placings(de, g, res);
  // G8 is Team 2 v Team 3, both better seeds than Team 4, so Team 4 is already 8th
  assert.equal(p.find((r) => r.team === "Team 4").place, "8th");
  p = placings(de, g, { ...res, G8: { winner: "A" } }); // Team 3 (L of G3) loses G8
  const by = Object.fromEntries(p.filter((r) => r.team).map((r) => [r.team, r.place]));
  assert.equal(by["Team 3"], "7th"); // seed 3 beats seed 4
  assert.equal(by["Team 4"], "8th");
  const se = generateSingleElim(T(8));
  const sp = placingsSingle(se, index(se), { G1: { winner: "A" }, G2: { winner: "A" }, G3: { winner: "A" }, G4: { winner: "A" } });
  assert.deepEqual(sp.slice(4).map((r) => [r.place, r.team]), [["5th", "Team 5"], ["6th", "Team 6"], ["7th", "Team 7"], ["8th", "Team 8"]]);
});

test("the lowest seed knocked out first places last right away", () => {
  const se = generateSingleElim(T(8));
  // G1 = 1 v 8: Team 8 loses; the other first-round losers aren't known yet, but every one of them is a better seed
  const sp = placingsSingle(se, index(se), { G1: { winner: "A" } });
  assert.deepEqual(sp.find((r) => r.team === "Team 8").place, "8th");
  assert.equal(sp.filter((r) => r.place === "5th–7th").length, 3); // the rest share what is left
});

// ---------- Dec 20: pools stacked on an upright phone; second tournament colour ----------
import { resolveTheme } from "./theme.mjs";
import { brandThemeOverrides } from "./brand.mjs";
const headingPos = (svg, name) => {
  const m = svg.match(new RegExp(`<text x="(\\d+(?:\\.\\d+)?)" y="(\\d+(?:\\.\\d+)?)"[^>]*>${name}</text>`));
  return m ? { x: Number(m[1]), y: Number(m[2]) } : null;
};
test("stacked: Pool A on top, Pool B below at the same x, one column wide; side by side otherwise", () => {
  const pp = generatePooledRoundRobin(T(8), 2);
  const side = buildBracketSVG({ type: "roundRobinPools", data: pp, colors: C, title: "Winter Tournament", subtitle: "Updated Dec 20, 2026" });
  const a1 = headingPos(side.svg, "POOL A"), b1 = headingPos(side.svg, "POOL B");
  assert.ok(b1.x > a1.x && b1.y === a1.y, "side by side");
  const st = buildBracketSVG({ type: "roundRobinPools", data: pp, colors: C, title: "Winter Tournament", subtitle: "Updated Dec 20, 2026", stacked: true });
  const a2 = headingPos(st.svg, "POOL A"), b2 = headingPos(st.svg, "POOL B");
  assert.ok(a2.x === b2.x && b2.y > a2.y + 200, "stacked");
  assert.ok(st.width <= 460 && st.width < side.width, `narrow (${st.width})`);
  assert.ok(st.height > side.height);
});
test("details that don't fit beside the title wrap under it and stay inside the picture", () => {
  const pp = generatePooledRoundRobin(T(8), 2);
  const st = buildBracketSVG({ type: "roundRobinPools", data: pp, colors: C, title: "Winter Tournament", subtitle: "Updated Dec 20, 2026", stacked: true });
  const lines = [...st.svg.matchAll(/<text x="(\d+)" y="\d+" font-family="[^"]+" font-size="12" fill="[^"]+">([^<]*)<\/text>/g)]
    .filter((m) => /Round robin|Updated|seed|Scores read/.test(m[2]));
  assert.ok(lines.length >= 2, "wrapped onto 2+ lines");
  for (const m of lines) assert.ok(Number(m[1]) + m[2].length * 6.4 <= st.width - 16, `fits: ${m[2]}`);
  const a = headingPos(st.svg, "POOL A");
  const lastDetailY = Math.max(...[...st.svg.matchAll(/y="(\d+)" font-family="[^"]+" font-size="12" fill="[^"]+">[^<]*(Scores read|seed)/g)].map((m) => Number(m[1])));
  assert.ok(a.y > lastDetailY + 15, "pool heading below the details");
  // a single round robin (460 wide) wraps too, and its body moves down with it
  const rr = buildBracketSVG({ type: "roundRobin", data: generateRoundRobin(T(4)), colors: C, title: "Winter Tournament", subtitle: "Updated Dec 20, 2026" });
  assert.match(rr.svg, /<g transform="translate\(0 \d+\)">/);
});
test("second colour: headings, standings stripe and two-tone rule; none = today's look", () => {
  const pp = generatePooledRoundRobin(T(8), 2);
  const branded = resolveTheme(brandThemeOverrides({ primary: "#4F7BFF", secondary: "#FFC72C" }));
  const s = buildBracketSVG({ type: "roundRobinPools", data: pp, colors: branded, stacked: true }).svg;
  assert.match(s, /fill="#FFC72C">POOL A</);
  assert.equal((s.match(/<clipPath id="dhqclip\d+">/g) || []).length, 2, "one stripe per standings table");
  assert.match(s, /stroke="#4F7BFF" stroke-width="2"\/><line[^>]*stroke="#FFC72C"/);
  const mainOnly = resolveTheme(brandThemeOverrides({ primary: "#4F7BFF" }));
  const s2 = buildBracketSVG({ type: "roundRobinPools", data: pp, colors: mainOnly }).svg;
  assert.match(s2, /fill="#4F7BFF">POOL A</);
  assert.doesNotMatch(s2, /clipPath/);
  const plain = buildBracketSVG({ type: "roundRobinPools", data: pp, colors: C }).svg;
  assert.match(plain, new RegExp(`fill="${C.gold}">POOL A<`));
  assert.doesNotMatch(plain, /clipPath/);
  // elimination headings follow too
  const de = buildBracketSVG({ type: "doubleElim", data: generateDoubleElim(T(8)), colors: branded }).svg;
  assert.match(de, /fill="#FFC72C">WINNERS BRACKET</);
  assert.match(de, /fill="#FFC72C">Championship</);
});

// ---------- triple elimination (Dec 24) ----------
import { generateTripleElim } from "./brackets.mjs";
import { placingsTriple, tripleFinalStatus, isIfNeededGame } from "./bracket-image.mjs";
const tIndex = (d) => {
  const g = {};
  [...d.wbRounds, ...d.lbRounds, ...d.lb2Rounds].forEach((r) => r.games.forEach((x) => (g[x.id] = x)));
  d.finals.forEach((x) => (g[x.id] = x));
  return g;
};
// plays every ready game in number order; pick(sides) -> "A" | "B"
const playTriple = (d, pick) => {
  const res = {};
  for (let k = 0; k < 200; k++) {
    const open = allBracketGames("tripleElim", d).map((g) => g.key).filter((key) => !res[key] && gameSides("tripleElim", d, key, res).ready);
    if (!open.length) break;
    const key = open.sort((a, b) => +a.slice(1) - +b.slice(1))[0];
    res[key] = { winner: pick(gameSides("tripleElim", d, key, res), key) };
  }
  return res;
};

test("triple elim: every size 3-12 draws, lists every game, and plays out to a full set of placings", () => {
  for (let n = 3; n <= 12; n++) {
    const d = generateTripleElim(T(n));
    d.seeds = T(n);
    const ids = Object.keys(tIndex(d));
    const { svg } = buildBracketSVG({ type: "tripleElim", data: d, colors: C, title: "X" });
    for (const id of ids) assert.ok(svg.includes(`>${id}<`), `${n}: ${id} missing`);
    assert.ok(!/NaN|undefined/.test(svg), `${n}: bad value in SVG`);
    assert.deepEqual(allBracketGames("tripleElim", d).map((g) => g.key).sort(), ids.sort());
    assert.equal(placingsTriple(d, tIndex(d), {}).length, n, `${n}: placings rows before any results`);
    for (const better of [true, false]) {
      // better = the higher seed always wins; otherwise the lower seed always wins
      const res = playTriple(d, (s) => ((T(n).indexOf(s.first) < T(n).indexOf(s.second)) === better ? "A" : "B"));
      const rows = placingsTriple(d, tIndex(d), res);
      assert.equal(rows.length, n);
      assert.ok(rows.every((r) => r.team), `${n}: every place filled (${rows.filter((r) => !r.team).map((r) => r.place)})`);
      assert.equal(new Set(rows.map((r) => r.team)).size, n, `${n}: each team placed once`);
      if (better) assert.equal(rows[0].team, "Team 1");
      const played = Object.keys(res).length;
      assert.ok(played >= 3 * (n - 1) && played <= 3 * (n - 1) + 2, `${n}: ${played} games`);
      const draw = buildBracketSVG({ type: "tripleElim", data: d, results: res, colors: C, title: "X" }).svg;
      assert.ok(!/NaN|undefined/.test(draw));
    }
  }
});

test("triple elim finals: if-needed games only open when needed", () => {
  const d = generateTripleElim(T(8));
  const [F1, F2, GF1, GF2, GF3, GF4] = d.finals.map((f) => f.id);
  assert.ok(!isIfNeededGame("tripleElim", d, F1) && isIfNeededGame("tripleElim", d, F2) && !isIfNeededGame("tripleElim", d, GF1) && isIfNeededGame("tripleElim", d, GF4));
  // play everything except the finals with the top seed winning
  const res = playTriple(d, (s, key) => (key === F1 ? null : T(8).indexOf(s.first) < T(8).indexOf(s.second) ? "A" : "B"));
  Object.keys(res).forEach((k) => d.finals.some((f) => f.id === k) && delete res[k]);
  assert.equal(gameSides("tripleElim", d, F1, res).ready, true);
  assert.equal(gameSides("tripleElim", d, F2, res).ready, false);
  assert.equal(tripleFinalStatus("tripleElim", d, F2, res), "if");
  // 1-loss champion wins F1: F2 not needed, the survivor (1 loss) can take the series to GF4
  const r1 = { ...res, [F1]: { winner: "A" } };
  assert.equal(tripleFinalStatus("tripleElim", d, F2, r1), "off");
  assert.equal(gameSides("tripleElim", d, GF1, r1).ready, true);
  assert.equal(gameSides("tripleElim", d, GF2, r1).ready, false);
  // 2-loss champion wins F1: F2 is on, GF4 can't happen any more
  const r2 = { ...res, [F1]: { winner: "B" } };
  assert.equal(gameSides("tripleElim", d, F2, r2).ready, true);
  assert.equal(tripleFinalStatus("tripleElim", d, GF4, r2), "off");
  assert.equal(slotLabel(d.finals[2].teamB, tIndex(d), r2), `Winner of ${F2}`);
  // winners-bracket champion wins GF1 against a 2-loss survivor: done, the rest off
  const r3 = { ...r2, [F2]: { winner: "B" }, [GF1]: { winner: "A" } };
  assert.equal(tripleFinalStatus("tripleElim", d, GF2, r3), "off");
  assert.equal(placingsTriple(d, tIndex(d), r3)[0].team, resolveTeam(d.wbChampion, tIndex(d), r3));
  // survivor beats the winners-bracket champion in GF1: GF2 is on
  const r4 = { ...r2, [F2]: { winner: "B" }, [GF1]: { winner: "B" } };
  assert.equal(gameSides("tripleElim", d, GF2, r4).ready, true);
});

test("triple elim: auto times keep every game after the games that feed it, finals in order", () => {
  for (const n of [4, 6, 8, 12]) {
    const d = generateTripleElim(T(n));
    const list = allBracketGames("tripleElim", d);
    const e = {};
    list.slice(0, 2).forEach((x, i) => (e[x.key] = { when: "2026-12-19T09:00", field: String(i + 1) }));
    const s = computeSchedule("tripleElim", d, e, 60);
    const min = (w) => new Date(w + ":00Z").getTime() / 60000;
    list.forEach((x) => assert.ok(s[x.key] && s[x.key].when, `${n}: ${x.key} has a time`));
    const ids = d.finals.map((f) => f.id);
    for (let i = 1; i < ids.length; i++) assert.ok(min(s[ids[i]].when) >= min(s[ids[i - 1]].when) + 60, `${n}: ${ids[i]} after ${ids[i - 1]}`);
    const g = tIndex(d);
    for (const x of list) {
      const game = g[x.key];
      for (const slot of [game.teamA, game.teamB]) {
        const src = slot && (slot.winnerOf || (slot.from && slot.from.slice(2, -1)));
        if (src && s[src]) assert.ok(min(s[x.key].when) >= min(s[src].when) + 60, `${n}: ${x.key} before ${src} ends`);
      }
    }
    const fs = buildFieldScheduleSVG({ type: "tripleElim", data: d, schedule: e, colors: C, title: "X" }).svg;
    assert.match(fs, /if needed/);
  }
});

// ---------- DiamondHQ brand bar (Dec 30) ----------
import { brandBar, crest, BRAND_BAR_H, CREST_MIN, CREST_MAX, DHQ_TAGLINE, DHQ_SITE } from "./bracket-image.mjs";
import { generateTripleElim as genTriple } from "./brackets.mjs";
test("brand bar: every picture ends in the same black-and-gold DiamondHQ bar", () => {
  const LOGO = "data:image/png;base64,AAAA";
  const teal = { ...C, gold: "#0E8C8C", bg: "#0A0A0A" };
  const light = { ...C, bg: "#F3ECDB", gold: "#765A0B", chalk: "#1C1A15" };
  const pics = [
    buildBracketSVG({ type: "singleElim", data: generateSingleElim(T(4)), colors: C, title: "X", logoDataUrl: LOGO }),
    buildBracketSVG({ type: "doubleElim", data: generateDoubleElim(T(8)), colors: teal, title: "X", logoDataUrl: LOGO }),
    buildBracketSVG({ type: "roundRobin", data: generateRoundRobin(T(5)), colors: light, title: "X", logoDataUrl: LOGO }),
    buildBracketSVG({ type: "roundRobinPools", data: generatePooledRoundRobin(T(8), 2), colors: C, title: "X", logoDataUrl: LOGO, stacked: true }),
    buildFieldScheduleSVG({ type: "singleElim", data: generateSingleElim(T(4)), schedule: { G1: { when: "2027-06-12T09:00", field: "1" }, G2: { when: "2027-06-12T09:00", field: "2" } }, colors: teal, title: "X", logoDataUrl: LOGO }),
  ];
  for (const { svg, width, height } of pics) {
    const bar = svg.slice(svg.indexOf('<g data-dhq="brand-bar">'));
    assert.ok(bar.startsWith("<g"), "the bar is in the picture");
    // sits on the bottom edge, full width, in DiamondHQ black with a gold line on top
    assert.ok(bar.includes(`<rect x="0" y="${height - BRAND_BAR_H}" width="${width}" height="${BRAND_BAR_H}" fill="#0A0A0A"/>`));
    assert.ok(bar.includes(`<rect x="0" y="${height - BRAND_BAR_H}" width="${width}" height="2" fill="#D4AF37"/>`));
    // the wordmark is a drawn shape in DiamondHQ gold, whatever the tournament's colours or the mode
    assert.match(bar, /<path [^>]*fill="#D4AF37" d="M[^"]{3000,}"><title>DiamondHQ<\/title>/);
    assert.ok(!bar.includes("#0E8C8C") && !bar.includes("#765A0B"), "the bar never takes the tournament's colours");
    assert.ok(bar.includes(DHQ_TAGLINE) && bar.includes(`>${DHQ_SITE}<`));
    // the logo is in the picture once: big under FINAL PLACINGS when there is a placings list, otherwise in the bar
    const big = svg.includes('<g data-dhq="crest">');
    assert.equal(big, svg.includes("FINAL PLACINGS"));
    assert.equal(bar.includes(LOGO), !big);
    assert.equal(svg.split(LOGO).length - 1, 2, "one logo (href + xlink:href)");
    // nothing in the bar is drawn outside the picture, and the old small footer line is gone
    for (const m of bar.matchAll(/ y="([\d.]+)"/g)) assert.ok(+m[1] >= height - BRAND_BAR_H && +m[1] <= height);
    assert.ok(!/font-size="13" font-weight="700" fill="[^"]+">DiamondHQ</.test(svg));
    assert.ok(!/NaN|undefined/.test(bar));
  }
});

test("brand bar: fits the narrowest picture, and only a data: logo is drawn", () => {
  const bar = brandBar(460, 1000, "data:image/png;base64,AAAA");
  const wordX = +/translate\(([\d.]+) /.exec(bar)[1];
  const scale = +/scale\(([\d.]+)\)/.exec(bar)[1];
  const pillX = +/<rect x="([\d.]+)" y="[\d.]+" width="128"/.exec(bar)[1];
  assert.ok(wordX + 4091 * scale + 16 <= pillX, "wordmark clears the address pill");
  assert.ok(pillX + 128 <= 460 - 28, "pill inside the right margin");
  assert.ok(wordX + DHQ_TAGLINE.length * 7 <= 460 - 28, "tagline fits under the wordmark");
  // no logo, or a web address (a canvas can't load it): the wordmark moves to the left margin, no <image>
  for (const bad of ["", "https://example.com/logo.png", undefined]) {
    const b = brandBar(460, 1000, bad);
    assert.ok(!b.includes("<image"));
    assert.match(b, /translate\(28 /);
  }
});

// every box drawn in the bracket (game boxes and the placings list), from the SVG
const boxesOf = (svg) => {
  const body = svg.slice(0, svg.indexOf('<g data-dhq="brand-bar">'));
  return [...body.matchAll(/<rect x="(-?[\d.]+)" y="(-?[\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="[89]"/g)].map((m) => m.slice(1).map(Number));
};
const hit = ([ax, ay, aw, ah], [bx, by, bw, bh]) => ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah;
const crestOf = (svg) => {
  const m = /<g data-dhq="crest"><svg x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(svg);
  return m ? m.slice(1).map(Number) : null;
};
const listOf = (svg) => {
  const m = /FINAL PLACINGS<\/text><rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(svg);
  return m ? m.slice(1).map(Number) : null;
};

test("big logo: on every elimination size it is clear of every box and of the bar", () => {
  const LOGO = "data:image/png;base64,AAAA";
  const sizes = [["singleElim", generateSingleElim, 2, 16], ["doubleElim", generateDoubleElim, 3, 16], ["tripleElim", genTriple, 3, 12]];
  for (const [type, gen, lo, hi] of sizes) {
    for (let n = lo; n <= hi; n++) {
      const { svg, width, height } = buildBracketSVG({ type, data: gen(T(n)), colors: C, title: "X", logoDataUrl: LOGO });
      const c = crestOf(svg), list = listOf(svg), tag = `${type} ${n}`;
      const inBar = svg.slice(svg.indexOf('<g data-dhq="brand-bar">')).includes(LOGO);
      assert.equal(!!c, !inBar, `${tag}: the logo is in the picture exactly once`);
      if (!list) { assert.ok(!c, `${tag}: no placings list, no big logo`); continue; }
      if (!c) { assert.equal(tag, "tripleElim 7", `${tag}: big logo drawn`); continue; }
      const [x, y, w, h] = c;
      assert.ok(h >= CREST_MIN && h <= CREST_MAX, `${tag}: ${h} tall`);
      assert.ok(x >= 28 && x + w <= width - 28 && y + h <= height - BRAND_BAR_H - 12, `${tag}: inside the picture, above the bar`);
      for (const b of boxesOf(svg)) assert.ok(!hit([x - 8, y - 8, w + 16, h + 16], b), `${tag}: clear of the box at ${b[0]},${b[1]}`);
      const [lx, ly, lw, lh] = list;
      const under = Math.abs(x + w / 2 - (lx + lw / 2)) <= 1 && y >= ly + lh + 12;
      const beside = Math.abs(x + w / 2 - (lx - 240 + lw / 2)) <= 1 && y === ly;
      // under the list, except triple elimination from 8 teams up: there it is in the open column left of the list
      assert.ok(type === "tripleElim" && n >= 8 ? beside : under, `${tag}: under the list (or left of it, triple 8+)`);
    }
  }
  // no logo passed: nothing big is drawn and the picture is no taller than the bracket needs
  const d = generateSingleElim(T(8));
  const withLogo = buildBracketSVG({ type: "singleElim", data: d, colors: C, title: "X", logoDataUrl: LOGO });
  const noLogo = buildBracketSVG({ type: "singleElim", data: d, colors: C, title: "X" });
  assert.ok(!noLogo.svg.includes('data-dhq="crest"') && noLogo.height < withLogo.height);
  // fills the open space when there is plenty, never past CREST_MAX
  assert.equal(crest(0, 100, 1000, LOGO).height, CREST_MAX);
  assert.equal(crest(0, 100, 110, LOGO).height, CREST_MIN);
});

test("triple elim: FINAL PLACINGS sits at the end of the winners bracket from 7 teams up", () => {
  for (let n = 3; n <= 12; n++) {
    const d = genTriple(T(n));
    const wbCols = layoutSection(d.wbRounds).cols;
    const cols = Math.max(wbCols, layoutSection(d.lbRounds).cols, layoutSection(d.lb2Rounds || []).cols);
    for (const logoDataUrl of ["", "data:image/png;base64,AAAA"]) {
      const { svg } = buildBracketSVG({ type: "tripleElim", data: d, colors: C, title: "X", logoDataUrl });
      const list = listOf(svg);
      const boxes = boxesOf(svg).filter((b) => !(b[0] === list[0] && b[1] === list[1]));
      for (const b of boxes) assert.ok(!hit(list, b), `${n}: the list is clear of the box at ${b[0]},${b[1]}`);
      const loss1Y = +/ y="([\d.]+)"[^>]*>1-LOSS BRACKET</.exec(svg)[1];
      if (n >= 7) {
        assert.equal(list[0], 28 + (cols - 1) * 240, `${n}: last open column, next to the finals`);
        assert.ok(cols - 1 >= wbCols, `${n}: that column is past the winners bracket`);
        assert.ok(list[1] + list[3] <= loss1Y - 20, `${n}: ends above the 1-loss bracket's heading`);
      } else {
        assert.equal(wbCols, cols, `${n}: no open column beside the winners bracket`);
        const finalsX = +/<text x="([\d.]+)"[^>]*>FINALS</.exec(svg)[1];
        assert.equal(list[0], finalsX, `${n}: under the championship games`);
        assert.ok(list[1] > loss1Y, `${n}: below the championship games`);
      }
    }
  }
});

// ---------- how many times the undefeated team must be beaten (Dec 30) ----------
import { champBeats, withChampBeats, champFirstGameId, CHAMP_BEATS_DEFAULT, IF_COLOUR, tripleFinals as triFinals, placings as dePlacings, placingsTriple as triPlacings, allBracketGames as allGames, computeSchedule as sched } from "./bracket-image.mjs";
const triIndex = (d) => {
  const g = {};
  for (const k of ["wbRounds", "lbRounds", "lb2Rounds"]) (d[k] || []).forEach((r) => (r.games || []).forEach((x) => (g[x.id] = x)));
  (d.finals || []).forEach((x) => (g[x.id] = x));
  return g;
};

test("beat count: brackets saved before the setting keep how they were built", () => {
  assert.equal(champBeats("doubleElim", generateDoubleElim(T(8))), 2);
  assert.equal(champBeats("tripleElim", genTriple(T(8))), 3);
  assert.equal(champBeats("singleElim", generateSingleElim(T(8))), 1);
  assert.deepEqual(CHAMP_BEATS_DEFAULT, { doubleElim: 2, tripleElim: 1 });
});

test("beat count, double elimination: once drops the if-needed game, twice brings the same game back", () => {
  const d = generateDoubleElim(T(8));
  const once = withChampBeats("doubleElim", d, 1);
  assert.equal(once.bracketReset, undefined);
  assert.equal(champBeats("doubleElim", once), 1);
  assert.ok(!allGames("doubleElim", once).some((g) => g.key === d.bracketReset.id), "not in the games list");
  assert.equal(sched("doubleElim", once, { G1: { when: "2027-06-12T09:00", field: "1" } }, 60)[d.bracketReset.id], undefined, "no time planned for it");
  assert.ok(d.bracketReset, "the original bracket is not changed");
  const back = withChampBeats("doubleElim", once, 2);
  assert.deepEqual(back.bracketReset, d.bracketReset);
  assert.equal(back.bracketResetOff, undefined);
  assert.deepEqual(withChampBeats("doubleElim", once, 1), once, "setting it again changes nothing");
  // one game: whoever wins it is the champion, including the losers-bracket team
  const gf = d.grandFinal.id, idx = index(once);
  const res = {};
  Object.keys(idx).forEach((id) => (res[id] = { winner: "A" }));
  res[gf] = { winner: "B" };
  const rows = dePlacings(once, idx, res);
  assert.equal(rows[0].team, resolveTeam(d.grandFinal.teamB, idx, res));
  assert.equal(rows[1].team, resolveTeam(d.grandFinal.teamA, idx, res));
  // with the if-needed game, the same result leaves 1st open until the reset is played
  assert.equal(dePlacings(d, idx, res)[0].team, null);
  const pic = buildBracketSVG({ type: "doubleElim", data: once, colors: C, title: "X" }).svg;
  assert.ok(!/If needed|Blue dashed/.test(pic) && pic.includes("FINAL PLACINGS"));
});

test("beat count, triple elimination: the finals shrink to the games that can be played", () => {
  const d = genTriple(T(8));
  const ids = d.finals.map((f) => f.id);
  for (const [n, count] of [[1, 3], [2, 5], [3, 6]]) {
    const x = withChampBeats("tripleElim", d, n);
    assert.equal(champBeats("tripleElim", x), n);
    assert.deepEqual(x.finals.map((f) => f.id), ids.slice(0, count), `${n}: same game numbers, first ${count}`);
    assert.deepEqual(allGames("tripleElim", x).filter((g) => ids.includes(g.key)).map((g) => g.key), ids.slice(0, count));
    assert.equal(champFirstGameId("tripleElim", x), ids[2]);
    // back up to 3: every game returns
    assert.deepEqual(withChampBeats("tripleElim", x, 3).finals, d.finals);
    assert.equal(withChampBeats("tripleElim", x, 3).finalsOff, undefined);
  }
  assert.equal(d.finals.length, 6, "the original bracket is not changed");
});

test("beat count, triple elimination: every possible finals ends with a champion inside the games kept", () => {
  for (const n of [1, 2, 3]) {
    const d = withChampBeats("tripleElim", genTriple(T(8)), n);
    const ids = d.finals.map((f) => f.id);
    const idx = triIndex(d);
    const base = {};
    Object.keys(idx).filter((id) => !ids.includes(id)).forEach((id) => (base[id] = { winner: "A" }));
    let endings = 0;
    const play = (res) => {
      const st = triFinals(d, (id) => (res[id] ? res[id].winner : null));
      if (st.champion) {
        endings++;
        // the undefeated team lost exactly n times if it lost the title, fewer if it kept it
        const wLosses = ids.slice(2).filter((id) => res[id] && res[id].winner === "B").length;
        const W = resolveTeam(d.wbChampion, idx, res), champ = resolveTeam(st.champion, idx, res);
        assert.equal(champ === W, wLosses < n, `beats ${n}: undefeated team out after ${n} loss(es)`);
        assert.ok(st.games.every((g) => g.status !== "if"), "nothing left open once there is a champion");
        const rows = triPlacings(d, idx, res);
        assert.ok(rows[0].team && rows[1].team && rows[0].team !== rows[1].team);
        return;
      }
      const next = st.games.find((g) => g.status === "on" && !res[g.id]);
      assert.ok(next, `beats ${n}: there is always a next game until someone wins it`);
      for (const w of ["A", "B"]) play({ ...res, [next.id]: { winner: w } });
    };
    play(base);
    assert.ok(endings >= 4);
    // one championship game: it decides it either way
    if (n === 1) {
      const f1A = { ...base, [ids[0]]: { winner: "A" } };
      for (const w of ["A", "B"]) assert.ok(triFinals(d, (id) => ({ ...f1A, [ids[2]]: { winner: w } }[id] || {}).winner || null).champion);
      assert.equal(triPlacings(d, idx, base)[0].pending, `Winner of ${ids[2]}`);
    }
    // twice: a 1-loss finalist gets two lives too (up to 3 games); a 2-loss finalist is out on its next loss
    if (n === 2) {
      const w = (res) => (id) => (res[id] ? res[id].winner : null);
      const oneLoss = { ...base, [ids[0]]: { winner: "A" }, [ids[2]]: { winner: "A" } };
      assert.equal(triFinals(d, w(oneLoss)).champion, null, "1-loss team survives one championship loss");
      const twoLoss = { ...base, [ids[0]]: { winner: "B" }, [ids[1]]: { winner: "A" }, [ids[2]]: { winner: "A" } };
      assert.ok(triFinals(d, w(twoLoss)).champion, "2-loss team is out on its next loss");
    }
  }
});

test("if-needed games are blue and dashed until they're decided", () => {
  const dash = new RegExp(`stroke="${IF_COLOUR}" stroke-width="1.5" stroke-dasharray="5 4"`, "g");
  const count = (svg) => (svg.match(dash) || []).length;
  const d = generateDoubleElim(T(4));
  const open = buildBracketSVG({ type: "doubleElim", data: d, colors: C, title: "X" }).svg;
  assert.equal(count(open), 1);
  assert.ok(open.includes("Blue dashed = if needed"));
  // the winners-bracket team wins the championship: the if-needed game is greyed, not blue
  const all = {};
  Object.keys(index(d)).forEach((id) => (all[id] = { winner: "A" }));
  const done = buildBracketSVG({ type: "doubleElim", data: d, results: all, colors: C, title: "X" }).svg;
  assert.equal(count(done), 0);
  assert.ok(done.includes(">Not needed<") && !done.includes("Blue dashed"));
  // the losers-bracket team wins it: the reset is a real game now, drawn like any other
  const reset = buildBracketSVG({ type: "doubleElim", data: d, results: { ...all, [d.grandFinal.id]: { winner: "B" } }, colors: C, title: "X" }).svg;
  assert.equal(count(reset), 0);
  assert.ok(reset.includes(">Bracket reset<"));
  // triple elimination: Final 2 plus the if-needed championship games (0, 2 or 3 of them)
  for (const [n, boxes] of [[1, 1], [2, 3], [3, 4]]) {
    const t = withChampBeats("tripleElim", genTriple(T(8)), n);
    assert.equal(count(buildBracketSVG({ type: "tripleElim", data: t, colors: C, title: "X" }).svg), boxes, `beats ${n}`);
  }
  // on cream the blue is darker
  const lightC = { ...C, bg: "#F3ECDB" };
  assert.ok(buildBracketSVG({ type: "doubleElim", data: d, colors: lightC, title: "X" }).svg.includes('stroke="#1D5FA8" stroke-width="1.5" stroke-dasharray="5 4"'));
});

// ---------- triple elimination: Final 1 beside the brackets, and a line for every step (Dec 30) ----------
test("triple elim: Final 1 and its if-needed game sit where the brackets end, with the whole path drawn", () => {
  const LOGO = "data:image/png;base64,AAAA";
  // every straight piece of every path, as [x1, y1, x2, y2]
  const pieces = (svg) => {
    const out = [];
    for (const m of svg.matchAll(/<path (?:data-dhq="path" )?d="([^"]+)" fill="none"/g)) {
      let x = 0, y = 0;
      for (const t of m[1].matchAll(/([MHVhv])\s*(-?[\d.]+)(?:\s+(-?[\d.]+))?/g)) {
        const [, c, a, b] = t, nx = c === "M" ? +a : c === "H" ? +a : c === "h" ? x + +a : x, ny = c === "M" ? +b : c === "V" ? +a : c === "v" ? y + +a : y;
        if (c !== "M") out.push([Math.min(x, nx), Math.min(y, ny), Math.max(x, nx), Math.max(y, ny)]);
        x = nx; y = ny;
      }
    }
    return out;
  };
  const boxAt = (svg, id) => {
    const m = new RegExp(`>${id}</text>[\\s\\S]*?<rect x="([\\d.]+)" y="([\\d.]+)" width="196" height="48" rx="8"`).exec(svg);
    return m ? [+m[1], +m[2]] : null;
  };
  for (let n = 3; n <= 12; n++) {
    for (const beats of [1, 2, 3]) {
      const d = withChampBeats("tripleElim", genTriple(T(n)), beats), tag = `${n} teams, beat ${beats}x`;
      const { svg, width, height } = buildBracketSVG({ type: "tripleElim", data: d, colors: C, title: "X", logoDataUrl: LOGO });
      // 1. nothing sits on top of anything else
      const boxes = boxesOf(svg), c = crestOf(svg);
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) assert.ok(!hit(boxes[i], boxes[j]), `${tag}: boxes at ${boxes[i]} and ${boxes[j]} overlap`);
      for (const b of boxes) assert.ok(b[0] >= 28 && b[0] + b[2] <= width - 28 && b[1] + b[3] <= height - BRAND_BAR_H, `${tag}: box at ${b} inside the picture`);
      // 2. no line runs through a box or the logo (touching an edge is how a line meets a box)
      for (const [x1, y1, x2, y2] of pieces(svg)) {
        for (const b of c ? [...boxes, c] : boxes)
          assert.ok(!(x1 < b[0] + b[2] - 1 && x2 > b[0] + 1 && y1 < b[1] + b[3] - 1 && y2 > b[1] + 1), `${tag}: the line ${[x1, y1, x2, y2]} crosses the box at ${b}`);
        assert.ok(x2 <= width - 8 && y2 <= height - BRAND_BAR_H, `${tag}: line inside the picture`);
      }
      // 3. Final 1: same column as Final 2, which is right above it; the championship is one column to the right
      const [f1, f2, gf1] = d.finals;
      const a = boxAt(svg, f1.id), b = boxAt(svg, f2.id), g = boxAt(svg, gf1.id);
      assert.ok(a && b && g, `${tag}: Final 1, Final 2 and the championship are drawn`);
      assert.equal(a[0], b[0], `${tag}: Final 2 is in Final 1's column`);
      assert.equal(b[1], a[1] - 114, `${tag}: Final 2 right above Final 1`);
      assert.equal(g[0], a[0] + 240, `${tag}: championship in the next column`);
      // 4. the feeders reach Final 1: a line ends on its left edge at each slot, or comes straight up into it
      const P = pieces(svg), near = (v, w) => Math.abs(v - w) < 0.6;
      const into = (x, y) => P.some(([x1, y1, x2, y2]) => near(y1, y) && near(y2, y) && near(x2, x));
      const from1 = boxAt(svg, f1.teamA.winnerOf);
      assert.ok(into(a[0], a[1] + 12) && P.some(([x1, y1]) => near(x1, from1[0] + 196) && near(y1, from1[1] + 24)), `${tag}: 1-loss final joined to Final 1's top slot`);
      if (f1.teamB.winnerOf) {
        const from2 = boxAt(svg, f1.teamB.winnerOf);
        const up = P.some(([x1, y1, x2, y2]) => near(x1, x2) && x1 > a[0] && x1 < a[0] + 196 && near(y1, a[1] + 48) && near(y2, from2[1]));
        assert.ok(up || into(a[0], a[1] + 36), `${tag}: 2-loss final joined to Final 1's bottom slot`);
        if (from2[0] === a[0]) assert.ok(up && from2[1] > a[1], `${tag}: Final 1 straight above the 2-loss final`);
      }
      // 5. Final 1 and the winners final both reach the championship; each if-needed championship game is joined on
      assert.ok(into(g[0], g[1] + 36), `${tag}: Final 1 joined to the championship's bottom slot`);
      assert.ok(into(g[0], g[1] + 12), `${tag}: winners final joined to the championship's top slot`);
      const wbFinal = boxAt(svg, d.wbChampion.winnerOf);
      assert.ok(P.some(([x1, y1]) => near(x1, wbFinal[0] + 196) && near(y1, wbFinal[1] + 24)), `${tag}: that line starts at the winners final`);
      d.finals.slice(3).forEach((f, i) => {
        const prev = boxAt(svg, d.finals[2 + i].id), cur = boxAt(svg, f.id);
        assert.equal(cur[1], prev[1] + 114, `${tag}: ${f.id} under the game before it`);
        assert.ok(P.some(([x1, y1, x2, y2]) => near(x1, x2) && x1 > cur[0] + 196 && near(y1, prev[1] + 24) && near(y2, cur[1] + 24)), `${tag}: ${f.id} joined to the game before it`);
      });
    }
  }
  // Jamie's 8-team bracket: Final 1 in the Round 5 column, level with the 1-loss final
  const d8 = genTriple(T(8)), pic = buildBracketSVG({ type: "tripleElim", data: d8, colors: C, title: "X" }).svg;
  const f1 = boxAt(pic, d8.finals[0].id), l1final = boxAt(pic, d8.finals[0].teamA.winnerOf), l2final = boxAt(pic, d8.finals[0].teamB.winnerOf);
  assert.equal(f1[0], 28 + 4 * 240); assert.equal(f1[0], l2final[0]); assert.equal(f1[1], l1final[1]);
});
