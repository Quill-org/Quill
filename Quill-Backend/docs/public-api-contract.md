# Quill Backend — Public API Contract (`v1`)

This document defines the public HTTP API contract exposed by `Quill-Backend` for consumption by `Quill-Frontend` and external API clients.

---

## 1. Base URL & API Versioning

- **Local Development Base URL:** `http://localhost:4000`
- **Root Manifest:** `GET /` (lists service metadata and endpoint routes)
- **Public API Prefix:** `/api/v1`

Cross-origin requests from allowlisted frontend origins (`CORS_ALLOWED_ORIGINS`, plus localhost dev origins outside `NODE_ENV=production`) are handled in `src/proxy.ts` with `Access-Control-Allow-Credentials: true`.

---

## 2. Standard Response & Error Envelopes

Every `/api/v1/*` JSON endpoint returns a consistent envelope:

### Success Envelope

```json
{
  "ok": true,
  "data": {}
}
```

### Error Envelope

```json
{
  "ok": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid article query parameters.",
    "details": {
      "formErrors": [],
      "fieldErrors": {
        "page": ["page must be a positive whole number."]
      }
    }
  }
}
```

- `details` is optional and included when structured validation context is available (for example Zod `.flatten()` output on `400 VALIDATION_ERROR`).
- Internal errors never leak database connection strings, stack traces, or internal token values.

---

## 3. Error Codes & HTTP Status Codes

| `error.code` | HTTP Status | Meaning |
| --- | --- | --- |
| `VALIDATION_ERROR` | `400` | Invalid query parameter, malformed `:slug`, malformed JSON body, or schema violation. |
| `UNAUTHORIZED` | `401` | Missing or invalid session / bearer credentials (protected endpoints). |
| `FORBIDDEN` | `403` | Authenticated account lacks permission or is suspended (protected endpoints). |
| `NOT_FOUND` | `404` | Requested published article, opportunity, or token target was not found. |
| `CONFLICT` | `409` | Database unique constraint or state conflict. |
| `RATE_LIMITED` | `429` | Per-IP rate limit exceeded (`search`, `contact`, `newsletter/*`, `events`). |
| `INTERNAL_ERROR` | `500` | Unexpected server or database failure. |

**Success Status Codes Used:**
- `200 OK` — Standard reads (`GET`) and newsletter confirm/unsubscribe actions
- `201 Created` — `POST /api/v1/contact`, `POST /api/v1/events`
- `202 Accepted` — `POST /api/v1/newsletter/subscribe` (accepted as `pending_verification`)
- `204 No Content` — `OPTIONS` CORS preflight

---

## 4. Pagination Contract

All paginated collection endpoints (`/api/v1/articles`, `/api/v1/news`, `/api/v1/guides`, `/api/v1/discover`, `/api/v1/opportunities`) return:

```json
{
  "ok": true,
  "data": {
    "items": [],
    "pagination": {
      "page": 1,
      "pageSize": 24,
      "total": 42,
      "totalPages": 2
    }
  }
}
```

### Query Parameters for Pagination

- `page`: Positive integer `1..10000` (default: `1`).
- `pageSize` or `limit`: Positive integer `1..50` (default: `24`).
  - `limit` is accepted as an alias for `pageSize`.
  - Passing both `pageSize` and `limit` with **different** values returns `400 VALIDATION_ERROR`.
- Non-integer, `0`, negative, or out-of-range values (`page=0`, `limit=1000`, `page=abc`) return `400 VALIDATION_ERROR`.
- Passing `status` on any public collection or search endpoint returns `400 VALIDATION_ERROR` (`"The status parameter is not supported on public endpoints."`).

---

## 5. Health & Settings

### `GET /api/v1/health`

Verifies database connectivity (`SELECT 1`).

- **Query Parameters:**
  - `settings` (optional): `"1" | "true" | "0" | "false"`
- **Response (`settings` omitted/false):**
  ```json
  {
    "ok": true,
    "data": {
      "status": "healthy",
      "timestamp": "2026-12-01T22:00:00.000Z"
    }
  }
  ```
- **Response (`?settings=1` or `?settings=true`):** Returns `SiteSettingsMap` directly inside `data`.

