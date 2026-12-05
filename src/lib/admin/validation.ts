import type {
  AdminAccountStatusInput,
  AdminContentStatusFilter,
  AdminContentTypeFilter,
  AdminContentUpdateInput,
  AdminRoleUpdateInput,
  AdminSiteSettings,
  AdminUserRoleFilter,
  AdminUserStatusFilter,
} from "../../types/admin.ts";
import type { AuthRole } from "../../types/auth.ts";

export const ADMIN_USER_ROLES: readonly AuthRole[] = [
  "reader",
  "writer",
  "editor",
  "admin",
] as const;

export const ADMIN_USER_ROLE_FILTERS: readonly AdminUserRoleFilter[] = [
  "all",
  "reader",
  "writer",
  "editor",
  "admin",
] as const;

export const ADMIN_USER_STATUS_FILTERS: readonly AdminUserStatusFilter[] = [
  "all",
  "active",
  "suspended",
] as const;

export const ADMIN_CONTENT_STATUS_FILTERS: readonly AdminContentStatusFilter[] = [
  "all",
  "draft",
  "submitted",
  "in_review",
  "revision_requested",
  "approved",
  "published",
  "archived",
] as const;

export const ADMIN_CONTENT_TYPE_FILTERS: readonly AdminContentTypeFilter[] = [
  "all",
  "article",
  "news",
  "guide",
  "discover",
] as const;

export const FORBIDDEN_ADMIN_MUTATION_FIELDS = [
  "id",
  "userId",
  "actorUserId",
  "email",
  "emailVerified",
  "password",
  "passwordHash",
  "token",
  "accessToken",
  "refreshToken",
  "idToken",
  "sessionId",
  "permissions",
  "createdAt",
  "updatedAt",
] as const;

export function isAuthorizedAdminRole(
  role: AuthRole | string | null | undefined
): boolean {
  return role === "admin";
}

export function isValidAdminRole(value: unknown): value is AuthRole {
  return (
    typeof value === "string" &&
    (ADMIN_USER_ROLES as readonly string[]).includes(value)
  );
}

export function findForbiddenAdminInputFields(payload: unknown): string[] {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return [];
  }
  const forbidden = new Set<string>(FORBIDDEN_ADMIN_MUTATION_FIELDS);
  return Object.keys(payload).filter((key) => forbidden.has(key));
}

export function validateRoleAssignmentInput(
  input: AdminRoleUpdateInput
): {
  valid: boolean;
  message?: string;
  fieldErrors: Partial<Record<"role" | "reason", string>>;
  data?: AdminRoleUpdateInput;
} {
  const forbidden = findForbiddenAdminInputFields(input);
  if (forbidden.length > 0) {
    return {
      valid: false,
      message: `Protected fields cannot be supplied: ${forbidden.join(", ")}.`,
      fieldErrors: {},
    };
  }

  const fieldErrors: Partial<Record<"role" | "reason", string>> = {};
  if (!isValidAdminRole(input.role)) {
    fieldErrors.role = "Select a valid role (reader, writer, editor, or admin).";
  }

  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (reason.length > 500) {
    fieldErrors.reason = "Role change reason must not exceed 500 characters.";
  }

  const firstError = Object.values(fieldErrors)[0];
  if (firstError) {
    return { valid: false, message: firstError, fieldErrors };
  }

  return {
    valid: true,
    fieldErrors: {},
    data: {
      role: input.role,
      ...(reason ? { reason } : {}),
    },
  };
}

export function validateAccountStatusInput(
  input: AdminAccountStatusInput
): {
  valid: boolean;
  message?: string;
  fieldErrors: Partial<Record<"action" | "reason" | "expiresInDays", string>>;
  data?: AdminAccountStatusInput;
} {
  const forbidden = findForbiddenAdminInputFields(input);
  if (forbidden.length > 0) {
    return {
      valid: false,
      message: `Protected fields cannot be supplied: ${forbidden.join(", ")}.`,
      fieldErrors: {},
    };
  }

  const fieldErrors: Partial<
    Record<"action" | "reason" | "expiresInDays", string>
  > = {};
  if (input.action !== "suspend" && input.action !== "reactivate") {
    fieldErrors.action = "Action must be 'suspend' or 'reactivate'.";
  }

  const reason = typeof input.reason === "string" ? input.reason.trim() : "";
  if (input.action === "suspend" && reason.length < 5) {
    fieldErrors.reason =
      "Provide a clear suspension reason (at least 5 characters).";
  } else if (reason.length > 500) {
    fieldErrors.reason = "Reason must not exceed 500 characters.";
  }

  let expiresInDays: number | undefined;
  if (input.expiresInDays !== undefined) {
    const parsed = Number(input.expiresInDays);
    if (!Number.isInteger(parsed) || parsed < 1 || parsed > 3650) {
      fieldErrors.expiresInDays =
        "Suspension duration must be between 1 and 3650 days.";
    } else {
      expiresInDays = parsed;
    }
  }

  const firstError = Object.values(fieldErrors)[0];
  if (firstError) {
    return { valid: false, message: firstError, fieldErrors };
  }

  return {
    valid: true,
    fieldErrors: {},
    data: {
      action: input.action,
      ...(reason ? { reason } : {}),
      ...(expiresInDays !== undefined ? { expiresInDays } : {}),
    },
  };
}

