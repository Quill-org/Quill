"use client";

import { FormEvent, useRef, useState } from "react";
import {
  toSafeContactErrorMessage,
  validateContactInput,
  type ContactFieldErrors,
} from "@/lib/api";
import { runServiceResult, submitContactMessage } from "@/services";
import type { ContactSubmissionResult } from "@/types/service";

export function ContactForm() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [fieldErrors, setFieldErrors] = useState<ContactFieldErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [successResult, setSuccessResult] =
    useState<ContactSubmissionResult | null>(null);

  const submittingRef = useRef(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submittingRef.current) return;

    setSubmitError(null);
    setSuccessResult(null);

    const validation = validateContactInput({
      name,
      email,
      subject,
      message,
    });
    if (!validation.valid || !validation.data) {
      setFieldErrors(validation.fieldErrors);
      setSubmitError(validation.message || "Please check all fields.");
      return;
    }

    setFieldErrors({});
    submittingRef.current = true;
    setIsSubmitting(true);

    try {
      const result = await runServiceResult(() =>
        submitContactMessage(validation.data!)
      );

      if (!result.ok) {
        setSubmitError(toSafeContactErrorMessage(result.error));
        return;
      }

      setSuccessResult(result.data);
      setName("");
      setEmail("");
      setSubject("");
      setMessage("");
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  }

  return (
    <section
      aria-labelledby="contact-form-heading"
      className="mt-10 border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8"
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
        Direct Inquiry
      </p>
      <h2
        id="contact-form-heading"
        className="mt-2 font-serif text-[24px] font-medium text-[#111827]"
      >
        Send a Message to the Desk
      </h2>
      <p className="mt-2 text-[14px] leading-relaxed text-[#6B7280]">
        Submit story pitches, factual corrections, or institutional opportunity
        notices directly to Quill editors.
      </p>

      {successResult && (
        <div
          role="status"
          className="mt-6 border border-[#2563EB]/30 bg-[#FAFAF9] p-4 text-[14px] text-[#111827]"
        >
          <p className="font-medium">
            {successResult.isMockPreview
              ? "Preview Submitted (Mock Mode)"
              : "Message Received"}
          </p>
          <p className="mt-1 text-[13px] text-[#6B7280]">
            {successResult.message}
          </p>
        </div>
      )}

      {submitError && (
        <div
          role="alert"
          className="mt-6 border border-[#B91C1C]/30 bg-[#FEF2F2] p-4 text-[13px] text-[#991B1B]"
        >
          {submitError}
        </div>
      )}

      <form onSubmit={handleSubmit} noValidate className="mt-6 space-y-5">
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <div>
            <label
              htmlFor="contact-name"
              className="block text-[12px] font-medium uppercase tracking-[0.08em] text-[#111827]"
            >
              Name
            </label>
            <input
              id="contact-name"
              name="name"
              type="text"
              required
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={isSubmitting}
              aria-invalid={Boolean(fieldErrors.name)}
              className="mt-1.5 w-full border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 text-[14px] text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#2563EB] focus:bg-[#FFFFFF] focus:outline-none disabled:opacity-60"
              placeholder="Your full name"
            />
            {fieldErrors.name && (
              <p className="mt-1 text-[12px] text-[#991B1B]">
                {fieldErrors.name}
              </p>
            )}
          </div>

          <div>
            <label
              htmlFor="contact-email"
              className="block text-[12px] font-medium uppercase tracking-[0.08em] text-[#111827]"
            >
              Email
            </label>
            <input
              id="contact-email"
              name="email"
              type="email"
              required
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={isSubmitting}
              aria-invalid={Boolean(fieldErrors.email)}
              className="mt-1.5 w-full border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 text-[14px] text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#2563EB] focus:bg-[#FFFFFF] focus:outline-none disabled:opacity-60"
              placeholder="you@example.com"
            />
            {fieldErrors.email && (
              <p className="mt-1 text-[12px] text-[#991B1B]">
                {fieldErrors.email}
              </p>
            )}
          </div>
        </div>

        <div>
          <label
            htmlFor="contact-subject"
            className="block text-[12px] font-medium uppercase tracking-[0.08em] text-[#111827]"
          >
            Subject
          </label>
          <input
            id="contact-subject"
            name="subject"
            type="text"
            required
            maxLength={180}
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            disabled={isSubmitting}
            aria-invalid={Boolean(fieldErrors.subject)}
            className="mt-1.5 w-full border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 text-[14px] text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#2563EB] focus:bg-[#FFFFFF] focus:outline-none disabled:opacity-60"
            placeholder="Story tip, correction, or opportunity submission"
          />
          {fieldErrors.subject && (
            <p className="mt-1 text-[12px] text-[#991B1B]">
              {fieldErrors.subject}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="contact-message"
            className="block text-[12px] font-medium uppercase tracking-[0.08em] text-[#111827]"
          >
            Message
          </label>
          <textarea
            id="contact-message"
            name="message"
            rows={5}
            required
            maxLength={4000}
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            disabled={isSubmitting}
            aria-invalid={Boolean(fieldErrors.message)}
            className="mt-1.5 w-full border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 text-[14px] leading-relaxed text-[#111827] placeholder:text-[#9CA3AF] focus:border-[#2563EB] focus:bg-[#FFFFFF] focus:outline-none disabled:opacity-60"
            placeholder="Include relevant context, links, or dates (minimum 10 characters)."
          />
          {fieldErrors.message && (
            <p className="mt-1 text-[12px] text-[#991B1B]">
              {fieldErrors.message}
            </p>
          )}
        </div>

        <div className="pt-1">
          <button
            type="submit"
            disabled={isSubmitting}
            className="inline-flex items-center border border-[#111827] bg-[#111827] px-5 py-2.5 text-[13px] font-medium text-[#FFFFFF] hover:border-[#2563EB] hover:bg-[#2563EB] transition-colors disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSubmitting ? "Sending..." : "Send message"}
          </button>
        </div>
      </form>
    </section>
  );
}
