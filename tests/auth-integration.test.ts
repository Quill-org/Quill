import test from "node:test";
import assert from "node:assert/strict";

import { createApiClient, isApiError } from "../src/lib/api/index.ts";
import {
  createQuillAuthClient,
  isEmailNotVerifiedError,
  isSuspendedAccountError,
  sanitizeRedirectPath,
  toSafeAuthErrorMessage,
  validatePasswordChangeInput,
  validatePasswordResetInput,
  validateProfileUpdateInput,
  validateSignInInput,
  validateSignUpInput,
} from "../src/lib/auth/index.ts";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function envelope(data: unknown, status = 200): Response {
  return jsonResponse({ ok: true, data }, status);
}

test("sanitizeRedirectPath allows internal paths and rejects open redirects and obfuscated schemes", () => {
  assert.equal(sanitizeRedirectPath("/account"), "/account");
  assert.equal(sanitizeRedirectPath("/news?region=africa#top"), "/news?region=africa#top");
  assert.equal(sanitizeRedirectPath(undefined, "/account"), "/account");
  assert.equal(sanitizeRedirectPath("", "/account"), "/account");
  assert.equal(sanitizeRedirectPath("https://evil.example.com/steal", "/account"), "/account");
  assert.equal(sanitizeRedirectPath("//evil.example.com/steal", "/account"), "/account");
  assert.equal(sanitizeRedirectPath("/\\evil.example.com", "/account"), "/account");
  assert.equal(sanitizeRedirectPath("javascript:alert(1)", "/account"), "/account");
  assert.equal(sanitizeRedirectPath("/account\nSet-Cookie:x=y", "/account"), "/account");
});

test("sign-up validation mirrors backend auth rules and blocks privileged role assignment", () => {
  const valid = validateSignUpInput({
    name: "  Ada Lovelace ",
    email: " Ada@Example.COM ",
    password: "StrongPassword123!",
    confirmPassword: "StrongPassword123!",
  });
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.data, {
    name: "Ada Lovelace",
    email: "ada@example.com",
    password: "StrongPassword123!",
  });

  // Never allow client-supplied privileged fields
  const withRole = validateSignUpInput({
    name: "Ada Lovelace",
    email: "ada@example.com",
    password: "StrongPassword123!",
    role: "admin",
  } as unknown as Parameters<typeof validateSignUpInput>[0]);
  assert.equal(withRole.valid, false);
  assert.match(withRole.message || "", /Privileged account fields/i);

  const weakWhitespace = validateSignUpInput({
    name: "Ada",
    email: "ada@example.com",
    password: "        abc   ",
  });
  assert.equal(weakWhitespace.valid, false);
  assert.match(weakWhitespace.fieldErrors.password || "", /whitespace/i);

  const mismatched = validateSignUpInput({
    name: "Ada",
    email: "ada@example.com",
    password: "StrongPassword123!",
    confirmPassword: "DifferentPassword123!",
  });
  assert.equal(mismatched.valid, false);
  assert.equal(mismatched.fieldErrors.confirmPassword, "Passwords do not match.");

  const badImage = validateSignUpInput({
    name: "Ada",
    email: "ada@example.com",
    password: "StrongPassword123!",
    image: "javascript:alert(1)",
  });
  assert.equal(badImage.valid, false);
  assert.match(badImage.fieldErrors.image || "", /http:\/\/ or https:\/\//i);
});

test("signUpReader posts clean reader registration to /api/auth/sign-up/email with credentials included", async () => {
  const calls: Array<{ url: string; method: string; credentials?: string; body: unknown }> = [];

  const http = createApiClient({
    baseUrl: "http://localhost:4000",
    fetchImpl: async (input, init) => {
      calls.push({
        url: String(input),
        method: init?.method || "GET",
        credentials: init?.credentials,
        body: init?.body ? JSON.parse(String(init.body)) : null,
      });

      return jsonResponse({
        token: null,
        user: {
          id: "usr_1",
          name: "Ada Lovelace",
          email: "ada@example.com",
          emailVerified: false,
          role: "reader",
          image: null,
        },
      });
    },
  });

  const client = createQuillAuthClient({
    http,
    resolveDataSource: () => "api",
  });

  const result = await client.signUpReader({
    name: " Ada Lovelace ",
    email: "Ada@Example.COM",
    password: "StrongPassword123!",
    confirmPassword: "StrongPassword123!",
    callbackURL: "http://localhost:3000/verify-email",
  });

  assert.equal(calls.length, 1);
  assert.equal(calls[0]?.url, "http://localhost:4000/api/auth/sign-up/email");
  assert.equal(calls[0]?.method, "POST");
  assert.equal(calls[0]?.credentials, "include");
  assert.deepEqual(calls[0]?.body, {
    name: "Ada Lovelace",
    email: "ada@example.com",
    password: "StrongPassword123!",
    callbackURL: "http://localhost:3000/verify-email",
  });

  assert.equal(result.user.role, "reader");
  assert.equal(result.user.emailVerified, false);
  assert.equal(result.requiresEmailVerification, true);
  assert.equal(result.emailDeliveryConfigured, false);
});

