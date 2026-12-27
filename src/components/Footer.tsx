import Link from "next/link";
import {
  FOOTER_CATEGORIES,
  FOOTER_PUBLICATION_LINKS,
  PRIMARY_NAV_LINKS,
} from "@/data/navigation";
import { NewsletterForm } from "./NewsletterForm";
import { QuillLogo } from "./QuillLogo";

export function Footer() {
  return (
    <footer className="border-t border-[#E5E7EB] bg-[#FFFFFF] mt-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-12">
          <div className="md:col-span-5">
            <Link href="/" className="inline-block" aria-label="Quill home">
              <QuillLogo />
            </Link>
            <p className="mt-4 max-w-sm text-[14px] leading-relaxed text-[#6B7280]">
              Quill is an independent digital publication covering public-interest
              news, verified educational opportunities, and clear practical guides
              for students, researchers, and working professionals.
            </p>
            <NewsletterForm />
          </div>

          <div className="grid grid-cols-2 gap-8 sm:grid-cols-3 md:col-span-7">
            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#111827]">
                Navigation
              </h3>
              <ul className="mt-4 space-y-2.5">
                {PRIMARY_NAV_LINKS.map((item) => (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      className="text-[14px] text-[#6B7280] hover:text-[#2563EB] transition-colors"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#111827]">
                Categories
              </h3>
              <ul className="mt-4 space-y-2.5">
                {FOOTER_CATEGORIES.map((item) => (
                  <li key={item.label}>
                    <Link
                      href={item.href}
                      className="text-[14px] text-[#6B7280] hover:text-[#2563EB] transition-colors"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div>
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#111827]">
                Publication
              </h3>
              <ul className="mt-4 space-y-2.5">
                {FOOTER_PUBLICATION_LINKS.map((item) => (
                  <li key={item.label}>
                    <Link
                      href={item.href}
                      className="text-[14px] text-[#6B7280] hover:text-[#2563EB] transition-colors"
                    >
                      {item.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-[#E5E7EB] flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between text-[13px] text-[#6B7280]">
          <div className="flex flex-col gap-1">
            <p>&copy; {new Date().getFullYear()} Quill. All rights reserved.</p>
            <p>Independent reporting, educational opportunities, and field guides.</p>
          </div>
          <Link
            href="/apply-writer"
            className="inline-flex items-center justify-center border border-[#111827] bg-[#111827] px-5 py-2.5 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] transition-colors self-start sm:self-center shrink-0"
          >
            Become a Writer
          </Link>
        </div>
      </div>
    </footer>
  );
}
