# Quill — Complete Project Documentation

> **Document Status:** Audited directly against repository `Quill-org/Quill` (`main` branch working tree) on December 3, 2026.  
> **Verification Boundary:** All architectural, code, route, schema, migration, test, and configuration claims below come directly from repository files and local CLI runs. Nothing is marked production-verified where live database credentials, Vercel project access, external email providers, or live HTTP traffic were unavailable.

---

## Status Legend

Throughout this document, implementation and readiness states are distinguished explicitly:

| Status Tag | Meaning |
| --- | --- |
| **Implemented in code** | Source files, routes, schemas, UI components, and handlers exist in the repository. |
| **Tested locally** | Verified via Node unit/contract tests (`node --test`), `tsc --noEmit`, ESLint, Drizzle schema checks (`db:check`), or `next build` in a local offline/sandboxed environment. |
| **Configured locally** | Configuration/example files and local scripts exist cleanly without live secrets committed. |
| **Configured in external service** | Provisioned inside Neon, Vercel, DNS, Vercel Blob, or an email provider dashboard. |
| **Deployed** | Built and published to a live hosting environment from pushed Git commits. |
| **Verified against live production** | Confirmed via live HTTP requests, real PostgreSQL queries, browser session/cookie flows, or inbox/storage delivery. |

---

## 1. Project Overview

### What Quill Is
**Quill** is a research-driven digital publishing, news, editorial guide, and curated opportunities platform. It pairs a long-form publication and field guide reader experience with a structured verified-opportunities directory (scholarships, grants, fellowships, and internships) and an authenticated multi-role publishing workflow.

### Purpose and Target Audience
- **Readers:** Discover news dispatches, editorial analysis, research guides, and deadline-tracked global/regional opportunities; maintain personal bookmarks and favorites; submit content quality reports; subscribe to double-opt-in briefings; and manage their account sessions.
- **Writers:** Maintain a public author profile, draft long-form or news pieces with safe Markdown, autosave work-in-progress, submit drafts for editorial review, address revision notes, and track submission status.
- **Editors:** Triage an editorial submission queue, claim and review drafts round-by-round, issue revision requests with writer-visible feedback and internal editorial notes, approve submissions, and publish or archive content, plus manage taxonomy, media, opportunities, and reader messages.
- **Administrators:** Govern platform-wide operations, inspect real metrics, search and filter user accounts, assign roles (`reader`, `writer`, `editor`, `admin`), suspend/reactivate accounts (immediately terminating sessions and protecting the final active admin), edit safe content metadata without bypassing editorial workflow locks, review immutable audit logs, and manage publication settings.

### Content Categories and Publishing Areas
- **Articles / Editorial (`article`):** Core analytical features and long-form journalism (`/articles/[slug]`).
- **News (`news`):** Timely reporting and dispatches (`/news`, `/articles/[slug]`).
- **Guides (`guide`):** Actionable, structured reference guides (`/guides`).
- **Discover (`discover`):** Multi-format research hub combining editorial archives with open opportunities (`/discover`).
- **Opportunities (`opportunity`):** Curated fellowships, scholarships, internships, and grants with country/region eligibility, funding type, work mode, verification badges, and fixed/rolling/ongoing deadline tracking (`/opportunities`, `/opportunities/[slug]`).

### Current Project Status
- **Phases 1–10** are **Implemented in code** and **Tested locally** across both `Quill-Backend` and `Quill-Frontend` (`51/51` backend tests passing, `76/76` frontend tests passing, TypeScript/ESLint/Drizzle checks/Next.js builds passing).
- **Live Cloud Setup & Deployment:** Application code through Phase 10 is committed on `main` (tracking `origin/main` at `ce34a96`), while these new root documentation files (`QUILL_COMPLETE_PROJECT_DOCUMENTATION.md`, `QUILL_MANUAL_DEPLOYMENT_CHECKLIST.md`) are untracked locally. However, migrations `0000`–`0004` are **not confirmed applied** to any live PostgreSQL instance, transactional email defaults to `EMAIL_PROVIDER=disabled` awaiting live credentials, a production `Quill-Backend` deployment/URL is **not confirmed provisioned**, and live verification against `https://quill-gules-seven.vercel.app` and a live backend remains **Unknown / Requires verification**.

---

## 2. Repository Structure

`Quill-org/Quill` is a monorepo containing two independent Next.js 16 applications (`Quill-Backend` and `Quill-Frontend`) sharing a root `.git` repository, CI workflow, and deployment documentation.

```text
Quill/
├── .github/
│   └── workflows/
│       └── ci.yml                       # Root CI running checks/builds for Backend & Frontend
├── DEPLOYMENT.md                        # Production deployment & rollback guide (Phase 10)
├── QUILL_COMPLETE_PROJECT_DOCUMENTATION.md
├── QUILL_MANUAL_DEPLOYMENT_CHECKLIST.md
├── README.md
├── Quill-Backend/
│   ├── .github/workflows/ci.yml         # Legacy subfolder CI (not triggered at repo root)
│   ├── .env.example                     # Backend environment variable contract (no secrets)
│   ├── .nvmrc                           # Node 20 runtime pin
│   ├── .vercelignore
│   ├── docs/
│   │   ├── auth-architecture.md         # Phase 2 auth documentation (contains stale Phase 9 note)
│   │   ├── database-workflow.md         # Drizzle migration & Neon workflow
│   │   ├── markdown-policy.md           # Sanitized Markdown rules
│   │   └── public-api-contract.md       # Public `/api/v1` endpoint contract
│   ├── drizzle/
│   │   ├── 0000_initial_stabilized_schema.sql
│   │   ├── 0001_phase5_reader_engagement.sql
│   │   ├── 0002_phase6_writer_author_link.sql
│   │   ├── 0003_phase7_editorial_workflow.sql
│   │   ├── 0004_phase8_admin_audit_indexes.sql
│   │   └── meta/                        # _journal.json + 0000..0004 schema snapshots
│   ├── scripts/
│   │   ├── check-production-env.ts      # Non-destructive Phase 10 production env validator
│   │   ├── create-admin.ts              # CLI admin provisioning script
│   │   └── seed.ts                      # Initial seed script
│   ├── src/
│   │   ├── app/
│   │   │   ├── route.ts                 # Root GET / endpoint manifest
│   │   │   └── api/
│   │   │       ├── auth/[...all]/       # Better Auth handler + delivery status wrapper
│   │   │       ├── schedules/expire/    # Hourly scheduled opportunity expiration & draft publish
│   │   │       └── v1/                  # Public, account, engagement, writer, editorial, admin, system routes
│   │   ├── db/
│   │   │   ├── auth-schema.ts           # Better Auth tables (user, session, account, verification)
│   │   │   ├── index.ts                 # Neon HTTP Drizzle client & health check
│   │   │   └── schema.ts                # Full relational schema & indexes
│   │   ├── lib/
│   │   │   ├── admin/                   # Phase 8 atomic user role/ban CTEs & mutation engine
│   │   │   ├── editorial/               # Phase 7 atomic transition CTEs & workflow engine
│   │   │   ├── email/                   # Phase 9 config validator, templates, delivery adapters
│   │   │   ├── env/                     # Phase 10 production env audit logic
│   │   │   ├── external/                # Vercel Blob & revalidation webhook adapters
│   │   │   ├── validation/              # Zod & parser modules per domain
│   │   │   ├── auth.ts                  # Better Auth configuration, hooks, RBAC plugin
│   │   │   ├── auth-guards.ts           # Session, ban, verified-email, role/permission guards
│   │   │   ├── auth-security.ts         # Password strength & verification token hashing
│   │   │   ├── cors.ts                  # CORS & trusted auth origins
│   │   │   ├── db-errors.ts             # Safe SQL error mapper & URI secret redactor
│   │   │   ├── email-dispatch.ts        # Better Auth verification/reset email dispatcher
│   │   │   ├── newsletter.ts            # Token helpers & newsletter confirmation dispatcher
│   │   │   ├── rate-limit.ts            # Postgres-backed rate limiter
│   │   │   └── roles.ts                 # 4-role hierarchy & granular permissions
│   │   ├── services/                    # Domain & provider services (editorial, admin, writer, public)
│   │   ├── types/                       # Shared domain & ServiceError definitions
│   │   └── proxy.ts                     # Next.js 16 /api/* CORS & OPTIONS proxy middleware
│   ├── tests/                           # 10 Node test suites covering Phases 1–10
│   ├── drizzle.config.ts
│   ├── next.config.ts
│   ├── package.json
│   └── vercel.json                      # Vercel cron trigger for /api/schedules/expire
└── Quill-Frontend/
    ├── .env.example                     # Frontend env contract (client-safe + REVALIDATE_SECRET)
    ├── .nvmrc                           # Node 20 runtime pin
    ├── public/                          # Static images and editorial media assets
    ├── src/
    │   ├── app/                         # App Router pages (public, auth, account, writer, editorial, admin, /api/revalidate)
    │   ├── components/                  # UI components grouped by domain (admin, auth, editorial, engagement, writer, shared)
    │   ├── data/                        # Mock editorial datasets & navigation definitions
    │   ├── lib/                         # API client, domain mappers, auth/writer/editorial/engagement/admin/revalidate modules
    │   ├── services/                    # Content services & mock/api provider selector
    │   └── types/                       # Shared frontend domain/service types
    ├── tests/                           # 19 Node integration & contract test suites
    ├── next.config.ts
    └── package.json
```

### Package Scripts & Key Commands

