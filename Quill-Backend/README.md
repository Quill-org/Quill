# Quill Backend (`quill-backend`)

Standalone headless API backend extracted from Quill, ready to power a separate frontend web or mobile application.

## Quick Start

1. Copy `.env.example` to `.env.local` and configure credentials:
   - `DATABASE_URL` / `DATABASE_URL_UNPOOLED` (Neon Postgres)
   - `BLOB_READ_WRITE_TOKEN` (Vercel Blob, for `/api/v1/admin/media`)
   - `BETTER_AUTH_SECRET` & `BETTER_AUTH_URL` (defaults to `http://localhost:4000`)
- `CORS_ALLOWED_ORIGINS` (comma-separated frontend origins; local dev origins are automatically included only outside `NODE_ENV=production`)
- `CORS_PREVIEW_ORIGIN_PATTERNS` / `BETTER_AUTH_TRUSTED_ORIGINS` (optional scoped preview patterns such as `https://quill-frontend-*.vercel.app`; wildcard `*.vercel.app` is no longer unconditionally trusted)
   - `REVALIDATE_SECRET`
2. Install dependencies:
   ```bash
   npm install
   ```
3. Apply migrations & seed verified editorial content/opportunities (if targeting a fresh database):
   ```bash
   npm run db:migrate
   npm run db:seed
   ```
   (See [docs/database-workflow.md](./docs/database-workflow.md) for migration generation, verification, and staging/production deployment workflow.)
4. Start the API server on port `4000` (keeping port `3000` free for your new frontend):
   ```bash
   npm run dev
   ```

## CORS & Cross-Origin Authentication

- Request middleware (`src/proxy.ts`) handles `OPTIONS` preflight requests and applies `Access-Control-Allow-Origin` and `Access-Control-Allow-Credentials: true` across `/api/*` for allowed origins in `CORS_ALLOWED_ORIGINS` (plus localhost dev origins only when `NODE_ENV !== "production"`).
- Better Auth (`src/lib/auth.ts`) synchronizes `trustedOrigins` via `getTrustedAuthOrigins()` (`CORS_ALLOWED_ORIGINS`, optional `CORS_PREVIEW_ORIGIN_PATTERNS` / `BETTER_AUTH_TRUSTED_ORIGINS`, and `BETTER_AUTH_URL`). Unconditional `*.vercel.app` wildcard trust is disabled.
- When developing locally on `localhost` ports (`localhost:3000` calling `localhost:4000`), use `credentials: "include"` in `fetch()`.
- When deploying frontend and backend on separate HTTPS domains, set `CROSS_SITE_COOKIES=true` and list your frontend HTTPS URL in `CORS_ALLOWED_ORIGINS`.

## Response Contract

- **Success:** `{ "ok": true, "data": ... }`
- **Error:** `{ "ok": false, "error": { "code": "...", "message": "...", "details": ... } }`
- See [docs/public-api-contract.md](./docs/public-api-contract.md) for full query validation, pagination, sorting, filtering, error codes, and payload schemas.

## Endpoint Reference

### Public Discovery & Editorial Content
- `GET /` — API manifest listing available endpoints
- `GET /api/v1/health` — Database health check (`?settings=1` includes site settings)
- `GET /api/v1/settings` — Public site settings (`heroHeadline`, `announcementText`, etc.)
- `GET /api/v1/homepage` — Aggregated, deduplicated payload for landing pages (`settings`, `featuredArticle`, `latestNews`, `featuredGuides`, `trendingArticles`, `closingSoonOpportunities`, `featuredOpportunities`, `categories`)
- `GET /api/v1/articles` — List published articles/content (`?type=&category=&topic=&region=&placement=&q=&sort=latest|oldest&page=&pageSize=|limit=`)
- `GET /api/v1/articles/:slug` — Single published article by slug (`?includeRelated=1` returns `{ article, related }`)
- `GET /api/v1/news` — List published news (`?category=&region=&topic=&placement=&q=&sort=&page=&pageSize=|limit=`)
- `GET /api/v1/news/:slug` — Single published news story (`?includeRelated=1`)
- `GET /api/v1/guides` — List published guides (`?category=&region=&topic=&placement=&q=&sort=&page=&pageSize=|limit=`)
- `GET /api/v1/guides/:slug` — Single published guide (`?includeRelated=1`)
- `GET /api/v1/discover` — List published discover resources (`?category=&topic=&region=&placement=&q=&sort=&page=&pageSize=|limit=`)
- `GET /api/v1/discover/:slug` — Single published discover resource (`?includeRelated=1`)
- `GET /api/v1/opportunities` — List public opportunities (`?type=&region=&fundingType=&workMode=&availability=&featured=&q=&sort=deadline|latest&page=&pageSize=|limit=`)
- `GET /api/v1/opportunities/:slug` — Single public opportunity by slug (`?includeRelated=1` returns `{ opportunity, related }`)
- `GET /api/v1/search` — Cross-platform search (`?q=&type=&category=&region=&availability=&limit=`, rate limited)
- `GET /api/v1/taxonomy` — Categories, tags, and public authors (`?kind=categories|tags|authors|all&sectionScope=&limit=`)

