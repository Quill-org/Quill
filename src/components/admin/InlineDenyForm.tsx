"use client";

import { FormEvent, useState } from "react";

const QUICK_DENY_REASONS = [
  "Please add primary institutional source links and verify dates.",
  "Headline and summary need tighter clarity before publication.",
  "Draft requires stronger factual verification before going live.",
] as const;

interface InlineDenyFormProps {
  title: string;
  busy: boolean;
  onCancel: () => void;
  onConfirmDeny: (feedback: string) => Promise<void>;
}

export function InlineDenyForm({
  title,
  busy,
  onCancel,
  onConfirmDeny,
}: InlineDenyFormProps) {
  const [reason, setReason] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = reason.trim();
    if (trimmed.length < 10) {
      setLocalError(
        "Enter at least 10 characters explaining what should change."
      );
      return;
    }
    setLocalError(null);
    await onConfirmDeny(trimmed);
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="mt-3 rounded-[8px] border border-[#FECACA] bg-[#FEF2F2]/60 p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-medium text-[#991B1B]">
          Deny &ldquo;{title}&rdquo;
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="text-[12px] text-[#6B7280] hover:text-[#111827] hover:underline cursor-pointer"
        >
          Cancel
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {QUICK_DENY_REASONS.map((preset) => (
          <button
            key={preset}
            type="button"
            disabled={busy}
            onClick={() => {
              setReason(preset);
              setLocalError(null);
            }}
            className="rounded-[6px] border border-[#E5E7EB] bg-[#FFFFFF] px-2.5 py-1 text-[11px] text-[#374151] hover:border-[#111827] cursor-pointer"
          >
            {preset}
          </button>
        ))}
      </div>

      <textarea
        rows={2}
        value={reason}
        disabled={busy}
        maxLength={2000}
        onChange={(e) => {
          setReason(e.target.value);
          if (localError) setLocalError(null);
        }}
        placeholder="Reason returned to the contributor (minimum 10 characters)..."
        className="w-full rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-2 text-[13px] text-[#111827] focus:border-[#991B1B] focus:outline-none"
      />

      {localError && (
        <p className="text-[12px] text-[#991B1B]">{localError}</p>
      )}

      <div className="flex items-center gap-2">
        <button
          type="submit"
          disabled={busy}
          className="inline-flex h-8 items-center rounded-[8px] border border-[#991B1B] bg-[#991B1B] px-3.5 text-[12px] font-medium text-[#FFFFFF] hover:bg-[#7F1D1D] disabled:opacity-50 transition-colors cursor-pointer"
        >
          {busy ? "Sending..." : "Confirm deny"}
        </button>
      </div>
    </form>
  );
}
