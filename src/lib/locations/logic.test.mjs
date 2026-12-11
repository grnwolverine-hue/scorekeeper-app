import assert from "node:assert/strict";
import * as L from "./loc-logic.mjs";
import fs from "node:fs";

let n = 0;
const t = (name, fn) => { fn(); n++; };

t("parseFields", () => {
  assert.deepEqual(L.parseFields("3, 1 2,1"), ["1", "2", "3"]);
  assert.deepEqual(L.parseFields(["B", " a ", "10", "2", "Field 4"]), ["2", "4", "10", "a", "B"]);
  assert.deepEqual(L.parseFields(""), []);
  assert.deepEqual(L.parseFields(null), []);
});

const base = { "Prince George": { Pineview: ["A", "B"], "College Heights": ["1", "2"] } };

t("addPlace merges case-insensitively", () => {
  const r = L.addPlace(base, { city: "prince  george", ballpark: "pineview", fields: "C, a" });
  assert.equal(r.city, "Prince George");
  assert.equal(r.ballpark, "Pineview");
  assert.deepEqual(r.places["Prince George"].Pineview, ["A", "B", "C"]);
  assert.deepEqual(base["Prince George"].Pineview, ["A", "B"], "input not mutated");
});

t("addPlace new city", () => {
  const r = L.addPlace(base, { city: " Quesnel ", ballpark: "Ranger Park", fields: "1,2" });
  assert.deepEqual(r.places.Quesnel, { "Ranger Park": ["1", "2"] });
  assert.throws(() => L.addPlace(base, { city: "", ballpark: "x" }));
  assert.throws(() => L.addPlace(base, { city: "x", ballpark: " " }));
});

t("renameCity plain and merge", () => {
  const p = { ...base, "Prince Geroge": { Pumphouse: ["1"], Pineview: ["C"] } };
  const prov = { "Prince George": "BC", "Prince Geroge": "BC" };
  const r = L.renameCity(p, prov, "Prince Geroge", "prince george");
  assert.equal(r.city, "Prince George");
  assert.equal(r.places["Prince Geroge"], undefined);
  assert.deepEqual(r.places["Prince George"].Pineview, ["A", "B", "C"]);
  assert.deepEqual(r.places["Prince George"].Pumphouse, ["1"]);
  assert.equal(r.provinces["Prince Geroge"], undefined);
  const r2 = L.renameCity(base, { "Prince George": "BC" }, "Prince George", "PG");
  assert.deepEqual(Object.keys(r2.places), ["PG"]);
  assert.equal(r2.provinces.PG, "BC");
});

t("renamePark plain and merge", () => {
  const r = L.renamePark(base, "Prince George", "Pineview", "Pineview Park");
  assert.deepEqual(r.places["Prince George"]["Pineview Park"], ["A", "B"]);
  const r2 = L.renamePark(base, "Prince George", "Pineview", "college heights");
  assert.equal(r2.ballpark, "College Heights");
  assert.deepEqual(r2.places["Prince George"]["College Heights"], ["1", "2", "A", "B"]);
  assert.equal(r2.places["Prince George"].Pineview, undefined);
});

t("delete/setFields", () => {
  assert.equal(L.deletePark(base, "Prince George", "Pineview")["Prince George"].Pineview, undefined);
  assert.deepEqual(L.deleteCity(base, { "Prince George": "BC" }, "Prince George"), { places: {}, provinces: {} });
  assert.deepEqual(L.setFields(base, "Prince George", "Pineview", "2 1")["Prince George"].Pineview, ["1", "2"]);
});

t("fieldsFor", () => {
  assert.deepEqual(L.fieldsFor(base, "Prince George", "College Heights", []), ["1", "2"]);
  assert.deepEqual(L.fieldsFor(base, "Prince George", "College Heights", ["2"]), ["2"]);
  assert.deepEqual(L.fieldsFor(base, "Nowhere", "x", null), []);
});

