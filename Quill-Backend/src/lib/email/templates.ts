export interface RenderedEmailTemplate {
  subject: string;
  html: string;
  text: string;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function sanitizeHeaderText(value: string): string {
  return value.replace(/[\r\n\0]+/g, " ").trim();
}

function sanitizeHref(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
  } catch {
    // Reject non-URL or relative-unsafe href values
  }
  return "https://quill.example";
}

function renderQuillEditorialEmailLayout(params: {
  eyebrow: string;
  heading: string;
  greeting: string;
  paragraphs: string[];
  ctaLabel: string;
  ctaUrl: string;
  footnote: string;
  secondaryLinkLabel?: string;
  secondaryLinkUrl?: string;
}): { html: string; text: string } {
  const safeEyebrow = escapeHtml(params.eyebrow);
  const safeHeading = escapeHtml(params.heading);
  const safeGreeting = escapeHtml(params.greeting);
  const safeCtaLabel = escapeHtml(params.ctaLabel);
  const safeCtaUrl = sanitizeHref(params.ctaUrl);
  const safeCtaUrlHtml = escapeHtml(safeCtaUrl);
  const safeFootnote = escapeHtml(params.footnote);

  const safeSecondaryUrl = params.secondaryLinkUrl
    ? sanitizeHref(params.secondaryLinkUrl)
    : null;
  const safeSecondaryLabel = params.secondaryLinkLabel
    ? escapeHtml(params.secondaryLinkLabel)
    : null;

  const paragraphsHtml = params.paragraphs
    .map(
      (p) =>
        `<p style="margin:0 0 16px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.65;color:#374151;">${escapeHtml(p)}</p>`
    )
    .join("\n");

  const secondaryHtml =
    safeSecondaryUrl && safeSecondaryLabel
      ? `<p style="margin:12px 0 0 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.5;color:#6B7280;">${safeSecondaryLabel}: <a href="${escapeHtml(safeSecondaryUrl)}" style="color:#2563EB;text-decoration:underline;">${escapeHtml(safeSecondaryUrl)}</a></p>`
      : "";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${safeHeading}</title>
</head>
<body style="margin:0;padding:0;background-color:#FAFAF9;color:#111827;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#FAFAF9;">
    <tr>
      <td align="center" style="padding:36px 16px;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:580px;background-color:#FFFFFF;border:1px solid #E5E7EB;">
          <tr>
            <td style="padding:28px 32px 20px 32px;border-bottom:1px solid #E5E7EB;">
              <p style="margin:0;font-family:Georgia,'Times New Roman',serif;font-size:22px;font-weight:700;letter-spacing:-0.02em;color:#111827;">QUILL</p>
              <p style="margin:8px 0 0 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:11px;font-weight:600;letter-spacing:0.14em;text-transform:uppercase;color:#2563EB;">${safeEyebrow}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px 24px 32px;">
              <h1 style="margin:0 0 18px 0;font-family:Georgia,'Times New Roman',serif;font-size:26px;font-weight:500;line-height:1.25;letter-spacing:-0.02em;color:#111827;">${safeHeading}</h1>
              <p style="margin:0 0 16px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.65;color:#111827;">${safeGreeting}</p>
              ${paragraphsHtml}
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:24px 0 24px 0;">
                <tr>
                  <td style="background-color:#111827;">
                    <a href="${safeCtaUrlHtml}" style="display:inline-block;padding:12px 24px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:14px;font-weight:600;color:#FFFFFF;text-decoration:none;">${safeCtaLabel}</a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 8px 0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.5;color:#6B7280;">If the button above does not work, copy and paste this link into your browser:</p>
              <p style="margin:0;font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:12px;line-height:1.5;word-break:break-all;color:#2563EB;">${safeCtaUrlHtml}</p>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 32px 26px 32px;background-color:#FAFAF9;border-top:1px solid #E5E7EB;">
              <p style="margin:0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;font-size:12px;line-height:1.6;color:#6B7280;">${safeFootnote}</p>
              ${secondaryHtml}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const textLines = [
    `QUILL — ${params.eyebrow}`,
    "",
    params.heading,
    "",
    params.greeting,
    "",
    ...params.paragraphs,
    "",
    `${params.ctaLabel}: ${safeCtaUrl}`,
    "",
    params.footnote,
  ];
  if (safeSecondaryUrl && params.secondaryLinkLabel) {
    textLines.push(`${params.secondaryLinkLabel}: ${safeSecondaryUrl}`);
  }

  return {
    html,
    text: textLines.join("\n"),
  };
}

export function renderVerificationEmailTemplate(params: {
  recipientName?: string | null;
  actionUrl: string;
  expiresInMinutes?: number;
}): RenderedEmailTemplate {
  const cleanName = sanitizeHeaderText(params.recipientName || "");
  const greeting = cleanName ? `Hello ${cleanName},` : "Hello,";
  const expires = params.expiresInMinutes ?? 60;

  const rendered = renderQuillEditorialEmailLayout({
    eyebrow: "Account Verification",
    heading: "Verify your Quill email address",
    greeting,
    paragraphs: [
      "Confirm your email address to activate your Quill account. Email verification is required before signing in.",
      `For security, this verification link expires in ${expires} minutes and can only be used once.`,
    ],
    ctaLabel: "Verify email address",
    ctaUrl: params.actionUrl,
    footnote:
      "If you did not create a Quill account, you can safely ignore this message.",
  });

  return {
    subject: sanitizeHeaderText("Verify your email address for Quill"),
    ...rendered,
  };
}

export function renderPasswordResetEmailTemplate(params: {
  recipientName?: string | null;
  actionUrl: string;
  expiresInMinutes?: number;
}): RenderedEmailTemplate {
  const cleanName = sanitizeHeaderText(params.recipientName || "");
  const greeting = cleanName ? `Hello ${cleanName},` : "Hello,";
  const expires = params.expiresInMinutes ?? 60;

  const rendered = renderQuillEditorialEmailLayout({
    eyebrow: "Password Recovery",
    heading: "Reset your Quill password",
    greeting,
    paragraphs: [
      "We received a request to reset the password on your Quill account.",
      `This recovery link expires in ${expires} minutes. Completing a password reset signs out active sessions on your account.`,
    ],
    ctaLabel: "Reset password",
    ctaUrl: params.actionUrl,
    footnote:
      "If you did not request a password reset, you can ignore this email; your current password will remain unchanged.",
  });

  return {
    subject: sanitizeHeaderText("Reset your Quill password"),
    ...rendered,
  };
}

export function renderNewsletterConfirmEmailTemplate(params: {
  actionUrl: string;
  unsubscribeUrl?: string;
  expiresInHours?: number;
}): RenderedEmailTemplate {
  const expires = params.expiresInHours ?? 24;

  const rendered = renderQuillEditorialEmailLayout({
    eyebrow: "Editorial Briefing",
    heading: "Confirm your Quill briefing subscription",
    greeting: "Hello,",
    paragraphs: [
      "Confirm your subscription to receive Quill editorial dispatches and verified opportunity deadline alerts.",
      `This confirmation link expires in ${expires} hours and activates only after you confirm.`,
    ],
    ctaLabel: "Confirm subscription",
    ctaUrl: params.actionUrl,
    footnote:
      "If you did not request to subscribe to Quill briefings, ignore this message and your email will not be activated.",
    secondaryLinkLabel: params.unsubscribeUrl
      ? "Unsubscribe at any time"
      : undefined,
    secondaryLinkUrl: params.unsubscribeUrl,
  });

  return {
    subject: sanitizeHeaderText("Confirm your Quill briefing subscription"),
    ...rendered,
  };
}
