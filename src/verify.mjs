// Fails if the built files in the repo are not exactly what the source builds to.
// usage: node verify.mjs staging   (checks ../staging)
//        node verify.mjs live      (checks the repo root)
// Hand-edited bundles, a forgotten rebuild, or source that was never committed all fail here.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const variant = process.argv[2] || "staging";
if (!["live", "staging"].includes(variant)) throw new Error("usage: node verify.mjs staging|live");
const target = variant === "staging" ? "../staging" : "..";
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dhq-verify-"));
execFileSync(process.execPath, ["build.mjs", tmp, variant], { stdio: ["ignore", "ignore", "inherit"] });

const files = [];
(function walk(dir, rel = "") {
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) walk(p, path.join(rel, f));
    else files.push(path.join(rel, f));
  }
})(tmp);

const bad = [];
for (const f of files) {
  const built = fs.readFileSync(path.join(tmp, f));
  const repo = path.join(target, f);
  if (!fs.existsSync(repo)) bad.push(`${f}: missing in ${target}`);
  else if (!built.equals(fs.readFileSync(repo))) bad.push(`${f}: differs from a fresh build`);
}
fs.rmSync(tmp, { recursive: true, force: true });
if (bad.length) {
  console.error(`VERIFY FAILED (${variant}). The built files don't match src/.\n  ` + bad.join("\n  "));
  console.error("Fix: change the source in src/, then run  npm run build:" + variant + "  and commit both.");
  process.exit(1);
}
console.log(`verify ${variant}: ${files.length} files match a fresh build of src/`);
