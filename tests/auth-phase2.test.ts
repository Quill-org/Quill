import test from "node:test";
import assert from "node:assert/strict";

import {
  authorizePermission,
  authorizeRole,
  authorizeStaffRole,
  getPermissionsForRole,
  hasPermission,
  isStaffRole,
  isUserBanned,
  isValidUserRole,
  normalizeNewUserRole,
  ROLE_PERMISSIONS,
  USER_ROLES,
} from "../src/server/lib/roles.ts";
import {
  buildConsumedVerificationIdentifier,
  findForbiddenUserMutationFields,
  hashVerificationToken,
  validatePasswordStrength,
  validateProfileUpdatePayload,
  validateSignUpPayload,
} from "../src/server/lib/auth-security.ts";
import {
  dispatchPasswordResetEmail,
  dispatchVerificationEmail,
  isTransactionalEmailConfigured,
} from "../src/server/lib/email-dispatch.ts";

test("Phase 2: 4-role hierarchy and central permissions fail closed", () => {
  assert.deepEqual(USER_ROLES, ["reader", "writer", "editor", "admin"]);

  // Reader permissions
  assert.equal(hasPermission("reader", "account:read_own"), true);
  assert.equal(hasPermission("reader", "account:update_own"), true);
  assert.equal(hasPermission("reader", "session:manage_own"), true);
  assert.equal(hasPermission("reader", "content:submit_own"), false);
  assert.equal(hasPermission("reader", "content:manage_all"), false);
  assert.equal(hasPermission("reader", "settings:manage"), false);

  // Writer permissions
  assert.equal(hasPermission("writer", "content:submit_own"), true);
  assert.equal(hasPermission("writer", "content:edit_own_draft"), true);
  assert.equal(hasPermission("writer", "content:manage_all"), false);
  assert.equal(hasPermission("writer", "content:publish"), false);
  assert.equal(hasPermission("writer", "settings:manage"), false);

  // Editor permissions
  assert.equal(hasPermission("editor", "content:manage_all"), true);
  assert.equal(hasPermission("editor", "content:publish"), true);
  assert.equal(hasPermission("editor", "opportunity:manage"), true);
  assert.equal(hasPermission("editor", "settings:manage"), false);
  assert.equal(hasPermission("editor", "users:manage"), false);
  assert.equal(hasPermission("editor", "roles:assign"), false);

  // Admin permissions
  for (const perm of ROLE_PERMISSIONS.admin) {
    assert.equal(hasPermission("admin", perm), true);
  }
  assert.equal(hasPermission("admin", "settings:manage"), true);
  assert.equal(hasPermission("admin", "roles:assign"), true);
  assert.equal(getPermissionsForRole("reader").length, 3);

  // Unknown/malformed roles must fail closed everywhere
  for (const invalid of [undefined, null, "", "user", "superadmin", "READER", 42, {}]) {
    assert.equal(isValidUserRole(invalid), false);
    assert.equal(isStaffRole(invalid), false);
    assert.equal(hasPermission(invalid, "account:read_own"), false);
    assert.equal(authorizeRole(invalid, ["reader", "writer"]).ok, false);
    assert.equal(authorizePermission(invalid, "account:read_own").ok, false);
    assert.equal(authorizeStaffRole(invalid).ok, false);
  }

  // Writers and readers must never pass staff authorization
  assert.equal(authorizeStaffRole("reader").ok, false);
  assert.equal(authorizeStaffRole("writer").ok, false);
  assert.deepEqual(authorizeStaffRole("editor"), { ok: true, role: "editor" });
  assert.equal(authorizeStaffRole("editor", "admin").ok, false);
  assert.deepEqual(authorizeStaffRole("admin", "admin"), {
    ok: true,
    role: "admin",
  });

  // normalizeNewUserRole preserves explicit valid roles and defaults others to reader
  assert.equal(normalizeNewUserRole("writer"), "writer");
  assert.equal(normalizeNewUserRole("invalid"), "reader");

  // Ban checks
  assert.equal(isUserBanned({ banned: false }), false);
  assert.equal(isUserBanned({ banned: true, banExpires: null }), true);
  assert.equal(
    isUserBanned({ banned: true, banExpires: new Date(Date.now() + 30_000) }),
    true
  );
  assert.equal(
    isUserBanned({ banned: true, banExpires: new Date(Date.now() - 30_000) }),
    false
  );
});