| Workspace | Command | Purpose |
| --- | --- | --- |
| `Quill-Backend` | `npm run dev` | Starts Next.js backend dev server on port `4000` (`next dev -p 4000`) |
| `Quill-Backend` | `npm run build` / `npm start` | Builds and runs production server on port `4000` |
| `Quill-Backend` | `npm test` | Runs all backend suites (`node --test tests/*.test.ts`) |
| `Quill-Backend` | `npm run typecheck` | Runs `tsc --noEmit` |
| `Quill-Backend` | `npm run lint` | Runs `eslint` |
| `Quill-Backend` | `npm run db:check` | Validates Drizzle schema vs `drizzle/meta/` (`drizzle-kit check`) |
| `Quill-Backend` | `npm run db:generate` | Generates additive SQL migrations (`drizzle-kit generate`) |
| `Quill-Backend` | `npm run db:migrate` / `db:migrate:ci` | Applies migrations using `.env.local` or runtime CI env |
| `Quill-Backend` | `npm run env:check:prod` | Audits production environment readiness (`tsx scripts/check-production-env.ts`) |
| `Quill-Frontend` | `npm run dev` | Starts Next.js frontend dev server on default port `3000` |
| `Quill-Frontend` | `npm run build` / `npm start` | Builds and serves production frontend |
| `Quill-Frontend` | `npm test` | Runs all frontend contract & unit tests (`node --test tests/*.test.ts`) |
| `Quill-Frontend` | `npm run typecheck` | Runs `tsc --noEmit` |
| `Quill-Frontend` | `npm run lint` | Runs `eslint .` |

Package manager lockfiles (`package-lock.json`) are present in both apps; CI uses `npm ci`.

---

## 3. Technology Stack

All versions below are verified from `Quill-Backend/package.json` and `Quill-Frontend/package.json`:

### `Quill-Backend`
| Category | Package / Tool | Version | Role in Quill |
| --- | --- | --- | --- |
| Framework | `next` | `^16.4.6` | App Router headless API routes, proxy middleware (`src/proxy.ts`), cache revalidation |
| Runtime | Node.js | `>=20.0.0` (`.nvmrc`: `20`) | Serverless execution & native ESM `node --test` runner |
| Language | `typescript` | `^6.0.3` | Strict static typing across services, validation, and Drizzle schemas |
| Database Driver | `@neondatabase/serverless` | `^1.2.2` | Stateless HTTP PostgreSQL driver (`neon-http`) for Vercel serverless functions |
| ORM & Migrations | `drizzle-orm` / `drizzle-kit` | `^0.45.4` / `^0.31.11` | Typed PostgreSQL schema, queries, CTE SQL helpers, migration generation |
| Authentication | `better-auth` | `^1.7.29` | Email/password auth, verification, password reset, `admin` plugin, rate-limited auth endpoints |
| Validation | `zod` | `^4.6.7` | Request body/query validation across public, account, engagement, writer, editorial, and admin APIs |
| Storage | `@vercel/blob` | `^2.9.0` | Media upload & deletion for `/api/v1/admin/media` |
| Platform Telemetry/Cron | `@vercel/functions`, `@vercel/schedules` | `^3.12.0`, `^0.0.3` | Runtime metrics (`metric(...)`) & scheduled job handler (`/api/schedules/expire`) |
| Email Delivery | Native `fetch` + `AbortSignal.timeout` | Built-in | Provider adapters (`resend`, `postmark`, `webhook`) in `src/lib/email/service.ts` |
| Tooling | `eslint`, `eslint-config-next`, `tsx`, `dotenv-cli` | `^9.39.5`, `^16.4.6`, `^4.23.15`, `^11.1.0` | Linting, TypeScript CLI scripts (`seed`, `create-admin`, `env:check:prod`) |

### `Quill-Frontend`
| Category | Package / Tool | Version | Role in Quill |
| --- | --- | --- | --- |
| Framework | `next` | `^16.4.6` | App Router SSR/SSG/ISR pages, metadata/robots/sitemap, `/api/revalidate` |
| UI Library | `react`, `react-dom` | `^19.3.1` | Interactive editorial, reader, writer, editorial desk, and admin UIs |
| Styling & Icons | `tailwindcss`, `@tailwindcss/postcss`, `lucide-react` | `^4.3.5`, `^4.3.5`, `^1.84.0` | Monochrome + cobalt (`#2563EB`) editorial typography/layout & iconography |
| Language & Test Runner | `typescript`, Node `node --test` | `^6.0.3`, `>=20.0.0` | Static type checking & zero-dependency native HTTP-mocked integration testing |
| Linting | `eslint`, `eslint-config-next` | `^9.39.5`, `^16.4.6` | Next.js + React 19 hooks linting |

---

## 4. Architecture

### System Architecture Diagram

```mermaid
flowchart LR
  User["Reader / Writer / Editor / Admin Browser"] -->|"HTTPS SSR + Client Requests"| FE["Quill-Frontend (Next.js 16 on Vercel)\nhttps://quill-gules-seven.vercel.app"]
  FE -->|"Mock Mode: Static src/data/*"| Mock["Mock Content & Client Stores"]
  FE -->|"API Mode: fetch(..., credentials: include)"| BE["Quill-Backend (Next.js 16 Headless API on Vercel)\nCORS Proxy + /api/auth/* + /api/v1/*"]
  BE -->|"neon-http Queries & FOR UPDATE CTEs"| DB[("Neon PostgreSQL\n18 Tables + Drizzle Migrations")]
  BE -->|"POST (Resend / Postmark / HTTPS Webhook)"| Email["Transactional Email Provider"]
  BE -->|"put() / del() via BLOB_READ_WRITE_TOKEN"| Blob["Vercel Blob Storage"]
  BE -->|"POST Bearer REVALIDATE_SECRET (5s timeout)"| FE_Reval["FE /api/revalidate"]
  Cron["Vercel Schedules (Hourly 0 * * * *)"] -->|"POST /api/schedules/expire"| BE
```

### Key Architectural Responsibilities
- **Frontend (`Quill-Frontend`):** Renders public editorial pages, search modal, reader authentication screens, account dashboard, saved bookmarks/favorites workspace, writer draft editor, editorial review desk, and admin operations dashboard. Data fetches route cleanly through a dual-mode provider architecture (`NEXT_PUBLIC_QUILL_DATA_SOURCE="mock" | "api"`), plus domain-specific API clients (`authClient`, `engagementClient`, `writerClient`, `editorialClient`, `adminClient`) that use `credentials: "include"` and never fall back to mock data when `api` mode is active.
- **Backend (`Quill-Backend`):** Acts as a stateless headless API (`mode: "headless-api"`). Request middleware (`src/proxy.ts`) handles CORS preflight and `Access-Control-Allow-Credentials` across `/api/*`. Domain services (`services/*.service.ts`) encapsulate PostgreSQL queries, atomic CTE mutations, safe public serialization, Markdown sanitization, audit logging, and Postgres-backed rate limiting.
- **Authentication & Authorization:** Better Auth handles password hashing, cookie sessions (with optional `SameSite=None; Secure; HttpOnly` cross-site cookies via `CROSS_SITE_COOKIES=true`), email verification tokens, and password recovery. Server API guards (`src/lib/auth-guards.ts`) verify authoritative session freshness (`disableCookieCache: true`) on mutations, enforce verified email (`requireVerifiedEmail: true`), check active bans/suspensions (`isUserBanned`), and check 4-role RBAC permissions (`src/lib/roles.ts`).
- **Database Access:** Uses `drizzle-orm/neon-http` (`src/db/index.ts`). Because `neon-http` is stateless HTTP and does not support interactive multi-query `db.transaction()` callbacks, Phase 7 editorial transitions (`src/lib/editorial/atomic-transitions.ts`) and Phase 8 user role/ban mutations (`src/lib/admin/atomic-user-mutations.ts`) use **single-statement PostgreSQL Common Table Expressions (CTEs) with `FOR UPDATE` row locking** so concurrent races fail closed atomically.
- **Email, Blob Storage, Revalidation & Schedules:**
  - Auth & newsletter confirmation emails compose editorial HTML + plain text templates in `src/lib/email/templates.ts` and deliver over HTTPS (`Resend`, `Postmark`, or `webhook`) when `EMAIL_PROVIDER !== "disabled"`.
  - Media uploads wrap `@vercel/blob` in `src/lib/external/blob.ts` with pre-flight configuration checks, timeouts, and DB rollback cleanup.
  - Content mutations call `revalidatePublicContent()` (`src/services/cache.ts`), revalidating local tags/paths and optionally firing a `Bearer`-authenticated HTTPS webhook (`FRONTEND_REVALIDATE_URL`) to `Quill-Frontend/src/app/api/revalidate`.
  - `POST /api/schedules/expire` runs via `@vercel/schedules` (`vercel.json`) to mark past-deadline opportunities `expired`, publish `approved` scheduled drafts whose `scheduledFor <= now()`, and prune expired `rate_limits` rows.
- **Expected Production Vercel Topology:** Two separate Vercel projects connected to `Quill-org/Quill` (`main`): `Quill-Frontend` (`https://quill-gules-seven.vercel.app`) and `Quill-Backend` (its own Vercel HTTPS domain or custom API domain). Cross-origin communication requires `CROSS_SITE_COOKIES=true`, `CORS_ALLOWED_ORIGINS=https://quill-gules-seven.vercel.app`, and `QUILL_APP_URL=https://quill-gules-seven.vercel.app` on `Quill-Backend`, plus `NEXT_PUBLIC_QUILL_DATA_SOURCE=api` and `NEXT_PUBLIC_QUILL_API_URL=https://<backend-domain>` on `Quill-Frontend`.

