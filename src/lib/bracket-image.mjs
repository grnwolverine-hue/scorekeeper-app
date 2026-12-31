// Tournament bracket image (Dec 15, 2026). Pure: builds an SVG string from the stored bracket + results.
// The app shows it full screen and turns it into a PNG to save or share (see BracketImageViewer).
//
// Results: tournaments/{id}/gameResults/{key}
//   elimination (key = game id "G3"):   { winner: "A" | "B", scoreA?, scoreB? }   (A/B = the game's teamA/teamB)
//   round robin (key = rrGameKey(...)):  { scoreHome, scoreAway }
// Round-robin games have no ids, so their key comes from where they sit: "R1-2", "Pool A:R1-2", "X:R1-1".

export const rrGameKey = (prefix, round, index) => `${prefix || ""}R${round}-${index + 1}`;
export const poolPrefix = (poolName) => `${poolName}:`;
export const CROSS_POOL_PREFIX = "X:";

const esc = (s) =>
  String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const clip = (s, n) => {
  const t = String(s == null ? "" : s);
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
};
const num = (v) => (typeof v === "number" && isFinite(v) ? v : null);

// ---------- elimination: who is in each slot, given results so far ----------

function gameIndex(type, data) {
  const games = {};
  const add = (g) => g && g.id && (games[g.id] = g);
  if (type === "singleElim") (data.rounds || []).forEach((r) => (r.games || []).forEach(add));
  if (type === "doubleElim") {
    (data.wbRounds || []).forEach((r) => (r.games || []).forEach(add));
    (data.lbRounds || []).forEach((r) => (r.games || []).forEach(add));
    add(data.grandFinal);
  }
  if (type === "tripleElim") {
    ["wbRounds", "lbRounds", "lb2Rounds"].forEach((k) => (data[k] || []).forEach((r) => (r.games || []).forEach(add)));
    (data.finals || []).forEach(add);
  }
  return games;
}

// ---------- how many times the undefeated team must be beaten (Dec 30) ----------
// Jamie: "we also need to modify how many times the last team must be beat. it is common for it to only require once."
// The organizer picks it per bracket; it is saved in the bracket as champBeats.
//   double elimination: 1 = one championship game, winner takes it. 2 = the if-needed game, as before.
//   triple elimination: 1 = one championship game. 2 = the undefeated team must lose twice. 3 = true triple knockout.
// A bracket saved before the setting has no champBeats: double elimination counts as 2 while it has its if-needed
// game, triple elimination as 3 (how they were built).
// The games that can no longer be played are taken out of the bracket (bracketReset, the last finals) and kept
// beside it (bracketResetOff, finalsOff), so every list, picture and schedule simply doesn't see them, and they
// come back with the same game numbers if the setting goes up again.
export const CHAMP_BEATS_OPTIONS = { doubleElim: [1, 2], tripleElim: [1, 2, 3] };
export const CHAMP_BEATS_DEFAULT = { doubleElim: 2, tripleElim: 1 }; // Jamie, Dec 30: triple starts on once
export function champBeats(type, data) {
  if (!data) return 1;
  if (type === "doubleElim") return data.bracketReset ? 2 : 1;
  if (type === "tripleElim") return [1, 2, 3].includes(Number(data.champBeats)) ? Number(data.champBeats) : 3;
  return 1;
}
// Most championship games a triple-elimination setting can need: the undefeated team has n lives and the other
// team at most 2 (it arrives with 1 or 2 losses), and never more than n.
const tripleChampGames = (n) => n + Math.min(n, 2) - 1;
export function withChampBeats(type, data, n) {
  const opts = CHAMP_BEATS_OPTIONS[type];
  if (!data || !opts) return data;
  const want = opts.includes(Number(n)) ? Number(n) : CHAMP_BEATS_DEFAULT[type];
  const out = { ...data, champBeats: want };
  if (type === "doubleElim") {
    if (want === 1 && data.bracketReset) { out.bracketResetOff = data.bracketReset; delete out.bracketReset; }
    if (want === 2 && !data.bracketReset && data.bracketResetOff) { out.bracketReset = data.bracketResetOff; delete out.bracketResetOff; }
    out.champBeats = out.bracketReset ? 2 : 1;
    return out;
  }
  const all = [...(data.finals || []), ...(data.finalsOff || [])];
  const keep = 2 + tripleChampGames(want); // F1, F2, then the championship games
  out.finals = all.slice(0, keep);
  if (all.length > keep) out.finalsOff = all.slice(keep);
  else delete out.finalsOff;
  return out;
}
// The first championship game: once it has a result the setting is locked.
export function champFirstGameId(type, data) {
  if (!data) return null;
  if (type === "doubleElim") return data.grandFinal ? data.grandFinal.id : null;
  if (type === "tripleElim") return ((data.finals || []).find((f) => f.label === "GF1") || {}).id || null;
  return null;
}

// ---------- triple elimination finals (Dec 24) ----------
// F1 = 1-loss champion vs 2-loss champion; F2 = the same two teams, only if the 2-loss champion wins F1. Then the
// winners-bracket champion (0 losses) plays whoever came through: GF1, and more games only as needed, until the
// undefeated team has been beaten champBeats times (3 = true triple knockout) or the other team is out.
// The finals' slots are fixed (see generateTripleElim); this says which games are played.
// winnerOf(id) -> "A" | "B" | null for a finals game.
// Returns { games: [{ id, label, a, b, status: "on" | "if" | "off" }], champion: slot | null }, where a / b are
// slots ({ winnerOf } / { from }) of the bracket, resolved by the caller. "if" = may still be needed.
export function tripleFinals(data, winnerOf) {
  const [f1, f2, ...gf] = data.finals;
  const beats = champBeats("tripleElim", data);
  const L1 = f1.teamA, L2 = f1.teamB, W = data.wbChampion, S = gf[0].teamB;
  const games = [];
  let survivor = null, survLosses = 0;
  games.push({ id: f1.id, label: f1.label, a: L1, b: L2, status: "on" });
  const r1 = winnerOf(f1.id);
  if (r1 === "A") { survivor = L1; survLosses = 1; games.push({ id: f2.id, label: f2.label, a: L1, b: L2, status: "off" }); }
  else if (r1 === "B") {
    games.push({ id: f2.id, label: f2.label, a: L1, b: L2, status: "on" });
    const r2 = winnerOf(f2.id);
    if (r2) { survivor = r2 === "A" ? L1 : L2; survLosses = 2; }
  } else games.push({ id: f2.id, label: f2.label, a: L1, b: L2, status: "if" });
  // Championship series: W (0 losses) vs the survivor. W is beaten after `beats` losses. The survivor is out at its
  // 3rd loss, and never gets more lives than W has (beats = 1: one game, winner takes it).
  let wl = 0, sx = 0, champion = null, pendingAt = -1; // sx = the survivor's losses in this series
  // unknown survivor: plan for the longest series
  const sLives = () => Math.min(beats, 3 - (survivor ? survLosses : r1 === "B" ? 2 : 1));
  gf.forEach((g, i) => {
    const side = { a: W, b: S };
    if (champion) return games.push({ id: g.id, label: g.label, ...side, status: "off" });
    if (pendingAt >= 0 || !survivor) {
      if (pendingAt < 0) pendingAt = i;
      const left = (sLives() - sx) + (beats - wl) - 1; // most games the series can still take, from pendingAt
      const k = i - pendingAt;
      return games.push({ id: g.id, label: g.label, ...side, status: k === 0 ? "on" : k < left ? "if" : "off" });
    }
    games.push({ id: g.id, label: g.label, ...side, status: "on" });
    const r = winnerOf(g.id);
    if (!r) { pendingAt = i; return; }
    if (r === "A") sx++; else wl++;
    if (sx >= sLives()) champion = W;
    else if (wl >= beats) champion = survivor;
  });
  return { games, champion };
}

const resultWinner = (results) => (id) => {
  const r = results && results[id];
  return r && (r.winner === "A" || r.winner === "B") ? r.winner : null;
};
// status of one finals game ("on" | "if" | "off"), or null if key isn't a triple-elimination finals game
export function tripleFinalStatus(type, data, key, results = {}) {
  if (type !== "tripleElim" || !data || !(data.finals || []).some((f) => f.id === key)) return null;
  const g = tripleFinals(data, resultWinner(results)).games.find((x) => x.id === key);
  return g ? g.status : null;
}
// "If needed" games: the double-elimination reset, and triple elimination's F2 and GF2-GF4.
export function isIfNeededGame(type, data, key) {
  if (!data) return false;
  if (data.bracketReset && data.bracketReset.id === key) return true;
  if (type === "tripleElim") return (data.finals || []).some((f) => f.id === key && f.label !== "F1" && f.label !== "GF1");
  return false;
}

// The team name in a slot, or null if not decided yet.
export function resolveTeam(slot, games, results, depth = 0) {
  if (typeof slot === "string") return slot;
  if (!slot || depth > 50) return null;
  const pick = (id, wantWinner) => {
    const g = games[id];
    const r = results && results[id];
    if (!g || !r || (r.winner !== "A" && r.winner !== "B")) return null;
    const side = wantWinner ? r.winner : r.winner === "A" ? "B" : "A";
    return resolveTeam(side === "A" ? g.teamA : g.teamB, games, results, depth + 1);
  };
  if (slot.winnerOf) return pick(slot.winnerOf, true);
  if (slot.from) {
    const m = /^L\((.+)\)$/.exec(slot.from);
    return m ? pick(m[1], false) : null;
  }
  if (slot.survivorOf) {
    // triple elimination: F1's winner, or F2's when the 2-loss champion won F1
    const [f1, f2] = slot.survivorOf;
    const r = results && results[f1];
    if (r && r.winner === "A") return pick(f1, true);
    if (r && r.winner === "B") return pick(f2, true);
  }
  return null;
}

export function slotLabel(slot, games, results) {
  const t = resolveTeam(slot, games, results);
  if (t) return t;
  if (slot && slot.winnerOf) return `Winner of ${slot.winnerOf}`;
  if (slot && slot.from) {
    const m = /^L\((.+)\)$/.exec(slot.from);
    return m ? `Loser of ${m[1]}` : String(slot.from);
  }
  if (slot && slot.survivorOf) {
    const [f1, f2] = slot.survivorOf;
    const r = results && results[f1];
    return r && r.winner === "B" ? `Winner of ${f2}` : `Winner of ${f1}/${f2}`;
  }
  return "TBD";
}

// ---------- elimination layout: columns by round, each game centred on the games that feed it ----------

export function layoutSection(rounds) {
  const list = [];
  (rounds || []).forEach((r, col) => (r.games || []).forEach((g) => list.push({ g, col })));
  const ids = new Set(list.map((x) => x.g.id));
  const feeders = (g) => [g.teamA, g.teamB].filter((s) => s && s.winnerOf && ids.has(s.winnerOf)).map((s) => s.winnerOf);
  const fed = new Set(list.flatMap((x) => feeders(x.g)));
  const byId = Object.fromEntries(list.map((x) => [x.g.id, x]));
  const y = {};
  let leaf = 0;
  const place = (id, seen = new Set()) => {
    if (y[id] != null || seen.has(id)) return y[id];
    seen.add(id);
    const f = feeders(byId[id].g);
    if (!f.length) y[id] = leaf++;
    else {
      const ys = f.map((fid) => place(fid, seen));
      y[id] = ys.reduce((a, b) => a + b, 0) / ys.length;
    }
    return y[id];
  };
  list.filter((x) => !fed.has(x.g.id)).forEach((x) => place(x.g.id));
  list.forEach((x) => place(x.g.id)); // anything not reached from a root
  // Column = after every game that feeds it, and never before its stored round. (The 9- and 10-team
  // double-elim brackets are hand-built and store every game in "round 1", so the feeds decide.)
  const colOf = {};
  const col = (id, seen = new Set()) => {
    if (colOf[id] != null) return colOf[id];
    if (seen.has(id)) return byId[id].col;
    seen.add(id);
    const f = feeders(byId[id].g);
    colOf[id] = Math.max(byId[id].col, ...f.map((fid) => col(fid, seen) + 1));
    return colOf[id];
  };
  list.forEach((x) => (x.col = col(x.g.id)));
  // keep games in one column at least one row apart
  const byCol = {};
  list.forEach((x) => (byCol[x.col] = byCol[x.col] || []).push(x.g.id));
  Object.values(byCol).forEach((colIds) => {
    colIds.sort((a, b) => y[a] - y[b]);
    for (let i = 1; i < colIds.length; i++) if (y[colIds[i]] < y[colIds[i - 1]] + 1) y[colIds[i]] = y[colIds[i - 1]] + 1;
  });
  const rows = Math.max(0, ...Object.values(y)) + 1;
  const cols = list.length ? Math.max(...list.map((x) => x.col)) + 1 : 0;
  return { items: list.map((x) => ({ game: x.g, col: x.col, y: y[x.g.id] })), cols, rows };
}

