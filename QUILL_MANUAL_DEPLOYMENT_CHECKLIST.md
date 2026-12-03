# Quill — Manual Deployment & Go-Live Checklist

This checklist contains every remaining **manual** operational, deployment, database, external-service, and live-verification step required to take **Quill** (`Quill-org/Quill`, branch `main`) from its locally verified state into a verified production deployment.

> **Important Boundaries:**
> - **Do not skip migration safety steps:** Drizzle migrations `0000`–`0004` were generated and schema-checked locally, **not confirmed applied to any live database**.
> - **Frontend baseline URL:** `https://quill-gules-seven.vercel.app` is the known Vercel frontend deployment URL, **requiring a live check** after updating environment variables and deploying the latest `main` code.
> - **No production readiness prematurely:** Check off each item only after observing its **Completion Condition**.

---

## 1. Before Pushing to GitHub

Perform these read-only and local verification checks in the monorepo root before staging commits.

- [ ] **Inspect complete working tree and untracked files**
  ```bash
  git status -sb
  ```
  - *Completion Condition:* Every modified and untracked file under `Quill-Backend/`, `Quill-Frontend/`, `.github/`, `DEPLOYMENT.md`, `QUILL_COMPLETE_PROJECT_DOCUMENTATION.md`, and `QUILL_MANUAL_DEPLOYMENT_CHECKLIST.md` is intentional.
- [ ] **Check for accidental secrets, `.env.local`, or temporary artifacts**
  - Verify no `.env`, `.env.local`, `.env.production`, or live connection strings/API keys appear in `git status` or `git diff`.
  - Confirm `Quill-Backend/.env.example` and `Quill-Frontend/.env.example` contain placeholders only.
  - *Completion Condition:* Zero real credentials, private keys, or database passwords appear in any tracked or staged file.
- [ ] **Check for debug leftovers (`console.log` tokens, `TODO` blockers, temporary test files)**
  - Confirm no auth/newsletter tokens or secrets are logged in `Quill-Backend/src/` or `Quill-Frontend/src/`.
  - *Completion Condition:* Diff review shows clean production code only.
- [ ] **Review all generated migration files**
  - Inspect `Quill-Backend/drizzle/0000_initial_stabilized_schema.sql` through `0004_phase8_admin_audit_indexes.sql` and `drizzle/meta/_journal.json`.
  - *Completion Condition:* Zero unintended `DROP TABLE`, `DROP COLUMN`, or `TRUNCATE` statements.
- [ ] **Run full `Quill-Backend` verification suite**
  ```bash
  cd Quill-Backend
  npm run db:check
  npm test
  npm run typecheck
  npm run lint
  npm run build
  ```
  - *Completion Condition:* All 5 commands exit `0` (`51/51` tests passing, `Everything's fine` from `drizzle-kit check`).
- [ ] **Run full `Quill-Frontend` verification suite**
  ```bash
  cd ../Quill-Frontend
  npm test
  npm run typecheck
  npm run lint
  npm run build
  ```
  - *Completion Condition:* All 4 commands exit `0` (`76/76` tests passing, clean production `.next` build).
- [ ] **Confirm documentation files are included**
  - Verify `DEPLOYMENT.md`, `QUILL_COMPLETE_PROJECT_DOCUMENTATION.md`, and `QUILL_MANUAL_DEPLOYMENT_CHECKLIST.md` are present in the root directory.
  - *Completion Condition:* All 3 markdown files are tracked for commit.

---

## 2. GitHub Repository & CI Verification

- [ ] **Verify remote repository and branch**
  ```bash
  git remote -v
  git branch -vv
  ```
  - *Completion Condition:* `origin` points to `https://github.com/Quill-org/Quill.git` and current branch is `main`.
- [ ] **Review staged diff and create commit**
  ```bash
  git add -A
  git diff --cached --stat
  git commit -m "Add complete project documentation and manual deployment checklist"
  ```
  - *Completion Condition:* Clean commit created on `main` with no unintended build caches (`node_modules`, `.next`).
- [ ] **Push `main` to GitHub and verify delivery**
  ```bash
  git push origin main
  ```
  - *Completion Condition:* Push completes cleanly; `git status` shows branch is up to date with `origin/main`.
