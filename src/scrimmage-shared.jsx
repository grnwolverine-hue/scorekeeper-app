/* Shared by Scorekeeper (coach) and Basepath (player).
   Everything the Scrimmage practice mode needs lives here so both apps use the exact same
   scoring rules, field, and buttons. Moved verbatim out of scorekeeper-live-game.jsx. */
import React, { useState, useEffect } from "react";
import { RotateCcw, Check } from "lucide-react";
import { createScrimmage } from "./scrimmage-logic.mjs";
import { makeC, getThemeHex, installTheme, setThemeColours, LIGHT_THEME, themeVarStyle } from "./lib/theme.mjs";
import { normalizeBrand, brandThemeOverrides, pickBrandLayer, UNIFORM_COLOURS, inkFor, modeColours, splitSwatch } from "./lib/brand.mjs";
import { SKINS_ON, SKIN_PACKS, ALL_SKINS, LOOK_AREAS, readLook, writeLook, withSkin, applyLookToPage, pageBackground, skinThumbUrl, skinTileUrl, getSkinOwnership, onSkinOwnership, ownsSkinIn, ownsPackIn, packOfSkin, STARTER_PACKS, SKIN_PRICES } from "./lib/look.mjs";

// Theme colours are CSS variables (lib/theme.mjs). Use getThemeHex() for canvas, image exports and colour maths.
const C = makeC();
// Card (not SCREEN_CARD, which buttons, inputs and menu rows also use) carries a main / second colour stripe along
// the top when the brand has a second colour (Dec 20, idea C); the stripe colours are transparent otherwise.
// One background shorthand, so a card's own background still wins.
const CARD_BG = `linear-gradient(90deg, ${C.stripeMain} 0 75%, ${C.stripeTrim} 75% 100%) top / 100% 4px no-repeat, ${C.card}`;
const SCREEN_CARD = { background: C.card, border: "1px solid " + C.border };

// Brand step 6: useBrand(brand, priority) applies a team or league brand to the theme while the
// calling screen is mounted. Only the accent follows brand.primary for now; no brand = today's gold on black.
// Priority: 1 = the team's brand, 2 = the league's (league screens win while they are open).
const brandLayers = new Map();
let brandLayerSeq = 0;
// Light mode (Dec 20): the page mode is a layer under the brand. A layer keeps the brand itself, and the theme is
// rebuilt from (mode, top brand) whenever either changes, so team colours stay readable in both modes.
function applyThemeNow() {
  const mode = lookState.mode;
  setThemeColours({ ...(mode === "light" ? LIGHT_THEME : {}), ...brandThemeOverrides(pickBrandLayer(brandLayers.values()), mode) });
}
function useBrand(brand, priority = 1) {
  const b = normalizeBrand(brand);
  const key = b ? `${b.primary || ""}|${b.secondary || ""}|${b.mode || ""}` : "";
  useEffect(() => {
    const id = ++brandLayerSeq;
    brandLayers.set(id, { priority, seq: id, overrides: b || {} });
    applyThemeNow();
    return () => {
      brandLayers.delete(id);
      applyThemeNow();
    };
  }, [key, priority]); // eslint-disable-line react-hooks/exhaustive-deps
}

// Look (Jamie, Dec 20): page mode + background skins, saved on this device. Applied once at load so the first
// paint already has it; useLook() lets a screen read and change it. PAGE_BG goes on the page-level wrappers only:
// the skin tile over the page colour. Cards keep their own solid background, so the skin shows in the gaps.
// Each area (Scorekeeper, Basepath, League, Tournament) has its own dark and light skin. The app entry sets the
// base area; League and Tournament screens push their area with useLookArea while they are open.
let lookState = readLook(typeof window !== "undefined" ? undefined : null);
let baseArea = "coach";
const areaLayers = new Map();
let areaSeq = 0;
const lookArea = () => {
  let top = null;
  for (const l of areaLayers.values()) if (!top || l.seq > top.seq) top = l;
  return top ? top.area : baseArea;
};
const lookListeners = new Set();
const notifyLook = () => { for (const fn of lookListeners) fn({ look: lookState, area: lookArea() }); };
function repaintLook() {
  applyLookToPage(lookState, lookArea());
  applyThemeNow();
  notifyLook();
}
// A skin bought or claimed shows at once (and a lost one stops showing): repaint when ownership changes.
onSkinOwnership(() => repaintLook());
function setLookGlobal(next) {
  lookState = writeLook(typeof next === "function" ? next(lookState) : { ...lookState, ...next });
  repaintLook();
}
// Called by the app entry right after installTheme(), so the saved mode and skin are on before the first paint.
function applyLookAndTheme(area = "coach") {
  baseArea = area;
  lookState = readLook();
  repaintLook();
}
function useLookArea(area) {
  useEffect(() => {
    if (!area) return undefined;
    const id = ++areaSeq;
    areaLayers.set(id, { seq: id, area });
    repaintLook();
    return () => { areaLayers.delete(id); repaintLook(); };
  }, [area]);
}
// Theme variables for one section in another team's colours (e.g. the opposition) that keep the page's
// mode. themeVarStyle alone resolves on the dark defaults, which turned the opposition lineup dark in
// light mode (Jamie's screenshot, Dec 21).
function sideThemeStyle(brand, mode) {
  const m = (mode || lookState.mode) === "light" ? "light" : "dark";
  return themeVarStyle({ ...(m === "light" ? LIGHT_THEME : {}), ...brandThemeOverrides(brand, m) });
}

function useLook() {
  const [st, setSt] = useState({ look: lookState, area: lookArea() });
  useEffect(() => {
    lookListeners.add(setSt);
    setSt({ look: lookState, area: lookArea() });
    return () => lookListeners.delete(setSt);
  }, []);
  return [st.look, setLookGlobal, st.area];
}
const PAGE_BG = pageBackground(C.bg);

const DISPLAY_FONT = "'Barlow Condensed', sans-serif";
const INK_ON_GOLD = C.inkOnAccent; // text on the accent: dark or light ink, follows the brand

const FONT_IMPORT = `
@import url('https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@600;700&family=Inter:wght@400;500;600&family=IBM+Plex+Mono:wght@500;600&display=swap');
.print-only { display: none; }
@media print {
  .no-print { display: none !important; }
  .print-only { display: block !important; }
  body, html { background: ${C.bg} !important; }
  * { -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
  .print-page { page-break-after: always; break-after: page; }
  .print-page:last-child { page-break-after: auto; break-after: auto; }
  table { page-break-inside: auto; break-inside: auto; }
  tr { page-break-inside: avoid; break-inside: avoid; }
}
`;

/* ---------- Starting lineup and spares (editable in-app via the Lineup screen) ---------- */

const OUTCOME_DEFS = [
  // Row 1 — Hits
  { code: "1B", label: "Single", group: "hits", advance: "1B" },
  { code: "2B", label: "Double", group: "hits", advance: "2B" },
  { code: "3B", label: "Triple", group: "hits", advance: "3B" },
  { code: "HR", label: "Home Run", group: "hits", advance: "HR" },
  // Row 2 — Bunt anchors column 1; behaves exactly like a single (advance:
  // "1B" drives the same base-running/AB/H logic) but keeps its own code so
  // it's distinct in the play log/box score. Columns 2-4 are 3 of the 6
  // "true" out calls. (Dec 9: K and FO swapped places on Jamie's request.)
  { code: "BUNT", label: "Bunt", group: "hits", advance: "1B" },
  { code: "FO", label: "Fly Out", group: "outs", advance: "OUT" },
  { code: "GO", label: "Ground Out", group: "outs", advance: "OUT" },
  { code: "K", label: "Strikeout", group: "outs", advance: "OUT" },
  // Row 3 — Walk anchors column 1, Fielder's Choice column 4 (Dec 9: BB/E
  // and FC/DP swapped places on Jamie's request).
  { code: "BB", label: "Walk", group: "other", advance: "BB" },
  { code: "LO", label: "Line Out", group: "outs", advance: "OUT" },
  { code: "PO", label: "Pop Out", group: "outs", advance: "OUT" },
  { code: "FC", label: "Fielder's Ch.", group: "other", advance: "FC" },
  // Row 4 — Error, sacrifices, Double Play
  { code: "E", label: "Error", group: "outs", advance: "E" },
  { code: "SH", label: "Sac Bunt", group: "other", advance: "SH" },
  { code: "SF", label: "Sac Fly", group: "other", advance: "SF" },
  { code: "DP", label: "Double Play", group: "outs", advance: "DP" },
];
const OUTCOME_MAP = Object.fromEntries(OUTCOME_DEFS.map((d) => [d.code, d]));

const NO_LOCATION_CODES = ["BB", "K"]; // walk and strikeout don't involve a ball actually put in play
const EMPTY_STAT = { AB: 0, H: 0, "2B": 0, "3B": 0, HR: 0, BUNT: 0, BB: 0, K: 0, R: 0, RBI: 0, SF: 0, SH: 0 };

function fcOptions(bases) {
  // Which occupied bases are eligible to be the runner retired on a fielder's choice.
  const opts = [];
  if (bases.first) opts.push("first");
  if (bases.second) opts.push("second");
  if (bases.third) opts.push("third");
  return opts;
}

function applyOutcome(code, bases, batterId, fcChoiceBase) {
  const b = { ...bases };
  const moves = []; // { id, to: 1|2|3|4 } — 4 means scored (home)
  const advance = OUTCOME_MAP[code]?.advance || "OUT";

  if (advance === "OUT") {
    return { bases: b, moves, outs: 1 };
  }
  if (advance === "DP") {
    // Batter is out, plus the lead forced runner is also retired — two outs.
    if (b.first) b.first = null;
    else if (b.second) b.second = null;
    else if (b.third) b.third = null;
    return { bases: b, moves, outs: 2 };
  }
  if (advance === "SF") {
    // Sacrifice fly: batter is out, and the lead runner on base scores.
    let scorer = null;
    if (b.third) scorer = b.third;
    else if (b.second) scorer = b.second;
    else if (b.first) scorer = b.first;
    if (scorer) {
      moves.push({ id: scorer, to: 4 });
      if (b.third === scorer) b.third = null;
      else if (b.second === scorer) b.second = null;
      else if (b.first === scorer) b.first = null;
    }
    return { bases: b, moves, outs: 1 };
  }
  if (advance === "SH") {
    const wasThird = b.third;
    const wasSecond = b.second;
    const wasFirst = b.first;
    const opts = fcOptions(b);
    if (opts.length > 1 && fcChoiceBase && b[fcChoiceBase]) {
      // The coach chose which runner the fielders threw out instead of the
      // batter — same chooser FC uses. The lead-most SURVIVING runner
      // scores (that's the point of a productive sac), anyone else left
      // just moves up one base.
      const outBase = fcChoiceBase;
      const remaining = [];
      if (outBase !== "third" && wasThird) remaining.push(wasThird);
      if (outBase !== "second" && wasSecond) remaining.push(wasSecond);
      if (outBase !== "first" && wasFirst) remaining.push(wasFirst);
      let newThird = null;
      let newSecond = null;
      remaining.forEach((id, i) => {
        if (i === 0) moves.push({ id, to: 4 });
        else if (i === 1) {
          moves.push({ id, to: 3 });
          newThird = id;
        } else if (i === 2) {
          moves.push({ id, to: 2 });
          newSecond = id;
        }
      });
      b.third = newThird;
      b.second = newSecond;
      b.first = null;
      return { bases: b, moves, outs: 1 };
    }
    // Standard sac bunt — 0 or 1 runner on base, nothing to choose between.
    // Batter is out, the existing runner(s) each advance exactly one base.
    if (wasThird) moves.push({ id: wasThird, to: 4 });
    if (wasSecond) moves.push({ id: wasSecond, to: 3 });
    if (wasFirst) moves.push({ id: wasFirst, to: 2 });
    b.third = wasSecond || null;
    b.second = wasFirst || null;
    b.first = null;
    return { bases: b, moves, outs: 1 };
  }
  if (advance === "FC") {
    // Fielder's choice: batter reaches first while one occupied base's runner
    // is retired instead of advancing. When more than one runner is on base,
    // fcChoiceBase says which one is out; the rest shift up one base, same
    // as a single, so nobody collides with the batter taking first.
    const opts = fcOptions(b);
    let outBase = fcChoiceBase && b[fcChoiceBase] ? fcChoiceBase : null;
    if (!outBase) {
      // No explicit choice (only one runner on base, or none) — default to
      // the lead-most forced runner, same as the classic force at first.
      if (b.first) outBase = "first";
      else if (b.second) outBase = "second";
      else if (b.third) outBase = "third";
    }
    const wasThird = b.third;
    const wasSecond = b.second;
    const wasFirst = b.first;
    let newThird = null;
    let newSecond = null;
    if (outBase === "first") {
      if (wasThird) moves.push({ id: wasThird, to: 4 });
      if (wasSecond) {
        moves.push({ id: wasSecond, to: 3 });
        newThird = wasSecond;
      }
    } else if (outBase === "second") {
      if (wasThird) moves.push({ id: wasThird, to: 4 });
      if (wasFirst) {
        moves.push({ id: wasFirst, to: 2 });
        newSecond = wasFirst;
      }
    } else if (outBase === "third") {
      if (wasSecond) {
        moves.push({ id: wasSecond, to: 3 });
        newThird = wasSecond;
      }
      if (wasFirst) {
        moves.push({ id: wasFirst, to: 2 });
        newSecond = wasFirst;
      }
    }
    b.third = newThird;
    b.second = newSecond;
    b.first = batterId;
    moves.push({ id: batterId, to: 1 });
    return { bases: b, moves, outs: outBase ? 1 : 0 };
  }
  if (code === "BUNT") {
    // A bunt for a hit only moves runners who are FORCED (same as a walk).
    // Often the runner is just there to draw the defense, so by default
    // nobody advances without a force; the scorer uses the runner's
    // advance arrow when a runner actually does take the extra base.
    if (b.first) {
      if (b.second) {
        if (b.third) moves.push({ id: b.third, to: 4 });
        moves.push({ id: b.second, to: 3 });
        b.third = b.second;
      }
      moves.push({ id: b.first, to: 2 });
      b.second = b.first;
    }
    b.first = batterId;
    moves.push({ id: batterId, to: 1 });
    return { bases: b, moves, outs: 0 };
  }
  if (advance === "E" || advance === "1B") {
    if (b.third) moves.push({ id: b.third, to: 4 });
    if (b.second) moves.push({ id: b.second, to: 3 });
    if (b.first) moves.push({ id: b.first, to: 2 });
    b.third = b.second || null;
    b.second = b.first || null;
    b.first = batterId;
    moves.push({ id: batterId, to: 1 });
    return { bases: b, moves, outs: 0 };
  }
  if (advance === "BB") {
    if (b.first) {
      if (b.second) {
        if (b.third) moves.push({ id: b.third, to: 4 });
        moves.push({ id: b.second, to: 3 });
        b.third = b.second;
      }
      moves.push({ id: b.first, to: 2 });
      b.second = b.first;
    }
    b.first = batterId;
    moves.push({ id: batterId, to: 1 });
    return { bases: b, moves, outs: 0 };
  }
  if (advance === "2B") {
    if (b.third) moves.push({ id: b.third, to: 4 });
    if (b.second) moves.push({ id: b.second, to: 4 });
    if (b.first) moves.push({ id: b.first, to: 3 });
    b.third = b.first || null;
    b.second = batterId;
    b.first = null;
    moves.push({ id: batterId, to: 2 });
    return { bases: b, moves, outs: 0 };
  }
  if (advance === "3B") {
    if (b.first) moves.push({ id: b.first, to: 4 });
    if (b.second) moves.push({ id: b.second, to: 4 });
    if (b.third) moves.push({ id: b.third, to: 4 });
    moves.push({ id: batterId, to: 3 });
    return { bases: { first: null, second: null, third: batterId }, moves, outs: 0 };
  }
  if (advance === "HR") {
    if (b.first) moves.push({ id: b.first, to: 4 });
    if (b.second) moves.push({ id: b.second, to: 4 });
    if (b.third) moves.push({ id: b.third, to: 4 });
    moves.push({ id: batterId, to: 4 });
    return { bases: { first: null, second: null, third: null }, moves, outs: 0 };
  }
  return { bases: b, moves, outs: 0 };
}

