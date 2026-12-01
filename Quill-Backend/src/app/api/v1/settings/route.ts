import { apiError, apiSuccess } from "@/lib/api-response";
import { getSiteSettings } from "@/services/taxonomy.service";

export async function GET() {
  try {
    const settings = await getSiteSettings();
    return apiSuccess(settings);
  } catch (err) {
    return apiError(err);
  }
}
