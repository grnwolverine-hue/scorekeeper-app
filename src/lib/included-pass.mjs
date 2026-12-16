// Included player passes (Dec 15, 2026). Jamie: "invited players go through the paywall with the player passes
// that are included in the league or tournament passes"; first to sign in uses them; a player who leaves frees
// their spot for a replacement.
//
// A player gets into Basepath free when a team they're on (or have a pending invite from) is covered by:
//   - a licensed league (leagues/{id}.licensed == true, the team's leagueId): up to LEAGUE_CAP players, or
//   - a paid tournament the team joined (tournaments/{id}.paid == true, in teams/{id}.registeredTournaments),
//     inside its pass window (the Monday before the first game to the Wednesday after the last game, from the
//     organizer's game times): up to TOURNAMENT_CAP players.
// "First to sign in": the team's player members ordered by joinedAt. Spots are counted from who is on the team
// now, so a removed player's spot is free again for the next one.
// ASSUMPTIONS: a tournament with no game times yet has no window, so it doesn't cover anyone yet; coaches
// (role "coach") don't use player spots. Client-side check, like the Player Core paywall itself.

export const LEAGUE_CAP = 20;
export const TOURNAMENT_CAP = 15;

const ms = (t) => {
  if (!t) return null;
  if (typeof t.toMillis === "function") return t.toMillis();
  if (t instanceof Date) return t.getTime();
  if (typeof t.seconds === "number") return t.seconds * 1000;
  const n = Date.parse(t);
  return Number.isFinite(n) ? n : null;
};

// "YYYY-MM-DD" of the Monday on/before and the Wednesday after (inclusive window, local dates as written).
export function passWindow(firstWhen, lastWhen) {
  const day = (w) => String(w || "").slice(0, 10);
  const a = day(firstWhen), b = day(lastWhen || firstWhen);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a) || !/^\d{4}-\d{2}-\d{2}$/.test(b)) return null;
  const da = new Date(a + "T12:00:00Z"), db = new Date(b + "T12:00:00Z");
  const back = (da.getUTCDay() + 6) % 7; // days since Monday
  const start = new Date(da.getTime() - back * 86400000);
  const fwd = (3 - db.getUTCDay() + 7) % 7 || 7; // next Wednesday after the last game day
  const end = new Date(db.getTime() + fwd * 86400000);
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

// Is this player inside the first `cap` player members (by joinedAt)? A pending invitee counts as joining next.
export function holdsSpot(members, uid, cap) {
  const players = members.filter((m) => (m.role || "player") !== "coach");
  const order = players.slice().sort((x, y) => (ms(x.joinedAt) ?? Infinity) - (ms(y.joinedAt) ?? Infinity) || String(x.id).localeCompare(String(y.id)));
  const i = order.findIndex((m) => m.id === uid);
  return i >= 0 ? i < cap : order.length < cap;
}

/**
 * @param fb { db, doc, getDoc, collection, getDocs }
 * @returns {Promise<null | { via: "league" | "tournament", teamId, teamName, name, until? }>}
 */
export async function findIncludedPass({ fb, uid, email, today = new Date().toISOString().slice(0, 10) }) {
  const { db, doc, getDoc, collection, getDocs } = fb;
  const teamIds = new Set();
  try {
    const u = await getDoc(doc(db, "users", uid));
    if (u.exists()) {
      const d = u.data();
      if (d.teamId) teamIds.add(d.teamId);
      (Array.isArray(d.teamIds) ? d.teamIds : []).forEach((t) => t && teamIds.add(t));
    }
  } catch (e) {
    console.error("Included pass: user load failed:", e);
  }
  if (email) {
    try {
      const inv = await getDocs(collection(db, "playerInvites", String(email).trim().toLowerCase(), "teams"));
      inv.docs.forEach((d) => {
        const x = d.data();
        if (x.status !== "accepted" && (!x.expiresAt || (ms(x.expiresAt) ?? Infinity) > Date.now())) teamIds.add(x.teamId || d.id);
      });
    } catch (e) {
      console.error("Included pass: invites load failed:", e);
    }
  }
  for (const teamId of teamIds) {
    try {
      const t = await getDoc(doc(db, "teams", teamId));
      if (!t.exists()) continue;
      const team = t.data();
      const teamName = team.ourTeamName || team.name || "";
      let members = null;
      const spot = async (cap) => {
        if (!members) members = (await getDocs(collection(db, "teams", teamId, "members"))).docs.map((m) => ({ id: m.id, ...m.data() }));
        return holdsSpot(members, uid, cap);
      };
      if (team.leagueId) {
        const l = await getDoc(doc(db, "leagues", team.leagueId));
        if (l.exists() && l.data().licensed === true && (await spot(LEAGUE_CAP))) return { via: "league", teamId, teamName, name: l.data().name || "your league" };
      }
      for (const reg of Array.isArray(team.registeredTournaments) ? team.registeredTournaments : []) {
        if (!reg || !reg.id) continue;
        const ts = await getDoc(doc(db, "tournaments", reg.id));
        if (!ts.exists() || ts.data().paid !== true) continue;
        const sched = await getDocs(collection(db, "tournaments", reg.id, "schedule"));
        const whens = sched.docs.map((d) => d.data().actualWhen || d.data().when).filter(Boolean).sort();
        const w = whens.length ? passWindow(whens[0], whens[whens.length - 1]) : null;
        if (!w || today < w.start || today > w.end) continue;
        if (await spot(TOURNAMENT_CAP)) return { via: "tournament", teamId, teamName, name: ts.data().name || reg.name || "your tournament", until: w.end };
      }
    } catch (e) {
      console.error("Included pass check failed for team", teamId, e);
    }
  }
  return null;
}

// Tournament coach pass (Dec 15): the "$60 / $75 with 1 coach pass" option. The organizer marks which teams
// bought it (tournaments/{id}.coachPassTeamIds). That team's manager gets Scorekeeper for the 10-day window
// only (same window as the players); after that they need their own Coach plan (annual etc.).
export async function findTournamentCoachPass({ fb, uid, teamId, managerUid, registeredTournaments, today = new Date().toISOString().slice(0, 10) }) {
  if (!uid || !teamId || !managerUid || uid !== managerUid) return null;
  const { db, doc, getDoc, collection, getDocs } = fb;
  for (const reg of Array.isArray(registeredTournaments) ? registeredTournaments : []) {
    if (!reg || !reg.id) continue;
    try {
      const ts = await getDoc(doc(db, "tournaments", reg.id));
      if (!ts.exists()) continue;
      const t = ts.data();
      if (t.paid !== true || !Array.isArray(t.coachPassTeamIds) || !t.coachPassTeamIds.includes(teamId)) continue;
      const sched = await getDocs(collection(db, "tournaments", reg.id, "schedule"));
      const whens = sched.docs.map((d) => d.data().actualWhen || d.data().when).filter(Boolean).sort();
      const w = whens.length ? passWindow(whens[0], whens[whens.length - 1]) : null;
      if (w && today >= w.start && today <= w.end) return { tournamentId: reg.id, name: t.name || reg.name || "Tournament", until: w.end };
    } catch (e) {
      console.error("Tournament coach pass check failed:", e);
    }
  }
  return null;
}