test("Phase 2: Registration & profile payloads reject role escalation and malformed inputs", () => {
  // Valid reader sign-up
  assert.deepEqual(
    validateSignUpPayload({
      name: "Ada Lovelace",
      email: "ada@example.com",
      password: "StrongPassword123!",
    }),
    { valid: true }
  );

  // Reject attempts to assign privileged roles or flags on public registration
  for (const extra of [
    { role: "admin" },
    { role: "editor" },
    { role: "writer" },
    { role: "reader" },
    { emailVerified: true },
    { banned: false },
    { id: "usr_custom" },
  ]) {
    const res = validateSignUpPayload({
      name: "Ada Lovelace",
      email: "ada@example.com",
      password: "StrongPassword123!",
      ...extra,
    });
    assert.equal(res.valid, false, `Expected rejection for ${JSON.stringify(extra)}`);
  }

  // Weak/invalid registration fields
  assert.equal(
    validateSignUpPayload({
      name: "A",
      email: "ada@example.com",
      password: "StrongPassword123!",
    }).valid,
    false
  );
  assert.equal(
    validateSignUpPayload({
      name: "Ada",
      email: "not-an-email",
      password: "StrongPassword123!",
    }).valid,
    false
  );
  assert.equal(
    validateSignUpPayload({
      name: "Ada",
      email: "ada@example.com",
      password: "short",
    }).valid,
    false
  );
  assert.equal(
    validateSignUpPayload({
      name: "Ada",
      email: "ada@example.com",
      password: "        ",
    }).valid,
    false
  );
  assert.equal(
    validateSignUpPayload({
      name: "Ada",
      email: "ada@example.com",
      password: "StrongPassword123!",
      image: "javascript:alert(1)",
    }).valid,
    false
  );

  // Profile updates reject privileged fields and allow safe name/image
  assert.deepEqual(
    validateProfileUpdatePayload({
      name: "Grace Hopper",
      image: "https://cdn.example.com/avatar.png",
    }),
    { valid: true }
  );
  assert.deepEqual(validateProfileUpdatePayload({ image: null }), {
    valid: true,
  });
  for (const forbiddenUpdate of [
    { role: "admin" },
    { role: "writer" },
    { emailVerified: true },
    { email: "attacker@example.com" },
    { banned: false },
    { id: "other" },
  ]) {
    assert.equal(validateProfileUpdatePayload(forbiddenUpdate).valid, false);
  }
  assert.deepEqual(
    findForbiddenUserMutationFields({ name: "Ok", role: "admin", banned: false }),
    ["role", "banned"]
  );
  assert.equal(
    validateProfileUpdatePayload({ image: "data:text/html,<script>" }).valid,
    false
  );
  assert.equal(validatePasswordStrength("ValidPass123").valid, true);
  assert.equal(validatePasswordStrength("x".repeat(129)).valid, false);
});

test("Phase 2: Verification token hashing and non-exposing email dispatch stub", async () => {
  const token = "eyJhbGciOiJIUzI1NiJ9.payload.signature";
  const hash = hashVerificationToken(token);
  assert.equal(hash.length, 64);
  assert.notEqual(hash, token);
  assert.equal(
    buildConsumedVerificationIdentifier(token),
    `consumed-email-verify:${hash}`
  );

  assert.equal(isTransactionalEmailConfigured(), false);

  // Capture console.info to verify tokens/URLs are never logged
  const logged: unknown[][] = [];
  const origInfo = console.info;
  console.info = (...args: unknown[]) => {
    logged.push(args);
  };
  try {
    await dispatchVerificationEmail({
      user: { id: "usr_1", email: "reader@example.com", name: "Reader" },
      url: "https://api.quill.ng/api/auth/verify-email?token=SECRET_VERIFY_TOKEN",
      token: "SECRET_VERIFY_TOKEN",
    });
    await dispatchPasswordResetEmail({
      user: { id: "usr_1", email: "reader@example.com", name: "Reader" },
      url: "https://api.quill.ng/api/auth/reset-password/SECRET_RESET_TOKEN",
      token: "SECRET_RESET_TOKEN",
    });
  } finally {
    console.info = origInfo;
  }

  const serializedLogs = JSON.stringify(logged);
  assert.equal(serializedLogs.includes("SECRET_VERIFY_TOKEN"), false);
  assert.equal(serializedLogs.includes("SECRET_RESET_TOKEN"), false);
  assert.equal(serializedLogs.includes("reader@example.com"), false);
});
