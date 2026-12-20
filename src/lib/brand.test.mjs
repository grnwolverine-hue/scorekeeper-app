import assert from "node:assert/strict";
import { sideLook, DHQ_GOLD, brandClearSecondary, UNIFORM_COLOURS, cleanHexInput, brandWithColour, brandResetPrimary, brandThemeOverrides, pickBrandLayer, readableAccent, inkFor, contrast, mixHex, ACCENT_INKS, PAGE_BG, MIN_ACCENT_CONTRAST, BRAND_MODES, BRAND_FEATURES, PAID_PLANS, canUseBrand, brandPlansForTeam, brandFeatureOpen, normalizePlan, isBrandHex, normalizeBrand } from "./brand.mjs";

let n = 0;
const t = (name, fn) => { fn(); n++; };

const COACH = ["coach_monthly", "coach_yearly", "coach_tourny_pass", "coach_founders_quarterly", "coach_fall_flat"];
const LT = ["league_full_core", "league_full_pro", "tournament_core", "tournament_pro"];

t("modes", () => assert.deepEqual([...BRAND_MODES], ["dark", "light", "sun"]));

t("everyone features need no plan", () => {
  for (const f of ["modes", "teamColours", "celebrationEffects"]) {
    assert.equal(canUseBrand(f, []), true, f);
    assert.equal(canUseBrand(f, undefined), true, f);
  }
});

t("teamLogo: coach plans and league/tournament core+pro", () => {
  for (const p of [...COACH, ...LT]) assert.equal(canUseBrand("teamLogo", [p]), true, p);
  assert.equal(canUseBrand("teamLogo", []), false);
  assert.equal(canUseBrand("teamLogo", ["player_core_annual"]), false);
  assert.equal(canUseBrand("teamLogo", ["coach_something_new"]), false); // not a known paid plan
});

t("leagueBranding and sponsorLogos: league/tournament core+pro only", () => {
  for (const f of ["leagueBranding", "sponsorLogos"]) {
    for (const p of LT) assert.equal(canUseBrand(f, [p]), true, `${f} ${p}`);
    for (const p of [...COACH, "player_core_annual"]) assert.equal(canUseBrand(f, [p]), false, `${f} ${p}`);
  }
});

t("bracketThemes: tournament_pro only", () => {
  assert.equal(canUseBrand("bracketThemes", ["tournament_pro"]), true);
  assert.equal(canUseBrand("bracketThemes", ["tournament_core", "league_full_pro", "coach_yearly"]), false);
});

t("scoreGraphics and scoreboardSkins: any paid plan", () => {
  for (const f of ["scoreGraphics", "scoreboardSkins"]) {
    for (const p of PAID_PLANS) assert.equal(canUseBrand(f, [p]), true, `${f} ${p}`);
    assert.equal(canUseBrand(f, []), false);
    assert.equal(canUseBrand(f, ["free"]), false);
  }
});

t("playerCardFrames: player_core_annual only", () => {
  assert.equal(canUseBrand("playerCardFrames", ["player_core_annual"]), true);
  assert.equal(canUseBrand("playerCardFrames", ["coach_yearly", "tournament_pro"]), false);
});

t("aliases: checkout keys map to table keys", () => {
  assert.equal(normalizePlan("tournament_team"), "tournament_core");
  assert.equal(normalizePlan("tournament_pro_team"), "tournament_pro");
  assert.equal(normalizePlan(" League_Fall_Pro "), "league_full_pro");
  assert.equal(canUseBrand("bracketThemes", ["tournament_pro_team"]), true);
  assert.equal(canUseBrand("teamLogo", ["tournament_team"]), true);
  assert.equal(canUseBrand("playerCardFrames", ["player_core_fall"]), true);
});

t("single key, mixed lists, unknown feature", () => {
  assert.equal(canUseBrand("teamLogo", "coach_monthly"), true);
  assert.equal(canUseBrand("teamLogo", [null, "", "player_core_annual", "league_full_core"]), true);
  assert.equal(canUseBrand("rainbowMode", ["tournament_pro"]), false);
  assert.equal(canUseBrand("toString", ["tournament_pro"]), false);
});

