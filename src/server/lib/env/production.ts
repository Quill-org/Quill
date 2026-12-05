import {
  getEmailServiceReadiness,
  isAllowedExternalEndpointUrl,
} from "../email/config.ts";
import { getGoogleOAuthReadiness } from "../auth-oauth.ts";
import { isBlobStorageConfigured } from "../external/blob.ts";

export interface ProductionEnvAuditReport {
  ready: boolean;
  errors: string[];
  warnings: string[];
  summary: {
    databaseConfigured: boolean;
    authConfigured: boolean;
    googleOAuthConfigured: boolean;
    crossSiteCookiesEnabled: boolean;
    emailProvider: string;
    emailConfigured: boolean;
    blobStorageConfigured: boolean;
    revalidationConfigured: boolean;
  };
}

function isLocalhostHost(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "0.0.0.0" ||
    hostname === "::1"
  );
}

export function auditProductionEnvironment(
  env: Record<string, string | undefined> = process.env
): ProductionEnvAuditReport {
  const errors: string[] = [];
  const warnings: string[] = [];

  // 1. Database
  const dbUrl = env.DATABASE_URL?.trim() ?? "";
  let databaseConfigured = false;
  if (!dbUrl) {
    errors.push("DATABASE_URL is required for PostgreSQL connectivity.");
  } else {
    try {
      const parsedDb = new URL(dbUrl);
      if (
        parsedDb.protocol !== "postgres:" &&
        parsedDb.protocol !== "postgresql:"
      ) {
        errors.push("DATABASE_URL must use the postgres:// or postgresql:// scheme.");
      } else {
        databaseConfigured = true;
        if (isLocalhostHost(parsedDb.hostname)) {
          errors.push("DATABASE_URL points to localhost in production.");
        }
        const sslMode = parsedDb.searchParams.get("sslmode");
        const isNeonHost = parsedDb.hostname.endsWith(".neon.tech");
        if (!isNeonHost && sslMode !== "require" && sslMode !== "verify-full") {
          warnings.push(
            "DATABASE_URL does not specify sslmode=require; ensure TLS is enforced on your PostgreSQL host."
          );
        }
      }
    } catch {
      errors.push("DATABASE_URL is not a valid PostgreSQL connection URI.");
    }
  }

  if (!env.DATABASE_URL_UNPOOLED?.trim()) {
    warnings.push(
      "DATABASE_URL_UNPOOLED is unset; Drizzle migrations will fall back to DATABASE_URL."
    );
  }

  // 2. Better Auth & URLs
  const authSecret = env.BETTER_AUTH_SECRET?.trim() ?? "";
  if (authSecret.length < 32) {
    errors.push(
      "BETTER_AUTH_SECRET must be at least 32 high-entropy characters."
    );
  }

  const authUrlRaw = env.BETTER_AUTH_URL?.trim() ?? "";
  let authOrigin: string | null = null;
  if (!authUrlRaw) {
    errors.push("BETTER_AUTH_URL is required in production.");
  } else {
    try {
      const parsed = new URL(authUrlRaw);
      if (parsed.protocol !== "https:" || isLocalhostHost(parsed.hostname)) {
        errors.push(
          "BETTER_AUTH_URL must be an HTTPS non-localhost origin in production."
        );
      } else {
        authOrigin = parsed.origin;
      }
    } catch {
      errors.push("BETTER_AUTH_URL is not a valid URL.");
    }
  }

  const appUrlRaw = env.QUILL_APP_URL?.trim() ?? "";
  let appOrigin: string | null = null;
  if (!appUrlRaw) {
    errors.push(
      "QUILL_APP_URL is required in production so verification, reset, and newsletter links target the deployed frontend."
    );
  } else {
    try {
      const parsed = new URL(appUrlRaw);
      if (parsed.protocol !== "https:" || isLocalhostHost(parsed.hostname)) {
        errors.push(
          "QUILL_APP_URL must be an HTTPS non-localhost URL in production."
        );
      } else {
        appOrigin = parsed.origin;
      }
    } catch {
      errors.push("QUILL_APP_URL is not a valid URL.");
    }
  }

  // 3. CORS & Cross-Site Cookies
  const corsEntries = (env.CORS_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (corsEntries.length === 0) {
    errors.push(
      "CORS_ALLOWED_ORIGINS must include the production frontend origin."
    );
  } else {
    for (const entry of corsEntries) {
      if (entry.includes("*")) {
        errors.push(
          `CORS_ALLOWED_ORIGINS entry "${entry}" uses a wildcard; use CORS_PREVIEW_ORIGIN_PATTERNS for scoped previews instead.`
        );
      } else {
        try {
          const parsed = new URL(entry);
          if (parsed.protocol !== "https:" || isLocalhostHost(parsed.hostname)) {
            errors.push(
              `CORS_ALLOWED_ORIGINS entry "${entry}" must be HTTPS and non-localhost in production.`
            );
          }
        } catch {
          errors.push(`CORS_ALLOWED_ORIGINS entry "${entry}" is not a valid URL.`);
        }
      }
    }
    if (
      appOrigin &&
      !corsEntries.some((entry) => entry.replace(/\/+$/, "") === appOrigin)
    ) {
      errors.push(
        `CORS_ALLOWED_ORIGINS does not include QUILL_APP_URL (${appOrigin}).`
      );
    }
  }

  if (env.ALLOW_VERCEL_PREVIEW_ORIGINS === "true") {
    warnings.push(
      "ALLOW_VERCEL_PREVIEW_ORIGINS=true trusts all *.vercel.app origins; prefer scoped CORS_PREVIEW_ORIGIN_PATTERNS."
    );
  }

  const crossSiteCookiesEnabled = env.CROSS_SITE_COOKIES === "true";
  if (authOrigin && appOrigin && authOrigin !== appOrigin && !crossSiteCookiesEnabled) {
    errors.push(
      "CROSS_SITE_COOKIES must be 'true' when BETTER_AUTH_URL and QUILL_APP_URL use different HTTPS domains."
    );
  }

  // 4. Transactional Email
  const emailReadiness = getEmailServiceReadiness({
    ...env,
    NODE_ENV: "production",
  });
  if (emailReadiness.provider === "disabled") {
    warnings.push(
      "EMAIL_PROVIDER is 'disabled'; verification, password reset, and newsletter confirmation emails will not be delivered."
    );
  } else if (!emailReadiness.configured) {
    errors.push(
      `Email provider "${emailReadiness.provider}" is incomplete or invalid (${[
        ...emailReadiness.missingFields,
        ...emailReadiness.issues,
      ].join("; ")}).`
    );
  }

  // 5. Vercel Blob Media Storage
  const blobConfigured = isBlobStorageConfigured(env);
  if (!blobConfigured) {
    warnings.push(
      "BLOB_READ_WRITE_TOKEN is unset; /api/v1/admin/media uploads will return 503."
    );
  }

  // 6. Frontend Cache Revalidation Webhook
  const revalidateUrl = env.FRONTEND_REVALIDATE_URL?.trim() ?? "";
  const revalidateSecret = env.REVALIDATE_SECRET?.trim() ?? "";
  let revalidationConfigured = false;
  if (revalidateUrl || revalidateSecret) {
    if (!revalidateUrl) {
      errors.push(
        "REVALIDATE_SECRET is set without FRONTEND_REVALIDATE_URL."
      );
    } else if (!revalidateSecret || revalidateSecret.length < 16) {
      errors.push(
        "REVALIDATE_SECRET must be at least 16 characters when FRONTEND_REVALIDATE_URL is configured."
      );
    } else if (!isAllowedExternalEndpointUrl(revalidateUrl, "production")) {
      errors.push(
        "FRONTEND_REVALIDATE_URL must be a valid HTTPS URL in production."
      );
    } else {
      revalidationConfigured = true;
    }
  } else {
    warnings.push(
      "FRONTEND_REVALIDATE_URL / REVALIDATE_SECRET are unset; cross-app ISR cache invalidation webhooks are inactive."
    );
  }

  // 7. Optional Google OAuth readiness (incomplete partial config fails loudly)
  const googleReadiness = getGoogleOAuthReadiness(env);
  if (googleReadiness.partial) {
    errors.push(
      `Incomplete Google OAuth configuration: missing ${googleReadiness.missingFields.join(", ")}.`
    );
  }

  return {
    ready: errors.length === 0,
    errors,
    warnings,
    summary: {
      databaseConfigured,
      authConfigured: Boolean(authSecret.length >= 32 && authOrigin),
      googleOAuthConfigured: googleReadiness.configured,
      crossSiteCookiesEnabled,
      emailProvider: emailReadiness.provider,
      emailConfigured: emailReadiness.configured,
      blobStorageConfigured: blobConfigured,
      revalidationConfigured,
    },
  };
}
