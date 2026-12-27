import crypto from "node:crypto";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { session, user, verification } from "@/server/db/schema";
import { inspectAuthenticatedRequestSession } from "@/server/lib/auth-guards";
import {
  EMAIL_VERIFICATION_EXPIRES_SECONDS,
  getGoogleOAuthConfig,
  resolveSocialRememberMe,
} from "@/server/lib/auth-oauth";
import {
  buildConsumedVerificationIdentifier,
  validatePasswordStrength,
  validateSignUpPayload,
} from "@/server/lib/auth-security";
import { getTrustedAuthOrigins } from "@/server/lib/cors";
import {
  dispatchPasswordResetEmail,
  dispatchVerificationEmail,
  isTransactionalEmailConfigured,
} from "@/server/lib/email-dispatch";
import { EmailDeliveryError } from "@/server/lib/email/service";
import { checkRateLimit, getClientIp } from "@/server/lib/rate-limit";
import { isUserBanned } from "@/server/lib/roles";
import {
  clearQuillSessionCookies,
  createQuillSessionRecord,
  serializeQuillUser,
  syncSupabaseUserToQuillRecord,
} from "@/server/lib/supabase/auth-bridge";
import {
  QUILL_RECOVERY_COOKIE_NAME,
  QUILL_SESSION_COOKIE_NAME,
  applyPendingAuthCookies,
  createSupabaseRequestClient,
  getCookieFromHeader,
  getSupabaseAdminClient,
  isSupabaseAuthConfigured,
} from "@/server/lib/supabase/clients";

function authJsonError(
  status: number,
  code: string,
  message: string
): NextResponse {
  return NextResponse.json({ code, message }, { status });
}

async function enforceAuthRateLimit(
  request: Request,
  bucket: string,
  maxRequests: number,
  windowSeconds: number
): Promise<NextResponse | null> {
  const ip = getClientIp(request);
  const res = await checkRateLimit(
    `supa:${bucket}:${ip}`.slice(0, 120),
    maxRequests,
    windowSeconds
  );
  if (!res.allowed) {
    return authJsonError(
      429,
      "TOO_MANY_REQUESTS",
      "Too many authentication attempts. Please wait briefly and try again."
    );
  }
  return null;
}

function resolveRequestOrigin(request: Request): string {
  const configured =
    process.env.QUILL_APP_URL?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) {
    try {
      return new URL(configured).origin;
    } catch {
      // fall through
    }
  }
  return new URL(request.url).origin;
}

