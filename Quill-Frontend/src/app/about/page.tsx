import type { Metadata } from "next";
import { buildPageMetadata } from "@/lib/site";

export const metadata: Metadata = buildPageMetadata({
  title: "About",
  description:
    "About Quill, our editorial mission, coverage areas, and publishing standards.",
  path: "/about",
});

export default function AboutPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8 pt-10 sm:pt-14 pb-16">
      <header className="border-b border-[#E5E7EB] pb-8">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
          Publication
        </p>
        <h1 className="mt-2 font-serif text-[36px] sm:text-[42px] font-medium tracking-[-0.025em] text-[#111827] leading-[1.12]">
          About Quill
        </h1>
        <p className="mt-4 text-[17px] leading-[1.65] text-[#6B7280]">
          Quill is a modern digital publication built to make reliable news,
          verified educational opportunities, and clear practical guides easy to
          read and trust.
        </p>
      </header>

      <div className="mt-10 space-y-8 text-[16px] leading-[1.78] text-[#111827]">
        <section>
          <h2 className="font-serif text-[24px] font-medium text-[#111827]">
            What We Cover
          </h2>
          <p className="mt-3 text-[#6B7280]">
            Our editorial coverage connects Nigerian and international developments
            with concrete pathways for learning and research. Alongside news
            dispatches, Quill curates scholarships, fellowships, grants, and
            internships, paired with structured guides that demystify applications
            and institutional policy.
          </p>
        </section>

        <section id="standards" className="border-t border-[#E5E7EB] pt-8">
          <h2 className="font-serif text-[24px] font-medium text-[#111827]">
            Editorial Standards
          </h2>
          <ul className="mt-4 space-y-3 text-[#6B7280]">
            <li>
              <strong className="font-medium text-[#111827]">
                Primary Verification:
              </strong>{" "}
              Every opportunity listing and policy dispatch is cross-checked
              against official institutional notices and deadlines.
            </li>
            <li>
              <strong className="font-medium text-[#111827]">
                Clarity Over Noise:
              </strong>{" "}
              We prioritize readable typography, plain language, and factual
              context over click-driven formatting.
            </li>
            <li>
              <strong className="font-medium text-[#111827]">
                Corrections Policy:
              </strong>{" "}
              When dates, eligibility terms, or facts change, updates are noted
              clearly on the published entry.
            </li>
          </ul>
        </section>
      </div>
    </div>
  );
}
