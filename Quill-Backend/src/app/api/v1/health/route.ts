import { checkDatabaseHealth } from "@/db";
import { apiError, apiSuccess } from "@/lib/api-response";
import { parseHealthQuery } from "@/lib/validation/public-api";
import { getSiteSettings } from "@/services/taxonomy.service";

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
    });
  } catch (err) {
    return apiError(err);
  }
}
