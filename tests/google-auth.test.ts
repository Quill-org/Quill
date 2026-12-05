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

test("Production environment audit reflects Supabase OAuth readiness and disabled toggle", () => {
  const disabledReport = auditProductionEnvironment({
    DATABASE_URL:
      "postgresql://postgres.projref:pass@aws-0-eu-central-1.pooler.supabase.com:6543/postgres?pgbouncer=true",
    NEXT_PUBLIC_SUPABASE_URL: "https://projref.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "a".repeat(32),
    SUPABASE_SERVICE_ROLE_KEY: "b".repeat(32),
    QUILL_APP_URL: "https://quill-ten-theta.vercel.app",
    SUPABASE_GOOGLE_OAUTH_ENABLED: "false",
  });

  assert.equal(disabledReport.ready, true);
  assert.equal(disabledReport.summary.googleOAuthConfigured, false);

  const missingSupabase = auditProductionEnvironment({
    DATABASE_URL:
      "postgresql://postgres.projref:pass@aws-0-eu-central-1.pooler.supabase.com:6543/postgres?pgbouncer=true",
    NEXT_PUBLIC_SUPABASE_URL: "https://projref.supabase.co",
    QUILL_APP_URL: "https://quill-ten-theta.vercel.app",
  });
  assert.equal(missingSupabase.ready, false);
  assert.equal(missingSupabase.summary.googleOAuthConfigured, false);

  const completeReport = auditProductionEnvironment({
    DATABASE_URL:
      "postgresql://postgres.projref:pass@aws-0-eu-central-1.pooler.supabase.com:6543/postgres?pgbouncer=true",
    NEXT_PUBLIC_SUPABASE_URL: "https://projref.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "a".repeat(32),
    SUPABASE_SERVICE_ROLE_KEY: "b".repeat(32),
    QUILL_APP_URL: "https://quill-ten-theta.vercel.app",
  });

  assert.equal(completeReport.ready, true);
  assert.equal(completeReport.summary.googleOAuthConfigured, true);
});

test("Session persistence defaults to 30 days and social sign-in rememberMe toggles dontRememberCookie", () => {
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

  const bridgeSource = fs.readFileSync(
    path.join(process.cwd(), "src", "server", "lib", "supabase", "auth-bridge.ts"),
    "utf8"
  );
  assert.match(bridgeSource, /SESSION_EXPIRES_IN_SECONDS/);
  assert.match(bridgeSource, /DONT_REMEMBER_COOKIE_NAME/);

  const authRouteSource = fs.readFileSync(
    path.join(process.cwd(), "src", "app", "api", "auth", "[...all]", "route.ts"),
    "utf8"
  );
  assert.match(authRouteSource, /signInWithOAuth/);
  assert.match(authRouteSource, /resolveSocialRememberMe\(body\)/);
  assert.match(authRouteSource, /sessionOnly:\s*!rememberMe/);
});
