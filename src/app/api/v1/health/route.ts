import { checkDatabaseHealth } from "@/server/db";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import { isGoogleOAuthConfigured } from "@/server/lib/auth-oauth";
import { isTransactionalEmailConfigured } from "@/server/lib/email-dispatch";
import { isBlobStorageConfigured } from "@/server/lib/external/blob";
import { parseHealthQuery } from "@/server/lib/validation/public-api";
import { getSiteSettings } from "@/server/services/taxonomy.service";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const { includeSettings } = parseHealthQuery(searchParams);

    await checkDatabaseHealth();

    if (includeSettings) {
      const settings = await getSiteSettings();
      return apiSuccess(settings);
    }

    return apiSuccess({
      status: "healthy",
      timestamp: new Date().toISOString(),
      services: {
        database: "connected",
        emailConfigured: isTransactionalEmailConfigured(),
        mediaStorageConfigured: isBlobStorageConfigured(),
        googleOAuthConfigured: isGoogleOAuthConfigured(),
      },
    });
  } catch (err) {
    return apiError(err);
  }
}
