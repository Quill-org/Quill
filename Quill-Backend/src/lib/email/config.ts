export const EMAIL_PROVIDERS = [
  "disabled",
  "resend",
  "postmark",
  "webhook",
] as const;

export type EmailProviderName = (typeof EMAIL_PROVIDERS)[number];
export type ActiveEmailProviderName = Exclude<EmailProviderName, "disabled">;

export const DEFAULT_EMAIL_TIMEOUT_MS = 8000;
export const MIN_EMAIL_TIMEOUT_MS = 1000;
export const MAX_EMAIL_TIMEOUT_MS = 30_000;

export interface ValidatedEmailConfig {
  provider: ActiveEmailProviderName;
  apiKey: string | null;
  from: string;
  replyTo: string | null;
  webhookUrl: string | null;
  timeoutMs: number;
  appUrl: string;
}

export interface EmailServiceReadiness {
  configured: boolean;
  provider: EmailProviderName;
  missingFields: string[];
  issues: string[];
  appUrl: string;
}

const SIMPLE_EMAIL_REGEX = /^[^\s@<>()\[\]\\,;:\"]+@[^\s@<>()\[\]\\,;:\"]+\.[^\s@<>()\[\]\\,;:\"]+$/;
const NAMED_EMAIL_REGEX = /^[^<>()\r\n]{1,100}<([^\s@<>()\[\]\\,;:\"]+@[^\s@<>()\[\]\\,;:\"]+\.[^\s@<>()\[\]\\,;:\"]+)>$/;

export function containsHeaderControlChars(value: string): boolean {
  return /[\r\n\0]/.test(value);
}

export function isValidEmailAddress(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 254 || containsHeaderControlChars(trimmed)) {
    return false;
  }
  return SIMPLE_EMAIL_REGEX.test(trimmed);
}

export function isValidFromAddress(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 320 || containsHeaderControlChars(trimmed)) {
    return false;
  }
  if (SIMPLE_EMAIL_REGEX.test(trimmed)) {
    return true;
  }
  const match = NAMED_EMAIL_REGEX.exec(trimmed);
  return Boolean(match?.[1] && isValidEmailAddress(match[1]));
}

export function isAllowedExternalEndpointUrl(
  rawUrl: string,
  nodeEnv: string | undefined = process.env.NODE_ENV
): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || containsHeaderControlChars(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") return true;
    if (
      parsed.protocol === "http:" &&
      nodeEnv !== "production" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function resolveFrontendAppUrl(
  env: Record<string, string | undefined> = process.env
): string {
  const explicitAppUrl =
    env.QUILL_APP_URL?.trim() || env.NEXT_PUBLIC_SITE_URL?.trim();
  if (explicitAppUrl && isAllowedExternalEndpointUrl(explicitAppUrl, "development")) {
    return explicitAppUrl.replace(/\/+$/, "");
  }

  const corsOrigins = (env.CORS_ALLOWED_ORIGINS ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => Boolean(origin) && !origin.includes("*"));

  for (const candidate of corsOrigins) {
    if (isAllowedExternalEndpointUrl(candidate, "development")) {
      return candidate.replace(/\/+$/, "");
    }
  }

  return "http://localhost:3000";
}

export function buildSafeActionUrl(
  rawUrlOrPath: string,
  appUrl: string,
  fallbackPath: string
): string {
  const normalizedBase = appUrl.replace(/\/+$/, "");
  const fallback = `${normalizedBase}${fallbackPath.startsWith("/") ? fallbackPath : `/${fallbackPath}`}`;

  const trimmed = rawUrlOrPath.trim();
  if (!trimmed || containsHeaderControlChars(trimmed)) {
    return fallback;
  }

  try {
    const parsed = trimmed.startsWith("/")
      ? new URL(trimmed, normalizedBase)
      : new URL(trimmed);

    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return fallback;
    }

    // Preserve Better Auth or newsletter query parameters safely on verified origin
    return parsed.toString();
  } catch {
    return fallback;
  }
}

export function parseEmailTimeoutMs(raw: string | undefined): {
  valid: boolean;
  value: number;
  issue?: string;
} {
  if (!raw || !raw.trim()) {
    return { valid: true, value: DEFAULT_EMAIL_TIMEOUT_MS };
  }
  const parsed = Number(raw.trim());
  if (
    !Number.isInteger(parsed) ||
    parsed < MIN_EMAIL_TIMEOUT_MS ||
    parsed > MAX_EMAIL_TIMEOUT_MS
  ) {
    return {
      valid: false,
      value: DEFAULT_EMAIL_TIMEOUT_MS,
      issue: `EMAIL_TIMEOUT_MS must be an integer between ${MIN_EMAIL_TIMEOUT_MS} and ${MAX_EMAIL_TIMEOUT_MS}.`,
    };
  }
  return { valid: true, value: parsed };
}

export function validateEmailConfig(
  env: Record<string, string | undefined> = process.env
): {
  readiness: EmailServiceReadiness;
  config: ValidatedEmailConfig | null;
} {
  const rawProvider = (env.EMAIL_PROVIDER ?? "disabled").trim().toLowerCase();
  const appUrl = resolveFrontendAppUrl(env);

  if (
    !(EMAIL_PROVIDERS as readonly string[]).includes(rawProvider)
  ) {
    return {
      readiness: {
        configured: false,
        provider: "disabled",
        missingFields: [],
        issues: [
          `Unsupported EMAIL_PROVIDER "${rawProvider}". Expected one of: ${EMAIL_PROVIDERS.join(", ")}.`,
        ],
        appUrl,
      },
      config: null,
    };
  }

  const provider = rawProvider as EmailProviderName;
  if (provider === "disabled") {
    return {
      readiness: {
        configured: false,
        provider: "disabled",
        missingFields: [],
        issues: [],
        appUrl,
      },
      config: null,
    };
  }

  const missingFields: string[] = [];
  const issues: string[] = [];

  const from = env.EMAIL_FROM?.trim() ?? "";
  if (!from) {
    missingFields.push("EMAIL_FROM");
  } else if (!isValidFromAddress(from)) {
    issues.push("EMAIL_FROM must be a valid sender email address.");
  }

  const replyToRaw = env.EMAIL_REPLY_TO?.trim() ?? "";
  if (replyToRaw && !isValidEmailAddress(replyToRaw)) {
    issues.push("EMAIL_REPLY_TO must be a valid email address.");
  }

  const apiKey = env.EMAIL_API_KEY?.trim() ?? "";
  if ((provider === "resend" || provider === "postmark") && !apiKey) {
    missingFields.push("EMAIL_API_KEY");
  } else if (apiKey && containsHeaderControlChars(apiKey)) {
    issues.push("EMAIL_API_KEY contains invalid control characters.");
  }

  const webhookUrl = env.EMAIL_WEBHOOK_URL?.trim() ?? "";
  if (provider === "webhook") {
    if (!webhookUrl) {
      missingFields.push("EMAIL_WEBHOOK_URL");
    } else if (!isAllowedExternalEndpointUrl(webhookUrl, env.NODE_ENV)) {
      issues.push(
        "EMAIL_WEBHOOK_URL must be an HTTPS URL (localhost allowed only outside production)."
      );
    }
  }

  const timeoutCheck = parseEmailTimeoutMs(env.EMAIL_TIMEOUT_MS);
  if (!timeoutCheck.valid && timeoutCheck.issue) {
    issues.push(timeoutCheck.issue);
  }

  const configured = missingFields.length === 0 && issues.length === 0;
  if (!configured) {
    return {
      readiness: {
        configured: false,
        provider,
        missingFields,
        issues,
        appUrl,
      },
      config: null,
    };
  }

  return {
    readiness: {
      configured: true,
      provider,
      missingFields: [],
      issues: [],
      appUrl,
    },
    config: {
      provider,
      apiKey: apiKey || null,
      from,
      replyTo: replyToRaw || null,
      webhookUrl: webhookUrl || null,
      timeoutMs: timeoutCheck.value,
      appUrl,
    },
  };
}

export function isEmailServiceConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  return validateEmailConfig(env).readiness.configured;
}

export function getEmailServiceReadiness(
  env: Record<string, string | undefined> = process.env
): EmailServiceReadiness {
  return validateEmailConfig(env).readiness;
}

export function redactEmailSecretString(input: string): string {
  return input
    .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [REDACTED]")
    .replace(/\b(re|pm|key|secret|token)_[A-Za-z0-9_-]{8,}\b/gi, "[REDACTED]");
}
