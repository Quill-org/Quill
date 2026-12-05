import { checkDatabaseHealth } from "@/server/db";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import { isTransactionalEmailConfigured } from "@/server/lib/email-dispatch";
import { isStorageConfigured } from "@/server/lib/external/storage";
import { isSupabaseAuthConfigured } from "@/server/lib/supabase/clients";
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

    const supabaseAuthConfigured =
      isSupabaseAuthConfigured() &&
      process.env.SUPABASE_GOOGLE_OAUTH_ENABLED !== "false";

    return apiSuccess({
      status: "healthy",
      timestamp: new Date().toISOString(),
      services: {
        database: "connected",
        emailConfigured: isTransactionalEmailConfigured(),
        mediaStorageConfigured: isStorageConfigured(),
        supabaseAuthConfigured: isSupabaseAuthConfigured(),
        googleOAuthConfigured: supabaseAuthConfigured,
      },
    });
  } catch (err) {
    return apiError(err);
  }
}
