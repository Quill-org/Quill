import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import {
  sanitizeRevalidatePaths,
  timingSafeBearerMatch,
} from "@/lib/api/revalidate-security";

export async function POST(request: Request) {
  const secret = process.env.REVALIDATE_SECRET?.trim() ?? "";
  if (!secret) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "SERVICE_UNAVAILABLE",
          message: "Cache revalidation is not configured.",
        },
      },
      { status: 503 }
    );
  }

  if (!timingSafeBearerMatch(request.headers.get("authorization"), secret)) {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "UNAUTHORIZED",
          message: "Invalid revalidation token.",
        },
      },
      { status: 401 }
    );
  }

  let body: unknown = {};
  try {
    const rawText = await request.text();
    if (rawText.trim()) {
      body = JSON.parse(rawText);
    }
  } catch {
    return NextResponse.json(
      {
        ok: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid JSON revalidation payload.",
        },
      },
      { status: 400 }
    );
  }

  const rawPaths =
    body && typeof body === "object" && !Array.isArray(body)
      ? (body as { paths?: unknown }).paths
      : undefined;
  const paths = sanitizeRevalidatePaths(rawPaths);

  for (const p of paths) {
    revalidatePath(p);
  }

  return NextResponse.json({
    ok: true,
    data: {
      revalidated: true,
      paths,
    },
  });
}
