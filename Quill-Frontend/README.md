# Quill Frontend (`quill`)

Editorial web application for **Quill**, built with Next.js App Router, React, TypeScript, and Tailwind CSS.

> **Integration Status (Step 3):** The service/provider layer now supports both `mockContentProvider` and `apiContentProvider` through [`getContentProvider()`](./src/services/providers/index.ts). By default (`NEXT_PUBLIC_QUILL_DATA_SOURCE=mock` or unset), the app remains on `mockContentProvider` while feature-specific API endpoints are integrated incrementally in upcoming steps.

---

## Local Setup

1. Install dependencies:
   ```bash
   npm ci
   ```
2. Copy `.env.example` to `.env.local`:
   ```bash
   cp .env.example .env.local
   ```
   (On Windows PowerShell: `Copy-Item .env.example .env.local`)
3. Start the frontend development server (default port `3000`):
   ```bash
   npm run dev
   ```
   When running alongside `Quill-Backend`, start `Quill-Backend` separately on port `4000` (`npm run dev` in `../Quill-Backend`).

---

## Environment Variables & Provider Selection

All frontend environment configuration is read and validated centrally in [`src/lib/env.ts`](./src/lib/env.ts), and all service modules consume data through [`getContentProvider()`](./src/services/providers/index.ts). Never hardcode API base URLs or place backend secrets (`DATABASE_URL`, `BETTER_AUTH_SECRET`, `BLOB_READ_WRITE_TOKEN`, `REVALIDATE_SECRET`) in frontend `.env*` files.

| Variable | Required? | Default / Fallback | Expected Format | Purpose |
| --- | --- | --- | --- | --- |
| `NEXT_PUBLIC_QUILL_DATA_SOURCE` | Optional | `"mock"` (when omitted/blank) | `"mock"` or `"api"` (case-insensitive) | Selects between `mockContentProvider` and `apiContentProvider`. Invalid values throw an immediate `CONFIGURATION_ERROR`. |
| `NEXT_PUBLIC_QUILL_API_URL` | Required when `NEXT_PUBLIC_QUILL_DATA_SOURCE=api`; optional in `"mock"` mode | `null` (when omitted) | Root `http://` or `https://` URL without `/api/v1` (e.g. `http://localhost:4000`) | Base URL of `Quill-Backend`. Trailing slashes are automatically stripped. |
| `NEXT_PUBLIC_SITE_URL` | Optional | `https://quill.example.com` (recommended `http://localhost:3000` locally) | Root `http://` or `https://` URL | Canonical URL for Next.js metadata, OpenGraph tags, `robots.txt`, and `sitemap.xml`. |

### Available Providers

1. **`mockContentProvider` (`src/services/providers/mockProvider.ts`)**
   - Default provider when `NEXT_PUBLIC_QUILL_DATA_SOURCE` is omitted, blank, or `"mock"`.
   - Reads static mock editorial articles, guides, news, and opportunities (`src/data/*`) so all existing pages remain fully functional.
2. **`apiContentProvider` (`src/services/providers/apiProvider.ts`)**
   - Selected when `NEXT_PUBLIC_QUILL_DATA_SOURCE=api` **and** `NEXT_PUBLIC_QUILL_API_URL` is configured with a valid backend URL.
   - Uses the centralized API client in [`src/lib/api/`](./src/lib/api/index.ts).
   - **Never silently falls back to mock data** when backend configuration is missing or when API calls/capabilities fail.

### Integrated vs. Pending Capabilities in `apiContentProvider`

