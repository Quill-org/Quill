import type { Metadata } from "next";

/**
 * Placeholder production domain for metadata, sitemap, and canonical URLs.
 * Override via NEXT_PUBLIC_SITE_URL or update here once the domain is finalized.
 */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL || "https://quill.example.com"
).replace(/\/+$/, "");

export const SITE_NAME = "Quill";
export const SITE_TITLE = "Quill — News, Opportunities, and Field Guides";
export const SITE_DESCRIPTION =
  "A modern digital publication covering Nigerian and international news, verified educational opportunities, and practical guides.";

export const DEFAULT_OG_IMAGE = {
  url: "/images/editorial/wafer-cleanroom.png",
  width: 1200,
  height: 800,
  alt: "Semiconductor silicon wafer inspection inside a modern cleanroom laboratory",
};

interface PageMetadataOptions {
  title: string;
  description: string;
  path: string;
}

export function buildPageMetadata({
  title,
  description,
  path,
}: PageMetadataOptions): Metadata {
  return {
    title,
    description,
    alternates: {
      canonical: path,
    },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title,
      description,
      url: path,
      images: [DEFAULT_OG_IMAGE],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [DEFAULT_OG_IMAGE.url],
    },
  };
}
