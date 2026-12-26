// Lineup screen through the real app (jsdom, pretend Firebase): Add and Swap open right under the tapped row and close on a pick.
const assert = require("node:assert/strict"), { open } = require("./league-invite-flow.cjs");
const P = (n, x) => ({ id: "p" + n, name: "Player " + n, number: n, pos: "—", ...x });
const co = { uid: "co", email: "co@x.com" };
const seed = (x) => ({
  "users/co": { email: "co@x.com", teamIds: ["t1"], activeTeamId: "t1" }, "teams/t1/members/co": { role: "coach" },
  "teams/t1": { ourTeamName: "Blazers", managerUid: "co", subscriptionStatus: "active", subscriptionTier: "pro", roster: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => P(n)), lineup: [P(1, { pos: "SS" }), P(2, { pos: "P" })], spares: [P(3, { pos: "LF" })], ...x },
});
module.exports.seed = seed; module.exports.co = co;
let n = 0; const t = async (name, fn) => { try { await fn(); n++; } catch (e) { console.log("FAIL lineup picker flow: " + name + "\n" + e.stack); process.exit(1); } };
const ids = (l) => l.map((p) => p.id).join(" ");
const panels = (p) => [...p.w.document.querySelectorAll('[data-testid="open-here"]')];
const row = (p, label) => [...p.w.document.querySelectorAll("span,div")].filter((e) => !e.children.length && e.textContent.trim() === label)[0].closest(".px-3.py-2\\.5, .px-4.py-1");
const btn = (el, label) => { const b = [...el.querySelectorAll("button")].find((x) => x.textContent.trim() === label || x.getAttribute("aria-label") === label || x.textContent.startsWith(label)); assert.ok(b, `no "${label}" in: ${el.textContent}`); return b; };
const game = (p) => JSON.parse(p.w.localStorage.getItem("dgame_t1"));
const lineup = async (db, saved) => {
  const p = open(db, co, "?menu=coach"); if (saved) p.w.localStorage.setItem("dgame_t1", JSON.stringify(saved)); await p.pause(150);
  if (saved) { await p.wait("Resume in-progress game?"); p.click("Resume this game"); await p.pause(200); p.w.document.querySelectorAll(".lucide-users")[0].closest("button").click(); }
  else { if (p.btns("Continue").length) p.click("Continue"); for (let i = 0; i < 200 && !p.q('[aria-label="Open Blazers"]'); i++) await p.pause(25); p.q('[aria-label="Edit Blazers"]').click(); await p.pause(); p.click("Roster, logo, colours and home field"); }
  await p.wait("Batting order"); return p;
};
if (require.main === module) (async () => {
  await t("Add opens under its own slot, one at a time, and closes on a pick", async () => {
    const db = seed(), p = await lineup(db); assert.equal(panels(p).length, 0);
    btn(row(p, "7. Empty"), "+ Add").click(); await p.pause(); assert.equal(panels(p).length, 1); assert.ok(row(p, "7. Empty").contains(panels(p)[0]));
    btn(row(p, "3. Empty"), "+ Add").click(); await p.pause(); assert.equal(panels(p).length, 1); assert.ok(row(p, "3. Empty").contains(panels(p)[0]), "moved to slot 3");
    assert.ok(!panels(p)[0].textContent.includes("Player 3"), "a spare isn't offered"); btn(panels(p)[0], "Player 4").click(); await p.pause(900);
    assert.equal(panels(p).length, 0); assert.equal(ids(db["teams/t1"].lineup), "p1 p2 p4");
    btn(row(p, "4. Empty"), "+ Add").click(); await p.pause(); btn(row(p, "4. Empty"), "+ Add").click(); await p.pause(); assert.equal(panels(p).length, 0, "tap again closes"); p.done();
  });
  await t("Swap opens under the player with spares and roster; before the game nothing goes in the play log", async () => {
    const db = seed(), p = await lineup(db); btn(row(p, "Player 1"), "Swap").click(); await p.pause(); const box = panels(p)[0];
    assert.ok(row(p, "Player 1").contains(box)); assert.ok(/Swap in for Player 1.*Spares.*Player 3.*Roster.*Player 4/.test(box.textContent), box.textContent);
    btn(box, "Player 5").click(); await p.pause(900); const d = db["teams/t1"]; assert.equal(panels(p).length, 0); assert.deepEqual([ids(d.lineup), ids(d.spares), d.lineup[0].pos], ["p5 p2", "p3", "SS"]);
    btn(row(p, "Player 2"), "Swap").click(); await p.pause(); btn(panels(p)[0], "Player 3").click(); await p.pause(900);
    assert.deepEqual([ids(db["teams/t1"].lineup), ids(db["teams/t1"].spares), db["teams/t1"].lineup[1].pos], ["p5 p3", "p2", "LF"]); assert.equal(((game(p) || {}).playLog || []).length, 0); p.done();
  });
  await t("Swap works with no spares", async () => {
    const db = seed({ spares: [] }), p = await lineup(db); btn(row(p, "Player 2"), "Swap").click(); await p.pause(); btn(panels(p)[0], "Player 9").click(); await p.pause(900); assert.equal(ids(db["teams/t1"].lineup), "p1 p9"); p.done();
  });
  const mid = { savedAt: Date.now(), weAreHome: true, inning: 1, half: "bottom", outs: 0, bases: { first: "p1", second: null, third: null }, batterIdx: 1, usRuns: [0], themRuns: [0], playLog: [{ inning: 1, half: "bottom", team: "us", batter: "x", outcome: "1B", runs: 0 }], opponentName: "Foe" };
  await t("during a game the player coming out goes to the spares, and a runner is replaced on base", async () => {
    const db = seed(), p = await lineup(db, mid); btn(row(p, "Player 1"), "Swap").click(); await p.pause(); btn(panels(p)[0], "Player 5").click(); await p.pause(1100);
    assert.deepEqual([ids(db["teams/t1"].lineup), ids(db["teams/t1"].spares)], ["p5 p2", "p3 p1"]); const g = game(p); assert.equal(g.bases.first, "p5"); assert.deepEqual([g.playLog.length, g.playLog[0].outcome], [2, "SUB"]); p.done();
  });
  await t("during a game with full spares only a spare can come in", async () => {
    const db = seed({ spares: [3, 4, 5, 6, 7, 8].map((x) => P(x)) }), p = await lineup(db, mid); btn(row(p, "Player 2"), "Swap").click(); await p.pause(); const x = panels(p)[0].textContent;
    assert.ok(x.includes("spares are full (6)") && x.includes("Player 8") && !x.includes("Player 9") && !x.includes("pickup")); p.done();
  });
  console.log(`PASS lineup picker flow: ${n} steps`); process.exit(0);
})();
