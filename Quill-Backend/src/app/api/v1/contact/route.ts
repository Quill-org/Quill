import { metric } from "@vercel/functions";
import crypto from "node:crypto";
import { getDb } from "@/db";
import { contactMessages } from "@/db/schema";
import { apiError, apiSuccess } from "@/lib/api-response";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { parseJsonBody } from "@/lib/request";
import { contactMessageSchema } from "@/lib/validation/schemas";
import { ContentServiceError } from "@/types/service";

export async function POST(request: Request) {
  const startedAt = performance.now();
  try {
    const ip = getClientIp(request);
    const rl = await checkRateLimit(`contact:${ip}`, 5, 600);
    if (!rl.allowed) {
      metric("contact.submitted", 1, { outcome: "rate_limited" });
      throw new ContentServiceError(
        "RATE_LIMITED",
        "Too many messages sent recently. Please wait before submitting again."
      );
    }

    const body = await parseJsonBody(request, 8192);
    const parsed = contactMessageSchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Please check all fields.",
        parsed.error.flatten()
      );
    }

    const db = getDb();
    const id = `msg_${crypto.randomUUID()}`;
    await db.insert(contactMessages).values({
      id,
      name: parsed.data.name,
      email: parsed.data.email.toLowerCase(),
      subject: parsed.data.subject,
      message: parsed.data.message,
      status: "new",
    });

    metric("contact.submitted", 1, { outcome: "success" });
    metric("contact.duration_ms", performance.now() - startedAt);

    return apiSuccess(
      {
        id,
        message: "Your message has been delivered to the Quill editorial desk.",
      },
      201
    );
  } catch (err) {
    metric("contact.submitted", 1, { outcome: "error" });
    return apiError(err);
  }
}
