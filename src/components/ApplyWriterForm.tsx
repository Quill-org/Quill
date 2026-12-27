"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { CheckCircle2, FileText, ShieldCheck } from "lucide-react";
import { apiClient } from "@/lib/api/client";

const REQUIRED_PHRASE = "I COMMIT TO QUILL EDITORIAL STANDARDS";

const BEAT_OPTIONS = [
  "Scholarships & Funding",
  "Education Policy",
  "Science & Technology",
  "Economics & Governance",
  "Practical Guides",
  "International Affairs",
  "Africa & Regional Reporting",
  "Careers & Fellowships",
] as const;

export function ApplyWriterForm() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [location, setLocation] = useState("");
  const [occupation, setOccupation] = useState("");
  const [bio, setBio] = useState("");
  const [portfolioUrl, setPortfolioUrl] = useState("");
  const [writingSampleUrl1, setWritingSampleUrl1] = useState("");
  const [writingSampleUrl2, setWritingSampleUrl2] = useState("");
  const [writingSampleUrl3, setWritingSampleUrl3] = useState("");
  const [profileUrl, setProfileUrl] = useState("");
  const [beats, setBeats] = useState<string[]>([]);
  const [cadence, setCadence] = useState<"1/month" | "2/month" | "4+/month">(
    "2/month"
  );
  const [pitchHeadline, setPitchHeadline] = useState("");
  const [pitchBody, setPitchBody] = useState("");
  const [sourcePlan, setSourcePlan] = useState("");
  const [writingExcerpt, setWritingExcerpt] = useState("");
  const [agreeOriginality, setAgreeOriginality] = useState(false);
  const [agreeCitations, setAgreeCitations] = useState(false);
  const [agreeReview, setAgreeReview] = useState(false);
  const [commitmentPhrase, setCommitmentPhrase] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submittedId, setSubmittedId] = useState<string | null>(null);

  function toggleBeat(beat: string) {
    setBeats((prev) =>
      prev.includes(beat) ? prev.filter((b) => b !== beat) : [...prev, beat]
    );
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (beats.length === 0) {
      setError("Select at least one editorial beat.");
      return;
    }
    if (!agreeOriginality || !agreeCitations || !agreeReview) {
      setError("You must accept all three editorial standards checkboxes.");
      return;
    }
    if (commitmentPhrase.trim().toUpperCase() !== REQUIRED_PHRASE) {
      setError(`Type the exact confirmation phrase: ${REQUIRED_PHRASE}`);
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiClient.post<{ id: string; message: string }>(
        "/writer-applications",
        {
          fullName,
          email,
          location,
          occupation,
          bio,
          portfolioUrl,
          writingSampleUrl1,
          writingSampleUrl2,
          writingSampleUrl3,
          profileUrl,
          beats,
          cadence,
          pitchHeadline,
          pitchBody,
          sourcePlan,
          writingExcerpt,
          agreeOriginality,
          agreeCitations,
          agreeReview,
          commitmentPhrase,
        }
      );
      setSubmittedId(res.id);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to submit your application right now."
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (submittedId) {
    return (
      <div className="border border-[#111827] bg-[#FFFFFF] p-8 sm:p-10 text-center">
        <CheckCircle2
          className="mx-auto h-10 w-10 text-[#16A34A]"
          aria-hidden="true"
        />
        <h2 className="mt-4 font-serif text-[28px] font-medium text-[#111827]">
          Application Received
        </h2>
        <p className="mx-auto mt-3 max-w-lg text-[14px] leading-relaxed text-[#6B7280]">
          Your contributor application has been forwarded directly to the Quill
          editorial administrators. Because every pitch is reviewed manually,
          please allow 5–7 business days for a response.
        </p>
        <p className="mt-4 inline-block border border-[#E5E7EB] bg-[#FAFAF9] px-3 py-1.5 font-mono text-[12px] text-[#111827]">
          Reference ID: {submittedId}
        </p>
        <div className="mt-8">
          <Link
            href="/"
            className="inline-flex items-center border border-[#111827] bg-[#111827] px-5 py-2.5 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] transition-colors"
          >
            Return to Quill
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-10" noValidate>
      <div className="border-l-2 border-[#2563EB] bg-[#FFFFFF] p-5 text-[13px] leading-relaxed text-[#374151]">
        <div className="flex items-center gap-2 font-semibold text-[#111827]">
          <ShieldCheck className="h-4 w-4 text-[#2563EB]" aria-hidden="true" />
          High-Rigor Editorial Review
        </div>
        <p className="mt-1.5">
          Quill accepts a small number of contributors who write thoroughly
          sourced, original reporting and practical guides. Incomplete,
          generic, or low-effort submissions are automatically rejected.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="border border-[#DC2626]/30 bg-[#FEF2F2] p-4 text-[13px] text-[#991B1B]"
        >
          {error}
        </div>
      )}

      {/* Section 1 */}
      <section className="space-y-5 border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8">
        <header className="border-b border-[#E5E7EB] pb-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
            Section 1 of 4
          </p>
          <h2 className="mt-1 font-serif text-[22px] font-medium text-[#111827]">
            Identity &amp; Background
          </h2>
        </header>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label="Full Name *" htmlFor="wa-name">
            <input
              id="wa-name"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="Adaeze Okafor"
              className="w-full border border-[#D1D5DB] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none"
            />
          </Field>

          <Field label="Email Address *" htmlFor="wa-email">
            <input
              id="wa-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@domain.com"
              className="w-full border border-[#D1D5DB] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none"
            />
          </Field>

          <Field label="Location & Time Zone *" htmlFor="wa-location">
            <input
              id="wa-location"
              required
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="Lagos, Nigeria (WAT / UTC+1)"
              className="w-full border border-[#D1D5DB] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none"
            />
          </Field>

          <Field label="Current Role / Occupation *" htmlFor="wa-occupation">
            <input
              id="wa-occupation"
              required
              value={occupation}
              onChange={(e) => setOccupation(e.target.value)}
              placeholder="Education Researcher / Journalist"
              className="w-full border border-[#D1D5DB] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none"
            />
          </Field>
        </div>

        <Field
          label={`Short Professional Bio * (${bio.trim().length}/80 min chars)`}
          htmlFor="wa-bio"
        >
          <textarea
            id="wa-bio"
            required
            rows={4}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            placeholder="Summarize your reporting experience, subject-matter expertise, and any relevant academic or professional credentials."
            className="w-full border border-[#D1D5DB] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none"
          />
        </Field>
      </section>

      {/* Section 2 */}
      <section className="space-y-5 border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8">
        <header className="border-b border-[#E5E7EB] pb-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
            Section 2 of 4
          </p>
          <h2 className="mt-1 font-serif text-[22px] font-medium text-[#111827]">
            Portfolio, Published Clips &amp; Beats
          </h2>
        </header>

        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <Field label="Primary Portfolio / Website URL *" htmlFor="wa-portfolio">
            <input
              id="wa-portfolio"
              type="url"
              required
              value={portfolioUrl}
              onChange={(e) => setPortfolioUrl(e.target.value)}
              placeholder="https://yourportfolio.com"
              className="w-full border border-[#D1D5DB] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none"
            />
          </Field>

          <Field
            label="LinkedIn / X / Google Scholar URL (optional)"
            htmlFor="wa-profile"
          >
            <input
              id="wa-profile"
              type="url"
              value={profileUrl}
              onChange={(e) => setProfileUrl(e.target.value)}
              placeholder="https://linkedin.com/in/yourhandle"
              className="w-full border border-[#D1D5DB] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none"
            />
          </Field>
        </div>

        <div className="space-y-3">
          <Field label="Published Writing Sample #1 *" htmlFor="wa-sample1">
            <input
              id="wa-sample1"
              type="url"
              required
              value={writingSampleUrl1}
              onChange={(e) => setWritingSampleUrl1(e.target.value)}
              placeholder="https://publication.com/your-article"
              className="w-full border border-[#D1D5DB] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none"
            />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Published Writing Sample #2 (optional)" htmlFor="wa-sample2">
              <input
                id="wa-sample2"
                type="url"
                value={writingSampleUrl2}
                onChange={(e) => setWritingSampleUrl2(e.target.value)}
                placeholder="https://..."
                className="w-full border border-[#D1D5DB] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none"
              />
            </Field>
            <Field label="Published Writing Sample #3 (optional)" htmlFor="wa-sample3">
              <input
                id="wa-sample3"
                type="url"
                value={writingSampleUrl3}
                onChange={(e) => setWritingSampleUrl3(e.target.value)}
                placeholder="https://..."
                className="w-full border border-[#D1D5DB] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none"
              />
            </Field>
          </div>
        </div>

        <div>
          <p className="mb-2.5 text-[12px] font-semibold uppercase tracking-[0.1em] text-[#111827]">
            Primary Editorial Beats * (select all that apply)
          </p>
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {BEAT_OPTIONS.map((beat) => {
              const checked = beats.includes(beat);
              return (
                <label
                  key={beat}
                  className={`flex cursor-pointer items-center gap-2.5 border px-3.5 py-2.5 text-[13px] transition-colors ${
                    checked
                      ? "border-[#111827] bg-[#FAFAF9] font-medium text-[#111827]"
                      : "border-[#E5E7EB] text-[#374151] hover:border-[#9CA3AF]"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleBeat(beat)}
                    className="h-4 w-4 accent-[#111827]"
                  />
                  {beat}
                </label>
              );
            })}
          </div>
        </div>
      </section>

      {/* Section 3 */}
      <section className="space-y-5 border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8">
        <header className="border-b border-[#E5E7EB] pb-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
            Section 3 of 4
          </p>
          <h2 className="mt-1 font-serif text-[22px] font-medium text-[#111827]">
            Original Story Pitch &amp; Verification Plan
          </h2>
        </header>

        <Field
          label={`Proposed First Story Headline * (${pitchHeadline.trim().length}/15 min chars)`}
          htmlFor="wa-headline"
        >
          <input
            id="wa-headline"
            required
            value={pitchHeadline}
            onChange={(e) => setPitchHeadline(e.target.value)}
            placeholder="Specific, factual headline for the story you want to report for Quill"
            className="w-full border border-[#D1D5DB] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none"
          />
        </Field>

        <Field
          label={`Detailed Story Pitch & Angle * (${pitchBody.trim().length}/150 min chars)`}
          htmlFor="wa-pitch"
        >
          <textarea
            id="wa-pitch"
            required
            rows={5}
            value={pitchBody}
            onChange={(e) => setPitchBody(e.target.value)}
            placeholder="Explain what the story is about, why it matters right now, who it serves, and what makes your reporting angle distinct."
            className="w-full border border-[#D1D5DB] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none"
          />
        </Field>

        <Field
          label={`Primary Source Verification Plan * (${sourcePlan.trim().length}/100 min chars)`}
          htmlFor="wa-sources"
        >
          <textarea
            id="wa-sources"
            required
            rows={4}
            value={sourcePlan}
            onChange={(e) => setSourcePlan(e.target.value)}
            placeholder="List the official institutional pages, datasets, public filings, or named experts you will verify before submitting."
            className="w-full border border-[#D1D5DB] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none"
          />
        </Field>

        <Field
          label={`Original Writing Sample Excerpt * (${writingExcerpt.trim().length}/250 min chars)`}
          htmlFor="wa-excerpt"
        >
          <textarea
            id="wa-excerpt"
            required
            rows={7}
            value={writingExcerpt}
            onChange={(e) => setWritingExcerpt(e.target.value)}
            placeholder="Paste 2–4 paragraphs of your own unedited writing demonstrating clarity, structure, and accuracy."
            className="w-full border border-[#D1D5DB] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none"
          />
        </Field>
      </section>

      {/* Section 4 */}
      <section className="space-y-5 border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8">
        <header className="border-b border-[#E5E7EB] pb-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
            Section 4 of 4
          </p>
          <h2 className="mt-1 font-serif text-[22px] font-medium text-[#111827]">
            Commitment &amp; Editorial Standards
          </h2>
        </header>

        <Field label="Expected Monthly Publishing Cadence *" htmlFor="wa-cadence">
          <select
            id="wa-cadence"
            value={cadence}
            onChange={(e) =>
              setCadence(e.target.value as "1/month" | "2/month" | "4+/month")
            }
            className="w-full border border-[#D1D5DB] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none sm:max-w-xs"
          >
            <option value="1/month">1 article / month</option>
            <option value="2/month">2 articles / month</option>
            <option value="4+/month">4+ articles / month</option>
          </select>
        </Field>

        <div className="space-y-3 pt-1">
          <label className="flex items-start gap-3 text-[13px] text-[#374151] cursor-pointer">
            <input
              type="checkbox"
              checked={agreeOriginality}
              onChange={(e) => setAgreeOriginality(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#111827]"
            />
            <span>
              I confirm all submissions will be my original work, free from
              plagiarism and undisclosed AI-generated prose.
            </span>
          </label>
          <label className="flex items-start gap-3 text-[13px] text-[#374151] cursor-pointer">
            <input
              type="checkbox"
              checked={agreeCitations}
              onChange={(e) => setAgreeCitations(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#111827]"
            />
            <span>
              I agree to verify every factual claim, deadline, and statistic
              against official primary sources and include direct citations.
            </span>
          </label>
          <label className="flex items-start gap-3 text-[13px] text-[#374151] cursor-pointer">
            <input
              type="checkbox"
              checked={agreeReview}
              onChange={(e) => setAgreeReview(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-[#111827]"
            />
            <span>
              I understand that every draft goes through Quill editorial review
              and may require revisions before publication.
            </span>
          </label>
        </div>

        <Field
          label={`Type exact confirmation phrase: "${REQUIRED_PHRASE}" *`}
          htmlFor="wa-phrase"
        >
          <input
            id="wa-phrase"
            required
            value={commitmentPhrase}
            onChange={(e) => setCommitmentPhrase(e.target.value)}
            placeholder={REQUIRED_PHRASE}
            className="w-full border border-[#D1D5DB] bg-[#FFFFFF] px-3.5 py-2.5 font-mono text-[13px] text-[#111827] focus:border-[#111827] focus:outline-none"
          />
        </Field>
      </section>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-t border-[#E5E7EB] pt-6">
        <p className="flex items-center gap-2 text-[12px] text-[#6B7280]">
          <FileText className="h-4 w-4" aria-hidden="true" />
          Applications are forwarded directly to Quill administrators.
        </p>
        <button
          type="submit"
          disabled={submitting}
          className="inline-flex items-center justify-center border border-[#111827] bg-[#111827] px-6 py-3 text-[14px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] disabled:opacity-60 transition-colors cursor-pointer"
        >
          {submitting ? "Submitting Application..." : "Submit Writer Application"}
        </button>
      </div>
    </form>
  );
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string;
  htmlFor: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label
        htmlFor={htmlFor}
        className="mb-2 block text-[12px] font-semibold uppercase tracking-[0.1em] text-[#111827]"
      >
        {label}
      </label>
      {children}
    </div>
  );
}
