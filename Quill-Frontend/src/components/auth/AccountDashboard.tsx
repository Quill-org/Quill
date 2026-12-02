"use client";

import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  authClient,
  isEmailNotVerifiedError,
  isSuspendedAccountError,
  MAX_PASSWORD_LENGTH,
  MIN_PASSWORD_LENGTH,
  toSafeAuthErrorMessage,
  validatePasswordChangeInput,
  validateProfileUpdateInput,
  type PasswordChangeFieldErrors,
  type ProfileUpdateFieldErrors,
} from "@/lib/auth";
import { isApiError } from "@/lib/api";
import type { AccountProfileData, AccountSessionItem } from "@/types/auth";
import { ErrorState, LoadingState } from "../AsyncFeedback";
import { useAuth } from "../AuthProvider";
import { AccountSavedContentSection } from "../engagement/AccountSavedContentSection";

function formatDisplayDate(raw: string | undefined): string {
  if (!raw) return "—";
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return raw;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parsed);
}

export function AccountDashboard() {
  const router = useRouter();
  const {
    status,
    errorMessage: authErrorMessage,
    signOutError,
    isMockPreview,
    isMutating,
    refreshSession,
    setAuthenticatedState,
    clearSessionState,
    signOut,
  } = useAuth();

  const [profile, setProfile] = useState<AccountProfileData | null>(null);
  const [sessions, setSessions] = useState<AccountSessionItem[]>([]);
  const [sessionsForbiddenMessage, setSessionsForbiddenMessage] = useState<
    string | null
  >(null);
  const [loadingAccount, setLoadingAccount] = useState(true);
  const [accountError, setAccountError] = useState<string | null>(null);

  // Profile form state
  const [nameInput, setNameInput] = useState("");
  const [imageInput, setImageInput] = useState("");
  const [profileFieldErrors, setProfileFieldErrors] =
    useState<ProfileUpdateFieldErrors>({});
  const [profileStatusMessage, setProfileStatusMessage] = useState<
    string | null
  >(null);
  const [profileErrorMessage, setProfileErrorMessage] = useState<string | null>(
    null
  );
  const [savingProfile, setSavingProfile] = useState(false);

  // Password form state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [revokeOtherSessions, setRevokeOtherSessions] = useState(true);
  const [passwordFieldErrors, setPasswordFieldErrors] =
    useState<PasswordChangeFieldErrors>({});
  const [passwordStatusMessage, setPasswordStatusMessage] = useState<
    string | null
  >(null);
  const [passwordErrorMessage, setPasswordErrorMessage] = useState<
    string | null
  >(null);
  const [savingPassword, setSavingPassword] = useState(false);

  // Session revocation state
  const [sessionStatusMessage, setSessionStatusMessage] = useState<
    string | null
  >(null);
  const [sessionErrorMessage, setSessionErrorMessage] = useState<string | null>(
    null
  );
  const [revokingKey, setRevokingKey] = useState<string | null>(null);
  const [localSignOutError, setLocalSignOutError] = useState<string | null>(
    null
  );

  const savingProfileRef = useRef(false);
  const savingPasswordRef = useRef(false);
  const revokingRef = useRef(false);

  const fetchAndApplyAccount = useCallback(async () => {
    try {
      const accountData = await authClient.getAccountProfile();
      setProfile(accountData);
      setNameInput(accountData.user.name);
      setImageInput(accountData.user.image ?? "");
      setAccountError(null);

      try {
        const sessionList = await authClient.listAccountSessions();
        setSessions(sessionList);
        setSessionsForbiddenMessage(null);
      } catch (err) {
        if (isEmailNotVerifiedError(err)) {
          setSessionsForbiddenMessage(
            "Verify your email address to inspect and revoke individual active sessions."
          );
        } else {
          setSessionsForbiddenMessage(toSafeAuthErrorMessage(err, "session"));
        }
        setSessions([]);
      }
    } catch (err) {
      if (isApiError(err) && err.status === 401) {
        clearSessionState();
        router.replace("/login?next=%2Faccount");
        return;
      }
      if (isSuspendedAccountError(err)) {
        await refreshSession({ authoritative: true });
        setAccountError(toSafeAuthErrorMessage(err, "session"));
        return;
      }
      setAccountError(toSafeAuthErrorMessage(err, "profile"));
    } finally {
      setLoadingAccount(false);
    }
  }, [clearSessionState, refreshSession, router]);

  const loadAccountData = useCallback(async () => {
    setLoadingAccount(true);
    setAccountError(null);
    setSessionsForbiddenMessage(null);
    await fetchAndApplyAccount();
  }, [fetchAndApplyAccount]);

  useEffect(() => {
    if (status === "unauthenticated") {
      router.replace("/login?next=%2Faccount");
      return;
    }
    if (status === "authenticated") {
      let cancelled = false;
      authClient
        .getAccountProfile()
        .then(async (accountData) => {
          if (cancelled) return;
          setProfile(accountData);
          setNameInput(accountData.user.name);
          setImageInput(accountData.user.image ?? "");
          setAccountError(null);

          try {
            const sessionList = await authClient.listAccountSessions();
            if (cancelled) return;
            setSessions(sessionList);
            setSessionsForbiddenMessage(null);
          } catch (err) {
            if (cancelled) return;
            if (isEmailNotVerifiedError(err)) {
              setSessionsForbiddenMessage(
                "Verify your email address to inspect and revoke individual active sessions."
              );
            } else {
              setSessionsForbiddenMessage(toSafeAuthErrorMessage(err, "session"));
            }
            setSessions([]);
          } finally {
            if (!cancelled) setLoadingAccount(false);
          }
        })
        .catch(async (err) => {
          if (cancelled) return;
          if (isApiError(err) && err.status === 401) {
            clearSessionState();
            router.replace("/login?next=%2Faccount");
            return;
          }
          if (isSuspendedAccountError(err)) {
            await refreshSession({ authoritative: true });
            if (!cancelled) {
              setAccountError(toSafeAuthErrorMessage(err, "session"));
              setLoadingAccount(false);
            }
            return;
          }
          setAccountError(toSafeAuthErrorMessage(err, "profile"));
          setLoadingAccount(false);
        });

      return () => {
        cancelled = true;
      };
    }
  }, [clearSessionState, refreshSession, router, status]);

  async function handleProfileSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile || savingProfileRef.current) return;

    setProfileStatusMessage(null);
    setProfileErrorMessage(null);

    const validation = validateProfileUpdateInput({
      name: nameInput,
      image: imageInput.trim() === "" ? null : imageInput,
    });
    if (!validation.valid || !validation.data) {
      setProfileFieldErrors(validation.fieldErrors);
      setProfileErrorMessage(
        validation.message || "Please check your profile inputs."
      );
      return;
    }

    setProfileFieldErrors({});
    savingProfileRef.current = true;
    setSavingProfile(true);
    try {
      const updatedUser = await authClient.updateAccountProfile(
        validation.data
      );
      setProfile((prev) =>
        prev
          ? {
              ...prev,
              user: updatedUser,
            }
          : prev
      );
      setNameInput(updatedUser.name);
      setImageInput(updatedUser.image ?? "");
      setAuthenticatedState(
        updatedUser,
        profile.currentSession
          ? {
              id: profile.currentSession.id,
              expiresAt: profile.currentSession.expiresAt,
              createdAt: profile.currentSession.createdAt,
              ipAddress: profile.currentSession.ipAddress,
              userAgent: profile.currentSession.userAgent,
            }
          : null,
        Boolean(profile.isMockPreview)
      );
      setProfileStatusMessage("Your reader profile has been updated.");
    } catch (err) {
      if (isApiError(err) && err.status === 401) {
        clearSessionState();
        router.replace("/login?next=%2Faccount");
        return;
      }
      setProfileErrorMessage(toSafeAuthErrorMessage(err, "profile"));
    } finally {
      savingProfileRef.current = false;
      setSavingProfile(false);
    }
  }

  async function handlePasswordSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingPasswordRef.current) return;
    setPasswordStatusMessage(null);
    setPasswordErrorMessage(null);

    const validation = validatePasswordChangeInput({
      currentPassword,
      newPassword,
      confirmNewPassword,
      revokeOtherSessions,
    });
    if (!validation.valid || !validation.data) {
      setPasswordFieldErrors(validation.fieldErrors);
      setPasswordErrorMessage(
        validation.message || "Please review your password entries."
      );
      return;
    }

    setPasswordFieldErrors({});
    savingPasswordRef.current = true;
    setSavingPassword(true);
    try {
      const response = await authClient.changeAccountPassword({
        ...validation.data,
        confirmNewPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      setPasswordStatusMessage(
        response.revokedOtherSessions
          ? "Password updated and other active sessions were signed out."
          : "Password updated."
      );
      const updatedSessions = await authClient
        .listAccountSessions()
        .catch(() => sessions);
      setSessions(updatedSessions);
    } catch (err) {
      if (isApiError(err) && err.status === 401) {
        clearSessionState();
        router.replace("/login?next=%2Faccount");
        return;
      }
      setPasswordErrorMessage(toSafeAuthErrorMessage(err, "password"));
    } finally {
      savingPasswordRef.current = false;
      setSavingPassword(false);
    }
  }

  async function handleRevokeSession(
    target: { id: string } | { scope: "others" | "all" }
  ) {
    if (revokingRef.current) return;
    const key = "id" in target ? target.id : target.scope;
    revokingRef.current = true;
    setRevokingKey(key);
    setSessionStatusMessage(null);
    setSessionErrorMessage(null);

    try {
      const result = await authClient.revokeAccountSession(target);
      if (result.revokedCurrentSession) {
        clearSessionState();
        router.replace("/login");
        return;
      }
      const nextSessions = await authClient.listAccountSessions();
      setSessions(nextSessions);
      setSessionStatusMessage(
        result.revokedCount === 1
          ? "Session signed out."
          : `${result.revokedCount} sessions signed out.`
      );
    } catch (err) {
      if (isApiError(err) && err.status === 401) {
        clearSessionState();
        router.replace("/login?next=%2Faccount");
        return;
      }
      setSessionErrorMessage(toSafeAuthErrorMessage(err, "session"));
    } finally {
      revokingRef.current = false;
      setRevokingKey(null);
    }
  }

  if (status === "loading") {
    return <LoadingState message="Verifying your reader session..." />;
  }

  if (status === "unauthenticated") {
    return (
      <div className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8">
        <p className="font-serif text-[22px] font-medium text-[#111827]">
          Sign in required
        </p>
        <p className="mt-2 text-[14px] text-[#6B7280]">
          Redirecting you to the Quill sign-in page...
        </p>
        <Link
          href="/login?next=%2Faccount"
          className="mt-4 inline-flex items-center border border-[#111827] bg-[#111827] px-4 py-2 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] transition-colors"
        >
          Continue to sign in
        </Link>
      </div>
    );
  }

  if (status === "error") {
    return (
      <ErrorState
        title="Unable to verify your session"
        message={
          authErrorMessage ||
          "Could not verify your Quill account session right now."
        }
        onRetry={() => void refreshSession({ authoritative: true })}
        retryLabel="Retry session check"
      />
    );
  }

  if (loadingAccount) {
    return <LoadingState message="Loading your Quill account details..." />;
  }

  if (accountError || !profile) {
    return (
      <ErrorState
        title="Unable to load account settings"
        message={
          accountError || "Your reader profile could not be retrieved right now."
        }
        onRetry={() => void loadAccountData()}
        retryLabel="Retry loading account"
      />
    );
  }

  const isVerified = profile.user.emailVerified;
  const hasCredentialProvider = profile.providers.some(
    (provider) => provider.hasPassword
  );

  return (
    <div className="space-y-8">
      {isMockPreview && (
        <div
          role="note"
          className="border border-[#E5E7EB] bg-[#FFFFFF] px-4 py-3 text-[13px] text-[#6B7280]"
        >
          Mock data mode is active. Changes shown here apply only to the local
          in-memory preview session.
        </div>
      )}

      {!isVerified && (
        <div
          role="alert"
          className="border border-[#D97706]/40 bg-[#FFFBEB] p-5 text-[14px] text-[#92400E]"
        >
          <p className="font-medium">Email verification required</p>
          <p className="mt-1 text-[13px]">
            Your account email is not verified yet. Verify your email before
            updating your profile, changing your password, or managing sessions.
          </p>
          <Link
            href={`/verify-email?email=${encodeURIComponent(profile.user.email)}`}
            className="mt-3 inline-flex items-center border border-[#92400E] px-3.5 py-1.5 text-[12px] font-medium text-[#92400E] hover:bg-[#92400E] hover:text-[#FFFFFF] transition-colors"
          >
            Go to email verification
          </Link>
        </div>
      )}

      {/* Identity Overview */}
      <section
        aria-labelledby="account-overview-heading"
        className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8"
      >
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5E7EB] pb-6">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
              Reader Identity
            </p>
            <h2
              id="account-overview-heading"
              className="mt-1.5 font-serif text-[26px] font-medium text-[#111827]"
            >
              {profile.user.name}
            </h2>
            <p className="mt-1 text-[14px] text-[#6B7280]">
              {profile.user.email}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="border border-[#E5E7EB] bg-[#FAFAF9] px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#111827]">
              Role: {profile.user.role}
            </span>
            <span
              className={`border px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] ${
                isVerified
                  ? "border-[#2563EB]/30 bg-[#FAFAF9] text-[#2563EB]"
                  : "border-[#D97706]/30 bg-[#FFFBEB] text-[#92400E]"
              }`}
            >
              {isVerified ? "Verified Email" : "Unverified"}
            </span>
          </div>
        </div>

        <dl className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-4 text-[13px]">
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6B7280]">
              Member Since
            </dt>
            <dd className="mt-1 text-[#111827]">
              {formatDisplayDate(profile.user.createdAt)}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[#6B7280]">
              Sign-In Method
            </dt>
            <dd className="mt-1 text-[#111827]">
              {profile.providers.length > 0
                ? profile.providers
                    .map((p) =>
                      p.providerId === "credential"
                        ? "Email & Password"
                        : p.providerId
                    )
                    .join(", ")
                : "Email & Password"}
            </dd>
          </div>
          <div className="sm:text-right">
            <button
              type="button"
              disabled={isMutating}
              onClick={async () => {
                setLocalSignOutError(null);
                const outcome = await signOut();
                if (!outcome.ok) {
                  setLocalSignOutError(
                    outcome.errorMessage || "Unable to sign out right now."
                  );
                  return;
                }
                router.replace("/login");
              }}
              className="inline-flex items-center border border-[#E5E7EB] bg-[#FFFFFF] px-4 py-2 text-[13px] font-medium text-[#111827] hover:border-[#111827] disabled:opacity-50 transition-colors"
            >
              {isMutating ? "Signing out..." : "Sign out of this session"}
            </button>
          </div>
        </dl>
        {(localSignOutError || signOutError) && (
          <div
            role="alert"
            className="mt-4 border border-[#DC2626]/30 bg-[#FEF2F2] p-3.5 text-[13px] text-[#991B1B]"
          >
            {localSignOutError || signOutError}
          </div>
        )}
      </section>

      {/* Saved Bookmarks & Favorites */}
      <AccountSavedContentSection />

      {/* Profile Settings */}
      <section
        aria-labelledby="profile-settings-heading"
        className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8"
      >
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
          Profile
        </p>
        <h2
          id="profile-settings-heading"
          className="mt-1.5 font-serif text-[24px] font-medium text-[#111827]"
        >
          Reader Details
        </h2>
        <p className="mt-1 text-[13px] text-[#6B7280]">
          Update your display name or optional avatar URL (http:// or
          https://). Email address and account role cannot be modified here.
        </p>

        {profileStatusMessage && (
          <div
            role="status"
            className="mt-5 border border-[#2563EB]/30 bg-[#FAFAF9] p-3.5 text-[13px] text-[#111827]"
          >
            {profileStatusMessage}
          </div>
        )}
        {profileErrorMessage && (
          <div
            role="alert"
            className="mt-5 border border-[#DC2626]/30 bg-[#FEF2F2] p-3.5 text-[13px] text-[#991B1B]"
          >
            {profileErrorMessage}
          </div>
        )}

        <form onSubmit={handleProfileSubmit} className="mt-5 space-y-4" noValidate>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="account-name"
                className="block text-[12px] font-semibold uppercase tracking-[0.1em] text-[#111827] mb-2"
              >
                Display Name
              </label>
              <input
                id="account-name"
                type="text"
                disabled={!isVerified || savingProfile}
                value={nameInput}
                onChange={(event) => {
                  setNameInput(event.target.value);
                  if (profileFieldErrors.name) {
                    setProfileFieldErrors((prev) => ({
                      ...prev,
                      name: undefined,
                    }));
                  }
                }}
                aria-invalid={Boolean(profileFieldErrors.name)}
                className="w-full border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 text-[14px] text-[#111827] disabled:opacity-60 focus:border-[#111827] focus:bg-[#FFFFFF] focus:outline-none"
              />
              {profileFieldErrors.name && (
                <p className="mt-1.5 text-[12px] text-[#991B1B]">
                  {profileFieldErrors.name}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="account-image"
                className="block text-[12px] font-semibold uppercase tracking-[0.1em] text-[#111827] mb-2"
              >
                Profile Image URL (Optional)
              </label>
              <input
                id="account-image"
                type="url"
                disabled={!isVerified || savingProfile}
                value={imageInput}
                onChange={(event) => {
                  setImageInput(event.target.value);
                  if (profileFieldErrors.image) {
                    setProfileFieldErrors((prev) => ({
                      ...prev,
                      image: undefined,
                    }));
                  }
                }}
                aria-invalid={Boolean(profileFieldErrors.image)}
                placeholder="https://example.com/avatar.jpg"
                className="w-full border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 text-[14px] text-[#111827] placeholder:text-[#6B7280] disabled:opacity-60 focus:border-[#111827] focus:bg-[#FFFFFF] focus:outline-none"
              />
              {profileFieldErrors.image && (
                <p className="mt-1.5 text-[12px] text-[#991B1B]">
                  {profileFieldErrors.image}
                </p>
              )}
            </div>
          </div>

          <button
            type="submit"
            disabled={!isVerified || savingProfile}
            className="inline-flex items-center border border-[#111827] bg-[#111827] px-5 py-2.5 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] disabled:opacity-50 transition-colors"
          >
            {savingProfile ? "Saving changes..." : "Save profile"}
          </button>
        </form>
      </section>

      {/* Password Change */}
      {hasCredentialProvider && (
        <section
          aria-labelledby="password-security-heading"
          className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8"
        >
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
            Security
          </p>
          <h2
            id="password-security-heading"
            className="mt-1.5 font-serif text-[24px] font-medium text-[#111827]"
          >
            Change Password
          </h2>
          <p className="mt-1 text-[13px] text-[#6B7280]">
            Rotate your password ({MIN_PASSWORD_LENGTH}&ndash;
            {MAX_PASSWORD_LENGTH} characters). You can sign out other active
            sessions automatically when updating your password.
          </p>

          {passwordStatusMessage && (
            <div
              role="status"
              className="mt-5 border border-[#2563EB]/30 bg-[#FAFAF9] p-3.5 text-[13px] text-[#111827]"
            >
              {passwordStatusMessage}
            </div>
          )}
          {passwordErrorMessage && (
            <div
              role="alert"
              className="mt-5 border border-[#DC2626]/30 bg-[#FEF2F2] p-3.5 text-[13px] text-[#991B1B]"
            >
              {passwordErrorMessage}
            </div>
          )}

          <form
            onSubmit={handlePasswordSubmit}
            className="mt-5 space-y-4"
            noValidate
          >
            <div>
              <label
                htmlFor="current-password"
                className="block text-[12px] font-semibold uppercase tracking-[0.1em] text-[#111827] mb-2"
              >
                Current Password
              </label>
              <input
                id="current-password"
                type="password"
                autoComplete="current-password"
                disabled={!isVerified || savingPassword}
                value={currentPassword}
                onChange={(event) => {
                  setCurrentPassword(event.target.value);
                  if (passwordFieldErrors.currentPassword) {
                    setPasswordFieldErrors((prev) => ({
                      ...prev,
                      currentPassword: undefined,
                    }));
                  }
                }}
                aria-invalid={Boolean(passwordFieldErrors.currentPassword)}
                className="w-full border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 text-[14px] text-[#111827] disabled:opacity-60 focus:border-[#111827] focus:bg-[#FFFFFF] focus:outline-none"
              />
              {passwordFieldErrors.currentPassword && (
                <p className="mt-1.5 text-[12px] text-[#991B1B]">
                  {passwordFieldErrors.currentPassword}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="new-password"
                  className="block text-[12px] font-semibold uppercase tracking-[0.1em] text-[#111827] mb-2"
                >
                  New Password
                </label>
                <input
                  id="new-password"
                  type="password"
                  autoComplete="new-password"
                  disabled={!isVerified || savingPassword}
                  value={newPassword}
                  onChange={(event) => {
                    setNewPassword(event.target.value);
                    if (passwordFieldErrors.newPassword) {
                      setPasswordFieldErrors((prev) => ({
                        ...prev,
                        newPassword: undefined,
                      }));
                    }
                  }}
                  aria-invalid={Boolean(passwordFieldErrors.newPassword)}
                  className="w-full border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 text-[14px] text-[#111827] disabled:opacity-60 focus:border-[#111827] focus:bg-[#FFFFFF] focus:outline-none"
                />
                {passwordFieldErrors.newPassword && (
                  <p className="mt-1.5 text-[12px] text-[#991B1B]">
                    {passwordFieldErrors.newPassword}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="confirm-new-password"
                  className="block text-[12px] font-semibold uppercase tracking-[0.1em] text-[#111827] mb-2"
                >
                  Confirm New Password
                </label>
                <input
                  id="confirm-new-password"
                  type="password"
                  autoComplete="new-password"
                  disabled={!isVerified || savingPassword}
                  value={confirmNewPassword}
                  onChange={(event) => {
                    setConfirmNewPassword(event.target.value);
                    if (passwordFieldErrors.confirmNewPassword) {
                      setPasswordFieldErrors((prev) => ({
                        ...prev,
                        confirmNewPassword: undefined,
                      }));
                    }
                  }}
                  aria-invalid={Boolean(passwordFieldErrors.confirmNewPassword)}
                  className="w-full border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 text-[14px] text-[#111827] disabled:opacity-60 focus:border-[#111827] focus:bg-[#FFFFFF] focus:outline-none"
                />
                {passwordFieldErrors.confirmNewPassword && (
                  <p className="mt-1.5 text-[12px] text-[#991B1B]">
                    {passwordFieldErrors.confirmNewPassword}
                  </p>
                )}
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-[13px] text-[#6B7280] cursor-pointer">
              <input
                type="checkbox"
                disabled={!isVerified || savingPassword}
                checked={revokeOtherSessions}
                onChange={(event) =>
                  setRevokeOtherSessions(event.target.checked)
                }
                className="h-4 w-4 border border-[#E5E7EB] accent-[#111827]"
              />
              <span>Sign out my other active browser sessions</span>
            </label>

            <button
              type="submit"
              disabled={!isVerified || savingPassword}
              className="inline-flex items-center border border-[#111827] bg-[#111827] px-5 py-2.5 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] disabled:opacity-50 transition-colors"
            >
              {savingPassword ? "Updating password..." : "Update password"}
            </button>
          </form>
        </section>
      )}

      {/* Active Sessions */}
      <section
        aria-labelledby="active-sessions-heading"
        className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8"
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
              Sessions
            </p>
            <h2
              id="active-sessions-heading"
              className="mt-1.5 font-serif text-[24px] font-medium text-[#111827]"
            >
              Active Sessions
            </h2>
            <p className="mt-1 text-[13px] text-[#6B7280]">
              Review devices signed in to your account and sign out sessions
              you no longer recognize.
            </p>
          </div>

          {isVerified && sessions.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {sessions.length > 1 && (
                <button
                  type="button"
                  disabled={revokingKey !== null}
                  onClick={() => void handleRevokeSession({ scope: "others" })}
                  className="inline-flex items-center border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2 text-[12px] font-medium text-[#111827] hover:border-[#111827] disabled:opacity-50 transition-colors"
                >
                  {revokingKey === "others"
                    ? "Signing out..."
                    : "Sign out other sessions"}
                </button>
              )}
              <button
                type="button"
                disabled={revokingKey !== null}
                onClick={() => void handleRevokeSession({ scope: "all" })}
                className="inline-flex items-center border border-[#DC2626]/40 bg-[#FFFFFF] px-3.5 py-2 text-[12px] font-medium text-[#991B1B] hover:border-[#DC2626] disabled:opacity-50 transition-colors"
              >
                {revokingKey === "all"
                  ? "Signing out all..."
                  : "Sign out all sessions"}
              </button>
            </div>
          )}
        </div>

        {sessionStatusMessage && (
          <div
            role="status"
            className="mt-5 border border-[#2563EB]/30 bg-[#FAFAF9] p-3.5 text-[13px] text-[#111827]"
          >
            {sessionStatusMessage}
          </div>
        )}
        {sessionErrorMessage && (
          <div
            role="alert"
            className="mt-5 border border-[#DC2626]/30 bg-[#FEF2F2] p-3.5 text-[13px] text-[#991B1B]"
          >
            {sessionErrorMessage}
          </div>
        )}

        {sessionsForbiddenMessage ? (
          <p className="mt-5 text-[13px] text-[#6B7280]">
            {sessionsForbiddenMessage}
          </p>
        ) : sessions.length === 0 ? (
          <p className="mt-5 text-[13px] text-[#6B7280]">
            No active session records were returned.
          </p>
        ) : (
          <ul className="mt-6 divide-y divide-[#E5E7EB] border-y border-[#E5E7EB]">
            {sessions.map((item) => (
              <li
                key={item.id}
                className="py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[14px] font-medium text-[#111827] truncate">
                      {item.userAgent || "Browser session"}
                    </p>
                    {item.isCurrent && (
                      <span className="border border-[#2563EB]/30 bg-[#FAFAF9] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[#2563EB]">
                        Current
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[12px] text-[#6B7280]">
                    {item.ipAddress ? `IP ${item.ipAddress} · ` : ""}
                    Started {formatDisplayDate(item.createdAt)} · Expires{" "}
                    {formatDisplayDate(item.expiresAt)}
                  </p>
                </div>

                <button
                  type="button"
                  disabled={revokingKey !== null}
                  onClick={() => void handleRevokeSession({ id: item.id })}
                  className="inline-flex shrink-0 items-center border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-1.5 text-[12px] font-medium text-[#111827] hover:border-[#111827] disabled:opacity-50 transition-colors"
                >
                  {revokingKey === item.id
                    ? "Revoking..."
                    : item.isCurrent
                      ? "Sign out"
                      : "Revoke"}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
