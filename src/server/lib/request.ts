import { ContentServiceError } from "@/server/types/service";

export async function parseJsonBody(
  request: Request,
  maxBytes = 8192
): Promise<unknown> {
  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader) {
    const declaredLength = Number(contentLengthHeader);
    if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        `Request payload exceeds maximum allowed size (${maxBytes} bytes).`
      );
    }
  }

  let rawText: string;
  try {
    rawText = await request.text();
  } catch {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "Unable to read request body."
    );
  }

  if (Buffer.byteLength(rawText, "utf8") > maxBytes) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      `Request payload exceeds maximum allowed size (${maxBytes} bytes).`
    );
  }

  if (!rawText.trim()) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "JSON request body is required."
    );
  }

  try {
    return JSON.parse(rawText) as unknown;
  } catch {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "Request body must be valid JSON."
    );
  }
}

export async function parseMultipartFormData(
  request: Request
): Promise<FormData> {
  try {
    return await request.formData();
  } catch {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "Request must be valid multipart/form-data."
    );
  }
}
