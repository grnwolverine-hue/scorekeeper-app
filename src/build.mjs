import { build } from "esbuild";
import fs from "fs";
const heads = {
  scorekeeper: { title: "Diamond HQ — Scorekeeper", short: "Scorekeeper", sshort: "SK Staging", out: "index.html" },
  basepath: { title: "Diamond HQ — Basepath", short: "Basepath", sshort: "BP Staging", out: "basepath.html" },
  gift: { title: "Diamond HQ — Gift codes", short: "Gift codes", sshort: "Gift Staging", out: "gift.html" },
};
const outDir = process.argv[2] || "dist";
// Icon set: "live" (clean logo, DEFAULT) or "staging" (hazard-stripe under-construction logo).
// Only pass "staging" when building for the /staging/ folder; anything promoted to live must use the default.
const variant = process.argv[3] || "live";
if (!["live","staging"].includes(variant)) throw new Error("variant must be live or staging");
fs.mkdirSync(outDir, { recursive: true });
// Staging says so on every screen (Dec 26): it looks exactly like live otherwise. Taps go through it; never printed.
const STAGING_TAG = `<style>#dhq-staging{position:fixed;top:0;left:50%;transform:translateX(-50%);z-index:2147483647;pointer-events:none;background:#E8590C;color:#fff;font:700 10px/14px system-ui,sans-serif;letter-spacing:.14em;padding:0 10px;border-radius:0 0 6px 6px}@media print{#dhq-staging{display:none}}</style>
<div id="dhq-staging">STAGING</div>
`;
for (const [name, h] of Object.entries(heads)) {
  const r = await build({
    entryPoints: [`entry-${name}.jsx`], bundle: true, minify: true, write: false, format: "iife",
    jsx: "automatic", loader: { ".js": "jsx", ".jsx": "jsx" },
    // __SKINS__ (Dec 20): skins are a free preview on staging only. Live hides them until checkout and ownership exist.
    define: { "process.env.NODE_ENV": '"production"', __STAGING__: String(variant === "staging"), __SKINS__: "true" /* skins live on Jamie's go, Dec 24 (was staging only) */ }, legalComments: "inline", logLevel: "warning",
  });
  const js = r.outputFiles[0].text.replace(/<\/script/gi, "<\\/script");
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<title>${h.title}${variant==="staging"?" (Staging)":""}</title>
${name==="gift"?'<meta name="robots" content="noindex, nofollow" />\n':""}
<link rel="icon" type="image/png" sizes="64x64" href="icons/${name}-fav.png" />
<link rel="apple-touch-icon" href="icons/${name}-apple.png" />
<link rel="manifest" href="manifest-${name}.webmanifest" />
<meta name="theme-color" content="#0A0A0A" />
<meta name="color-scheme" content="dark light" />
<meta name="mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-status-bar-style" content="black" />
<meta name="apple-mobile-web-app-title" content="${variant==="staging"?h.sshort:h.short}" />
<script src="https://cdn.tailwindcss.com"></script>
<style>
  html, body { margin: 0; padding: 0; background: var(--dhq-bg, #0A0A0A); }
</style>
</head>
<body>
${variant==="staging"?STAGING_TAG:""}<div id="root"></div>
<script>
${js}
</script>
</body>
</html>
`;
  fs.writeFileSync(`${outDir}/${h.out}`, html);
  console.log(h.out, (html.length/1e6).toFixed(2)+"MB");
}

// Admin page (locations editor). Staging only for now; add "live" here when it's promoted.
if (variant === "staging") {
  const external = { name: "https-external", setup(b) { b.onResolve({ filter: /^https:\/\// }, (a) => ({ path: a.path, external: true })); } };
  const r = await build({
    entryPoints: ["lib/locations/admin.mjs"], bundle: true, format: "esm", minify: true, target: "es2020", write: false,
    plugins: [external], loader: { ".json": "json" }, logLevel: "warning",
  });
  const js = r.outputFiles[0].text;
  if (js.includes("</script")) throw new Error("script tag inside admin bundle");
  fs.writeFileSync(`${outDir}/admin.html`, adminHtml(js));
  console.log("admin.html", (adminHtml(js).length / 1e3).toFixed(0) + "KB");
}

// PWA assets for the chosen variant: per-app manifests + icons beside the html
// (relative paths, so they work in /staging/ and at the repo root). Only files from the
// asset folder are written; nothing else in the output folder is deleted.
const assets = `pwa/out/${variant}`;
fs.mkdirSync(`${outDir}/icons`, { recursive: true });
for (const f of fs.readdirSync(`${assets}/icons`)) fs.copyFileSync(`${assets}/icons/${f}`, `${outDir}/icons/${f}`);
for (const f of fs.readdirSync(assets)) if (f.endsWith(".webmanifest")) fs.copyFileSync(`${assets}/${f}`, `${outDir}/${f}`);
console.log(`pwa assets copied (${variant} icons)`);
// Background skin tiles (Dec 20): same files for every variant, loaded only when a skin is picked.
fs.mkdirSync(`${outDir}/skins`, { recursive: true });
for (const f of fs.readdirSync("skins")) fs.copyFileSync(`skins/${f}`, `${outDir}/skins/${f}`);
console.log(`skins copied (${fs.readdirSync("skins").length} files)`);

function adminHtml(js) {
  return `<!DOCTYPE html>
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
}
