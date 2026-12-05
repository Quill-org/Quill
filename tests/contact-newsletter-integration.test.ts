import test from "node:test";
import assert from "node:assert/strict";

import {
  mapBackendContactResponse,
  mapBackendNewsletterResponse,
  toSafeContactErrorMessage,
  toSafeNewsletterErrorMessage,
  validateContactInput,
  validateNewsletterInput,
} from "../src/lib/api/contact-newsletter.ts";
import { isApiError } from "../src/lib/api/errors.ts";
import { createApiContentProvider } from "../src/services/providers/apiProvider.ts";
import { selectContentProvider } from "../src/services/providers/selector.ts";
import type { ContentProvider } from "../src/services/providers/types.ts";

function jsonEnvelope(data: unknown, status = 200): Response {
  return new Response(JSON.stringify({ ok: true, data }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("contact input validation enforces backend length/email rules and normalizes payload", () => {
  const valid = validateContactInput({
    name: "  Ada Lovelace ",
    email: " Ada@Example.COM ",
    subject: " Editorial Tip ",
    message: "Detailed background context for the energy report.",
  });
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.data, {
    name: "Ada Lovelace",
    email: "ada@example.com",
    subject: "Editorial Tip",
    message: "Detailed background context for the energy report.",
  });

  const invalid = validateContactInput({
    name: "A",
    email: "not-an-email",
    subject: "Hi",
    message: "Short",
  });
  assert.equal(invalid.valid, false);
  assert.ok(invalid.fieldErrors.name);
  assert.ok(invalid.fieldErrors.email);
  assert.ok(invalid.fieldErrors.subject);
  assert.ok(invalid.fieldErrors.message);
});

test("apiContentProvider.submitContactMessage posts to /api/v1/contact and maps 201 confirmation", async () => {
  const captured: Array<{
    url: string;
    method?: string;
    body?: string;
    credentials?: RequestCredentials;
  }> = [];

  const provider = createApiContentProvider({
    baseUrl: "http://localhost:4000",
    fetchImpl: async (input, init) => {
      captured.push({
        url: String(input),
        method: init?.method,
        body: typeof init?.body === "string" ? init.body : undefined,
        credentials: init?.credentials,
      });
      return jsonEnvelope(
        {
          id: "msg_123",
          message: "Your message has been delivered to the Quill editorial desk.",
        },
        201
      );
    },
  });

  const result = await provider.submitContactMessage({
    name: "Ngozi Adeyemi",
    email: "Ngozi@Example.com",
    subject: "Correction Notice",
    message: "Please review the date referenced in section two.",
  });

  assert.equal(captured.length, 1);
  assert.equal(captured[0].url, "http://localhost:4000/api/v1/contact");
  assert.equal(captured[0].method, "POST");
  assert.equal(captured[0].credentials, "include");
  assert.deepEqual(JSON.parse(captured[0].body ?? "{}"), {
    name: "Ngozi Adeyemi",
    email: "ngozi@example.com",
    subject: "Correction Notice",
    message: "Please review the date referenced in section two.",
  });
  assert.equal(result.id, "msg_123");
  assert.equal(
    result.message,
    "Your message has been delivered to the Quill editorial desk."
  );

  // Client validation prevents bad network submissions
  await assert.rejects(
    () =>
      provider.submitContactMessage({
        name: "N",
        email: "bad",
        subject: "x",
        message: "short",
      }),
    (err: unknown) => isApiError(err) && err.code === "VALIDATION_ERROR"
  );
  assert.equal(captured.length, 1);
});

test("contact API errors and malformed responses fail cleanly without mock fallback", async () => {
  assert.throws(
    () => mapBackendContactResponse({ id: "msg_1" }),
    (err: unknown) => isApiError(err) && err.code === "INVALID_RESPONSE"
  );

  let mockCalled = false;
  const spyMock = {
    name: "mock",
    async submitContactMessage() {
      mockCalled = true;
      return { id: "mock", message: "mock", isMockPreview: true };
    },
  } as unknown as ContentProvider;

  const rateLimitedProvider = createApiContentProvider({
    baseUrl: "http://localhost:4000",
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          ok: false,
          error: {
            code: "RATE_LIMITED",
            message: "Too many messages sent recently.",
          },
        }),
        { status: 429, headers: { "Content-Type": "application/json" } }
      ),
  });

  const selected = selectContentProvider({
    dataSource: "api",
    apiUrl: "http://localhost:4000",
    mockProvider: spyMock,
    apiProvider: rateLimitedProvider,
  });

  await assert.rejects(
    () =>
      selected.submitContactMessage({
        name: "Reader",
        email: "reader@example.com",
        subject: "Inquiry",
        message: "Valid inquiry message with sufficient length.",
      }),
    (err: unknown) =>
      isApiError(err) && err.code === "RATE_LIMITED" && err.status === 429
  );
  assert.equal(mockCalled, false);

  const safeMsg = toSafeContactErrorMessage({
    code: "INTERNAL_ERROR",
    message: "Postgres error at postgresql://secret@db",
  });
  assert.equal(safeMsg.includes("postgresql"), false);
});

