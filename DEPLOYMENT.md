# Quill — Production Deployment Guide

This guide covers deploying **Quill** (`Quill-org/Quill`) with decoupled Next.js applications on Vercel, Neon PostgreSQL, Better Auth, Vercel Blob, and Phase 9 transactional email delivery.

---

## 1. Hosting Architecture

- **Monorepo:** `https://github.com/Quill-org/Quill` (production branch: `main`)
- **Frontend Project (Vercel):**
  - Root Directory: `Quill-Frontend`
  - Production URL: `https://quill-gules-seven.vercel.app`
  - Framework Preset: Next.js (App Router, Node.js `20.x`)
- **Backend Project (Vercel):**
  - Root Directory: `Quill-Backend`
  - Framework Preset: Next.js (Headless API + Better Auth + `@vercel/schedules`, Node.js `20.x`)
  - Cron / Schedule config: `Quill-Backend/vercel.json` triggers `POST /api/schedules/expire` hourly (`0 * * * *`)
- **Database:** Neon Serverless PostgreSQL (`@neondatabase/serverless` `neon-http` + Drizzle ORM)
- **Media Storage:** Vercel Blob (`@vercel/blob`)
- **Email Delivery:** Configured via Phase 9 adapter (`resend`, `postmark`, or custom HTTPS `webhook`)

> **Why Vercel for `Quill-Backend`:** `Quill-Backend` uses Next.js 16 route handlers, `@neondatabase/serverless` stateless HTTP queries (`neon-http`), `@vercel/blob`, `@vercel/functions` metrics, and `@vercel/schedules` configured in `Quill-Backend/vercel.json`. Deploying both apps as separate Vercel projects connected to `Quill-org/Quill` preserves native schedule execution, atomic rollbacks, and isolated environment secrets.

---

## 2. Backend Deployment (`Quill-Backend`)

1. In Vercel, create/open the backend project connected to `Quill-org/Quill` (`main` branch).
2. Set **Root Directory** to `Quill-Backend`.
3. Confirm build settings:
   - **Framework Preset:** Next.js
   - **Node.js Version:** `20.x` (matches `.nvmrc` and `"engines": { "node": ">=20.0.0" }`)
   - **Install Command:** `npm ci`
   - **Build Command:** `npm run build`
4. Configure all required production environment variables (Section 4), including `CROSS_SITE_COOKIES=true` when `QUILL_APP_URL` and `BETTER_AUTH_URL` sit on different domains.
5. Run the pre-flight audit locally or in a configured shell before promoting:
   ```bash
   cd Quill-Backend
   npm run env:check:prod
   ```

---

## 3. Frontend Deployment (`Quill-Frontend`)

Frontend production is hosted at `https://quill-gules-seven.vercel.app`.

1. In Vercel, open the frontend project connected to `Quill-org/Quill` (`main` branch).
2. Set **Root Directory** to `Quill-Frontend`.
3. Confirm build settings:
   - **Framework Preset:** Next.js
   - **Node.js Version:** `20.x` (matches `.nvmrc`)
   - **Install Command:** `npm ci`
   - **Build Command:** `npm run build`
4. Set Frontend production environment variables:
   - `NEXT_PUBLIC_QUILL_DATA_SOURCE=api`
   - `NEXT_PUBLIC_QUILL_API_URL=https://<your-deployed-quill-backend-domain>` *(no trailing slash, no `/api/v1`)*
   - `NEXT_PUBLIC_SITE_URL=https://quill-gules-seven.vercel.app`
   - `REVALIDATE_SECRET=<shared-secret-matching-backend>` *(server-only; NEVER prefix with `NEXT_PUBLIC_`)*
5. Redeploy the frontend after `NEXT_PUBLIC_*` changes so Next.js inlines updated public configuration into client bundles.

---

## 4. Required Environment Variables

### Backend (`Quill-Backend/.env.example`)

