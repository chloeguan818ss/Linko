# Linko — team brief for Claude sessions

@AGENTS.md

Read this whole file before doing anything. It is the source of truth for every session.

## Product

People save places and ideas from social media but can't find them again when they have free time, so most saves never get used. Linko v1 is one loop: share a post from Instagram or TikTok with an iOS Shortcut -> our server reads the link -> AI sorts it -> it is stored -> the member finds it again on a mobile-first website (search, map, Things to Learn). Users are the 5 team members plus 3 to 5 invited testers. It is not a public app.

## Locked decisions

- Categories: place, learn, other. Food with an address is a place. A recipe is learn. "Food" is a subcategory, never a category.
- Two layers (team decision 2026-11-26): the category is decided first, then a subcategory from that category's own list only:
  - place: food, cafe, shopping, activity, outdoors, event, other
  - learn: recipe, tutorial, tip, book_show, other
  - other: inspiration, other
- Home screen is Recent Saves with a search box. Map and Things to Learn are tabs.
- Capture, two ways (lead decision 2026-11-29: the paste box is the main way for the demo, the Shortcut is optional):
  - Paste a link in the "Add a post" box on the Saves screen -> POST /api/items {link, note?}, member from the session.
  - iOS Shortcut -> POST /api/capture with JSON {link, code, note}. "code" is a private per-member code. "note" is optional.
  Both go through `saveLink()` in `src/lib/capture/save-link.ts` (same validation, rate limit, dedupe and processing).
- Sources in v1: Instagram and TikTok. Any other link is stored with source_app = other and capture_status = needs_input.
- "Plan a day" is in v1 (lead decision 2026-11-29, replacing the earlier "no plan in v1"): a simple rules-based planner on the Plan tab. No saved preferences or plan history yet; nothing about a plan is stored.
- Stay within platform rules: never log in to a platform, never scrape logged-in pages, never download videos.

The category and subcategory lists, and which subcategory sits under which category (`SUBCATEGORIES_BY_CATEGORY`, `isValidPair`), live in code at `src/lib/taxonomy.ts`. Their descriptions and examples live in `docs/category-rules.md`.

## Stack

Next.js (App Router, TypeScript, Tailwind) deployed on Vercel. Supabase for Postgres and Google sign-in. Claude API for classification. Google Places API (New) and Google Maps JavaScript API. Vitest for unit tests, Playwright for one end-to-end test.

Note: this repo uses Next.js 16. Its APIs differ from older versions; check `node_modules/next/dist/docs/` before writing Next-specific code (see AGENTS.md).

## Success numbers (the app must make these measurable)

- A share is sorted and visible in under 60 seconds.
- AI category accuracy 85% or higher.
- Weekend retrieval above 42%: saves opened on a Saturday or Sunday divided by saves.

## Rules

- Secrets only come from environment variables. Never print or commit one. Only `.env.example` is tracked; every other `.env*` file is git-ignored.
- Keep it simple: no state library, no ORM, no extra services.
- Team-facing text and all UI copy are in English.
- Do not modify `legacy/`, `eval/` or `design/` contents uploaded by team members. Read them, use them, but leave them as they are.

## Commands

Requires Node 20.9+ (CI uses Node 22).

```bash
npm install          # install dependencies
cp .env.example .env.local   # then fill in values (never commit)
npm run dev          # dev server on http://localhost:3000
npm run build        # production build
npm run lint         # ESLint
npm run typecheck    # generate Next route types, then tsc --noEmit
npm test             # Vitest unit tests (src/**/*.test.ts)
npm run db:start     # local Supabase in Docker (applies supabase/migrations)
npm run db:reset     # re-apply all migrations to an empty local database
npm run db:types     # regenerate src/lib/database.types.ts from the local database
npm run test:rls     # RLS integration test against local Supabase
npm run test:integration  # all integration tests (tests/integration) against local Supabase
npm run smoke:capture -- <url>  # real fetch of an Instagram/TikTok link, prints what was read
npm run eval         # category accuracy eval: eval/labeled_saves.csv -> eval/report.md (real capture + AI)
npm run seed:dev     # 12 realistic saves for the most recently signed-in local user (or -- --email you@x)
npm run screenshots  # 390 px screenshots of every screen into docs/screens/ (needs db:start + dev server)
npm run verify:prod -- <base-url> <capture-code>  # deployed check: one Instagram + one TikTok save ready in < 60 s
npm run test:e2e     # Playwright end-to-end test (starts the dev server itself; needs db:start)
                     # first run: npx playwright install chromium
                     # or set PLAYWRIGHT_CHROMIUM_PATH to an existing Chromium binary
```

CI (`.github/workflows/ci.yml`) runs lint, typecheck and unit tests on every pull request. Integration tests need Docker and are run by hand.

Database: schema changes only through `supabase/migrations/` (see `supabase/README.md`). Every table has RLS with owner-only policies. The service role key is used only in server code.

Health check: `GET /api/health` returns `{"ok": true}`.

## Environment variables

Listed in `.env.example`: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY, ANTHROPIC_API_KEY, AI_MODEL, GOOGLE_PLACES_API_KEY, CRON_SECRET, NEXT_PUBLIC_GOOGLE_MAPS_KEY, NEXT_PUBLIC_GOOGLE_MAP_ID, CAPTURE_CODE_PEPPER, NEXT_PUBLIC_SHORTCUT_URL, ALLOWED_EMAILS, ADMIN_EMAILS, and (local Supabase only) SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID / SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET. Only `NEXT_PUBLIC_*` values may reach the browser. Production setup: `docs/deploy.md`.

## Auth and capture codes

