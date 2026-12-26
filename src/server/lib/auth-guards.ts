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
import {
  DONT_REMEMBER_COOKIE_NAME,
  QUILL_SESSION_COOKIE_NAME,
  createSupabaseRequestClient,
  getCookieFromHeader,
  type PendingSupabaseCookie,
} from "@/server/lib/supabase/clients";
import {
  findActiveQuillSession,
  syncSupabaseUserToQuillRecord,
  type SyncedQuillUser,
} from "@/server/lib/supabase/auth-bridge";
import { ContentServiceError } from "@/server/types/service";

export type { Permission, StaffRole, UserRole };

export interface AuthenticatedUserSession<TRole extends UserRole = UserRole> {
  user: {
    id: string;
    supabaseUserId: string;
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
   * Preserved option flag for callers requiring non-cached verification; Supabase Auth
   * `getUser()` always validates authoritatively with the auth server.
   */
  authoritative?: boolean;
}

export interface ResolvedRequestSession {
  authenticated: boolean;
  banned: boolean;
  sessionRevoked?: boolean;
  user: SyncedQuillUser | null;
  supabaseUserId: string | null;
  sessionRecord: {
    id: string;
    expiresAt: Date;
    createdAt: Date;
    updatedAt: Date;
    ipAddress: string | null;
    userAgent: string | null;
  } | null;
  pendingCookies: PendingSupabaseCookie[];
  pendingHeaders: Record<string, string>;
  sessionOnly: boolean;
}

export async function inspectAuthenticatedRequestSession(
  request: Request
): Promise<ResolvedRequestSession> {
  const cookieHeader = request.headers.get("cookie");
  const sessionOnly =
    getCookieFromHeader(cookieHeader, DONT_REMEMBER_COOKIE_NAME) === "true";

  const { supabase, getPendingCookies, getPendingHeaders } =
    createSupabaseRequestClient(request);

  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) {
    return {
      authenticated: false,
      banned: false,
      user: null,
      supabaseUserId: null,
      sessionRecord: null,
      pendingCookies: getPendingCookies(),
      pendingHeaders: getPendingHeaders(),
      sessionOnly,
    };
  }

  const quillUser = await syncSupabaseUserToQuillRecord(data.user);
  if (isUserBanned(quillUser)) {
    return {
      authenticated: false,
      banned: true,
      user: quillUser,
      supabaseUserId: data.user.id,
      sessionRecord: null,
      pendingCookies: getPendingCookies(),
      pendingHeaders: getPendingHeaders(),
      sessionOnly,
    };
  }

  const sid = getCookieFromHeader(cookieHeader, QUILL_SESSION_COOKIE_NAME);
  let sessionRecord: ResolvedRequestSession["sessionRecord"] = null;
  if (sid) {
    const active = await findActiveQuillSession(quillUser.id, sid);
    if (!active) {
      // Session was explicitly revoked or expired in Quill's session store
      return {
        authenticated: false,
        banned: false,
        sessionRevoked: true,
        user: null,
        supabaseUserId: data.user.id,
        sessionRecord: null,
        pendingCookies: getPendingCookies(),
        pendingHeaders: getPendingHeaders(),
        sessionOnly,
      };
    }
    sessionRecord = {
      id: active.id,
      expiresAt: active.expiresAt,
      createdAt: active.createdAt,
      updatedAt: active.updatedAt,
      ipAddress: active.ipAddress ?? null,
      userAgent: active.userAgent ?? null,
    };
  } else {
    const now = new Date();
    sessionRecord = {
      id: `supa_${data.user.id.slice(0, 12)}`,
      expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
      createdAt: quillUser.createdAt,
      updatedAt: quillUser.updatedAt,
      ipAddress: null,
      userAgent: null,
    };
  }

  return {
    authenticated: true,
    banned: false,
    user: quillUser,
    supabaseUserId: data.user.id,
    sessionRecord,
    pendingCookies: getPendingCookies(),
    pendingHeaders: getPendingHeaders(),
    sessionOnly,
  };
}

export async function requireAuthenticatedSession(
  request: Request,
  options: SessionGuardOptions = {}
): Promise<AuthenticatedUserSession<UserRole>> {
  const resolved = await inspectAuthenticatedRequestSession(request);

  if (resolved.banned) {
    throw new ContentServiceError("FORBIDDEN", "Account access is suspended.");
  }

  if (!resolved.authenticated || !resolved.user || !resolved.sessionRecord) {
    throw new ContentServiceError("UNAUTHORIZED", "Authentication required.");
  }

  if (!isValidUserRole(resolved.user.role)) {
    throw new ContentServiceError("FORBIDDEN", "Invalid account role.");
  }

  if (options.requireVerifiedEmail && !resolved.user.emailVerified) {
    throw new ContentServiceError(
      "FORBIDDEN",
      "Email verification is required to perform this action."
    );
  }

  return {
    user: {
      id: resolved.user.id,
      supabaseUserId: resolved.supabaseUserId ?? resolved.user.id,
      name: resolved.user.name,
      email: resolved.user.email,
      emailVerified: resolved.user.emailVerified,
      role: resolved.user.role,
      permissions: getPermissionsForRole(resolved.user.role),
      image: resolved.user.image ?? null,
    },
    sessionId: resolved.sessionRecord.id,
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
    requireVerifiedEmail: true,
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