| Variable | Service | Required? | Production Format / Notes |
| --- | --- | --- | --- |
| `DATABASE_URL` | Neon Postgres | **Required** | Pooled Neon URI with `?sslmode=require` |
| `DATABASE_URL_UNPOOLED` | Neon Postgres | Recommended | Direct URI used by `npm run db:migrate:ci` |
| `BETTER_AUTH_SECRET` | Better Auth | **Required** | 32+ char high-entropy random hex (`openssl rand -hex 32`) |
| `BETTER_AUTH_URL` | Better Auth | **Required** | Deployed backend HTTPS origin (no trailing slash) |
| `QUILL_APP_URL` | Email + Auth | **Required** | `https://quill-gules-seven.vercel.app` |
| `CORS_ALLOWED_ORIGINS` | CORS + Auth | **Required** | `https://quill-gules-seven.vercel.app` (no wildcards/localhost) |
| `CORS_PREVIEW_ORIGIN_PATTERNS` | CORS + Auth | Optional | Scoped HTTPS pattern e.g. `https://quill-*-*.vercel.app` |
| `BETTER_AUTH_TRUSTED_ORIGINS` | Better Auth | Optional | Extra comma-separated HTTPS origins |
| `ALLOW_VERCEL_PREVIEW_ORIGINS` | CORS | Optional | Keep `false` in production |
| `CROSS_SITE_COOKIES` | Better Auth | **Required** (cross-domain) | `true` when frontend and backend use different HTTPS domains |
| `EMAIL_PROVIDER` | Phase 9 Email | **Required** for mail | `disabled` \| `resend` \| `postmark` \| `webhook` |
| `EMAIL_API_KEY` | Phase 9 Email | Required for Resend/Postmark | Provider API key (or optional Bearer secret for webhook) |
| `EMAIL_FROM` | Phase 9 Email | Required if mail active | Verified sender e.g. `"Quill <no-reply@your-domain>"` |
| `EMAIL_REPLY_TO` | Phase 9 Email | Optional | Editorial reply-to address |
| `EMAIL_WEBHOOK_URL` | Phase 9 Email | Required if `webhook` | Valid HTTPS relay URL |
| `EMAIL_TIMEOUT_MS` | Phase 9 Email | Optional | Integer `1000`–`30000` (default `8000`) |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob | Required for uploads | Token from Vercel Blob Store |
| `FRONTEND_REVALIDATE_URL` | Revalidation | Recommended | `https://quill-gules-seven.vercel.app/api/revalidate` |
| `REVALIDATE_SECRET` | Revalidation | Recommended | 16+ char shared Bearer secret matching Frontend |

### Frontend (`Quill-Frontend/.env.example`)

| Variable | Required? | Scope | Production Value / Notes |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_QUILL_DATA_SOURCE` | **Required** | Public | `api` |
| `NEXT_PUBLIC_QUILL_API_URL` | **Required** | Public | Deployed `Quill-Backend` HTTPS root URL (no `/api/v1`) |
| `NEXT_PUBLIC_SITE_URL` | **Required** | Public | `https://quill-gules-seven.vercel.app` |
| `REVALIDATE_SECRET` | Recommended | **Server-only** | Matches `Quill-Backend` `REVALIDATE_SECRET` |

---

## 5. Database Setup (Neon PostgreSQL)

1. Provision a Neon PostgreSQL database and copy both the **pooled** (`DATABASE_URL`) and **direct** (`DATABASE_URL_UNPOOLED`) SSL connection strings (`?sslmode=require`).
2. Take a Neon branch snapshot before applying migrations to production.
3. Run versioned Drizzle migrations against `DATABASE_URL_UNPOOLED` (never use `db:push` in production):
   ```bash
   cd Quill-Backend
   npm run db:check
   npm run db:migrate:ci
   ```
4. For initial bootstrap of a brand-new database only, optionally seed baseline taxonomy/settings (`npm run db:seed`) or provision the initial administrator:
   ```bash
   npm run create:admin -- admin@your-domain.com "<strong-password>" "Quill Admin" admin
   ```

---

## 6. Transactional Email Provider Setup

Supported Phase 9 providers: **Resend**, **Postmark**, or **HTTPS Webhook**.

1. **Select provider:** Choose `resend`, `postmark`, or `webhook`.
2. **Verify sender domain:** Add provider DNS records (SPF, DKIM, DMARC) for your sending domain (`EMAIL_FROM` domain) inside your DNS/provider console.
3. **Configure sender:** Set `EMAIL_FROM` (e.g. `Quill <no-reply@quill.example>`) and optional `EMAIL_REPLY_TO`.
4. **Add credentials:** Set `EMAIL_PROVIDER` and `EMAIL_API_KEY` (plus `EMAIL_WEBHOOK_URL` for `webhook`) in Vercel backend env vars.
5. **Set canonical app URL:** Set `QUILL_APP_URL=https://quill-gules-seven.vercel.app` so verification, reset, confirm, and unsubscribe links route to the deployed frontend.
6. **Verify live email flows:**
   - **Verification:** Register a test account on `/register`, confirm email arrives in inbox, open `/verify-email?token=...`, and verify sign-in succeeds on `/login`.
   - **Password reset:** Request reset on `/forgot-password`, open `/reset-password?token=...`, set new password, and verify old sessions are revoked.
   - **Newsletter confirm:** Subscribe via footer form, open `/newsletter/confirm?token=...`, confirm status becomes `active`.
   - **Newsletter unsubscribe:** Click unsubscribe link (`/newsletter/unsubscribe?token=...`), confirm status becomes `unsubscribed`.

---

## 7. Vercel Blob & Cache Revalidation Setup