function applyToStatLine(line, code, rbi) {
  const s = { ...(line || EMPTY_STAT) };
  const advance = OUTCOME_MAP[code]?.advance || "OUT";
  const noAB = advance === "BB" || advance === "SF" || advance === "SH"; // walks and sacrifices aren't charged as at-bats
  if (!noAB) s.AB += 1;
  if (["1B", "2B", "3B"].includes(advance)) s.H += 1;
  if (advance === "2B") s["2B"] += 1;
  if (advance === "3B") s["3B"] += 1;
  if (advance === "HR") {
    s.H += 1;
    s.HR += 1;
  }
  if (advance === "BB") s.BB += 1;
  // Sac flies feed OBP; sac bunts only count toward plate appearances. Older lines have neither key.
  if (advance === "SF") s.SF = (s.SF || 0) + 1;
  if (advance === "SH") s.SH = (s.SH || 0) + 1;
  if (code === "K") s.K += 1;
  if (code === "BUNT") s.BUNT += 1;
  // Runs that score on an error aren't credited as RBIs, by convention.
  if (advance !== "E") s.RBI += rbi;
  return s;
}
function bumpRun(line) {
  const s = { ...(line || EMPTY_STAT) };
  s.R += 1;
  return s;
}

/* ---------- Small building blocks ---------- */

function Eyebrow({ children, colour }) {
  return (
    <div
      style={{ color: colour || C.trim, fontFamily: "Inter", letterSpacing: "0.16em" }}
      className="text-xs font-semibold uppercase mb-1.5"
    >
      {children}
    </div>
  );
}
function Card({ children, style, className = "" }) {
  return (
    <div
      style={{ background: CARD_BG, border: "1px solid " + C.border, ...style }}
      className={`rounded-2xl p-4 ${className}`}
    >
      {children}
    </div>
  );
}
// Light / dark switch in every header (Jamie, Dec 21: "user shouldn't have to search for it").
// One tap flips the mode for the whole phone, same setting as Light mode & skins. Shows the mode you'd switch TO.
function ModeToggle({ size = 44, style }) {
  const [look, setLook] = useLook();
  const light = look.mode === "light";
  return (
    <button
      type="button"
      onClick={() => setLook({ mode: light ? "dark" : "light" })}
      aria-label={light ? "Switch to dark mode" : "Switch to light mode"}
      title={light ? "Dark mode" : "Light mode"}
      data-testid="mode-toggle"
      style={{ width: size, height: size, minWidth: size, borderRadius: 12, background: "transparent", border: "1px solid " + C.border, color: C.text, display: "inline-flex", alignItems: "center", justifyContent: "center", padding: 0, ...style }}
    >
      {light ? (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
      ) : (
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4.5" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
      )}
    </button>
  );
}

// modeToggle=false for screens drawn inside a page that already has the switch in its header
// (Game settings, Team & messages, the lineup screens under the Scorekeeper game header).
function ScreenHeader({ title, onBack, backLabel = "Done", modeToggle = true }) {
  return (
    <div className="flex items-center justify-between gap-3 px-1 pt-1">
      <div
        style={{ color: C.text, fontFamily: DISPLAY_FONT, fontWeight: 700, letterSpacing: "0.04em", fontSize: 30, lineHeight: 1.1 }}
        className="uppercase min-w-0"
      >
        {title}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {modeToggle && <ModeToggle />}
        <button
          onClick={onBack}
          style={{ ...SCREEN_CARD, color: BOARD_ACCENT, fontFamily: "Inter", fontWeight: 600, fontSize: 16, minHeight: 52, padding: "0 20px", borderRadius: 16 }}
          className="shrink-0"
        >
          {backLabel}
        </button>
      </div>
    </div>
  );
}

// compact (Dec 30): small buttons that sit at the right of a setting's label, on the same row, instead of a
// full-width row under it. Still 44 px tall.
function SegButtons({ options, value, onChange, compact = false }) {
  return (
    <div className={compact ? "flex gap-2 shrink-0" : "flex gap-2"}>
      {options.map((o) => {
        const on = value === o.v;
        return (
          <button
            key={String(o.l)}
            onClick={() => onChange(o.v)}
            aria-pressed={on}
            style={{
              ...(compact ? { flex: "none", minHeight: 44, minWidth: 72, padding: "0 14px", borderRadius: 12, fontSize: 15 } : { flex: 1, minHeight: 56, borderRadius: 16, fontSize: 17 }),
              background: on ? BOARD_ACCENT : C.card,
              border: `1px solid ${on ? BOARD_ACCENT : C.border}`,
              color: on ? INK_ON_GOLD : C.textSoft,
              fontFamily: "Inter",
              fontWeight: 600,
            }}
          >
            {o.l}
          </button>
        );
      })}
    </div>
  );
}

function DoneButton({ onClick, label = "Done" }) {
  return (
    <button
      onClick={onClick}
      style={{ background: BOARD_ACCENT, color: INK_ON_GOLD, fontFamily: DISPLAY_FONT, fontWeight: 700, fontSize: 24, letterSpacing: "0.05em", minHeight: 62, borderRadius: 20 }}
      className="w-full uppercase"
    >
      {label}
    </button>
  );
}
/* ---------- Scrimmage: practice scoring (no account, no league, nothing saved) ---------- */

const SCR = createScrimmage({ applyOutcome, applyToStatLine, bumpRun, EMPTY_STAT });

function ScrimmageInner({ onExit }) {
  const [g, setG] = useState(null); // null = setup screen
  const [setup, setSetup] = useState({ innings: 7, mySpot: 4, weAreHome: false });
  const [pendingOutcome, setPendingOutcome] = useState(null);
  const [ballPos, setBallPos] = useState(null);
  const [fcChoice, setFcChoice] = useState(null);
  const clearPending = () => { setPendingOutcome(null); setBallPos(null); setFcChoice(null); };
  const scrActive = !!g && !g.over && SCR.canUndo(g);
  useEffect(() => {
    if (!scrActive) return;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; return ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [scrActive]);
  useEffect(() => {
    document.documentElement.style.overscrollBehaviorY = "none";
    document.body.style.overscrollBehaviorY = "none";
  }, []);
  const wrap = (children) => (
    <div style={{ background: PAGE_BG }} className="fixed inset-0 z-[100] overflow-y-auto px-3 py-4 no-print">
      <style>{FONT_IMPORT}</style>
      <div className="max-w-md mx-auto flex flex-col gap-3 pb-10">{children}</div>
    </div>
  );

  if (!g) {
    return wrap(
      <>
        <ScreenHeader title="Scrimmage" onBack={onExit} backLabel="Exit" />
        <Card>
          <Eyebrow>Practice scoring</Eyebrow>
          <div style={{ color: C.textSoft, fontFamily: "Inter" }} className="text-base">
            Score a pretend game with the exact same buttons and field you use on game day. No login, no league, no tournament — nothing is saved. Only your own at-bats are counted.
          </div>
        </Card>
        <Card className="flex flex-col gap-3">
          <div style={{ color: C.text, fontFamily: "Inter", fontWeight: 600, fontSize: 17 }}>Innings</div>
          <SegButtons options={[5, 6, 7].map((n) => ({ l: String(n), v: n }))} value={setup.innings} onChange={(v) => setSetup((s) => ({ ...s, innings: v }))} />
          <div style={{ color: C.text, fontFamily: "Inter", fontWeight: 600, fontSize: 17 }} className="mt-1">We are</div>
          <SegButtons options={[{ l: "Away (bat first)", v: false }, { l: "Home (bat second)", v: true }]} value={setup.weAreHome} onChange={(v) => setSetup((s) => ({ ...s, weAreHome: v }))} />
          <div style={{ color: C.text, fontFamily: "Inter", fontWeight: 600, fontSize: 17 }} className="mt-1">Where do you bat in the order?</div>
          <div className="grid grid-cols-5 gap-2">
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => {
              const on = setup.mySpot === n;
              return (
                <button key={n} onClick={() => setSetup((s) => ({ ...s, mySpot: n }))}
                  style={{ minHeight: 56, borderRadius: 16, background: on ? BOARD_ACCENT : C.card, border: `1px solid ${on ? BOARD_ACCENT : C.border}`, color: on ? INK_ON_GOLD : C.textSoft, fontFamily: DISPLAY_FONT, fontWeight: 700, fontSize: 26 }}>
                  {n}
                </button>
              );
            })}
          </div>
        </Card>
        <DoneButton label="Start scrimmage" onClick={() => setG(SCR.newGame({ innings: setup.innings, lineupSize: 10, mySpot: setup.mySpot, weAreHome: setup.weAreHome }))} />
      </>
    );
  }

  const usTotal = SCR.totalRuns(g.usRuns), themTotal = SCR.totalRuns(g.themRuns);
  const ourLabel = g.weAreHome ? "Home" : "Away";
  const theirLabel = g.weAreHome ? "Away" : "Home";
  const ours = SCR.usBatting(g);
  const slot = SCR.currentSlot(g);
  const myTurn = SCR.isMyTurn(g);
  const nameOf = (id) => {
    const n = id.slice(1);
    if (id === SCR.myId(g)) return `You #${n}`;
    return id[0] === "u" ? `Teammate #${n}` : `Batter #${n}`;
  };
  const labelForSlot = (u, n) => (u && n === g.mySpot ? `You #${n}` : u ? `Teammate #${n}` : `Batter #${n}`);
  const stats = g.stats;
  const lineup = Array.from({ length: g.lineupSize }, (_, i) => ({ id: `${ours ? "u" : "t"}${i + 1}`, name: ours ? (i + 1 === g.mySpot ? "You" : "Teammate") : "Batter", number: i + 1, pos: "" }));

  const record = (code, choice) => { setG((cur) => SCR.playOutcome(cur, code, choice)); clearPending(); };
  const handleTap = (code) => {
    if (NO_LOCATION_CODES.includes(code)) { record(code, null); return; }
    setFcChoice(null); setPendingOutcome(code); setBallPos(null);
  };

  const header = (
    <div className="flex items-center justify-between px-1">
      <div>
        <div style={{ color: C.text, fontFamily: DISPLAY_FONT, fontWeight: 700, fontSize: 22, letterSpacing: "0.06em" }} className="uppercase leading-none">Scrimmage</div>
        <div style={{ color: C.textMuted, fontFamily: "Inter" }} className="text-sm mt-1">Practice game · nothing is saved</div>
      </div>
      <button onClick={onExit} style={{ ...SCREEN_CARD, color: BOARD_ACCENT, fontFamily: "Inter", fontWeight: 600, fontSize: 16, minHeight: 52, padding: "0 20px", borderRadius: 16 }}>Exit</button>
    </div>
  );
  const statsCard = (
    <div>
      <Eyebrow>Your at-bats</Eyebrow>
      <Card>
        <div className="grid grid-cols-4 gap-2 text-center">
          {[["AVG", SCR.avg(stats)], ["H-AB", `${stats.H}-${stats.AB}`], ["RBI", stats.RBI], ["R", stats.R], ["HR", stats.HR], ["BB", stats.BB], ["K", stats.K], ["2B/3B", `${stats["2B"]}/${stats["3B"]}`]].map(([k, v]) => (
            <div key={k}>
              <div style={{ color: C.text, fontFamily: DISPLAY_FONT, fontWeight: 700, fontSize: 26 }}>{v}</div>
              <div style={{ color: C.textMuted, fontFamily: "Inter" }} className="text-xs">{k}</div>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
  const linescore = (
    <Linescore usRuns={g.usRuns} themRuns={g.themRuns} usHits={g.usHits} themHits={g.themHits} currentInning={g.inning} usLabel={ourLabel} themLabel={theirLabel} />
  );
  const playAgain = () => { clearPending(); setG(SCR.newGame({ innings: g.innings, lineupSize: g.lineupSize, mySpot: g.mySpot, weAreHome: g.weAreHome })); };

  if (g.over) {
    const result = usTotal > themTotal ? "You won" : usTotal < themTotal ? "You lost" : "Tied";
    return wrap(
      <>
        {header}
        <Card className="text-center">
          <div style={{ color: BOARD_ACCENT, fontFamily: DISPLAY_FONT, fontWeight: 700, fontSize: 38, letterSpacing: "0.04em" }} className="uppercase">{result}</div>
          <div style={{ color: C.text, fontFamily: DISPLAY_FONT, fontWeight: 700, fontSize: 64, lineHeight: 1 }}>{usTotal} – {themTotal}</div>
        </Card>
        {linescore}
        {statsCard}
        <DoneButton label="Play again" onClick={playAgain} />
      </>
    );
  }

  const anyOnBase = !!(g.bases.first || g.bases.second || g.bases.third);
  const chooser = (pendingOutcome === "FC" || pendingOutcome === "SH") && fcOptions(g.bases).length > 1 && !fcChoice;
  return wrap(
    <>
      {header}
      <BaseDiamond
        half={g.half}
        inning={g.inning}
        outs={g.outs}
        awayName={g.weAreHome ? "Them" : "Us"}
        homeName={g.weAreHome ? "Us" : "Them"}
        awayScore={g.weAreHome ? themTotal : usTotal}
        homeScore={g.weAreHome ? usTotal : themTotal}
        bases={g.bases}
        batterLabel={labelForSlot(ours, slot)}
        onDeckLabel={labelForSlot(ours, SCR.onDeckSlot(g))}
        getName={nameOf}
        onAdvance={(b) => { clearPending(); setG((cur) => SCR.advanceRunner(cur, b)); }}
        onOutRunner={(b) => { clearPending(); setG((cur) => SCR.runnerOut(cur, b)); }}
        placing={!!pendingOutcome && !chooser}
        ballPos={ballPos}
        onBallDrag={setBallPos}
      />
      {myTurn && (
        <div style={{ background: C.goldCard, border: "1px solid " + C.goldEdge, color: BOARD_ACCENT, fontFamily: DISPLAY_FONT, fontWeight: 700, fontSize: 22, letterSpacing: "0.06em" }} className="rounded-2xl px-4 py-2 text-center uppercase">
          You're up
        </div>
      )}
      {chooser ? (
        <div className="flex flex-col gap-2">
          <div style={{ color: C.chalkDim, fontFamily: "Inter" }} className="text-sm text-center">
            Which runner is out?{pendingOutcome === "SH" && " (the lead surviving runner scores)"}
          </div>
          <div className="grid grid-cols-1 gap-2">
            {fcOptions(g.bases).map((base) => (
              <button key={base} onClick={() => setFcChoice(base)}
                style={{ background: C.card, border: "1px solid " + C.border, color: C.text, fontFamily: "Inter", minHeight: 56, borderRadius: 16, fontSize: 17, fontWeight: 600 }} className="capitalize">
                {base} base — {nameOf(g.bases[base])}
              </button>
            ))}
          </div>
          <button onClick={clearPending} style={{ color: C.chalkDim, fontFamily: "Inter", minHeight: 48 }} className="text-base">Cancel</button>
        </div>
      ) : pendingOutcome ? (
        <div className="flex flex-col gap-2">
          <div style={{ color: C.chalkDim, fontFamily: "Inter" }} className="text-sm text-center">Tap the field where it went</div>
          <button disabled={!ballPos} onClick={() => { if (ballPos) record(pendingOutcome, fcChoice); }}
            style={{ background: BOARD_ACCENT, color: INK_ON_GOLD, fontFamily: "Inter", minHeight: 56, borderRadius: 16, fontSize: 18, fontWeight: 700, opacity: ballPos ? 1 : 0.35 }}>
            Submit location
          </button>
          <button onClick={clearPending} style={{ color: C.chalkDim, fontFamily: "Inter", minHeight: 40 }} className="text-sm">Cancel</button>
        </div>
      ) : (
        <OutcomeButtons onRecord={handleTap} disabled={false} anyOnBase={anyOnBase} />
      )}
      <button
        onClick={() => { clearPending(); setG((cur) => SCR.undo(cur)); }}
        disabled={!SCR.canUndo(g)}
        style={{ height: 56, borderRadius: 14, background: C.control, border: "1px solid " + C.border, color: !SCR.canUndo(g) ? C.textFaint : C.text, fontFamily: "Inter", fontSize: 16, fontWeight: 600, gap: 10 }}
        className="flex items-center justify-center"
      >
        <RotateCcw size={20} />
        Undo last play
      </button>
      {linescore}
      {statsCard}
      <BattingOrderList title={`Batting order — ${ours ? ourLabel : theirLabel}`} players={lineup} currentIdx={(ours ? g.usIdx : g.themIdx) % g.lineupSize} logo={null} />
    </>
  );
}

/* ---------- Categorized outcome buttons (Hits / Outs / Other) ---------- */
/* ---------- Field diagram (outfield fan + infield diamond) — used for both location capture and the spray chart ---------- */
/* ---------- Spray chart: all recorded ball-in-play locations for our hitters ---------- */

const RUNNER_REQUIRED_CODES = ["DP", "SF", "SH", "FC"];

const OUTCOME_STYLE = {
  hits: { bg: C.hitBg, border: C.hitBorder, fg: C.hitFg },
  outs: { bg: C.outBg, border: C.outBorder, fg: C.outFg },
  other: { bg: C.otherBg, border: C.otherBorder, fg: C.otherFg },
};
const OUTCOME_COLOR_OVERRIDE = { E: "other", BB: "hits", FC: "outs" };
function OutcomeButtons({ onRecord, disabled, anyOnBase }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 6 }}>
      {OUTCOME_DEFS.map((d) => {
        const needsRunner = RUNNER_REQUIRED_CODES.includes(d.code);
        const isDisabled = disabled || (needsRunner && !anyOnBase);
        // Button colour can differ from the logical group: Error is blue,
        // Walk is green and Fielder's Choice is red (Jamie, Dec 9).
        const st = OUTCOME_STYLE[OUTCOME_COLOR_OVERRIDE[d.code] || d.group];
        return (
          <button
            key={d.code}
            onClick={() => onRecord(d.code)}
            disabled={isDisabled}
            style={{
              height: 48, // Dec 21 restyle: 48 px (was 68) so field, pad and Undo row fit under the Scorekeeper header on Jamie's phone
              padding: 0,
              borderRadius: 12,
              background: st.bg,
              border: `1px solid ${st.border}`,
              opacity: isDisabled ? 0.4 : 1,
              fontFamily: "Inter",
              fontSize: 12,
              fontWeight: 500,
              color: C.textSoft,
            }}
            className="flex flex-col items-center justify-center active:scale-95 transition-transform"
          >
            <span style={{ fontFamily: DISPLAY_FONT, fontWeight: 700, fontSize: 24, lineHeight: 1, color: st.fg }}>
              {d.code}
            </span>
            {d.label}
          </button>
        );
      })}
    </div>
  );
}


