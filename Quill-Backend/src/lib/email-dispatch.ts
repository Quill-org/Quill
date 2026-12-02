/**
 * Transactional email delivery (verification & password recovery) is intentionally
 * deferred to Phase 9. Until an email provider is integrated, dispatch handlers
 * never expose raw tokens/URLs in logs or public HTTP responses.
 */
export function isTransactionalEmailConfigured(): boolean {
  return false;
}

export async function dispatchVerificationEmail(
  data: {
    user: { id: string; email: string; name: string };
    url: string;
    token: string;
  },
  _request?: Request
): Promise<void> {
  void data.url;
  void data.token;
  void _request;

  console.info(
    "[Auth Email] Verification email dispatch skipped: transactional email provider is not configured (deferred to Phase 9).",
    { userId: data.user.id }
  );
}

export async function dispatchPasswordResetEmail(
  data: {
    user: { id: string; email: string; name: string };
    url: string;
    token: string;
  },
  _request?: Request
): Promise<void> {
  void data.url;
  void data.token;
  void _request;

  console.info(
    "[Auth Email] Password reset email dispatch skipped: transactional email provider is not configured (deferred to Phase 9).",
    { userId: data.user.id }
  );
}
