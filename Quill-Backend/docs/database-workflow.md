# Quill Database & Migration Workflow

## 1. Architecture Summary

- **Database:** Neon PostgreSQL (`@neondatabase/serverless` + `drizzle-orm/neon-http`).
- **Schema Entry Point:** `src/db/schema.ts` (re-exporting Better Auth tables from `src/db/auth-schema.ts`).
- **Drizzle Config:** `drizzle.config.ts` (`out: "./drizzle"`, `strict: true`, `verbose: true`).
- **Connection Strategy:**
  - Runtime queries use `DATABASE_URL` (Neon pooled endpoint) via stateless HTTP (`neon-http`) to avoid persistent TCP socket leaks in Vercel serverless functions.
  - Migrations use `DATABASE_URL_UNPOOLED` (direct Postgres endpoint) falling back to `DATABASE_URL`.
  - Multi-table writes use `db.batch([...])` (Neon HTTP single-round-trip Postgres transaction) rather than `db.transaction(...)`, which `neon-http` does not support.

## 2. Schema Modification & Migration Generation

1. Edit `src/db/schema.ts` or `src/db/auth-schema.ts`.
2. Generate an incremental SQL migration (does not require a live DB connection):
   ```bash
   npm run db:generate -- --name=describe_your_change
   ```
3. **Always inspect the generated SQL** in `drizzle/<idx>_<name>.sql` before committing:
   - Verify there are no unintended `DROP TABLE`, `DROP COLUMN`, or `TRUNCATE` statements.
   - Verify destructive type changes or non-null additions without defaults have safe backfill steps.
4. Validate migration journal & snapshot consistency:
   ```bash
   npm run db:check
   ```

## 3. Applying Migrations Safely

Migrations are **never** executed automatically on application startup.

### Local Development
1. Configure `DATABASE_URL` and `DATABASE_URL_UNPOOLED` in `.env.local` (never commit `.env.local`).
2. Apply migrations:
   ```bash
   npm run db:migrate
   ```
3. Seed verified editorial records (optional for fresh dev databases):
   ```bash
   npm run db:seed
   ```
4. Provision an admin staff account (if not seeded via `ADMIN_SEED_*`):
   ```bash
   npm run create:admin -- admin@example.com "StrongPassword123" "Lead Editor" admin
   ```

### Staging & Production
- Inject `DATABASE_URL_UNPOOLED` (preferred) and `DATABASE_URL` in CI/CD or deployment release jobs, and run:
  ```bash
  npm run db:migrate:ci
  ```
- **Do not** run `npm run db:push` against staging or production databases; `db:push` bypasses versioned migration history (`__drizzle_migrations`).

### Transitioning an Existing `db:push` Database
If an environment was previously initialized via `db:push` before `drizzle/` existed:
1. Back up / snapshot the Neon branch first.
2. Apply only missing additive statements (`user.role` default `'reader'`, `newsletter_subscribers.confirmation_expires_at`, and `CREATE INDEX IF NOT EXISTS ...` from `drizzle/0000_initial_stabilized_schema.sql`).
3. Record the `0000_initial_stabilized_schema` baseline in Drizzle's migrations metadata table before running subsequent incremental `0001+` migrations.

## 4. Handling Migration Failures & Avoiding Destructive Changes

- **If a migration fails mid-deploy:** Inspect the Neon query log/error, fix or roll forward via a corrective migration (or restore the Neon branch snapshot taken before deploy). Do not delete committed migration files that have already been applied to any environment.
- **Avoid destructive operations:** Prefer additive columns (`NULL` or with `DEFAULT`), expand-and-contract renames, and `CREATE INDEX IF NOT EXISTS`.

## 5. Testing & Verification

- Isolated unit & migration-integrity tests run without live DB credentials:
  ```bash
  npm test
  ```
- Full static & build checks:
  ```bash
  npm run typecheck
  npm run lint
  npm run build
  ```
- **Limitation:** Live PostgreSQL query/migration execution tests require a provisioned Neon branch (`DATABASE_URL` / `DATABASE_URL_UNPOOLED`) and are not run in credential-free CI/local environments.
