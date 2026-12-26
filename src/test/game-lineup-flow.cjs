// Lineups on scheduled games through the real app (jsdom, pretend Firebase): send ahead, contact, arrive live, go out at the first play.
const assert = require("node:assert/strict"), { open } = require("./league-invite-flow.cjs"), L = require("./lineup-link-flow.cjs");
let n = 0; const t = async (name, fn) => { try { await fn(); n++; } catch (e) { console.log("FAIL game lineup flow: " + name + "\n" + e.stack); process.exit(1); } };
const K = "league_lg_g1", J = (x) => JSON.parse(JSON.stringify(x)), names = (l) => (l || []).map((p) => p.name).join(", ");
const seed = async (x) => { const db = await L.seed(); Object.assign(db["teams/tb"], { managerName: "Bea Boss", contactBy: "none" }, x && x.tb); Object.assign(db["teams/ta"], x && x.ta); return db; };
const start = async (db, user = L.B, before) => { const p = open(db, user, "?menu=coach"); if (before) before(p); await p.pause(150); if (p.btns("Continue").length) p.click("Continue"); await el(p, '[data-testid="coach-home"]'); await p.wait("Today, 7:00 PM"); return p; };
const el = async (p, sel) => { for (let i = 0; i < 200; i++) { if (p.q(sel)) return p.q(sel); await p.pause(25); } throw new Error(`never saw ${sel}: ${p.text().slice(0, 600)}`); };
const until = async (p, f, what) => { for (let i = 0; i < 160; i++) { if (f()) return; await p.pause(25); } throw new Error(`never: ${what}. ${p.text().slice(0, 500)}`); };
const strip = (p, opp) => p.q(`[aria-label="Lineups and contact, ${opp}"]`), panel = (p) => p.q('[data-testid="game-lineup"]'), notice = (p) => { const x = p.q('[data-testid="lineup-notice"]'); return x ? x.textContent : ""; };
const score = async (p, txt) => { [...p.w.document.querySelectorAll('[data-testid="home-game"]')].find((b) => b.textContent.includes(txt)).click(); await until(p, () => !p.q('[data-testid="coach-home"]'), "game opens"); await p.pause(300); };
const home = (p) => p.q('[data-testid="coach-home"]').textContent;
const saved = (p, id) => JSON.parse(p.w.localStorage.getItem("dgame_" + id));
if (require.main === module) (async () => {
  await t("send ahead of time to the manager's preferred contact, and see that it's sent", async () => {
    const db = await seed({ ta: { contactBy: "text" } }), p = await start(db); assert.ok(strip(p, "Blazers").textContent.includes("Send lineup · theirs isn't in yet")); assert.equal(p.q('[data-testid="game-lineup"]'), null);
    strip(p, "Blazers").click(); await p.wait("Al Able"); await p.wait("250-555-0199"); const x = panel(p).textContent; assert.ok(x.includes("Text 250-555-0199") && x.includes("Your lineup (1 batter) hasn't been sent."), x);
    const a = [...panel(p).querySelectorAll("a")].find((y) => y.textContent === "Send and text Al Able"), body = decodeURIComponent(a.getAttribute("href").split("body=")[1]);
    assert.ok(a.getAttribute("href").startsWith("sms:2505550199?body=")); assert.ok(/^Rockets lineup vs Blazers \(Today, 7:00 PM\)\. Tap to see it.*\nhttps:\/\/example\.test\/staging\/index\.html\?lineup=tb$/.test(body), body);
    a.click(); await p.wait("Blazers will have it in their app"); const g = db["leagues/lg/schedule/g1"]; assert.deepEqual([names(g.homeLineup), g.awayLineup, names(db["teams/tb"].lineupsSent[K].lineup)], ["Zed", undefined, "Zed"]);
    assert.ok(strip(p, "Blazers").textContent.startsWith("Lineup sent")); assert.ok(/Your lineup was sent \w+/.test(panel(p).textContent), panel(p).textContent); p.done();
  });
  await t("a phone number isn't shown until its manager picks it; without contact it still sends in the app", async () => {
    const db = await seed(), p = await start(db); strip(p, "Blazers").click(); await p.wait("Hasn't added a way to reach them"); assert.ok(!home(p).includes("250-555")); p.click("Send my lineup"); await p.wait("Blazers will have it"); assert.equal(names(db["leagues/lg/schedule/g1"].homeLineup), "Zed"); p.done();
  });
  await t("the manager picks how to be reached", async () => {
    const db = await seed({ tb: { contactBy: "" } }), p = await start(db); p.click("Add how other coaches can reach you"); await p.pause(); p.click("Text"); await p.wait("Add a phone number"); assert.ok(p.btns("Save")[0].disabled);
    p.click("Email"); await p.pause(); p.type(p.q('[aria-label="Contact email"]'), "bea@x.com"); await p.pause(); p.click("Save"); await until(p, () => !p.q('[data-testid="team-info-form"]'), "saved"); await p.pause(900);
    assert.deepEqual([db["teams/tb"].contactBy, db["teams/tb"].managerEmail], ["email", "bea@x.com"]); assert.ok(!home(p).includes("Add how other coaches")); p.done();
  });
  await t("Messenger: set it up, then a send copies the message and opens that person's chat", async () => {
    const db = await seed({ ta: { contactBy: "messenger", managerMessenger: "https://www.facebook.com/al.able" }, tb: { contactBy: "" } }), p = await start(db);
    p.click("Add how other coaches can reach you"); await p.pause(); assert.deepEqual([...p.w.document.querySelectorAll('[role="radio"]')].map((b) => b.textContent), ["Email", "Text", "Messenger", "Don't show"]); p.click("Messenger"); await p.wait("Add your Facebook username"); p.type(p.q('[aria-label="Facebook username"]'), "Bea Boss"); await p.wait("That doesn't open a chat"); assert.ok(p.btns("Save")[0].disabled);
    p.type(p.q('[aria-label="Facebook username"]'), "facebook.com/bea.boss"); await p.pause(); assert.equal(p.btns("Check that it opens you in Messenger")[0].href, "https://m.me/bea.boss"); p.click("Save"); await until(p, () => !p.q('[data-testid="team-info-form"]'), "saved"); await p.pause(900); assert.deepEqual([db["teams/tb"].contactBy, db["teams/tb"].managerMessenger], ["messenger", "facebook.com/bea.boss"]);
    strip(p, "Blazers").click(); await p.wait("Messenger al.able"); const a = p.btns("Send and open Messenger")[0]; assert.deepEqual([a.href, a.target], ["https://m.me/al.able", "_blank"]); a.click(); await p.wait("Message copied. Paste it in the chat with Al Able."); await p.wait("Blazers will have it"); assert.ok(/^Rockets lineup vs Blazers[^]*\?lineup=tb$/.test(p.w.__copied[0]), p.w.__copied[0]); assert.equal(names(db["leagues/lg/schedule/g1"].homeLineup), "Zed"); p.done();
  });
  await t("their lineup arrives while the game is open, updates itself, and never overwrites a hand edit", async () => {
    const db = await seed(), p = await start(db), g = "leagues/lg/schedule/g1"; await score(p, "Today, 7:00 PM"); assert.equal(notice(p), "");
    const send = (l, sp) => { db["teams/ta"].lineupsSent = { [K]: { at: 1, lineup: l, spares: sp || [], bench: "Al" } }; db[g] = { ...db[g], awayLineup: l }; };
    send([{ name: "Ann One", number: 1, pos: "SS" }], [{ name: "Cy", number: 3, pos: "" }]); await until(p, () => notice(p).includes("Blazers sent their lineup. It's loaded."), "arrival notice"); await p.pause(1000); let s = saved(p, "tb"); assert.deepEqual([names(s.oppLineup), names(s.oppSpares), s.oppBenchManager], ["Ann One", "Cy", "Al"]);
    send([{ name: "Bo Two", number: 2, pos: "P" }]); await p.pause(1200); assert.equal(names(saved(p, "tb").oppLineup), "Bo Two");
    // change it by hand, then they send another
    p.w.document.querySelectorAll(".lucide-users")[0].closest("button").click(); await p.pause(); p.btns("Opposition")[0].click(); await p.wait("Bo Two"); p.q('[aria-label="Remove"]').click(); await p.pause(); p.click("Yes, remove"); await p.pause(); p.click("+ Add"); await p.pause(); p.type(p.q('input[placeholder="Name"]'), "Typed In"); await p.pause(); p.click("Add"); await p.wait("Typed In");
    send([{ name: "New Guy", number: 7, pos: "P" }]); await until(p, () => notice(p).includes("sent a different lineup"), "asks first"); await p.pause(1000); assert.equal(names(saved(p, "tb").oppLineup), "Typed In"); p.click("Load it"); await p.pause(1000); assert.equal(names(saved(p, "tb").oppLineup), "New Guy"); assert.equal(notice(p), ""); p.done();
  });
  const ready = async (p) => { p.w.document.querySelectorAll(".lucide-settings")[0].closest("button").click(); await p.pause(); p.type(p.q('input[placeholder="e.g. J. Carver"]'), "Ump"); await p.pause(); p.click("Done"); await until(p, () => p.text().includes("Undo"), "scoring screen"); };
  const play = async (p, code) => { const b = [...p.w.document.querySelectorAll("button")].find((x) => x.textContent.trim().startsWith(code) && !x.disabled); assert.ok(b, `no ${code}: ${p.text().slice(0, 900)}`); b.click(); await p.pause(150); };
  await t("nothing goes out until the first play; then the latest lineup does, once", async () => {
    const db = await seed({ tb: { lineup: [{ id: "b1", name: "Zed", number: 9, pos: "C" }, { id: "b2", name: "Yan", number: 8, pos: "P" }] } }), g = "leagues/lg/schedule/g1"; db[g].awayLineup = [{ name: "Ann One", number: 1, pos: "SS" }, { name: "Bo", number: 2, pos: "P" }]; db[g].homeLineup = [{ name: "Old", number: 1, pos: "P" }]; db[g].locCity = "Prince George"; db[g].locField = "1";
    const p = await start(db); assert.ok(strip(p, "Blazers").textContent.includes("Lineup changed, send again · theirs is in")); await score(p, "Today, 7:00 PM"); await ready(p); await p.pause(300); assert.equal(names(db[g].homeLineup), "Old");
    await play(p, "BB"); await until(p, () => names(db[g].homeLineup) === "Zed, Yan", "sent at the first play"); await until(p, () => notice(p).includes("Your lineup was sent to Blazers."), "says so"); await p.pause(1000); assert.equal(saved(p, "tb").sentAtStart, K);
    db[g] = { ...db[g], homeLineup: [] }; await play(p, "BB"); await p.pause(400); assert.equal(names(db[g].homeLineup), "", "not sent twice"); p.done();
  });
  await t("already sent: not sent again; no signal: tried again at the next play", async () => {
    const db = await seed(), g = "leagues/lg/schedule/g1"; Object.assign(db[g], { awayLineup: [{ name: "Ann One", number: 1, pos: "SS" }], locCity: "Prince George", locField: "1" }); let p = await start(db); await score(p, "Today, 7:00 PM"); await ready(p); p.w.console.error = () => {};
    p.w.__OFFLINE = true; await play(p, "BB"); await p.pause(300); assert.equal(names(db[g].homeLineup), ""); p.w.__OFFLINE = false; await play(p, "BB"); await until(p, () => names(db[g].homeLineup) === "Zed", "second try"); p.done();
    const db2 = J(db); db2["teams/tb"].lineupsSent = { [K]: { at: 5, lineup: db2[g].homeLineup } }; p = await start(db2); await score(p, "Today, 7:00 PM"); await ready(p); await play(p, "BB"); await p.pause(500); assert.equal(db2["teams/tb"].lineupsSent[K].at, 5); assert.ok(!notice(p).includes("was sent")); p.done();
  });
  await t("Team & messages has the same panel for the open game", async () => {
    const db = await seed({ ta: { contactBy: "call" } }), p = await start(db); await score(p, "Today, 7:00 PM"); p.w.document.querySelectorAll(".lucide-settings")[0].closest("button").click(); await p.pause(); [...p.w.document.querySelectorAll("button")].find((b) => b.textContent.startsWith("Team & messages")).click(); await el(p, '[data-testid="game-lineup"]'); await p.wait("Call 250-555-0199");
    p.click("Send my lineup"); await p.wait("Blazers will have it"); assert.equal(names(db["leagues/lg/schedule/g1"].homeLineup), "Zed"); await until(p, () => panel(p).textContent.includes("Your lineup was sent"), "status"); db["leagues/lg/schedule/g1"] = { ...db["leagues/lg/schedule/g1"], awayLineup: [{ name: "Ann One", number: 1, pos: "SS" }] }; await until(p, () => panel(p).textContent.includes("Their lineup is in (1 batter)"), "theirs"); p.done();
  });
  await t("tournament game: sent from one side, arrives on the other", async () => {
    const db = await seed({ ta: { contactBy: "email", managerEmail: "al@x.com" } }), p = await start(db); [...p.w.document.querySelectorAll('[role="tab"]')][1].click(); await p.wait("Spring Bash"); await until(p, () => strip(p, "Blazers"), "row"); strip(p, "Blazers").click(); await p.wait("Email al@x.com");
    assert.ok([...panel(p).querySelectorAll("a")].find((y) => y.textContent === "Send and email Al Able").href.startsWith("mailto:al@x.com?")); p.click("Send in the app only"); await p.wait("Blazers will have it"); const [key] = Object.keys(db["teams/tb"].lineupsSent); assert.ok(key.startsWith("tour_tr_")); assert.equal(db["leagues/lg/schedule/g1"].homeLineup, undefined);
    [...p.w.document.querySelectorAll('[data-testid="home-game"]')].find((b) => b.textContent.includes("Blazers")).click(); await until(p, () => !p.q('[data-testid="coach-home"]'), "opens"); await p.pause(500);
    db["teams/ta"] = { ...db["teams/ta"], lineupsSent: { [key]: { at: 2, lineup: [{ name: "Ann One", number: 1, pos: "SS" }], spares: [], bench: "" } } }; await until(p, () => notice(p).includes("sent their lineup"), "arrives"); await p.pause(1000); assert.equal(names(saved(p, "tb").oppLineup), "Ann One"); p.done();
  });
  console.log(`PASS game lineup flow: ${n} steps`); process.exit(0);
})();
