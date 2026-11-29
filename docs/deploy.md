# Deploying Linko (Vercel + Supabase)

Live site: `https://linko-tawny.vercel.app` (Vercel project `linko`). Follow the steps in order. Replace `<domain>` with the Vercel domain (e.g. `linko-abc.vercel.app`) and `<project-ref>` with the Supabase project ref. You need: admin access to the GitHub repo, a Vercel account, the Supabase project (Albert), a Google Cloud project, and an Anthropic API key.

## 1. Database (hosted Supabase)

1. Apply every migration in `supabase/migrations/` to the hosted project, following `supabase/README.md` ("Apply the migrations to the hosted project"): `npx supabase login`, `npx supabase link --project-ref <project-ref>`, back up, `npx supabase db push --dry-run`, then `npx supabase db push`.
2. In the Supabase dashboard, Project Settings > API: copy the **Project URL**, the **anon** key and the **service_role** key for step 3.

## 2. Secrets you generate

Run once and keep the values in a password manager:

```bash
openssl rand -base64 32
```

Use one output for `CAPTURE_CODE_PEPPER` and another for `CRON_SECRET`. **Never change `CAPTURE_CODE_PEPPER` after members have generated codes**: every code would stop working.

## 3. Vercel project

1. vercel.com > Add New > Project > import the GitHub repo. Framework preset: Next.js. Root directory: the repo root. Build command and output: defaults (`npm run build`).
2. Settings > Environment Variables, for **Production** (and Preview if you use preview deployments). `NEXT_PUBLIC_*` values are built into the page, so set them **before** the first deploy and **redeploy** after changing any of them.

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase service_role key (server only; never in a `NEXT_PUBLIC_` variable) |
| `CAPTURE_CODE_PEPPER` | generated in step 2 |
| `CRON_SECRET` | generated in step 2 (Vercel sends it to the cron jobs) |
| `ALLOWED_EMAILS` | the testers' Google emails, comma-separated (required: if empty, only admins can sign in) |
| `ADMIN_EMAILS` | Albert's and Chloe's Google emails (can open `/admin/metrics`) |
| `ANTHROPIC_API_KEY` | Anthropic API key |
| `AI_MODEL` | `claude-haiku-5-5` (team choice, 2026-11-28) |
| `GOOGLE_PLACES_API_KEY` | server key with only Places API (New) enabled (step 6) |
| `NEXT_PUBLIC_GOOGLE_MAPS_KEY` | browser key with only Maps JavaScript API enabled, restricted to the domain (step 6) |
| `NEXT_PUBLIC_GOOGLE_MAP_ID` | Map ID from Google Cloud > Map Management (step 6) |
| `NEXT_PUBLIC_SHORTCUT_URL` | iCloud link of the Shortcut (step 7; set it, then redeploy) |

3. Deploy. Then check: `curl https://<domain>/api/health` must return `{"ok":true,"db":"ok"}`.
4. Settings > Functions: `/api/capture`, `/api/items/[id]/reprocess` and `/api/cron/places` ask for `maxDuration = 60` seconds (the pipeline gives up at 45 s). Confirm your plan allows 60 s; if it caps lower, the save shows as "needs input" after 2 minutes instead of finishing.
5. Settings > Cron Jobs: two jobs from `vercel.json` should be listed, `/api/cron/places` (daily: refresh and delete Google coordinates, retry capped lookups) and `/api/health` (daily: one database query, so a free Supabase project does not pause after a week without activity). Run each once by hand from that page and check for status 200. The places job answers 401 if `CRON_SECRET` is missing. *(The `Authorization: Bearer $CRON_SECRET` header and the cron limits of each Vercel plan were written from memory; vercel.com was not reachable when this was written. Check them on this page.)*

## 4. Supabase Auth for the production domain

Supabase dashboard > Authentication:
1. URL Configuration: **Site URL** `https://<domain>`. **Redirect URLs**: add `https://<domain>/auth/callback` (keep `http://localhost:3000/auth/callback` for development).
2. Sign In / Providers > Google: enabled, with the client ID and secret from step 5.

## 5. Google sign-in (Google Cloud Console > APIs & Services)

