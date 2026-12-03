import { ratingGameSet } from "./lib/rating-xbs.mjs";
/* Slowpitch Player Rating and Roster System — pure engine (no React, no Firestore).
   Numbers come from the "Slowpitch Player Rating and Roster System v2" doc, rev 41.
   Every value marked PROVISIONAL in that doc lives in the constants below so a
   change is one edit here. Keep this file free of imports. */

export const LEVELS = ["E", "D", "C", "B", "A"]; // E = lowest, A = highest

export const POINTS = {
  DP: -0.5,
  OUT: -0.25, // K, FO, GO, LO, PO, FC, SF, SH
  E: 0.0,
  "1B": 0.2,
  BUNT: 0.2,
  BB: 0.3,
  "2B": 0.4,
  "3B": 0.6,
  HR: 0.7,
  RBI: 0.3,
  GSB: 0.1, // grand slam bonus, 4-RBI home run only
  ADR: 0.1, // batter, per runner who takes an extra base on his play
  XBS: 0.1, // runner, extra base
};

export const WINDOW_PA = 80;
export const LOCK_PA = 40;
export const FLAG_PA = 20;
export const OUTLEVELED_MARGIN = 0.35; // outleveled line = division average + 0.35
export const CORE_FLOOR = 0.05;
export const OVERMATCHED_CEIL = 0.04;
export const NEW_PLAYER_OFFSET = -0.05;
export const MOVE_UP_PER_DIVISION = -0.15;
export const DROP_DOWN_PER_DIVISION = 0.2;
export const TEAM_CAP_OFFSET = 0.08;
export const BUMP_LINE_OFFSET = 0.15;
export const HIGHER_DIVISION_BUMP_LINE = 0.2;
export const BUMP_PLAYERS_ALLOWED = 2;

export const DIVISION_AVG = { E: 0.1, D: 0.15, C: 0.2, B: 0.25, A: 0.3 };

const r2 = (n) => Math.round(n * 100) / 100;
const r3 = (n) => Math.round(n * 1000) / 1000;

export function isLevel(l) {
  return LEVELS.includes(l);
}
export function levelIndex(l) {
  return LEVELS.indexOf(l);
}

/* ---------- per-play capture ---------- */

const OUT_CODES = ["K", "FO", "GO", "LO", "PO", "FC", "SF", "SH"];

/* Build the ledger entry for one plate appearance from what the scoring
   screen already knows. `moves` is applyOutcome's [{id,to}] list, `scorers`
   the runners credited with a run (after any inning run cap), both including
   the batter on a home run. Manual extra-base advances that happen after the
   play are added later with addExtraBase(). */
export function buildPaEntry({ outcome, batterId, moves = [], scorers = [], gameId = null, ts = null }) {
  const runnersAdvanced = moves.filter((m) => m.id !== batterId && m.to < 4).length;
  const rbi = outcome === "E" ? 0 : scorers.length;
  // A productive out that moves a runner up without scoring anyone earns ADR.
  // Hits move runners one base as the standard result, so no ADR there —
  // ADR on a hit only comes from a manual extra base.
  const productiveOut = outcome === "SH" || outcome === "SF" || outcome === "GO" || outcome === "FC";
  const adr = productiveOut && rbi === 0 ? runnersAdvanced : 0;
  return { id: batterId, outcome, rbi, adr, xbs: [], gameId, ts };
}

/* A runner took an extra base by hand. Credit the last plate appearance:
   the runner gets XBS, the batter gets ADR unless it was an error play. */
export function addExtraBase(entry, runnerId) {
  if (!entry) return entry;
  const xbs = [...(entry.xbs || []), runnerId];
  const adr = entry.outcome === "E" ? entry.adr || 0 : (entry.adr || 0) + 1;
  return { ...entry, xbs, adr };
}

/* ---------- scoring ---------- */

export function baseOutcomePoints(outcome) {
  if (outcome === "DP") return POINTS.DP;
  if (outcome === "E") return POINTS.E;
  if (OUT_CODES.includes(outcome)) return POINTS.OUT;
  if (outcome in POINTS) return POINTS[outcome];
  return 0;
}

/* Batter-side points for one plate appearance. */
export function paPoints(pa) {
  if (!pa || pa.outcome === "ADV") return 0;
  let pts = baseOutcomePoints(pa.outcome);
  const rbi = pa.outcome === "E" ? 0 : pa.rbi || 0;
  pts += rbi * POINTS.RBI;
  if (pa.outcome === "HR" && rbi === 4) pts += POINTS.GSB;
  // Never stack ADR and RBI on the same play: ADR only counts when no run
  // was driven in. On an RBI play the extra-base mover earns XBS only.
  if (rbi === 0) pts += (pa.adr || 0) * POINTS.ADR;
  return r3(pts);
}

/* Rating over a player's ledger. `entries` is every ledger entry for the
   division+pool in play order (all players); `playerId` picks his own.
   Returns { rating, pa, counted, missing, points, xbsPoints, start }. */
export function ratingFor(entries, playerId, level, opts = {}) {
  const start = opts.start != null ? opts.start : newPlayerValue(level);
  const mine = entries.filter((e) => e.id === playerId && e.outcome !== "ADV");
  const counted = mine.slice(-WINDOW_PA);
  // A courtesy runner who never batted still gets his extra-base credit (lib/rating-xbs.mjs).
  const gameSet = ratingGameSet(entries, playerId, counted);
  let points = 0;
  counted.forEach((e) => {
    points += paPoints(e);
  });
  // Runner bonuses from the same games as the counted plate appearances.
  let xbsPoints = 0;
  entries.forEach((e) => {
    if (!e.xbs || !gameSet.has(e.gameId)) return;
    e.xbs.forEach((rid) => {
      if (rid === playerId) xbsPoints += POINTS.XBS;
    });
  });
  const missing = Math.max(0, WINDOW_PA - counted.length);
  const rating = (points + xbsPoints + start * missing) / WINDOW_PA;
  return {
    rating: r3(rating),
    pa: mine.length,
    counted: counted.length,
    missing,
    points: r3(points),
    xbsPoints: r3(xbsPoints),
    start,
  };
}