### `GET /api/v1/settings`

Returns public site configuration (`SiteSettingsMap`):

```json
{
  "ok": true,
  "data": {
    "siteName": "Quill",
    "tagline": "Independent Editorial & Opportunities Intelligence",
    "heroHeadline": "...",
    "heroSubheadline": "...",
    "announcementText": "...",
    "announcementHref": "...",
    "contactEmail": "editorial@quill.example"
  }
}
```

---

## 6. Homepage Aggregation

### `GET /api/v1/homepage`

Returns a bounded, deduplicated payload for landing pages:

```json
{
  "ok": true,
  "data": {
    "settings": { "...": "SiteSettingsMap" },
    "featuredArticle": { "...": "PublicArticle | null" },
    "latestNews": [],
    "featuredGuides": [],
    "trendingArticles": [],
    "closingSoonOpportunities": [],
    "featuredOpportunities": [],
    "categories": []
  }
}
```

**Guarantees:**
- Only published editorial items (`status = "published"` and `publishedAt <= now` or `null`) and published/open opportunities are included.
- `featuredArticle` selects the latest published `hero` placement article (falling back to the latest published article if none is placed in `hero`, or `null` if the database has no published content).
- `latestNews` returns up to 6 published `news` stories.
- `featuredGuides` returns up to 4 published items placed in `homepage_guides`.
- `trendingArticles` returns up to 4 published items placed in `trending`, excluding `featuredArticle.id` to avoid duplicate cards.
- `closingSoonOpportunities` returns up to 6 open fixed-deadline opportunities closing within **10 days** (`CLOSING_SOON_DAYS = 10`).
- `featuredOpportunities` returns up to 6 open featured opportunities (`isFeatured = true`), excluding items already shown in `closingSoonOpportunities` when non-overlapping featured items exist.
- Empty sections safely return `[]` (`null` for `featuredArticle`).

---

## 7. Editorial Content Endpoints

### Endpoints

- `GET /api/v1/articles` — List published content across any `contentType` (`article | news | guide | discover`)
- `GET /api/v1/articles/:slug` — Single published content item (`?includeRelated=1|true` returns `{ article, related }`)
- `GET /api/v1/news` — List published `news` content (`contentType` locked to `"news"`)
- `GET /api/v1/news/:slug` — Single published `news` story (`404` if missing or not `"news"`)
- `GET /api/v1/guides` — List published `guide` content (`contentType` locked to `"guide"`)
- `GET /api/v1/guides/:slug` — Single published `guide` (`404` if missing or not `"guide"`)
- `GET /api/v1/discover` — List published `discover` resources (`contentType` locked to `"discover"`)
- `GET /api/v1/discover/:slug` — Single published `discover` resource (`404` if missing or not `"discover"`)

### Collection Query Parameters

| Param | Valid Values / Constraints | Applies To |
| --- | --- | --- |
| `type` | `"article" \| "news" \| "guide" \| "discover"` | `/articles` (optional); section routes reject mismatched `type` with `400` |
| `category` | Trimmed category slug, max 120 chars | All editorial collection routes |
| `topic` | Trimmed topic or tag slug, max 80 chars | All editorial collection routes |
| `region` | Trimmed region string (case-insensitive), max 100 chars (`"all"` treated as unfiltered) | All editorial collection routes |
| `placement` | `"hero" \| "featured" \| "trending" \| "homepage_news" \| "homepage_guides"` | All editorial collection routes |
| `q` | Trimmed search text, max 160 chars | All editorial collection routes |
| `sort` | `"latest"` (default) \| `"oldest"` | All editorial collection routes |
| `page` | Integer `1..10000` (default `1`) | All editorial collection routes |
| `pageSize` / `limit` | Integer `1..50` (default `24`) | All editorial collection routes |

### Detail Path & Query Parameters

- `:slug`: Required, lowercase alphanumeric + hyphens (`/^[a-z0-9-]+$/`, length `2..220`). Malformed slugs return `400 VALIDATION_ERROR`.
- `includeRelated` (optional): `"1" | "true" | "0" | "false"`.
  - When `"1"` or `"true"`, response `data` is `{ article: PublicArticle, related: PublicArticle[] }` (up to 3 related published items).
  - When omitted, `"0"`, or `"false"`, response `data` is `PublicArticle`.

