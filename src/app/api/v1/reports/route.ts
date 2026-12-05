import { apiError, apiSuccess } from "@/server/lib/api-response";
import { requireAuthenticatedSession } from "@/server/lib/auth-guards";
import { checkRateLimit, getClientIp } from "@/server/lib/rate-limit";
import { parseJsonBody } from "@/server/lib/request";
import {
  contentReportBodySchema,
  findForbiddenEngagementFields,
} from "@/server/lib/validation/engagement";
import { submitContentReport } from "@/server/services/engagement.service";
import { ContentServiceError } from "@/server/types/service";

export async function POST(request: Request) {
  try {
    const authSession = await requireAuthenticatedSession(request, {
      requireVerifiedEmail: true,
      authoritative: true,
    });

    const ip = getClientIp(request);
    const rl = await checkRateLimit(
      `content-report:${authSession.user.id}:${ip}`,
      10,
      900
    );
    if (!rl.allowed) {
      throw new ContentServiceError(
        "RATE_LIMITED",
        "Too many reports submitted recently. Please wait before submitting another report."
      );
    }

    const body = await parseJsonBody(request, 4096);
    const forbidden = findForbiddenEngagementFields(body);
    if (forbidden.length > 0) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        `Fields (${forbidden.join(", ")}) cannot be provided by the client.`
      );
    }

    const parsed = contentReportBodySchema.safeParse(body);
    if (!parsed.success) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        parsed.error.issues[0]?.message || "Please check all report fields.",
        parsed.error.flatten()
      );
    }

    const result = await submitContentReport(authSession.user.id, parsed.data);
    return apiSuccess(result, 201);
  } catch (err) {
    return apiError(err);
  }
}
