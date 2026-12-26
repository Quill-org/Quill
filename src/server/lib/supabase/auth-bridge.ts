import crypto from "node:crypto";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { and, eq, gt } from "drizzle-orm";
import { getDb } from "@/server/db";
import { account, session, user } from "@/server/db/schema";
import { isValidUserRole, normalizeNewUserRole, type UserRole } from "@/server/lib/roles";
import {
  DONT_REMEMBER_COOKIE_NAME,
  QUILL_SESSION_COOKIE_NAME,
  getSupabaseAdminClient,
  isSupabaseAuthConfigured,
  type PendingSupabaseCookie,
} from "@/server/lib/supabase/clients";
import { SESSION_EXPIRES_IN_SECONDS } from "@/server/lib/auth-oauth";

export const SHORT_SESSION_SECONDS = 60 * 60 * 24; // 1 day when rememberMe=false

export interface SyncedQuillUser {
  id: string;
  name: string;
  email: string;
  emailVerified: boolean;
  image: string | null;
  role: UserRole;
  banned: boolean;
  banReason: string | null;
  banExpires: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

function deriveDisplayName(supaUser: SupabaseUser, fallbackEmail: string): string {
  const meta = supaUser.user_metadata as Record<string, unknown> | undefined;
  const candidate =
    (typeof meta?.name === "string" && meta.name.trim()) ||
    (typeof meta?.full_name === "string" && meta.full_name.trim()) ||
    fallbackEmail.split("@")[0] ||
    "Quill Reader";
  return candidate.slice(0, 100);
}

function deriveAvatarUrl(supaUser: SupabaseUser): string | null {
  const meta = supaUser.user_metadata as Record<string, unknown> | undefined;
  const url =
    (typeof meta?.avatar_url === "string" && meta.avatar_url.trim()) ||
    (typeof meta?.picture === "string" && meta.picture.trim()) ||
    "";
  return url || null;
}

/**
 * Synchronizes an authenticated Supabase Auth user into Quill's local PostgreSQL `user` and
 * `account` tables without allowing client metadata to escalate roles or override custom avatars.
 */
export async function syncSupabaseUserToQuillRecord(
  supaUser: SupabaseUser,
  options: {
    forceEmailVerified?: boolean;
    trustedDefaultRole?: UserRole;
  } = {}
): Promise<SyncedQuillUser> {
  const email = (supaUser.email ?? "").trim().toLowerCase();
  if (!email) {
    throw new Error("Supabase user record does not contain an email address.");
  }

  const db = getDb();
  const displayName = deriveDisplayName(supaUser, email);
  const avatarFromProvider = deriveAvatarUrl(supaUser);
  const supaVerified = Boolean(
    supaUser.email_confirmed_at ||
      (supaUser as { confirmed_at?: string | null }).confirmed_at ||
      options.forceEmailVerified
  );
  const appMetaRoleRaw = (supaUser.app_metadata as Record<string, unknown> | undefined)?.role;
  const trustedAppMetaRole = isValidUserRole(appMetaRoleRaw) ? appMetaRoleRaw : null;

  let existingRows = await db
    .select()
    .from(user)
    .where(eq(user.id, supaUser.id))
    .limit(1);

  if (existingRows.length === 0) {
    existingRows = await db
      .select()
      .from(user)
      .where(eq(user.email, email))
      .limit(1);
  }

  let record: typeof user.$inferSelect;
  if (existingRows.length > 0) {
    const existing = existingRows[0];
    const nextEmailVerified = existing.emailVerified || supaVerified;
    const nextImage = existing.image ?? avatarFromProvider;
    const nextRole =
      options.trustedDefaultRole ??
      (isValidUserRole(existing.role)
        ? existing.role
        : (trustedAppMetaRole ?? "reader"));

    const needsUpdate =
      existing.email !== email ||
      existing.emailVerified !== nextEmailVerified ||
      existing.image !== nextImage ||
      existing.role !== nextRole;

    if (needsUpdate) {
      const [updated] = await db
        .update(user)
        .set({
          email,
          emailVerified: nextEmailVerified,
          image: nextImage,
          role: nextRole,
          updatedAt: new Date(),
        })
        .where(eq(user.id, existing.id))
        .returning();
      record = updated ?? existing;
    } else {
      record = existing;
    }
  } else {
    const initialRole = normalizeNewUserRole(
      options.trustedDefaultRole ?? trustedAppMetaRole
    );
    const [inserted] = await db
      .insert(user)
      .values({
        id: supaUser.id,
        name: displayName,
        email,
        emailVerified: supaVerified,
        image: avatarFromProvider,
        role: initialRole,
        banned: false,
        banReason: null,
        banExpires: null,
      })
      .returning();
    record = inserted;
  }

  // Keep linked provider summary rows in sync for /api/v1/account
  const providerIds = new Set<string>();
  const identities = supaUser.identities ?? [];
  for (const ident of identities) {
    if (ident.provider === "email") {
      providerIds.add("credential");
    } else if (ident.provider) {
      providerIds.add(ident.provider);
    }
  }
  const appProviders = (
    supaUser.app_metadata as { providers?: unknown } | undefined
  )?.providers;
  if (Array.isArray(appProviders)) {
    for (const p of appProviders) {
      if (p === "email") providerIds.add("credential");
      else if (typeof p === "string" && p.trim()) providerIds.add(p.trim());
    }
  }
  if (providerIds.size === 0) {
    providerIds.add("credential");
  }

  const existingAccounts = await db
    .select({ providerId: account.providerId })
    .from(account)
    .where(eq(account.userId, record.id));
  const linkedSet = new Set(existingAccounts.map((a) => a.providerId));

  for (const providerId of providerIds) {
    if (!linkedSet.has(providerId)) {
      const identityMatch = identities.find(
        (i) => (i.provider === "email" ? "credential" : i.provider) === providerId
      );
      await db
        .insert(account)
        .values({
          id: `acc_${crypto.randomUUID()}`,
          accountId: identityMatch?.id || supaUser.id,
          providerId,
          userId: record.id,
        })
        .onConflictDoNothing();
    }
  }

  // Record explicit Supabase Auth UUID mapping when local user.id differs (e.g. migrated accounts)
  if (record.id !== supaUser.id && !linkedSet.has("supabase")) {
    await db
      .insert(account)
      .values({
        id: `acc_${crypto.randomUUID()}`,
        accountId: supaUser.id,
        providerId: "supabase",
        userId: record.id,
      })
      .onConflictDoNothing();
  }

  const role: UserRole = isValidUserRole(record.role) ? record.role : "reader";
  return {
    id: record.id,
    name: record.name,
    email: record.email,
    emailVerified: Boolean(record.emailVerified),
    image: record.image ?? null,
    role,
    banned: Boolean(record.banned),
    banReason: record.banReason ?? null,
    banExpires: record.banExpires ?? null,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
  };
}

export function serializeQuillUser(record: SyncedQuillUser) {
  return {
    id: record.id,
    name: record.name,
    email: record.email,
    emailVerified: record.emailVerified,
    image: record.image,
    role: record.role,
    banned: record.banned,
    banReason: record.banReason,
    banExpires: record.banExpires ? record.banExpires.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

function getRequestMetadata(request: Request): {
  ipAddress: string | null;
  userAgent: string | null;
} {
  const forwarded = request.headers.get("x-forwarded-for");
  const ip =
    (forwarded ? forwarded.split(",")[0]?.trim() : null) ||
    request.headers.get("x-real-ip")?.trim() ||
    null;
  const userAgent = request.headers.get("user-agent")?.trim().slice(0, 500) || null;
  return { ipAddress: ip ? ip.slice(0, 64) : null, userAgent };
}

export async function createQuillSessionRecord(params: {
  userId: string;
  request: Request;
  rememberMe: boolean;
}) {
  const sessionId = `sess_${crypto.randomUUID()}`;
  const rawToken = crypto.randomBytes(32).toString("hex");
  const tokenHash = crypto.createHash("sha256").update(rawToken).digest("hex");
  const ttlSeconds = params.rememberMe
    ? SESSION_EXPIRES_IN_SECONDS
    : SHORT_SESSION_SECONDS;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);
  const { ipAddress, userAgent } = getRequestMetadata(params.request);

  const [created] = await getDb()
    .insert(session)
    .values({
      id: sessionId,
      expiresAt,
      token: tokenHash,
      ipAddress,
      userAgent,
      userId: params.userId,
    })
    .returning();

  const cookiesToSet: PendingSupabaseCookie[] = [
    {
      name: QUILL_SESSION_COOKIE_NAME,
      value: sessionId,
      options: {
        path: "/",
        httpOnly: true,
        ...(params.rememberMe ? { maxAge: ttlSeconds } : {}),
      },
    },
  ];

  if (!params.rememberMe) {
    cookiesToSet.push({
      name: DONT_REMEMBER_COOKIE_NAME,
      value: "true",
      options: {
        path: "/",
        httpOnly: true,
      },
    });
  } else {
    cookiesToSet.push({
      name: DONT_REMEMBER_COOKIE_NAME,
      value: "",
      options: {
        path: "/",
        httpOnly: true,
        maxAge: 0,
      },
    });
  }

  return {
    session: created,
    cookies: cookiesToSet,
  };
}

export async function findActiveQuillSession(
  userId: string,
  sessionId: string
): Promise<typeof session.$inferSelect | null> {
  const now = new Date();
  const rows = await getDb()
    .select()
    .from(session)
    .where(
      and(
        eq(session.id, sessionId),
        eq(session.userId, userId),
        gt(session.expiresAt, now)
      )
    )
    .limit(1);
  return rows[0] ?? null;
}

export function clearQuillSessionCookies(): PendingSupabaseCookie[] {
  return [
    {
      name: QUILL_SESSION_COOKIE_NAME,
      value: "",
      options: { path: "/", httpOnly: true, maxAge: 0 },
    },
    {
      name: DONT_REMEMBER_COOKIE_NAME,
      value: "",
      options: { path: "/", httpOnly: true, maxAge: 0 },
    },
  ];
}

export async function createStaffAccountWithSupabase(params: {
  email: string;
  password: string;
  name: string;
  role: "admin" | "editor" | "writer" | "reader";
}): Promise<SyncedQuillUser> {
  const email = params.email.trim().toLowerCase();
  const adminClient = getSupabaseAdminClient();

  let supaUser: SupabaseUser | null = null;
  const { data: createdData, error: createError } =
    await adminClient.auth.admin.createUser({
      email,
      password: params.password,
      email_confirm: true,
      user_metadata: { name: params.name.trim() },
      app_metadata: { role: params.role },
    });

  if (createError) {
    throw new Error(createError.message || "Unable to create Supabase user.");
  }

  supaUser = createdData.user;
  if (!supaUser) {
    throw new Error("Supabase did not return a created user record.");
  }

  return syncSupabaseUserToQuillRecord(supaUser, {
    forceEmailVerified: true,
    trustedDefaultRole: params.role,
  });
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function resolveSupabaseAuthUserId(
  quillUserId: string
): Promise<string> {
  if (UUID_REGEX.test(quillUserId)) {
    return quillUserId;
  }
  const rows = await getDb()
    .select({ providerId: account.providerId, accountId: account.accountId })
    .from(account)
    .where(eq(account.userId, quillUserId));
  const explicit = rows.find(
    (r) => r.providerId === "supabase" && r.accountId && UUID_REGEX.test(r.accountId)
  );
  if (explicit) {
    return explicit.accountId;
  }
  for (const row of rows) {
    if (row.accountId && UUID_REGEX.test(row.accountId)) {
      return row.accountId;
    }
  }
  return quillUserId;
}

export async function syncAdminMutationToSupabase(params: {
  targetUserId: string;
  role?: UserRole;
  revokeSessions?: boolean;
}): Promise<void> {
  if (!isSupabaseAuthConfigured()) return;
  try {
    const adminClient = getSupabaseAdminClient();
    const supabaseUserId = await resolveSupabaseAuthUserId(params.targetUserId);
    if (params.role) {
      await adminClient.auth.admin.updateUserById(supabaseUserId, {
        app_metadata: { role: params.role },
      });
    }
    if (params.revokeSessions) {
      await adminClient.auth.admin.signOut(supabaseUserId, "global");
    }
  } catch (err) {
    console.warn("Supabase admin metadata/session sync skipped:", err);
  }
}
