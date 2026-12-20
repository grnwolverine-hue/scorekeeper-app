// Calendar "played games" helpers + components (Scorekeeper coach calendar).
// Pure helpers first (unit-tested), then makeGameViews(deps) which builds the React pieces.

import { completeLine, obp, slg, rateText } from "./batting-stats.mjs";

const norm = (s) => String(s == null ? "" : s).trim().toLowerCase();

// entries: calendar entries { id, source: "mine"|"league", date, opp }
// records: team game records ({ id, scheduleGameId, myScheduleId, gameDate, opponentName })
// Returns Map(recordId -> entry | null). Each entry is used by at most one record.
// Priority: exact link (scheduleGameId / myScheduleId), then same date + same opponent name.
export function matchRecords(entries, records) {
  const used = new Set();
  const out = new Map();
  const key = (e) => `${e.source}:${e.id}`;
  const rest = [];
  for (const r of records || []) {
    let hit = null;
    for (const e of entries || []) {
      if (used.has(key(e))) continue;
      if ((e.source === "league" && r.scheduleGameId && r.scheduleGameId === e.id) ||
          (e.source === "mine" && r.myScheduleId && r.myScheduleId === e.id)) { hit = e; break; }
    }
    if (hit) { used.add(key(hit)); out.set(r.id, hit); } else rest.push(r);
  }
  for (const r of rest) {
    let hit = null;
    for (const e of entries || []) {
      if (used.has(key(e))) continue;
      if (e.date && e.date === r.gameDate && norm(e.opp) && norm(e.opp) === norm(r.opponentName)) { hit = e; break; }
    }
    if (hit) { used.add(key(hit)); out.set(r.id, hit); } else out.set(r.id, null);
  }
  return out;
}

export const scoreText = (r) => `${r.result || ""} ${r.runsFor}–${r.runsAgainst}`.trim();

// Rows for the Past card, newest first.
//   past:    calendar entries already filtered to "before today" (and by the My/League/All filter)
//   entries: ALL calendar entries (used only for matching, so a hidden entry's record stays hidden)
//   records: team game records
// A past entry becomes { kind:"entry", entry, record|null }.
// A record whose entry is missing or is not in the past becomes { kind:"played", record } (so a game
// played today, or never on any calendar, still shows).
export function pastRows(past, entries, records, today) {
  const match = matchRecords(entries, records);
  const pastKeys = new Set((past || []).map((e) => `${e.source}:${e.id}`));
  const byEntry = new Map();
  for (const r of records || []) {
    const e = match.get(r.id);
    if (e) byEntry.set(`${e.source}:${e.id}`, r);
  }
  const rows = (past || []).map((e) => ({ kind: "entry", date: e.date || "", entry: e, record: byEntry.get(`${e.source}:${e.id}`) || null }));
  for (const r of records || []) {
    const e = match.get(r.id);
    if (e && pastKeys.has(`${e.source}:${e.id}`)) continue; // shown on its own entry row
    if (e && e.date < today) continue; // its past entry is hidden by the My/League filter, so hide the game too
    rows.push({ kind: "played", date: r.gameDate || "", record: r }); // unmatched, or matched to today/an upcoming entry
  }
  rows.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  return rows;
}

const AVG = (h, ab) => (ab > 0 ? (h / ab).toFixed(3).replace(/^0/, "") : "—");

// Box score columns. SF is rebuilt from the game's play-by-play for games saved before it was counted.
export const BOX_COLS = ["AB", "H", "2B", "3B", "HR", "RBI", "R", "BB", "SF", "K"];
export function boxLines(record) {
  return (record.playerStats || []).map((p) => completeLine(p, record.paLedger, p.id));
}

export function teamTotals(playerStats) {
  const t = { AB: 0, H: 0, "2B": 0, "3B": 0, HR: 0, RBI: 0, R: 0, BB: 0, SF: 0, K: 0 };
  for (const p of playerStats || []) for (const k of Object.keys(t)) t[k] += Number(p[k]) || 0;
  return t;
}