### Vercel Blob
1. Create a Vercel Blob store attached to the `Quill-Backend` project (or copy `BLOB_READ_WRITE_TOKEN` into backend env vars).
2. `/api/v1/admin/media` validates file type (`jpeg`, `png`, `webp`, `avif`), size (`<= 4 MB`), enforces timeouts, cleans up orphaned blobs on DB errors, and returns `503` without exposing tokens when unconfigured.

### Cache Revalidation Webhook
1. Generate a shared secret (`openssl rand -hex 32`) and set it as `REVALIDATE_SECRET` in **both** `Quill-Backend` and `Quill-Frontend` (server-side only).
2. In `Quill-Backend`, set `FRONTEND_REVALIDATE_URL=https://quill-gules-seven.vercel.app/api/revalidate`.
3. Whenever admin content, settings, or scheduled publishing updates content, `Quill-Backend` calls `FRONTEND_REVALIDATE_URL` with `Authorization: Bearer <REVALIDATE_SECRET>` over HTTPS (`5000ms` timeout).

---

## 8. Production Verification Checklist

Run these non-destructive checks after setting production environment variables and redeploying both projects:

1. **Health & Readiness:** `GET https://<backend-domain>/api/v1/health` -> expects HTTP `200`, `services.database: "connected"`, `services.emailConfigured: true`, `services.mediaStorageConfigured: true`.
2. **CORS & Auth Cookies:** Inspect `/api/auth/get-session` from `https://quill-gules-seven.vercel.app` browser DevTools; confirm `Access-Control-Allow-Origin: https://quill-gules-seven.vercel.app`, `Access-Control-Allow-Credentials: true`, and session cookie `SameSite=None; Secure; HttpOnly`.
3. **Frontend Revalidation Endpoint:** Send authenticated `POST https://quill-gules-seven.vercel.app/api/revalidate` with `Authorization: Bearer <REVALIDATE_SECRET>` and `{ "paths": ["/"] }` -> expects HTTP `200` (`revalidated: true`). Unauthenticated requests must return `401`.
4. **Public Content & Security Headers:** Confirm `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy` headers on both frontend and backend responses.
5. **Schedules:** Confirm `expire-opportunities` appears in Vercel Project -> Cron/Schedules for `Quill-Backend`.

---

## 9. Common Deployment Errors

| Symptom | Likely Cause | Resolution |
| --- | --- | --- |
| Login succeeds then `/api/auth/get-session` returns `null` | `CROSS_SITE_COOKIES` is `false` across different domains | Set `CROSS_SITE_COOKIES=true` on `Quill-Backend` and verify HTTPS + `CORS_ALLOWED_ORIGINS` |
| `CORS` / `403` error on auth/API calls | Missing `https://quill-gules-seven.vercel.app` in `CORS_ALLOWED_ORIGINS` | Set `CORS_ALLOWED_ORIGINS=https://quill-gules-seven.vercel.app` on backend |
| Frontend stays in mock mode in production | `NEXT_PUBLIC_QUILL_DATA_SOURCE` omitted or `mock` | Set `NEXT_PUBLIC_QUILL_DATA_SOURCE=api` + `NEXT_PUBLIC_QUILL_API_URL` and trigger a fresh frontend build |
| Registration returns `503 EMAIL_DELIVERY_FAILED` | `EMAIL_PROVIDER` set without valid `EMAIL_API_KEY` / verified `EMAIL_FROM` | Check `EMAIL_API_KEY` and sender domain verification in provider dashboard |
| Media upload returns `503` | Missing `BLOB_READ_WRITE_TOKEN` | Connect Vercel Blob store / add `BLOB_READ_WRITE_TOKEN` to `Quill-Backend` |
| Published stories still show stale cache on frontend | `FRONTEND_REVALIDATE_URL` or `REVALIDATE_SECRET` mismatch | Ensure `FRONTEND_REVALIDATE_URL=https://quill-gules-seven.vercel.app/api/revalidate` and matching `REVALIDATE_SECRET` on both projects |

---

## 10. Rollback Procedure

1. **Application Rollback (Vercel):** Open the affected project (`Quill-Backend` or `Quill-Frontend`) -> **Deployments** -> select the previous known-good production deployment -> **Promote to Production** (instant rollback without rebuilding).
2. **Database Rollback (Neon):** Never run destructive down-migrations in production. If a schema migration or bad data write caused issues, restore the pre-deploy **Neon branch snapshot** (Point-in-Time Recovery) or apply a forward corrective migration.
3. **CI Enforcement:** Root `.github/workflows/ci.yml` verifies `db:check`, unit/integration tests, TypeScript checks, ESLint, and production builds for both `Quill-Backend` and `Quill-Frontend` on every push/PR to `main`.