// ---------- round robin standings ----------

export function rrGamesWithKeys(type, data) {
  const out = [];
  if (type === "roundRobin") {
    (data.rounds || []).forEach((r) => (r.games || []).forEach((g, i) => out.push({ ...g, round: r.round, key: rrGameKey("", r.round, i), group: "" })));
  } else if (type === "roundRobinPools") {
    (data.pools || []).forEach((p) =>
      (p.rounds || []).forEach((r) => (r.games || []).forEach((g, i) => out.push({ ...g, round: r.round, key: rrGameKey(poolPrefix(p.name), r.round, i), group: p.name })))
    );
    Object.keys(data.crossPoolGamesByRound || {}).forEach((round) =>
      (data.crossPoolGamesByRound[round] || []).forEach((g, i) => out.push({ ...g, round: Number(round), key: rrGameKey(CROSS_POOL_PREFIX, Number(round), i), group: "Cross-pool" }))
    );
  }
  return out;
}

export function standings(teams, games, results) {
  const t = {};
  (teams || []).forEach((n) => (t[n] = { team: n, gp: 0, w: 0, l: 0, tie: 0, rf: 0, ra: 0 }));
  games.forEach((g) => {
    const r = results && results[g.key];
    const h = num(r && r.scoreHome), a = num(r && r.scoreAway);
    if (h == null || a == null) return;
    [g.home, g.away].forEach((n) => (t[n] = t[n] || { team: n, gp: 0, w: 0, l: 0, tie: 0, rf: 0, ra: 0 }));
    const H = t[g.home], A = t[g.away];
    H.gp++; A.gp++;
    H.rf += h; H.ra += a; A.rf += a; A.ra += h;
    if (h > a) { H.w++; A.l++; } else if (a > h) { A.w++; H.l++; } else { H.tie++; A.tie++; }
  });
  return Object.values(t).sort((x, y) => y.w - x.w || x.l - y.l || (y.rf - y.ra) - (x.rf - x.ra) || x.team.localeCompare(y.team));
}

// ---------- game times (tournaments/{id}/schedule/{key}: { when: "YYYY-MM-DDTHH:MM" local, field: "2" }) ----------

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
// "2026-12-19T09:30" → "Sat 9:30 AM". Read as written (local ballpark time), never shifted by time zone.
export function fmtWhen(when) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(when || ""));
  if (!m) return "";
  const day = DAYS[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()];
  const h = +m[4], ap = h < 12 ? "AM" : "PM", h12 = h % 12 || 12;
  return `${day} ${h12}:${m[5]} ${ap}`;
}
export function fmtSchedule(entry) {
  if (!entry) return "";
  const parts = [fmtWhen(entry.when)];
  if (entry.field) parts.push(/^\d+$/.test(String(entry.field)) ? `Field ${entry.field}` : String(entry.field));
  return parts.filter(Boolean).join(" · ");
}

// Every game in the bracket with its key, in play order, for the organizer's game-times list.
export function allBracketGames(type, data) {
  if (!data) return [];
  if (type === "roundRobin" || type === "roundRobinPools")
    return rrGamesWithKeys(type, data)
      .map((g, i) => ({ g, i }))
      .sort((a, b) => a.g.round - b.g.round || a.i - b.i) // round by round, pools interleaved
      .map(({ g }) => ({ key: g.key, label: `${g.away} @ ${g.home}`, section: `Round ${g.round}`, sub: g.group || "", home: g.home, away: g.away }));
  const games = gameIndex(type, data);
  const out = [];
  const push = (g, section) => g && g.id && out.push({ key: g.id, section, label: `${slotLabel(g.teamA, games, {})} vs ${slotLabel(g.teamB, games, {})}` });
  if (type === "singleElim") (data.rounds || []).forEach((r) => (r.games || []).forEach((g) => push(g, `Round ${r.round}`)));
  if (type === "doubleElim") {
    (data.wbRounds || []).forEach((r) => (r.games || []).forEach((g) => push(g, `Winners round ${r.round}`)));
    (data.lbRounds || []).forEach((r) => (r.games || []).forEach((g) => push(g, `Losers round ${r.round}`)));
    push(data.grandFinal, "Championship");
    if (data.bracketReset) out.push({ key: data.bracketReset.id, section: "Championship", label: "If needed" });
  }
  if (type === "tripleElim") {
    (data.wbRounds || []).forEach((r) => (r.games || []).forEach((g) => push(g, `Winners round ${r.round}`)));
    (data.lbRounds || []).forEach((r) => (r.games || []).forEach((g) => push(g, `1-loss round ${r.round}`)));
    (data.lb2Rounds || []).forEach((r) => (r.games || []).forEach((g) => push(g, `2-loss round ${r.round}`)));
    (data.finals || []).forEach((f) => {
      const ifn = isIfNeededGame(type, data, f.id);
      const section = f.label === "F1" || f.label === "F2" ? "Finals" : "Championship";
      if (ifn) out.push({ key: f.id, section, label: f.label === "F2" ? `If needed (only if the 2-loss team wins ${data.finals[0].id})` : "If needed" });
      else push(f, section);
    });
  }
  const n = (k) => Number(String(k).replace(/\D/g, "")) || 0;
  return out.sort((a, b) => n(a.key) - n(b.key));
}

// ---------- result entry helpers ----------
// The two sides of one game as they stand now. Elimination: side A/B (teamA/teamB). Round robin: away/home.
export function gameSides(type, data, key, results = {}) {
  if (!data) return null;
  if (type === "roundRobin" || type === "roundRobinPools") {
    const g = rrGamesWithKeys(type, data).find((x) => x.key === key);
    return g ? { kind: "rr", first: g.away, second: g.home, firstLabel: g.away, secondLabel: g.home, ready: true } : null;
  }
  const games = gameIndex(type, data);
  let g = games[key];
  if (!g && data.bracketReset && data.bracketReset.id === key && data.grandFinal) g = { id: key, teamA: data.grandFinal.teamA, teamB: data.grandFinal.teamB };
  if (!g) return null;
  const a = resolveTeam(g.teamA, games, results), b = resolveTeam(g.teamB, games, results);
  const out = { kind: "elim", first: a, second: b, firstLabel: slotLabel(g.teamA, games, results), secondLabel: slotLabel(g.teamB, games, results), ready: !!(a && b) };
  // triple elimination finals: an if-needed game is only ready once it's needed (status "on")
  const st = tripleFinalStatus(type, data, key, results);
  if (st) {
    out.status = st;
    if (st !== "on") out.ready = false;
  }
  return out;
}

// Score → stored result doc (without who reported it). Elimination needs a winner, so a tie returns null.
export function resultFromScore(kind, firstScore, secondScore) {
  if ([firstScore, secondScore].some((v) => v === "" || v == null)) return null;
  const x = Number(firstScore), y = Number(secondScore);
  if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0) return null;
  if (kind === "rr") return { scoreAway: x, scoreHome: y };
  if (x === y) return null;
  return { scoreA: x, scoreB: y, winner: x > y ? "A" : "B" };
}

// Games a team could be playing next: both sides known, no result yet, and the team is in it (by name).
export function openGamesFor(type, data, results, teamName) {
  const name = String(teamName || "").trim().toLowerCase();
  return allBracketGames(type, data).filter((g) => {
    if (results[g.key]) return false;
    const s = gameSides(type, data, g.key, results);
    if (!s || !s.ready) return false;
    return !name || [s.first, s.second].some((t) => String(t).trim().toLowerCase() === name);
  });
}

// ---------- auto schedule ----------
// The organizer types times/fields on some games (usually round 1) and a game length. Every other game gets the
// next free field after the games that feed it (and, in round robin, after both teams' previous games), in
// game-number order. "Running late" updates (actualWhen) push everything after them back on that field and
// down the bracket; nothing is ever pulled earlier than planned.
// Stored per game at tournaments/{id}/schedule/{key}: { when?, field?, actualWhen? }.

export const DEFAULT_GAME_LENGTH = 60;
export const MOVE_GAP = 15; // minutes a team needs to change fields between back-to-back games (assumption)
const toMin = (w) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(w || ""));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]) / 60000 : null;
};
const fromMin = (n) => new Date(n * 60000).toISOString().slice(0, 16);
const fieldSort = (a, b) => {
  const na = Number(a), nb = Number(b);
  return !isNaN(na) && !isNaN(nb) ? na - nb : String(a).localeCompare(String(b));
};

function feedersOf(type, data, list) {
  const dep = {};
  if (type === "roundRobin" || type === "roundRobinPools") {
    const lastFor = {};
    list.forEach((g) => {
      dep[g.key] = [g.home, g.away].map((t) => lastFor[t]).filter(Boolean).map((k) => ({ k, win: true }));
      lastFor[g.home] = g.key;
      lastFor[g.away] = g.key;
    });
    return dep;
  }
  const games = gameIndex(type, data);
  list.forEach((x) => {
    const g = games[x.key];
    const src = [];
    if (g) [g.teamA, g.teamB].forEach((s) => {
      if (s && s.winnerOf) src.push({ k: s.winnerOf, win: true });
      const m = s && s.from && /^L\((.+)\)$/.exec(s.from);
      if (m) src.push({ k: m[1], win: false });
      if (s && s.survivorOf) s.survivorOf.forEach((k) => src.push({ k, win: true }));
    });
    dep[x.key] = src;
  });
  if (data.bracketReset && data.grandFinal) dep[data.bracketReset.id] = [{ k: data.grandFinal.id, win: true }];
  // Triple elimination: times are planned for the longest finals (every if-needed game gets a slot, like the
  // double-elimination reset). F2 follows F1 with the same teams; each championship game follows the one before.
  if (type === "tripleElim") {
    const f = data.finals || [];
    for (let i = 1; i < f.length; i++) if (f[i].label !== "GF1") dep[f[i].id] = [{ k: f[i - 1].id, win: true }];
  }
  return dep;
}

/**
 * @returns {{ [key]: { when, field, planWhen, changed, auto, late } }}  when = expected start now;
 *   planWhen = start in the original plan; changed = pushed or updated since the plan; auto = not typed in.
 */
// day = { lastStart: "21:00", firstStart: "08:00" }: an auto game that would start after lastStart moves to
// firstStart the next morning (two-day tournaments). Both optional.
const hm = (v) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || ""));
  return m ? +m[1] * 60 + +m[2] : null;
};
export function rollToDay(t, day = {}) {
  const last = hm(day.lastStart), first = hm(day.firstStart);
  if (!isFinite(t) || (last == null && first == null)) return t;
  const dayStart = Math.floor(t / 1440) * 1440, tod = t - dayStart;
  if (last != null && tod > last) return dayStart + 1440 + (first != null ? first : 0);
  if (first != null && tod < first) return dayStart + first;
  return t;
}

