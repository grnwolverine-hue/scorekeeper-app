// Lineups sent for one scheduled game (Dec 26, Jamie): "when a game starts, it should send the latest lineup if it hasnt
// been sent already. the managers preferred contact info should be in scheduled games so there is a proper place to send
// lineups, which can be submitted in advance of game time".
// Where a sent lineup lives:
//   league game      leagues/{id}/schedule/{gameId}.homeLineup / awayLineup (each coach may write only their own side)
//   tournament game  the sending team's own doc: teams/{id}.lineupsSent[key]; the other coach's app reads it there
// lineupsSent is written for league games too: it holds the time, the spares and the bench manager.

export const slimLineup = (l) => (Array.isArray(l) ? l : []).filter((p) => p && p.name).map((p) => ({ name: String(p.name), number: p.number ?? "", pos: p.pos && p.pos !== "—" ? p.pos : "" }));
// Same players, numbers and positions in the same order?
export const lineupSig = (l) => JSON.stringify(slimLineup(l).map((p) => [p.name.trim(), String(p.number), p.pos]));
export const NO_LINEUP = lineupSig([]);

// game: { kind: "league", leagueId, id } or { kind: "tournament", tournamentId, id }
export const gameLineupKey = (g) => (!g || !g.id ? null : g.kind === "league" ? (g.leagueId ? `league_${g.leagueId}_${g.id}` : null) : g.tournamentId ? `tour_${g.tournamentId}_${g.id}` : null);

export const KEEP_SENT = 8; // newest games kept on the team doc
export function withSent(map, key, entry) {
  const all = Object.entries({ ...(map || {}), [key]: entry }).filter(([, v]) => v && v.at);
  return Object.fromEntries(all.sort((a, b) => b[1].at - a[1].at).slice(0, KEEP_SENT));
}

// "none" | "sent" | "changed" (the batting order is different from the one that was sent)
export const lineupStatus = (sent, current) => (lineupSig(sent) === NO_LINEUP ? "none" : lineupSig(sent) === lineupSig(current) ? "sent" : "changed");

// Sends a team's lineup for a game. lineup / spares default to the team's saved ones. onlyIfNeeded: skip when the same
// batting order is already there. -> { status: "sent" | "already" | "empty" | "gone", entry? }; throws when it can't save.
export async function sendGameLineup({ db, doc, getDoc, setDoc }, { teamId, game, lineup, spares, bench, onlyIfNeeded = false, now = Date.now(), today }) {
  const key = gameLineupKey(game);
  if (!teamId || !key) return { status: "gone" };
  const teamRef = doc(db, "teams", teamId);
  const team = (await getDoc(teamRef)).data() || {};
  const mine = slimLineup(lineup || team.lineup);
  if (!mine.length) return { status: "empty" };
  const entry = { at: now, bench: bench || "", lineup: mine, spares: slimLineup(spares || team.spares) };
  const onTeam = async () => {
    const patch = { lineupsSent: withSent(team.lineupsSent, key, entry), ...(bench !== undefined ? { lineupShare: { bench: bench || "", date: today } } : {}) };
    await setDoc(teamRef, patch, { mergeFields: Object.keys(patch) });
  };
  if (game.kind !== "league") {
    if (onlyIfNeeded && lineupStatus(((team.lineupsSent || {})[key] || {}).lineup, mine) === "sent") return { status: "already" };
    await onTeam();
    return { status: "sent", entry };
  }
  const ref = doc(db, "leagues", game.leagueId, "schedule", game.id);
  const g = await getDoc(ref);
  if (!g.exists()) return { status: "gone" };
  const side = g.data().homeTeamId === teamId ? "homeLineup" : g.data().awayTeamId === teamId ? "awayLineup" : null;
  if (!side) return { status: "gone" };
  if (onlyIfNeeded && lineupStatus(g.data()[side], mine) === "sent") return { status: "already" };
  await setDoc(ref, { [side]: mine }, { merge: true });
  await onTeam().catch((err) => console.error("Saving the lineup's time and spares failed:", err)); // the lineup itself is in
  return { status: "sent", entry };
}

