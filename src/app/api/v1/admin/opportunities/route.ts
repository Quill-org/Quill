import { eq } from "drizzle-orm";
import { metric } from "@vercel/functions";
import crypto from "node:crypto";
import { getDb } from "@/server/db";
import { opportunities, opportunityTags } from "@/server/db/schema";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import { logAuditEvent } from "@/server/lib/audit";
import { requireStaffApiSession } from "@/server/lib/auth-guards";
import { parseJsonBody } from "@/server/lib/request";
import { slugify } from "@/server/lib/utils";
import { opportunityInputSchema } from "@/server/lib/validation/schemas";
import { revalidatePublicContent } from "@/server/services/cache";
import { getAllOpportunities } from "@/server/services/opportunities.service";
import { ContentServiceError } from "@/server/types/service";
import type { OpportunityStatus, OpportunityType } from "@/server/types/domain";

export async function GET(request: Request) {
  try {
    await requireStaffApiSession(request);
    const { searchParams } = new URL(request.url);
    const statusParam = searchParams.get("status");
    const typeParam = searchParams.get("type");

    const rawPage = Number(searchParams.get("page"));
    const rawPageSize = Number(searchParams.get("pageSize"));
    const page =
      Number.isFinite(rawPage) && rawPage >= 1
        ? Math.min(10_000, Math.floor(rawPage))
        : 1;
    const pageSize =
      Number.isFinite(rawPageSize) && rawPageSize >= 1
        ? Math.min(100, Math.floor(rawPageSize))
        : 50;

    const data = await getAllOpportunities({
      status: (statusParam as OpportunityStatus | "all") || "all",
      opportunityType: (typeParam as OpportunityType) || undefined,
      query: searchParams.get("q") || undefined,
      sort: "latest",
      page,
      pageSize,
    });
    return apiSuccess(data);
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const staff = await requireStaffApiSession(request);
    const body = await parseJsonBody(request, 120_000);
    const parsed = opportunityInputSchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Invalid opportunity payload.",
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
      .select({ id: opportunities.id })
      .from(opportunities)
      .where(eq(opportunities.slug, baseSlug))
      .limit(1);

    const finalSlug =
      existingSlug.length > 0
        ? `${baseSlug}-${crypto.randomBytes(2).toString("hex")}`
        : baseSlug;

    const id = `opp_${crypto.randomUUID()}`;
    const verifiedAt = input.verificationStatus === "verified" ? new Date() : null;
    const publishedAt =
      input.status === "published"
        ? input.publishedAt
          ? new Date(input.publishedAt)
          : new Date()
        : null;

    const oppValues = {
      id,
      slug: finalSlug,
      opportunityType: input.opportunityType,
      title: input.title,
      providerName: input.providerName,
      summary: input.summary,
      descriptionMarkdown: input.descriptionMarkdown,
      eligibilityMarkdown: input.eligibilityMarkdown || null,
      requirementsMarkdown: input.requirementsMarkdown || null,
      benefitsMarkdown: input.benefitsMarkdown || null,
      eligibleCountries: input.eligibleCountries,
      eligibleRegions: input.eligibleRegions,
      disciplines: input.disciplines,
      degreeLevel: input.degreeLevel || null,
      fundingType: input.fundingType || null,
      fundingAmount: input.fundingAmount || null,
      workMode: input.workMode || null,
      duration: input.duration || null,
      location: input.location || null,
      skills: input.skills,
      deadlineType: input.deadlineType,
      deadlineAt: input.deadlineAt ? new Date(input.deadlineAt) : null,
      sourceUrl: input.sourceUrl,
      applicationUrl: input.applicationUrl,
      verificationStatus: input.verificationStatus,
      verifiedAt,
      verifiedByUserId: verifiedAt ? staff.user.id : null,
      status: input.status,
      isFeatured: input.isFeatured,
      publishedAt,
      seoTitle: input.seoTitle || null,
      seoDescription: input.seoDescription || null,
      createdByUserId: staff.user.id,
    };

    if (input.tagIds.length > 0) {
      await db.transaction(async (tx) => {
        await tx.insert(opportunities).values(oppValues);
        await tx
          .insert(opportunityTags)
          .values(input.tagIds.map((tagId) => ({ opportunityId: id, tagId })))
          .onConflictDoNothing();
      });
    } else {
      await db.insert(opportunities).values(oppValues);
    }

    await logAuditEvent({
      actorUserId: staff.user.id,
      action: "opportunity.create",
      entityType: "opportunity",
      entityId: id,
      details: { slug: finalSlug, type: input.opportunityType, status: input.status },
    });

    metric("admin.mutation", 1, { entity: "opportunity", action: "create" });
    revalidatePublicContent([
      `/opportunities/${finalSlug}`,
      `/${input.opportunityType}s/${finalSlug}`,
    ]);

    return apiSuccess({ id, slug: finalSlug }, 201);
  } catch (err) {
    return apiError(err);
  }
}
