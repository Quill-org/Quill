import test from "node:test";
import assert from "node:assert/strict";

import {
  createQuillAuthClient,
  toSafeAuthErrorMessage,
  type AuthHttpClient,
} from "../src/lib/auth/index.ts";
import { ApiError } from "../src/lib/api/errors.ts";

test("signInWithGoogle in mock mode establishes an instant Google preview session", async () => {
  const client = createQuillAuthClient({
    resolveDataSource: () => "mock",
  });

  const result = await client.signInWithGoogle();
  assert.equal(result.isMockPreview, true);
  assert.equal(result.redirectUrl, null);
  assert.equal(result.user?.role, "reader");
  assert.equal(result.user?.emailVerified, true);

  const session = await client.getSession();
  assert.equal(session.authenticated, true);
  assert.equal(session.user?.email, result.user?.email);

  const profile = await client.getAccountProfile();
  assert.ok(profile.providers.some((p) => p.providerId === "google"));
});

test("signInWithGoogle in API mode posts /api/auth/sign-in/social with disableRedirect and validates redirect URL", async () => {
  let capturedPath = "";
  let capturedBody: Record<string, unknown> | undefined;
  let capturedCredentials: RequestCredentials | undefined;

  const mockHttp: AuthHttpClient = {
    async get() {
      throw new Error("unexpected GET");
    },
    async post<T>(path: string, body?: unknown, options?: { credentials?: RequestCredentials }) {
      capturedPath = path;
      capturedBody = body as Record<string, unknown>;
      capturedCredentials = options?.credentials;
      return {
        redirect: false,
        url: "https://accounts.google.com/o/oauth2/v2/auth?client_id=123&state=abc",
      } as T;
    },
    async patch() {
      throw new Error("unexpected PATCH");
    },
    async delete() {
      throw new Error("unexpected DELETE");
    },
  };

  const client = createQuillAuthClient({
    http: mockHttp,
    resolveDataSource: () => "api",
  });

  const res = await client.signInWithGoogle({
    callbackURL: "http://localhost:3000/",
    errorCallbackURL: "http://localhost:3000/login",
    rememberMe: false,
  });

  assert.equal(capturedPath, "/api/auth/sign-in/social");
  assert.equal(capturedCredentials, "include");
  assert.equal(capturedBody?.provider, "google");
  assert.equal(capturedBody?.disableRedirect, true);
  assert.equal(capturedBody?.rememberMe, false);
  assert.deepEqual(capturedBody?.additionalData, { rememberMe: false });
  assert.equal(capturedBody?.callbackURL, "http://localhost:3000/");
  assert.equal(capturedBody?.errorCallbackURL, "http://localhost:3000/login");
  assert.ok(res.redirectUrl?.startsWith("https://accounts.google.com/"));
});

test("signInWithGoogle rejects unsafe redirect URLs and maps unconfigured 503 safely", async () => {
  const badUrlClient = createQuillAuthClient({
    resolveDataSource: () => "api",
    http: {
      async get() {
        return null as never;
      },
      async post<T>() {
        return { url: "javascript:alert(1)" } as T;
      },
      async patch() {
        return null as never;
      },
      async delete() {
        return null as never;
      },
    },
  });

  await assert.rejects(() => badUrlClient.signInWithGoogle(), {
    name: "ApiError",
  });

  const notConfiguredErr = new ApiError({
    code: "GOOGLE_OAUTH_NOT_CONFIGURED",
    message: "raw backend error",
    status: 503,
    url: "/api/auth/sign-in/social",
  });
  const safeMsg = toSafeAuthErrorMessage(notConfiguredErr, "oauth");
  assert.match(safeMsg, /GOOGLE_CLIENT_ID/);
});
