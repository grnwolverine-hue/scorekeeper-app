// Basepath: a player's own data from the team game records coaches save (teams/{teamId}/games),
// plus the coach-sent team invites (playerInvites/{email}/teams/{teamId}).
//
// Records already synced to a league (leagueId set) are skipped for stats and hits: the league stats
// screen shows those, so showing them here would count them twice.
// A player is entitled to their own stats because they signed up to Basepath and are linked to a
// roster spot — no league licence is needed for this card.

import { completeLine, obp, slg, rateText } from "./batting-stats.mjs";

const CATS = ["hit", "hr", "out", "error"];
const STAT_KEYS = ["AB", "H", "2B", "3B", "HR", "BUNT", "BB", "K", "R", "RBI", "SF"];

const byDate = (a, b) => ((a.gameDate || "") < (b.gameDate || "") ? -1 : (a.gameDate || "") > (b.gameDate || "") ? 1 : 0);

export function pointsFromTeamGames(records, rosterPlayerId) {
  if (!rosterPlayerId) return [];
  const out = [];
  for (const r of (records || []).slice().sort(byDate)) {
    if (!r || r.leagueId) continue;
    for (const s of r.spray || []) {
      if (!s || s.id !== rosterPlayerId || !Number.isFinite(s.x) || !Number.isFinite(s.y)) continue;
      out.push({ x: s.x, y: s.y, c: CATS.includes(s.c) ? s.c : "hit", o: s.o || "", date: r.gameDate || "", opp: r.opponentName || "", current: true });
    }
  }
  return out;
}

export const avgText = (h, ab) => (ab > 0 ? (h / ab).toFixed(3).replace(/^0/, "") : "—");

// Season-style totals and a game log from the player's own stat lines.
export function statsFromTeamGames(records, rosterPlayerId) {
  const totals = Object.fromEntries(STAT_KEYS.map((k) => [k, 0]));
  const gameLog = [];
  if (!rosterPlayerId) return { totals, gameLog, games: 0 };
  for (const r of (records || []).slice().sort(byDate)) {
    if (!r || r.leagueId) continue;
    const line = (r.playerStats || []).find((p) => p && p.id === rosterPlayerId);
    if (!line) continue;
    const g = { date: r.gameDate || "", opp: r.opponentName || "" };
    const full = completeLine(line, r.paLedger, rosterPlayerId); // SF from play-by-play for older games
    for (const k of STAT_KEYS) { const v = Number(full[k]) || 0; totals[k] += v; g[k] = v; }
    gameLog.push(g);
  }
  return { totals, gameLog, games: gameLog.length };
}

// Resolve the player's team + roster id, then load that team's game records.
export async function loadMyTeamHits({ getDoc, doc, getDocs, collection, db, uid }) {
  const empty = (status) => ({ status, points: [], stats: statsFromTeamGames([], null), leagueLicensed: false });
  const me = await getDoc(doc(db, "users", uid));
  const teamId = me.exists() ? me.data().teamId : null;
  if (!teamId) return empty("no-team");
  const [team, member] = await Promise.all([getDoc(doc(db, "teams", teamId)), getDoc(doc(db, "teams", teamId, "members", uid))]);
  const rosterId = member.exists() ? member.data().rosterPlayerId : null;
  if (!team.exists() || !rosterId) return empty("no-roster-link");
  let leagueLicensed = false;
  const leagueId = team.data().leagueId;
  if (leagueId) {
    try { const lg = await getDoc(doc(db, "leagues", leagueId)); leagueLicensed = lg.exists() && lg.data().licensed === true; } catch (e) { /* league info is optional here */ }
  }
  const snap = await getDocs(collection(db, "teams", teamId, "games"));
  const records = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return { status: "ok", points: pointsFromTeamGames(records, rosterId), stats: statsFromTeamGames(records, rosterId), leagueLicensed };
}

// ---------- coach-sent invites ----------
export const normEmail = (e) => String(e == null ? "" : e).trim().toLowerCase();

