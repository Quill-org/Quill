export type QuoteTemplateId = "paper" | "ink" | "press";

export interface QuotePayload {
  text: string;
  articleTitle: string;
  authorName: string;
  authorRole?: string | null;
  timestampLabel: string;
}

export interface QuoteTemplateDefinition {
  id: QuoteTemplateId;
  name: string;
  background: string;
  foreground: string;
  muted: string;
  border: string;
  accent: string;
  footerBackground: string;
  badgeBackground: string;
  badgeForeground: string;
  logoFrameFill: string;
  logoFrameStroke: string;
  logoRingStroke: string;
  logoStemStroke: string;
  layout: "accent-bar" | "ink-bar" | "minimal-press";
}

export const QUOTE_TEMPLATES: readonly QuoteTemplateDefinition[] = [
  {
    id: "paper",
    name: "Paper",
    background: "#FAFAF9",
    foreground: "#111827",
    muted: "#6B7280",
    border: "#E5E7EB",
    accent: "#2563EB",
    footerBackground: "#F3F4F6",
    badgeBackground: "#111827",
    badgeForeground: "#FAFAF9",
    logoFrameFill: "#FFFFFF",
    logoFrameStroke: "#111827",
    logoRingStroke: "#111827",
    logoStemStroke: "#2563EB",
    layout: "accent-bar",
  },
  {
    id: "ink",
    name: "Ink",
    background: "#111827",
    foreground: "#FAFAF9",
    muted: "#9CA3AF",
    border: "#1F2937",
    accent: "#3B82F6",
    footerBackground: "#0F172A",
    badgeBackground: "#FAFAF9",
    badgeForeground: "#111827",
    logoFrameFill: "#1F2937",
    logoFrameStroke: "#E5E7EB",
    logoRingStroke: "#FAFAF9",
    logoStemStroke: "#3B82F6",
    layout: "ink-bar",
  },
  {
    id: "press",
    name: "Press",
    background: "#FFFFFF",
    foreground: "#111827",
    muted: "#6B7280",
    border: "#E5E7EB",
    accent: "#2563EB",
    footerBackground: "#FAFAF9",
    badgeBackground: "#111827",
    badgeForeground: "#FFFFFF",
    logoFrameFill: "#FFFFFF",
    logoFrameStroke: "#111827",
    logoRingStroke: "#111827",
    logoStemStroke: "#2563EB",
    layout: "minimal-press",
  },
];

export function getQuoteTemplate(id: QuoteTemplateId): QuoteTemplateDefinition {
  return (
    QUOTE_TEMPLATES.find((template) => template.id === id) ?? QUOTE_TEMPLATES[0]
  );
}

interface ResolvedFonts {
  serif: string;
  sans: string;
}

function resolveQuillFonts(): ResolvedFonts {
  if (typeof window === "undefined") {
    return {
      serif: "Georgia, serif",
      sans: "system-ui, -apple-system, sans-serif",
    };
  }

  const editorialEl = document.querySelector(".font-serif");
  const serif = editorialEl
    ? window.getComputedStyle(editorialEl).fontFamily
    : "Georgia, serif";
  const sans = window.getComputedStyle(document.body).fontFamily;

  return {
    serif: serif || "Georgia, serif",
    sans: sans || "system-ui, -apple-system, sans-serif",
  };
}

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const paragraphs = text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);

  const lines: string[] = [];

  for (let pIndex = 0; pIndex < paragraphs.length; pIndex++) {
    const words = paragraphs[pIndex].split(" ");
    let current = "";

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (ctx.measureText(candidate).width <= maxWidth) {
        current = candidate;
        continue;
      }

      if (current) {
        lines.push(current);
        current = "";
      }

      if (ctx.measureText(word).width <= maxWidth) {
        current = word;
      } else {
        let chunk = "";
        for (const ch of word) {
          if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk += ch;
          }
        }
        current = chunk;
      }
    }

    if (current) lines.push(current);
    if (pIndex < paragraphs.length - 1) {
      lines.push("");
    }
  }

  return lines.length > 0 ? lines : [""];
}

function truncateLineToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = "…";
  let trimmed = text;
  while (
    trimmed.length > 0 &&
    ctx.measureText(trimmed + ellipsis).width > maxWidth
  ) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed.trimEnd()}${ellipsis}`;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, width, height, radius);
  ctx.closePath();
}

/**
 * Draws the square-free circular Quill Q emblem on canvas matching QuillLogo.tsx (viewBox 0 0 22 24).
 */
function drawQuillLogoMark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  template: QuoteTemplateDefinition
) {
  const unit = size / 24;
  ctx.save();
  ctx.translate(x, y);

  // Circular lens (thin monoline, no outer square frame)
  ctx.beginPath();
  ctx.arc(9.5 * unit, 10 * unit, 6.5 * unit, 0, Math.PI * 2);
  ctx.lineWidth = 1.6 * unit;
  ctx.strokeStyle = template.logoRingStroke;
  ctx.stroke();

  // Longer Quill blue diagonal tail with crisp square caps
  ctx.beginPath();
  ctx.moveTo(13.2 * unit, 13.7 * unit);
  ctx.lineTo(19.6 * unit, 20.1 * unit);
  ctx.lineWidth = 1.75 * unit;
  ctx.lineCap = "square";
  ctx.strokeStyle = template.logoStemStroke;
  ctx.stroke();

  ctx.restore();
}

export async function renderQuoteToCanvas(
  canvas: HTMLCanvasElement,
  payload: QuotePayload,
  templateId: QuoteTemplateId
): Promise<void> {
  if (typeof document !== "undefined" && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const template = getQuoteTemplate(templateId);
  const fonts = resolveQuillFonts();
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const LOGICAL_WIDTH = 620;
  const SCALE = 2;
  const PAD_X = 52;
  const PAD_TOP = 44;
  const PAD_FOOTER_Y = 24;
  const QUOTE_INDENT = template.layout === "minimal-press" ? 0 : 22;
  const TEXT_MAX_WIDTH = LOGICAL_WIDTH - PAD_X * 2 - QUOTE_INDENT;

  const normalizedQuote = payload.text.trim();
  const len = normalizedQuote.length;
  const quoteFontSize = len <= 100 ? 27 : len <= 240 ? 23 : 19.5;
  const quoteLineHeight = Math.round(quoteFontSize * 1.44);

  ctx.font = `500 ${quoteFontSize}px ${fonts.serif}`;
  const lines = wrapLines(ctx, normalizedQuote, TEXT_MAX_WIDTH);

  const quoteBlockHeight = lines.reduce(
    (sum, line) =>
      sum + (line === "" ? Math.round(quoteLineHeight * 0.55) : quoteLineHeight),
    0
  );

  const HEADER_HEIGHT = 28;
  const HEADER_TO_QUOTE_GAP = 26;
  const QUOTE_TO_FOOTER_GAP = 36;
  const FOOTER_INNER_HEIGHT = 44;

  const contentHeight =
    PAD_TOP +
    HEADER_HEIGHT +
    HEADER_TO_QUOTE_GAP +
    quoteBlockHeight +
    QUOTE_TO_FOOTER_GAP;

  const totalHeight = Math.max(
    320,
    contentHeight + PAD_FOOTER_Y + FOOTER_INNER_HEIGHT + PAD_FOOTER_Y
  );

  canvas.width = LOGICAL_WIDTH * SCALE;
  canvas.height = totalHeight * SCALE;

  ctx.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  ctx.textAlign = "left";
  ctx.textBaseline = "top";

  // Card background
  ctx.fillStyle = template.background;
  ctx.fillRect(0, 0, LOGICAL_WIDTH, totalHeight);

  // Tinted editorial footer band for clean brand hierarchy
  ctx.fillStyle = template.footerBackground;
  ctx.fillRect(0, contentHeight, LOGICAL_WIDTH, totalHeight - contentHeight);

  // Quill top signature accent bar across all templates
  ctx.fillStyle = template.accent;
  ctx.fillRect(
    0,
    0,
    LOGICAL_WIDTH,
    template.layout === "minimal-press" ? 4 : 3
  );

  // Outer hairline border
  ctx.strokeStyle = template.border;
  ctx.lineWidth = 1;
  ctx.strokeRect(0.5, 0.5, LOGICAL_WIDTH - 1, totalHeight - 1);

  // Opening quotation glyph in Quill accent
  ctx.fillStyle = template.accent;
  ctx.font = `600 30px ${fonts.serif}`;
  ctx.fillText("“", PAD_X, PAD_TOP - 7);

  if (payload.articleTitle) {
    ctx.fillStyle = template.muted;
    ctx.font = `500 12px ${fonts.sans}`;
    const titleLabel = truncateLineToWidth(
      ctx,
      payload.articleTitle,
      LOGICAL_WIDTH - PAD_X * 2 - 40
    );
    const titleWidth = ctx.measureText(titleLabel).width;
    ctx.fillText(
      titleLabel,
      LOGICAL_WIDTH - PAD_X - titleWidth,
      PAD_TOP + 6
    );
  }

  const quoteStartY = PAD_TOP + HEADER_HEIGHT + HEADER_TO_QUOTE_GAP;
  let cursorY = quoteStartY;

  ctx.fillStyle = template.foreground;
  ctx.font = `500 ${quoteFontSize}px ${fonts.serif}`;

  for (const line of lines) {
    if (line === "") {
      cursorY += Math.round(quoteLineHeight * 0.55);
      continue;
    }
    ctx.fillText(line, PAD_X + QUOTE_INDENT, cursorY);
    cursorY += quoteLineHeight;
  }

  if (template.layout !== "minimal-press") {
    ctx.fillStyle = template.accent;
    drawRoundedRect(
      ctx,
      PAD_X,
      quoteStartY + 3,
      3,
      Math.max(24, cursorY - quoteStartY - 8),
      2
    );
    ctx.fill();
  }

  // Footer rule
  ctx.strokeStyle = template.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, contentHeight + 0.5);
  ctx.lineTo(LOGICAL_WIDTH, contentHeight + 0.5);
  ctx.stroke();

  const footerCenterY = contentHeight + PAD_FOOTER_Y;
  const authorName = payload.authorName.trim() || "Quill Editorial Desk";
  const metaParts = [payload.authorRole?.trim(), payload.timestampLabel.trim()]
    .filter(Boolean)
    .join(" — ");

  const brandSize = 24;
  ctx.font = `300 22px ${fonts.sans}`;
  const wordWidth = ctx.measureText("uill").width;
  const brandTotalWidth = brandSize - 2 + wordWidth;
  const brandReserve = Math.ceil(brandTotalWidth) + 20;
  const authorMaxWidth = LOGICAL_WIDTH - PAD_X * 2 - brandReserve;

  ctx.fillStyle = template.foreground;
  ctx.font = `600 14px ${fonts.sans}`;
  ctx.fillText(
    truncateLineToWidth(ctx, authorName, authorMaxWidth),
    PAD_X,
    metaParts ? footerCenterY + 3 : footerCenterY + 13
  );

  if (metaParts) {
    ctx.fillStyle = template.muted;
    ctx.font = `400 12px ${fonts.sans}`;
    ctx.fillText(
      truncateLineToWidth(ctx, metaParts, authorMaxWidth),
      PAD_X,
      footerCenterY + 23
    );
  }

  const brandX = LOGICAL_WIDTH - PAD_X - brandTotalWidth;
  const brandY =
    footerCenterY + Math.round((FOOTER_INNER_HEIGHT - brandSize) / 2);

  drawQuillLogoMark(ctx, brandX, brandY + 1, brandSize, template);

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = template.foreground;
  ctx.font = `300 22px ${fonts.sans}`;
  ctx.fillText(
    "uill",
    brandX + brandSize - 2,
    brandY + brandSize / 2
  );
}

export async function exportQuotePngBlob(
  payload: QuotePayload,
  templateId: QuoteTemplateId
): Promise<Blob> {
  const canvas = document.createElement("canvas");
  await renderQuoteToCanvas(canvas, payload, templateId);
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) {
          resolve(blob);
        } else {
          reject(new Error("Could not encode PNG image."));
        }
      },
      "image/png",
      1
    );
  });
}
