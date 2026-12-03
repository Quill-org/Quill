const DEFAULT_DEV_ORIGINS = [
  "http://localhost:3000",
  "http://localhost:3001",
  "http://localhost:5173",
  "http://127.0.0.1:3000",
  "http://127.0.0.1:3001",
  "http://127.0.0.1:5173",
];

function normalizeOriginEntry(raw: string): string | null {
  const trimmed = raw.trim().replace(/\/+$/, "");
  if (!trimmed || trimmed === "*") return null;

  // Reject scheme-wide wildcards such as "https://*" or "http://*"
  if (/^https?:\/\/\*$/i.test(trimmed)) return null;

  if (trimmed.includes("*")) {
    // Wildcard patterns are only accepted over HTTPS with a concrete domain suffix
    if (!/^https:\/\/[a-z0-9*.-]+\.[a-z]{2,}(?::\d+)?$/i.test(trimmed)) {
      return null;
    }
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (parsed.username || parsed.password) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function parseConfiguredOrigins(rawValue: string | undefined): string[] {
  if (!rawValue) return [];
  return rawValue
    .split(",")
    .map((item) => normalizeOriginEntry(item))
    .filter((item): item is string => Boolean(item));
}

export function getAllowedCorsOrigins(): string[] {
  const isProduction = process.env.NODE_ENV === "production";
  const configured = parseConfiguredOrigins(process.env.CORS_ALLOWED_ORIGINS);
  const previewPatterns = parseConfiguredOrigins(
    process.env.CORS_PREVIEW_ORIGIN_PATTERNS
  );
  const authUrl = process.env.BETTER_AUTH_URL
    ? normalizeOriginEntry(process.env.BETTER_AUTH_URL)
    : null;

  const all = new Set<string>([
    ...(!isProduction ? DEFAULT_DEV_ORIGINS : []),
    ...configured,
    ...previewPatterns,
    ...(authUrl ? [authUrl] : []),
  ]);

  if (
    previewPatterns.length === 0 &&
    process.env.ALLOW_VERCEL_PREVIEW_ORIGINS === "true"
  ) {
    all.add("https://*.vercel.app");
  }

  return Array.from(all);
}

export function getTrustedAuthOrigins(): string[] {
  const extraTrusted = parseConfiguredOrigins(
    process.env.BETTER_AUTH_TRUSTED_ORIGINS
  );
  const appOrigin = process.env.QUILL_APP_URL
    ? normalizeOriginEntry(process.env.QUILL_APP_URL)
    : null;
  return Array.from(
    new Set([
      ...getAllowedCorsOrigins(),
      ...extraTrusted,
      ...(appOrigin ? [appOrigin] : []),
    ])
  );
}

export function matchesOriginPattern(origin: string, pattern: string): boolean {
  if (pattern === "*") return false;
  if (origin === pattern) return true;
  if (!pattern.includes("*")) return false;

  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, "[a-z0-9-]+");
  return new RegExp(`^${escaped}$`, "i").test(origin);
}

export function resolveAllowedOrigin(
  origin: string | null,
  allowedOrigins: string[] = getAllowedCorsOrigins()
): string | null {
  if (!origin) return null;

  let normalized: string;
  try {
    const parsed = new URL(origin.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    if (parsed.username || parsed.password) return null;
    if (parsed.origin !== origin.trim().replace(/\/+$/, "")) {
      return null;
    }
    normalized = parsed.origin;
  } catch {
    return null;
  }

  return allowedOrigins.some((pattern) =>
    matchesOriginPattern(normalized, pattern)
  )
    ? normalized
    : null;
}

export function applyCorsHeaders(
  headers: Headers,
  origin: string | null
): Headers {
  const allowedOrigin = resolveAllowedOrigin(origin);
  if (allowedOrigin) {
    headers.set("Access-Control-Allow-Origin", allowedOrigin);
    headers.set("Access-Control-Allow-Credentials", "true");
    headers.set(
      "Access-Control-Allow-Methods",
      "GET, POST, PATCH, PUT, DELETE, OPTIONS"
    );
    headers.set(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization, X-Requested-With"
    );
    headers.set("Access-Control-Max-Age", "86400");
  }

  const existingVary = headers.get("Vary");
  if (!existingVary) {
    headers.set("Vary", "Origin");
  } else if (!existingVary.toLowerCase().includes("origin")) {
    headers.set("Vary", `${existingVary}, Origin`);
  }

  return headers;
}
