import { desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import {
  analyticsEvents,
  auditLogs,
  contactMessages,
  contents,
  newsletterSubscribers,
  opportunities,
} from "@/server/db/schema";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import { requireStaffApiSession } from "@/server/lib/auth-guards";
import { getClosingSoonCutoff } from "@/server/lib/query-helpers";

export async function GET(request: Request) {
  try {
    await requireStaffApiSession(request);
    const db = getDb();
    const now = new Date();
    const closingSoonCutoff = getClosingSoonCutoff(now);

    const [
      contentStatsRows,
      opportunityStatsRows,
      subscriberStatsRows,
      unreadMessagesRows,
      outboundCountRows,
      topClicks,
      topSearches,
      recentAudit,
    ] = await Promise.all([
      db
        .select({
          total: sql<number>`count(*)::int`,
          published: sql<number>`count(*) FILTER (WHERE ${contents.status} = 'published')::int`,
          draftOrReview: sql<number>`count(*) FILTER (WHERE ${contents.status} IN ('draft', 'review'))::int`,
          scheduled: sql<number>`count(*) FILTER (WHERE ${contents.scheduledFor} IS NOT NULL AND ${contents.status} <> 'published')::int`,
        })
        .from(contents),
      db
        .select({
          total: sql<number>`count(*)::int`,
          open: sql<number>`count(*) FILTER (WHERE ${opportunities.status} = 'published' AND (${opportunities.deadlineType} <> 'fixed' OR ${opportunities.deadlineAt} IS NULL OR ${opportunities.deadlineAt} >= ${now}))::int`,
          closingSoon: sql<number>`count(*) FILTER (WHERE ${opportunities.status} = 'published' AND ${opportunities.deadlineType} = 'fixed' AND ${opportunities.deadlineAt} >= ${now} AND ${opportunities.deadlineAt} <= ${closingSoonCutoff})::int`,
        })
        .from(opportunities),
      db
        .select({
          total: sql<number>`count(*)::int`,
          active: sql<number>`count(*) FILTER (WHERE ${newsletterSubscribers.status} = 'active')::int`,
        })
        .from(newsletterSubscribers),
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(contactMessages)
        .where(eq(contactMessages.status, "new")),
      db
        .select({ total: sql<number>`count(*)::int` })
        .from(analyticsEvents)
        .where(eq(analyticsEvents.eventType, "outbound_click")),
      db
        .select({
          entitySlug: analyticsEvents.entitySlug,
          clicks: sql<number>`count(*)::int`,
        })
        .from(analyticsEvents)
        .where(eq(analyticsEvents.eventType, "outbound_click"))
        .groupBy(analyticsEvents.entitySlug)
        .orderBy(desc(sql`count(*)`))
        .limit(15),
      db
        .select({
          searchQuery: analyticsEvents.searchQuery,
          searches: sql<number>`count(*)::int`,
        })
        .from(analyticsEvents)
        .where(eq(analyticsEvents.eventType, "search"))
        .groupBy(analyticsEvents.searchQuery)
        .orderBy(desc(sql`count(*)`))
        .limit(15),
      db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(20),
    ]);

    const contentStats = contentStatsRows[0];
    const oppStats = opportunityStatsRows[0];
    const subStats = subscriberStatsRows[0];

    return apiSuccess({
      overview: {
        totalContentCount: contentStats?.total ?? 0,
        publishedContentCount: contentStats?.published ?? 0,
        draftOrReviewContentCount: contentStats?.draftOrReview ?? 0,
        scheduledContentCount: contentStats?.scheduled ?? 0,
        totalOpportunitiesCount: oppStats?.total ?? 0,
        openOpportunitiesCount: oppStats?.open ?? 0,
        closingSoonCount: oppStats?.closingSoon ?? 0,
        activeSubscribersCount: subStats?.active ?? 0,
        totalSubscribersCount: subStats?.total ?? 0,
        unreadMessagesCount: unreadMessagesRows[0]?.total ?? 0,
        outboundClickCount: outboundCountRows[0]?.total ?? 0,
      },
      topClicks,
      topSearches,
      recentAudit,
    });
  } catch (err) {
    return apiError(err);
  }
}
