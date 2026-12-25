// Mini diamond per at-bat (Jamie, Dec 20 mockups; built Dec 24).
// Key: lines = how far the batter got, filled = scored, red X = out, blue dot = sacrifice, dashed = walk.
// Sources, best first:
//  - the live game's inning track ({ [inning]: { [playerId]: [{ outcome, initialBase, finalBase }] } }), which
//    knows where the batter ended up and whether they scored
//  - abTrack saved on game records since Dec 24 ([{ id, o, b }], b = final base 0-4)
//  - paLedger on older records (since Nov 22): the result only, so the base is the one the hit gives and
//    only a home run shows as scored
// Games a player logged themselves have totals only, so no diamonds.

const OUTS = ["K", "FO", "GO", "LO", "PO", "DP"];
const SACS = ["SF", "SH"];
const HIT_BASE = { "1B": 1, BUNT: 1, BB: 1, E: 1, FC: 1, "2B": 2, "3B": 3, HR: 4 };

// → { kind: "out" | "sac" | "reach", bases: 0-4, scored, walk, outcome } or null for anything else (e.g. ADV)
export function atBatGlyph(outcome, finalBase) {
  const o = String(outcome || "");
  if (OUTS.includes(o)) return { kind: "out", bases: 0, scored: false, walk: false, outcome: o };
  if (SACS.includes(o)) return { kind: "sac", bases: 0, scored: false, walk: false, outcome: o };
  if (!(o in HIT_BASE)) return null;
  const fb = Number.isFinite(finalBase) ? finalBase : HIT_BASE[o];
  const bases = Math.max(HIT_BASE[o], Math.min(4, fb));
  return { kind: "reach", bases, scored: bases >= 4, walk: o === "BB", outcome: o };
}

const inningKeys = (track) =>
  Object.keys(track || {})
    .map(Number)
    .filter(Number.isFinite)
    .sort((a, b) => a - b);

// All of one player's at-bats in the live game, in order.
export function glyphsFromTrack(track, playerId) {
  const out = [];
  for (const inn of inningKeys(track)) {
    const list = ((track[inn] || {})[playerId]) || [];
    for (const ab of list) {
      const g = atBatGlyph(ab.outcome, ab.finalBase);
      if (g) out.push(g);
    }
  }
  return out;
}

// Compact copy for a saved game record: [{ id, o, b }] in batting order of the game.
export function packAbTrack(track) {
  const out = [];
  for (const inn of inningKeys(track)) {
    const byPlayer = track[inn] || {};
    for (const id of Object.keys(byPlayer)) {
      for (const ab of byPlayer[id] || []) {
        if (!ab || !ab.outcome) continue;
        out.push({ id: String(id), o: String(ab.outcome), b: Math.max(0, Math.min(4, Number(ab.finalBase) || 0)), i: inn });
      }
    }
  }
  return out;
}

export function glyphsFromPacked(abTrack, playerId) {
  return (Array.isArray(abTrack) ? abTrack : [])
    .filter((a) => a && a.id === playerId)
    .map((a) => atBatGlyph(a.o, a.b))
    .filter(Boolean);
}

export function glyphsFromLedger(paLedger, playerId) {
  return (Array.isArray(paLedger) ? paLedger : [])
    .filter((e) => e && e.id === playerId)
    .map((e) => atBatGlyph(e.outcome))
    .filter(Boolean);
}

// For a saved game: abTrack when it has this player, else paLedger.
export function glyphsForGame(game, playerId) {
  const a = glyphsFromPacked(game && game.abTrack, playerId);
  return a.length ? a : glyphsFromLedger(game && game.paLedger, playerId);
}

// Map of playerId → glyphs for a batting order.
export function glyphMap(track, players) {
  const m = {};
  (players || []).forEach((p) => { if (p && p.id) m[p.id] = glyphsFromTrack(track, p.id); });
  return m;
}
