import { JSDOM } from "jsdom";
import assert from "node:assert/strict";
import { normEmail, validEmail, inviteState, buildInvite, loadInvite, sendInvite, revokeInvite, makeInvitePanel } from "./coach-invites.mjs";

let n = 0; const t = async (name, fn) => { await fn(); n++; console.log("ok -", name); };
const NOW = Date.parse("2026-07-01T00:00:00Z");
const ts = (ms) => ({ toMillis: () => ms });

const mk = (data = {}) => {
  const writes = [], deletes = [];
  const fb = {
    db: "db", doc: (db, ...p) => p.join("/"),
    getDoc: async (path) => { const v = data[path]; return { exists: () => v !== undefined, data: () => v }; },
    setDoc: async (path, val) => { writes.push([path, val]); data[path] = val; },
    deleteDoc: async (path) => { deletes.push(path); delete data[path]; },
    serverTimestamp: () => "TS",
  };
  return { fb, writes, deletes, data };
};
const jen = { id: "p1", name: "Jen" };

await t("email helpers", () => {
  assert.equal(normEmail("  Jen@X.COM "), "jen@x.com");
  assert.ok(validEmail("jen@x.com") && validEmail(" Jen@X.com ")); assert.ok(!validEmail("jen@") && !validEmail("jen x@y.com") && !validEmail(""));
});
await t("inviteState", () => {
  assert.equal(inviteState(null, NOW), "none");
  assert.equal(inviteState({ status: "pending", expiresAt: ts(NOW + 5) }, NOW), "pending");
  assert.equal(inviteState({ status: "pending", expiresAt: new Date(NOW - 5) }, NOW), "expired");
  assert.equal(inviteState({ status: "accepted", expiresAt: ts(NOW - 5) }, NOW), "accepted");
  assert.equal(inviteState({ status: "pending" }, NOW), "pending");
});
await t("buildInvite: lowercase email, 30-day expiry, roster id", () => {
  const i = buildInvite({ teamId: "T1", teamName: "Sluggers", player: jen, email: " Jen@X.com ", invitedBy: "c1", now: NOW });
  assert.equal(i.email, "jen@x.com"); assert.equal(i.rosterPlayerId, "p1"); assert.equal(i.status, "pending"); assert.equal(i.invitedBy, "c1");
  assert.equal(i.expiresAt.getTime(), NOW + 30 * 86400000);
});
await t("sendInvite writes both docs; rejects bad email or unsaved player with no writes", async () => {
  const m = mk(); const inv = await sendInvite({ fb: m.fb, teamId: "T1", teamName: "Sluggers", player: jen, email: "Jen@X.com", invitedBy: "c1", now: NOW });
  assert.deepEqual(m.writes.map((w) => w[0]), ["playerInvites/jen@x.com/teams/T1", "teams/T1/invites/p1"]);
  assert.equal(m.writes[0][1].createdAt, "TS"); assert.equal(m.writes[1][1].email, "jen@x.com"); assert.equal(inv.status, "pending");
  const m2 = mk(); await assert.rejects(() => sendInvite({ fb: m2.fb, teamId: "T1", player: jen, email: "nope" }), /valid email/);
  await assert.rejects(() => sendInvite({ fb: m2.fb, teamId: "T1", player: { name: "x" }, email: "a@b.co" }), /Save the roster/);
  assert.equal(m2.writes.length, 0);
});
await t("re-inviting a roster spot to a new email takes the old pending invite back; accepted invites are left alone", async () => {
  const m = mk({ "teams/T1/invites/p1": { email: "old@x.com", status: "pending" } });
  await sendInvite({ fb: m.fb, teamId: "T1", player: jen, email: "new@x.com", now: NOW });
  assert.deepEqual(m.deletes, ["playerInvites/old@x.com/teams/T1"]);
  const m2 = mk({ "teams/T1/invites/p1": { email: "old@x.com", status: "accepted" } });
  await sendInvite({ fb: m2.fb, teamId: "T1", player: jen, email: "new@x.com", now: NOW });
  assert.deepEqual(m2.deletes, []);
  const m3 = mk({ "teams/T1/invites/p1": { email: "jen@x.com", status: "pending" } });
  await sendInvite({ fb: m3.fb, teamId: "T1", player: jen, email: "Jen@x.com", now: NOW }); assert.deepEqual(m3.deletes, []);
});
await t("revokeInvite deletes both docs", async () => {
  const m = mk(); await revokeInvite({ fb: m.fb, teamId: "T1", rosterPlayerId: "p1", email: "Jen@X.com" });
  assert.deepEqual(m.deletes, ["playerInvites/jen@x.com/teams/T1", "teams/T1/invites/p1"]);
});

