"use client";

import {
  FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  Bookmark,
  Heart,
  LogOut,
  Monitor,
  Plus,
  UserCheck,
} from "lucide-react";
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
import { isAuthorizedAdminRole } from "@/lib/admin";
import { isAuthorizedEditorialRole } from "@/lib/editorial";
import { isApiError } from "@/lib/api";
import type { AccountProfileData, AccountSessionItem } from "@/types/auth";
import { ErrorState, LoadingState } from "../AsyncFeedback";
import { useAuth } from "../AuthProvider";
import { AdminDashboardView } from "../admin/AdminDashboardView";
import { AccountSavedContentSection } from "../engagement/AccountSavedContentSection";
import { useEngagement } from "../EngagementProvider";
import { isAuthorizedWriterRole } from "../writer/WriterGuard";

type AccountTabId = "overview" | "saved" | "profile" | "security" | "workspace";

function parseAccountTab(rawTab: string | null): AccountTabId | null {
  if (rawTab === "admin") {
    return "workspace";
  }
  if (
    rawTab === "overview" ||
    rawTab === "saved" ||
    rawTab === "profile" ||
    rawTab === "security" ||
    rawTab === "workspace"
  ) {
    return rawTab;
  }
  return null;
}

function subscribePopstate(callback: () => void) {
  if (typeof window === "undefined") {
    return () => {};
  }
  window.addEventListener("popstate", callback);
  return () => {
    window.removeEventListener("popstate", callback);
  };
}

function getClientUrlTab(): AccountTabId | null {
  if (typeof window === "undefined") return null;
  return parseAccountTab(new URLSearchParams(window.location.search).get("tab"));
}

function getServerUrlTab(): AccountTabId | null {
  return null;
}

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

function getInitials(name: string, email: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  if (parts[0]) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  return email.slice(0, 2).toUpperCase() || "Q";
}

function formatProviderLabel(providerId: string): string {
  if (providerId === "credential") return "Email & Password";
  if (providerId === "google") return "Google";
  return providerId.charAt(0).toUpperCase() + providerId.slice(1);
}

