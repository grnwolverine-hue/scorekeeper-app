// Pure logic for the animated spray chart: window selection, chronological
// ordering and playback frames. No React, no Firestore, no DOM.
//
// A "point" is what Basepath already builds per located ball in play:
//   { x, y, c: "hit"|"hr"|"out"|"error", o: outcomeCode, date: "YYYY-MM-DD",
//     opp: string, current: boolean /* belongs to the active season */ }

export const STEP_MS = 500; // one new ball starts every 0.5 s
export const GROW_MS = 400; // each line takes 0.4 s to draw out from home plate

export const WINDOW_PRESETS = [
  { id: "last5", label: "Last 5 games" },
  { id: "last30", label: "Last 30 days" },
  { id: "season", label: "This season" },
  { id: "career", label: "Career" },
  { id: "custom", label: "Custom" },
];

const ISO = /^\d{4}-\d{2}-\d{2}$/;
export const isIsoDate = (s) => typeof s === "string" && ISO.test(s);

// Local calendar date as YYYY-MM-DD (not UTC, so "today" matches the player's day).
export function todayIso(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

// ISO date `days` before the given ISO date (calendar arithmetic, DST-safe via UTC noon).
export function isoMinusDays(iso, days) {
  const [y, m, d] = iso.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d, 12));
  t.setUTCDate(t.getUTCDate() - days);
  return t.toISOString().slice(0, 10);
}

// Oldest first. Stable: balls from the same date keep the order they arrived in
// (the spray array is written in at-bat order). Unknown/invalid dates sort first.
export function sortChrono(points) {
  return (points || [])
    .map((p, i) => ({ p, i }))
    .sort((a, b) => {
      const ad = isIsoDate(a.p.date) ? a.p.date : "";
      const bd = isIsoDate(b.p.date) ? b.p.date : "";
      if (ad !== bd) return ad < bd ? -1 : 1;
      return a.i - b.i;
    })
    .map((x) => x.p);
}

// One game = one date + opponent. (A same-day doubleheader vs the same team
// counts as one game; the data carries no game id on a point.)
export const gameKey = (p) => `${p.date || ""}|${p.opp || ""}`;

// Apply a window to points and return them oldest first.
//   win: { id: "last5"|"last30"|"season"|"career"|"custom", from?: iso, to?: iso }
export function applyWindow(points, win, today = todayIso()) {
  const sorted = sortChrono(points);
  const id = (win && win.id) || "career";
  if (id === "career") return sorted;
  if (id === "season") return sorted.filter((p) => p.current);
  if (id === "last30") {
    const from = isoMinusDays(today, 30);
    return sorted.filter((p) => isIsoDate(p.date) && p.date >= from && p.date <= today);
  }
  if (id === "last5") {
    const keys = [];
    for (const p of sorted) {
      if (!isIsoDate(p.date)) continue;
      const k = gameKey(p);
      if (keys[keys.length - 1] !== k) keys.push(k);
    }
    const keep = new Set(keys.slice(-5));
    return sorted.filter((p) => isIsoDate(p.date) && keep.has(gameKey(p)));
  }
  if (id === "custom") {
    const from = isIsoDate(win.from) ? win.from : "";
    const to = isIsoDate(win.to) ? win.to : "9999-12-31";
    return sorted.filter((p) => isIsoDate(p.date) && p.date >= from && p.date <= to);
  }
  return sorted;
}

export function countByResult(points) {
  const out = { hit: 0, hr: 0, out: 0, error: 0 };
  for (const p of points || []) if (p.c in out) out[p.c] += 1;
  return out;
}

export function filterResults(points, on) {
  return (points || []).filter((p) => on[p.c] !== false);
}

export const totalDuration = (n) => (n <= 0 ? 0 : (n - 1) * STEP_MS + GROW_MS);

// What to draw `elapsed` ms into playback of `n` balls.
//   shown:    balls whose line has started (indices 0..shown-1)
//   progress: draw fraction (0..1) of ball `shown-1`; every earlier ball is 1
//   done:     the whole sequence has finished
export function frameAt(n, elapsed) {
  if (n <= 0) return { shown: 0, progress: 1, done: true };
  const e = Math.max(0, elapsed);
  if (e >= totalDuration(n)) return { shown: n, progress: 1, done: true };
  const shown = Math.min(n, Math.floor(e / STEP_MS) + 1);
  const progress = Math.min(1, (e - (shown - 1) * STEP_MS) / GROW_MS);
  return { shown, progress, done: false };
}

// Point along a line from `from` toward `to` at fraction t.
export const lerpPoint = (from, to, t) => ({
  x: from.x + (to.x - from.x) * t,
  y: from.y + (to.y - from.y) * t,
});

// Display date like "Jun 3" from an ISO date; falls back to the raw string.
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function shortDate(iso) {
  if (!isIsoDate(iso)) return iso || "";
  return `${MON[Number(iso.slice(5, 7)) - 1]} ${Number(iso.slice(8, 10))}`;
}
