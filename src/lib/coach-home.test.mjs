import assert from "node:assert/strict";
import * as H from "./coach-home.mjs";
import { generateRoundRobin, generateSingleElim } from "./brackets.mjs";
import { resultFromScore } from "./bracket-image.mjs";
let n = 0; const t = (name, f) => { f(); n++; };
const T = "2026-07-10";
t("today is the phone's day, not London's", () => { assert.equal(H.localToday(new Date(2026, 6, 10, 23, 30)), T); assert.equal(H.addDays("2026-12-31", 1), "2027-01-01"); });
t("when", () => { assert.equal(H.gameWhen(T, "19:05", T), "Today, 7:05 PM"); assert.equal(H.gameWhen("2026-07-11", "", T), "Tomorrow"); assert.equal(H.gameWhen("2026-07-15", "00:30", T), "Wed Jul 15, 12:30 AM"); assert.equal(H.gameWhen("", "", T), "Time not set"); });
t("league rows: ours only, matchup filled, late and sent games", () => {
  const g = (id, date, x) => ({ id, date, time: "19:00", homeTeamId: "me", homeTeamName: "Me", awayTeamId: "o", awayTeamName: "Opp", ...x });
  const rows = H.leagueGameRows([g("next", "2026-07-12", { awayLineup: [{ name: "A" }] }), g("today", T, { homeTeamId: "o", homeTeamName: "Opp", awayTeamId: "me" }), g("late", "2026-07-09"), g("lateSent", "2026-07-09", { homeSubmission: {} }), g("old", "2026-07-01"), g("sent", T, { time: "20:00", homeSubmission: {} }), g("x", T, { homeTeamId: "z" })], "me", T);
  assert.deepEqual(rows.map((r) => r.id), ["late", "today", "sent", "next"]);
  assert.deepEqual([rows[1].isHome, rows[1].opp, rows[1].oppTeamId, rows[2].sent, rows[3].oppLineup.length], [false, "Opp", "o", true, 1]);
});
const teams = ["Me", "B", "C", "D"];
t("tournament rows", () => {
  const rr = { rrType: "roundRobin", rrData: { rounds: generateRoundRobin(teams).map((r, i) => ({ round: i + 1, ...r })) }, homeBallpark: "Park" };
  const all = H.tournamentGameRows(rr, {}, {}, " me ");
  assert.equal(all.length, 3); assert.deepEqual(new Set(all.map((r) => r.opp)), new Set(["B", "C", "D"])); assert.ok(all.every((r) => r.isHome === (r.bracketGame.ourSide === "second")));
  assert.equal(H.tournamentGameRows(rr, {}, {}, ["Old Name", "Me"]).length, 3);
  const timed = H.tournamentGameRows(rr, {}, { [all[0].id]: { when: "2026-07-11T09:00", field: "2" } }, "Me").find((r) => r.id === all[0].id);
  assert.deepEqual([timed.date, timed.time, timed.location], ["2026-07-11", "09:00", "Park / Field 2"]);
  assert.equal(H.tournamentGameRows(rr, { [all[0].id]: { scoreAway: 1, scoreHome: 2 } }, {}, "Me").length, 2);
  const el = H.tournamentGameRows({ elimType: "singleElim", elimData: generateSingleElim(teams) }, {}, {}, "Me");
  assert.equal(el.length, 1); assert.equal(el[0].isHome, null); assert.deepEqual(H.tournamentGameRows(rr, {}, {}, ""), []);
});
t("first tab", () => {
  const r = (date) => [{ date }]; const f = (l, x, a = 1, b = 1) => H.firstTab({ leagueRows: l, tournamentRows: x, leagueTeams: a, tournamentTeams: b });
  assert.equal(f(r(T), r("2026-07-20")), "league"); assert.equal(f(r("2026-07-20"), r(T)), "tournament"); assert.equal(f([], [], 0, 1), "tournament"); assert.equal(f([], [], 0, 0), "league");
});
t("bracket score uses the total, not the innings", () => {
  assert.equal(resultFromScore("rr", [1, 2], [0, 4]), null, "innings lists were refused, so no score was ever sent");
  assert.deepEqual(resultFromScore("rr", H.totalRuns([1, 2]), H.totalRuns([0, 4])), { scoreAway: 3, scoreHome: 4 });
});
t("a pick survives one reload, once", () => {
  const d = {}, s = { getItem: (k) => d[k] ?? null, setItem: (k, v) => { d[k] = v; }, removeItem: (k) => delete d[k] };
  H.savePick(s, { teamId: "a" }); assert.equal(H.takePick(s).teamId, "a"); assert.equal(H.takePick(s), null); assert.equal(H.takePick(null), null);
});
console.log(`${n} tests passed`);
