import { metric } from "@vercel/functions";
import crypto from "node:crypto";
import { getDb } from "@/db";
import { analyticsEvents } from "@/db/schema";
import { apiError, apiSuccess } from "@/lib/api-response";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { analyticsEventSchema } from "@/lib/validation/schemas";
import { ContentServiceError } from "@/types/service";

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = await checkRateLimit(`events:${ip}`, 60, 60);
    if (!rl.allowed) {
      throw new ContentServiceError("RATE_LIMITED", "Rate limit exceeded.");
    }

    const body = await request.json();
    const parsed = analyticsEventSchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        "Invalid analytics payload."
      );
    }

    const db = getDb();
    await db.insert(analyticsEvents).values({
      id: `evt_${crypto.randomUUID()}`,
      eventType: parsed.data.eventType,
      entityType: parsed.data.entityType ?? "site",
      entityId: parsed.data.entityId ?? null,
      entitySlug: parsed.data.entitySlug ?? null,
      searchQuery: parsed.data.searchQuery ?? null,
      metadata: parsed.data.metadata ?? {},
    });

    metric(`analytics.${parsed.data.eventType}`, 1, {
      entityType: parsed.data.entityType ?? "site",
    });

    return apiSuccess({ recorded: true }, 201);
  } catch (err) {
    return apiError(err);
  }
}
