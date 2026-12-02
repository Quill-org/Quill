import test from "node:test";
import assert from "node:assert/strict";

import {
  getFrontendEnv,
  getOptionalQuillApiUrl,
  parseQuillApiUrl,
  parseSiteUrl,
  requireQuillApiUrl,
  resolveQuillApiConfig,
} from "../src/lib/env.ts";

test("missing or blank NEXT_PUBLIC_QUILL_API_URL resolves cleanly as unconfigured", () => {
  assert.equal(parseQuillApiUrl(undefined), null);
  assert.equal(parseQuillApiUrl(""), null);
  assert.equal(parseQuillApiUrl("   "), null);

  assert.deepEqual(resolveQuillApiConfig(undefined), {
    apiUrl: null,
    v1BaseUrl: null,
    isConfigured: false,
  });

  const previous = process.env.NEXT_PUBLIC_QUILL_API_URL;
  try {
    delete process.env.NEXT_PUBLIC_QUILL_API_URL;
    assert.equal(getOptionalQuillApiUrl(), null);
    assert.equal(getFrontendEnv().isApiConfigured, false);
    assert.throws(() => requireQuillApiUrl(), /NEXT_PUBLIC_QUILL_API_URL/);
  } finally {
    if (previous === undefined) {
      delete process.env.NEXT_PUBLIC_QUILL_API_URL;
    } else {
      process.env.NEXT_PUBLIC_QUILL_API_URL = previous;
    }
  }
});

test("valid local and production backend URLs normalize trailing slashes cleanly", () => {
  assert.equal(
    parseQuillApiUrl("http://localhost:4000///"),
    "http://localhost:4000"
  );
  assert.equal(
    parseQuillApiUrl("  https://api.quill.example.com/  "),
    "https://api.quill.example.com"
  );

  assert.deepEqual(resolveQuillApiConfig("https://api.quill.example.com/"), {
    apiUrl: "https://api.quill.example.com",
    v1BaseUrl: "https://api.quill.example.com/api/v1",
    isConfigured: true,
  });

  const previous = process.env.NEXT_PUBLIC_QUILL_API_URL;
  try {
    process.env.NEXT_PUBLIC_QUILL_API_URL = "http://localhost:4000/";
    assert.equal(getOptionalQuillApiUrl(), "http://localhost:4000");
    assert.equal(requireQuillApiUrl(), "http://localhost:4000");
    assert.equal(getFrontendEnv().v1BaseUrl, "http://localhost:4000/api/v1");
  } finally {
    if (previous === undefined) {
      delete process.env.NEXT_PUBLIC_QUILL_API_URL;
    } else {
      process.env.NEXT_PUBLIC_QUILL_API_URL = previous;
    }
  }
});

test("malformed, non-http, credential-bearing, or /api/v1-suffixed URLs fail validation", () => {
  assert.throws(() => parseQuillApiUrl("not-a-url"), /Invalid NEXT_PUBLIC_QUILL_API_URL/);
  assert.throws(() => parseQuillApiUrl("ftp://api.quill.example.com"), /http:\/\/ or https:\/\//);
  assert.throws(
    () => parseQuillApiUrl("https://user:secret@api.quill.example.com"),
    /credentials/
  );
  assert.throws(
    () => parseQuillApiUrl("https://api.quill.example.com?debug=1"),
    /query strings/
  );
  assert.throws(
    () => parseQuillApiUrl("https://api.quill.example.com#section"),
    /hash fragments/
  );
  assert.throws(
    () => parseQuillApiUrl("http://localhost:4000/api/v1"),
    /without an "\/api" or "\/api\/v1" suffix/
  );
});

test("parseSiteUrl validates and strips trailing slashes cleanly", () => {
  assert.equal(parseSiteUrl(undefined), "https://quill.example.com");
  assert.equal(parseSiteUrl("http://localhost:3000/"), "http://localhost:3000");
  assert.throws(() => parseSiteUrl("bad-url"), /Invalid NEXT_PUBLIC_SITE_URL/);
});
