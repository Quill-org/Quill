import React from "react";

interface QuillLogoProps {
  className?: string;
  showWordmark?: boolean;
}

/**
 * Editorial thin-line ligature brand mark for Quill.
 * Renders the circular Q mark with its square-edged diagonal blue stem as the "Q" in "Quill".
 */
export function QuillLogo({
  className = "",
  showWordmark = true,
}: QuillLogoProps) {
  return (
    <span
      aria-label="Quill"
      className={`inline-flex items-center ${className}`}
    >
      <svg
        width={showWordmark ? "22" : "26"}
        height={showWordmark ? "24" : "28"}
        viewBox="0 0 22 24"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className={`shrink-0 ${showWordmark ? "translate-y-[1.5px]" : ""}`}
      >
        <circle
          cx="9.5"
          cy="10"
          r="6.5"
          stroke="#111827"
          strokeWidth="1.6"
        />
        <path
          d="M13.2 13.7L19.6 20.1"
          stroke="#2563EB"
          strokeWidth="1.75"
          strokeLinecap="square"
        />
      </svg>
      {showWordmark && (
        <span className="font-sans text-[24px] font-light tracking-[-0.025em] text-[#111827] leading-none -ml-[2px]">
          <span className="sr-only">Q</span>uill
        </span>
      )}
    </span>
  );
}