---

## 5. Phase-by-Phase Development History

### Phase 1 — Security Hardening
- **Objective:** Establish foundational API security boundaries before public API and frontend integration.
- **Implementation:** Role default enforcement (`reader`), fail-closed `authorizeStaffRole` checks in `src/lib/roles.ts`, strict CORS origin parsing (`src/lib/cors.ts`) rejecting `*` and unconditional `*.vercel.app` wildcards, high-entropy SHA-256 hashed single-use newsletter confirmation tokens (`src/lib/newsletter.ts`), and strict Markdown sanitization (`src/lib/markdown.ts`) blocking raw HTML and unsafe URL protocols (`javascript:`, `data:`).
- **Verification:** `4/4` tests passed in [tests/security-phase1.test.ts](file:///c:/Users/PC/Documents/Quill/Quill-Backend/tests/security-phase1.test.ts); TypeScript, ESLint, and build passed.
- **Limitations at Stage:** Live database schema sync and transactional email delivery remained pending.
- **Current Status:** **Implemented in code & Tested locally** (regression suite still passing).

### Phase 2 — Reader Authentication and RBAC
- **Objective:** Implement Better Auth email/password authentication and a central 4-role RBAC permission model.
- **Implementation:** Better Auth configuration (`src/lib/auth.ts`) with PostgreSQL persistence (`src/db/auth-schema.ts`), Postgres rate limiting (`customRules`), `requireEmailVerification: true`, registration escalation guards (`validateSignUpPayload`), single-use consumed verification tracking (`verification` table), password reset session revocation (`revokeSessionsOnPasswordReset: true`), `GET|PATCH /api/v1/account`, `GET|DELETE /api/v1/account/sessions`, `POST /api/v1/account/password`, centralized 4 roles (`reader`, `writer`, `editor`, `admin`) and 17 permissions (`src/lib/roles.ts`), plus non-exposing email dispatch stub (`src/lib/email-dispatch.ts`).
- **Verification:** Reported `7/7` tests (including `3` new tests in [tests/auth-phase2.test.ts](file:///c:/Users/PC/Documents/Quill/Quill-Backend/tests/auth-phase2.test.ts)); TypeScript, ESLint, and build passed.
- **Limitations at Stage:** Live database HTTP auth round-trips and real inbox email delivery were unverified.
- **Current Status:** **Implemented in code & Tested locally** (email delivery subsequently wired in Phase 9).

### Phase 3 — Database Stabilization & Drizzle Migrations
- **Objective:** Stabilize PostgreSQL schema lifecycle, indexing, dependency versions, and error handling for serverless Vercel/Neon operation.
- **Implementation:** Pinning explicit dependency semver ranges in `package.json`, baseline schema migration `drizzle/0000_initial_stabilized_schema.sql` with Drizzle journal/snapshots, `drizzle.config.ts`, safe SQL error code mapping and PostgreSQL URI credential redaction in `src/lib/db-errors.ts`, deterministic pagination and closing-soon cutoff utilities in `src/lib/query-helpers.ts`, `DATABASE_URL` / `DATABASE_URL_UNPOOLED` split (`docs/database-workflow.md`), and [tests/database-phase3.test.ts](file:///c:/Users/PC/Documents/Quill/Quill-Backend/tests/database-phase3.test.ts).
- **Current Status:** **Implemented in code & Tested locally** (live database execution pending provisioned Neon branch).

### Phase 4 — Public API Contracts & Serialization
- **Objective:** Expose strict, paginated, validated public read and ingestion APIs.
- **Implementation:** Strict query/param validation (`src/lib/validation/public-api.ts`) for `/api/v1/articles`, `/news`, `/guides`, `/discover`, `/opportunities`, `/search`, `/taxonomy`, `/health`, `/settings`, and `/homepage`; safe public serializers (`src/lib/public-serializers.ts`) stripping internal fields like `scheduledFor` and deduplicating homepage sections; `/api/v1/contact`, `/api/v1/newsletter/*`, and `/api/v1/events` routes (`docs/public-api-contract.md`); and 6 unit suites in [tests/public-api-phase4.test.ts](file:///c:/Users/PC/Documents/Quill/Quill-Backend/tests/public-api-phase4.test.ts).
- **Current Status:** **Implemented in code & Tested locally**.

### Phase 5 — Reader Engagement
- **Objective:** Enable verified authenticated readers to bookmark/favorite content, view saved collections in `/account`, and report content issues.
- **Implementation:** Schema tables `bookmarks`, `favorites`, `content_reports` with XOR target check constraints and partial unique indexes; endpoints `/api/v1/bookmarks`, `/api/v1/bookmarks/status`, `/api/v1/favorites`, `/api/v1/favorites/status`, `/api/v1/reports`; ownership & verified-email guards (`engagement-route-handlers.ts`, `engagement.service.ts`); frontend `EngagementProvider`, `src/lib/engagement/*`, action buttons on detail pages, `ReportContentModal`, and account saved tabs.
- **Migration:** `drizzle/0001_phase5_reader_engagement.sql` (**generated, not confirmed applied to live DB**).
- **Verification:** Reported **Backend: 20/20**, **Frontend: 60/60** at completion (`engagement-phase5.test.ts`, `engagement-integration.test.ts`).
- **Current Status:** **Implemented in code & Tested locally**; live DB persistence pending.

### Phase 6 — Writer System
- **Objective:** Provide an authenticated writer workspace for profile management and draft authoring.
- **Implementation:** `authors.user_id` unique 1:1 user link; `GET|PATCH /api/v1/writer/profile`, `GET|POST /api/v1/writer/drafts`, `GET|PATCH|DELETE /api/v1/writer/drafts/[id]`; strict ownership checks and forbidden status injection protection (`content:edit_own_draft` / `content:submit_own`); frontend `/writer`, `/writer/profile`, `/writer/drafts/new`, `/writer/drafts/[id]`, `WriterGuard`, `WriterDraftEditor` (with Markdown preview and autosave), and `src/lib/writer/*`.
- **Migration:** `drizzle/0002_phase6_writer_author_link.sql` (**generated, not confirmed applied to live DB**).
- **Verification:** Reported **Backend: 26/26**, **Frontend: 64/64** (`writer-phase6.test.ts`, `writer-integration.test.ts`).
- **Current Status:** **Implemented in code & Tested locally**; live DB pending.

### Phase 7 — Editorial Workflow & Atomic Persistence
- **Objective:** Connect writer drafts to a structured multi-round editorial review lifecycle (`draft -> submitted -> in_review -> revision_requested | approved -> published -> archived`).
- **Implementation:** `editorial_reviews` table tracking rounds, writer notes, feedback, and internal notes; `POST /api/v1/writer/drafts/[id]/submit` & `resubmit`; `/api/v1/editorial/queue` and `/api/v1/editorial/submissions/[id]` (`begin-review`, `release`, `request-revisions`, `approve`, `publish`, `archive`, `history`); **atomic single-statement `WITH ... FOR UPDATE` CTEs** (`src/lib/editorial/atomic-transitions.ts`, `workflow-engine.ts`) audited to fail closed on stale status races; frontend `/editorial` (`EditorialGuard`, `EditorialDashboard`, `EditorialReviewWorkspace`).
- **Migration:** `drizzle/0003_phase7_editorial_workflow.sql` (**generated, not confirmed applied to live DB**).
- **Verification:** Reported **Backend: 36/36**, **Frontend: 68/68** (`editorial-phase7.test.ts`, `editorial-integration.test.ts`).
- **Current Status:** **Implemented in code & Tested locally**; live PostgreSQL concurrency execution unverified.

### Phase 8 — Admin Management
- **Objective:** Build protected administrative governance covering metrics, user roles/suspensions, safe content metadata management, immutable audit logs, and site settings.
- **Implementation:** `requireAdminApiSession` (`authSession.user.role === "admin"`, `requireVerifiedEmail: true`, `authoritative: true`, rate limits); atomic single-statement CTEs (`src/lib/admin/atomic-user-mutations.ts`, `user-mutation-engine.ts`) blocking self-demotion/self-suspension (`403`), concurrent final-admin removal/suspension (`409`), and deleting `session` rows atomically on suspension; `GET /api/v1/admin/dashboard`, `/users`, `/users/[id]`, `PATCH /role`, `PATCH /status`, read-only `GET /audit-log` (scrubbing credential keys via `sanitizeAuditDetails`), hardened `/admin/content` & `/admin/settings` preserving Phase 7 workflow locks; frontend `/admin`, `/admin/users`, `/admin/users/[id]`, `/admin/content`, `/admin/audit-log`, `/admin/settings`, `AdminGuard`, and role-gated navigation links.
- **Migration:** `drizzle/0004_phase8_admin_audit_indexes.sql` (**generated, not confirmed applied to live DB**).
- **Verification:** Reported **Backend: 42/42**, **Frontend: 71/71** (`admin-phase8.test.ts`, `admin-integration.test.ts`).
- **Current Status:** **Implemented in code & Tested locally**; live PostgreSQL, real Better Auth cookies, and live browser walkthroughs unverified.

### Phase 9 — Email and External Services
- **Objective:** Replace auth/newsletter email dispatch stubs with a provider-independent email architecture, refine email templates, harden external services, and align frontend email UX.
- **Implementation:** `src/lib/email/config.ts` (`EMAIL_PROVIDER`: `disabled | resend | postmark | webhook`), `templates.ts` (escaped HTML + plain text for verification, password reset, newsletter double-opt-in), `service.ts` (`sendTransactionalEmail` with `AbortSignal.timeout` and `EmailDeliveryError`), wired `email-dispatch.ts`, Better Auth route wrapper (`/api/auth/[...all]`) returning `emailDeliveryConfigured` & `503 EMAIL_DELIVERY_FAILED` on outages, `newsletter/subscribe` sending confirmation links and rejecting failed sends with `503 SERVICE_UNAVAILABLE`, hardened Vercel Blob adapter (`src/lib/external/blob.ts`), hardened revalidation webhook (`src/lib/external/revalidate-webhook.ts`), `/api/v1/health` readiness telemetry, and frontend `VerifyEmailView`, `ForgotPasswordForm`, `/newsletter/confirm`, and `/newsletter/unsubscribe`.
- **Migrations:** None required.
- **Verification:** Reported **Backend: 48/48**, **Frontend: 73/73** using mocked HTTP fetch (`email-external-phase9.test.ts`, `email-flows-phase9.test.ts`).
- **Current Status:** **Implemented in code & Tested locally**; live provider delivery, inbox receipt, Blob uploads, and DB tokens unverified.

### Phase 10 — Deployment and Production Configuration
- **Objective:** Audit and configure production builds, environment validation, cross-origin settings, security headers, cache revalidation receiver, root CI, and deployment documentation.
- **Implementation:** `auditProductionEnvironment` + `npm run env:check:prod` (`Quill-Backend/src/lib/env/production.ts`), `QUILL_APP_URL` trusted-origin sync in `cors.ts`, `crypto.timingSafeEqual` verification in both `Quill-Backend` and `Quill-Frontend` `/api/revalidate` handlers, `Quill-Frontend/src/app/api/revalidate/route.ts` + `revalidate-security.ts`, `Quill-Frontend/next.config.ts` security headers & production-only localhost image guard, `.nvmrc` (`20`) and standardized scripts in `Quill-Frontend/package.json`, `.env.example` updates, root `.github/workflows/ci.yml`, and `DEPLOYMENT.md`.
- **Verification:** **Backend: 51/51**, **Frontend: 76/76**, `tsc --noEmit`, ESLint, `db:check`, and both `next build` commands passed locally after final edits (`deployment-phase10.test.ts`). `npm run env:check:prod` failed (`exit 1`) as expected because local production secrets are unset.
- **Current Status:** **Implemented in code & Tested locally**; live Vercel deployment/CI status **Unknown / Requires verification** (this documentation audit did not push new commits or trigger deployments); backend production URL not provisioned/observed; live production verification outstanding.

---

## 6. Frontend-to-Backend Integration

### 14-Step Integration Checklist Audit
Although earlier intermediate project notes listed Steps 8–14 as pending, auditing the actual `Quill-Frontend` repository (`src/services/providers/apiProvider.ts`, `src/lib/*`, `src/components/*`, `tests/*`) shows **Steps 1–14 are implemented in code and tested against HTTP contract harnesses**, though live production verification remains pending:

| Step | Integration Area | Actual Repo Status | Evidence & Notes |
| --- | --- | --- | --- |
| 1 | Environment & API URL readiness | **Complete (Code & Tests)** | `src/lib/env.ts`, `tests/env.test.ts`, `.env.example` |
| 2 | Centralized API client & error handling | **Complete (Code & Tests)** | `src/lib/api/client.ts`, `errors.ts`, `response.ts`, `query.ts`, `tests/api-client.test.ts` |
| 3 | Provider bridge (`mock` / `api`) | **Complete (Code & Tests)** | `src/services/providers/index.ts`, `selector.ts`, `tests/provider-selection.test.ts` |
| 4 | Homepage integration | **Complete (Code & Tests)** | `apiProvider.getHomepageData()`, `homepage-mapper.ts`, `tests/homepage-integration.test.ts` |
| 5 | Articles detail integration | **Complete (Code & Tests)** | `apiProvider.getArticleBySlug()`, `getArticleWithRelated()`, `article-mapper.ts`, `tests/article-detail-integration.test.ts` |
| 6 | News page integration | **Complete (Code & Tests)** | `apiProvider.getNews()`, `news-mapper.ts`, `tests/news-integration.test.ts` |
| 7 | Guides page integration | **Complete (Code & Tests)** | `apiProvider.getGuides()`, `guides-mapper.ts`, `tests/guides-integration.test.ts` |
| 8 | Discover page integration | **Complete (Code & Tests)** | `apiProvider.getDiscoverData()` (calls `/articles` + `/opportunities`), `discover-mapper.ts`, `tests/discover-integration.test.ts` |
| 9 | Opportunities integration | **Complete (Code & Tests)** | `apiProvider.getOpportunities()` & `getOpportunityBySlug()`, `opportunities-mapper.ts`, `tests/opportunities-integration.test.ts` |
| 10 | Search & taxonomy integration | **Complete (Code & Tests)** | `apiProvider.search()`, `getCategories()`, `getTags()`, `getTaxonomy()`, `tests/search-taxonomy-integration.test.ts` |
| 11 | Contact & newsletter integration | **Complete (Code & Tests)** | `ContactForm`, footer `NewsletterForm`, `/newsletter/confirm`, `/newsletter/unsubscribe`, `tests/contact-newsletter-integration.test.ts`, `tests/email-flows-phase9.test.ts` |
| 12 | Reader authentication | **Complete (Code & Tests)** | `src/lib/auth/*`, `AuthProvider`, `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, `/account`, `tests/auth-integration.test.ts` |
| 13 | Full-flow contract testing | **Complete (Mocked HTTP) / Requires live DB verification** | `tests/e2e-contract-integration.test.ts` passes against HTTP harness; live DB/cookie browser testing not run |
| 14 | Stabilization & Phases 5–10 extensions | **Complete (Code & Tests) / Requires live verification** | Engagement, Writer, Editorial, Admin, Email, Revalidation integrated; `getArticles()` & `getFeaturedArticle()` in `apiProvider.ts` remain unused `PendingApiCapabilityError` (`501`) stubs |

### Documentation Discrepancies Discovered During Audit
1. **`Quill-Frontend/README.md` is stale:** Its header still reads `Integration Status (Step 3)` and lists Steps 4–7 only, stating confirmation `/newsletter/confirm` and `/newsletter/unsubscribe` UI pages were not yet added — contradicting the actual codebase where Steps 1–14 and Phases 5–10 are implemented.
2. **`Quill-Backend/README.md` & `Quill-Backend/docs/auth-architecture.md` have stale email notes:** Both state that transactional email delivery (`src/lib/email-dispatch.ts`) is deferred to Phase 9 and returns `false` — contradicting Phase 9 code where `email-dispatch.ts` and `newsletter.ts` deliver via configured `Resend`/`Postmark`/`webhook` adapters (returning `false` only when `EMAIL_PROVIDER=disabled`).
3. **`Quill-Backend/.github/workflows/ci.yml` is orphaned:** Because `.git` sits at workspace root, GitHub Actions reads root `.github/workflows/ci.yml` (added in Phase 10) rather than `Quill-Backend/.github/workflows/ci.yml`.
4. **Unused `apiContentProvider` stubs:** `getArticles()` and `getFeaturedArticle()` in `Quill-Frontend/src/services/providers/apiProvider.ts` still throw `PendingApiCapabilityError` (`501`) even though `/api/v1/articles` and `/api/v1/homepage` exist on the backend (currently UI flows call `getDiscoverData()` and `getHomepageData()` instead).

---

## 7. Backend Documentation (`Quill-Backend`)

### Structure & Conventions
- **Versioning:** Public and operational REST APIs live under `/api/v1/*`; Better Auth endpoints live under `/api/auth/*`; Vercel scheduled trigger lives at `/api/schedules/expire`; manifest lives at `GET /`.
- **Response Envelope:** All `/api/v1/*` handlers return `{ ok: true, data }` on success or `{ ok: false, error: { code, message, details? } }` via `src/lib/api-response.ts` (`NOT_FOUND` 404, `VALIDATION_ERROR` 400, `UNAUTHORIZED` 401, `FORBIDDEN` 403, `CONFLICT` 409, `RATE_LIMITED` 429, `SERVICE_UNAVAILABLE` 503, `INTERNAL_ERROR` 500).
- **Rate Limiting:** Database-backed fixed/sliding window counters in `rate_limits` table (`src/lib/rate-limit.ts`) enforced on Better Auth routes, public submissions (`/contact`, `/newsletter/*`, `/events`, `/search`), engagement writes, writer/editorial transitions, and admin routes.

### Complete Verified Route Inventory (`src/app/**`)

| Method(s) | Path | Purpose | Auth / Guard | Notes |
| --- | --- | --- | --- | --- |
| `GET` | `/` | API service manifest | Public | Lists `/api/v1` endpoints (`settings`, `homepage`, etc.; Phase 5–8 endpoints omitted from static manifest object) |
| `GET`, `POST` | `/api/auth/[...all]` | Better Auth handlers | Public / Session + Rate Limited | Appends `emailDeliveryConfigured` on email-trigger POSTs; returns `503` on `EmailDeliveryError` |
| `POST` | `/api/schedules/expire` | Cron job: expire deadlines, publish scheduled drafts, prune rate limits | `@vercel/schedules` | Scheduled `0 * * * *` via `vercel.json` |
| `GET` | `/api/v1/health` | DB health & external service readiness | Public | Checks `SELECT 1`; returns `services: { database, emailConfigured, mediaStorageConfigured }` (`?settings=1` returns site settings) |
| `GET` | `/api/v1/settings` | Public site configuration | Public | Returns general `site_settings` map |
| `GET` | `/api/v1/homepage` | Aggregated deduplicated homepage payload | Public | Settings, featured article, latest news, guides, trending, closing/featured opportunities, categories |
| `GET` | `/api/v1/articles`, `/articles/[slug]` | Published articles/content | Public | Strictly filters `status = 'published'` & `publishedAt <= now()`; strips `scheduledFor` |
| `GET` | `/api/v1/news`, `/news/[slug]` | Published news stories | Public | Type-filtered to `news` |
| `GET` | `/api/v1/guides`, `/guides/[slug]` | Published guides | Public | Type-filtered to `guide` |
| `GET` | `/api/v1/discover`, `/discover/[slug]` | Published discover resources | Public | Type-filtered to `discover` |
| `GET` | `/api/v1/opportunities`, `/opportunities/[slug]` | Public opportunity listings | Public | Filters open/closed/featured/funding/workMode/region |
| `GET` | `/api/v1/search` | Cross-content search | Public + Rate Limited | Query bounded (`>= 2` chars, validated limits) |
| `GET` | `/api/v1/taxonomy` | Categories, tags, public authors | Public | Supports `kind=categories\|tags\|authors\|all` |
| `POST` | `/api/v1/contact` | Submit editorial contact message | Public + Rate Limited | Stores in `contact_messages` |
| `POST` | `/api/v1/events` | Record public analytics clicks/views/searches | Public + Rate Limited | Validates target published entities |
| `POST` | `/api/v1/newsletter/subscribe` | Start double-opt-in subscription | Public + Rate Limited | Stores SHA-256 token hash; dispatches confirmation email if configured (`503` on send failure) |
| `GET`, `POST` | `/api/v1/newsletter/confirm` | Redeem single-use subscription token | Public + Rate Limited | Activates `active` status and invalidates token |
| `GET`, `POST` | `/api/v1/newsletter/unsubscribe` | Unsubscribe via token | Public + Rate Limited | Sets status `unsubscribed` |
| `GET`, `PATCH` | `/api/v1/account` | Read/update own reader profile | Verified Session (`authoritative: true`) | Rejects privileged field overrides (`role`, `banned`, `emailVerified`) |
| `GET`, `DELETE` | `/api/v1/account/sessions` | List/revoke own active sessions | Verified Session (`authoritative: true`) | Supports `id`, `scope=others`, `scope=all` |
| `POST` | `/api/v1/account/password` | Rotate password | Verified Session (`authoritative: true`) | Enforces password strength & revokes other sessions |
| `GET`, `POST`, `DELETE` | `/api/v1/bookmarks` | List, create, remove bookmarks | Verified Session (`authoritative: true`) + Rate Limited | Scoped strictly to `authSession.user.id` |
| `GET` | `/api/v1/bookmarks/status` | Check bookmark state for item | Verified Session (`authoritative: true`) | Target `contentType` + target id |
| `GET`, `POST`, `DELETE` | `/api/v1/favorites` | List, create, remove favorites | Verified Session (`authoritative: true`) + Rate Limited | Scoped strictly to `authSession.user.id` |
| `GET` | `/api/v1/favorites/status` | Check favorite state for item | Verified Session (`authoritative: true`) | Target `contentType` + target id |
| `POST` | `/api/v1/reports` | Report inappropriate/inaccurate item | Verified Session (`authoritative: true`) + Rate Limited | Controlled `reason` enum; one pending report per user/target |
| `GET`, `PATCH` | `/api/v1/writer/profile` | Read/update own linked author profile | Verified + `content:edit_own_draft` | `writer`, `editor`, `admin` (`authoritative: true`) |
| `GET`, `POST` | `/api/v1/writer/drafts` | List own drafts / create draft | Verified + `content:edit_own_draft` | Strictly creates `status = 'draft'` |
| `GET`, `PATCH`, `DELETE` | `/api/v1/writer/drafts/[id]` | Read, update, delete own draft | Verified + `content:edit_own_draft` | Strict ownership check; blocks edits on locked review states |
| `POST` | `/api/v1/writer/drafts/[id]/submit` | Submit `draft -> submitted` | Verified + `content:submit_own` + Rate Limited | Atomic CTE creates `editorial_reviews` round |
| `POST` | `/api/v1/writer/drafts/[id]/resubmit` | Resubmit `revision_requested -> submitted` | Verified + `content:submit_own` + Rate Limited | Atomic CTE creates `roundNumber + 1` |
| `GET` | `/api/v1/editorial/queue` | List editorial review queue | Verified + `content:review` (`editor`/`admin`) | Paginated, status/type/`assignedToMe` filters |
| `GET` | `/api/v1/editorial/submissions/[id]` | Inspect submission & current review | Verified + `content:review` | Authoritative permission check |
| `GET` | `/api/v1/editorial/submissions/[id]/history` | Full multi-round review history | Verified + `content:review` | Includes feedback & internal notes |
| `POST` | `/api/v1/editorial/submissions/[id]/begin-review` | Transition `submitted -> in_review` | Verified + `content:review` + Rate Limited | Atomic `FOR UPDATE` CTE; self-review conflict check |
| `POST` | `/api/v1/editorial/submissions/[id]/release` | Transition `in_review -> submitted` | Verified + `content:review` + Rate Limited | Releases reviewer lock atomically |
| `POST` | `/api/v1/editorial/submissions/[id]/request-revisions` | Transition `in_review -> revision_requested` | Verified + `content:review` + Rate Limited | Requires writer-visible `feedback` (`10–2000` chars) |
| `POST` | `/api/v1/editorial/submissions/[id]/approve` | Transition `in_review -> approved` | Verified + `content:review` + Rate Limited | Records `approvedByUserId` |
| `POST` | `/api/v1/editorial/submissions/[id]/publish` | Transition `approved -> published` | Verified + `content:publish` + Rate Limited | Triggers cache revalidation |
| `POST` | `/api/v1/editorial/submissions/[id]/archive` | Transition `approved\|published -> archived` | Verified + `content:publish` + Rate Limited | Triggers cache revalidation |
| `GET` | `/api/v1/admin/session` | Verify staff session | `requireStaffApiSession` (`editor` or `admin`) | Legacy CMS session probe |
| `GET` | `/api/v1/admin/analytics` | Overview & outbound metrics | `requireStaffApiSession` (`editor` or `admin`) | Staff analytics |
| `GET`, `POST`, `DELETE` | `/api/v1/admin/media` | List, upload, delete Vercel Blob assets | `requireStaffApiSession` (`editor` or `admin`) | Validates MIME & `<= 4 MB`; `503` if Blob unconfigured |
| `GET`, `PATCH` | `/api/v1/admin/messages` | Review contact inbox & mark status | `requireStaffApiSession` (`editor` or `admin`) | Contact message moderation |
| `GET`, `PATCH` | `/api/v1/admin/newsletter` | Manage subscribers & CSV export | `requireStaffApiSession` (`editor` or `admin`) | Safe CSV formula-injection escaping |
| `GET`, `POST`, `PATCH`, `DELETE` | `/api/v1/admin/opportunities`, `/[id]` | Manage opportunities & verification status | `requireStaffApiSession` (`editor` or `admin`) | Full CRUD + revalidation |
| `GET`, `POST`, `DELETE` | `/api/v1/admin/taxonomy` | Manage categories, tags, authors | `requireStaffApiSession` (`editor` or `admin`) | Taxonomy CRUD + revalidation |
| `GET` | `/api/v1/admin/dashboard` | Admin metrics & recent audit events | `requireAdminApiSession` (`users:manage`, `admin` only) | Rate limited `120/300s` |
| `GET` | `/api/v1/admin/users`, `/users/[id]` | User directory & safe metadata detail | `requireAdminApiSession` (`users:manage`, `admin` only) | Excludes passwords/tokens; includes session & author counts |
| `PATCH` | `/api/v1/admin/users/[id]/role` | Update user role | `requireAdminApiSession` (`roles:assign`, `admin` only) | Blocks self-demotion (`403`) & final-admin removal (`409`) |
| `PATCH` | `/api/v1/admin/users/[id]/status` | Suspend or reactivate account | `requireAdminApiSession` (`users:manage`, `admin` only) | Blocks self-ban (`403`), final admin (`409`); deletes sessions |
| `GET` | `/api/v1/admin/audit-log` | Read-only immutable audit log | `requireAdminApiSession` (`users:manage`, `admin` only) | Filterable by action/actor/entity/date/search; scrubs secrets |
| `GET`, `PATCH`, `POST` | `/api/v1/admin/settings` | Site settings & staff provisioning | `requireAdminApiSession` (`settings:manage` / `users:manage`) | Blocks `editor` completely |
| `GET`, `POST`, `PATCH`, `DELETE` | `/api/v1/admin/content`, `/content/[id]` | Admin content inventory & metadata editing | `requireAdminApiSession` (`users:manage`, `admin` only) | Strictly preserves Phase 7 workflow locks (blocks non-draft creation & direct status jumps) |
| `POST` | `/api/v1/revalidate` | Trigger backend cache invalidation | `Authorization: Bearer REVALIDATE_SECRET` | Uses `crypto.timingSafeEqual` + path check |

---

## 8. Frontend Documentation (`Quill-Frontend`)

### Routing & Page Organization
- **Public Content & Static Pages:** `/` (homepage), `/news`, `/guides`, `/discover`, `/opportunities`, `/opportunities/[slug]`, `/articles/[slug]`, `/about`, `/contact`, `/robots.txt`, `/sitemap.xml`.
- **Authentication & Email Action Pages (`noindex`):** `/login`, `/register`, `/verify-email`, `/forgot-password`, `/reset-password`, `/newsletter/confirm`, `/newsletter/unsubscribe`.
- **Reader Account (`/account`):** Protected via `AccountDashboard` / `AuthProvider`; profile updates, active session list & revocation, password rotation, and saved Bookmarks / Favorites tabs.
- **Writer Workspace (`/writer/**`):** Protected by `WriterGuard` (`writer`, `editor`, `admin` + verified email); `/writer`, `/writer/profile`, `/writer/drafts/new`, `/writer/drafts/[id]`.
- **Editorial Desk (`/editorial/**`):** Protected by `EditorialGuard` (`editor`, `admin` + verified email); `/editorial`, `/editorial/submissions/[id]`.
- **Admin Console (`/admin/**`):** Protected by shared `AdminGuard` layout ([src/app/admin/layout.tsx](file:///c:/Users/PC/Documents/Quill/Quill-Frontend/src/app/admin/layout.tsx), `admin` role only + verified email, `robots: noindex, nofollow`); `/admin`, `/admin/users`, `/admin/users/[id]`, `/admin/content`, `/admin/audit-log`, `/admin/settings`.
- **Internal Revalidation Receiver:** `POST /api/revalidate` ([src/app/api/revalidate/route.ts](file:///c:/Users/PC/Documents/Quill/Quill-Frontend/src/app/api/revalidate/route.ts)).

### Data Source Selection (`mock` vs `api`) & Providers
- Controlled in [src/lib/env.ts](file:///c:/Users/PC/Documents/Quill/Quill-Frontend/src/lib/env.ts) and [src/services/providers/selector.ts](file:///c:/Users/PC/Documents/Quill/Quill-Frontend/src/services/providers/selector.ts):
  - `NEXT_PUBLIC_QUILL_DATA_SOURCE`: Defaults to **`"mock"`** when omitted/blank (`src/services/providers/mockProvider.ts` reading `src/data/*`).
  - When set to **`"api"`**, requires valid root `NEXT_PUBLIC_QUILL_API_URL` (no trailing slash, no `/api/v1`). Missing/malformed values throw explicit `CONFIGURATION_ERROR`; **API mode never silently falls back to mock data** on network or HTTP errors.
  - Dedicated domain clients (`auth`, `engagement`, `writer`, `editorial`, `admin`) share the same strict `api` vs `mock` isolation, send `credentials: "include"`, validate response payloads, and surface structured loading, error (`ErrorState`), and empty (`EmptyState`) UI states across responsive mobile/desktop breakpoints (`Navbar`, `MobileNavigation`, `AuthNavControls`).

---

## 9. Database Documentation

### Table Inventory (`Quill-Backend/src/db/`)
Verified 18 PostgreSQL tables across `auth-schema.ts` and `schema.ts`:

| Table | Source File | Purpose | Key Constraints / Indexes |
| --- | --- | --- | --- |
| `user` | `auth-schema.ts` | Better Auth user identities, `role`, ban/suspension fields | `email` unique; `user_role_idx`; `role` default `'reader'` |
| `session` | `auth-schema.ts` | Active Better Auth cookie sessions | `token` unique; FK `user_id -> user.id` (`cascade`); `session_user_id_idx`, `session_expires_at_idx` |
| `account` | `auth-schema.ts` | Credential password hashes & provider links | FK `user_id -> user.id` (`cascade`); `account_user_id_idx`, `account_provider_account_idx` |
| `verification` | `auth-schema.ts` | Hashed verification, reset, and single-use consumed markers | `verification_identifier_idx`, `verification_expires_at_idx` |
| `authors` | `schema.ts` | Editorial author profiles optionally linked 1:1 to a user | `slug` unique; partial unique `authors_user_id_uniq` (`WHERE user_id IS NOT NULL`) |
| `categories` | `schema.ts` | Content categories (`section_scope`) | `slug` unique |
| `tags` | `schema.ts` | Content and opportunity tags | `slug` unique |
| `contents` | `schema.ts` | Editorial articles, news, guides, discover entries + lifecycle status | `slug` unique; type/status, publishedAt, scheduledFor, category, author, createdByUser indexes |
| `content_tags` | `schema.ts` | M:N join between `contents` and `tags` | Composite PK `(content_id, tag_id)` (`cascade`) |
| `opportunities` | `schema.ts` | Curated fellowships, scholarships, grants, internships | `slug` unique; type/status, deadline, featured, creator indexes |
| `opportunity_tags` | `schema.ts` | M:N join between `opportunities` and `tags` | Composite PK `(opportunity_id, tag_id)` (`cascade`) |
| `media_assets` | `schema.ts` | Metadata for Vercel Blob uploads | `created_at` & `uploaded_by` indexes |
| `newsletter_subscribers` | `schema.ts` | Subscribers (`pending \| active \| unsubscribed`) + hashed token | `email` unique; token & status indexes |
| `contact_messages` | `schema.ts` | Editorial contact inbox submissions (`new \| read \| resolved`) | `(status, created_at)` index |
| `analytics_events` | `schema.ts` | Public page views, outbound clicks, search queries | Composite indexes on `event_type` + `created_at` / `entity_slug` / `search_query` |
| `audit_logs` | `schema.ts` | Immutable log of admin, editorial, and media actions | Actor, action, entity `(entity_type, entity_id, created_at)`, and `created_at` indexes |
| `site_settings` | `schema.ts` | JSON publication configuration keyed by `'general'` | PK `key` |
| `rate_limits` | `schema.ts` | Fixed/window rate limit counters | PK `key`, `rate_limits_reset_at_idx` |
| `bookmarks` | `schema.ts` | Reader saved content/opportunity bookmarks | XOR target check (`content_id` XOR `opportunity_id`); partial unique per user+target |
| `favorites` | `schema.ts` | Reader favorited content/opportunities | XOR target check; partial unique per user+target |
| `content_reports` | `schema.ts` | Reader content issue reports (`pending \| reviewed \| resolved \| dismissed`) | XOR target check; unique pending report per user+target |
| `editorial_reviews` | `schema.ts` | Multi-round editorial review history (`round_number >= 1`) | Unique `(content_id, round_number)`; check constraints on `round_number` & `status` |

*(Count check: 4 tables in `auth-schema.ts` + 18 tables in `schema.ts` = **22 total tables** defined across Drizzle schema — corrected from preliminary count after listing every table individually above.)*

### Migration History (`Quill-Backend/drizzle/`)

| Migration File | Phase | Tables / Indexes Changed | Generated | Applied Locally | Applied to Live DB | Verification Method |
| --- | --- | --- | --- | --- | --- | --- |
| `0000_initial_stabilized_schema.sql` | Phase 3 | Base 18 tables (`user`, `session`, `account`, `verification`, `authors`, `categories`, `tags`, `contents`, `content_tags`, `opportunities`, `opportunity_tags`, `media_assets`, `newsletter_subscribers`, `contact_messages`, `analytics_events`, `audit_logs`, `site_settings`, `rate_limits`) | Yes | **No** | **Unknown / Requires verification** | `npm run db:check` & `database-phase3.test.ts` |
| `0001_phase5_reader_engagement.sql` | Phase 5 | Creates `bookmarks`, `favorites`, `content_reports` + partial unique indexes & XOR checks | Yes | **No** | **Unknown / Requires verification** | `npm run db:check` & `engagement-phase5.test.ts` |
| `0002_phase6_writer_author_link.sql` | Phase 6 | Adds partial unique index `authors_user_id_uniq` (`WHERE user_id IS NOT NULL`) | Yes | **No** | **Unknown / Requires verification** | `npm run db:check` & `writer-phase6.test.ts` |
| `0003_phase7_editorial_workflow.sql` | Phase 7 | Creates `editorial_reviews` table, FKs, round uniqueness, & status/round check constraints | Yes | **No** | **Unknown / Requires verification** | `npm run db:check` & `editorial-phase7.test.ts` |
| `0004_phase8_admin_audit_indexes.sql` | Phase 8 | Adds `audit_logs_action_created_idx` & `audit_logs_entity_created_idx` | Yes | **No** | **Unknown / Requires verification** | `npm run db:check` & `admin-phase8.test.ts` |

All migrations are tracked cleanly in `drizzle/meta/_journal.json` and pass `drizzle-kit check` (`Everything's fine`). None have been applied by this workspace because `DATABASE_URL` and `DATABASE_URL_UNPOOLED` are unset locally.

---

## 10. Environment Variables and Configuration

### `Quill-Backend` Environment Variables (All Server-Only)

| Variable | Req (Local Dev) | Req (Prod) | Purpose & Expected Format (Placeholders Only) | Verified Locally / Cloud |
| --- | --- | --- | --- | --- |
| `DATABASE_URL` | Optional if not hitting DB; Req at runtime | **Required** | Pooled Neon PostgreSQL URI (`postgresql://user:pass@host-pooler.neon.tech/db?sslmode=require`) | Unset locally / Unknown in cloud |
| `DATABASE_URL_UNPOOLED` | Optional | Recommended | Direct Postgres URI for `npm run db:migrate:ci` | Unset locally / Unknown in cloud |
| `BETTER_AUTH_SECRET` | Req at auth runtime | **Required** | `>=32` char high-entropy random hex string | Unset locally / Unknown in cloud |
| `BETTER_AUTH_URL` | Defaults `http://localhost:4000` | **Required** | Backend canonical HTTPS origin (`https://api.quill.example.com`) | Example set in `.env.example` |
| `QUILL_APP_URL` | Defaults `http://localhost:3000` | **Required** | Canonical Frontend HTTPS URL used in email links & auth trusted origins (`https://quill-gules-seven.vercel.app`) | Example set in `.env.example` |
| `CORS_ALLOWED_ORIGINS` | Optional (localhost auto-allowed in dev) | **Required** | Comma-separated exact HTTPS origins (`https://quill-gules-seven.vercel.app`) | Example set in `.env.example` |
| `CORS_PREVIEW_ORIGIN_PATTERNS` | Optional | Optional | Scoped HTTPS wildcard patterns (e.g. `https://quill-*-*.vercel.app`) | Blank by default |
| `BETTER_AUTH_TRUSTED_ORIGINS` | Optional | Optional | Additional comma-separated trusted auth origins | Blank by default |
| `ALLOW_VERCEL_PREVIEW_ORIGINS` | `"false"` | Keep `"false"` | Legacy broad `*.vercel.app` CORS fallback flag | Defaults `"false"` |
| `CROSS_SITE_COOKIES` | `"false"` | **Required `"true"`** if cross-domain | Enables `SameSite=None; Secure; HttpOnly` cookies when Frontend & Backend origins differ | Defaults `"false"` |
| `EMAIL_PROVIDER` | `"disabled"` | **Required** for mail | `"disabled" \| "resend" \| "postmark" \| "webhook"` | Defaults `"disabled"` |
| `EMAIL_API_KEY` | Optional when disabled | Req for Resend/Postmark | Provider API secret / optional webhook Bearer secret | Unset locally |
| `EMAIL_FROM` | Optional when disabled | Req when active | Sender identity (`"Quill <no-reply@your-domain>"`) | Unset locally |
| `EMAIL_REPLY_TO` | Optional | Optional | Editorial reply-to email address | Unset locally |
| `EMAIL_WEBHOOK_URL` | Optional | Req for `webhook` | HTTPS email relay URL | Unset locally |
| `EMAIL_TIMEOUT_MS` | Optional (`8000`) | Optional (`8000`) | Integer timeout `1000`–`30000` ms | Defaults `8000` |
| `BLOB_READ_WRITE_TOKEN` | Optional (`503` on media) | Req for uploads | Vercel Blob Store RW token (`vercel_blob_rw_...`) | Unset locally |
| `REVALIDATE_SECRET` | Optional | Recommended | `16+` char shared Bearer secret matching Frontend | Unset locally |
| `FRONTEND_REVALIDATE_URL` | Optional | Recommended | Frontend webhook target (`https://quill-gules-seven.vercel.app/api/revalidate`) | Unset locally |
| `ADMIN_SEED_EMAIL`, `_PASSWORD`, `_NAME` | Optional | Bootstrap CLI only | Used strictly by `db:seed` / `create-admin.ts` CLI scripts | Unset locally |

### `Quill-Frontend` Environment Variables

| Variable | Scope | Req (Local Dev) | Req (Prod) | Purpose & Expected Format | Verified Locally / Cloud |
| --- | --- | --- | --- | --- | --- |
| `NEXT_PUBLIC_QUILL_DATA_SOURCE` | **Public** | Optional (`mock`) | **Required `"api"`** | Selects `"mock"` or `"api"` provider | Set `"mock"` in `.env.example` / Cloud unknown |
| `NEXT_PUBLIC_QUILL_API_URL` | **Public** | Req in `api` mode | **Required** | Deployed `Quill-Backend` root HTTPS URL (no `/api/v1`, no trailing slash) | Set `http://localhost:4000` in `.env.example` |
| `NEXT_PUBLIC_SITE_URL` | **Public** | Optional | **Required** | Canonical frontend URL (`https://quill-gules-seven.vercel.app`) for SEO/sitemap/robots | Example set in `.env.example` |
| `REVALIDATE_SECRET` | **Server-Only** | Optional | Recommended | Matches `Quill-Backend` `REVALIDATE_SECRET` for `POST /api/revalidate` | Unset locally / Cloud unknown |

---

## 11. Testing and Verification

All automated suites run over mocked/in-memory ports (`fetch` stubs, simulated `FOR UPDATE` row serialization, `PgDialect.sqlToQuery`, and schema file checks) without live database connections or outbound emails.

| Repository | Check / Suite | Command | Latest Observed Result | Run Locally? | Run in CI? | Verified in Prod? |
| --- | --- | --- | --- | --- | --- | --- |
| `Quill-Backend` | All unit & contract suites (10 files) | `npm test` | **51/51 passing**, `0` failed, `0` skipped | **Yes** (Dec 3, 2026) | Configured in root CI (not yet triggered via push) | **No** (no live DB/provider creds) |
| `Quill-Backend` | TypeScript check | `npm run typecheck` | Passed (`exit 0`) | **Yes** | Configured in root CI | N/A |
| `Quill-Backend` | ESLint | `npm run lint` | Passed (`exit 0`) | **Yes** | Configured in root CI | N/A |
| `Quill-Backend` | Drizzle schema check | `npm run db:check` | Passed (`Everything's fine`, `exit 0`) | **Yes** | Configured in root CI | **No** (live DB check pending) |
| `Quill-Backend` | Next.js production build | `npm run build` | Passed (`exit 0`, 43 routes) | **Yes** | Configured in root CI | **No** (not deployed yet) |
| `Quill-Backend` | Production env validator | `npm run env:check:prod` | Failed as expected (`exit 1` due to missing prod secrets locally) | **Yes** | Not in CI (intentional; requires prod secrets) | **No** |
| `Quill-Frontend` | All unit & contract suites (19 files) | `npm test` | **76/76 passing**, `0` failed, `0` skipped | **Yes** (Dec 3, 2026) | Configured in root CI | **No** |
| `Quill-Frontend` | TypeScript check | `npm run typecheck` | Passed (`exit 0`) | **Yes** | Configured in root CI | N/A |
| `Quill-Frontend` | ESLint | `npm run lint` | Passed (`exit 0`) | **Yes** | Configured in root CI | N/A |
| `Quill-Frontend` | Next.js production build | `npm run build` | Passed (`exit 0`, 54 routes) | **Yes** (`BypassSandbox: true`) | Configured in root CI | **No** (latest commit not deployed) |

*Historical progression observed across phases:* Phase 1 (`4/4` backend), Phase 2 (`7/7` backend), Phase 5 (`20/20` backend, `60/60` frontend), Phase 6 (`26/26` backend, `64/64` frontend), Phase 7 (`36/36` backend, `68/68` frontend), Phase 8 (`42/42` backend, `71/71` frontend), Phase 9 (`48/48` backend, `73/73` frontend), Phase 10 (`51/51` backend, `76/76` frontend).

---

## 12. Deployment Architecture and Guide Summary

Source of truth: [DEPLOYMENT.md](file:///c:/Users/PC/Documents/Quill/DEPLOYMENT.md) and root [.github/workflows/ci.yml](file:///c:/Users/PC/Documents/Quill/.github/workflows/ci.yml).

1. **Two Vercel Projects from Monorepo `Quill-org/Quill` (`main`):**
   - **Backend Project:** Root Directory `Quill-Backend`, Node `20.x`, Build `npm run build`, Install `npm ci`, Cron in `vercel.json`.
   - **Frontend Project:** Root Directory `Quill-Frontend` (`https://quill-gules-seven.vercel.app`), Node `20.x`, Build `npm run build`, Install `npm ci`.
2. **Deployment Sequence:**
   1. Push verified `main` branch -> verify root GitHub Actions `Quill Verification CI` passes.
   2. Provision & snapshot Neon PostgreSQL -> run `npm run db:migrate:ci` with `DATABASE_URL_UNPOOLED`.
   3. Deploy `Quill-Backend` with production secrets (`BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `QUILL_APP_URL`, `CORS_ALLOWED_ORIGINS`, `CROSS_SITE_COOKIES=true`, email, Blob, `REVALIDATE_SECRET`) -> obtain backend HTTPS domain.
   4. Configure `Quill-Frontend` with `NEXT_PUBLIC_QUILL_DATA_SOURCE=api`, `NEXT_PUBLIC_QUILL_API_URL=<backend-domain>`, `NEXT_PUBLIC_SITE_URL=https://quill-gules-seven.vercel.app`, and `REVALIDATE_SECRET` -> redeploy so `NEXT_PUBLIC_*` inline into client bundles.
   5. Set `FRONTEND_REVALIDATE_URL=https://quill-gules-seven.vercel.app/api/revalidate` on `Quill-Backend`.
3. **Not Yet Performed:** None of Steps 1–5 above have been executed in Vercel, GitHub, or Neon from this workspace.

---

## 13. Security Review

*Note: No formal third-party penetration test or live production security audit has been performed. Below summarizes security controls verified in code alongside areas requiring live validation.*

### Implemented Controls (Verified in Code)
- **Authentication & Sessions:** Better Auth 7-day sessions, daily refresh, 24h `freshAge`, 5-minute cookie cache bypassed (`disableCookieCache: true` / `authoritative: true`) on all privileged/mutation routes, `requireEmailVerification: true`, session revocation on password reset, and single-use consumed verification tracking.
- **RBAC & Ownership:** Fail-closed role checks (`reader`, `writer`, `editor`, `admin`), granular permissions (`src/lib/roles.ts`), ownership guards on writer drafts and reader bookmarks/favorites/reports.
- **Atomic Concurrency Guards:** PostgreSQL `FOR UPDATE` CTEs prevent editorial transition races (`src/lib/editorial/atomic-transitions.ts`) and prevent concurrent demotion/suspension of the final active administrator while revoking sessions on ban (`src/lib/admin/atomic-user-mutations.ts`).
- **Validation & Sanitization:** Zod payload validation with strict field bounds, forbidden-field rejection on user/writer/editorial/admin mutations, XSS-safe Markdown rendering (`src/lib/markdown.ts`), HTML escaping + CRLF header injection rejection in email templates/config, and SQL URI / secret / Blob-token / Bearer-token redaction across logs and error mappers.
- **CORS, Cookies & Webhooks:** Non-wildcard origin matching (`src/lib/cors.ts`), dev localhost excluded in production, `SameSite=None; Secure; HttpOnly` toggle (`CROSS_SITE_COOKIES=true`), SHA-256 `crypto.timingSafeEqual` Bearer comparison and path sanitization on both `/api/revalidate` handlers, and security response headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, plus `Permissions-Policy` on frontend).
- **Audit Logging:** Immutable read-only `GET /api/v1/admin/audit-log` endpoint with recursive key scrubbing (`password|secret|token|hash|credential|cookie|sessionkey|apikey`).

### Security Areas Requiring Live Verification
- Real browser `SameSite=None; Secure` session cookie acceptance across `https://quill-gules-seven.vercel.app` and the live `Quill-Backend` domain (including Safari/ITP / third-party cookie edge cases).
- Live CORS preflight headers under Vercel edge routing (`src/proxy.ts`).
- Live rate-limiter concurrency behavior against Neon PostgreSQL under real traffic.
- Live email provider SPF/DKIM/DMARC alignment and token expiration timing.

---

## 14. Known Limitations and Unverified Areas

| Area | Why It Matters | Currently Known | Missing Evidence / Verification Needed |
| --- | --- | --- | --- |
| Live Neon Database & Migrations | App fails at runtime without Postgres schema matching code | Migrations `0000`–`0004` generated & pass `db:check` | Apply migrations via `db:migrate:ci` on live Neon & run health check |
| Real Cross-Site Auth Cookies | Logins fail silently if cookies are blocked cross-origin | `CROSS_SITE_COOKIES=true` implemented in `auth.ts` | Browser login, refresh, session revoke & `/account` test across HTTPS origins |
| Live Email Delivery & Inbox Receipt | Readers cannot verify accounts, reset passwords, or confirm newsletters | `Resend`/`Postmark`/`webhook` adapters tested with mocked `fetch` | Configure real provider + DNS; send real verification, reset, confirm & unsubscribe emails |
| Vercel Blob Media Uploads | Admin/editorial image uploads fail with `503` without token | `blob.ts` tested with mocked SDK calls | Attach Blob store & test real image upload + delete |
| Cache Revalidation Webhooks | Published articles may remain cached on frontend | Backend & Frontend endpoints tested locally | Set matching `REVALIDATE_SECRET`, publish story, verify live page updates & `401` on bad token |
| Vercel Scheduled Cron | Expired opportunities & scheduled posts won't auto-sync | Configured in `vercel.json` & route compiles | Observe hourly execution logs in Vercel Cron dashboard |
| Live Frontend ↔ Backend E2E | Only mocked HTTP contract tests and local `mock` mode ran | Frontend `76/76` contract suites pass | Full end-to-end browser walkthrough against deployed backend with `NEXT_PUBLIC_QUILL_DATA_SOURCE=api` |
| Production Env Validation | Missing secrets block startup/auth/mail | `npm run env:check:prod` failed locally as expected | Run/verify equivalent env configuration inside Vercel production settings |

---

## 15. Remaining Development Work

### A. Manual Setup & Deployment
- Commit and push these audit documentation files (`QUILL_COMPLETE_PROJECT_DOCUMENTATION.md`, `QUILL_MANUAL_DEPLOYMENT_CHECKLIST.md`) to `Quill-org/Quill` (`main`) and verify root `.github/workflows/ci.yml` runs green.
- Create/verify Vercel backend project (`Quill-Backend`) and confirm Vercel frontend project (`Quill-Frontend` at `https://quill-gules-seven.vercel.app`).
- Provision Neon PostgreSQL, create a pre-migration snapshot, apply migrations `0000`–`0004`, and bootstrap initial admin user.
- Configure email provider DNS (SPF/DKIM/DMARC), Vercel Blob store, shared `REVALIDATE_SECRET`, and all production environment variables on both Vercel projects.

### B. Manual Verification
- Execute live `GET /api/v1/health`, CORS `OPTIONS` checks, reader sign-up/verification/login/reset flows, newsletter confirm/unsubscribe flows, writer draft -> editorial publish -> frontend revalidation flow, admin role/ban & audit log flow, and Blob media upload/delete verification (detailed in `QUILL_MANUAL_DEPLOYMENT_CHECKLIST.md`).

### C. Code & Documentation Maintenance Observed in Repository
- **Update stale repo docs (outside scope of this audit):** Refresh `Quill-Frontend/README.md` (currently stops at Integration Step 3/7), `Quill-Backend/README.md` & `Quill-Backend/docs/auth-architecture.md` (still say Phase 9 email is deferred), and remove/archive the orphaned `Quill-Backend/.github/workflows/ci.yml` once root CI runs cleanly.
- **Admin Content Reports Moderation Endpoint:** `content_reports` table and `POST /api/v1/reports` exist (Phase 5), but **no `/api/v1/admin/reports` endpoint or admin report-moderation UI** currently exists in the codebase.
- **Unused `apiContentProvider` Methods:** `getArticles()` and `getFeaturedArticle()` on `Quill-Frontend/src/services/providers/apiProvider.ts` still throw `PendingApiCapabilityError` (`501`) while UI pages consume `getDiscoverData()` and `getHomepageData()`.

### D. Future Features *(Not Implemented)*
- Phase 11+ enhancements (multi-staff report moderation queue, custom domain DNS automation, analytics dashboards expansion, external OAuth providers beyond configured credentials, rich media processing/CDN transformations) are **not implemented**.

---

## 16. Current Project Status Summary

| Component / Area | Current Verified Status | Immediate Next Action |
| --- | --- | --- |
| **Frontend (`Quill-Frontend`)** | Implemented through Phase 10; `76/76` tests, lint, typecheck, and `next build` pass locally; live status at `https://quill-gules-seven.vercel.app` **Requires verification** | Verify latest `main` build deployed, set `NEXT_PUBLIC_QUILL_DATA_SOURCE=api` + live `NEXT_PUBLIC_QUILL_API_URL` + `REVALIDATE_SECRET`, redeploy if needed |
| **Backend (`Quill-Backend`)** | Implemented through Phase 10; `51/51` tests, lint, typecheck, `db:check`, and `next build` pass locally; cloud deployment status **Unknown / Requires verification** | Create/verify Vercel project (`Root Directory: Quill-Backend`), configure secrets, deploy |
| **Database (`Neon PostgreSQL`)** | 22 tables defined; 5 migrations (`0000`–`0004`) pass `drizzle-kit check`; not applied locally or confirmed in live DB | Snapshot Neon branch & run `npm run db:migrate:ci` using `DATABASE_URL_UNPOOLED` |
| **Authentication (Better Auth)** | Implemented (`reader`/`writer`/`editor`/`admin`, email verification, reset, session controls); tested locally | Configure `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `CORS_ALLOWED_ORIGINS`, `CROSS_SITE_COOKIES=true` & test live cross-site cookies |
| **Editorial Workflow** | Implemented (`submitted -> in_review -> revision_requested \| approved -> published \| archived`, atomic CTEs); tested locally | Apply migration `0003` & verify writer + editor workflow live |
| **Admin System** | Implemented (`/admin/**`, atomic role/ban protection, audit logs, settings); tested locally | Apply migration `0004`, seed admin (`create:admin`), verify live |
| **Transactional Email** | Phase 9 adapters (`disabled \| resend \| postmark \| webhook`) & HTML/text templates implemented; tested via mocked `fetch` | Select provider, verify DNS (SPF/DKIM/DMARC), set `EMAIL_*` env vars, test live inbox delivery |
| **File Storage (`Vercel Blob`)** | Pre-flight & timeout adapter implemented (`503` when unset); mocked unit test passes | Create Vercel Blob store, set `BLOB_READ_WRITE_TOKEN`, test live upload/delete |
| **Cache Revalidation** | Hardened `POST /api/revalidate` + Bearer `timingSafeEqual` on both apps; tested locally | Set matching `REVALIDATE_SECRET` + `FRONTEND_REVALIDATE_URL` and test publish revalidation |
| **CI Workflow** | Root `.github/workflows/ci.yml` exists on `main`; remote GitHub Actions run status **Unknown / Requires verification** | Confirm latest `main` workflow run passes in GitHub Actions |
| **Deployment** | `DEPLOYMENT.md` & `.env.example` files complete locally; live deployment status **Unknown / Requires verification** | Follow `QUILL_MANUAL_DEPLOYMENT_CHECKLIST.md` step-by-step |
| **Production Verification** | **Not started** (no live DB/credentials/network access from local workspace) | Execute Section 10 checklist in `QUILL_MANUAL_DEPLOYMENT_CHECKLIST.md` post-deploy |
