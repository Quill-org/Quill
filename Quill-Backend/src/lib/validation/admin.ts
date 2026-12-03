import { z } from "zod";
import { USER_ROLES, type UserRole } from "../roles.ts";
import { findForbiddenFields, WRITER_CONTENT_TYPES } from "./writer.ts";

export const ADMIN_USER_ROLE_FILTERS = ["all", ...USER_ROLES] as const;
export type AdminUserRoleFilter = (typeof ADMIN_USER_ROLE_FILTERS)[number];

export const ADMIN_USER_STATUS_FILTERS = ["all", "active", "suspended"] as const;
export type AdminUserStatusFilter = (typeof ADMIN_USER_STATUS_FILTERS)[number];

export const ADMIN_CONTENT_STATUS_FILTERS = [
  "all",
  "draft",
  "submitted",
  "in_review",
  "revision_requested",
  "approved",
  "published",
  "archived",
  "review",
] as const;
export type AdminContentStatusFilter =
  (typeof ADMIN_CONTENT_STATUS_FILTERS)[number];

export const MAX_ADMIN_PAGE_SIZE = 50;
export const DEFAULT_ADMIN_PAGE_SIZE = 20;
export const MAX_ADMIN_PAGE = 10_000;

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

const SENSITIVE_AUDIT_KEY_PATTERN =
  /(password|secret|token|hash|credential|cookie|sessionkey|apikey)/i;

export function sanitizeAuditDetails(
  raw: Record<string, unknown> | null | undefined,
  depth = 0
): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw) || depth > 4) {
    return {};
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (SENSITIVE_AUDIT_KEY_PATTERN.test(key)) {
      continue;
    }
    if (value && typeof value === "object" && !Array.isArray(value)) {
      sanitized[key] = sanitizeAuditDetails(
        value as Record<string, unknown>,
        depth + 1
      );
    } else if (Array.isArray(value)) {
      sanitized[key] = value.slice(0, 20).map((item) =>
        item && typeof item === "object" && !Array.isArray(item)
          ? sanitizeAuditDetails(item as Record<string, unknown>, depth + 1)
          : item
      );
    } else {
      sanitized[key] = value;
    }
  }
  return sanitized;
}

export function findForbiddenAdminFields(payload: unknown): string[] {
  return findForbiddenFields(payload, FORBIDDEN_ADMIN_MUTATION_FIELDS);
}

export const adminRoleUpdateSchema = z
  .object({
    role: z.enum(USER_ROLES, {
      message: "Role must be reader, writer, editor, or admin.",
    }),
    reason: z
      .string()
      .trim()
      .max(400, "Reason must not exceed 400 characters.")
      .optional()
      .nullable(),
  })
  .strict();

export const adminAccountStatusSchema = z
  .object({
    action: z.enum(["suspend", "reactivate"], {
      message: "Action must be suspend or reactivate.",
    }),
    reason: z
      .string()
      .trim()
      .max(400, "Suspension reason must not exceed 400 characters.")
      .optional()
      .nullable(),
    expiresInDays: z
      .number()
      .int()
      .min(1, "Suspension duration must be at least 1 day.")
      .max(3650, "Suspension duration must not exceed 3650 days.")
      .optional()
      .nullable(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.action === "suspend") {
      const reason = data.reason?.trim() ?? "";
      if (reason.length < 5) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["reason"],
          message:
            "Provide a clear suspension reason (minimum 5 characters).",
        });
      }
    }
  });

function nonEmptyParam(
  searchParams: URLSearchParams,
  key: string
): string | undefined {
  const raw = searchParams.get(key);
  if (raw === null) return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function positiveIntSchema(fieldName: string, max: number) {
  return z
    .string()
    .regex(/^\d+$/, `${fieldName} must be a positive whole number.`)
    .transform((value) => Number(value))
    .refine(
      (value) => Number.isSafeInteger(value) && value >= 1 && value <= max,
      `${fieldName} must be between 1 and ${max}.`
    );
}

const adminUsersQuerySchema = z.object({
  role: z.enum(ADMIN_USER_ROLE_FILTERS).default("all"),
  status: z.enum(ADMIN_USER_STATUS_FILTERS).default("all"),
  q: z.string().trim().max(160, "Search query is too long.").optional(),
  page: positiveIntSchema("page", MAX_ADMIN_PAGE).default(1),
  pageSize: positiveIntSchema("pageSize", MAX_ADMIN_PAGE_SIZE).default(
    DEFAULT_ADMIN_PAGE_SIZE
  ),
});

export interface ParsedAdminUsersQuery {
  role: AdminUserRoleFilter;
  status: AdminUserStatusFilter;
  q?: string;
  page: number;
  pageSize: number;
}

export function parseAdminUsersQuery(
  searchParams: URLSearchParams
):
  | { success: true; data: ParsedAdminUsersQuery }
  | { success: false; message: string; details: unknown } {
  const parsed = adminUsersQuerySchema.safeParse({
    role: nonEmptyParam(searchParams, "role"),
    status: nonEmptyParam(searchParams, "status"),
    q: nonEmptyParam(searchParams, "q"),
    page: nonEmptyParam(searchParams, "page"),
    pageSize: nonEmptyParam(searchParams, "pageSize"),
  });
  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ||
        "Invalid admin user query parameters.",
      details: parsed.error.flatten(),
    };
  }
  return { success: true, data: parsed.data };
}

