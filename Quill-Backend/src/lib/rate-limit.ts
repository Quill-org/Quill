import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { rateLimits } from "@/db/schema";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: Date;
}

export async function checkRateLimit(
  bucketKey: string,
  maxRequests: number,
  windowSeconds: number
): Promise<RateLimitResult> {
  const db = getDb();
  const now = new Date();
  const nextReset = new Date(now.getTime() + windowSeconds * 1000);

  const rows = await db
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

  const row = rows[0];
  const allowed = row.count <= maxRequests;
  return {
    allowed,
    remaining: Math.max(0, maxRequests - row.count),
    resetAt: row.resetAt,
  };
}

export function getClientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return request.headers.get("x-real-ip") || "unknown";
}
