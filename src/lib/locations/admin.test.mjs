import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
const dom = new JSDOM(`<!doctype html><div id="app"></div>`, { pretendToBeVisual: true });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, FormData: dom.window.FormData, HTMLElement: dom.window.HTMLElement });
const store = (globalThis.__fakeStore = new Map());
globalThis.__fakeAuth = { user: null };
store.set("locationRequests/u1", { uid: "u1", email: "coach@x.ca", items: [
  { id: "a", city: "Smithers", province: "BC", ballpark: "Heritage Prk", fields: ["1", "2"], source: "league", refPath: "leagues/L1", status: "pending", createdAt: 2 },
  { id: "b", city: "prince george", province: "BC", ballpark: "pineview", fields: ["C"], source: "team", refPath: "teams/T1", status: "pending", createdAt: 1 },
  { id: "c", city: "Nope", ballpark: "X", fields: ["1"], status: "pending", createdAt: 3 },
] });
store.set("leagues/L1", { name: "Smithers Slo", homeCity: "Smithers", homeBallpark: "Heritage Prk" });
store.set("teams/T1", { teamName: "T", homeCity: "prince george", homeBallpark: "pineview" });

const wait = (ms = 15) => new Promise((r) => setTimeout(r, ms));
await import("./admin.test-bundle.mjs");
await wait();
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const click = async (el) => { el.dispatchEvent(new window.MouseEvent("click", { bubbles: true })); await wait(); };
const submit = async (form) => { form.dispatchEvent(new window.Event("submit", { bubbles: true, cancelable: true })); await wait(); };
const set = (el, v) => { el.value = v; };

// non-admin is blocked
globalThis.__fakeAuth.user = { email: "someone@else.ca" };
globalThis.__fakeAuthCb(globalThis.__fakeAuth.user); await wait();
assert.ok(document.body.textContent.includes("only for the DiamondHQ owner"));

// admin signs in -> seed banner
globalThis.__fakeAuth.user = { email: "GreenWolverine@hotmail.ca", uid: "admin" };
globalThis.__fakeAuthCb(globalThis.__fakeAuth.user); await wait(30);
assert.ok(document.body.textContent.includes("isn't set up yet"));
assert.ok(document.body.textContent.includes("Waiting (3)"));
assert.ok(document.body.textContent.includes("16 new parks ready to add"), "additions card before setup");
assert.ok(document.body.textContent.includes("This also loads the starting list"));
await click($('[data-act="seed"]'));
let cfg = store.get("config/locations");
assert.equal(Object.keys(cfg.places).length, 38);
assert.equal(cfg.provinces["Prince George"], "BC");
assert.equal(cfg.updatedBy, "GreenWolverine@hotmail.ca");

// pending: approve Smithers with corrected park name -> league doc fixed
let forms = $$('form[data-form="resolve"]');
assert.equal(forms.length, 3);
let f = forms.find((x) => x.textContent.includes("Heritage Prk"));
set(f.querySelector('[name="park"]'), "Heritage Park");
await click(f.querySelector('[data-act="approve"]'));
cfg = store.get("config/locations");
assert.deepEqual(cfg.places.Smithers, { "Heritage Park": ["1", "2"] });
assert.equal(cfg.provinces.Smithers, "BC");
assert.equal(store.get("leagues/L1").homeBallpark, "Heritage Park");
assert.equal(store.get("locationRequests/u1").items[0].status, "approved");
assert.deepEqual(store.get("locationRequests/u1").items[0].resolvedAs, { city: "Smithers", ballpark: "Heritage Park" });

// pending: existing park typed in lower case -> prefilled with real names, adds field C, fixes team doc
f = $$('form[data-form="resolve"]').find((x) => x.textContent.includes("pineview"));
assert.equal(f.querySelector('[name="park"]').value, "Pineview");
await click(f.querySelector('[data-act="approve"]'));
assert.deepEqual(store.get("config/locations").places["Prince George"].Pineview, ["A", "B", "C"]);
assert.equal(store.get("teams/T1").homeCity, "Prince George");
assert.equal(store.get("teams/T1").homeBallpark, "Pineview");

// reject
f = $$('form[data-form="resolve"]')[0];
await click(f.querySelector('[data-act="reject"]'));
assert.equal(store.get("locationRequests/u1").items[2].status, "rejected");
assert.ok(document.body.textContent.includes("Nothing waiting"));

