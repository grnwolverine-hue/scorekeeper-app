// "Send my lineup" link (Dec 26, Jamie): ?lineup=TEAM_ID opens the other coach's app with this team's saved lineup.
// The link carries only the team's id, so it stays short and always shows the latest saved lineup. The team doc can
// already be read by any signed-in user who has its id (Firestore rules); the contact phone is never passed on.
import { addDays, leagueGameRows, tournamentGameRows } from "./coach-home.mjs";

export const lineupLink = (base, teamId) => `${base}?lineup=${encodeURIComponent(teamId)}`;
export const lineupShareText = (teamName) => `${String(teamName || "").trim() || "Our"} lineup on Diamond HQ. Tap the link to see it and load it into your game:`;

// A page address, a link, or a whole pasted message -> team id, or null
export function lineupIdFrom(text) {
  const m = /[?&]lineup=([A-Za-z0-9_-]{1,64})(?![A-Za-z0-9_%-])/.exec(String(text == null ? "" : text));
  return m ? m[1] : null;
}

const KEY = "dhqPendingLineup"; // kept through sign-in, until it's loaded or closed
export const savePendingLineup = (store, id) => { try { store.setItem(KEY, id); } catch (e) { /* private mode */ } };
export const clearPendingLineup = (store) => { try { store.removeItem(KEY); } catch (e) { /* private mode */ } };
export function readPendingLineup(store) {
  try { return lineupIdFrom("?lineup=" + (store.getItem(KEY) || "")); } catch (e) { return null; }
}

export const BENCH_DAYS = 3; // the bench manager is picked per game, so an older one is left out
const slim = (l) => (Array.isArray(l) ? l : []).filter((p) => p && p.name).map((p) => ({ name: String(p.name), number: p.number ?? "", pos: p.pos && p.pos !== "—" ? p.pos : "" }));
export function linkedLineup(teamId, data, today) {
  const share = (data && data.lineupShare) || {};
  return {
    teamId, name: (data.ourTeamName || "").trim(), managerName: (data.managerName || "").trim(),
    benchManager: share.bench && share.date >= addDays(today, -BENCH_DAYS) ? String(share.bench).slice(0, 80) : "",
    lineup: slim(data.lineup), spares: slim(data.spares), logo: data.logoDataUrl || null, brand: data.brand || null,
  };
}

const norm = (s) => String(s || "").trim().toLowerCase();
// Games on a league schedule between the sender and one of my teams that I haven't sent a score for.
export const leagueMatches = (games, mine, theirId, today) =>
  leagueGameRows(games, mine.id, today).filter((g) => g.oppTeamId === theirId && !g.sent);
// Same for a tournament both teams joined. names: teamId -> the name each joined under.
export const tournamentMatches = ({ t, results, entries, names }, mine, theirs, today) =>
  tournamentGameRows(t, results, entries, [names[mine.id], mine.name]).filter((g) => [names[theirs.id], theirs.name].some((n) => n && norm(n) === norm(g.opp)));
