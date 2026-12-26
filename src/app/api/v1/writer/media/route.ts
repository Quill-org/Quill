import { metric } from "@vercel/functions";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import { requirePermissionSession } from "@/server/lib/auth-guards";
import { uploadValidatedImageAsset } from "@/server/lib/media-upload";
import { checkRateLimit, getClientIp } from "@/server/lib/rate-limit";
import { parseMultipartFormData } from "@/server/lib/request";
import { ContentServiceError } from "@/server/types/service";

export async function POST(request: Request) {
  try {
    const authSession = await requirePermissionSession(
      request,
      "content:edit_own_draft",
      { requireVerifiedEmail: true, authoritative: true }
    );

    const ip = getClientIp(request);
    const rl = await checkRateLimit(
      `writer-media:${authSession.user.id}:${ip}`,
      20,
      300
    );
    if (!rl.allowed) {
      throw new ContentServiceError(
        "RATE_LIMITED",
        "Too many image uploads. Please wait briefly and try again."
      );
    }

    const formData = await parseMultipartFormData(request);
    const uploaded = await uploadValidatedImageAsset({
      file: formData.get("file"),
      folder: `writer/${authSession.user.id}`,
      altText: String(formData.get("altText") || "").trim() || null,
      uploadedByUserId: authSession.user.id,
      auditAction: "writer.media_upload",
    });

    metric("writer.media_upload", 1, { outcome: "success" });
    return apiSuccess(uploaded, 201);
  } catch (err) {
    metric("writer.media_upload", 1, { outcome: "error" });
    return apiError(err);
  }
}
