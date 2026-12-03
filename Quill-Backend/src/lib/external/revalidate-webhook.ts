import {
  isAllowedExternalEndpointUrl,
  redactEmailSecretString,
} from "../email/config.ts";

export const REVALIDATE_WEBHOOK_TIMEOUT_MS = 5000;

export async function triggerFrontendRevalidationWebhook(
  paths: string[],
  options: {
    env?: Record<string, string | undefined>;
    fetchImpl?: typeof fetch;
  } = {}
): Promise<{ triggered: boolean; ok: boolean; status?: number }> {
  const env = options.env ?? process.env;
  const frontendWebhook = env.FRONTEND_REVALIDATE_URL?.trim() ?? "";
  const secret = env.REVALIDATE_SECRET?.trim() ?? "";

  if (!frontendWebhook || !secret) {
    return { triggered: false, ok: true };
  }

  if (!isAllowedExternalEndpointUrl(frontendWebhook, env.NODE_ENV)) {
    console.warn(
      "[Cache Revalidation] Skipping FRONTEND_REVALIDATE_URL because it is not a valid HTTPS endpoint."
    );
    return { triggered: false, ok: false };
  }

  const fetchImpl = options.fetchImpl ?? fetch;

  try {
    const res = await fetchImpl(frontendWebhook, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${secret}`,
      },
      body: JSON.stringify({ paths }),
      signal: AbortSignal.timeout(REVALIDATE_WEBHOOK_TIMEOUT_MS),
    });

    if (!res.ok) {
      console.warn("[Cache Revalidation] Frontend webhook returned non-2xx.", {
        status: res.status,
      });
      return { triggered: true, ok: false, status: res.status };
    }

    return { triggered: true, ok: true, status: res.status };
  } catch (err) {
    const safeReason =
      err instanceof Error
        ? redactEmailSecretString(err.message)
        : "Unknown webhook failure";
    console.warn("[Cache Revalidation] Frontend webhook failed:", safeReason);
    return { triggered: true, ok: false };
  }
}
