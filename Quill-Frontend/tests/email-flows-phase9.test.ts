import test from "node:test";
import assert from "node:assert/strict";

import {
  confirmNewsletterSubscription,
  createApiClient,
  isApiError,
  toSafeNewsletterErrorMessage,
  toSafeNewsletterTokenActionErrorMessage,
  unsubscribeNewsletter,
  validateNewsletterToken,
} from "../src/lib/api/index.ts";
import {
  createQuillAuthClient,
  toSafeAuthErrorMessage,
} from "../src/lib/auth/index.ts";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("Phase 9 auth client surfaces backend emailDeliveryConfigured state and 503 delivery failures cleanly", async () => {
  const configuredHttp = createApiClient({
    baseUrl: "http://localhost:4000",
    fetchImpl: async (input) => {
      const url = String(input);
      if (url.endsWith("/api/auth/sign-up/email")) {
        return jsonResponse({
          token: null,
          emailDeliveryConfigured: true,
          user: {
            id: "usr_1",
            name: "Ada Lovelace",
            email: "ada@example.com",
            emailVerified: false,
            role: "reader",
            image: null,
          },
        });
      }
      if (url.endsWith("/api/auth/send-verification-email")) {
        return jsonResponse({ status: true, emailDeliveryConfigured: true });
      }
      if (url.endsWith("/api/auth/request-password-reset")) {
        return jsonResponse({ status: true, emailDeliveryConfigured: true });
      }
      return jsonResponse({ code: "NOT_FOUND", message: "Unknown" }, 404);
    },
  });

  const client = createQuillAuthClient({
    http: configuredHttp,
    resolveDataSource: () => "api",
  });

  const signUp = await client.signUpReader({
    name: "Ada Lovelace",
    email: "ada@example.com",
    password: "StrongPassword123!",
    confirmPassword: "StrongPassword123!",
  });
  assert.equal(signUp.emailDeliveryConfigured, true);
  assert.match(signUp.message, /check your inbox/i);

  const resend = await client.sendVerificationEmail({ email: "ada@example.com" });
  assert.equal(resend.emailDeliveryConfigured, true);
  assert.match(resend.message, /has been sent/i);

  const resetReq = await client.requestPasswordReset({ email: "ada@example.com" });
  assert.equal(resetReq.emailDeliveryConfigured, true);
  assert.match(resetReq.message, /password reset instructions have been sent/i);

  // Delivery outage (503 EMAIL_DELIVERY_FAILED) must NOT claim success
  const failingHttp = createApiClient({
    baseUrl: "http://localhost:4000",
    fetchImpl: async () =>
      jsonResponse(
        {
          code: "EMAIL_DELIVERY_FAILED",
          message: "Unable to deliver email right now.",
        },
        503
      ),
  });
  const failingClient = createQuillAuthClient({
    http: failingHttp,
    resolveDataSource: () => "api",
  });

  await assert.rejects(
    () => failingClient.requestPasswordReset({ email: "ada@example.com" }),
    (err: unknown) =>
      isApiError(err) &&
      err.status === 503 &&
      toSafeAuthErrorMessage(err, "reset").includes("temporarily unavailable")
  );
});

test("Phase 9 newsletter confirmation and unsubscribe handle valid tokens, expired/consumed tokens, and mock isolation", async () => {
  assert.equal(validateNewsletterToken("").valid, false);
  assert.equal(validateNewsletterToken("short-token").valid, false);
  const validHexToken = "a".repeat(64);
  assert.equal(validateNewsletterToken(validHexToken).valid, true);

  const http = createApiClient({
    baseUrl: "http://localhost:4000",
    fetchImpl: async (input, init) => {
      const url = String(input);
      const body = JSON.parse(String(init?.body)) as { token?: string };

      if (url.endsWith("/api/v1/newsletter/confirm")) {
        if (body.token === validHexToken) {
          return jsonResponse({
            ok: true,
            data: { status: "active", email: "reader@example.com" },
          });
        }
        return jsonResponse(
          {
            ok: false,
            error: {
              code: "NOT_FOUND",
              message: "Invalid or expired confirmation link.",
            },
          },
          404
        );
      }

      if (url.endsWith("/api/v1/newsletter/unsubscribe")) {
        return jsonResponse({
          ok: true,
          data: { status: "unsubscribed", email: "reader@example.com" },
        });
      }

      return jsonResponse({ ok: false, error: { code: "NOT_FOUND", message: "Not found" } }, 404);
    },
  });

  const confirmed = await confirmNewsletterSubscription(validHexToken, {
    http,
    resolveDataSource: () => "api",
  });
  assert.equal(confirmed.status, "active");
  assert.equal(confirmed.email, "reader@example.com");

  await assert.rejects(
    () =>
      confirmNewsletterSubscription("f".repeat(64), {
        http,
        resolveDataSource: () => "api",
      }),
    (err: unknown) =>
      isApiError(err) &&
      err.status === 404 &&
      toSafeNewsletterTokenActionErrorMessage(err, "confirm").includes("expired")
  );

  const unsubscribed = await unsubscribeNewsletter("b".repeat(64), {
    http,
    resolveDataSource: () => "api",
  });
  assert.equal(unsubscribed.status, "unsubscribed");

  // Mock mode fails safely instead of claiming backend confirmation
  await assert.rejects(
    () =>
      confirmNewsletterSubscription(validHexToken, {
        resolveDataSource: () => "mock",
      }),
    (err: unknown) => err instanceof Error && isApiError(err) && err.code === "INVALID_TOKEN"
  );

  assert.match(
    toSafeNewsletterErrorMessage({ code: "SERVICE_UNAVAILABLE" }),
    /could not be delivered/i
  );
});