export function computeSchedule(type, data, entries = {}, lengthMin = DEFAULT_GAME_LENGTH, day = {}) {
  const list = allBracketGames(type, data);
  if (!list.length) return {};
  const len = Math.max(15, Number(lengthMin) || DEFAULT_GAME_LENGTH);
  const dep = feedersOf(type, data, list);
  const fields = [...new Set(list.map((g) => entries[g.key] && entries[g.key].field).filter(Boolean))].sort(fieldSort);
  const lanes = fields.length ? fields : [""];
  const anyTime = list.some((g) => entries[g.key] && toMin(entries[g.key].when) != null);

  // Field rules (Jamie, Dec 15):
  //  - the winning side stays on its field when it can (ties go to the field a winner just played on);
  //  - a team never plays back to back AND changes fields: moving fields needs MOVE_GAP minutes after its last
  //    game, staying on the same field doesn't. (No rest time otherwise; the organizer moves times by hand.)
  //  Umpires work a field, so umps doing back-to-back games stay on that field too.
  const startOn = (f, feeders, out) => {
    let t = -Infinity;
    feeders.forEach(({ k }) => {
      const o = out[k];
      if (o && o.start != null) t = Math.max(t, o.start + len + (o.field === f ? 0 : MOVE_GAP));
    });
    return t;
  };
  const run = (useActual, fieldFor) => {
    const out = {};
    const free = Object.fromEntries(lanes.map((f) => [f, -Infinity]));
    list.forEach((g) => {
      const e = entries[g.key] || {};
      const feeders = dep[g.key] || [];
      const typed = toMin(e.when);
      const actual = useActual ? toMin(e.actualWhen) : null;
      let field = e.field || (fieldFor && fieldFor[g.key]) || "";
      if (!field) {
        const winFields = feeders.filter((d) => d.win && out[d.k]).map((d) => out[d.k].field);
        const anyFields = feeders.filter((d) => out[d.k]).map((d) => out[d.k].field);
        const rank = (f) => (winFields.includes(f) ? 0 : anyFields.includes(f) ? 1 : 2);
        field = lanes
          .map((f) => ({ f, t: rollToDay(Math.max(free[f], startOn(f, feeders, out)), day) }))
          .sort((a, b) => a.t - b.t || rank(a.f) - rank(b.f) || lanes.indexOf(a.f) - lanes.indexOf(b.f))[0].f;
      }
      if (!(field in free)) free[field] = -Infinity;
      const ready = rollToDay(Math.max(free[field], startOn(field, feeders, out)), day);
      let start;
      if (actual != null) start = actual;
      else if (typed != null) start = useActual ? Math.max(typed, ready) : typed;
      else start = ready;
      if (!isFinite(start)) {
        out[g.key] = { start: null, field };
        return;
      }
      out[g.key] = { start, field };
      free[field] = Math.max(free[field], start + len);
    });
    return out;
  };

  if (!anyTime) {
    // fields only, no times yet: just show the typed fields
    return Object.fromEntries(list.filter((g) => entries[g.key] && entries[g.key].field).map((g) => [g.key, { when: "", field: entries[g.key].field, planWhen: "", changed: false, auto: false, late: false }]));
  }
  const plan = run(false, null);
  const fieldFor = Object.fromEntries(Object.entries(plan).map(([k, v]) => [k, v.field]));
  const now = run(true, fieldFor);
  const res = {};
  list.forEach((g) => {
    const p = plan[g.key], a = now[g.key], e = entries[g.key] || {};
    if (!a || a.start == null) return;
    res[g.key] = {
      when: fromMin(a.start),
      field: a.field,
      planWhen: p && p.start != null ? fromMin(p.start) : "",
      changed: !!(p && p.start != null && a.start !== p.start),
      auto: !e.when,
      late: toMin(e.actualWhen) != null,
    };
  });
  return res;
}

// ---------- double-elim placings ----------
const ordinal = (n) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");

// One row per place, champion first. Teams knocked out in the same losers round share a place (5th–6th).
// Each row shows the team once it's known, otherwise what decides it ("Loser of G12").
// Teams knocked out in the same round are split by seed (Jamie, Dec 15): the better seed places higher.
// Until every team in that round is known, the round keeps its shared range ("5th–6th").
function placeGroup(rows, list, next, loserOf, seeds, sidesOf) {
  const seedNo = (t) => {
    const i = (seeds || []).indexOf(t);
    return i < 0 ? 999 : i;
  };
  const range = list.length > 1 ? `${ordinal(next)}–${ordinal(next + list.length - 1)}` : ordinal(next);
  // each slot: the known loser, or the teams it could still be (both sides of that game, if known)
  const slots = list.map((g) => {
    const team = loserOf(g);
    const sd = !team && sidesOf ? sidesOf(g) : null;
    return { g, team, could: team ? [team] : sd && sd.first && sd.second ? [sd.first, sd.second] : null };
  });
  const placed = slots.map((x) => {
    if (!x.team) return null;
    let better = 0, worse = 0;
    slots.forEach((y) => {
      if (y === x) return;
      if (!y.could) return;
      if (y.could.every((t) => seedNo(t) < seedNo(x.team))) better++;
      else if (y.could.every((t) => seedNo(t) > seedNo(x.team))) worse++;
    });
    return better + worse === slots.length - 1 ? next + better : null;
  });
  // places nobody has yet go to the rest, as one place or a narrower range
  const left = [];
  for (let n = next; n < next + slots.length; n++) if (!placed.includes(n)) left.push(n);
  const rest = left.length === 1 ? ordinal(left[0]) : left.length ? `${ordinal(left[0])}–${ordinal(left[left.length - 1])}` : range;
  const order = slots.map((x, i) => i).sort((a, b) => (placed[a] ?? 1e9) - (placed[b] ?? 1e9) || a - b);
  order.forEach((i) => rows.push({ place: placed[i] != null ? ordinal(placed[i]) : rest, team: slots[i].team, pending: `Loser of ${slots[i].g.id}` }));
}

// Single elimination: champion and runner-up from the final, then each earlier round's losers share a place.
export function placingsSingle(data, games, results) {
  const lay = layoutSection(data.rounds || []);
  const byCol = {};
  lay.items.forEach((it) => (byCol[it.col] = byCol[it.col] || []).push(it.game));
  const cols = Object.keys(byCol).map(Number).sort((a, b) => b - a);
  if (!cols.length) return [];
  const rows = [];
  const loserOf = (g) => {
    const r = results[g.id];
    return r && (r.winner === "A" || r.winner === "B") ? resolveTeam(r.winner === "A" ? g.teamB : g.teamA, games, results) : null;
  };
  const final = byCol[cols[0]][0];
  const fr = results[final.id];
  rows.push({ place: "1st", team: fr && (fr.winner === "A" || fr.winner === "B") ? resolveTeam(fr.winner === "A" ? final.teamA : final.teamB, games, results) : null, pending: `Winner of ${final.id}` });
  rows.push({ place: "2nd", team: loserOf(final), pending: `Loser of ${final.id}` });
  let next = 3;
  cols.slice(1).forEach((c) => {
    const list = byCol[c].slice().sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
    placeGroup(rows, list, next, loserOf, data.seeds, (g) => gameSides("singleElim", data, g.id, results));
    next += list.length;
  });
  return rows;
}

function placingsBox(pl, x, y, C) {
  let s = `<text x="${x}" y="${y}" font-family="${FONT}" font-size="12" font-weight="700" letter-spacing="1" fill="${headCol(C)}">FINAL PLACINGS</text>`;
  const top = y + 8;
  s += `<rect x="${x}" y="${top}" width="${BOX_W}" height="${pl.length * 22 + 8}" rx="8" fill="${C.card}" stroke="${C.border}"/>`;
  pl.forEach((row, i) => {
    const ty = top + 20 + i * 22;
    s += `<text x="${x + 10}" y="${ty}" font-family="${MONO}" font-size="11" font-weight="700" fill="${C.gold}">${esc(row.place)}</text>`;
    s += seedMark(x + 74, ty, row.team, C, "middle");
    s += `<text x="${x + 86}" y="${ty}" font-family="${FONT}" font-size="12" font-weight="${row.team ? 600 : 400}" fill="${row.team ? C.chalk : C.chalkDim}"${row.team ? "" : ' font-style="italic"'}>${esc(clip(row.team || row.pending, 16))}</text>`;
  });
  return { svg: s, bottom: top + pl.length * 22 + 8 };
}

export function placings(data, games, results) {
  const rows = [];
  const gf = data.grandFinal;
  if (!gf) return rows;
  const r14 = results[gf.id];
  const reset = data.bracketReset && results[data.bracketReset.id];
  const teamA = resolveTeam(gf.teamA, games, results), teamB = resolveTeam(gf.teamB, games, results);
  let champ = null, second = null;
  if (r14 && r14.winner === "A") { champ = teamA; second = teamB; }
  else if (r14 && r14.winner === "B" && !data.bracketReset) { champ = teamB; second = teamA; } // one game, winner takes it
  else if (r14 && r14.winner === "B" && reset && (reset.winner === "A" || reset.winner === "B")) {
    champ = reset.winner === "A" ? teamA : teamB; second = reset.winner === "A" ? teamB : teamA;
  }
  const decider = r14 && r14.winner === "B" && data.bracketReset ? data.bracketReset.id : gf.id;
  rows.push({ place: "1st", team: champ, pending: `Winner of ${decider}` });
  rows.push({ place: "2nd", team: second, pending: `Loser of ${decider}` });
  // losers-bracket rounds, last to first (columns from the drawn layout, so hand-built brackets work too)
  const lay = layoutSection(data.lbRounds || []);
  const byCol = {};
  lay.items.forEach((it) => (byCol[it.col] = byCol[it.col] || []).push(it.game));
  let next = 3;
  Object.keys(byCol).map(Number).sort((a, b) => b - a).forEach((c) => {
    const list = byCol[c].slice().sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
    const loserOf = (g) => {
      const r = results[g.id];
      return r && (r.winner === "A" || r.winner === "B") ? resolveTeam(r.winner === "A" ? g.teamB : g.teamA, games, results) : null;
    };
    placeGroup(rows, list, next, loserOf, data.seeds, (g) => gameSides("doubleElim", data, g.id, results));
    next += list.length;
  });
  return rows;
}

// Triple elimination: 1st and 2nd from the championship series, 3rd = the team knocked out in F1/F2, then the
// 2-loss bracket's losers, last round to first (every loss there is a team's 3rd).
export function placingsTriple(data, games, results) {
  const rows = [];
  const fin = data.finals || [];
  if (fin.length < 3) return rows;
  const st = tripleFinals(data, resultWinner(results));
  const W = resolveTeam(data.wbChampion, games, results);
  const S = resolveTeam(fin[2].teamB, games, results);
  const champ = st.champion ? resolveTeam(st.champion, games, results) : null;
  const second = champ ? (champ === W ? S : W) : null;
  const oneGame = fin.length === 3; // one championship game: name it
  rows.push({ place: "1st", team: champ, pending: oneGame ? `Winner of ${fin[2].id}` : "Series winner" });
  rows.push({ place: "2nd", team: second, pending: oneGame ? `Loser of ${fin[2].id}` : "Series loser" });
  const [f1, f2] = fin;
  const r1 = results[f1.id], r2 = results[f2.id];
  const loserOf = (g, r) => (r && (r.winner === "A" || r.winner === "B") ? resolveTeam(r.winner === "A" ? g.teamB : g.teamA, games, results) : null);
  let third = null;
  if (r1 && r1.winner === "A") third = loserOf(f1, r1);
  else if (r1 && r1.winner === "B") third = loserOf(f2, r2);
  rows.push({ place: "3rd", team: third, pending: r1 && r1.winner === "B" ? `Loser of ${f2.id}` : `Loser of ${f1.id}/${f2.id}` });
  const lay = layoutSection(data.lb2Rounds || []);
  const byCol = {};
  lay.items.forEach((it) => (byCol[it.col] = byCol[it.col] || []).push(it.game));
  let next = 4;
  Object.keys(byCol).map(Number).sort((a, b) => b - a).forEach((c) => {
    const list = byCol[c].slice().sort((a, b) => Number(a.id.slice(1)) - Number(b.id.slice(1)));
    placeGroup(rows, list, next, (g) => loserOf(g, results[g.id]), data.seeds, (g) => gameSides("tripleElim", data, g.id, results));
    next += list.length;
  });
  return rows;
}

// ---------- SVG ----------

// Seed numbers (1 = top seed), so umpires can tell who is the higher seed. Set by buildBracketSVG from data.seeds.
let SEED = {};
let SCHED = {};
let UMPS = {};
const NEEDS_COLOUR = "#E5484D";
const umpText = (key) => (UMPS[key] && UMPS[key].ump ? `Ump: ${UMPS[key].ump}` : "");
export const LATE_COLOUR = "#FF8A3D"; // times moved since the plan (games running long)
// Light mode (Dec 24): the picture follows the viewer's mode, and these two need to be darker on cream to read.
const lightBg = (C) => {
  const m = /^#([0-9A-Fa-f]{6})/.exec((C && C.bg) || "");
  if (!m) return false;
  const n = parseInt(m[1], 16);
  return (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) > 150;
};
const lateOf = (C) => (lightBg(C) ? "#B45309" : LATE_COLOUR);
// "If needed" games, which may never be played (Jamie, Dec 30: "lets make 'if games' a different color"): blue, with
// a dashed outline so it still reads on a tournament whose own colour is blue. Once a game is needed it draws like
// any other game; once it's known not to be needed it's greyed out.
export const IF_COLOUR = "#6CB6FF";
const ifOf = (C) => (lightBg(C) ? "#1D5FA8" : IF_COLOUR);
const needsOf = (C) => (lightBg(C) ? "#B91C1C" : NEEDS_COLOUR);
const seedOf = (team) => (team && SEED[team]) || null;
const seedMark = (x, y, team, C, anchor = "start") => {
  const n = seedOf(team);
  return n ? `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="${MONO}" font-size="11" font-weight="700" fill="${C.gold}">${n}</text>` : "";
};

