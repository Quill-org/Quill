"use client";

import { FormEvent, useRef, useState } from "react";
import {
  toSafeNewsletterErrorMessage,
  validateNewsletterInput,
} from "@/lib/api";
import { runServiceResult, subscribeNewsletter } from "@/services";
import type { NewsletterSubscriptionResult } from "@/types/service";

export function NewsletterForm() {
  const [email, setEmail] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [subscriptionResult, setSubscriptionResult] =
    useState<NewsletterSubscriptionResult | null>(null);

  const submittingRef = useRef(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) return;

    setErrorMessage(null);
    setSubscriptionResult(null);

    const validation = validateNewsletterInput({ email });
    if (!validation.valid || !validation.data) {
      setErrorMessage(validation.message || "Enter a valid email address.");
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const result = await runServiceResult(() =>
        subscribeNewsletter(validation.data!)
      );

      if (!result.ok) {
        setErrorMessage(toSafeNewsletterErrorMessage(result.error));
        return;
      }

      setSubscriptionResult(result.data);
      setEmail("");
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <div className="mt-6 pt-5 border-t border-[#E5E7EB] max-w-sm">
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#111827]">
        Editorial Briefing
      </p>
      <p className="mt-1.5 text-[13px] leading-relaxed text-[#6B7280]">
        Receive dispatches and deadline alerts. Subscriptions require email
        confirmation before activation.
      </p>

      <form onSubmit={handleSubmit} noValidate className="mt-3 flex gap-2">
        <label htmlFor="newsletter-email" className="sr-only">
          Email address
        </label>
        <input
          id="newsletter-email"
          name="email"
          type="email"
          required
          maxLength={254}
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={isSubmitting}
          aria-invalid={Boolean(errorMessage)}
          placeholder="you@example.com"
          className="min-w-0 flex-1 border border-[#E5E7EB] bg-[#FAFAF9] px-3 py-2 text-[13px] text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#2563EB] focus:bg-[#FFFFFF] focus:outline-none disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={isSubmitting}
          className="shrink-0 border border-[#111827] bg-[#111827] px-3.5 py-2 text-[13px] font-medium text-[#FFFFFF] hover:border-[#2563EB] hover:bg-[#2563EB] transition-colors disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSubmitting ? "Submitting..." : "Subscribe"}
        </button>
      </form>

      {errorMessage && (
        <p role="alert" className="mt-2 text-[12px] text-[#991B1B]">
          {errorMessage}
        </p>
      )}

      {subscriptionResult && (
        <p role="status" className="mt-2 text-[12px] leading-relaxed text-[#111827]">
          {subscriptionResult.message}
        </p>
      )}
    </div>
  );
}
