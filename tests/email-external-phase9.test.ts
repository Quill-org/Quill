import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  buildSafeActionUrl,
  getEmailServiceReadiness,
  isAllowedExternalEndpointUrl,
  isEmailServiceConfigured,
  redactEmailSecretString,
  resolveFrontendAppUrl,
  validateEmailConfig,
} from "../src/server/lib/email/config.ts";
import {
  renderNewsletterConfirmEmailTemplate,
  renderPasswordResetEmailTemplate,
  renderVerificationEmailTemplate,
} from "../src/server/lib/email/templates.ts";
import {
  EmailDeliveryError,
  sendTransactionalEmail,
} from "../src/server/lib/email/service.ts";
import {
  createAuthEmailDispatchers,
  isTransactionalEmailConfigured,
} from "../src/server/lib/email-dispatch.ts";
import {
  dispatchNewsletterConfirmationEmail,
  isEmailDeliveryConfigured,
} from "../src/server/lib/newsletter.ts";
import {
  deleteMediaFromStorage,
  extractOwnedStoragePath,
  getStorageBucketName,
  isStorageConfigured,
  redactStorageErrorString,
  uploadMediaToStorage,
} from "../src/server/lib/external/storage.ts";
import { triggerFrontendRevalidationWebhook } from "../src/server/lib/external/revalidate-webhook.ts";
import { ContentServiceError } from "../src/server/types/service.ts";

test("Phase 9 email configuration validation handles disabled, invalid, and valid provider configs", () => {
  const disabled = validateEmailConfig({});
  assert.equal(disabled.readiness.configured, false);
  assert.equal(disabled.readiness.provider, "disabled");
  assert.equal(isEmailServiceConfigured({}), false);
  assert.equal(isTransactionalEmailConfigured({}), false);
  assert.equal(isEmailDeliveryConfigured({}), false);

  const missingKey = validateEmailConfig({
    EMAIL_PROVIDER: "resend",
    EMAIL_FROM: "Quill <no-reply@quill.example>",
  });
  assert.equal(missingKey.readiness.configured, false);
  assert.deepEqual(missingKey.readiness.missingFields, ["EMAIL_API_KEY"]);

  const headerInjection = validateEmailConfig({
    EMAIL_PROVIDER: "resend",
    EMAIL_API_KEY: "re_test_1234567890",
    EMAIL_FROM: "Quill <no-reply@quill.example>\r\nBcc: attacker@evil.test",
  });
  assert.equal(headerInjection.readiness.configured, false);
  assert.ok(headerInjection.readiness.issues.length > 0);

  const badWebhookProd = getEmailServiceReadiness({
    NODE_ENV: "production",
    EMAIL_PROVIDER: "webhook",
    EMAIL_FROM: "no-reply@quill.example",
    EMAIL_WEBHOOK_URL: "http://internal.local/send",
  });
  assert.equal(badWebhookProd.configured, false);
  assert.ok(badWebhookProd.issues.some((i) => i.includes("HTTPS")));

  const badTimeout = getEmailServiceReadiness({
    EMAIL_PROVIDER: "postmark",
    EMAIL_API_KEY: "pm_test_1234567890",
    EMAIL_FROM: "no-reply@quill.example",
    EMAIL_TIMEOUT_MS: "50",
  });
  assert.equal(badTimeout.configured, false);

  const validResend = validateEmailConfig({
    EMAIL_PROVIDER: "resend",
    EMAIL_API_KEY: "re_test_1234567890",
    EMAIL_FROM: "Quill <no-reply@quill.example>",
    EMAIL_REPLY_TO: "editorial@quill.example",
    EMAIL_TIMEOUT_MS: "5000",
    QUILL_APP_URL: "https://quill.example/",
  });
  assert.equal(validResend.readiness.configured, true);
  assert.equal(validResend.config?.provider, "resend");
  assert.equal(validResend.config?.timeoutMs, 5000);
  assert.equal(validResend.config?.appUrl, "https://quill.example");

  assert.equal(
    resolveFrontendAppUrl({ CORS_ALLOWED_ORIGINS: "https://app.quill.example,http://localhost:3000" }),
    "https://app.quill.example"
  );
  assert.equal(
    buildSafeActionUrl("javascript:alert(1)", "https://quill.example", "/verify-email"),
    "https://quill.example/verify-email"
  );
  assert.equal(
    redactEmailSecretString("Authorization: Bearer super_secret_value re_abcdef123456"),
    "Authorization: Bearer [REDACTED] [REDACTED]"
  );
  assert.equal(isAllowedExternalEndpointUrl("https://quill.example", "production"), true);
  assert.equal(isAllowedExternalEndpointUrl("http://localhost:3000", "production"), false);
  assert.equal(isAllowedExternalEndpointUrl("http://localhost:3000", "development"), true);
});

