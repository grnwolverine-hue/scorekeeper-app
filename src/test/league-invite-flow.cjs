// League invite links, driven through the real Scorekeeper app in jsdom with a pretend Firebase:
// manager shares -> coach opens link, picks team, requests -> manager approves -> coach joins; manager invite too.
const assert = require("node:assert/strict"), path = require("node:path");
const { JSDOM, VirtualConsole } = require("jsdom"), { buildSync } = require("esbuild");
const root = path.join(__dirname, ".."), fake = path.join(__dirname, "fake-firebase.mjs");
const js = buildSync({
  absWorkingDir: root, entryPoints: ["entry-scorekeeper.jsx"], bundle: true, write: false, format: "iife", jsx: "automatic",
  loader: { ".js": "jsx", ".jsx": "jsx" }, define: { "process.env.NODE_ENV": '"production"', __SKINS__: "true" }, logLevel: "error",
  alias: Object.fromEntries(["app", "auth", "functions", "firestore", "messaging"].map((m) => ["firebase/" + m, fake])),
}).outputFiles[0].text;
module.exports.js = js;
const U = { mgr: { uid: "mgr", email: "mgr@x.com" }, co: { uid: "co", email: "co@x.com" }, neu: { uid: "neu", email: "new@x.com" }, other: { uid: "other", email: "other@x.com" } };
const seed = () => ({
  "users/mgr": { email: "mgr@x.com", leagueId: "lg" }, "leagues/lg": { name: "Spruce League", createdBy: "mgr", divisions: [{ id: "a", name: "A Division" }, { id: "b", name: "B Division" }], seasons: [{ id: "s", name: "S" }], activeSeasonId: "s" },
  "leagues/lg/managers/mgr": { email: "mgr@x.com" }, "leagues/old": { name: "Old League", divisions: [] },
  "users/co": { email: "co@x.com", teamIds: ["t0", "t1"], activeTeamId: "t0" },
  "teams/t0": { ourTeamName: "Taken Team", leagueId: "old", divisionId: "z" }, "teams/t0/members/co": { role: "coach" },
  "teams/t1": { ourTeamName: "Free Team" }, "teams/t1/members/co": { role: "coach" },
});
module.exports.seed = seed; module.exports.U = U;
const BASE = "https://example.test/staging/index.html";
function open(db, user, search) {
  const errs = [], vc = new VirtualConsole();
  vc.on("jsdomError", (e) => { if (!/getContext|navigation/.test(e.message)) errs.push(e.message); });
  const dom = new JSDOM('<div id="root"></div>', { url: BASE + search, runScripts: "outside-only", pretendToBeVisual: true, virtualConsole: vc });
  const w = dom.window; w.__DB = db; w.__USER = user; w.__ACCOUNTS = Object.fromEntries(Object.values(U).map((u) => [u.email, u]));
  w.structuredClone = structuredClone; w.scrollTo = () => {}; w.fetch = () => new Promise(() => {});
  w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
  w.IntersectionObserver = w.ResizeObserver = class { observe() {} disconnect() {} };
  w.__shared = []; w.__copied = [];
  Object.defineProperty(w.navigator, "share", { value: async (x) => { w.__shared.push(x); }, configurable: true });
  Object.defineProperty(w.navigator, "clipboard", { value: { writeText: async (x) => { w.__copied.push(x); } }, configurable: true });
  w.eval(js);
  const text = () => { const c = w.document.getElementById("root").cloneNode(true); c.querySelectorAll("style").forEach((x) => x.remove()); return c.textContent; };
  const wait = async (want) => { for (let i = 0; i < 200; i++) { if (text().includes(want)) return; await new Promise((r) => setTimeout(r, 25)); } throw new Error(`never saw "${want}". Screen: ${text().slice(0, 700)}`); };
  const btns = (label) => [...w.document.querySelectorAll("button, a")].filter((b) => b.textContent.trim() === label);
  const click = (label, i = 0) => { const b = btns(label)[i]; assert.ok(b, `no "${label}" button. Screen: ${text().slice(0, 500)} ${errs}`); b.click(); };
  const type = (el, v) => { Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set.call(el, v); el.dispatchEvent(new w.Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true })); };
  const pause = (ms = 80) => new Promise((r) => setTimeout(r, ms));
  return { w, text, wait, click, btns, type, pause, q: (s) => w.document.querySelector(s), errs, done: () => { assert.deepEqual(errs, []); w.close(); } };
}
module.exports.open = open;
let n = 0; const t = async (name, fn) => { try { await fn(); n++; } catch (e) { console.log("FAIL league invite flow: " + name + "\n" + e.stack); process.exit(1); } };
if (require.main === module) (async () => {
  const db = seed(); let coachLink, mgrLink;
  const manage = async (folded = false) => { const p = open(db, U.mgr, "?menu=leaguedash"); await p.wait("already signed in as"); p.click("Continue"); await p.wait("View calendar"); p.click("View calendar"); await p.pause(); p.click("Setup"); await p.wait("Invite teams"); if (folded) return p;
    // League Setup folds every section to one row (Dec 30): open them all, as a manager working through the tab would
    for (const b of p.w.document.querySelectorAll('[data-testid^="fold-league-"][aria-expanded="false"]')) b.click(); await p.pause(); return p; };
  await t("League Setup opens folded: one row per section, saying what's set; a section opens on a tap and stays open", async () => {
    const p = await manage(true), fold = (id) => p.q(`[data-testid="fold-league-${id}"]`);
    const ids = [...p.w.document.querySelectorAll('[data-testid^="fold-league-"]')].map((b) => b.dataset.testid.slice(12));
    assert.deepEqual(JSON.stringify(ids), JSON.stringify(["requests", "invite", "paid", "teams", "seasons", "divisions", "schedule", "home-field", "managers", "announcements", "host"]));
    for (const id of ids) { assert.equal(fold(id).getAttribute("aria-expanded"), "false", id); assert.ok(parseInt(fold(id).style.minHeight, 10) >= 44, id + ": touch target"); }
    for (const [id, says] of [["requests", "None waiting"], ["divisions", "A Division, B Division"], ["seasons", "S · active"], ["teams", "None yet"], ["managers", "1 manager"], ["home-field", "Not set"], ["announcements", "None posted"]]) assert.ok(fold(id).textContent.includes(says), `${id}: ${fold(id).textContent}`);
    assert.ok(!p.q('[aria-label="Division for this invite"]') && !p.text().includes("No pending requests"), "closed sections don't show their insides");
    fold("invite").click(); await p.pause(); assert.equal(fold("invite").getAttribute("aria-expanded"), "true"); assert.ok(p.q('[aria-label="Division for this invite"]'));
    assert.equal(p.w.localStorage.getItem("dhq.fold.league-invite"), "1", "the phone remembers it");
    fold("invite").click(); await p.pause(); assert.ok(!p.q('[aria-label="Division for this invite"]')); assert.equal(p.w.localStorage.getItem("dhq.fold.league-invite"), "0"); p.done();
  });
  await t("a team waiting to be approved opens Team requests by itself; a league with no divisions opens Divisions", async () => {
    const d = seed(); d["leagues/lg/teamRequests/t1"] = { teamId: "t1", teamName: "Free Team", divisionId: "b", status: "pending", requestedByEmail: "co@x.com" };
    const dbWas = db; let p;
    { const q = open(d, U.mgr, "?menu=leaguedash"); await q.wait("already signed in as"); q.click("Continue"); await q.wait("View calendar"); q.click("View calendar"); await q.pause(); q.click("Setup"); await q.wait("Approve"); p = q; }
    assert.equal(p.q('[data-testid="fold-league-requests"]').getAttribute("aria-expanded"), "true"); assert.ok(p.text().includes("Free Team")); assert.equal(p.q('[data-testid="fold-league-divisions"]').getAttribute("aria-expanded"), "false"); p.done();
    const e = seed(); e["leagues/lg"].divisions = [];
    const r = open(e, U.mgr, "?menu=leaguedash"); await r.wait("already signed in as"); r.click("Continue"); await r.wait("View calendar"); r.click("View calendar"); await r.pause(); r.click("Setup"); await r.wait("Invite teams");
    assert.equal(r.q('[data-testid="fold-league-divisions"]').getAttribute("aria-expanded"), "true"); r.done(); assert.equal(dbWas, db);
  });
  await t("manager shares a coach link for the picked division", async () => {
    const p = await manage();
    p.type(p.q('[aria-label="Division for this invite"]'), "b"); await p.pause();
    p.click("Share link"); await p.pause();
    const s = p.w.__shared[0]; assert.ok(s.text.includes("Spruce League (B Division)")); const url = s.text.split("\n").pop(); assert.equal(url, BASE + "?leaguejoin=lg~b"); coachLink = new URL(url).search;
    p.click("Copy link"); await p.pause(); assert.ok(p.w.__copied[0].endsWith(url)); assert.ok(p.text().includes("Copied!"));
    p.done();
  });
  await t("inviting a manager gives a link, twice is fine", async () => {
    const p = await manage();
    for (let i = 0; i < 2; i++) {
      p.type(p.q('[placeholder="Invite manager by email"]'), " New@X.com "); await p.pause(); p.click("Invite"); await p.wait("new@x.com can now be a manager");
    }
    assert.ok("leagues/lg/invites/new@x.com" in db);
    p.click("Copy link", 1); await p.pause(); const m = p.w.__copied[0]; assert.ok(m.includes("new@x.com")); mgrLink = new URL(m.split(" ").pop()).search; assert.ok(mgrLink.startsWith("?leaguemgr="));
    assert.ok(p.btns("Email")[1].href.startsWith("mailto:new@x.com?")); p.done();
  });
  await t("signed-out coach: sign in, free team picked, request, wait, join", async () => {
    let p = open(db, null, coachLink); await p.wait("Sign in to ask to join the league");
    p.type(p.q('input[type="email"]'), "co@x.com"); p.type(p.q('input[type="password"]'), "secret1"); await p.pause();
    p.q("form").dispatchEvent(new p.w.Event("submit", { bubbles: true, cancelable: true }));
    await p.wait("locked to that division"); assert.equal(p.q('[aria-label="Team that is joining"]').value, "t1"); assert.ok(p.text().includes("Taken Team (already in Old League)"));
    const m = await manage(); assert.ok(m.text().includes("No pending requests"));
    p.click("Request to join"); await p.wait("as soon as the league approves you");
    const r = db["leagues/lg/teamRequests/t1"]; assert.deepEqual([r.status, r.divisionId, r.teamName], ["pending", "b", "Free Team"]); assert.equal(p.w.localStorage.getItem("dhqPendingLeagueCode"), null);
    p.click("Check status"); await p.wait("Still waiting"); 
    await m.wait("Free Team"); // shows up without a refresh
    // rename while waiting: the manager sees the new name on the request
    p.click("Change team name"); await p.pause(); p.type(p.q('[aria-label="Team name"]'), "Blazers 2"); await p.pause(); p.click("Save name"); await m.wait("Blazers 2");
    assert.equal(db["teams/t1"].ourTeamName, "Blazers 2"); assert.equal(r.status, "pending");
    db["leagues/lg/schedule/g1"] = { divisionId: "b", homeTeamId: "t1", homeTeamName: "Free Team", awayTeamId: "zz", awayTeamName: "Z", date: "2026-12-26", time: "19:00", seasonId: "s" };
    // the manager approves in the app; both screens finish by themselves
    m.click("Approve"); await p.wait("Linked to Spruce League"); await m.pause(150);
    assert.ok(!m.text().includes("being added")); assert.ok(!m.text().includes("No teams have joined yet")); assert.ok(m.text().includes("Blazers 2")); assert.equal(db["leagues/lg/schedule/g1"].homeTeamName, "Blazers 2"); m.done();
    assert.equal(db["leagues/lg/teams/t1"].divisionId, "b"); assert.equal(db["teams/t1"].leagueId, "lg"); assert.equal(db["teams/t0"].leagueId, "old"); p.done();
  });
  await t("server adds the team first: nothing is overwritten", async () => {
    const d = seed(); d["teams/t1"].pendingLeagueId = "lg"; d["leagues/lg/teamRequests/t1"] = { status: "approved", divisionId: "a" }; d["leagues/lg/teams/t1"] = { teamName: "Free Team", divisionId: "a", number: 7 };
    const p = open(d, U.co, coachLink); await p.wait("already signed in as"); p.click("Continue"); await p.wait("Linked to Spruce League"); assert.equal(d["leagues/lg/teams/t1"].number, 7); assert.equal(d["teams/t1"].leagueId, "lg"); p.done();
  });
  await t("coach with no team keeps the invite", async () => {
    const p = open(db, U.other, coachLink); await p.wait("already signed in as"); p.click("Continue"); await p.wait("You need a team first"); assert.ok(p.w.localStorage.getItem("dhqPendingLeagueCode")); p.done();
  });
  await t("wrong account can't become a manager; the invited one lands on the dashboard", async () => {
    let p = open(db, U.other, mgrLink); await p.wait("already signed in as"); p.click("Continue"); await p.wait("invited to manage Spruce League"); p.click("Join league"); await p.wait("other@x.com hasn't been invited"); assert.ok(!("leagues/lg/managers/other" in db)); p.done();
    p = open(db, U.neu, mgrLink); await p.wait("already signed in as"); p.click("Continue"); await p.wait("invited to manage Spruce League"); p.click("Join league"); await p.wait("View calendar"); assert.ok("leagues/lg/managers/neu" in db); assert.equal(db["users/neu"].leagueId, "lg"); p.done();
  });
  await t("a broken link just opens the start screen", async () => { const p = open(seed(), null, "?leaguejoin=a/b"); await p.wait("Tournament"); p.done(); });
  console.log(`PASS league invite flow: ${n} steps`); process.exit(0);
})();
