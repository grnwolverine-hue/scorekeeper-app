import assert from "node:assert/strict";
import fs from "node:fs";
import { SKIN_PACKS, ALL_SKINS, LOOK_AREAS, normalizeLook, readLook, writeLook, withSkin, skinFor, pageImageValue, applyLookToPage, skinTileUrl, skinThumbUrl, pageBackground, LOOK_KEY, setSkinOwnership, getSkinOwnership, onSkinOwnership, ownsSkin, ownsSkinIn, ownsPackIn, normalizeOwnership, packOfSkin, STARTER_PACKS } from "./look.mjs";

// The older tests below draw any skin: own everything for them. Ownership has its own tests at the end.
setSkinOwnership({ packs: SKIN_PACKS.map((p) => p.id) });

let n = 0;
const t = (name, fn) => { fn(); n++; };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
const blank = { coach: { dark: null, light: null }, player: { dark: null, light: null }, league: { dark: null, light: null }, tournament: { dark: null, light: null } };

t("7 packs of 5, unique ids; 4 areas", () => {
  assert.equal(SKIN_PACKS.length, 7);
  for (const p of SKIN_PACKS) assert.equal(p.skins.length, 5);
  assert.equal(new Set(ALL_SKINS.map((s) => s.id)).size, 35);
  assert.ok(ALL_SKINS.some((s) => s.id === "ballpark-chainlink"));
  assert.ok(!ALL_SKINS.some((s) => s.id === "ballpark-glove"), "glove leather replaced by chain-link");
  assert.ok(ALL_SKINS.some((s) => s.id === "glove-light-tan") && ALL_SKINS.some((s) => s.id === "glove-dark-navy"));
  assert.deepEqual(LOOK_AREAS.map((a) => a.id), ["coach", "player", "league", "tournament"]);
});
t("no leftover skin files", () => {
  const want = new Set(ALL_SKINS.flatMap((s) => [skinTileUrl(s.id, "dark"), skinTileUrl(s.id, "light"), skinThumbUrl(s.id)].map((u) => u.replace("skins/", ""))));
  const have = fs.readdirSync(new URL("../skins", import.meta.url));
  assert.deepEqual(have.filter((f) => !want.has(f)), []);
});
t("every skin has its dark, light and thumb file", () => {
  for (const s of ALL_SKINS) for (const u of [skinTileUrl(s.id, "dark"), skinTileUrl(s.id, "light"), skinThumbUrl(s.id)])
    assert.ok(fs.existsSync(new URL("../" + u, import.meta.url)), u);
});
t("normalize: bad values fall back", () => {
  assert.deepEqual(normalizeLook(null), { mode: "dark", skins: blank });
  assert.deepEqual(normalizeLook({ mode: "sun", skins: { coach: { dark: "nope", light: 3 }, other: {} } }), { mode: "dark", skins: blank });
});
t("the first preview's single skin carries over to Scorekeeper and Basepath for that mode", () => {
  const l = normalizeLook({ mode: "light", skin: "camo-woodland" });
  assert.equal(l.skins.coach.light, "camo-woodland");
  assert.equal(l.skins.player.light, "camo-woodland");
  assert.equal(l.skins.coach.dark, null);
  assert.equal(l.skins.league.light, null);
});
t("each area keeps a dark and a light skin (Jamie's example)", () => {
  let l = normalizeLook(null);
  l = withSkin(l, "player", "light", "ballpark-stitching");
  l = withSkin(l, "player", "dark", "print-tiger");
  l = withSkin(l, "coach", "light", "wood-maple");
  l = withSkin(l, "coach", "dark", "ballpark-mow");
  assert.equal(skinFor(l, "player"), "print-tiger");
  assert.equal(skinFor(l, "coach"), "ballpark-mow");
  l.mode = "light";
  assert.equal(skinFor(l, "player"), "ballpark-stitching");
  assert.equal(skinFor(l, "coach"), "wood-maple");
  assert.equal(skinFor(l, "league"), null);
  assert.equal(withSkin(l, "coach", "light", null).skins.coach.light, null);
  assert.equal(withSkin(l, "nowhere", "light", "wood-ash").skins.coach.light, "wood-maple");
});
t("read/write round trip, and junk in storage is ignored", () => {
  const s = mem();
  assert.deepEqual(readLook(s), { mode: "dark", skins: blank });
  writeLook(withSkin(null, "league", "dark", "wood-walnut"), s);
  assert.equal(readLook(s).skins.league.dark, "wood-walnut");
  s.setItem(LOOK_KEY, "{not json");
  assert.deepEqual(readLook(s), { mode: "dark", skins: blank });
  const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
  assert.deepEqual(readLook(broken), { mode: "dark", skins: blank });
  assert.equal(writeLook(withSkin(null, "coach", "dark", "camo-snow"), broken).skins.coach.dark, "camo-snow");
});
t("page image follows area and mode", () => {
  const l = withSkin(withSkin(null, "coach", "dark", "camo-snow"), "coach", "light", "wood-ash");
  assert.equal(pageImageValue(l, "coach"), 'url("skins/camo-snow-dark.jpg")');
  assert.equal(pageImageValue({ ...l, mode: "light" }, "coach"), 'url("skins/wood-ash-light.jpg")');
  assert.equal(pageImageValue(l, "player"), "none");
  assert.match(pageBackground("var(--dhq-bg, #0A0A0A)"), /^var\(--dhq-page-image, none\) 0 0 \/ 260px 260px repeat, var\(--dhq-bg/);
});
t("applyLookToPage writes the variable and markers", () => {
  const props = {}; const attrs = {};
  const el = { style: { setProperty: (k, v) => (props[k] = v) }, setAttribute: (k, v) => (attrs[k] = v), removeAttribute: (k) => delete attrs[k] };
  applyLookToPage(withSkin(null, "player", "dark", "print-zebra"), "player", el);
  assert.equal(props["--dhq-page-image"], 'url("skins/print-zebra-dark.jpg")');
  assert.equal(attrs["data-skin"], "print-zebra");
  applyLookToPage(withSkin(null, "player", "dark", "print-zebra"), "coach", el);
  assert.equal(props["--dhq-page-image"], "none");
  assert.equal(attrs["data-skin"], undefined);
});
console.log(`${n} tests passed`);

t("ownership: Ballpark is free, the rest must be owned", () => {
  setSkinOwnership(null);
  assert.deepEqual(STARTER_PACKS, ["ballpark"]);
  assert.equal(ownsSkin("ballpark-mow"), true);
  assert.equal(ownsSkin("camo-snow"), false);
  const l = withSkin(withSkin(normalizeLook(null), "coach", "dark", "camo-snow"), "player", "dark", "ballpark-raked");
  assert.equal(skinFor(l, "coach"), null); // picked during the free preview, not owned: not drawn
  assert.equal(skinFor(l, "player"), "ballpark-raked");
  let seen = null;
  const off = onSkinOwnership((o) => { seen = o; });
  setSkinOwnership({ singles: ["camo-snow"], perks: { coachPack: "wood", coachSkin: "hide-ostrich", playerSkin: "nope" } });
  off();
  assert.deepEqual(seen.perks, { coachPack: "wood", coachSkin: "hide-ostrich", playerSkin: null });
  assert.equal(skinFor(l, "coach"), "camo-snow");
  assert.equal(ownsSkin("camo-desert"), false);
  assert.equal(ownsSkin("wood-cedar"), true);
  assert.equal(ownsSkin("hide-ostrich"), true);
  assert.equal(ownsPackIn(getSkinOwnership(), "wood"), true);
  assert.equal(ownsPackIn(getSkinOwnership(), "camo"), false);
  assert.equal(ownsSkinIn({ packs: ["camo"] }, "camo-tiger"), true);
  assert.equal(packOfSkin("glove-dark-walnut"), "glove-dark");
  assert.deepEqual(normalizeOwnership({ packs: ["x", "camo"], singles: ["y"] }).packs, ["camo"]);
  setSkinOwnership(null);
});
