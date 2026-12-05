"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  authClient,
  isSuspendedAccountError,
  toSafeAuthErrorMessage,
} from "@/lib/auth";
import type { AuthSessionSummary, AuthUser } from "@/types/auth";
import { SignOutConfirmModal } from "./auth/SignOutConfirmModal";

export type AuthStatus =
  | "loading"
  | "authenticated"
  | "unauthenticated"
  | "error";

export interface SignOutOutcome {
  ok: boolean;
  errorMessage?: string;
}

export interface SignOutPromptOptions {
  title?: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onAfterConfirm?: () => void;
  onConfirmAction?: () => Promise<void>;
}

export interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  session: AuthSessionSummary | null;
  errorMessage: string | null;
  signOutError: string | null;
  isMockPreview: boolean;
  isMutating: boolean;
  isSigningOutRedirect: boolean;
  refreshSession: (options?: { authoritative?: boolean }) => Promise<boolean>;
  setAuthenticatedState: (
    user: AuthUser,
    session?: AuthSessionSummary | null,
    isMockPreview?: boolean
  ) => void;
  clearSessionState: () => void;
  markSigningOutRedirect: () => void;
  signOut: () => Promise<SignOutOutcome>;
  requestSignOut: (options?: SignOutPromptOptions) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function isProtectedWorkspacePath(pathname: string | null): boolean {
  if (!pathname) return false;
  return (
    pathname.startsWith("/account") ||
    pathname.startsWith("/writer") ||
    pathname.startsWith("/editorial") ||
    pathname.startsWith("/admin")
  );
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();

  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [session, setSession] = useState<AuthSessionSummary | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [isMockPreview, setIsMockPreview] = useState(false);
  const [isMutating, setIsMutating] = useState(false);
  const [signingOutFromPath, setSigningOutFromPath] = useState<string | null>(
    null
  );
  const [promptOptions, setPromptOptions] = useState<SignOutPromptOptions | null>(
    null
  );
  const [promptError, setPromptError] = useState<string | null>(null);

  const requestSeqRef = useRef(0);
  const isSigningOutRedirect =
    signingOutFromPath !== null &&
    status !== "authenticated" &&
    isProtectedWorkspacePath(pathname);

  // Clear the guard suppression safely once navigation leaves protected routes
  useEffect(() => {
    if (signingOutFromPath === null || isProtectedWorkspacePath(pathname)) {
      return;
    }
    const timer = window.setTimeout(() => {
      setSigningOutFromPath(null);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [pathname, signingOutFromPath]);

  const applyAuthenticated = useCallback(
    (
      nextUser: AuthUser,
      nextSession: AuthSessionSummary | null = null,
      mockFlag = false
    ) => {
      setUser(nextUser);
      setSession(nextSession);
      setIsMockPreview(mockFlag);
      setErrorMessage(null);
      setSignOutError(null);
      setSigningOutFromPath(null);
      setStatus("authenticated");
    },
    []
  );

  const clearSessionState = useCallback(() => {
    setUser(null);
    setSession(null);
    setErrorMessage(null);
    setSignOutError(null);
    setStatus("unauthenticated");
  }, []);

  const markSigningOutRedirect = useCallback(() => {
    setSigningOutFromPath(pathname || "/");
  }, [pathname]);

  const refreshSession = useCallback(
    async (options?: { authoritative?: boolean }): Promise<boolean> => {
      const requestId = ++requestSeqRef.current;
      try {
        const result = await authClient.getSession({
          disableCookieCache: options?.authoritative ?? false,
        });
        if (requestId !== requestSeqRef.current) return false;

        setIsMockPreview(Boolean(result.isMockPreview));
        if (result.authenticated && result.user) {
          setUser(result.user);
          setSession(result.session);
          setErrorMessage(null);
          setStatus("authenticated");
          return true;
        }

        setUser(null);
        setSession(null);
        setErrorMessage(null);
        setStatus("unauthenticated");
        return false;
      } catch (err) {
        if (requestId !== requestSeqRef.current) return false;

        if (isSuspendedAccountError(err)) {
          setUser(null);
          setSession(null);
          setErrorMessage(toSafeAuthErrorMessage(err, "session"));
          setStatus("error");
          return false;
        }

        setUser(null);
        setSession(null);
        setErrorMessage(toSafeAuthErrorMessage(err, "session"));
        setStatus("error");
        return false;
      }
    },
    []
  );

  const signOut = useCallback(async (): Promise<SignOutOutcome> => {
    setIsMutating(true);
    setSignOutError(null);
    setSigningOutFromPath(pathname || "/");
    try {
      await authClient.signOutReader();
      requestSeqRef.current += 1;
      clearSessionState();
      return { ok: true };
    } catch (err) {
      const safeMessage = toSafeAuthErrorMessage(err, "session");
      const stillAuthenticated = await refreshSession({ authoritative: true });
      if (!stillAuthenticated) {
        clearSessionState();
        return { ok: true };
      }
      setSigningOutFromPath(null);
      setSignOutError(safeMessage);
      return { ok: false, errorMessage: safeMessage };
    } finally {
      setIsMutating(false);
    }
  }, [clearSessionState, pathname, refreshSession]);

  const requestSignOut = useCallback((options?: SignOutPromptOptions) => {
    setPromptError(null);
    setPromptOptions(options ?? {});
  }, []);

  const handleConfirmPrompt = useCallback(async () => {
    const activePrompt = promptOptions;
    if (!activePrompt) return;

    setPromptError(null);
    if (activePrompt.onConfirmAction) {
      setIsMutating(true);
      setSigningOutFromPath(pathname || "/");
      try {
        await activePrompt.onConfirmAction();
        setPromptOptions(null);
        activePrompt.onAfterConfirm?.();
      } catch (err) {
        setSigningOutFromPath(null);
        setPromptError(toSafeAuthErrorMessage(err, "session"));
      } finally {
        setIsMutating(false);
      }
      return;
    }

    const outcome = await signOut();
    if (!outcome.ok) {
      setPromptError(
        outcome.errorMessage || "Unable to sign out right now. Please try again."
      );
      return;
    }

    setPromptOptions(null);
    activePrompt.onAfterConfirm?.();
    if (pathname !== "/") {
      router.replace("/");
    } else {
      router.refresh();
    }
  }, [pathname, promptOptions, router, signOut]);

  useEffect(() => {
    let cancelled = false;

    authClient
      .getSession({ disableCookieCache: false })
      .then((result) => {
        if (cancelled) return;
        setIsMockPreview(Boolean(result.isMockPreview));
        if (result.authenticated && result.user) {
          setUser(result.user);
          setSession(result.session);
          setErrorMessage(null);
          setStatus("authenticated");
          return;
        }
        setUser(null);
        setSession(null);
        setErrorMessage(null);
        setStatus("unauthenticated");
      })
      .catch((err) => {
        if (cancelled) return;
        setUser(null);
        setSession(null);
        setErrorMessage(toSafeAuthErrorMessage(err, "session"));
        setStatus("error");
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      user,
      session,
      errorMessage,
      signOutError,
      isMockPreview,
      isMutating,
      isSigningOutRedirect,
      refreshSession,
      setAuthenticatedState: applyAuthenticated,
      clearSessionState,
      markSigningOutRedirect,
      signOut,
      requestSignOut,
    }),
    [
      applyAuthenticated,
      clearSessionState,
      errorMessage,
      isMockPreview,
      isMutating,
      isSigningOutRedirect,
      markSigningOutRedirect,
      refreshSession,
      requestSignOut,
      session,
      signOut,
      signOutError,
      status,
      user,
    ]
  );

  return (
    <AuthContext.Provider value={value}>
      {children}
      <SignOutConfirmModal
        isOpen={promptOptions !== null}
        title={promptOptions?.title}
        description={promptOptions?.description}
        confirmLabel={promptOptions?.confirmLabel}
        cancelLabel={promptOptions?.cancelLabel}
        userEmail={user?.email ?? null}
        isSubmitting={isMutating}
        errorMessage={promptError}
        onCancel={() => {
          if (!isMutating) {
            setPromptOptions(null);
            setPromptError(null);
          }
        }}
        onConfirm={() => void handleConfirmPrompt()}
      />
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider.");
  }
  return ctx;
}
