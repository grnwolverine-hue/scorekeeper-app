// Coach home screen through the real app (jsdom, pretend Firebase): tabs, live games, picking a game fills the matchup.
const assert = require("node:assert/strict"), { open } = require("./league-invite-flow.cjs");
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const co = { uid: "co", email: "co@x.com" }, far = { subscriptionStatus: "active", subscriptionTier: "pro", managerUid: "co" };
const seed = async () => {
  const { generateRoundRobin } = await import("../lib/brackets.mjs");
  const rounds = generateRoundRobin(["Blazers", "Comets", "Moose", "Owls"]).map((r, i) => ({ round: i + 1, ...r }));
  return {
    "users/co": { email: "co@x.com", teamIds: ["t1", "t2", "t3"], activeTeamId: "t1" }, "leagues/lg": { name: "Spruce League", divisions: [] },
    "teams/t1": { ourTeamName: "Blazers", leagueId: "lg", registeredTournaments: [{ id: "tr", name: "Spring Bash" }], ...far }, "teams/t1/members/co": { role: "coach" },
    "teams/t2": { ourTeamName: "Rockets", leagueId: "lg", ...far }, "teams/t2/members/co": { role: "coach" },
    "teams/t3": { ourTeamName: "Not My Team" }, "teams/t3/members/co": { role: "player" },
    "teams/o1": { ourTeamName: "Diggers", managerName: "Dana Digger" }, "teams/o3": { ourTeamName: "Moose", managerName: "Mo Moose" }, "tournaments/tr/codes/c2": { teamId: "o3", teamName: "Moose" },
    "leagues/lg/schedule/g1": { homeTeamId: "t1", homeTeamName: "Blazers", awayTeamId: "o1", awayTeamName: "Diggers", date: day(0), time: "19:00", location: "Duchess Park", locCity: "Prince George", locBallpark: "Duchess Park", locField: "2" },
    "leagues/lg/schedule/g2": { homeTeamId: "o2", homeTeamName: "Sluggers", awayTeamId: "t2", awayTeamName: "Rockets", date: day(3), time: "20:30", locBallpark: "Freeman", homeLineup: [{ name: "Pat Homer", number: "9", pos: "SS" }] },
    "leagues/lg/schedule/g3": { homeTeamId: "o2", homeTeamName: "Sluggers", awayTeamId: "o1", awayTeamName: "Diggers", date: day(0), time: "20:30" },
    "tournaments/tr": { name: "Spring Bash", rrType: "roundRobin", rrData: { rounds }, homeBallpark: "Rotary Fields", startDate: day(7), endDate: day(8), level: "D" }, "tournaments/tr/codes/c1": { teamId: "t1", teamName: "Blazers" },
  };
};
module.exports.seed = seed; module.exports.co = co;
let n = 0; const t = async (name, fn) => { try { await fn(); n++; } catch (e) { console.log("FAIL coach home flow: " + name + "\n" + e.stack); process.exit(1); } };
const home = (p) => p.q('[data-testid="coach-home"]');
const games = (p) => [...home(p).querySelectorAll('[data-testid="home-game"]')];
const pick = (p, txt) => { const b = games(p).find((x) => x.textContent.includes(txt)); assert.ok(b, `no game "${txt}": ${home(p).textContent}`); b.click(); };
const saved = (p, id) => JSON.parse(p.w.localStorage.getItem("dgame_" + id));
const start = async (db, before) => { const p = open(db, co, "?menu=coach"); if (before) before(p); return p; };
const enter = async (p) => { await p.pause(150); if (p.btns("Continue").length) p.click("Continue"); for (let i = 0; i < 200 && !home(p); i++) await p.pause(25); assert.ok(home(p), "home never opened: " + p.text().slice(0, 500)); };
if (require.main === module) (async () => {
  await t("league tab lists my coached teams and only their games", async () => {
    const db = await seed(), p = await start(db); await enter(p); await p.wait("vs Diggers");
    const x = home(p).textContent; assert.ok(x.includes("Blazers") && x.includes("Rockets") && x.includes("Spruce League") && x.includes("@ Sluggers") && x.includes("Today, 7:00 PM")); assert.ok(!x.includes("Not My Team")); assert.equal(games(p).length, 2);
    db["leagues/lg/schedule/g9"] = { homeTeamId: "t1", homeTeamName: "Blazers", awayTeamId: "o7", awayTeamName: "Late Adds", date: day(1), time: "18:00" }; await p.wait("Late Adds"); // live
    pick(p, "Diggers"); for (let i = 0; i < 80 && home(p); i++) await p.pause(25); assert.ok(!home(p)); await p.pause(1000);
    const s = saved(p, "t1"); assert.deepEqual([s.opponentName, s.weAreHome, s.gameDate, s.gameTime, s.locBallpark, s.locField, s.appliedScheduledGame.gameId, s.oppManagerName], ["Diggers", true, day(0), "19:00", "Duchess Park", "2", "g1", "Dana Digger"]); p.done();
  });
  await t("a game for another team switches team and loads their lineup", async () => {
    const db = await seed(), p = await start(db); await enter(p); await p.wait("@ Sluggers"); pick(p, "Sluggers"); for (let i = 0; i < 80 && home(p); i++) await p.pause(25); await p.pause(1000);
    const s = saved(p, "t2"); assert.deepEqual([s.opponentName, s.weAreHome, s.oppLineup[0].name, s.appliedScheduledGame.gameId, db["users/co"].activeTeamId], ["Sluggers", false, "Pat Homer", "g2", "t2"]); p.done();
  });
  await t("tournament tab: bracket game fills in", async () => {
    const p = await start(await seed()); await enter(p); await p.wait("vs Diggers"); [...home(p).querySelectorAll('[role="tab"]')][1].click(); await p.wait("Spring Bash"); await p.pause();
    assert.equal(games(p).length, 3); pick(p, "Moose"); for (let i = 0; i < 80 && home(p); i++) await p.pause(25); await p.pause(1000);
    const s = saved(p, "t1"); assert.equal(s.opponentName, "Moose"); assert.equal(s.oppManagerName, "Mo Moose"); assert.equal(s.ratingTournament.id, "tr"); assert.ok(s.ratingTournament.bracketGame.key); assert.equal(s.appliedScheduledGame, null); assert.equal(s.locBallpark, "Rotary Fields"); p.done();
  });
  await t("an unfinished game on the picked team is offered first and is not overwritten", async () => {
    const old = { savedAt: Date.now(), weAreHome: true, inning: 3, half: "top", outs: 0, bases: {}, batterIdx: 0, usRuns: [1, 2], themRuns: [4], playLog: [{ id: "p1", text: "x" }], opponentName: "Old Foe" };
    const p = await start(await seed(), (q) => q.w.localStorage.setItem("dgame_t2", JSON.stringify(old))); await enter(p); await p.wait("@ Sluggers"); pick(p, "Sluggers");
    await p.wait("Resume in-progress game?"); assert.ok(p.text().includes("3-4")); await p.pause(1000); assert.equal(saved(p, "t2").playLog.length, 1);
    p.click("Discard & start fresh"); await p.pause(1100); assert.equal(saved(p, "t2").opponentName, "Sluggers"); p.done();
  });
  await t("edit team info: open team and another team, league copy follows, autosave keeps it", async () => {
    const db = await seed(); for (const id of ["t1", "t2"]) db[`leagues/lg/teams/${id}`] = { teamName: db[`teams/${id}`].ourTeamName, divisionId: "a" };
    db["teams/t4"] = { ourTeamName: "Helpers", managerUid: "boss" }; db["teams/t4/members/co"] = { role: "coach" }; db["users/co"].teamIds.push("t4");
    const p = await start(db); await enter(p); await p.wait("Helpers"); assert.equal(p.q('[aria-label="Edit Helpers"]'), null, "assistants can't edit");
    for (const [id, old, now] of [["t1", "Blazers", "Blazers 2"], ["t2", "Rockets", "Rockets 2"]]) {
      p.q(`[aria-label="Edit ${old}"]`).click(); await p.pause(); p.type(p.q('[aria-label="Team name"]'), ` ${now} `); p.type(p.q('[aria-label="Team manager"]'), "Jo"); p.type(p.q('[aria-label="Contact phone"]'), "250-555-0100"); await p.pause(); p.click("Save"); await p.wait(now);
      await p.pause(900); const d = db["teams/" + id]; assert.deepEqual([d.ourTeamName, d.managerName, d.managerPhone, db[`leagues/lg/teams/${id}`].teamName], [now, "Jo", "250-555-0100", now]);
    }
    [...home(p).querySelectorAll('[role="tab"]')][1].click(); await p.pause(); assert.equal(games(p).length, 3, "tournament games still found after the rename");
    p.q('[aria-label="Edit Blazers 2"]').click(); await p.pause(); p.click("Roster, logo, colours and home field"); await p.wait("Your Lineup"); assert.ok(!home(p)); p.done();
  });
  await t("remove a team: leaves the league, frees the pass, last one leads to team setup", async () => {
    const db = await seed(); for (const id of ["t1", "t2"]) db[`leagues/lg/teams/${id}`] = { teamName: "x" };
    db["users/co/public/coachPass"] = { tier: "pro", status: "active", teamIds: ["t1", "t2"] }; db["users/co"].teamIds = ["t1", "t2", "t4"]; db["teams/t4"] = { ourTeamName: "Helpers", managerUid: "boss", leagueId: "lg", ...{ ...far, managerUid: "boss" } }; db["teams/t4/members/co"] = { role: "coach" }; db["teams/t4/members/boss"] = { role: "coach" }; db["leagues/lg/teams/t4"] = {};
    db["teams/t2/members/as"] = { role: "coach" };
    const p = await start(db); await enter(p); await p.wait("Helpers");
    const rm = async (name) => { p.q(`[aria-label="Edit ${name}"]`).click(); await p.pause(); p.click("Remove this team"); await p.wait(`Remove ${name}?`); p.click("Remove team"); await p.pause(300); };
    await rm("Rockets"); await p.wait("Other coaches are still on this team"); assert.ok(db["users/co"].teamIds.includes("t2")); delete db["teams/t2/members/as"]; p.click("Remove team"); await p.pause(300);
    assert.deepEqual([db["users/co"].teamIds, db["users/co/public/coachPass"].teamIds, "leagues/lg/teams/t2" in db, db["teams/t2"].leagueId, db["teams/t2"].ourTeamName], [["t1", "t4"], ["t1"], false, null, "Rockets"]); assert.ok(!home(p).textContent.includes("Rockets"));
    p.q('[aria-label="Leave Helpers"]').click(); await p.wait("Leave Helpers?"); p.click("Leave team"); await p.pause(300); assert.ok(!("teams/t4/members/co" in db)); assert.ok("leagues/lg/teams/t4" in db); assert.deepEqual(db["users/co"].teamIds, ["t1"]);
    await rm("Blazers"); await p.pause(800); assert.deepEqual([db["users/co"].teamIds, db["users/co"].teamId], [[], null]); assert.ok(!home(p)); assert.ok(/create|new team/i.test(p.text())); assert.equal(db["teams/t1"].ourTeamName, "Blazers"); p.done();
  });
  await t("each team shows once per tab, with one Edit, and can always be opened", async () => {
    const db = await seed(); db["teams/t5"] = { ourTeamName: "Loners", ...far }; db["teams/t5/members/co"] = { role: "coach" }; db["users/co"].teamIds.push("t5");
    db["tournaments/tr2"] = { ...db["tournaments/tr"], name: "Fall Bash" }; db["tournaments/tr2/codes/c1"] = { teamId: "t1", teamName: "Blazers" }; db["teams/t1"].registeredTournaments.push({ id: "tr2", name: "Fall Bash" });
    const p = await start(db); await enter(p); await p.wait("vs Diggers"); await p.wait("Loners");
    const names = () => [...home(p).querySelectorAll('[data-testid="home-team"]')].map((x) => x.textContent), edits = () => home(p).querySelectorAll('[aria-label^="Edit "]').length;
    assert.deepEqual([names(), edits()], [["Blazers", "Rockets", "Loners"], 3]);
    [...home(p).querySelectorAll('[role="tab"]')][1].click(); await p.wait("Fall Bash"); await p.pause(); assert.deepEqual([names(), edits(), games(p).length], [["Blazers", "Loners"], 2, 6]);
    p.q('[aria-label="Open Loners"]').click(); for (let i = 0; i < 80 && home(p); i++) await p.pause(25); await p.pause(300); assert.ok(!home(p)); assert.equal(db["users/co"].activeTeamId, "t5"); p.done();
  });
  await t("a pick kept through a reload is applied once", async () => {
    const next = { teamId: "t2", leagueId: "lg", tournament: null, game: { id: "g2", kind: "league", isHome: false, opp: "Sluggers", oppTeamId: "o2", date: day(3), time: "20:30", location: "", oppLineup: [] } };
    const p = await start(await seed(), (q) => q.w.sessionStorage.setItem("dhqPickedGame", JSON.stringify(next))); await p.pause(150); if (p.btns("Continue").length) p.click("Continue"); await p.pause(1500);
    assert.ok(!home(p)); assert.equal(saved(p, "t2").appliedScheduledGame.gameId, "g2"); assert.equal(p.w.sessionStorage.getItem("dhqPickedGame"), null); p.done();
  });
  console.log(`PASS coach home flow: ${n} steps`); process.exit(0);
})();