- [ ] **Verify root GitHub Actions CI (`Quill Verification CI`)**
  - Open `https://github.com/Quill-org/Quill/actions` -> workflow `.github/workflows/ci.yml`.
  - *Completion Condition:* Both `Quill-Backend Verify & Build` and `Quill-Frontend Verify & Build` jobs finish green (`passed`).

---

## 3. Neon PostgreSQL Database Setup & Migrations

> **CRITICAL WARNING:** Migrations `0000`–`0004` (`Quill-Backend/drizzle/`) were generated locally and **have NOT been confirmed as applied to any live database**. Never run `npm run db:push` or blindly execute migrations against production without inspecting schema state and taking a recovery snapshot first.

- [ ] **Create or verify Neon PostgreSQL project & branch**
  - Log into Neon console -> verify or create the production project and `main` / `production` branch.
  - *Completion Condition:* Neon project is active and Postgres version is healthy.
- [ ] **Obtain pooled and direct SSL connection strings safely**
  - Copy the **pooled** URL (`-pooler` hostname) for runtime `DATABASE_URL` (`?sslmode=require`).
  - Copy the **direct (unpooled)** URL for `DATABASE_URL_UNPOOLED` (`?sslmode=require`).
  - *Completion Condition:* Both URIs include `?sslmode=require` and are stored only in secure secrets/Vercel env settings (never committed).
- [ ] **Create a pre-migration Neon snapshot / recovery point**
  - In Neon Console -> Branches / Snapshots, create an immediate restore snapshot (or note exact PITR timestamp) before modifying schema.
  - *Completion Condition:* Named recovery point exists in Neon before any migration runs.
- [ ] **Inspect existing live schema / migration state before migrating**
  - Check whether the target Neon database is empty, already has `__drizzle_migrations`, or was previously initialized manually / via `db:push` (see `Quill-Backend/docs/database-workflow.md` Section 3 if transitioning from `db:push`).
  - *Completion Condition:* Clear understanding of which of `0000`–`0004` already exist vs. are pending.
- [ ] **Review pending SQL files (`0000` through `0004`)**
  - Confirm order:
    1. `0000_initial_stabilized_schema.sql`
    2. `0001_phase5_reader_engagement.sql`
    3. `0002_phase6_writer_author_link.sql`
    4. `0003_phase7_editorial_workflow.sql`
    5. `0004_phase8_admin_audit_indexes.sql`
  - *Completion Condition:* Migration order and additive SQL verified.
- [ ] **Apply pending migrations using `DATABASE_URL_UNPOOLED`**
  ```bash
  cd Quill-Backend
  # Export DATABASE_URL_UNPOOLED in your secure terminal session only (do not write to tracked files)
  npm run db:migrate:ci
  ```
  - *Completion Condition:* Command completes with `0` errors and records all 5 migrations in Drizzle's migrations table.
- [ ] **Verify resulting schema & optionally bootstrap initial content/admin**
  - Verify all 22 tables (`user`, `session`, `account`, `verification`, `authors`, `categories`, `tags`, `contents`, `content_tags`, `opportunities`, `opportunity_tags`, `media_assets`, `newsletter_subscribers`, `contact_messages`, `analytics_events`, `audit_logs`, `site_settings`, `rate_limits`, `bookmarks`, `favorites`, `content_reports`, `editorial_reviews`) and indexes exist in Neon SQL Editor.
  - If initializing a brand-new database, optionally run `npm run db:seed` and `npm run create:admin -- <email> "<strong-password>" "<name>" admin`.
  - *Completion Condition:* Schema matches `src/db/schema.ts` and initial admin login record exists cleanly.

---

## 4. Backend Deployment on Vercel (`Quill-Backend`)

- [ ] **Create or verify Vercel project for `Quill-Backend`**
  - Link to GitHub repo `Quill-org/Quill` (`main` production branch).
  - Set **Root Directory** to `Quill-Backend`.
  - *Completion Condition:* Vercel Project Settings show `Quill-Backend` root and Next.js framework preset.
