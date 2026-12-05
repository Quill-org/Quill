import { after } from "next/server";
import { metric } from "@vercel/functions";
import crypto from "node:crypto";
import { getDb } from "@/server/db";
import { analyticsEvents } from "@/server/db/schema";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import { serializePublicSearchResults } from "@/server/lib/public-serializers";
import { checkRateLimit, getClientIp } from "@/server/lib/rate-limit";
import { parseSearchQuery } from "@/server/lib/validation/public-api";
import { searchContent } from "@/server/services/search.service";
import { ContentServiceError } from "@/server/types/service";

export async function GET(request: Request) {
  const startedAt = performance.now();
  try {
    const ip = getClientIp(request);
    const rl = await checkRateLimit(`search:${ip}`, 45, 60);
    if (!rl.allowed) {
      metric("search.query", 1, { outcome: "rate_limited" });
      throw new ContentServiceError(
        "RATE_LIMITED",
        "Too many search requests. Please pause briefly and try again."
      );
    }

    const { searchParams } = new URL(request.url);
    const params = parseSearchQuery(searchParams);

    if (params.query.length < 2) {
      return apiSuccess({
        query: params.query,
        articles: [],
        opportunities: [],
        totalCount: 0,
        limit: params.limit,
        hasMore: false,
      });
    }

    const results = await searchContent({
      query: params.query,
      contentType: params.contentType,
      category: params.category,
      region: params.region,
      availability: params.availability,
      limit: params.limit,
    });

    const serialized = serializePublicSearchResults(results, params.limit);

    metric("search.query", 1, {
      outcome: serialized.totalCount > 0 ? "hit" : "miss",
      type: params.contentType,
    });
    metric("search.duration_ms", performance.now() - startedAt);

    after(async () => {
      try {
        await getDb().insert(analyticsEvents).values({
          id: `evt_${crypto.randomUUID()}`,
          eventType: "search",
          entityType: "site",
          searchQuery: params.query.slice(0, 160),
          metadata: {
            type: params.contentType,
            totalCount: serialized.totalCount,
          },
        });
      } catch (err) {
        console.error("[Search analytics log failed]", err);
      }
    });

    return apiSuccess(serialized);
  } catch (err) {
    return apiError(err);
  }
}
