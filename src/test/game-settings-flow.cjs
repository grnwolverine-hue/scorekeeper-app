// Game settings through the real app (jsdom, pretend Firebase): the compact "This game" card (Dec 30). Each setting
// is one row with its control at the right; the run count shows only while the run limit is on.
const assert = require("node:assert/strict"), { open } = require("./league-invite-flow.cjs"), { seed, co } = require("./lineup-picker-flow.cjs");
let n = 0; const t = async (name, fn) => { try { await fn(); n++; } catch (e) { console.log("FAIL game settings flow: " + name + "\n" + e.stack); process.exit(1); } };
const settings = async (db) => {
  const p = open(db, co, "?menu=coach"); await p.pause(150); if (p.btns("Continue").length) p.click("Continue");
  for (let i = 0; i < 200 && !p.q('[aria-label="Open Blazers"]'); i++) await p.pause(25); p.q('[aria-label="Open Blazers"]').click(); await p.pause(300);
  [...p.w.document.querySelectorAll(".lucide-settings")].pop().closest("button").click(); await p.wait("Run-limit rule"); return p;
};
const card = (p) => p.q('[data-testid="settings-this-game"]');
const btn = (p, label) => [...card(p).querySelectorAll("button")].find((b) => b.textContent.trim() === label || b.getAttribute("aria-label") === label);
const on = (p, label) => btn(p, label).getAttribute("aria-pressed") === "true";
if (require.main === module) (async () => {
  await t("no league: Home / Away and Off / On sit on their label's row, 44 px tall", async () => {
    const p = await settings(seed());
    for (const [label, a, b] of [["Home or away", "Home", "Away"], ["Run-limit rule", "Off", "On"]]) {
      const row = btn(p, a).parentElement.parentElement;
      assert.ok(row.textContent.startsWith(label) && row.contains(btn(p, b)), `${label}: label and both buttons share a row`);
      for (const x of [a, b]) assert.ok(parseInt(btn(p, x).style.minHeight, 10) >= 44, `${x}: touch target`);
    }
    const was = on(p, "Home"); btn(p, was ? "Away" : "Home").click(); await p.pause(); assert.equal(on(p, "Home"), !was); assert.equal(on(p, "Away"), was); p.done();
  });
  await t("run limit: the count shows only while it's on, and - / + change it", async () => {
    const p = await settings(seed());
    if (!on(p, "On")) { btn(p, "On").click(); await p.pause(); }
    const runs = () => Number(/(\d+) RUNS \/ INNING/.exec(card(p).textContent)[1]);
    const start = runs(); btn(p, "More runs").click(); await p.pause(); assert.equal(runs(), start + 1); btn(p, "Fewer runs").click(); btn(p, "Fewer runs").click(); await p.pause(); assert.equal(runs(), start - 1);
    for (const x of ["More runs", "Fewer runs"]) assert.ok(parseInt(btn(p, x).style.height, 10) >= 44);
    btn(p, "Off").click(); await p.pause(); assert.ok(!card(p).textContent.includes("RUNS / INNING") && !btn(p, "More runs")); p.done();
  });
  await t("league team with no game picked: one line says where home or away comes from", async () => {
    const db = seed({ leagueId: "lg" }); db["leagues/lg"] = { name: "Spruce League", divisions: [] };
    const p = await settings(db); assert.ok(card(p).textContent.includes("Home or awaySet by the game you pick")); assert.ok(!btn(p, "Home"), "no Home / Away buttons until a game is picked or Unscheduled game is on");
    assert.ok(!p.text().includes("Pick a scheduled game, or use Unscheduled game below")); p.done();
  });
  await t("Where and who: Unscheduled game is one row with Off / On; On brings up home or away, the field and the time", async () => {
    const db = seed({ leagueId: "lg" }); db["leagues/lg"] = { name: "Spruce League", divisions: [] };
    const p = await settings(db), row = () => p.q('[data-testid="settings-unscheduled"]'), b = (l) => [...row().querySelectorAll("button")].find((x) => x.textContent.trim() === l);
    assert.ok(row().textContent.startsWith("Unscheduled gameNot on the league schedule")); assert.equal(b("Off").getAttribute("aria-pressed"), "true");
    for (const l of ["Off", "On"]) assert.ok(parseInt(b(l).style.minHeight, 10) >= 44, l + ": touch target");
    assert.ok(!p.q('[data-testid="settings-location"]') && !p.q('[aria-label="Game time"]'));
    b("On").click(); await p.pause(); assert.equal(b("On").getAttribute("aria-pressed"), "true"); assert.ok(btn(p, "Home") && btn(p, "Away"), "home or away can be picked now");
    const loc = p.q('[data-testid="settings-location"]'); assert.deepEqual([...loc.querySelectorAll("select")].map((x) => x.getAttribute("aria-label") || x.options[0].textContent).join(" | "), "Province | City | Ball park | Field #");
    for (const x of loc.querySelectorAll("select")) assert.ok(parseInt(x.style.minHeight, 10) >= 44);
    assert.ok(p.q('[aria-label="Game time"]')); b("Off").click(); await p.pause(); assert.ok(!p.q('[data-testid="settings-location"]')); p.done();
  });
  await t("Umpire name sits beside its label and still fills in the game", async () => {
    const p = await settings(seed()), box = p.q('[aria-label="Umpire name"]');
    assert.ok(box.parentElement.textContent.startsWith("Umpire name") && parseInt(box.style.minHeight, 10) >= 44);
    p.type(box, "J. Carver"); await p.pause(); assert.equal(p.q('[aria-label="Umpire name"]').value, "J. Carver"); assert.ok(p.text().includes("Goes on the PDF export.")); p.done();
  });
  console.log(`PASS game settings flow: ${n} steps`); process.exit(0);
})();
