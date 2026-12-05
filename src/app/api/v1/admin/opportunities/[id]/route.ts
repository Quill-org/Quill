import { eq } from "drizzle-orm";
import { metric } from "@vercel/functions";
import { getDb } from "@/server/db";
import { opportunities, opportunityTags } from "@/server/db/schema";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import { logAuditEvent } from "@/server/lib/audit";
import { requireStaffApiSession } from "@/server/lib/auth-guards";
import { slugify } from "@/server/lib/utils";
import { opportunityInputSchema } from "@/server/lib/validation/schemas";
import { revalidatePublicContent } from "@/server/services/cache";
import { ContentServiceError } from "@/server/types/service";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await requireStaffApiSession(request);
    const { id } = await context.params;
    const db = getDb();
    const rows = await db
      .select()
      .from(opportunities)
      .where(eq(opportunities.id, id))
      .limit(1);

    if (rows.length === 0) {
      throw new ContentServiceError("NOT_FOUND", "Opportunity not found.");
    }

    const tagRows = await db
      .select({ tagId: opportunityTags.tagId })
      .from(opportunityTags)
      .where(eq(opportunityTags.opportunityId, id));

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
    const staff = await requireStaffApiSession(request);
    const { id } = await context.params;
    const body = await request.json();
    const parsed = opportunityInputSchema.partial().safeParse(body);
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
      .from(opportunities)
      .where(eq(opportunities.id, id))
      .limit(1);

    if (existing.length === 0) {
      throw new ContentServiceError("NOT_FOUND", "Opportunity not found.");
    }

    const current = existing[0];
    const input = parsed.data;
    const nextSlug = input.slug ? slugify(input.slug) : current.slug;
    const nextVerification = input.verificationStatus ?? current.verificationStatus;
    const nextVerifiedAt =
      nextVerification === "verified"
        ? current.verifiedAt ?? new Date()
        : current.verifiedAt;
    const nextStatus = input.status ?? current.status;
    const nextPublishedAt =
      input.publishedAt !== undefined
        ? input.publishedAt
          ? new Date(input.publishedAt)
          : null
        : nextStatus === "published" && !current.publishedAt
          ? new Date()
          : current.publishedAt;

    const updateOpportunityQuery = db
      .update(opportunities)
      .set({
        slug: nextSlug,
        opportunityType: input.opportunityType ?? current.opportunityType,
        title: input.title ?? current.title,
        providerName: input.providerName ?? current.providerName,
        summary: input.summary ?? current.summary,
        descriptionMarkdown:
          input.descriptionMarkdown ?? current.descriptionMarkdown,
        eligibilityMarkdown:
          input.eligibilityMarkdown !== undefined
            ? input.eligibilityMarkdown || null
            : current.eligibilityMarkdown,
        requirementsMarkdown:
          input.requirementsMarkdown !== undefined
            ? input.requirementsMarkdown || null
            : current.requirementsMarkdown,
        benefitsMarkdown:
          input.benefitsMarkdown !== undefined
            ? input.benefitsMarkdown || null
            : current.benefitsMarkdown,
        eligibleCountries: input.eligibleCountries ?? current.eligibleCountries,
        eligibleRegions: input.eligibleRegions ?? current.eligibleRegions,
        disciplines: input.disciplines ?? current.disciplines,
        degreeLevel:
          input.degreeLevel !== undefined
            ? input.degreeLevel || null
            : current.degreeLevel,
        fundingType:
          input.fundingType !== undefined
            ? input.fundingType || null
            : current.fundingType,
        fundingAmount:
          input.fundingAmount !== undefined
            ? input.fundingAmount || null
            : current.fundingAmount,
        workMode:
          input.workMode !== undefined
            ? input.workMode || null
            : current.workMode,
        duration:
          input.duration !== undefined
            ? input.duration || null
            : current.duration,
        location:
          input.location !== undefined
            ? input.location || null
            : current.location,
        skills: input.skills ?? current.skills,
        deadlineType: input.deadlineType ?? current.deadlineType,
        deadlineAt:
          input.deadlineAt !== undefined
            ? input.deadlineAt
              ? new Date(input.deadlineAt)
              : null
            : current.deadlineAt,
        sourceUrl: input.sourceUrl ?? current.sourceUrl,
        applicationUrl: input.applicationUrl ?? current.applicationUrl,
        verificationStatus: nextVerification,
        verifiedAt: nextVerifiedAt,
        verifiedByUserId:
          nextVerification === "verified" ? staff.user.id : current.verifiedByUserId,
        status: nextStatus,
        isFeatured: input.isFeatured ?? current.isFeatured,
        publishedAt: nextPublishedAt,
        seoTitle:
          input.seoTitle !== undefined
            ? input.seoTitle || null
            : current.seoTitle,
        seoDescription:
          input.seoDescription !== undefined
            ? input.seoDescription || null
            : current.seoDescription,
      })
      .where(eq(opportunities.id, id));

    if (input.tagIds) {
      const clearTagsQuery = db
        .delete(opportunityTags)
        .where(eq(opportunityTags.opportunityId, id));
      if (input.tagIds.length > 0) {
        await db.batch([
          updateOpportunityQuery,
          clearTagsQuery,
          db
            .insert(opportunityTags)
            .values(input.tagIds.map((tagId) => ({ opportunityId: id, tagId })))
            .onConflictDoNothing(),
        ]);
      } else {
        await db.batch([updateOpportunityQuery, clearTagsQuery]);
      }
    } else {
      await updateOpportunityQuery;
    }

    await logAuditEvent({
      actorUserId: staff.user.id,
      action: "opportunity.update",
      entityType: "opportunity",
      entityId: id,
      details: { slug: nextSlug, status: nextStatus, verificationStatus: nextVerification },
    });

    metric("admin.mutation", 1, { entity: "opportunity", action: "update" });
    const oppType = input.opportunityType ?? current.opportunityType;
    revalidatePublicContent([
      `/opportunities/${nextSlug}`,
      `/${oppType}s/${nextSlug}`,
    ]);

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
    const staff = await requireStaffApiSession(request);
    const { id } = await context.params;
    const db = getDb();
    const existing = await db
      .select({ id: opportunities.id, slug: opportunities.slug })
      .from(opportunities)
      .where(eq(opportunities.id, id))
      .limit(1);

    if (existing.length === 0) {
      throw new ContentServiceError("NOT_FOUND", "Opportunity not found.");
    }

    await db.delete(opportunities).where(eq(opportunities.id, id));
    await logAuditEvent({
      actorUserId: staff.user.id,
      action: "opportunity.delete",
      entityType: "opportunity",
      entityId: id,
      details: { slug: existing[0].slug },
    });

    metric("admin.mutation", 1, { entity: "opportunity", action: "delete" });
    revalidatePublicContent([`/opportunities/${existing[0].slug}`]);

    return apiSuccess({ deleted: true, id });
  } catch (err) {
    return apiError(err);
  }
}