const toMs = (t) => {
  if (!t) return null;
  if (typeof t.toMillis === "function") return t.toMillis();
  if (t instanceof Date) return t.getTime();
  if (typeof t.seconds === "number") return t.seconds * 1000;
  const n = Date.parse(t); return Number.isFinite(n) ? n : null;
};
export const isExpired = (inv, now = Date.now()) => { const ms = toMs(inv && inv.expiresAt); return ms != null && ms < now; };

export async function loadMyInvites({ getDocs, collection, db, email, now = Date.now() }) {
  const e = normEmail(email);
  if (!e) return [];
  const snap = await getDocs(collection(db, "playerInvites", e, "teams"));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((i) => i.status === "pending" && !isExpired(i, now));
}

// Accepting an invite makes the signed-in user a player on that team, linked to the roster spot the
// coach named. Same writes as the old code-based join, so everything downstream keeps working.
export async function acceptInvite({ invite, uid, email, fb }) {
  const { db, doc, getDoc, setDoc, arrayUnion, serverTimestamp } = fb;
  const e = normEmail(email);
  if (!invite || !invite.teamId || !invite.rosterPlayerId) throw new Error("That invite isn't valid.");
  if (normEmail(invite.email) !== e) throw new Error("This invite was sent to a different email address.");
  if (isExpired(invite)) throw new Error("This invite has expired — ask your coach to send a new one.");
  const team = await getDoc(doc(db, "teams", invite.teamId));
  if (!team.exists()) throw new Error("That team couldn't be found — ask your coach to send a new invite.");
  const existing = await getDoc(doc(db, "teams", invite.teamId, "members", uid));
  if (!existing.exists()) {
    // Invited players are linked to a roster spot, so they don't use one of the team's access seats (coach + assistants).
    await setDoc(doc(db, "teams", invite.teamId, "members", uid), { role: "player", email: e, rosterPlayerId: invite.rosterPlayerId, joinedAt: serverTimestamp() });
  }
  // (an existing member keeps their current role and link; we only mark the invite used)
  await setDoc(doc(db, "users", uid), { teamId: invite.teamId, teamIds: arrayUnion(invite.teamId), activeTeamId: invite.teamId, email: e }, { merge: true });
  const done = { status: "accepted", acceptedBy: uid, acceptedAt: serverTimestamp() };
  await setDoc(doc(db, "playerInvites", e, "teams", invite.teamId), done, { merge: true });
  await setDoc(doc(db, "teams", invite.teamId, "invites", invite.rosterPlayerId), done, { merge: true });
  return { teamId: invite.teamId };
}

