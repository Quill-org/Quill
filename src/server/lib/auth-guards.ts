import { getAuth } from "@/server/lib/auth";
import {
  authorizePermission,
  authorizeRole,
  authorizeStaffRole,
  getPermissionsForRole,
  isUserBanned,
  isValidUserRole,
  type Permission,
  type StaffRole,
  type UserRole,
} from "@/server/lib/roles";
import { ContentServiceError } from "@/server/types/service";

export type { Permission, StaffRole, UserRole };

export interface AuthenticatedUserSession<TRole extends UserRole = UserRole> {
  user: {
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
    role: TRole;
    permissions: readonly Permission[];
    image?: string | null;
  };
  sessionId: string;
}

export type StaffSession = AuthenticatedUserSession<StaffRole>;

export interface SessionGuardOptions {
  /**
   * When true, rejects users whose email address has not been verified yet.
   * Defaults to false for read-only session inspection, and should be enabled
   * for sensitive or mutating account actions.
   */
  requireVerifiedEmail?: boolean;
  /**
   * Bypasses Better Auth's short-lived cookie cache by default so bans, role
   * updates, and session revocations take effect immediately.
   */
  authoritative?: boolean;
}

export async function requireAuthenticatedSession(
  request: Request,
  options: SessionGuardOptions = {}
): Promise<AuthenticatedUserSession<UserRole>> {
  const authoritative = options.authoritative ?? true;
  const session = await getAuth().api.getSession({
    headers: request.headers,
    ...(authoritative ? { query: { disableCookieCache: true } } : {}),
  });

  if (!session?.user || !session.session) {
    throw new ContentServiceError("UNAUTHORIZED", "Authentication required.");
  }

  const sessionUser = session.user as typeof session.user & {
    banned?: boolean | null;
    banExpires?: Date | string | null;
    emailVerified?: boolean;
    role?: unknown;
  };

  if (isUserBanned(sessionUser)) {
    throw new ContentServiceError("FORBIDDEN", "Account access is suspended.");
  }

  if (!isValidUserRole(sessionUser.role)) {
    throw new ContentServiceError("FORBIDDEN", "Invalid account role.");
  }

  const emailVerified = Boolean(sessionUser.emailVerified);
  if (options.requireVerifiedEmail && !emailVerified) {
    throw new ContentServiceError(
      "FORBIDDEN",
      "Email verification is required to perform this action."
    );
  }

  return {
    user: {
      id: session.user.id,
      name: session.user.name,
      email: session.user.email,
      emailVerified,
      role: sessionUser.role,
      permissions: getPermissionsForRole(sessionUser.role),
      image: session.user.image ?? null,
    },
    sessionId: session.session.id,
  };
}

export async function requireRoleSession<TRole extends UserRole>(
  request: Request,
  allowedRoles: readonly TRole[],
  options: SessionGuardOptions = {}
): Promise<AuthenticatedUserSession<TRole>> {
  const session = await requireAuthenticatedSession(request, options);
  const authz = authorizeRole(session.user.role, allowedRoles);
  if (!authz.ok) {
    throw new ContentServiceError("FORBIDDEN", authz.message);
  }
  return {
    ...session,
    user: {
      ...session.user,
      role: authz.role,
    },
  };
}

export async function requirePermissionSession(
  request: Request,
  permission: Permission,
  options: SessionGuardOptions = {}
): Promise<AuthenticatedUserSession<UserRole>> {
  const session = await requireAuthenticatedSession(request, options);
  const authz = authorizePermission(session.user.role, permission);
  if (!authz.ok) {
    throw new ContentServiceError("FORBIDDEN", authz.message);
  }
  return session;
}

export async function requireStaffApiSession(
  request: Request,
  requiredRole?: StaffRole
): Promise<StaffSession> {
  const session = await requireAuthenticatedSession(request, {
    authoritative: true,
  });

  const authz = authorizeStaffRole(session.user.role, requiredRole);
  if (!authz.ok) {
    throw new ContentServiceError("FORBIDDEN", authz.message);
  }

  return {
    ...session,
    user: {
      ...session.user,
      role: authz.role,
    },
  };
}
