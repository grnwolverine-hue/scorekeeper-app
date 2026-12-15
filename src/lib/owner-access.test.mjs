import assert from "node:assert/strict";
import { OWNER_EMAILS, isOwnerEmail, isOwnerUser } from "./owner-access.mjs";

let n = 0;
const t = (name, fn) => { fn(); n++; };

t("built-in owner, any case or spacing", () => {
  assert.ok(OWNER_EMAILS.includes("greenwolverine@hotmail.ca"));
  assert.equal(isOwnerEmail("GreenWolverine@hotmail.ca"), true);
  assert.equal(isOwnerEmail("  greenwolverine@hotmail.ca "), true);
});
t("everyone else is not an owner", () => {
  for (const e of ["coach@example.com", "", null, undefined, 42, "greenwolverine@hotmail.ca.evil.com"]) assert.equal(isOwnerEmail(e), false, String(e));
});
t("extra owners from config", () => {
  assert.equal(isOwnerEmail("Partner@Example.com", ["partner@example.com"]), true);
  assert.equal(isOwnerEmail("x@example.com", ["partner@example.com"]), false);
  assert.equal(isOwnerEmail("x@example.com", "x@example.com"), false); // must be a list
  assert.equal(isOwnerEmail("x@example.com", [null, 3]), false);
});
t("users: anonymous never counts", () => {
  assert.equal(isOwnerUser({ email: "greenwolverine@hotmail.ca", isAnonymous: false }), true);
  assert.equal(isOwnerUser({ email: "greenwolverine@hotmail.ca", isAnonymous: true }), false);
  assert.equal(isOwnerUser(null), false);
  assert.equal(isOwnerUser(undefined), false);
});

console.log(`${n} tests passed`);
