import { eq } from "drizzle-orm";
import { metric } from "@vercel/functions";
import { getDb } from "@/server/db";
import { contents, contentTags } from "@/server/db/schema";
import {
  parseAdminMutationJsonBody,
  requireAdminApiSession,
} from "@/server/lib/admin-route-helpers";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import { logAuditEvent } from "@/server/lib/audit";
import { estimateReadingTime, slugify } from "@/server/lib/utils";
import { contentInputSchema } from "@/server/lib/validation/schemas";
import { revalidatePublicContent } from "@/server/services/cache";
import { ContentServiceError } from "@/server/types/service";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdminApiSession(request, "users:manage");
    const { id } = await context.params;
    const db = getDb();
    const rows = await db
      .select()
      .from(contents)
      .where(eq(contents.id, id))
      .limit(1);

    if (rows.length === 0) {
      throw new ContentServiceError("NOT_FOUND", "Content item not found.");
    }

    const tagRows = await db
      .select({ tagId: contentTags.tagId })
      .from(contentTags)
      .where(eq(contentTags.contentId, id));

    return apiSuccess({
      ...rows[0],
      tagIds: tagRows.map((t) => t.tagId),
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const staff = await requireAdminApiSession(request, "users:manage", {
      prefix: "admin:content:update",
      limit: 60,
      windowSeconds: 60,
    });
    const { id } = await context.params;
    const body = await parseAdminMutationJsonBody(request, 120_000);
    const parsed = contentInputSchema.partial().safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Invalid update payload.",
        parsed.error.flatten()
      );
    }

    const db = getDb();
    const existing = await db
      .select()
      .from(contents)
      .where(eq(contents.id, id))
      .limit(1);
    if (existing.length === 0) {
      throw new ContentServiceError("NOT_FOUND", "Content item not found.");
    }

    const input = parsed.data;
    const current = existing[0];
    const nextSlug = input.slug ? slugify(input.slug) : current.slug;

    if (input.status !== undefined && input.status !== current.status) {
      throw new ContentServiceError(
        "CONFLICT",
        "Content workflow status cannot be changed directly from admin content editing. Use the editorial review workflow."
      );
    }
    const nextStatus = current.status;
    const nextPublishedAt =
      input.publishedAt !== undefined
        ? current.status === "published"
          ? input.publishedAt
            ? new Date(input.publishedAt)
            : null
          : current.publishedAt
        : current.publishedAt;

    const updateContentQuery = db
      .update(contents)
      .set({
        slug: nextSlug,
        contentType: input.contentType ?? current.contentType,
        title: input.title ?? current.title,
        summary: input.summary ?? current.summary,
        bodyMarkdown: input.bodyMarkdown ?? current.bodyMarkdown,
        readingTimeMinutes: input.bodyMarkdown
          ? estimateReadingTime(input.bodyMarkdown)
          : current.readingTimeMinutes,
        coverImageUrl:
          input.coverImageUrl !== undefined
            ? input.coverImageUrl || null
            : current.coverImageUrl,
        coverImageAlt:
          input.coverImageAlt !== undefined
            ? input.coverImageAlt || null
            : current.coverImageAlt,
        categoryId:
          input.categoryId !== undefined
            ? input.categoryId || null
            : current.categoryId,
        authorId:
          input.authorId !== undefined
            ? input.authorId || null
            : current.authorId,
        region:
          input.region !== undefined ? input.region || null : current.region,
        sourceName:
          input.sourceName !== undefined
            ? input.sourceName || null
            : current.sourceName,
        sourceUrl:
          input.sourceUrl !== undefined
            ? input.sourceUrl || null
            : current.sourceUrl,
        sources: input.sources ?? current.sources,
        topics: input.topics ?? current.topics,
        placements: input.placements ?? current.placements,
        status: nextStatus,
        publishedAt: nextPublishedAt,
        scheduledFor:
          input.scheduledFor !== undefined
            ? input.scheduledFor
              ? new Date(input.scheduledFor)
              : null
            : current.scheduledFor,
        seoTitle:
          input.seoTitle !== undefined
            ? input.seoTitle || null
            : current.seoTitle,
        seoDescription:
          input.seoDescription !== undefined
            ? input.seoDescription || null
            : current.seoDescription,
      })
      .where(eq(contents.id, id));

    if (input.tagIds) {
      const clearTagsQuery = db
        .delete(contentTags)
        .where(eq(contentTags.contentId, id));
      if (input.tagIds.length > 0) {
        await db.batch([
          updateContentQuery,
          clearTagsQuery,
          db
            .insert(contentTags)
            .values(input.tagIds.map((tagId) => ({ contentId: id, tagId })))
            .onConflictDoNothing(),
        ]);
      } else {
        await db.batch([updateContentQuery, clearTagsQuery]);
      }
    } else {
      await updateContentQuery;
    }

    await logAuditEvent({
      actorUserId: staff.user.id,
      action: "content.update",
      entityType: "content",
      entityId: id,
      details: { slug: nextSlug, status: nextStatus },
    });

    metric("admin.mutation", 1, { entity: "content", action: "update" });
    revalidatePublicContent([`/articles/${nextSlug}`, `/news/${nextSlug}`, `/guides/${nextSlug}`]);

    return apiSuccess({ id, slug: nextSlug });
  } catch (err) {
    return apiError(err);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const staff = await requireAdminApiSession(request, "users:manage", {
      prefix: "admin:content:delete",
      limit: 30,
      windowSeconds: 60,
    });
    const { id } = await context.params;
    const db = getDb();
    const existing = await db
      .select({ id: contents.id, slug: contents.slug })
      .from(contents)
      .where(eq(contents.id, id))
      .limit(1);

    if (existing.length === 0) {
      throw new ContentServiceError("NOT_FOUND", "Content item not found.");
    }

    await db.delete(contents).where(eq(contents.id, id));
    await logAuditEvent({
      actorUserId: staff.user.id,
      action: "content.delete",
      entityType: "content",
      entityId: id,
      details: { slug: existing[0].slug },
    });

    metric("admin.mutation", 1, { entity: "content", action: "delete" });
    revalidatePublicContent([`/articles/${existing[0].slug}`]);

    return apiSuccess({ deleted: true, id });
  } catch (err) {
    return apiError(err);
  }
}
