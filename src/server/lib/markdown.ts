export const MAX_ARTICLE_MARKDOWN_LENGTH = 100_000;
export const MAX_OPPORTUNITY_MARKDOWN_LENGTH = 30_000;

const ALLOWED_MARKDOWN_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

function decodeHtmlEntitiesForSchemeCheck(input: string): string {
  return input
    .replace(/&#(\d+);?/g, (_, dec: string) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&colon;/gi, ":");
}

/**
 * Validates that a Markdown link or image URL uses a safe protocol or relative path.
 * Rejects javascript:, vbscript:, data:, file:, protocol-relative //, and obfuscated schemes.
 */
export function isSafeMarkdownUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;

  const decoded = decodeHtmlEntitiesForSchemeCheck(trimmed);
  const normalized = decoded.replace(/[\u0000-\u0020\u007f]+/g, "");
  if (!normalized) return false;

  if (normalized.startsWith("//")) return false;
  if (normalized.startsWith("/") || normalized.startsWith("#")) {
    return !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(normalized);
  }

  try {
    const parsed = new URL(normalized);
    return ALLOWED_MARKDOWN_PROTOCOLS.has(parsed.protocol.toLowerCase());
  } catch {
    return false;
  }
}

export function isSafeHttpUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function stripMarkdownCodeBlocks(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/~~~[\s\S]*?~~~/g, " ")
    .replace(/`[^`\n]+`/g, " ");
}

function extractMarkdownLinkTargets(prose: string): string[] {
  const targets: string[] = [];

  // Inline links & images: [label](target) or ![alt](target)
  const inlinePattern = /!?\[[^\]]*\]\(([^)]+)\)/g;
  for (const match of prose.matchAll(inlinePattern)) {
    const inner = match[1].trim();
    if (!inner) {
      targets.push("");
      continue;
    }
    if (inner.startsWith("<")) {
      const closingAngle = inner.indexOf(">");
      if (closingAngle !== -1) {
        targets.push(inner.slice(1, closingAngle).trim());
        continue;
      }
    }
    const firstToken = inner.split(/\s+/)[0] ?? "";
    targets.push(firstToken);
  }

  // Reference link definitions: [id]: https://...
  const refPattern = /^\s*\[[^\]]+\]:\s*<?([^\s>\n]+)>?/gm;
  for (const match of prose.matchAll(refPattern)) {
    targets.push(match[1].trim());
  }

  // Autolinks: <https://example.com> or <mailto:a@b.com>
  const autolinkPattern = /<([a-zA-Z][a-zA-Z0-9+.-]*:[^>\s\n]+)>/g;
  for (const match of prose.matchAll(autolinkPattern)) {
    targets.push(match[1].trim());
  }

  return targets;
}

function containsRawHtml(prose: string): boolean {
  if (/<!--[\s\S]*?-->/.test(prose)) return true;

  // Strip valid safe autolinks (<https://...>, <http://...>, <mailto:...>) before scanning HTML tags
  const withoutSafeAutolinks = prose.replace(
    /<(?:https?:\/\/|mailto:)[^>\s\n]+>/gi,
    " "
  );

  // Detect opening/closing/self-closing HTML tags like <script>, <img ...>, </div>, <svg/onload=...>
  return /<\/?[a-zA-Z][a-zA-Z0-9-]*(?:[\s/>]|$)/.test(withoutSafeAutolinks);
}

export interface MarkdownSafetyResult {
  valid: boolean;
  issues: string[];
}

export function validateSafeMarkdown(markdown: string): MarkdownSafetyResult {
  const issues: string[] = [];
  const prose = stripMarkdownCodeBlocks(markdown);

  if (containsRawHtml(prose)) {
    issues.push(
      "Raw HTML tags and HTML comments are not allowed in Markdown content."
    );
  }

  const targets = extractMarkdownLinkTargets(prose);
  for (const target of targets) {
    if (!isSafeMarkdownUrl(target)) {
      issues.push(
        "Markdown links and images must use http:, https:, mailto:, or safe relative paths."
      );
      break;
    }
  }

  return {
    valid: issues.length === 0,
    issues,
  };
}
