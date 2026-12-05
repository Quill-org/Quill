import {
  getEmailServiceReadiness,
  isAllowedExternalEndpointUrl,
} from "../email/config.ts";
import { getSupabaseReadiness } from "../supabase/config.ts";

export interface ProductionEnvAuditReport {
  ready: boolean;
  errors: string[];
  warnings: string[];
  summary: {
    databaseConfigured: boolean;
    supabaseAuthConfigured: boolean;
    supabaseStorageConfigured: boolean;
    storageBucket: string;
    googleOAuthConfigured: boolean;
    crossSiteCookiesEnabled: boolean;
    emailProvider: string;
    emailConfigured: boolean;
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

  // 1. Database (Supabase PostgreSQL / Postgres)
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
        const sslMode = parsedDb.searchParams.get("sslmode")?.toLowerCase();
        if (sslMode === "disable") {
          errors.push("DATABASE_URL must not disable SSL (sslmode=disable) in production.");
        }
        const isManagedTlsHost =
          parsedDb.hostname.endsWith(".supabase.co") ||
          parsedDb.hostname.endsWith(".supabase.com") ||
          parsedDb.hostname.endsWith(".neon.tech");
        if (!isManagedTlsHost && sslMode !== "require" && sslMode !== "verify-full") {
          warnings.push(
            "DATABASE_URL does not specify sslmode=require; TLS is enforced automatically for non-local hosts, but verify your certificate settings."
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

  // 2. Supabase Auth & Storage
  if (env.NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    errors.push(
      "NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY must NEVER be prefixed with NEXT_PUBLIC_; use SUPABASE_SERVICE_ROLE_KEY on the server only."
    );
  }

  const supabaseReadiness = getSupabaseReadiness(env);
  const rawSupabaseUrl =
    (env.NEXT_PUBLIC_SUPABASE_URL ?? env.SUPABASE_URL)?.trim() ?? "";
  let supabaseUrlValid = false;
  if (!rawSupabaseUrl) {
    errors.push("NEXT_PUBLIC_SUPABASE_URL is required for Supabase Auth and Storage.");
  } else {
    try {
      const parsed = new URL(rawSupabaseUrl);
      if (parsed.protocol !== "https:" || isLocalhostHost(parsed.hostname)) {
        errors.push(
          "NEXT_PUBLIC_SUPABASE_URL must be an HTTPS non-localhost URL in production."
        );
      } else {
        supabaseUrlValid = true;
      }
    } catch {
      errors.push("NEXT_PUBLIC_SUPABASE_URL is not a valid URL.");
    }
  }

  const anonKey =
    (env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? env.SUPABASE_ANON_KEY)?.trim() ?? "";
  if (anonKey.length < 20) {
    errors.push(
      "NEXT_PUBLIC_SUPABASE_ANON_KEY must be set to your Supabase project's public anon/publishable key."
    );
  }

  const serviceRoleKey = env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  if (serviceRoleKey.length < 20) {
    errors.push(
      "SUPABASE_SERVICE_ROLE_KEY must be set on the server for admin account management and Supabase Storage."
    );
  }

  const supabaseAuthConfigured =
    supabaseUrlValid && anonKey.length >= 20 && serviceRoleKey.length >= 20;
  const supabaseStorageConfigured =
    supabaseUrlValid && serviceRoleKey.length >= 20;

  // 3. Canonical App Origin & Optional Cross-Origin CORS
  const appUrlRaw =
    env.QUILL_APP_URL?.trim() || env.NEXT_PUBLIC_SITE_URL?.trim() || "";
  let appOrigin: string | null = null;
  if (!appUrlRaw) {
    errors.push(
      "QUILL_APP_URL is required in production so verification, password reset, OAuth callbacks, and newsletter links target your deployed site."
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

  const corsEntries = (env.CORS_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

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

  const crossSiteCookiesEnabled = env.CROSS_SITE_COOKIES === "true";
  if (crossSiteCookiesEnabled && corsEntries.length === 0) {
    errors.push(
      "CORS_ALLOWED_ORIGINS must include external frontend origins when CROSS_SITE_COOKIES=true."
    );
  } else if (
    appOrigin &&
    corsEntries.length > 0 &&
    !corsEntries.some((entry) => entry.replace(/\/+$/, "") === appOrigin)
  ) {
    warnings.push(
      `CORS_ALLOWED_ORIGINS does not include QUILL_APP_URL (${appOrigin}). Same-origin requests still succeed cleanly.`
    );
  }

  if (env.ALLOW_VERCEL_PREVIEW_ORIGINS === "true") {
    warnings.push(
      "ALLOW_VERCEL_PREVIEW_ORIGINS=true trusts all *.vercel.app origins; prefer scoped CORS_PREVIEW_ORIGIN_PATTERNS."
    );
  }

  // 4. Transactional Email
  const emailReadiness = getEmailServiceReadiness({
    ...env,
    NODE_ENV: "production",
  });
  if (emailReadiness.provider === "disabled") {
    warnings.push(
      "EMAIL_PROVIDER is 'disabled'; Supabase built-in auth mail handles verification/reset links, while newsletter confirmation emails require configuring a custom provider."
    );
  } else if (!emailReadiness.configured) {
    errors.push(
      `Email provider "${emailReadiness.provider}" is incomplete or invalid (${[
        ...emailReadiness.missingFields,
        ...emailReadiness.issues,
      ].join("; ")}).`
    );
  }

  // 5. Cache Revalidation Webhook (optional in unified deployment)
  const revalidateUrl = env.FRONTEND_REVALIDATE_URL?.trim() ?? "";
  const revalidateSecret = env.REVALIDATE_SECRET?.trim() ?? "";
  let revalidationConfigured = false;
  if (revalidateUrl || revalidateSecret) {
    if (revalidateSecret && !revalidateUrl) {
      warnings.push(
        "REVALIDATE_SECRET is set without FRONTEND_REVALIDATE_URL; webhook fan-out is skipped while in-process revalidatePath remains active."
      );
    } else if (revalidateUrl && (!revalidateSecret || revalidateSecret.length < 16)) {
      errors.push(
        "REVALIDATE_SECRET must be at least 16 characters when FRONTEND_REVALIDATE_URL is configured."
      );
    } else if (
      revalidateUrl &&
      !isAllowedExternalEndpointUrl(revalidateUrl, "production")
    ) {
      errors.push(
        "FRONTEND_REVALIDATE_URL must be a valid HTTPS URL in production."
      );
    } else if (revalidateUrl && revalidateSecret.length >= 16) {
      revalidationConfigured = true;
    }
  }

  const googleOAuthConfigured =
    supabaseAuthConfigured && env.SUPABASE_GOOGLE_OAUTH_ENABLED !== "false";

  return {
    ready: errors.length === 0,
    errors,
    warnings,
    summary: {
      databaseConfigured,
      supabaseAuthConfigured,
      supabaseStorageConfigured,
      storageBucket: supabaseReadiness.storageBucket,
      googleOAuthConfigured,
      crossSiteCookiesEnabled,
      emailProvider: emailReadiness.provider,
      emailConfigured: emailReadiness.configured,
      revalidationConfigured,
    },
  };
}