- [ ] **Confirm build, install, and Node runtime settings**
  - Framework Preset: `Next.js` | Node.js Version: `20.x` | Install Command: `npm ci` | Build Command: `npm run build`.
  - *Completion Condition:* Settings saved.
- [ ] **Configure Production environment variables (Project Settings -> Environment Variables -> Production)**
  - Database:
    - `DATABASE_URL` = pooled Neon URI (`?sslmode=require`)
    - `DATABASE_URL_UNPOOLED` = direct Neon URI (`?sslmode=require`)
  - Better Auth:
    - `BETTER_AUTH_SECRET` = fresh `32+` char random hex (`openssl rand -hex 32`)
    - `BETTER_AUTH_URL` = your production backend HTTPS URL (initially deploy once if needed to receive `https://<project>.vercel.app`, then update & redeploy)
    - `BETTER_AUTH_TRUSTED_ORIGINS` = optional additional HTTPS origins
  - CORS & Cross-Site Cookies:
    - `QUILL_APP_URL` = `https://quill-gules-seven.vercel.app`
    - `CORS_ALLOWED_ORIGINS` = `https://quill-gules-seven.vercel.app`
    - `ALLOW_VERCEL_PREVIEW_ORIGINS` = `false`
    - `CROSS_SITE_COOKIES` = `true` (mandatory because frontend & backend sit on different HTTPS domains)
  - Email Provider (see Section 6):
    - `EMAIL_PROVIDER` = `resend` | `postmark` | `webhook` (or `disabled` temporarily until DNS finishes)
    - `EMAIL_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO` (optional), `EMAIL_WEBHOOK_URL` (if `webhook`), `EMAIL_TIMEOUT_MS` (`8000`)
  - Storage & Revalidation (see Sections 7 & 8):
    - `BLOB_READ_WRITE_TOKEN`
    - `FRONTEND_REVALIDATE_URL` = `https://quill-gules-seven.vercel.app/api/revalidate`
    - `REVALIDATE_SECRET` = shared `32+` char secret
  - *Completion Condition:* All required production variables saved in Vercel without whitespace/quotes corruption.
- [ ] **Configure Preview environment variables separately (optional)**
  - Set `CORS_PREVIEW_ORIGIN_PATTERNS` to scoped preview URLs (`https://quill-*-*.vercel.app`) rather than `ALLOW_VERCEL_PREVIEW_ORIGINS=true`, and use a staging Neon branch + non-prod email sandbox/disabled setting for Preview.
  - *Completion Condition:* Preview deployments never mutate production Neon data or email lists.
- [ ] **Deploy `Quill-Backend` and capture production URL**
  - Trigger deployment from `main`, inspect build logs (`43` routes built + middleware + cron), and note exact `https://<backend-domain>` URL.
  - If `BETTER_AUTH_URL` wasn't known prior to first deploy, update `BETTER_AUTH_URL` to the assigned HTTPS URL and **Redeploy**.
  - *Completion Condition:* Deployment shows **Ready** in Vercel; HTTPS URL is recorded.
- [ ] **Validate backend production env invariants & health endpoint**
  - Verify locally against pulled/matching env vars via `npm run env:check:prod` (should exit `0` when all prod vars are exported cleanly).
  - Request `GET https://<backend-domain>/api/v1/health`.
  - *Completion Condition:* HTTP `200` with `{ ok: true, data: { status: "healthy", services: { database: "connected", emailConfigured: ..., mediaStorageConfigured: ... } } }`.
- [ ] **Confirm scheduled job registration (`vercel.json`)**
  - Open Vercel Backend Project -> **Settings -> Cron Jobs / Schedules** and verify `/api/schedules/expire` (`0 * * * *`).
  - *Completion Condition:* Hourly schedule appears active in Vercel UI.

---

## 5. Frontend Deployment on Vercel (`Quill-Frontend`)

Known production domain: `https://quill-gules-seven.vercel.app` *(requires live verification after updating to latest `main`)*.

- [ ] **Verify existing Vercel project settings for `Quill-Frontend`**
  - Confirm connected repo `Quill-org/Quill`, branch `main`, **Root Directory** = `Quill-Frontend`, Node.js `20.x`, Next.js preset.
  - *Completion Condition:* Settings verified in Vercel dashboard.
