// Checks the live files at the repo root against the src/ they were promoted from.
// usage: node verify-live-promoted.mjs   (run from src/)
//
// Why: staging work changes src/ before Jamie's "go", so comparing live with the CURRENT src/
// fails on every staging-only push (red X email) and skips the tests after it. Live only changes
// on a promotion, so the right question is "do the live files match the src/ of the commit that
// last changed them?" Hand-edited live files still fail: the commit that hand-edits them becomes
// that commit, and its src/ doesn't build to them.
//
// - Live files changed in the working tree (a promotion being committed) or by HEAD itself
//   (CI on a promotion commit): checks against the current src/, same as `npm run verify:live`.
// - Otherwise: checks out the last promotion commit in a temporary worktree and runs that
//   commit's own `node verify.mjs live` there.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// Everything `node build.mjs <dir> live` writes at the repo root.
const LIVE_PATHS = ["index.html", "basepath.html", "gift.html", "icons", "manifest-*.webmanifest"];

const root = path.resolve("..");
const git = (...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim();
const run = (cmd, args, cwd) => execFileSync(cmd, args, { cwd, stdio: "inherit" });

const ref = git("log", "-1", "--format=%H", "--", ...LIVE_PATHS);
if (!ref) throw new Error("No commit has touched the live files: cannot find the last promotion.");
const head = git("rev-parse", "HEAD");
const changedNow = git("status", "--porcelain", "--", ...LIVE_PATHS) !== "";

if (changedNow || ref === head) {
  console.log(changedNow ? "Live files changed in this commit: checking against the current src/."
                         : "This commit is a promotion: checking live against the current src/.");
  run(process.execPath, ["verify.mjs", "live"], process.cwd());
  process.exit(0);
}

console.log(`Live last promoted in ${ref.slice(0, 7)}: checking live against src/ as of that commit.`);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dhq-live-src-"));
try {
  git("worktree", "add", "--detach", tmp, ref);
  const oldSrc = path.join(tmp, "src");
  const sameLock = git("diff", "--name-only", ref, "HEAD", "--", "src/package-lock.json") === "";
  if (sameLock && fs.existsSync("node_modules")) {
    fs.symlinkSync(path.resolve("node_modules"), path.join(oldSrc, "node_modules"), "junction");
  } else {
    run("npm", ["ci", "--no-audit", "--no-fund"], oldSrc);
  }
  run(process.execPath, ["verify.mjs", "live"], oldSrc);
} finally {
  // Remove the node_modules link first, so cleanup never reaches into the real node_modules.
  const link = path.join(tmp, "src", "node_modules");
  try { if (fs.lstatSync(link).isSymbolicLink()) fs.unlinkSync(link); } catch {}
  try { git("worktree", "remove", "--force", tmp); } catch { fs.rmSync(tmp, { recursive: true, force: true }); }
}
