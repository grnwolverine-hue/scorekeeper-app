// Second team colour on the live game screen (Jamie, Dec 20, ideas B + C): batting order title, numbers and
// top stripe; ON DECK / AT BAT labels on the field; two-tone name bars in the line score.
// No second colour = exactly today's look.
import assert from "node:assert/strict";
import { build } from "esbuild";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";

const here = path.dirname(new URL(import.meta.url).pathname);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dhq-trim-"));
const entry = path.join(tmp, "entry.jsx");
fs.writeFileSync(entry, `export { BattingOrderList, Linescore, BaseDiamond, Card, Eyebrow, SCREEN_CARD } from ${JSON.stringify(path.join(here, "..", "scrimmage-shared.jsx"))};
export { renderToStaticMarkup } from "react-dom/server";
export { createElement } from "react";`);
const out = path.join(tmp, "bundle.cjs");
await build({ entryPoints: [entry], bundle: true, format: "cjs", platform: "node", outfile: out, jsx: "automatic", logLevel: "error",
  nodePaths: [path.join(here, "..", "node_modules")], loader: { ".js": "jsx" } });
const M = createRequire(import.meta.url)(out);
const html = (C, props) => M.renderToStaticMarkup(M.createElement(C, props));

let n = 0;
const t = (name, fn) => { fn(); n++; console.log("ok -", name); };
const players = [{ id: "a", name: "Kim", number: 7, pos: "SS" }, { id: "b", name: "Lee", number: 12, pos: "CF" }];
const ROYAL = "#4F7BFF", GOLD = "#FFC72C";
const rgb = (h) => `rgb(${parseInt(h.slice(1, 3), 16)}, ${parseInt(h.slice(3, 5), 16)}, ${parseInt(h.slice(5, 7), 16)})`;
const has = (s, hex) => s.includes(hex) || s.includes(hex.toLowerCase()) || s.includes(rgb(hex));

t("batting order with a second colour: title and numbers use it; no stripe of its own (the Card draws it)", () => {
  const s = html(M.BattingOrderList, { title: "Batting order — Owls", players, currentIdx: 0, look: { colour: ROYAL, trim: GOLD } });
  assert.ok((s.match(new RegExp(GOLD, "gi")) || []).length >= 2, "title and the non-current number");
  assert.match(s, /linear-gradient\(90deg, var\(--dhq-stripe-main/, "card carries the theme stripe");
});
t("batting order without a second colour (or no look at all): today's grey numbers", () => {
  for (const look of [{ colour: ROYAL, trim: ROYAL }, undefined]) {
    const s = html(M.BattingOrderList, { title: "x", players, currentIdx: 0, look });
    assert.ok(has(s, "#8A909C"));
    assert.ok(!has(s, GOLD));
  }
});
t("Card: stripe from the theme, transparent by default; a card's own background replaces it", () => {
  const s = html(M.Card, { children: "x" });
  assert.match(s, /var\(--dhq-stripe-main, transparent\) 0 75%, var\(--dhq-stripe-trim, transparent\) 75% 100%\) top \/ 100% 4px no-repeat/);
  assert.doesNotMatch(html(M.Card, { children: "x", style: { background: "#000000" } }), /stripe/);
});
t("SCREEN_CARD (buttons, inputs, menu rows) has no stripe", () => {
  assert.doesNotMatch(JSON.stringify(M.SCREEN_CARD), /stripe/);
});
t("Eyebrow: second colour from the theme (trim), or the colour passed in", () => {
  assert.match(html(M.Eyebrow, { children: "Stats" }), /color:var\(--dhq-trim, #E3B93C\)/);
  assert.ok(has(html(M.Eyebrow, { children: "Stats", colour: GOLD }), GOLD));
});
t("line score name bars: two-tone with a second colour, solid without", () => {
  const base = { usRuns: [1], themRuns: [0], usHits: 1, themHits: 0, currentInning: 1, usLabel: "Us", themLabel: "Them", usName: "Owls", themName: "Pit" };
  const two = html(M.Linescore, { ...base, usColour: ROYAL, usTrim: GOLD, themColour: "#D4AF37", themTrim: "#D4AF37" });
  assert.equal((two.match(/linear-gradient\(to bottom/g) || []).length, 1, "only our team has a second colour");
  assert.ok(has(two, GOLD));
  const one = html(M.Linescore, { ...base, usColour: ROYAL, themColour: "#D4AF37" });
  assert.doesNotMatch(one, /linear-gradient\(to bottom/);
});
t("field board ON DECK / AT BAT labels follow the batting team's second colour", () => {
  const p = { bases: {}, batterLabel: "Kim #7", onDeckLabel: "Lee #12", getName: () => "", half: "top", inning: 1, outs: 0,
    awayName: "Owls", homeName: "Pit", awayScore: 0, homeScore: 0, awayLook: { colour: ROYAL, trim: GOLD }, homeLook: { colour: "#D4AF37", trim: "#D4AF37" } };
  const lbl = (s, word) => new RegExp(`color:(${GOLD}|${rgb(GOLD).replace(/[()]/g, "\\\\$&")})[^>]*>${word}<`, "i").test(s);
  const top = html(M.BaseDiamond, p);
  assert.ok(lbl(top, "ON DECK") && lbl(top, "AT BAT"), "away team batting: their second colour");
  const bottom = html(M.BaseDiamond, { ...p, half: "bottom" });
  assert.ok(!lbl(bottom, "ON DECK") && /#C9CED6[^>]*>ON DECK</i.test(bottom), "home team has none: today's grey");
});
fs.rmSync(tmp, { recursive: true, force: true });
console.log(`${n} tests passed`);
