// DiamondHQ editable locations — runtime module patched into the Scorekeeper bundle.
// Exposed as the global __DA_LOC. All Firestore functions are injected by init(),
// all React pieces by each make*() factory, so this file has no imports beyond logic.
import * as L from "./loc-logic.mjs";

export const logic = L;

const S = {
  fb: null, // { db, auth, doc, getDoc, setDoc }
  target: null, // the app's LOCATIONS object (mutated in place)
  provinceOf: null, // the app's city -> province map (mutated in place)
  user: null,
  home: null, // { city, ballpark, fields, teamId }
  createFields: [],
  unlinked: [], // request item ids added before their league existed
  version: 0,
  listeners: new Set(),
  loaded: false,
};

function bump() {
  S.version++;
  S.listeners.forEach((f) => {
    try { f(S.version); } catch (e) { /* ignore */ }
  });
}

export function subscribe(fn) {
  S.listeners.add(fn);
  return () => S.listeners.delete(fn);
}

export const state = S;

function d(...path) {
  return S.fb.doc(S.fb.db, ...path);
}

async function readDoc(...path) {
  const snap = await S.fb.getDoc(d(...path));
  return snap.exists() ? snap.data() : null;
}

export async function refresh() {
  const u = me();
  if (!S.fb || !u) return;
  try {
    const cfg = await readDoc("config", "locations");
    if (cfg && cfg.places && Object.keys(cfg.places).length) {
      L.replaceInto(S.target, cfg.places);
      if (S.provinceOf && cfg.provinces) Object.assign(S.provinceOf, cfg.provinces);
    }
  } catch (e) {
    console.error("Locations list load failed (using built-in list):", e);
  }
  try {
    const req = await readDoc("locationRequests", u.uid);
    for (const it of (req && req.items) || []) {
      if (it.status === "pending") addLocal(it.city, it.ballpark, it.fields, it.province);
    }
  } catch (e) {
    console.error("Own location requests load failed:", e);
  }
  await loadHome();
  S.loaded = true;
  bump();
}

async function activeTeamId() {
  const u = me();
  if (!u) return null;
  const ud = await readDoc("users", u.uid);
  return (ud && (ud.activeTeamId || (ud.teamIds && ud.teamIds[0]) || ud.teamId)) || null;
}

export async function loadHome() {
  try {
    const teamId = await activeTeamId();
    if (!teamId) { S.home = null; return null; }
    const t = await readDoc("teams", teamId);
    if (t && t.homeCity && t.homeBallpark) {
      addLocal(t.homeCity, t.homeBallpark, t.homeFields || []);
      S.home = { city: t.homeCity, ballpark: t.homeBallpark, fields: t.homeFields || [], teamId };
    } else {
      S.home = { city: "", ballpark: "", fields: [], teamId };
    }
    return S.home;
  } catch (e) {
    console.error("Team home field load failed:", e);
    return null;
  }
}

export function init({ db, auth, doc, getDoc, setDoc, target, provinceOf }) {
  S.fb = { db, auth, doc, getDoc, setDoc };
  S.target = target;
  S.provinceOf = provinceOf || null;
  try {
    auth.onAuthStateChanged((user) => {
      S.user = user || null;
      if (user) refresh();
    });
    // Belt and braces (Dec 2 staging bug: "Sign in first." while signed in): also pick up the
    // signed-in user once Firebase has restored it, in case the listener above never fires.
    if (typeof auth.authStateReady === "function") {
      auth.authStateReady().then(() => {
        if (auth.currentUser && !S.user) { S.user = auth.currentUser; refresh(); }
      }).catch(() => {});
    }
  } catch (e) {
    console.error("Locations init failed:", e);
  }
}

// The signed-in user: from the listener, or straight from Firebase Auth.
function me() {
  if (!S.user && S.fb && S.fb.auth && S.fb.auth.currentUser) S.user = S.fb.auth.currentUser;
  return S.user || null;
}