const DIAMOND_HQ_PLATE_LOGO = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAASwAAAGSCAYAAABZvfxwAAEAAElEQVR42uy9d5gk13ne+zvnVFXnyXk2zM7OzGakRSZBAmACcxIg0ZIVLJmyAiWKsiSKErlc0tK1LdlUsO6VJdtXsilSIghSDCIJBhCLnBa7i8XmvDu503T3dKyqc+4fVd3Tu6AeW4J9uaD6xTPYxaBnurrqnO984f3eDzrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDDjrooIMOOuiggw466KCDfwIQnVvQwf+GNfEP/Rnzf/j1HXQWZwc/yOvAmMAmSClN8+9XC4wxrXUqhOgYsI7B6uCf4rPfs2eP+MQnPqGvMFDqf/HnNRAFRoDIP8CICKAOLAG1/8kaFIB/5e82xoiO4fqnCatzC/5pGqqPf/zjRgihw++t/7kPfvCakd7ea7u6EpOjoxsorOSpeT5YiohlY0kF2seyJeVKWSCE7/oy6fv+FttWsUgkYmLxJNFIDNtx6ErG6UlGAR9fQ7XusrCUMcVKWdrGVC1LnYxEoqV6rSJ97WGrCKXSKoVyiUqlxmq+YKqNsjLCq8WcxOHySr14/NTRwqlTx54UQmSFEGitZWi4dOexdjysDn7wII0xNA3V4ODg1J133Pnuu974pndZ8cS2195+Y+/I0CDPPncApQTRWJRqtUE2t8LZ8+fZvmUbW7bMcOr0SVZWitiWgxYKLItELI4RAqMD67FxZIDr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";

// Field art for the scoring board, Scrimmage and the spray charts. Geometry is fixed (home plate 100,178; bases at
// 169.3/94.3, 100/25, 30.7/94.3; wall radius 276) because stored spray points use this frame. Dec 8 restyle: brighter
// diagonal mow with a mowed Diamond HQ crest in centre field, raked infield skin with a grass lip, a raised mound,
// a dirt cut-out round home with chalked batter's and catcher's boxes. First base and the safety bag are unchanged.
function FieldBackground() {
  const uid = React.useId().replace(/:/g, "");
  const fan = "M 100,178 L 297.0,-15.3 L 276.9,-33.9 L 255.0,-50.4 L 231.6,-64.6 L 206.9,-76.5 L 181.1,-85.8 L 154.5,-92.6 L 127.4,-96.6 L 100.0,-98.0 L 72.6,-96.6 L 45.5,-92.6 L 18.9,-85.8 L -6.9,-76.5 L -31.6,-64.6 L -55.0,-50.4 L -76.9,-33.9 L -97.0,-15.3 Z";
  const wall = "M -97.0,-15.3 L -76.9,-33.9 L -55.0,-50.4 L -31.6,-64.6 L -6.9,-76.5 L 18.9,-85.8 L 45.5,-92.6 L 72.6,-96.6 L 100.0,-98.0 L 127.4,-96.6 L 154.5,-92.6 L 181.1,-85.8 L 206.9,-76.5 L 231.6,-64.6 L 255.0,-50.4 L 276.9,-33.9 L 297.0,-15.3";
  const stripR = "M 100.0,178.0 L 297.0,-15.3 L 314.6,2.6 L 117.5,195.8 Z";
  const stripL = "M 100.0,178.0 L -97.0,-15.3 L -114.6,2.6 L 82.5,195.8 Z";
  const DIRT = "#A56C43", DIRT_EDGE = "#6E4527", CHALK = "#FFFFFF";
  // Batter's boxes either side of the plate and the catcher's box behind it (board units).
  // Boxes hug the lower half of the plate crest (as in Jamie's Dec 8 mockup); the catcher's box hangs between their
  // inner bottom corners. Foul lines start where they leave the top of each batter's box.
  const boxL = { x: 77.5, y: 161, w: 15.5, h: 24.5 };
  const boxR = { x: 107, y: 161, w: 15.5, h: 24.5 };
  const boxC = { x: 90, y: 185.5, w: 20, h: 18 };
  const lineDx = (178 - 161) * (197 / 193.3); // foul line x offset from home at the box top
  // Mound sits on the line between first and third base (y 94.3).
  const MY = 94.3;
  const dirtTex = (x, y, w, h) => (
    <>
      <rect x={x} y={y} width={w} height={h} filter={`url(#mottleDark-${uid})`} opacity="0.26" />
      <rect x={x} y={y} width={w} height={h} filter={`url(#mottleLight-${uid})`} opacity="0.14" />
      <rect x={x} y={y} width={w} height={h} filter={`url(#grain-${uid})`} opacity="0.28" />
    </>
  );
  return (
    <>
      <defs>
        <clipPath id={"fan-" + uid}><path d={fan} /></clipPath>
        <clipPath id={"skin-" + uid}><circle cx="100" cy="101.5" r="93" /></clipPath>
        <clipPath id={"home-" + uid}><circle cx="100" cy="165" r="46" /></clipPath>
        <mask id={"noHome-" + uid} maskUnits="userSpaceOnUse" x="-130" y="-120" width="460" height="380">
          <rect x="-130" y="-120" width="460" height="380" fill="#fff" />
          <circle cx="100" cy="165" r="45" fill="#000" />
        </mask>
        <clipPath id={"strips-" + uid}><path d={stripR + " " + stripL} /></clipPath>
        <clipPath id={"pad-" + uid}><polygon points="154.9,123.1 198.1,79.9 215.9,97.7 172.7,140.9" /></clipPath>
        <pattern id={"mow-" + uid} width="64" height="64" patternUnits="userSpaceOnUse" patternTransform="translate(100 178) rotate(45)">
          <rect width="64" height="64" fill="#2C6B3B" />
          <rect x="0" y="0" width="32" height="32" fill="#3F8A4B" />
          <rect x="32" y="32" width="32" height="32" fill="#3F8A4B" />
        </pattern>
        <filter id={"mottleDark-" + uid} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.018 0.026" numOctaves="3" seed="11" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  1.4 0 0 0 -0.55" />
        </filter>
        <filter id={"mottleLight-" + uid} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.022 0.03" numOctaves="3" seed="23" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  -1.4 0 0 0 0.85" />
        </filter>
        <filter id={"bladesDark-" + uid} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.55 0.09" numOctaves="2" seed="4" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0.08  0 0 0 0 0  1.7 0 0 0 -0.72" />
        </filter>
        <filter id={"grain-" + uid} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="5" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0.9 0 0 0 -0.3" />
        </filter>
        {/* Mowed crest: the logo's bright parts become pale grass, its black shield drops out */}
        <filter id={"mowLogo-" + uid} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values="0 0 0 0 0.86  0 0 0 0 0.96  0 0 0 0 0.84  0.5 0.9 0.25 0 -0.16" />
        </filter>
        {/* The part of the crest on the infield skin: lighter raked dirt (a mowed pattern can't be on dirt) */}
        <filter id={"rakeLogo-" + uid} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feColorMatrix type="matrix" values="0 0 0 0 0.89  0 0 0 0 0.71  0 0 0 0 0.54  0.5 0.9 0.25 0 -0.16" />
        </filter>
        <radialGradient id={"light-" + uid} cx="100" cy="60" r="250" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#FFFFFF" stopOpacity="0.08" />
          <stop offset="0.65" stopColor="#000000" stopOpacity="0" />
          <stop offset="1" stopColor="#000000" stopOpacity="0.28" />
        </radialGradient>
        <radialGradient id={"mound-" + uid} cx="98" cy={MY - 3.5} r="16" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#C58A5C" />
          <stop offset="1" stopColor="#9A633C" />
        </radialGradient>
      </defs>

      {/* Dirt circle round home plate (drawn first so the infield and foul strips sit on top) */}
      <circle cx="100" cy="165" r="46" fill={DIRT} />
      <g clipPath={`url(#home-${uid})`}>{dirtTex(50, 115, 100, 100)}</g>
      <circle cx="100" cy="165" r="46" fill="none" stroke={DIRT_EDGE} strokeOpacity="0.6" strokeWidth="1.1" />

      {/* Outfield grass: bold diagonal mow, fair territory fan */}
      <g clipPath={`url(#fan-${uid})`}>
        <rect x="-130" y="-105" width="460" height="290" fill={`url(#mow-${uid})`} />
        <rect x="-130" y="-105" width="460" height="290" filter={`url(#bladesDark-${uid})`} opacity="0.18" />
        <rect x="-130" y="-105" width="460" height="290" filter={`url(#mottleDark-${uid})`} opacity="0.18" />
        <rect x="-130" y="-105" width="460" height="290" filter={`url(#mottleLight-${uid})`} opacity="0.10" />
        <rect x="-130" y="-105" width="460" height="290" fill={`url(#light-${uid})`} />
        {/* Diamond HQ crest mowed into centre field. Logo B (Jamie, Dec 20 mockups; built Dec 21): about 2.25x, top under
            the warning track (the gem tucks under it), bottom just short of the mound. */}
        <image href={DIAMOND_HQ_PLATE_LOGO} x={12} y={-125.3} width={176} height={235.8} preserveAspectRatio="none" filter={`url(#mowLogo-${uid})`} opacity="0.5" />
        {/* Warning track along the wall */}
        <path d={wall} fill="none" stroke="#9A6440" strokeWidth="24" strokeLinejoin="round" />
        <path d={wall} fill="none" stroke="#7E5032" strokeOpacity="0.55" strokeWidth="1" strokeLinejoin="round" transform="translate(0 12)" />
        {/* Grass lip round the infield skin */}
        <circle cx="100" cy="101.5" r="95.5" fill="#24582F" />
        {/* Infield skin with rake rings */}
        <circle cx="100" cy="101.5" r="93" fill={DIRT} />
        <g clipPath={`url(#skin-${uid})`}>
          {dirtTex(0, 0, 200, 200)}
          {[24, 34, 44, 54, 64, 74, 84].map((r) => (
            <circle key={r} cx="100" cy={MY} r={r} fill="none" stroke="#5B381F" strokeOpacity="0.16" strokeWidth="1.1" />
          ))}
          {[29, 39, 49, 59, 69, 79, 89].map((r) => (
            <circle key={r} cx="100" cy={MY} r={r} fill="none" stroke="#E2B68A" strokeOpacity="0.10" strokeWidth="1" />
          ))}
          {/* Logo B continues onto the infield as raked dirt */}
          <image href={DIAMOND_HQ_PLATE_LOGO} x={12} y={-125.3} width={176} height={235.8} preserveAspectRatio="none" filter={`url(#rakeLogo-${uid})`} opacity="0.45" />
        </g>
        <circle cx="100" cy="101.5" r="93" fill="none" stroke={DIRT_EDGE} strokeWidth="1.2" opacity="0.7" mask={`url(#noHome-${uid})`} />
      </g>
      {/* Wall line */}
      <path d={wall} fill="none" stroke="#E2C774" strokeOpacity="0.85" strokeWidth="1.6" />

      {/* Foul territory strips: dirt */}
      <path d={stripR} fill={DIRT} />
      <path d={stripL} fill={DIRT} />
      <g clipPath={`url(#strips-${uid})`}>{dirtTex(-130, -20, 460, 230)}</g>
      <g mask={`url(#noHome-${uid})`}>
        <path d={stripR} fill="none" stroke={DIRT_EDGE} strokeOpacity="0.55" strokeWidth="1" />
        <path d={stripL} fill="none" stroke={DIRT_EDGE} strokeOpacity="0.55" strokeWidth="1" />
      </g>

      {/* Safety (double) first base pad: orange. Position unchanged. */}
      <polygon points="154.9,123.1 198.1,79.9 215.9,97.7 172.7,140.9" fill={DIRT} />
      <g clipPath={`url(#pad-${uid})`}>{dirtTex(150, 75, 70, 70)}</g>
      <polyline points="163.9,132.1 172.7,140.9 215.9,97.7 207,88.8" fill="none" stroke={DIRT_EDGE} strokeOpacity="0.55" strokeWidth="1" />
      <polygon points="183.7,94.3 198.1,108.7 183.7,123.1 169.3,108.7" fill="#F2762E" stroke="#1B1B1B" strokeOpacity="0.35" strokeWidth="1" />

      {/* Pitcher's mound + rubber */}
      <circle cx="100" cy={MY + 1} r="16" fill="#000" opacity="0.18" />
      <circle cx="100" cy={MY} r="16" fill={`url(#mound-${uid})`} stroke={CHALK} strokeOpacity="0.95" strokeWidth="1.8" />
      <rect x="91" y={MY - 1.2} width="18" height="2.4" rx="0.6" fill="#F7F5EE" />

      {/* Foul lines */}
      <line x1={100 + lineDx} y1="161" x2="297.0" y2="-15.3" stroke={CHALK} strokeOpacity="0.92" strokeWidth="1.8" />
      <line x1={100 - lineDx} y1="161" x2="-97.0" y2="-15.3" stroke={CHALK} strokeOpacity="0.92" strokeWidth="1.8" />

      {/* Running lane along the first-base line: from halfway down the line to just short of the safety bag,
          5.5 units out into foul territory (unit vectors along/out from the line: 0.7138,-0.7004 / 0.7004,0.7138). */}
      <polyline points="135.0,143.7 138.8,147.6 165.2,121.7" fill="none" stroke={CHALK} strokeOpacity="0.9" strokeWidth="1.4" />

      {/* Batter's and catcher's boxes: chalk outlines */}
      {[boxL, boxR].map((b, i) => (
        <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} fill="none" stroke={CHALK} strokeOpacity="0.9" strokeWidth="1.5" />
      ))}
      <path d={`M ${boxC.x} ${boxC.y} L ${boxC.x} ${boxC.y + boxC.h} L ${boxC.x + boxC.w} ${boxC.y + boxC.h} L ${boxC.x + boxC.w} ${boxC.y}`} fill="none" stroke={CHALK} strokeOpacity="0.9" strokeWidth="1.5" />

      {/* Home plate crest; the logo's bottom point sits exactly where the foul lines meet (100,178) */}
      <image href={DIAMOND_HQ_PLATE_LOGO} x={69.95} y={111.86} width={60.16} height={80.58} preserveAspectRatio="none" />
    </>
  );
}


