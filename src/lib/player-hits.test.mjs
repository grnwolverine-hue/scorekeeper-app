import { JSDOM } from "jsdom";
import assert from "node:assert/strict";
import { pointsFromTeamGames, loadMyTeamHits, makeMyTeamHits, statsFromTeamGames, avgText, loadMyInvites, acceptInvite, makeMyInvites, isExpired, normEmail } from "./player-hits.mjs";

let n = 0; const t = async (name, fn) => { await fn(); n++; console.log("ok -", name); };
const G = (id, date, opp, spray, extra = {}) => ({ id, gameDate: date, opponentName: opp, spray, ...extra });

await t("only the player's own hits, oldest game first, with date/opponent", () => {
  const recs = [
    G("b", "2026-06-10", "Owls", [{ id: "p1", x: 1, y: 2, c: "hr", o: "HR" }, { id: "p2", x: 9, y: 9, c: "hit", o: "1B" }]),
    G("a", "2026-06-03", "Hawks", [{ id: "p1", x: 3, y: 4, c: "out", o: "GO" }]),
  ];
  const pts = pointsFromTeamGames(recs, "p1");
  assert.deepEqual(pts.map((p) => [p.date, p.opp, p.c, p.o]), [["2026-06-03", "Hawks", "out", "GO"], ["2026-06-10", "Owls", "hr", "HR"]]);
  assert.ok(pts.every((p) => p.current === true));
});
await t("league-synced games skipped; bad coordinates and unknown category handled; no roster id = nothing", () => {
  const recs = [G("a", "2026-06-03", "Hawks", [{ id: "p1", x: 1, y: 1, c: "hit" }], { leagueId: "L1" }),
    G("b", "2026-06-04", "Owls", [{ id: "p1", x: NaN, y: 1, c: "hit" }, { id: "p1", x: 2, y: 2, c: "weird" }, null])];
  const pts = pointsFromTeamGames(recs, "p1");
  assert.equal(pts.length, 1); assert.equal(pts[0].c, "hit");
  assert.deepEqual(pointsFromTeamGames(recs, null), []); assert.deepEqual(pointsFromTeamGames(undefined, "p1"), []);
});

// fake Firestore
const mk = (data) => {
  const calls = []; const writes = [];
  const fb = {
    db: "db",
    doc: (db, ...p) => p.join("/"), collection: (db, ...p) => p.join("/"),
    getDoc: async (path) => { calls.push(path); const v = data[path]; return { exists: () => v !== undefined, data: () => v }; },
    getDocs: async (path) => { calls.push(path); const arr = data[path] || []; return { size: arr.length, docs: arr.map((d) => ({ id: d.id, data: () => { const { id, ...r } = d; return r; } })) }; },
    setDoc: async (path, val, opts) => { writes.push([path, val, opts]); },
    arrayUnion: (v) => ({ union: v }), serverTimestamp: () => "TS",
  };
  return { fb, calls, writes };
};
const base = { "users/u1": { teamId: "T1" }, "teams/T1": { ourTeamName: "Sluggers" }, "teams/T1/members/u1": { role: "player", rosterPlayerId: "p1" },
  "teams/T1/games": [{ id: "g1", gameDate: "2026-06-03", opponentName: "Hawks", spray: [{ id: "p1", x: 1, y: 2, c: "hit", o: "1B" }, { id: "p2", x: 5, y: 5, c: "hit", o: "1B" }] }] };

await t("loader: no team / no roster link", async () => {
  let m = mk({ "users/u1": {} }); assert.equal((await loadMyTeamHits({ ...m.fb, uid: "u1" })).status, "no-team");
  m = mk({ ...base, "teams/T1/members/u1": { role: "player" } }); assert.equal((await loadMyTeamHits({ ...m.fb, uid: "u1" })).status, "no-roster-link");
  assert.ok(!m.calls.includes("teams/T1/games"), "does not read games without a roster link");
});
await t("loader: ok, own hits only; league licensed flag", async () => {
  let m = mk(base); let r = await loadMyTeamHits({ ...m.fb, uid: "u1" });
  assert.equal(r.status, "ok"); assert.equal(r.points.length, 1); assert.equal(r.leagueLicensed, false);
  m = mk({ ...base, "teams/T1": { leagueId: "L1" }, "leagues/L1": { licensed: true } }); r = await loadMyTeamHits({ ...m.fb, uid: "u1" });
  assert.equal(r.leagueLicensed, true);
  m = mk({ ...base, "teams/T1": { leagueId: "L1" } }); r = await loadMyTeamHits({ ...m.fb, uid: "u1" }); assert.equal(r.leagueLicensed, false);
});