export function addLocal(city, ballpark, fields, province) {
  if (!S.target) return;
  L.ensureInto(S.target, city, ballpark, fields);
  const c = L.findCity(S.target, city);
  if (S.provinceOf && c && province && !S.provinceOf[c]) S.provinceOf[c] = province;
}

// Field choices for a scheduled game: the league's chosen fields, else the park's.
export function fieldsFor(city, ballpark, homeFields) {
  return L.fieldsFor(S.target || {}, city, ballpark, homeFields);
}

export function homeDefault() {
  return S.home || {};
}

export function cities() {
  return Object.keys(S.target || {});
}

export function parks(city) {
  return Object.keys((S.target && S.target[city]) || {});
}

// Files a new city/park/field for the owner to approve, and makes it usable right away.
export async function requestPlace({ city, province, ballpark, fields, source, refPath }) {
  const u = me();
  if (!u) throw new Error("Sign in first.");
  const item = L.newItem({ city, province, ballpark, fields, source, refPath });
  if (!item.city || !item.ballpark) throw new Error("Enter the city and the ball park.");
  const known = L.findCity(S.target || {}, item.city);
  if (known && S.provinceOf && S.provinceOf[known]) item.province = S.provinceOf[known];
  if (!item.province) throw new Error("Pick the province.");
  if (!item.fields.length) throw new Error("Enter at least one field number.");
  addLocal(item.city, item.ballpark, item.fields, item.province);
  const ref = d("locationRequests", u.uid);
  const prev = (await S.fb.getDoc(ref)).data?.() || null;
  const items = [...((prev && prev.items) || []), item].slice(-50);
  await S.fb.setDoc(ref, { uid: u.uid, email: u.email || "", items, updatedAt: Date.now() }, { merge: true });
  if (!refPath) S.unlinked.push(item.id);
  bump();
  return { ...item, city: L.findCity(S.target, item.city) || item.city };
}

// After a league is created, attach its path to requests made on the create screen.
export async function linkRef(refPath) {
  const u = me();
  if (!u || !S.unlinked.length) return;
  const ids = new Set(S.unlinked);
  S.unlinked = [];
  try {
    const ref = d("locationRequests", u.uid);
    const prev = (await S.fb.getDoc(ref)).data?.() || null;
    if (!prev) return;
    const items = (prev.items || []).map((it) => (ids.has(it.id) && !it.refPath ? { ...it, refPath } : it));
    await S.fb.setDoc(ref, { items, updatedAt: Date.now() }, { merge: true });
  } catch (e) {
    console.error("Linking location request failed:", e);
  }
}

export function setCreateFields(f) {
  S.createFields = L.parseFields(f || []);
}

export function takeCreateFields() {
  const f = S.createFields;
  S.createFields = [];
  return f;
}

// ---------------------------------------------------------------- UI factories

function lazy(getDeps) {
  let deps;
  return () => (deps = deps || getDeps());
}

function useVersion(R) {
  const [, setV] = R.useState(S.version);
  R.useEffect(() => subscribe(setV), []);
}

const BTN_LINK = "text-sm underline text-left py-2";
const INPUT = "w-full rounded-xl px-3.5 py-3 text-base outline-none placeholder:opacity-50";

