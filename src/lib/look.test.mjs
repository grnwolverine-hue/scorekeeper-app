import assert from "node:assert/strict";
import fs from "node:fs";
import { SKIN_PACKS, ALL_SKINS, normalizeLook, readLook, writeLook, pageImageValue, applyLookToPage, skinTileUrl, skinThumbUrl, pageBackground, LOOK_KEY } from "./look.mjs";

let n = 0;
const t = (name, fn) => { fn(); n++; };
const mem = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };

t("5 packs of 5, unique ids", () => {
  assert.equal(SKIN_PACKS.length, 5);
  for (const p of SKIN_PACKS) assert.equal(p.skins.length, 5);
  assert.equal(new Set(ALL_SKINS.map((s) => s.id)).size, 25);
});
t("every skin has its dark, light and thumb file", () => {
  for (const s of ALL_SKINS) for (const u of [skinTileUrl(s.id, "dark"), skinTileUrl(s.id, "light"), skinThumbUrl(s.id)])
    assert.ok(fs.existsSync(new URL("../" + u, import.meta.url)), u);
});
t("normalize: bad values fall back", () => {
  assert.deepEqual(normalizeLook(null), { mode: "dark", skin: null });
  assert.deepEqual(normalizeLook({ mode: "sun", skin: "nope" }), { mode: "dark", skin: null });
  assert.deepEqual(normalizeLook({ mode: "light", skin: "camo-woodland" }), { mode: "light", skin: "camo-woodland" });
});
t("read/write round trip, and junk in storage is ignored", () => {
  const s = mem();
  assert.deepEqual(readLook(s), { mode: "dark", skin: null });
  writeLook({ skin: "wood-walnut" }, s);
  assert.deepEqual(readLook(s), { mode: "dark", skin: "wood-walnut" });
  s.setItem(LOOK_KEY, "{not json");
  assert.deepEqual(readLook(s), { mode: "dark", skin: null });
  const broken = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
  assert.deepEqual(readLook(broken), { mode: "dark", skin: null });
  assert.deepEqual(writeLook({ skin: "camo-snow" }, broken), { mode: "dark", skin: "camo-snow" });
});
t("page image follows skin and mode", () => {
  assert.equal(pageImageValue({ skin: null }), "none");
  assert.equal(pageImageValue({ skin: "camo-snow" }), 'url("skins/camo-snow-dark.jpg")');
  assert.equal(pageImageValue({ mode: "light", skin: "camo-snow" }), 'url("skins/camo-snow-light.jpg")');
  assert.match(pageBackground("var(--dhq-bg, #0A0A0A)"), /^var\(--dhq-page-image, none\) 0 0 \/ 260px 260px repeat, var\(--dhq-bg/);
});
t("applyLookToPage writes the variable and markers", () => {
  const props = {}; const attrs = {};
  const el = { style: { setProperty: (k, v) => (props[k] = v) }, setAttribute: (k, v) => (attrs[k] = v), removeAttribute: (k) => delete attrs[k] };
  applyLookToPage({ skin: "print-zebra" }, el);
  assert.equal(props["--dhq-page-image"], 'url("skins/print-zebra-dark.jpg")');
  assert.equal(attrs["data-skin"], "print-zebra");
  applyLookToPage({ skin: null }, el);
  assert.equal(props["--dhq-page-image"], "none");
  assert.equal(attrs["data-skin"], undefined);
});
console.log(`${n} tests passed`);
