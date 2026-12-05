"use client";

import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { QuillLogo } from "../QuillLogo";

interface SignOutConfirmModalProps {
  isOpen: boolean;
  title?: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  userEmail?: string | null;
  isSubmitting?: boolean;
  errorMessage?: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}

export function SignOutConfirmModal({
  isOpen,
  title = "Sign out of Quill?",
  description = "You will be signed out on this browser and taken back to the home page.",
  confirmLabel = "Sign out",
  cancelLabel = "Stay signed in",
  userEmail,
  isSubmitting = false,
  errorMessage,
  onCancel,
  onConfirm,
}: SignOutConfirmModalProps) {
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    cancelButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSubmitting) {
        event.preventDefault();
        onCancel();
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, isSubmitting, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#111827]/45 px-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="quill-signout-title"
      aria-describedby="quill-signout-description"
      onClick={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          onCancel();
        }
      }}
    >
      <div className="w-full max-w-[420px] rounded-[12px] border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-7 shadow-[0_12px_36px_rgba(17,24,39,0.12)]">
        <div className="flex items-center justify-between gap-4 border-b border-[#E5E7EB] pb-4">
          <QuillLogo />
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onCancel}
            aria-label="Close sign-out confirmation"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] text-[#6B7280] hover:border-[#111827] hover:text-[#111827] disabled:opacity-50 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="pt-5">
          <h2
            id="quill-signout-title"
            className="font-serif text-[24px] font-medium tracking-[-0.02em] text-[#111827] leading-[1.2]"
          >
            {title}
          </h2>
          <p
            id="quill-signout-description"
            className="mt-2 text-[14px] leading-relaxed text-[#6B7280]"
          >
            {description}
          </p>
          {userEmail && (
            <p className="mt-3 rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] px-3 py-2 text-[12px] text-[#4B5563] truncate">
              Signed in as <span className="font-medium text-[#111827]">{userEmail}</span>
            </p>
          )}
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 rounded-[8px] border border-[#FECACA] bg-[#FEF2F2] px-3.5 py-2.5 text-[13px] text-[#991B1B]"
          >
            {errorMessage}
          </div>
        )}

        <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            ref={cancelButtonRef}
            type="button"
            disabled={isSubmitting}
            onClick={onCancel}
            className="inline-flex h-10 w-full items-center justify-center rounded-[8px] border border-[#D1D5DB] bg-[#FFFFFF] px-4 text-[13px] font-medium text-[#111827] hover:border-[#111827] hover:bg-[#FAFAF9] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            onClick={onConfirm}
            className="inline-flex h-10 w-full items-center justify-center rounded-[8px] border border-[#111827] bg-[#111827] px-4 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#1F2937] disabled:opacity-50 transition-colors cursor-pointer"
          >
            {isSubmitting ? "Signing out..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
