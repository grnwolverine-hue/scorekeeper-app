// Spray chart data helpers — pure functions, no React / Firestore.
// Scorekeeper packs its in-game ball locations into a compact array stored on
// the league game doc (leagues/{id}/teamGames/{gameId}.spray). Basepath reads
// those back for one player. Field coordinates are the same SVG space the
// scoring board uses; HOME_PLATE is where every line starts.

export const HOME_PLATE = { x: 100, y: 178 };
export const SPRAY_CATEGORIES = ["hit", "hr", "out", "error"];
export const MAX_SPRAY_PER_GAME = 400; // far above any real game; keeps the doc small

// Scorekeeper side: in-game points -> compact, Firestore-safe objects (flat, no nested arrays).
export function packSpray(sprayData) {
  const out = [];
  for (const d of sprayData || []) {
    if (!d || !d.playerId) continue;
    if (!Number.isFinite(d.x) || !Number.isFinite(d.y)) continue;
    const c = SPRAY_CATEGORIES.includes(d.category) ? d.category : "hit";
    out.push({ id: d.playerId, x: Math.round(d.x), y: Math.round(d.y), c, o: String(d.outcome || "") });
    if (out.length >= MAX_SPRAY_PER_GAME) break;
  }
  return out;
}

// Basepath side: every spray point for one roster player across their team's games.
// `games` are teamGames docs (already filtered to the player's team by the caller).
export function sprayPointsFor(games, playerId, activeSeasonId) {
  if (!playerId) return [];
  const pts = [];
  for (const g of games || []) {
    const seasonId = g.seasonId || "season_legacy";
    for (const s of g.spray || []) {
      if (!s || s.id !== playerId) continue;
      if (!Number.isFinite(s.x) || !Number.isFinite(s.y)) continue;
      pts.push({
        x: s.x,
        y: s.y,
        c: SPRAY_CATEGORIES.includes(s.c) ? s.c : "hit",
        o: s.o || "",
        date: g.gameDate || "",
        opp: g.opponentName || "",
        current: seasonId === activeSeasonId,
      });
    }
  }
  return pts;
}

// Which points to draw: scope ("season" | "career") plus the set of categories toggled on.
export function filterSpray(points, scope, enabledCats) {
  return (points || []).filter((p) => (scope === "career" || p.current) && enabledCats[p.c] !== false);
}

export function countByCategory(points, scope) {
  const counts = { hit: 0, hr: 0, out: 0, error: 0 };
  for (const p of points || []) if (scope === "career" || p.current) counts[p.c] += 1;
  return counts;
}

// Keep a point inside the drawn frame (a home run well past the fence is pulled to the edge, not lost).
export function clampToFrame(p, vb, pad = 9) {
  return {
    x: Math.min(vb.minX + vb.w - pad, Math.max(vb.minX + pad, p.x)),
    y: Math.min(vb.minY + vb.h - pad, Math.max(vb.minY + pad, p.y)),
  };
}