1. OAuth consent screen: app name "Linko", publishing status **Testing**, and add every tester's Google email as a **test user** (same list as `ALLOWED_EMAILS`).
2. Credentials > your OAuth client (Web application):
   - Authorized JavaScript origins: `https://<domain>` (and `http://localhost:3000`).
   - Authorized redirect URIs: `https://<project-ref>.supabase.co/auth/v1/callback` (this points at Supabase, not at Vercel).

## 6. Google Maps Platform keys

Google Cloud Console > APIs & Services > Credentials:
1. **Browser key** (`NEXT_PUBLIC_GOOGLE_MAPS_KEY`): Application restrictions > Websites: `https://<domain>/*` (add `http://localhost:3000/*` only on a separate development key). API restrictions: **Maps JavaScript API** only.
2. **Server key** (`GOOGLE_PLACES_API_KEY`): API restrictions: **Places API (New)** only. It cannot be restricted by website (it is used from Vercel's servers); keep it only in the server-side variable.
3. Google Maps Platform > Map Management > Create Map ID (JavaScript, vector) and put it in `NEXT_PUBLIC_GOOGLE_MAP_ID`. Without it the map uses Google's `DEMO_MAP_ID`, which is for testing only.
4. Optional: set quotas or a budget alert. Linko itself stops calling Places after 300 calls a day.

## 7. The iOS Shortcut

Follow `docs/shortcut.md`, with the "Get Contents of URL" action pointing at:

```
https://<domain>/api/capture
```

Share it with an Import Question for the code, copy its iCloud link into `NEXT_PUBLIC_SHORTCUT_URL`, and redeploy.

## 8. Check the deployment

1. Sign in at `https://<domain>` with an admin account; you land on `/setup`. Generate a code.
2. From your computer, in the repo:

```bash
npm run verify:prod -- https://<domain> <your-capture-code>
```

   It saves one public Instagram and one public TikTok post and prints the seconds, status, category, summary and location for each; it exits with an error if either is not ready within 60 seconds. Delete those two test saves in the app afterwards (a second run of the same links reports their original timing).
3. Open `https://<domain>/admin/metrics` as an admin; a non-admin gets a 404.
4. Sign in once with a Google account that is **not** in `ALLOWED_EMAILS`: you should see "Linko is invite-only".

## Testing locally against the live database

Useful while the production sign-in redirect (step 4) is not set yet, because Supabase already allows `http://localhost:3000`.

1. Copy the production values from Vercel into `.env.local`: the three Supabase variables, `CAPTURE_CODE_PEPPER` (exactly the same value as in Vercel), `ANTHROPIC_API_KEY`, `AI_MODEL`, and `GOOGLE_PLACES_API_KEY`. Leave out `ALLOWED_EMAILS`, or make sure your own Google email is on it.
2. `npm run dev`, then open exactly `http://localhost:3000` (not `127.0.0.1`), sign in and generate your code on `/setup`.
3. Because the pepper is the same, that code also works with `https://linko-tawny.vercel.app/api/capture`, so the Shortcut on your phone can save to the live site.

What to expect: everything you do is written to the live database and counts in `/admin/metrics`. The map shows "The map could not load" on localhost if the Maps key is restricted to the live domain. `seed:dev`, `screenshots`, `test:integration` and `test:e2e` refuse a non-local database, so they cannot add test rows by accident.

## If something fails

- **`/api/capture` answers 500 for a real-looking code** (a malformed one gets 401): the code lookup crashed. Check Vercel > Logs for `/api/capture`. "Missing environment variable CAPTURE_CODE_PEPPER" means the variable is not set for **Production** (set it, then redeploy). "capture code lookup failed" means the hosted database is missing migrations: `npx supabase migration list --linked`, then `npx supabase db push`.
- **`/` answers 503 "Supabase is not configured"**: the `NEXT_PUBLIC_SUPABASE_*` variables are missing; set them and redeploy.
- **Sign-in returns to the wrong place or fails**: the Supabase redirect URL for the domain is missing (step 4).

## Rolling back

- App: Vercel > Deployments > pick the previous deployment > Promote to Production.
- Database: see "Roll back" in `supabase/README.md` (migrations are forward-only; write a reversing migration).