const BOARD_VB = { minX: -105, minY: -160, w: 410, h: 400 };
const BOARD_ACCENT = C.accent; // follows brand.primary (brand step 6)
function boardPct(x, y) {
  return { left: `${((x - BOARD_VB.minX) / BOARD_VB.w) * 100}%`, top: `${((y - BOARD_VB.minY) / BOARD_VB.h) * 100}%` };
}

// A ribbon banner for each team hung just beyond the outfield wall. The wall is an arc of radius 276 around home plate
// (100,178), so the ribbon is a curved band (r 282-316) centred `theta` degrees off dead centre, with folded swallowtail
// ends tucked behind it. The logo (if any) sits at the inner end; with no logo the name is framed by two stars.
// It stays entirely beyond the fence line, so it never covers playable field.
function FenceBanner({ id, theta, logo, name, logoAtEnd, colour = BOARD_ACCENT, trim }) {
  const trimC = trim || colour; // second colour (Dec 15): inner line and stars
  const HC = 100, HY = 178, R1 = 282, R2 = 316, RM = (R1 + R2) / 2, SPAN = 24;
  const rad = (d) => (d * Math.PI) / 180;
  const pt = (r, deg) => `${(HC + r * Math.sin(rad(deg))).toFixed(2)} ${(HY - r * Math.cos(rad(deg))).toFixed(2)}`;
  const arc = (r, d0, d1) => `M ${pt(r, d0)} A ${r} ${r} 0 0 1 ${pt(r, d1)}`;
  const a0 = theta - SPAN / 2, a1 = theta + SPAN / 2;
  const band = (o, i0, i1) => `${arc(R2 - o, i0, i1)} L ${pt(R1 + o, i1)} A ${R1 + o} ${R1 + o} 0 0 0 ${pt(R1 + o, i0)} Z`;
  const dpp = 180 / (Math.PI * RM); // degrees per px along the mid arc
  // Swallowtail ends: a darker band stepped down (toward home) and out past each end, with a V notch.
  const TL = 13 * dpp, TIN = 5 * dpp, D = 7;
  const tR1 = R1 - D, tR2 = R2 - D, tRM = (tR1 + tR2) / 2;
  const tailL = `M ${pt(tR2, a0 + TIN)} L ${pt(tR2, a0 - TL)} L ${pt(tRM, a0 - TL + 5 * dpp)} L ${pt(tR1, a0 - TL)} L ${pt(tR1, a0 + TIN)} Z`;
  const tailR = `M ${pt(tR2, a1 - TIN)} L ${pt(tR2, a1 + TL)} L ${pt(tRM, a1 + TL - 5 * dpp)} L ${pt(tR1, a1 + TL)} L ${pt(tR1, a1 - TIN)} Z`;
  // The fold: small dark triangle where the tail tucks under the main band.
  const foldL = `M ${pt(R1, a0)} L ${pt(tR1, a0)} L ${pt(tR1 + 0.1, a0 + TIN * 0.2)} Z`;
  const foldR = `M ${pt(R1, a1)} L ${pt(tR1, a1)} L ${pt(tR1 + 0.1, a1 - TIN * 0.2)} Z`;
  const label = (name || "").toUpperCase();
  const logoSize = R2 - R1 - 7;
  const logoSlot = logo ? logoSize + 8 : 0;
  const nameStart = logoAtEnd || !logo ? a0 + 6 * dpp : a0 + (logoSlot + 3) * dpp;
  const nameEnd = logoAtEnd && logo ? a1 - (logoSlot + 3) * dpp : a1 - 6 * dpp;
  const room = (nameEnd - nameStart) / dpp;
  const withStars = !logo && label.length * 9 + 34 <= room;
  const approx = (label.length + (withStars ? 6 : 0)) * 8.6;
  const RB = RM - 5.4;
  const logoDeg = logoAtEnd ? a1 - (logoSize / 2 + 4) * dpp : a0 + (logoSize / 2 + 4) * dpp;
  const lx = HC + RM * Math.sin(rad(logoDeg)), ly = HY - RM * Math.cos(rad(logoDeg));
  const nid = `fbn-${id}`, gid = `fbg-${id}`;
  return (
    <g pointerEvents="none">
      <defs>
        <path id={nid} d={arc(RB, nameStart, nameEnd)} />
        <radialGradient id={gid} cx={HC} cy={HY} r={R2} gradientUnits="userSpaceOnUse">
          <stop offset={(R1 / R2).toFixed(3)} stopColor="#1E2A40" />
          <stop offset={(RM / R2).toFixed(3)} stopColor="#34476A" />
          <stop offset="1" stopColor="#1E2A40" />
        </radialGradient>
      </defs>
      {/* Tails (behind) */}
      <path d={tailL} fill="#000" opacity="0.35" transform="translate(1 2)" />
      <path d={tailR} fill="#000" opacity="0.35" transform="translate(1 2)" />
      <path d={tailL} fill="#18223A" strokeWidth="1.3" strokeLinejoin="round" style={{ stroke: colour }} />
      <path d={tailR} fill="#18223A" strokeWidth="1.3" strokeLinejoin="round" style={{ stroke: colour }} />
      <path d={foldL} fill="#0B0F18" />
      <path d={foldR} fill="#0B0F18" />
      {/* Main ribbon */}
      <path d={band(0, a0, a1)} fill="#000" opacity="0.4" transform="translate(1 2.5)" />
      <path d={band(0, a0, a1)} fill={`url(#${gid})`} strokeWidth="1.8" strokeLinejoin="round" style={{ stroke: colour }} />
      <path d={band(3, a0 + 0.7, a1 - 0.7)} fill="none" strokeOpacity="0.9" strokeWidth="1.1" style={{ stroke: trimC }} />
      {logo && (
        <g transform={`translate(${lx.toFixed(2)} ${ly.toFixed(2)}) rotate(${logoDeg.toFixed(2)})`}>
          <image href={logo} x={-logoSize / 2} y={-logoSize / 2} width={logoSize} height={logoSize} preserveAspectRatio="xMidYMid meet" />
        </g>
      )}
      <text fontFamily={DISPLAY_FONT} fontWeight="700" fontSize="16" letterSpacing="0.8" fill="#F6EBCB" stroke="#0B0F18" strokeWidth="2.2" paintOrder="stroke" strokeLinejoin="round" textAnchor="middle">
        <textPath href={`#${nid}`} startOffset="50%" textLength={approx > room ? room : undefined} lengthAdjust="spacingAndGlyphs">
          {withStars ? <><tspan style={{ fill: trimC }}>{"\u2605"}</tspan>{`  ${label}  `}<tspan style={{ fill: trimC }}>{"\u2605"}</tspan></> : label}
        </textPath>
      </text>
    </g>
  );
}

// Scoreboard tiles drawn in board units (viewBox -105 -160 410 400), so they scale with the field.
// Tiles stay dark in both modes: they are a scoreboard, not page chrome.
const TILE_BG = "#0B1F19", TILE_EDGE = "#2D5A4B", TILE_INK = "#F2EEE3", TILE_SOFT = "#BFD3C8";
function BoardTiles({ half, inning, outs, runCap, away, home }) {
  const hasCap = runCap != null && runCap !== "" && Number(runCap) > 0;
  const tile = (x, w, label) => (
    <g transform={`translate(${x} 0)`}>
      <rect x={-w / 2} y={-15} width={w} height={30} rx={5} fill={TILE_BG} stroke={TILE_EDGE} strokeWidth={1.2} />
      <text x={0} y={8.6} textAnchor="middle" fontFamily={DISPLAY_FONT} fontWeight={700} fontSize={24} fill={TILE_INK}>{label}</text>
    </g>
  );
  const inn = String(inning);
  const innW = inn.length > 1 ? 36 : 28;
  // Centre the row: TOP (52) + inning + optional RUN CAP (48), 6 apart.
  const widths = [52, innW].concat(hasCap ? [48] : []);
  const total = widths.reduce((a, b) => a + b, 0) + 6 * (widths.length - 1);
  let cx = -total / 2;
  const xs = widths.map((w) => { const c = cx + w / 2; cx += w + 6; return c; });
  const score = (x, side) => (
    <g transform={`translate(${x} -129)`}>
      <rect x={-24} y={-24} width={48} height={48} rx={5} fill={TILE_BG}
        stroke={side.batting ? side.colour : TILE_EDGE} strokeWidth={side.batting ? 2 : 1.2} />
      <rect x={-22} y={19} width={44} height={3.5} rx={1} fill={side.colour} />
      <text x={0} y={14.4} textAnchor="middle" fontFamily={DISPLAY_FONT} fontWeight={700}
        fontSize={String(side.score).length > 2 ? 30 : 40} fill={TILE_INK}>{side.score}</text>
    </g>
  );
  return (
    <g pointerEvents="none" role="img" aria-label={`Away ${away.score}, home ${home.score}, ${half === "top" ? "top" : "bottom"} of ${inning}, ${outs} out${hasCap ? `, run cap ${runCap}` : ""}`}>
      {score(-72, away)}
      {score(272, home)}
      <g transform="translate(100 -138)">
        {tile(xs[0], 52, half === "top" ? "TOP" : "BOT")}
        {tile(xs[1], innW, inn)}
        {hasCap && (
          <g transform={`translate(${xs[2]} 0)`}>
            <rect x={-24} y={-15} width={48} height={30} rx={5} fill={TILE_BG} stroke={TILE_EDGE} strokeWidth={1.2} />
            <text x={0} y={-4} textAnchor="middle" fontFamily="Inter, sans-serif" fontSize={7.5} fontWeight={700} letterSpacing={0.8} fill={TILE_SOFT}>RUN CAP</text>
            <text x={0} y={11} textAnchor="middle" fontFamily={DISPLAY_FONT} fontWeight={700} fontSize={17} fill={TILE_INK}>{runCap}</text>
          </g>
        )}
      </g>
      <g transform="translate(100 -108)">
        {/* Content (label + 3 dots) runs about -42..42, so the pill and its contents are centred under the tiles */}
        <rect x={-50} y={-9} width={100} height={18} rx={9} fill={TILE_BG} fillOpacity={0.75} />
        <text x={-4} y={3.9} textAnchor="end" fontFamily="Inter, sans-serif" fontSize={11} fontWeight={700} letterSpacing={1.8} fill={TILE_SOFT}>OUTS</text>
        {[0, 1, 2].map((k) => (k < outs
          ? <circle key={k} cx={8 + 14 * k} cy={0} r={5} fill="#FF6B6B" />
          : <circle key={k} cx={8 + 14 * k} cy={0} r={4.3} fill="none" stroke={TILE_SOFT} strokeWidth={1.5} />))}
      </g>
    </g>
  );
}