// "Park not listed? Add it" — inline form.
export function makeAddPlace(getDeps) {
  const deps = lazy(getDeps);
  return function AddPlace({ source, refPath, onAdded, label, defaultCity }) {
    const R = deps();
    const { jsx, jsxs, C } = R;
    const [open, setOpen] = R.useState(false);
    const [prov, setProv] = R.useState("");
    const [city, setCity] = R.useState(defaultCity || "");
    const [park, setPark] = R.useState("");
    const [fields, setFields] = R.useState("");
    const [busy, setBusy] = R.useState(false);
    const [err, setErr] = R.useState(null);
    const inputStyle = { background: C.surfaceAlt, color: C.chalk, fontFamily: "Inter", border: `1px solid ${C.line}` };
    if (!open) {
      return jsx("button", {
        type: "button",
        onClick: () => { setOpen(true); setCity(defaultCity || ""); },
        style: { color: C.gold, fontFamily: "Inter" },
        className: BTN_LINK,
        children: label || "City or ball park not listed? Add it",
      });
    }
    async function add() {
      setBusy(true);
      setErr(null);
      try {
        const it = await requestPlace({ city, province: prov, ballpark: park, fields, source, refPath: typeof refPath === "function" ? refPath() : refPath });
        setOpen(false);
        setPark("");
        setFields("");
        onAdded && onAdded({ city: it.city, ballpark: L.findPark(S.target, it.city, it.ballpark) || it.ballpark, fields: it.fields, province: it.province });
      } catch (e) {
        setErr(e.message || "Couldn't add that — try again.");
      } finally {
        setBusy(false);
      }
    }
    return jsxs("div", {
      "data-testid": "loc-add-place",
      style: { background: C.bg, border: `1px solid ${C.line}` },
      className: "rounded-xl p-3 flex flex-col gap-2",
      children: [
        jsx("div", { style: { color: C.chalkDim, fontFamily: "Inter" }, className: "text-xs", children: "You can use it right away. It's added to everyone's list once DiamondHQ checks it." }),
        jsxs("select", {
          value: prov, onChange: (e) => setProv(e.target.value), style: inputStyle, className: INPUT, "aria-label": "Province",
          children: [jsx("option", { value: "", children: "Province" }), ...L.PROVINCES.map((p) => jsx("option", { value: p.code, children: p.name }, p.code))],
        }),
        jsx("input", { value: city, onChange: (e) => setCity(e.target.value), placeholder: "City or town", list: "da-loc-cities", style: inputStyle, className: INPUT, "aria-label": "City" }),
        jsx("datalist", { id: "da-loc-cities", children: cities().map((c) => jsx("option", { value: c }, c)) }),
        jsx("input", { value: park, onChange: (e) => setPark(e.target.value), placeholder: "Ball park, e.g. Ranger Park", style: inputStyle, className: INPUT, "aria-label": "Ball park" }),
        jsx("input", { value: fields, onChange: (e) => setFields(e.target.value), placeholder: "Field numbers, e.g. 1, 2, 3", style: inputStyle, className: INPUT, "aria-label": "Field numbers" }),
        err && jsx("div", { style: { color: C.foul, fontFamily: "Inter" }, className: "text-xs", children: err }),
        jsxs("div", {
          className: "flex gap-2",
          children: [
            jsx("button", { type: "button", onClick: add, disabled: busy, style: { background: C.gold, color: R.ink, fontFamily: "Inter" }, className: "flex-1 rounded-xl py-3 text-sm font-semibold disabled:opacity-50", children: busy ? "Adding…" : "Add" }),
            jsx("button", { type: "button", onClick: () => setOpen(false), style: { color: C.chalkDim, fontFamily: "Inter" }, className: "text-sm px-3", children: "Cancel" }),
          ],
        }),
      ],
    });
  };
}

