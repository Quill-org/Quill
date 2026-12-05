import { and, eq, isNotNull, lt, lte } from "drizzle-orm";
import { metric } from "@vercel/functions";
import { handleSchedule } from "@vercel/schedules";
import { getDb } from "@/server/db";
import { contents, opportunities } from "@/server/db/schema";
import { pruneExpiredRateLimits } from "@/server/lib/rate-limit";
import { revalidatePublicContent } from "@/server/services/cache";

export const POST = handleSchedule(async (metadata) => {
  const startedAt = performance.now();
  const db = getDb();
  const now = new Date();

  const expiredOpps = await db
    .update(opportunities)
    .set({ status: "expired" })
    .where(
      and(
        eq(opportunities.status, "published"),
        eq(opportunities.deadlineType, "fixed"),
        isNotNull(opportunities.deadlineAt),
        lt(opportunities.deadlineAt, now)
      )
    )
    .returning({ id: opportunities.id });

  const publishedScheduled = await db
    .update(contents)
    .set({
      status: "published",
      publishedAt: now,
    })
    .where(
      and(
        eq(contents.status, "approved"),
        isNotNull(contents.scheduledFor),
        lte(contents.scheduledFor, now)
      )
    )
    .returning({ id: contents.id });

  const prunedRateLimits = await pruneExpiredRateLimits(now).catch(() => 0);

  if (expiredOpps.length > 0 || publishedScheduled.length > 0) {
    revalidatePublicContent();
  }

  metric("schedule.expired_sync", expiredOpps.length, {
    schedule: metadata.name,
  });
  metric("schedule.published_sync", publishedScheduled.length, {
    schedule: metadata.name,
  });
  metric("schedule.pruned_rate_limits", prunedRateLimits, {
    schedule: metadata.name,
  });
  metric("schedule.duration_ms", performance.now() - startedAt);
});
