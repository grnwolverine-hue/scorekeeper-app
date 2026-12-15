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
