import { eq } from "drizzle-orm";
import { metric } from "@vercel/functions";
import crypto from "node:crypto";
import { getDb } from "@/db";
import { contents, contentTags } from "@/db/schema";
import { apiError, apiSuccess } from "@/lib/api-response";
import { logAuditEvent } from "@/lib/audit";
import { requireStaffApiSession } from "@/lib/auth-guards";
import { estimateReadingTime, slugify } from "@/lib/utils";
import { contentInputSchema } from "@/lib/validation/schemas";
import { getAllArticles } from "@/services/articles.service";
import { revalidatePublicContent } from "@/services/cache";
import { ContentServiceError } from "@/types/service";
import type { ContentStatus, ContentType } from "@/types/domain";

export async function GET(request: Request) {
  try {
    await requireStaffApiSession(request, "admin");
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status");
    const typeParam = searchParams.get("type");

    const data = await getAllArticles({
      status: (statusParam as ContentStatus | "all") || "all",
      contentType: (typeParam as ContentType) || undefined,
      query: searchParams.get("q") || undefined,
      page: Number(searchParams.get("page")) || 1,
      pageSize: Number(searchParams.get("pageSize")) || 50,
    });
    return apiSuccess(data);
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const staff = await requireStaffApiSession(request, "admin");
    const body = await request.json();
    const parsed = contentInputSchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Invalid content payload.",
        parsed.error.flatten()
      );
    }

    const input = parsed.data;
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
    const publishedAt =
      input.status === "published"
        ? input.publishedAt
          ? new Date(input.publishedAt)
          : new Date()
        : input.publishedAt
          ? new Date(input.publishedAt)
          : null;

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
      await db.batch([
        db.insert(contents).values(contentValues),
        db
          .insert(contentTags)
          .values(input.tagIds.map((tagId) => ({ contentId: id, tagId })))
          .onConflictDoNothing(),
      ]);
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
