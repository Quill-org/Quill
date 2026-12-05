import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { approveWriteUp, denyWriteUp } from "../src/lib/admin/review-actions.ts";
import type { QuillEditorialClient } from "../src/lib/editorial/index.ts";
import type { EditorialSubmission } from "../src/types/editorial.ts";

function makeSubmission(status: EditorialSubmission["status"]): EditorialSubmission {
  return {
    id: "sub_1",
    slug: "sample-piece",
    contentType: "article",
    title: "Sample Piece",
    summary: "Short editorial summary for testing.",
    bodyMarkdown: "## Heading\n\nBody text content for testing editorial review.",
    coverImageUrl: null,
    coverImageAlt: null,
    categoryId: null,
    categoryName: null,
    region: null,
    sourceName: null,
    sourceUrl: null,
    topics: [],
    tags: [],
    readingTimeMinutes: 2,
    seoTitle: null,
    seoDescription: null,
    status,
    publishedAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    author: null,
    writerUser: null,
    assignedReviewer: null,
    tagIds: [],
    latestReview: null,
    reviews: [],
    isMockPreview: true,
  };
}

test("approveWriteUp and denyWriteUp chain beginReview cleanly from submitted status", async () => {
  const calls: string[] = [];
  const stubClient = {
    async beginReview(id: string) {
      calls.push(`begin:${id}`);
      return makeSubmission("in_review");
    },
    async approveSubmission(id: string) {
      calls.push(`approve:${id}`);
      return makeSubmission("approved");
    },
    async publishSubmission(id: string) {
      calls.push(`publish:${id}`);
      return makeSubmission("published");
    },
    async requestRevisions(id: string, input: { feedback: string }) {
      calls.push(`deny:${id}:${input.feedback}`);
      return makeSubmission("revision_requested");
    },
  } as unknown as QuillEditorialClient;

  const published = await approveWriteUp("sub_1", "submitted", {
    publishNow: true,
    client: stubClient,
  });
  assert.equal(published.status, "published");
  assert.deepEqual(calls, ["begin:sub_1", "approve:sub_1", "publish:sub_1"]);

  calls.length = 0;
  await approveWriteUp("sub_2", "approved", {
    publishNow: true,
    client: stubClient,
  });
  assert.deepEqual(calls, ["publish:sub_2"]);

  await assert.rejects(
    () => denyWriteUp("sub_3", "submitted", "too short", stubClient),
    /at least 10 characters/
  );

  calls.length = 0;
  const denied = await denyWriteUp(
    "sub_3",
    "submitted",
    "Please add primary institutional citations.",
    stubClient
  );
  assert.equal(denied.status, "revision_requested");
  assert.deepEqual(calls, [
    "begin:sub_3",
    "deny:sub_3:Please add primary institutional citations.",
  ]);
});

test("Account and writer UIs use upload controls instead of raw image URL text inputs and keep checkpoint chain", () => {
  const accountSrc = fs.readFileSync(
    path.join(process.cwd(), "src", "components", "auth", "AccountDashboard.tsx"),
    "utf8"
  );
  assert.doesNotMatch(accountSrc, /Profile image URL/i);
  assert.match(accountSrc, /uploadAccountAvatar/);

  const writerProfileSrc = fs.readFileSync(
    path.join(
      process.cwd(),
      "src",
      "components",
      "writer",
      "WriterProfileEditor.tsx"
    ),
    "utf8"
  );
  assert.doesNotMatch(writerProfileSrc, /Avatar Image URL/i);
  assert.match(writerProfileSrc, /writerClient\.uploadMedia/);

  const draftEditorSrc = fs.readFileSync(
    path.join(process.cwd(), "src", "components", "writer", "DraftEditor.tsx"),
    "utf8"
  );
  assert.doesNotMatch(draftEditorSrc, /Cover Image URL/i);
  assert.doesNotMatch(draftEditorSrc, /Step 1 of/);
  assert.doesNotMatch(draftEditorSrc, /lg:flex-row/);
  assert.match(draftEditorSrc, /flex-row items-start/);
  assert.match(draftEditorSrc, /DraftStepRail/);
  assert.match(draftEditorSrc, /\+ Add cover image/);

  const railSrc = fs.readFileSync(
    path.join(process.cwd(), "src", "components", "writer", "DraftStepRail.tsx"),
    "utf8"
  );
  assert.doesNotMatch(railSrc, /lg:hidden/);
  assert.doesNotMatch(railSrc, /\{index \+ 1\}/);
  assert.doesNotMatch(railSrc, /Step \{/);
  assert.doesNotMatch(railSrc, /\/\{steps\.length\}/);
  assert.doesNotMatch(railSrc, /rounded-full/);
  assert.doesNotMatch(railSrc, /<circle/);
  assert.doesNotMatch(railSrc, /shadow-/);
  assert.match(railSrc, /<Pencil/);
  assert.match(railSrc, /<svg/);
});

test("Sign-out confirmation uses black & white Quill modal and redirects home instead of /login", () => {
  const modalSrc = fs.readFileSync(
    path.join(
      process.cwd(),
      "src",
      "components",
      "auth",
      "SignOutConfirmModal.tsx"
    ),
    "utf8"
  );
  assert.match(modalSrc, /role="dialog"/);
  assert.match(modalSrc, /QuillLogo/);
  assert.match(modalSrc, /bg-\[#FFFFFF\]/);
  assert.match(modalSrc, /bg-\[#111827\]/);
  assert.match(modalSrc, /returned to the home page|taken back to the home page/i);

  const authProviderSrc = fs.readFileSync(
    path.join(process.cwd(), "src", "components", "AuthProvider.tsx"),
    "utf8"
  );
  assert.match(authProviderSrc, /SignOutConfirmModal/);
  assert.match(authProviderSrc, /router\.replace\("\/"\)/);
  assert.doesNotMatch(authProviderSrc, /router\.replace\("\/login/);

  const navControlsSrc = fs.readFileSync(
    path.join(process.cwd(), "src", "components", "auth", "AuthNavControls.tsx"),
    "utf8"
  );
  assert.match(navControlsSrc, /requestSignOut/);
  assert.doesNotMatch(navControlsSrc, /router\.replace\("\/login/);

  const accountSrc = fs.readFileSync(
    path.join(process.cwd(), "src", "components", "auth", "AccountDashboard.tsx"),
    "utf8"
  );
  assert.match(accountSrc, /requestSignOut/);
  assert.match(accountSrc, /isSigningOutRedirect/);
  assert.match(accountSrc, /router\.replace\("\/"\)/);
  assert.doesNotMatch(accountSrc, /router\.replace\("\/login"\)/);

  for (const guardRelPath of [
    ["src", "components", "admin", "AdminGuard.tsx"],
    ["src", "components", "writer", "WriterGuard.tsx"],
    ["src", "components", "editorial", "EditorialGuard.tsx"],
  ]) {
    const guardSrc = fs.readFileSync(
      path.join(process.cwd(), ...guardRelPath),
      "utf8"
    );
    assert.match(guardSrc, /isSigningOutRedirect/);
  }
});
