# Quill Authentication & Role Architecture (Phase 2)

## 1. Overview

Authentication is powered by **Better Auth** (`src/lib/auth.ts`) with PostgreSQL/Drizzle persistence (`src/db/auth-schema.ts`) and strict server-side role/permission guards (`src/lib/roles.ts`, `src/lib/auth-guards.ts`).

## 2. Role Definitions & Permissions

Quill defines four explicit roles centrally in `src/lib/roles.ts`:

| Role | Purpose | Capabilities |
| :--- | :--- | :--- |
| `reader` | Standard public account (default) | `account:read_own`, `account:update_own`, `session:manage_own` |
| `writer` | Approved contributor (assignment admin-restricted until writer system phase) | `reader` permissions + `content:submit_own`, `content:edit_own_draft` |
| `editor` | Editorial staff | `writer` permissions + `content:manage_all`, `content:publish`, `opportunity:manage`, `taxonomy:manage`, `media:manage`, `messages:manage`, `newsletter:manage`, `analytics:read` |
| `admin` | Platform administrator | All `editor` permissions + `settings:manage`, `users:manage`, `roles:assign` |

### Authorization Rules
- **Fail-closed guards:** `requireAuthenticatedSession`, `requireRoleSession`, `requirePermissionSession`, and `requireStaffApiSession` never fall back to `editor` or `admin` on missing, empty, or malformed roles.
- **Authoritative checks:** Protected API routes bypass Better Auth's 5-minute cookie cache (`disableCookieCache: true`) so bans, role changes, and revoked sessions take effect immediately.
- **Ban enforcement:** Accounts with `banned = true` (permanent or unexpired `banExpires`) are blocked at both Better Auth session creation and all protected API guards.

## 3. Reader Registration

- **Endpoint:** `POST /api/auth/sign-up/email`
- **Behavior:**
  - Public registration creates accounts strictly with `role = "reader"`, `emailVerified = false`, and `banned = false`.
  - Requests attempting to supply `role`, `banned`, `banReason`, `banExpires`, `emailVerified`, or `id` are rejected with `400 BAD_REQUEST` in Better Auth's `before` hook and forced to `reader` in `databaseHooks.user.create.before`.
  - Passwords must be 8–128 characters and cannot consist primarily of whitespace.
  - Duplicate email sign-ups return a timing-mitigated synthetic `reader` response (`requireEmailVerification: true`, `autoSignIn: false`) to prevent account enumeration.
  - Writer, editor, and admin accounts cannot be created via public registration.

## 4. Authentication & Session Management

- **Endpoints:**
  - `POST /api/auth/sign-in/email` — Sign in with verified email and password.
  - `POST /api/auth/sign-out` — Invalidate current session and clear session cookies.
  - `GET /api/auth/get-session` — Retrieve current session state.
- **Session Lifecycle:**
  - 7-day expiration (`expiresIn`), daily refresh (`updateAge`), 24-hour freshness window (`freshAge`) for sensitive operations, and 5-minute cookie cache (`cookieCache`) for lightweight reads.
- **Development vs. Production:**
  - In development (`NODE_ENV !== "production"`), localhost dev origins are automatically trusted and `CROSS_SITE_COOKIES=false` uses standard `http://localhost` cookies.
  - In production (`NODE_ENV === "production"`), localhost dev origins are excluded unless explicitly listed in `CORS_ALLOWED_ORIGINS` / `BETTER_AUTH_TRUSTED_ORIGINS`. When frontend and backend are hosted on separate HTTPS domains, set `CROSS_SITE_COOKIES=true` (`SameSite=None; Secure; HttpOnly`).

## 5. Email Verification & External Email Dependency

- **Endpoints:**
  - `POST /api/auth/send-verification-email`
  - `GET /api/auth/verify-email?token=...`