### Reader Actions & Tracking
- `POST /api/v1/contact` — Submit editorial contact form (rate limited)
- `POST /api/v1/newsletter/subscribe` — Start newsletter subscription (rate limited; stores hashed expiring token and never returns confirmation tokens in the HTTP response; requires external email provider in a later phase for inbox delivery)
- `GET|POST /api/v1/newsletter/confirm` — Confirm single-use expiring subscription token (`?token=...` or `{ token }`, rate limited)
- `GET|POST /api/v1/newsletter/unsubscribe` — Unsubscribe using token
- `POST /api/v1/events` — Record outbound application clicks and analytics events

### Auth & Account APIs
- `GET|POST /api/auth/*` — Better Auth endpoints (`/api/auth/sign-up/email`, `/api/auth/sign-in/email`, `/api/auth/sign-out`, `/api/auth/get-session`, `/api/auth/send-verification-email`, `/api/auth/verify-email`, `/api/auth/request-password-reset`, `/api/auth/reset-password`, `/api/auth/change-password`)
- `GET|PATCH /api/v1/account` — Read or update authenticated user profile (`name`, `image`; role changes rejected)
- `GET|DELETE /api/v1/account/sessions` — List or revoke active sessions belonging to the authenticated user
- `POST /api/v1/account/password` — Change password and revoke other sessions

> **Note (Email Delivery Dependency):** Transactional email delivery for registration verification and password recovery is deferred to Phase 9 (`src/lib/email-dispatch.ts`). Verification and reset tokens are securely generated, hashed, and expired without being exposed in HTTP responses or logs. See [docs/auth-architecture.md](./docs/auth-architecture.md) for full details on roles (`reader`, `writer`, `editor`, `admin`), rate limits, and dev vs. production cookie behavior.

### Admin CMS (Staff Session Required: `editor` or `admin`)
- `GET /api/v1/admin/session` — Verify current staff session (`admin` / `editor`)
- `GET /api/v1/admin/analytics` — Dashboard overview metrics, top outbound clicks, search queries, audit log
- `GET|POST /api/v1/admin/content` — List all content statuses & create new entries
- `GET|PATCH|DELETE /api/v1/admin/content/:id` — Read, update, or delete editorial content
- `GET|POST /api/v1/admin/opportunities` — List all opportunity statuses & create new listings
- `GET|PATCH|DELETE /api/v1/admin/opportunities/:id` — Read, update, or delete opportunities
- `GET|POST|DELETE /api/v1/admin/media` — Vercel Blob media management
- `GET|PATCH /api/v1/admin/messages` — Editorial inbox review & status updates
- `GET|PATCH /api/v1/admin/newsletter` — Subscriber management & CSV export (`?format=csv`)
- `GET|PATCH|POST /api/v1/admin/settings` — Read/update site settings & create staff users (`admin` role required for mutations)
- `GET|POST|DELETE /api/v1/admin/taxonomy` — Create/remove categories, tags, and authors

### Operations & Cron
- `POST /api/v1/revalidate` — Bearer-protected cache revalidation (`Authorization: Bearer <REVALIDATE_SECRET>`)
- `POST /api/schedules/expire` — Hourly scheduled sync expiring passed deadlines & publishing scheduled drafts (`vercel.json`)

## Repository Structure

```text
.
├── .github/
│   ├── ISSUE_TEMPLATE/        # Bug report and feature request templates
│   ├── workflows/ci.yml       # GitHub Actions CI (typecheck, lint, build)
│   └── PULL_REQUEST_TEMPLATE.md
├── scripts/                   # Database seed and admin provisioning scripts
├── src/
│   ├── app/
│   │   ├── route.ts           # Root API endpoint manifest (GET /)
│   │   └── api/               # REST & Better Auth route handlers
│   ├── db/                    # Drizzle ORM client & PostgreSQL schemas
│   ├── lib/                   # Auth, CORS, validation, rate limiting, response helpers
│   ├── services/              # Business logic & database provider
│   ├── types/                 # Shared TypeScript domain & error contracts
│   └── proxy.ts               # API CORS & preflight request middleware
├── CONTRIBUTING.md
├── LICENSE
└── vercel.json
```

## Contributing & License

- See [CONTRIBUTING.md](./CONTRIBUTING.md) for local setup and quality checks (`npm run typecheck`, `npm run lint`, `npm run build`).
- Licensed under the [MIT License](./LICENSE).

