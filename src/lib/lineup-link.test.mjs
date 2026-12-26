import assert from "node:assert/strict";
import * as L from "./lineup-link.mjs";
import { generateRoundRobin } from "./brackets.mjs";
let n = 0; const t = (name, f) => { f(); n++; };
const T = "2026-07-10";
t("link round trip, from a page address or a pasted message", () => {
  const link = L.lineupLink("https://x.ca/app/", "Ab_9-z"); assert.equal(link, "https://x.ca/app/?lineup=Ab_9-z");
  assert.equal(L.lineupIdFrom("?lineup=Ab_9-z"), "Ab_9-z"); assert.equal(L.lineupIdFrom(L.lineupShareText("Us") + "\n" + link + "\nsee you"), "Ab_9-z"); assert.equal(L.lineupIdFrom("?menu=coach&lineup=Ab"), "Ab");
  for (const bad of ["", null, "LINEUP::abc", "?lineup=", "?lineup=a%2Fb", "?lineup=" + "a".repeat(70)]) assert.equal(L.lineupIdFrom(bad), null, String(bad));
});
t("what's passed on: no phone, no ids, recent bench manager only", () => {
  const d = { ourTeamName: " Us ", managerName: "Jo", managerPhone: "250", lineup: [{ id: "p", name: "A", number: 0, pos: "—", linkedUid: "u" }, null, { name: "" }], spares: undefined, lineupShare: { bench: "Al", date: "2026-07-08" }, logoDataUrl: "data:x" };
  assert.deepEqual(L.linkedLineup("t", d, T), { teamId: "t", name: "Us", managerName: "Jo", benchManager: "Al", lineup: [{ name: "A", number: 0, pos: "" }], spares: [], logo: "data:x", brand: null });
  assert.equal(L.linkedLineup("t", d, "2026-07-20").benchManager, "");
});
t("league matches: only games between the two, not already sent", () => {
  const g = (id, h, a, x) => ({ id, date: T, homeTeamId: h, awayTeamId: a, homeTeamName: h, awayTeamName: a, ...x });
  assert.deepEqual(L.leagueMatches([g("1", "me", "them"), g("2", "them", "me"), g("3", "them", "other"), g("4", "me", "them", { homeSubmission: {} })], { id: "me" }, "them", T).map((x) => [x.id, x.isHome]), [["1", true], ["2", false]]);
});
t("tournament matches by either name", () => {
  const rounds = generateRoundRobin(["Me", "Them", "C", "D"]).map((r, i) => ({ round: i + 1, ...r })), d = { t: { rrType: "roundRobin", rrData: { rounds } }, results: {}, entries: {}, names: { m: "Me", x: "Them" } };
  const got = L.tournamentMatches(d, { id: "m", name: "Me New" }, { id: "x", name: "Them New" }, T); assert.equal(got.length, 1); assert.equal(got[0].opp, "Them");
  assert.equal(L.tournamentMatches({ ...d, names: {} }, { id: "m", name: "Me" }, { id: "x", name: "" }, T).length, 0);
});
t("pending link", () => {
  const d = {}, s = { getItem: (k) => d[k] ?? null, setItem: (k, v) => { d[k] = v; }, removeItem: (k) => delete d[k] };
  assert.equal(L.readPendingLineup(s), null); L.savePendingLineup(s, "abc"); assert.equal(L.readPendingLineup(s), "abc"); L.clearPendingLineup(s); assert.equal(L.readPendingLineup(s), null); assert.equal(L.readPendingLineup(null), null);
});
console.log(`${n} tests passed`);