// Data in the shape Scorekeeper's existing spray chart component expects.
export function sprayForChart(record) {
  const names = {};
  for (const p of [...(record.lineup || []), ...(record.spares || []), ...(record.playerStats || [])]) {
    if (p && p.id && !names[p.id]) names[p.id] = p.name;
  }
  return (record.spray || []).map((s) => ({
    x: s.x, y: s.y, category: s.c, outcome: s.o, playerId: s.id, playerName: names[s.id] || "Player",
  }));
}

export function makeGameViews(deps) {
  const D = () => deps();

  function PastCard({ past, entries, records, today, onOpen }) {
    const { Card, Eyebrow, C, J } = D();
    const rows = pastRows(past, entries, records, today);
    if (rows.length === 0) return null;
    return J(
      Card, null,
      J(Eyebrow, null, "Past"),
      J("div", { className: "flex flex-col gap-1.5 mt-2" },
        rows.map((row) => {
          const e = row.entry;
          const r = row.record;
          const opp = r ? r.opponentName : e.opp || "TBD";
          const home = r ? r.isHome : e.source === "league" ? e.isHome : true;
          const label = `${home ? "vs" : "@"} ${opp} — ${r ? r.gameDate : e.date}`;
          const key = r ? `rec-${r.id}` : `${e.source}-${e.id}`;
          if (!r) {
            return J("div", { key, style: { color: C.chalkDim, fontFamily: "Inter" }, className: "text-xs" },
              label, e.source === "league" && J("span", { style: { color: C.gold } }, " · league"));
          }
          return J("button", {
            key, onClick: () => onOpen(r), "data-testid": "past-game",
            style: { color: C.chalk, fontFamily: "Inter", background: C.surfaceAlt, border: `1px solid ${C.line}` },
            className: "w-full rounded-xl px-3 py-3 text-left flex items-center justify-between gap-2 text-sm",
          },
            J("span", { className: "min-w-0" }, label),
            J("span", { style: { color: r.result === "W" ? C.advance : r.result === "L" ? C.foul : C.chalkDim, fontFamily: "IBM Plex Mono" }, className: "shrink-0 font-semibold" },
              `${scoreText(r)} ›`));
        })
      )
    );
  }

  function Viewer({ game, onClose }) {
    const { Card, Eyebrow, C, TitleBar, SprayChart, J } = D();
    const r = game;
    const innings = Math.max(7, (r.lineScore && r.lineScore.us ? r.lineScore.us.length : 0), (r.lineScore && r.lineScore.them ? r.lineScore.them.length : 0));
    const cols = Array.from({ length: innings }, (_, i) => i);
    const us = (r.lineScore && r.lineScore.us) || [];
    const them = (r.lineScore && r.lineScore.them) || [];
    const lines = boxLines(r);
    const tot = teamTotals(lines);
    const cell = { fontFamily: "IBM Plex Mono", color: C.chalk };
    const head = { fontFamily: "Inter", color: C.chalkDim };
    const lineRow = (name, arr, total) =>
      J("tr", { key: name },
        J("td", { style: { ...cell, textAlign: "left", paddingRight: 8 }, className: "text-xs font-semibold" }, name),
        cols.map((i) => J("td", { key: i, style: { ...cell, textAlign: "center" }, className: "text-xs px-1" }, arr[i] == null ? "" : arr[i])),
        J("td", { style: { ...cell, textAlign: "center" }, className: "text-xs px-2 font-semibold" }, total));
    const statRow = (p, i) =>
      J("tr", { key: p.id || i },
        J("td", { style: { ...cell, fontFamily: "Inter", textAlign: "left" }, className: "text-xs py-1 pr-2" }, `${p.name || "Player"}${p.number !== "" && p.number != null ? " #" + p.number : ""}`),
        BOX_COLS.map((k) => J("td", { key: k, style: { ...cell, textAlign: "center" }, className: "text-xs px-1" }, p[k] == null ? 0 : p[k])),
        J("td", { style: { ...cell, textAlign: "center" }, className: "text-xs px-1" }, AVG(p.H, p.AB)),
        J("td", { style: { ...cell, textAlign: "center" }, className: "text-xs px-1" }, rateText(obp(p))),
        J("td", { style: { ...cell, textAlign: "center" }, className: "text-xs px-1" }, rateText(slg(p))));

    return J("div", { style: { background: C.bg }, className: "fixed inset-0 z-[120] overflow-y-auto px-3 py-4 no-print", "data-testid": "game-viewer" },
      J("div", { className: "max-w-md mx-auto flex flex-col gap-3" },
        J(TitleBar, { title: "Game", onBack: onClose }),
        J(Card, null,
          J(Eyebrow, null, `${r.isHome ? "vs" : "@"} ${r.opponentName}`),
          J("div", { style: { color: C.chalkDim, fontFamily: "Inter" }, className: "text-xs mt-1" },
            [r.gameDate, r.gameTime, [r.location && r.location.ballpark, r.location && r.location.field].filter(Boolean).join(" ")].filter(Boolean).join(" · ")),
          J("div", { style: { color: r.result === "W" ? C.advance : r.result === "L" ? C.foul : C.chalk, fontFamily: "IBM Plex Mono" }, className: "text-3xl font-bold mt-2", "data-testid": "game-score" },
            `${r.teamName || "Us"} ${r.runsFor} – ${r.runsAgainst} ${r.opponentName}`),
          J("div", { className: "overflow-x-auto mt-3" },
            J("table", { className: "w-full" },
              J("thead", null, J("tr", null, J("th", null), cols.map((i) => J("th", { key: i, style: head, className: "text-[10px] font-normal px-1" }, i + 1)), J("th", { style: head, className: "text-[10px] font-normal px-2" }, "R"))),
              J("tbody", null, lineRow("Us", us, r.runsFor), lineRow("Them", them, r.runsAgainst))))),
        J(Card, null,
          J(Eyebrow, null, "Lineup"),
          (r.lineup || []).length === 0
            ? J("div", { style: { color: C.chalkDim, fontFamily: "Inter" }, className: "text-xs mt-2" }, "No lineup saved.")
            : J("div", { className: "flex flex-col gap-1 mt-2", "data-testid": "game-lineup" },
                r.lineup.map((p, i) => J("div", { key: p.id || i, style: { color: C.chalk, fontFamily: "Inter" }, className: "text-sm flex gap-2" },
                  J("span", { style: { color: C.chalkDim, fontFamily: "IBM Plex Mono", width: 18 } }, i + 1),
                  J("span", { className: "flex-1" }, `${p.name}${p.number !== "" ? " #" + p.number : ""}`),
                  J("span", { style: { color: C.chalkDim } }, p.pos || "")))),
          (r.spares || []).length > 0 &&
            J("div", { style: { color: C.chalkDim, fontFamily: "Inter" }, className: "text-xs mt-2" }, "Bench: " + r.spares.map((p) => p.name).join(", "))),
        J(Card, null,
          J(Eyebrow, null, "Stats"),
          (r.playerStats || []).length === 0
            ? J("div", { style: { color: C.chalkDim, fontFamily: "Inter" }, className: "text-xs mt-2" }, "No at-bats recorded.")
            : J("div", { className: "overflow-x-auto mt-2" },
                J("table", { className: "w-full", "data-testid": "game-stats" },
                  J("thead", null, J("tr", null, J("th", null),
                    [...BOX_COLS, "AVG", "OBP", "SLG"].map((k) => J("th", { key: k, style: head, className: "text-[10px] font-normal px-1" }, k)))),
                  J("tbody", null,
                    lines.map(statRow),
                    statRow({ id: "total", name: "Team", number: "", ...tot }, "t"))))),
        J(SprayChart, { data: sprayForChart(r) }),
        J("button", { onClick: onClose, style: { background: C.surfaceAlt, color: C.chalk, fontFamily: "Inter" }, className: "w-full rounded-xl py-4 text-base font-semibold" }, "Back to calendar")));
  }

  return { PastCard, Viewer };
}
