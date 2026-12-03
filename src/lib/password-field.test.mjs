import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { makePasswordInput, splitMargin } from "./password-field.mjs";
let passed = 0;
const t = async (n, f) => { await f(); passed++; console.log("ok -", n); };
const errs = []; const ce = console.error; console.error = (...a) => { errs.push(a.join(" ")); ce(...a); };

const dom = new JSDOM("<!doctype html><div id=root></div>", { pretendToBeVisual: true });
globalThis.window = dom.window; globalThis.document = dom.window.document;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = (await import("react")).default; const { createRoot } = await import("react-dom/client"); const { act } = React;
const { jsx, jsxs } = await import("react/jsx-runtime");

const PW = makePasswordInput(() => ({ useState: React.useState, jsx, jsxs }));
const mount = async (el) => { const root = createRoot(document.getElementById("root")); await act(async () => root.render(el)); return root; };

await t("splitMargin moves margin classes only", () => {
  assert.deepEqual(splitMargin("w-full rounded-xl px-3.5 py-3 mb-2 placeholder:opacity-50"), { margin: "mb-2", rest: "w-full rounded-xl px-3.5 py-3 placeholder:opacity-50" });
  assert.deepEqual(splitMargin("placeholder:opacity-50"), { margin: "", rest: "placeholder:opacity-50" });
  assert.deepEqual(splitMargin("w-full  "), { margin: "", rest: "w-full" });
  assert.deepEqual(splitMargin(undefined), { margin: "", rest: "" });
});

await t("hidden by default, Show reveals, Hide hides again; typing works both ways; form is not submitted", async () => {
  let value = "", submitted = 0;
  const App = () => { const [v, setV] = React.useState(""); value = v;
    return jsxs("form", { onSubmit: (e) => { e.preventDefault(); submitted++; }, children: [
      jsx(PW, { autoComplete: "current-password", value: v, onChange: (e) => setV(e.target.value), placeholder: "Password", style: { color: "red" }, className: "w-full mb-2" }),
    ] }); };
  await mount(jsx(App, {}));
  const input = () => document.querySelector("input"); const btn = () => document.querySelector("[data-testid=pw-toggle]");
  assert.equal(input().type, "password"); assert.equal(btn().textContent, "Show"); assert.equal(btn().getAttribute("aria-label"), "Show password");
  assert.equal(input().getAttribute("autocomplete"), "current-password");
  assert.equal(input().style.paddingRight, "68px"); assert.equal(input().style.color, "red");
  assert.equal(document.querySelector("div.relative").className.includes("mb-2"), true);
  assert.equal(input().className.includes("mb-2"), false);
  const setNative = (el, v) => { Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype, "value").set.call(el, v); el.dispatchEvent(new dom.window.Event("input", { bubbles: true })); };
  await act(async () => setNative(input(), "hunter2"));
  assert.equal(value, "hunter2");
  await act(async () => btn().dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })));
  assert.equal(input().type, "text"); assert.equal(input().value, "hunter2"); assert.equal(btn().textContent, "Hide"); assert.equal(btn().getAttribute("aria-pressed"), "true");
  await act(async () => btn().dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })));
  assert.equal(input().type, "password"); assert.equal(input().value, "hunter2");
  assert.equal(submitted, 0, "toggle must not submit the form");
  assert.equal(btn().type, "button");
});

await t("each field toggles on its own (password vs confirm)", async () => {
  document.body.innerHTML = '<div id=root></div>';
  const App = () => jsxs("div", { children: [jsx(PW, { value: "a", onChange() {}, placeholder: "Password" }), jsx(PW, { value: "a", onChange() {}, placeholder: "Confirm password" })] });
  await mount(jsx(App, {}));
  const [b1, b2] = document.querySelectorAll("[data-testid=pw-toggle]"); const [i1, i2] = document.querySelectorAll("input");
  await act(async () => b1.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })));
  assert.equal(i1.type, "text"); assert.equal(i2.type, "password");
  await act(async () => b2.dispatchEvent(new dom.window.MouseEvent("click", { bubbles: true })));
  assert.equal(i1.type, "text"); assert.equal(i2.type, "text");
});

assert.deepEqual(errs, [], "no React console errors");
console.log(`${passed} passed`);
