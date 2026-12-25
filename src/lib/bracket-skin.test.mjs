import assert from "node:assert/strict";
import { skinLayer } from "./bracket-image.mjs";
assert.equal(skinLayer(""), "");
assert.equal(skinLayer("skins/x.jpg"), ""); // only data: URLs (a canvas can't load outside images)
assert.match(skinLayer("data:image/jpeg;base64,AAA"), /<pattern id="dhqSkin"[^>]*>.*fill="url\(#dhqSkin\)"/);
console.log("bracket skin tests passed");
