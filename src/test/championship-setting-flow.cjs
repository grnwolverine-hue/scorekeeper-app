// Organizer's Playoffs tab through the real app (jsdom, pretend Firebase): how many times the undefeated team must
// be beaten in the championship (Dec 30). Triple starts on Once; double keeps its if-needed game until changed.
const assert = require("node:assert/strict"), { open, U } = require("./league-invite-flow.cjs");
const seed = () => ({
  "users/mgr": { email: "mgr@x.com" }, "tournamentAllowlist/mgr@x.com": { teamCount: 8 },
  "tournaments/tr": { name: "New years tourney", createdBy: "mgr", teamsPurchased: 8, startDate: "2027-06-12", endDate: "2027-06-13" },
});
let n = 0; const t = async (name, fn) => { try { await fn(); n++; } catch (e) { console.log("FAIL championship setting flow: " + name + "\n" + e.stack); process.exit(1); } };
const playoffs = async (db) => {
  const p = open(db, U.mgr, "?menu=organize&t=tr"); p.w.confirm = () => true;
  await p.wait("Continue"); p.click("Continue"); await p.wait("Playoffs");
  [...p.w.document.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith("Playoffs")).click(); await p.pause(150); return p; // "Playoffs ✓" once a bracket exists
};
const card = (p) => p.q('[data-testid="championship-setting"]');
const pressed = (p) => [...card(p).querySelectorAll("button")].filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent.trim());
const pick = async (p, label) => { [...card(p).querySelectorAll("button")].find((b) => b.textContent.trim() === label).click(); await p.pause(200); };
const T = (db) => JSON.parse(JSON.stringify(db["tournaments/tr"])); // plain copy: the app's objects belong to the jsdom window
if (require.main === module) (async () => {
  await t("triple elimination starts on Once: one championship game", async () => {
    const db = seed(), p = await playoffs(db); assert.equal(card(p), null, "no card before a bracket exists");
    p.click("Triple"); await p.pause(); p.click("Generate playoffs"); await p.wait("How many times does the undefeated team have to be beaten?");
    assert.deepEqual(pressed(p), ["Once"]); assert.deepEqual([...card(p).querySelectorAll("button")].map((b) => b.textContent.trim()), ["Once", "Twice", "3 times"]);
    assert.equal(T(db).elimData.champBeats, 1); assert.deepEqual(T(db).elimData.finals.map((f) => f.label), ["F1", "F2", "GF1"]);
    assert.ok(p.text().includes("One championship game: whoever wins it wins the tournament."));
    for (const b of card(p).querySelectorAll("button")) assert.ok(parseInt(b.style.minHeight, 10) >= 44, "touch target");
  });
  await t("3 times brings the if-needed games back with the same numbers; Twice keeps two of them", async () => {
    const db = seed(), p = await playoffs(db); p.click("Triple"); await p.pause(); p.click("Generate playoffs"); await p.wait("How many times");
    const gf1 = T(db).elimData.finals[2].id, num = Number(gf1.slice(1));
    await pick(p, "3 times"); assert.deepEqual(pressed(p), ["3 times"]);
    assert.deepEqual(T(db).elimData.finals.map((f) => f.id).slice(2), [0, 1, 2, 3].map((i) => "G" + (num + i)));
    assert.equal(T(db).elimData.finalsOff, undefined); assert.deepEqual(T(db).bracketData, T(db).elimData, "the mirror follows");
    assert.ok(p.text().includes("Played until a team has 3 losses.") && p.text().includes("until one has 3 losses"));
    await pick(p, "Twice"); assert.equal(T(db).elimData.finals.length, 5); assert.equal(T(db).elimData.finalsOff.length, 1);
    assert.ok(p.text().includes("The undefeated team must lose twice. Up to 3 championship games."));
    assert.equal(T(db).elimGenerations, 1, "changing the setting doesn't use up a remake"); p.done();
  });
  await t("locked once the championship has a score", async () => {
    const db = seed(), p0 = await playoffs(db); p0.click("Triple"); await p0.pause(); p0.click("Generate playoffs"); await p0.wait("How many times"); p0.w.close();
    db["tournaments/tr/gameResults/" + T(db).elimData.finals[2].id] = { winner: "A", scoreA: 9, scoreB: 4 };
    const p = await playoffs(db); await p.wait("Locked: the championship has a score."); await pick(p, "3 times");
    assert.deepEqual(pressed(p), ["Once"]); assert.equal(T(db).elimData.champBeats, 1); p.done();
  });
  await t("double elimination: Twice (the if-needed game) until Once is picked, and a remake keeps the choice", async () => {
    const db = seed(), p = await playoffs(db); p.click("Generate playoffs"); await p.wait("How many times");
    assert.deepEqual(pressed(p), ["Twice"]); assert.deepEqual([...card(p).querySelectorAll("button")].map((b) => b.textContent.trim()), ["Once", "Twice"]);
    const reset = T(db).elimData.bracketReset; assert.ok(reset && p.text().includes("If needed: same two teams again"));
    await pick(p, "Once"); assert.equal(T(db).elimData.bracketReset, undefined); assert.deepEqual(T(db).elimData.bracketResetOff, reset); assert.equal(T(db).bracketData.bracketReset, undefined);
    assert.ok(!p.text().includes("If needed: same two teams again") && p.text().includes("One championship game. Whoever wins it wins the tournament."));
    p.click("Make again (2 left)"); await p.pause(300); assert.equal(T(db).elimGenerations, 2); assert.equal(T(db).elimData.bracketReset, undefined, "still once after making it again"); assert.deepEqual(pressed(p), ["Once"]);
    await pick(p, "Twice"); assert.deepEqual(T(db).elimData.bracketReset, reset); assert.equal(T(db).elimData.bracketResetOff, undefined); p.done();
  });
  await t("single elimination has no setting", async () => {
    const db = seed(), p = await playoffs(db); p.click("Single"); await p.pause(); p.click("Generate playoffs"); await p.wait("Edit teams"); assert.equal(card(p), null); assert.equal(T(db).elimData.champBeats, undefined); p.done();
  });
  console.log(`PASS championship setting flow: ${n} steps`); process.exit(0);
})();