// The original planned time, greyed out and struck through, kept beside a moved time.
function greyWas(x, y, planWhen, C, anchor) {
  const t = fmtWhen(planWhen);
  if (!t) return "";
  const w = t.length * 6.1; // ~11px font
  const x1 = anchor === "end" ? x - w : x;
  return `<text x="${x}" y="${y}" text-anchor="${anchor}" font-family="${FONT}" font-size="11" fill="${C.chalkDim}" opacity="0.75">${esc(t)}</text><line x1="${x1}" y1="${y - 3.5}" x2="${x1 + w}" y2="${y - 3.5}" stroke="${C.chalkDim}" stroke-opacity="0.75"/>`;
}

const FONT = "Inter, 'Helvetica Neue', Arial, sans-serif";

// Second tournament colour (Jamie, Dec 20). Headings use it; the standings tables get a main / second colour
// stripe and the title rule turns two-tone. No second colour = today's look (headings in the main colour).
const hasTrim = (C) => !!(C && C.stripeTrim && C.stripeTrim !== "transparent");
const headCol = (C) => (hasTrim(C) ? C.trim : C.gold);
let CLIP_N = 0;
function topStripe(C, x, y, w, h, rx) {
  if (!hasTrim(C)) return "";
  const id = `dhqclip${++CLIP_N}`;
  const main = Math.round(w * 0.75);
  return `<clipPath id="${id}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/></clipPath>` +
    `<g clip-path="url(#${id})"><rect x="${x}" y="${y}" width="${main}" height="4" fill="${C.stripeMain}"/><rect x="${x + main}" y="${y}" width="${w - main}" height="4" fill="${C.stripeTrim}"/></g>`;
}
function titleRule(C, x1, x2, y) {
  if (!hasTrim(C)) return `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${C.gold}" stroke-opacity="0.5"/>`;
  const mid = x1 + Math.round((x2 - x1) * 0.75);
  return `<line x1="${x1}" y1="${y}" x2="${mid}" y2="${y}" stroke="${C.stripeMain}" stroke-width="2"/><line x1="${mid}" y1="${y}" x2="${x2}" y2="${y}" stroke="${C.stripeTrim}" stroke-width="2"/>`;
}
// Wrap the details line into lines that fit maxW (approx. 6.4 px per character at 12 px).
function wrapParts(parts, maxW) {
  const lines = [];
  let cur = "";
  for (const p of parts) {
    const next = cur ? `${cur} · ${p}` : p;
    if (cur && next.length * 6.4 > maxW) { lines.push(cur); cur = p; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines;
}
const MONO = "'IBM Plex Mono', Menlo, Consolas, monospace";
const BOX_W = 196, ROW_H = 24, BOX_H = ROW_H * 2, COL_GAP = 44, ROW_UNIT = 78, PAD = 28;

const elimRoundName = (i, total) => (total - i === 1 ? "Final" : total - i === 2 ? "Semifinals" : total - i === 3 ? "Quarterfinals" : `Round ${i + 1}`);

function gameBox(x, y, game, games, results, C, ifNeeded = false) {
  const r = results && results[game.id];
  const done = r && (r.winner === "A" || r.winner === "B");
  const rows = [["A", game.teamA, r && r.scoreA], ["B", game.teamB, r && r.scoreB]];
  let s = `<g><text x="${x}" y="${y - 6}" font-family="${MONO}" font-size="11" fill="${ifNeeded ? ifOf(C) : C.gold}">${esc(game.id)}</text>`;
  const sc = SCHED[game.id];
  const when = fmtSchedule(sc);
  const ut = umpText(game.id);
  if (ut) s += `<text x="${x + 2}" y="${y + BOX_H + 13}" font-family="${FONT}" font-size="10.5" fill="${UMPS[game.id].needs ? needsOf(C) : C.chalkDim}">${esc(clip(ut, sc && sc.changed ? 18 : 34))}</text>`;
  if (when) s += `<text x="${x + BOX_W}" y="${y - 6}" text-anchor="end" font-family="${FONT}" font-size="11" font-weight="${sc.changed ? 800 : 600}" fill="${sc.changed ? lateOf(C) : C.chalk}">${esc(clip(when, 30))}</text>`;
  if (sc && sc.changed) {
    s += `<rect x="${x - 2}" y="${y - 2}" width="${BOX_W + 4}" height="${BOX_H + 4}" rx="9" fill="none" stroke="${lateOf(C)}" stroke-width="1.5"/>`;
    s += greyWas(x + BOX_W, y + BOX_H + 13, sc.planWhen, C, "end");
  }
  s += `<rect x="${x}" y="${y}" width="${BOX_W}" height="${BOX_H}" rx="8" fill="${C.card}" stroke="${ifNeeded ? ifOf(C) : done ? C.goldEdge : C.border}"${ifNeeded ? ' stroke-width="1.5" stroke-dasharray="5 4"' : ""}/>`;
  s += `<line x1="${x}" y1="${y + ROW_H}" x2="${x + BOX_W}" y2="${y + ROW_H}" stroke="${C.border}"/>`;
  rows.forEach(([side, slot, score], i) => {
    const decided = !!resolveTeam(slot, games, results);
    const won = done && r.winner === side;
    const lost = done && r.winner !== side;
    const nameColor = won ? C.chalk : lost ? C.chalkDim : decided ? C.chalk : C.chalkDim;
    const ty = y + ROW_H * i + 16;
    const team = resolveTeam(slot, games, results);
    s += seedMark(x + 18, ty, team, C, "middle");
    s += `<text x="${x + 32}" y="${ty}" font-family="${FONT}" font-size="13" font-weight="${won ? 700 : 500}" fill="${nameColor}"${decided ? "" : ' font-style="italic"'}>${esc(clip(slotLabel(slot, games, results), 20))}</text>`;
    if (num(score) != null) s += `<text x="${x + BOX_W - 10}" y="${ty}" text-anchor="end" font-family="${MONO}" font-size="13" font-weight="700" fill="${won ? C.gold : C.chalkDim}">${num(score)}</text>`;
    else if (won) s += `<text x="${x + BOX_W - 10}" y="${ty}" text-anchor="end" font-family="${FONT}" font-size="12" font-weight="700" fill="${C.gold}">W</text>`;
  });
  return s + "</g>";
}

function elimSection(title, rounds, roundName, games, results, C, x0, y0) {
  const lay = layoutSection(rounds);
  const pos = {};
  lay.items.forEach((it) => (pos[it.game.id] = { x: x0 + it.col * (BOX_W + COL_GAP), y: y0 + 50 + it.y * ROW_UNIT }));
  let s = title ? `<text x="${x0}" y="${y0}" font-family="${FONT}" font-size="15" font-weight="700" letter-spacing="1" fill="${headCol(C)}">${esc(title)}</text>` : "";
  for (let i = 0; i < lay.cols; i++)
    s += `<text x="${x0 + i * (BOX_W + COL_GAP)}" y="${y0 + 18}" font-family="${FONT}" font-size="12" font-weight="600" fill="${C.chalkDim}">${esc(roundName(i, lay.cols))}</text>`;
  // connectors from each feeder to the slot it fills
  lay.items.forEach((it) =>
    [it.game.teamA, it.game.teamB].forEach((slot, si) => {
      if (!slot || !slot.winnerOf || !pos[slot.winnerOf]) return;
      const a = pos[slot.winnerOf], b = pos[it.game.id];
      const x1 = a.x + BOX_W, y1 = a.y + BOX_H / 2, x2 = b.x, y2 = b.y + ROW_H * si + ROW_H / 2, mx = x1 + COL_GAP / 2;
      s += `<path d="M${x1} ${y1} H${mx} V${y2} H${x2}" fill="none" stroke="${C.border}" stroke-width="2"/>`;
    })
  );
  lay.items.forEach((it) => (s += gameBox(pos[it.game.id].x, pos[it.game.id].y, it.game, games, results, C)));
  const width = lay.cols * (BOX_W + COL_GAP) - COL_GAP;
  const height = 50 + (lay.rows - 1) * ROW_UNIT + BOX_H;
  return { svg: s, width: Math.max(width, 0), height, pos, cols: lay.cols };
}

function rrBlock(title, teams, games, results, C, x0, y0, width) {
  let s = `<text x="${x0}" y="${y0}" font-family="${FONT}" font-size="15" font-weight="700" letter-spacing="1" fill="${headCol(C)}">${esc(title)}</text>`;
  let y = y0 + 22;
  if (teams && teams.length) {
    const table = standings(teams, games, results);
    const cols = [["GP", "gp"], ["W", "w"], ["L", "l"], ["T", "tie"], ["RF", "rf"], ["RA", "ra"]];
    s += `<rect x="${x0}" y="${y}" width="${width}" height="${24 + table.length * 22 + 8}" rx="10" fill="${C.card}" stroke="${C.border}"/>`;
    s += topStripe(C, x0, y, width, 24 + table.length * 22 + 8, 10);
    s += `<text x="${x0 + 12}" y="${y + 17}" font-family="${FONT}" font-size="11" font-weight="600" fill="${C.chalkDim}">SEED / TEAM</text>`;
    cols.forEach(([h], i) => (s += `<text x="${x0 + width - 12 - (cols.length - 1 - i) * 38}" y="${y + 17}" text-anchor="end" font-family="${FONT}" font-size="11" font-weight="600" fill="${C.chalkDim}">${h}</text>`));
    table.forEach((row, ri) => {
      const ry = y + 24 + ri * 22 + 15;
      s += seedMark(x0 + 20, ry, row.team, C, "middle");
      s += `<text x="${x0 + 34}" y="${ry}" font-family="${FONT}" font-size="13" font-weight="${ri === 0 && row.gp ? 700 : 500}" fill="${C.chalk}">${esc(clip(row.team, 24))}</text>`;
      cols.forEach(([, k], i) => (s += `<text x="${x0 + width - 12 - (cols.length - 1 - i) * 38}" y="${ry}" text-anchor="end" font-family="${MONO}" font-size="13" fill="${k === "w" ? C.gold : C.chalk}">${row[k]}</text>`));
    });
    y += 24 + table.length * 22 + 8 + 18;
  }
  const byRound = {};
  games.forEach((g) => (byRound[g.round] = byRound[g.round] || []).push(g));
  Object.keys(byRound).sort((a, b) => a - b).forEach((round) => {
    s += `<text x="${x0}" y="${y + 12}" font-family="${FONT}" font-size="12" font-weight="600" fill="${C.chalkDim}">Round ${esc(round)}</text>`;
    y += 18;
    byRound[round].forEach((g) => {
      const when = fmtSchedule(SCHED[g.key]);
      if (when) y += 14; // room for the time line above the row
      const r = results && results[g.key];
      const h = num(r && r.scoreHome), a = num(r && r.scoreAway);
      const done = h != null && a != null;
      s += `<rect x="${x0}" y="${y}" width="${width}" height="26" rx="6" fill="${C.card}" stroke="${C.border}"/>`;
      const awayWon = done && a > h, homeWon = done && h > a;
      s += seedMark(x0 + 16, y + 17, g.away, C, "middle");
      s += `<text x="${x0 + 30}" y="${y + 17}" font-family="${FONT}" font-size="13" font-weight="${awayWon ? 700 : 500}" fill="${done && !awayWon ? C.chalkDim : C.chalk}">${esc(clip(g.away, 16))}</text>`;
      s += `<text x="${x0 + width / 2}" y="${y + 17}" text-anchor="middle" font-family="${MONO}" font-size="13" font-weight="700" fill="${done ? C.gold : C.chalkDim}">${done ? `${a} – ${h}` : "@"}</text>`;
      const sc = SCHED[g.key];
      if (when) s += `<text x="${x0 + width / 2}" y="${y - 3}" text-anchor="middle" font-family="${FONT}" font-size="11" font-weight="${sc.changed ? 800 : 600}" fill="${sc.changed ? lateOf(C) : C.chalk}">${esc(clip(when, 34))}</text>`;
      if (sc && sc.changed) s += greyWas(x0 + width, y - 3, sc.planWhen, C, "end");
      const ut = umpText(g.key);
      if (ut) s += `<text x="${x0 + 2}" y="${y - 3}" font-family="${FONT}" font-size="10.5" fill="${UMPS[g.key].needs ? needsOf(C) : C.chalkDim}">${esc(clip(ut, 20))}</text>`;
      s += seedMark(x0 + width - 16, y + 17, g.home, C, "middle");
      s += `<text x="${x0 + width - 30}" y="${y + 17}" text-anchor="end" font-family="${FONT}" font-size="13" font-weight="${homeWon ? 700 : 500}" fill="${done && !homeWon ? C.chalkDim : C.chalk}">${esc(clip(g.home, 16))}</text>`;
      y += 30;
    });
    y += 8;
  });
  return { svg: s, height: y - y0 };
}

// ---------- DiamondHQ brand bar (Dec 30) ----------
// The same black-and-gold strip along the bottom of every picture, whatever the tournament's colours, the viewer's
// light / dark mode or skin, so a saved or shared picture always reads as DiamondHQ (Jamie, Dec 30: "we need to
// improve our branding on tournament bracket images"). It replaces the small footer line.
// The wordmark is a drawn shape (Barlow Condensed 700, the app's display font; SIL Open Font License), not typed
// text: a picture made from an SVG can't load web fonts, so typed text would look different on every phone.
// To redraw it: claude/BRACKET_BRAND_BAR_DEC30.md has the script.
export const BRAND_BAR_H = 76;
export const DHQ_TAGLINE = "Live scoring \u00B7 Stats \u00B7 Leagues \u00B7 Tournaments";
export const DHQ_SITE = "diamondhq.ca";
const DHQ_BLACK = "#0A0A0A", DHQ_GOLD = "#D4AF37", DHQ_INK = "#141210", DHQ_SOFT = "#C9C3B5";
const DHQ_WORDMARK = { advance: 4091, unitsPerEm: 1000, d: "M44 -12V-688Q44 -693 48 -696Q51 -700 56 -700H237Q328 -700 383 -647Q438 -594 438 -506V-194Q438 -106 383 -53Q328 0 237 0H56Q51 0 48 -4Q44 -7 44 -12ZM190 -121 235 -122Q262 -123 279 -145Q296 -167 297 -203V-497Q297 -535 280 -557Q263 -579 234 -579H190Q185 -579 185 -574V-126Q185 -121 190 -121ZM506 -651Q506 -686 528 -708Q550 -730 585 -730Q620 -730 642 -708Q663 -686 663 -651Q663 -617 641 -594Q619 -572 585 -572Q551 -572 528 -594Q506 -617 506 -651ZM516 -12V-502Q516 -507 520 -510Q523 -514 528 -514H645Q650 -514 654 -510Q657 -507 657 -502V-12Q657 -7 654 -4Q650 0 645 0H528Q523 0 520 -4Q516 -7 516 -12ZM1110 -355V-12Q1110 -7 1106 -4Q1103 0 1098 0H981Q976 0 972 -4Q969 -7 969 -12V-34Q969 -37 967 -38Q965 -39 963 -36Q930 6 861 8Q803 8 760 -24Q718 -56 718 -146Q718 -239 770 -274Q821 -309 918 -309H964Q969 -309 969 -314V-339Q969 -366 954 -384Q940 -401 918 -401Q901 -401 890 -390Q878 -380 875 -361Q874 -349 862 -349L742 -350Q730 -350 730 -362Q735 -435 787 -478Q839 -522 919 -522Q1004 -522 1057 -476Q1110 -430 1110 -355ZM969 -158V-205Q969 -210 964 -210H923Q896 -210 880 -194Q863 -179 863 -152Q863 -127 876 -114Q888 -101 909 -101Q932 -101 950 -116Q969 -132 969 -158ZM1782 -347V-12Q1782 -7 1778 -4Q1775 0 1770 0H1653Q1648 0 1644 -4Q1641 -7 1641 -12V-338Q1641 -368 1629 -384Q1617 -401 1597 -401Q1575 -401 1562 -384Q1550 -368 1550 -338V-12Q1550 -7 1546 -4Q1543 0 1538 0H1422Q1417 0 1414 -4Q1410 -7 1410 -12V-338Q1410 -368 1398 -384Q1386 -401 1366 -401Q1344 -401 1332 -384Q1319 -368 1319 -338V-12Q1319 -7 1316 -4Q1312 0 1307 0H1190Q1185 0 1182 -4Q1178 -7 1178 -12V-502Q1178 -507 1182 -510Q1185 -514 1190 -514H1307Q1312 -514 1316 -510Q1319 -507 1319 -502V-489Q1319 -486 1321 -485Q1323 -484 1325 -486Q1345 -506 1369 -514Q1393 -522 1415 -522Q1493 -522 1527 -460L1529 -459Q1532 -459 1536 -465Q1557 -497 1586 -510Q1616 -522 1646 -522Q1714 -522 1748 -476Q1782 -430 1782 -347ZM1847 -160V-354Q1847 -430 1898 -476Q1949 -522 2037 -522Q2126 -522 2177 -476Q2228 -430 2228 -354V-160Q2228 -82 2178 -37Q2127 8 2037 8Q1948 8 1898 -37Q1847 -82 1847 -160ZM2087 -171V-344Q2087 -369 2073 -385Q2059 -401 2037 -401Q2015 -401 2002 -385Q1988 -369 1988 -344V-171Q1988 -146 2002 -130Q2015 -114 2037 -114Q2059 -114 2073 -130Q2087 -146 2087 -171ZM2671 -351V-12Q2671 -7 2668 -4Q2664 0 2659 0H2542Q2537 0 2534 -4Q2530 -7 2530 -12V-340Q2530 -369 2518 -385Q2507 -401 2485 -401Q2462 -401 2450 -384Q2437 -368 2437 -338V-12Q2437 -7 2434 -4Q2430 0 2425 0H2308Q2303 0 2300 -4Q2296 -7 2296 -12V-502Q2296 -507 2300 -510Q2303 -514 2308 -514H2425Q2430 -514 2434 -510Q2437 -507 2437 -502V-483Q2437 -480 2440 -480Q2442 -480 2446 -484Q2478 -522 2535 -522Q2603 -522 2637 -477Q2671 -432 2671 -351ZM2983 -700H3100Q3105 -700 3108 -696Q3112 -693 3112 -688V-12Q3112 -7 3108 -4Q3105 0 3100 0H2983Q2978 0 2974 -4Q2971 -7 2971 -12V-28Q2971 -31 2969 -32Q2967 -32 2965 -30Q2931 8 2875 8Q2806 8 2771 -36Q2736 -81 2736 -160V-354Q2736 -435 2772 -478Q2807 -522 2875 -522Q2897 -522 2921 -514Q2945 -505 2965 -483Q2967 -481 2969 -482Q2971 -482 2971 -485V-688Q2971 -693 2974 -696Q2978 -700 2983 -700ZM2971 -157V-357Q2968 -377 2955 -389Q2942 -401 2924 -401Q2903 -401 2890 -385Q2877 -369 2877 -344V-170Q2877 -145 2890 -129Q2903 -113 2924 -113Q2942 -113 2955 -125Q2968 -137 2971 -157ZM3457 -700H3574Q3579 -700 3582 -696Q3586 -693 3586 -688V-12Q3586 -7 3582 -4Q3579 0 3574 0H3457Q3452 0 3448 -4Q3445 -7 3445 -12V-285Q3445 -290 3440 -290H3340Q3335 -290 3335 -285V-12Q3335 -7 3332 -4Q3328 0 3323 0H3206Q3201 0 3198 -4Q3194 -7 3194 -12V-688Q3194 -693 3198 -696Q3201 -700 3206 -700H3323Q3328 -700 3332 -696Q3335 -693 3335 -688V-416Q3335 -411 3340 -411H3440Q3445 -411 3445 -416V-688Q3445 -693 3448 -696Q3452 -700 3457 -700ZM4057 -503V-197Q4057 -127 4024 -76Q3992 -25 3935 -4Q3931 -3 3931 1V86Q3931 91 3928 94Q3924 98 3919 98H3802Q3797 98 3794 94Q3790 91 3790 86V1Q3790 -3 3786 -4Q3729 -25 3696 -76Q3664 -127 3664 -197V-503Q3664 -564 3688 -610Q3713 -657 3758 -682Q3802 -708 3860 -708Q3949 -708 4003 -652Q4057 -595 4057 -503ZM3805 -182Q3805 -151 3820 -132Q3835 -113 3860 -113Q3885 -113 3900 -132Q3916 -151 3916 -182V-518Q3916 -549 3900 -568Q3885 -587 3860 -587Q3835 -587 3820 -568Q3805 -549 3805 -518Z" };
// The plate logo file is 300 x 402 with clear margins; this is the part with the logo in it, so it can be drawn full height.
const LOGO_FILE = { w: 300, h: 402 }, LOGO_BOX = { x: 39, y: 69, w: 222, h: 263 };

const isDataImage = (u) => /^data:image\//.test(u || ""); // a canvas can't load outside images
const plateW = (h) => Math.round((h * LOGO_BOX.w) / LOGO_BOX.h);
// The plate logo h px tall, with its top-left corner at x, y.
const plateLogo = (x, y, h, logoDataUrl) =>
  `<svg x="${x}" y="${y}" width="${plateW(h)}" height="${h}" viewBox="${LOGO_BOX.x} ${LOGO_BOX.y} ${LOGO_BOX.w} ${LOGO_BOX.h}"><image width="${LOGO_FILE.w}" height="${LOGO_FILE.h}" href="${esc(logoDataUrl)}" xlink:href="${esc(logoDataUrl)}"/></svg>`;

// The big logo under FINAL PLACINGS (Jamie, Dec 30: "should the logo be on the other side of the bracket page where
// all the room is under the final standing list?"). It fills the open space there, between CREST_MIN and CREST_MAX
// tall; when the space is smaller than CREST_MIN the picture grows to fit it.
export const CREST_MIN = 110, CREST_MAX = 150, CREST_GAP = 16;
// top: the bottom of the placings box. bottom: the bottom of the bracket. Returns the logo and where it ends.
export function crest(x, top, bottom, logoDataUrl) {
  const h = Math.max(CREST_MIN, Math.min(CREST_MAX, Math.floor(bottom + 10 - (top + CREST_GAP))));
  const y = top + CREST_GAP;
  return { svg: `<g data-dhq="crest">${plateLogo(Math.round(x + (BOX_W - plateW(h)) / 2), y, h, logoDataUrl)}</g>`, bottom: y + h, height: h };
}

// width: the picture's width. y: the bar's top edge (the bar runs to the bottom of the picture).
// logoDataUrl "" = no logo in the bar (the big logo under FINAL PLACINGS is in the picture instead).
export function brandBar(width, y, logoDataUrl = "") {
  const logoH = 60, logoW = plateW(logoH);
  const hasLogo = isDataImage(logoDataUrl);
  const tx = PAD + (hasLogo ? logoW + 12 : 0);
  const size = 26, k = size / DHQ_WORDMARK.unitsPerEm;
  const pillW = 128, pillH = 26, pillX = width - PAD - pillW, pillY = y + 16;
  let s = `<g data-dhq="brand-bar"><rect x="0" y="${y}" width="${width}" height="${BRAND_BAR_H}" fill="${DHQ_BLACK}"/>`;
  s += `<rect x="0" y="${y}" width="${width}" height="2" fill="${DHQ_GOLD}"/>`;
  if (hasLogo) s += plateLogo(PAD, y + 9, logoH, logoDataUrl);
  s += `<path transform="translate(${tx} ${y + 38}) scale(${k})" fill="${DHQ_GOLD}" d="${DHQ_WORDMARK.d}"><title>DiamondHQ</title></path>`;
  s += `<text x="${tx}" y="${y + 58}" font-family="${FONT}" font-size="12" fill="${DHQ_SOFT}">${esc(DHQ_TAGLINE)}</text>`;
  s += `<rect x="${pillX}" y="${pillY}" width="${pillW}" height="${pillH}" rx="${pillH / 2}" fill="${DHQ_GOLD}"/>`;
  s += `<text x="${pillX + pillW / 2}" y="${pillY + 17.5}" text-anchor="middle" font-family="${FONT}" font-size="13" font-weight="700" fill="${DHQ_INK}">${DHQ_SITE}</text>`;
  return s + "</g>";
}

const FORMAT_NAMES = { singleElim: "Single elimination", doubleElim: "Double elimination", tripleElim: "Triple elimination", roundRobin: "Round robin", roundRobinPools: "Round robin (pools)" };

/**
 * Build the bracket image.
 * @param {object} p
 * @param {string} p.type      tournaments/{id}.bracketType
 * @param {object} p.data      tournaments/{id}.bracketData
 * @param {object} p.results   { [key]: result } from tournaments/{id}/gameResults
 * @param {string} p.title     tournament name
 * @param {object} p.colors    real hex colours (getThemeHex() or THEME_DEFAULTS)
 * @param {string} [p.subtitle] e.g. "Updated Dec 15, 2026"
 * @param {string} [p.logoDataUrl] DiamondHQ plate logo for the brand bar (a data: URL)
 * @returns {{ svg: string, width: number, height: number }}
 */
// The exporter's own skin behind the picture (Jamie, Dec 20: exports carry the exporter's personal options).
// skinDataUrl must be a data: URL (an SVG drawn into a canvas can't load outside images). Tile 260 px.
function skinLayer(skinDataUrl) {
  if (!skinDataUrl || !/^data:image\//.test(skinDataUrl)) return "";
  return `<defs><pattern id="dhqSkin" width="260" height="260" patternUnits="userSpaceOnUse"><image href="${skinDataUrl}" xlink:href="${skinDataUrl}" width="260" height="260"/></pattern></defs><rect width="100%" height="100%" fill="url(#dhqSkin)"/>`;
}
export { skinLayer };

export function buildBracketSVG({ type, data, results = {}, schedule = {}, gameLengthMin, day = {}, umps = {}, title = "Tournament", colors: C, subtitle = "", logoDataUrl = "", stacked = false, skinDataUrl = "" }) {
  // stacked: pools one above the other for an upright phone (Jamie, Dec 20); side by side otherwise.
  CLIP_N = 0;
  SCHED = {};
  UMPS = {};
  try {
    SCHED = computeSchedule(type, data, schedule || {}, gameLengthMin, day);
    UMPS = computeUmps(type, data, SCHED, results, umps, schedule || {}, gameLengthMin);
  } catch (e) {
    SCHED = SCHED || {};
  }
  if (!data || !FORMAT_NAMES[type]) throw new Error("No bracket to draw yet.");
  const games = gameIndex(type, data);
  SEED = {};
  (Array.isArray(data.seeds) ? data.seeds : []).forEach((t, i) => typeof t === "string" && SEED[t] == null && (SEED[t] = i + 1));
  // Header: title and details on one line when they fit; otherwise the details wrap under the title (Dec 20).
  const shownTitle = clip(title, 48);
  const rrNote = type === "roundRobin" || type === "roundRobinPools" ? "Scores read Away – Home (home bats last)" : "";
  // any game still drawn as "if needed"?
  const anyIf =
    type === "doubleElim" ? !!(data.bracketReset && data.grandFinal && !resultWinner(results)(data.grandFinal.id))
    : type === "tripleElim" && (data.finals || []).length >= 3 ? tripleFinals(data, resultWinner(results)).games.some((g) => g.status === "if")
    : false;
  const detailParts = [FORMAT_NAMES[type], subtitle, Array.isArray(data.seeds) && data.seeds.length ? "Coloured number = seed" : "", anyIf ? "Blue dashed = if needed" : "", rrNote].filter(Boolean);
  const detailX = PAD + Math.ceil(shownTitle.length * 11.5) + 16;
  const moved = Object.values(SCHED).some((x) => x.changed);
  let detailLines = null; // set below once the width is known
  let headerH = 48; // tightened Dec 15: title and details on one line
  const layoutHeader = (width) => {
    const oneLine = detailParts.join(" · ");
    const movedW = moved ? 140 : 0; // "Orange = time moved" at the right of the title line
    if (detailX + oneLine.length * 6.4 + movedW <= width - PAD) { detailLines = null; headerH = 48; return; }
    detailLines = wrapParts(detailParts, width - PAD * 2);
    headerH = 58 + (detailLines.length + (moved ? 1 : 0)) * 16; // 10 px more air between the rule and the first heading
  };
  if (stacked && type === "roundRobinPools") layoutHeader(460);
  let body = "", w = 0, h = 0;
  let crestAt = null; // { x, top }: where the big logo goes (under FINAL PLACINGS); the picture grows to fit it
  let crestDrawn = false; // triple elimination places the big logo itself when the list sits beside the winners bracket
  if (type === "singleElim") {
    const sec = elimSection("", data.rounds, elimRoundName, games, results, C, PAD, PAD + headerH);
    body = sec.svg; w = sec.width; h = sec.height;
    // placings in the column after the final, under its level
    const px = PAD + sec.cols * (BOX_W + COL_GAP);
    const finalY = Math.max(...Object.values(sec.pos).filter((p) => p.x === PAD + (sec.cols - 1) * (BOX_W + COL_GAP)).map((p) => p.y));
    const pb = placingsBox(placingsSingle(data, games, results), px, (isFinite(finalY) ? finalY : PAD + headerH + 50) - 8, C);
    body += pb.svg;
    crestAt = { x: px, top: pb.bottom };
    w = px + BOX_W - PAD;
    h = Math.max(h, pb.bottom - (PAD + headerH));
  } else if (type === "doubleElim") {
    const wb = elimSection("WINNERS BRACKET", data.wbRounds, (i) => `Round ${i + 1}`, games, results, C, PAD, PAD + headerH);
    const lbY = PAD + headerH + wb.height + 46;
    const lb = elimSection("LOSERS BRACKET", data.lbRounds, (i) => `Round ${i + 1}`, games, results, C, PAD, lbY);
    body = wb.svg + lb.svg;
    w = Math.max(wb.width, lb.width);
    h = wb.height + 46 + lb.height;
    const gf = data.grandFinal;
    if (gf) {
      // Championship sits in the column after the winners final, level with it (Jamie, Dec 15).
      // If the losers final is further right, the championship moves over to its column.
      const colX = (c) => PAD + c * (BOX_W + COL_GAP);
      const wbFinal = gf.teamA && gf.teamA.winnerOf && wb.pos[gf.teamA.winnerOf];
      const lbFinal = gf.teamB && gf.teamB.winnerOf && lb.pos[gf.teamB.winnerOf];
      let col = wb.cols;
      if (lbFinal) col = Math.max(col, Math.round((lbFinal.x - PAD) / (BOX_W + COL_GAP)));
      const gfX = colX(col);
      const gfY = wbFinal ? wbFinal.y : PAD + headerH + 50;
      const headY = PAD + headerH + 18;
      body += `<text x="${gfX}" y="${headY}" font-family="${FONT}" font-size="12" font-weight="700" fill="${headCol(C)}">Championship</text>`;
      const line = (d, dashed) => `<path d="${d}" fill="none" stroke="${C.border}" stroke-width="2"${dashed ? ' stroke-dasharray="6 5"' : ""}/>`;
      // winners final → championship (top slot)
      if (wbFinal) {
        const x1 = wbFinal.x + BOX_W, y1 = wbFinal.y + BOX_H / 2, y2 = gfY + ROW_H / 2;
        body += line(`M${x1} ${y1} H${(x1 + gfX) / 2} V${y2} H${gfX}`);
      }
      // losers final → championship (bottom slot)
      if (lbFinal) {
        if (Math.abs(lbFinal.x - gfX) < 1) body += line(`M${gfX + 50} ${lbFinal.y} V${gfY + BOX_H}`); // left of the time label
        else {
          const x1 = lbFinal.x + BOX_W, y1 = lbFinal.y + BOX_H / 2, mx = gfX - COL_GAP / 2;
          body += line(`M${x1} ${y1} H${mx} V${gfY + ROW_H * 1.5} H${gfX}`);
        }
      }
      body += gameBox(gfX, gfY, gf, games, results, C);
      w = Math.max(w, gfX + BOX_W - PAD);
      const rX = gfX + BOX_W + COL_GAP;
      let placeY = gfY - 8; // no if-needed game: the placings sit in the next column, level with the championship
      if (data.bracketReset) {
        const won = resultWinner(results)(gf.id);
        const lbChampWon = won === "B", notNeeded = won === "A", open = !won; // open = still "if needed"
        const reset = { id: data.bracketReset.id, teamA: gf.teamA, teamB: gf.teamB };
        body += `<text x="${rX}" y="${headY}" font-family="${FONT}" font-size="12" font-weight="600" fill="${open ? ifOf(C) : C.chalkDim}">${lbChampWon ? "Bracket reset" : notNeeded ? "Not needed" : "If needed"}</text>`;
        body += `<path d="M${gfX + BOX_W} ${gfY + BOX_H / 2} H${rX}" fill="none" stroke="${open ? ifOf(C) : C.border}" stroke-width="2" stroke-dasharray="6 5"/>`;
        const box = gameBox(rX, gfY, reset, { ...games, [reset.id]: reset }, results, C, open);
        body += notNeeded ? `<g opacity="0.35">${box}</g>` : box;
        if (open) body += `<text x="${rX}" y="${gfY + BOX_H + 28}" font-family="${FONT}" font-size="11" fill="${C.chalkDim}">Only if the LB champion wins ${esc(gf.id)}</text>`;
        w = Math.max(w, rX + BOX_W + 40 - PAD);
        placeY = gfY + BOX_H + 62;
      } else w = Math.max(w, rX + BOX_W - PAD);
      // Final placings, filled in as teams are knocked out (Jamie, Dec 15)
      const pb = placingsBox(placings(data, games, results), rX, placeY, C);
      body += pb.svg;
      crestAt = { x: rX, top: pb.bottom };
      h = Math.max(h, pb.bottom - (PAD + headerH));
    }

  } else if (type === "tripleElim") {
    // Winners, 1-loss and 2-loss brackets stacked. Final 1 and its if-needed rematch sit where the 1-loss and
    // 2-loss brackets end, and the championship games in their own column on the right, with lines for the whole
    // path (Jamie, Dec 30: "Finals 1 and if game should be in column 5. Make sure lines are drawn between games so
    // the path is visible").
    const y0 = PAD + headerH;
    const rn = (i) => `Round ${i + 1}`;
    const colX = (c) => PAD + c * (BOX_W + COL_GAP);
    const colOf = (pos) => Math.round((pos.x - PAD) / (BOX_W + COL_GAP));
    const wb = elimSection("WINNERS BRACKET", data.wbRounds, rn, games, results, C, PAD, y0);
    const l1Y = y0 + wb.height + 46;
    const l1 = elimSection("1-LOSS BRACKET", data.lbRounds, rn, games, results, C, PAD, l1Y);
    const hasL2 = (data.lb2Rounds || []).some((r) => (r.games || []).length);
    const l2lay = hasL2 ? layoutSection(data.lb2Rounds) : { cols: 0, items: [] };
    const cols = Math.max(wb.cols, l1.cols, l2lay.cols); // columns the three brackets take
    body = wb.svg + l1.svg;
    const [fin1, fin2, ...gfs] = data.finals;
    const st = tripleFinals(data, resultWinner(results));
    const statusOf = (f) => (st.games.find((x) => x.id === f.id) || {}).status || "if";
    const beats = champBeats(type, data);
    const gfSub = beats === 3 ? "Played until a team has 3 losses" : "Only if needed";
    const heads = {
      F1: ["Final 1", "1-loss champion vs 2-loss champion"],
      F2: ["Final 2 · if needed", `Only if the 2-loss team wins ${fin1.id}`],
      GF1: ["Championship", "Winners-bracket champion vs the finals winner"],
      GF2: ["Championship · if needed", gfSub],
      GF3: ["Championship · if needed", gfSub],
      GF4: ["Championship · if needed", gfSub],
    };
    // one finals game: its heading, the "only if" line while it's open, and the box (blue = may still be needed)
    const finalsGame = (f, x, y) => {
      const s2 = statusOf(f);
      const [hd, sub] = heads[f.label] || [f.label, ""];
      const off = s2 === "off", open = s2 === "if";
      const plain = hd.replace(" · if needed", ""); // a game that is needed now reads like any other
      let g = `<text x="${x}" y="${y - 34}" font-family="${FONT}" font-size="12" font-weight="700" fill="${off ? C.chalkDim : open ? ifOf(C) : headCol(C)}">${esc(off ? plain + " · not needed" : open ? hd : plain)}</text>`;
      if (open) g += `<text x="${x}" y="${y - 20}" font-family="${FONT}" font-size="10.5" fill="${C.chalkDim}">${esc(clip(sub, 40))}</text>`;
      const box = gameBox(x, y, f, games, results, C, open);
      return g + (off ? `<g opacity="0.35">${box}</g>` : box);
    };
    // a path between games: solid for a game that is played, blue dashes into one that may be, faint into one that isn't
    const link = (d, f) => {
      const s2 = f ? statusOf(f) : "on";
      return `<path data-dhq="path" d="${d}" fill="none" stroke="${s2 === "if" ? ifOf(C) : C.border}" stroke-width="2"${s2 === "on" ? "" : ' stroke-dasharray="6 5"'}${s2 === "off" ? ' opacity="0.35"' : ""}/>`;
    };
    const GAME_STEP = BOX_H + 66; // one finals game under another, with room for its heading

    // Final placings go in the open columns at the end of the winners bracket when there are any (7 teams and up;
    // Jamie, Dec 30: "the final standings card needs to move up to the empty space at the end of winning bracket").
    // The list takes the last open column and the big logo the column before it (Jamie: "try putting the logo in
    // round 5 column and placings in 6 column"). Smaller brackets have no open column there, so the list goes under
    // the championship games.
    const pl = placingsTriple(data, games, results);
    const upY = y0 + 18; // level with the round names
    const bandEnd = l1Y - 24; // the 1-loss bracket's heading starts under this
    const listUp = wb.cols < cols && upY + 8 + pl.length * 22 + 8 <= bandEnd;
    let upBottom = 0; // how far down the list and logo reach beside the winners bracket
    if (listUp) {
      const pb = placingsBox(pl, colX(cols - 1), upY, C);
      body += pb.svg;
      upBottom = pb.bottom;
      if (isDataImage(logoDataUrl)) {
        // the big logo: in the open column left of the list; with only one open column (7 teams), under the list if
        // it fits there. If neither has room the logo stays in the bar: the picture doesn't grow for it.
        let cr = null;
        if (cols - 2 >= wb.cols && bandEnd - (upY + 8) >= CREST_MIN) cr = crest(colX(cols - 2), upY + 8 - CREST_GAP, bandEnd - 10, logoDataUrl);
        else if (bandEnd - (pb.bottom + CREST_GAP) >= CREST_MIN) cr = crest(colX(cols - 1), pb.bottom, bandEnd - 10, logoDataUrl);
        if (cr) { body += cr.svg; crestDrawn = true; upBottom = Math.max(upBottom, cr.bottom); }
      }
    }

    // Where things go. The winners-bracket champion's line runs along a lane to the championship: level with the
    // winners final when nothing is in the way, otherwise just under the placings list and logo.
    const wbF = data.wbChampion && data.wbChampion.winnerOf ? wb.pos[data.wbChampion.winnerOf] : null;
    const wbMid = wbF ? wbF.y + BOX_H / 2 : y0 + 74;
    const lane = Math.max(wbMid, upBottom ? upBottom + 10 : 0, y0 + 92); // y0 + 92 keeps the championship's heading clear of "FINALS"
    const champY = lane - ROW_H / 2; // the lane runs into the championship's top slot
    // Final 1: the column after the 1-loss final, level with it; if the 2-loss final is further right, in that
    // final's column, straight above it (the same rule as the double-elimination championship). Final 2 (if
    // needed) sits right above Final 1, so that column reads upward: 2-loss final, Final 1, Final 2.
    const p1 = fin1.teamA && fin1.teamA.winnerOf ? l1.pos[fin1.teamA.winnerOf] : null;
    const it2 = fin1.teamB && fin1.teamB.winnerOf ? l2lay.items.find((it) => it.game.id === fin1.teamB.winnerOf) : null;
    const f1Col = Math.max(p1 ? colOf(p1) + 1 : l1.cols, it2 ? it2.col : 0);
    const fCol = Math.max(cols, f1Col + 1); // the championship column
    const fx = colX(fCol), f1X = colX(f1Col);
    let top = lane + 10; // Final 2's heading starts under the lane, and under any winners-bracket game in its column
    Object.values(wb.pos).forEach((q) => { if (colOf(q) === f1Col) top = Math.max(top, q.y + BOX_H + 18); });
    const f2Y = Math.max((p1 ? p1.y : l1Y + 50) - GAME_STEP, top + 46);
    const f1Y = f2Y + GAME_STEP;
    let bottom = Math.max(l1Y + l1.height, f1Y + BOX_H + 18);
    let p2 = null;
    if (hasL2) {
      // the 2-loss bracket starts under Final 1 when Final 1 stands in one of its columns
      const l2Y = Math.max(l1Y + l1.height + 46, f1Col < l2lay.cols ? f1Y + BOX_H + 22 : 0);
      const l2 = elimSection("2-LOSS BRACKET", data.lb2Rounds, rn, games, results, C, PAD, l2Y);
      body += l2.svg;
      bottom = Math.max(bottom, l2Y + l2.height);
      p2 = it2 ? l2.pos[it2.game.id] : null;
    }

    // The path. 1-loss final into Final 1's top slot, 2-loss final into its bottom slot.
    const inX = f1X - COL_GAP / 2;
    if (p1) body += link(`M${p1.x + BOX_W} ${p1.y + BOX_H / 2} H${inX} V${f1Y + ROW_H / 2} H${f1X}`);
    if (p2) body += colOf(p2) === f1Col
      ? link(`M${f1X + 50} ${p2.y} V${f1Y + BOX_H}`) // straight up, left of the time label
      : link(`M${p2.x + BOX_W} ${p2.y + BOX_H / 2} H${inX} V${f1Y + ROW_H * 1.5} H${f1X}`);
    // Final 1 (and Final 2 when it's played) into the championship's bottom slot
    const outX = fx - COL_GAP / 2;
    body += link(`M${f1X + BOX_W} ${f1Y + BOX_H / 2} H${outX} V${champY + ROW_H * 1.5} H${fx}`);
    body += link(`M${f1X + BOX_W} ${f2Y + BOX_H / 2} H${outX}`, fin2);
    // winners-bracket champion into the championship's top slot, along the lane
    if (wbF) {
      const x1 = wbF.x + BOX_W;
      body += lane === wbMid ? link(`M${x1} ${wbMid} H${fx}`) : link(`M${x1} ${wbMid} H${x1 + COL_GAP / 2} V${lane} H${fx}`);
    }
    body += finalsGame(fin1, f1X, f1Y) + finalsGame(fin2, f1X, f2Y);

    // The championship column: the championship, then its if-needed games under it, joined down the right side.
    body += `<text x="${fx}" y="${y0}" font-family="${FONT}" font-size="15" font-weight="700" letter-spacing="1" fill="${headCol(C)}">FINALS</text>`;
    body += `<text x="${fx}" y="${y0 + 18}" font-family="${FONT}" font-size="12" font-weight="600" fill="${C.chalkDim}">${beats === 1 ? "One championship game" : beats === 2 ? "Undefeated team must lose twice" : "Out after 3 losses"}</text>`;
    gfs.forEach((f, i) => {
      const y = champY + i * GAME_STEP;
      if (i > 0) body += link(`M${fx + BOX_W} ${y - GAME_STEP + BOX_H / 2} h12 V${y + BOX_H / 2} h-12`, f);
      body += finalsGame(f, fx, y);
    });
    const finalsBottom = champY + (gfs.length - 1) * GAME_STEP + BOX_H; // bottom of the last championship box
    if (listUp) h = Math.max(bottom, finalsBottom + 18) - y0;
    else {
      const pb = placingsBox(pl, fx, finalsBottom + 54, C);
      body += pb.svg;
      crestAt = { x: fx, top: pb.bottom };
      h = Math.max(bottom, pb.bottom) - y0;
    }
    w = fx + BOX_W + (gfs.length > 1 ? 14 : 0) - PAD;
  } else if (type === "roundRobin") {
    const all = rrGamesWithKeys(type, data);
    const teams = data.seeds || [...new Set(all.flatMap((g) => [g.home, g.away]))];
    const blk = rrBlock("STANDINGS", teams, all, results, C, PAD, PAD + headerH, 420);
    body = blk.svg; w = 420; h = blk.height;
  } else {
    const all = rrGamesWithKeys(type, data);
    const colW = stacked ? 460 - PAD * 2 : 400, gap = 36; // stacked: fill the 460 px picture evenly
    if (stacked) {
      // one column: Pool A, then Pool B, ... then cross-pool games
      let y = PAD + headerH;
      const blocks = (data.pools || []).map((p) => [String(p.name).toUpperCase(), p.teams, all.filter((g) => g.group === p.name)]);
      const cross = all.filter((g) => g.group === "Cross-pool");
      if (cross.length) blocks.push(["CROSS-POOL GAMES", null, cross]);
      blocks.forEach(([name, teams, gs], i) => {
        const blk = rrBlock(name, teams, gs, results, C, PAD, y, colW);
        body += blk.svg; y += blk.height + (i < blocks.length - 1 ? 30 : 0);
      });
      w = colW; h = y - (PAD + headerH);
    } else {
    let x = PAD, maxH = 0;
    (data.pools || []).forEach((p) => {
      const blk = rrBlock(String(p.name).toUpperCase(), p.teams, all.filter((g) => g.group === p.name), results, C, x, PAD + headerH, colW);
      body += blk.svg; maxH = Math.max(maxH, blk.height); x += colW + gap;
    });
    const cross = all.filter((g) => g.group === "Cross-pool");
    if (cross.length) {
      const blk = rrBlock("CROSS-POOL GAMES", null, cross, results, C, x, PAD + headerH, colW);
      body += blk.svg; maxH = Math.max(maxH, blk.height); x += colW + gap;
    }
    w = x - gap - PAD; h = maxH;
    }
  }
  // Elimination pictures: the logo goes big under FINAL PLACINGS and leaves the bar. Other pictures keep it in the bar.
  const bigLogo = (!!crestAt || crestDrawn) && isDataImage(logoDataUrl);
  if (crestAt && bigLogo) {
    const cr = crest(crestAt.x, crestAt.top, PAD + headerH + h, logoDataUrl);
    body += cr.svg;
    h = Math.max(h, cr.bottom - 10 - (PAD + headerH));
  }
  const width = Math.max(Math.ceil(w + PAD * 2), 460);
  if (!(stacked && type === "roundRobinPools")) {
    // other layouts: the body was placed under a 48 px header; if the details must wrap, push the body down
    const before = headerH;
    layoutHeader(width);
    if (headerH !== before) body = `<g transform="translate(0 ${headerH - before})">${body}</g>`;
  } else layoutHeader(width);
  const height = Math.ceil(PAD + headerH + h + 24 + BRAND_BAR_H);
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`;
  svg += `<rect width="100%" height="100%" fill="${C.bg}"/>`;
  svg += skinLayer(skinDataUrl);
  svg += `<text x="${PAD}" y="${PAD + 18}" font-family="${FONT}" font-size="20" font-weight="800" fill="${C.chalk}">${esc(shownTitle)}</text>`;
  if (!detailLines) {
    svg += `<text x="${detailX}" y="${PAD + 18}" font-family="${FONT}" font-size="12" fill="${C.chalkDim}">${esc(detailParts.join(" · "))}</text>`;
    if (moved) svg += `<text x="${width - PAD}" y="${PAD + 18}" text-anchor="end" font-family="${FONT}" font-size="12" font-weight="700" fill="${lateOf(C)}">Orange = time moved</text>`;
  } else {
    detailLines.forEach((ln, i) => (svg += `<text x="${PAD}" y="${PAD + 38 + i * 16}" font-family="${FONT}" font-size="12" fill="${C.chalkDim}">${esc(ln)}</text>`));
    if (moved) svg += `<text x="${PAD}" y="${PAD + 38 + detailLines.length * 16}" font-family="${FONT}" font-size="12" font-weight="700" fill="${lateOf(C)}">Orange = time moved</text>`;
  }
  svg += titleRule(C, PAD, width - PAD, PAD + 30 + (detailLines ? (detailLines.length + (moved ? 1 : 0)) * 16 + 4 : 0));
  svg += body;
  svg += brandBar(width, height - BRAND_BAR_H, bigLogo ? "" : logoDataUrl);
  svg += "</svg>";
  return { svg, width, height };
}

// ---------- schedule by field (for umpires and field crews, Dec 15) ----------
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const fmtClock = (when) => {
  const s = fmtWhen(when);
  return s ? s.slice(4) : "";
};

// stages: [{type, data}] to show the round robin and the playoffs together (defaults to the one type/data)
export function buildFieldScheduleSVG({ type, data, stages, results = {}, schedule = {}, gameLengthMin, day = {}, umps = {}, title = "Tournament", colors: C, subtitle = "", skinDataUrl = "", logoDataUrl = "" }) {
  const parts = (stages && stages.length ? stages : [{ type, data }]).filter((p) => p && p.data && FORMAT_NAMES[p.type]);
  if (!parts.length) throw new Error("No bracket to draw yet.");
  SEED = {};
  parts.forEach((p) => (Array.isArray(p.data.seeds) ? p.data.seeds : []).forEach((t, i) => typeof t === "string" && SEED[t] == null && (SEED[t] = i + 1)));
  const sched = {}, umpMap = {}, info = {};
  parts.forEach((p) => {
    const sc = computeSchedule(p.type, p.data, schedule || {}, gameLengthMin, day);
    Object.assign(sched, sc);
    Object.assign(umpMap, computeUmps(p.type, p.data, sc, results, umps, schedule || {}, gameLengthMin));
    allBracketGames(p.type, p.data).forEach((g) => (info[g.key] = { ...g, stage: p }));
  });
  const list = Object.values(info).filter((g) => sched[g.key] && sched[g.key].when);
  if (!list.length) throw new Error("No game times yet. Set the first games' times in Game times & scores.");
  const fields = [...new Set(list.map((g) => sched[g.key].field || ""))].sort(fieldSort);
  const days = [...new Set(list.map((g) => sched[g.key].when.slice(0, 10)))].sort();
  const anyUmp = !!(umps && umps.mode) || Object.values(schedule || {}).some((e) => e && e.ump);
  const COL = 300, ROW = anyUmp ? 60 : 46, headerH = 48;
  let y = PAD + headerH;
  let body = "";
  let anyChanged = false;
  days.forEach((d) => {
    const dt = new Date(d + "T12:00:00Z");
    body += `<text x="${PAD}" y="${y}" font-family="${FONT}" font-size="15" font-weight="700" letter-spacing="1" fill="${headCol(C)}">${esc(DAY_NAMES[dt.getUTCDay()].toUpperCase())}</text>`;
    y += 22;
    let colMax = 0;
    fields.forEach((f, fi) => {
      const x = PAD + fi * (COL + 24);
      body += `<text x="${x}" y="${y}" font-family="${FONT}" font-size="13" font-weight="700" fill="${C.chalk}">${esc(f === "" ? "Field" : /^\d+$/.test(f) ? `Field ${f}` : f)}</text>`;
      const rows = list.filter((g) => sched[g.key].when.slice(0, 10) === d && (sched[g.key].field || "") === f).sort((a, b) => (sched[a.key].when < sched[b.key].when ? -1 : 1));
      rows.forEach((g, i) => {
        const sc = sched[g.key];
        const ry = y + 10 + i * ROW;
        const sides = gameSides(g.stage.type, g.stage.data, g.key, results);
        const r = results[g.key];
        anyChanged = anyChanged || sc.changed;
        body += `<rect x="${x}" y="${ry}" width="${COL}" height="${ROW - 6}" rx="8" fill="${C.card}" stroke="${sc.changed ? lateOf(C) : C.border}"${sc.changed ? ' stroke-width="1.5"' : ""}/>`;
        body += `<text x="${x + 10}" y="${ry + 17}" font-family="${FONT}" font-size="13" font-weight="800" fill="${sc.changed ? lateOf(C) : C.chalk}">${esc(fmtClock(sc.when))}</text>`;
        if (sc.changed) body += greyWas(x + 10, ry + 33, sc.planWhen, C, "start");
        body += `<text x="${x + 100}" y="${ry + 17}" font-family="${MONO}" font-size="11" fill="${C.gold}">${esc(/^G\d+$/.test(g.key) ? g.key : g.sub || "")}</text>`;
        const a = sides ? sides.firstLabel : "", b = sides ? sides.secondLabel : "";
        const sep = sides && sides.kind === "rr" ? "@" : "vs";
        let score = "";
        if (r) score = sides && sides.kind === "rr" ? `${r.scoreAway ?? ""}–${r.scoreHome ?? ""}` : `${r.scoreA ?? (r.winner === "A" ? "W" : "L")}–${r.scoreB ?? (r.winner === "B" ? "W" : "L")}`;
        const ifNeeded = isIfNeededGame(g.stage.type, g.stage.data, g.key) && (sides ? sides.status !== "on" : true) && !r;
        const notNeeded = sides && sides.status === "off";
        if (ifNeeded) body += `<text x="${x + 132}" y="${ry + 17}" font-family="${FONT}" font-size="11"${notNeeded ? "" : ' font-weight="700"'} fill="${notNeeded ? C.chalkDim : ifOf(C)}">${notNeeded ? "not needed" : "if needed"}</text>`;
        body += `<text x="${x + 100}" y="${ry + 33}" font-family="${FONT}" font-size="12" fill="${C.chalk}">${esc(clip(`${a} ${sep} ${b}`, 30))}</text>`;
        if (score) body += `<text x="${x + COL - 10}" y="${ry + 17}" text-anchor="end" font-family="${MONO}" font-size="12" font-weight="700" fill="${C.gold}">${esc(score)}</text>`;
        const um = umpMap[g.key];
        if (um && um.ump) body += `<text x="${x + 100}" y="${ry + 48}" font-family="${FONT}" font-size="11" fill="${um.needs ? needsOf(C) : C.chalkDim}">${esc(clip(`Ump: ${um.ump}`, 30))}</text>`;
      });
      colMax = Math.max(colMax, rows.length);
    });
    y += 10 + colMax * ROW + 24;
  });
  const width = Math.max(PAD * 2 + fields.length * (COL + 24) - 24, 460);
  const height = Math.ceil(y + BRAND_BAR_H);
  const shownTitle = clip(title, 48);
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`;
  svg += `<rect width="100%" height="100%" fill="${C.bg}"/>`;
  svg += skinLayer(skinDataUrl);
  svg += `<text x="${PAD}" y="${PAD + 18}" font-family="${FONT}" font-size="20" font-weight="800" fill="${C.chalk}">${esc(shownTitle)}</text>`;
  svg += `<text x="${PAD + Math.ceil(shownTitle.length * 11.5) + 16}" y="${PAD + 18}" font-family="${FONT}" font-size="12" fill="${C.chalkDim}">${esc(["Schedule by field", subtitle, `${Number(gameLengthMin) || DEFAULT_GAME_LENGTH}-min games`].filter(Boolean).join(" · "))}</text>`;
  if (anyChanged) svg += `<text x="${width - PAD}" y="${PAD + 18}" text-anchor="end" font-family="${FONT}" font-size="12" font-weight="700" fill="${lateOf(C)}">Orange = time moved</text>`;
  svg += titleRule(C, PAD, width - PAD, PAD + 30);
  svg += body;
  svg += brandBar(width, height - BRAND_BAR_H, logoDataUrl);
  svg += "</svg>";
  return { svg, width, height };
}

// ---------- umpires (Dec 15) ----------
// umps = { mode: "self" | "paid" | "", names: ["Crew A", ...], run: 3, breakGames: 1 }
// Self umps: the team that just finished on a field umps the next game on that field - the winner, unless the
//   winner plays right away (back to back), then the loser. First game on a field (or both teams busy): TBD.
// Paid umps: a crew stays on its field for `run` games in a row, then takes `breakGames` games off; only then
//   can it move to another field. A gap of that length on its own field counts as the break.
// entries[key].ump typed by the organizer always wins.
export function computeUmps(type, data, sched, results = {}, umps = {}, entries = {}, lengthMin = DEFAULT_GAME_LENGTH) {
  const out = {};
  const mode = umps && umps.mode;
  const len = Math.max(15, Number(lengthMin) || DEFAULT_GAME_LENGTH);
  const toM = (w) => toMin(w);
  const list = allBracketGames(type, data)
    .filter((g) => sched[g.key] && sched[g.key].when)
    .map((g) => ({ ...g, start: toM(sched[g.key].when), field: sched[g.key].field || "" }))
    .sort((a, b) => a.start - b.start || fieldSort(a.field, b.field));
  list.forEach((g) => {
    const typed = entries[g.key] && entries[g.key].ump;
    if (typed) out[g.key] = { ump: typed, auto: false };
  });
  if (mode === "self") {
    const games = gameIndex(type, data);
    const rr = type === "roundRobin" || type === "roundRobinPools";
    const prevOnField = {};
    list.forEach((g) => {
      const prev = prevOnField[g.field];
      prevOnField[g.field] = g;
      if (out[g.key]) return;
      if (!prev || g.start - (prev.start + len) > len) return (out[g.key] = { ump: "TBD", auto: true, needs: true });
      // who is busy right when prev ends: every game starting within a game length of it
      const soon = list.filter((x) => x.key !== prev.key && x.start >= prev.start + len - 1 && x.start < prev.start + len + len);
      const r = results[prev.key];
      const sides = gameSides(type, data, prev.key, results) || {};
      let loser, winner, loserLabel, winnerLabel;
      if (rr) {
        const h = r && Number(r.scoreHome), a = r && Number(r.scoreAway);
        const decided = r && isFinite(h) && isFinite(a) && h !== a;
        loser = decided ? (h > a ? sides.first : sides.second) : null;
        winner = decided ? (h > a ? sides.second : sides.first) : null;
        loserLabel = loser || `Loser of ${prev.sub ? prev.sub + " " : ""}game`;
        winnerLabel = winner || "Winner";
      } else {
        const pg = games[prev.key] || {};
        const done = r && (r.winner === "A" || r.winner === "B");
        winner = done ? (r.winner === "A" ? sides.first : sides.second) : null;
        loser = done ? (r.winner === "A" ? sides.second : sides.first) : null;
        loserLabel = loser || `Loser of ${prev.key}`;
        winnerLabel = winner || `Winner of ${prev.key}`;
      }
      const plays = (team, slotKind) =>
        soon.some((x) => {
          if (rr) return team && [x.home, x.away].includes(team);
          // the if-needed game is the same two teams as the championship
          if (data.bracketReset && x.key === data.bracketReset.id && data.grandFinal && prev.key === data.grandFinal.id) return true;
          // triple elimination finals: F2 and each extra championship game are the same two teams again,
          // and whoever comes through F1/F2 plays GF1
          if (type === "tripleElim" && data.finals) {
            const fi = data.finals.findIndex((f) => f.id === prev.key), xf = data.finals.find((f) => f.id === x.key);
            const xi = data.finals.indexOf(xf);
            if (fi >= 0 && xi === fi + 1 && xf.label !== "GF1") return true;
            if (fi >= 0 && fi <= 1 && xf && xf.label === "GF1" && slotKind === "win") return true;
          }
          const xg = games[x.key] || (data.bracketReset && data.bracketReset.id === x.key ? data.grandFinal : null);
          if (!xg) return false;
          return [xg.teamA, xg.teamB].some((s) => {
            if (!s) return false;
            if (typeof s === "string") return team && s === team;
            if (slotKind === "win" && s.winnerOf === prev.key) return true;
            if (slotKind === "lose" && s.from === `L(${prev.key})`) return true;
            const t = resolveTeam(s, games, results);
            return team && t === team;
          });
        });
      const loserBusy = plays(loser, "lose");
      const winnerBusy = plays(winner, "win");
      // Jamie (Dec 15): winners ump unless they play back to back, then the loser does
      if (!winnerBusy) out[g.key] = { ump: winnerLabel, auto: true };
      else if (!loserBusy) out[g.key] = { ump: loserLabel, auto: true };
      else out[g.key] = { ump: "TBD", auto: true, needs: true };
    });
    return out;
  }
  if (mode === "paid") {
    const run = Math.max(1, Number(umps.run) || 3);
    const brk = Math.max(1, Number(umps.breakGames) || 1) * len;
    const crews = (umps.names || []).map((n) => String(n).trim()).filter(Boolean).map((name) => ({ name, field: null, streak: 0, busyUntil: -Infinity, breakUntil: -Infinity }));
    list.forEach((g) => {
      if (out[g.key]) {
        const c = crews.find((x) => x.name === out[g.key].ump);
        if (c) Object.assign(c, { field: g.field, streak: c.field === g.field ? c.streak + 1 : 1, busyUntil: g.start + len });
        return;
      }
      // a crew idle long enough on its own field has had its break
      crews.forEach((c) => {
        if (c.field != null && g.start - c.busyUntil >= brk) Object.assign(c, { field: null, streak: 0, breakUntil: c.busyUntil + brk });
      });
      let c = crews.find((x) => x.field === g.field && x.busyUntil <= g.start && x.streak < run);
      if (!c) {
        const done = crews.find((x) => x.field === g.field && x.streak >= run);
        if (done) Object.assign(done, { field: null, streak: 0, breakUntil: done.busyUntil + brk });
        c = crews
          .filter((x) => x.field == null && x.busyUntil <= g.start && x.breakUntil <= g.start)
          .sort((a, b) => a.busyUntil - b.busyUntil)[0];
      }
      if (!c) return (out[g.key] = { ump: "Needed", auto: true, needs: true });
      c.streak = c.field === g.field ? c.streak + 1 : 1;
      c.field = g.field;
      c.busyUntil = g.start + len;
      out[g.key] = { ump: c.name, auto: true };
    });
    return out;
  }
  return out;
}
