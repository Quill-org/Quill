import React from "react";

interface QuillLogoProps {
  className?: string;
  showWordmark?: boolean;
}

/**
 * Placeholder editorial mark for Quill.
 * Structured as a standalone component so the final brand mark can swap in cleanly.
 */
export function QuillLogo({
  className = "",
  showWordmark = true,
}: QuillLogoProps) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg
        width="26"
        height="26"
        viewBox="0 0 26 26"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect
          x="1.25"
          y="1.25"
          width="23.5"
          height="23.5"
          rx="2"
          stroke="#111827"
          strokeWidth="1.5"
          fill="#FFFFFF"
        />
        <circle
          cx="12.5"
          cy="12.5"
          r="5.25"
          stroke="#111827"
          strokeWidth="1.5"
        />
        <path
          d="M15.5 15.5L20 20"
          stroke="#2563EB"
          strokeWidth="1.75"
          strokeLinecap="square"
        />
      </svg>
      {showWordmark && (
        <span className="font-serif text-[23px] font-semibold tracking-[-0.02em] text-[#111827] leading-none">
          Quill
        </span>
      )}
    </span>
  );
}
