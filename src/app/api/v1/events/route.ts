import { and, eq, inArray, isNull, lte, or } from "drizzle-orm";
import { metric } from "@vercel/functions";
import crypto from "node:crypto";
import { getDb } from "@/server/db";
import { analyticsEvents, contents, opportunities } from "@/server/db/schema";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import { checkRateLimit, getClientIp } from "@/server/lib/rate-limit";
import { parseJsonBody } from "@/server/lib/request";
import { analyticsEventSchema } from "@/server/lib/validation/schemas";
import { ContentServiceError } from "@/server/types/service";

const MAX_EVENT_BODY_BYTES = 4096;

async function resolvePublicEntityTarget(params: {
  entityType: "article" | "opportunity" | "site";
  entityId?: string;
  entitySlug?: string;
}): Promise<{ entityId: string | null; entitySlug: string | null }> {
  if (params.entityType === "site") {
    return { entityId: null, entitySlug: null };
  }

  const db = getDb();

  if (params.entityType === "article") {
    const now = new Date();
    const lookupConditions = [];
    if (params.entityId) {
      lookupConditions.push(eq(contents.id, params.entityId));
    }
    if (params.entitySlug) {
      lookupConditions.push(eq(contents.slug, params.entitySlug));
    }

    const rows = await db
      .select({ id: contents.id, slug: contents.slug })
      .from(contents)
      .where(
        and(
          ...lookupConditions,
          eq(contents.status, "published"),
          or(isNull(contents.publishedAt), lte(contents.publishedAt, now))
        )
      )
      .limit(1);

    if (rows.length === 0) {
      throw new ContentServiceError(
        "NOT_FOUND",
        "Referenced article was not found."
      );
    }
    return { entityId: rows[0].id, entitySlug: rows[0].slug };
  }

  const lookupConditions = [];
  if (params.entityId) {
    lookupConditions.push(eq(opportunities.id, params.entityId));
  }
  if (params.entitySlug) {
    lookupConditions.push(eq(opportunities.slug, params.entitySlug));
  }

  const rows = await db
    .select({ id: opportunities.id, slug: opportunities.slug })
    .from(opportunities)
    .where(
      and(
        ...lookupConditions,
        inArray(opportunities.status, ["published", "closed", "expired"])
      )
    )
    .limit(1);

  if (rows.length === 0) {
    throw new ContentServiceError(
      "NOT_FOUND",
      "Referenced opportunity was not found."
    );
  }
  return { entityId: rows[0].id, entitySlug: rows[0].slug };
}

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = await checkRateLimit(`events:${ip}`, 30, 60);
    if (!rl.allowed) {
      throw new ContentServiceError("RATE_LIMITED", "Rate limit exceeded.");
    }

    const body = await parseJsonBody(request, MAX_EVENT_BODY_BYTES);
    const parsed = analyticsEventSchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Invalid analytics payload.",
        parsed.error.flatten()
      );
    }

    const entityType = parsed.data.entityType ?? "site";
    const resolvedTarget = await resolvePublicEntityTarget({
      entityType,
      entityId: parsed.data.entityId,
      entitySlug: parsed.data.entitySlug,
    });

    const db = getDb();
    await db.insert(analyticsEvents).values({
      id: `evt_${crypto.randomUUID()}`,
      eventType: parsed.data.eventType,
      entityType,
      entityId: resolvedTarget.entityId,
      entitySlug: resolvedTarget.entitySlug,
      searchQuery: parsed.data.searchQuery ?? null,
      metadata: parsed.data.metadata ?? {},
    });

    metric(`analytics.${parsed.data.eventType}`, 1, {
      entityType,
    });

    return apiSuccess({ recorded: true }, 201);
  } catch (err) {
    return apiError(err);
  }
}