// component with real React
const dom = new JSDOM("<!doctype html><div id=root></div>", { pretendToBeVisual: true });
globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = (await import("react")).default; const { createRoot } = await import("react-dom/client"); const { act } = React;
const { jsx, jsxs } = await import("react/jsx-runtime");
const errs = []; console.error = (...a) => errs.push(a.join(" "));
const J = (tt, p, ...c) => { let { key: k, ...r } = p || {}; return (c.length > 1 ? jsxs : jsx)(tt, c.length ? { ...r, children: c.length < 2 ? c[0] : c } : r, k); };
const Card = ({ children }) => J("div", null, children); const Eyebrow = ({ children }) => J("div", null, children);
const SprayCard = ({ points }) => J("div", { "data-testid": "spray" }, "points:" + points.length);
const C = { chalkDim: "#999" };
const root = createRoot(document.getElementById("root"));
const render = async (data, user = { uid: "u1" }) => {
  const m = mk(data); const MyTeamHits = makeMyTeamHits(() => ({ useState: React.useState, useEffect: React.useEffect, Card, Eyebrow, C, SprayCard, J, fb: m.fb }));
  await act(async () => root.render(J(MyTeamHits, { authUser: user }))); await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
  return document.getElementById("root").textContent;
};
await t("component: shows spray card with the player's hits", async () => { assert.equal(await render(base), "points:1"); });
await t("component: empty note for non-league player with no hits; nothing for licensed league; nothing without team", async () => {
  const none = { ...base, "teams/T1/games": [] };
  assert.match(await render(none), /Stats and hits your coach records for you/);
  assert.equal(await render({ ...none, "teams/T1": { leagueId: "L1" }, "leagues/L1": { licensed: true } }), "");
  assert.equal(await render({ "users/u1": {} }), "");
});
await t("component: load failure logs and renders nothing", async () => {
  const m = mk(base); m.fb.getDocs = async () => { throw new Error("denied"); };
  const MyTeamHits = makeMyTeamHits(() => ({ useState: React.useState, useEffect: React.useEffect, Card, Eyebrow, C, SprayCard, J, fb: m.fb }));
  const before = errs.length;
  await act(async () => root.render(J(MyTeamHits, { authUser: { uid: "u1" } }))); await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
  assert.equal(document.getElementById("root").textContent, ""); assert.ok(errs.length === before + 1 && /My team hits load failed/.test(errs[errs.length - 1])); errs.pop();
});

// ---- stats
await t("stats: totals, game log, league games skipped, no roster id", () => {
  const ps = (id, o) => ({ id, AB: 3, H: 1, "2B": 0, "3B": 0, HR: 0, BUNT: 0, BB: 0, K: 1, R: 1, RBI: 0, ...o });
  const recs = [
    { id: "b", gameDate: "2026-06-10", opponentName: "Owls", playerStats: [ps("p1", { AB: 4, H: 3, HR: 1, RBI: 2 }), ps("p2")] },
    { id: "a", gameDate: "2026-06-03", opponentName: "Hawks", playerStats: [ps("p1")] },
    { id: "c", gameDate: "2026-06-12", opponentName: "Lg", leagueId: "L1", playerStats: [ps("p1")] },
    { id: "d", gameDate: "2026-06-14", opponentName: "Bench", playerStats: [ps("p2")] },
  ];
  const r = statsFromTeamGames(recs, "p1");
  assert.equal(r.games, 2); assert.equal(r.totals.AB, 7); assert.equal(r.totals.H, 4); assert.equal(r.totals.HR, 1); assert.equal(r.totals.RBI, 2);
  assert.deepEqual(r.gameLog.map((g) => g.date), ["2026-06-03", "2026-06-10"]);
  assert.equal(statsFromTeamGames(recs, null).games, 0); assert.equal(statsFromTeamGames(undefined, "p1").games, 0);
  assert.equal(avgText(4, 7), ".571"); assert.equal(avgText(0, 0), "—"); assert.equal(avgText(3, 3), "1.000");
});

