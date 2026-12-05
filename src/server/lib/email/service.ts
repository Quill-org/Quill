import {
  containsHeaderControlChars,
  isValidEmailAddress,
  redactEmailSecretString,
  validateEmailConfig,
  type ActiveEmailProviderName,
  type ValidatedEmailConfig,
} from "./config.ts";
import type { RenderedEmailTemplate } from "./templates.ts";

export type EmailCategory =
  | "auth_verification"
  | "auth_password_reset"
  | "newsletter_confirmation";

export interface SendTransactionalEmailInput {
  to: string;
  template: RenderedEmailTemplate;
  category: EmailCategory;
}

export interface EmailSendResult {
  delivered: true;
  provider: ActiveEmailProviderName;
  messageId: string | null;
}

export class EmailDeliveryError extends Error {
  readonly code:
    | "EMAIL_NOT_CONFIGURED"
    | "EMAIL_CONFIG_INVALID"
    | "EMAIL_PROVIDER_ERROR"
    | "EMAIL_TIMEOUT"
    | "VALIDATION_ERROR";
  readonly status: number;

  constructor(
    code: EmailDeliveryError["code"],
    message: string,
    status = 503
  ) {
    super(message);
    this.name = "EmailDeliveryError";
    this.code = code;
    this.status = status;
  }
}

export interface EmailDeliveryPorts {
  fetchImpl?: typeof fetch;
  env?: Record<string, string | undefined>;
}

async function deliverViaResend(
  config: ValidatedEmailConfig,
  input: SendTransactionalEmailInput,
  fetchImpl: typeof fetch
): Promise<string | null> {
  const response = await fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${config.apiKey ?? ""}`,
    },
    body: JSON.stringify({
      from: config.from,
      to: [input.to],
      subject: input.template.subject,
      html: input.template.html,
      text: input.template.text,
      ...(config.replyTo ? { reply_to: config.replyTo } : {}),
      tags: [{ name: "category", value: input.category }],
    }),
    signal: AbortSignal.timeout(config.timeoutMs),
  });

  if (!response.ok) {
    throw new EmailDeliveryError(
      "EMAIL_PROVIDER_ERROR",
      `Email delivery provider rejected request (HTTP ${response.status}).`,
      503
    );
  }

  const body = (await response.json().catch(() => null)) as {
    id?: unknown;
  } | null;
  return typeof body?.id === "string" ? body.id : null;
}

async function deliverViaPostmark(
  config: ValidatedEmailConfig,
  input: SendTransactionalEmailInput,
  fetchImpl: typeof fetch
): Promise<string | null> {
  const response = await fetchImpl("https://api.postmarkapp.com/email", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-Postmark-Server-Token": config.apiKey ?? "",
    },
    body: JSON.stringify({
      From: config.from,
      To: input.to,
      Subject: input.template.subject,
      HtmlBody: input.template.html,
      TextBody: input.template.text,
      ...(config.replyTo ? { ReplyTo: config.replyTo } : {}),
      Tag: input.category,
    }),
    signal: AbortSignal.timeout(config.timeoutMs),
  });

  if (!response.ok) {
    throw new EmailDeliveryError(
      "EMAIL_PROVIDER_ERROR",
      `Email delivery provider rejected request (HTTP ${response.status}).`,
      503
    );
  }

  const body = (await response.json().catch(() => null)) as {
    MessageID?: unknown;
  } | null;
  return typeof body?.MessageID === "string" ? body.MessageID : null;
}

async function deliverViaWebhook(
  config: ValidatedEmailConfig,
  input: SendTransactionalEmailInput,
  fetchImpl: typeof fetch
): Promise<string | null> {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (config.apiKey) {
    headers.Authorization = `Bearer ${config.apiKey}`;
  }

  const response = await fetchImpl(config.webhookUrl ?? "", {
    method: "POST",
    headers,
    body: JSON.stringify({
      from: config.from,
      to: input.to,
      subject: input.template.subject,
      html: input.template.html,
      text: input.template.text,
      ...(config.replyTo ? { replyTo: config.replyTo } : {}),
      category: input.category,
    }),
    signal: AbortSignal.timeout(config.timeoutMs),
  });

  if (!response.ok) {
    throw new EmailDeliveryError(
      "EMAIL_PROVIDER_ERROR",
      `Email delivery webhook returned HTTP ${response.status}.`,
      503
    );
  }

  const body = (await response.json().catch(() => null)) as {
    messageId?: unknown;
    id?: unknown;
  } | null;
  if (typeof body?.messageId === "string") return body.messageId;
  if (typeof body?.id === "string") return body.id;
  return null;
}

export async function sendTransactionalEmail(
  input: SendTransactionalEmailInput,
  ports: EmailDeliveryPorts = {}
): Promise<EmailSendResult> {
  const to = input.to.trim().toLowerCase();
  if (!isValidEmailAddress(to)) {
    throw new EmailDeliveryError(
      "VALIDATION_ERROR",
      "Recipient email address is invalid.",
      400
    );
  }

  if (
    containsHeaderControlChars(input.template.subject) ||
    !input.template.subject.trim() ||
    !input.template.html.trim()
  ) {
    throw new EmailDeliveryError(
      "VALIDATION_ERROR",
      "Email template subject and body must be valid.",
      400
    );
  }

  const { readiness, config } = validateEmailConfig(ports.env);
  if (readiness.provider === "disabled") {
    throw new EmailDeliveryError(
      "EMAIL_NOT_CONFIGURED",
      "Transactional email delivery is not configured.",
      503
    );
  }

  if (!config) {
    throw new EmailDeliveryError(
      "EMAIL_CONFIG_INVALID",
      "Transactional email configuration is incomplete or invalid.",
      500
    );
  }

  const fetchImpl = ports.fetchImpl ?? fetch;

  try {
    let messageId: string | null = null;
    if (config.provider === "resend") {
      messageId = await deliverViaResend(config, { ...input, to }, fetchImpl);
    } else if (config.provider === "postmark") {
      messageId = await deliverViaPostmark(config, { ...input, to }, fetchImpl);
    } else {
      messageId = await deliverViaWebhook(config, { ...input, to }, fetchImpl);
    }

    return {
      delivered: true,
      provider: config.provider,
      messageId,
    };
  } catch (err) {
    if (err instanceof EmailDeliveryError) {
      throw err;
    }

    const isTimeout =
      err instanceof Error &&
      (err.name === "TimeoutError" || err.name === "AbortError");
    if (isTimeout) {
      throw new EmailDeliveryError(
        "EMAIL_TIMEOUT",
        "Email delivery provider timed out.",
        504
      );
    }

    const rawMessage =
      err instanceof Error ? redactEmailSecretString(err.message) : "Unknown error";
    console.error("[Quill Email] Delivery error", {
      category: input.category,
      provider: config.provider,
      reason: rawMessage,
    });

    throw new EmailDeliveryError(
      "EMAIL_PROVIDER_ERROR",
      "Unable to deliver email through the configured provider.",
      503
    );
  }
}
