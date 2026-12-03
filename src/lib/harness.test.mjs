// Behaviour tests for the animated spray chart card, rendered with real React in jsdom.
import { JSDOM } from "jsdom";
import assert from "node:assert/strict";

const dom = new JSDOM("<!doctype html><div id=root></div>", { pretendToBeVisual: true, url: "http://localhost/" });
const w = dom.window;
globalThis.window = w; globalThis.document = w.document;
globalThis.requestAnimationFrame = w.requestAnimationFrame.bind(w);
globalThis.cancelAnimationFrame = w.cancelAnimationFrame.bind(w);

globalThis.HTMLElement = w.HTMLElement;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const React = (await import("react")).default;
const { createRoot } = await import("react-dom/client");
const { act } = React;
const spw = await import("./spray-window.mjs");
const { makeSprayChartCard } = await import("./spray-playback.mjs");

const C = { gold: "#D4AF37", chalk: "#F5F1E6", chalkDim: "#9C9891", line: "rgba(212,175,55,.16)", surfaceAlt: "#212121" };
const RESULT_META = { hit: { label: "Hit", color: "#3DAA5C" }, hr: { label: "HR", color: "#D4AF37" }, out: { label: "Out", color: "#A32020" }, error: { label: "Error", color: "#3B82F6" } };
const { jsx, jsxs } = await import("react/jsx-runtime");
const errs = []; const origErr = console.error; console.error = (...a) => { errs.push(a.join(" ")); };
const J = (t, p, ...c) => { let { key: k, ...r } = p || {}; return (c.length > 1 ? jsxs : jsx)(t, c.length ? { ...r, children: c.length < 2 ? c[0] : c } : r, k); };
const Card = ({ children }) => J("div", { "data-card": 1 }, children);
const Eyebrow = ({ children }) => J("div", null, children);
const Icon = () => J("i");
const Field = () => J("rect", { "data-field": 1 });
const SprayChartCard = makeSprayChartCard(() => ({
  Card, Eyebrow, C, INK_ON_GOLD: "#141210", RESULT_META,
  OUTCOME_LABELS: { HR: { label: "Home run" }, "1B": { label: "Single" }, GO: { label: "Groundout" } },
  FieldBackground: Field, HOME_PLATE: { x: 100, y: 178 }, FRAME: { minX: -105, minY: -160, w: 410, h: 400 },
  clampToFrame: (p, f) => ({ x: Math.min(f.minX + f.w - 9, Math.max(f.minX + 9, p.x)), y: Math.min(f.minY + f.h - 9, Math.max(f.minY + 9, p.y)) }),
  ChevronUp: Icon, ChevronDown: Icon, useState: React.useState, useEffect: React.useEffect, useRef: React.useRef, useMemo: React.useMemo,
  J, Fragment: React.Fragment, spw,
}));

const pt = (date, opp, c, x, y, current = true, o = c === "out" ? "GO" : c === "hr" ? "HR" : "1B") => ({ x, y, c, o, date, opp, current });
// Deliberately out of order, like Firestore returns teamGames.
const POINTS = [
  pt("2026-06-10", "Hawks", "hr", 150, -40, true, "HR"),
  pt("2026-06-03", "Eagles", "out", 60, 100),
  pt("2026-06-03", "Eagles", "hit", 140, 90),
  pt("2025-07-01", "Owls", "hit", 90, 20, false),
];

const root = createRoot(document.getElementById("root"));
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const byText = (txt, sel = "button") => $$(sel).find((b) => b.textContent.trim().includes(txt));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const flush = async (ms = 0) => { await act(async () => { await sleep(ms); }); };
const click = async (el) => { assert.ok(el, "element to click exists"); await act(async () => { el.dispatchEvent(new w.MouseEvent("click", { bubbles: true })); }); };
const status = () => $("[data-testid=spray-status]").textContent;
const lines = () => $$("line[data-ball]");

let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log("ok -", name); };

async function mount(points = POINTS) {
  await act(async () => { root.render(J(SprayChartCard, { points })); });
  await click(byText("Spray chart"));
}

