import crypto from "node:crypto";
import { apiError, apiSuccess } from "@/server/lib/api-response";
import { revalidatePublicContent } from "@/server/services/cache";
import { ContentServiceError } from "@/server/types/service";

function timingSafeSecretEqual(
  authHeader: string | null,
  expectedSecret: string
): boolean {
  if (!authHeader || !expectedSecret) return false;
  const prefix = "Bearer ";
  if (!authHeader.startsWith(prefix)) return false;
  const supplied = authHeader.slice(prefix.length).trim();
  if (!supplied) return false;

  const expectedDigest = crypto
    .createHash("sha256")
    .update(expectedSecret)
    .digest();
  const suppliedDigest = crypto.createHash("sha256").update(supplied).digest();
  return crypto.timingSafeEqual(expectedDigest, suppliedDigest);
}

export async function POST(request: Request) {
  try {
    const secret = process.env.REVALIDATE_SECRET?.trim() ?? "";
    if (!secret) {
      throw new ContentServiceError(
        "SERVICE_UNAVAILABLE",
        "Cache revalidation is not configured."
      );
    }
    const authHeader = request.headers.get("authorization");
    if (!timingSafeSecretEqual(authHeader, secret)) {
      throw new ContentServiceError("UNAUTHORIZED", "Invalid revalidation token.");
    }

    const body = (await request.json().catch(() => ({}))) as {
      paths?: string[];
    };
    const paths = Array.isArray(body.paths)
      ? body.paths.filter(
          (p) =>
            typeof p === "string" &&
            p.startsWith("/") &&
            !p.startsWith("//") &&
            !p.includes("..") &&
            p.length <= 200
        )
      : [];

    revalidatePublicContent(paths);
    return apiSuccess({ revalidated: true, paths });
  } catch (err) {
    return apiError(err);
  }
}
