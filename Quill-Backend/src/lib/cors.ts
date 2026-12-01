const DEFAULT_DEV_ORIGINS = [
  "http://localhost:3000",
  "http://localhost:3001",
  "http://localhost:5173",
  "http://127.0.0.1:3000",
  "http://127.0.0.1:3001",
  "http://127.0.0.1:5173",
];

export function getAllowedCorsOrigins(): string[] {
  const configured = (process.env.CORS_ALLOWED_ORIGINS || "")
    .split(",")
    .map((item) => item.trim().replace(/\/+$/, ""))
    .filter(Boolean);

  const authUrl = process.env.BETTER_AUTH_URL?.trim().replace(/\/+$/, "");

  const all = new Set<string>([
    ...DEFAULT_DEV_ORIGINS,
    ...configured,
    ...(authUrl ? [authUrl] : []),
  ]);

  if (process.env.ALLOW_VERCEL_PREVIEW_ORIGINS === "true") {
    all.add("https://*.vercel.app");
  }

  return Array.from(all);
}

function matchesOriginPattern(origin: string, pattern: string): boolean {
  if (origin === pattern) return true;
  if (!pattern.includes("*")) return false;

  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, "[^.]+");
  return new RegExp(`^${escaped}$`, "i").test(origin);
}

export function resolveAllowedOrigin(origin: string | null): string | null {
  if (!origin) return null;
  const normalized = origin.trim().replace(/\/+$/, "");
  const allowed = getAllowedCorsOrigins();
  if (allowed.includes("*")) return normalized;
  return allowed.some((pattern) => matchesOriginPattern(normalized, pattern))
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