test("signInReader, getSession, and signOutReader handle Better Auth sessions and errors accurately", async () => {
  const calls: Array<{ url: string; method: string; credentials?: string }> = [];

  const http = createApiClient({
    baseUrl: "http://localhost:4000",
    fetchImpl: async (input, init) => {
      const url = String(input);
      calls.push({ url, method: init?.method || "GET", credentials: init?.credentials });

      if (url.endsWith("/api/auth/sign-in/email")) {
        const body = JSON.parse(String(init?.body)) as { email: string; password: string };
        if (body.email === "unverified@example.com") {
          return jsonResponse(
            { code: "EMAIL_NOT_VERIFIED", message: "Email not verified." },
            403
          );
        }
        if (body.email === "banned@example.com") {
          return jsonResponse(
            { code: "USER_BANNED", message: "Account access is suspended." },
            403
          );
        }
        return jsonResponse({
          redirect: false,
          token: "opaque_token_cookie_managed",
          user: {
            id: "usr_reader",
            name: "Grace Hopper",
            email: body.email,
            emailVerified: true,
            role: "reader",
            image: null,
          },
        });
      }

      if (url.includes("/api/auth/get-session")) {
        if (url.includes("disableCookieCache=true")) {
          return jsonResponse({
            session: {
              id: "sess_1",
              expiresAt: "2026-12-10T00:00:00.000Z",
            },
            user: {
              id: "usr_reader",
              name: "Grace Hopper",
              email: "grace@example.com",
              emailVerified: true,
              role: "reader",
              image: null,
            },
          });
        }
        return jsonResponse(null);
      }

      if (url.endsWith("/api/auth/sign-out")) {
        return jsonResponse({ success: true });
      }

      return jsonResponse({ code: "NOT_FOUND", message: "Unknown endpoint" }, 404);
    },
  });

  const client = createQuillAuthClient({
    http,
    resolveDataSource: () => "api",
  });

  // Unauthenticated null response maps cleanly without errors
  const emptySession = await client.getSession();
  assert.equal(emptySession.authenticated, false);
  assert.equal(emptySession.user, null);

  // Valid sign-in + authoritative session fetch
  const signedIn = await client.signInReader({
    email: "grace@example.com",
    password: "StrongPassword123!",
  });
  assert.equal(signedIn.user.email, "grace@example.com");
  assert.equal(signedIn.user.role, "reader");

  const activeSession = await client.getSession({ disableCookieCache: true });
  assert.equal(activeSession.authenticated, true);
  assert.equal(activeSession.session?.id, "sess_1");

  // Unverified email rejection
  await assert.rejects(
    () =>
      client.signInReader({
        email: "unverified@example.com",
        password: "StrongPassword123!",
      }),
    (err: unknown) =>
      isEmailNotVerifiedError(err) &&
      toSafeAuthErrorMessage(err, "sign-in").includes("verify your email")
  );

  // Banned/suspended rejection
  await assert.rejects(
    () =>
      client.signInReader({
        email: "banned@example.com",
        password: "StrongPassword123!",
      }),
    (err: unknown) =>
      isSuspendedAccountError(err) &&
      toSafeAuthErrorMessage(err, "sign-in").includes("suspended")
  );

  await client.signOutReader();
  assert.ok(calls.every((c) => c.credentials === "include"));
});

