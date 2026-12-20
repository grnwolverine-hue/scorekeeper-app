// DiamondHQ theme colours (brand step 4).
// Every theme colour in C is a CSS variable, var(--dhq-...), whose default is today's colour.
// installTheme() writes the defaults onto <html> once at app start; setThemeColours() swaps them later.
// Anything that can't read CSS variables (canvas drawing, image files, colour maths) uses getThemeHex().

// Today's colours. Scoring and status colours (foul, advance, other) are not theme colours and stay fixed.
export const THEME_DEFAULTS = Object.freeze({
  bg: "#0A0A0A",
  surface: "#161616",
  surfaceAlt: "#212121",
  line: "rgba(212,175,55,0.16)",
  chalk: "#F5F1E6",
  chalkDim: "#9C9891",
  silver: "#C7CCD1",
  silverDim: "#7D8388",
  gold: "#D4AF37",
  goldDim: "#8C6E1E",
  // See-through shades: colour + two-digit alpha. They follow gold / chalkDim / inkOnAccent when those change.
  gold14: "#D4AF3714",
  gold22: "#D4AF3722",
  gold33: "#D4AF3733",
  gold44: "#D4AF3744",
  gold55: "#D4AF3755",
  gold66: "#D4AF3766",
  gold77: "#D4AF3777",
  gold88: "#D4AF3788",
  gold99: "#D4AF3799",
  goldBB: "#D4AF37bb",
  chalkDim88: "#9C989188",
  chalkDim99: "#9C989199",
  // Surfaces: cards, inputs, buttons, borders and panels.
  card: "#15171B",
  border: "#2A2D34",
  field: "#1B1E23",
  fieldAlt: "#23272E",
  control: "#1A1C21",
  controlAlt: "#23262C",
  panel: "#12151A",
  well: "#0F1115",
  goldCard: "#241F14",
  goldEdge: "#6B5A2A",
  // Accent (was BOARD_ACCENT) and the ink for text on it (was INK_ON_GOLD). Brand step 6: these follow brand.primary.
  accent: "#E3B93C",
  inkOnAccent: "#141210",
  inkOnAccentCC: "#141210cc",
  // Second team colour (Dec 20, ideas B + C). trim = section titles; follows the accent when there is no
  // second colour. stripeMain / stripeTrim = the two-colour stripe on top of cards: transparent (no stripe)
  // unless the brand has a second colour.
  trim: "#E3B93C",
  stripeMain: "transparent",
  stripeTrim: "transparent",
  // Light mode (Dec 20): greys that were typed in as hex are theme colours now, so light mode can swap them.
  text: "#F2F3F5", // main labels on buttons and cards
  textSoft: "#C9CED6",
  textMuted: "#A9AFBA",
  textFaint: "#8A909C",
  // Action pad (OUTCOME_STYLE): hits green, outs red, other blue.
  hitBg: "#14211A",
  hitBorder: "#28543A",
  hitFg: "#5BD68A",
  outBg: "#241617",
  outBorder: "#5A2B2B",
  outFg: "#FF7B7B",
  otherBg: "#141C2B",
  otherBorder: "#2D4670",
  otherFg: "#7DB3FF",
  // Panels and name chips laid over the field picture (ON DECK / AT BAT, runner names).
  glass: "rgba(15,16,19,0.82)",
  glassSoft: "rgba(15,16,19,0.75)",
  rowOn: "rgba(36,31,20,0.9)", // the current batter's row in the batting order
  errBg: "#241414", // warning panels
  errBorder: "#5A2A2A",
});

