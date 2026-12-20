import assert from "node:assert/strict";
import { ledgerLine, completeLine, obp, slg, rateText, totalBases, plateAppearances, qualifies, leagueBattingRows, leagueObp, leagueSlg, topBy } from "./batting-stats.mjs";

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log("ok -", name); };
const E = (id, outcome) => ({ id, outcome, rbi: 0, adr: 0, xbs: [] });

t("OBP = (H + BB) / (AB + BB + SF)", () => {
  // 3-for-8, 2 walks, 1 sac fly: 5 / 11
  assert.equal(obp({ AB: 8, H: 3, BB: 2, SF: 1 }), 5 / 11);
  assert.equal(rateText(obp({ AB: 8, H: 3, BB: 2, SF: 1 })), ".455");
  // a sac bunt does not count against OBP
  assert.equal(obp({ AB: 4, H: 2, BB: 0, SF: 0, SH: 3 }), 0.5);
});
t("SLG = total bases / AB, can go over 1", () => {
  const s = { AB: 4, H: 3, "2B": 1, "3B": 0, HR: 1 }; // 1B + 2B + HR = 7 bases
  assert.equal(totalBases(s), 7);
  assert.equal(slg(s), 1.75);
  assert.equal(rateText(slg(s)), "1.750");
});
t("nothing to divide by shows a dash, never NaN", () => {
  assert.equal(obp({}), null); assert.equal(slg({ AB: 0 }), null);
  assert.equal(rateText(null), "—"); assert.equal(rateText(NaN), "—");
  // only a sac fly: OBP .000, SLG —
  assert.equal(rateText(obp({ AB: 0, H: 0, BB: 0, SF: 1 })), ".000");
  assert.equal(rateText(slg({ AB: 0, SF: 1 })), "—");
});
t("ledger counts per player, other players ignored", () => {
  const led = [E("a", "1B"), E("a", "SF"), E("b", "SF"), E("a", "2B"), E("a", "BUNT"), E("a", "HR"), E("a", "SH"), E("a", "K"), null];
  assert.deepEqual(ledgerLine(led, "a"), { PA: 7, H: 4, "2B": 1, "3B": 0, HR: 1, SF: 1, SH: 1 });
  assert.deepEqual(ledgerLine(undefined, "a"), { PA: 0, H: 0, "2B": 0, "3B": 0, HR: 0, SF: 0, SH: 0 });
});
t("old team record: has 2B/3B/HR, SF rebuilt from the ledger", () => {
  const line = { AB: 3, H: 2, "2B": 1, "3B": 0, HR: 0, BB: 0 };
  const c = completeLine(line, [E("a", "2B"), E("a", "1B"), E("a", "SF"), E("a", "GO")], "a");
  assert.equal(c.SF, 1); assert.equal(c["2B"], 1); assert.equal(c.xbhKnown, true);
  assert.equal(line.SF, undefined, "input not mutated");
});
t("league teamGames line (no 2B/3B/HR saved): split rebuilt from the ledger", () => {
  const c = completeLine({ AB: 3, H: 3, BB: 0 }, [E("a", "HR"), E("a", "3B"), E("a", "1B")], "a");
  assert.equal(c.HR, 1); assert.equal(c["3B"], 1); assert.equal(c["2B"], 0); assert.equal(c.xbhKnown, true);
  assert.equal(slg(c), 8 / 3); // 4 + 3 + 1 bases
});
t("no ledger and no split: hits flagged unknown, SF 0", () => {
  const c = completeLine({ AB: 3, H: 1 }, [], "a");
  assert.equal(c.SF, 0); assert.equal(c.xbhKnown, false);
  assert.equal(completeLine({ AB: 3, H: 0 }, [], "a").xbhKnown, true);
});
t("a saved SF on the line wins over the ledger", () => {
  assert.equal(completeLine({ AB: 1, H: 0, SF: 2 }, [E("a", "SF")], "a").SF, 2);
});
t("leaderboard minimum: 2 PA per team game", () => {
  assert.equal(plateAppearances({ AB: 15, BB: 3, SF: 1, SH: 1 }), 20);
  assert.equal(qualifies({ AB: 15, BB: 3, SF: 1, SH: 1 }, 10), true);
  assert.equal(qualifies({ AB: 15, BB: 3, SF: 0, SH: 1 }, 10), false);
  assert.equal(qualifies({ AB: 1 }, 0), true, "no team games yet: 1 PA is enough");
});

t("league rows: totals across games, team games counted, SLG only from known splits", () => {
  const led = (id, outs) => outs.map((o) => E(id, o));
  const games = [
    // new-style line with SF saved
    { teamId: "T1", teamName: "Owls", playerStats: [{ id: "a", name: "Ann", AB: 2, H: 1, "2B": 1, "3B": 0, HR: 0, BB: 1, SF: 1, SH: 0 }], paLedger: [] },
    // league line without the split: rebuilt from the ledger
    { teamId: "T1", teamName: "Owls", playerStats: [{ id: "a", name: "Ann", AB: 2, H: 2, BB: 0 }], paLedger: led("a", ["HR", "1B"]) },
    // old game, no ledger, no split: counts for AVG/OBP, not SLG
    { teamId: "T1", teamName: "Owls", playerStats: [{ id: "a", name: "Ann", AB: 2, H: 1, BB: 0 }] },
    { teamId: "T2", teamName: "Hawks", playerStats: [{ id: "a", name: "Bo", AB: 1, H: 0, BB: 0 }], paLedger: [] },
  ];
  const rows = leagueBattingRows(games);
  const ann = rows.find((r) => r.key === "T1::a");
  assert.equal(ann.teamGames, 3); assert.equal(rows.find((r) => r.key === "T2::a").teamGames, 1);
  assert.deepEqual([ann.AB, ann.H, ann.BB, ann.SF, ann.HR], [6, 4, 1, 1, 1]);
  assert.equal(leagueObp(ann), 5 / 8);
  assert.equal(ann.slgAB, 4); assert.equal(ann.TB, 2 + 4 + 1); assert.equal(leagueSlg(ann), 7 / 4);
});
t("topBy: unqualified players left off, sorted high to low", () => {
  const rows = [
    { key: "x", AB: 10, H: 5, BB: 0, SF: 0, SH: 0, teamGames: 5 }, // 10 PA: qualifies
    { key: "y", AB: 3, H: 3, BB: 0, SF: 0, SH: 0, teamGames: 5 },  // 3 PA: not enough
    { key: "z", AB: 9, H: 6, BB: 1, SF: 0, SH: 0, teamGames: 5 },
  ];
  assert.deepEqual(topBy(rows, leagueObp).map((r) => r.key), ["z", "x"]);
});

console.log(`${passed} tests passed`);