- [ ] **Configure Production environment variables (Production scope)**
  - `NEXT_PUBLIC_QUILL_DATA_SOURCE` = `api`
  - `NEXT_PUBLIC_QUILL_API_URL` = `https://<backend-domain>` *(root URL only — NO trailing slash, NO `/api/v1`)*
  - `NEXT_PUBLIC_SITE_URL` = `https://quill-gules-seven.vercel.app`
  - `REVALIDATE_SECRET` = exact shared secret matching `Quill-Backend` (**no `NEXT_PUBLIC_` prefix**)
  - *Completion Condition:* Zero backend secrets (`DATABASE_URL`, `BETTER_AUTH_SECRET`, `EMAIL_API_KEY`, `BLOB_READ_WRITE_TOKEN`) exist in `Quill-Frontend` env vars.
- [ ] **Configure Preview environment variables separately (if using Vercel Previews)**
  - Ensure Preview either uses `"mock"` mode or points cleanly to a staging backend allowed via `CORS_PREVIEW_ORIGIN_PATTERNS`.
  - *Completion Condition:* Preview settings verified.
- [ ] **Deploy `Quill-Frontend` (fresh build required for `NEXT_PUBLIC_*`)**
  - Trigger deployment after saving `NEXT_PUBLIC_*` variables.
  - *Completion Condition:* Deployment succeeds (`54` routes compiled) and `https://quill-gules-seven.vercel.app` serves HTTP `200`.
- [ ] **Verify live Frontend-to-Backend API connection**
  - Open `https://quill-gules-seven.vercel.app` in browser DevTools Network tab.
  - Confirm requests reach `https://<backend-domain>/api/v1/homepage`, `/api/v1/news`, `/api/v1/opportunities`, etc. with HTTP `200` and live database records (not static mock data).
  - *Completion Condition:* Live API responses render cleanly; zero CORS errors in console.

---

## 6. Transactional Email Provider & DNS Setup

- [ ] **Select production email provider (`resend` | `postmark` | `webhook`)**
  - Create/access provider account (Resend, Postmark, or HTTPS webhook relay).
  - *Completion Condition:* Provider chosen and sending domain ready.
- [ ] **Verify sender domain & configure DNS records**
  - Add domain inside your provider dashboard and publish the exact **domain verification**, **SPF**, **DKIM**, and optional **DMARC** TXT/CNAME records provided by that service in your domain registrar/DNS host. *(Exact record names/values must come directly from your chosen provider.)*
  - *Completion Condition:* Provider dashboard displays domain verification, SPF, and DKIM as **Verified / Passing**.
- [ ] **Configure `EMAIL_*` variables on `Quill-Backend` and redeploy**
  - Set `EMAIL_PROVIDER`, `EMAIL_API_KEY`, `EMAIL_FROM` (matching verified domain, e.g. `"Quill <no-reply@your-domain>"`), optional `EMAIL_REPLY_TO`, and `QUILL_APP_URL=https://quill-gules-seven.vercel.app`.
  - Verify `GET https://<backend-domain>/api/v1/health` now reports `"emailConfigured": true`.
  - *Completion Condition:* `/api/v1/health` shows `"emailConfigured": true`.
- [ ] **Test live auth & newsletter email delivery end-to-end**
  - Register a fresh reader account on `https://quill-gules-seven.vercel.app/register` -> confirm inbox receipt -> click verification link -> confirm `/verify-email` verifies account and `/login` succeeds.
  - Request password reset on `/forgot-password` -> confirm inbox receipt -> complete `/reset-password` -> confirm old sessions are revoked.
  - Subscribe via footer form -> confirm inbox receipt -> click `/newsletter/confirm?token=...` -> verify `active` confirmation screen.
  - Click unsubscribe link in confirmation email (`/newsletter/unsubscribe?token=...`) -> verify `unsubscribed` confirmation screen.
  - Simulate/verify failure behavior (e.g., invalid key in staging) confirms `503 EMAIL_DELIVERY_FAILED` / `SERVICE_UNAVAILABLE` without falsely reporting success.
  - *Completion Condition:* All 4 live email flows arrive in real inbox with working links pointing to `https://quill-gules-seven.vercel.app`.

