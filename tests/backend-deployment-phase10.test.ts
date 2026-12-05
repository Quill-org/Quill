import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { getTrustedAuthOrigins } from "../src/server/lib/cors.ts";
import { auditProductionEnvironment } from "../src/server/lib/env/production.ts";

test("Phase 10 production env audit rejects localhost/insecure settings and passes valid unified Supabase Vercel config", () => {
  const invalid = auditProductionEnvironment({
    DATABASE_URL: "postgres://postgres:pw@localhost:5432/quill",
    NEXT_PUBLIC_SUPABASE_URL: "http://localhost:54321",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "short",
    SUPABASE_SERVICE_ROLE_KEY: "short",
    NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY: "leaked_secret_key_value_123456",
    QUILL_APP_URL: "http://localhost:3000",
    CORS_ALLOWED_ORIGINS: "https://*.vercel.app",
    CROSS_SITE_COOKIES: "false",
    EMAIL_PROVIDER: "resend",
    REVALIDATE_SECRET: "short",
    FRONTEND_REVALIDATE_URL: "http://quill.example/api/revalidate",
  });

  assert.equal(invalid.ready, false);
  assert.ok(invalid.errors.some((e) => e.includes("localhost")));
  assert.ok(
    invalid.errors.some((e) => e.includes("NEXT_PUBLIC_SUPABASE_SERVICE_ROLE_KEY"))
  );
  assert.ok(invalid.errors.some((e) => e.includes("NEXT_PUBLIC_SUPABASE_ANON_KEY")));
  assert.ok(invalid.errors.some((e) => e.includes("SUPABASE_SERVICE_ROLE_KEY")));
  assert.ok(invalid.errors.some((e) => e.includes("wildcard")));
  assert.ok(invalid.errors.some((e) => e.includes("resend")));
  assert.ok(invalid.errors.some((e) => e.includes("REVALIDATE_SECRET")));

  const missingCrossSiteCors = auditProductionEnvironment({
    DATABASE_URL:
      "postgresql://postgres.projref:pass@aws-0-eu-central-1.pooler.supabase.com:6543/postgres?pgbouncer=true",
    NEXT_PUBLIC_SUPABASE_URL: "https://projref.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "a".repeat(32),
    SUPABASE_SERVICE_ROLE_KEY: "b".repeat(32),
    QUILL_APP_URL: "https://quill-ten-theta.vercel.app",
    CROSS_SITE_COOKIES: "true",
  });
  assert.equal(missingCrossSiteCors.ready, false);
  assert.ok(
    missingCrossSiteCors.errors.some((e) => e.includes("CORS_ALLOWED_ORIGINS"))
  );

  const valid = auditProductionEnvironment({
    DATABASE_URL:
      "postgresql://postgres.projref:pass@aws-0-eu-central-1.pooler.supabase.com:6543/postgres?pgbouncer=true",
    DATABASE_URL_UNPOOLED:
      "postgresql://postgres:pass@db.projref.supabase.co:5432/postgres",
    NEXT_PUBLIC_SUPABASE_URL: "https://projref.supabase.co",
    NEXT_PUBLIC_SUPABASE_ANON_KEY: "a".repeat(32),
    SUPABASE_SERVICE_ROLE_KEY: "b".repeat(32),
    SUPABASE_STORAGE_BUCKET: "quill-media",
    QUILL_APP_URL: "https://quill-ten-theta.vercel.app",
    EMAIL_PROVIDER: "resend",
    EMAIL_API_KEY: "re_test_1234567890",
    EMAIL_FROM: "Quill <no-reply@quill.example.com>",
    FRONTEND_REVALIDATE_URL:
      "https://quill-ten-theta.vercel.app/api/revalidate",
    REVALIDATE_SECRET: "r".repeat(32),
  });

  assert.equal(valid.ready, true);
  assert.deepEqual(valid.errors, []);
  assert.equal(valid.summary.databaseConfigured, true);
  assert.equal(valid.summary.supabaseAuthConfigured, true);
  assert.equal(valid.summary.supabaseStorageConfigured, true);
  assert.equal(valid.summary.storageBucket, "quill-media");
  assert.equal(valid.summary.googleOAuthConfigured, true);
  assert.equal(valid.summary.crossSiteCookiesEnabled, false);
  assert.equal(valid.summary.emailConfigured, true);
  assert.equal(valid.summary.revalidationConfigured, true);
});

test("Phase 10 trusted auth origins include normalized QUILL_APP_URL without adding wildcard trust", () => {
  const prev = { ...process.env };
  try {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.CORS_ALLOWED_ORIGINS = "https://quill-ten-theta.vercel.app";
    process.env.QUILL_APP_URL = "https://quill-ten-theta.vercel.app/verify";
    delete process.env.ALLOW_VERCEL_PREVIEW_ORIGINS;

    const trusted = getTrustedAuthOrigins();
    assert.ok(trusted.includes("https://quill-ten-theta.vercel.app"));
    assert.equal(trusted.includes("https://*.vercel.app"), false);
  } finally {
    process.env = prev;
  }
});

test("Phase 10 Vercel config, root CI workflow, deployment docs, and constant-time revalidate check exist cleanly", () => {
  const vercelConfig = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), "vercel.json"), "utf8")
  ) as { schedules?: Record<string, { schedule: string; function: string }> };
  assert.equal(
    vercelConfig.schedules?.["expire-opportunities"]?.schedule,
    "0 * * * *"
  );

  const revalidateRoute = fs.readFileSync(
    path.resolve(process.cwd(), "src/app/api/v1/revalidate/route.ts"),
    "utf8"
  );
  assert.match(revalidateRoute, /timingSafeEqual/);

  const rootCi = fs.readFileSync(
    path.resolve(process.cwd(), ".github/workflows/ci.yml"),
    "utf8"
  );
  assert.match(rootCi, /npm run db:check/);
  assert.match(rootCi, /npm run build/);

  const deploymentDoc = fs.readFileSync(
    path.resolve(process.cwd(), "DEPLOYMENT.md"),
    "utf8"
  );
  assert.match(deploymentDoc, /NEXT_PUBLIC_SUPABASE_URL/);
  assert.match(deploymentDoc, /SUPABASE_SERVICE_ROLE_KEY/);
  assert.match(deploymentDoc, /quill-media/);
  assert.match(deploymentDoc, /https:\/\/quill-ten-theta\.vercel\.app/);
});