/* ---------- divisions ---------- */

export function divisionAvg(level) {
  return DIVISION_AVG[level];
}
export function newPlayerValue(level) {
  return r2(DIVISION_AVG[level] + NEW_PLAYER_OFFSET);
}
export function outleveledLine(level) {
  return level === "A" ? null : r2(DIVISION_AVG[level] + OUTLEVELED_MARGIN);
}

/* "outleveled" | "core" | "overmatched". `realPA` gates the status lock:
   a status only becomes binding after LOCK_PA real plate appearances. */
export function statusFor(rating, level, realPA = 0) {
  const line = outleveledLine(level);
  let status = "core";
  if (line != null && rating >= line) status = "outleveled";
  else if (level !== "E" && rating <= OVERMATCHED_CEIL) status = "overmatched";
  return { status, locked: realPA >= LOCK_PA };
}

/* ---------- roster value ---------- */

export const clampRating = (r) => Math.min(1, Math.max(0, r));

/* A rated player's value in a target division, moving up or down from the
   division where the rating was earned. */
export function rosterValue(rating, fromLevel, toLevel) {
  const steps = levelIndex(toLevel) - levelIndex(fromLevel);
  if (steps === 0) return r2(clampRating(rating));
  if (steps > 0) return r2(clampRating(rating + steps * MOVE_UP_PER_DIVISION));
  return r2(clampRating(rating + -steps * DROP_DOWN_PER_DIVISION));
}

/* An unrated player's starting value. `highestPlayed` is the signup answer. */
export function newPlayerRosterValue(targetLevel, highestPlayed) {
  let v = newPlayerValue(targetLevel);
  if (isLevel(highestPlayed) && levelIndex(highestPlayed) > levelIndex(targetLevel)) {
    v += (levelIndex(highestPlayed) - levelIndex(targetLevel)) * DROP_DOWN_PER_DIVISION;
  }
  return r2(clampRating(v));
}

/* Organizer notice: an unranked player averaging at or above the outleveled
   line over the first FLAG_PA plate appearances. */
export function organizerFlag(ledgerEntries, playerId, level) {
  const mine = ledgerEntries.filter((e) => e.id === playerId && e.outcome !== "ADV");
  const line = outleveledLine(level);
  if (line == null || mine.length < FLAG_PA) return false;
  const first = mine.slice(0, FLAG_PA);
  const avg = first.reduce((s, e) => s + paPoints(e), 0) / FLAG_PA;
  return avg >= line;
}

/* ---------- roster caps (rules built and tested now, enforced in a later phase) ---------- */

export function teamCap(level) {
  return level === "A" ? null : r2(DIVISION_AVG[level] + TEAM_CAP_OFFSET);
}
export function bumpLine(level) {
  return level === "A" ? null : r2(DIVISION_AVG[level] + BUMP_LINE_OFFSET);
}

/* players: [{ value, higherDivisionRating }] for the batting lineup.
   Returns { avg, cap, overCap, bumpCount, overBump, legal }. */
export function checkRoster(players, level) {
  const cap = teamCap(level);
  const line = bumpLine(level);
  if (cap == null) return { avg: null, cap: null, overCap: false, bumpCount: 0, overBump: false, legal: true };
  const n = players.length || 1;
  const avg = r3(players.reduce((s, p) => s + (p.value || 0), 0) / n);
  const bumpCount = players.filter(
    (p) => (p.value || 0) >= line || (p.higherDivisionRating != null && p.higherDivisionRating >= HIGHER_DIVISION_BUMP_LINE)
  ).length;
  const overCap = avg > cap + 1e-9;
  const overBump = bumpCount > BUMP_PLAYERS_ALLOWED;
  return { avg, cap, overCap, bumpCount, overBump, legal: !overCap && !overBump };
}

/* ---------- ledger assembly (shared by Scorekeeper and Basepath) ---------- */

/* Games -> ordered ledger entries for one level. `levelOf(game)` returns the
   game's level or null; `keyOf(teamId, slotId)` returns the person key (a uid
   when the slot is linked to a Basepath account, otherwise "teamId::slotId").
   Entries carry the game id so runner bonuses stay tied to counted games. */
export function ledgerEntriesByLevel(games, levelOf, keyOf) {
  const sorted = [...games]
    .filter((g) => Array.isArray(g.paLedger) && g.paLedger.length > 0 && levelOf(g))
    .sort(
      (a, b) =>
        String(a.gameDate || "").localeCompare(String(b.gameDate || "")) ||
        (a.submittedAt?.seconds || 0) - (b.submittedAt?.seconds || 0)
    );
  const byLevel = {};
  sorted.forEach((g) => {
    const lvl = levelOf(g);
    if (!byLevel[lvl]) byLevel[lvl] = [];
    const gid = g.id || g.gameKey;
    g.paLedger.forEach((e) => {
      byLevel[lvl].push({
        ...e,
        id: keyOf(g.teamId, e.id),
        xbs: (e.xbs || []).map((x) => keyOf(g.teamId, x)),
        gameId: gid,
      });
    });
  });
  return byLevel;
}
