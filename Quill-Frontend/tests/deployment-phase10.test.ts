import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  DEFAULT_REVALIDATE_PATHS,
  sanitizeRevalidatePaths,
  timingSafeBearerMatch,
} from "../src/lib/api/revalidate-security.ts";
import {
  getFrontendEnv,
  parseQuillApiUrl,
  parseSiteUrl,
} from "../src/lib/env.ts";

test("Phase 10 frontend revalidation handler validates Bearer token in constant time and sanitizes paths", () => {
  assert.equal(
    timingSafeBearerMatch("Bearer my-secret-token-123", "my-secret-token-123"),
    true
  );
  assert.equal(
    timingSafeBearerMatch("Bearer wrong-secret", "my-secret-token-123"),
    false
  );
  assert.equal(timingSafeBearerMatch(null, "my-secret-token-123"), false);
  assert.equal(timingSafeBearerMatch("Bearer anything", ""), false);

  assert.deepEqual(sanitizeRevalidatePaths(undefined), [
    ...DEFAULT_REVALIDATE_PATHS,
  ]);
  assert.deepEqual(
    sanitizeRevalidatePaths([
      "/articles/climate-finance",
      "//evil.example/phish",
      "../secret",
      "https://external.example",
      "/news\r\nHeader: bad",
    ]),
    ["/", "/articles/climate-finance"]
  );
});

test("Phase 10 frontend env parser validates production URLs and blocks embedded credentials or /api/v1 suffixes", () => {
  assert.throws(() => parseQuillApiUrl("https://api.quill.example/api/v1"));
  assert.throws(() => parseQuillApiUrl("https://user:pass@api.quill.example"));
  assert.equal(
    parseQuillApiUrl("https://api.quill.example/"),
    "https://api.quill.example"
  );
  assert.equal(
    parseSiteUrl("https://quill-gules-seven.vercel.app/"),
    "https://quill-gules-seven.vercel.app"
  );

  const prev = { ...process.env };
  try {
    process.env.NEXT_PUBLIC_QUILL_DATA_SOURCE = "api";
    process.env.NEXT_PUBLIC_QUILL_API_URL = "https://api.quill.example";
    process.env.NEXT_PUBLIC_SITE_URL = "https://quill-gules-seven.vercel.app";

    const env = getFrontendEnv();
    assert.equal(env.dataSource, "api");
    assert.equal(env.apiUrl, "https://api.quill.example");
    assert.equal(env.v1BaseUrl, "https://api.quill.example/api/v1");
    assert.equal(env.siteUrl, "https://quill-gules-seven.vercel.app");
  } finally {
    process.env = prev;
  }
});

test("Phase 10 frontend next.config.ts, .env.example, and robots.ts preserve production security invariants", () => {
  const nextConfig = fs.readFileSync(
    path.resolve(process.cwd(), "next.config.ts"),
    "utf8"
  );
  assert.match(nextConfig, /X-Content-Type-Options/);
  assert.match(nextConfig, /X-Frame-Options/);
  assert.match(nextConfig, /Referrer-Policy/);
  assert.match(nextConfig, /!isProduction/);

  const envExample = fs.readFileSync(
    path.resolve(process.cwd(), ".env.example"),
    "utf8"
  );
  assert.match(envExample, /NEXT_PUBLIC_QUILL_DATA_SOURCE=/);
  assert.match(envExample, /NEXT_PUBLIC_QUILL_API_URL=/);
  assert.match(envExample, /NEXT_PUBLIC_SITE_URL=/);
  assert.match(envExample, /\nREVALIDATE_SECRET=/);
  assert.equal(
    /NEXT_PUBLIC_(DATABASE_URL|BETTER_AUTH_SECRET|EMAIL_API_KEY|BLOB_READ_WRITE_TOKEN|REVALIDATE_SECRET)/.test(
      envExample
    ),
    false
  );
});