t("replaceInto keeps identity; ensureInto", () => {
  const target = { Old: { X: ["1"] } };
  const same = target;
  L.replaceInto(target, base);
  assert.equal(target, same);
  assert.equal(target.Old, undefined);
  assert.deepEqual(Object.keys(target["Prince George"]), ["College Heights", "Pineview"]);
  L.ensureInto(target, "prince george", "PINEVIEW", ["D"]);
  assert.deepEqual(target["Prince George"].Pineview, ["A", "B", "D"]);
  L.ensureInto(target, "Quesnel", "Ranger", "1");
  assert.deepEqual(target.Quesnel.Ranger, ["1"]);
});

t("pendingItems/resolveItem/newItem", () => {
  const a = L.newItem({ city: "A", ballpark: "P", fields: "1", source: "team" }, 100);
  const b = L.newItem({ city: "B", ballpark: "Q", fields: "2" }, 200);
  const docs = [{ id: "u1", email: "x@y", items: [a, { ...b, status: "approved" }] }, { uid: "u2", items: [b] }];
  const p = L.pendingItems(docs);
  assert.equal(p.length, 2);
  assert.equal(p[0].uid, "u2");
  assert.equal(p[1].email, "x@y");
  const items = L.resolveItem([a, b], a.id, "approved", { city: "A", ballpark: "P" });
  assert.equal(items[0].status, "approved");
  assert.equal(items[1].status, "pending");
});

t("seed list round-trips", () => {
  const seed = JSON.parse(fs.readFileSync(new URL("./seed-places.json", import.meta.url)));
  const target = {};
  L.replaceInto(target, seed);
  assert.equal(Object.keys(target).length, 38);
  assert.deepEqual(target["Prince George"].Pineview, ["A", "B"]);
});

t("missingAdditions / mergeAdditions", () => {
  const places = { "Prince George": { Pineview: ["A", "B"] }, Calgary: { "Optimist Athletic Park": ["1"] } };
  const adds = { places: { "prince george": { "Freeman Park": ["3", "1", "2"], pineview: ["C"] }, Calgary: { "optimist athletic park": ["1", "2"] }, "High River": { "Birchwood Park": ["1", "2"] } }, provinces: { "High River": "AB" } };
  const m = L.missingAdditions(places, adds);
  assert.deepEqual(m.map((x) => x.ballpark), ["Freeman Park", "Birchwood Park"]);
  assert.equal(m[1].newCity, true);
  const r = L.mergeAdditions(places, { "Prince George": "BC" }, adds);
  assert.deepEqual(r.places["Prince George"], { "Freeman Park": ["1", "2", "3"], Pineview: ["A", "B"] });
  assert.deepEqual(r.places.Calgary["Optimist Athletic Park"], ["1"], "existing park left alone");
  assert.equal(r.provinces["High River"], "AB");
  assert.equal(r.added.length, 2);
  assert.deepEqual(L.missingAdditions(r.places, adds), [], "nothing left after merge");
  assert.deepEqual(places["Prince George"], { Pineview: ["A", "B"] }, "input not mutated");
});

t("bundled Dec 11 additions: adult only, no clash with the built-in list", () => {
  const seed = JSON.parse(fs.readFileSync(new URL("./seed-places.json", import.meta.url)));
  const adds = JSON.parse(fs.readFileSync(new URL("./additions-dec11.json", import.meta.url)));
  assert.equal(L.missingAdditions(seed, adds).length, 16);
  for (const c of Object.keys(adds.places)) assert.ok(L.findCity(seed, c) || adds.provinces[c], `${c} needs a province`);
  for (const youth of ["Joe Martin Field", "City Baseball Field", "Minor Boys Field", "Ron Wylie Field", "Rotary Field"]) assert.equal(L.findPark(adds.places, "Prince George", youth), null);
});

console.log(`logic tests passed: ${n}`);
