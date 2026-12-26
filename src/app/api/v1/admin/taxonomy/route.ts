import { eq } from "drizzle-orm";
import crypto from "node:crypto";
import { getDb } from "@/server/db";
import { authors, categories, tags } from "@/server/db/schema";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import { logAuditEvent } from "@/server/lib/audit";
import { requireStaffApiSession } from "@/server/lib/auth-guards";
import { parseJsonBody } from "@/server/lib/request";
import { slugify } from "@/server/lib/utils";
import {
  authorInputSchema,
  categoryInputSchema,
  tagInputSchema,
} from "@/server/lib/validation/schemas";
import { revalidatePublicContent } from "@/server/services/cache";
import {
  getAuthors,
  getCategories,
  getTags,
} from "@/server/services/taxonomy.service";
import { ContentServiceError } from "@/server/types/service";

export async function GET(request: Request) {
  try {
    await requireStaffApiSession(request);
    const [catList, tagList, authorList] = await Promise.all([
      getCategories(),
      getTags(),
      getAuthors(),
    ]);
    return apiSuccess({
      categories: catList,
      tags: tagList,
      authors: authorList,
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const staff = await requireStaffApiSession(request);
    const body = (await parseJsonBody(request, 8192)) as {
      kind?: string;
      data?: unknown;
    };
    const db = getDb();

    if (body.kind === "category") {
      const parsed = categoryInputSchema.safeParse(body.data);
      if (!parsed.success) {
        throw new ContentServiceError(
          "VALIDATION_ERROR",
          parsed.error.issues[0]?.message || "Invalid category payload."
        );
      }
      const slug = slugify(parsed.data.slug || parsed.data.name);
      const id = `cat_${crypto.randomBytes(4).toString("hex")}`;
      await db.insert(categories).values({
        id,
        name: parsed.data.name,
        slug,
        description: parsed.data.description || null,
        sectionScope: parsed.data.sectionScope,
      });
      await logAuditEvent({
        actorUserId: staff.user.id,
        action: "category.create",
        entityType: "category",
        entityId: id,
        details: { slug },
      });
      revalidatePublicContent();
      return apiSuccess({ id, slug }, 201);
    }

    if (body.kind === "tag") {
      const parsed = tagInputSchema.safeParse(body.data);
      if (!parsed.success) {
        throw new ContentServiceError(
          "VALIDATION_ERROR",
          parsed.error.issues[0]?.message || "Invalid tag payload."
        );
      }
      const slug = slugify(parsed.data.slug || parsed.data.name);
      const id = `tag_${crypto.randomBytes(4).toString("hex")}`;
      await db.insert(tags).values({
        id,
        name: parsed.data.name,
        slug,
      });
      await logAuditEvent({
        actorUserId: staff.user.id,
        action: "tag.create",
        entityType: "tag",
        entityId: id,
        details: { slug },
      });
      revalidatePublicContent();
      return apiSuccess({ id, slug }, 201);
    }

    if (body.kind === "author") {
      const parsed = authorInputSchema.safeParse(body.data);
      if (!parsed.success) {
        throw new ContentServiceError(
          "VALIDATION_ERROR",
          parsed.error.issues[0]?.message || "Invalid author payload."
        );
      }
      const slug = slugify(parsed.data.slug || parsed.data.name);
      const id = `auth_${crypto.randomBytes(4).toString("hex")}`;
      await db.insert(authors).values({
        id,
        name: parsed.data.name,
        slug,
        roleTitle: parsed.data.roleTitle || null,
        bio: parsed.data.bio || null,
        avatarUrl: parsed.data.avatarUrl || null,
      });
      await logAuditEvent({
        actorUserId: staff.user.id,
        action: "author.create",
        entityType: "author",
        entityId: id,
        details: { slug },
      });
      revalidatePublicContent();
      return apiSuccess({ id, slug }, 201);
    }

    throw new ContentServiceError("VALIDATION_ERROR", "Unknown taxonomy kind.");
  } catch (err) {
    return apiError(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const staff = await requireStaffApiSession(request);
    const { searchParams } = new URL(request.url);
    const kind = searchParams.get("kind");
    const id = searchParams.get("id")?.trim();

    if (!kind || !id) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        "kind and id query parameters are required."
      );
    }

    const db = getDb();
    if (kind === "category") {
      await db.delete(categories).where(eq(categories.id, id));
    } else if (kind === "tag") {
      await db.delete(tags).where(eq(tags.id, id));
    } else if (kind === "author") {
      await db.delete(authors).where(eq(authors.id, id));
    } else {
      throw new ContentServiceError("VALIDATION_ERROR", "Unknown taxonomy kind.");
    }

    await logAuditEvent({
      actorUserId: staff.user.id,
      action: `${kind}.delete`,
      entityType: kind,
      entityId: id,
    });
    revalidatePublicContent();
    return apiSuccess({ deleted: true, id });
  } catch (err) {
    return apiError(err);
  }
}
