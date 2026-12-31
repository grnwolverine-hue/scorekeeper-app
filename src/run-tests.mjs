// Runs every unit test under lib/ (each test file exits non-zero on failure),
// then a render smoke test of the freshly built pages.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const tests = [];
(function walk(d) {
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    if (fs.statSync(p).isDirectory()) walk(p);
    else if (/\.test\.mjs$/.test(f)) tests.push(p);
  }
})("lib");
let failed = 0;
for (const t of tests.sort()) {
  try {
    if (t.endsWith("admin.test.mjs")) execFileSync(process.execPath, ["build-admin.mjs", "test"], { cwd: path.dirname(t), stdio: "ignore" });
    const out = execFileSync(process.execPath, [path.basename(t)], { cwd: path.dirname(t), encoding: "utf8" });
    console.log(`PASS ${t}: ${out.trim().split("\n").pop()}`);
  } catch (e) {
    failed++;
    console.log(`FAIL ${t}\n${(e.stdout || "") + (e.stderr || "")}`);
  } finally {
    fs.rmSync(path.join(path.dirname(t), "admin.test-bundle.mjs"), { force: true });
  }
}
for (const flow of ["league-invite-flow", "coach-home-flow", "lineup-picker-flow", "lineup-link-flow", "game-lineup-flow", "championship-setting-flow", "game-settings-flow", "tournament-setup-flow"]) {
  try {
    console.log(execFileSync(process.execPath, [`test/${flow}.cjs`], { encoding: "utf8" }).trim());
  } catch (e) {
    failed++;
    console.log(`FAIL ${flow}\n` + (e.stdout || "") + (e.stderr || ""));
  }
}
try {
  console.log(execFileSync(process.execPath, ["test/render-smoke.cjs"], { encoding: "utf8" }).trim());
} catch (e) {
  failed++;
  console.log("FAIL render smoke\n" + (e.stdout || "") + (e.stderr || ""));
}
if (failed) { console.error(`${failed} test file(s) failed`); process.exit(1); }
console.log("all tests passed");