function sanitizeRedirectTarget(
  rawTarget: unknown,
  requestOrigin: string,
  fallbackPath = "/"
): string {
  if (typeof rawTarget !== "string" || !rawTarget.trim()) {
    return `${requestOrigin}${fallbackPath}`;
  }
  const trimmed = rawTarget.trim();
  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return `${requestOrigin}${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    const trustedOrigins = new Set([
      requestOrigin,
      ...getTrustedAuthOrigins(),
    ]);
    if (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      trustedOrigins.has(parsed.origin)
    ) {
      return parsed.toString();
    }
  } catch {
    // fallback safely
  }
  return `${requestOrigin}${fallbackPath}`;
}

async function readJsonBodySafe(request: Request): Promise<Record<string, unknown>> {
  const parsed = (await request.json().catch(() => null)) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {};
  }
  return parsed as Record<string, unknown>;
}

function getAuthSubpath(request: Request): string {
  const pathname = new URL(request.url).pathname.replace(/\/+$/, "");
  return pathname.replace(/^\/api\/auth/, "") || "/";
}

async function handleGetSession(request: Request): Promise<NextResponse> {
  const resolved = await inspectAuthenticatedRequestSession(request);

  if (resolved.banned) {
    const res = authJsonError(403, "USER_BANNED", "Account access is suspended.");
    applyPendingAuthCookies(
      res,
      clearQuillSessionCookies(),
      resolved.pendingHeaders
    );
    return res;
  }

  if (!resolved.authenticated || !resolved.user || !resolved.sessionRecord) {
    if (resolved.sessionRevoked) {
      const { supabase, getPendingCookies, getPendingHeaders } =
        createSupabaseRequestClient(request);
      await supabase.auth.signOut().catch(() => {});
      const res = NextResponse.json(null, { status: 200 });
      applyPendingAuthCookies(
        res,
        [...getPendingCookies(), ...clearQuillSessionCookies()],
        getPendingHeaders()
      );
      return res;
    }
    const res = NextResponse.json(null, { status: 200 });
    applyPendingAuthCookies(
      res,
      resolved.pendingCookies,
      resolved.pendingHeaders,
      { sessionOnly: resolved.sessionOnly }
    );
    return res;
  }

  const res = NextResponse.json(
    {
      user: serializeQuillUser(resolved.user),
      session: {
        id: resolved.sessionRecord.id,
        expiresAt: resolved.sessionRecord.expiresAt.toISOString(),
        createdAt: resolved.sessionRecord.createdAt.toISOString(),
        updatedAt: resolved.sessionRecord.updatedAt.toISOString(),
        ipAddress: resolved.sessionRecord.ipAddress,
        userAgent: resolved.sessionRecord.userAgent,
      },
    },
    { status: 200 }
  );

  applyPendingAuthCookies(res, resolved.pendingCookies, resolved.pendingHeaders, {
    sessionOnly: resolved.sessionOnly,
  });
  return res;
}

async function handleSignUpEmail(request: Request): Promise<NextResponse> {
  const rlBlocked = await enforceAuthRateLimit(request, "sign-up-email", 5, 600);
  if (rlBlocked) return rlBlocked;

  const body = await readJsonBodySafe(request);
  const check = validateSignUpPayload(body);
  if (!check.valid) {
    return authJsonError(
      400,
      "BAD_REQUEST",
      check.message || "Invalid registration payload."
    );
  }

  const email = String(body.email).trim().toLowerCase();
  const password = String(body.password);
  const name = String(body.name).trim();
  const origin = resolveRequestOrigin(request);

  const existingUsers = await getDb()
    .select({ id: user.id })
    .from(user)
    .where(eq(user.email, email))
    .limit(1);
  if (existingUsers.length > 0) {
    return authJsonError(
      409,
      "USER_ALREADY_EXISTS",
      "An account with this email address already exists."
    );
  }

  const useCustomEmail = isTransactionalEmailConfigured();
  if (useCustomEmail) {
    const adminClient = getSupabaseAdminClient();
    const { data, error } = await adminClient.auth.admin.generateLink({
      type: "signup",
      email,
      password,
      options: {
        data: { name },
        redirectTo: `${origin}/verify-email`,
      },
    });

    if (error || !data.user) {
      const msg = error?.message || "Unable to create account.";
      const isDuplicate = /already.*registered|exists/i.test(msg);
      return authJsonError(
        isDuplicate ? 409 : 400,
        isDuplicate ? "USER_ALREADY_EXISTS" : "SIGNUP_FAILED",
        isDuplicate
          ? "An account with this email address already exists."
          : msg
      );
    }

    const quillUser = await syncSupabaseUserToQuillRecord(data.user);
    const token = data.properties?.hashed_token || "";
    const verifyUrl = token
      ? `${origin}/verify-email?token=${encodeURIComponent(token)}&type=signup`
      : data.properties?.action_link || `${origin}/verify-email`;

    try {
      await dispatchVerificationEmail({
        user: { id: quillUser.id, email: quillUser.email, name: quillUser.name },
        url: verifyUrl,
        token,
      });
    } catch (err) {
      if (err instanceof EmailDeliveryError) {
        return NextResponse.json(
          {
            code: "EMAIL_DELIVERY_FAILED",
            message:
              "Unable to deliver verification email right now. Please try again shortly.",
          },
          { status: err.status }
        );
      }
      throw err;
    }

    return NextResponse.json({
      user: serializeQuillUser(quillUser),
      emailDeliveryConfigured: true,
    });
  }

  // Native Supabase Auth signup + Supabase email delivery (forward PKCE cookies to browser)
  const { supabase, getPendingCookies, getPendingHeaders } =
    createSupabaseRequestClient(request);
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: { name },
      emailRedirectTo: `${origin}/api/auth/callback?next=/verify-email&type=signup`,
    },
  });

  if (error || !data.user) {
    const msg = error?.message || "Unable to register account.";
    const isDuplicate = /already.*registered|exists/i.test(msg);
    return authJsonError(
      isDuplicate ? 409 : 400,
      isDuplicate ? "USER_ALREADY_EXISTS" : "SIGNUP_FAILED",
      isDuplicate
        ? "An account with this email address already exists."
        : msg
    );
  }

  // Supabase obfuscates existing unconfirmed/duplicate users by returning empty identities
  if (Array.isArray(data.user.identities) && data.user.identities.length === 0) {
    return authJsonError(
      409,
      "USER_ALREADY_EXISTS",
      "An account with this email address already exists."
    );
  }

  const quillUser = await syncSupabaseUserToQuillRecord(data.user);
  // If Supabase auto-confirm is off, Supabase Auth dispatches the confirmation email automatically
  const supabaseMailActive = !data.user.email_confirmed_at;

  const res = NextResponse.json({
    user: serializeQuillUser(quillUser),
    emailDeliveryConfigured: supabaseMailActive,
  });
  applyPendingAuthCookies(res, getPendingCookies(), getPendingHeaders());
  return res;
}

async function handleSignInEmail(request: Request): Promise<NextResponse> {
  const rlBlocked = await enforceAuthRateLimit(request, "sign-in-email", 10, 300);
  if (rlBlocked) return rlBlocked;

  const body = await readJsonBodySafe(request);
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const rememberMe = body.rememberMe !== false;

  if (!email || !password) {
    return authJsonError(400, "BAD_REQUEST", "Email and password are required.");
  }

  const { supabase, getPendingCookies, getPendingHeaders } =
    createSupabaseRequestClient(request);
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error || !data.user) {
    const msg = error?.message ?? "";
    if (/email.*not confirmed|confirm/i.test(msg)) {
      return authJsonError(
        403,
        "EMAIL_NOT_VERIFIED",
        "Verify your email address before signing in."
      );
    }
    return authJsonError(
      401,
      "INVALID_EMAIL_OR_PASSWORD",
      "Incorrect email address or password."
    );
  }

  const quillUser = await syncSupabaseUserToQuillRecord(data.user);

  if (!quillUser.emailVerified) {
    await supabase.auth.signOut().catch(() => {});
    const res = authJsonError(
      403,
      "EMAIL_NOT_VERIFIED",
      "Verify your email address before signing in."
    );
    applyPendingAuthCookies(res, getPendingCookies(), getPendingHeaders());
    return res;
  }

  if (isUserBanned(quillUser)) {
    await supabase.auth.signOut().catch(() => {});
    const res = authJsonError(
      403,
      "USER_BANNED",
      "Your account access has been suspended."
    );
    applyPendingAuthCookies(res, clearQuillSessionCookies(), getPendingHeaders());
    return res;
  }

  const sess = await createQuillSessionRecord({
    userId: quillUser.id,
    request,
    rememberMe,
  });

  const res = NextResponse.json({
    user: serializeQuillUser(quillUser),
    session: {
      id: sess.session.id,
      expiresAt: sess.session.expiresAt.toISOString(),
      createdAt: sess.session.createdAt.toISOString(),
      updatedAt: sess.session.updatedAt.toISOString(),
      ipAddress: sess.session.ipAddress,
      userAgent: sess.session.userAgent,
    },
  });

  applyPendingAuthCookies(
    res,
    [...getPendingCookies(), ...sess.cookies],
    getPendingHeaders(),
    { sessionOnly: !rememberMe }
  );
  return res;
}

const GOOGLE_OAUTH_STATE_COOKIE = "quill_oauth_state";

async function handleSignInSocial(request: Request): Promise<NextResponse> {
  const rlBlocked = await enforceAuthRateLimit(request, "sign-in-social", 20, 300);
  if (rlBlocked) return rlBlocked;

  if (
    !isSupabaseAuthConfigured() ||
    process.env.SUPABASE_GOOGLE_OAUTH_ENABLED === "false"
  ) {
    return authJsonError(
      503,
      "GOOGLE_OAUTH_NOT_CONFIGURED",
      "Google Sign-In via Supabase Auth is not enabled."
    );
  }

  const body = await readJsonBodySafe(request);
  if (body.provider && body.provider !== "google") {
    return authJsonError(
      400,
      "UNSUPPORTED_PROVIDER",
      "Only Google OAuth is supported."
    );
  }

  const rememberMe = resolveSocialRememberMe(body);
  const origin = resolveRequestOrigin(request);
  const nextTarget = sanitizeRedirectTarget(body.callbackURL, origin, "/");
  const nextUrl = new URL(nextTarget);
  const nextPath = `${nextUrl.pathname}${nextUrl.search}` || "/";

  // Prefer direct first-party Google OAuth so Google shows the app domain
  // instead of `<project-ref>.supabase.co` on the account chooser screen.
  const googleConfig = getGoogleOAuthConfig();
  if (googleConfig) {
    const state = crypto.randomBytes(24).toString("base64url");
    const codeVerifier = crypto.randomBytes(32).toString("base64url");
    const codeChallenge = crypto
      .createHash("sha256")
      .update(codeVerifier)
      .digest("base64url");
    const nonce = crypto.randomBytes(24).toString("base64url");
    // Supabase signInWithIdToken hashes the raw nonce with SHA-256 (hex)
    // before comparing it to the ID token's `nonce` claim.
    const hashedNonce = crypto.createHash("sha256").update(nonce).digest("hex");
    const statePayload = Buffer.from(
      JSON.stringify({ state, nextPath, rememberMe, codeVerifier, nonce }),
      "utf8"
    ).toString("base64url");

    const googleAuthUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    googleAuthUrl.searchParams.set("client_id", googleConfig.clientId);
    googleAuthUrl.searchParams.set(
      "redirect_uri",
      `${origin}/api/auth/callback/google`
    );
    googleAuthUrl.searchParams.set("response_type", "code");
    googleAuthUrl.searchParams.set("scope", "openid email profile");
    googleAuthUrl.searchParams.set("prompt", "select_account");
    googleAuthUrl.searchParams.set("state", state);
    googleAuthUrl.searchParams.set("code_challenge", codeChallenge);
    googleAuthUrl.searchParams.set("code_challenge_method", "S256");
    googleAuthUrl.searchParams.set("nonce", hashedNonce);

    const res = NextResponse.json({
      url: googleAuthUrl.toString(),
      redirect: false,
    });
    applyPendingAuthCookies(res, [
      {
        name: GOOGLE_OAUTH_STATE_COOKIE,
        value: statePayload,
        options: {
          path: "/",
          httpOnly: true,
          maxAge: 600,
        },
      },
    ]);
    return res;
  }

  const callbackUrl = new URL(`${origin}/api/auth/callback`);
  callbackUrl.searchParams.set("next", nextPath);
  if (!rememberMe) {
    callbackUrl.searchParams.set("rememberMe", "false");
  }

  const { supabase, getPendingCookies, getPendingHeaders } =
    createSupabaseRequestClient(request);

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: callbackUrl.toString(),
      skipBrowserRedirect: true,
      queryParams: {
        prompt: "select_account",
      },
    },
  });

  if (error || !data?.url) {
    return authJsonError(
      500,
      "OAUTH_INIT_FAILED",
      error?.message || "Unable to initiate Google Sign-In."
    );
  }

  const res = NextResponse.json({ url: data.url, redirect: false });
  applyPendingAuthCookies(res, getPendingCookies(), getPendingHeaders());
  return res;
}

async function handleDirectGoogleCallback(request: Request): Promise<NextResponse> {
  const url = new URL(request.url);
  const origin = resolveRequestOrigin(request);
  const code = url.searchParams.get("code")?.trim() ?? "";
  const stateParam = url.searchParams.get("state")?.trim() ?? "";
  const oauthError =
    url.searchParams.get("error_description") ?? url.searchParams.get("error");

  const clearStateCookie = {
    name: GOOGLE_OAUTH_STATE_COOKIE,
    value: "",
    options: { path: "/", httpOnly: true, maxAge: 0 },
  };

  if (oauthError) {
    const res = NextResponse.redirect(`${origin}/login?error=oauth_error`);
    applyPendingAuthCookies(res, [clearStateCookie]);
    return res;
  }

  const googleConfig = getGoogleOAuthConfig();
  if (!googleConfig) {
    const res = NextResponse.redirect(`${origin}/login?error=oauth_not_configured`);
    applyPendingAuthCookies(res, [clearStateCookie]);
    return res;
  }

  const rawStateCookie = getCookieFromHeader(
    request.headers.get("cookie"),
    GOOGLE_OAUTH_STATE_COOKIE
  );
  let nextPath = "/";
  let rememberMe = true;
  let codeVerifier = "";
  let nonce = "";
  let stateValid = false;

  if (rawStateCookie && stateParam) {
    try {
      const parsed = JSON.parse(
        Buffer.from(rawStateCookie, "base64url").toString("utf8")
      ) as {
        state?: unknown;
        nextPath?: unknown;
        rememberMe?: unknown;
        codeVerifier?: unknown;
        nonce?: unknown;
      };
      if (typeof parsed.state === "string" && parsed.state.length > 0) {
        const expectedDigest = crypto
          .createHash("sha256")
          .update(parsed.state)
          .digest();
        const receivedDigest = crypto
          .createHash("sha256")
          .update(stateParam)
          .digest();
        stateValid = crypto.timingSafeEqual(expectedDigest, receivedDigest);
      }
      if (typeof parsed.nextPath === "string") {
        nextPath = parsed.nextPath;
      }
      if (typeof parsed.rememberMe === "boolean") {
        rememberMe = parsed.rememberMe;
      }
      if (typeof parsed.codeVerifier === "string") {
        codeVerifier = parsed.codeVerifier;
      }
      if (typeof parsed.nonce === "string") {
        nonce = parsed.nonce;
      }
    } catch {
      stateValid = false;
    }
  }

  if (!code || !stateValid || !codeVerifier) {
    const res = NextResponse.redirect(`${origin}/login?error=oauth_state_invalid`);
    applyPendingAuthCookies(res, [clearStateCookie]);
    return res;
  }

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: googleConfig.clientId,
      client_secret: googleConfig.clientSecret,
      redirect_uri: `${origin}/api/auth/callback/google`,
      grant_type: "authorization_code",
      code_verifier: codeVerifier,
    }),
  });

  if (!tokenRes.ok) {
    const res = NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
    applyPendingAuthCookies(res, [clearStateCookie]);
    return res;
  }

  const tokens = (await tokenRes.json().catch(() => null)) as {
    id_token?: string;
  } | null;
  if (!tokens?.id_token) {
    const res = NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
    applyPendingAuthCookies(res, [clearStateCookie]);
    return res;
  }

  const { supabase, getPendingCookies, getPendingHeaders } =
    createSupabaseRequestClient(request);
  const { data, error } = await supabase.auth.signInWithIdToken({
    provider: "google",
    token: tokens.id_token,
    ...(nonce ? { nonce } : {}),
  });

  if (error || !data.user) {
    console.error("[Direct Google OAuth] Supabase ID token sign-in failed:", error?.message);
    const res = NextResponse.redirect(`${origin}/login?error=auth_callback_failed`);
    applyPendingAuthCookies(res, [clearStateCookie]);
    return res;
  }

  const quillUser = await syncSupabaseUserToQuillRecord(data.user, {
    forceEmailVerified: true,
  });

  if (isUserBanned(quillUser)) {
    await supabase.auth.signOut().catch(() => {});
    const res = NextResponse.redirect(`${origin}/login?error=banned`);
    applyPendingAuthCookies(
      res,
      [clearStateCookie, ...clearQuillSessionCookies()],
      getPendingHeaders()
    );
    return res;
  }

  const sess = await createQuillSessionRecord({
    userId: quillUser.id,
    request,
    rememberMe,
  });

  const redirectDest = sanitizeRedirectTarget(nextPath, origin, "/");
  const res = NextResponse.redirect(redirectDest);
  applyPendingAuthCookies(
    res,
    [clearStateCookie, ...getPendingCookies(), ...sess.cookies],
    getPendingHeaders(),
    { sessionOnly: !rememberMe }
  );
  return res;
}

async function handleOAuthAndLinkCallback(request: Request): Promise<NextResponse> {
  const url = new URL(request.url);
  const origin = resolveRequestOrigin(request);
  const code = url.searchParams.get("code")?.trim() ?? "";
  const tokenHash = url.searchParams.get("token_hash")?.trim() ?? "";
  const linkType = url.searchParams.get("type")?.trim() ?? "";
  const nextParam = url.searchParams.get("next") ?? "/";
  const rememberMe = url.searchParams.get("rememberMe") !== "false";
  const oauthError =
    url.searchParams.get("error_description") ??
    url.searchParams.get("error");

  if (oauthError) {
    const loginErr = new URL(`${origin}/login`);
    loginErr.searchParams.set("error", "oauth_error");
    return NextResponse.redirect(loginErr);
  }

  const { supabase, getPendingCookies, getPendingHeaders } =
    createSupabaseRequestClient(request);

  let authUser = null;
  if (code) {
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (error || !data.user) {
      const loginErr = new URL(`${origin}/login`);
      loginErr.searchParams.set("error", "auth_callback_failed");
      return NextResponse.redirect(loginErr);
    }
    authUser = data.user;
  } else if (tokenHash && linkType) {
    const otpType = (
      linkType === "recovery" ||
      linkType === "signup" ||
      linkType === "magiclink" ||
      linkType === "email"
        ? linkType
        : "email"
    ) as "recovery" | "signup" | "magiclink" | "email";
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: tokenHash,
      type: otpType,
    });
    if (error || !data.user) {
      const errPath = otpType === "recovery" ? "/reset-password" : "/verify-email";
      const target = new URL(`${origin}${errPath}`);
      target.searchParams.set("error", "invalid_token");
      return NextResponse.redirect(target);
    }
    authUser = data.user;
  } else {
    return NextResponse.redirect(`${origin}/login?error=missing_code`);
  }

  if (linkType === "recovery" || nextParam.startsWith("/reset-password")) {
    const resetTarget = new URL(`${origin}/reset-password`);
    resetTarget.searchParams.set("token", "recovery-session");
    const res = NextResponse.redirect(resetTarget);
    applyPendingAuthCookies(
      res,
      [
        ...getPendingCookies(),
        {
          name: QUILL_RECOVERY_COOKIE_NAME,
          value: authUser.id,
          options: {
            path: "/",
            httpOnly: true,
            maxAge: 3600,
          },
        },
      ],
      getPendingHeaders(),
      { sessionOnly: true }
    );
    return res;
  }

  const forceVerified =
    linkType === "signup" ||
    linkType === "email" ||
    nextParam.startsWith("/verify-email");

  const quillUser = await syncSupabaseUserToQuillRecord(authUser, {
    forceEmailVerified: forceVerified,
  });

  if (forceVerified) {
    const verifyTarget = new URL(`${origin}/verify-email`);
    verifyTarget.searchParams.set("verified", "1");
    const res = NextResponse.redirect(verifyTarget);
    applyPendingAuthCookies(res, getPendingCookies(), getPendingHeaders());
    return res;
  }

  if (isUserBanned(quillUser)) {
    await supabase.auth.signOut().catch(() => {});
    const res = NextResponse.redirect(`${origin}/login?error=banned`);
    applyPendingAuthCookies(res, clearQuillSessionCookies(), getPendingHeaders());
    return res;
  }

  const sess = await createQuillSessionRecord({
    userId: quillUser.id,
    request,
    rememberMe,
  });

  const redirectDest = sanitizeRedirectTarget(nextParam, origin, "/");
  const res = NextResponse.redirect(redirectDest);
  applyPendingAuthCookies(
    res,
    [...getPendingCookies(), ...sess.cookies],
    getPendingHeaders(),
    { sessionOnly: !rememberMe }
  );
  return res;
}

async function handleSignOut(request: Request): Promise<NextResponse> {
  const sid = getCookieFromHeader(
    request.headers.get("cookie"),
    QUILL_SESSION_COOKIE_NAME
  );
  if (sid) {
    await getDb().delete(session).where(eq(session.id, sid)).catch(() => {});
  }

  const { supabase, getPendingCookies, getPendingHeaders } =
    createSupabaseRequestClient(request);
  await supabase.auth.signOut().catch(() => {});

  const res = NextResponse.json({ success: true });
  applyPendingAuthCookies(
    res,
    [
      ...getPendingCookies(),
      ...clearQuillSessionCookies(),
      {
        name: QUILL_RECOVERY_COOKIE_NAME,
        value: "",
        options: { path: "/", httpOnly: true, maxAge: 0 },
      },
    ],
    getPendingHeaders()
  );
  return res;
}

async function handleSendVerificationEmail(
  request: Request
): Promise<NextResponse> {
  const rlBlocked = await enforceAuthRateLimit(
    request,
    "send-verification-email",
    5,
    600
  );
  if (rlBlocked) return rlBlocked;

  const body = await readJsonBodySafe(request);
  const email =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return authJsonError(400, "BAD_REQUEST", "Enter a valid email address.");
  }

  const origin = resolveRequestOrigin(request);
  if (isTransactionalEmailConfigured()) {
    const existingRows = await getDb()
      .select({ id: user.id, emailVerified: user.emailVerified })
      .from(user)
      .where(eq(user.email, email))
      .limit(1);

    if (existingRows.length > 0 && !existingRows[0].emailVerified) {
      const adminClient = getSupabaseAdminClient();
      const { data, error } = await adminClient.auth.admin.generateLink({
        type: "magiclink",
        email,
        options: {
          redirectTo: `${origin}/verify-email`,
        },
      });

      if (!error && data.user) {
        const quillUser = await syncSupabaseUserToQuillRecord(data.user);
        const token = data.properties?.hashed_token || "";
        const verifyUrl = token
          ? `${origin}/verify-email?token=${encodeURIComponent(token)}&type=magiclink`
          : data.properties?.action_link || `${origin}/verify-email`;

        await dispatchVerificationEmail({
          user: {
            id: quillUser.id,
            email: quillUser.email,
            name: quillUser.name,
          },
          url: verifyUrl,
          token,
        });
      }
    }

    return NextResponse.json({
      status: true,
      emailDeliveryConfigured: true,
    });
  }

  const { supabase, getPendingCookies, getPendingHeaders } =
    createSupabaseRequestClient(request);
  await supabase.auth.resend({
    type: "signup",
    email,
    options: {
      emailRedirectTo: `${origin}/api/auth/callback?next=/verify-email&type=signup`,
    },
  });

  const res = NextResponse.json({
    status: true,
    emailDeliveryConfigured: true,
  });
  applyPendingAuthCookies(res, getPendingCookies(), getPendingHeaders());
  return res;
}

async function handleVerifyEmail(request: Request): Promise<NextResponse> {
  const rlBlocked = await enforceAuthRateLimit(request, "verify-email", 15, 300);
  if (rlBlocked) return rlBlocked;

  const url = new URL(request.url);
  const token =
    url.searchParams.get("token")?.trim() ||
    url.searchParams.get("token_hash")?.trim() ||
    "";
  const explicitType = url.searchParams.get("type")?.trim() ?? "";

  if (!token) {
    return authJsonError(
      400,
      "INVALID_TOKEN",
      "Verification token is required."
    );
  }

  const consumedId = buildConsumedVerificationIdentifier(token);
  const existingConsumed = await getDb()
    .select({ id: verification.id })
    .from(verification)
    .where(eq(verification.identifier, consumedId))
    .limit(1);

  if (existingConsumed.length > 0) {
    return authJsonError(
      400,
      "INVALID_TOKEN",
      "Verification token has already been used."
    );
  }

  const { supabase, getPendingCookies, getPendingHeaders } =
    createSupabaseRequestClient(request);

  const typesToTry: Array<"signup" | "magiclink" | "email"> =
    explicitType === "magiclink"
      ? ["magiclink", "email", "signup"]
      : explicitType === "email"
        ? ["email", "magiclink", "signup"]
        : ["signup", "magiclink", "email"];

  let verifiedUser = null;
  for (const otpType of typesToTry) {
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: token,
      type: otpType,
    });
    if (!error && data.user) {
      verifiedUser = data.user;
      break;
    }
  }

  if (!verifiedUser) {
    return authJsonError(
      400,
      "INVALID_TOKEN",
      "Verification link is invalid or has expired."
    );
  }

  const quillUser = await syncSupabaseUserToQuillRecord(verifiedUser, {
    forceEmailVerified: true,
  });

  await getDb()
    .insert(verification)
    .values({
      id: `ver_${crypto.randomUUID()}`,
      identifier: consumedId,
      value: quillUser.id,
      expiresAt: new Date(
        Date.now() + EMAIL_VERIFICATION_EXPIRES_SECONDS * 1000
      ),
    })
    .onConflictDoNothing();

  const res = NextResponse.json({
    status: true,
    user: serializeQuillUser(quillUser),
  });
  applyPendingAuthCookies(res, getPendingCookies(), getPendingHeaders());
  return res;
}

async function handleRequestPasswordReset(
  request: Request
): Promise<NextResponse> {
  const rlBlocked = await enforceAuthRateLimit(
    request,
    "request-password-reset",
    5,
    600
  );
  if (rlBlocked) return rlBlocked;

  const body = await readJsonBodySafe(request);
  const email =
    typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return authJsonError(400, "BAD_REQUEST", "Enter a valid email address.");
  }

  const origin = resolveRequestOrigin(request);
  if (isTransactionalEmailConfigured()) {
    const adminClient = getSupabaseAdminClient();
    const { data, error } = await adminClient.auth.admin.generateLink({
      type: "recovery",
      email,
      options: {
        redirectTo: `${origin}/reset-password`,
      },
    });

    if (!error && data.user) {
      const quillUser = await syncSupabaseUserToQuillRecord(data.user);
      const token = data.properties?.hashed_token || "";
      const resetUrl = token
        ? `${origin}/reset-password?token=${encodeURIComponent(token)}`
        : data.properties?.action_link || `${origin}/reset-password`;

      try {
        await dispatchPasswordResetEmail({
          user: {
            id: quillUser.id,
            email: quillUser.email,
            name: quillUser.name,
          },
          url: resetUrl,
          token,
        });
      } catch (err) {
        if (err instanceof EmailDeliveryError) {
          return NextResponse.json(
            {
              code: "EMAIL_DELIVERY_FAILED",
              message:
                "Unable to deliver password reset email right now. Please try again shortly.",
            },
            { status: err.status }
          );
        }
        throw err;
      }
    }

    return NextResponse.json({
      status: true,
      emailDeliveryConfigured: true,
    });
  }

  const { supabase, getPendingCookies, getPendingHeaders } =
    createSupabaseRequestClient(request);
  await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/api/auth/callback?next=/reset-password&type=recovery`,
  });

  const res = NextResponse.json({
    status: true,
    emailDeliveryConfigured: true,
  });
  applyPendingAuthCookies(res, getPendingCookies(), getPendingHeaders());
  return res;
}

