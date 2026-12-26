// League invite links (Dec 26, Jamie: "the invite card should be functional to share a link").
// Two links, both to this same app page (staging or live, whichever made them):
//   ?leaguejoin=CODE  a coach asks to join the league (the manager still approves)
//   ?leaguemgr=CODE   an invited manager accepts (the rules still check their email was invited)
// CODE is the same LEAGUE:: code people could already paste, so old codes keep working.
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
export const coachInviteLink = (base, leagueId, divisionId) => `${base}?leaguejoin=${encodeURIComponent(leagueCode(leagueId, divisionId))}`;
export const managerInviteLink = (base, leagueId) => `${base}?leaguemgr=${encodeURIComponent(leagueCode(leagueId))}`;

// What a page address asks for: { kind: "coach" | "manager", code } or null (bad codes are ignored)
export function leagueInviteFromSearch(search) {
  const q = new URLSearchParams(search || "");
  for (const [key, kind] of [["leaguejoin", "coach"], ["leaguemgr", "manager"]]) {
    const code = q.get(key);
    if (code && decodeLeagueCode(code)) return { kind, code: code.trim() };
  }
  return null;
}

export function coachInviteText(leagueName, divisionName) {
  return `Your team is invited to join ${leagueName || "our league"}${divisionName ? ` (${divisionName})` : ""} on Diamond HQ. Tap the link, sign in as the coach and request to join:`;
}
export function managerInviteText(leagueName, email) {
  return `You're invited to help manage ${leagueName || "our league"} on Diamond HQ. Tap the link and sign in with ${email || "the email that was invited"}:`;
}
export const inviteMailto = (to, subject, text, link) =>
  `mailto:${encodeURIComponent(to || "").replace(/%40/g, "@")}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(`${text}\n\n${link}`)}`;

export function savePendingLeague(store, code) {
  try { store.setItem(PENDING_LEAGUE_KEY, code); } catch (e) { /* private mode */ }
}
export function readPendingLeague(store) {
  try { const c = store.getItem(PENDING_LEAGUE_KEY) || ""; return decodeLeagueCode(c) ? c : ""; } catch (e) { return ""; }
}
export function clearPendingLeague(store) {
  try { store.removeItem(PENDING_LEAGUE_KEY); } catch (e) { /* private mode */ }
}
