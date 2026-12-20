import { JSDOM } from "jsdom";
import assert from "node:assert/strict";
import { matchRecords, pastRows, teamTotals, sprayForChart, scoreText, makeGameViews } from "./game-views.mjs";

let n = 0;
const t = async (name, fn) => { await fn(); n++; console.log("ok -", name); };

const E = (id, source, date, opp, extra = {}) => ({ id, source, date, opp, ...extra });
const R = (id, gameDate, opponentName, extra = {}) => ({ id, gameDate, opponentName, runsFor: 7, runsAgainst: 3, result: "W", isHome: true, teamName: "Sluggers", lineScore: { us: [0, 2, 5], them: [1, 2] }, lineup: [{ id: "p1", name: "Jordan", number: "22", pos: "SS" }], spares: [{ id: "p9", name: "Lee", number: "3", pos: "" }], playerStats: [{ id: "p1", name: "Jordan", number: "22", AB: 3, H: 2, "2B": 1, "3B": 0, HR: 0, RBI: 2, R: 1, BB: 1, K: 0 }], spray: [{ id: "p1", x: 10, y: 20, c: "hit", o: "1B" }, { id: "p9", x: 5, y: 6, c: "out", o: "GO" }], ...extra });

await t("exact links win over date+opponent; each entry used once", () => {
  const entries = [E("S9", "league", "2026-06-03", "Hawks"), E("M1", "mine", "2026-06-03", "Hawks")];
  const records = [R("r1", "2026-06-03", "Hawks", { scheduleGameId: "S9" }), R("r2", "2026-06-03", "Hawks", { myScheduleId: "M1" })];
  const m = matchRecords(entries, records);
  assert.equal(m.get("r1").id, "S9"); assert.equal(m.get("r2").id, "M1");
});

await t("fallback: same date + same opponent (case/space-insensitive); different date or opponent stays unmatched", () => {
  const entries = [E("M1", "mine", "2026-06-03", "Hawks"), E("M2", "mine", "2026-06-10", "Eagles")];
  const m = matchRecords(entries, [R("a", "2026-06-03", "  hawks "), R("b", "2026-06-11", "Eagles"), R("c", "2026-06-10", "Owls")]);
  assert.equal(m.get("a").id, "M1"); assert.equal(m.get("b"), null); assert.equal(m.get("c"), null);
});

await t("two records the same day vs the same team (doubleheader): one entry matches only one", () => {
  const entries = [E("M1", "mine", "2026-06-03", "Hawks")];
  const m = matchRecords(entries, [R("a", "2026-06-03", "Hawks"), R("b", "2026-06-03", "Hawks")]);
  assert.equal([...m.values()].filter(Boolean).length, 1);
});

await t("pastRows: entry with record, entry without, unmatched record, newest first", () => {
  const past = [E("M1", "mine", "2026-06-03", "Hawks"), E("S2", "league", "2026-05-20", "Owls", { isHome: false })];
  const records = [R("a", "2026-06-03", "Hawks"), R("z", "2026-06-10", "Bears")];
  const rows = pastRows(past, past, records, "2026-07-01");
  assert.deepEqual(rows.map((r) => r.kind + ":" + (r.record ? r.record.id : "-")), ["played:z", "entry:a", "entry:-"]);
});

await t("record matched to a past entry hidden by the filter stays hidden; one for today shows", () => {
  const all = [E("M1", "mine", "2026-06-03", "Hawks"), E("L1", "league", "2026-06-10", "Bears"), E("T1", "mine", "2026-07-01", "Cubs")];
  const past = [all[0]]; // filter = "mine": league entry L1 is hidden
  const records = [R("a", "2026-06-10", "Bears", { scheduleGameId: "L1" }), R("b", "2026-07-01", "Cubs")];
  const rows = pastRows(past, all, records, "2026-07-01");
  const ids = rows.map((r) => (r.record ? r.record.id : "entry"));
  assert.deepEqual(ids, ["b", "entry"]);
});

await t("empty inputs", () => {
  assert.deepEqual(pastRows([], [], [], "2026-07-01"), []);
  assert.deepEqual(pastRows(undefined, undefined, undefined, "2026-07-01"), []);
});

await t("teamTotals, scoreText, sprayForChart name mapping", () => {
  const r = R("a", "2026-06-03", "Hawks");
  assert.equal(teamTotals(r.playerStats).H, 2); assert.equal(teamTotals(undefined).AB, 0);
  assert.equal(scoreText(r), "W 7–3");
  const d = sprayForChart(r);
  assert.deepEqual(d[0], { x: 10, y: 20, category: "hit", outcome: "1B", playerId: "p1", playerName: "Jordan" });
  assert.equal(d[1].playerName, "Lee");
  assert.equal(sprayForChart({ spray: [{ id: "zz", x: 1, y: 2, c: "hr", o: "HR" }] })[0].playerName, "Player");
});

// ---- component tests with real React in jsdom ----
const dom = new JSDOM("<!doctype html><div id=root></div>", { pretendToBeVisual: true, url: "http://localhost/" });
const w = dom.window; globalThis.window = w; globalThis.document = w.document; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = (await import("react")).default; const { createRoot } = await import("react-dom/client"); const { act } = React;
const { jsx, jsxs } = await import("react/jsx-runtime");
const errs = []; console.error = (...a) => errs.push(a.join(" "));
const J = (tt, p, ...c) => { let { key: k, ...r } = p || {}; return (c.length > 1 ? jsxs : jsx)(tt, c.length ? { ...r, children: c.length < 2 ? c[0] : c } : r, k); };
const C = { bg: "#0A0A0A", gold: "#D4AF37", chalk: "#F5F1E6", chalkDim: "#9C9891", line: "#222", surfaceAlt: "#212121", advance: "#3DAA5C", foul: "#A32020" };
const Card = ({ children }) => J("div", null, children);
const Eyebrow = ({ children }) => J("div", null, children);
const TitleBar = ({ title, onBack }) => J("div", null, J("span", null, title), J("button", { onClick: onBack, "data-testid": "title-back" }, "Done"));
const SprayChart = ({ data }) => J("div", { "data-testid": "spray" }, `spray:${data.length}:${data.map((d) => d.playerName).join(",")}`);
const { PastCard, Viewer } = makeGameViews(() => ({ Card, Eyebrow, C, TitleBar, SprayChart, J }));