// Light mode (Jamie, Dec 20): cream page, white cards, dark ink. Same layout, sizes and colour meanings as dark.
// The field art does not change. Team colours are made dark enough to read on cream by brandThemeOverrides.
export const LIGHT_PAGE_BG = "#F3ECDB";
export const LIGHT_THEME = Object.freeze({
  bg: LIGHT_PAGE_BG,
  surface: "#FBF7EC",
  surfaceAlt: "#F0E8D4",
  line: "rgba(28,26,21,0.14)",
  chalk: "#1C1A15",
  chalkDim: "#5C564A",
  silver: "#3F3A31",
  silverDim: "#6B6455",
  gold: "#765A0B",
  goldDim: "#B89B57",
  card: "#FFFDF7",
  border: "#D8CDB2",
  field: "#F7F1E2",
  fieldAlt: "#EFE6D0",
  control: "#FFFDF7",
  controlAlt: "#F4EDDC",
  panel: "#FBF7EC",
  well: "#EFE7D3",
  goldCard: "#F4E7C2",
  goldEdge: "#C9A94A",
  accent: "#765A0B",
  inkOnAccent: "#FFFDF7",
  trim: "#765A0B",
  text: "#1C1A15",
  textSoft: "#2E2A22",
  textMuted: "#4A4438",
  textFaint: "#6B6455",
  hitBg: "#FFFDF7",
  hitBorder: "#166534",
  hitFg: "#166534",
  outBg: "#FFFDF7",
  outBorder: "#B91C1C",
  outFg: "#B91C1C",
  otherBg: "#FFFDF7",
  otherBorder: "#1D4ED8",
  otherFg: "#1D4ED8",
  glass: "rgba(255,253,247,0.92)",
  glassSoft: "rgba(255,253,247,0.88)",
  rowOn: "#F4E7C2",
  errBg: "#FBE9E7",
  errBorder: "#E2A9A2",
});

export const STATUS_COLOURS = Object.freeze({
  foul: "#A32020",
  advance: "#3DAA5C",
  other: "#3B82F6",
});

const SHADE_RE = /^(gold|chalkDim|inkOnAccent)([0-9A-Fa-f]{2})$/;
const HEX6 = /^#[0-9A-Fa-f]{6}$/;

// gold33 -> --dhq-gold33, chalkDim88 -> --dhq-chalk-dim88, goldBB -> --dhq-gold-bb
export const themeVarName = (key) => "--dhq-" + key.replace(/[A-Z]+/g, (m) => "-" + m.toLowerCase());

// The C object both apps use: theme colours as CSS variables (with today's colour as fallback), status colours as hex.
export function makeC() {
  const c = { ...STATUS_COLOURS };
  for (const k of Object.keys(THEME_DEFAULTS)) c[k] = `var(${themeVarName(k)}, ${THEME_DEFAULTS[k]})`;
  return c;
}

let current = { ...THEME_DEFAULTS };

// Merge overrides onto the defaults. Unknown keys are ignored. If gold, chalkDim or inkOnAccent change to a
// 6-digit hex, their see-through shades are rebuilt from the new colour unless also given.
export function resolveTheme(overrides = {}) {
  const out = { ...THEME_DEFAULTS };
  for (const [k, v] of Object.entries(overrides || {})) {
    if (k in THEME_DEFAULTS && typeof v === "string" && v) out[k] = v;
  }
  for (const k of Object.keys(THEME_DEFAULTS)) {
    const m = SHADE_RE.exec(k);
    if (!m || (overrides && k in overrides)) continue;
    const base = out[m[1]];
    if (HEX6.test(base)) out[k] = base + THEME_DEFAULTS[k].slice(7);
  }
  return out;
}

// Write theme colours onto <html> as CSS variables. Returns the hex values now in use.
export function setThemeColours(overrides = {}, root) {
  current = resolveTheme(overrides);
  const el = root || (typeof document !== "undefined" ? document.documentElement : null);
  if (el && el.style) for (const k of Object.keys(current)) el.style.setProperty(themeVarName(k), current[k]);
  return { ...current };
}

// Called once at app start: today's colours.
export const installTheme = (root) => setThemeColours({}, root);

// Real colour values (hex, or rgba for `line`) for canvas, image exports and colour maths.
export const getThemeHex = () => ({ ...current, ...STATUS_COLOURS });

// Theme colours as CSS variables for one part of the page (Dec 16): put this object in a wrapper's
// style and everything inside uses these colours instead of the page's. {} = today's gold.
// Used for the opposition: gold unless their colours came through (Jamie, Dec 15).
export function themeVarStyle(overrides = {}) {
  const t = resolveTheme(overrides);
  const out = {};
  for (const k of Object.keys(t)) out[themeVarName(k)] = t[k];
  return out;
}
