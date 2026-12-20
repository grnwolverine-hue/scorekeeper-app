// Scorekeeper: in-game substitution for OUR team, from the scoring screen.
//
// SUBSTITUTE: the substitute takes the replaced player's batting-order slot and the replaced player
// goes to the bench (same as the Lineup screen's Swap). The new part: if the replaced player is a
// runner on base, the substitute takes that base, so the run is credited to the substitute. Bases
// hold player ids, which is why a plain lineup swap used to leave the old runner standing there.
//
// COURTESY RUNNER: a bench player runs for a runner on base. The original stays in the lineup and keeps
// the base itself (so the bases, outs and batting order are untouched), while the courtesy runner gets
// the credit for the running: runs scored and extra-base bonuses (see xbsCredit). He never gets an
// at-bat from this. Kept as a map { originalPlayerId: courtesyRunnerPlayer } that follows the original
// around the bases.

const BASE_LABEL = { first: "1st", second: "2nd", third: "3rd" };
const BASES = ["first", "second", "third"];
const num = (p) => (p.number !== "" && p.number != null ? `#${p.number} ` : "");

export function substitutePlayer({ lineup, spares, bases, outId, inId }) {
  const li = (lineup || []).findIndex((p) => p && p.id === outId);
  const si = (spares || []).findIndex((p) => p && p.id === inId);
  if (li < 0 || si < 0) return null;
  const outP = lineup[li];
  const inP = spares[si];
  const newLineup = lineup.slice();
  const newSpares = spares.slice();
  newLineup[li] = inP;
  newSpares[si] = outP;
  const newBases = { ...(bases || { first: null, second: null, third: null }) };
  let base = null;
  for (const b of BASES) {
    if (newBases[b] === outId) { newBases[b] = inId; base = b; }
  }
  const text = `SUB: ${num(outP)}${outP.name} OUT → ${num(inP)}${inP.name} IN` + (base ? ` (runner on ${BASE_LABEL[base]})` : "");
  return { lineup: newLineup, spares: newSpares, bases: newBases, base, text, outPlayer: outP, inPlayer: inP };
}

// A bench player runs for the runner currently on a base. Returns the new courtesy map, or null if
// the runner isn't on a base, the runner isn't in the lineup, or the courtesy runner isn't a free
// bench player (already running for someone else counts as not free).
export function courtesyRunner({ lineup, spares, bases, courtesy, runnerId, crId }) {
  const orig = (lineup || []).find((p) => p && p.id === runnerId);
  const cr = (spares || []).find((p) => p && p.id === crId);
  if (!orig || !cr) return null;
  const base = BASES.find((b) => bases && bases[b] === runnerId) || null;
  if (!base) return null;
  const cur = courtesy || {};
  if (Object.entries(cur).some(([k, v]) => k !== runnerId && v && v.id === crId)) return null;
  const next = { ...cur, [runnerId]: { id: cr.id, name: cr.name, number: cr.number } };
  return { courtesy: next, base, text: `COURTESY RUNNER: ${num(cr)}${cr.name} runs for ${num(orig)}${orig.name} (${BASE_LABEL[base]})`, runner: orig, courtesyPlayer: cr };
}

// Drops courtesy entries whose original runner is no longer on a base (scored, out, or inning over).
export function pruneCourtesy(courtesy, bases) {
  const on = new Set(BASES.map((b) => bases && bases[b]).filter(Boolean));
  const keys = Object.keys(courtesy || {});
  const keep = keys.filter((k) => on.has(k));
  if (keep.length === keys.length) return courtesy || {};
  return Object.fromEntries(keep.map((k) => [k, courtesy[k]]));
}

// What the base chip shows for a runner id.
export function runnerLabel(id, courtesy, find) {
  const orig = find(id);
  const cr = courtesy && courtesy[id];
  if (cr) return `${cr.name}${cr.number !== "" && cr.number != null ? " #" + cr.number : ""} (CR${orig ? " for " + orig.name : ""})`;
  return orig ? `${orig.name} #${orig.number}` : "?";
}

// Where a lineup player is right now, for the picker's tags.
export function roleTag({ player, lineup, bases, batterIdx, atBat }) {
  for (const b of BASES) if (bases && bases[b] === player.id) return `on ${BASE_LABEL[b]}`;
  if (atBat && lineup.length > 0) {
    if (lineup[((batterIdx % lineup.length) + lineup.length) % lineup.length].id === player.id) return "batting";
    if (lineup.length > 1 && lineup[(((batterIdx + 1) % lineup.length) + lineup.length) % lineup.length].id === player.id) return "on deck";
  }
  return "";
}