- **Security Controls:**
  - `requireEmailVerification: true` blocks unverified accounts from signing in and `requireVerifiedEmail: true` guards protect account mutation routes.
  - Verification tokens expire after 1 hour (`expiresIn: 3600`), are never returned in HTTP responses, and are recorded as consumed in `verification` (`consumed-email-verify:<sha256>`) upon successful verification so tokens cannot be reused.
  - Staff accounts provisioned via CLI (`scripts/create-admin.ts`, `scripts/seed.ts`) or `POST /api/v1/admin/settings` are marked `emailVerified = true` server-side.
- **Current Limitation (Phase 9 Dependency):**
  - `src/lib/email-dispatch.ts` currently reports `isTransactionalEmailConfigured() === false`.
  - **Verification and password-reset emails are NOT currently delivered** because external transactional email provider integration is scheduled for **Phase 9**. Tokens/URLs are intentionally withheld from logs and API responses.

## 6. Password Recovery

- **Endpoints:**
  - `POST /api/auth/request-password-reset` — Timing-mitigated request that never reveals whether an email exists.
  - `GET /api/auth/reset-password/:token` — Token redirect validation (`originCheck` on `callbackURL`).
  - `POST /api/auth/reset-password` — Validates password strength, atomically consumes the single-use hashed token (`verification.storeIdentifier = "hashed"`, 1-hour expiry), updates the credential hash, and revokes all active user sessions (`revokeSessionsOnPasswordReset: true`).

## 7. Account & Profile APIs (`/api/v1/account`)

- `GET /api/v1/account` — Returns authenticated user's safe profile (`id`, `name`, `email`, `emailVerified`, `image`, `role`, `permissions`, timestamps), linked credential/provider summary (no secrets/hashes), and current session metadata (no raw token).
- `PATCH /api/v1/account` — Verified users only; updates `name` and/or `image` (`http://`/`https://`). Rejects attempts to modify `role`, `email`, `emailVerified`, `banned`, or unknown fields.
- `GET /api/v1/account/sessions` — Verified users only; lists active non-expired sessions for the authenticated user without exposing raw session tokens.
- `DELETE /api/v1/account/sessions?id=... | ?scope=others | ?scope=all` — Revokes only sessions owned by the authenticated user.
- `POST /api/v1/account/password` — Verified users only; validates `currentPassword` and `newPassword`, rotates password via Better Auth, and revokes other sessions by default (`revokeOtherSessions: true`).

## 8. Rate Limiting

All auth endpoints use atomic PostgreSQL-backed rate limiting (`rate_limits` table via `checkRateLimit`):

| Endpoint | Limit | Window |
| :--- | :--- | :--- |
| `/api/auth/sign-in/email` | 10 requests | 5 minutes |
| `/api/auth/sign-up/email` | 5 requests | 10 minutes |
| `/api/auth/request-password-reset` | 5 requests | 10 minutes |
| `/api/auth/reset-password` | 10 requests | 10 minutes |
| `/api/auth/send-verification-email` | 5 requests | 10 minutes |
| `/api/auth/verify-email` | 15 requests | 5 minutes |
| `/api/auth/change-password` | 10 requests | 5 minutes |
| `PATCH /api/v1/account` | 20 requests | 5 minutes |
| `DELETE /api/v1/account/sessions` | 20 requests | 5 minutes |
| `POST /api/v1/account/password` | 10 requests | 5 minutes |

## 9. Required Environment Variables

- `DATABASE_URL` / `DATABASE_URL_UNPOOLED` — Neon PostgreSQL connection strings.
- `BETTER_AUTH_SECRET` — Cryptographic secret for signing cookies, sessions, and tokens.
- `BETTER_AUTH_URL` — Public base URL of the backend API (`http://localhost:4000` in local dev).
- `CORS_ALLOWED_ORIGINS` — Comma-separated allowed frontend origins.
- `CORS_PREVIEW_ORIGIN_PATTERNS` / `BETTER_AUTH_TRUSTED_ORIGINS` — Optional scoped preview/trusted origin patterns.
- `CROSS_SITE_COOKIES` — `"true"` when frontend and backend run on separate HTTPS domains.
