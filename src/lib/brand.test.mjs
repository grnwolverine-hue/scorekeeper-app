import assert from "node:assert/strict";
import { BRAND_MODES, BRAND_FEATURES, PAID_PLANS, canUseBrand, brandPlansForTeam, brandFeatureOpen, normalizePlan, isBrandHex, normalizeBrand } from "./brand.mjs";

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

console.log(`${n} tests passed`);
