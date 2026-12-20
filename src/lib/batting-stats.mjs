// OBP, SLG and sacrifice flies for any Scorekeeper-shaped stat line
// ({ AB, H, 2B, 3B, HR, BB, SF, SH, ... }). Pure: no React, no Firestore.
//
// OBP = (H + BB) / (AB + BB + SF). No HBP: slowpitch has none (Jamie, Dec 20).
// SLG = total bases / AB, total bases = H + 2B + 2*3B + 3*HR.
//
// Games saved before Dec 20 have no SF on the stat line, and league teamGames
// never stored 2B / 3B / HR. Both can be rebuilt from the game's paLedger
// (one entry per plate appearance, saved since Nov 22). Older games without a
// ledger count 0 SF, and their hits count as singles for SLG only if no
// better data exists (`xbhKnown` says whether it did).

const HIT_CODES = ["1B", "BUNT", "2B", "3B", "HR"];

// Counts from one game's plate-appearance ledger for one roster id.
export function ledgerLine(ledger, id) {
  const c = { PA: 0, H: 0, "2B": 0, "3B": 0, HR: 0, SF: 0, SH: 0 };
  for (const e of ledger || []) {
    if (!e || e.id !== id) continue;
    c.PA += 1;
    const o = e.outcome;
    if (HIT_CODES.includes(o)) c.H += 1;
    if (o === "2B") c["2B"] += 1;
    if (o === "3B") c["3B"] += 1;
    if (o === "HR") c.HR += 1;
    if (o === "SF") c.SF += 1;
    if (o === "SH") c.SH += 1;
  }
  return c;
}

const n = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const has = (line, k) => line != null && line[k] != null;

// One game's line for one player with SF / SH / 2B / 3B / HR filled in from the
// ledger wherever the saved line lacks them. Returns a new object with
// xbhKnown: true when the extra-base split is real data.
export function completeLine(line, ledger, id) {
  const out = { ...(line || {}) };
  const L = ledgerLine(ledger, id);
  const fromLedger = L.PA > 0;
  if (!has(line, "SF")) out.SF = fromLedger ? L.SF : 0;
  if (!has(line, "SH")) out.SH = fromLedger ? L.SH : 0;
  const lineHasXbh = has(line, "2B") || has(line, "3B") || has(line, "HR");
  if (lineHasXbh) {
    out.xbhKnown = true;
  } else if (fromLedger) {
    out["2B"] = L["2B"]; out["3B"] = L["3B"]; out.HR = L.HR;
    out.xbhKnown = true;
  } else {
    out["2B"] = 0; out["3B"] = 0; out.HR = 0;
    out.xbhKnown = n(out.H) === 0; // no hits: nothing to split
  }
  return out;
}

export const totalBases = (s) => n(s.H) + n(s["2B"]) + 2 * n(s["3B"]) + 3 * n(s.HR);
export const plateAppearances = (s) => n(s.AB) + n(s.BB) + n(s.SF) + n(s.SH);

export function obp(s) {
  const d = n(s.AB) + n(s.BB) + n(s.SF);
  return d > 0 ? (n(s.H) + n(s.BB)) / d : null;
}
export function slg(s) {
  return n(s.AB) > 0 ? totalBases(s) / n(s.AB) : null;
}

// ".412", "1.250", or "—" when there's nothing to divide by.
export function rateText(v) {
  return v == null || !Number.isFinite(v) ? "—" : v.toFixed(3).replace(/^0(?=\.)/, "");
}

// League leaderboards: at least 2 plate appearances per game the player's team played.
export const MIN_PA_PER_TEAM_GAME = 2;
export function qualifies(s, teamGames) {
  return plateAppearances(s) >= Math.max(1, MIN_PA_PER_TEAM_GAME * n(teamGames));
}

// League leaderboards. games: league teamGames docs ({ teamId, teamName, playerStats[], paLedger[] }).
// Returns one row per team + roster spot. SLG uses only games whose extra-base split is known
// (slgAB / TB), so an old game without a ledger can't drag a slugger down to singles.
export function leagueBattingRows(games) {
  const by = {};
  const teamGames = {};
  for (const g of games || []) {
    teamGames[g.teamId] = (teamGames[g.teamId] || 0) + 1;
    for (const p of g.playerStats || []) {
      const key = `${g.teamId}::${p.id}`;
      const row = by[key] || (by[key] = { key, teamId: g.teamId, name: p.name, number: p.number, teamName: g.teamName,
        AB: 0, H: 0, "2B": 0, "3B": 0, HR: 0, BUNT: 0, R: 0, RBI: 0, BB: 0, K: 0, SF: 0, SH: 0, slgAB: 0, TB: 0 });
      const c = completeLine(p, g.paLedger, p.id);
      for (const k of ["AB", "H", "2B", "3B", "HR", "BUNT", "R", "RBI", "BB", "K", "SF", "SH"]) row[k] += n(c[k]);
      if (c.xbhKnown) { row.slgAB += n(c.AB); row.TB += totalBases(c); }
    }
  }
  return Object.values(by).map((r) => ({ ...r, teamGames: teamGames[r.teamId] || 0 }));
}
export const leagueObp = (r) => obp(r);
export const leagueSlg = (r) => (r.slgAB > 0 ? r.TB / r.slgAB : null);

export function topBy(rows, value, count = 5) {
  return rows
    .filter((r) => qualifies(r, r.teamGames) && value(r) != null)
    .sort((a, b) => value(b) - value(a))
    .slice(0, count);
}
