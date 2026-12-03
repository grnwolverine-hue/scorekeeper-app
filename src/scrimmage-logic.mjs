// Scrimmage: practice scoring. No Firebase, nothing persisted. Uses the SAME
// base-running / stat functions as the coach's live scoring screen (injected,
// so a scrimmage always behaves exactly like the real thing). Only the user's
// own plate appearances are recorded as stats; everyone else is a nameless slot.
export function createScrimmage({ applyOutcome, applyToStatLine, bumpRun, EMPTY_STAT }) {
  const HIT_ADV = ["1B", "2B", "3B", "HR"];
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const strip = (g) => { const { undo, ...rest } = g; return rest; };
  const NO_THIRD_OUT_RUNS = ["SF", "SH", "DP", "FC"];

  function newGame({ innings = 7, weAreHome = false, lineupSize = 10, mySpot = 1 } = {}) {
    return {
      innings, weAreHome, lineupSize, mySpot: Math.min(Math.max(1, mySpot), lineupSize),
      inning: 1, half: "top", outs: 0,
      bases: { first: null, second: null, third: null }, // ids: "u3" = our slot 3, "t5" = their slot 5
      usIdx: 0, themIdx: 0, usRuns: [0], themRuns: [0], usHits: 0, themHits: 0,
      stats: { ...EMPTY_STAT }, over: false, undo: [],
    };
  }
  const usBatting = (g) => (g.half === "top") !== g.weAreHome;
  const slotOf = (g, idx) => (idx % g.lineupSize) + 1;
  const currentSlot = (g) => slotOf(g, usBatting(g) ? g.usIdx : g.themIdx);
  const onDeckSlot = (g) => slotOf(g, (usBatting(g) ? g.usIdx : g.themIdx) + 1);
  const batterId = (g) => (usBatting(g) ? "u" : "t") + currentSlot(g);
  const myId = (g) => "u" + g.mySpot;
  const isMyTurn = (g) => usBatting(g) && currentSlot(g) === g.mySpot;
  const totalRuns = (a) => a.reduce((x, y) => x + (y || 0), 0);

  function pushUndo(g, prev) { g.undo = (prev.undo || []).concat([JSON.stringify(strip(prev))]).slice(-300); }
  function addRuns(g, n) {
    const key = usBatting(g) ? "usRuns" : "themRuns";
    const arr = g[key].slice(); arr[g.inning - 1] = (arr[g.inning - 1] || 0) + n; g[key] = arr;
  }
  function endHalf(g) {
    g.outs = 0; g.bases = { first: null, second: null, third: null };
    if (g.half === "top") { g.half = "bottom"; }
    else if (g.inning >= g.innings) { g.over = true; }
    else { g.inning += 1; g.half = "top"; g.usRuns = [...g.usRuns, 0]; g.themRuns = [...g.themRuns, 0]; }
    return g;
  }
  const ensureInning = (g) => { while (g.usRuns.length < g.inning) g.usRuns.push(0); while (g.themRuns.length < g.inning) g.themRuns.push(0); };

  function playOutcome(game, code, fcChoiceBase) {
    if (game.over) return game;
    const g = clone(game); pushUndo(g, game); ensureInning(g);
    const bid = batterId(g); const ours = usBatting(g);
    const res = applyOutcome(code, g.bases, bid, fcChoiceBase);
    const newOuts = g.outs + res.outs;
    let scorers = res.moves.filter((m) => m.to === 4).map((m) => m.id);
    if (newOuts >= 3 && NO_THIRD_OUT_RUNS.includes(code)) scorers = []; // third out ends it before anyone scores
    if (scorers.length) addRuns(g, scorers.length);
    // hits (team)
    const isHit = ["1B", "2B", "3B", "HR", "BUNT"].includes(code);
    if (isHit) { if (ours) g.usHits++; else g.themHits++; }
    if (ours) {
      const me = myId(g);
      if (bid === me) g.stats = applyToStatLine(g.stats, code, scorers.length);
      if (scorers.includes(me)) g.stats = bumpRun(g.stats);
      g.usIdx++;
    } else g.themIdx++;
    g.bases = res.bases; g.outs = newOuts;
    return newOuts >= 3 ? endHalf(g) : g;
  }

  const ORDER = ["first", "second", "third"];
  function advanceRunner(game, base) {
    if (game.over) return game;
    const id = game.bases[base]; if (!id) return game;
    const i = ORDER.indexOf(base); const dest = i === 2 ? "home" : ORDER[i + 1];
    if (dest !== "home" && game.bases[dest]) return game;
    const g = clone(game); pushUndo(g, game); ensureInning(g);
    g.bases[base] = null;
    if (dest === "home") { addRuns(g, 1); if (usBatting(g) && id === myId(g)) g.stats = bumpRun(g.stats); }
    else g.bases[dest] = id;
    return g;
  }
  function runnerOut(game, base) {
    if (game.over || !game.bases[base]) return game;
    const g = clone(game); pushUndo(g, game);
    g.bases[base] = null; g.outs++;
    return g.outs >= 3 ? endHalf(g) : g;
  }
  function undo(game) {
    const u = game.undo || []; if (!u.length) return game;
    const prev = JSON.parse(u[u.length - 1]); prev.undo = u.slice(0, -1); return prev;
  }
  const canUndo = (g) => (g.undo || []).length > 0;
  const avg = (s) => (s.AB ? (s.H / s.AB).toFixed(3).replace(/^0/, "") : ".000");
  return { newGame, playOutcome, advanceRunner, runnerOut, undo, canUndo, usBatting, currentSlot, onDeckSlot, batterId, myId, isMyTurn, totalRuns, avg };
}
