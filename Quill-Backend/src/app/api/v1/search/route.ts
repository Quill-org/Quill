import { after } from "next/server";
import { metric } from "@vercel/functions";
import crypto from "node:crypto";
import { getDb } from "@/db";
import { analyticsEvents } from "@/db/schema";
import { apiError, apiSuccess } from "@/lib/api-response";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { searchContent } from "@/services/search.service";
import { ContentServiceError } from "@/types/service";
import type { ContentType, OpportunityType } from "@/types/domain";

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
    const query = (searchParams.get("q") || "").trim();
    const type =
      (searchParams.get("type") as ContentType | OpportunityType | "all") ||
      "all";
    const category = searchParams.get("category") || undefined;
    const region = searchParams.get("region") || undefined;
    const availability =
      searchParams.get("availability") === "open" ? "open" : "all";
    const limit = Number(searchParams.get("limit")) || 12;

    const results = await searchContent({
      query,
      contentType: type,
      category,
      region,
      availability,
      limit,
    });

    metric("search.query", 1, {
      outcome: results.totalCount > 0 ? "hit" : "miss",
      type,
    });
    metric("search.duration_ms", performance.now() - startedAt);

    if (query.length >= 2) {
      after(async () => {
        try {
          await getDb().insert(analyticsEvents).values({
            id: `evt_${crypto.randomUUID()}`,
            eventType: "search",
            entityType: "site",
            searchQuery: query.slice(0, 160),
            metadata: {
              type,
              totalCount: results.totalCount,
            },
          });
        } catch (err) {
          console.error("[Search analytics log failed]", err);
        }
      });
    }

    return apiSuccess(results);
  } catch (err) {
    return apiError(err);
  }
}
