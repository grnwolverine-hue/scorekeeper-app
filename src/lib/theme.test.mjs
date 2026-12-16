import assert from "node:assert/strict";
import { THEME_DEFAULTS, STATUS_COLOURS, themeVarName, makeC, resolveTheme, setThemeColours, installTheme, getThemeHex, themeVarStyle } from "./theme.mjs";

let n = 0;
const t = (name, fn) => { fn(); n++; };

t("var names", () => {
  assert.equal(themeVarName("gold"), "--dhq-gold");
  assert.equal(themeVarName("gold33"), "--dhq-gold33");
  assert.equal(themeVarName("chalkDim88"), "--dhq-chalk-dim88");
  assert.equal(themeVarName("goldBB"), "--dhq-gold-bb");
  assert.equal(themeVarName("surfaceAlt"), "--dhq-surface-alt");
});

t("var names are unique", () => {
  const names = Object.keys(THEME_DEFAULTS).map(themeVarName);
  assert.equal(new Set(names).size, names.length);
});

t("C: theme keys are vars with today's colour as fallback, status stays hex", () => {
  const C = makeC();
  assert.equal(C.gold, "var(--dhq-gold, #D4AF37)");
  assert.equal(C.card, "var(--dhq-card, #15171B)");
  assert.equal(C.line, "var(--dhq-line, rgba(212,175,55,0.16))");
  assert.equal(C.foul, "#A32020");
  assert.equal(C.advance, "#3DAA5C");
  assert.equal(C.other, "#3B82F6");
  for (const k of Object.keys(THEME_DEFAULTS)) assert.ok(C[k].startsWith("var(--dhq-"), k);
});

t("defaults are the exact colours from before step 4", () => {
  assert.equal(THEME_DEFAULTS.bg, "#0A0A0A");
  assert.equal(THEME_DEFAULTS.gold55, "#D4AF3755");
  assert.equal(THEME_DEFAULTS.goldBB, "#D4AF37bb");
  assert.equal(THEME_DEFAULTS.chalkDim99, "#9C989199");
  assert.equal(THEME_DEFAULTS.border, "#2A2D34");
});

t("resolveTheme: no overrides = defaults", () => {
  assert.deepEqual(resolveTheme(), { ...THEME_DEFAULTS });
  assert.deepEqual(resolveTheme(null), { ...THEME_DEFAULTS });
});

t("resolveTheme: gold change rebuilds gold shades, unknown keys ignored", () => {
  const r = resolveTheme({ gold: "#1E40AF", nope: "#000000" });
  assert.equal(r.gold, "#1E40AF");
  assert.equal(r.gold33, "#1E40AF33");
  assert.equal(r.goldBB, "#1E40AFbb");
  assert.equal(r.chalkDim88, "#9C989188");
  assert.ok(!("nope" in r));
});

t("resolveTheme: explicit shade wins; non-hex gold leaves shades alone", () => {
  assert.equal(resolveTheme({ gold: "#1E40AF", gold33: "#00000033" }).gold33, "#00000033");
  assert.equal(resolveTheme({ gold: "red" }).gold33, "#D4AF3733");
});

t("setThemeColours writes every var onto the root and getThemeHex reflects it", () => {
  const set = {};
  const root = { style: { setProperty: (k, v) => { set[k] = v; } } };
  installTheme(root);
  assert.equal(Object.keys(set).length, Object.keys(THEME_DEFAULTS).length);
  assert.equal(set["--dhq-gold"], "#D4AF37");
  assert.equal(set["--dhq-chalk-dim99"], "#9C989199");
  assert.equal(getThemeHex().gold, "#D4AF37");
  setThemeColours({ gold: "#B91C1C" }, root);
  assert.equal(set["--dhq-gold"], "#B91C1C");
  assert.equal(set["--dhq-gold55"], "#B91C1C55");
  assert.equal(getThemeHex().gold, "#B91C1C");
  assert.equal(getThemeHex().foul, STATUS_COLOURS.foul);
  installTheme(root);
  assert.equal(getThemeHex().gold, "#D4AF37");
});

t("setThemeColours works with no document (node)", () => {
  assert.equal(setThemeColours().gold, "#D4AF37");
});

t("themeVarStyle: scoped colours, defaults to gold", () => {
  const g = themeVarStyle({});
  assert.equal(g["--dhq-gold"], THEME_DEFAULTS.gold);
  const r = themeVarStyle({ gold: "#F03A47", accent: "#F03A47" });
  assert.equal(r["--dhq-gold"], "#F03A47");
  assert.equal(r["--dhq-accent"], "#F03A47");
  assert.ok(r["--dhq-gold33"].startsWith("#F03A47"));
});

console.log(`${n} tests passed`);
