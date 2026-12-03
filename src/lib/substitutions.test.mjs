import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { substitutePlayer, roleTag, makeSubPanel, courtesyRunner, pruneCourtesy, runnerLabel, xbsCredit } from "./substitutions.mjs";
import { ratingGameSet } from "./rating-xbs.mjs";

let passed = 0;
const t = async (name, fn) => { await fn(); passed++; console.log("ok -", name); };
const P = (id, name, number) => ({ id, name, number });
const lineup = [P("a", "Ann", 1), P("b", "Bo", 2), P("c", "Cy", 3), P("d", "Di", 4)];
const spares = [P("s1", "Sam", 11), P("s2", "Tia", 12)];
const empty = { first: null, second: null, third: null };

await t("sub for a non-runner: takes the lineup slot, old player to the bench, bases untouched", () => {
  const r = substitutePlayer({ lineup, spares, bases: { ...empty, first: "b" }, outId: "c", inId: "s2" });
  assert.deepEqual(r.lineup.map((p) => p.id), ["a", "b", "s2", "d"]);
  assert.deepEqual(r.spares.map((p) => p.id), ["s1", "c"]);
  assert.deepEqual(r.bases, { ...empty, first: "b" }); assert.equal(r.base, null);
  assert.equal(r.text, "SUB: #3 Cy OUT → #12 Tia IN");
});
await t("sub for a runner on base: the substitute takes that base", () => {
  for (const b of ["first", "second", "third"]) {
    const r = substitutePlayer({ lineup, spares, bases: { ...empty, [b]: "b", ...(b === "first" ? { third: "d" } : {}) }, outId: "b", inId: "s1" });
    assert.equal(r.bases[b], "s1"); assert.equal(r.base, b);
    assert.ok(!Object.values(r.bases).includes("b"), "old runner gone from every base");
    assert.match(r.text, /\(runner on (1st|2nd|3rd)\)$/);
  }
  const r = substitutePlayer({ lineup, spares, bases: { first: "a", second: "b", third: "c" }, outId: "b", inId: "s1" });
  assert.deepEqual(r.bases, { first: "a", second: "s1", third: "c" });
});
await t("inputs are not mutated; bad ids return null", () => {
  const l0 = JSON.stringify(lineup), s0 = JSON.stringify(spares), b0 = { ...empty, first: "a" };
  substitutePlayer({ lineup, spares, bases: b0, outId: "a", inId: "s1" });
  assert.equal(JSON.stringify(lineup), l0); assert.equal(JSON.stringify(spares), s0); assert.deepEqual(b0, { ...empty, first: "a" });
  assert.equal(substitutePlayer({ lineup, spares, bases: empty, outId: "zz", inId: "s1" }), null);
  assert.equal(substitutePlayer({ lineup, spares, bases: empty, outId: "a", inId: "a" }), null, "can't sub in someone already in the lineup");
  assert.equal(substitutePlayer({ lineup, spares: [], bases: empty, outId: "a", inId: "s1" }), null);
});
await t("a player with no jersey number still gets a clean log line", () => {
  const r = substitutePlayer({ lineup: [P("a", "Ann", "")], spares: [P("s", "Sam", "")], bases: empty, outId: "a", inId: "s" });
  assert.equal(r.text, "SUB: Ann OUT → Sam IN");
});
await t("roleTag: base wins, batting and on deck only when we are at bat, wraps around", () => {
  const bs = { ...empty, second: "c" };
  const tag = (id, atBat, batterIdx = 0) => roleTag({ player: lineup.find((p) => p.id === id), lineup, bases: bs, batterIdx, atBat });
  assert.equal(tag("c", true), "on 2nd"); assert.equal(tag("a", true), "batting"); assert.equal(tag("b", true), "on deck"); assert.equal(tag("d", true), "");
  assert.equal(tag("a", false), ""); assert.equal(tag("c", false), "on 2nd");
  assert.equal(tag("a", true, 7), "on deck", "idx 7 -> Di batting, Ann on deck"); assert.equal(tag("d", true, 7), "batting");
});

