// Guards for brand step 4: C theme colours are CSS variables, so they must only go where CSS reads them.
import assert from "node:assert/strict";
import fs from "node:fs";
import { makeC } from "./theme.mjs";

const FILES = ["../scorekeeper-live-game.jsx", "../basepath-player-app.jsx", "../scrimmage-shared.jsx", "./substitutions.mjs"];
const C = makeC();
let n = 0;
const t = (name, fn) => { fn(); n++; };

for (const f of FILES) {
  const src = fs.readFileSync(new URL(f, import.meta.url), "utf8");
  const lines = src.split("\n");
  const bad = (re) => lines.map((l, i) => [i + 1, l]).filter(([, l]) => re.test(l)).map(([i, l]) => `${f}:${i}: ${l.trim().slice(0, 120)}`);

  t(`${f}: every C key used exists`, () => {
    const used = new Set([...src.matchAll(/\bC\.([a-zA-Z0-9]+)/g)].map((m) => m[1]));
    assert.deepEqual([...used].filter((k) => !(k in C)), []);
  });
  t(`${f}: no hex digits added to a C colour (use the named shades)`, () => {
    assert.deepEqual(bad(/C\.[a-zA-Z0-9]+ ?\+ ?["'`][0-9A-Fa-f]{2}["'`]|\$\{C\.[a-zA-Z0-9]+\}[0-9A-Fa-f]{2}/), []);
  });
  t(`${f}: canvas never draws with C (use getThemeHex())`, () => {
    assert.deepEqual(bad(/(fillStyle|strokeStyle|shadowColor)\s*=.*\bC\.|addColorStop\(.*\bC\./), []);
  });
  t(`${f}: SVG fill/stroke and icon color props never take C (use style)`, () => {
    assert.deepEqual(bad(/\b(fill|stroke|color|stopColor)=\{[^}]*\bC\./), []);
  });
}

console.log(`${n} tests passed`);
