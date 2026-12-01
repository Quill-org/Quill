import { desc, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import {
  analyticsEvents,
  auditLogs,
  contactMessages,
  contents,
  newsletterSubscribers,
} from "@/db/schema";
import { apiError, apiSuccess } from "@/lib/api-response";
import { requireStaffApiSession } from "@/lib/auth-guards";
import {
  getAllOpportunities,
  getClosingSoonOpportunities,
} from "@/services/opportunities.service";

export async function GET(request: Request) {
  try {
    await requireStaffApiSession(request);
    const db = getDb();

    const [
      contentMetaRows,
      allOppsRes,
      closingSoonRes,
      subscriberRows,
      unreadMessagesRows,
      outboundCountRows,
      topClicks,
      topSearches,
      recentAudit,
    ] = await Promise.all([
      db
        .select({
          status: contents.status,
          scheduledFor: contents.scheduledFor,
        })
        .from(contents),
      getAllOpportunities({ status: "all", sort: "latest", pageSize: 200 }),
      getClosingSoonOpportunities(6),
      db
        .select({ status: newsletterSubscribers.status })
        .from(newsletterSubscribers),
      db
        .select({ id: contactMessages.id })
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

    const publishedContentCount = contentMetaRows.filter(
      (c) => c.status === "published"
    ).length;
    const draftOrReviewContentCount = contentMetaRows.filter(
      (c) => c.status === "draft" || c.status === "review"
    ).length;
    const scheduledContentCount = contentMetaRows.filter(
      (c) => Boolean(c.scheduledFor) && c.status !== "published"
    ).length;
    const openOpportunitiesCount = allOppsRes.items.filter(
      (o) =>
        o.effectiveStatus === "open" || o.effectiveStatus === "closing_soon"
    ).length;
    const activeSubscribersCount = subscriberRows.filter(
      (s) => s.status === "active"
    ).length;

    return apiSuccess({
      overview: {
        totalContentCount: contentMetaRows.length,
        publishedContentCount,
        draftOrReviewContentCount,
        scheduledContentCount,
        totalOpportunitiesCount: allOppsRes.pagination.total,
        openOpportunitiesCount,
        closingSoonCount: closingSoonRes.items.length,
        activeSubscribersCount,
        totalSubscribersCount: subscriberRows.length,
        unreadMessagesCount: unreadMessagesRows.length,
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