const isoDateFilterSchema = z
  .string()
  .trim()
  .refine((value) => !Number.isNaN(Date.parse(value)), {
    message: "Date filter must be a valid ISO-8601 date or timestamp.",
  });

const adminAuditLogQuerySchema = z
  .object({
    action: z.string().trim().max(120, "Action filter is too long.").optional(),
    actorUserId: z
      .string()
      .trim()
      .max(120, "Actor user filter is too long.")
      .optional(),
    entityType: z
      .string()
      .trim()
      .max(80, "Entity type filter is too long.")
      .optional(),
    q: z.string().trim().max(160, "Search query is too long.").optional(),
    from: isoDateFilterSchema.optional(),
    to: isoDateFilterSchema.optional(),
    page: positiveIntSchema("page", MAX_ADMIN_PAGE).default(1),
    pageSize: positiveIntSchema("pageSize", MAX_ADMIN_PAGE_SIZE).default(
      DEFAULT_ADMIN_PAGE_SIZE
    ),
  })
  .superRefine((data, ctx) => {
    if (data.from && data.to) {
      const fromMs = Date.parse(data.from);
      const toMs = Date.parse(data.to);
      if (fromMs > toMs) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["from"],
          message: "'from' date must not be later than 'to' date.",
        });
      }
    }
  });

export interface ParsedAdminAuditLogQuery {
  action?: string;
  actorUserId?: string;
  entityType?: string;
  q?: string;
  from?: Date;
  to?: Date;
  page: number;
  pageSize: number;
}

export function parseAdminAuditLogQuery(
  searchParams: URLSearchParams
):
  | { success: true; data: ParsedAdminAuditLogQuery }
  | { success: false; message: string; details: unknown } {
  const parsed = adminAuditLogQuerySchema.safeParse({
    action: nonEmptyParam(searchParams, "action"),
    actorUserId: nonEmptyParam(searchParams, "actorUserId"),
    entityType: nonEmptyParam(searchParams, "entityType"),
    q: nonEmptyParam(searchParams, "q"),
    from: nonEmptyParam(searchParams, "from"),
    to: nonEmptyParam(searchParams, "to"),
    page: nonEmptyParam(searchParams, "page"),
    pageSize: nonEmptyParam(searchParams, "pageSize"),
  });
  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ||
        "Invalid audit log query parameters.",
      details: parsed.error.flatten(),
    };
  }
  return {
    success: true,
    data: {
      action: parsed.data.action,
      actorUserId: parsed.data.actorUserId,
      entityType: parsed.data.entityType,
      q: parsed.data.q,
      from: parsed.data.from ? new Date(parsed.data.from) : undefined,
      to: parsed.data.to ? new Date(parsed.data.to) : undefined,
      page: parsed.data.page,
      pageSize: parsed.data.pageSize,
    },
  };
}

const adminContentQuerySchema = z.object({
  status: z.enum(ADMIN_CONTENT_STATUS_FILTERS).default("all"),
  type: z.enum(["all", ...WRITER_CONTENT_TYPES]).default("all"),
  q: z.string().trim().max(160, "Search query is too long.").optional(),
  page: positiveIntSchema("page", MAX_ADMIN_PAGE).default(1),
  pageSize: positiveIntSchema("pageSize", MAX_ADMIN_PAGE_SIZE).default(
    DEFAULT_ADMIN_PAGE_SIZE
  ),
});

export interface ParsedAdminContentQuery {
  status: AdminContentStatusFilter;
  type: "all" | (typeof WRITER_CONTENT_TYPES)[number];
  q?: string;
  page: number;
  pageSize: number;
}

export function parseAdminContentQuery(
  searchParams: URLSearchParams
):
  | { success: true; data: ParsedAdminContentQuery }
  | { success: false; message: string; details: unknown } {
  const parsed = adminContentQuerySchema.safeParse({
    status: nonEmptyParam(searchParams, "status"),
    type: nonEmptyParam(searchParams, "type"),
    q: nonEmptyParam(searchParams, "q"),
    page: nonEmptyParam(searchParams, "page"),
    pageSize: nonEmptyParam(searchParams, "pageSize"),
  });
  if (!parsed.success) {
    return {
      success: false,
      message:
        parsed.error.issues[0]?.message ||
        "Invalid admin content query parameters.",
      details: parsed.error.flatten(),
    };
  }
  return { success: true, data: parsed.data };
}

export type ValidatedAdminRole = UserRole;
