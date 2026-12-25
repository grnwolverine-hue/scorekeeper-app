// My Schedule location picker (Dec 25, 2026). The choices are the approved city list (config/locations,
// already loaded once by lib/locations/loc-app.mjs) plus places this team has already typed on its own
// schedule. This replaces the old shared "locations" collection, which every coach downloaded in full each
// time Scorekeeper opened and which anyone signed in could add to (claude/SCALE_TO_1M_USERS_REVIEW_DEC25.md).

const clean = (s) => (typeof s === "string" ? s.trim() : "");
const byLabel = (a, b) => a.localeCompare(b, undefined, { sensitivity: "base" });

// cities: approved city names. entries: the team's schedule entries ({ location }; league games carry an
// object there, which is skipped). extra: labels typed in this session that aren't saved on an entry yet.
// -> [{ id, label, type: "city" | "used" }], cities first, then the team's own places, each sorted.
export function pickerLocations(cities, entries, extra = []) {
  const cityList = [...new Set((cities || []).map(clean).filter(Boolean))].sort(byLabel);
  const taken = new Set(cityList.map((c) => c.toLowerCase()));
  const used = [];
  for (const raw of [...(entries || []).map((e) => e && e.location), ...(extra || [])]) {
    const label = clean(raw);
    if (!label || taken.has(label.toLowerCase())) continue;
    taken.add(label.toLowerCase());
    used.push(label);
  }
  return [
    ...cityList.map((label) => ({ id: "city:" + label, label, type: "city" })),
    ...used.sort(byLabel).map((label) => ({ id: "used:" + label, label, type: "used" })),
  ];
}