// Light mode scoreboard (Jamie, Dec 20 mockups; built Dec 24): the green scoreboard is the outfield wall, a band
// just outside the fence (fence = circle r 276 around home plate 100,178): r 279 out to r 400, ±75°. Padded panel
// seams every 7°, a fine grain, darker toward the top, gold cap along the fence, team names curved along the
// bottom row (r 296). Replaces the fence banners in light mode. The score / inning / outs tiles sit on top.
const WALL_HX = 100, WALL_HY = 178;
const wallPt = (r, deg) => {
  const a = (deg * Math.PI) / 180;
  return [WALL_HX + r * Math.sin(a), WALL_HY - r * Math.cos(a)];
};
const f1 = (n) => n.toFixed(1);
function wallBand(r1, r2, a0, a1) {
  const [x1, y1] = wallPt(r2, a0), [x2, y2] = wallPt(r2, a1), [x3, y3] = wallPt(r1, a1), [x4, y4] = wallPt(r1, a0);
  return `M ${f1(x1)},${f1(y1)} A ${r2},${r2} 0 0 1 ${f1(x2)},${f1(y2)} L ${f1(x3)},${f1(y3)} A ${r1},${r1} 0 0 0 ${f1(x4)},${f1(y4)} Z`;
}
function wallArc(r, a0, a1) {
  const [x1, y1] = wallPt(r, a0), [x2, y2] = wallPt(r, a1);
  return `M ${f1(x1)},${f1(y1)} A ${r},${r} 0 0 1 ${f1(x2)},${f1(y2)}`;
}
// Inner edge at r 275 so the wall meets the field's fence with no gap (the fence is a polyline at r 276).
const WALL_BAND = wallBand(275, 400, -75, 75);
// The field's fence line (same points as FieldBackground's `wall`), redrawn in gold on top of the wall's base,
// plus arcs down the foul sides past the poles (±45.5° to ±75°).
const WALL_FENCE = "M -97.0,-15.3 L -76.9,-33.9 L -55.0,-50.4 L -31.6,-64.6 L -6.9,-76.5 L 18.9,-85.8 L 45.5,-92.6 L 72.6,-96.6 L 100.0,-98.0 L 127.4,-96.6 L 154.5,-92.6 L 181.1,-85.8 L 206.9,-76.5 L 231.6,-64.6 L 255.0,-50.4 L 276.9,-33.9 L 297.0,-15.3";
const WALL_SEAMS = (() => {
  const out = [];
  for (let d = -70; d <= 70; d += 7) out.push(d);
  return out;
})();
function OutfieldWall({ uid, awayName, homeName }) {
  const name = (n) => String(n || "").trim().toUpperCase().slice(0, 18);
  return (
    <g pointerEvents="none" data-testid="outfield-wall">
      <defs>
        <path id={`wallText-${uid}`} d={wallArc(296, -70, 70)} />
        <clipPath id={`wallClip-${uid}`}><path d={WALL_BAND} /></clipPath>
        <filter id={`wallGrain-${uid}`} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="7" stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
          <feComponentTransfer><feFuncA type="table" tableValues="0 0.22" /></feComponentTransfer>
        </filter>
        <linearGradient id={`wallShade-${uid}`} x1="0" y1="-160" x2="0" y2="-20" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#000000" stopOpacity="0.32" />
          <stop offset="0.75" stopColor="#000000" stopOpacity="0.05" />
          <stop offset="1" stopColor="#000000" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={WALL_BAND} fill="#12332A" />
      <g clipPath={`url(#wallClip-${uid})`}>
        <rect x="-105" y="-160" width="410" height="400" filter={`url(#wallGrain-${uid})`} />
        {WALL_SEAMS.map((d) => {
          const [ax, ay] = wallPt(279, d), [bx, by] = wallPt(400, d);
          const [cx, cy] = wallPt(279, d + 0.45), [ex, ey] = wallPt(400, d + 0.45);
          return (
            <g key={d}>
              <line x1={f1(ax)} y1={f1(ay)} x2={f1(bx)} y2={f1(by)} stroke="#061510" strokeOpacity="0.7" strokeWidth="1.3" />
              <line x1={f1(cx)} y1={f1(cy)} x2={f1(ex)} y2={f1(ey)} stroke="#3E7A64" strokeOpacity="0.35" strokeWidth="0.7" />
            </g>
          );
        })}
        <rect x="-105" y="-160" width="410" height="400" fill={`url(#wallShade-${uid})`} />
      </g>
      {/* One gold line along the base of the wall (Jamie, Dec 24: "should just be gold") */}
      <g fill="none" stroke="#E2C774" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round">
        <path d={WALL_FENCE} />
        <path d={wallArc(275.9, -75, -45.5)} />
        <path d={wallArc(275.9, 45.5, 75)} />
      </g>
      {awayName && (
        <text fontFamily="Inter, sans-serif" fontSize="15" fontWeight="800" letterSpacing="1.5" fill="#F2EEE3" dy="5.3">
          <textPath href={`#wallText-${uid}`} startOffset="30%" textAnchor="middle">{name(awayName)}</textPath>
        </text>
      )}
      {homeName && (
        <text fontFamily="Inter, sans-serif" fontSize="15" fontWeight="800" letterSpacing="1.5" fill="#F2EEE3" dy="5.3">
          <textPath href={`#wallText-${uid}`} startOffset="70%" textAnchor="middle">{name(homeName)}</textPath>
        </text>
      )}
    </g>
  );
}

