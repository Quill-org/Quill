"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { authClient, toSafeAuthErrorMessage } from "@/lib/auth";
import { useAuth } from "../AuthProvider";

interface GoogleSignInButtonProps {
  nextPath?: string;
  rememberMe?: boolean;
  label?: string;
  onError: (message: string | null) => void;
}

export function GoogleSignInButton({
  nextPath = "/",
  rememberMe = true,
  label = "Continue with Google",
  onError,
}: GoogleSignInButtonProps) {
  const router = useRouter();
  const { setAuthenticatedState } = useAuth();
  const [isPending, setIsPending] = useState(false);
  const pendingRef = useRef(false);

  async function handleGoogleSignIn() {
    if (pendingRef.current) return;
    pendingRef.current = true;
    setIsPending(true);
    onError(null);

    try {
      const origin =
        typeof window !== "undefined" ? window.location.origin : "";
      const callbackURL = origin ? `${origin}${nextPath}` : undefined;
      const errorCallbackURL = origin ? `${origin}/login` : undefined;

      const result = await authClient.signInWithGoogle({
        callbackURL,
        errorCallbackURL,
        rememberMe,
      });

      if (result.isMockPreview && result.user) {
        setAuthenticatedState(
          result.user,
          result.session ?? null,
          true
        );
        router.replace(nextPath);
        return;
      }

      if (!result.redirectUrl) {
        onError(
          "Google Sign-In did not return an authorization redirect URL."
        );
        return;
      }

      window.location.assign(result.redirectUrl);
    } catch (err) {
      onError(toSafeAuthErrorMessage(err, "oauth"));
    } finally {
      pendingRef.current = false;
      setIsPending(false);
    }
  }

  return (
    <button
      type="button"
      onClick={handleGoogleSignIn}
      disabled={isPending}
      className="inline-flex w-full items-center justify-center gap-2.5 border border-[#E5E7EB] bg-[#FFFFFF] px-4 py-2.5 text-[14px] font-medium text-[#111827] hover:border-[#111827] hover:bg-[#FAFAF9] disabled:opacity-60 transition-colors cursor-pointer"
    >
      <svg
        width="18"
        height="18"
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="shrink-0"
      >
        <path
          fill="#4285F4"
          d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
        />
        <path
          fill="#34A853"
          d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
        />
        <path
          fill="#FBBC05"
          d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
        />
        <path
          fill="#EA4335"
          d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
        />
      </svg>
      <span>{isPending ? "Redirecting to Google..." : label}</span>
    </button>
  );
}