---

## 7. Vercel Blob Media Storage

- [ ] **Create/attach Vercel Blob store to `Quill-Backend`**
  - In Vercel Storage -> create Blob store and connect it to the `Quill-Backend` project (generating `BLOB_READ_WRITE_TOKEN`).
  - Redeploy `Quill-Backend` if token was newly added.
  - *Completion Condition:* `GET https://<backend-domain>/api/v1/health` reports `"mediaStorageConfigured": true`.
- [ ] **Test authenticated image upload & deletion**
  - Sign in as `editor` or `admin` -> `POST /api/v1/admin/media` with a valid `< 4 MB` PNG/JPEG/WebP/AVIF file -> load returned `blob.url` in browser -> test `DELETE /api/v1/admin/media?id=...`.
  - Confirm `401`/`403` when unauthenticated or logged in as `reader`/`writer`.
  - *Completion Condition:* Uploaded image loads over HTTPS (`200`), delete removes asset from DB & Blob, and zero tokens appear in responses/logs.

---

## 8. Cache Revalidation Webhook Setup

- [ ] **Configure matching secrets and target URL**
  - Generate random secret (`openssl rand -hex 32`) -> set as `REVALIDATE_SECRET` on **both** `Quill-Backend` and `Quill-Frontend` (`Quill-Frontend` server-only).
  - Set `FRONTEND_REVALIDATE_URL=https://quill-gules-seven.vercel.app/api/revalidate` on `Quill-Backend` and redeploy.
  - *Completion Condition:* Both projects share identical `REVALIDATE_SECRET` and valid HTTPS webhook URL.
- [ ] **Verify security rejection of bad secrets & path restriction**
  - Send `POST https://quill-gules-seven.vercel.app/api/revalidate` with wrong Bearer token -> expect `401 Unauthorized`.
  - Send authenticated `POST` with valid token and `{ "paths": ["/", "/articles/test"] }` -> expect `200` `{ "ok": true, "data": { "revalidated": true, ... } }`.
  - *Completion Condition:* Unauthenticated/bad tokens rejected (`401`); valid Bearer request returns `200`.
- [ ] **Verify live publish triggers revalidation**
  - Publish an approved submission from `/editorial` -> verify updated story appears immediately on `/` and `/news` or `/articles/[slug]` on `https://quill-gules-seven.vercel.app`.
  - *Completion Condition:* Live frontend updates cleanly after editorial publish without manual redeploy.

---

## 9. Scheduled Jobs Verification

Audited scheduled job in codebase: **`expire-opportunities` -> `POST /api/schedules/expire`** (`Quill-Backend/vercel.json`, cron `0 * * * *` hourly). No other scheduled jobs exist in the repository.

- [ ] **Verify schedule configuration in Vercel**
  - Confirm `Quill-Backend` project exposes `POST /api/schedules/expire` with schedule `0 * * * *` in Vercel Schedules/Cron tab.
  - *Completion Condition:* Job registered in Vercel runtime without build warnings.
- [ ] **Verify execution logs and non-destructive behavior**
  - After at least one hourly trigger (or manual test trigger from Vercel UI if available), inspect Vercel Function logs for `/api/schedules/expire` (`200 OK`, metrics `schedule.expired_sync`, `schedule.published_sync`, `schedule.pruned_rate_limits`).
  - *Completion Condition:* Hourly execution completes `200 OK` cleanly against live Neon DB (`opportunities` past deadline marked `expired`, `approved` posts with `scheduledFor <= now` published, expired `rate_limits` pruned).

---

## 10. End-to-End Production Verification Plan

Run these live functional tests in a desktop + mobile browser against `https://quill-gules-seven.vercel.app`:

