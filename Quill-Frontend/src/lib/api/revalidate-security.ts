import crypto from "node:crypto";

export const DEFAULT_REVALIDATE_PATHS = [
  "/",
  "/news",
  "/guides",
  "/discover",
  "/opportunities",
] as const;

export function timingSafeBearerMatch(
  authHeader: string | null,
  expectedSecret: string
): boolean {
  if (!authHeader || !expectedSecret) return false;
  const prefix = "Bearer ";
  if (!authHeader.startsWith(prefix)) return false;
  const supplied = authHeader.slice(prefix.length).trim();
  if (!supplied) return false;

  const expectedDigest = crypto
    .createHash("sha256")
    .update(expectedSecret)
    .digest();
  const suppliedDigest = crypto.createHash("sha256").update(supplied).digest();
  return crypto.timingSafeEqual(expectedDigest, suppliedDigest);
}

export function sanitizeRevalidatePaths(rawPaths: unknown): string[] {
  if (!Array.isArray(rawPaths) || rawPaths.length === 0) {
    return [...DEFAULT_REVALIDATE_PATHS];
  }

  const validPaths = rawPaths
    .filter((entry): entry is string => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter(
      (entry) =>
        entry.startsWith("/") &&
        !entry.startsWith("//") &&
        !entry.includes("..") &&
        !/[\r\n\0]/.test(entry) &&
        entry.length <= 200
    )
    .slice(0, 50);

  return validPaths.length > 0
    ? Array.from(new Set(["/", ...validPaths]))
    : [...DEFAULT_REVALIDATE_PATHS];
}