// Toggle chips for "fields you play on", with a box to add a field number that's missing.
export function makeFieldChips(getDeps) {
  const deps = lazy(getDeps);
  return function FieldChips({ city, ballpark, value, onChange, source, refPath }) {
    const R = deps();
    const { jsx, jsxs, C } = R;
    useVersion(R);
    const [extra, setExtra] = R.useState("");
    const [err, setErr] = R.useState(null);
    if (!city || !ballpark) return null;
    const all = (S.target && S.target[city] && S.target[city][ballpark]) || [];
    const sel = new Set((value || []).map(String));
    const toggle = (f) => {
      const next = sel.has(f) ? [...sel].filter((x) => x !== f) : [...sel, f];
      onChange(L.parseFields(next));
    };
    async function addField() {
      const f = L.parseFields(extra);
      if (!f.length) return;
      setErr(null);
      try {
        await requestPlace({ city, ballpark, fields: f, source, refPath: typeof refPath === "function" ? refPath() : refPath });
        setExtra("");
        onChange(L.parseFields([...sel, ...f]));
      } catch (e) {
        setErr(e.message || "Couldn't add that field.");
      }
    }
    return jsxs("div", {
      "data-testid": "loc-field-chips",
      className: "flex flex-col gap-2",
      children: [
        jsx("div", { style: { color: C.chalkDim, fontFamily: "Inter" }, className: "text-xs", children: "Fields you play on (leave all off to allow every field)" }),
        jsx("div", {
          className: "flex flex-wrap gap-2",
          children: all.map((f) =>
            jsx("button", {
              type: "button",
              onClick: () => toggle(f),
              "aria-pressed": sel.has(f),
              style: sel.has(f)
                ? { background: C.gold, color: R.ink, fontFamily: "Inter", minWidth: 52, minHeight: 48 }
                : { background: C.surfaceAlt, color: C.chalk, fontFamily: "Inter", border: `1px solid ${C.line}`, minWidth: 52, minHeight: 48 },
              className: "rounded-xl px-3 text-base font-semibold",
              children: `Field ${f}`,
            }, f)
          ),
        }),
        jsxs("div", {
          className: "flex gap-2",
          children: [
            jsx("input", { value: extra, onChange: (e) => setExtra(e.target.value), placeholder: "Missing a field? e.g. 5", style: { background: C.surfaceAlt, color: C.chalk, fontFamily: "Inter", border: `1px solid ${C.line}` }, className: "flex-1 min-w-0 rounded-xl px-3.5 py-3 text-base outline-none placeholder:opacity-50" }),
            jsx("button", { type: "button", onClick: addField, disabled: !extra.trim(), style: { background: C.surfaceAlt, color: C.gold, fontFamily: "Inter", border: `1px solid ${C.line}` }, className: "rounded-xl px-4 text-sm font-semibold disabled:opacity-50", children: "Add" }),
          ],
        }),
        err && jsx("div", { style: { color: C.foul, fontFamily: "Inter" }, className: "text-xs", children: err }),
      ],
    });
  };
}

// League create screen: fields + "not listed" form under the existing city/park pickers.
export function makeCreateExtras(getDeps) {
  const deps = lazy(getDeps);
  const FieldChips = makeFieldChips(getDeps);
  const AddPlace = makeAddPlace(getDeps);
  return function CreateExtras({ city, ballpark, setCity, setBallpark }) {
    const R = deps();
    const { jsx, jsxs } = R;
    const key = `${city}|${ballpark}`;
    const [st, setSt] = R.useState({ key: "", fields: [] });
    const value = st.key === key ? st.fields : [];
    R.useEffect(() => { setCreateFields(value); }, [key, value.join(",")]);
    return jsxs("div", {
      className: "flex flex-col gap-2",
      children: [
        jsx(FieldChips, { city, ballpark, value, onChange: (f) => setSt({ key, fields: f }), source: "league" }),
        jsx(AddPlace, {
          source: "league",
          onAdded: (p) => { setSt({ key: `${p.city}|${p.ballpark}`, fields: p.fields }); setCity(p.city); setTimeout(() => setBallpark(p.ballpark), 0); },
        }),
      ],
    });
  };
}

// League dashboard "Home field" card: fields + "not listed" under the existing pickers.
export function makeLeagueExtras(getDeps) {
  const deps = lazy(getDeps);
  const FieldChips = makeFieldChips(getDeps);
  const AddPlace = makeAddPlace(getDeps);
  return function LeagueExtras({ leagueId, league, onPlace, onFields }) {
    const R = deps();
    const { jsx, jsxs, C } = R;
    const [err, setErr] = R.useState(null);
    const city = (league && league.homeCity) || "";
    const ballpark = (league && league.homeBallpark) || "";
    const avail = (S.target && S.target[city] && S.target[city][ballpark]) || [];
    const value = ((league && league.homeFields) || []).filter((f) => avail.includes(f));
    async function save(f) {
      setErr(null);
      try {
        await S.fb.setDoc(d("leagues", leagueId), { homeFields: f }, { merge: true });
        onFields && onFields(f);
      } catch (e) {
        setErr("Couldn't save the fields — try again.");
      }
    }
    return jsxs("div", {
      className: "flex flex-col gap-2 mt-1",
      children: [
        jsx(FieldChips, { city, ballpark, value, onChange: save, source: "league", refPath: `leagues/${leagueId}` }),
        jsx(AddPlace, {
          source: "league",
          refPath: `leagues/${leagueId}`,
          defaultCity: city,
          onAdded: async (p) => {
            try { await onPlace(p.city, p.ballpark); await save(p.fields); } catch (e) { setErr("Couldn't save — try again."); }
          },
        }),
        err && jsx("div", { style: { color: C.foul, fontFamily: "Inter" }, className: "text-xs", children: err }),
      ],
    });
  };
}

