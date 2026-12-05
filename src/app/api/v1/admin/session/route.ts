import { apiError, apiSuccess } from "@/server/lib/api-response";
import { requireStaffApiSession } from "@/server/lib/auth-guards";

export async function GET(request: Request) {
  try {
    const session = await requireStaffApiSession(request);
    return apiSuccess(session);
  } catch (err) {
    return apiError(err);
  }
}
