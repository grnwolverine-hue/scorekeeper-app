import assert from "node:assert/strict";
import { PULL_TRIGGER, PULL_MAX, pullOffset, pullReady, pullLabel } from "./pull-refresh.mjs";

let n = 0;
const t = (name, fn) => { fn(); n++; };

t("no movement or upward swipe = 0", () => {
  assert.equal(pullOffset(0), 0);
  assert.equal(pullOffset(-50), 0);
  assert.equal(pullOffset(NaN), 0);
  assert.equal(pullOffset(undefined), 0);
});
t("half speed, capped", () => {
  assert.equal(pullOffset(100), 50);
  assert.equal(pullOffset(140), 70);
  assert.equal(pullOffset(1000), PULL_MAX);
});
t("ready only past the trigger", () => {
  assert.equal(pullReady(PULL_TRIGGER - 1), false);
  assert.equal(pullReady(PULL_TRIGGER), true);
  assert.equal(pullReady(pullOffset(2 * PULL_TRIGGER)), true);
  assert.equal(pullReady(pullOffset(2 * PULL_TRIGGER - 2)), false);
});
t("labels", () => {
  assert.equal(pullLabel(10, false), "Pull to refresh");
  assert.equal(pullLabel(PULL_TRIGGER, false), "Release to refresh");
  assert.equal(pullLabel(0, true), "Refreshing…");
});

console.log(`${n} tests passed`);
