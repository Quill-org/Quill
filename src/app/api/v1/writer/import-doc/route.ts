import { metric } from "@vercel/functions";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import { logAuditEvent } from "@/server/lib/audit";
import { requirePermissionSession } from "@/server/lib/auth-guards";
import { importExternalDocumentFile } from "@/server/lib/doc-importer";
import { isStorageConfigured } from "@/server/lib/external/storage";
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
      `writer-import-doc:${authSession.user.id}:${ip}`,
      20,
      300
    );
    if (!rl.allowed) {
      throw new ContentServiceError(
        "RATE_LIMITED",
        "Too many document imports right now. Please wait briefly and try again."
      );
    }

    const storageReady = isStorageConfigured();
    const formData = await parseMultipartFormData(request);
    const imported = await importExternalDocumentFile({
      file: formData.get("file"),
      uploadEmbeddedImage: storageReady
        ? async (imgFile, altText) =>
            uploadValidatedImageAsset({
              file: imgFile,
              folder: `writer/${authSession.user.id}/imports`,
              altText,
              uploadedByUserId: authSession.user.id,
              auditAction: "writer.import_doc_image",
            })
        : undefined,
    });

    await logAuditEvent({
      actorUserId: authSession.user.id,
      action: "writer.doc_import",
      entityType: "content",
      entityId: "draft_import",
      details: {
        headingsConverted: imported.stats.headingsConverted,
        listsConverted: imported.stats.listsConverted,
        tablesConverted: imported.stats.tablesConverted,
        imagesPreserved: imported.stats.imagesPreserved,
      },
    });

    metric("writer.doc_import", 1, { outcome: "success" });
    return apiSuccess(imported, 200);
  } catch (err) {
    metric("writer.doc_import", 1, { outcome: "error" });
    return apiError(err);
  }
}