export function AccountDashboard() {
  const router = useRouter();
  const {
    status,
    user: authUser,
    errorMessage: authErrorMessage,
    signOutError,
    isMockPreview,
    isMutating,
    isSigningOutRedirect,
    refreshSession,
    setAuthenticatedState,
    clearSessionState,
    markSigningOutRedirect,
    requestSignOut,
  } = useAuth();
  const { bookmarks, favorites, bookmarksPagination, favoritesPagination } =
    useEngagement();

  const [tabOverride, setTabOverride] = useState<AccountTabId | null>(null);
  const urlTab = useSyncExternalStore(
    subscribePopstate,
    getClientUrlTab,
    getServerUrlTab
  );
  const activeTab: AccountTabId = tabOverride ?? urlTab ?? "overview";
  const [profile, setProfile] = useState<AccountProfileData | null>(null);
  const [sessions, setSessions] = useState<AccountSessionItem[]>([]);
  const [sessionsForbiddenMessage, setSessionsForbiddenMessage] = useState<
    string | null
  >(null);
  const [loadingAccount, setLoadingAccount] = useState(true);
  const [accountError, setAccountError] = useState<string | null>(null);

  const [nameInput, setNameInput] = useState("");
  const [profileFieldErrors, setProfileFieldErrors] =
    useState<ProfileUpdateFieldErrors>({});
  const [profileStatusMessage, setProfileStatusMessage] = useState<
    string | null
  >(null);
  const [profileErrorMessage, setProfileErrorMessage] = useState<string | null>(
    null
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [avatarErrorMessage, setAvatarErrorMessage] = useState<string | null>(
    null
  );
  const [avatarLoadFailed, setAvatarLoadFailed] = useState(false);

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

  const [sessionStatusMessage, setSessionStatusMessage] = useState<
    string | null
  >(null);
  const [sessionErrorMessage, setSessionErrorMessage] = useState<string | null>(
    null
  );
  const [revokingKey, setRevokingKey] = useState<string | null>(null);

  const savingProfileRef = useRef(false);
  const uploadingAvatarRef = useRef(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const savingPasswordRef = useRef(false);
  const revokingRef = useRef(false);

  const selectTab = useCallback((nextTab: AccountTabId) => {
    setTabOverride(nextTab);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (nextTab === "overview") {
        url.searchParams.delete("tab");
      } else {
        url.searchParams.set("tab", nextTab);
      }
      window.history.replaceState({}, "", url.toString());
    }
  }, []);

  const syncAuthContextFromProfile = useCallback(
    (accountData: AccountProfileData) => {
      if (
        !authUser ||
        authUser.role !== accountData.user.role ||
        authUser.name !== accountData.user.name ||
        authUser.image !== accountData.user.image ||
        authUser.emailVerified !== accountData.user.emailVerified
      ) {
        setAuthenticatedState(
          accountData.user,
          accountData.currentSession
            ? {
                id: accountData.currentSession.id,
                expiresAt: accountData.currentSession.expiresAt,
                createdAt: accountData.currentSession.createdAt,
                ipAddress: accountData.currentSession.ipAddress,
                userAgent: accountData.currentSession.userAgent,
              }
            : null,
          Boolean(accountData.isMockPreview)
        );
      }
    },
    [authUser, setAuthenticatedState]
  );

  const fetchAndApplyAccount = useCallback(async () => {
    try {
      const accountData = await authClient.getAccountProfile();
      setProfile(accountData);
      setNameInput(accountData.user.name);
      setAvatarLoadFailed(false);
      setAccountError(null);
      syncAuthContextFromProfile(accountData);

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
  }, [clearSessionState, refreshSession, router, syncAuthContextFromProfile]);

  const loadAccountData = useCallback(async () => {
    setLoadingAccount(true);
    setAccountError(null);
    setSessionsForbiddenMessage(null);
    await fetchAndApplyAccount();
  }, [fetchAndApplyAccount]);

  useEffect(() => {
    if (status === "unauthenticated") {
      if (!isSigningOutRedirect) {
        router.replace("/login?next=%2Faccount");
      }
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
          setAvatarLoadFailed(false);
          setAccountError(null);
          syncAuthContextFromProfile(accountData);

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
  }, [
    clearSessionState,
    isSigningOutRedirect,
    refreshSession,
    router,
    status,
    syncAuthContextFromProfile,
  ]);

  async function handleProfileSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!profile || savingProfileRef.current) return;

    setProfileStatusMessage(null);
    setProfileErrorMessage(null);

    const validation = validateProfileUpdateInput({
      name: nameInput,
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
      setProfileStatusMessage("Profile changes saved.");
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

  async function handleAvatarUpload(file: File | undefined) {
    if (!file || !profile || !profile.user.emailVerified || uploadingAvatarRef.current) {
      return;
    }
    setAvatarErrorMessage(null);
    setProfileStatusMessage(null);
    uploadingAvatarRef.current = true;
    setUploadingAvatar(true);

    try {
      const updatedUser = await authClient.uploadAccountAvatar(file);
      setAvatarLoadFailed(false);
      setProfile((prev) =>
        prev ? { ...prev, user: updatedUser } : prev
      );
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
      setProfileStatusMessage("Profile photo updated.");
    } catch (err) {
      if (isApiError(err) && err.status === 401) {
        clearSessionState();
        router.replace("/login?next=%2Faccount");
        return;
      }
      setAvatarErrorMessage(toSafeAuthErrorMessage(err, "profile"));
    } finally {
      uploadingAvatarRef.current = false;
      setUploadingAvatar(false);
      if (avatarInputRef.current) {
        avatarInputRef.current.value = "";
      }
    }
  }

  async function handleAvatarRemove() {
    if (!profile || !profile.user.emailVerified || uploadingAvatarRef.current) {
      return;
    }
    setAvatarErrorMessage(null);
    setProfileStatusMessage(null);
    uploadingAvatarRef.current = true;
    setUploadingAvatar(true);

    try {
      const updatedUser = await authClient.removeAccountAvatar();
      setAvatarLoadFailed(false);
      setProfile((prev) =>
        prev ? { ...prev, user: updatedUser } : prev
      );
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
      setProfileStatusMessage("Profile photo removed.");
    } catch (err) {
      setAvatarErrorMessage(toSafeAuthErrorMessage(err, "profile"));
    } finally {
      uploadingAvatarRef.current = false;
      setUploadingAvatar(false);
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
    const actionKey = "id" in target ? target.id : target.scope;
    revokingRef.current = true;
    setRevokingKey(actionKey);
    setSessionStatusMessage(null);
    setSessionErrorMessage(null);

    try {
      const result = await authClient.revokeAccountSession(target);
      if (result.revokedCurrentSession) {
        markSigningOutRedirect();
        clearSessionState();
        router.replace("/");
        router.refresh();
        return;
      }

      const refreshedSessions = await authClient
        .listAccountSessions()
        .catch(() => sessions);
      setSessions(refreshedSessions);
      setSessionStatusMessage(
        "scope" in target && target.scope === "others"
          ? result.revokedCount > 0
            ? `Signed out ${result.revokedCount} other session${result.revokedCount === 1 ? "" : "s"}.`
            : "No other active sessions were found."
          : "Session revoked."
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

  if (status === "loading" || (status === "authenticated" && loadingAccount)) {
    return <LoadingState message="Loading your Quill account..." />;
  }

  if (status === "unauthenticated") {
    return (
      <LoadingState
        message={
          isSigningOutRedirect
            ? "Returning to Quill home..."
            : "Redirecting to sign in..."
        }
      />
    );
  }

  if (status === "error" || accountError) {
    return (
      <ErrorState
        title="Unable to load your account"
        message={
          accountError ||
          authErrorMessage ||
          "Could not confirm your session with the Quill backend."
        }
        onRetry={() => {
          void refreshSession({ authoritative: true }).then((ok) => {
            if (ok) void loadAccountData();
          });
        }}
      />
    );
  }

  if (!profile) {
    return null;
  }

  const isVerified = profile.user.emailVerified;
  const isAdmin = isAuthorizedAdminRole(profile.user.role);
  const canEdit = isAuthorizedEditorialRole(profile.user.role);
  const canWrite = isAuthorizedWriterRole(profile.user.role);
  const hasStaffWorkspace = isAdmin || canEdit || canWrite;
  const hasCredentialProvider =
    profile.providers.length === 0 ||
    profile.providers.some((p) => p.providerId === "credential");

  const signInMethodText =
    profile.providers.length > 0
      ? profile.providers.map((p) => formatProviderLabel(p.providerId)).join(", ")
      : "Email & Password";

  const savedTotal = bookmarksPagination?.total ?? bookmarks.length;
  const favoritesTotal = favoritesPagination?.total ?? favorites.length;
  const recentCombined = [...bookmarks, ...favorites].slice(0, 4);

  const tabs: Array<{ id: AccountTabId; label: string; badge?: number }> = [
    { id: "overview", label: "Overview" },
    {
      id: "saved",
      label: "Saved reads",
      badge: savedTotal + favoritesTotal > 0 ? savedTotal + favoritesTotal : undefined,
    },
    { id: "profile", label: "Profile" },
    {
      id: "security",
      label: "Security",
      badge: sessions.length || undefined,
    },
    ...(hasStaffWorkspace ? [{ id: "workspace" as const, label: "Workspace" }] : []),
  ];

  const effectiveTab: AccountTabId =
    activeTab === "workspace" && !hasStaffWorkspace ? "overview" : activeTab;

  return (
    <div className="space-y-8">
      {isMockPreview && (
        <div
          role="note"
          className="rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] px-4 py-3 text-[13px] text-[#6B7280]"
        >
          Mock data mode is active. Changes shown here apply only to local preview memory.
        </div>
      )}

      {/* Calm Top Identity Strip + Underline Tabs */}
      <header className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="relative shrink-0">
              <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-full bg-[#111827] font-serif text-[18px] font-medium text-[#FAFAF9]">
                {profile.user.image && !avatarLoadFailed ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={profile.user.image}
                    alt={profile.user.name}
                    onError={() => setAvatarLoadFailed(true)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span aria-hidden="true">
                    {getInitials(profile.user.name, profile.user.email)}
                  </span>
                )}
              </div>
              {isVerified && (
                <>
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    className="sr-only"
                    onChange={(event) => {
                      const chosen = event.target.files?.[0];
                      void handleAvatarUpload(chosen);
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => avatarInputRef.current?.click()}
                    aria-label={uploadingAvatar ? "Uploading profile photo" : "Upload profile photo"}
                    title="Upload profile photo"
                    className="absolute -bottom-0.5 -right-0.5 flex h-6 w-6 items-center justify-center rounded-full border-2 border-[#FFFFFF] bg-[#111827] text-[#FFFFFF] hover:bg-[#2563EB] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </>
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="font-serif text-[26px] sm:text-[30px] font-medium tracking-[-0.02em] text-[#111827] leading-tight truncate">
                  {profile.user.name}
                </h1>
                <span
                  className={`rounded-[4px] border px-2 py-0.5 text-[12px] font-medium ${
                    isVerified
                      ? "border-[#2563EB]/25 bg-[#DBEAFE]/40 text-[#2563EB]"
                      : "border-[#D97706]/40 bg-[#FFFBEB] text-[#92400E]"
                  }`}
                >
                  {isVerified ? "Verified" : "Unverified"}
                </span>
              </div>
              <p className="mt-1 text-[13px] text-[#6B7280] truncate">
                {profile.user.email} — Joined {formatDisplayDate(profile.user.createdAt)}
              </p>
            </div>
          </div>

          <div className="shrink-0">
            <button
              type="button"
              disabled={isMutating}
              onClick={() => requestSignOut()}
              className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 text-[13px] font-medium text-[#6B7280] hover:border-[#111827] hover:text-[#111827] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isMutating ? "Signing out..." : "Sign out"}</span>
            </button>
          </div>
        </div>

        {(avatarErrorMessage || signOutError) && (
          <div
            role="alert"
            className="rounded-[8px] border border-[#DC2626]/30 bg-[#FEF2F2] p-3.5 text-[13px] text-[#991B1B]"
          >
            {avatarErrorMessage || signOutError}
          </div>
        )}

        {/* Underline Tab Navigation */}
        <nav
          aria-label="Account sections"
          role="tablist"
          className="flex flex-wrap gap-6 border-b border-[#E5E7EB]"
        >
          {tabs.map((tab) => {
            const active = effectiveTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectTab(tab.id)}
                className={`inline-flex items-center gap-2 border-b-2 -mb-px py-3 text-[13px] font-medium transition-colors cursor-pointer ${
                  active
                    ? "border-[#2563EB] text-[#111827]"
                    : "border-transparent text-[#6B7280] hover:text-[#111827]"
                }`}
              >
                <span>{tab.label}</span>
                {typeof tab.badge === "number" && (
                  <span className="rounded-full bg-[#F3F4F6] px-2 py-0.5 text-[11px] font-medium text-[#6B7280]">
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </header>

      {!isVerified && (
        <div
          role="alert"
          className="rounded-[8px] border border-[#D97706]/40 bg-[#FFFBEB] p-5 text-[14px] text-[#92400E]"
        >
          <p className="font-medium">Email verification required</p>
          <p className="mt-1 text-[13px]">
            Verify your email address before updating profile details, changing your password, or managing active sessions.
          </p>
          <Link
            href={`/verify-email?email=${encodeURIComponent(profile.user.email)}`}
            className="mt-3 inline-flex h-8 items-center rounded-[8px] border border-[#92400E] px-3 text-[12px] font-medium text-[#92400E] hover:bg-[#92400E] hover:text-[#FFFFFF] transition-colors"
          >
            Verify email
          </Link>
        </div>
      )}

      {/* TAB 1: Overview */}
      {effectiveTab === "overview" && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <button
              type="button"
              onClick={() => selectTab("saved")}
              className="text-left rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] p-5 hover:border-[#111827] transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between text-[#6B7280]">
                <span className="text-[13px] font-medium">Saved articles</span>
                <Bookmark className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
              </div>
              <p className="mt-2 font-serif text-[28px] font-medium text-[#111827] tabular-nums">
                {savedTotal}
              </p>
              <p className="mt-1 text-[12px] text-[#6B7280]">
                {savedTotal === 0 ? "Bookmark stories as you read" : "View saved collection"}
              </p>
            </button>

            <button
              type="button"
              onClick={() => selectTab("saved")}
              className="text-left rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] p-5 hover:border-[#111827] transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between text-[#6B7280]">
                <span className="text-[13px] font-medium">Favorites</span>
                <Heart className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
              </div>
              <p className="mt-2 font-serif text-[28px] font-medium text-[#111827] tabular-nums">
                {favoritesTotal}
              </p>
              <p className="mt-1 text-[12px] text-[#6B7280]">
                {favoritesTotal === 0 ? "Highlight reads you want to keep" : "View favorite reads"}
              </p>
            </button>

            <button
              type="button"
              onClick={() => selectTab("security")}
              className="text-left rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] p-5 hover:border-[#111827] transition-colors cursor-pointer"
            >
              <div className="flex items-center justify-between text-[#6B7280]">
                <span className="text-[13px] font-medium">Active sessions</span>
                <Monitor className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
              </div>
              <p className="mt-2 font-serif text-[28px] font-medium text-[#111827] tabular-nums">
                {sessions.length}
              </p>
              <p className="mt-1 text-[12px] text-[#6B7280]">
                {signInMethodText}
              </p>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            <section className="lg:col-span-2 rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] p-6">
              <div className="flex items-center justify-between gap-4 border-b border-[#E5E7EB] pb-4">
                <h2 className="font-serif text-[20px] font-medium text-[#111827]">
                  Reading library
                </h2>
                <button
                  type="button"
                  onClick={() => selectTab("saved")}
                  className="text-[13px] font-medium text-[#2563EB] hover:underline cursor-pointer"
                >
                  Open library
                </button>
              </div>
              {recentCombined.length === 0 ? (
                <div className="mt-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-[8px] bg-[#FAFAF9] border border-[#E5E7EB] p-4">
                  <p className="text-[13px] text-[#6B7280]">
                    You have no saved or favorite reads yet.
                  </p>
                  <Link
                    href="/"
                    className="inline-flex h-8 shrink-0 items-center rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] px-3 text-[12px] font-medium text-[#111827] hover:border-[#111827] transition-colors"
                  >
                    Browse Quill
                  </Link>
                </div>
              ) : (
                <ul className="mt-2 divide-y divide-[#E5E7EB]">
                  {recentCombined.map((item) => (
                    <li key={item.id} className="py-3.5 flex items-center justify-between gap-4">
                      <div className="min-w-0">
                        <Link
                          href={
                            item.contentType === "opportunity"
                              ? `/opportunities/${item.slug}`
                              : `/articles/${item.slug}`
                          }
                          className="text-[14px] font-medium text-[#111827] hover:text-[#2563EB] truncate block"
                        >
                          {item.title}
                        </Link>
                        <p className="mt-0.5 text-[12px] text-[#6B7280]">
                          {item.category || item.contentType} — {formatDisplayDate(item.savedAt)}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] p-6 flex flex-col justify-between gap-5">
              <div>
                <h2 className="font-serif text-[20px] font-medium text-[#111827] border-b border-[#E5E7EB] pb-4">
                  Account details
                </h2>
                <dl className="mt-4 space-y-3 text-[13px]">
                  <div>
                    <dt className="text-[#6B7280]">Display name</dt>
                    <dd className="mt-0.5 font-medium text-[#111827]">{profile.user.name}</dd>
                  </div>
                  <div>
                    <dt className="text-[#6B7280]">Email</dt>
                    <dd className="mt-0.5 font-medium text-[#111827] break-all">
                      {profile.user.email}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#6B7280]">Sign-in provider</dt>
                    <dd className="mt-0.5 font-medium text-[#111827]">{signInMethodText}</dd>
                  </div>
                </dl>
              </div>

              <div className="flex flex-wrap gap-4 border-t border-[#E5E7EB] pt-4 text-[13px] font-medium">
                <button
                  type="button"
                  onClick={() => selectTab("profile")}
                  className="text-[#2563EB] hover:underline cursor-pointer"
                >
                  Edit profile
                </button>
                <button
                  type="button"
                  onClick={() => selectTab("security")}
                  className="text-[#6B7280] hover:text-[#111827] hover:underline cursor-pointer"
                >
                  Manage security
                </button>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: Saved Reads */}
      {effectiveTab === "saved" && <AccountSavedContentSection />}

      {/* TAB 3: Profile */}
      {effectiveTab === "profile" && (
        <section
          aria-labelledby="profile-settings-heading"
          className="rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] p-6"
        >
          <div className="border-b border-[#E5E7EB] pb-4">
            <h2
              id="profile-settings-heading"
              className="font-serif text-[22px] font-medium text-[#111827]"
            >
              Profile details
            </h2>
            <p className="mt-1 text-[13px] text-[#6B7280]">
              Update your display name or click the + button on your avatar to change your profile photo.
            </p>
          </div>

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

          <form onSubmit={handleProfileSubmit} className="mt-5 space-y-5" noValidate>
            <div className="max-w-md">
              <label
                htmlFor="account-name"
                className="block text-[13px] font-medium text-[#111827] mb-1.5"
              >
                Display name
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
                className="w-full rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 text-[14px] text-[#111827] disabled:opacity-60 focus:border-[#2563EB] focus:bg-[#FFFFFF] focus:outline-none"
              />
              {profileFieldErrors.name && (
                <p className="mt-1.5 text-[12px] text-[#991B1B]">
                  {profileFieldErrors.name}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-4">
              <button
                type="submit"
                disabled={!isVerified || savingProfile}
                className="inline-flex h-9 items-center rounded-[8px] border border-[#111827] bg-[#111827] px-4 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] disabled:opacity-50 transition-colors cursor-pointer"
              >
                {savingProfile ? "Saving changes..." : "Save changes"}
              </button>

              {profile.user.image && (
                <button
                  type="button"
                  disabled={!isVerified || uploadingAvatar}
                  onClick={() => void handleAvatarRemove()}
                  className="text-[13px] font-medium text-[#6B7280] hover:text-[#991B1B] hover:underline disabled:opacity-50 transition-colors cursor-pointer"
                >
                  Remove profile photo
                </button>
              )}
            </div>
          </form>
        </section>
      )}

      {/* TAB 4: Security */}
      {effectiveTab === "security" && (
        <div className="space-y-6">
          <section className="rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] p-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-serif text-[22px] font-medium text-[#111827]">
                  Sign-in methods
                </h2>
                <p className="mt-1 text-[13px] text-[#6B7280]">
                  Connected providers: <span className="font-medium text-[#111827]">{signInMethodText}</span>
                </p>
              </div>
              <UserCheck className="h-5 w-5 text-[#2563EB] shrink-0" aria-hidden="true" />
            </div>
          </section>

          {hasCredentialProvider && (
            <section
              aria-labelledby="password-security-heading"
              className="rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] p-6"
            >
              <div className="border-b border-[#E5E7EB] pb-4">
                <h2
                  id="password-security-heading"
                  className="font-serif text-[22px] font-medium text-[#111827]"
                >
                  Change password
                </h2>
                <p className="mt-1 text-[13px] text-[#6B7280]">
                  Rotate your password ({MIN_PASSWORD_LENGTH}&ndash;{MAX_PASSWORD_LENGTH} characters).
                </p>
              </div>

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
                    className="block text-[13px] font-medium text-[#111827] mb-1.5"
                  >
                    Current password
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
                      className="block text-[13px] font-medium text-[#111827] mb-1.5"
                    >
                      New password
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
                      className="block text-[13px] font-medium text-[#111827] mb-1.5"
                    >
                      Confirm new password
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
                  className="inline-flex h-9 items-center rounded-[8px] border border-[#111827] bg-[#111827] px-4 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] disabled:opacity-50 transition-colors cursor-pointer"
                >
                  {savingPassword ? "Updating password..." : "Update password"}
                </button>
              </form>
            </section>
          )}

          <section
            aria-labelledby="active-sessions-heading"
            className="rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] p-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#E5E7EB] pb-4">
              <div>
                <h2
                  id="active-sessions-heading"
                  className="font-serif text-[22px] font-medium text-[#111827]"
                >
                  Active sessions
                </h2>
                <p className="mt-1 text-[13px] text-[#6B7280]">
                  Review devices signed in to your account and sign out sessions you no longer recognize.
                </p>
              </div>

              {isVerified && sessions.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {sessions.length > 1 && (
                    <button
                      type="button"
                      disabled={revokingKey !== null}
                      onClick={() => void handleRevokeSession({ scope: "others" })}
                      className="inline-flex items-center border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2 text-[12px] font-medium text-[#111827] hover:border-[#111827] disabled:opacity-50 transition-colors cursor-pointer"
                    >
                      {revokingKey === "others"
                        ? "Signing out..."
                        : "Sign out other sessions"}
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={revokingKey !== null}
                    onClick={() =>
                      requestSignOut({
                        title: "Sign out all sessions?",
                        description:
                          "All signed-in browsers and devices for your account will be closed and you will return to the home page.",
                        confirmLabel: "Sign out all",
                        onConfirmAction: async () => {
                          await handleRevokeSession({ scope: "all" });
                        },
                      })
                    }
                    className="inline-flex items-center rounded-[8px] border border-[#DC2626]/40 bg-[#FFFFFF] px-3.5 py-2 text-[12px] font-medium text-[#991B1B] hover:border-[#DC2626] disabled:opacity-50 transition-colors cursor-pointer"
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
              <ul className="mt-4 divide-y divide-[#E5E7EB]">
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
                          <span className="rounded-[4px] border border-[#2563EB]/30 bg-[#FAFAF9] px-2 py-0.5 text-[11px] font-medium text-[#2563EB]">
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
                      onClick={() => {
                        if (item.isCurrent) {
                          requestSignOut({
                            onConfirmAction: async () => {
                              await handleRevokeSession({ id: item.id });
                            },
                          });
                        } else {
                          void handleRevokeSession({ id: item.id });
                        }
                      }}
                      className="inline-flex shrink-0 items-center rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-1.5 text-[12px] font-medium text-[#111827] hover:border-[#111827] disabled:opacity-50 transition-colors cursor-pointer"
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
      )}

      {/* TAB 5: Staff Workspace (Single discreet console entry for authorized roles) */}
      {effectiveTab === "workspace" && hasStaffWorkspace && (
        <div className="space-y-6">
          <div className="rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h2 className="font-serif text-[22px] font-medium text-[#111827]">
                Staff workspace
              </h2>
              <p className="mt-0.5 text-[13px] text-[#6B7280]">
                Publication tools, contributor review queue, and operational overview.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {canWrite && (
                <Link
                  href="/writer"
                  className="inline-flex h-9 items-center rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] px-3 text-[13px] font-medium text-[#111827] hover:border-[#111827] transition-colors"
                >
                  Writer studio
                </Link>
              )}
              {canEdit && (
                <Link
                  href="/editorial"
                  className="inline-flex h-9 items-center rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] px-3 text-[13px] font-medium text-[#111827] hover:border-[#111827] transition-colors"
                >
                  Editorial desk
                </Link>
              )}
              {isAdmin && (
                <Link
                  href="/admin"
                  aria-label="Open full console"
                  title="Open full console"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-[#111827] bg-[#111827] text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] transition-colors"
                >
                  <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
            </div>
          </div>

          {isAdmin && <AdminDashboardView />}
        </div>
      )}
    </div>
  );
}
