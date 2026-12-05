import { desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db";
import { siteSettings, user } from "@/server/db/schema";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import {
  parseAdminMutationJsonBody,
  requireAdminApiSession,
} from "@/server/lib/admin-route-helpers";
import { logAuditEvent } from "@/server/lib/audit";
import { getAuth } from "@/server/lib/auth";
import { revalidatePublicContent } from "@/server/services/cache";
import { getSiteSettings } from "@/server/services/taxonomy.service";
import { ContentServiceError } from "@/server/types/service";

const settingsUpdateSchema = z.object({
  siteName: z.string().trim().min(1).max(60),
  tagline: z.string().trim().min(3).max(160),
  heroHeadline: z.string().trim().min(10).max(240),
  heroSubheadline: z.string().trim().min(10).max(400),
  announcementText: z.string().trim().max(240),
  announcementHref: z.string().trim().max(240),
  contactEmail: z.string().trim().email(),
});

const createStaffSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  password: z.string().min(8, "Password must be at least 8 characters"),
  role: z.enum(["admin", "editor"]).default("editor"),
});

export async function GET(request: Request) {
  try {
    const staff = await requireAdminApiSession(request, "settings:manage", {
      prefix: "admin-settings-read",
      limit: 120,
      windowSeconds: 300,
    });
    const settings = await getSiteSettings();
    const staffUsers = await getDb()
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        createdAt: user.createdAt,
      })
      .from(user)
      .where(inArray(user.role, ["admin", "editor"]))
      .orderBy(desc(user.createdAt));

    return apiSuccess({ settings, staffUsers, currentRole: staff.user.role });
  } catch (err) {
    return apiError(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const staff = await requireAdminApiSession(request, "settings:manage", {
      prefix: "admin-settings-update",
      limit: 30,
      windowSeconds: 300,
    });
    const body = await parseAdminMutationJsonBody(request, 8192);
    const parsed = settingsUpdateSchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Invalid settings values."
      );
    }

    await getDb()
      .insert(siteSettings)
      .values({
        key: "general",
        value: parsed.data,
      })
      .onConflictDoUpdate({
        target: siteSettings.key,
        set: { value: parsed.data },
      });

    await logAuditEvent({
      actorUserId: staff.user.id,
      action: "settings.update",
      entityType: "site_settings",
      entityId: "general",
    });

    revalidatePublicContent();
    return apiSuccess(parsed.data);
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(request: Request) {
  try {
    const staff = await requireAdminApiSession(request, "users:manage", {
      prefix: "admin-staff-create",
      limit: 20,
      windowSeconds: 300,
    });
    const body = await parseAdminMutationJsonBody(request, 4096);
    const parsed = createStaffSchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Invalid staff account payload."
      );
    }

    const email = parsed.data.email.toLowerCase();
    const existing = await getDb()
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, email))
      .limit(1);

    if (existing.length > 0) {
      throw new ContentServiceError(
        "CONFLICT",
        "A staff account with this email already exists."
      );
    }

    const created = await getAuth().api.createUser({
      body: {
        email,
        password: parsed.data.password,
        name: parsed.data.name,
        role: parsed.data.role,
      },
    });

    await getDb()
      .update(user)
      .set({ role: parsed.data.role, emailVerified: true })
      .where(eq(user.id, created.user.id));

    await logAuditEvent({
      actorUserId: staff.user.id,
      action: "staff.create",
      entityType: "user",
      entityId: created.user.id,
      details: { email, role: parsed.data.role },
    });

    return apiSuccess(
      {
        id: created.user.id,
        email: created.user.email,
        name: created.user.name,
        role: parsed.data.role,
      },
      201
    );
  } catch (err) {
    return apiError(err);
  }
}
