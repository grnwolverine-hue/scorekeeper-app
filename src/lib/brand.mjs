// DiamondHQ brand record and feature access (brand step 5).
//
// Optional field on teams/{teamId} and leagues/{leagueId}:
//   brand: { primary: "#RRGGBB", secondary: "#RRGGBB", mode: "dark" | "light" | "sun" }
// Logos stay in the existing logoDataUrl field. Every part of brand is optional; no brand = today's gold on black.

export const BRAND_MODES = Object.freeze(["dark", "light", "sun"]);
export const DEFAULT_BRAND_MODE = "dark";

// Plan keys as Stripe/checkout use them today. Some checkout keys go by another name in the
// feature table below; BRAND_PLAN_ALIASES maps them (ASSUMPTION, flagged to Jamie Dec 15):
//   tournament_team (Self-serve)     -> tournament_core
//   tournament_pro_team (Managed)    -> tournament_pro
//   league_fall_core / league_fall_pro (retired) -> league_full_core / league_full_pro
//   player_core_fall (older Basepath key)        -> player_core_annual
export const BRAND_PLAN_ALIASES = Object.freeze({
  tournament_team: "tournament_core",
  tournament_pro_team: "tournament_pro",
  league_fall_core: "league_full_core",
  league_fall_pro: "league_full_pro",
  player_core_fall: "player_core_annual",
});

// Every paid plan key in the code (after aliasing).
export const PAID_PLANS = Object.freeze([
  "coach_active", // derived by brandPlansForTeam: the team has an active or unexpired promo subscription
  "coach_monthly",
  "coach_yearly",
  "coach_tourny_pass",
  "coach_pro_monthly",
  "coach_pro_yearly",
  "coach_founders_quarterly",
  "coach_fall_flat",
  "league_full_core",
  "league_full_pro",
  "tournament_core",
  "tournament_pro",
  "player_core_annual",
]);

const EVERYONE = "everyone";
const ANY_PAID = "anyPaid";
const COACH = "coach_*";
// "League Core" / "Tourn Core" mean the Core plan and the Pro plan above it.
const LEAGUE_OR_TOURN = ["league_full_core", "league_full_pro", "tournament_core", "tournament_pro"];

// Who can use each brand feature. Only teamColours and teamLogo are used in this round.
export const BRAND_FEATURES = Object.freeze({
  modes: EVERYONE, // dark, light, sun
  teamColours: EVERYONE,
  teamLogo: [COACH, ...LEAGUE_OR_TOURN],
  leagueBranding: LEAGUE_OR_TOURN,
  sponsorLogos: LEAGUE_OR_TOURN,
  bracketThemes: ["tournament_pro"],
  scoreGraphics: ANY_PAID,
  playerCardFrames: ["player_core_annual"], // Basepath
  scoreboardSkins: ANY_PAID, // any paid plan for now
  celebrationEffects: EVERYONE,
});

export const normalizePlan = (key) => {
  const k = typeof key === "string" ? key.trim().toLowerCase() : "";
  return BRAND_PLAN_ALIASES[k] || k;
};

const isPaid = (k) => PAID_PLANS.includes(k);

// canUseBrand("teamLogo", ["coach_monthly"]) -> true. plans: array of plan keys (or one key). Unknown feature -> false.
export function canUseBrand(feature, plans) {
  const rule = Object.prototype.hasOwnProperty.call(BRAND_FEATURES, feature) ? BRAND_FEATURES[feature] : undefined;
  if (rule === undefined) return false;
  if (rule === EVERYONE) return true;
  const list = (Array.isArray(plans) ? plans : plans ? [plans] : []).map(normalizePlan).filter(isPaid);
  if (rule === ANY_PAID) return list.length > 0;
  return list.some((k) => rule.includes(k) || (rule.includes(COACH) && k.startsWith("coach_")));
}

// Colours are stored as 7-character hex: "#" + 6 hex digits.
export const isBrandHex = (v) => typeof v === "string" && /^#[0-9A-Fa-f]{6}$/.test(v);

// Clean a brand value read from Firestore. Bad parts are dropped; returns null when nothing usable is left.
export function normalizeBrand(raw) {
  if (!raw || typeof raw !== "object") return null;
  const out = {};
  if (isBrandHex(raw.primary)) out.primary = raw.primary.toUpperCase();
  if (isBrandHex(raw.secondary)) out.secondary = raw.secondary.toUpperCase();
  if (BRAND_MODES.includes(raw.mode)) out.mode = raw.mode;
  return Object.keys(out).length ? out : null;
}