// ---- component (real React in jsdom; any React console.error fails the run)
const dom = new JSDOM("<!doctype html><div id=root></div>", { pretendToBeVisual: true });
globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = (await import("react")).default; const { createRoot } = await import("react-dom/client"); const { act } = React;
const { jsx, jsxs } = await import("react/jsx-runtime");
const errs = []; console.error = (...a) => errs.push(a.join(" "));
const J = (tt, p, ...c) => { let { key: k, ...r } = p || {}; return (c.length > 1 ? jsxs : jsx)(tt, c.length ? { ...r, children: c.length < 2 ? c[0] : c } : r, k); };
const C = { chalk: "#fff", chalkDim: "#999", gold: "#d4af37", line: "#222", surfaceAlt: "#222", surface: "#111" };
const root = createRoot(document.getElementById("root"));
const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
const click = async (el) => { assert.ok(el, "element exists"); await act(async () => { el.dispatchEvent(new window.MouseEvent("click", { bubbles: true })); await new Promise((r) => setTimeout(r, 5)); }); };
const Panel = makeSubPanel(() => ({ useState: React.useState, C, J }));
const render = (props) => act(async () => root.render(J(Panel, { lineup, spares, bases: { ...empty, second: "c" }, batterIdx: 0, atBat: true, disabled: false, onSub: () => {}, ...props })));

