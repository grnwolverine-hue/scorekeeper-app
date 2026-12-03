import assert from "node:assert/strict";
import {
  applyWindow, sortChrono, frameAt, totalDuration, STEP_MS, GROW_MS,
  isoMinusDays, todayIso, countByResult, filterResults, lerpPoint, shortDate,
} from "./spray-window.mjs";

let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok -", name); };

const P = (date, opp, c = "hit", extra = {}) => ({ x: 100, y: 50, c, o: "1B", date, opp, current: true, ...extra });

t("sortChrono is oldest first and stable within a date", () => {
  const pts = [P("2026-06-10", "B", "hit", { n: 1 }), P("2026-06-03", "A", "out", { n: 2 }),
    P("2026-06-10", "B", "hr", { n: 3 }), P("2026-06-03", "A", "hit", { n: 4 })];
  assert.deepEqual(sortChrono(pts).map((p) => p.n), [2, 4, 1, 3]);
});

t("sortChrono puts unknown dates first and does not mutate input", () => {
  const pts = [P("2026-06-10", "B", "hit", { n: 1 }), P("", "A", "hit", { n: 2 }), P(undefined, "A", "hit", { n: 3 })];
  const copy = pts.slice();
  assert.deepEqual(sortChrono(pts).map((p) => p.n), [2, 3, 1]);
  assert.deepEqual(pts, copy);
});

t("career returns everything, season only current", () => {
  const pts = [P("2025-07-01", "A", "hit", { current: false }), P("2026-06-01", "B")];
  assert.equal(applyWindow(pts, { id: "career" }).length, 2);
  assert.equal(applyWindow(pts, { id: "season" }).length, 1);
});

t("last5 keeps the 5 most recent games (all their balls), across seasons", () => {
  const pts = [];
  for (let g = 1; g <= 7; g++) for (let b = 0; b < 3; b++)
    pts.push(P(`2026-06-${String(g).padStart(2, "0")}`, "T" + g, "hit", { current: g > 2 }));
  const out = applyWindow(pts, { id: "last5" });
  assert.equal(out.length, 15);
  assert.equal(out[0].date, "2026-06-03");
  assert.equal(out[out.length - 1].date, "2026-06-07");
});

t("last5 with fewer than 5 games returns all of them", () => {
  assert.equal(applyWindow([P("2026-06-01", "A"), P("2026-06-02", "B")], { id: "last5" }).length, 2);
});

t("last5 ignores balls with no date", () => {
  assert.equal(applyWindow([P("", "A"), P("2026-06-02", "B")], { id: "last5" }).length, 1);
});

t("last30 is inclusive of day 30 back and excludes older/future/undated", () => {
  const today = "2026-07-31";
  const pts = [P("2026-07-01", "A"), P("2026-06-30", "B"), P("2026-08-01", "C"), P("", "D")];
  const out = applyWindow(pts, { id: "last30" }, today);
  assert.deepEqual(out.map((p) => p.opp), ["A"]);
  assert.equal(isoMinusDays(today, 30), "2026-07-01");
});

t("isoMinusDays crosses month and year boundaries", () => {
  assert.equal(isoMinusDays("2026-01-05", 10), "2025-12-26");
  assert.equal(isoMinusDays("2026-03-01", 1), "2026-02-28");
  assert.equal(isoMinusDays("2024-03-01", 1), "2024-02-29");
});

t("custom window is inclusive on both ends; open-ended when blank", () => {
  const pts = [P("2026-06-01", "A"), P("2026-06-15", "B"), P("2026-06-30", "C"), P("2026-07-02", "D")];
  assert.deepEqual(applyWindow(pts, { id: "custom", from: "2026-06-15", to: "2026-06-30" }).map((p) => p.opp), ["B", "C"]);
  assert.deepEqual(applyWindow(pts, { id: "custom", from: "2026-06-30", to: "" }).map((p) => p.opp), ["C", "D"]);
  assert.deepEqual(applyWindow(pts, { id: "custom", from: "", to: "2026-06-01" }).map((p) => p.opp), ["A"]);
  assert.equal(applyWindow(pts, { id: "custom", from: "2026-08-01", to: "2026-09-01" }).length, 0);
});

t("custom with from after to returns nothing (no crash)", () => {
  assert.equal(applyWindow([P("2026-06-15", "B")], { id: "custom", from: "2026-07-01", to: "2026-06-01" }).length, 0);
});

t("unknown window id and empty/undefined inputs are safe", () => {
  assert.equal(applyWindow(undefined, { id: "career" }).length, 0);
  assert.equal(applyWindow([P("2026-06-01", "A")], undefined).length, 1);
  assert.equal(applyWindow([P("2026-06-01", "A")], { id: "weird" }).length, 1);
});

t("counts and result filter", () => {
  const pts = [P("2026-06-01", "A", "hit"), P("2026-06-01", "A", "hr"), P("2026-06-01", "A", "out"), P("2026-06-01", "A", "hit")];
  assert.deepEqual(countByResult(pts), { hit: 2, hr: 1, out: 1, error: 0 });
  assert.equal(filterResults(pts, { hit: true, hr: false, out: true, error: true }).length, 3);
});

t("frameAt: empty, first instant, mid-line, last ball, done", () => {
  assert.deepEqual(frameAt(0, 0), { shown: 0, progress: 1, done: true });
  assert.deepEqual(frameAt(3, 0), { shown: 1, progress: 0, done: false });
  const mid = frameAt(3, GROW_MS / 2);
  assert.equal(mid.shown, 1); assert.equal(mid.progress, 0.5); assert.equal(mid.done, false);
  const second = frameAt(3, STEP_MS + 100);
  assert.equal(second.shown, 2); assert.equal(second.progress, 100 / GROW_MS);
  const lastFull = frameAt(3, 2 * STEP_MS + GROW_MS);
  assert.deepEqual(lastFull, { shown: 3, progress: 1, done: true });
  assert.equal(totalDuration(3), 2 * STEP_MS + GROW_MS);
});

t("frameAt: previous line is complete before next starts (grow < step)", () => {
  const f = frameAt(5, STEP_MS); // exactly when ball 2 begins
  assert.equal(f.shown, 2); assert.equal(f.progress, 0);
  assert.ok(GROW_MS <= STEP_MS);
});

t("frameAt: negative elapsed and huge elapsed clamp", () => {
  assert.equal(frameAt(4, -50).shown, 1);
  assert.equal(frameAt(4, 1e9).done, true);
});

t("frameAt: one ball finishes after GROW_MS", () => {
  assert.equal(frameAt(1, GROW_MS - 1).done, false);
  assert.equal(frameAt(1, GROW_MS).done, true);
});

t("lerpPoint and shortDate", () => {
  assert.deepEqual(lerpPoint({ x: 100, y: 178 }, { x: 200, y: 78 }, 0.5), { x: 150, y: 128 });
  assert.equal(shortDate("2026-06-03"), "Jun 3");
  assert.equal(shortDate("garbage"), "garbage");
  assert.equal(shortDate(undefined), "");
});

t("todayIso uses local calendar date", () => {
  assert.equal(todayIso(new Date(2026, 10, 24, 23, 59)), "2026-11-24");
  assert.equal(todayIso(new Date(2026, 0, 1, 0, 0)), "2026-01-01");
});

console.log(`\n${n} tests passed`);
