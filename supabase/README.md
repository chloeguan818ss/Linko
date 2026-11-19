# Supabase: database migrations

Owner of the hosted project: **Albert**. The schema lives only in `supabase/migrations/`. Do not create or change tables by hand in the dashboard; write a new migration instead.

Tables: `profiles`, `saved_items`, `item_opens`, `bug_reports`. Row Level Security is on for every table: a signed-in user can read and change only their own rows, the anon role gets nothing, and the server uses the service role key (which bypasses RLS) only in server code.

The Supabase CLI is a dev dependency, so every command below is `npx supabase ...` from the repo root. Local commands need Docker running.

## Apply the migrations to the hosted project (Albert)

> **Warning:** the first migration replaces any draft tables named `profiles`, `saved_items`, `item_opens` or `bug_reports`, and drops their data. Do step 2 first if anything in them matters.

1. Log in and link the repo to the project (the project ref is in the dashboard URL: `https://supabase.com/dashboard/project/<project-ref>`). `link` asks for the database password.

   ```bash
   npx supabase login
   npx supabase link --project-ref <project-ref>
   ```

2. Back up what is there now (schema and data), outside the repo:

   ```bash
   npx supabase db dump --linked -f ~/linko-backup-schema.sql
   npx supabase db dump --linked --data-only -f ~/linko-backup-data.sql
   ```

3. See what will be applied, then apply it:

   ```bash
   npx supabase migration list
   npx supabase db push --dry-run
   npx supabase db push
   ```

4. Check: in the dashboard, Table Editor shows the four tables with "RLS enabled", and Authentication > Policies lists four policies per table. Then copy the project URL, anon key and service role key into Vercel's environment variables (names in `.env.example`). The service role key goes only in server-side variables, never in a `NEXT_PUBLIC_` one.

Later migrations: pull the branch, then `npx supabase db push` again. Only new files are applied; `supabase_migrations.schema_migrations` records what has run.

## Roll back

Supabase migrations are forward-only; there are no automatic "down" files. To undo a migration:

- **A migration that has not been pushed yet:** delete or fix the file and run `npx supabase db reset` locally.
- **A pushed migration (preferred):** write a new migration that reverses it (for example `drop table`, `alter table ... drop column`), test it locally with `npx supabase db reset`, then `npx supabase db push`.
- **Back to the state before the first push:** restore the backup from step 2 in the SQL editor or with `psql "<connection string>" -f ~/linko-backup-schema.sql` then the data file, after dropping the four Linko tables. Then mark the migration as not applied so it can be pushed again later:

  ```bash
  npx supabase migration repair --status reverted 20261117080000
  ```

## Local development

```bash
npm run db:start      # local Supabase (Postgres, Auth, REST) in Docker; applies all migrations
npx supabase status   # local URL and keys (local demo keys only, not secrets)
npm run db:reset      # wipe the local database and re-apply every migration from empty
npm run db:types      # regenerate src/lib/database.types.ts after a schema change
npm run test:rls      # RLS test: two users, each sees and changes only their own rows
npm run db:stop
```

`npm run db:start` skips services Linko does not use (Studio, Storage, Realtime, ...); plain `npx supabase start` also works.

## Writing a new migration

```bash
npx supabase migration new <short_name>   # creates supabase/migrations/<timestamp>_<short_name>.sql
npm run db:reset                          # apply from empty, fix until clean
npm run db:types && npm run typecheck
npm run test:rls
```

Every new table must enable RLS and get owner-only policies in the same migration.
