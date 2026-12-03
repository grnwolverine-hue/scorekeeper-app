import assert from "node:assert/strict";
import fs from "node:fs";
import { JSDOM } from "jsdom";
import { PROVINCE_OF, PROVINCES, provinceOf, citiesIn, makeCityProvinceSelect } from "./province-picker.mjs";

let passed = 0; const t = async (n, f) => { await f(); passed++; console.log("ok -", n); };
const errs = []; console.error = (...a) => errs.push(a.join(" "));
const dom = new JSDOM("<!doctype html><div id=root></div>", { pretendToBeVisual: true });
globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = (await import("react")).default; const { createRoot } = await import("react-dom/client"); const { act } = React;
const { jsx, jsxs } = await import("react/jsx-runtime");
const CP = makeCityProvinceSelect(() => ({ useState: React.useState, jsx, jsxs, Fragment: React.Fragment }));
const CITIES = Object.keys(PROVINCE_OF);

await t("every city in the real app's park list has a province (none can vanish from the picker)", () => {
  const s = fs.readFileSync(process.argv[2] || "sk.patched9.html", "utf8");
  const i = s.indexOf("_o={Abbotsford"), j = s.indexOf(',Xte=["P"'); assert.ok(i > 0 && j > i);
  const txt = s.slice(i + 3, j); let depth = 0, prev = null; const names = [];
  for (const m of txt.matchAll(/"[^"]*"|[{}\[\]:,]|[A-Za-z.\-]+/g)) { const k = m[0]; if (k === "{") depth++; else if (k === "}") depth--; else if (k === ":" && depth === 1) names.push(prev.replace(/"/g, "")); prev = k; }
  assert.equal(names.length, 38);
  assert.deepEqual(names.filter((c) => !PROVINCE_OF[c]), []);
  assert.deepEqual(Object.keys(PROVINCE_OF).filter((c) => !names.includes(c)), [], "no stray cities in the map");
  assert.equal(names.filter((c) => PROVINCE_OF[c] === "BC").length, 24); assert.equal(names.filter((c) => PROVINCE_OF[c] === "AB").length, 14);
});
await t("provinceOf / citiesIn", () => {
  assert.equal(provinceOf("Prince George"), "BC"); assert.equal(provinceOf("Calgary"), "AB"); assert.equal(provinceOf("Nowhere"), ""); assert.equal(provinceOf(""), "");
  assert.ok(citiesIn("BC", CITIES).includes("Dawson Creek") && !citiesIn("BC", CITIES).includes("Calgary"));
  assert.deepEqual(citiesIn("", CITIES), []);
  assert.ok(citiesIn("AB", [...CITIES, "Mystery"]).includes("Mystery") && citiesIn("BC", [...CITIES, "Mystery"]).includes("Mystery"), "unmapped city shows under every province");
});
await t("component flow: province narrows cities; changing province clears city; saved city shows its province", async () => {
  let val = "", calls = [];
  const App = () => { const [v, setV] = React.useState(val); const on = (e) => { calls.push(e.target.value); setV(e.target.value); };
    return jsx("div", { children: jsx(CP, { value: v, onChange: on, cities: CITIES, style: { color: "#fff" }, className: "x", dimColor: "#888" }) }); };
  const root = createRoot(document.getElementById("root")); await act(async () => root.render(jsx(App, {})));
  const $ = (s) => document.querySelector(s); const set = async (el, v) => act(async () => { el.value = v; el.dispatchEvent(new dom.window.Event("change", { bubbles: true })); });
  assert.equal($("[data-testid=city-select]").disabled, true); assert.equal($("[data-testid=city-select]").style.opacity, "0.5");
  assert.deepEqual([...$("[data-testid=province-select]").options].map((o) => o.textContent), ["Province", "British Columbia", "Alberta"]);
  await set($("[data-testid=province-select]"), "BC");
  assert.equal($("[data-testid=city-select]").disabled, false); assert.equal($("[data-testid=city-select]").style.opacity, "");
  const opts = [...$("[data-testid=city-select]").options].map((o) => o.value); assert.ok(opts.includes("Prince George") && !opts.includes("Calgary") && opts[0] === "");
  await set($("[data-testid=city-select]"), "Prince George"); assert.equal(calls.at(-1), "Prince George");
  await set($("[data-testid=province-select]"), "AB"); // switch province -> city cleared
  assert.equal(calls.at(-1), ""); assert.equal($("[data-testid=city-select]").value, "");
  assert.ok([...$("[data-testid=city-select]").options].map((o) => o.value).includes("Calgary"));
  await set($("[data-testid=province-select]"), "AB"); // same province again: no extra clear
  const n = calls.length; await set($("[data-testid=province-select]"), "AB"); assert.equal(calls.length, n);
});
await t("a saved city opens with its province already chosen", async () => {
  document.body.innerHTML = "<div id=root></div>";
  const root = createRoot(document.getElementById("root"));
  await act(async () => root.render(jsx(CP, { value: "Dawson Creek", onChange() {}, cities: CITIES, dimColor: "#888" })));
  assert.equal(document.querySelector("[data-testid=province-select]").value, "BC"); assert.equal(document.querySelector("[data-testid=city-select]").value, "Dawson Creek");
});
assert.deepEqual(errs, []); console.log(passed, "passed");
