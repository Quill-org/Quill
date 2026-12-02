"use client";

import { FormEvent, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { Flag } from "lucide-react";
import { sanitizeRedirectPath } from "@/lib/auth";
import {
  MAX_REPORT_EXPLANATION_LENGTH,
  toSafeEngagementErrorMessage,
  validateReportInput,
  type ReportFieldErrors,
} from "@/lib/engagement";
import {
  REPORT_REASON_LABELS,
  REPORT_REASONS,
  type EngagementContentType,
  type ReportReason,
} from "@/types/engagement";
import { useAuth } from "../AuthProvider";
import { useEngagement } from "../EngagementProvider";

interface ReportContentSectionProps {
  contentType: EngagementContentType;
  contentId: string;
  contentTitle: string;
}

export function ReportContentSection({
  contentType,
  contentId,
  contentTitle,
}: ReportContentSectionProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { status } = useAuth();
  const { submitReport } = useEngagement();

  const [isOpen, setIsOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason>("inaccurate_information");
  const [explanation, setExplanation] = useState("");
  const [fieldErrors, setFieldErrors] = useState<ReportFieldErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmationMessage, setConfirmationMessage] = useState<string | null>(
    null
  );
  const [isSubmitting, setIsSubmitting] = useState(false);

  const submittingRef = useRef(false);

  function handleToggleForm() {
    if (status === "loading") return;
    if (status !== "authenticated") {
      const safeReturn = sanitizeRedirectPath(pathname || "/", "/account");
      router.push(`/login?next=${encodeURIComponent(safeReturn)}`);
      return;
    }
    setIsOpen((prev) => !prev);
    setSubmitError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) return;

    if (status !== "authenticated") {
      const safeReturn = sanitizeRedirectPath(pathname || "/", "/account");
      router.push(`/login?next=${encodeURIComponent(safeReturn)}`);
      return;
    }

    setSubmitError(null);
    setConfirmationMessage(null);

    const check = validateReportInput({
      contentType,
      contentId,
      reason,
      explanation,
    });
    if (!check.valid || !check.data) {
      setFieldErrors(check.fieldErrors);
      setSubmitError(check.message || "Please check all report fields.");
      return;
    }

    setFieldErrors({});
    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const result = await submitReport(check.data);
      setConfirmationMessage(result.message);
      setExplanation("");
      setIsOpen(false);
    } catch (err) {
      setSubmitError(toSafeEngagementErrorMessage(err, "report"));
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <div className="mt-8 border-t border-[#E5E7EB] pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-[#6B7280]">
          Notice an error, broken link, or problematic detail in this entry?
        </p>
        <button
          type="button"
          disabled={status === "loading"}
          aria-expanded={isOpen}
          aria-controls="report-content-panel"
          onClick={handleToggleForm}
          className="inline-flex items-center gap-1.5 border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-1.5 text-[12px] font-medium text-[#6B7280] hover:border-[#111827] hover:text-[#111827] disabled:opacity-50 transition-colors"
        >
          <Flag className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isOpen ? "Close report form" : "Report issue"}</span>
        </button>
      </div>

      {confirmationMessage && (
        <div
          role="status"
          className="mt-4 border border-[#2563EB]/30 bg-[#FAFAF9] p-4 text-[13px] text-[#111827]"
        >
          {confirmationMessage}
        </div>
      )}

      {isOpen && (
        <form
          id="report-content-panel"
          onSubmit={handleSubmit}
          noValidate
          className="mt-4 border border-[#E5E7EB] bg-[#FFFFFF] p-5 space-y-4"
        >
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
              Editorial Report
            </p>
            <h3 className="mt-1 font-serif text-[19px] font-medium text-[#111827]">
              Report an issue with &ldquo;{contentTitle}&rdquo;
            </h3>
          </div>

          {submitError && (
            <div
              role="alert"
              className="border border-[#DC2626]/30 bg-[#FEF2F2] p-3 text-[13px] text-[#991B1B]"
            >
              {submitError}
            </div>
          )}

          <div>
            <label
              htmlFor="report-reason"
              className="block text-[12px] font-semibold uppercase tracking-[0.1em] text-[#111827] mb-2"
            >
              Reason
            </label>
            <select
              id="report-reason"
              value={reason}
              onChange={(event) => {
                setReason(event.target.value as ReportReason);
                if (fieldErrors.reason) {
                  setFieldErrors((prev) => ({ ...prev, reason: undefined }));
                }
              }}
              aria-invalid={Boolean(fieldErrors.reason)}
              disabled={isSubmitting}
              className="w-full border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 text-[14px] text-[#111827] focus:border-[#111827] focus:bg-[#FFFFFF] focus:outline-none"
            >
              {REPORT_REASONS.map((option) => (
                <option key={option} value={option}>
                  {REPORT_REASON_LABELS[option]}
                </option>
              ))}
            </select>
            {fieldErrors.reason && (
              <p className="mt-1 text-[12px] text-[#991B1B]">
                {fieldErrors.reason}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="report-explanation"
              className="block text-[12px] font-semibold uppercase tracking-[0.1em] text-[#111827] mb-2"
            >
              Details (Optional)
            </label>
            <textarea
              id="report-explanation"
              rows={3}
              maxLength={MAX_REPORT_EXPLANATION_LENGTH}
              disabled={isSubmitting}
              value={explanation}
              onChange={(event) => {
                setExplanation(event.target.value);
                if (fieldErrors.explanation) {
                  setFieldErrors((prev) => ({
                    ...prev,
                    explanation: undefined,
                  }));
                }
              }}
              aria-invalid={Boolean(fieldErrors.explanation)}
              placeholder="Share concise context or corrected references (optional, max 1000 characters)."
              className="w-full border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 text-[14px] text-[#111827] placeholder:text-[#6B7280] focus:border-[#111827] focus:bg-[#FFFFFF] focus:outline-none"
            />
            <div className="mt-1 flex items-center justify-between text-[11px] text-[#6B7280]">
              <span>
                {fieldErrors.explanation ? (
                  <span className="text-[#991B1B]">
                    {fieldErrors.explanation}
                  </span>
                ) : (
                  "Reports are reviewed by Quill editorial staff."
                )}
              </span>
              <span>
                {explanation.length}/{MAX_REPORT_EXPLANATION_LENGTH}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={isSubmitting}
              className="inline-flex items-center border border-[#111827] bg-[#111827] px-4 py-2 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] disabled:opacity-60 transition-colors"
            >
              {isSubmitting ? "Submitting report..." : "Submit report"}
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setIsOpen(false)}
              className="inline-flex items-center border border-[#E5E7EB] bg-[#FFFFFF] px-4 py-2 text-[13px] font-medium text-[#6B7280] hover:border-[#111827] hover:text-[#111827] transition-colors"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