export function makeSubPanel(deps) {
  return function SubPanel({ lineup, spares, bases, batterIdx, atBat, disabled, onSub, courtesy, onCourtesy }) {
    const { useState, C, J } = deps();
    const [open, setOpen] = useState(false);
    const [mode, setMode] = useState(null); // null (not chosen) | "sub" | "cr"
    const [outId, setOutId] = useState(null);
    const close = () => { setOpen(false); setOutId(null); setMode(null); };
    const label = (p) => `${p.number !== "" && p.number != null ? "#" + p.number + " " : ""}${p.name}`;
    const runners = (lineup || []).filter((p) => BASES.some((b) => bases && bases[b] === p.id));
    const canCourtesy = !!onCourtesy && runners.length > 0;
    const btn = { flex: "1 1 0", minWidth: 0, padding: "0 10px", lineHeight: 1.15, textAlign: "center", height: 56, borderRadius: 14, background: C.control || "#1A1C21", border: "1px solid " + (C.border || "#2A2D34"), color: disabled ? (C.textFaint || "#6B7280") : (C.text || "#F2F3F5"), fontFamily: "Inter", fontSize: 16, fontWeight: 600 };
    if (!open) {
      return J("button", { onClick: () => setOpen(true), disabled: !!disabled, style: btn, className: "flex items-center justify-center", "data-testid": "sub-open" }, canCourtesy ? "Substitute / courtesy runner" : "Substitute player");
    }
    const m = mode || (canCourtesy ? null : "sub");
    const out = outId ? (lineup || []).find((p) => p.id === outId) : null;
    const row = { background: C.surfaceAlt, fontFamily: "Inter" };
    const taken = new Set(Object.values(courtesy || {}).filter(Boolean).map((v) => v.id));
    const bench = m === "cr" ? (spares || []).filter((s) => !taken.has(s.id) || (courtesy && courtesy[outId] && courtesy[outId].id === s.id)) : (spares || []);
    const title = m === null ? "What do you want to do?"
      : out ? (m === "cr" ? `Who runs for ${label(out)}?` : `Who comes in for ${label(out)}?`)
      : (m === "cr" ? "Who are they running for?" : "Who is coming out?");
    const pickList = m === "cr" ? runners : (lineup || []);
    const choice = (text, testid, fn) => J("button", { onClick: fn, style: { ...row, color: C.chalk }, className: "rounded-xl px-3 py-3 text-sm text-left", "data-testid": testid }, text);
    return J("div", { className: "rounded-2xl p-4 flex flex-col gap-2", style: { flexBasis: "100%", background: C.surface || "#161616", border: `1px solid ${C.line || "#2A2D34"}` }, "data-testid": "sub-panel" },
      J("div", { style: { color: C.gold, fontFamily: "Inter" }, className: "text-xs font-semibold uppercase tracking-wide" }, title),
      m === null && J("div", { className: "flex flex-col gap-1.5" },
        choice("Substitute a player (takes their lineup spot)", "mode-sub", () => setMode("sub")),
        choice("Courtesy runner (original stays in the lineup; the runner gets the runs and base credit)", "mode-cr", () => setMode("cr"))),
      m !== null && !out && J("div", { className: "flex flex-col gap-1.5", "data-testid": "sub-out-list" },
        pickList.map((p, i) => {
          const tag = roleTag({ player: p, lineup, bases, batterIdx, atBat });
          const cr = m === "cr" && courtesy && courtesy[p.id];
          return J("button", { key: p.id || i, onClick: () => setOutId(p.id), style: { ...row, color: C.chalk }, className: "rounded-xl px-3 py-3 text-sm flex items-center gap-2 text-left", "data-testid": "sub-out" },
            J("span", { style: { color: C.chalkDim, fontFamily: "IBM Plex Mono", width: 18 } }, m === "cr" ? "" : i + 1),
            J("span", { className: "flex-1" }, label(p)),
            cr && J("span", { style: { color: C.chalkDim }, className: "text-xs" }, `CR: ${cr.name}`),
            tag && J("span", { style: { color: C.gold }, className: "text-xs" }, tag));
        })),
      m !== null && out && bench.length === 0 && J("div", { style: { color: C.chalkDim, fontFamily: "Inter" }, className: "text-sm", "data-testid": "sub-none" }, "No one is on the bench. Add a spare in Lineup first."),
      m !== null && out && bench.length > 0 && J("div", { className: "flex flex-col gap-1.5", "data-testid": "sub-in-list" },
        bench.map((s, i) => J("button", { key: s.id || i, onClick: () => { (m === "cr" ? onCourtesy : onSub)(out.id, s.id); close(); }, style: { ...row, color: C.chalk }, className: "rounded-xl px-3 py-3 text-sm text-left", "data-testid": "sub-in" }, label(s)))),
      J("div", { className: "flex gap-2" },
        m !== null && J("button", { onClick: () => { if (out) setOutId(null); else if (canCourtesy) setMode(null); else close(); }, style: { color: C.chalkDim, fontFamily: "Inter" }, className: "text-sm px-3 py-2", "data-testid": "sub-back" }, "Back"),
        J("button", { onClick: close, style: { color: C.chalkDim, fontFamily: "Inter" }, className: "text-sm px-3 py-2", "data-testid": "sub-cancel" }, "Cancel")));
  };
}

// Who earns the credit for a runner's running: the courtesy runner if one is running for that player,
// otherwise the player himself. Used for runs scored and for the extra-base-taken bonus (XBS) when the
// coach advances a runner by hand. At-bats are never touched, so a courtesy runner gets no AB.
export function xbsCredit(runnerId, courtesy) {
  const cr = courtesy && courtesy[runnerId];
  return cr && cr.id ? cr.id : runnerId;
}