t("every feature in the table is covered", () => {
  assert.deepEqual(Object.keys(BRAND_FEATURES).sort(), ["bracketThemes", "celebrationEffects", "leagueBranding", "modes", "playerCardFrames", "scoreGraphics", "scoreboardSkins", "sponsorLogos", "teamColours", "teamLogo"]);
});

t("isBrandHex: exactly 7-character hex", () => {
  for (const ok of ["#000000", "#D4AF37", "#abcdef"]) assert.equal(isBrandHex(ok), true, ok);
  for (const bad of ["#FFF", "D4AF37", "#D4AF3", "#D4AF377", "#GGGGGG", "", null, 123, "#D4AF37 "]) assert.equal(isBrandHex(bad), false, String(bad));
});

t("normalizeBrand", () => {
  assert.equal(normalizeBrand(null), null);
  assert.equal(normalizeBrand("gold"), null);
  assert.equal(normalizeBrand({}), null);
  assert.deepEqual(normalizeBrand({ primary: "#1e40af", secondary: "#ffffff", mode: "sun" }), { primary: "#1E40AF", secondary: "#FFFFFF", mode: "sun" });
  assert.deepEqual(normalizeBrand({ primary: "#1e40af", secondary: "blue", mode: "neon" }), { primary: "#1E40AF" });
  assert.equal(normalizeBrand({ primary: "#12", mode: "x" }), null);
});

t("brandPlansForTeam", () => {
  const D = "2026-12-15";
  assert.deepEqual(brandPlansForTeam({}, D), []);
  assert.deepEqual(brandPlansForTeam(undefined, D), []);
  assert.deepEqual(brandPlansForTeam({ subscriptionStatus: "inactive" }, D), []);
  assert.deepEqual(brandPlansForTeam({ subscriptionStatus: "active" }, D), ["coach_active"]);
  assert.deepEqual(brandPlansForTeam({ subscriptionStatus: "promo", promoExpiresAt: "2026-12-15" }, D), ["coach_active"]);
  assert.deepEqual(brandPlansForTeam({ subscriptionStatus: "promo", promoExpiresAt: "2026-12-14" }, D), []);
  assert.deepEqual(brandPlansForTeam({ subscriptionStatus: "promo" }, D), []);
  assert.deepEqual(brandPlansForTeam({ leagueLicensed: true }, D), ["league_full_core"]);
  assert.deepEqual(brandPlansForTeam({ leagueLicensed: "yes" }, D), []);
  assert.deepEqual(brandPlansForTeam({ subscriptionStatus: "active", leagueLicensed: true }, D), ["coach_active", "league_full_core"]);
});

t("team logo access from team data", () => {
  const D = "2026-12-15";
  assert.equal(canUseBrand("teamLogo", brandPlansForTeam({ subscriptionStatus: "active" }, D)), true);
  assert.equal(canUseBrand("teamLogo", brandPlansForTeam({ leagueLicensed: true }, D)), true);
  assert.equal(canUseBrand("teamLogo", brandPlansForTeam({ subscriptionStatus: "inactive" }, D)), false);
  // a coach subscription alone doesn't unlock league-only features
  assert.equal(canUseBrand("leagueBranding", brandPlansForTeam({ subscriptionStatus: "active" }, D)), false);
});

t("brandFeatureOpen: everything open while enforcement is off", () => {
  assert.equal(brandFeatureOpen("teamLogo", [], false), true);
  assert.equal(brandFeatureOpen("teamLogo", [], undefined), true);
  assert.equal(brandFeatureOpen("teamLogo", [], true), false);
  assert.equal(brandFeatureOpen("teamLogo", ["coach_active"], true), true);
  assert.equal(brandFeatureOpen("teamColours", [], true), true);
});

t("no brand = no overrides (today's gold on black)", () => {
  assert.deepEqual(brandThemeOverrides(null), {});
  assert.deepEqual(brandThemeOverrides({ mode: "sun" }), {});
  assert.deepEqual(brandThemeOverrides({ primary: "blue" }), {});
});

