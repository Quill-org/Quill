import { lt, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { rateLimits } from "@/server/db/schema";
import { ContentServiceError } from "@/server/types/service";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: Date;
}

/**
 * Atomic PostgreSQL-backed rate limiter. Fails closed on database failures so
 * transient DB errors never bypass rate-limiting protections.
 */
export async function checkRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const db = getDb();
  const now = new Date();
  const nextReset = new Date(now.getTime() + windowSeconds * 1000);

  let rows: (typeof rateLimits.$inferSelect)[];
  try {
    rows = await db
      .insert(rateLimits)
      .values({
        key: bucketKey,
        count: 1,
        resetAt: nextReset,
      })
      .onConflictDoUpdate({
        target: rateLimits.key,
        set: {
          count: sql`CASE WHEN ${rateLimits.resetAt} <= ${now} THEN 1 ELSE ${rateLimits.count} + 1 END`,
          resetAt: sql`CASE WHEN ${rateLimits.resetAt} <= ${now} THEN ${nextReset} ELSE ${rateLimits.resetAt} END`,
        },
      })
      .returning();
  } catch {
    throw new ContentServiceError(
      "INTERNAL_ERROR",
      "Rate limit verification is temporarily unavailable."
    );
  }

  const row = rows[0];
  if (!row) {
    throw new ContentServiceError(
      "INTERNAL_ERROR",
      "Rate limit verification failed."
    );
  }

  const allowed = row.count <= maxRequests;
  return {
    allowed,
    remaining: Math.max(0, maxRequests - row.count),
    resetAt: row.resetAt,
  };
}

export async function pruneExpiredRateLimits(
  before: Date = new Date()
): Promise<number> {
  const deleted = await getDb()
    .delete(rateLimits)
    .where(lt(rateLimits.resetAt, before))
    .returning({ key: rateLimits.key });
  return deleted.length;
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0].trim().slice(0, 64);
    if (first) return first;
  }
  const realIp = request.headers.get("x-real-ip")?.trim().slice(0, 64);
  return realIp || "unknown";
}
