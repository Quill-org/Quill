import { eq } from "drizzle-orm";
import { metric } from "@vercel/functions";
import crypto from "node:crypto";
import { getDb } from "@/server/db";
import { contents, contentTags } from "@/server/db/schema";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import { requireAdminApiSession } from "@/server/lib/admin-route-helpers";
import { logAuditEvent } from "@/server/lib/audit";
import { parseJsonBody } from "@/server/lib/request";
import { estimateReadingTime, slugify } from "@/server/lib/utils";
import { parseAdminContentQuery } from "@/server/lib/validation/admin";
import { contentInputSchema } from "@/server/lib/validation/schemas";
import { getAllArticles } from "@/server/services/articles.service";
import { revalidatePublicContent } from "@/server/services/cache";
import { ContentServiceError } from "@/server/types/service";
import type { ContentStatus, ContentType } from "@/server/types/domain";

export async function GET(request: Request) {
  try {
    await requireAdminApiSession(request, "users:manage", {
      prefix: "admin-content-list",
      limit: 120,
      windowSeconds: 300,
    });
    const { searchParams } = new URL(request.url);
    const parsedQuery = parseAdminContentQuery(searchParams);
    if (!parsedQuery.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsedQuery.message,
        parsedQuery.details
      );
    }

    const data = await getAllArticles({
      status: parsedQuery.data.status as ContentStatus | "all",
      contentType:
        parsedQuery.data.type !== "all"
          ? (parsedQuery.data.type as ContentType)
          : undefined,
      query: parsedQuery.data.q,
      page: parsedQuery.data.page,
      pageSize: parsedQuery.data.pageSize,
    });
    return apiSuccess(data);
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const staff = await requireAdminApiSession(request, "users:manage", {
      prefix: "admin-content-create",
      limit: 30,
      windowSeconds: 300,
    });
    const body = await parseJsonBody(request, 120_000);
    const parsed = contentInputSchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Invalid content payload.",
        parsed.error.flatten()
      );
    }

    const input = parsed.data;
    if (input.status !== "draft") {
      throw new ContentServiceError(
        "CONFLICT",
        "New content must be created in 'draft' status and advance through the editorial workflow."
      );
    }
    const baseSlug = slugify(input.slug || input.title);
    if (!baseSlug) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        "Unable to derive a valid URL slug from title."
      );
    }

    const db = getDb();
    const existingSlug = await db
      .select({ id: contents.id })
      .from(contents)
      .where(eq(contents.slug, baseSlug))
      .limit(1);

    const finalSlug =
      existingSlug.length > 0
        ? `${baseSlug}-${crypto.randomBytes(2).toString("hex")}`
        : baseSlug;

    const id = `cnt_${crypto.randomUUID()}`;
    const publishedAt = null;

    const contentValues = {
      id,
      slug: finalSlug,
      contentType: input.contentType,
      title: input.title,
      summary: input.summary,
      bodyMarkdown: input.bodyMarkdown,
      coverImageUrl: input.coverImageUrl || null,
      coverImageAlt: input.coverImageAlt || null,
      categoryId: input.categoryId || null,
      authorId: input.authorId || null,
      region: input.region || null,
      sourceName: input.sourceName || null,
      sourceUrl: input.sourceUrl || null,
      sources: input.sources,
      topics: input.topics,
      placements: input.placements,
      readingTimeMinutes: estimateReadingTime(input.bodyMarkdown),
      status: input.status,
      publishedAt,
      scheduledFor: input.scheduledFor ? new Date(input.scheduledFor) : null,
      seoTitle: input.seoTitle || null,
      seoDescription: input.seoDescription || null,
      createdByUserId: staff.user.id,
    };

    if (input.tagIds.length > 0) {
      await db.transaction(async (tx) => {
        await tx.insert(contents).values(contentValues);
        await tx
          .insert(contentTags)
          .values(input.tagIds.map((tagId) => ({ contentId: id, tagId })))
          .onConflictDoNothing();
      });
    } else {
      await db.insert(contents).values(contentValues);
    }

    await logAuditEvent({
      actorUserId: staff.user.id,
      action: "content.create",
      entityType: "content",
      entityId: id,
      details: { slug: finalSlug, status: input.status, type: input.contentType },
    });

    metric("admin.mutation", 1, { entity: "content", action: "create" });
    revalidatePublicContent([`/articles/${finalSlug}`, `/news/${finalSlug}`, `/guides/${finalSlug}`]);

    return apiSuccess({ id, slug: finalSlug }, 201);
  } catch (err) {
    return apiError(err);
  }
}