async function handleResetPassword(request: Request): Promise<NextResponse> {
  const rlBlocked = await enforceAuthRateLimit(request, "reset-password", 10, 600);
  if (rlBlocked) return rlBlocked;

  const body = await readJsonBodySafe(request);
  const token = typeof body.token === "string" ? body.token.trim() : "";
  const pwCheck = validatePasswordStrength(body.newPassword);
  if (!pwCheck.valid) {
    return authJsonError(
      400,
      "BAD_REQUEST",
      pwCheck.message || "Invalid password."
    );
  }
  const newPassword = String(body.newPassword);

  const { supabase } = createSupabaseRequestClient(request);
  const adminClient = getSupabaseAdminClient();
  let targetSupabaseUser = null;

  if (token === "recovery-session") {
    const recoveryUserId = getCookieFromHeader(
      request.headers.get("cookie"),
      QUILL_RECOVERY_COOKIE_NAME
    );
    const { data, error } = await supabase.auth.getUser();
    if (!error && data.user && (!recoveryUserId || recoveryUserId === data.user.id)) {
      targetSupabaseUser = data.user;
    }
  } else if (token) {
    const { data, error } = await supabase.auth.verifyOtp({
      token_hash: token,
      type: "recovery",
    });
    if (!error && data.user) {
      targetSupabaseUser = data.user;
    }
  }

  if (!targetSupabaseUser) {
    return authJsonError(
      400,
      "INVALID_TOKEN",
      "This password reset link is invalid or has expired."
    );
  }

  const { error: updateErr } = await adminClient.auth.admin.updateUserById(
    targetSupabaseUser.id,
    { password: newPassword }
  );
  if (updateErr) {
    return authJsonError(
      400,
      "PASSWORD_RESET_FAILED",
      updateErr.message || "Unable to reset password."
    );
  }

  const quillUser = await syncSupabaseUserToQuillRecord(targetSupabaseUser);
  await adminClient.auth.admin
    .signOut(targetSupabaseUser.id, "global")
    .catch(() => {});
  await getDb()
    .delete(session)
    .where(eq(session.userId, quillUser.id))
    .catch(() => {});

  const res = NextResponse.json({ status: true });
  applyPendingAuthCookies(res, [
    ...clearQuillSessionCookies(),
    {
      name: QUILL_RECOVERY_COOKIE_NAME,
      value: "",
      options: { path: "/", httpOnly: true, maxAge: 0 },
    },
  ]);
  return res;
}

