# Missing inputs

One row per item still missing. Remove a row once the item has arrived and has been used. See "MISSING INPUTS RULE" in CLAUDE.md.

| What is missing | Owner | Reserved path | Used instead | Rerun when it arrives |
| --- | --- | --- | --- | --- |
| Legacy prototype `capture.py`, `test_server.py` | Amanda | `legacy/` (see `legacy/README.md`) | `/api/capture` built from the brief's description of her findings; hand-written HTML fixtures in `tests/fixtures/` | Diff `src/lib/capture/` (headers in `preview-request.ts`, cleaning in `url.ts`, parsing in `read-link.ts`) against `capture.py`; port `test_server.py` cases into `src/lib/capture/*.test.ts` |
| Real Instagram/TikTok responses for her 9 links | Amanda | `tests/fixtures/live-*.html` (written by `npm run smoke:capture -- --save-html <url>`) | Hand-written fixtures; live sites were unreachable from the build environment | Run `npm run smoke:capture -- --save-html <9 links>`, check fields, add the saved pages as test fixtures |
| Labeled eval set `labeled_saves.csv` (url, category, subcategory) | Melia | `eval/labeled_saves.csv` (format in `eval/README.md`) | Format-only sample `eval/labeled_saves.example.csv` (not for scoring) | Run the category accuracy eval (target 85%+) once the classifier exists |
| Screen designs (PNG exports) | Deborah | `design/` (names in `design/README.md`) | Plain mobile-first Tailwind placeholder UI | Restyle Recent Saves, Map, Things to Learn to match the PNGs |
| Borderline category examples | Chloe | `docs/category-rules.md` (template in place) | Locked rules from CLAUDE.md only | Re-run the classifier tests and the eval after the examples are added to the prompt |
| Env: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | Albert | `.env.local` / Vercel project env (names in `.env.example`) | Local Supabase (`npm run db:start`) and its demo keys | `npx supabase db push` to the hosted project (see `supabase/README.md`), then `npm run test:rls` locally and a sign-in on the deployed site |
| Env: `ANTHROPIC_API_KEY`, `AI_MODEL` | Team lead | `.env.local` / Vercel project env | Not needed yet | Classification session and the accuracy eval |
| Env: `GOOGLE_PLACES_API_KEY`, `NEXT_PUBLIC_GOOGLE_MAPS_KEY` | Team lead | `.env.local` / Vercel project env | Not needed yet | Place lookup and Map tab sessions |
| Env: `CAPTURE_CODE_PEPPER`, `ADMIN_EMAILS` | Team lead | `.env.local` / Vercel project env | Not needed yet | Capture endpoint and admin/metrics sessions |
| Env: `NEXT_PUBLIC_SHORTCUT_URL` (iCloud link to the Save to Linko Shortcut) | Amanda | `.env.local` / Vercel project env | `/setup` step 2 shows "The Shortcut link is not set up yet" | Set the variable and redeploy; open `/setup` on an iPhone |
| Google OAuth client (client ID and secret) and Supabase redirect URLs | Albert | Google Cloud Console + Supabase dashboard (steps in CLAUDE.md "Google sign-in setup"); locally `SUPABASE_AUTH_EXTERNAL_GOOGLE_*` | Password sessions in tests; sign-in button verified up to the Supabase authorize redirect | Sign in with Google on localhost and on Vercel; confirm landing on `/setup` |
