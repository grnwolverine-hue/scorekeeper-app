import assert from "node:assert/strict";
import { pickerLocations } from "./schedule-locations.mjs";

const out = pickerLocations(
  ["Quesnel", "Prince George", " Prince George ", ""],
  [{ location: "August Long Weekend Slam" }, { location: "prince george" }, { location: { city: "Prince George", ballpark: "Pineview" } }, { location: "" }, {}],
  ["Smithers", "august long weekend slam"]
);
assert.deepEqual(out.map((l) => [l.type, l.label]), [
  ["city", "Prince George"],
  ["city", "Quesnel"],
  ["used", "August Long Weekend Slam"],
  ["used", "Smithers"],
]);
assert.equal(new Set(out.map((l) => l.id)).size, out.length, "ids are unique");
assert.deepEqual(pickerLocations(null, null), []);
// nothing in the old shared collection is read any more
import fs from "node:fs";
const src = fs.readFileSync(new URL("../scorekeeper-live-game.jsx", import.meta.url), "utf8");
assert.doesNotMatch(src, /collection\(db, "locations"\)/, "the old shared locations collection is no longer read or written");
console.log("schedule-locations tests passed");