await t("empty points shows the original empty-state text", async () => {
  await mount([]);
  assert.match($("[data-card]").textContent, /No hit locations yet/);
  await act(async () => root.render(null));
});

await t("collapsed by default; opens to season window with static full chart", async () => {
  await act(async () => { root.render(J(SprayChartCard, { points: POINTS })); });
  assert.equal($("[data-testid=spray-svg]"), null);
  await click(byText("Spray chart"));
  assert.equal(lines().length, 3, "season = 3 current balls");
  assert.match(status(), /Tap Play/);
  assert.equal(byText("This season").getAttribute("aria-pressed"), "true");
});

await t("career shows all 4, last 5 games shows all 3 games", async () => {
  await click(byText("Career"));
  assert.equal(lines().length, 4);
  await click(byText("Last 5 games"));
  assert.equal(lines().length, 4);
});

await t("chip counts follow the selected window", async () => {
  await click(byText("This season"));
  const chip = (lbl) => byText(lbl).textContent;
  assert.match(chip("Hit"), /Hit1/); // 2026 only: 1 hit
  await click(byText("Career"));
  assert.match(chip("Hit"), /Hit2/);
  await click(byText("This season"));
});

await t("Play draws one ball at a time, oldest first, then finishes", async () => {
  await click(byText("Play"));
  await flush(60);
  assert.equal(lines().length, 1, "only the first ball has started");
  assert.match(status(), /^1 of 3 .*Groundout.*Jun 3 vs Eagles/, "oldest ball is first: the Jun 3 out");
  const first = lines()[0];
  assert.equal(first.getAttribute("x1"), "100"); // starts at home plate
  await flush(spw.STEP_MS + 80);
  assert.equal(lines().length, 2);
  assert.match(status(), /^2 of 3 .*Single.*Jun 3/);
  await flush(spw.STEP_MS + 80);
  assert.equal(lines().length, 3);
  assert.match(status(), /^3 of 3 .*Home run.*Jun 10 vs Hawks/);
  await flush(spw.GROW_MS + 150);
  assert.match(status(), /All 3 shown/);
  assert.equal(lines().length, 3, "finished chart keeps every line");
  assert.ok(byText("Replay"));
});

await t("line grows from home plate: tip is between home and end mid-draw", async () => {
  await click(byText("Replay"));
  await flush(spw.GROW_MS / 2);
  const l = lines()[0];
  const x2 = Number(l.getAttribute("x2"));
  assert.ok(x2 > 60 && x2 < 100, `tip x ${x2} should be between end (60) and home (100)`);
});

await t("Pause freezes progress, Resume continues", async () => {
  await click(byText("Pause"));
  const s1 = status();
  const c1 = lines().length;
  await flush(spw.STEP_MS * 2);
  assert.equal(status(), s1);
  assert.equal(lines().length, c1);
  assert.ok(byText("Resume"));
  await click(byText("Resume"));
  await flush(spw.STEP_MS + 100);
  assert.ok(lines().length > c1 || /All 3/.test(status()));
});

await t("Skip to end jumps to the finished chart", async () => {
  await click(byText("Replay")).catch(() => {});
  await click(byText("Restart")).catch(() => {});
  await flush(40);
  await click(byText("Skip to end"));
  assert.match(status(), /All 3 shown/);
  assert.equal(lines().length, 3);
});

await t("dots are tappable only when not animating", async () => {
  assert.ok($$("circle[data-hit]").length === 3);
  await click(byText("Replay"));
  await flush(40);
  assert.equal($$("circle[data-hit]").length, 0, "no tap targets mid-play");
  await click(byText("Skip to end"));
  await click($("circle[data-hit='0']"));
  assert.match(status(), /Groundout · Jun 3 vs Eagles/);
});

await t("toggling a result chip mid-play restarts from the first ball with the filtered set", async () => {
  await click(byText("Replay"));
  await flush(spw.STEP_MS * 2 + 60);
  assert.ok(lines().length >= 2);
  await click(byText("Out")); // hide outs → remaining: hit, hr
  await flush(60);
  assert.equal(lines().length, 1, "restarted");
  assert.match(status(), /^1 of 2 /);
  await click(byText("Skip to end"));
  assert.equal(lines().length, 2);
  await click(byText("Out")); // restore
});

