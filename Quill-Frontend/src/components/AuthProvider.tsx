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
import {
  authClient,
  isSuspendedAccountError,
  toSafeAuthErrorMessage,
} from "@/lib/auth";
import type { AuthSessionSummary, AuthUser } from "@/types/auth";

export type AuthStatus =
  | "loading"
  | "authenticated"
  | "unauthenticated"
  | "error";

export interface SignOutOutcome {
  ok: boolean;
  errorMessage?: string;
}

export interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  session: AuthSessionSummary | null;
  errorMessage: string | null;
  signOutError: string | null;
  isMockPreview: boolean;
  isMutating: boolean;
  refreshSession: (options?: { authoritative?: boolean }) => Promise<boolean>;
  setAuthenticatedState: (user: AuthUser, session?: AuthSessionSummary | null, isMockPreview?: boolean) => void;
  clearSessionState: () => void;
  signOut: () => Promise<SignOutOutcome>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [session, setSession] = useState<AuthSessionSummary | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [isMockPreview, setIsMockPreview] = useState(false);
  const [isMutating, setIsMutating] = useState(false);

  const requestSeqRef = useRef(0);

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
      setSignOutError(safeMessage);
      return { ok: false, errorMessage: safeMessage };
    } finally {
      setIsMutating(false);
    }
  }, [clearSessionState, refreshSession]);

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
      refreshSession,
      setAuthenticatedState: applyAuthenticated,
      clearSessionState,
      signOut,
    }),
    [
      applyAuthenticated,
      clearSessionState,
      errorMessage,
      isMockPreview,
      isMutating,
      refreshSession,
      session,
      signOut,
      signOutError,
      status,
      user,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider.");
  }
  return ctx;
}