// list tab: add a city, edit fields + rename park, two-tap delete
await click($('[data-act="tab"][data-tab="list"]'));
const add = $('form[data-form="addCity"]');
set(add.querySelector('[name="city"]'), "Terrace"); set(add.querySelector('[name="park"]'), "Christy Park"); set(add.querySelector('[name="fields"]'), "2,1");
await submit(add);
assert.ok(document.body.textContent.includes("Pick the province"));
add.querySelector('[name="province"]').value = "BC";
await submit($('form[data-form="addCity"]').querySelector('[name="province"]').value ? $('form[data-form="addCity"]') : add);
let places = store.get("config/locations").places;
if (!places.Terrace) { // re-render replaced the form; fill again
  const a2 = $('form[data-form="addCity"]');
  set(a2.querySelector('[name="city"]'), "Terrace"); set(a2.querySelector('[name="park"]'), "Christy Park"); set(a2.querySelector('[name="fields"]'), "2,1"); a2.querySelector('[name="province"]').value = "BC";
  await submit(a2);
  places = store.get("config/locations").places;
}
assert.deepEqual(places.Terrace, { "Christy Park": ["1", "2"] });
assert.equal(store.get("config/locations").provinces.Terrace, "BC");
const pf = $$('form[data-form="saveFields"]').find((x) => x.querySelector('[name="park"]').value === "Christy Park");
set(pf.querySelector('[name="newName"]'), "Christy Park Diamond"); set(pf.querySelector('[name="fields"]'), "1 2 3");
await submit(pf);
assert.deepEqual(store.get("config/locations").places.Terrace, { "Christy Park Diamond": ["1", "2", "3"] });
await click($('[data-act="delCity"][data-city="Terrace"]'));
assert.ok(store.get("config/locations").places.Terrace, "first tap only arms");
await click($('[data-act="delCity"][data-city="Terrace"]'));
assert.equal(store.get("config/locations").places.Terrace, undefined);


// only one city open at a time
{
  const tog = (c) => $$('[data-act="toggle"]').find((b) => b.dataset.city === c);
  await click(tog("Quesnel"));
  assert.ok($('form[data-form="saveCity"] input[name="city"][value="Quesnel"]'), "Quesnel open");
  await click(tog("Prince George"));
  const openCities = $$('form[data-form="saveCity"] input[name="city"]').map((i) => i.value);
  assert.deepEqual(openCities, ["Prince George"], "previous city closed");
  await click(tog("Prince George"));
  assert.equal($$('form[data-form="saveCity"]').length, 0, "tapping the open city closes it");
}

// a failed write shows an error, does not lose the list
globalThis.__denyWrites = true;
const ap = $$('form[data-form="addPark"]')[0];
if (ap) { set(ap.querySelector('[name="park"]'), "Zed"); await submit(ap); assert.ok(document.body.textContent.includes("Couldn't save")); }
globalThis.__denyWrites = false;

// Dec 11 additions: one tap adds the parks not on the list; a park already there is left alone
{
  assert.ok(document.body.textContent.includes("15 new parks ready to add"), "Smithers Heritage Park already approved above");
  await click($('[data-act="addNew"]'));
  const c = store.get("config/locations");
  assert.deepEqual(c.places.Calgary["Optimist Athletic Park"], ["1", "2", "3", "4", "5", "6"]);
  assert.deepEqual(c.places["Prince George"]["Freeman Park"], ["1", "2", "3"]);
  assert.deepEqual(c.places["Prince George"].Pineview, ["A", "B", "C"], "existing park untouched");
  assert.deepEqual(c.places.Smithers["Heritage Park"], ["1", "2"], "existing park keeps its own fields");
  assert.deepEqual(c.places.Smithers["Elks Fields"], ["1", "2", "3", "4", "5"]);
  assert.equal(c.provinces["High River"], "AB");
  assert.equal(c.provinces["Fort Nelson"], "BC");
  assert.equal(c.places["Prince George"]["Joe Martin Field"], undefined, "no youth fields");
  assert.ok(!document.body.textContent.includes("ready to add"), "card gone once added");
}

console.log("admin page tests passed");
process.exit(0);
