"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  confirmNewsletterSubscription,
  toSafeNewsletterTokenActionErrorMessage,
  unsubscribeNewsletter,
  type NewsletterTokenAction,
  type NewsletterTokenActionResult,
} from "@/lib/api";

interface NewsletterTokenActionViewProps {
  action: NewsletterTokenAction;
}

export function NewsletterTokenActionView({
  action,
}: NewsletterTokenActionViewProps) {
  const searchParams = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";

  const [isProcessing, setIsProcessing] = useState(Boolean(token));
  const [result, setResult] = useState<NewsletterTokenActionResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(
    token
      ? null
      : action === "confirm"
        ? "This confirmation link is missing a valid security token. Please subscribe again from Quill."
        : "This unsubscribe link is missing a valid security token."
  );

  const processedTokenRef = useRef<string | null>(null);

  useEffect(() => {
    if (!token || processedTokenRef.current === `${action}:${token}`) {
      return;
    }

    processedTokenRef.current = `${action}:${token}`;
    let cancelled = false;

    const runAction =
      action === "confirm"
        ? confirmNewsletterSubscription(token)
        : unsubscribeNewsletter(token);

    runAction
      .then((res) => {
        if (cancelled) return;
        setResult(res);
        setErrorMessage(null);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setErrorMessage(toSafeNewsletterTokenActionErrorMessage(err, action));
      })
      .finally(() => {
        if (!cancelled) {
          setIsProcessing(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [action, token]);

  const isConfirm = action === "confirm";

  return (
    <section
      aria-labelledby="newsletter-action-heading"
      className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8"
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
        Editorial Briefing
      </p>
      <h1
        id="newsletter-action-heading"
        className="mt-2 font-serif text-[32px] font-medium tracking-[-0.02em] text-[#111827]"
      >
        {isConfirm ? "Confirm subscription" : "Unsubscribe from briefings"}
      </h1>

      {isProcessing && (
        <div
          role="status"
          aria-live="polite"
          className="mt-6 border border-[#E5E7EB] bg-[#FAFAF9] p-4 text-[14px] text-[#6B7280]"
        >
          {isConfirm
            ? "Confirming your subscription..."
            : "Updating your newsletter preference..."}
        </div>
      )}

      {result && (
        <div
          role="status"
          className="mt-6 border border-[#2563EB]/30 bg-[#FAFAF9] p-5 text-[14px] text-[#111827]"
        >
          <p className="font-medium">
            {result.status === "active"
              ? "Subscription Confirmed"
              : "Unsubscribed"}
          </p>
          <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B7280]">
            {result.message}
          </p>
          {result.email && (
            <p className="mt-2 text-[12px] text-[#6B7280]">
              Address: <span className="font-medium text-[#111827]">{result.email}</span>
            </p>
          )}
        </div>
      )}

      {errorMessage && (
        <div
          role="alert"
          className="mt-6 border border-[#DC2626]/30 bg-[#FEF2F2] p-4 text-[13px] text-[#991B1B]"
        >
          {errorMessage}
        </div>
      )}

      <div className="mt-8 border-t border-[#E5E7EB] pt-5 flex flex-wrap items-center gap-4 text-[13px]">
        <Link
          href="/"
          className="inline-flex items-center border border-[#111827] bg-[#111827] px-5 py-2 font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] transition-colors"
        >
          Return to Quill
        </Link>
        <Link
          href="/contact"
          className="text-[#6B7280] hover:text-[#111827] transition-colors"
        >
          Contact editorial desk
        </Link>
      </div>
    </section>
  );
}
