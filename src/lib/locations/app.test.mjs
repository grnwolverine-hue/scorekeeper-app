import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
const dom = new JSDOM("<!doctype html><div id=root></div>", { pretendToBeVisual: true });
globalThis.window = dom.window;
globalThis.document = dom.window.document;

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const React = (await import("react")).default;
const { createRoot } = await import("react-dom/client");
const { act } = await import("react");
const jsxRt = await import("react/jsx-runtime");
const LOC = await import("./loc-app.mjs");

// ---- fake Firestore
const store = new Map();
const fb = {
  doc: (db, ...p) => ({ path: p.join("/") }),
  getDoc: async (ref) => { const v = store.get(ref.path); return { exists: () => v !== undefined, data: () => (v === undefined ? undefined : structuredClone(v)) }; },
  setDoc: async (ref, v, opt) => { if (ref.path.startsWith("denied/")) throw new Error("permission-denied"); store.set(ref.path, opt && opt.merge ? { ...(store.get(ref.path) || {}), ...structuredClone(v) } : structuredClone(v)); },
};
let authCb;
const auth = { onAuthStateChanged: (cb) => { authCb = cb; } };
const target = { "Prince George": { Pineview: ["A", "B"] }, Builtin: { Old: ["1"] } };
const provinceOf = { "Prince George": "BC" };

store.set("config/locations", { places: { "Prince George": { Pineview: ["A", "B"], "College Heights": ["1", "2", "3", "4"] }, Quesnel: { "Ranger Park": ["1", "2", "3"] } }, provinces: { Quesnel: "BC" } });
store.set("locationRequests/u1", { uid: "u1", items: [{ id: "x", city: "Smithers", province: "BC", ballpark: "Heritage Park", fields: ["1"], status: "pending" }] });
store.set("users/u1", { activeTeamId: "t1" });
store.set("teams/t1", { homeCity: "Prince George", homeBallpark: "College Heights", homeFields: ["2"] });

LOC.init({ db: {}, auth, ...fb, target, provinceOf });
await act(async () => { authCb({ uid: "u1", email: "c@x.ca" }); await new Promise((r) => setTimeout(r, 20)); });

assert.equal(target.Builtin, undefined, "config replaces built-in list");
assert.deepEqual(target.Quesnel["Ranger Park"], ["1", "2", "3"]);
assert.deepEqual(target.Smithers["Heritage Park"], ["1"], "own pending request usable");
assert.equal(provinceOf.Quesnel, "BC");
assert.equal(provinceOf.Smithers, "BC");
assert.deepEqual(LOC.homeDefault(), { city: "Prince George", ballpark: "College Heights", fields: ["2"], teamId: "t1" });
assert.deepEqual(LOC.fieldsFor("Prince George", "College Heights", []), ["1", "2", "3", "4"]);
assert.deepEqual(LOC.fieldsFor("Prince George", "College Heights", ["3"]), ["3"]);

// requestPlace + linkRef
await assert.rejects(LOC.requestPlace({ city: "Nowhere", ballpark: "P", fields: "1" }), /province/);
const it = await LOC.requestPlace({ city: "quesnel", ballpark: "West Park", fields: "1,2", source: "league" });
assert.equal(it.city, "Quesnel");
assert.equal(it.province, "BC", "province taken from known city");
assert.deepEqual(target.Quesnel["West Park"], ["1", "2"]);
let req = store.get("locationRequests/u1");
assert.equal(req.items.length, 2);
assert.equal(req.items[1].refPath, "");
await LOC.linkRef("leagues/L9");
req = store.get("locationRequests/u1");
assert.equal(req.items[1].refPath, "leagues/L9");
assert.equal(req.items[0].refPath, undefined, "older item untouched");

// create fields
LOC.setCreateFields("2 1");
assert.deepEqual(LOC.takeCreateFields(), ["1", "2"]);
assert.deepEqual(LOC.takeCreateFields(), []);

// ---- UI
const C = { surfaceAlt: "#222", chalk: "#fff", chalkDim: "#999", gold: "#E3B93C", line: "#333", bg: "#000", foul: "#f00" };
const Card = ({ children }) => jsxRt.jsx("section", { children });
const Eyebrow = ({ children }) => jsxRt.jsx("h3", { children });
const deps = () => ({ useState: React.useState, useEffect: React.useEffect, jsx: jsxRt.jsx, jsxs: jsxRt.jsxs, Fragment: jsxRt.Fragment, C, ink: "#141210", Card, Eyebrow, CityProv: null });
const HomeCard = LOC.makeHomeCard(deps);
const ScoreExtras = LOC.makeScoreExtras(deps);
const CreateExtras = LOC.makeCreateExtras(deps);

