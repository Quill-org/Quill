# Quill — Production Deployment Guide

This guide covers deploying the **unified Quill application** (`Quill-org/Quill`) on Vercel with **Supabase** (PostgreSQL, Supabase Auth + Google OAuth, and Supabase Storage), Drizzle ORM, Vercel Schedules, and optional Phase 9 transactional email delivery.

---

## 1. Hosting Architecture

- **Repository:** `https://github.com/Quill-org/Quill` (production branch: `main`, unified Next.js App Router codebase at repository root)
- **Hosting (Vercel):**
  - Framework Preset: Next.js (App Router, Node.js `20.x`)
  - Public SSR pages query PostgreSQL directly on the server when `DATABASE_URL` is set, while interactive browser flows call same-origin `/api/v1/*` and `/api/auth/*` endpoints cleanly.
  - Cron / Schedule config: `vercel.json` triggers `POST /api/schedules/expire` hourly (`0 * * * *`).
- **Database:** Supabase PostgreSQL (`pg.Pool` + `drizzle-orm/node-postgres`)
- **Authentication:** Supabase Auth (`@supabase/ssr` + `@supabase/supabase-js`) synchronized with Quill's PostgreSQL `user`, `session`, and `account` tables
- **Media Storage:** Supabase Storage public bucket (default: `quill-media`, override via `SUPABASE_STORAGE_BUCKET`)
- **Email Delivery:** Native Supabase Auth mail by default, or custom Phase 9 adapter (`resend`, `postmark`, or custom HTTPS `webhook`)

---

## 2. Deployment Setup (Vercel + Supabase)

1. In Supabase, create a project and note:
   - **Project URL:** `https://<project-ref>.supabase.co` -> `NEXT_PUBLIC_SUPABASE_URL`
   - **Anon / Publishable Key:** -> `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - **Service Role / Secret Key (server-only):** -> `SUPABASE_SERVICE_ROLE_KEY`
   - **Database Connection Strings:**
     - Pooled URI (Transaction/Session Pooler) -> `DATABASE_URL`
     - Direct URI (port 5432, for schema migrations) -> `DATABASE_URL_UNPOOLED`
2. In Supabase **Storage**, create a **public** bucket named `quill-media` (or set `SUPABASE_STORAGE_BUCKET` to match your bucket name).
3. In Supabase **Authentication -> URL Configuration**:
   - Set **Site URL** to your canonical HTTPS domain (e.g. `https://quill-ten-theta.vercel.app`).
   - Add Redirect URLs:
     - `http://localhost:3000/api/auth/callback`
     - `http://localhost:3000/verify-email`
     - `http://localhost:3000/reset-password`
     - `https://<your-production-domain>/api/auth/callback`
     - `https://<your-production-domain>/verify-email`
     - `https://<your-production-domain>/reset-password`
4. *(Optional)* In Supabase **Authentication -> Providers -> Google**, enable Google OAuth and configure your Google Client ID/Secret with Supabase's callback URL (`https://<project-ref>.supabase.co/auth/v1/callback`).
5. In Vercel, connect the repository `Quill-org/Quill` (`main` branch, root directory `.`), configure environment variables from Section 3, and deploy with Node.js `20.x`.

---

## 3. Required Environment Variables

| Variable | Service | Required? | Scope / Format |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_QUILL_DATA_SOURCE` | App Mode | Recommended | Public (`api`; defaults automatically to API/DB mode when Supabase/DB env vars are configured) |
| `NEXT_PUBLIC_QUILL_API_URL` | API Base | Optional | Public (leave blank for unified same-origin deployment) |
| `NEXT_PUBLIC_SITE_URL` | SEO / Links | **Required** | Public canonical HTTPS origin (`https://...`) |
| `QUILL_APP_URL` | Auth + Mail | **Required** | Server canonical HTTPS origin (`https://...`) |
| `DATABASE_URL` | Supabase Postgres | **Required** | Pooled `postgresql://...` URI for runtime queries |
| `DATABASE_URL_UNPOOLED` | Supabase Postgres | Recommended | Direct `postgresql://...` URI used by `npm run db:migrate` |
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase | **Required** | Public `https://<project-ref>.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase Auth | **Required** | Public anon/publishable key |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase Admin/Storage | **Required** | **Server-only** secret key (never prefix with `NEXT_PUBLIC_`) |
| `SUPABASE_STORAGE_BUCKET` | Supabase Storage | Optional | Defaults to `quill-media` |
| `SUPABASE_GOOGLE_OAUTH_ENABLED` | Supabase Auth | Optional | Set `false` to hide Google sign-in; defaults enabled |
| `EMAIL_PROVIDER` | Phase 9 Email | Optional | `disabled` \| `resend` \| `postmark` \| `webhook` |
| `EMAIL_API_KEY` | Phase 9 Email | Required for Resend/Postmark | Server-only API key |
| `EMAIL_FROM` | Phase 9 Email | Required if custom mail active | Verified sender e.g. `Quill <no-reply@your-domain>` |
| `REVALIDATE_SECRET` | Revalidation | Optional | 16+ char Bearer secret if using webhook revalidation |
| `FRONTEND_REVALIDATE_URL` | Revalidation | Optional | External revalidation URL (in-process revalidation runs automatically) |

---

## 4. Database Migrations & Admin Bootstrap

Run versioned Drizzle migrations once your Supabase `DATABASE_URL` / `DATABASE_URL_UNPOOLED` are set in `.env.local`:

```bash
npm run db:check
npm run db:migrate
```

Optionally seed baseline taxonomy/settings (`npm run db:seed`) or create your first admin user in Supabase Auth + Quill Postgres:

```bash
npm run create:admin -- admin@your-domain.com "<strong-password>" "Quill Admin" admin
```

Verify production env configuration before deploying:

```bash
npm run env:check:prod
```

---

## 5. Production Verification Checklist

1. **Health & Readiness:** `GET https://<domain>/api/v1/health` -> expects HTTP `200`, `services.database: "connected"`, `services.supabaseAuthConfigured: true`, and `services.mediaStorageConfigured: true`.
2. **Homepage & Content SSR:** Load `/` and `/articles/<slug>` directly with no `NEXT_PUBLIC_QUILL_API_URL` required -> confirms server renders Postgres data cleanly.
3. **Auth Session & OAuth:** Sign up / sign in on `/login`, inspect `GET /api/auth/get-session`, confirm HttpOnly session cookies work on same origin.
4. **Media Uploads:** Upload cover image in `/admin` or `/writer` and verify object creation in Supabase Storage bucket (`quill-media`).
5. **Schedules:** Confirm `/api/schedules/expire` appears in Vercel Project -> Cron/Schedules.
