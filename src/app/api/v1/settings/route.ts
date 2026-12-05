import { apiError, apiSuccess } from "@/server/lib/api-response";
import { getSiteSettings } from "@/server/services/taxonomy.service";

export async function GET() {
  try {
    const settings = await getSiteSettings();
    return apiSuccess(settings);
  } catch (err) {
    return apiError(err);
  }
}
