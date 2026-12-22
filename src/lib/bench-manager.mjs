// Bench manager (Jamie, Dec 21): the coach running the bench for this game, picked from the team's coaches
// (the manager plus assistant coaches). It travels with the lineup (lineup code and share text) and is only
// set on your own side; the other team's comes in with their lineup code and can't be edited here.

function tsMillis(t) {
  if (!t) return 0;
  if (typeof t.toMillis === "function") return t.toMillis();
  if (typeof t.seconds === "number") return t.seconds * 1000;
  const n = Number(t);
  return Number.isFinite(n) ? n : 0;
}

// members: docs from teams/{id}/members ({ id, role, email, name?, displayName?, joinedAt? }).
// Returns [{ id, label, manager }], manager first, then assistants by when they joined.
export function benchOptions({ members, managerUid, managerName } = {}) {
  const list = Array.isArray(members) ? members : [];
  const coaches = list.filter((m) => m && (m.role === "coach" || m.id === managerUid));
  const label = (m) => {
    if (m.id === managerUid && managerName && managerName.trim()) return managerName.trim();
    return (m.name || m.displayName || m.email || "Coach").trim();
  };
  const out = [];
  const mgr = coaches.find((m) => m.id === managerUid);
  if (mgr) out.push({ id: mgr.id, label: label(mgr), manager: true });
  else if (managerName && managerName.trim()) out.push({ id: "manager", label: managerName.trim(), manager: true });
  coaches
    .filter((m) => m.id !== managerUid)
    .sort((a, b) => tsMillis(a.joinedAt) - tsMillis(b.joinedAt))
    .forEach((m) => out.push({ id: m.id, label: label(m), manager: false }));
  return out;
}

// Lineup code payload. Old codes are a bare array of players; new ones are { p: players, bm: benchManager }.
export function lineupPayload(players, benchManager) {
  const p = (players || []).map((x) => ({ name: x.name, number: x.number, pos: x.pos }));
  const bm = (benchManager || "").trim();
  return bm ? { p, bm } : p;
}
export function readLineupPayload(parsed) {
  if (Array.isArray(parsed)) return { players: parsed, benchManager: "" };
  if (parsed && typeof parsed === "object" && Array.isArray(parsed.p)) {
    return { players: parsed.p, benchManager: typeof parsed.bm === "string" ? parsed.bm.slice(0, 80) : "" };
  }
  return null;
}