function BaseDiamond({
  bases, batterLabel, onDeckLabel, getName, onAdvance, onOutRunner, placing, ballPos, onBallDrag,
  half, inning, outs, awayName, homeName, awayScore, homeScore, awayLogo, homeLogo, awayLook, homeLook,
  runCap = null, edge = false,
}) {
  // Edge to edge (Jamie, Dec 20 mockups; built Dec 21): on a phone the field card breaks out of the page padding
  // to the full screen width. Wider screens keep the normal card.
  const [narrow, setNarrow] = React.useState(() => typeof window !== "undefined" && window.innerWidth < 520);
  React.useEffect(() => {
    if (!edge || typeof window === "undefined") return undefined;
    const on = () => setNarrow(window.innerWidth < 520);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, [edge]);
  const fullBleed = edge && narrow;
  const [lookNow] = useLook();
  const lightWall = lookNow.mode === "light";
  const wallUid = React.useId().replace(/[^A-Za-z0-9]/g, "");
  const firstName = bases.first ? getName(bases.first) : null;
  const secondName = bases.second ? getName(bases.second) : null;
  const thirdName = bases.third ? getName(bases.third) : null;
  const svgRef = React.useRef(null);

  function clientToField(clientX, clientY) {
    const rect = svgRef.current.getBoundingClientRect();
    const x = BOARD_VB.minX + ((clientX - rect.left) / rect.width) * BOARD_VB.w;
    const y = BOARD_VB.minY + ((clientY - rect.top) / rect.height) * BOARD_VB.h;
    return { x, y };
  }
  function handleFieldTap(e) {
    if (!placing) return;
    onBallDrag(clientToField(e.clientX, e.clientY));
  }

  const canAdvanceFirst = !!bases.first && !bases.second;
  const canAdvanceSecond = !!bases.second && !bases.third;
  const canAdvanceThird = !!bases.third; // destination is home, never blocked

  // Small rotated-square base markers (a real base is a square, not a circle).
  function BaseSquare({ cx, cy, occupied, size = 11, onTapOut }) {
    const pts = [
      [cx, cy - size],
      [cx + size, cy],
      [cx, cy + size],
      [cx - size, cy],
    ]
      .map((p) => p.join(","))
      .join(" ");
    return (
      <g onClick={occupied && onTapOut ? onTapOut : undefined} style={{ cursor: occupied && onTapOut ? "pointer" : "default" }}>
        {occupied && onTapOut && <circle cx={cx} cy={cy} r={22} fill="transparent" />}
        <polygon
          points={pts}
          stroke={occupied ? "#FFFFFF" : "#1B1B1B"}
          strokeOpacity={occupied ? 1 : 0.35}
          strokeWidth={occupied ? 2 : 1} style={{ fill: occupied ? bat : "#F2F0E8" }}
        />
      </g>
    );
  }

  function AdvanceArrow({ cx, cy, rotate = 0, onClick }) {
    return (
      <g onClick={onClick} style={{ cursor: "pointer" }} transform={`rotate(${rotate} ${cx} ${cy})`}>
        <circle cx={cx} cy={cy} r={20} fill="transparent" />
        <circle cx={cx} cy={cy} r={16} fill="rgba(15,16,19,0.82)" strokeWidth="2" style={{ stroke: bat }} />
        <path
          d={`M ${cx - 6} ${cy - 8} L ${cx + 6} ${cy} L ${cx - 6} ${cy + 8}`}
          fill="none"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round" style={{ stroke: bat }}
        />
      </g>
    );
  }

  const chip = {
    position: "absolute",
    maxWidth: 170,
    padding: "3px 8px",
    borderRadius: 8,
    background: C.glass,
    fontFamily: "Inter",
    fontSize: 12,
    fontWeight: 600,
    color: C.text,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
    pointerEvents: "none",
  };
  const panel = {
    position: "absolute",
    bottom: 10,
    width: "36%",
    maxWidth: 140,
    boxSizing: "border-box",
    padding: "4px 8px",
    borderRadius: 8,
    background: C.glassSoft,
    display: "flex",
    flexDirection: "column",
    pointerEvents: "none",
  };
  const topBatting = half === "top";
  const awayBatting = topBatting;
  // The batting side's colour (Dec 16): runners, arrows and the at-bat name follow whoever is batting,
  // so the opposition shows gold unless their colours came through.
  const bat = ((awayBatting ? awayLook : homeLook) || {}).colour || BOARD_ACCENT;
  // Small ON DECK / AT BAT labels in the batting team's second colour, if it has one (Dec 20, idea B).
  const batLook = (awayBatting ? awayLook : homeLook) || {};
  const batLabel = batLook.trim && batLook.trim !== batLook.colour ? batLook.trim : C.textSoft;
  const teamLabel = {
    fontFamily: DISPLAY_FONT, fontWeight: 700, fontSize: 15, letterSpacing: "0.06em",
    color: C.text, lineHeight: 1.1, textTransform: "uppercase", whiteSpace: "nowrap",
    overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%",
  };
  const logoThumb = (url) => (
    <img src={url} alt="" style={{ width: 26, height: 26, borderRadius: 6, objectFit: "contain", background: C.well, border: "1px solid " + C.border, flexShrink: 0 }} />
  );

  return (
    <div
      style={fullBleed
        ? { position: "relative", background: C.panel, borderTop: "1px solid " + C.border, borderBottom: "1px solid " + C.border, borderRadius: 0, overflow: "hidden", width: "100vw", marginLeft: "calc(50% - 50vw)" }
        : { position: "relative", background: C.panel, border: "1px solid " + C.border, borderRadius: 16, overflow: "hidden" }}
      className={fullBleed ? "" : "w-full"}
    >
      <svg
        ref={svgRef}
        viewBox={`${BOARD_VB.minX} ${BOARD_VB.minY} ${BOARD_VB.w} ${BOARD_VB.h}`}
        className="w-full block"
        style={{ touchAction: placing ? "none" : "auto" }}
        onPointerDown={handleFieldTap}
      >
        <FieldBackground />

        {/* Light mode: the scoreboard is the outfield wall (team names on it), so no fence banners. */}
        {lightWall && <OutfieldWall uid={wallUid} awayName={awayName} homeName={homeName} />}
        {/* Team banners on the outfield fence — away team in left field, home team in right field (mirrors the scoreboard) */}
        {!lightWall && awayName && <FenceBanner id="away" theta={-25.5} logo={awayLogo} name={awayName} logoAtEnd colour={awayLook && awayLook.colour} trim={awayLook && awayLook.trim} />}
        {!lightWall && homeName && <FenceBanner id="home" theta={25.5} logo={homeLogo} name={homeName} colour={homeLook && homeLook.colour} trim={homeLook && homeLook.trim} />}

        {/* Leader lines from first/third base down to the runner name chips */}
        {firstName && <line x1="169.3" y1="111" x2="175" y2="142" strokeOpacity="0.8" strokeWidth="1.2" style={{ stroke: bat }} />}
        {thirdName && <line x1="30.7" y1="111" x2="25" y2="142" strokeOpacity="0.8" strokeWidth="1.2" style={{ stroke: bat }} />}

        <BaseSquare cx={169.3} cy={94.3} occupied={!!bases.first} size={14.4} onTapOut={onOutRunner ? () => onOutRunner("first") : null} />
        <BaseSquare cx={100} cy={25} occupied={!!bases.second} size={14.4} onTapOut={onOutRunner ? () => onOutRunner("second") : null} />
        <BaseSquare cx={30.7} cy={94.3} occupied={!!bases.third} size={14.4} onTapOut={onOutRunner ? () => onOutRunner("third") : null} />

        {/* Manual advance controls — for a fast runner or an overthrow the default logic can't predict */}
        {onAdvance && canAdvanceFirst && <AdvanceArrow cx={146.7} cy={71} rotate={-135} onClick={() => onAdvance("first")} />}
        {onAdvance && canAdvanceSecond && <AdvanceArrow cx={76.7} cy={48.3} rotate={135} onClick={() => onAdvance("second")} />}
        {onAdvance && canAdvanceThird && <AdvanceArrow cx={51.3} cy={119.7} rotate={50} onClick={() => onAdvance("third")} />}

        {/* Ball placement — drag the ball to where it actually went, then confirm below */}
        {placing && ballPos && (
          <>
            <path
              d={`M 100 178 Q ${(100 + ballPos.x) / 2} ${Math.min(178, ballPos.y) - 30} ${ballPos.x} ${ballPos.y}`}
              fill="none"
              strokeWidth="2"
              strokeDasharray="4 3" style={{ stroke: bat }}
            />
            <circle cx={ballPos.x} cy={ballPos.y} r={11} fill="#E9E6D8" stroke="#A32020" strokeWidth="1.5" pointerEvents="none" />
            <path d={`M ${ballPos.x - 5} ${ballPos.y - 4} Q ${ballPos.x} ${ballPos.y - 1} ${ballPos.x - 5} ${ballPos.y + 4}`} fill="none" stroke="#A32020" strokeWidth="1" pointerEvents="none" />
            <path d={`M ${ballPos.x + 5} ${ballPos.y - 4} Q ${ballPos.x} ${ballPos.y - 1} ${ballPos.x + 5} ${ballPos.y + 4}`} fill="none" stroke="#A32020" strokeWidth="1" pointerEvents="none" />
          </>
        )}

        {/* Scoreboard on the field (Jamie, Dec 20 mockups; built Dec 21): square score tiles in the top corners
            (away left, home right; the batting side's tile is outlined in its colour, each has its colour underline),
            TOP / inning tiles and a RUN CAP tile centred at the top, one straight OUTS line under them. */}
        <BoardTiles
          half={half} inning={inning} outs={outs} runCap={runCap}
          away={{ score: awayScore, colour: (awayLook && awayLook.colour) || BOARD_ACCENT, batting: awayBatting }}
          home={{ score: homeScore, colour: (homeLook && homeLook.colour) || BOARD_ACCENT, batting: !awayBatting }}
        />
      </svg>

      {/* Runner name chips */}
      {secondName && (
        <div style={{ ...chip, ...boardPct(100, 4), transform: "translate(-50%, -100%)" }}>{secondName}</div>
      )}
      {firstName && <div style={{ ...chip, ...boardPct(162, 144) }}>{firstName}</div>}
      {thirdName && <div style={{ ...chip, ...boardPct(38, 144), transform: "translateX(-100%)" }}>{thirdName}</div>}

      {/* On deck / at bat */}
      <div style={{ ...panel, left: 10 }}>
        <span style={{ fontFamily: "Inter", fontSize: 9, letterSpacing: "0.1em", color: batLabel }}>ON DECK</span>
        <span style={{ fontFamily: "Inter", fontSize: 11, color: C.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {onDeckLabel || "—"}
        </span>
      </div>
      <div style={{ ...panel, right: 10, alignItems: "flex-end" }}>
        <span style={{ fontFamily: "Inter", fontSize: 9, letterSpacing: "0.1em", color: batLabel }}>AT BAT</span>
        <span style={{ fontFamily: DISPLAY_FONT, fontWeight: 700, fontSize: 18, lineHeight: 1.05, color: bat, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%" }}>
          {batterLabel || "—"}
        </span>
      </div>
    </div>
  );
}

/* ---------- Linescore ---------- */
// Box score (Dec 16): each row shows the team name with a bar in its colour, and its runs total in
// that colour. usName / themName fall back to the Home / Away labels; colours fall back to gold.
// Light mode box score (Jamie, Dec 20: the green box score is for light mode only; built Dec 24): green panel,
// dark number tiles per inning, the runs tile underlined in the team colour, an empty dashed tile for innings
// not yet played. Same data as the dark table.
// Scorebook look (group 3, Dec 24): dark mode uses the same tiles on a dark panel (Jamie picked the scorebook look
// as the dark base, Dec 20); light mode keeps the green panel.
const BOX_PALETTE = {
  green: { panel: "#12332A", edge: "#2D5A4B", tile: "#0B1F19", tileEdge: "#2D5A4B", head: "#BFD3C8", ink: "#F2EEE3" },
  dark: { panel: "#0F1613", edge: "#26332C", tile: "#050806", tileEdge: "#2C3A33", head: "#A9B2AB", ink: "#F2EEE3" },
};
function GreenLinescore({ usRuns, themRuns, usHits, themHits, cols, usLabel, themLabel, usName, themName, usColour, themColour, usTrim, themTrim, palette = "green" }) {
  const P = BOX_PALETTE[palette] || BOX_PALETTE.green;
  const tile = (v, w, underline) => (
    <span style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: w, height: 28, borderRadius: 6, background: P.tile, border: "1px solid " + P.tileEdge, boxShadow: underline ? `inset 0 -3px 0 ${underline}` : "none", fontFamily: DISPLAY_FONT, fontWeight: 700, fontSize: w > 24 ? 20 : 19, color: P.ink, flex: "none" }}>{v}</span>
  );
  const empty = (w) => <span style={{ width: w, height: 28, borderRadius: 6, border: "1px dashed " + P.tileEdge, flex: "none" }} />;
  // Main colour, second colour as the bottom quarter when the team has one (Dec 20, idea C).
  const bar = (c, t) => {
    const m = c || C.gold;
    return <span data-testid="name-bar" style={{ width: 8, height: 18, borderRadius: 2, flex: "none", background: t && t !== c ? `linear-gradient(to bottom, ${m} 0 75%, ${t} 75% 100%)` : m }} />;
  };
  const row = (name, label, runs, hits, colour, trim) => (
    <div className="flex items-center" style={{ gap: 4, height: 38 }}>
      {bar(colour, trim)}
      <span className="truncate" style={{ flex: 1, minWidth: 0, paddingLeft: 6, fontFamily: "Inter", fontSize: 14, fontWeight: 700, color: P.ink }}>{(name && name.trim()) || label}</span>
      {Array.from({ length: cols }).map((_, i) => <React.Fragment key={i}>{runs[i] == null ? empty(24) : tile(runs[i], 24)}</React.Fragment>)}
      <span style={{ width: 6 }} />
      {tile(runs.reduce((a, b) => a + (b || 0), 0), 30, colour || C.gold)}
      {tile(hits, 30)}
    </div>
  );
  return (
    <div data-testid={palette + "-linescore"} style={{ borderRadius: 12, background: P.panel, border: "1px solid " + P.edge, overflow: "hidden" }}>
      <div className="overflow-x-auto" style={{ padding: "10px 12px 8px" }}>
        <div className="flex" style={{ gap: 4, fontFamily: "IBM Plex Mono", fontSize: 11, color: P.head, paddingBottom: 2 }}>
          <span style={{ flex: 1, minWidth: 8 + 6 + 60 }} />
          {Array.from({ length: cols }).map((_, i) => <span key={i} style={{ width: 24, textAlign: "center", flex: "none" }}>{i + 1}</span>)}
          <span style={{ width: 6 }} />
          <span style={{ width: 30, textAlign: "center", flex: "none" }}>R</span>
          <span style={{ width: 30, textAlign: "center", flex: "none" }}>H</span>
        </div>
        {row(usName, usLabel, usRuns, usHits, usColour, usTrim)}
        {row(themName, themLabel, themRuns, themHits, themColour, themTrim)}
      </div>
    </div>
  );
}

function Linescore({ usRuns, themRuns, usHits, themHits, currentInning, usLabel, themLabel, usName, themName, usColour, themColour, usTrim, themTrim }) {
  const cols = Math.max(usRuns.length, themRuns.length, currentInning);
  const [lookNow] = useLook();
  return (
    <GreenLinescore {...{ usRuns, themRuns, usHits, themHits, cols, usLabel, themLabel, usName, themName, usColour, themColour, usTrim, themTrim }}
      palette={lookNow.mode === "light" ? "green" : "dark"} />
  );
  // Name bar: main colour, with the second colour as trim along the bottom when the team has one (Dec 20, idea C).
  const barBg = (colour, trim) => {
    const c = colour || C.gold;
    return trim && trim !== colour ? `linear-gradient(to bottom, ${c} 0 62%, ${trim} 62% 100%)` : c;
  };
  const nameCell = (name, label, colour, trim) => (
    <td className="text-left px-2 py-1.5" style={{ color: C.text, fontSize: 12, fontFamily: "Inter", fontWeight: 600, maxWidth: 120 }}>
      <div className="flex items-center gap-1.5 min-w-0">
        <span data-testid="name-bar" style={{ width: 4, height: 16, borderRadius: 2, background: barBg(colour, trim), flexShrink: 0 }} />
        <span className="truncate">{(name && name.trim()) || label}</span>
      </div>
    </td>
  );
  return (
    <Card style={{ padding: 0 }}>
      <div className="overflow-x-auto">
        <table className="w-full text-center" style={{ fontFamily: "IBM Plex Mono" }}>
          <thead>
            <tr>
              <th className="text-left px-2 py-1.5" style={{ color: C.chalkDim, fontSize: 10 }}></th>
              {Array.from({ length: cols }).map((_, i) => (
                <th key={i} style={{ color: C.chalkDim, fontSize: 10 }} className="px-1.5 py-1.5">
                  {i + 1}
                </th>
              ))}
              <th style={{ color: C.textSoft, fontSize: 10 }} className="px-2 py-1.5">R</th>
              <th style={{ color: C.chalkDim, fontSize: 10 }} className="px-2 py-1.5">H</th>
            </tr>
          </thead>
          <tbody>
            <tr style={{ borderTop: `1px solid ${C.line}` }}>
              {nameCell(usName, usLabel, usColour, usTrim)}
              {Array.from({ length: cols }).map((_, i) => (
                <td key={i} style={{ color: C.chalk, fontSize: 12 }} className="px-1.5 py-1.5">
                  {usRuns[i] ?? ""}
                </td>
              ))}
              <td style={{ color: usColour || C.gold, fontSize: 13 }} className="px-2 py-1.5 font-semibold">
                {usRuns.reduce((a, b) => a + (b || 0), 0)}
              </td>
              <td style={{ color: C.chalkDim, fontSize: 12 }} className="px-2 py-1.5">{usHits}</td>
            </tr>
            <tr style={{ borderTop: `1px solid ${C.line}` }}>
              {nameCell(themName, themLabel, themColour, themTrim)}
              {Array.from({ length: cols }).map((_, i) => (
                <td key={i} style={{ color: C.chalk, fontSize: 12 }} className="px-1.5 py-1.5">
                  {themRuns[i] ?? ""}
                </td>
              ))}
              <td style={{ color: themColour || C.gold, fontSize: 13 }} className="px-2 py-1.5 font-semibold">
                {themRuns.reduce((a, b) => a + (b || 0), 0)}
              </td>
              <td style={{ color: C.chalkDim, fontSize: 12 }} className="px-2 py-1.5">{themHits}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </Card>
  );
}



/* ---------- Mini diamond per at-bat (Dec 24; lib/mini-diamond.mjs) ---------- */
// Lines from home = how far the batter got, filled = scored, red X = out, blue dot = sacrifice, dashed = walk.
function MiniDiamond({ g, size = 18, ink }) {
  const hit = ink || C.hitFg, idle = ink ? ink : C.border;
  const P = [[9, 16], [16, 9], [9, 2], [2, 9]]; // home, 1st, 2nd, 3rd
  const label = !g ? "" : g.kind === "out" ? g.outcome.toLowerCase() + ", out" : g.kind === "sac" ? "sacrifice" : `${g.outcome}${g.scored ? ", scored" : g.bases > 1 ? `, reached ${["", "1st", "2nd", "3rd"][g.bases] || ""}` : ""}`;
  return (
    <svg width={size} height={size} viewBox="0 0 18 18" role="img" aria-label={label} style={{ flex: "none" }}>
      {g && g.kind === "reach" && g.scored && <polygon points="9,16 16,9 9,2 2,9" style={{ fill: hit }} fillOpacity={g.outcome === "HR" ? 0.9 : 0.3} />}
      {[0, 1, 2, 3].map((k) => {
        const on = g && g.kind === "reach" && k < g.bases;
        const [x1, y1] = P[k], [x2, y2] = P[(k + 1) % 4];
        return (
          <line key={k} x1={x1} y1={y1} x2={x2} y2={y2} style={{ stroke: on ? hit : idle }} strokeWidth={on ? 2.2 : 1.4} strokeLinecap="round"
            strokeOpacity={on || ink ? 1 : 0.9} strokeDasharray={on && g.walk && k === 0 ? "2 2" : undefined} />
        );
      })}
      {g && g.kind === "out" && (
        <g style={{ stroke: ink || C.outFg }} strokeWidth="2" strokeLinecap="round">
          <line x1="6" y1="6" x2="12" y2="12" /><line x1="12" y1="6" x2="6" y2="12" />
        </g>
      )}
      {g && g.kind === "sac" && <circle cx="9" cy="9" r="2.6" style={{ fill: ink || C.otherFg }} />}
    </svg>
  );
}
function MiniDiamonds({ list, ink, max = 6 }) {
  if (!list || !list.length) return null;
  const shown = list.slice(-max);
  return (
    <span className="flex items-center shrink-0" style={{ gap: 3 }} data-testid="mini-diamonds">
      {list.length > max && <span style={{ color: ink || C.textFaint, fontFamily: "Inter", fontSize: 10 }}>+{list.length - max}</span>}
      {shown.map((g, i) => <MiniDiamond key={i} g={g} ink={ink} />)}
    </span>
  );
}

/* ---------- Live batting order, current batter highlighted ---------- */
// look = sideLook(team brand). When the team has a second colour (Jamie, Dec 20, ideas B + C): the title
// and the order numbers use it. The card's stripe comes from the theme (CARD_BG).
function BattingOrderList({ title, players, currentIdx, logo, onSelect, look, atBats }) {
  const trim = look && look.trim && look.trim !== look.colour ? look.trim : null;
  return (
    <div>
      <div className="flex items-center gap-2 mb-1">
        {logo && <img src={logo.url} alt="" className="w-6 h-6 rounded object-cover shrink-0" />}
        <Eyebrow colour={trim}>{title}</Eyebrow>
      </div>
      <Card style={{ padding: 0, position: "relative", overflow: "hidden" }}>
        {logo && (
          <img
            src={logo.url}
            alt=""
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", opacity: 0.16 }}
          />
        )}
        <div style={{ position: "relative" }}>
          {players.length === 0 ? (
            <div style={{ color: C.chalkDim, fontFamily: "Inter" }} className="text-xs px-3 py-3 text-center">
              No lineup entered yet — add one from the Lineup screen (Opposition tab).
            </div>
          ) : (
            players.map((p, i) => {
              const isCurrent = i === currentIdx;
              const Tag = onSelect ? "button" : "div";
              return (
                <Tag
                  key={p.id}
                  onClick={onSelect ? () => onSelect(p, i) : undefined}
                  style={{
                    borderTop: i > 0 ? "1px solid " + C.border : "none",
                    background: isCurrent ? C.rowOn : "transparent",
                  }}
                  className="w-full flex items-center gap-3 px-4 py-3 text-left"
                >
                  {/* Scorebook look (Dec 24): order number in a small tile; filled with the team colour for the batter */}
                  <span
                    style={{
                      width: 26, height: 26, borderRadius: 6, flex: "none", display: "inline-flex", alignItems: "center", justifyContent: "center",
                      background: isCurrent ? BOARD_ACCENT : "transparent", border: "1px solid " + (isCurrent ? BOARD_ACCENT : C.border),
                      color: isCurrent ? INK_ON_GOLD : trim || C.textMuted, fontFamily: DISPLAY_FONT, fontWeight: 700, fontSize: 17,
                    }}
                  >
                    {i + 1}
                  </span>
                  <span
                    style={{ color: isCurrent ? BOARD_ACCENT : C.text, fontFamily: "Inter" }}
                    className={`text-[15px] ${isCurrent ? "font-semibold" : "font-medium"}`}
                  >
                    {p.name} #{p.number}
                  </span>
                  <span style={{ color: C.textFaint, fontFamily: "Inter" }} className="text-xs">
                    {p.pos}
                  </span>
                  {atBats && atBats[p.id] && atBats[p.id].length > 0 && (
                    <span className="ml-auto"><MiniDiamonds list={atBats[p.id]} /></span>
                  )}
                  {isCurrent && (
                    <span style={{ color: BOARD_ACCENT, fontFamily: "Inter" }} className={`text-xs ${atBats && atBats[p.id] && atBats[p.id].length ? "" : "ml-auto"}`}>
                      at bat
                    </span>
                  )}
                </Tag>
              );
            })
          )}
        </div>
      </Card>
    </div>
  );
}



/* ---------- App ---------- */


// Keeps a crash inside Scrimmage from blanking the host app: shows the message and an Exit.
class ScrimmageBoundary extends React.Component {
  constructor(props) { super(props); this.state = { err: null }; }
  static getDerivedStateFromError(err) { return { err }; }
  componentDidCatch(err) { console.error("Scrimmage crashed:", err); }
  render() {
    if (!this.state.err) return this.props.children;
    return (
      <div style={{ background: PAGE_BG }} className="fixed inset-0 z-[100] overflow-y-auto px-3 py-4 no-print">
        <div className="max-w-md mx-auto flex flex-col gap-3">
          <ScreenHeader title="Scrimmage" onBack={this.props.onExit} backLabel="Exit" />
          <Card>
            <div style={{ color: C.text, fontFamily: "Inter" }} className="text-base">This screen couldn't load. Screenshot this and send it over so it can be fixed:</div>
            <div style={{ color: C.outFg, fontFamily: "IBM Plex Mono" }} className="text-sm mt-2 break-words">
              {String(this.state.err && this.state.err.message ? this.state.err.message : this.state.err).slice(0, 300)}
            </div>
          </Card>
        </div>
      </div>
    );
  }
}
function ScrimmageRoot({ onExit }) {
  return (
    <ScrimmageBoundary onExit={onExit}>
      <ScrimmageInner onExit={onExit} />
    </ScrimmageBoundary>
  );
}

// Colour redesign (Dec 15): 12 bright colours as round swatches, a live jersey preview, a working
// second colour (trim + away side) that can be cleared, and Reset to gold. No hex box any more.
// title / owner let the same picker serve leagues, tournaments and Basepath (Dec 16): owner is "team",
// "league", "tournament" or "profile" and only changes the wording.
// Fold (Jamie, Dec 20): long pickers (team colours, Look & skins) start closed as one row that shows what's set.
// Tap the row to open the full picker; Done or the row closes it. This phone remembers open / closed per picker.
function useFold(id) {
  const key = "dhq.fold." + id;
  const [open, setOpenState] = useState(() => {
    try { return typeof localStorage !== "undefined" && localStorage.getItem(key) === "1"; } catch { return false; }
  });
  const setOpen = (v) => {
    setOpenState(v);
    try { localStorage.setItem(key, v ? "1" : "0"); } catch { /* not saved; fine */ }
  };
  return [open, setOpen];
}
function FoldRow({ title, summary, open, onToggle, testId }) {
  return (
    <button
      type="button"
      onClick={() => onToggle(!open)}
      aria-expanded={open}
      data-testid={testId}
      style={{ width: "100%", minHeight: 52, background: "transparent", color: C.text, fontFamily: "Inter", textAlign: "left" }}
      className="flex items-center justify-between gap-3"
    >
      <span className="min-w-0 flex-1">
        {title && <span style={{ fontWeight: 600, fontSize: 16 }} className="block">{title}</span>}
        <span style={{ color: title ? C.chalkDim : C.text, fontSize: title ? 13 : 15, fontWeight: title ? 400 : 600 }} className="flex items-center gap-2 min-w-0">
          {summary}
        </span>
      </span>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ color: C.textFaint, flexShrink: 0, transform: open ? "rotate(90deg)" : "none", transition: "transform 0.15s" }}>
        <path d="M9 5l7 7-7 7" />
      </svg>
    </button>
  );
}
// A whole card that folds to one row: its title and a line saying what's set (Jamie, Dec 30: "league setup needs
// attention"; the tab was about 12 cards and 3,500 px on a phone). Tap the row to open or close it; the phone
// remembers each one (dhq.fold.<id>). forceOpen: something inside needs the user now (a team waiting to be
// approved, nothing set up yet), so it shows open whatever was saved.
function FoldCard({ id, title, summary, forceOpen = false, children }) {
  const [saved, setOpen] = useFold(id);
  const open = forceOpen || saved;
  return (
    <Card style={open ? undefined : { paddingTop: 10, paddingBottom: 10 }}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        data-testid={"fold-" + id}
        style={{ width: "100%", minHeight: 44, background: "transparent", fontFamily: "Inter", textAlign: "left" }}
        className="flex items-center justify-between gap-3"
      >
        <span className="min-w-0 flex-1">
          <span style={{ color: C.trim, letterSpacing: "0.16em" }} className="block text-xs font-semibold uppercase">{title}</span>
          {!open && summary ? <span style={{ color: C.chalk, fontSize: 14 }} className="block truncate mt-0.5">{summary}</span> : null}
        </span>
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ color: C.textFaint, flexShrink: 0, transform: open ? "rotate(90deg)" : "none", transition: "transform 150ms" }}>
          <path d="M9 5l7 7-7 7" />
        </svg>
      </button>
      {open && <div className="mt-1">{children}</div>}
    </Card>
  );
}
function FoldDone({ onClose }) {
  return (
    <button type="button" onClick={() => onClose(false)} style={{ ...SCREEN_CARD, width: "100%", minHeight: 48, borderRadius: 14, color: C.text, fontFamily: "Inter", fontWeight: 600, fontSize: 15 }} className="mt-3">
      Done
    </button>
  );
}