- [ ] **Public Discovery & Navigation:** Homepage (`/`), `/news`, `/guides`, `/discover`, `/opportunities`, `/opportunities/[slug]`, `/articles/[slug]`, `/about`, `SearchModal` (`/api/v1/search`), `/api/v1/taxonomy`, `/contact` submission, plus verify empty/404 states on non-existent slugs and error resilience.
- [ ] **Auth & Session Flows:** Register reader (`/register`) -> receive verification email -> verify (`/verify-email`) -> sign in (`/login`) -> reload browser confirming cross-site session persists (`/api/auth/get-session`) -> test `/forgot-password` & `/reset-password` -> view & revoke sessions on `/account` -> sign out (`/login` redirect on protected routes).
- [ ] **Reader Engagement (Signed in & Email Verified):** Bookmark & favorite articles/opportunities on detail pages -> verify persistence across reload and inside `/account` saved tabs -> remove bookmark/favorite -> submit a content report via `ReportContentModal` (note: backend stores in `content_reports`; admin UI moderation queue for reports is not yet implemented).
- [ ] **Writer & Editorial Lifecycle:** Sign in as `writer` -> update `/writer/profile` -> create draft `/writer/drafts/new` -> edit & autosave `/writer/drafts/[id]` -> submit for review (`submitted`) -> sign in as `editor` on `/editorial` -> `begin-review` (`in_review`) -> `request-revisions` with feedback -> writer sees feedback & `resubmit` -> editor `approve` & `publish` -> verify live story published on frontend (`https://quill-gules-seven.vercel.app`) via revalidation webhook -> verify `archive`.
- [ ] **Admin Governance (`/admin`):** Sign in as `admin` -> verify `/admin` live KPIs (not mock numbers) -> search/filter `/admin/users` -> inspect `/admin/users/[id]` -> promote/change a test user's role -> verify self-demotion & final-admin protection -> suspend & reactivate a test user -> inspect `/admin/content` safe metadata edit (workflow status stays locked) -> verify `/admin/audit-log` records events cleanly without tokens/passwords -> update `/admin/settings` and verify homepage hero/tagline updates.
- [ ] **Newsletter Flows:** Subscribe via footer `NewsletterForm` -> confirm email via `/newsletter/confirm?token=...` -> unsubscribe via `/newsletter/unsubscribe?token=...` -> verify expired/reused token shows safe error message.
- [ ] **Media & Cron:** Upload & delete image via `/api/v1/admin/media`; verify `/api/schedules/expire` logs.
- [ ] **Security Headers & Robots:** Confirm `/robots.txt` disallows `/api/`, `/writer/`, `/editorial/`, `/admin/`, `/newsletter/`, and security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`) appear on live responses.

---

## 11. Final Go-Live Readiness Gate

Quill is ready for real public users **only when every box below is checked**:

- [ ] All 5 Drizzle migrations (`0000`–`0004`) applied cleanly to production Neon Postgres with verified schema & pre-migration snapshot.
- [ ] Root GitHub Actions CI (`ci.yml`) green on `main`.
- [ ] All production env vars verified in Vercel (`npm run env:check:prod` equivalent passing with `CROSS_SITE_COOKIES=true` & zero dev/localhost leaks).
- [ ] `Quill-Backend` deployed, reachable over HTTPS, and `GET /api/v1/health` returns `200` with `database: "connected"`, `emailConfigured: true`, `mediaStorageConfigured: true`.
- [ ] `Quill-Frontend` deployed at `https://quill-gules-seven.vercel.app` with `NEXT_PUBLIC_QUILL_DATA_SOURCE=api` pointing to live backend (no mock data shown in API mode).
- [ ] Better Auth sign-up, verification, login, persistent cross-site cookies, password reset, and role protections verified live.
- [ ] Provider DNS (SPF/DKIM/DMARC) verified and real inbox receipt confirmed for verification, reset, and newsletter confirmation/unsubscribe links.
- [ ] Vercel Blob uploads/deletions and `/api/revalidate` webhooks verified live.
- [ ] Hourly Vercel schedule `/api/schedules/expire` verified running without errors.
- [ ] Critical user journeys tested on desktop and mobile viewports.
- [ ] Vercel runtime logs/analytics active and team understands rollback procedure (Vercel Instant Rollback + Neon branch snapshot restore documented in `DEPLOYMENT.md`).