// ---------- components ----------
export function makeMyTeamHits(deps) {
  return function MyTeamHits({ authUser }) {
    const { useState, useEffect, Card, Eyebrow, C, SprayCard, J, fb } = deps();
    const [state, setState] = useState(null);
    useEffect(() => {
      let dead = false;
      if (!authUser || !authUser.uid) return undefined;
      loadMyTeamHits({ ...fb, uid: authUser.uid })
        .then((r) => { if (!dead) setState(r); })
        .catch((e) => { console.error("My team hits load failed:", e); });
      return () => { dead = true; };
    }, [authUser && authUser.uid]);
    if (!state || state.status !== "ok") return null;
    const { stats, points } = state;
    const hasStats = stats.games > 0;
    if (!hasStats && points.length === 0) {
      if (state.leagueLicensed) return null; // the league stats screen already has its own empty state
      return J(Card, null,
        J(Eyebrow, null, "My stats"),
        J("div", { style: { color: C.chalkDim, fontFamily: "Inter" }, className: "text-sm mt-2", "data-testid": "myhits-empty" },
          "Stats and hits your coach records for you in team games show up here, with a replay."));
    }
    const t = stats.totals;
    const grid = [["AVG", avgText(t.H, t.AB)], ["OBP", rateText(obp(t))], ["SLG", rateText(slg(t))], ["AB", t.AB], ["H", t.H], ["2B", t["2B"]], ["3B", t["3B"]], ["HR", t.HR], ["RBI", t.RBI], ["R", t.R], ["BB", t.BB], ["SF", t.SF], ["K", t.K]];
    return J("div", { className: "flex flex-col gap-4" },
      hasStats && J(Card, null,
        J(Eyebrow, null, `My stat line — ${stats.games} team game${stats.games === 1 ? "" : "s"}`),
        J("div", { className: "grid grid-cols-5 gap-2 mt-2", "data-testid": "myhits-stats" },
          grid.map(([k, v]) => J("div", { key: k, className: "text-center" },
            J("div", { style: { color: C.gold, fontFamily: "IBM Plex Mono" }, className: "text-sm font-semibold" }, v),
            J("div", { style: { color: C.chalkDim, fontFamily: "Inter" }, className: "text-xs uppercase" }, k)))),
        J("div", { style: { color: C.chalkDim, fontFamily: "Inter" }, className: "text-xs uppercase mt-3 mb-1" }, "Game log"),
        J("div", { className: "flex flex-col gap-1", "data-testid": "myhits-log" },
          stats.gameLog.slice().reverse().map((g, i) => J("div", { key: i, className: "flex items-center justify-between" },
            J("span", { style: { color: C.chalk, fontFamily: "Inter" }, className: "text-sm" }, `${g.date} vs ${g.opp}`),
            J("span", { style: { color: C.chalkDim, fontFamily: "IBM Plex Mono" }, className: "text-xs" }, `${g.H}-${g.AB}${g.RBI ? `, ${g.RBI} RBI` : ""}${g.AB === 0 && g.R ? `, ${g.R} R (ran for a teammate)` : ""}`))))),
      points.length > 0 && J(SprayCard, { points }));
  };
}

export function makeMyInvites(deps) {
  return function MyInvites({ authUser }) {
    const { useState, useEffect, Card, Eyebrow, C, J, fb, INK, reload } = deps();
    const [invites, setInvites] = useState([]);
    const [busy, setBusy] = useState(null);
    const [error, setError] = useState(null);
    useEffect(() => {
      let dead = false;
      if (!authUser || !authUser.email) return undefined;
      loadMyInvites({ ...fb, email: authUser.email })
        .then((r) => { if (!dead) setInvites(r); })
        .catch((e) => { console.error("My team invites load failed:", e); });
      return () => { dead = true; };
    }, [authUser && authUser.email]);
    if (invites.length === 0) return null;
    async function accept(inv) {
      setBusy(inv.id); setError(null);
      try {
        await acceptInvite({ invite: inv, uid: authUser.uid, email: authUser.email, fb });
        (reload || (() => window.location.reload()))();
      } catch (e) {
        console.error("Accepting team invite failed:", e);
        setError(e && e.message ? e.message : "Couldn't join the team — try again.");
        setBusy(null);
      }
    }
    return J(Card, null,
      J(Eyebrow, null, "Team invites"),
      J("div", { className: "flex flex-col gap-2 mt-2", "data-testid": "myinvites" },
        invites.map((inv) => J("div", { key: inv.id, style: { background: C.surfaceAlt }, className: "rounded-xl px-3 py-3" },
          J("div", { style: { color: C.chalk, fontFamily: "Inter" }, className: "text-sm" },
            `${inv.teamName || "A team"} invited you to join as ${inv.playerName || "a player"}.`),
          J("div", { style: { color: C.chalkDim, fontFamily: "Inter" }, className: "text-xs mt-1" },
            "Joining links you to your roster spot, so every game your coach has already scored for you shows up here."),
          J("button", {
            onClick: () => accept(inv), disabled: busy === inv.id, "data-testid": "accept-invite",
            style: { background: C.gold, color: INK, fontFamily: "Inter" },
            className: "w-full rounded-xl py-3 mt-2 text-sm font-semibold disabled:opacity-50",
          }, busy === inv.id ? "Joining…" : "Join team")))),
      error && J("div", { style: { color: C.foul, fontFamily: "Inter" }, className: "text-xs mt-2", "data-testid": "myinvites-error" }, error));
  };
}
