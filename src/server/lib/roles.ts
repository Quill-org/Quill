export const USER_ROLES = ["reader", "writer", "editor", "admin"] as const;

export type UserRole = (typeof USER_ROLES)[number];

export const STAFF_ROLES = ["editor", "admin"] as const;

export type StaffRole = (typeof STAFF_ROLES)[number];

export const PERMISSIONS = [
  "account:read_own",
  "account:update_own",
  "session:manage_own",
  "content:submit_own",
  "content:edit_own_draft",
  "content:review",
  "content:manage_all",
  "content:publish",
  "opportunity:manage",
  "taxonomy:manage",
  "media:manage",
  "messages:manage",
  "newsletter:manage",
  "analytics:read",
  "settings:manage",
  "users:manage",
  "roles:assign",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

export const ROLE_PERMISSIONS: Record<UserRole, readonly Permission[]> = {
  reader: ["account:read_own", "account:update_own", "session:manage_own"],
  writer: [
    "account:read_own",
    "account:update_own",
    "session:manage_own",
    "content:submit_own",
    "content:edit_own_draft",
  ],
  editor: [
    "account:read_own",
    "account:update_own",
    "session:manage_own",
    "content:submit_own",
    "content:edit_own_draft",
    "content:review",
    "content:manage_all",
    "content:publish",
    "opportunity:manage",
    "taxonomy:manage",
    "media:manage",
    "messages:manage",
    "newsletter:manage",
    "analytics:read",
  ],
  admin: [...PERMISSIONS],
};

const USER_ROLE_SET = new Set<string>(USER_ROLES);
const STAFF_ROLE_SET = new Set<string>(STAFF_ROLES);
const ROLE_PERMISSION_SETS: Record<UserRole, Set<Permission>> = {
  reader: new Set(ROLE_PERMISSIONS.reader),
  writer: new Set(ROLE_PERMISSIONS.writer),
  editor: new Set(ROLE_PERMISSIONS.editor),
  admin: new Set(ROLE_PERMISSIONS.admin),
};

export function isValidUserRole(role: unknown): role is UserRole {
  return typeof role === "string" && USER_ROLE_SET.has(role);
}

export function isStaffRole(role: unknown): role is StaffRole {
  return typeof role === "string" && STAFF_ROLE_SET.has(role);
}

export function normalizeNewUserRole(role: unknown): UserRole {
  return isValidUserRole(role) ? role : "reader";
}

export function getPermissionsForRole(role: UserRole): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}

export function hasPermission(role: unknown, permission: Permission): boolean {
  if (!isValidUserRole(role)) return false;
  return ROLE_PERMISSION_SETS[role].has(permission);
}

export function isUserBanned(user: {
  banned?: boolean | null;
  banExpires?: Date | string | null;
}): boolean {
  if (user.banned !== true) return false;
  if (!user.banExpires) return true;
  const expiresAt =
    user.banExpires instanceof Date
      ? user.banExpires
      : new Date(user.banExpires);
  if (Number.isNaN(expiresAt.getTime())) return true;
  return expiresAt.getTime() > Date.now();
}

export type RoleAuthorizationResult<TRole extends UserRole = UserRole> =
  | { ok: true; role: TRole }
  | { ok: false; message: string };

/**
 * Strictly validates that a session user's role is one of `allowedRoles`.
 * Missing, empty, non-string, or unrecognized roles fail closed.
 */
export function authorizeRole<TRole extends UserRole>(
  rawRole: unknown,
  allowedRoles: readonly TRole[],
  deniedMessage = "Insufficient permissions for this resource."
): RoleAuthorizationResult<TRole> {
  if (!isValidUserRole(rawRole)) {
    return { ok: false, message: deniedMessage };
  }

  if (!allowedRoles.includes(rawRole as TRole)) {
    return { ok: false, message: deniedMessage };
  }

  return { ok: true, role: rawRole as TRole };
}

export type StaffAuthorizationResult = RoleAuthorizationResult<StaffRole>;

/**
 * Strictly validates a session user's role for staff endpoints without falling
 * back to any privileged default. Readers, writers, and malformed roles fail closed.
 */
export function authorizeStaffRole(
  rawRole: unknown,
  requiredRole?: StaffRole
): StaffAuthorizationResult {
  if (!isStaffRole(rawRole)) {
    return { ok: false, message: "Editorial access required." };
  }

  if (requiredRole === "admin" && rawRole !== "admin") {
    return {
      ok: false,
      message: "Administrator privileges required for this action.",
    };
  }

  return { ok: true, role: rawRole };
}

export function authorizePermission(
  rawRole: unknown,
  permission: Permission
): RoleAuthorizationResult<UserRole> {
  if (!isValidUserRole(rawRole)) {
    return { ok: false, message: "Valid account role required." };
  }

  if (!hasPermission(rawRole, permission)) {
    return {
      ok: false,
      message: `Missing required permission: ${permission}.`,
    };
  }

  return { ok: true, role: rawRole };
}
