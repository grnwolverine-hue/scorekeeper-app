// Light mode (Dec 20): the light theme only uses known keys, its text reads on its surfaces, and team colours
// are made dark enough to read on cream.
import assert from "node:assert/strict";
import { THEME_DEFAULTS, LIGHT_THEME, LIGHT_PAGE_BG, resolveTheme } from "./theme.mjs";
import { brandThemeOverrides, modeColours, splitSwatch, changesInLight, contrast, UNIFORM_COLOURS, MIN_ACCENT_CONTRAST_LIGHT, LIGHT_PAGE_BG as BRAND_LIGHT_BG, PAGE_BG, MIN_ACCENT_CONTRAST } from "./brand.mjs";

let n = 0;
const t = (name, fn) => { fn(); n++; };
const hex = (v) => /^#[0-9A-Fa-f]{6}$/.test(v);

t("every light key is a theme key", () => {
  for (const k of Object.keys(LIGHT_THEME)) assert.ok(k in THEME_DEFAULTS, k);
});
t("brand.mjs and theme.mjs agree on the cream page colour", () => assert.equal(BRAND_LIGHT_BG, LIGHT_PAGE_BG));
t("light text reads on the page, cards and controls (4.5:1)", () => {
  const L = resolveTheme(LIGHT_THEME);
  for (const fg of ["chalk", "chalkDim", "text", "textSoft", "textMuted", "textFaint", "accent", "trim", "hitFg", "outFg", "otherFg"])
    for (const bg of ["bg", "card", "control", "surface"])
      assert.ok(contrast(L[fg], L[bg]) >= 4.5, `${fg} on ${bg}: ${contrast(L[fg], L[bg]).toFixed(2)}`);
  assert.ok(contrast(L.inkOnAccent, L.accent) >= 4.5, "ink on accent");
});
t("dark text keys keep today's colours", () => {
  assert.equal(THEME_DEFAULTS.text, "#F2F3F5");
  assert.equal(THEME_DEFAULTS.hitBg, "#14211A");
});
t("every team colour is readable on cream in light mode", () => {
  for (const c of UNIFORM_COLOURS) {
    const o = brandThemeOverrides({ primary: c.hex }, "light");
    assert.ok(hex(o.accent), c.name);
    assert.ok(contrast(o.accent, LIGHT_PAGE_BG) >= MIN_ACCENT_CONTRAST_LIGHT, `${c.name} ${o.accent}`);
  }
});
t("second colour is darkened for cream too; dark mode unchanged", () => {
  const o = brandThemeOverrides({ primary: "#4F7BFF", secondary: "#FFE94A" }, "light");
  assert.ok(contrast(o.trim, LIGHT_PAGE_BG) >= MIN_ACCENT_CONTRAST_LIGHT, o.trim);
  const d = brandThemeOverrides({ primary: "#4F7BFF", secondary: "#FFE94A" });
  assert.equal(d.accent, "#4F7BFF");
  assert.ok(contrast(d.trim, PAGE_BG) >= MIN_ACCENT_CONTRAST);
  assert.deepEqual(brandThemeOverrides({ primary: "#4F7BFF" }), brandThemeOverrides({ primary: "#4F7BFF" }, "dark"));
});
t("swatch halves are the colours each mode really uses", () => {
  for (const c of UNIFORM_COLOURS) {
    const m = modeColours(c.hex);
    assert.equal(m.dark, brandThemeOverrides({ primary: c.hex }).accent, c.name);
    assert.equal(m.light, brandThemeOverrides({ primary: c.hex }, "light").accent, c.name);
    assert.equal(splitSwatch(c.hex), changesInLight(c.hex) ? `linear-gradient(135deg, ${m.dark} 0 50%, ${m.light} 50% 100%)` : m.dark);
  }
});
t("only the colours that visibly change are split (Jamie, Dec 20)", () => {
  const split = UNIFORM_COLOURS.filter((c) => changesInLight(c.hex)).map((c) => c.name);
  assert.deepEqual(split, ["Orange", "Gold", "Yellow", "Lime", "Green", "Teal", "Sky", "Purple", "Pink"]);
});
console.log(`${n} tests passed`);