await t("component: button -> pick who is out (tags shown) -> pick bench player -> onSub(outId,inId) and closes", async () => {
  const calls = []; await render({ onSub: (o, i) => calls.push([o, i]) });
  await click($("[data-testid=sub-open]"));
  const rows = $$("[data-testid=sub-out]"); assert.equal(rows.length, 4);
  assert.match(rows[0].textContent, /Ann.*batting/); assert.match(rows[1].textContent, /Bo.*on deck/); assert.match(rows[2].textContent, /Cy.*on 2nd/);
  await click(rows[2]);
  assert.match($("[data-testid=sub-panel]").textContent, /Who comes in for #3 Cy\?/);
  const ins = $$("[data-testid=sub-in]"); assert.equal(ins.length, 2); await click(ins[1]);
  assert.deepEqual(calls, [["c", "s2"]]); assert.ok($("[data-testid=sub-open]"), "panel closed again");
});
await t("component: cancel and back work; empty bench says so; disabled button is disabled", async () => {
  const calls = []; await render({ onSub: (o, i) => calls.push([o, i]) });
  await click($("[data-testid=sub-open]")); await click($$("[data-testid=sub-out]")[0]);
  await click($$("button").find((b) => b.textContent === "Back")); assert.equal($$("[data-testid=sub-out]").length, 4);
  await click($("[data-testid=sub-cancel]")); assert.ok($("[data-testid=sub-open]")); assert.equal(calls.length, 0);
  await render({ spares: [] }); await click($("[data-testid=sub-open]")); await click($$("[data-testid=sub-out]")[1]);
  assert.match($("[data-testid=sub-none]").textContent, /No one is on the bench/);
  await click($("[data-testid=sub-cancel]")); await render({ disabled: true }); assert.ok($("[data-testid=sub-open]").disabled);
});
await t("courtesy runner: original stays in lineup and on base; map records who runs; text names the base", () => {
  const bs = { ...empty, second: "c" };
  const r = courtesyRunner({ lineup, spares, bases: bs, courtesy: {}, runnerId: "c", crId: "s1" });
  assert.deepEqual(r.courtesy, { c: { id: "s1", name: "Sam", number: 11 } }); assert.equal(r.base, "second");
  assert.equal(r.text, "COURTESY RUNNER: #11 Sam runs for #3 Cy (2nd)");
  assert.deepEqual(bs, { ...empty, second: "c" }, "bases not touched: the original keeps the base and the run");
});
await t("courtesy runner: refuses non-runner, unknown ids, non-bench, and a bench player already running for someone else; re-picking for the same runner is fine", () => {
  const bs = { first: "a", second: "c", third: null };
  const base = { lineup, spares, bases: bs, courtesy: {} };
  assert.equal(courtesyRunner({ ...base, runnerId: "b", crId: "s1" }), null, "b is not on a base");
  assert.equal(courtesyRunner({ ...base, runnerId: "zz", crId: "s1" }), null);
  assert.equal(courtesyRunner({ ...base, runnerId: "a", crId: "d" }), null, "d is in the lineup, not the bench");
  const first = courtesyRunner({ ...base, runnerId: "a", crId: "s1" });
  assert.equal(courtesyRunner({ ...base, courtesy: first.courtesy, runnerId: "c", crId: "s1" }), null, "s1 already runs for a");
  const swap = courtesyRunner({ ...base, courtesy: first.courtesy, runnerId: "a", crId: "s2" });
  assert.equal(swap.courtesy.a.id, "s2");
});
await t("pruneCourtesy drops runners who left the bases; same object back when nothing changes; runnerLabel shows the courtesy runner", () => {
  const cm = { a: { id: "s1", name: "Sam", number: 11 }, c: { id: "s2", name: "Tia", number: 12 } };
  assert.deepEqual(Object.keys(pruneCourtesy(cm, { first: "a", second: null, third: null })), ["a"]);
  assert.equal(pruneCourtesy(cm, { first: "a", second: "c", third: null }), cm);
  assert.deepEqual(pruneCourtesy(cm, empty), {}); assert.deepEqual(pruneCourtesy(undefined, empty), {});
  const find = (id) => lineup.find((p) => p.id === id);
  assert.equal(runnerLabel("a", cm, find), "Sam #11 (CR for Ann)"); assert.equal(runnerLabel("b", cm, find), "Bo #2"); assert.equal(runnerLabel("zz", {}, find), "?");
});
await t("component: with runners on base, a mode choice appears; courtesy flow lists only runners and calls onCourtesy; already-used bench players are hidden", async () => {
  const cr = [], sb = [];
  await render({ bases: { first: "a", second: "c", third: null }, courtesy: { a: { id: "s1", name: "Sam", number: 11 } }, onSub: (o, i) => sb.push([o, i]), onCourtesy: (o, i) => cr.push([o, i]) });
  assert.match($("[data-testid=sub-open]").textContent, /courtesy runner/);
  await click($("[data-testid=sub-open]")); assert.ok($("[data-testid=mode-sub]") && $("[data-testid=mode-cr]"));
  await click($("[data-testid=mode-cr]"));
  const rows = $$("[data-testid=sub-out]"); assert.equal(rows.length, 2, "only the two runners"); assert.match(rows[0].textContent, /Ann.*CR: Sam/);
  await click(rows[1]); const ins = $$("[data-testid=sub-in]"); assert.equal(ins.length, 1, "Sam already runs for Ann, so only Tia is offered"); assert.match(ins[0].textContent, /Tia/);
  await click(ins[0]); assert.deepEqual(cr, [["c", "s2"]]); assert.equal(sb.length, 0); assert.ok($("[data-testid=sub-open]"));
  await click($("[data-testid=sub-open]")); await click($("[data-testid=mode-sub]")); assert.equal($$("[data-testid=sub-out]").length, 4, "substitute mode still lists the whole lineup");
  await click($("[data-testid=sub-back]")); assert.ok($("[data-testid=mode-cr]"), "back returns to the choice");
  await click($("[data-testid=sub-cancel]"));
});
await t("component: no runners on base -> straight to the substitute list (no mode choice), even if onCourtesy is wired", async () => {
  await render({ bases: empty, onCourtesy: () => {} });
  assert.match($("[data-testid=sub-open]").textContent, /^Substitute player$/); await click($("[data-testid=sub-open]"));
  assert.equal($("[data-testid=mode-cr]"), null); assert.equal($$("[data-testid=sub-out]").length, 4); await click($("[data-testid=sub-cancel]"));
});
await t("xbsCredit: the courtesy runner earns the extra-base credit, otherwise the runner; the run is not part of this", () => {
  const cm = { b: { id: "s1", name: "Sam", number: 11 } };
  assert.equal(xbsCredit("b", cm), "s1"); assert.equal(xbsCredit("a", cm), "a"); assert.equal(xbsCredit("a", {}), "a"); assert.equal(xbsCredit("a", undefined), "a");
});
await t("ratingGameSet: window games plus later XBS games; older XBS games and other players' XBS stay out", () => {
  const e = (id, gameId, xbs = []) => ({ id, gameId, xbs });
  const all = [e("x", "g0", ["p"]), e("p", "g1"), e("q", "g2", ["p"]), e("p", "g3")];
  const win = [all[1], all[3]];
  assert.deepEqual([...ratingGameSet(all, "p", win)].sort(), ["g1", "g2", "g3"], "g2 (after the window start) counts; g0 (before it) does not");
  assert.deepEqual([...ratingGameSet(all, "p", [])].sort(), ["g0", "g2"], "no plate appearances: every game with an XBS for p");
  assert.deepEqual([...ratingGameSet(all, "z", [])], []);
});
await t("no React warnings", () => { assert.deepEqual(errs, []); });
console.log(`\n${passed} tests passed`);