- Google sign-in through Supabase Auth with cookie sessions (`@supabase/ssr`). `src/proxy.ts` refreshes the session and redirects signed-out visitors to `/login`. Public paths are listed in `src/lib/supabase/public-paths.ts`: `/login`, `/auth/callback`, `/api/capture` (and `/api/capture/status`, both authenticated by the capture code), `/api/health`, `/api/cron` (CRON_SECRET), `/manifest.webmanifest`, `/invite-only`.
- Invite-only (`src/lib/access.ts`): `ALLOWED_EMAILS` (emails, or `@domain`) plus `ADMIN_EMAILS`. Empty list = admins only in production, everyone in development. Enforced in `src/proxy.ts` (signs out, sends to `/invite-only`), `/auth/callback` (a brand-new uninvited account is deleted, so it has no profiles row) and `/api/capture` (403 for a removed member's code).
- Supabase clients in `src/lib/supabase/`: `client.ts` (browser), `server.ts` (user's cookies, RLS applies), `admin.ts` (service role, bypasses RLS, server only; `server-only` import plus `admin-import.test.ts` stop it reaching the browser).
- Capture code: 12 characters from an alphabet without 0, O, 1, l, I, shown as `xxxx-xxxx-xxxx`, case-sensitive. Only `sha256(CAPTURE_CODE_PEPPER + code)` is stored. `findUserByCaptureCode()` lives in `src/lib/capture-code-store.ts`. Changing the pepper invalidates every code.

### Google sign-in setup (a person must do this; it cannot be done from code)

Google Cloud Console > APIs & Services:
1. OAuth consent screen: External, app name "Linko", add the team and testers as test users (the app stays in Testing; it is not public).
2. Credentials > Create OAuth client ID > Web application.
   - Authorized JavaScript origins: `http://localhost:3000` and the Vercel URL (for example `https://linko.vercel.app`).
   - Authorized redirect URIs (these point at Supabase, not at Next.js):
     - `https://<project-ref>.supabase.co/auth/v1/callback` (hosted)
     - `http://127.0.0.1:54321/auth/v1/callback` (local Supabase)

Supabase dashboard (hosted project):
1. Authentication > Sign In / Providers > Google: enable, paste the client ID and secret.
2. Authentication > URL Configuration: Site URL = the Vercel URL; Redirect URLs = `https://<vercel-url>/auth/callback` and `http://localhost:3000/auth/callback`.

Local: put the same client ID and secret in your shell (`export SUPABASE_AUTH_EXTERNAL_GOOGLE_CLIENT_ID=...` and `SUPABASE_AUTH_EXTERNAL_GOOGLE_SECRET=...`), run `npm run db:stop && npm run db:start`, fill `.env.local` from `npx supabase status` plus a long random `CAPTURE_CODE_PEPPER`, then `npm run dev` and open http://localhost:3000.

## Capture

- `saveLink(db, userId, link, note)` (`src/lib/capture/save-link.ts`): validates the link, rate-limits (60/hour), dedupes on `(user, source_app, post_id)`, inserts a `processing` row and answers at once; the post is read after the response with `after()`.
- `POST /api/capture` (`src/app/api/capture/route.ts`, the Shortcut): finds the member by code, checks the invite, then `saveLink`.
- `POST /api/items` (`src/app/api/items/route.ts`, the paste box `src/app/(app)/paste-link.tsx`): member from the session (signed out -> 401 from the proxy), invite checked, then `saveLink`.
- After Google sign-in everyone lands on `/` (the paste box); `/setup` (capture code + Shortcut) is optional and reached from the menu.
- `processItem(id)` (`src/lib/capture/process-item.ts`) is a list of named steps (`PIPELINE`). Add new steps there (classify, place lookup). A failed read is `needs_input`, never a server error; an exception is `failed` with the step name and message.
- How Linko asks Instagram/TikTok for a post is decided in ONE function: `previewRequestHeaders()` in `src/lib/capture/preview-request.ts` (link-preview bot user agent, public og: tags only).
- All outbound fetches of user-supplied URLs go through `safeFetch` (`src/lib/capture/safe-fetch.ts`): http(s) only, no private/local addresses (checked at connect time, every redirect), max 5 redirects, 2 MB, 8 s.
- `saved_items_view` (and `effectiveStatus()` in TS) shows rows stuck in `processing` for over 2 minutes as `needs_input`. Read lists from the view.
- Shortcut setup: `docs/shortcut.md`.

## AI classification

- `classifyItem()` in `src/lib/ai/classify.ts`: Claude Messages API via `@anthropic-ai/sdk`, model from `AI_MODEL`, cover image (under 4 MB, fetched through `safeFetch`) plus text, structured output from a zod schema (`src/lib/ai/schema.ts`), validated again with zod, one retry, then the step fails. Logs model, latency and tokens only.
- Model: the team uses `AI_MODEL=claude-haiku-5-5` (decision 2026-11-28).
- No `temperature`: current Claude models reject sampling parameters with a 400. Consistency comes from the fixed prompt and the output schema; `effort: "low"`.
- The two-layer Categories table (a description and an example per category and per subcategory), the tiebreak rules and the borderline examples are read from `docs/category-rules.md` at run time (built-in copy in `src/lib/ai/prompt.ts` for anything the file lacks or if it is missing). The lead edits that file, not code, then reruns `npm run eval`.
- The prompt lists each category with only its own subcategories and tells the model to decide the category first. A subcategory outside its category is asked again once; if the second answer still mismatches, the category is kept and the subcategory becomes `other` (logged as `subcategory_fallback`). The "Wrong category" picker offers only the chosen category's subcategories.
- The `classify` step runs after `read_link` in `processItem`. Without `ANTHROPIC_API_KEY` (or `ANTHROPIC_AUTH_TOKEN`) and `AI_MODEL` it is skipped and items end `ready` from capture alone. `ai_category` is written once (the AI's first answer); a category the member confirmed is never overwritten.

## Places (Google Places API New)

- `src/lib/places.ts` (server only): `findPlace`/`searchPlaces` (Text Search, top 3), `getPlaceLocation` (Place Details, id + location), `getPlaceDetails` (live address, price level, current opening hours; cached in memory 1 hour). Key: `GOOGLE_PLACES_API_KEY`.
- **What is stored (team decision 2026-11-17, from Google's Places policies):** `google_place_id` indefinitely; `latitude`/`longitude` with `place_fetched_at`, refreshed before and deleted after 30 days by the daily job `GET /api/cron/places` (`vercel.json`, `CRON_SECRET`). Google's names, addresses, price levels and opening hours are never stored; they are fetched live. `place_name` is the AI's/member's text, not Google's. The `address`/`price_level` columns are only for values a member types.
- **Cost:** Text Search asks only for `places.id,places.displayName,places.formattedAddress,places.location` (Text Search Pro: 5,000 free/month, then $32 per 1,000). Adding `priceLevel` would make every search Text Search Enterprise (1,000 free, $35 per 1,000). Confirm/refresh use Place Details `id,location` (Essentials: 10,000 free, $5 per 1,000). Live details with opening hours are Place Details Enterprise (1,000 free, $20 per 1,000). Prices as listed on Google's pricing page on 2026-11-17, lowest volume band.
- Daily cap: 300 Places calls per America/Los_Angeles day across all instances (`use_places_call` in Postgres). Capped lookups leave the item `ready` with no location ("Needs a location"); the daily job retries them.
- **Several places per save (v1/16, migration `20261203090000_item_places.sql`):** `item_places` holds one row per place or activity in a post (`name`, `activity`, `when_text`, `location_hint`, `added_by` ai/member, plus the Google fields above per place). It is where locations live. `saved_items.place_name/google_place_id/latitude/longitude/place_fetched_at/place_lookup_at/location_confirmed` are a trigger-kept copy of the FIRST place, and `place_names` (every place's name and activity) is in `search_tsv`, so cards, metrics, eval and search work unchanged. Members may edit `name/activity/when_text` and delete rows (RLS + column grants); rows are inserted only by the server.
- The AI returns `places` (up to 10, each with name, activity, when, location_hint); `classify` writes them with `savePlaces()` (keeps places the member added or confirmed, replaces the AI's other ones). `locate` (only `category = place`) looks up every place with no match and no earlier lookup, in parallel.
- Owner routes: `GET /api/items/[id]/place-candidates?place=<id>` and `POST ... {q, place_id?}` (pasted text and Google Maps links are turned into a name by `src/lib/place-query.ts`; only `maps.app.goo.gl`/`goo.gl/maps` short links are fetched), `POST /api/items/[id]/places {google_place_id, name, activity?, when?}` (add; name is the member's text, never Google's), `POST /api/items/[id]/places/[placeId]/confirm` (`{}` = Confirm location: accept Linko's match, no Google call; `{google_place_id}` = Change location), `GET /api/items/[id]/places/[placeId]/details` (live).
- `saved_items_view.needs_location` = a place save with no places, or any place without coordinates; `place_count` = number of places.

## Website (screens)

- Routes in `src/app/(app)/`: `/` Saves (search + Recent Saves), `/items/[id]` detail, `/map`, `/learn`, `/plan`; shared header menu (Setup, Report a problem, Sign out) and bottom tab bar (Saves, Map, Learn, Plan). `/setup` and `/login` sit outside that layout.
- Plan a day (`/plan`, `POST /api/plan`, logic in `src/lib/plan/planner.ts`, pure and tested): inputs are day, start (typed area geocoded with Text Search, or the phone's location), travel mode and a time window. Candidates are the places (`item_places`) of the member's `place` saves with coordinates, not done or dismissed, the 15 nearest to the start (`src/lib/plan/load.ts`), with live names, addresses and opening periods from Place Details (never stored). Rules: food only at lunch (11:30-14:00) or dinner (17:30-20:30), one each, a stop kept free for each meal still due; at most one cafe; everything else outside meal windows; next stop = nearest that fits; open for the whole visit; one leg at most 45 min by car, 60 transit, 30 bike, 25 walking (travel estimated from distance: straight line x 1.3, driving 25 km/h for the first 4 km then 60 km/h, transit 16 then 28 km/h after 3 km, plus a fixed overhead); at most 5 stops. Places left out are listed with a reason. Output: timed stops, a Google Maps directions link (Maps URLs format) and "Copy as list".
- All data is read with the member's own Supabase client (browser `src/lib/supabase/client.ts`, server `server.ts`), so RLS applies. Lists read `saved_items_view`.
- Search: `search_saved_items(q)` in Postgres (migration `20261117120000_search.sql`): every word becomes a prefix match (`cream pu` -> `'cream':* & 'pu':*`) on `search_tsv`, ranked, 50 rows, security invoker.
- Opening a detail screen records one `item_opens` row and `last_opened_at` per visit (client effect guarded by a ref; a reload is a new visit). Weekend retrieval is computed from `item_opens`.
- Embeds: TikTok Embed Player `https://www.tiktok.com/player/v1/{id}` (ready on its `onPlayerReady` postMessage); Instagram standard embed (blockquote + `instagram.com/embed.js`). Not ready in 4 s or another source -> saved card with "Open original".
- Map: Maps JavaScript API (`NEXT_PUBLIC_GOOGLE_MAPS_KEY`, advanced markers with `NEXT_PUBLIC_GOOGLE_MAP_ID`, falls back to Google's test-only `DEMO_MAP_ID`). One pin per confirmed place (`item_places`), so a list post gets several pins; centered on San Diego when there are none.
- Item detail "Places": one card per place. Linko's unconfirmed match -> Confirm location (one tap) + Change location (search); confirmed -> Directions + Change location; no match -> Find location. Edit name or time, Remove, "+ Add a place" (with optional activity and time). The search box takes typed or pasted text and has a Paste button.
- Style: `design/` was empty, so plain grayscale + one accent (`--color-accent`, teal) in `src/app/globals.css`; no dark theme yet. Tap targets >= 44 px. Screenshots for review: `docs/screens/`.
- "Try again" on a needs-input save writes the member's text to `caption` (or `user_note` if there is a caption) and reprocesses; `read_link` never overwrites member text with an empty read and lets classify run on it.

## Metrics

- `/admin/metrics` and `/admin/metrics/csv`: only signed-in users whose email is in `ADMIN_EMAILS` (checked on the server, `src/lib/admin.ts`); everyone else gets 404. Read with the admin client, counts only (`src/lib/metrics/load.ts` selects no titles, captions, links, images or notes).
- Definitions (Albert owns them): `docs/metrics.md`. Code: `src/lib/metrics/compute.ts` (pure; weeks Monday-Sunday America/Los_Angeles, member-local days for weekends and low-save flags); its fixture test holds hand-computed values. Change a definition there and in the doc together.
- `saved_items.ready_at` is set by `processItem` the first time a save becomes ready; `bug_reports.resolved_at` marks a report closed.

## Release (v1/09)

- Members cannot insert saves (only `/api/capture` does, as the server), cannot write `google_place_id`/`latitude`/`longitude`/`location_confirmed` (only confirm-location), cannot choose or change an open's `opened_at`, and cannot resolve bug reports (migration `20261117140000_release_hardening.sql`).
- `processItem` never leaves a row in `processing`: load retry, a 45 s pipeline deadline (`PIPELINE_DEADLINE_MS`) that marks the step failed, a crash wrapper in `runProcessItem`, Claude client timeout 15 s with 1 retry. `/api/capture` and reprocess have `maxDuration = 60`; reprocess answers 409 while a save is still processing.
- Daily Vercel crons (`vercel.json`): `/api/cron/places` and `/api/health` (one database query; keeps a free Supabase project from pausing).
- Full pipeline test: `tests/integration/pipeline.test.ts` (route + real database; link fetch, Claude and Places mocked).

## MISSING INPUTS RULE

Team members are still uploading their work. A missing input never stops a session. When something a session expects is not there:
1. Reserve its slot: create the expected folder or file with a short README or template saying what belongs there, who owns it and the exact file names and format expected. Reserved slots: legacy/ (Amanda: capture.py, test_server.py), eval/labeled_saves.csv (Melia: url, category, subcategory), design/ (Deborah: PNG exports of her screens), docs/category-rules.md (Chloe: borderline examples), and any environment variable that is not set.
2. Build everything else normally, using the fallback described in the prompt, and keep the code path that will use the missing input in place so that dropping the file in later needs no code change (or one clearly marked change).
3. Record it in MISSING.md at the repo root, one row per item: what is missing, owner, the reserved path, what was used instead, and what to rerun once it arrives. Remove a row when its item arrives and has been used.
4. End every session's report with the current contents of MISSING.md, so the lead knows exactly what is still waiting and where it goes.

## Build log

Each session appends one entry: date, branch, what it built, what it left open.

### 2026-11-17 — v1/01-scaffold

Built:
- Next.js 16 (App Router, TypeScript, Tailwind 4) scaffold at the repo root, ESLint, Vitest, Playwright.
- Placeholder home page ("Linko") and `GET /api/health` -> `{ok: true}`.
- `src/lib/taxonomy.ts`: locked category/subcategory lists with type guards and tests.
- `.env.example` with all nine variables; `.env*` git-ignored except `.env.example`.
- GitHub Actions CI: lint, typecheck, unit tests on every pull request.
- Reserved slots for missing inputs (legacy/, eval/, design/, docs/category-rules.md) and MISSING.md.
- One Playwright smoke test (`e2e/smoke.spec.ts`), not run in CI.

Left open:
- Nothing from the team had been uploaded yet (the repo was empty); see MISSING.md.
- No Supabase schema, auth, capture endpoint, classification, Places lookup or UI tabs yet.
- No environment variables are set anywhere yet; Vercel project not linked from this session.
- The Playwright smoke test is a placeholder for the real capture-to-visible end-to-end test.

### 2026-11-17 — v1/02-database

Built:
- Supabase CLI (dev dependency) and `supabase/config.toml` for local development.
- Migration `20261117080000_initial_schema.sql`: `profiles`, `saved_items`, `item_opens`, `bug_reports` as specified; drops draft tables of the same names first.
- Unique index on `(user_id, source_app, post_id)` where `post_id` is not null; generated `search_tsv` column (title, place_name, topic, summary, user_note, search_keywords, caption; `simple` config) with a GIN index; index on `(user_id, saved_at desc)`.
- Triggers: new auth user -> `profiles` row (display_name from Google `full_name`/`name`, else email prefix); `updated_at` kept current on `saved_items`.
- RLS on all four tables with owner-only select/insert/update/delete; nothing for anon. Extra: column grants so a signed-in user cannot write `capture_code_hash` or `ai_category`, and `item_opens` inserts require the item to be the user's own.
- `src/lib/database.types.ts` generated with `supabase gen types` from the local database.
- `npm run test:rls` (Vitest, `tests/integration/rls.test.ts`) against local Supabase; `supabase/README.md` with push and rollback steps for Albert.

Left open:
- Migrations not yet pushed to the hosted project (Albert; needs the project ref and database password).
- `database.types.ts` is unformatted CLI output (no formatter added).
- Integration tests are not in CI (they need Docker and a local Supabase).

### 2026-11-17 — v1/03-auth

Built:
- Google sign-in via Supabase Auth with cookie sessions: `/login`, `/auth/callback` (PKCE code exchange), `POST /auth/signout`. `src/proxy.ts` (Next 16's renamed middleware) guards every page except the public paths; signed-out API calls get 401 JSON.
- `src/lib/supabase/{client,server,admin}.ts`; the admin client imports `server-only` and `admin-import.test.ts` fails if any "use client" file reaches it, directly or transitively.
- Capture codes (`src/lib/capture-code.ts`, `src/lib/capture-code-store.ts`): generation, normalization, sha256 with pepper, `findUserByCaptureCode`. Server function `createCaptureCode` writes the hash with the admin client (signed-in users cannot write that column).
- `/setup`: 4 steps (generate/reset code shown once with Copy, Shortcut link from `NEXT_PUBLIC_SHORTCUT_URL`, live first-save status polling every 3 s, Add to Home Screen). After sign-in: no code -> `/setup`, else `/`.
- Turned off the scaffold's `cacheComponents`/`partialPrefetching`: every page reads cookies.
- Local Supabase config: Google provider from env vars, redirect URLs for localhost.

Left open:
- Real Google sign-in not exercised (no OAuth client yet; Google not reachable from the build environment). The flow was checked up to the Supabase authorize redirect, and the signed-in part with an injected session.
- Home page is still a placeholder (Recent Saves comes later).

### 2026-11-17 — v1/04-capture

Built:
- `legacy/` was still empty, so capture was built from the brief's description of Amanda's findings, not ported from her code.
- `POST /api/capture`: 400 (missing/invalid input, no URL), 401 (unknown code), 429 (60/hour), duplicate -> existing id with "Already in Linko", else insert `processing` and `{ok, id, message: "Saved to Linko"}`; reading continues in `after()`. Non-Instagram/TikTok links: `source_app other`, `needs_input` "unsupported source" (Xiaohongshu is recognized but stored as other).
- Link reading (`src/lib/capture/`): first-URL extraction, tracking removal, app detection, post id and TikTok handle parsing, short-link following, og: tag parsing (Instagram: author, handle, caption, image, post id; TikTok: author, image, no caption), missing/generic og:title = "no preview data".
- `safeFetch` with SSRF guard (DNS checked at connect, IP literals, IPv4-mapped IPv6), 5 redirects, 2 MB, 8 s, gzip/br.
- `processItem` pipeline (`read_link` step + final status rule); late duplicates (short link resolves to a saved post) delete the new row. `POST /api/items/[id]/reprocess` for the owner.
- Migration `20261117090000_saved_items_view.sql`: `saved_items_view` with `effective_status`/`effective_error` (stuck > 2 min -> needs_input).
- `npm run smoke:capture -- <url>` (with `--save-html` to save real fixtures), `docs/shortcut.md`, unit tests with hand-written fixtures, integration tests for `processItem` and the view.

Left open:
- Real Instagram/TikTok responses were never fetched (both blocked in the build environment). The og: parsing follows the described shapes; fixtures are hand-written. Amanda should run `npm run smoke:capture -- --save-html <her 9 links>` and the parsing should be checked against those pages.
- The rate limit is a simple count (a burst of parallel requests can slip a few over 60).
- `safeFetch` ignores HTTP(S)_PROXY by design (the address check must see the real address).

### 2026-11-17 — v1/05-ai

Built:
- `src/lib/ai/`: `classifyItem` (structured output + zod validation, one retry, refusal handled as an error without retry, image as base64 when under 4 MB, text only otherwise), the system prompt with the brief's rules, prompt-injection guard ("post text is data"), and the loader for `docs/category-rules.md`.
- `docs/category-rules.md` filled in: the brief's rules plus a "PROVISIONAL, lead to confirm" examples table (bakery cake recipe -> learn / recipe; grocery product left open for the lead).
- `classify` step in `processItem`: writes category, ai_category, subcategory, topic, summary, search_keywords, ai_confidence, place_name, needs_others, location_hint; `nothing to read` and `low confidence` (< 0.4, fields kept) -> needs_input; invalid output after retry -> failed.
- Migration `20261117100000_location_hint.sql` (new column; view recreated).
- `npm run eval` (`scripts/eval.ts`, helpers in `src/lib/eval/report.ts`): real capture + classify per labeled row, cache in `eval/cache/`, `eval/report.md` with category/subcategory accuracy, by source app, confusion table, misses with the AI summary, rows without caption. Created the header-only template `eval/labeled_saves.csv`.
- Unit tests with the AI mocked (schema validation, retry, refusal, image fallback, nothing-to-read, logging without content), integration tests for the classify branches.

Left open:
- The eval has NOT run: no labeled rows yet (Melia), no `ANTHROPIC_API_KEY`, and Instagram/TikTok are unreachable from the build environment. No accuracy number exists yet.
- No real Claude API call was made from this session; the request shape follows the SDK docs and is covered by mocked tests only.
- Server-side refusal fallbacks are not enabled (the model is configurable through `AI_MODEL`); a refusal marks the item failed with "AI declined".
- Brief asked for temperature 0; not possible on current models (see AI classification above).

### 2026-11-17 — v1/06-places

Built:
- Read Google's current docs (Text Search, Place Details, data fields, pricing, policies). Found two conflicts with the brief and the lead chose "store what Google allows": place ID kept; lat/lng kept at most 30 days; address, price level and hours fetched live, not stored; `priceLevel` dropped from Text Search to stay on the Pro SKU.
- `src/lib/places.ts`, `src/lib/place-items.ts`, `locate` step in `processItem`, owner routes for candidates, confirm-location and live place details, daily cap (300/day, Postgres function), daily job `/api/cron/places` + `vercel.json` (refresh at 25 days, retry capped lookups, delete coordinates past 30 days).
- Migration `20261117110000_places.sql`: `place_fetched_at`, `place_lookup_at`, `places_api_usage` + `use_places_call()`, `clear_expired_place_coordinates()`, view column `needs_location`.
- `npm run eval` report: rows labeled place -> how many got a place_name, and how many of those got a Google match (needs `GOOGLE_PLACES_API_KEY`; cached; only the match flag is cached). The script now runs with `--conditions=react-server` so server-only modules load.
- Tests with the Places API mocked: clean match, no results, no place_name, not a place, cap reached, errors, details cache, confirm rejecting another member's item, candidates, cron refresh/delete.
- New personal cloud environment "linko" for this repo (allows developers.google.com and places.googleapis.com).
- Fixed a build warning from v1/05: `docs/category-rules.md` is now explicitly shipped with every API route (`outputFileTracingIncludes` in `next.config.ts`); before, Vercel might have deployed without it and the AI would silently have used only the built-in rules.

Left open:
- No real Places lookup was run: no `GOOGLE_PLACES_API_KEY` in the build environment. The request reached Google and was refused only for the (fake) key.
- Vercel Cron's `Authorization: Bearer CRON_SECRET` convention and the `vercel.json` "crons" format are from memory; vercel.com was not reachable to re-check. Verify after the first deploy (Vercel dashboard > Cron Jobs) or call the route by hand with the header.
- Showing Google data requires Google attribution (Google logo when shown without a Google Map). The UI sessions must add it.
- No UI yet for "Needs a location", choosing a candidate, or the detail screen.

### 2026-11-17 — v1/07-website

Built:
- `design/` was still empty: screens built from the brief in plain grayscale with one teal accent.
- Saves (home) with live search (debounced), filter chips, skeleton cards and 5 s refresh while processing, "Needs input" badges, loading/empty/error states (empty tells a new member to finish /setup).
- Item detail: TikTok/Instagram embeds with 4 s fallback to the saved card (embed docs checked on developers.tiktok.com and developers.facebook.com), summary, Wrong category / Looks right (never touches ai_category), editable note, original link, place section (live address and today's hours, Confirm location with up to 3 candidates and a search box, Directions disabled until confirmed), needs-input box with Try again, Mark done, Delete with confirm, one open recorded per visit.
- Map with confirmed pins, fit to pins or San Diego, "Needs a location (n)" strip; Learn grouped by subcategory with Want to / In progress / Done.
- Header menu (Setup, Report a problem -> bug_reports with the page, Sign out), web app manifest + icons (standalone).
- Migration `20261117120000_search.sql` (`prefix_tsquery`, `search_saved_items`).
- `read_link` change: member-supplied text survives a failed read and is classified.
- `npm run seed:dev` (12 saves), `npm run screenshots` -> `docs/screens/` (9 screenshots at 390 px), shared seed data `scripts/seed-data.ts`.
- Tests: component tests for search and the wrong-category flow (jsdom + Testing Library), search SQL integration tests ("cream puffs", "cream pu", "chicken rice", other members excluded), one Playwright test (search -> open records exactly one open -> category change persists, ai_category unchanged). The Playwright test replaced the scaffold's smoke test.
- New hosts on the "linko" environment: developers.tiktok.com, developers.facebook.com (docs only).

Left open:
- Embeds, the real map and live place details were not seen working: Instagram, TikTok and Google are unreachable from the build environment and no Maps/Places keys are set. The fallbacks were seen working.
- Instagram embed uses `data-instgrm-version="14"`; Meta's page did not state the current version.
- Google attribution: place details show the text "Place details from Google"; Google's guidelines ask for the Google logo when Places data is shown without a Google Map. Add the official logo asset.
- Weekend retrieval metric: the data is recorded (`item_opens`), the admin/metrics page is not built yet.
- No dark theme; the `dark:` classes on /login and /setup are inert.

### 2026-11-17 — v1/08-metrics

Built:
- `/admin/metrics` (admins from `ADMIN_EMAILS`, else 404): team-by-week table and a per-member table for the chosen week with saves, days under 3 saves (from Nov 19), weekend retrieval vs 42%, AI accuracy among confirmed saves plus the unconfirmed count, speed median/p90, capture health by source with the top 5 errors, place matching; "Download CSV" (`/admin/metrics/csv`); open bug reports with a Resolved button.
- `src/lib/metrics/` (pure computation, timezone helpers without a library, CSV), `src/lib/admin.ts`, `docs/metrics.md`.
- Migration `20261117130000_metrics.sql`: `saved_items.ready_at`, `bug_reports.resolved_at`; view and search function recreated to include `ready_at`. `processItem` sets `ready_at` once.
- Tests: fixture with two members (Los Angeles and New York) over two weeks, every number hand-computed in the test, including a weekday-only open (not counted), a corrected category (lowers accuracy), and opens that are weekend in one timezone but not the other; deliberate bugs (LA time for everyone, counting any open) make it fail. CSV and admin-email tests; `ready_at` integration test; Playwright test that a non-admin gets 404 on the page and the CSV.
- `seed:dev` now also adds `ready_at`, last weekend's opens (never before a save existed) and a seed bug report.

Left open:
- Speed has no history before this migration (`ready_at` null on older saves).
- Each save is attributed to the week of `saved_at` for accuracy, speed, capture health and place matching; a correction made weeks later changes that older week's accuracy.
- Weekend retrieval for the current week shows "weekend not reached" until Saturday, and "(so far)" during the weekend.

### 2026-11-17 — v1/09-release

Built:
- Invite-only access (`ALLOWED_EMAILS`): proxy signs out uninvited sessions and shows `/invite-only`; `/auth/callback` deletes a brand-new uninvited account (no profiles row); `/api/capture` refuses a removed member's code (403).
- Outsider review, found and fixed:
  1. Members could insert their own `saved_items` through the public API with any column (`ai_category`, `ready_at`, `capture_status`), forging accuracy and speed. Fixed: insert revoked (only the server inserts).
  2. Members could write `google_place_id`, `latitude`, `longitude`, `location_confirmed` directly, bypassing confirm-location (no Google check, no `place_fetched_at`, so coordinates would never expire under the 30-day rule). Fixed: those columns revoked.
  3. Members could set `item_opens.opened_at` on insert or update, forging weekend retrieval. Fixed: only `saved_item_id` insertable, no updates.
  4. Members could set `bug_reports.resolved_at`/`created_at` and edit reports. Fixed: only `page` and `message` insertable; message length capped at 4000.
  5. The member-typed place search went into the URL (`?q=`), which lands in request logs. Fixed: typed searches are POSTed.
  6. A save could stay in `processing` for good: a failed row load, a crash before the pipeline (e.g. missing env var), a function killed by the platform time limit, or the Claude SDK's 10-minute default timeout. Fixed: load retry, 45 s deadline that marks the step failed, crash wrapper, Claude timeout 15 s / 1 retry, `maxDuration = 60`.
  7. Reprocess could be called repeatedly while a save was processing, each run calling the Claude API. Fixed: 409 while processing.
  8. The production build failed when `NEXT_PUBLIC_SUPABASE_*` were missing at build time (the Saves screen created its client during prerender). Fixed: client created on first use; the build now passes with and without environment variables.
  Checked and found fine: the service-role client is only reachable from server files (`server-only` + test), every item route checks the owner through RLS before using the service role, the admin pages check `ADMIN_EMAILS` on the server, logs carry ids, statuses, timings and error codes only (no codes, keys or post content).
- Full pipeline test (route + local database, link fetch / Claude / Places mocked): ready with category, summary, keywords and place id; same share twice = one row; unreadable link -> needs_input; AI error -> failed; Places error -> ready without location; removed member -> 403.
- `/api/health` runs one database query; daily Vercel crons for it and for places; `maxDuration = 60` on capture and reprocess.
- `POST /api/capture/status` (capture-code authenticated, own saves only) and `npm run verify:prod`. Run against the local server only: both saves ended `needs_input` because Instagram and TikTok are unreachable from the build environment; no deployed URL existed.
- `docs/deploy.md`, `docs/TESTING.md`, README rewritten.

Known limits (all sessions):
- Not yet deployed: no Vercel project, domain, hosted migrations or production keys; `verify:prod` has never run against a deployment.
- Instagram, TikTok, Google Places, Google Maps and the Claude API were never reached from the build environment. Link parsing uses hand-written fixtures; AI and Places are tested with mocks only; embeds and the real map were never seen. The accuracy eval has never run (no labeled rows, no key): there is no accuracy number yet.
- Reading posts relies on public link previews (a link-preview user agent); Instagram/TikTok can stop serving them at any time. Private, deleted or age-restricted posts cannot be read. TikTok previews have no caption.
- Only Instagram and TikTok are read; other links need the member to describe them.
- Real Google sign-in has not been exercised end to end (no OAuth client yet).
- AI: no temperature control on current models; refusals mark the save failed (no fallback model); the category rules' borderline examples are provisional until Chloe confirms them.
- Places: coordinates are kept at most 30 days and refreshed by the daily job; addresses, prices and hours are fetched live and need `GOOGLE_PLACES_API_KEY`; 300 Places calls a day, after which saves wait for the next day's job. Google attribution is text, not the official logo.
- Vercel details written from memory (vercel.com unreachable): the cron `Authorization: Bearer CRON_SECRET` header, cron limits per plan, and whether the plan allows `maxDuration = 60`.
- Supabase free projects pause after a week without activity; the daily health cron should prevent it, unverified until deployed.
- Design is a grayscale placeholder (Deborah's designs not uploaded); no dark theme; Instagram embed version "14" unverified.
- Metrics: speed has no history before `ready_at` existed; corrections change the week the save was made; weekend retrieval for the current week is partial until Sunday ends; time-to-plan is measured by stopwatch, not by the app.
- Rate limit is a simple count (parallel bursts can exceed 60/hour slightly). Integration and end-to-end tests need Docker and are not in CI.
- A member removed from `ALLOWED_EMAILS` keeps their data (only signed out and blocked); delete them in Supabase if needed.

### 2026-11-25 — v1/10-legacy-check

Built:
- Compared Amanda's prototype (`legacy/capture.py`, `legacy/test_server.py`, merged in #10) with Linko's capture: `docs/capture-vs-legacy.md`. `test_server.py` is a manual Shortcut test server, so its behaviour became tests (`src/lib/capture/legacy-parity.test.ts`, pipeline test for `"notes"`).
- Fixed three differences: curly quotes around a shared link are stripped; the page is fetched with the clean link (tracking parameters such as `igsh` are no longer sent to the platform; `smoke:capture` does the same); `/api/capture` accepts `"notes"` as well as `"note"`.
- Removed the legacy row from MISSING.md.

Left open:
- Amanda saved 6 of the planned 9 live links (#11); the other 3 are not covered by live fixtures.

### 2026-11-26 — v1/11-two-layer-categories

Built:
- Two-layer categories (Chloe's decision): `SUBCATEGORIES_BY_CATEGORY` is now the rule, not a suggestion (`other` under `other` holds only inspiration and other), with `isValidPair` and `fitSubcategory` in `src/lib/taxonomy.ts`.
- `docs/category-rules.md` rewritten: a "Categories" table (category, subcategory, description, example), tiebreak rules, and the borderline examples confirmed by Chloe (the grocery question decided: store named -> place / shopping, no store -> other / inspiration). The provisional note is gone.
- Prompt (`src/lib/ai/prompt.ts`): reads the table (rows outside the taxonomy ignored, missing rows filled from the built-in copy), presents each category with its own subcategories and "decide the category first". `classifyItem` asks again once on a mismatched pair, then falls back to `other` inside the chosen category.
- "Wrong category" picker shows only the chosen category's subcategories (the "More" group is gone).
- Tests: taxonomy pairs, table parsing and fallback, prompt layout, retry and fallback on a mismatched pair, picker options.

Left open:
- Existing saves keep whatever pair they have; a save with a pair outside the table shows its subcategory as `other` in the picker. No database constraint on the pair (app-level only).
- Labels: `eval/labeled_saves.csv` now holds Melia's 30 checked labels, copied from her `eval/labeled_saves_completed.csv` (left as uploaded) with categories spelled `place`/`learn`/`other`. All 30 pairs fit the two-layer table. Row 9 (`https://www.tiktok.com/t/ZPLuLLG8L/`, buying pizza ingredients at Trader Joe's) is `place / shopping`, confirmed by Chloe on 2026-11-27; a tiebreak rule and borderline example now say mixed place-plus-purpose posts are sorted by the place, with the purpose in topic, summary and keywords. The labels row was removed from MISSING.md; the eval still needs `ANTHROPIC_API_KEY` and `AI_MODEL`.
- The new prompt has not been run against the real Claude API (no key in the build environment); rerun `npm run eval` once the labels and key are in place.


### 2026-11-28 — v1/12-status

Built:
- Merged #13 (capture vs prototype) and #15 (two-layer categories, decided category rules, Melia's labels in `eval/labeled_saves.csv`; supersedes #12).
- Checked the live site `https://linko-tawny.vercel.app`: `/api/health` -> `{"ok":true,"db":"ok"}` (Supabase configured, database reachable), `/login` 200, `/` redirects signed-out visitors, the v1/09 routes are deployed. `POST /api/capture` with a well-formed code -> **500** (crash in the code lookup: missing `CAPTURE_CODE_PEPPER` for Production, or hosted migrations missing). A malformed code gets 401 and a missing link 400 as expected.
- Lead decisions recorded: grayscale screens for the Thanksgiving test; `AI_MODEL=claude-haiku-5-5`.
- `docs/deploy.md`: live domain, "Testing locally against the live database", "If something fails". MISSING.md: environment rows the lead confirmed as set removed; open rows are the production sign-in redirect (Supabase admin), the live capture 500, and `verify:prod`.

Left open:
- Production sign-in: Supabase Site URL and redirect URL for the live domain need a Supabase admin (Albert).
- Live capture 500 (see MISSING.md). `verify:prod` not yet run against the live site.
- Added `linko-tawny.vercel.app` to the "linko" cloud environment's allowed hosts.

### 2026-11-29 — v1/13-paste-link

Built:
- "Add a post" box at the top of the Saves screen: paste an Instagram or TikTok link (or the share text around it), tap Save; it is read, sorted and located like a Shortcut save, and the list reloads. No Shortcut or capture code needed (lead's decision for the demo).
- `POST /api/items` (session-authenticated, invite-checked) and `saveLink()` shared with `/api/capture`, so both paths behave the same (validation, 60/hour, duplicates, `needs_input` for other sites).
- Sign-in now always lands on `/` instead of `/setup`; the empty state points to the paste box, with the Shortcut as optional.
- `docs/TESTING.md`: 1-minute setup with the paste box; Shortcut moved to optional.
- Tests: paste box (save, duplicate, error keeps the text, empty disabled), list reload after a save, updated empty state.

Left open:
- Integration tests (`npm run test:integration`) not rerun: Docker was not running in this environment. `/api/capture` now calls `saveLink`; its logic moved unchanged.
- Copying a link still needs Share > Copy link in Instagram/TikTok; the box does not read the clipboard by itself (browsers ask for permission).

### 2026-11-29 — v1/14-status

Built:
- Ran the integration tests (57/57, local Supabase) and Playwright (3/3) on #17 (paste box, shared `saveLink()`) before merging it; its own session had no Docker.
- Rechecked the live site after #17: `/api/health` ok; `POST /api/capture` with an unknown well-formed code now answers 401 (the 500 is gone: `CAPTURE_CODE_PEPPER` is set). Removed that row from MISSING.md.

Left open:
- `npm run verify:prod` against the live site (needs a capture code generated on the live site's `/setup`), and the Vercel dashboard checks (crons, `maxDuration`).
- No accuracy number yet: `npm run eval` has never run (needs `ANTHROPIC_API_KEY`, `AI_MODEL` and a network that reaches Instagram/TikTok, e.g. a laptop).
- Sign-in on the live domain is not verified from this environment (Google sign-in needs a browser).

### 2026-11-29 — v1/14-plan-a-day

Built:
- Plan tab (`/plan`): pick a day (today, tomorrow, the coming weekend), a way of getting around, a time window and a start (typed area or current location); Linko returns a timed plan of up to 5 saved places with meals at meal times, a Google Maps route link, "Copy as list", and "Not in this plan" with a reason for each place left out (too far, closed that day, meals already planned, plan full...).
- `src/lib/plan/planner.ts` (rules, travel estimates, opening-hours checks, Maps link), `src/lib/plan/load.ts` (candidates + live Google details), `POST /api/plan`. `getPlaceDetails` now also returns weekly opening `periods`.
- Tests: planner rules (full day with lunch and dinner, closed days, hours within the day, unknown hours, too far by mode, nearest next, one cafe, stop limit), hours past midnight and 24 h, time parsing, Maps link; loader (filters, nearest 15, live details); plan screen (request, timeline, route, left-out list, location start, errors, empty state); day options.

Left open:
- Travel times are estimates from straight-line distance, not Google directions; good enough to rank, not to promise arrival times.
- Only places with coordinates can be planned: list posts ("10 spots in SD") need Confirm location first.
- Preferences are not saved (asked each time); no plan history, so time-to-plan is still measured by stopwatch.
- Each plan makes up to 15 live Place Details calls (Enterprise SKU, 1,000 free a month, cached 1 hour, counted in the 300/day cap).

### 2026-12-01 — at/ui-fixes (#20, Amanda)

Built:
- Things to Learn: the status (Want to / In progress / Done) is a small pill inside each card that opens the phone's picker; the rest of the card still opens the save. The "Learn" tag is gone from these cards and the "More" group is renamed "Other" (`src/app/(app)/learn/learn-screen.tsx`, `src/components/save-card.tsx`).
- Plan a day: the From/Until time boxes no longer overflow on iPhone Safari; "Start from my location" is now "Use my location" and fits on one line at 375 px (`src/app/(app)/plan/plan-screen.tsx`).
- Tests: `src/app/(app)/learn/learn-screen.test.tsx` (new), plan screen test updated. CI passed.

Left open:
- Vercel did not deploy this merge: "Git author AmandaTsai24 must have access to the project on Vercel to create deployments." Only commits by someone with access to the Vercel project deploy. Until team members are added there, a person with access merges PRs to `main` (or redeploys from the Vercel dashboard) so changes go live.

### 2026-11-30 — v1/15-plan-distances

Built:
- Plan travel estimates tuned after team testing (Amanda, Albert): a ~16 km San Diego drive was estimated at 47 min (flat 30 km/h) and dropped as "too far". Driving and transit now go faster past the first few km (freeways, express lines), and the longest leg is 45 min by car (was 35) and 60 by transit (was 45). The same drive is now about 30 min and gets planned.
- Test for that case.

Left open:
- Still an estimate from distance, not Google directions (traffic, bridges and hills are not seen).

### 2026-12-03 — v1/16-multi-places

Built (lead's test feedback):
- Several places per post: new `item_places` table (migration `20261203090000_item_places.sql`, existing places moved into it as each save's first place). The AI lists every place in a post (up to 10), and for activities their name and date/time; each place is looked up on Google on its own. Map: one pin per confirmed place. Plan: every place of a save is a candidate (stops link to the save). Search finds a save by any of its places.
- "Confirm location" now confirms Linko's match in one tap; "Change location" opens the search (before, both opened the search). No match -> "Find location".
- Place search: Paste button (reads the clipboard; the phone asks first), multi-line pasted addresses become one line, Google Maps share links (full or `maps.app.goo.gl`) are turned into the place name. Members can add a place (with activity and time), edit a place's name/activity/time, and remove one.
- `docs/category-rules.md`: the "never invent a business name" rule now says `places` instead of `place_name` (field renamed in the AI output); no category rule changed.
- Tests: schema places, Maps-link parsing, places screen (confirm vs change, paste, add, activity), map pins, planner per place, integration (several places + activity, reprocess keeps confirmed/member places, confirm/change/add/RLS, daily job per place, migration checked on existing data by hand), Playwright places test.

Left open:
- Paste could not be reproduced: it works in Chromium here (typed paste and the new Paste button). If it still fails on the iPhone, note what was copied (a Maps link? from which app?) and whether the Paste button works.
- The hosted database needs this migration before the code deploys (`supabase db push`, see `supabase/README.md`); otherwise the detail page and the Map fail.
- Activity times are shown, not planned around (the planner still uses opening hours only). Not run against the real Claude API (no key here); rerun `npm run eval` once deployed.
- Each place of a list post is one Places Text Search call (cap 300/day), so a 10-place post uses 10.
