export interface GoogleOAuthConfig {
  clientId: string;
  clientSecret: string;
}

export interface GoogleOAuthReadiness {
  configured: boolean;
  partial: boolean;
  missingFields: string[];
}

export function getGoogleOAuthReadiness(
  env: Record<string, string | undefined> = process.env
): GoogleOAuthReadiness {
  const clientId = env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim() ?? "";

  const missingFields: string[] = [];
  if (!clientId) missingFields.push("GOOGLE_CLIENT_ID");
  if (!clientSecret) missingFields.push("GOOGLE_CLIENT_SECRET");

  const configured = missingFields.length === 0;
  const partial = Boolean((clientId || clientSecret) && !configured);

  return {
    configured,
    partial,
    missingFields,
  };
}

export function getGoogleOAuthConfig(
  env: Record<string, string | undefined> = process.env
): GoogleOAuthConfig | null {
  const clientId = env.GOOGLE_CLIENT_ID?.trim() ?? "";
  const clientSecret = env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function isGoogleOAuthConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  return getGoogleOAuthConfig(env) !== null;
}

export const SESSION_EXPIRES_IN_SECONDS = 60 * 60 * 24 * 30; // 30 days
export const EMAIL_VERIFICATION_EXPIRES_SECONDS = 60 * 60 * 24; // 24 hours

/**
 * Resolves the "keep me signed in" preference from a Better Auth `/sign-in/social`
 * request body. Defaults to `true` unless the client explicitly passes `false`
 * either at top-level `rememberMe` or inside `additionalData.rememberMe`.
 */
export function resolveSocialRememberMe(body: unknown): boolean {
  if (!body || typeof body !== "object") {
    return true;
  }

  const record = body as {
    rememberMe?: unknown;
    additionalData?: unknown;
  };

  if (typeof record.rememberMe === "boolean") {
    return record.rememberMe;
  }

  if (record.additionalData && typeof record.additionalData === "object") {
    const additional = record.additionalData as { rememberMe?: unknown };
    if (typeof additional.rememberMe === "boolean") {
      return additional.rememberMe;
    }
  }

  return true;
}

export function isPublicOAuthCallbackPath(path: string | undefined): boolean {
  return typeof path === "string" && path.startsWith("/callback");
}