// Teams don't store which plan they bought, only subscriptionStatus / promoExpiresAt, so the plan keys
// are worked out (Jamie's call, Dec 15):
//   - status "active", or "promo" with promoExpiresAt today or later -> a coach plan ("coach_active")
//   - the team's league has licensed: true                             -> League Core ("league_full_core")
// today: "YYYY-MM-DD" (defaults to now), the same format the app stores promoExpiresAt in.
export function brandPlansForTeam({ subscriptionStatus, promoExpiresAt, leagueLicensed } = {}, today) {
  const day = today || new Date().toISOString().slice(0, 10);
  const plans = [];
  const promoOk = subscriptionStatus === "promo" && typeof promoExpiresAt === "string" && !!promoExpiresAt && promoExpiresAt >= day;
  if (subscriptionStatus === "active" || promoOk) plans.push("coach_active");
  if (leagueLicensed === true) plans.push("league_full_core");
  return plans;
}

// The logo (and later features) is only locked while subscription enforcement is on, like every other paid check.
export const brandFeatureOpen = (feature, plans, enforcementEnabled) => !enforcementEnabled || canUseBrand(feature, plans);

// ---------- Brand step 6: brand.primary -> theme colours ----------
// Only the accent follows brand.primary for now. The accent family is everything that is gold today:
// gold, the board accent, gold's see-through shades, goldDim, the gold line, goldCard and goldEdge.

export const PAGE_BG = "#0A0A0A";
export const ACCENT_INKS = Object.freeze({ dark: "#141210", light: "#F5F1E6" });
export const MIN_ACCENT_CONTRAST = 3; // accent vs the black page (WCAG large text / UI parts)

const hexToRgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const toHex = (rgb) => "#" + rgb.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("").toUpperCase();

// Mix a with b: t = 0 gives a, t = 1 gives b.
export const mixHex = (a, b, t) => {
  const x = hexToRgb(a), y = hexToRgb(b);
  return toHex(x.map((v, i) => v + (y[i] - v) * t));
};

export function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// Dark or light ink for text sitting on the accent: whichever reads better.
export const inkFor = (hex) => (contrast(hex, ACCENT_INKS.dark) >= contrast(hex, ACCENT_INKS.light) ? ACCENT_INKS.dark : ACCENT_INKS.light);

// A team colour too dark to see on the black page (navy, maroon, black) is lifted toward white,
// keeping its hue, until it reaches MIN_ACCENT_CONTRAST. Colours already readable are unchanged.
// On a light page (light mode) the colour is darkened toward black instead.
export function readableAccent(hex, bg = PAGE_BG, min = MIN_ACCENT_CONTRAST) {
  if (contrast(hex, bg) >= min) return hex.toUpperCase();
  const toward = luminance(bg) > 0.4 ? "#000000" : "#FFFFFF";
  for (let t = 0.05; t <= 1; t += 0.05) {
    const lifted = mixHex(hex, toward, t);
    if (contrast(lifted, bg) >= min) return lifted;
  }
  return toward;
}

// Light mode (Dec 20): team colours sit on cream, so they need to be dark enough to read as text.
export const LIGHT_PAGE_BG = "#F3ECDB"; // theme.mjs LIGHT_PAGE_BG
export const MIN_ACCENT_CONTRAST_LIGHT = 4.5;
const pageFor = (mode) => (mode === "light" ? { bg: LIGHT_PAGE_BG, min: MIN_ACCENT_CONTRAST_LIGHT, accent: "#765A0B" } : { bg: PAGE_BG, min: MIN_ACCENT_CONTRAST, accent: "#E3B93C" });

// What a picked colour becomes in each mode (Dec 20): the app lifts it to read on black and darkens it to read on
// cream, so one pick can look different in dark and light mode. The picker shows both halves.
export const modeColours = (hex) => ({
  dark: readableAccent(hex, PAGE_BG, MIN_ACCENT_CONTRAST),
  light: readableAccent(hex, LIGHT_PAGE_BG, MIN_ACCENT_CONTRAST_LIGHT),
});
// Jamie (Dec 20): split only the colours that visibly change. A change smaller than SPLIT_MIN_DIFF (distance in
// RGB) reads as the same colour, so that swatch stays whole. Today: Red, Royal and Maroon stay whole (they get only
// slightly deeper); the other 9 split.
export const SPLIT_MIN_DIFF = 65;
export function changesInLight(hex) {
  const m = modeColours(hex);
  const [a, b] = [hexToRgb(m.dark), hexToRgb(m.light)];
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) >= SPLIT_MIN_DIFF;
}
// A swatch background: split corner to corner (dark-mode colour top-left, light-mode colour bottom-right) when the
// colour changes in light mode, otherwise the dark-mode colour.
export const splitSwatch = (hex) => {
  const m = modeColours(hex);
  return changesInLight(hex) ? `linear-gradient(135deg, ${m.dark} 0 50%, ${m.light} 50% 100%)` : m.dark;
};

