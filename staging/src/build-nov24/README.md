# App source from the Nov 21-25 Claude session (zip from Jamie, Dec 2, 2026)

From /home/claude/build in the chat "DiamondHQ landing page HTML". File dates Nov 20-24.
Newest real source found. Single-file Scorekeeper + scrimmage-shared.jsx (the old lib/ modules are inlined).

NOT BUILDABLE YET, missing from the zip: rating-engine.mjs, spray-logic.mjs (both imported), and the
pwa/ folder build.mjs copies icons/manifests from (pwa/out/{live,staging}).

NOT CURRENT: predates the Nov 26-29 and Dec 2 work patched into the built files:
coach annual $100 (earlybird.mjs here still says 150), organizer checkout pickers, province/city picker,
Invite to Basepath, substitutions/courtesy runners, game records, game result submissions,
spray playback, Basepath stats/rating filter, editable locations. Re-apply every patch in staging/src/ and
the claude/*_SOURCE.md docs before any rebuild, then compare screen by screen with the built files.