const root = createRoot(document.getElementById("root"));
const $ = (s) => document.querySelector(s); const $$ = (s) => [...document.querySelectorAll(s)];
const click = async (el) => { assert.ok(el, "element exists"); await act(async () => { el.dispatchEvent(new w.MouseEvent("click", { bubbles: true })); }); };

await t("PastCard: record rows are buttons with score; plain entries stay text; opens the right game", async () => {
  const past = [E("M1", "mine", "2026-06-03", "Hawks"), E("S2", "league", "2026-05-20", "Owls", { isHome: false })];
  let opened = null;
  await act(async () => root.render(J(PastCard, { past, entries: past, records: [R("a", "2026-06-03", "Hawks")], today: "2026-07-01", onOpen: (r) => { opened = r; } })));
  const btns = $$("[data-testid=past-game]");
  assert.equal(btns.length, 1); assert.match(btns[0].textContent, /vs Hawks.*2026-06-03.*W 7–3/);
  assert.match(document.body.textContent, /@ Owls — 2026-05-20/); assert.match(document.body.textContent, /league/);
  await click(btns[0]); assert.equal(opened.id, "a");
});

await t("PastCard renders nothing with no rows", async () => {
  await act(async () => root.render(J(PastCard, { past: [], entries: [], records: [], today: "2026-07-01", onOpen() {} })));
  assert.equal(document.getElementById("root").textContent, "");
});

await t("Viewer shows score, line score, lineup, bench, stats with AVG and team total, spray with names", async () => {
  let closed = 0;
  await act(async () => root.render(J(Viewer, { game: R("a", "2026-06-03", "Hawks", { gameTime: "18:30", location: { ballpark: "Nechako", field: "F2" } }), onClose: () => { closed++; } })));
  const txt = $("[data-testid=game-viewer]").textContent;
  assert.match($("[data-testid=game-score]").textContent, /Sluggers 7 – 3 Hawks/);
  assert.match(txt, /2026-06-03 · 18:30 · Nechako F2/);
  assert.match($("[data-testid=game-lineup]").textContent, /1Jordan #22SS/);
  assert.match(txt, /Bench: Lee/);
  const stats = $("[data-testid=game-stats]").textContent;
  assert.match(stats, /Jordan #22/); assert.match(stats, /\.667/); assert.match(stats, /Team/);
  assert.equal($("[data-testid=spray]").textContent, "spray:2:Jordan,Lee");
  // innings: min 7 columns, un-played innings blank
  assert.equal($$("thead")[0].querySelectorAll("th").length, 1 + 7 + 1);
  await click($("[data-testid=title-back]")); assert.equal(closed, 1);
});

await t("Viewer tolerates a sparse record (manual game: no lineup, stats, spray, line score)", async () => {
  const sparse = { id: "x", gameDate: "2026-06-03", opponentName: "Hawks", runsFor: 0, runsAgainst: 0, result: "T", isHome: false };
  await act(async () => root.render(J(Viewer, { game: sparse, onClose() {} })));
  const txt = $("[data-testid=game-viewer]").textContent;
  assert.match(txt, /No lineup saved/); assert.match(txt, /No at-bats recorded/); assert.match(txt, /@ Hawks/);
});

await t("Viewer shows SF, OBP and SLG; SF rebuilt from the ledger for an older record", async () => {
  // Older record: no SF on the line. Ledger: 1B, HR, SF, GO for p1 (AB 3, H 2, HR 1, BB 0).
  const P = { id: "p1", name: "Kim", number: "7", AB: 3, H: 2, "2B": 0, "3B": 0, HR: 1, RBI: 3, R: 1, BB: 0, K: 0 };
  const led = ["1B", "HR", "SF", "GO"].map((o) => ({ id: "p1", outcome: o, rbi: 0, adr: 0, xbs: [] }));
  await act(async () => root.render(J(Viewer, { game: R("g", "2026-06-03", "Hawks", { playerStats: [P], paLedger: led, lineup: [], spray: [] }), onClose() {} })));
  const head = [...$("[data-testid=game-stats] thead tr").querySelectorAll("th")].map((th) => th.textContent);
  assert.deepEqual(head.slice(-5), ["SF", "K", "AVG", "OBP", "SLG"]);
  const row = [...$("[data-testid=game-stats] tbody tr").querySelectorAll("td")].map((td) => td.textContent);
  // Kim: SF 1, AVG 2/3, OBP 2/4 = .500, SLG 5/3 = 1.667
  assert.deepEqual(row.slice(-5), ["1", "0", ".667", ".500", "1.667"]);
  const team = [...$$("[data-testid=game-stats] tbody tr")].pop().textContent;
  assert.match(team, /^Team/); assert.match(team, /\.500/);
});

await t("no React warnings or errors", () => { assert.deepEqual(errs, [], errs.join("\n").slice(0, 500)); });

console.log(`\n${n} tests passed`);
process.exit(0);