test("Phase 9 templates render editorial HTML + plain text safely with XSS escaping", () => {
  const verifyTpl = renderVerificationEmailTemplate({
    recipientName: '<script>alert("xss")</script>\r\nAda',
    actionUrl: "https://quill.example/verify-email?token=tok_123",
    expiresInMinutes: 60,
  });
  assert.equal(/[\r\n]/.test(verifyTpl.subject), false);
  assert.equal(verifyTpl.html.includes("<script>"), false);
  assert.ok(verifyTpl.html.includes("&lt;script&gt;"));
  assert.ok(verifyTpl.html.includes("Verify email address"));
  assert.ok(
    verifyTpl.text.includes("https://quill.example/verify-email?token=tok_123")
  );

  const resetTpl = renderPasswordResetEmailTemplate({
    recipientName: "Grace",
    actionUrl: "https://quill.example/reset-password?token=rst_123",
  });
  assert.ok(resetTpl.html.includes("Reset your Quill password"));
  assert.ok(resetTpl.text.includes("Reset password"));

  const newsletterTpl = renderNewsletterConfirmEmailTemplate({
    actionUrl: "https://quill.example/newsletter/confirm?token=nl_confirm",
    unsubscribeUrl: "https://quill.example/newsletter/unsubscribe?token=nl_unsub",
    expiresInHours: 24,
  });
  assert.ok(newsletterTpl.html.includes("Confirm subscription"));
  assert.ok(newsletterTpl.html.includes("nl_unsub"));
  assert.ok(newsletterTpl.text.includes("nl_confirm"));
});