export function validateAdminContentEditInput(
  input: AdminContentUpdateInput & Record<string, unknown>
): {
  valid: boolean;
  message?: string;
  fieldErrors: Partial<
    Record<"title" | "summary" | "seoTitle" | "seoDescription" | "region", string>
  >;
  data?: AdminContentUpdateInput;
} {
  if ("status" in input && input.status !== undefined) {
    return {
      valid: false,
      message:
        "Content workflow status must be transitioned through the editorial review workflow.",
      fieldErrors: {},
    };
  }

  const forbidden = findForbiddenAdminInputFields(input);
  if (forbidden.length > 0) {
    return {
      valid: false,
      message: `Protected fields cannot be supplied: ${forbidden.join(", ")}.`,
      fieldErrors: {},
    };
  }

  const fieldErrors: Partial<
    Record<"title" | "summary" | "seoTitle" | "seoDescription" | "region", string>
  > = {};

  const data: AdminContentUpdateInput = {};
  if (input.title !== undefined) {
    const trimmed = input.title.trim();
    if (trimmed.length < 5 || trimmed.length > 180) {
      fieldErrors.title = "Title must be between 5 and 180 characters.";
    } else {
      data.title = trimmed;
    }
  }

  if (input.summary !== undefined) {
    const trimmed = input.summary.trim();
    if (trimmed.length < 15 || trimmed.length > 420) {
      fieldErrors.summary = "Summary must be between 15 and 420 characters.";
    } else {
      data.summary = trimmed;
    }
  }

  if (input.seoTitle !== undefined) {
    const trimmed = input.seoTitle.trim();
    if (trimmed.length > 180) {
      fieldErrors.seoTitle = "SEO title must not exceed 180 characters.";
    } else {
      data.seoTitle = trimmed;
    }
  }

  if (input.seoDescription !== undefined) {
    const trimmed = input.seoDescription.trim();
    if (trimmed.length > 320) {
      fieldErrors.seoDescription =
        "SEO description must not exceed 320 characters.";
    } else {
      data.seoDescription = trimmed;
    }
  }

  if (input.region !== undefined) {
    const trimmed = input.region.trim();
    if (trimmed.length > 100) {
      fieldErrors.region = "Region must not exceed 100 characters.";
    } else {
      data.region = trimmed;
    }
  }

  const firstError = Object.values(fieldErrors)[0];
  if (firstError) {
    return { valid: false, message: firstError, fieldErrors };
  }

  return { valid: true, fieldErrors: {}, data };
}

export function validateAdminSettingsInput(input: AdminSiteSettings): {
  valid: boolean;
  message?: string;
  fieldErrors: Partial<Record<keyof AdminSiteSettings, string>>;
  data?: AdminSiteSettings;
} {
  const forbidden = findForbiddenAdminInputFields(input);
  if (forbidden.length > 0) {
    return {
      valid: false,
      message: `Protected fields cannot be supplied: ${forbidden.join(", ")}.`,
      fieldErrors: {},
    };
  }

  const fieldErrors: Partial<Record<keyof AdminSiteSettings, string>> = {};
  const siteName = input.siteName.trim();
  const tagline = input.tagline.trim();
  const heroHeadline = input.heroHeadline.trim();
  const heroSubheadline = input.heroSubheadline.trim();
  const announcementText = input.announcementText.trim();
  const announcementHref = input.announcementHref.trim();
  const contactEmail = input.contactEmail.trim();

  if (siteName.length < 1 || siteName.length > 60) {
    fieldErrors.siteName = "Site name must be between 1 and 60 characters.";
  }
  if (tagline.length < 3 || tagline.length > 160) {
    fieldErrors.tagline = "Tagline must be between 3 and 160 characters.";
  }
  if (heroHeadline.length < 10 || heroHeadline.length > 240) {
    fieldErrors.heroHeadline =
      "Hero headline must be between 10 and 240 characters.";
  }
  if (heroSubheadline.length < 10 || heroSubheadline.length > 400) {
    fieldErrors.heroSubheadline =
      "Hero subheadline must be between 10 and 400 characters.";
  }
  if (announcementText.length > 240) {
    fieldErrors.announcementText =
      "Announcement text must not exceed 240 characters.";
  }
  if (announcementHref.length > 240) {
    fieldErrors.announcementHref =
      "Announcement link must not exceed 240 characters.";
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contactEmail)) {
    fieldErrors.contactEmail = "Enter a valid contact email address.";
  }

  const firstError = Object.values(fieldErrors)[0];
  if (firstError) {
    return { valid: false, message: firstError, fieldErrors };
  }

  return {
    valid: true,
    fieldErrors: {},
    data: {
      siteName,
      tagline,
      heroHeadline,
      heroSubheadline,
      announcementText,
      announcementHref,
      contactEmail,
    },
  };
}
