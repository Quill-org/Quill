import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { getTrustedAuthOrigins } from "../src/lib/cors.ts";
import { auditProductionEnvironment } from "../src/lib/env/production.ts";

test("Phase 10 production env audit rejects localhost/insecure settings and passes valid cross-domain Vercel config", () => {
  const invalid = auditProductionEnvironment({
    DATABASE_URL: "postgres://postgres:pw@localhost:5432/quill",
    BETTER_AUTH_SECRET: "short",
    BETTER_AUTH_URL: "http://localhost:4000",
    QUILL_APP_URL: "http://localhost:3000",
    CORS_ALLOWED_ORIGINS: "https://*.vercel.app",
    CROSS_SITE_COOKIES: "false",
    EMAIL_PROVIDER: "resend",
    REVALIDATE_SECRET: "short",
    FRONTEND_REVALIDATE_URL: "http://quill.example/api/revalidate",
  });

  assert.equal(invalid.ready, false);
  assert.ok(invalid.errors.some((e) => e.includes("localhost")));
  assert.ok(invalid.errors.some((e) => e.includes("BETTER_AUTH_SECRET")));
  assert.ok(invalid.errors.some((e) => e.includes("wildcard")));
  assert.ok(invalid.errors.some((e) => e.includes("resend")));
  assert.ok(invalid.errors.some((e) => e.includes("REVALIDATE_SECRET")));

  const missingCrossSite = auditProductionEnvironment({
    DATABASE_URL:
      "postgresql://user:pass@ep-cool-river-1234-pooler.us-east-2.aws.neon.tech/quill?sslmode=require",
    BETTER_AUTH_SECRET: "a".repeat(64),
    BETTER_AUTH_URL: "https://api.quill.example.com",
    QUILL_APP_URL: "https://quill-gules-seven.vercel.app",
    CORS_ALLOWED_ORIGINS: "https://quill-gules-seven.vercel.app",
    CROSS_SITE_COOKIES: "false",
  });
  assert.equal(missingCrossSite.ready, false);
  assert.ok(
    missingCrossSite.errors.some((e) => e.includes("CROSS_SITE_COOKIES"))
  );

  const valid = auditProductionEnvironment({
    DATABASE_URL:
      "postgresql://user:pass@ep-cool-river-1234-pooler.us-east-2.aws.neon.tech/quill?sslmode=require",
    DATABASE_URL_UNPOOLED:
      "postgresql://user:pass@ep-cool-river-1234.us-east-2.aws.neon.tech/quill?sslmode=require",
    BETTER_AUTH_SECRET: "a".repeat(64),
    BETTER_AUTH_URL: "https://api.quill.example.com",
    QUILL_APP_URL: "https://quill-gules-seven.vercel.app",
    CORS_ALLOWED_ORIGINS: "https://quill-gules-seven.vercel.app",
    CROSS_SITE_COOKIES: "true",
    EMAIL_PROVIDER: "resend",
    EMAIL_API_KEY: "re_test_1234567890",
    EMAIL_FROM: "Quill <no-reply@quill.example.com>",
    BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_test_123456",
    FRONTEND_REVALIDATE_URL:
      "https://quill-gules-seven.vercel.app/api/revalidate",
    REVALIDATE_SECRET: "r".repeat(32),
  });

  assert.equal(valid.ready, true);
  assert.deepEqual(valid.errors, []);
  assert.equal(valid.summary.databaseConfigured, true);
  assert.equal(valid.summary.authConfigured, true);
  assert.equal(valid.summary.crossSiteCookiesEnabled, true);
  assert.equal(valid.summary.emailConfigured, true);
  assert.equal(valid.summary.blobStorageConfigured, true);
  assert.equal(valid.summary.revalidationConfigured, true);
});

test("Phase 10 trusted auth origins include normalized QUILL_APP_URL without adding wildcard trust", () => {
  const prev = { ...process.env };
  try {
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    process.env.CORS_ALLOWED_ORIGINS = "https://quill-gules-seven.vercel.app";
    process.env.BETTER_AUTH_URL = "https://api.quill.example.com";
    process.env.QUILL_APP_URL = "https://quill-gules-seven.vercel.app/verify";
    delete process.env.ALLOW_VERCEL_PREVIEW_ORIGINS;

    const trusted = getTrustedAuthOrigins();
    assert.ok(trusted.includes("https://quill-gules-seven.vercel.app"));
    assert.ok(trusted.includes("https://api.quill.example.com"));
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
    path.resolve(process.cwd(), "../.github/workflows/ci.yml"),
    "utf8"
  );
  assert.match(rootCi, /working-directory:\s*Quill-Backend/);
  assert.match(rootCi, /working-directory:\s*Quill-Frontend/);

  const deploymentDoc = fs.readFileSync(
    path.resolve(process.cwd(), "../DEPLOYMENT.md"),
    "utf8"
  );
  assert.match(deploymentDoc, /https:\/\/quill-gules-seven\.vercel\.app/);
  assert.match(deploymentDoc, /CROSS_SITE_COOKIES/);
});
