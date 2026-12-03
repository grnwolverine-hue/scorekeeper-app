import * as esbuild from "esbuild";
import fs from "node:fs";
const test = process.argv[2] === "test";
const plugin = { name: "fb", setup(b) {
  b.onResolve({ filter: /^https:\/\// }, (a) => test ? { path: new URL("./fake-firebase.mjs", import.meta.url).pathname } : { path: a.path, external: true });
} };
const r = await esbuild.build({ entryPoints: ["admin.mjs"], bundle: true, format: "esm", minify: !test, target: "es2020", write: false, plugins: [plugin], loader: { ".json": "json" } });
const js = r.outputFiles[0].text;
if (test) { fs.writeFileSync("admin.test-bundle.mjs", js); process.exit(0); }
if (js.includes("</script")) throw new Error("script tag inside bundle");
const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow"><meta name="theme-color" content="#0A0A0A">
<link rel="manifest" href="manifest-admin.webmanifest"><link rel="apple-touch-icon" href="icons/admin-apple.png"><link rel="icon" type="image/png" href="icons/admin-fav.png">
<meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-title" content="DHQ Admin"><title>DiamondHQ Admin · Locations</title>
<script src="https://cdn.tailwindcss.com"></script>
<link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@700&family=Inter:wght@400;600&display=swap" rel="stylesheet">
<style>body{background:#0A0A0A;color:#F2F3F5;font-family:Inter,system-ui,sans-serif}h1{font-family:"Barlow Condensed",sans-serif;letter-spacing:.04em}summary::-webkit-details-marker{display:none}</style>
</head><body><main class="max-w-xl mx-auto px-4 pt-5 pb-28">
<h1 class="text-2xl uppercase text-[#E3B93C]">DiamondHQ Admin <span class="text-[#8A909C] text-base">· Locations</span></h1>
<div id="app"><p class="text-[#A9AFBA] mt-8">Loading…</p></div></main>
<script type="module">
${js}
</script></body></html>
`;
fs.writeFileSync("admin.html", html);
console.log("admin.html", html.length);