### `PublicArticle` Shape

Internal scheduling fields such as `scheduledFor` are omitted from public responses.

```json
{
  "id": "cnt_...",
  "slug": "example-article",
  "contentType": "article",
  "title": "Example Headline",
  "summary": "Concise summary text.",
  "bodyMarkdown": "# Markdown body...",
  "coverImageUrl": "https://...",
  "coverImageAlt": "Cover image description",
  "category": {
    "id": "cat_...",
    "name": "Research",
    "slug": "research",
    "description": "...",
    "sectionScope": "all"
  },
  "author": {
    "id": "aut_...",
    "name": "Author Name",
    "slug": "author-name",
    "roleTitle": "Senior Editor",
    "bio": "...",
    "avatarUrl": "https://..."
  },
  "topics": ["Policy", "Research"],
  "tags": [{ "id": "tag_...", "name": "Africa", "slug": "africa" }],
  "region": "Global",
  "sourceName": null,
  "sourceUrl": null,
  "sources": [{ "label": "Official Report", "url": "https://..." }],
  "placements": ["featured"],
  "readingTimeMinutes": 5,
  "status": "published",
  "publishedAt": "2026-12-01T10:00:00.000Z",
  "seoTitle": null,
  "seoDescription": null,
  "createdAt": "2026-12-01T09:00:00.000Z",
  "updatedAt": "2026-12-01T10:00:00.000Z"
}
```

---

## 8. Opportunities Endpoints

### Endpoints

- `GET /api/v1/opportunities` — List public opportunities (`status` in `"published" | "closed" | "expired"`; never `"draft"`, `"review"`, or `"archived"`)
- `GET /api/v1/opportunities/:slug` — Single public opportunity (`?includeRelated=1|true` returns `{ opportunity, related }`)

### Collection Query Parameters

| Param | Valid Values / Constraints | Default |
| --- | --- | --- |
| `type` | `"scholarship" \| "grant" \| "internship" \| "fellowship"` | — |
| `region` | Trimmed region or country name (case-insensitive), max 100 chars (`"all"` treated as unfiltered) | — |
| `fundingType` | `"fully_funded" \| "partial" \| "stipend" \| "paid" \| "unpaid" \| "grant" \| "varies"` | — |
| `workMode` | `"remote" \| "onsite" \| "hybrid"` | — |
| `availability` | `"open" \| "closing_soon" \| "expired" \| "all"` | All public statuses, open sorted first |
| `featured` | `"true" \| "false" \| "1" \| "0"` | — |
| `q` | Trimmed search text, max 160 chars | — |
| `sort` | `"deadline" \| "latest"` | `"deadline"` |
| `page` | Integer `1..10000` | `1` |
| `pageSize` / `limit` | Integer `1..50` | `24` |

### `effectiveStatus` & Deadline Rules

- `deadlineType`: `"fixed" | "rolling" | "ongoing"`
- `effectiveStatus`:
  - `"closed"` / `"expired"` when underlying status is `"closed"` or `"expired"`
  - `"expired"` when `deadlineType === "fixed"` and `deadlineAt < now`
  - `"closing_soon"` when open fixed-deadline opportunity is within `10` days (`CLOSING_SOON_DAYS = 10`)
  - `"open"` otherwise

### Detail Path & Query Parameters

- `:slug`: Validated against `/^[a-z0-9-]+$/`.
- `includeRelated` (optional): `"1" | "true" | "0" | "false"`.
  - When `"1"` or `"true"`, response `data` is `{ opportunity: PublicOpportunity, related: PublicOpportunity[] }` (up to 3 open related opportunities).
  - When omitted, `"0"`, or `"false"`, response `data` is `PublicOpportunity`.

---

## 9. Search Endpoint

### `GET /api/v1/search`

Rate limit: **45 requests / 60 seconds** per IP.

