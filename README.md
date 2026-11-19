# Linko

People save places and ideas from Instagram and TikTok but can't find them again when they have free time. Linko is one loop: share a post with an iOS Shortcut, the server reads the public preview, AI sorts it (place / learn / other), and the member finds it again on a mobile-first website with search, a map and Things to Learn.

It is a private, invite-only tool for a 5-person student team and a few testers, not a public app.

- Team brief, rules, decisions and the build log: [CLAUDE.md](CLAUDE.md)
- Inputs still missing from the team: [MISSING.md](MISSING.md)
- Deploying: [docs/deploy.md](docs/deploy.md) · Testing with real phones: [docs/TESTING.md](docs/TESTING.md) · Metrics definitions: [docs/metrics.md](docs/metrics.md)

## Run it locally

Needs Node 20.9+ and Docker (for a local Supabase).

```bash
npm install
npm run db:start            # local Supabase in Docker, applies supabase/migrations
cp .env.example .env.local  # then fill in the values below
npm run dev                 # http://localhost:3000
```

In `.env.local`, set at least `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` (from `npx supabase status`), and a long random `CAPTURE_CODE_PEPPER`. Google sign-in locally needs the OAuth client from CLAUDE.md ("Google sign-in setup"). Without the Anthropic, Places and Maps keys the app still runs: saves are kept but not sorted or located.

After signing in once, `npm run seed:dev` adds 12 realistic saves to your account.

Checks:

```bash
npm run lint && npm run typecheck && npm test   # what CI runs
npm run test:integration                         # needs npm run db:start
npm run test:e2e                                 # Playwright, needs npm run db:start
```

## Where each part lives

| Part | Owner | Code |
| --- | --- | --- |
| Capture (Shortcut endpoint, reading Instagram/TikTok links) | Amanda | `src/app/api/capture/`, `src/lib/capture/` (pipeline: `process-item.ts`; how Linko asks the platforms: `preview-request.ts`), `docs/shortcut.md`, `scripts/smoke-capture.ts` |
| AI sorting and its evaluation | Melia | `src/lib/ai/` (prompt rules come from `docs/category-rules.md`), `scripts/eval.ts`, `eval/` |
| Database, sign-in and access | Albert | `supabase/migrations/`, `supabase/README.md`, `src/lib/supabase/`, `src/proxy.ts`, `src/lib/access.ts`, `src/app/auth/`, `src/app/setup/` |
| Interface | Deborah | `src/app/(app)/` (Saves, item detail, Map, Learn), `src/components/`, `src/app/globals.css`, `design/`, `docs/screens/` |
| Metrics | Albert | `src/app/admin/metrics/`, `src/lib/metrics/`, `docs/metrics.md` |
| Places and map | team | `src/lib/places.ts`, `src/lib/place-items.ts`, `src/app/api/items/[id]/`, `src/app/api/cron/places/` |
| Category rules (borderline examples) | Chloe | `docs/category-rules.md` |
