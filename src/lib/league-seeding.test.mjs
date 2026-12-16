import test from "node:test";
import assert from "node:assert/strict";
import { seedingSeasonId, rankStandings, seedDivision, hostedTotal, LEAGUE_HOSTED_PRICE } from "./league-seeding.mjs";

const seasons = [{ id: "s1" }, { id: "s2" }, { id: "s3" }];

test("year-end seeds from the active season, icebreaker from the one before", () => {
  assert.equal(seedingSeasonId("yearEnd", seasons, "s3"), "s3");
  assert.equal(seedingSeasonId("icebreaker", seasons, "s3"), "s2");
  assert.equal(seedingSeasonId("icebreaker", seasons, "s1"), null);
  assert.equal(seedingSeasonId("icebreaker", [], null), null);
  assert.equal(seedingSeasonId("yearEnd", seasons, null), "s3");
});

test("standings tiebreaks: win %, run differential, runs allowed, name", () => {
  const rows = [
    { teamId: "a", teamName: "Aces", w: 5, l: 5, rf: 50, ra: 50 },
    { teamId: "b", teamName: "Bats", w: 8, l: 2, rf: 60, ra: 40 },
    { teamId: "c", teamName: "Cubs", w: 5, l: 5, rf: 60, ra: 50 },
    { teamId: "d", teamName: "Dogs", w: 5, l: 5, rf: 40, ra: 40 },
    { teamId: "e", teamName: "Eels", w: 4, l: 4, t: 2, rf: 50, ra: 50 },
  ];
  assert.deepEqual(rankStandings(rows).map((r) => r.teamId), ["b", "c", "d", "a", "e"]);
});

test("a tie counts half a win", () => {
  const r = rankStandings([
    { teamId: "x", teamName: "X", w: 4, l: 5, t: 1 },
    { teamId: "y", teamName: "Y", w: 4, l: 6, t: 0 },
  ]);
  assert.equal(r[0].teamId, "x");
});

test("seedDivision: one division, standings order, new teams last by name", () => {
  const teams = [
    { id: "a", teamName: "Aces", divisionId: "d1" },
    { id: "b", teamName: "Bats", divisionId: "d1" },
    { id: "z", teamName: "Zebras", divisionId: "d1" },
    { id: "n", teamName: "Newbies", divisionId: "d1" },
    { id: "o", teamName: "Other div", divisionId: "d2" },
  ];
  const rows = [
    { teamId: "a", teamName: "Aces", w: 3, l: 7 },
    { teamId: "b", teamName: "Bats", w: 7, l: 3 },
    { teamId: "o", teamName: "Other div", w: 10, l: 0 },
    { teamId: "z", teamName: "Zebras", w: 0, l: 0 },
  ];
  const s = seedDivision({ teams, rows, divisionId: "d1" });
  assert.deepEqual(s.map((x) => [x.seed, x.teamId]), [[1, "b"], [2, "a"], [3, "n"], [4, "z"]]);
  assert.equal(s[2].record, null);
  assert.deepEqual(s[0].record, { w: 7, l: 3, t: 0, rf: 0, ra: 0 });
});

test("icebreaker with no last season: everyone in name order", () => {
  const teams = [{ id: "b", teamName: "Bats" }, { id: "a", teamName: "Aces" }];
  assert.deepEqual(seedDivision({ teams, rows: [], divisionId: null }).map((x) => x.teamId), ["a", "b"]);
});

test("price: $20 Core, $30 Pro per team", () => {
  assert.equal(LEAGUE_HOSTED_PRICE.core, 20);
  assert.equal(LEAGUE_HOSTED_PRICE.pro, 30);
  assert.equal(hostedTotal("core", 8), 160);
  assert.equal(hostedTotal("pro", 6), 180);
  assert.equal(hostedTotal("core", 0), 0);
});
