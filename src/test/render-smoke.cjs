// Builds the staging pages to a temp folder and renders each in jsdom: the page must mount,
// show its first screen, and log no errors (canvas "not implemented" from jsdom is ignored).
const { execFileSync } = require("node:child_process");
const fs = require("node:fs"), os = require("node:os"), path = require("node:path");
const { JSDOM, VirtualConsole } = require("jsdom");
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dhq-render-"));
execFileSync(process.execPath, ["build.mjs", tmp, "staging"], { stdio: "ignore" });
const pages = [
  ["index.html", "", "Scorekeeper"],
  ["basepath.html", "", "Player login"],
  ["basepath.html", "?spraydemo=1", "Spray chart"],
  ["gift.html", "", "Gift codes"],
];
function render(file, q) {
  const html = fs.readFileSync(path.join(tmp, file), "utf8").replace(/<script[^>]*src=[^>]*><\/script>/g, "");
  const errs = [];
  const vc = new VirtualConsole();
  vc.on("jsdomError", (e) => { if (!/getContext/.test(e.message)) errs.push(String(e.message).slice(0, 200)); });
  vc.on("error", (...a) => errs.push(a.map(String).join(" ").slice(0, 200)));
  const dom = new JSDOM(html, {
    runScripts: "dangerously", pretendToBeVisual: true, url: "https://example.test/staging/" + file + q, virtualConsole: vc,
    beforeParse(w) {
      w.matchMedia = () => ({ matches: false, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {} });
      w.scrollTo = () => {}; w.fetch = () => new Promise(() => {});
      w.IntersectionObserver = class { observe() {} disconnect() {} }; w.ResizeObserver = class { observe() {} disconnect() {} };
    },
  });
  return new Promise((r) => setTimeout(() => { r({ text: dom.window.document.getElementById("root").textContent, errs }); dom.window.close(); }, 3000));
}
(async () => {
  let bad = 0;
  for (const [file, q, expect] of pages) {
    const { text, errs } = await render(file, q);
    const ok = text.includes(expect) && errs.length === 0;
    if (!ok) bad++;
    console.log(`${ok ? "PASS" : "FAIL"} render ${file}${q}: ${text.length} chars${errs.length ? ", errors: " + errs.join(" | ") : ""}`);
  }
  fs.rmSync(tmp, { recursive: true, force: true });
  process.exit(bad ? 1 : 0);
})();
