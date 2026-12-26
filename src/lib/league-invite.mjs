// League invite links (Dec 26, Jamie: "the invite card should be functional to share a link").
// Two links, both to this same app page (staging or live, whichever made them):
//   ?leaguejoin=LEAGUE_ID~DIVISION_ID  a coach asks to join the league (the manager still approves)
//   ?leaguemgr=LEAGUE_ID               an invited manager accepts (the rules still check their email was invited)
// Plain ids, no %-codes: mail programs dropped or mangled the first version, which carried the LEAGUE:: code
// (Jamie, Dec 26: "link wasnt attached to email"). Links with the code in them still open.
// A link carries no email address and grants nothing by itself.

export const PENDING_LEAGUE_KEY = "dhqPendingLeagueCode";
const PREFIX = "LEAGUE::";

export function leagueCode(leagueId, divisionId) {
  return PREFIX + btoa(unescape(encodeURIComponent(JSON.stringify({ leagueId, divisionId: divisionId || undefined }))));
}

export function decodeLeagueCode(raw) {
  const s = String(raw == null ? "" : raw).trim();
  if (!s.startsWith(PREFIX)) return null;
  try {
    const p = JSON.parse(decodeURIComponent(escape(atob(s.slice(PREFIX.length)))));
    if (!p || typeof p.leagueId !== "string" || !p.leagueId || p.leagueId.includes("/")) return null;
    return { leagueId: p.leagueId, divisionId: typeof p.divisionId === "string" && p.divisionId ? p.divisionId : null };
  } catch (e) {
    return null;
  }
}

// base = origin + pathname of the page that makes the link
export const coachInviteLink = (base, leagueId, divisionId) => `${base}?leaguejoin=${encodeURIComponent(leagueId)}${divisionId ? "~" + encodeURIComponent(divisionId) : ""}`;
export const managerInviteLink = (base, leagueId) => `${base}?leaguemgr=${encodeURIComponent(leagueId)}`;

// What a page address asks for: { kind: "coach" | "manager", code } or null (bad codes are ignored)
export function leagueInviteFromSearch(search) {
  const q = new URLSearchParams(search || "");
  for (const [key, kind] of [["leaguejoin", "coach"], ["leaguemgr", "manager"]]) {
    const v = (q.get(key) || "").trim();
    if (decodeLeagueCode(v)) return { kind, code: v };
    const ids = /^([A-Za-z0-9_-]+)(?:~([A-Za-z0-9_-]+))?$/.exec(v);
    if (ids) return { kind, code: leagueCode(ids[1], ids[2]) };
  }
  return null;
}

export function coachInviteText(leagueName, divisionName) {
  return `Your team is invited to join ${leagueName || "our league"}${divisionName ? ` (${divisionName})` : ""} on Diamond HQ. Tap the link, sign in as the coach and request to join:`;
}
export function managerInviteText(leagueName, email) {
  return `You're invited to help manage ${leagueName || "our league"} on Diamond HQ. Tap the link and sign in with ${email || "the email that was invited"}:`;
}
// The link goes inside the text: many apps (Windows Mail and Outlook among them) keep only the text of a share
// and drop a separate url.
export const shareData = (title, text, link) => ({ title, text: `${text}\n${link}` });
// Line breaks are CRLF, as mailto requires; some mail programs stop at a bare LF.
export const inviteMailto = (to, subject, text, link) =>
  `mailto:${encodeURIComponent(to || "").replace(/%40/g, "@")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(`${text}\r\n\r\n${link}\r\n`)}`;

export function savePendingLeague(store, code) {
  try { store.setItem(PENDING_LEAGUE_KEY, code); } catch (e) { /* private mode */ }
}
export function readPendingLeague(store) {
  try { const c = store.getItem(PENDING_LEAGUE_KEY) || ""; return decodeLeagueCode(c) ? c : ""; } catch (e) { return ""; }
}
export function clearPendingLeague(store) {
  try { store.removeItem(PENDING_LEAGUE_KEY); } catch (e) { /* private mode */ }
}

// The league keeps its own copy of a team's name (team list, standings, join request). Bring it in line after a
// rename. Coaches may update their team's league entry; a waiting request can only be replaced, not edited.
export async function syncLeagueTeamName({ db, doc, getDoc, setDoc, deleteDoc }, { teamId, name, leagueId, pendingLeagueId }) {
  const teamName = String(name || "").trim();
  if (!teamId || !teamName) return "skipped";
  if (leagueId) {
    const ref = doc(db, "leagues", leagueId, "teams", teamId);
    const snap = await getDoc(ref);
    if (!snap.exists() || snap.data().teamName === teamName) return "same";
    await setDoc(ref, { teamName }, { merge: true });
    return "updated";
  }
  if (pendingLeagueId) {
    const ref = doc(db, "leagues", pendingLeagueId, "teamRequests", teamId);
    const snap = await getDoc(ref);
    if (!snap.exists() || snap.data().status !== "pending" || snap.data().teamName === teamName) return "same";
    const again = { ...snap.data(), teamName };
    await deleteDoc(ref);
    await setDoc(ref, again);
    return "updated";
  }
  return "skipped";
}

// Scheduled games also carry the names: which games without a result need a new one after a rename
export function scheduleNameFixes(schedule, teams) {
  const names = Object.fromEntries((teams || []).filter((t) => t.teamName).map((t) => [t.id, t.teamName]));
  return (schedule || []).filter((g) => !g.result).map((g) => {
    const patch = {};
    if (names[g.homeTeamId] && names[g.homeTeamId] !== g.homeTeamName) patch.homeTeamName = names[g.homeTeamId];
    if (names[g.awayTeamId] && names[g.awayTeamId] !== g.awayTeamName) patch.awayTeamName = names[g.awayTeamId];
    return { id: g.id, patch };
  }).filter((x) => Object.keys(x.patch).length);
}