// Skin shop (Dec 22). Each app registers how to buy and claim (Cloud Functions) and which free picks are
// waiting; ownership itself comes from lib/look.mjs (users/{uid}.skins, set by each app from the user doc).
// shop = { signedIn, buy(type, id) -> Promise, claim(perk, id) -> Promise, perks: { coachPack, coachSkin, playerSkin } }
let skinShop = { signedIn: false, buy: null, claim: null, perks: {} };
const skinShopListeners = new Set();
function setSkinShop(next) {
  skinShop = { ...skinShop, ...next };
  skinShopListeners.forEach((fn) => fn(skinShop));
}
function useSkinShop() {
  const [own, setOwn] = useState(getSkinOwnership);
  const [shop, setShop] = useState(skinShop);
  useEffect(() => {
    const offOwn = onSkinOwnership((o) => setOwn(o));
    const onShop = (x) => setShop(x);
    skinShopListeners.add(onShop);
    return () => { offOwn(); skinShopListeners.delete(onShop); };
  }, []);
  return [own, shop];
}

const LockIcon = ({ size = 14 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
);

// What a locked skin offers: buy the pack, buy just the skin, or use a free pick the person has waiting.
function SkinOffer({ id, own, shop, onClose, onOwned }) {
  const pack = SKIN_PACKS.find((p) => p.id === packOfSkin(id));
  const skin = ALL_SKINS.find((k) => k.id === id);
  const [busy, setBusy] = useState(null);
  const [err, setErr] = useState(null);
  const [look] = useLook();
  const run = async (key, fn) => {
    setBusy(key); setErr(null);
    try { await fn(); } catch (e) { setErr((e && e.message) || "Something went wrong. Try again."); setBusy(null); }
  };
  const btn = (primary) => ({
    width: "100%", minHeight: 48, borderRadius: 12, fontFamily: "Inter", fontWeight: 600, fontSize: 15,
    background: primary ? C.accent : C.control, color: primary ? C.inkOnAccent : C.text, border: `1px solid ${primary ? C.accent : C.border}`,
  });
  const perks = shop.perks || {};
  const freeSkinPerk = perks.coachSkin ? "coachSkin" : perks.playerSkin ? "playerSkin" : null;
  return (
    <div data-testid="skin-offer" style={{ ...SCREEN_CARD, borderRadius: 14, padding: 12 }} className="mb-3 flex flex-col gap-2">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" style={{ width: 64, height: 64, borderRadius: 10, flexShrink: 0, background: `url("${skinTileUrl(id, look.mode)}") center / 130px`, border: "1px solid " + C.border }} />
        <div className="min-w-0">
          <div style={{ color: C.text, fontFamily: "Inter", fontWeight: 700, fontSize: 16 }}>{skin ? skin.name : id}</div>
          <div style={{ color: C.textMuted, fontFamily: "Inter", fontSize: 13 }}>{pack ? pack.name + " pack" : ""}</div>
        </div>
      </div>
      {!shop.signedIn || !shop.buy ? (
        <div style={{ color: C.textMuted, fontFamily: "Inter", fontSize: 14 }}>Sign in to get this skin.</div>
      ) : (
        <>
          {perks.coachPack && (
            <button type="button" disabled={!!busy} style={btn(true)} onClick={() => run("perkPack", async () => { await shop.claim("coachPack", pack.id); onOwned(); })}>
              {busy === "perkPack" ? "Adding…" : `Use my free pack: ${pack.name}`}
            </button>
          )}
          {freeSkinPerk && (
            <button type="button" disabled={!!busy} style={btn(!perks.coachPack)} onClick={() => run("perkSkin", async () => { await shop.claim(freeSkinPerk, id); onOwned(); })}>
              {busy === "perkSkin" ? "Adding…" : "Use my free skin on this one"}
            </button>
          )}
          <button type="button" disabled={!!busy} style={btn(!perks.coachPack && !freeSkinPerk)} onClick={() => run("pack", () => shop.buy("pack", pack.id))}>
            {busy === "pack" ? "Opening checkout…" : `Get the ${pack.name} pack (5 skins) · $${SKIN_PRICES.pack}`}
          </button>
          <button type="button" disabled={!!busy} style={btn(false)} onClick={() => run("skin", () => shop.buy("skin", id))}>
            {busy === "skin" ? "Opening checkout…" : `Get just this skin · $${SKIN_PRICES.skin}`}
          </button>
          <div style={{ color: C.textFaint, fontFamily: "Inter", fontSize: 12 }}>One-time purchase, yours to keep, on this account. Prices in CAD.</div>
        </>
      )}
      {err && <div style={{ color: C.foul, fontFamily: "Inter", fontSize: 13 }}>{err}</div>}
      <button type="button" onClick={onClose} style={{ color: C.textMuted, fontFamily: "Inter", fontSize: 14, minHeight: 40 }}>Not now</button>
    </div>
  );
}

// Back from a skin checkout (Dec 24): Stripe returns with ?skin=bought&skinId=… or ?skin=cancelled.
// Shows a short notice, then tidies the address bar. The skin itself unlocks when the webhook lands (seconds).
function readSkinReturn() {
  if (typeof window === "undefined") return null;
  const q = new URLSearchParams(window.location.search);
  const st = q.get("skin");
  if (st !== "bought" && st !== "cancelled") return null;
  return { status: st, id: q.get("skinId") || "" };
}
function SkinCheckoutNotice() {
  const [ret, setRet] = useState(readSkinReturn);
  const [own, setOwn] = useState(getSkinOwnership);
  useEffect(() => onSkinOwnership((o) => setOwn(o)), []);
  useEffect(() => {
    if (!ret) return undefined;
    try {
      const u = new URL(window.location.href);
      u.searchParams.delete("skin"); u.searchParams.delete("skinId");
      window.history.replaceState(null, "", u.pathname + (u.search ? u.search : "") + u.hash);
    } catch (e) { /* leave the address as is */ }
    const t = setTimeout(() => setRet(null), 9000);
    return () => clearTimeout(t);
  }, [ret]);
  if (!ret || !SKINS_ON) return null;
  const isPack = SKIN_PACKS.some((p) => p.id === ret.id);
  const name = isPack ? (SKIN_PACKS.find((p) => p.id === ret.id) || {}).name + " pack" : (ALL_SKINS.find((k) => k.id === ret.id) || {}).name || "Your skin";
  const landed = isPack ? ownsPackIn(own, ret.id) : ownsSkinIn(own, ret.id);
  const msg = ret.status === "cancelled"
    ? "Checkout cancelled. Nothing was charged."
    : landed
      ? `${name} added! Pick it in Light mode & skins.`
      : `Payment received. ${name} will unlock in a few seconds.`;
  return (
    <div role="status" data-testid="skin-notice" onClick={() => setRet(null)}
      style={{ position: "fixed", left: 12, right: 12, bottom: 16, zIndex: 300, borderRadius: 14, padding: "12px 14px",
        background: ret.status === "cancelled" ? C.control : C.accent, color: ret.status === "cancelled" ? C.text : C.inkOnAccent,
        border: "1px solid " + (ret.status === "cancelled" ? C.border : C.accent), fontFamily: "Inter", fontWeight: 600, fontSize: 15,
        boxShadow: "0 6px 24px rgba(0,0,0,0.35)", maxWidth: 480, margin: "0 auto" }}>
      {msg}
    </div>
  );
}

// Look picker (Jamie, Dec 20). PREVIEW ONLY on staging: any skin can be tried, nothing is bought, and the choices
// are saved on this phone only. Mode is one switch for the phone; each area has its own skin for dark and for light,
// so picking here sets the skin for the chosen area in the mode that is on. "None" = the plain page.
function LookPicker({ area: startArea }) {
  const [look, setLook, liveArea] = useLook();
  const [own, shop] = useSkinShop();
  const [offer, setOffer] = useState(null); // locked skin id being offered
  const [area, setArea] = useState(startArea || liveArea || "coach");
  const mode = look.mode;
  const chosenRaw = look.skins[area][mode];
  const chosen = chosenRaw && ownsSkinIn(own, chosenRaw) ? chosenRaw : null; // a preview pick that isn't owned shows as None
  const pick = (id) => setLook((l) => withSkin(l, area, mode, id));
  // Selected tile (Jamie, Dec 24: the ring was hard to see on busy skins): a thick ring in the text colour with a
  // page-coloured gap, so it stands out from any pattern, plus a check badge (added on the tile itself).
  const sw = (on) => ({
    width: "100%",
    aspectRatio: "1 / 1",
    borderRadius: 10,
    border: on ? `2px solid ${C.bg}` : `1px solid ${C.border}`,
    outline: on ? `3px solid ${C.text}` : "none",
    outlineOffset: 0,
    boxShadow: on ? `0 0 0 5px ${C.bg}` : "none",
    padding: 0,
    cursor: "pointer",
  });
  const name = (id) => (ALL_SKINS.find((k) => k.id === id) || {}).name || "None";
  const areaName = (LOOK_AREAS.find((a) => a.id === area) || {}).name;
  const [open, setOpen] = useFold("look");
  const showingRaw = SKINS_ON ? look.skins[liveArea || area][mode] : null;
  const showing = showingRaw && ownsSkinIn(own, showingRaw) ? showingRaw : null;
  const perks = shop.perks || {};
  const freeWaiting = perks.coachPack ? "You have a free skin pack to pick: tap any locked skin." : perks.coachSkin || perks.playerSkin ? "You have a free skin to pick: tap any locked skin." : null;
  const foldTitle = SKINS_ON ? "Light mode & skins" : "Light mode";
  const summary = (
    <>
      {showing && <span aria-hidden="true" style={{ width: 22, height: 22, borderRadius: 6, flexShrink: 0, background: `url("${skinThumbUrl(showing)}") center / cover`, border: "1px solid " + C.border }} />}
      <span className="truncate">{mode === "light" ? "Light" : "Dark"}{SKINS_ON ? " · " + (showing ? name(showing) : "No skin") : ""}</span>
    </>
  );
  if (!open) return <div data-testid="look-picker"><FoldRow title={foldTitle} summary={summary} open={false} onToggle={setOpen} testId="look-fold" /></div>;
  return (
    <div data-testid="look-picker">
      <FoldRow title={foldTitle} summary={summary} open onToggle={setOpen} testId="look-fold" />
      <div className="mt-3" />
      <Eyebrow>Mode</Eyebrow>
      <div className="mb-4" data-testid="look-mode">
        <SegButtons options={[{ v: "dark", l: "Dark" }, { v: "light", l: "Light" }]} value={mode} onChange={(v) => setLook({ mode: v })} />
      </div>
      {!SKINS_ON ? <FoldDone onClose={setOpen} /> : <>
      <Eyebrow>Skin for</Eyebrow>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }} className="mb-2" data-testid="look-area">
        {LOOK_AREAS.map((a) => {
          const on = a.id === area;
          return (
            <button
              key={a.id}
              onClick={() => setArea(a.id)}
              aria-pressed={on}
              style={{ minHeight: 44, borderRadius: 12, fontFamily: "Inter", fontWeight: 600, fontSize: 14, background: on ? C.accent : C.control, color: on ? C.inkOnAccent : C.chalk, border: `1px solid ${on ? C.accent : C.border}` }}
            >
              {a.name}
            </button>
          );
        })}
      </div>
      <div style={{ color: C.chalkDim, fontFamily: "Inter" }} className="text-xs mb-3">
        {areaName}: dark skin {name(look.skins[area].dark)}, light skin {name(look.skins[area].light)}. You're picking the {mode} skin; switch Mode to pick the other.
      </div>
      <button
        onClick={() => pick(null)}
        aria-pressed={!chosen}
        style={{ background: C.control, color: C.chalk, border: !chosen ? `3px solid ${C.text}` : `1px solid ${C.border}`, borderRadius: 12, fontFamily: "Inter", minHeight: 44 }}
        className="w-full text-sm font-semibold mb-3"
      >
        None (plain)
      </button>
      {freeWaiting && (
        <div style={{ background: C.accent, color: C.inkOnAccent, fontFamily: "Inter", fontWeight: 600, fontSize: 14, borderRadius: 12, padding: "10px 12px" }} className="mb-3">{freeWaiting}</div>
      )}
      {SKIN_PACKS.map((p) => {
        const packOwned = ownsPackIn(own, p.id);
        const starter = STARTER_PACKS.includes(p.id);
        return (
          <div key={p.id} className="mb-3">
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <div style={{ color: C.chalk, fontFamily: "Inter" }} className="text-sm font-semibold truncate">{p.name}</div>
              <div style={{ color: starter || packOwned ? C.textMuted : C.text, fontFamily: "Inter", fontSize: 12, fontWeight: 600 }} className="shrink-0">
                {starter ? "Free" : packOwned ? "Yours" : `Pack $${SKIN_PRICES.pack}`}
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: 8 }}>
              {p.skins.map((k) => {
                const has = ownsSkinIn(own, k.id);
                return (
                  <button
                    key={k.id}
                    onClick={() => (has ? (pick(k.id), setOffer(null)) : setOffer(offer === k.id ? null : k.id))}
                    aria-label={has ? k.name : k.name + " (locked)"}
                    aria-pressed={chosen === k.id}
                    title={k.name}
                    data-locked={has ? undefined : "1"}
                    style={{ ...sw(chosen === k.id || offer === k.id), position: "relative", background: `url("${skinThumbUrl(k.id)}") center / cover`, overflow: "hidden" }}
                  >
                    {!has && (
                      <span style={{ position: "absolute", inset: 0, background: "rgba(0,0,0,0.45)", color: "#F2EEE3", display: "flex", alignItems: "center", justifyContent: "center" }}>
                        <LockIcon />
                      </span>
                    )}
                    {has && chosen === k.id && (
                      <span data-testid="skin-check" aria-hidden="true" style={{ position: "absolute", right: 3, bottom: 3, width: 20, height: 20, borderRadius: 999, background: C.text, color: C.bg, display: "flex", alignItems: "center", justifyContent: "center", boxShadow: "0 1px 3px rgba(0,0,0,0.5)" }}>
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
            {offer && packOfSkin(offer) === p.id && (
              <div className="mt-2">
                <SkinOffer id={offer} own={own} shop={shop} onClose={() => setOffer(null)} onOwned={() => { pick(offer); setOffer(null); }} />
              </div>
            )}
          </div>
        );
      })}
      <div style={{ color: C.chalkDim, fontFamily: "Inter" }} className="text-xs">
        Ballpark is free for everyone. Locked skins can be bought one at a time or as a pack, and stay on your account. Your skin shows only on your screens.
      </div>
      <FoldDone onClose={setOpen} />
      </>}
    </div>
  );
}

function TeamColoursPicker({ brand, onPick, onReset, onClearSecondary, saveState, error, teamName, title = "Team colours", owner = "team" }) {
  const ownerWord = { team: "your team", league: "your league", tournament: "your tournament", profile: "your profile" }[owner] || "your team";
  const [which, setWhich] = useState("primary");
  const current = (brand && brand[which]) || null;
  // Light mode darkens team colours to read on cream (Dec 20), so swatches are split: dark mode top-left,
  // light mode bottom-right. The jersey preview shows the mode that is on.
  const [look] = useLook();
  const inMode = (hex) => (hex ? modeColours(hex)[look.mode === "light" ? "light" : "dark"] : null);
  const paint = (hex) => (hex ? splitSwatch(hex) : "transparent");
  const main = inMode(brand && brand.primary) || BOARD_ACCENT;
  const second = inMode(brand && brand.secondary);
  const label = { primary: "Main", secondary: "Second" };
  const nameOf = (hex) => (UNIFORM_COLOURS.find((c) => c.hex === hex) || {}).name || (hex ? "Custom" : "None");
  const [open, setOpen] = useFold("colours-" + owner);
  const dot = (bg) => <span aria-hidden="true" style={{ width: 20, height: 20, borderRadius: 999, flexShrink: 0, background: bg, boxShadow: "inset 0 0 0 1px " + C.border }} />;
  const summary = (
    <>
      {dot(brand && brand.primary ? paint(brand.primary) : BOARD_ACCENT)}
      {brand && brand.secondary && dot(paint(brand.secondary))}
      <span className="truncate">{(brand && brand.primary) ? nameOf(brand.primary) : "Gold (default)"}{brand && brand.secondary ? " / " + nameOf(brand.secondary) : ""}</span>
    </>
  );
  const row = <FoldRow title={title} summary={summary} open={open} onToggle={setOpen} testId={"colours-fold-" + owner} />;
  if (!open) return <div className={title ? "mt-4" : "mt-1"}>{row}</div>;
  return (
    <div className={title ? "mt-4" : "mt-1"}>
      {row}
      <div className="mb-3" />
      {/* Live preview: main colour like a jersey, second colour as the trim */}
      <div
        aria-hidden="true"
        style={{ background: main, borderRadius: 16, overflow: "hidden", border: "1px solid rgba(255,255,255,0.18)" }}
        className="mb-3"
      >
        <div style={{ color: inkFor(main), fontFamily: DISPLAY_FONT, fontWeight: 700, fontSize: 22, letterSpacing: "0.04em" }} className="px-4 pt-3 pb-2 uppercase truncate">
          {teamName || ownerWord.replace("your", "Your")}
        </div>
        <div style={{ height: 8, background: second || "transparent", borderTop: second ? "none" : "1px dashed " + inkFor(main) + "55" }} />
      </div>
      <div className="flex gap-2 mb-3" role="group" aria-label="Which colour">
        {["primary", "secondary"].map((w) => {
          const on = which === w;
          const sw = brand && brand[w];
          return (
            <button
              key={w}
              type="button"
              aria-pressed={on}
              onClick={() => setWhich(w)}
              style={{ flex: 1, minHeight: 56, borderRadius: 16, background: C.card, color: C.text, border: on ? "2px solid " + C.text : "1px solid " + C.border, fontFamily: "Inter" }}
              className="flex items-center gap-3 px-3 text-left"
            >
              <span style={{ width: 28, height: 28, borderRadius: 999, background: paint(sw), border: sw ? "2px solid rgba(255,255,255,0.4)" : "1.5px dashed " + C.chalkDim }} className="shrink-0" />
              <span className="min-w-0">
                <span style={{ fontWeight: 600, fontSize: 15 }} className="block">{label[w]}</span>
                <span style={{ color: C.chalkDim, fontSize: 12 }} className="block truncate">{w === "primary" && !sw ? "Gold (default)" : nameOf(sw)}</span>
              </span>
            </button>
          );
        })}
      </div>
      <div style={{ color: C.chalkDim, fontFamily: "Inter" }} className="text-xs mb-3 flex items-center gap-2">
        <span aria-hidden="true" style={{ width: 18, height: 18, borderRadius: 999, flexShrink: 0, background: "linear-gradient(135deg, #2A2D34 0 50%, #F3ECDB 50% 100%)", boxShadow: "inset 0 0 0 1px " + C.border }} />
        Split colours change in light mode: dark mode top left, light mode bottom right. Light mode deepens them so they read on cream.
      </div>
      <div className="grid grid-cols-4 gap-x-2 gap-y-3" role="group" aria-label={label[which] + " colour choices"}>
        {UNIFORM_COLOURS.map((c) => {
          const on = current === c.hex;
          return (
            <button
              key={c.hex}
              type="button"
              aria-pressed={on}
              aria-label={c.name}
              onClick={() => onPick(which, c.hex)}
              style={{ minHeight: 76, background: "transparent", fontFamily: "Inter" }}
              className="flex flex-col items-center justify-start gap-1"
            >
              <span
                style={{ width: 52, height: 52, borderRadius: 999, background: splitSwatch(c.hex), boxShadow: on ? "0 0 0 3px " + C.bg + ", 0 0 0 5px " + C.text : "inset 0 0 0 1px rgba(255,255,255,0.2)" }}
                className="flex items-center justify-center"
              >
                {on && (
                  <span style={{ width: 30, height: 30, borderRadius: 999, background: "rgba(0,0,0,0.55)" }} className="flex items-center justify-center">
                    <Check size={20} strokeWidth={3} style={{ color: "#FFFFFF" }} />
                  </span>
                )}
              </span>
              <span style={{ color: on ? C.text : C.chalkDim, fontSize: 12, fontWeight: on ? 600 : 400 }}>{c.name}</span>
            </button>
          );
        })}
      </div>
      <div className="flex gap-2 mt-3">
        {which === "secondary" && second && onClearSecondary && (
          <button
            type="button"
            onClick={onClearSecondary}
            style={{ ...SCREEN_CARD, flex: 1, minHeight: 52, borderRadius: 16, color: C.text, fontFamily: "Inter", fontWeight: 600, fontSize: 15 }}
          >
            No second colour
          </button>
        )}
        {which === "primary" && brand && brand.primary && (
          <button
            type="button"
            onClick={onReset}
            style={{ ...SCREEN_CARD, flex: 1, minHeight: 52, borderRadius: 16, color: C.text, fontFamily: "Inter", fontWeight: 600, fontSize: 15 }}
          >
            Reset to gold
          </button>
        )}
      </div>
      <div style={{ color: C.chalkDim, fontFamily: "Inter" }} className="text-xs mt-2">
        {saveState === "saving"
          ? "Saving…"
          : saveState === "error"
            ? <span style={{ color: C.outFg }}>{error}</span>
            : saveState === "saved"
              ? "Saved to " + ownerWord + "."
              : which === "primary"
                ? "The main colour is used across the app for " + ownerWord + "."
                : "The second colour is the trim beside your main colour."}
      </div>
      <FoldDone onClose={setOpen} />
    </div>
  );
}


export { FoldCard, TeamColoursPicker, LookPicker, ModeToggle, setSkinShop, SkinCheckoutNotice, MiniDiamond, MiniDiamonds, sideThemeStyle, useLook, useLookArea, applyLookAndTheme, PAGE_BG, C, getThemeHex, installTheme, setThemeColours, useBrand, SCREEN_CARD, CARD_BG, DISPLAY_FONT, INK_ON_GOLD, FONT_IMPORT, OUTCOME_DEFS, OUTCOME_MAP, NO_LOCATION_CODES, EMPTY_STAT, fcOptions, applyOutcome, applyToStatLine, bumpRun, Eyebrow, Card, ScreenHeader, SegButtons, DoneButton, ScrimmageRoot, RUNNER_REQUIRED_CODES, OUTCOME_STYLE, OutcomeButtons, DIAMOND_HQ_PLATE_LOGO, FieldBackground, BOARD_VB, BOARD_ACCENT, boardPct, BaseDiamond, Linescore, BattingOrderList };
