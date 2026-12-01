import Link from "next/link";
import { ArrowRight } from "lucide-react";

interface SectionHeaderProps {
  title: string;
  headingId?: string;
  subtitle?: string;
  href?: string;
  linkLabel?: string;
  eyebrow?: string;
}

export function SectionHeader({
  title,
  headingId,
  subtitle,
  href,
  linkLabel = "View all",
  eyebrow,
}: SectionHeaderProps) {
  return (
    <div className="mb-8 border-b border-[#E5E7EB] pb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        {eyebrow && (
          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
            {eyebrow}
          </p>
        )}
        <h2
          id={headingId}
          className="font-serif text-[28px] sm:text-[32px] font-medium tracking-[-0.02em] text-[#111827] leading-[1.15]"
        >
          {title}
        </h2>
        {subtitle && (
          <p className="mt-1.5 text-[14px] sm:text-[15px] text-[#6B7280] max-w-2xl leading-relaxed">
            {subtitle}
          </p>
        )}
      </div>
      {href && (
        <Link
          href={href}
          className="group inline-flex items-center gap-1.5 text-[13px] font-medium text-[#111827] hover:text-[#2563EB] transition-colors shrink-0 self-start sm:self-end"
        >
          <span>{linkLabel}</span>
          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
        </Link>
      )}
    </div>
  );
}