test("account endpoints retrieve profile, update name/image, list & revoke sessions, and rotate password", async () => {
  const requests: Array<{ url: string; method: string; body?: unknown }> = [];

  const http = createApiClient({
    baseUrl: "http://localhost:4000",
    fetchImpl: async (input, init) => {
      const url = String(input);
      const method = init?.method || "GET";
      const body = init?.body ? JSON.parse(String(init.body)) : undefined;
      requests.push({ url, method, body });

      if (url.endsWith("/api/v1/account") && method === "GET") {
        return envelope({
          user: {
            id: "usr_1",
            name: "Ada Lovelace",
            email: "ada@example.com",
            emailVerified: true,
            image: null,
            role: "reader",
            permissions: ["account:read_own", "account:update_own", "session:manage_own"],
            createdAt: "2026-11-01T00:00:00.000Z",
            updatedAt: "2026-11-01T00:00:00.000Z",
          },
          providers: [
            {
              id: "acc_1",
              providerId: "credential",
              hasPassword: true,
              linkedAt: "2026-11-01T00:00:00.000Z",
            },
          ],
          currentSession: {
            id: "sess_curr",
            ipAddress: "127.0.0.1",
            userAgent: "Mozilla/5.0",
            createdAt: "2026-12-01T00:00:00.000Z",
            expiresAt: "2026-12-08T00:00:00.000Z",
          },
        });
      }

      if (url.endsWith("/api/v1/account") && method === "PATCH") {
        return envelope({
          id: "usr_1",
          name: "Ada King",
          email: "ada@example.com",
          emailVerified: true,
          image: "https://cdn.example.com/ada.jpg",
          role: "reader",
          permissions: ["account:read_own", "account:update_own", "session:manage_own"],
          createdAt: "2026-11-01T00:00:00.000Z",
          updatedAt: "2026-12-02T00:00:00.000Z",
        });
      }

      if (url.endsWith("/api/v1/account/sessions") && method === "GET") {
        return envelope({
          sessions: [
            {
              id: "sess_curr",
              isCurrent: true,
              ipAddress: "127.0.0.1",
              userAgent: "Chrome Desktop",
              createdAt: "2026-12-01T00:00:00.000Z",
              updatedAt: "2026-12-01T12:00:00.000Z",
              expiresAt: "2026-12-08T00:00:00.000Z",
            },
            {
              id: "sess_other",
              isCurrent: false,
              ipAddress: "10.0.0.2",
              userAgent: "Mobile Safari",
              createdAt: "2026-11-28T00:00:00.000Z",
              updatedAt: "2026-11-29T00:00:00.000Z",
              expiresAt: "2026-12-05T00:00:00.000Z",
            },
          ],
        });
      }

      if (url.includes("/api/v1/account/sessions?") && method === "DELETE") {
        return envelope({
          revokedCount: 1,
          revokedCurrentSession: url.includes("scope=all"),
        });
      }

      if (url.endsWith("/api/v1/account/password") && method === "POST") {
        return envelope({
          passwordUpdated: true,
          revokedOtherSessions: true,
        });
      }

      return jsonResponse({ ok: false, error: { code: "NOT_FOUND", message: "Not found" } }, 404);
    },
  });

  const client = createQuillAuthClient({
    http,
    resolveDataSource: () => "api",
  });

  const account = await client.getAccountProfile();
  assert.equal(account.user.name, "Ada Lovelace");
  assert.equal(account.providers[0]?.hasPassword, true);

  const updated = await client.updateAccountProfile({
    name: " Ada King ",
    image: " https://cdn.example.com/ada.jpg ",
  });
  assert.equal(updated.name, "Ada King");
  assert.equal(updated.image, "https://cdn.example.com/ada.jpg");

  // Validate client guards block forbidden fields on profile & sign-in
  const forbiddenProfile = validateProfileUpdateInput({
    name: "Ada",
    role: "admin",
  } as unknown as Parameters<typeof validateProfileUpdateInput>[0]);
  assert.equal(forbiddenProfile.valid, false);

  const sessions = await client.listAccountSessions();
  assert.equal(sessions.length, 2);
  assert.equal(sessions[0]?.isCurrent, true);

  const revokeOthers = await client.revokeAccountSession({ scope: "others" });
  assert.equal(revokeOthers.revokedCount, 1);
  assert.equal(revokeOthers.revokedCurrentSession, false);

  const pwResult = await client.changeAccountPassword({
    currentPassword: "OldPassword123!",
    newPassword: "NewStrongPassword123!",
    confirmNewPassword: "NewStrongPassword123!",
    revokeOtherSessions: true,
  });
  assert.equal(pwResult.passwordUpdated, true);
  assert.equal(pwResult.revokedOtherSessions, true);

  // Confirm password validation catches same password
  const samePw = validatePasswordChangeInput({
    currentPassword: "SamePassword123!",
    newPassword: "SamePassword123!",
  });
  assert.equal(samePw.valid, false);

  assert.equal(
    requests.some((r) => r.url.endsWith("/api/v1/account/sessions?scope=others")),
    true
  );
});

