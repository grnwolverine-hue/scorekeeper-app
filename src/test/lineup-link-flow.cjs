// "Send my lineup" through the real app (jsdom, pretend Firebase): one coach sends, the other opens it and loads it.
const assert = require("node:assert/strict"), { open } = require("./league-invite-flow.cjs");
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const A = { uid: "a", email: "a@x.com" }, B = { uid: "b", email: "b@x.com" }, on = { subscriptionStatus: "active", subscriptionTier: "pro" };
const P = (id, name, number, pos) => ({ id, name, number, pos });
const seed = async () => {
  const { generateRoundRobin } = await import("../lib/brackets.mjs");
  const rounds = generateRoundRobin(["Blazers", "Rockets", "Moose", "Owls"]).map((r, i) => ({ round: i + 1, ...r }));
  return {
    "users/a": { teamIds: ["ta"], activeTeamId: "ta" }, "users/b": { teamIds: ["tb"], activeTeamId: "tb" }, "leagues/lg": { name: "Spruce League", divisions: [] },
    "teams/ta": { ourTeamName: "Blazers", managerName: "Al Able", managerPhone: "250-555-0199", managerUid: "a", leagueId: "lg", registeredTournaments: [{ id: "tr", name: "Spring Bash" }], logoDataUrl: "data:image/png;base64,AAAA", brand: { primary: "#C62828" },
      roster: [], lineup: [P("a1", "Ann One", 1, "SS"), P("a2", "Bo Two", 22, "P")], spares: [P("a3", "Cy Three", 3, "LF")], ...on }, "teams/ta/members/a": { role: "coach", email: "a@x.com" },
    "teams/tb": { ourTeamName: "Rockets", managerUid: "b", leagueId: "lg", registeredTournaments: [{ id: "tr", name: "Spring Bash" }], roster: [], lineup: [P("b1", "Zed", 9, "C")], spares: [], ...on }, "teams/tb/members/b": { role: "coach" },
    "leagues/lg/schedule/g1": { homeTeamId: "tb", homeTeamName: "Rockets", awayTeamId: "ta", awayTeamName: "Blazers", date: day(0), time: "19:00", locBallpark: "Duchess Park" },
    "leagues/lg/schedule/g2": { homeTeamId: "tb", homeTeamName: "Rockets", awayTeamId: "zz", awayTeamName: "Others", date: day(0), time: "20:00" },
    "tournaments/tr": { name: "Spring Bash", rrType: "roundRobin", rrData: { rounds }, startDate: day(7), endDate: day(8) }, "tournaments/tr/codes/c1": { teamId: "ta", teamName: "Blazers" }, "tournaments/tr/codes/c2": { teamId: "tb", teamName: "Rockets" },
  };
};
module.exports.seed = seed; module.exports.A = A; module.exports.B = B;
let n = 0; const t = async (name, fn) => { try { await fn(); n++; } catch (e) { console.log("FAIL lineup link flow: " + name + "\n" + e.stack); process.exit(1); } };
const sheet = (p) => p.q('[data-testid="lineup-from-link"]');
const go = async (p, sel) => { for (let i = 0; i < 200; i++) { if (p.q(sel)) return p.q(sel); await p.pause(25); } throw new Error(`never saw ${sel}: ${p.text().slice(0, 600)}`); };
const load = async (p, txt) => { const b = [...sheet(p).querySelectorAll('[data-testid="lineup-game"]')].find((x) => x.textContent.includes(txt)); assert.ok(b, `no "${txt}": ${sheet(p).textContent}`); b.click(); for (let i = 0; i < 80 && sheet(p); i++) await p.pause(25); await p.pause(1000); };
const rcv = async (db, search = "?lineup=ta", before) => { const p = open(db, B, search); if (before) before(p); await p.pause(150); if (p.btns("Continue").length) p.click("Continue"); return p; };
const saved = (p, id) => JSON.parse(p.w.localStorage.getItem("dgame_" + id));
if (require.main === module) (async () => {
  let link;
  await t("the sender's one tap shares a short link and saves the bench manager", async () => {
    const db = await seed(), p = open(db, A, "?menu=coach"); await p.pause(150); if (p.btns("Continue").length) p.click("Continue"); (await go(p, '[aria-label="Edit Blazers"]')).click(); await p.pause(); p.click("Roster, logo, colours and home field"); await p.wait("Batting order"); await p.pause(200);
    const sel = [...p.w.document.querySelectorAll("select")].find((x) => x.textContent.includes("running the bench")); p.type(sel, "Al Able"); await p.pause();
    p.click("Send my lineup"); await p.pause(200); assert.equal(p.w.__shared.length, 1); const text = p.w.__shared[0].text; assert.ok(text.startsWith("Blazers lineup on Diamond HQ")); link = /https\S+/.exec(text)[0];
    assert.equal(link, "https://example.test/staging/index.html?lineup=ta"); assert.deepEqual({ ...db["teams/ta"].lineupShare }, { bench: "Al Able", date: day(0) });
    p.click("Copy link"); await p.pause(); assert.ok(p.w.__copied[0].includes(link)); assert.ok(p.text().includes("Share as text")); p.done();
  });
  await t("the other coach sees it, picks the scheduled game, and everything fills in", async () => {
    const db = await seed(); db["teams/ta"].lineupShare = { bench: "Al Able", date: day(0) }; const p = await rcv(db); await go(p, '[data-testid="lineup-game"]'); const x = sheet(p).textContent;
    assert.ok(/Blazers.*Manager: Al Able · Bench: Al Able.*Ann One.*#1 · SS.*Bo Two.*Spares: Cy Three/.test(x), x); assert.ok(!x.includes("250-555")); assert.ok(x.includes("Rockets vs Blazers") && x.includes("Today, 7:00 PM") && x.includes("Spring Bash") && !x.includes("Others"));
    await load(p, "Today, 7:00 PM"); assert.ok(p.text().includes("Opposition Lineup") && p.text().includes("Ann One")); assert.ok(/style="[^"]*(#C62828|198, ?40, ?40)/i.test(p.w.document.getElementById("root").innerHTML), "colours, though the league has no copy of them"); const s = saved(p, "tb");
    assert.deepEqual([s.opponentName, s.weAreHome, s.appliedScheduledGame.gameId, s.oppLineup.map((q) => q.name), s.oppSpares.map((q) => q.name), s.oppManagerName, s.locBallpark], ["Blazers", true, "g1", ["Ann One", "Bo Two"], ["Cy Three"], "Al Able", "Duchess Park"]);
    assert.equal(p.w.localStorage.getItem("dhqPendingLineup"), null); assert.equal(db["teams/tb"].lineup.length, 1, "their own lineup is untouched"); p.done();
  });
  await t("tournament game, and an unscheduled game with logo and colours", async () => {
    let p = await rcv(await seed()); await go(p, '[data-testid="lineup-game"]'); await load(p, "Spring Bash"); let s = saved(p, "tb"); assert.deepEqual([s.opponentName, s.ratingTournament.id, s.oppLineup.length], ["Blazers", "tr", 2]); p.done();
    p = await rcv(await seed()); await go(p, '[data-testid="lineup-game"]'); await load(p, "Unscheduled game"); s = saved(p, "tb"); assert.deepEqual([s.opponentName, s.manualGameEntry, s.appliedScheduledGame, s.oppManagerName], ["Blazers", true, null, "Al Able"]);
    assert.ok(/style="[^"]*(#C62828|198, ?40, ?40)/i.test(p.w.document.getElementById("root").innerHTML), "their colour is on the Opposition tab"); p.done();
  });
  await t("signed out: the link is kept through sign-in", async () => {
    const p = open(await seed(), null, "?lineup=ta"); await p.wait("Sign in to see the lineup you were sent."); assert.equal(p.w.localStorage.getItem("dhqPendingLineup"), "ta"); assert.ok(!p.text().includes("1 Week Pass")); p.done();
    const q = await rcv(await seed(), "?menu=coach", (w) => w.w.localStorage.setItem("dhqPendingLineup", "ta")); await q.pause(300); q.done();
  });
  await t("mid-game: only the open game is offered and only the opposition changes", async () => {
    const mid = { savedAt: Date.now(), weAreHome: true, inning: 2, half: "top", outs: 1, bases: { first: null, second: null, third: null }, theirBases: { first: null, second: null, third: null }, theirOuts: 0, theirCurrentBatter: null, oppBatterIdx: 0, ourStats: {}, theirStats: {}, ourInningTrack: {}, theirInningTrack: {}, paLedger: [], history: [], batterIdx: 0, usRuns: [3, 0], themRuns: [1, 0], playLog: [{ inning: 1, half: "bottom", team: "us", batter: "x", outcome: "1B", runs: 0 }], opponentName: "The Blazers", oppLineup: [], oppSpares: [], umpireName: "Ump", locCity: "Prince George", locBallpark: "Duchess Park", locField: "1", manualGameEntry: true };
    const db = await seed(); db["teams/tb"].managerName = "Bea"; const p = await rcv(db, "?lineup=ta", (w) => w.w.localStorage.setItem("dgame_tb", JSON.stringify(mid))); await p.wait("Resume in-progress game?"); p.click("Resume this game"); await go(p, '[data-testid="lineup-game"]');
    assert.equal(sheet(p).querySelectorAll('[data-testid="lineup-game"]').length, 1); await load(p, "The game you're scoring now"); const s = saved(p, "tb"); assert.deepEqual([s.opponentName, s.inning, s.usRuns, s.playLog.length, s.oppLineup.length], ["The Blazers", 2, [3, 0], 1, 2]);
    p.click("Done"); await p.pause(300); assert.ok(p.w.document.getElementById("root").innerHTML.includes("data:image/png;base64,AAAA"), "their logo is on the scoreboard: " + p.text().slice(0, 400)); p.done();
  });
  await t("own link, no lineup yet, bad link, and pasting a link", async () => {
    let p = await rcv(await seed(), "?lineup=tb"); await p.wait("This is your own team's link."); p.click("Close"); await p.pause(); assert.ok(!sheet(p)); p.done();
    const db = await seed(); db["teams/ta"].lineup = []; p = await rcv(db); await p.wait("They haven't set a batting order yet."); db["teams/ta"].lineup = [P("q", "Late Lou", 4, "P")]; p.click("Check again"); await p.wait("Late Lou"); p.done();
    p = await rcv(await seed(), "?lineup=nope"); await p.wait("doesn't work any more"); p.done();
    p = await rcv(await seed(), "?menu=coach"); (await go(p, '[aria-label="Edit Rockets"]')).click(); await p.pause(); p.click("Roster, logo, colours and home field"); await p.wait("Your Lineup"); await p.pause(200);
    const opp = [...p.w.document.querySelectorAll("button")].find((b) => /^(Opposition|Them|Opponent)/.test(b.textContent.trim())); assert.ok(opp, p.text().slice(0, 800)); opp.click(); await p.pause(); p.click("Load their lineup"); await p.pause();
    p.type(p.q('[aria-label="Lineup link or code"]'), "hey!\n" + link); await p.pause(); p.click("Load"); await go(p, '[data-testid="lineup-game"]'); assert.ok(sheet(p).textContent.includes("Ann One")); p.done();
  });
  console.log(`PASS lineup link flow: ${n} steps`); process.exit(0);
})();
