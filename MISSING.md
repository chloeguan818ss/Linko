# Missing inputs

One row per item still missing. Remove a row once the item has arrived and has been used. See "MISSING INPUTS RULE" in CLAUDE.md.

| What is missing | Owner | Reserved path | Used instead | Rerun when it arrives |
| --- | --- | --- | --- | --- |
| Screen designs (PNG exports). **Lead decision 2026-11-28: the Thanksgiving test uses the current grayscale screens.** | Deborah | `design/` (names in `design/README.md`) | Screens built from the brief in plain grayscale + one teal accent (`src/app/globals.css`); review shots in `docs/screens/` | Only if her designs arrive after the test: restyle Saves, item detail, Map, Learn; `npm run screenshots` and compare |
| `npm run verify:prod` against the live site, and the Vercel checks that cannot be done from code (both cron jobs return 200, `maxDuration = 60` accepted) | Team lead | `docs/deploy.md` step 8 | Run only against the local server so far | Now: `npm run verify:prod -- https://linko-tawny.vercel.app <code>` and paste the output into the PR |