test("verification and password reset flows call backend endpoints cleanly and mask token errors", async () => {
  const seenUrls: string[] = [];

  const http = createApiClient({
    baseUrl: "http://localhost:4000",
    fetchImpl: async (input) => {
      const url = String(input);
      seenUrls.push(url);

      if (url.includes("/api/auth/verify-email?token=bad-token")) {
        return jsonResponse({ code: "INVALID_TOKEN", message: "Invalid token" }, 400);
      }
      if (url.includes("/api/auth/verify-email?token=good-token")) {
        return jsonResponse({
          status: true,
          user: {
            id: "usr_1",
            name: "Ada Lovelace",
            email: "ada@example.com",
            emailVerified: true,
            role: "reader",
          },
        });
      }
      if (url.endsWith("/api/auth/request-password-reset")) {
        return jsonResponse({ status: true });
      }
      if (url.endsWith("/api/auth/reset-password")) {
        return jsonResponse({ status: true });
      }
      if (url.endsWith("/api/auth/send-verification-email")) {
        return jsonResponse({ status: true });
      }
      return jsonResponse({ code: "NOT_FOUND", message: "Not found" }, 404);
    },
  });

  const client = createQuillAuthClient({
    http,
    resolveDataSource: () => "api",
  });

  const verifyGood = await client.verifyEmail("good-token");
  assert.equal(verifyGood.verified, true);
  assert.equal(verifyGood.user?.emailVerified, true);

  await assert.rejects(
    () => client.verifyEmail("bad-token"),
    (err: unknown) =>
      isApiError(err) &&
      toSafeAuthErrorMessage(err, "verify").includes("invalid or has expired")
  );

  const resetRequest = await client.requestPasswordReset({
    email: "Ada@Example.COM",
    redirectTo: "http://localhost:3000/reset-password",
  });
  assert.equal(resetRequest.accepted, true);
  assert.equal(resetRequest.emailDeliveryConfigured, false);

  const resetConfirm = await client.resetPassword({
    token: "valid-reset-token",
    newPassword: "UpdatedPassword123!",
    confirmNewPassword: "UpdatedPassword123!",
  });
  assert.equal(resetConfirm.reset, true);

  const badResetValidation = validatePasswordResetInput({
    token: "",
    newPassword: "short",
  });
  assert.equal(badResetValidation.valid, false);
  assert.ok(seenUrls.some((u) => u.includes("/api/auth/reset-password")));
});

test("auth client enforces strict API vs mock mode separation and never leaks mock data on API misconfiguration", async () => {
  const prevSource = process.env.NEXT_PUBLIC_QUILL_DATA_SOURCE;
  const prevApiUrl = process.env.NEXT_PUBLIC_QUILL_API_URL;

  try {
    process.env.NEXT_PUBLIC_QUILL_DATA_SOURCE = "api";
    delete process.env.NEXT_PUBLIC_QUILL_API_URL;

    const apiModeClient = createQuillAuthClient();
    await assert.rejects(
      () => apiModeClient.getSession(),
      (err: unknown) => isApiError(err) && err.code === "CONFIGURATION_ERROR"
    );

    const mockClient = createQuillAuthClient({
      resolveDataSource: () => "mock",
    });
    const initialMockSession = await mockClient.getSession();
    assert.equal(initialMockSession.authenticated, false);
    assert.equal(initialMockSession.isMockPreview, true);

    const signInValidation = validateSignInInput({ email: "bad", password: "" });
    assert.equal(signInValidation.valid, false);

    // Actively banned users returned by cached get-session must fail closed
    const bannedClient = createQuillAuthClient({
      http: createApiClient({
        baseUrl: "http://localhost:4000",
        fetchImpl: async () =>
          jsonResponse({
            session: { id: "sess_ban", expiresAt: "2026-12-20T00:00:00.000Z" },
            user: {
              id: "usr_ban",
              name: "Suspended Reader",
              email: "suspended@example.com",
              emailVerified: true,
              role: "reader",
              banned: true,
            },
          }),
      }),
      resolveDataSource: () => "api",
    });
    await assert.rejects(
      () => bannedClient.getSession(),
      (err: unknown) =>
        isSuspendedAccountError(err) &&
        toSafeAuthErrorMessage(err, "session").includes("suspended")
    );
  } finally {
    if (prevSource === undefined) {
      delete process.env.NEXT_PUBLIC_QUILL_DATA_SOURCE;
    } else {
      process.env.NEXT_PUBLIC_QUILL_DATA_SOURCE = prevSource;
    }
    if (prevApiUrl === undefined) {
      delete process.env.NEXT_PUBLIC_QUILL_API_URL;
    } else {
      process.env.NEXT_PUBLIC_QUILL_API_URL = prevApiUrl;
    }
  }
});
