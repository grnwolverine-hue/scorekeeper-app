import assert from "node:assert/strict";
import { openOutsideUrl, inAppBrowser, buildSharedCard, normalizeShow, newCardId, isCardId, cardLink, cardIdFromSearch, PERSONAL_FIELDS, MAX_SHARED_GAMES } from "./shared-card.mjs";

let n = 0;
const t = (name, fn) => { fn(); n++; };
const tally = { "1B": 1, "2B": 0, "3B": 0, HR: 1, BB: 0, K: 1, Out: 1, SF: 0, RBI: 2, R: 1 };
const player = { name: "Jamie", jerseyNumber: "12", position: "SS", team: "Liquor Box", photoUrl: "data:image/jpeg;base64,xx", bats: "R", throws: "R",
  height: "6'1", weight: "200", birthdate: "1985-06-15", birthplace: "Prince George, BC", playsOutOf: "Prince George, BC", email: "secret@x.ca", scorekeeperId: "abc" };

t("personal details are off by default", () => {
  assert.deepEqual(normalizeShow(null), { height: false, weight: false, birthdate: false, birthplace: false, playsOutOf: false });
  const c = buildSharedCard({ ownerUid: "u1", player });
  for (const f of PERSONAL_FIELDS) assert.equal(c.player[f.key], undefined, f.key);
  assert.equal(c.player.name, "Jamie");
  assert.equal(c.player.bats, "R");
});
t("only the details the player turned on go in; birth date becomes the year only", () => {
  const c = buildSharedCard({ ownerUid: "u1", player, show: { height: true, birthdate: true } });
  assert.equal(c.player.height, "6'1");
  assert.equal(c.player.birthdate, "1985-01-01");
  assert.equal(c.player.weight, undefined);
  assert.equal(c.player.birthplace, undefined);
});
t("nothing outside the card leaks (email, ids)", () => {
  const c = buildSharedCard({ ownerUid: "u1", player, show: { height: true, weight: true, birthdate: true, birthplace: true, playsOutOf: true } });
  assert.equal(c.player.email, undefined);
  assert.equal(c.player.scorekeeperId, undefined);
  assert.deepEqual(Object.keys(c).sort(), ["badges", "brand", "games", "ownerUid", "player", "rating", "seasonGames", "show", "skin", "v"]);
});
t("games keep only their tallies, capped", () => {
  const games = Array.from({ length: MAX_SHARED_GAMES + 5 }, (_, i) => ({ tally, opponent: "X" + i, notes: "private" }));
  const c = buildSharedCard({ ownerUid: "u1", player, games, seasonGames: games.slice(0, 3) });
  assert.equal(c.games.length, MAX_SHARED_GAMES);
  assert.deepEqual(c.games[0], { tally });
  assert.equal(c.seasonGames.length, 3);
});
t("rating, brand, skin and badges", () => {
  const c = buildSharedCard({ ownerUid: "u1", player, rating: { level: "C", rating: 0.61, rank: 3, of: 40, pa: 80, secret: 1 }, brand: { primary: "#4F7BFF", secondary: "#FFC72C", mode: "dark" }, skin: "print-tiger", badges: ["A", "B", "C", "D"] });
  assert.deepEqual(c.rating, { level: "C", rating: 0.61, rank: 3, of: 40, pa: 80 });
  assert.equal(buildSharedCard({ ownerUid: "u", rating: { avg: 0.5 } }).rating.avg, 0.5);
  assert.deepEqual(c.brand, { primary: "#4F7BFF", secondary: "#FFC72C" });
  assert.equal(c.skin, "print-tiger");
  assert.deepEqual(c.badges, ["A", "B", "C"]);
});
t("ids, links and the ?card= reader", () => {
  const id = newCardId();
  assert.ok(isCardId(id), id);
  assert.notEqual(newCardId(), id);
  assert.equal(cardLink("abcdefghijABCDEFGHJ2", { origin: "https://x.github.io", pathname: "/scorekeeper-app/staging/basepath.html" }), "https://x.github.io/scorekeeper-app/staging/basepath.html?card=abcdefghijABCDEFGHJ2");
  assert.equal(cardIdFromSearch("?card=abcdefghijABCDEFGHJ2"), "abcdefghijABCDEFGHJ2");
  assert.equal(cardIdFromSearch("?x=1&card=abcdefghijABCDEFGHJ2&y=2"), "abcdefghijABCDEFGHJ2");
  assert.equal(cardIdFromSearch("?card=short"), null);
  assert.equal(isCardId("../users/abc"), false);
});
t("Make your own card leaves the Messenger browser on Android", () => {
  const url = "https://x.github.io/scorekeeper-app/staging/basepath.html";
  const android = "Mozilla/5.0 (Linux; Android 14; SM-S911W) AppleWebKit/537.36 [FB_IAB/FB4A;FBAV/450.0;]";
  assert.equal(openOutsideUrl(url, android), "intent://x.github.io/scorekeeper-app/staging/basepath.html#Intent;scheme=https;S.browser_fallback_url=" + encodeURIComponent(url) + ";end");
  assert.equal(openOutsideUrl(url, "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Messenger"), url);
  assert.equal(inAppBrowser(android), true);
  assert.equal(inAppBrowser("Mozilla/5.0 (Linux; Android 14) Chrome/131"), false);
});
console.log(`${n} tests passed`);
