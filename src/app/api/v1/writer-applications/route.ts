import crypto from "node:crypto";
import { z } from "zod";
import { getDb } from "@/server/db";
import { contactMessages } from "@/server/db/schema";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import { isSafeHttpUrl } from "@/server/lib/markdown";
import { checkRateLimit, getClientIp } from "@/server/lib/rate-limit";
import { parseJsonBody } from "@/server/lib/request";
import { ContentServiceError } from "@/server/types/service";

const REQUIRED_COMMITMENT_PHRASE = "I COMMIT TO QUILL EDITORIAL STANDARDS";

const safeUrl = z
  .string()
  .trim()
  .max(2048, "URL is too long.")
  .refine(isSafeHttpUrl, "Must be a valid http:// or https:// URL.");

const optionalSafeUrl = z
  .union([safeUrl, z.literal("")])
  .optional()
  .default("");

const writerApplicationSchema = z.object({
  fullName: z.string().trim().min(3, "Enter your full name.").max(120),
  email: z.string().trim().email("Enter a valid email address.").max(254),
  location: z
    .string()
    .trim()
    .min(2, "Enter your location and time zone.")
    .max(120),
  occupation: z
    .string()
    .trim()
    .min(3, "Enter your current role or occupation.")
    .max(140),
  bio: z
    .string()
    .trim()
    .min(80, "Professional bio must be at least 80 characters.")
    .max(1200),
  portfolioUrl: safeUrl,
  writingSampleUrl1: safeUrl,
  writingSampleUrl2: optionalSafeUrl,
  writingSampleUrl3: optionalSafeUrl,
  profileUrl: optionalSafeUrl,
  beats: z
    .array(z.string().trim().min(2).max(60))
    .min(1, "Select at least one editorial beat.")
    .max(8),
  cadence: z.enum(["1/month", "2/month", "4+/month"]),
  pitchHeadline: z
    .string()
    .trim()
    .min(15, "Proposed headline must be at least 15 characters.")
    .max(180),
  pitchBody: z
    .string()
    .trim()
    .min(150, "Story pitch must be at least 150 characters.")
    .max(2500),
  sourcePlan: z
    .string()
    .trim()
    .min(100, "Source verification plan must be at least 100 characters.")
    .max(1500),
  writingExcerpt: z
    .string()
    .trim()
    .min(250, "Original writing sample must be at least 250 characters.")
    .max(4000),
  agreeOriginality: z.literal(true, {
    message: "You must agree to the zero-plagiarism and undisclosed-AI policy.",
  }),
  agreeCitations: z.literal(true, {
    message: "You must agree to primary-source citation and fact-checking.",
  }),
  agreeReview: z.literal(true, {
    message: "You must agree to Quill editorial review and revision rounds.",
  }),
  commitmentPhrase: z
    .string()
    .trim()
    .refine(
      (val) => val.toUpperCase() === REQUIRED_COMMITMENT_PHRASE,
      `Type the exact phrase: ${REQUIRED_COMMITMENT_PHRASE}`
    ),
});

export async function POST(request: Request) {
  try {
    const ip = getClientIp(request);
    const rl = await checkRateLimit(`writer-app:${ip}`, 3, 3600);
    if (!rl.allowed) {
      throw new ContentServiceError(
        "RATE_LIMITED",
        "Too many writer applications submitted from this connection. Please try again later."
      );
    }

    const body = await parseJsonBody(request, 24_000);
    const parsed = writerApplicationSchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message ||
          "Please complete all required application fields.",
        parsed.error.flatten()
      );
    }

    const d = parsed.data;
    const id = `wapp_${crypto.randomUUID()}`;
    const subject = `[WRITER APPLICATION] ${d.pitchHeadline}`.slice(0, 180);

    const samples = [
      d.writingSampleUrl1,
      d.writingSampleUrl2,
      d.writingSampleUrl3,
    ].filter(Boolean);

    const formattedMessage = [
      `=== WRITER APPLICATION (${id}) ===`,
      `Name: ${d.fullName}`,
      `Email: ${d.email.toLowerCase()}`,
      `Location / TZ: ${d.location}`,
      `Role / Occupation: ${d.occupation}`,
      `Commitment Cadence: ${d.cadence}`,
      `Beats: ${d.beats.join(", ")}`,
      ``,
      `Portfolio URL: ${d.portfolioUrl}`,
      `Profile URL: ${d.profileUrl || "N/A"}`,
      `Writing Samples:\n${samples.map((u, i) => `  ${i + 1}. ${u}`).join("\n")}`,
      ``,
      `--- PROFESSIONAL BIO ---`,
      d.bio,
      ``,
      `--- PITCH HEADLINE ---`,
      d.pitchHeadline,
      ``,
      `--- STORY PITCH & ANGLE ---`,
      d.pitchBody,
      ``,
      `--- PRIMARY SOURCE VERIFICATION PLAN ---`,
      d.sourcePlan,
      ``,
      `--- ORIGINAL WRITING SAMPLE EXCERPT ---`,
      d.writingExcerpt,
      ``,
      `Standards Agreed: Originality=YES | Citations=YES | Review=YES`,
      `Confirmation Phrase: ${d.commitmentPhrase}`,
    ].join("\n");

    await getDb().insert(contactMessages).values({
      id,
      name: d.fullName,
      email: d.email.toLowerCase(),
      subject,
      message: formattedMessage,
      status: "new",
    });

    return apiSuccess(
      {
        id,
        message:
          "Your writer application has been forwarded to the Quill editorial administrators for review.",
      },
      201
    );
  } catch (err) {
    return apiError(err);
  }
}
