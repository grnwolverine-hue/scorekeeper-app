import assert from "node:assert/strict";
import { atBatGlyph, glyphsFromTrack, packAbTrack, glyphsFromPacked, glyphsFromLedger, glyphsForGame, glyphMap } from "./mini-diamond.mjs";

assert.deepEqual(atBatGlyph("K"), { kind: "out", bases: 0, scored: false, walk: false, outcome: "K" });
assert.equal(atBatGlyph("SF").kind, "sac");
assert.equal(atBatGlyph("2B").bases, 2);
assert.equal(atBatGlyph("2B", 4).scored, true);
assert.equal(atBatGlyph("1B", 3).bases, 3);
assert.equal(atBatGlyph("3B", 1).bases, 3); // never less than the hit gives
assert.equal(atBatGlyph("HR").scored, true);
assert.equal(atBatGlyph("BB").walk, true);
assert.equal(atBatGlyph("FC").kind, "reach");
assert.equal(atBatGlyph("ADV"), null);

const track = {
  2: { a: [{ outcome: "1B", initialBase: 1, finalBase: 4 }], b: [{ outcome: "K", initialBase: 0, finalBase: 0 }] },
  1: { a: [{ outcome: "GO", initialBase: 0, finalBase: 0 }] },
  10: { a: [{ outcome: "BB", initialBase: 1, finalBase: 2 }] },
};
const ga = glyphsFromTrack(track, "a");
assert.deepEqual(ga.map((g) => g.outcome), ["GO", "1B", "BB"]); // innings in number order (10 after 2)
assert.equal(ga[1].scored, true);
assert.equal(ga[2].bases, 2);

const packed = packAbTrack(track);
assert.equal(packed.length, 4);
assert.deepEqual(glyphsFromPacked(packed, "a").map((g) => [g.outcome, g.bases]), [["GO", 0], ["1B", 4], ["BB", 2]]);
assert.deepEqual(glyphsFromLedger([{ id: "a", outcome: "2B" }, { id: "b", outcome: "K" }], "a").map((g) => g.bases), [2]);
assert.deepEqual(glyphsForGame({ paLedger: [{ id: "a", outcome: "HR" }] }, "a").map((g) => g.scored), [true]);
assert.deepEqual(glyphsForGame({ abTrack: packed, paLedger: [{ id: "a", outcome: "HR" }] }, "a").length, 3);
assert.deepEqual(Object.keys(glyphMap(track, [{ id: "a" }, { id: "b" }, {}])), ["a", "b"]);
console.log("mini-diamond tests passed");
