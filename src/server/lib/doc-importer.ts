import mammoth from "mammoth";
import {
  convertHtmlToQuillMarkdown,
  normalizePlainOrMarkdownImport,
  type ImportedDocResult,
} from "../../lib/editor/doc-import.ts";
import { validateSafeMarkdown } from "./markdown.ts";
import { ContentServiceError } from "../types/service.ts";

export const MAX_DOC_IMPORT_BYTES = 10 * 1024 * 1024; // 10 MB
export const MAX_TEXT_IMPORT_BYTES = 4 * 1024 * 1024; // 4 MB
export const MAX_IMPORT_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB
export const MAX_IMPORT_EMBEDDED_IMAGES = 12;

const ALLOWED_DOC_IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/avif",
]);

const DOCX_MIME_TYPE =
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document";

const MAMMOTH_STYLE_MAP = [
  "p[style-name='Title'] => h1:fresh",
  "p[style-name='Subtitle'] => h2:fresh",
  "p[style-name='Quote'] => blockquote > p:fresh",
  "p[style-name='Intense Quote'] => blockquote > p:fresh",
  "p[style-name='Code'] => pre:fresh",
  "r[style-name='Verbatim Char'] => code",
  "u => u",
  "strike => del",
];

function resolveExtension(filename: string): string {
  const dot = filename.lastIndexOf(".");
  return dot === -1 ? "" : filename.slice(dot).toLowerCase();
}

function normalizeImageExtension(mime: string): string {
  switch (mime) {
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    case "image/avif":
      return "avif";
    default:
      return "jpg";
  }
}

export async function importExternalDocumentFile(params: {
  file: unknown;
  uploadEmbeddedImage?: (
    file: File,
    altText: string | null
  ) => Promise<{ url: string }>;
}): Promise<ImportedDocResult> {
  const { file, uploadEmbeddedImage } = params;

  if (!(file instanceof File)) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "Choose a .docx, .html, .md, or .txt document to import."
    );
  }

  const ext = resolveExtension(file.name);
  const mime = (file.type || "").toLowerCase();

  const isDocx = ext === ".docx" || mime === DOCX_MIME_TYPE;
  const isHtml =
    ext === ".html" ||
    ext === ".htm" ||
    mime === "text/html" ||
    mime === "application/xhtml+xml";
  const isPlainOrMd =
    ext === ".md" ||
    ext === ".markdown" ||
    ext === ".txt" ||
    mime === "text/markdown" ||
    mime === "text/plain";

  if (!isDocx && !isHtml && !isPlainOrMd) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "Unsupported file type. Export from Word or Google Docs as .docx, .html, .md, or .txt."
    );
  }

  if (file.size === 0) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "The selected document file is empty."
    );
  }

  const maxAllowed = isDocx ? MAX_DOC_IMPORT_BYTES : MAX_TEXT_IMPORT_BYTES;
  if (file.size > maxAllowed) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      `Document file is too large (max ${Math.round(
        maxAllowed / (1024 * 1024)
      )} MB).`
    );
  }

  if (isDocx) {
    const arrayBuffer = await file.arrayBuffer();
    const bytes = new Uint8Array(arrayBuffer);
    // Validate ZIP magic header (PK\x03\x04) used by OOXML .docx archives
    if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        "The selected .docx file does not appear to be a valid Word document."
      );
    }

    let imageUploadCount = 0;
    let skippedImagesCount = 0;

    const mammothResult = await mammoth.convertToHtml(
      { buffer: Buffer.from(arrayBuffer) },
      {
        styleMap: MAMMOTH_STYLE_MAP,
        convertImage: mammoth.images.imgElement(async (image) => {
          const contentType = (image.contentType || "").toLowerCase();
          if (
            !uploadEmbeddedImage ||
            !ALLOWED_DOC_IMAGE_TYPES.has(contentType) ||
            imageUploadCount >= MAX_IMPORT_EMBEDDED_IMAGES
          ) {
            skippedImagesCount += 1;
            return { src: "" };
          }

          const imgBuffer = await image.readAsBuffer();
          if (
            imgBuffer.length === 0 ||
            imgBuffer.length > MAX_IMPORT_IMAGE_BYTES
          ) {
            skippedImagesCount += 1;
            return { src: "" };
          }

          const rawAlt = (image as unknown as { altText?: unknown }).altText;
          const runtimeAlt =
            typeof rawAlt === "string" ? rawAlt.trim() || null : null;

          try {
            imageUploadCount += 1;
            const imgFile = new File(
              [new Uint8Array(imgBuffer)],
              `imported-${imageUploadCount}.${normalizeImageExtension(contentType)}`,
              { type: contentType }
            );
            const uploaded = await uploadEmbeddedImage(imgFile, runtimeAlt);
            const attrs: { src: string; alt?: string } = {
              src: uploaded.url,
              alt: runtimeAlt || "Imported document visual",
            };
            return attrs;
          } catch {
            skippedImagesCount += 1;
            return { src: "" };
          }
        }),
      }
    );

    const converted = convertHtmlToQuillMarkdown(mammothResult.value);
    converted.stats.strippedFontStyles = true;
    if (skippedImagesCount > 0) {
      converted.stats.skippedEmbeddedImages += skippedImagesCount;
      converted.warnings.push(
        `${skippedImagesCount} embedded document image${
          skippedImagesCount === 1 ? " was" : "s were"
        } omitted (unsupported format, over 4 MB, or over the 12-image import limit).`
      );
    }

    if (!converted.markdown) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        "No readable text was found inside that Word document."
      );
    }

    const mdCheck = validateSafeMarkdown(converted.markdown);
    if (!mdCheck.valid) {
      throw new ContentServiceError(
        "VALIDATION_ERROR",
        mdCheck.issues[0] || "Imported document failed safety validation."
      );
    }

    return converted;
  }

  const rawText = await file.text();
  const converted = isHtml
    ? convertHtmlToQuillMarkdown(rawText)
    : normalizePlainOrMarkdownImport(rawText);

  if (!converted.markdown) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      "The selected document did not contain readable content."
    );
  }

  const mdCheck = validateSafeMarkdown(converted.markdown);
  if (!mdCheck.valid) {
    throw new ContentServiceError(
      "VALIDATION_ERROR",
      mdCheck.issues[0] || "Imported Markdown contains unsupported HTML or links."
    );
  }

  return converted;
}