- **Integrated (`Steps 4–7`):**
  - `getHomepageData()` (`Step 4`) calls `GET /api/v1/homepage`, validates and maps the response via [`src/lib/api/homepage-mapper.ts`](./src/lib/api/homepage-mapper.ts), and surfaces explicit error/empty states without falling back to mock data.
  - `getNews(params?)` (`Step 5`) calls `GET /api/v1/news`, validates and maps `{ items, pagination }` via [`src/lib/api/news-mapper.ts`](./src/lib/api/news-mapper.ts), retains only `news` items, and surfaces explicit error/empty states without falling back to mock data.
  - `getArticleBySlug(slug)`, `getArticleWithRelated(slug)`, and `getRelatedArticles(article, limit)` (`Step 6`) call `GET /api/v1/articles/:slug` (with `?includeRelated=1`), render sanitized editorial Markdown safely via [`src/lib/markdown.ts`](./src/lib/markdown.ts), distinguish `404` not-found from API/network errors, and never fall back to mock data.
  - `getGuides(limit?)` (`Step 7`) calls `GET /api/v1/guides`, validates and maps `{ items, pagination }` via [`src/lib/api/guides-mapper.ts`](./src/lib/api/guides-mapper.ts), retains only `guide` items, and surfaces explicit error/empty states without falling back to mock data.
  - `getDiscoverData()` (`Step 8`) calls `GET /api/v1/articles` and `GET /api/v1/opportunities?availability=open`, validates and maps multi-type editorial archive items (`article`, `news`, `guide`, `discover`) and open opportunities via [`src/lib/api/discover-mapper.ts`](./src/lib/api/discover-mapper.ts), and surfaces explicit error/empty states without falling back to mock data.
  - `getOpportunities(params?)` & `getOpportunityBySlug(slug)` (`Step 9`) call `GET /api/v1/opportunities` and `GET /api/v1/opportunities/:slug`, validate and map listings and rich Markdown program details/checklists via [`src/lib/api/opportunities-mapper.ts`](./src/lib/api/opportunities-mapper.ts), distinguish `404` not-found from API/network errors, and never fall back to mock data.
  - `search(params)`, `getCategories(sectionScope?)`, `getTags()`, & `getTaxonomy(params?)` (`Step 10`) integrate `GET /api/v1/search` (with debounced `SearchModal` + `< 2` character short-circuit and `AbortController` cancellation) and `GET /api/v1/taxonomy` via [`src/lib/api/search-mapper.ts`](./src/lib/api/search-mapper.ts) and [`src/lib/api/taxonomy-mapper.ts`](./src/lib/api/taxonomy-mapper.ts).
  - `submitContactMessage(payload)` & `subscribeNewsletter(payload)` (`Step 11`) integrate `/contact` (`ContactForm`) and footer `NewsletterForm` with `POST /api/v1/contact` and `POST /api/v1/newsletter/subscribe` via [`src/lib/api/contact-newsletter.ts`](./src/lib/api/contact-newsletter.ts), preserving double opt-in pending-verification semantics without exposing confirmation tokens. (Confirmation `/newsletter/confirm` and `/newsletter/unsubscribe` UI pages are not yet added to the frontend; backend `emailDeliveryConfigured` remains `false` until transactional email delivery is configured.)
- **Pending (`Step 12+`):** Remaining provider methods (`getArticles`, `getFeaturedArticle`) throw a typed `PendingApiCapabilityError` (`code: "CAPABILITY_PENDING"`, `status: 501`) until required by future steps.

### Switching Back to Mock Mode

Set `NEXT_PUBLIC_QUILL_DATA_SOURCE=mock` (or remove the variable) in `.env.local` and restart `npm run dev` / rebuild.

---

## Connecting to `Quill-Backend` (Local & Production)

- **Local Development:**
  - Run `Quill-Frontend` at `http://localhost:3000` and `Quill-Backend` at `http://localhost:4000`.
  - Keep both origins on `localhost` (not mixed `127.0.0.1` + `localhost`) so Better Auth session cookies stay same-site in local development.
  - `Quill-Backend` automatically allows `http://localhost:3000` in development (`NODE_ENV !== "production"`).
- **Production / Preview Deployments:**
  - Set `NEXT_PUBLIC_QUILL_API_URL` in the frontend deployment environment to your deployed backend HTTPS origin (e.g. `https://api.quill.example.com`).
  - Set `CORS_ALLOWED_ORIGINS` on `Quill-Backend` to include your deployed frontend origin (and `CORS_PREVIEW_ORIGIN_PATTERNS` if using scoped Vercel preview URLs).
  - If frontend and backend are hosted on separate HTTPS domains, set `CROSS_SITE_COOKIES=true` on `Quill-Backend`.

---

## Verification Commands

```bash
npm run lint
npx tsc --noEmit
npm run build
node --test tests/*.test.ts
```
