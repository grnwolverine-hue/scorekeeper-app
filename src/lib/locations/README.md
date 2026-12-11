# Editable locations: source (Dec 2, 2026)

Source for the locations feature patched into `staging/index.html` and for `staging/admin.html`.
The main app's own source isn't in this repo, so this feature is a patch on the minified bundle.
If index.html is ever rebuilt from older source, re-apply it from here.

    npm i esbuild jsdom react@18 react-dom@18 eslint@8
    node logic.test.mjs && node app.test.mjs          # logic + components
    npx esbuild loc-app.mjs --bundle --format=iife --global-name=__DA_LOC --minify --target=es2019 --outfile=loc-bundle.js
    python3 patch-staging.py <in index.html> <out index.html> loc-bundle.js
    node build-admin.mjs && node build-admin.mjs test && node admin.test.mjs   # admin.html

`patch-staging.py` lists the minified names it relies on. They change on every rebuild: re-check them first.
`rules-addition.txt` must be in the published Firestore rules (above the final catch-all match).

## Dec 11, 2026: bundled new parks
`additions-dec11.json` holds 16 adult parks checked on city and town sites (youth fields are kept out of the directory).
The admin page shows "N new parks ready to add" with one button. It adds only parks not already on the list
(an existing park is never changed), gives new cities their province, and if the shared list isn't set up yet it
starts from the built-in list. The card disappears once everything is added. Logic: `missingAdditions` / `mergeAdditions` in loc-logic.mjs.
