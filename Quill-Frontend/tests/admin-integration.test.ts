import test from "node:test";
import assert from "node:assert/strict";

import { ApiError, createApiClient, isApiError } from "../src/lib/api/index.ts";
import {
  createQuillAdminClient,
  isAuthorizedAdminRole,
  toSafeAdminErrorMessage,
  validateAccountStatusInput,
  validateAdminContentEditInput,
  validateAdminSettingsInput,
  validateRoleAssignmentInput,
} from "../src/lib/admin/index.ts";

function jsonEnvelope(data: unknown, status = 200): Response {
  return new Response(JSON.stringify({ ok: true, data }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function errorEnvelope(
  code: string,
  message: string,
  status: number
): Response {
  return new Response(JSON.stringify({ ok: false, error: { code, message } }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

test("admin role gating and validation reject non-admins, forbidden fields, and workflow status jumps", () => {
  assert.equal(isAuthorizedAdminRole(null), false);
  assert.equal(isAuthorizedAdminRole("reader"), false);
  assert.equal(isAuthorizedAdminRole("writer"), false);
  assert.equal(isAuthorizedAdminRole("editor"), false);
  assert.equal(isAuthorizedAdminRole("admin"), true);

  const forbiddenRole = validateRoleAssignmentInput({
    role: "editor",
    passwordHash: "hacked",
  } as unknown as Parameters<typeof validateRoleAssignmentInput>[0]);
  assert.equal(forbiddenRole.valid, false);

  const shortSuspend = validateAccountStatusInput({
    action: "suspend",
    reason: "no",
  });
  assert.equal(shortSuspend.valid, false);
  assert.ok(shortSuspend.fieldErrors.reason);

  const validSuspend = validateAccountStatusInput({
    action: "suspend",
    reason: "Repeated policy violation",
    expiresInDays: 14,
  });
  assert.equal(validSuspend.valid, true);
  assert.equal(validSuspend.data?.expiresInDays, 14);

  const statusJump = validateAdminContentEditInput({
    title: "Updated title",
    status: "published",
  });
  assert.equal(statusJump.valid, false);
  assert.match(statusJump.message || "", /editorial review workflow/i);

  const badSettings = validateAdminSettingsInput({
    siteName: "Quill",
    tagline: "OK",
    heroHeadline: "Short",
    heroSubheadline: "Too short",
    announcementText: "",
    announcementHref: "",
    contactEmail: "not-an-email",
  });
  assert.equal(badSettings.valid, false);
  assert.ok(badSettings.fieldErrors.contactEmail);
});

test("admin API client sends credentials, maps dashboard/users/content/audit/settings, and never falls back to mock", async () => {
  const requests: Array<{ url: string; method: string; body?: string; credentials?: string }> = [];

  const mockUserDetail = {
    id: "usr_target",
    name: "Zainab Diallo",
    email: "zainab@quill.africa",
    emailVerified: true,
    image: null,
    role: "writer",
    status: "active",
    banned: false,
    banReason: null,
    banExpires: null,
    createdAt: "2026-10-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    activeSessionCount: 1,
    authoredContentCount: 4,
    linkedAuthor: { id: "aut_1", name: "Zainab Diallo", slug: "zainab-diallo" },
    providers: ["credential"],
  };

  const fetchImpl: typeof fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input.toString();
    const method = init?.method ?? "GET";
    requests.push({
      url,
      method,
      body: typeof init?.body === "string" ? init.body : undefined,
      credentials: init?.credentials,
    });

    if (url.endsWith("/admin/dashboard")) {
      return jsonEnvelope({
        users: {
          total: 12,
          verifiedCount: 10,
          suspendedCount: 1,
          byRole: { reader: 7, writer: 3, editor: 1, admin: 1 },
        },
        content: {
          total: 8,
          publishedCount: 4,
          draftCount: 1,
          submittedCount: 1,
          inReviewCount: 1,
          revisionRequestedCount: 0,
          approvedCount: 1,
          archivedCount: 0,
        },
        recentAudit: [
          {
            id: "aud_1",
            actorUserId: "usr_admin",
            actor: { id: "usr_admin", name: "Amina", role: "admin" },
            action: "admin.user_role_updated",
            entityType: "user",
            entityId: "usr_target",
            details: { nextRole: "editor" },
            createdAt: "2026-12-03T10:00:00.000Z",
          },
        ],
      });
    }

    if (url.includes("/admin/users/usr_target/role")) {
      return jsonEnvelope({ user: { ...mockUserDetail, role: "editor" } });
    }

    if (url.includes("/admin/users/usr_target/status")) {
      return jsonEnvelope({
        user: {
          ...mockUserDetail,
          status: "suspended",
          banned: true,
          banReason: "Policy violation",
          activeSessionCount: 0,
        },
      });
    }

    if (url.includes("/admin/users/usr_target")) {
      return jsonEnvelope({ user: mockUserDetail });
    }

    if (url.includes("/admin/users")) {
      return jsonEnvelope({
        items: [mockUserDetail],
        pagination: {
          page: 1,
          pageSize: 20,
          total: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      });
    }

    if (url.includes("/admin/audit-log")) {
      return jsonEnvelope({
        items: [
          {
            id: "aud_1",
            actorUserId: "usr_admin",
            actor: { id: "usr_admin", name: "Amina", role: "admin" },
            action: "admin.user_role_updated",
            entityType: "user",
            entityId: "usr_target",
            details: {},
            createdAt: "2026-12-03T10:00:00.000Z",
          },
        ],
        pagination: {
          page: 1,
          pageSize: 20,
          total: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      });
    }

    if (url.includes("/admin/settings") && method === "GET") {
      return jsonEnvelope({
        settings: {
          siteName: "Quill",
          tagline: "African intelligence.",
          heroHeadline: "Shaping policy across African markets.",
          heroSubheadline: "Verified research, guides, and reporting.",
          announcementText: "",
          announcementHref: "",
          contactEmail: "editorial@quill.africa",
        },
        staffUsers: [],
        currentRole: "admin",
      });
    }

    return errorEnvelope("FORBIDDEN", "Administrator privileges are required.", 403);
  };

  const api = createApiClient({
    baseUrl: "https://api.quill.test",
    versionPrefix: "/api/v1",
    fetchImpl,
  });

  const client = createQuillAdminClient({
    http: api,
    resolveDataSource: () => "api",
  });

  const dashboard = await client.getDashboard();
  assert.equal(dashboard.users.total, 12);
  assert.equal(dashboard.recentAudit[0]?.action, "admin.user_role_updated");

  const users = await client.listUsers({ role: "writer", q: "Zainab" });
  assert.equal(users.items.length, 1);

  const roleUpdated = await client.updateUserRole("usr_target", {
    role: "editor",
    reason: "Lead desk",
  });
  assert.equal(roleUpdated.role, "editor");

  const suspended = await client.updateUserStatus("usr_target", {
    action: "suspend",
    reason: "Policy violation",
  });
  assert.equal(suspended.status, "suspended");
  assert.equal(suspended.activeSessionCount, 0);

  const logs = await client.listAuditLogs({ action: "admin.user" });
  assert.equal(logs.items.length, 1);

  const settings = await client.getSettings();
  assert.equal(settings.settings.contactEmail, "editorial@quill.africa");

  assert.ok(requests.every((r) => r.credentials === "include"));

  // API error must surface directly with zero fallback to mock data
  const failingApi = createApiClient({
    baseUrl: "https://api.quill.test",
    versionPrefix: "/api/v1",
    fetchImpl: async () =>
      errorEnvelope(
        "CONFLICT",
        "Cannot demote the final active administrator.",
        409
      ),
  });
  const failingClient = createQuillAdminClient({
    http: failingApi,
    resolveDataSource: () => "api",
  });

  await assert.rejects(
    () =>
      failingClient.updateUserRole("usr_admin_1", {
        role: "reader",
      }),
    (err: unknown) =>
      isApiError(err) &&
      err.status === 409 &&
      toSafeAdminErrorMessage(err, "role_update").includes("final active")
  );
});

test("mock mode admin client enforces admin access, self/final-admin guards, and read-only audit append", async () => {
  let actor: {
    authenticated: boolean;
    role: "reader" | "writer" | "editor" | "admin" | null;
    emailVerified: boolean;
    userId: string;
    name: string;
  } = {
    authenticated: true,
    role: "editor",
    emailVerified: true,
    userId: "usr_mock_editor_1",
    name: "Kwame Mensah",
  };

  const client = createQuillAdminClient({
    resolveDataSource: () => "mock",
    getMockActor: () => actor,
  });

  await assert.rejects(
    () => client.getDashboard(),
    (err: unknown) => err instanceof ApiError && err.status === 403
  );

  actor = {
    authenticated: true,
    role: "admin",
    emailVerified: true,
    userId: "usr_mock_admin_1",
    name: "Amina Okafor",
  };

  // Self-demotion & self-suspension blocked
  await assert.rejects(
    () => client.updateUserRole("usr_mock_admin_1", { role: "reader" }),
    (err: unknown) => err instanceof ApiError && err.status === 403
  );
  await assert.rejects(
    () =>
      client.updateUserStatus("usr_mock_admin_1", {
        action: "suspend",
        reason: "Self lock attempt",
      }),
    (err: unknown) => err instanceof ApiError && err.status === 403
  );

  // Promote editor -> reader creates audit entry cleanly
  const promoted = await client.updateUserRole("usr_mock_writer_1", {
    role: "editor",
    reason: "Editorial expansion",
  });
  assert.equal(promoted.role, "editor");

  const logs = await client.listAuditLogs({ action: "admin.user.role_updated" });
  assert.ok(logs.items.some((e) => e.entityId === "usr_mock_writer_1"));
});