const root = createRoot(document.getElementById("root"));
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];
const click = async (el) => act(async () => { el.dispatchEvent(new window.MouseEvent("click", { bubbles: true })); await new Promise((r) => setTimeout(r, 10)); });
const setVal = async (el, v) => act(async () => {
  const proto = el.tagName === "SELECT" ? window.HTMLSelectElement.prototype : window.HTMLInputElement.prototype;
  Object.getOwnPropertyDescriptor(proto, "value").set.call(el, v);
  el.dispatchEvent(new window.Event(el.tagName === "SELECT" ? "change" : "input", { bubbles: true }));
});

// HomeCard for the active team
await act(async () => { root.render(jsxRt.jsx(HomeCard, { kind: "team" })); await new Promise((r) => setTimeout(r, 30)); });
assert.ok($('[data-testid="loc-home-card-team"]'), "team card renders");
const chips = $$('[data-testid="loc-field-chips"] button[aria-pressed]');
assert.equal(chips.length, 4);
assert.deepEqual(chips.filter((b) => b.getAttribute("aria-pressed") === "true").map((b) => b.textContent), ["Field 2"]);
await click(chips[0]);
const saveBtn = $$("button").find((b) => /Save home field/.test(b.textContent));
await click(saveBtn);
assert.deepEqual(store.get("teams/t1").homeFields, ["1", "2"]);
assert.ok($$("button").some((b) => b.textContent.includes("Saved")));
assert.deepEqual(LOC.homeDefault().fields, ["1", "2"]);

// AddPlace inside HomeCard: new park, saved right away
await click($$("button").find((b) => /not listed/.test(b.textContent)));
const form = $('[data-testid="loc-add-place"]');
await setVal(form.querySelector('select[aria-label="Province"]'), "BC");
await setVal(form.querySelector('input[aria-label="City"]'), "Prince George");
await setVal(form.querySelector('input[aria-label="Ball park"]'), "Rotary Park");
await setVal(form.querySelector('input[aria-label="Field numbers"]'), "1 2");
await click([...form.querySelectorAll("button")].find((b) => b.textContent === "Add"));
await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
assert.equal(store.get("teams/t1").homeBallpark, "Rotary Park");
assert.deepEqual(store.get("teams/t1").homeFields, ["1", "2"]);
assert.equal(store.get("locationRequests/u1").items.at(-1).refPath, "teams/t1");

// tournament card with a path the user can't write
await act(async () => { root.render(jsxRt.jsx(HomeCard, { kind: "tournament", path: "denied/T1" })); await new Promise((r) => setTimeout(r, 30)); });
await setVal($('select'), "Quesnel");
await setVal($('select[aria-label="Ball park"]'), "Ranger Park");
await click($$("button").find((b) => /Save venue/.test(b.textContent)));
assert.ok(document.body.textContent.includes("Only the tournament organizer"));

// ScoreExtras
let picked = null;
await act(async () => { root.render(jsxRt.jsx(ScoreExtras, { onPick: (...a) => { picked = a; } })); });
await click($('[data-testid="loc-use-home"]'));
assert.deepEqual(picked, ["Prince George", "Rotary Park", ""]);

// CreateExtras
let city = "Prince George", park = "College Heights";
const Wrap = () => { const [c, setC] = React.useState(city); const [b, setB] = React.useState(park); return jsxRt.jsx(CreateExtras, { city: c, ballpark: b, setCity: setC, setBallpark: setB }); };
await act(async () => { root.render(jsxRt.jsx(Wrap, {})); });
await click($$('[data-testid="loc-field-chips"] button[aria-pressed]')[2]);
assert.deepEqual(LOC.takeCreateFields(), ["3"]);

await act(async () => root.unmount());
console.log("app module tests passed");

// Dec 2 bug: listener never fired but Firebase has a signed-in user → adding a park still works.
{
  const L2 = await import("./loc-app.mjs?nolistener=" + Date.now());
  const store = {};
  const fb = {
    db: {}, doc: (db, ...p) => p.join("/"),
    getDoc: async (k) => ({ exists: () => k in store, data: () => store[k] }),
    setDoc: async (k, v) => { store[k] = { ...(store[k] || {}), ...v }; },
  };
  const auth2 = { onAuthStateChanged() {}, currentUser: { uid: "u9", email: "c@x.ca" } };
  const target = { "Prince George": { "Nechako Park": ["1"] } };
  L2.init({ ...fb, auth: auth2, target, provinceOf: { "Prince George": "BC" } });
  const it = await L2.requestPlace({ city: "PG Test", province: "BC", ballpark: "Dream field", fields: "1,2", source: "game" });
  if (it.ballpark !== "Dream field" || !store["locationRequests/u9"]) throw new Error("currentUser fallback failed");
  console.log("currentUser fallback: ok");
}