// ---- invites
const T0 = Date.parse("2026-07-01T00:00:00Z"); const ts = (ms) => ({ toMillis: () => ms });
const inv = (o = {}) => ({ id: "T1", teamId: "T1", teamName: "Sluggers", playerName: "Jen", rosterPlayerId: "p1", email: "jen@x.com", status: "pending", expiresAt: ts(T0 + 86400000), ...o });
await t("invites: normalises email, lists pending and unexpired only", async () => {
  assert.equal(normEmail("  Jen@X.com "), "jen@x.com");
  const m = mk({ "playerInvites/jen@x.com/teams": [inv(), inv({ id: "T2", status: "accepted" }), inv({ id: "T3", expiresAt: ts(T0 - 1) })] });
  const r = await loadMyInvites({ ...m.fb, email: " Jen@X.com", now: T0 });
  assert.deepEqual(r.map((i) => i.id), ["T1"]); assert.ok(m.calls.includes("playerInvites/jen@x.com/teams"));
  assert.deepEqual(await loadMyInvites({ ...mk({}).fb, email: "" }), []);
  assert.ok(isExpired({ expiresAt: new Date(T0 - 5) }, T0) && !isExpired({}, T0) && isExpired({ expiresAt: { seconds: 1 } }, T0));
});
await t("accept: creates player member + user + marks both invite docs", async () => {
  const m = mk({ "teams/T1": { ourTeamName: "Sluggers" }, "teams/T1/members": [{ id: "c1", role: "coach" }] });
  const out = await acceptInvite({ invite: inv({ expiresAt: new Date(Date.now() + 1e8) }), uid: "u9", email: "Jen@X.com", fb: m.fb });
  assert.equal(out.teamId, "T1");
  const by = Object.fromEntries(m.writes.map((w) => [w[0], w]));
  assert.deepEqual(by["teams/T1/members/u9"][1], { role: "player", email: "jen@x.com", rosterPlayerId: "p1", joinedAt: "TS" });
  assert.deepEqual(by["users/u9"][1], { teamId: "T1", teamIds: { union: "T1" }, activeTeamId: "T1", email: "jen@x.com" }); assert.deepEqual(by["users/u9"][2], { merge: true });
  assert.equal(by["playerInvites/jen@x.com/teams/T1"][1].status, "accepted"); assert.equal(by["playerInvites/jen@x.com/teams/T1"][1].acceptedBy, "u9");
  assert.equal(by["teams/T1/invites/p1"][1].status, "accepted");
  // member is written before the invite is marked used
  assert.ok(m.writes.findIndex((w) => w[0] === "teams/T1/members/u9") < m.writes.findIndex((w) => w[0] === "playerInvites/jen@x.com/teams/T1"));
});
await t("accept: refuses wrong email, expired, missing team; no writes", async () => {
  const future = new Date(Date.now() + 1e8);
  const base2 = { "teams/T1": {}, "teams/T1/members": [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }] };
  const tryIt = async (data, invite, email = "jen@x.com") => { const m = mk(data); let err = null; try { await acceptInvite({ invite, uid: "u9", email, fb: m.fb }); } catch (e) { err = e.message; } assert.equal(m.writes.length, 0, "no writes on refusal"); return err; };
  assert.match(await tryIt(base2, inv({ expiresAt: future }), "other@x.com"), /different email/);
  assert.match(await tryIt(base2, inv({ expiresAt: new Date(Date.now() - 1000) })), /expired/);
  assert.match(await tryIt({}, inv({ expiresAt: future })), /couldn't be found/);
  assert.match(await tryIt(base2, null), /isn't valid/);
});
await t("accept: players don't use access seats - joins even when 4 staff already have access", async () => {
  const m = mk({ "teams/T1": {}, "teams/T1/members": [{ id: "a", role: "coach" }, { id: "b" }, { id: "c" }, { id: "d" }] });
  await acceptInvite({ invite: inv({ expiresAt: new Date(Date.now() + 1e8) }), uid: "u9", email: "jen@x.com", fb: m.fb });
  assert.ok(m.writes.some((w) => w[0] === "teams/T1/members/u9" && w[1].rosterPlayerId === "p1"));
});
await t("accept: an existing member keeps their role (no member overwrite) and is not blocked by a full team", async () => {
  const m = mk({ "teams/T1": {}, "teams/T1/members/u9": { role: "coach" }, "teams/T1/members": [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "u9" }] });
  await acceptInvite({ invite: inv({ expiresAt: new Date(Date.now() + 1e8) }), uid: "u9", email: "jen@x.com", fb: m.fb });
  assert.ok(!m.writes.some((w) => w[0] === "teams/T1/members/u9"));
  assert.ok(m.writes.some((w) => w[0] === "playerInvites/jen@x.com/teams/T1"));
});
await t("component: stat card + log show for a linked player; league-licensed with nothing shows nothing", async () => {
  const withStats = { ...base, "teams/T1/games": [{ id: "g1", gameDate: "2026-06-03", opponentName: "Hawks", spray: [], playerStats: [{ id: "p1", AB: 3, H: 2, "2B": 1, RBI: 2, R: 1, BB: 0, K: 0 }] }] };
  const txt = await render(withStats);
  assert.match(document.querySelector("[data-testid=myhits-stats]").textContent, /\.667/);
  assert.match(document.querySelector("[data-testid=myhits-log]").textContent, /2026-06-03 vs Hawks2-3, 2 RBI/);
  assert.match(txt, /1 team game/);
  // OBP / SLG / SF on the card: 2-for-3 with a double, 0 BB, 0 SF -> OBP .667, SLG 1.000
  const cells = Object.fromEntries([...document.querySelectorAll("[data-testid=myhits-stats] > div")].map((d) => [d.lastChild.textContent, d.firstChild.textContent]));
  assert.equal(cells.OBP, ".667"); assert.equal(cells.SLG, "1.000"); assert.equal(cells.SF, "0");
  // a courtesy runner who only ran: a run, no at-bat, no average damage, labelled in the log
  const ranOnly = { ...base, "teams/T1/games": [{ id: "g1", gameDate: "2026-06-03", opponentName: "Hawks", spray: [], playerStats: [{ id: "p1", AB: 0, H: 0, R: 1, RBI: 0, BB: 0, K: 0 }] }] };
  await render(ranOnly);
  assert.match(document.querySelector("[data-testid=myhits-log]").textContent, /0-0, 1 R \(ran for a teammate\)/);
  assert.match(document.querySelector("[data-testid=myhits-stats]").textContent, /AVG/); assert.doesNotMatch(document.querySelector("[data-testid=myhits-stats]").textContent, /NaN|Infinity/);
});
await t("MyInvites component: lists invite, accepting writes and reloads; error shown on failure; nothing when none", async () => {
  const data = { "playerInvites/jen@x.com/teams": [inv({ expiresAt: new Date(Date.now() + 1e8) })], "teams/T1": {}, "teams/T1/members": [] };
  const m = mk(data); let reloads = 0; const reload = () => { reloads++; };
  const MyInvites = makeMyInvites(() => ({ useState: React.useState, useEffect: React.useEffect, Card, Eyebrow, C: { ...C, surfaceAlt: "#222", gold: "#d4af37", foul: "#a00" }, J, fb: m.fb, INK: "#000", reload }));
  await act(async () => root.render(J(MyInvites, { authUser: { uid: "u9", email: "Jen@X.com" } }))); await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
  assert.match(document.querySelector("[data-testid=myinvites]").textContent, /Sluggers invited you to join as Jen/);
  await act(async () => { document.querySelector("[data-testid=accept-invite]").dispatchEvent(new window.MouseEvent("click", { bubbles: true })); await new Promise((r) => setTimeout(r, 5)); });
  assert.ok(m.writes.some((x) => x[0] === "teams/T1/members/u9")); assert.equal(reloads, 1);
  // failure path
  const bad = mk(data); bad.fb.setDoc = async () => { throw new Error("denied"); };
  const MyInvites2 = makeMyInvites(() => ({ useState: React.useState, useEffect: React.useEffect, Card, Eyebrow, C: { ...C, surfaceAlt: "#222", gold: "#d4af37", foul: "#a00" }, J, fb: bad.fb, INK: "#000", reload }));
  const before = errs.length;
  await act(async () => root.render(J(MyInvites2, { authUser: { uid: "u9", email: "jen@x.com" } }))); await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
  await act(async () => { document.querySelector("[data-testid=accept-invite]").dispatchEvent(new window.MouseEvent("click", { bubbles: true })); await new Promise((r) => setTimeout(r, 5)); });
  assert.match(document.querySelector("[data-testid=myinvites-error]").textContent, /denied/); assert.equal(reloads, 1);
  assert.ok(errs.length === before + 1); errs.pop();
  // none -> renders nothing
  await act(async () => root.render(J(MyInvites, { authUser: { uid: "u9", email: "nobody@x.com" } }))); await act(async () => { await new Promise((r) => setTimeout(r, 5)); });
  assert.equal(document.getElementById("root").textContent, "");
});

await t("no React warnings", () => assert.deepEqual(errs, [], errs.join("\n").slice(0, 400)));
console.log(`\n${n} tests passed`); process.exit(0);
