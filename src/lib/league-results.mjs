// League game results (Nov 29): which coach-submitted teamGames count toward standings, stat leaders
// and ratings. A teamGame linked to an Org schedule entry (scheduleGameId) counts only once that entry's
// result is verified (both coaches agree) or settled by the league manager; a settled score replaces the
// coach's own runs. teamGames with no schedule link (or whose schedule entry is gone) still count.
export function countableGames(teamGames, schedule) {
  const byId = {};
  (schedule || []).forEach((x) => { byId[x.id] = x; });
  return teamGames.reduce((out, g) => {
    if (!g.scheduleGameId || !byId[g.scheduleGameId]) { out.push(g); return out; }
    const r = byId[g.scheduleGameId].result;
    const st = r && r.status;
    if (st === "verified") { out.push(g); return out; }
    if (st === "settled" && r.score && r.score.home != null && r.score.away != null &&
        Number.isFinite(Number(r.score.home)) && Number.isFinite(Number(r.score.away))) {
      const h = Number(r.score.home), a = Number(r.score.away);
      const rf = g.isHome ? h : a, ra = g.isHome ? a : h;
      out.push({ ...g, runsFor: rf, runsAgainst: ra, result: rf > ra ? "W" : rf < ra ? "L" : "T" });
    }
    return out;
  }, []);
}

export function scheduleDocs(snap) {
  return snap ? snap.docs.map((d) => ({ id: d.id, ...d.data() })) : [];
}