// ---- component
const dom = new JSDOM("<!doctype html><div id=root></div>", { pretendToBeVisual: true });
globalThis.window = dom.window; globalThis.document = dom.window.document; globalThis.IS_REACT_ACT_ENVIRONMENT = true;
const React = (await import("react")).default; const { createRoot } = await import("react-dom/client"); const { act } = React;
const { jsx, jsxs } = await import("react/jsx-runtime");
const errs = []; console.error = (...a) => errs.push(a.join(" "));
const J = (tt, p, ...c) => { let { key: k, ...r } = p || {}; return (c.length > 1 ? jsxs : jsx)(tt, c.length ? { ...r, children: c.length < 2 ? c[0] : c } : r, k); };
const C = { chalk: "#fff", chalkDim: "#999", gold: "#d4af37", line: "#222", surfaceAlt: "#222", advance: "#3a5", foul: "#a00", ink: "#000" };
const root = createRoot(document.getElementById("root"));
const $ = (s) => document.querySelector(s);
const tick = () => act(async () => { await new Promise((r) => setTimeout(r, 5)); });
const click = async (el) => { assert.ok(el, "element exists"); await act(async () => { el.dispatchEvent(new window.MouseEvent("click", { bubbles: true })); await new Promise((r) => setTimeout(r, 5)); }); };
const type = async (el, v) => { await act(async () => { const set = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, "value").set; set.call(el, v); el.dispatchEvent(new window.Event("input", { bubbles: true })); }); };
const render = async (m) => {
  const Panel = makeInvitePanel(() => ({ useState: React.useState, useEffect: React.useEffect, C, J, fb: m.fb, basepathUrl: () => "https://x.test/basepath.html" }));
  await act(async () => root.render(J(Panel, { teamId: "T1", teamName: "Sluggers", player: jen, invitedBy: "c1" }))); await tick();
};

await t("panel: no invite -> button -> email -> send -> pending with email link and take-back", async () => {
  const m = mk(); await render(m);
  await click($("[data-testid=invite-open]"));
  assert.ok($("[data-testid=invite-send]").disabled, "send disabled until an email is typed");
  await type($("[data-testid=invite-email]"), "Jen@X.com"); await click($("[data-testid=invite-send]"));
  assert.match($("[data-testid=invite-pending]").textContent, /Invited jen@x.com/);
  assert.ok(m.writes.some((w) => w[0] === "playerInvites/jen@x.com/teams/T1"));
  const href = $("[data-testid=invite-panel] a").getAttribute("href");
  assert.match(href, /^mailto:jen%40x\.com\?subject=Join%20Sluggers%20on%20Basepath&body=/); assert.match(decodeURIComponent(href), /https:\/\/x\.test\/basepath\.html/);
  let copied = null; Object.defineProperty(globalThis.navigator, "clipboard", { value: { writeText: async (x) => { copied = x; } }, configurable: true });
  await click($("[data-testid=invite-copy]"));
  assert.match(copied, /^Hi Jen,/); assert.match(copied, /https:\/\/x\.test\/basepath\.html\?invite=jen%40x\.com&team=Sluggers/); assert.match(copied, /jen@x\.com/);
  assert.match($("[data-testid=invite-copy]").textContent, /Copied/);
  await click($("[data-testid=invite-revoke]")); assert.ok($("[data-testid=invite-open]")); assert.equal(m.deletes.length, 2);
});
await t("panel: bad email shows an error and writes nothing", async () => {
  const m = mk(); await render(m); await click($("[data-testid=invite-open]"));
  await type($("[data-testid=invite-email]"), "nope"); await click($("[data-testid=invite-send]"));
  assert.match($("[data-testid=invite-error]").textContent, /valid email/); assert.equal(m.writes.length, 0);
  assert.ok(errs.length === 1); errs.pop();
});
await t("panel: accepted shows joined; expired offers send again; pending from earlier shows", async () => {
  await render(mk({ "teams/T1/invites/p1": { email: "jen@x.com", status: "accepted" } })); assert.ok($("[data-testid=invite-accepted]"));
  const m = mk({ "teams/T1/invites/p1": { email: "jen@x.com", status: "pending", expiresAt: ts(Date.now() - 1000) } }); await render(m);
  assert.ok($("[data-testid=invite-expired]")); await click($("[data-testid=invite-resend]"));
  assert.ok($("[data-testid=invite-pending]")); assert.equal(m.writes.length, 2);
  await render(mk({ "teams/T1/invites/p1": { email: "jen@x.com", status: "pending", expiresAt: ts(Date.now() + 1e8) } })); assert.ok($("[data-testid=invite-pending]"));
});
await t("panel: unsaved roster player (no id) shows nothing; load failure shows the invite button", async () => {
  const m = mk(); const Panel = makeInvitePanel(() => ({ useState: React.useState, useEffect: React.useEffect, C, J, fb: m.fb, basepathUrl: () => "u" }));
  await act(async () => root.render(J(Panel, { teamId: "T1", teamName: "S", player: { name: "x" } }))); await tick();
  assert.equal($("[data-testid=invite-open]"), null);
  const bad = mk(); bad.fb.getDoc = async () => { throw new Error("denied"); }; const before = errs.length; await render(bad);
  assert.ok($("[data-testid=invite-open]")); assert.equal(errs.length, before + 1); errs.pop();
});
await t("no React warnings", () => assert.deepEqual(errs, [], errs.join("\n").slice(0, 400)));
console.log(`\n${n} tests passed`); process.exit(0);