t("primary drives the whole accent family", () => {
  const o = brandThemeOverrides({ primary: "#facc15", secondary: "#000000" });
  assert.equal(o.gold, "#FACC15");
  assert.equal(o.accent, "#FACC15");
  assert.equal(o.line, "rgba(250,204,21,0.16)");
  assert.equal(o.inkOnAccent, ACCENT_INKS.dark);
  for (const k of ["goldDim", "goldCard", "goldEdge"]) assert.match(o[k], /^#[0-9A-F]{6}$/);
  assert.ok(!("bg" in o) && !("card" in o) && !("chalk" in o), "only the accent family changes");
});

t("second colour (Dec 20): trim + card stripe; none = no stripe, trim follows the accent", () => {
  const both = brandThemeOverrides({ primary: "#4F7BFF", secondary: "#FFC72C" });
  assert.equal(both.trim, "#FFC72C"); assert.equal(both.stripeMain, "#4F7BFF"); assert.equal(both.stripeTrim, "#FFC72C");
  const main = brandThemeOverrides({ primary: "#4F7BFF" });
  assert.equal(main.trim, "#4F7BFF"); assert.ok(!("stripeMain" in main) && !("stripeTrim" in main));
  const same = brandThemeOverrides({ primary: "#4F7BFF", secondary: "#4f7bff" });
  assert.equal(same.trim, "#4F7BFF"); assert.ok(!("stripeTrim" in same), "same colour twice: no stripe");
  const goldMain = brandThemeOverrides({ secondary: "#38BDF8" }); // Reset to gold, second colour kept
  assert.deepEqual(goldMain, { trim: "#38BDF8", stripeMain: "#E3B93C", stripeTrim: "#38BDF8" });
  assert.ok(contrast(brandThemeOverrides({ primary: "#4F7BFF", secondary: "#000000" }).trim, "#0A0A0A") >= 3, "dark second colour lifted");
});

t("ink switches for readability", () => {
  assert.equal(inkFor("#FFFFFF"), ACCENT_INKS.dark);
  assert.equal(inkFor("#D4AF37"), ACCENT_INKS.dark);
  assert.equal(inkFor("#1E3A8A"), ACCENT_INKS.light);
  assert.equal(inkFor("#B91C1C"), ACCENT_INKS.light);
  for (const c of ["#1E3A8A", "#7F1D1D", "#000000", "#15803D", "#F97316", "#FFFFFF", "#6B21A8", "#0EA5E9"]) {
    const o = brandThemeOverrides({ primary: c });
    assert.ok(contrast(o.accent, o.inkOnAccent) >= 4.4, c);
  }
});

t("dark team colours are lifted to stay visible on the black page", () => {
  for (const c of ["#000000", "#1E3A8A", "#7F1D1D", "#111827"]) {
    const a = readableAccent(c);
    assert.ok(contrast(a, PAGE_BG) >= MIN_ACCENT_CONTRAST, c);
    assert.notEqual(a, c);
  }
  assert.equal(readableAccent("#d4af37"), "#D4AF37"); // readable colours untouched
  assert.equal(readableAccent("#FACC15"), "#FACC15");
});

t("mixHex", () => {
  assert.equal(mixHex("#000000", "#FFFFFF", 0), "#000000");
  assert.equal(mixHex("#000000", "#FFFFFF", 1), "#FFFFFF");
  assert.equal(mixHex("#000000", "#FFFFFF", 0.5), "#808080");
});

t("gold brand reproduces today's look closely", () => {
  const o = brandThemeOverrides({ primary: "#D4AF37" });
  assert.equal(o.gold, "#D4AF37");
  assert.equal(o.inkOnAccent, "#141210");
});

t("pickBrandLayer: highest priority, then newest; empty = defaults", () => {
  assert.deepEqual(pickBrandLayer([]), {});
  const team = { priority: 1, seq: 1, overrides: { gold: "#111111" } };
  const league = { priority: 2, seq: 2, overrides: { gold: "#222222" } };
  const leagueNoBrand = { priority: 2, seq: 3, overrides: {} };
  assert.equal(pickBrandLayer([team]).gold, "#111111");
  assert.equal(pickBrandLayer([league, team]).gold, "#222222");
  assert.deepEqual(pickBrandLayer([team, leagueNoBrand]), {}); // league screen without a brand = today's colours
  assert.equal(pickBrandLayer([team, { priority: 1, seq: 9, overrides: { gold: "#333333" } }]).gold, "#333333");
});

t("uniform colours: 12, unique, valid hex", () => {
  assert.equal(UNIFORM_COLOURS.length, 12);
  assert.equal(new Set(UNIFORM_COLOURS.map((c) => c.hex)).size, 12);
  for (const c of UNIFORM_COLOURS) assert.ok(isBrandHex(c.hex), c.name);
});

t("every preset gives a readable accent with readable ink", () => {
  for (const c of UNIFORM_COLOURS) {
    const o = brandThemeOverrides({ primary: c.hex });
    assert.ok(contrast(o.accent, PAGE_BG) >= MIN_ACCENT_CONTRAST, c.name);
    assert.ok(contrast(o.accent, o.inkOnAccent) >= 4.4, c.name);
  }
});

t("presets are bright: none needs lifting, none is black/white/navy/grey", () => {
  for (const c of UNIFORM_COLOURS) assert.equal(readableAccent(c.hex), c.hex, c.name);
  const names = UNIFORM_COLOURS.map((c) => c.name);
  for (const gone of ["Black", "White", "Navy", "Grey"]) assert.ok(!names.includes(gone), gone);
});

t("brandClearSecondary", () => {
  assert.deepEqual(brandClearSecondary({ primary: "#F03A47", secondary: "#FFC72C", mode: "sun" }), { primary: "#F03A47", mode: "sun" });
  assert.equal(brandClearSecondary({ secondary: "#FFC72C" }), null);
  assert.equal(brandClearSecondary(null), null);
});

t("sideLook: gold without colours, main + trim with them", () => {
  assert.deepEqual(sideLook(null), { colour: DHQ_GOLD, trim: DHQ_GOLD });
  assert.deepEqual(sideLook({ primary: "#4F7BFF" }), { colour: "#4F7BFF", trim: "#4F7BFF" });
  assert.deepEqual(sideLook({ primary: "#4F7BFF", secondary: "#FFC72C" }), { colour: "#4F7BFF", trim: "#FFC72C" });
  assert.equal(sideLook({ secondary: "#F03A47" }).colour, DHQ_GOLD);
  assert.notEqual(sideLook({ primary: "#1F2A44" }).colour, "#1F2A44"); // an old dark colour is lifted
});

t("cleanHexInput", () => {
  assert.equal(cleanHexInput("1e3a8a"), "#1E3A8A");
  assert.equal(cleanHexInput(" #1e3a8a "), "#1E3A8A");
  assert.equal(cleanHexInput("#fc0"), "#FFCC00");
  for (const bad of ["", "#", "#1e3a8", "1e3a8a1", "#zzzzzz", null, undefined]) assert.equal(cleanHexInput(bad), null, String(bad));
});

t("brandWithColour keeps the rest", () => {
  assert.deepEqual(brandWithColour(null, "primary", "#1d4ed8"), { primary: "#1D4ED8" });
  assert.deepEqual(brandWithColour({ primary: "#1D4ED8", mode: "sun" }, "secondary", "ffffff"), { primary: "#1D4ED8", secondary: "#FFFFFF", mode: "sun" });
  assert.deepEqual(brandWithColour({ primary: "#1D4ED8" }, "primary", "nope"), { primary: "#1D4ED8" });
  assert.equal(brandWithColour(null, "tertiary", "#111111"), null);
});

t("brandResetPrimary", () => {
  assert.equal(brandResetPrimary({ primary: "#1D4ED8" }), null);
  assert.deepEqual(brandResetPrimary({ primary: "#1D4ED8", secondary: "#FFFFFF" }), { secondary: "#FFFFFF" });
  assert.equal(brandResetPrimary(null), null);
});

console.log(`${n} tests passed`);
