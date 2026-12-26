import assert from "node:assert/strict";
import { sharePage, STAGING_SITE, IS_STAGING } from "./share-site.mjs";
const at = (href) => new URL(href), gh = "https://grnwolverine-hue.github.io/scorekeeper-app/";
assert.equal(IS_STAGING, false);
// live: exactly the page you're on, without the query
assert.equal(sharePage("", at(gh + "?menu=coach"), false), gh); assert.equal(sharePage("", at(gh + "index.html"), false), gh + "index.html"); assert.equal(sharePage("basepath.html", at(gh + "index.html?x=1"), false), gh + "basepath.html");
// staging on GitHub: the test address
assert.equal(sharePage("", at(gh + "staging/"), true), STAGING_SITE); assert.equal(sharePage("", at(gh + "staging/index.html"), true), STAGING_SITE); assert.equal(sharePage("basepath.html", at(gh + "staging/"), true), STAGING_SITE + "basepath.html"); assert.equal(sharePage("", at(gh + "staging/basepath.html?card=1"), true), STAGING_SITE + "basepath.html");
// staging already on the test address (or a local test page): unchanged
assert.equal(sharePage("", at(STAGING_SITE), true), STAGING_SITE); assert.equal(sharePage("", at("https://example.test/staging/index.html"), true), "https://example.test/staging/index.html");
console.log("3 tests passed");