await t("changing the window while finished restarts playback for the new window", async () => {
  await click(byText("Career"));
  await flush(60);
  assert.match(status(), /^1 of 4 /);
  assert.equal(lines().length, 1);
  await click(byText("Skip to end"));
});

await t("window with no balls says so and disables Play", async () => {
  await click(byText("Custom"));
  const [from, to] = $$("input[type=date]");
  const setVal = async (el, v) => {
    const setter = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set;
    await act(async () => { setter.call(el, v); el.dispatchEvent(new w.Event("input", { bubbles: true })); });
  };
  await setVal($$("input[type=date]")[0], "2030-01-01");
  await setVal($$("input[type=date]")[1], "2030-12-31");
  await flush(30);
  assert.equal(lines().length, 0);
  assert.match(status(), /No hit locations in this window/);
});

await t("custom range includes exactly the chosen dates and replays them", async () => {
  const setter = Object.getOwnPropertyDescriptor(w.HTMLInputElement.prototype, "value").set;
  const set = async (i, v) => { const el = $$("input[type=date]")[i]; await act(async () => { setter.call(el, v); el.dispatchEvent(new w.Event("input", { bubbles: true })); }); };
  await set(0, "2026-06-03"); await set(1, "2026-06-03");
  await flush(30);
  assert.equal($$("button").find((b) => /Play|Replay|Pause/.test(b.textContent)).disabled, false);
  await click(byText("Play").catch ? byText("Play") || byText("Restart") || byText("Pause") : byText("Play"));
  await flush(40);
  await click(byText("Skip to end"));
  assert.match(status(), /All 2 shown/);
});

await t("all result chips off: nothing to show, Play disabled", async () => {
  await click(byText("Career"));
  await click(byText("Skip to end")).catch(() => {});
  for (const k of ["Hit", "HR", "Out", "Error"]) {
    const b = byText(k);
    if (b.getAttribute("aria-pressed") === "true") await click(b);
  }
  await flush(30);
  assert.match(status(), /Nothing to show/);
  assert.equal(byText("Play").disabled, true);
  for (const k of ["Hit", "HR", "Out", "Error"]) {
    const b = byText(k);
    if (b.getAttribute("aria-pressed") === "false") await click(b);
  }
});

await t("collapsing the card stops playback; reopening is idle", async () => {
  await click(byText("This season"));
  await click(byText("Play"));
  await flush(40);
  await click(byText("Spray chart"));
  assert.equal($("[data-testid=spray-svg]"), null);
  await click(byText("Spray chart"));
  assert.match(status(), /Tap Play/);
});

await t("reduced-motion: Play jumps straight to the finished chart", async () => {
  w.matchMedia = () => ({ matches: true });
  await click(byText("Play"));
  assert.match(status(), /All 3 shown/);
  assert.equal(lines().length, 3);
  delete w.matchMedia;
});

await t("a ball placed past the frame is pulled to the edge, not lost", async () => {
  await act(async () => { root.render(J(SprayChartCard, { points: [pt("2026-06-01", "A", "hr", 9999, -9999, true, "HR")] })); });
  if (!$("[data-testid=spray-svg]")) await click(byText("Spray chart"));
  const l = lines()[0];
  assert.ok(l, "line drawn");
  assert.ok(Number(l.getAttribute("x2")) <= 296 && Number(l.getAttribute("y2")) >= -151);
});

await t("unmount mid-play leaves no running frame loop", async () => {
  await act(async () => { root.render(J(SprayChartCard, { points: POINTS })); });
  if (!$("[data-testid=spray-svg]")) await click(byText("Spray chart"));
  const b = byText("Play") || byText("Replay") || byText("Restart");
  if (b) await click(b); // otherwise it is already playing
  await flush(30);
  assert.ok(byText("Pause"), "is playing before unmount");
  await act(async () => root.unmount());
  await sleep(120); // would throw/warn on setState after unmount if the loop leaked
});

assert.deepEqual(errs, [], "no React warnings/errors: " + errs.join("\n").slice(0, 600));
console.log(`\n${n} behaviour tests passed (no React warnings)`);
process.exit(0);