test("newsletter validation and POST /api/v1/newsletter/subscribe handle pending verification and duplicate emails safely", async () => {
  assert.equal(validateNewsletterInput({ email: "invalid" }).valid, false);
  const validEmail = validateNewsletterInput({ email: " Reader@Example.COM " });
  assert.equal(validEmail.valid, true);
  assert.equal(validEmail.data?.email, "reader@example.com");

  const capturedBodies: string[] = [];
  let callIndex = 0;

  const provider = createApiContentProvider({
    baseUrl: "http://localhost:4000",
    fetchImpl: async (_input, init) => {
      capturedBodies.push(String(init?.body ?? ""));
      callIndex += 1;
      if (callIndex === 1) {
        return jsonEnvelope(
          {
            accepted: true,
            status: "pending_verification",
            emailDeliveryConfigured: false,
            message:
              "Subscription recorded as pending verification. Email confirmation delivery will be enabled once the transactional email provider is configured.",
          },
          202
        );
      }
      // Duplicate / already active subscriber returns same safe pending_verification response
      return jsonEnvelope(
        {
          accepted: true,
          status: "pending_verification",
          emailDeliveryConfigured: true,
          message:
            "If this email address is eligible, a confirmation link must be verified from your inbox before briefings begin.",
        },
        202
      );
    },
  });

  const first = await provider.subscribeNewsletter({
    email: "Subscriber@Example.com",
  });
  assert.equal(
    capturedBodies[0],
    JSON.stringify({ email: "subscriber@example.com" })
  );
  assert.equal(first.accepted, true);
  assert.equal(first.status, "pending_verification");
  assert.equal(first.emailDeliveryConfigured, false);

  const duplicate = await provider.subscribeNewsletter({
    email: "Subscriber@Example.com",
  });
  assert.equal(duplicate.status, "pending_verification");
  assert.equal(duplicate.emailDeliveryConfigured, true);

  // Reject malformed backend response pretending active without verification flow
  assert.throws(
    () =>
      mapBackendNewsletterResponse({
        accepted: true,
        status: "active",
        emailDeliveryConfigured: true,
        message: "ok",
      }),
    (err: unknown) => isApiError(err) && err.code === "INVALID_RESPONSE"
  );
});

test("newsletter errors propagate without mock fallback and mock provider validates locally", async () => {
  let mockContactCalled = false;
  let mockNewsletterCalled = false;
  const spyMock = {
    name: "mock",
    async submitContactMessage() {
      mockContactCalled = true;
      return { id: "mock", message: "ok", isMockPreview: true };
    },
    async subscribeNewsletter() {
      mockNewsletterCalled = true;
      return {
        accepted: true,
        status: "pending_verification" as const,
        emailDeliveryConfigured: false,
        message: "ok",
        isMockPreview: true,
      };
    },
  } as unknown as ContentProvider;

  const errorProvider = createApiContentProvider({
    baseUrl: "http://localhost:4000",
    fetchImpl: async () =>
      new Response(
        JSON.stringify({
          ok: false,
          error: {
            code: "RATE_LIMITED",
            message: "Too many subscription attempts.",
          },
        }),
        { status: 429, headers: { "Content-Type": "application/json" } }
      ),
  });

  const apiSelected = selectContentProvider({
    dataSource: "api",
    apiUrl: "http://localhost:4000",
    mockProvider: spyMock,
    apiProvider: errorProvider,
  });

  await assert.rejects(
    () => apiSelected.subscribeNewsletter({ email: "reader@example.com" }),
    (err: unknown) =>
      isApiError(err) && err.code === "RATE_LIMITED" && err.status === 429
  );
  assert.equal(mockNewsletterCalled, false);

  const safeMsg = toSafeNewsletterErrorMessage({
    code: "NETWORK_ERROR",
    message: "Failed hitting http://internal:4000/api/v1/newsletter/subscribe",
  });
  assert.equal(safeMsg.includes("internal:4000"), false);

  // Mock selection continues working cleanly
  const mockSelected = selectContentProvider({
    dataSource: "mock",
    apiUrl: undefined,
    mockProvider: spyMock,
    apiProvider: errorProvider,
  });
  await mockSelected.submitContactMessage({
    name: "Ada",
    email: "ada@example.com",
    subject: "Tip",
    message: "Valid message body over ten chars.",
  });
  await mockSelected.subscribeNewsletter({ email: "ada@example.com" });
  assert.equal(mockContactCalled, true);
  assert.equal(mockNewsletterCalled, true);
});
