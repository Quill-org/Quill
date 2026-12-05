import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";

import {
  authorizeStaffRole,
  isStaffRole,
  isUserBanned,
  isValidUserRole,
  normalizeNewUserRole,
} from "../src/server/lib/roles.ts";
import {
  getAllowedCorsOrigins,
  getTrustedAuthOrigins,
  matchesOriginPattern,
  resolveAllowedOrigin,
} from "../src/server/lib/cors.ts";
import {
  buildConsumedTokenPlaceholder,
  generateNewsletterToken,
  getConfirmationExpiryDate,
  hashNewsletterToken,
  isConfirmationTokenExpired,
  isEmailDeliveryConfigured,
  isValidNewsletterTokenFormat,
} from "../src/server/lib/newsletter.ts";
import {
  isSafeHttpUrl,
  isSafeMarkdownUrl,
  validateSafeMarkdown,
} from "../src/server/lib/markdown.ts";

test("Task 1-3: Default roles and strict staff authorization guards", () => {
  // Missing, null, empty, unknown, or "user" roles default strictly to "reader" on user creation
  assert.equal(normalizeNewUserRole(undefined), "reader");
  assert.equal(normalizeNewUserRole(null), "reader");
  assert.equal(normalizeNewUserRole(""), "reader");
  assert.equal(normalizeNewUserRole("user"), "reader");
  assert.equal(normalizeNewUserRole("superadmin"), "reader");
  assert.equal(normalizeNewUserRole("editor"), "editor");
  assert.equal(normalizeNewUserRole("admin"), "admin");

  assert.equal(isValidUserRole("reader"), true);
  assert.equal(isValidUserRole("editor"), true);
  assert.equal(isValidUserRole("admin"), true);
  assert.equal(isValidUserRole("user"), false);
  assert.equal(isValidUserRole(""), false);

  assert.equal(isStaffRole("editor"), true);
  assert.equal(isStaffRole("admin"), true);
  assert.equal(isStaffRole("reader"), false);
  assert.equal(isStaffRole(undefined), false);
  assert.equal(isStaffRole(null), false);

  // Never fall back to "editor" or "admin" when role is missing, null, malformed, or reader
  for (const badRole of [
    undefined,
    null,
    "",
    " ",
    "reader",
    "user",
    "owner",
    "ADMIN",
    "editor ",
    123,
    {},
  ]) {
    const res = authorizeStaffRole(badRole);
    assert.equal(res.ok, false, `Expected role ${String(badRole)} to be rejected`);
  }

  // Valid staff roles succeed appropriately
  assert.deepEqual(authorizeStaffRole("editor"), { ok: true, role: "editor" });
  assert.deepEqual(authorizeStaffRole("admin"), { ok: true, role: "admin" });
  assert.equal(authorizeStaffRole("editor", "admin").ok, false);
  assert.deepEqual(authorizeStaffRole("admin", "admin"), {
    ok: true,
    role: "admin",
  });

  // Banned users fail closed
  assert.equal(isUserBanned({ banned: false }), false);
  assert.equal(isUserBanned({ banned: true }), true);
  assert.equal(
    isUserBanned({ banned: true, banExpires: new Date(Date.now() + 60_000) }),
    true
  );
  assert.equal(
    isUserBanned({ banned: true, banExpires: new Date(Date.now() - 60_000) }),
    false
  );
  assert.equal(isUserBanned({ banned: true, banExpires: "not-a-date" }), true);
});

test("Task 4: CORS and Better Auth trusted origins do not unconditionally trust *.vercel.app or *", () => {
  const origEnv = { ...process.env };

  try {
    delete process.env.CORS_ALLOWED_ORIGINS;
    delete process.env.CORS_PREVIEW_ORIGIN_PATTERNS;
    delete process.env.BETTER_AUTH_TRUSTED_ORIGINS;
    delete process.env.ALLOW_VERCEL_PREVIEW_ORIGINS;
    delete process.env.BETTER_AUTH_URL;
    (process.env as Record<string, string | undefined>).NODE_ENV = "production";

    // In production with no config, neither localhost nor *.vercel.app is trusted
    assert.deepEqual(getAllowedCorsOrigins(), []);
    assert.deepEqual(getTrustedAuthOrigins(), []);
    assert.equal(resolveAllowedOrigin("https://evil.vercel.app"), null);
    assert.equal(resolveAllowedOrigin("http://localhost:3000"), null);

    // Explicit production and scoped preview patterns work safely
    process.env.CORS_ALLOWED_ORIGINS =
      "https://quill.ng, https://*.invalid, *, https://*";
    process.env.CORS_PREVIEW_ORIGIN_PATTERNS =
      "https://quill-frontend-*.vercel.app";
    process.env.BETTER_AUTH_URL = "https://api.quill.ng";
    process.env.BETTER_AUTH_TRUSTED_ORIGINS = "https://cms.quill.ng";

    const allowed = getAllowedCorsOrigins();
    assert.ok(allowed.includes("https://quill.ng"));
    assert.ok(allowed.includes("https://api.quill.ng"));
    assert.ok(allowed.includes("https://quill-frontend-*.vercel.app"));
    assert.ok(!allowed.includes("*"));
    assert.ok(!allowed.includes("https://*"));
    assert.ok(!allowed.includes("https://*.vercel.app"));

    const trustedAuth = getTrustedAuthOrigins();
    assert.ok(trustedAuth.includes("https://cms.quill.ng"));
    assert.ok(!trustedAuth.includes("https://*.vercel.app"));

    assert.equal(resolveAllowedOrigin("https://quill.ng"), "https://quill.ng");
    assert.equal(
      resolveAllowedOrigin("https://quill-frontend-pr42.vercel.app"),
      "https://quill-frontend-pr42.vercel.app"
    );
    // Unrelated vercel app must be rejected
    assert.equal(resolveAllowedOrigin("https://attacker.vercel.app"), null);
    // Spoofed path/userinfo must be rejected
    assert.equal(
      matchesOriginPattern("https://evil.com/.vercel.app", "https://*.vercel.app"),
      false
    );
    assert.equal(
      resolveAllowedOrigin("https://user:pass@quill-frontend-pr1.vercel.app"),
      null
    );

    // Dev mode includes localhost origins
    (process.env as Record<string, string | undefined>).NODE_ENV = "development";
    assert.equal(
      resolveAllowedOrigin("http://localhost:3000"),
      "http://localhost:3000"
    );
  } finally {
    process.env = origEnv;
  }
});