// How a team's manager wants to be reached by the coaches they play. Nothing is shown until the manager picks.
// Jamie (Dec 26): most managers will want email, some text for convenience, and Messenger covers the top three. "Call" was
// offered for a few hours that day; a team that picked it still shows it.
export const CONTACT_WAYS = [["email", "Email"], ["text", "Text"], ["messenger", "Messenger"], ["none", "Don't show"]];
export const contactLabel = (by) => (by === "call" ? "Call" : (CONTACT_WAYS.find(([k]) => k === by) || ["", ""])[1]);
// A Messenger name from whatever a manager types or pastes: bea.boss, @bea.boss, m.me/bea.boss, a messenger.com chat or a
// Facebook profile address. Null for anything a chat can't be opened from (Facebook's "share" links, groups, a full name).
export function messengerId(raw) {
  const v = String(raw || "").trim();
  const ok = (id) => (/^[A-Za-z0-9.]{3,80}$/.test(id || "") && /[A-Za-z0-9]/.test(id) ? id : null);
  const m = /^(?:https?:\/\/)?(?:www\.|m\.|web\.)?(m\.me|messenger\.com|facebook\.com|fb\.com|fb\.me)\/(.*)$/i.exec(v);
  if (!m) return /^(www|m|https?|fb|facebook|messenger)\.|\.(com|ca|me|net|org)$/i.test(v) ? null : ok(v.replace(/^@/, ""));
  const [path, search = ""] = m[2].split("#")[0].split("?"), parts = path.split("/").filter(Boolean);
  if (/^profile\.php$/i.test(parts[0] || "")) return ok(new URLSearchParams(search).get("id"));
  if (/messenger/i.test(m[1])) return parts[0] === "t" ? ok(parts[1]) : null;
  if (parts[0] === "people") return /^\d+$/.test(parts[2] || "") ? parts[2] : null;
  return ["share", "groups", "pages", "events", "watch", "story.php", "photo", "marketplace"].includes((parts[0] || "").toLowerCase()) ? null : ok(parts[0]);
}
export function contactOf(team) {
  const by = team && team.contactBy;
  if (by === "text" || by === "call") {
    const shown = String(team.managerPhone || "").trim(), tel = shown.replace(/(?!^\+)\D/g, "");
    return tel.length >= 7 ? { by, value: shown, to: tel } : null;
  }
  if (by === "email") {
    const to = String(team.managerEmail || "").trim();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to) ? { by, value: to, to } : null;
  }
  if (by === "messenger") {
    const id = messengerId(team.managerMessenger);
    return id ? { by, value: id, to: id } : null;
  }
  return null;
}
const MISSING = { email: "Add an email address, or pick another way.", text: "Add a phone number, or pick another way.", call: "Add a phone number, or pick another way." };
export function contactProblem(v) {
  if (contactOf(v) || !v.contactBy || v.contactBy === "none") return null;
  if (v.contactBy !== "messenger") return MISSING[v.contactBy] || null;
  return String(v.managerMessenger || "").trim() ? "That doesn't open a chat. Use your Facebook username, like bea.boss." : "Add your Facebook username, or pick another way.";
}
export const messengerHref = (id) => `https://m.me/${encodeURIComponent(id)}`;
// iPhones want & before the message, everyone else ?
export const smsHref = (to, body, ua = "") => `sms:${to}${/iPhone|iPad|iPod/.test(ua) ? "&" : "?"}body=${encodeURIComponent(body)}`;
export const gameLineupText = (teamName, opp, when) => `${teamName || "Our"} lineup vs ${opp}${when && when !== "Time not set" ? ` (${when})` : ""}. Tap to see it and load it into your game:`;

// A tournament's games name the opponent; the slots say which team that is.
export function withOpponentIds(rows, names) {
  const ids = Object.fromEntries(Object.entries(names || {}).map(([id, n]) => [String(n || "").trim().toLowerCase(), id]));
  return rows.map((r) => ({ ...r, oppTeamId: ids[String(r.opp || "").trim().toLowerCase()] || null }));
}
