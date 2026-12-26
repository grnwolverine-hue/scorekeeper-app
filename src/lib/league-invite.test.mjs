import assert from "node:assert/strict";
import * as L from "./league-invite.mjs";
let n = 0; const t = (name, fn) => { fn(); n++; };
const BASE = "https://example.test/staging/index.html";
t("codes match the ones the app already made, and round trip", () => {
  const old = "LEAGUE::" + btoa(JSON.stringify({ leagueId: "dhq8_league", divisionId: "div_a" }));
  assert.equal(L.leagueCode("dhq8_league", "div_a"), old);
  assert.deepEqual(L.decodeLeagueCode(` ${old}\n`), { leagueId: "dhq8_league", divisionId: "div_a" });
  assert.deepEqual(L.decodeLeagueCode(L.leagueCode("x")), { leagueId: "x", divisionId: null });
});
t("bad codes are refused", () => {
  for (const c of [null, "", "hello", "LEAGUE::", "LEAGUE::%%%", "LEAGUE::" + btoa("{}"), "LEAGUE::" + btoa("null"), "TOURNAMENT::" + btoa('{"leagueId":"x"}'), "LEAGUE::" + btoa('{"leagueId":"a/b"}')]) assert.equal(L.decodeLeagueCode(c), null);
});
t("links open the right invite, on the page that made them", () => {
  const c = new URL(L.coachInviteLink(BASE, "lg", "dv")), m = new URL(L.managerInviteLink(BASE, "lg"));
  assert.ok(c.href.startsWith(BASE));
  assert.deepEqual([L.leagueInviteFromSearch(c.search).kind, L.decodeLeagueCode(L.leagueInviteFromSearch(c.search).code)], ["coach", { leagueId: "lg", divisionId: "dv" }]);
  assert.equal(L.leagueInviteFromSearch(m.search).kind, "manager");
  for (const s of ["", "?menu=league", "?join=TOURNAMENT::x", "?leaguejoin=", "?leaguejoin=a/b", "?leaguejoin=LEAGUE::junk"]) assert.equal(L.leagueInviteFromSearch(s), null);
});
t("links are plain, and links with the old code still open", () => {
  assert.equal(L.coachInviteLink(BASE, "dhq8_league", "div_a"), BASE + "?leaguejoin=dhq8_league~div_a");
  assert.equal(L.managerInviteLink(BASE, "dhq8_league"), BASE + "?leaguemgr=dhq8_league");
  const old = "?leaguejoin=" + encodeURIComponent(L.leagueCode("lg", "dv"));
  assert.deepEqual(L.decodeLeagueCode(L.leagueInviteFromSearch(old).code), { leagueId: "lg", divisionId: "dv" });
});
t("shared text holds the link", () => assert.deepEqual(L.shareData("T", "Hi:", "https://x"), { title: "T", text: "Hi:\nhttps://x" }));
t("no email in the link; email address and text in the message", () => {
  const link = L.managerInviteLink(BASE, "lg"), text = L.managerInviteText("Spruce & Co", "a+b@x.com");
  assert.ok(!/x\.com/.test(link) && text.includes("a+b@x.com"));
  const u = new URL(L.inviteMailto("a+b@x.com", "Hi & bye", text, link));
  assert.equal(decodeURIComponent(u.pathname), "a+b@x.com");
  assert.equal(u.searchParams.get("subject"), "Hi & bye");
  assert.ok(u.searchParams.get("body").endsWith("\r\n\r\n" + link + "\r\n"));
  assert.ok(!/%25/.test(u.href), "nothing is encoded twice");
});
t("saved invite survives sign-in, ignores junk and a blocked store", () => {
  const d = {}; const s = { getItem: (k) => d[k] ?? null, setItem: (k, v) => { d[k] = v; }, removeItem: (k) => { delete d[k]; } };
  L.savePendingLeague(s, L.leagueCode("lg", "dv")); assert.equal(L.readPendingLeague(s), L.leagueCode("lg", "dv"));
  L.clearPendingLeague(s); assert.equal(L.readPendingLeague(s), "");
  L.savePendingLeague(s, "junk"); assert.equal(L.readPendingLeague(s), "");
  assert.equal(L.readPendingLeague(null), ""); L.savePendingLeague(null, "x"); L.clearPendingLeague(null);
});
t("schedule names follow a rename, finished games keep theirs", () => {
  const teams = [{ id: "a", teamName: "New" }, { id: "b", teamName: "B" }];
  const g = (id, x) => ({ id, homeTeamId: "a", homeTeamName: "Old", awayTeamId: "b", awayTeamName: "B", ...x });
  assert.deepEqual(L.scheduleNameFixes([g("1"), g("2", { result: { status: "verified" } }), g("3", { homeTeamName: "New" }), g("4", { homeTeamId: "gone" })], teams), [{ id: "1", patch: { homeTeamName: "New" } }]);
});
console.log(`${n} tests passed`);
