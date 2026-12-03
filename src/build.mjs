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
for (const [name, h] of Object.entries(heads)) {
  const r = await build({
    entryPoints: [`entry-${name}.jsx`], bundle: true, minify: true, write: false, format: "iife",
    jsx: "automatic", loader: { ".js": "jsx", ".jsx": "jsx" },
    define: { "process.env.NODE_ENV": '"production"' }, legalComments: "inline", logLevel: "warning",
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
<meta name="mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-status-bar-style" content="black" />
<meta name="apple-mobile-web-app-title" content="${variant==="staging"?h.sshort:h.short}" />
<script src="https://cdn.tailwindcss.com"></script>
<style>
  html, body { margin: 0; padding: 0; background: #0A0A0A; }
</style>
</head>
<body>
<div id="root"></div>
<script>
${js}
</script>
</body>
</html>
`;
  fs.writeFileSync(`${outDir}/${h.out}`, html);
  console.log(h.out, (html.length/1e6).toFixed(2)+"MB");
}

// PWA assets for the chosen variant: per-app manifests + icons beside the html
// (relative paths, so they work in /staging/ and at the repo root).
const assets = `pwa/out/${variant}`;
fs.rmSync(`${outDir}/icons`, { recursive: true, force: true });
fs.mkdirSync(`${outDir}/icons`, { recursive: true });
for (const f of fs.readdirSync(`${assets}/icons`)) fs.copyFileSync(`${assets}/icons/${f}`, `${outDir}/icons/${f}`);
for (const f of fs.readdirSync(assets)) if (f.endsWith(".webmanifest")) fs.copyFileSync(`${assets}/${f}`, `${outDir}/${f}`);
console.log(`pwa assets copied (${variant} icons)`);
