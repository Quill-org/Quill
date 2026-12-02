# Quill Safe Markdown Policy & Rendering Requirements

## 1. Backend Storage & Ingestion Policy

Quill stores editorial bodies (`contents.body_markdown`) and opportunity details (`description_markdown`, `eligibility_markdown`, `requirements_markdown`, `benefits_markdown`) as plain CommonMark/GFM Markdown strings.

Enforced by `src/lib/markdown.ts` and `src/lib/validation/schemas.ts`:

- **Raw HTML is rejected at ingestion:** HTML tags (`<script>`, `<iframe>`, `<img>`, `<div>`, `<svg>`, etc.) and HTML comments (`<!-- ... -->`) outside code spans/fences are rejected during Zod schema validation.
- **Safe URL scheme enforcement:**
  - Markdown link/image destinations (`[text](url)`, `![alt](url)`, `[ref]: url`, `<autolink>`) and structured URL fields (`coverImageUrl`, `sourceUrl`, `applicationUrl`, `sources[].url`, `avatarUrl`) are validated against an allowlist.
  - Permitted schemes in Markdown: `https:`, `http:`, `mailto:`, single-leading-slash relative paths (`/path`), and fragment anchors (`#section`).
  - Blocked schemes: `javascript:`, `vbscript:`, `data:`, `file:`, protocol-relative `//`, and entity/whitespace-obfuscated variants.
  - Structured URL fields (`coverImageUrl`, `sourceUrl`, `applicationUrl`, `sources[].url`, `avatarUrl`) permit `http:` and `https:` only.
- **Length bounds:** Articles are bounded to 100,000 characters; opportunity Markdown fields are bounded to 30,000 characters.

## 2. Frontend Rendering Requirements (Phase 2)

When `Quill-Frontend` replaces static paragraph arrays with Markdown rendering:

1. **Never render raw HTML:** Do **not** use `dangerouslySetInnerHTML` on un-sanitized Markdown/HTML and do **not** enable `rehype-raw` in `react-markdown`.
2. **Use an AST-based Markdown renderer:** Use `react-markdown` + `remark-gfm` so Markdown compiles directly to React elements without raw HTML evaluation.
3. **Apply an explicit `urlTransform`:** Configure `urlTransform` (or custom `a`/`img` components) to re-verify `http:`, `https:`, `mailto:`, single-slash `/`, and `#` links at render time as defense-in-depth.
4. **Harden external links:** Render external `<a>` tags with `rel="noopener noreferrer"` (and `target="_blank"` where appropriate).
5. **Allowlist elements:** Restrict rendered Markdown elements to editorial primitives (`p`, `h2`–`h4`, `ul`, `ol`, `li`, `blockquote`, `strong`, `em`, `code`, `pre`, `a`, `img`, `hr`, `table`, `thead`, `tbody`, `tr`, `th`, `td`).
