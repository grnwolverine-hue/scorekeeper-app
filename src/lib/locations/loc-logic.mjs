// Pure logic for the editable locations list (no React, no Firestore).
// places shape (same as the app's built-in LOCATIONS):
//   { "<City>": { "<Ball park>": ["1", "2"] } }
// provinces shape: { "<City>": "BC" | "AB" }

export const PROVINCES = [
  { code: "BC", name: "British Columbia" },
  { code: "AB", name: "Alberta" },
];

export function normName(s) {
  return String(s == null ? "" : s).trim().replace(/\s+/g, " ");
}

function fieldKey(f) {
  const n = Number(f);
  return Number.isFinite(n) && /^\d+$/.test(f) ? [0, n, ""] : [1, 0, f.toLowerCase()];
}

export function sortFields(list) {
  return [...list].sort((a, b) => {
    const x = fieldKey(a), y = fieldKey(b);
    return x[0] - y[0] || x[1] - y[1] || (x[2] < y[2] ? -1 : x[2] > y[2] ? 1 : 0);
  });
}

// "1, 2 3,A" or ["1"," 2 "] -> ["1","2","3","A"] (trimmed, deduped, sorted)
export function parseFields(input) {
  const raw = Array.isArray(input) ? input : String(input == null ? "" : input).split(/[,\s/;]+/);
  const out = [];
  const seen = new Set();
  for (const r of raw) {
    const f = normName(r).replace(/^field\s*/i, "");
    if (!f) continue;
    const k = f.toLowerCase();
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(f);
  }
  return sortFields(out);
}

export function clonePlaces(places) {
  const out = {};
  for (const city of Object.keys(places || {})) {
    out[city] = {};
    for (const park of Object.keys(places[city] || {})) out[city][park] = [...(places[city][park] || [])];
  }
  return out;
}

const same = (a, b) => normName(a).toLowerCase() === normName(b).toLowerCase();

export function findCity(places, name) {
  return Object.keys(places || {}).find((c) => same(c, name)) || null;
}

export function findPark(places, city, name) {
  const c = findCity(places, city);
  if (!c) return null;
  return Object.keys(places[c] || {}).find((p) => same(p, name)) || null;
}

// Adds a city/park/fields, merging into existing entries matched case-insensitively.
// Returns { places, city, ballpark } with the names actually used.
export function addPlace(places, { city, ballpark, fields }) {
  const out = clonePlaces(places);
  const c = findCity(out, city) || normName(city);
  if (!c) throw new Error("City is required.");
  out[c] = out[c] || {};
  const b = findPark(out, c, ballpark) || normName(ballpark);
  if (!b) throw new Error("Ball park is required.");
  out[c][b] = parseFields([...(out[c][b] || []), ...parseFields(fields || [])]);
  return { places: out, city: c, ballpark: b };
}

export function setFields(places, city, ballpark, fields) {
  const out = clonePlaces(places);
  if (!out[city] || !out[city][ballpark]) throw new Error("No such ball park.");
  out[city][ballpark] = parseFields(fields);
  return out;
}

export function renameCity(places, provinces, from, to) {
  const name = normName(to);
  if (!name) throw new Error("City name is required.");
  const out = clonePlaces(places);
  const prov = { ...(provinces || {}) };
  if (!out[from]) throw new Error("No such city.");
  const target = findCity(out, name);
  if (target && target !== from) {
    // merge into the existing city
    for (const park of Object.keys(out[from])) {
      const r = addPlace(out, { city: target, ballpark: park, fields: out[from][park] });
      Object.assign(out, r.places);
    }
    delete out[from];
    delete prov[from];
    return { places: out, provinces: prov, city: target };
  }
  const parks = out[from];
  delete out[from];
  out[name] = parks;
  if (prov[from]) {
    prov[name] = prov[from];
    if (name !== from) delete prov[from];
  }
  return { places: sortCities(out), provinces: prov, city: name };
}

export function renamePark(places, city, from, to) {
  const name = normName(to);
  if (!name) throw new Error("Ball park name is required.");
  const out = clonePlaces(places);
  if (!out[city] || !out[city][from]) throw new Error("No such ball park.");
  const target = findPark(out, city, name);
  const fields = out[city][from];
  delete out[city][from];
  if (target && target !== from) {
    out[city][target] = parseFields([...out[city][target], ...fields]);
    return { places: out, ballpark: target };
  }
  out[city][name] = fields;
  out[city] = sortObj(out[city]);
  return { places: out, ballpark: name };
}