- **Query Parameters:**
  - `q` (optional): Trimmed search string, max `160` chars.
    - When `q` is empty or shorter than `2` characters, returns `200` with empty `articles: []`, `opportunities: []`, `totalCount: 0`, `hasMore: false` without querying the database or logging noisy analytics.
  - `type` (optional): `"all"` (default) `| "article" | "news" | "guide" | "discover" | "scholarship" | "grant" | "internship" | "fellowship"`
  - `category` (optional): Category slug for editorial article matching, max 120 chars
  - `region` (optional): Region string, max 100 chars
  - `availability` (optional): `"all"` (default) `| "open"` (applies to opportunity matches)
  - `limit` / `pageSize` (optional): Integer `1..24` (default: `12`)
- **Response (`PublicSearchResults`):**
  ```json
  {
    "ok": true,
    "data": {
      "query": "climate",
      "articles": [],
      "opportunities": [],
      "totalCount": 0,
      "limit": 12,
      "hasMore": false
    }
  }
  ```

---

## 10. Taxonomy Endpoint

### `GET /api/v1/taxonomy`

- **Query Parameters:**
  - `kind` (optional): `"all"` (default) `| "categories" | "tags" | "authors"`
  - `sectionScope` (optional): `"all" | "news" | "article" | "guide" | "discover" | "opportunity"` (filters returned categories to matching scope plus `"all"`)
  - `limit` (optional): Integer `1..100` (default: `100`)
- **Responses:**
  - `kind=categories`: `CategorySummary[]`
  - `kind=tags`: `TagSummary[]`
  - `kind=authors`: `AuthorSummary[]` (public fields only: `id`, `name`, `slug`, `roleTitle`, `bio`, `avatarUrl` — internal `userId` and staff credentials are never exposed)
  - `kind=all` (default): `{ categories, tags, authors }`

---

## 11. Reader Submission, Newsletter & Analytics Endpoints

### `POST /api/v1/contact`

- **Rate Limit:** 5 requests / 600 seconds per IP.
- **Max Payload:** 8 KB JSON (`name`, `email`, `subject`, `message`).
- **Response (`201 Created`):**
  ```json
  {
    "ok": true,
    "data": {
      "id": "msg_...",
      "message": "Your message has been delivered to the Quill editorial desk."
    }
  }
  ```

### `POST /api/v1/newsletter/subscribe`

- **Rate Limit:** 10 requests / 300 seconds per IP.
- **Max Payload:** 2 KB JSON (`{ "email": "..." }`).
- **Response (`202 Accepted`):**
  ```json
  {
    "ok": true,
    "data": {
      "accepted": true,
      "status": "pending_verification",
      "emailDeliveryConfigured": false,
      "message": "..."
    }
  }
  ```
  - Confirmation tokens are SHA-256 hashed with a 48-hour expiry and never returned in HTTP responses.

### `GET | POST /api/v1/newsletter/confirm`

- **Rate Limit:** 20 requests / 300 seconds per IP.
- **Input:** `?token=<token>` on `GET` or `{ "token": "<token>" }` (strict JSON, max 2 KB) on `POST`.
- **Response (`200 OK`):** `{ ok: true, data: { status: "active", email } }`.
- Consumes single-use token atomically; expired tokens return `400 VALIDATION_ERROR`; unknown or already-used tokens return `404 NOT_FOUND`.

### `GET | POST /api/v1/newsletter/unsubscribe`

- **Rate Limit:** 20 requests / 300 seconds per IP.
- **Input:** `?token=<token>` on `GET` or `{ "token": "<token>" }` (strict JSON, max 2 KB) on `POST`.
- **Response (`200 OK`):** `{ ok: true, data: { status: "unsubscribed", email } }`.

### `POST /api/v1/events`

- **Rate Limit:** 30 requests / 60 seconds per IP.
- **Max Payload:** 4 KB strict JSON (`eventType`: `"page_view" | "outbound_click" | "search"`, `entityType`, `entityId`, `entitySlug`, `searchQuery`, `metadata`).
- Verifies that any referenced `article` or `opportunity` exists and is publicly visible before recording (`404 NOT_FOUND` otherwise).
- **Response (`201 Created`):** `{ ok: true, data: { recorded: true } }`.
