// Coach home (Dec 26, Jamie): "when a Coach opens the app the first thing they should see is tabs for league and
// tournament teams, each will have the list of teams and corresponding leagues or tournaments, then you can select a
// scheduled game which will have match up data". Pure helpers; the screen is CoachHome in scorekeeper-live-game.jsx.
import { allBracketGames, computeSchedule, gameSides } from "./bracket-image.mjs";
import { stageList } from "./tournament-stages.mjs";

// Today on this phone, YYYY-MM-DD. (toISOString() is London time: in BC it turned to tomorrow at 4 or 5 PM, and
// tonight's game dropped off the coach's list.)
export function localToday(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function addDays(iso, n) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function gameWhen(date, time, today) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date || "");
  if (!m) return "Time not set";
  const day = date === today ? "Today" : date === addDays(today, 1) ? "Tomorrow" : `${DAYS[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()]} ${MONTHS[+m[2] - 1]} ${+m[3]}`;
  const t = /^(\d{1,2}):(\d{2})/.exec(time || "");
  return t ? `${day}, ${+t[1] % 12 || 12}:${t[2]} ${+t[1] < 12 ? "AM" : "PM"}` : day;
}
const byWhen = (a, b) => (a.date || "9").localeCompare(b.date || "9") || (a.time || "").localeCompare(b.time || "");
export const LATE_DAYS = 3; // a game nobody on this team scored stays on the list this long

export function leagueGameRows(schedule, teamId, today) {
  return (schedule || [])
    .filter((g) => g.homeTeamId === teamId || g.awayTeamId === teamId)
    .map((g) => {
      const isHome = g.homeTeamId === teamId;
      return {
        id: g.id, kind: "league", isHome, opp: (isHome ? g.awayTeamName : g.homeTeamName) || "TBD", oppTeamId: (isHome ? g.awayTeamId : g.homeTeamId) || null,
        date: g.date || "", time: g.time || "", location: g.location || "", locCity: g.locCity || "", locBallpark: g.locBallpark || "", locField: g.locField || "",
        oppLineup: (isHome ? g.awayLineup : g.homeLineup) || [], myLineup: (isHome ? g.homeLineup : g.awayLineup) || [],
        sent: !!(isHome ? g.homeSubmission : g.awaySubmission) || !!(g.result && ["verified", "settled"].includes(g.result.status)),
      };
    })
    .filter((g) => g.date >= today || (!g.sent && g.date >= addDays(today, -LATE_DAYS)))
    .sort(byWhen);
}

// Games this team could play next in a tournament: both sides known, no score yet. teamNames: the name it joined under
// and the name it has now (the organizer may have renamed it in the bracket after the coach did).
export function tournamentGameRows(t, results, entries, teamNames) {
  const mine = [].concat(teamNames).map((n) => String(n || "").trim().toLowerCase()).filter(Boolean);
  if (!t || !mine.length) return [];
  const isMe = (n) => mine.includes(String(n).trim().toLowerCase());
  const rows = [];
  for (const stage of stageList(t)) {
    let times = {};
    try {
      times = computeSchedule(stage.type, stage.data, entries || {}, Number(t.gameLengthMin) || undefined, { lastStart: t.dayLastStart, firstStart: t.dayFirstStart });
    } catch (e) { /* no times yet */ }
    for (const g of allBracketGames(stage.type, stage.data)) {
      if ((results || {})[g.key]) continue;
      const s = gameSides(stage.type, stage.data, g.key, results || {});
      if (!s || !s.ready) continue;
      const ourSide = isMe(s.first) ? "first" : isMe(s.second) ? "second" : null;
      if (!ourSide) continue;
      const [date = "", time = ""] = String((times[g.key] && times[g.key].when) || "").split("T");
      const field = (times[g.key] && times[g.key].field) || "";
      rows.push({
        id: g.key, kind: "tournament", opp: ourSide === "first" ? s.second : s.first, date, time: time.slice(0, 5),
        // round robin lists away first, home second; an elimination game has no set home team
        isHome: s.kind === "rr" ? ourSide === "second" : null,
        locCity: t.homeCity || "", locBallpark: t.homeBallpark || "", locField: String(field), location: [t.homeBallpark, field && (/^\d+$/.test(field) ? `Field ${field}` : field)].filter(Boolean).join(" / "),
        label: /^G\d+$/.test(g.key) ? `Game ${g.key.slice(1)}` : "",
        bracketGame: { key: g.key, kind: s.kind, ourSide, matched: true, first: s.firstLabel, second: s.secondLabel },
      });
    }
  }
  return rows.sort(byWhen);
}
export const tournamentOver = (t, today) => !!(t && t.endDate && t.endDate < addDays(today, -1));

// Which tab opens first: the one with the next game; otherwise the one with teams in it.
export function firstTab({ leagueRows, tournamentRows, leagueTeams, tournamentTeams }) {
  const next = (rows) => (rows.filter((r) => !r.sent && r.date).sort(byWhen)[0] || {}).date || "";
  const l = next(leagueRows), t = next(tournamentRows);
  if (l || t) return !t || (l && l <= t) ? "league" : "tournament";
  return !leagueTeams && tournamentTeams ? "tournament" : "league";
}

const PICK_KEY = "dhqPickedGame"; // survives the reload that clears a finished game off the screen
export const savePick = (store, pick) => { try { store.setItem(PICK_KEY, JSON.stringify(pick)); return true; } catch (e) { return false; } };
export function takePick(store) {
  try {
    const p = JSON.parse(store.getItem(PICK_KEY) || "null");
    store.removeItem(PICK_KEY);
    return p && p.teamId ? p : null;
  } catch (e) { return null; }
}
export const totalRuns = (byInning) => (Array.isArray(byInning) ? byInning.reduce((a, b) => a + (Number(b) || 0), 0) : Number(byInning) || 0);
