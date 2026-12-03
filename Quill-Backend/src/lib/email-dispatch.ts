import {
  buildSafeActionUrl,
  isEmailServiceConfigured,
  resolveFrontendAppUrl,
  validateEmailConfig,
} from "./email/config.ts";
import {
  EmailDeliveryError,
  sendTransactionalEmail,
  type EmailDeliveryPorts,
} from "./email/service.ts";
import {
  renderPasswordResetEmailTemplate,
  renderVerificationEmailTemplate,
} from "./email/templates.ts";

export interface AuthEmailDispatchPayload {
  user: { id: string; email: string; name: string };
  url: string;
  token: string;
}

/**
 * Reports whether an active transactional email provider (`resend`, `postmark`,
 * or `webhook`) is fully configured and validated via environment variables.
 */
export function isTransactionalEmailConfigured(
  env: Record<string, string | undefined> = process.env
): boolean {
  return isEmailServiceConfigured(env);
}

export function createAuthEmailDispatchers(ports: EmailDeliveryPorts = {}) {
  async function dispatchVerificationEmailWithPorts(
    data: AuthEmailDispatchPayload,
    _request?: Request
  ): Promise<void> {
    void data.token;
    void _request;

    const { readiness } = validateEmailConfig(ports.env);
    if (readiness.provider === "disabled") {
      console.info(
        "[Auth Email] Verification email delivery skipped: transactional email provider is disabled.",
        { userId: data.user.id }
      );
      return;
    }

    if (!readiness.configured) {
      console.error(
        "[Auth Email] Verification email failed: email provider configuration is incomplete.",
        {
          userId: data.user.id,
          provider: readiness.provider,
          missingFields: readiness.missingFields,
        }
      );
      throw new EmailDeliveryError(
        "EMAIL_CONFIG_INVALID",
        "Verification email service is misconfigured on the server.",
        503
      );
    }

    const appUrl = resolveFrontendAppUrl(ports.env);
    const safeUrl = buildSafeActionUrl(data.url, appUrl, "/verify-email");
    const template = renderVerificationEmailTemplate({
      recipientName: data.user.name,
      actionUrl: safeUrl,
      expiresInMinutes: 60,
    });

    const result = await sendTransactionalEmail(
      {
        to: data.user.email,
        template,
        category: "auth_verification",
      },
      ports
    );

    console.info("[Auth Email] Verification email dispatched.", {
      userId: data.user.id,
      provider: result.provider,
      messageId: result.messageId,
    });
  }

  async function dispatchPasswordResetEmailWithPorts(
    data: AuthEmailDispatchPayload,
    _request?: Request
  ): Promise<void> {
    void data.token;
    void _request;

    const { readiness } = validateEmailConfig(ports.env);
    if (readiness.provider === "disabled") {
      console.info(
        "[Auth Email] Password reset email delivery skipped: transactional email provider is disabled.",
        { userId: data.user.id }
      );
      return;
    }

    if (!readiness.configured) {
      console.error(
        "[Auth Email] Password reset email failed: email provider configuration is incomplete.",
        {
          userId: data.user.id,
          provider: readiness.provider,
          missingFields: readiness.missingFields,
        }
      );
      throw new EmailDeliveryError(
        "EMAIL_CONFIG_INVALID",
        "Password reset email service is misconfigured on the server.",
        503
      );
    }

    const appUrl = resolveFrontendAppUrl(ports.env);
    const safeUrl = buildSafeActionUrl(data.url, appUrl, "/reset-password");
    const template = renderPasswordResetEmailTemplate({
      recipientName: data.user.name,
      actionUrl: safeUrl,
      expiresInMinutes: 60,
    });

    const result = await sendTransactionalEmail(
      {
        to: data.user.email,
        template,
        category: "auth_password_reset",
      },
      ports
    );

    console.info("[Auth Email] Password reset email dispatched.", {
      userId: data.user.id,
      provider: result.provider,
      messageId: result.messageId,
    });
  }

  return {
    dispatchVerificationEmail: dispatchVerificationEmailWithPorts,
    dispatchPasswordResetEmail: dispatchPasswordResetEmailWithPorts,
  };
}

const defaultDispatchers = createAuthEmailDispatchers();

export const dispatchVerificationEmail =
  defaultDispatchers.dispatchVerificationEmail;

export const dispatchPasswordResetEmail =
  defaultDispatchers.dispatchPasswordResetEmail;