test("Task 5: Newsletter tokens are high-entropy, hashed, expiring, and single-use", () => {
  const raw = generateNewsletterToken();
  assert.equal(isValidNewsletterTokenFormat(raw), true);
  assert.equal(raw.length, 64);

  const hash1 = hashNewsletterToken(raw);
  const hash2 = hashNewsletterToken(raw);
  assert.equal(hash1, hash2);
  assert.notEqual(hash1, raw);

  assert.equal(isValidNewsletterTokenFormat("short"), false);
  assert.equal(isValidNewsletterTokenFormat("z".repeat(64)), false);

  const now = new Date("2026-12-01T12:00:00Z");
  const expires = getConfirmationExpiryDate(now);
  assert.equal(isConfirmationTokenExpired(expires, now), false);
  assert.equal(
    isConfirmationTokenExpired(expires, new Date("2026-12-02T12:00:01Z")),
    true
  );
  assert.equal(isConfirmationTokenExpired(null, now), true);

  const placeholder = buildConsumedTokenPlaceholder();
  assert.equal(isValidNewsletterTokenFormat(placeholder), false);
  assert.equal(isEmailDeliveryConfigured(), false);
});

test("Task 7: Safe Markdown policy blocks raw HTML and dangerous URLs while preserving valid editorial Markdown", () => {
  const validEditorial = `## 2027 Scholarships

Read the [Commonwealth Shared Scholarship](https://cscuk.fcdo.gov.uk/scholarships/) guide or contact <mailto:editorial@quill.ng>.

* **Stipend:** £1,712/month (5 < 10 comparisons are fine)
* Local link: [Opportunities](/opportunities#closing)

\`\`\`html
<script>console.log("code examples inside fenced code blocks stay valid")</script>
\`\`\`

Inline code \`<div class="example">\` is also safe.`;

  assert.deepEqual(validateSafeMarkdown(validEditorial), {
    valid: true,
    issues: [],
  });

  // Raw HTML outside code blocks must fail
  assert.equal(
    validateSafeMarkdown("Hello <script>alert(1)</script>").valid,
    false
  );
  assert.equal(
    validateSafeMarkdown("Hello <img src=x onerror=alert(1)>").valid,
    false
  );
  assert.equal(
    validateSafeMarkdown("<!-- hidden comment -->\nText").valid,
    false
  );
  assert.equal(validateSafeMarkdown("<svg/onload=alert(1)>").valid, false);

  // Dangerous URL schemes must fail (including obfuscated entities & newlines)
  assert.equal(
    validateSafeMarkdown("[click](javascript:alert(1))").valid,
    false
  );
  assert.equal(
    validateSafeMarkdown("[click](\njavascript:alert(1))").valid,
    false
  );
  assert.equal(
    validateSafeMarkdown("[click](java&#x09;script:alert(1))").valid,
    false
  );
  assert.equal(
    validateSafeMarkdown("[click](&#106;avascript:alert(1))").valid,
    false
  );
  assert.equal(
    validateSafeMarkdown("![img](data:text/html,<script>alert(1)</script>)")
      .valid,
    false
  );
  assert.equal(
    validateSafeMarkdown("[ref]: vbscript:msgbox(1)\n[click][ref]").valid,
    false
  );
  assert.equal(isSafeMarkdownUrl("//evil.com/phish"), false);
  assert.equal(isSafeMarkdownUrl("/opportunities"), true);
  assert.equal(isSafeMarkdownUrl("#section"), true);
  assert.equal(isSafeHttpUrl("https://quill.ng"), true);
  assert.equal(isSafeHttpUrl("javascript:alert(1)"), false);
  assert.equal(isSafeHttpUrl("mailto:editorial@quill.ng"), false);

  // Verify all seeded editorial & opportunity Markdown in scripts/seed.ts complies with the policy
  const seedSource = fs.readFileSync(
    path.resolve(process.cwd(), "scripts/seed.ts"),
    "utf8"
  );
  const markdownFields = Array.from(
    seedSource.matchAll(
      /(?:bodyMarkdown|descriptionMarkdown|eligibilityMarkdown|requirementsMarkdown|benefitsMarkdown):\s*`([\s\S]*?)`/g
    )
  );
  assert.ok(
    markdownFields.length >= 20,
    "Expected to extract seeded Markdown blocks from scripts/seed.ts"
  );
  for (const match of markdownFields) {
    const result = validateSafeMarkdown(match[1]);
    assert.equal(
      result.valid,
      true,
      `Seeded Markdown failed policy: ${result.issues.join(", ")}`
    );
  }
});