export async function GET(request: Request) {
  const subpath = getAuthSubpath(request);
  try {
    if (subpath === "/get-session") {
      return await handleGetSession(request);
    }
    if (subpath === "/callback/google") {
      return await handleDirectGoogleCallback(request);
    }
    if (subpath === "/callback") {
      return await handleOAuthAndLinkCallback(request);
    }
    if (subpath === "/verify-email") {
      return await handleVerifyEmail(request);
    }
    return authJsonError(404, "NOT_FOUND", "Unknown authentication endpoint.");
  } catch (err) {
    console.error("[Auth GET Error]", err);
    return authJsonError(
      500,
      "AUTH_INTERNAL_ERROR",
      "Authentication service encountered an error."
    );
  }
}

export async function POST(request: Request) {
  const subpath = getAuthSubpath(request);
  try {
    if (subpath === "/sign-up/email") {
      return await handleSignUpEmail(request);
    }
    if (subpath === "/sign-in/email") {
      return await handleSignInEmail(request);
    }
    if (subpath === "/sign-in/social") {
      return await handleSignInSocial(request);
    }
    if (subpath === "/sign-out") {
      return await handleSignOut(request);
    }
    if (subpath === "/send-verification-email") {
      return await handleSendVerificationEmail(request);
    }
    if (subpath === "/request-password-reset") {
      return await handleRequestPasswordReset(request);
    }
    if (subpath === "/reset-password") {
      return await handleResetPassword(request);
    }
    return authJsonError(404, "NOT_FOUND", "Unknown authentication endpoint.");
  } catch (err) {
    if (err instanceof EmailDeliveryError) {
      return NextResponse.json(
        {
          code: "EMAIL_DELIVERY_FAILED",
          message:
            "Unable to deliver email right now. Please try again shortly.",
        },
        { status: err.status }
      );
    }
    console.error("[Auth POST Error]", err);
    return authJsonError(
      500,
      "AUTH_INTERNAL_ERROR",
      "Authentication service encountered an error."
    );
  }
}