// Theme overrides for a brand (for setThemeColours). No usable primary -> {} = today's gold on black.
// The second colour (Dec 20) sets trim + the card stripe; it works with or without a main colour.
const DEFAULT_ACCENT = "#E3B93C"; // theme.mjs THEME_DEFAULTS.accent
function trimOverrides(b, accent, page = pageFor("dark")) {
  if (!b.secondary) return {};
  const t = readableAccent(b.secondary, page.bg, page.min);
  if (t === accent) return {}; // same as the main colour: nothing to trim with
  return { trim: t, stripeMain: accent, stripeTrim: t };
}
// mode "light" (Dec 20) makes the colours readable on the cream page instead of the black one.
export function brandThemeOverrides(brand, mode = "dark") {
  const b = normalizeBrand(brand);
  if (!b) return {};
  const page = pageFor(mode);
  if (!b.primary) return trimOverrides(b, mode === "light" ? page.accent : DEFAULT_ACCENT, page);
  const a = readableAccent(b.primary, page.bg, page.min);
  const [r, g, bl] = hexToRgb(a);
  return {
    trim: a,
    ...trimOverrides(b, a, page),
    gold: a,
    accent: a,
    goldDim: mode === "light" ? mixHex(a, page.bg, 0.45) : mixHex(a, "#000000", 0.4),
    line: `rgba(${r},${g},${bl},0.16)`,
    goldCard: mixHex(page.bg, a, 0.12),
    goldEdge: mixHex(page.bg, a, 0.45),
    inkOnAccent: inkFor(a),
    // gold14..goldBB and inkOnAccentCC are rebuilt from gold / inkOnAccent by resolveTheme
  };
}

// Several screens can ask for a brand at once (the team's, and the league's on league screens).
// The highest priority wins; among equals, the newest. A layer with no brand means today's colours.
export function pickBrandLayer(layers) {
  let top = null;
  for (const l of layers) if (!top || l.priority > top.priority || (l.priority === top.priority && l.seq > top.seq)) top = l;
  return top ? top.overrides : {};
}

// ---------- Brand step 7: team colour picker ----------
// 12 common uniform colours, in the order shown (4 across, 3 rows).
export const UNIFORM_COLOURS = Object.freeze([
  // Colour redesign (Jamie, Dec 15): bright colours only. Black, White, Navy and Grey are gone because
  // dark colours don't show up on the black app. Every one reads on the page without being lifted.
  { name: "Red", hex: "#F03A47" },
  { name: "Orange", hex: "#FF7A1A" },
  { name: "Gold", hex: "#FFC72C" },
  { name: "Yellow", hex: "#FFE94A" },
  { name: "Lime", hex: "#A3E635" },
  { name: "Green", hex: "#22C55E" },
  { name: "Teal", hex: "#14C8B4" },
  { name: "Sky", hex: "#38BDF8" },
  { name: "Royal", hex: "#4F7BFF" },
  { name: "Purple", hex: "#A66BFF" },
  { name: "Pink", hex: "#FF4FA3" },
  { name: "Maroon", hex: "#E3417A" },
]);

// What a person types in the hex box -> "#RRGGBB", or null if it isn't a full colour yet.
// Accepts "1e3a8a", "#1e3a8a", " #1E3A8A " and the 3-digit short form "#fc0".
export function cleanHexInput(text) {
  let t = String(text == null ? "" : text).trim().replace(/^#/, "");
  if (/^[0-9A-Fa-f]{3}$/.test(t)) t = t.split("").map((c) => c + c).join("");
  return /^[0-9A-Fa-f]{6}$/.test(t) ? "#" + t.toUpperCase() : null;
}

// The brand after picking a colour. which: "primary" | "secondary". mode and the other colour are kept.
export function brandWithColour(brand, which, hex) {
  const b = normalizeBrand(brand) || {};
  const h = cleanHexInput(hex);
  if (!h || (which !== "primary" && which !== "secondary")) return Object.keys(b).length ? b : null;
  return { ...b, [which]: h };
}

// "No second colour": drops the second colour, keeps the main colour and mode.
export function brandClearSecondary(brand) {
  const b = { ...(normalizeBrand(brand) || {}) };
  delete b.secondary;
  return Object.keys(b).length ? b : null;
}

// "Reset to gold": the accent goes back to gold; the second colour and mode are kept.
export function brandResetPrimary(brand) {
  const b = { ...(normalizeBrand(brand) || {}) };
  delete b.primary;
  return Object.keys(b).length ? b : null;
}

// Colours for one side of the scoreboard (Dec 15). colour = the team's main colour (readable on the
// black page), trim = its second colour, or the main colour again. No brand = DiamondHQ gold: the
// opponent stays gold until their colours come through with their batting order (Jamie, Dec 15).
export const DHQ_GOLD = "#D4AF37";
export function sideLook(brand) {
  const b = normalizeBrand(brand);
  const colour = b && b.primary ? readableAccent(b.primary) : DHQ_GOLD;
  const trim = b && b.secondary ? readableAccent(b.secondary) : colour;
  return { colour, trim };
}
