// Organizer's tournament Setup tab through the real app (jsdom, pretend Firebase): every section folds to one row
// saying what's set (Dec 30), in the order teams first, details after.
const assert = require("node:assert/strict"), { open, U } = require("./league-invite-flow.cjs");
const seed = (x) => {
  const db = { "users/mgr": { email: "mgr@x.com" }, "tournamentAllowlist/mgr@x.com": { teamCount: 8 },
    "tournaments/tr": { name: "New years tourney", createdBy: "mgr", ownerUid: "mgr", teamsPurchased: 8, startDate: "2027-06-12", endDate: "2027-06-13", level: "D", homeCity: "Prince George, BC", homeBallpark: "Rotary Fields", ...x } };
  ["Dirt Bags", "Master Batters", "Scared Hitless"].forEach((n, i) => (db["tournaments/tr/codes/" + i] = { teamId: "t" + i, teamName: n }));
  return db;
};
let n = 0; const t = async (name, fn) => { try { await fn(); n++; } catch (e) { console.log("FAIL tournament setup flow: " + name + "\n" + e.stack); process.exit(1); } };
const setup = async (db) => { const p = open(db, U.mgr, "?menu=organize&t=tr"); await p.wait("Continue"); p.click("Continue"); await p.wait("Team slots"); await p.pause(200); return p; };
const fold = (p, id) => p.q(`[data-testid="fold-tour-${id}"]`);
const isOpen = (p, id) => fold(p, id).getAttribute("aria-expanded") === "true";
if (require.main === module) (async () => {
  await t("opens folded, in order, each row saying what's set", async () => {
    const p = await setup(seed());
    const ids = [...p.w.document.querySelectorAll('[data-testid^="fold-tour-"]')].map((b) => b.dataset.testid.slice(10));
    assert.equal(ids.join(" "), "slots add-teams seeds dates venue level");
    for (const id of ids) { assert.ok(!isOpen(p, id), id + " starts closed"); assert.ok(parseInt(fold(p, id).style.minHeight, 10) >= 44, id + ": touch target"); }
    for (const [id, says] of [["slots", "3 of 8 registered"], ["add-teams", "Buy more team slots"], ["seeds", "1. Dirt Bags · 2. Master Batters · 3. Scared Hitless …"], ["dates", "Jun 12"], ["venue", "Prince George, BC · Rotary Fields"], ["level", "Level D"]])
      assert.ok(fold(p, id).textContent.includes(says), `${id}: ${fold(p, id).textContent}`);
    assert.equal(p.btns("Send invite").length, 0, "the long slot list is closed"); assert.ok(p.text().includes("Tournament colours")); p.done();
  });
  await t("a tap opens a section and the phone remembers it; closing puts the row back", async () => {
    const db = seed(), p = await setup(db); fold(p, "slots").click(); await p.pause();
    assert.ok(isOpen(p, "slots")); assert.equal(p.btns("Send invite").length, 5); assert.ok(p.text().includes("3 of 8 active team slots registered")); assert.equal(p.w.localStorage.getItem("dhq.fold.tour-slots"), "1");
    fold(p, "seeds").click(); await p.pause(); assert.ok(p.btns("Random draw").length === 1, "seeds open with their buttons");
    fold(p, "slots").click(); await p.pause(); assert.ok(!isOpen(p, "slots")); assert.equal(p.btns("Send invite").length, 0); assert.ok(isOpen(p, "seeds"), "other sections stay as they were"); p.done();
  });
  await t("no dates yet: Dates is open by itself, because passes don't work without them", async () => {
    const p = await setup(seed({ startDate: null, endDate: null })); assert.ok(isOpen(p, "dates")); assert.ok(p.text().includes("No dates yet.")); assert.ok(!isOpen(p, "venue")); p.done();
  });
  await t("venue and level open to the same controls as before", async () => {
    const p = await setup(seed()); fold(p, "venue").click(); fold(p, "level").click(); await p.pause(200);
    assert.ok(p.q('[data-testid="loc-home-card-tournament"]'), "venue pickers"); assert.ok(p.text().includes("Level (E lowest to A highest)")); p.done();
  });
  console.log(`PASS tournament setup flow: ${n} steps`); process.exit(0);
})();
