const { JSDOM, VirtualConsole } = require("jsdom");
const fs = require("fs");
async function run(file, expose) {
  let html = fs.readFileSync(file, "utf8").replace('<script src="https://cdn.tailwindcss.com"></script>', "");
  if (expose) html = html.replace("var __DA_LOCDEPS=", "window.__DA_LOC_TEST=__DA_LOC;var __DA_LOCDEPS=");
  const errs = [];
  const vc = new VirtualConsole();
  vc.on("error", (...a) => errs.push(a.map(String).join(" ").slice(0, 200)));
  vc.on("jsdomError", (e) => errs.push("jsdomError " + String(e.message || e).slice(0, 200)));
  const dom = new JSDOM(html, { runScripts: "dangerously", pretendToBeVisual: true, url: "https://grnwolverine-hue.github.io/scorekeeper-app/staging/", virtualConsole: vc,
    beforeParse(w) { w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} }); w.scrollTo = () => {}; w.fetch = () => new Promise(() => {}); w.Notification = function(){}; } });
  await new Promise((r) => setTimeout(r, 4000));
  const root = dom.window.document.getElementById("root");
  return { text: root.textContent.slice(0, 160), len: root.innerHTML.length, errs, loc: dom.window.__DA_LOC_TEST };
}
(async () => {
  const a = await run("../scorekeeper-app/staging/index.html");
  const b = await run("index.patched.html", true);
  console.log("BASE", a.len, JSON.stringify(a.text)); console.log("BASE errs", a.errs.length, a.errs.slice(0, 5));
  console.log("PATCH", b.len, JSON.stringify(b.text)); console.log("PATCH errs", b.errs.length, b.errs.slice(0, 5));
  const L = b.loc;
  console.log("module present:", !!L, L && typeof L.init, L && L.cities().length, "cities in live _o");
  console.log("fieldsFor PG College Heights:", L && JSON.stringify(L.fieldsFor("Prince George","College Heights",[])));
  process.exit(0);
})();
