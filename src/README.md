# DiamondHQ apps: source (the only place to make changes)

Everything in `staging/` and the live files at the repo root (`index.html`, `basepath.html`,
`gift.html`, `icons/`, `manifest-*.webmanifest`, and `staging/admin.html`) is **built output**.
Never edit those files by hand. GitHub checks every push and fails if they don't match `src/`.

## Change something

    cd src
    npm ci                    # once per machine (exact pinned versions from package-lock.json)
    # edit the .jsx / lib/*.mjs source
    npm test                  # unit tests + render smoke test
    npm run build:staging     # writes ../staging/
    npm run verify:staging    # proves ../staging matches src/
    git add -A && git commit  # commit source AND built files together

Promote to live only on Jamie's "go":

    npm run build:live        # writes the repo root (live)
    npm run verify:live
    touch LIVE_FROM_SRC       # first promotion only: turns on the live check in CI

CI checks staging against the current `src/`, and live against the `src/` of the commit that last
changed the live files (`npm run verify:live-promoted`). So staging work waiting for Jamie's go stays
green, and a hand-edited live file still fails.

## Layout

- `scorekeeper-live-game.jsx`: Scorekeeper (index.html). `basepath-player-app.jsx`: Basepath. `gift-admin.jsx`: gift codes.
- `scrimmage-shared.jsx`, `rating-engine.mjs`, `spray-logic.mjs`, `earlybird.mjs`: shared pieces.
- `lib/`: features added Nov 24 to Dec 2 (game records and history, invites, substitutions and courtesy
  runners, password field, province picker, spray playback and demo, league results, locations + admin page),
  each with its own `*.test.mjs`.
- `lib/brackets.mjs`: tournament bracket generators (round robin, pools, single and double elimination), tested in
  `lib/brackets.test.mjs`. Moved out of `scorekeeper-live-game.jsx` on Dec 11.
- `build.mjs`: one esbuild per page. `pwa/out/{live,staging}`: icons and manifests copied beside the pages.
- `verify.mjs`, `verify-live-promoted.mjs`, `run-tests.mjs`, `test/`: the guards.

## Why this exists

From Nov 24 to Dec 2, 2026 changes were patched straight into the minified bundles because the source
wasn't in the repo. On Dec 2 every one of those patches was re-applied here as real source, and the build
was checked against staging (same UI text, same rendered screens, admin.html and gift.html byte-identical).
Versions are pinned: esbuild 0.28.2, react 19.2.8, firebase 12.18.0, lucide-react 1.77.0, xlsx 0.18.5.
Don't add `"type": "module"` to package.json (it changes esbuild's output).
