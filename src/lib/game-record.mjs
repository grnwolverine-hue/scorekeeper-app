// Pure logic for the per-team game record (teams/{teamId}/games/{gameId}).
// No React, no Firestore: the Firestore write is injected, so this is unit-testable.

const num = (v) => (Number.isFinite(v) ? v : 0);
const str = (v) => (v == null ? "" : String(v));
const STAT_KEYS = ["AB", "H", "2B", "3B", "HR", "BUNT", "BB", "K", "R", "RBI", "SF", "SH"];

const person = (p) => ({ id: str(p && p.id), name: str(p && p.name), number: str(p && p.number), pos: str(p && p.pos) });

// s: { teamId, teamName, gameDate, gameTime, opponentName, isHome, location:{city,ballpark,field},
//      usRuns[], themRuns[], lineup[], spares[], ourStats{id:line}, paLedger[], spray[] (already packed),
//      leagueId, divisionId, scheduleGameId, myScheduleId, tournamentId }
export function buildGameRecord(s) {
  const us = (s.usRuns || []).map(num);
  const them = (s.themRuns || []).map(num);
  const runsFor = us.reduce((a, b) => a + b, 0);
  const runsAgainst = them.reduce((a, b) => a + b, 0);
  const everyone = [...(s.lineup || []), ...(s.spares || [])];
  const stats = s.ourStats || {};
  const playerStats = everyone
    .map((p) => {
      const line = stats[p.id] || {};
      const row = { ...person(p) };
      for (const k of STAT_KEYS) row[k] = num(line[k]);
      return row;
    })
    .filter((r) => r.AB > 0 || r.BB > 0 || r.R > 0 || r.SF > 0 || r.SH > 0); // R > 0: a courtesy runner who scored but never batted; SF/SH: a sacrifice is a plate appearance with no AB
  const loc = s.location || {};
  return {
    teamId: str(s.teamId),
    teamName: str(s.teamName),
    gameDate: str(s.gameDate),
    gameTime: str(s.gameTime),
    opponentName: str(s.opponentName) || "Opponent",
    isHome: !!s.isHome,
    location: { city: str(loc.city), ballpark: str(loc.ballpark), field: str(loc.field) },
    runsFor,
    runsAgainst,
    result: runsFor > runsAgainst ? "W" : runsFor < runsAgainst ? "L" : "T",
    lineScore: { us, them },
    lineup: (s.lineup || []).map(person),
    spares: (s.spares || []).map(person),
    playerStats,
    paLedger: (s.paLedger || []).map((e) => ({
      id: str(e.id),
      outcome: str(e.outcome),
      rbi: num(e.rbi),
      adr: num(e.adr),
      xbs: (e.xbs || []).map(str),
    })),
    spray: (s.spray || []).map((p) => ({ id: str(p.id), x: num(p.x), y: num(p.y), c: str(p.c), o: str(p.o) })),
    // Dec 24: final base per at-bat ([{ id, o, b, i }]) for the mini diamonds; older records don't have it.
    abTrack: (s.abTrack || []).map((a) => ({ id: str(a.id), o: str(a.o), b: num(a.b), i: num(a.i) })),
    leagueId: s.leagueId || null,
    divisionId: s.divisionId || null,
    scheduleGameId: s.scheduleGameId || null,
    myScheduleId: s.myScheduleId || null,
    tournamentId: s.tournamentId || null,
    source: "scorekeeper-game-record",
  };
}

// Called from an effect every time the game state changes. `ref` is a mutable { id, done }.
//  - game not ended: reset (so the next game gets a new id)
//  - game ended: create the id once and write the record once; a failed write may retry on the next call
// `write(id, record)` returns a promise. Never throws.
export function maybeSaveGameRecord({ ended, teamId, ref, getState, write, makeId, onError }) {
  try {
    if (!ended) {
      ref.id = null;
      ref.done = false;
      ref.busy = false;
      return;
    }
    if (!teamId || ref.done || ref.busy) return;
    if (!ref.id) ref.id = makeId();
    const id = ref.id;
    ref.busy = true;
    const record = buildGameRecord(getState());
    Promise.resolve(write(id, record)).then(
      () => {
        if (ref.id === id) {
          ref.done = true;
          ref.busy = false;
        }
      },
      (e) => {
        if (ref.id === id) ref.busy = false;
        if (onError) onError(e);
      }
    );
  } catch (e) {
    ref.busy = false;
    if (onError) onError(e);
  }
}
