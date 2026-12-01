import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { apiError, apiSuccess } from "@/lib/api-response";
import { getSiteSettings } from "@/services/taxonomy.service";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    await getDb().execute(sql`SELECT 1`);

    if (url.searchParams.get("settings") === "1") {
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
