import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  getGoogleOAuthConfig,
  getGoogleOAuthReadiness,
  isGoogleOAuthConfigured,
  isPublicOAuthCallbackPath,
  resolveSocialRememberMe,
  SESSION_EXPIRES_IN_SECONDS,
} from "../src/server/lib/auth-oauth.ts";
import { auditProductionEnvironment } from "../src/server/lib/env/production.ts";

test("Google OAuth config helpers distinguish disabled, partial, and active setups", () => {
  assert.equal(isGoogleOAuthConfigured({}), false);
  assert.equal(getGoogleOAuthConfig({}), null);
  assert.deepEqual(getGoogleOAuthReadiness({}), {
    configured: false,
    partial: false,
    missingFields: ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"],
  });

  const partial = getGoogleOAuthReadiness({
    GOOGLE_CLIENT_ID: "client-id-only.apps.googleusercontent.com",
  });
  assert.equal(partial.configured, false);
  assert.equal(partial.partial, true);
  assert.deepEqual(partial.missingFields, ["GOOGLE_CLIENT_SECRET"]);
  assert.equal(isGoogleOAuthConfigured({ GOOGLE_CLIENT_ID: "x" }), false);

  const valid = getGoogleOAuthConfig({
    GOOGLE_CLIENT_ID: " 123.apps.googleusercontent.com ",
    GOOGLE_CLIENT_SECRET: " GOCSPX-secret ",
  });
  assert.deepEqual(valid, {
    clientId: "123.apps.googleusercontent.com",
    clientSecret: "GOCSPX-secret",
  });
  assert.equal(
    isGoogleOAuthConfigured({
      GOOGLE_CLIENT_ID: "id",
      GOOGLE_CLIENT_SECRET: "sec",
    }),
    true
  );

  assert.equal(isPublicOAuthCallbackPath("/callback/google"), true);
  assert.equal(isPublicOAuthCallbackPath("/callback/:id"), true);
  assert.equal(isPublicOAuthCallbackPath("/sign-in/email"), false);
  assert.equal(isPublicOAuthCallbackPath(undefined), false);
});

test("Production environment audit rejects partial Google OAuth configuration", () => {
  const partialReport = auditProductionEnvironment({
    DATABASE_URL:
      "postgresql://user:pass@ep-cool-river-1234-pooler.us-east-2.aws.neon.tech/quill?sslmode=require",
    BETTER_AUTH_SECRET: "a".repeat(64),
    BETTER_AUTH_URL: "https://api.quill.example.com",
    QUILL_APP_URL: "https://quill-gules-seven.vercel.app",
    CORS_ALLOWED_ORIGINS: "https://quill-gules-seven.vercel.app",
    CROSS_SITE_COOKIES: "true",
    GOOGLE_CLIENT_ID: "only-id-set.apps.googleusercontent.com",
  });

  assert.equal(partialReport.ready, false);
  assert.ok(partialReport.errors.some((e) => e.includes("GOOGLE_CLIENT_SECRET")));
  assert.equal(partialReport.summary.googleOAuthConfigured, false);

  const completeReport = auditProductionEnvironment({
    DATABASE_URL:
      "postgresql://user:pass@ep-cool-river-1234-pooler.us-east-2.aws.neon.tech/quill?sslmode=require",
    BETTER_AUTH_SECRET: "a".repeat(64),
    BETTER_AUTH_URL: "https://api.quill.example.com",
    QUILL_APP_URL: "https://quill-gules-seven.vercel.app",
    CORS_ALLOWED_ORIGINS: "https://quill-gules-seven.vercel.app",
    CROSS_SITE_COOKIES: "true",
    GOOGLE_CLIENT_ID: "123.apps.googleusercontent.com",
    GOOGLE_CLIENT_SECRET: "GOCSPX-secret",
  });

  assert.equal(completeReport.ready, true);
  assert.equal(completeReport.summary.googleOAuthConfigured, true);
});

test("Session persistence defaults to 30 days and social sign-in rememberMe toggles dontRememberToken", () => {
  assert.equal(SESSION_EXPIRES_IN_SECONDS, 60 * 60 * 24 * 30);

  assert.equal(resolveSocialRememberMe(undefined), true);
  assert.equal(resolveSocialRememberMe({}), true);
  assert.equal(resolveSocialRememberMe({ rememberMe: true }), true);
  assert.equal(resolveSocialRememberMe({ rememberMe: false }), false);
  assert.equal(
    resolveSocialRememberMe({ additionalData: { rememberMe: false } }),
    false
  );
  assert.equal(
    resolveSocialRememberMe({ additionalData: { rememberMe: true } }),
    true
  );
  assert.equal(
    resolveSocialRememberMe({
      rememberMe: true,
      additionalData: { rememberMe: false },
    }),
    true
  );

  const authSource = fs.readFileSync(
    path.join(process.cwd(), "src", "server", "lib", "auth.ts"),
    "utf8"
  );
  assert.match(authSource, /expiresIn:\s*SESSION_EXPIRES_IN_SECONDS/);
  assert.match(authSource, /ctx\.path === "\/sign-in\/social"/);
  assert.match(authSource, /resolveSocialRememberMe\(ctx\.body\)/);
  assert.match(authSource, /dontRememberToken/);
});