// Self-contained "Home field" card for a team (active team) or a tournament (path given).
export function makeHomeCard(getDeps) {
  const deps = lazy(getDeps);
  const FieldChips = makeFieldChips(getDeps);
  const AddPlace = makeAddPlace(getDeps);
  return function HomeCard({ kind, path, foldId }) {
    const R = deps();
    const { jsx, jsxs, C, Card, Eyebrow, CityProv } = R;
    useVersion(R);
    const [docPath, setDocPath] = R.useState(path || null);
    const [loading, setLoading] = R.useState(true);
    const [city, setCity] = R.useState("");
    const [park, setPark] = R.useState("");
    const [fields, setFields] = R.useState([]);
    const [status, setStatus] = R.useState(null); // null | "saving" | "saved" | error text
    R.useEffect(() => {
      let off = false;
      (async () => {
        try {
          let p = path;
          if (!p && kind === "team") {
            const id = await activeTeamId();
            p = id ? `teams/${id}` : null;
          }
          if (off) return;
          setDocPath(p);
          if (p) {
            const data = await readDoc(...p.split("/"));
            if (off) return;
            if (data && data.homeCity) {
              addLocal(data.homeCity, data.homeBallpark, data.homeFields || []);
              setCity(data.homeCity);
              setPark(data.homeBallpark || "");
              setFields(data.homeFields || []);
            }
          }
        } catch (e) {
          console.error("Home field load failed:", e);
        } finally {
          if (!off) setLoading(false);
        }
      })();
      return () => { off = true; };
    }, [kind, path]);
    const title = kind === "tournament" ? "Venue" : "Home field";
    const help = kind === "tournament"
      ? "Where the tournament is played. Coaches see these fields when they score a game."
      : "Where your team usually plays. One tap on the scorecard fills it in.";
    if (loading) return null;
    if (!docPath) {
      return jsxs(Card, { children: [jsx(Eyebrow, { children: title }), jsx("div", { style: { color: C.chalkDim, fontFamily: "Inter" }, className: "text-sm mt-1", children: "Save your team first, then set its home field here." })] });
    }
    const sel = { background: C.surfaceAlt, color: C.chalk, fontFamily: "Inter", border: `1px solid ${C.line}` };
    async function save(next) {
      const v = { homeCity: next.city, homeBallpark: next.park, homeFields: L.parseFields(next.fields || []) };
      setStatus("saving");
      try {
        await S.fb.setDoc(d(...docPath.split("/")), v, { merge: true });
        if (kind === "team") S.home = { city: v.homeCity, ballpark: v.homeBallpark, fields: v.homeFields, teamId: docPath.split("/")[1] };
        setStatus("saved");
        bump();
      } catch (e) {
        console.error("Home field save failed:", e);
        setStatus(kind === "tournament" ? "Only the tournament organizer can change the venue." : "Only a coach on this team can change the home field.");
      }
    }
    const parkList = parks(city);
    // foldId (Dec 30): the card folds to one row saying what's set (tournament Setup tab). Needs FoldCard in the deps.
    const Fold = foldId && R.FoldCard ? R.FoldCard : null;
    return jsxs(Fold || Card, {
      ...(Fold ? { id: foldId, title, summary: city ? [city, park].filter(Boolean).join(" \u00B7 ") : "Not set" } : {}),
      children: [
        Fold ? null : jsx(Eyebrow, { children: title }),
        jsx("div", { style: { color: C.chalkDim, fontFamily: "Inter" }, className: "text-xs mt-1 mb-2", children: help }),
        jsxs("div", {
          "data-testid": `loc-home-card-${kind}`,
          className: "flex flex-col gap-2",
          children: [
            CityProv
              ? jsx(CityProv, { value: city, onChange: (e) => { setCity(e.target.value); setPark(""); setFields([]); setStatus(null); }, cities: cities(), dimColor: C.chalkDim, style: sel, className: "w-full rounded-xl px-3.5 py-3 text-base outline-none" })
              : jsxs("select", { value: city, onChange: (e) => { setCity(e.target.value); setPark(""); setFields([]); }, style: sel, className: "w-full rounded-xl px-3.5 py-3 text-base outline-none", children: [jsx("option", { value: "", children: "City" }), ...cities().map((c) => jsx("option", { value: c, children: c }, c))] }),
            jsxs("select", {
              value: park,
              disabled: !city,
              onChange: (e) => { setPark(e.target.value); setFields([]); setStatus(null); },
              style: { ...sel, opacity: city ? 1 : 0.5 },
              className: "w-full rounded-xl px-3.5 py-3 text-base outline-none",
              "aria-label": "Ball park",
              children: [jsx("option", { value: "", children: "Ball park" }), ...parkList.map((p) => jsx("option", { value: p, children: p }, p))],
            }),
            jsx(FieldChips, { city, ballpark: park, value: fields, onChange: (f) => { setFields(f); setStatus(null); }, source: kind, refPath: docPath }),
            jsx(AddPlace, {
              source: kind,
              refPath: docPath,
              defaultCity: city,
              onAdded: (p) => { setCity(p.city); setPark(p.ballpark); setFields(p.fields); save({ city: p.city, park: p.ballpark, fields: p.fields }); },
            }),
            jsx("button", {
              type: "button",
              disabled: !city || !park || status === "saving",
              onClick: () => save({ city, park, fields }),
              style: { background: C.gold, color: R.ink, fontFamily: "Inter" },
              className: "w-full rounded-xl py-3.5 text-base font-semibold disabled:opacity-50",
              children: status === "saving" ? "Saving…" : status === "saved" ? "Saved ✓" : `Save ${title.toLowerCase()}`,
            }),
            status && status !== "saving" && status !== "saved" && jsx("div", { style: { color: C.foul, fontFamily: "Inter" }, className: "text-xs", children: status }),
          ],
        }),
      ],
    });
  };
}

// Scorecard: one-tap "use home field" plus "not listed" form.
export function makeScoreExtras(getDeps) {
  const deps = lazy(getDeps);
  const AddPlace = makeAddPlace(getDeps);
  return function ScoreExtras({ onPick }) {
    const R = deps();
    const { jsx, jsxs, C } = R;
    useVersion(R);
    const h = S.home;
    const hasHome = h && h.city && h.ballpark;
    const one = hasHome && h.fields && h.fields.length === 1 ? h.fields[0] : "";
    return jsxs("div", {
      className: "flex flex-col gap-1",
      children: [
        hasHome && jsx("button", {
          type: "button",
          "data-testid": "loc-use-home",
          onClick: () => onPick(h.city, h.ballpark, one),
          style: { background: C.surfaceAlt, color: C.gold, fontFamily: "Inter", border: `1px solid ${C.line}`, minHeight: 52 },
          className: "w-full rounded-xl px-4 text-base font-semibold text-left",
          children: `Use home field: ${h.ballpark}${one ? ` · Field ${one}` : ""}`,
        }),
        jsx(AddPlace, { source: "game", onAdded: (p) => onPick(p.city, p.ballpark, p.fields.length === 1 ? p.fields[0] : "") }),
      ],
    });
  };
}