export function deletePark(places, city, park) {
  const out = clonePlaces(places);
  if (out[city]) delete out[city][park];
  return out;
}

export function deleteCity(places, provinces, city) {
  const out = clonePlaces(places);
  const prov = { ...(provinces || {}) };
  delete out[city];
  delete prov[city];
  return { places: out, provinces: prov };
}

function sortObj(o) {
  const out = {};
  for (const k of Object.keys(o).sort((a, b) => a.localeCompare(b))) out[k] = o[k];
  return out;
}

export function sortCities(places) {
  const out = {};
  for (const c of Object.keys(places).sort((a, b) => a.localeCompare(b))) out[c] = sortObj(places[c]);
  return out;
}

// Field choices for a league/team/tournament: its own chosen fields when it has any,
// otherwise every field the park has.
export function fieldsFor(places, city, ballpark, homeFields) {
  if (Array.isArray(homeFields) && homeFields.length) return parseFields(homeFields);
  return (places && places[city] && places[city][ballpark]) || [];
}

// Replace the contents of an existing object in place (the app's LOCATIONS constant
// is referenced directly by many screens, so it must stay the same object).
export function replaceInto(target, places) {
  for (const k of Object.keys(target)) delete target[k];
  const sorted = sortCities(clonePlaces(places));
  for (const k of Object.keys(sorted)) target[k] = sorted[k];
  return target;
}

// Make sure one city/park/fields exists in an object, in place.
export function ensureInto(target, city, ballpark, fields) {
  const c = normName(city), b = normName(ballpark);
  if (!c || !b) return target;
  const ck = findCity(target, c) || c;
  target[ck] = target[ck] || {};
  const bk = findPark(target, ck, b) || b;
  target[ck][bk] = parseFields([...(target[ck][bk] || []), ...parseFields(fields || [])]);
  return target;
}

// Every pending item across all locationRequests docs, newest first.
export function pendingItems(requestDocs) {
  const out = [];
  for (const d of requestDocs || []) {
    for (const it of (d && d.items) || []) {
      if (it && it.status === "pending") out.push({ ...it, uid: d.uid || d.id, email: d.email || "" });
    }
  }
  return out.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

// Mark one item resolved inside a request doc's items array (returns a new array).
export function resolveItem(items, id, status, resolvedAs) {
  return (items || []).map((it) =>
    it.id === id ? { ...it, status, resolvedAs: resolvedAs || null, resolvedAt: Date.now() } : it
  );
}

export function newItem({ city, province, ballpark, fields, source, refPath }, now = Date.now()) {
  return {
    id: `r${now}${Math.random().toString(36).slice(2, 7)}`,
    city: normName(city),
    province: province || "",
    ballpark: normName(ballpark),
    fields: parseFields(fields || []),
    source: source || "",
    refPath: refPath || "",
    status: "pending",
    createdAt: now,
  };
}

// ---------------------------------------------------------------- bundled additions (Dec 11)
// additions shape: { places: {City: {Park: [fields]}}, provinces: {City: "BC"|"AB"} }
// Parks from the additions that aren't on the list yet. A park already on the list is left
// alone (even if its field numbers differ), so edits made in admin are never undone.
export function missingAdditions(places, additions) {
  const out = [];
  const add = (additions && additions.places) || {};
  for (const city of Object.keys(add)) {
    for (const park of Object.keys(add[city] || {})) {
      if (findPark(places, city, park)) continue;
      out.push({
        city: normName(city),
        ballpark: normName(park),
        fields: parseFields(add[city][park]),
        newCity: !findCity(places, city),
        province: (additions.provinces && additions.provinces[city]) || null,
      });
    }
  }
  return out;
}

// Adds every missing park; gives a new city its province. Returns { places, provinces, added }.
export function mergeAdditions(places, provinces, additions) {
  const items = missingAdditions(places, additions);
  let p = places;
  const prov = { ...(provinces || {}) };
  for (const it of items) {
    const r = addPlace(p, { city: it.city, ballpark: it.ballpark, fields: it.fields });
    p = r.places;
    if (!prov[r.city] && it.province) prov[r.city] = it.province;
  }
  return { places: sortCities(clonePlaces(p)), provinces: prov, added: items };
}