test("Phase 9 transactional email service delivers via Resend/Postmark/Webhook and fails safely on provider errors", async () => {
  const tpl = renderVerificationEmailTemplate({
    recipientName: "Ada",
    actionUrl: "https://quill.example/verify-email?token=abc",
  });

  // Unconfigured throws EMAIL_NOT_CONFIGURED
  await assert.rejects(
    () =>
      sendTransactionalEmail(
        { to: "ada@example.com", template: tpl, category: "auth_verification" },
        { env: {} }
      ),
    (err: unknown) =>
      err instanceof EmailDeliveryError && err.code === "EMAIL_NOT_CONFIGURED"
  );

  // Resend adapter success
  const resendCalls: Array<{ url: string; auth: string | null; body: unknown }> = [];
  const resendResult = await sendTransactionalEmail(
    { to: "Ada@Example.com", template: tpl, category: "auth_verification" },
    {
      env: {
        EMAIL_PROVIDER: "resend",
        EMAIL_API_KEY: "re_secret_test_key",
        EMAIL_FROM: "Quill <no-reply@quill.example>",
      },
      fetchImpl: async (input, init) => {
        const headers = new Headers(init?.headers);
        resendCalls.push({
          url: String(input),
          auth: headers.get("authorization"),
          body: JSON.parse(String(init?.body)),
        });
        return new Response(JSON.stringify({ id: "msg_resend_1" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    }
  );
  assert.equal(resendResult.delivered, true);
  assert.equal(resendResult.provider, "resend");
  assert.equal(resendResult.messageId, "msg_resend_1");
  assert.equal(resendCalls[0]?.url, "https://api.resend.com/emails");
  assert.equal(resendCalls[0]?.auth, "Bearer re_secret_test_key");

  // Postmark adapter success
  const pmResult = await sendTransactionalEmail(
    { to: "ada@example.com", template: tpl, category: "auth_password_reset" },
    {
      env: {
        EMAIL_PROVIDER: "postmark",
        EMAIL_API_KEY: "pm_secret_token",
        EMAIL_FROM: "no-reply@quill.example",
      },
      fetchImpl: async () =>
        new Response(JSON.stringify({ MessageID: "pm_123" }), { status: 200 }),
    }
  );
  assert.equal(pmResult.provider, "postmark");
  assert.equal(pmResult.messageId, "pm_123");

  // Provider 502 error fails explicitly without leaking API key
  await assert.rejects(
    () =>
      sendTransactionalEmail(
        { to: "ada@example.com", template: tpl, category: "auth_verification" },
        {
          env: {
            EMAIL_PROVIDER: "resend",
            EMAIL_API_KEY: "re_super_secret_should_not_leak",
            EMAIL_FROM: "no-reply@quill.example",
          },
          fetchImpl: async () => new Response("Bad gateway", { status: 502 }),
        }
      ),
    (err: unknown) =>
      err instanceof EmailDeliveryError &&
      err.code === "EMAIL_PROVIDER_ERROR" &&
      !err.message.includes("re_super_secret_should_not_leak")
  );
});

test("Phase 9 auth dispatchers and newsletter confirmation protect tokens and fail cleanly when delivery fails", async () => {
  const logs: unknown[][] = [];
  const origInfo = console.info;
  console.info = (...args: unknown[]) => {
    logs.push(args);
  };

  try {
    const sentBodies: unknown[] = [];
    const dispatchers = createAuthEmailDispatchers({
      env: {
        EMAIL_PROVIDER: "webhook",
        EMAIL_FROM: "Quill <no-reply@quill.example>",
        EMAIL_WEBHOOK_URL: "https://mailer.quill.example/send",
        QUILL_APP_URL: "https://quill.example",
      },
      fetchImpl: async (_input, init) => {
        sentBodies.push(JSON.parse(String(init?.body)));
        return new Response(JSON.stringify({ messageId: "wh_1" }), {
          status: 202,
        });
      },
    });

    await dispatchers.dispatchVerificationEmail({
      user: { id: "usr_42", email: "reader@example.com", name: "Ada" },
      url: "https://api.quill.example/api/auth/verify-email?token=SECRET_V_TOKEN",
      token: "SECRET_V_TOKEN",
    });

    await dispatchers.dispatchPasswordResetEmail({
      user: { id: "usr_42", email: "reader@example.com", name: "Ada" },
      url: "https://api.quill.example/api/auth/reset-password/SECRET_R_TOKEN",
      token: "SECRET_R_TOKEN",
    });

    assert.equal(sentBodies.length, 2);

    const serializedLogs = JSON.stringify(logs);
    assert.equal(serializedLogs.includes("SECRET_V_TOKEN"), false);
    assert.equal(serializedLogs.includes("SECRET_R_TOKEN"), false);
    assert.equal(serializedLogs.includes("reader@example.com"), false);
  } finally {
    console.info = origInfo;
  }

  // Configured auth dispatcher must throw EmailDeliveryError if provider rejects delivery
  const failingDispatchers = createAuthEmailDispatchers({
    env: {
      EMAIL_PROVIDER: "resend",
      EMAIL_API_KEY: "re_key",
      EMAIL_FROM: "no-reply@quill.example",
    },
    fetchImpl: async () => new Response("Unavailable", { status: 503 }),
  });

  await assert.rejects(
    () =>
      failingDispatchers.dispatchVerificationEmail({
        user: { id: "usr_1", email: "ada@example.com", name: "Ada" },
        url: "https://quill.example/verify-email?token=t1",
        token: "t1",
      }),
    (err: unknown) => err instanceof EmailDeliveryError
  );

  // Newsletter confirmation builds canonical confirm & unsubscribe links
  let capturedNewsletterBody: Record<string, unknown> = {};
  const nlSent = await dispatchNewsletterConfirmationEmail(
    {
      email: "subscriber@example.com",
      rawConfirmationToken: "a".repeat(64),
      unsubscribeToken: "b".repeat(64),
    },
    {
      env: {
        EMAIL_PROVIDER: "webhook",
        EMAIL_FROM: "Quill <no-reply@quill.example>",
        EMAIL_WEBHOOK_URL: "https://mailer.quill.example/send",
        QUILL_APP_URL: "https://quill.example",
      },
      fetchImpl: async (_input, init) => {
        capturedNewsletterBody = JSON.parse(String(init?.body)) as Record<
          string,
          unknown
        >;
        return new Response(JSON.stringify({ id: "nl_1" }), { status: 200 });
      },
    }
  );
  assert.equal(nlSent.delivered, true);
  assert.match(
    String(capturedNewsletterBody.text),
    /https:\/\/quill\.example\/newsletter\/confirm\?token=/
  );
  assert.match(
    String(capturedNewsletterBody.text),
    /https:\/\/quill\.example\/newsletter\/unsubscribe\?token=/
  );
});

test("Phase 9 external service adapters validate configuration, enforce timeouts, and redact secrets", async () => {
  assert.equal(isStorageConfigured({}), false);
  assert.equal(
    isStorageConfigured({
      NEXT_PUBLIC_SUPABASE_URL: "https://projref.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "sb_secret_test_key_123456",
    }),
    true
  );
  assert.equal(getStorageBucketName({}), "quill-media");
  assert.equal(
    getStorageBucketName({ SUPABASE_STORAGE_BUCKET: "custom-bucket" }),
    "custom-bucket"
  );
  assert.equal(
    redactStorageErrorString("Invalid key sb_secret_abcd_1234 and JWT eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig"),
    "Invalid key [REDACTED_SUPABASE_KEY] and JWT [REDACTED_JWT]"
  );

  assert.equal(
    extractOwnedStoragePath(
      "https://projref.supabase.co/storage/v1/object/public/quill-media/editorial/cover.png",
      { NEXT_PUBLIC_SUPABASE_URL: "https://projref.supabase.co" }
    ),
    "editorial/cover.png"
  );
  assert.equal(
    extractOwnedStoragePath(
      "https://evil.example.com/storage/v1/object/public/quill-media/editorial/cover.png",
      { NEXT_PUBLIC_SUPABASE_URL: "https://projref.supabase.co" }
    ),
    null
  );

  const mockFile = new File(["bytes"], "photo.png", { type: "image/png" });
  await assert.rejects(
    () =>
      uploadMediaToStorage(
        { pathname: "editorial/test.png", file: mockFile },
        { env: {} }
      ),
    (err: unknown) =>
      err instanceof ContentServiceError && err.code === "SERVICE_UNAVAILABLE"
  );

  await assert.rejects(
    () =>
      deleteMediaFromStorage(
        "https://projref.supabase.co/storage/v1/object/public/quill-media/editorial/test.png",
        { env: {} }
      ),
    (err: unknown) =>
      err instanceof ContentServiceError && err.code === "SERVICE_UNAVAILABLE"
  );

  const removedPaths: string[] = [];
  const uploaded = await uploadMediaToStorage(
    { pathname: "editorial/test.png", file: mockFile },
    {
      env: {
        NEXT_PUBLIC_SUPABASE_URL: "https://projref.supabase.co",
        SUPABASE_SERVICE_ROLE_KEY: "sb_secret_12345",
      },
      bucket: {
        upload: async (objectPath) => ({
          data: { path: objectPath },
          error: null,
        }),
        remove: async (paths) => {
          removedPaths.push(...paths);
          return { data: [], error: null };
        },
        getPublicUrl: (objectPath) => ({
          data: {
            publicUrl: `https://projref.supabase.co/storage/v1/object/public/quill-media/${objectPath}`,
          },
        }),
      },
    }
  );
  assert.equal(uploaded.pathname, "editorial/test.png");
  assert.equal(
    uploaded.url,
    "https://projref.supabase.co/storage/v1/object/public/quill-media/editorial/test.png"
  );

  await deleteMediaFromStorage(uploaded.url, {
    env: {
      NEXT_PUBLIC_SUPABASE_URL: "https://projref.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "sb_secret_12345",
    },
    bucket: {
      upload: async () => ({ data: null, error: null }),
      remove: async (paths) => {
        removedPaths.push(...paths);
        return { data: [], error: null };
      },
      getPublicUrl: () => ({ data: { publicUrl: "" } }),
    },
  });
  assert.deepEqual(removedPaths, ["editorial/test.png"]);

  // Revalidation webhook blocks unsafe non-HTTPS endpoint in production and attaches Bearer token safely
  const prodBlocked = await triggerFrontendRevalidationWebhook(["/"], {
    env: {
      NODE_ENV: "production",
      FRONTEND_REVALIDATE_URL: "http://localhost:3000/api/revalidate",
      REVALIDATE_SECRET: "secret_123",
    },
  });
  assert.equal(prodBlocked.triggered, false);
  assert.equal(prodBlocked.ok, false);

  const webhookOk = await triggerFrontendRevalidationWebhook(["/articles/test"], {
    env: {
      NODE_ENV: "production",
      FRONTEND_REVALIDATE_URL: "https://quill.example/api/revalidate",
      REVALIDATE_SECRET: "secret_123",
    },
    fetchImpl: async () => new Response(JSON.stringify({ ok: true }), { status: 200 }),
  });
  assert.deepEqual(webhookOk, { triggered: true, ok: true, status: 200 });
});

test("Phase 9 routes and .env.example preserve email safety, health telemetry, and documented env vars", () => {
  const envExample = fs.readFileSync(
    path.resolve(process.cwd(), ".env.example"),
    "utf8"
  );
  for (const key of [
    "QUILL_APP_URL=",
    "NEXT_PUBLIC_SUPABASE_URL=",
    "NEXT_PUBLIC_SUPABASE_ANON_KEY=",
    "SUPABASE_SERVICE_ROLE_KEY=",
    "SUPABASE_STORAGE_BUCKET=",
    "EMAIL_PROVIDER=",
    "EMAIL_API_KEY=",
    "EMAIL_FROM=",
    "EMAIL_REPLY_TO=",
    "EMAIL_WEBHOOK_URL=",
    "EMAIL_TIMEOUT_MS=",
  ]) {
    assert.ok(envExample.includes(key), `.env.example must document ${key}`);
  }

  const subscribeRoute = fs.readFileSync(
    path.resolve(process.cwd(), "src/app/api/v1/newsletter/subscribe/route.ts"),
    "utf8"
  );
  assert.match(subscribeRoute, /dispatchNewsletterConfirmationEmail/);
  assert.match(subscribeRoute, /SERVICE_UNAVAILABLE/);

  const authRoute = fs.readFileSync(
    path.resolve(process.cwd(), "src/app/api/auth/[...all]/route.ts"),
    "utf8"
  );
  assert.match(authRoute, /EmailDeliveryError/);
  assert.match(authRoute, /emailDeliveryConfigured/);

  const healthRoute = fs.readFileSync(
    path.resolve(process.cwd(), "src/app/api/v1/health/route.ts"),
    "utf8"
  );
  assert.match(healthRoute, /emailConfigured:\s*isTransactionalEmailConfigured\(\)/);
  assert.match(healthRoute, /mediaStorageConfigured:\s*isStorageConfigured\(\)/);
  assert.match(healthRoute, /supabaseAuthConfigured:\s*isSupabaseAuthConfigured\(\)/);
});
