import { isSafeMarkdownUrl } from "../markdown.ts";

export interface EditorSelectionResult {
  nextValue: string;
  selectionStart: number;
  selectionEnd: number;
}

export function toggleInlineWrap(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  delimiter: string,
  placeholder: string
): EditorSelectionResult {
  const start = Math.max(0, Math.min(selectionStart, value.length));
  const end = Math.max(start, Math.min(selectionEnd, value.length));
  const selected = value.slice(start, end);
  const dLen = delimiter.length;

  // Case 1: Selected text itself starts and ends with delimiter -> unwrap
  if (
    selected.length >= dLen * 2 &&
    selected.startsWith(delimiter) &&
    selected.endsWith(delimiter)
  ) {
    const unwrapped = selected.slice(dLen, selected.length - dLen);
    return {
      nextValue: value.slice(0, start) + unwrapped + value.slice(end),
      selectionStart: start,
      selectionEnd: start + unwrapped.length,
    };
  }

  // Case 2: Outer boundaries right around selection match delimiter -> unwrap
  if (
    start >= dLen &&
    value.slice(start - dLen, start) === delimiter &&
    value.slice(end, end + dLen) === delimiter
  ) {
    return {
      nextValue:
        value.slice(0, start - dLen) + selected + value.slice(end + dLen),
      selectionStart: start - dLen,
      selectionEnd: end - dLen,
    };
  }

  // Wrap selection (or insert placeholder selected inside delimiters)
  const core = selected || placeholder;
  const wrapped = `${delimiter}${core}${delimiter}`;
  return {
    nextValue: value.slice(0, start) + wrapped + value.slice(end),
    selectionStart: start + dLen,
    selectionEnd: start + dLen + core.length,
  };
}

export function applyHeadingLevel(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  level: 0 | 2 | 3 | 4
): EditorSelectionResult {
  const lineStart = value.lastIndexOf("\n", Math.max(0, selectionStart - 1)) + 1;
  const lineEndRaw = value.indexOf("\n", selectionEnd);
  const lineEnd = lineEndRaw === -1 ? value.length : lineEndRaw;
  const segment = value.slice(lineStart, lineEnd);

  const nextLines = segment.split("\n").map((line) => {
    const stripped = line.replace(/^#{1,6}\s+/, "");
    if (level === 0) return stripped;
    const targetPrefix = `${"#".repeat(level)} `;
    if (line.startsWith(targetPrefix)) {
      return stripped;
    }
    return `${targetPrefix}${stripped || "Section heading"}`;
  });

  const replaced = nextLines.join("\n");
  return {
    nextValue: value.slice(0, lineStart) + replaced + value.slice(lineEnd),
    selectionStart: lineStart,
    selectionEnd: lineStart + replaced.length,
  };
}

export function toggleBlockLinePrefix(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  kind: "ul" | "ol" | "quote"
): EditorSelectionResult {
  const lineStart = value.lastIndexOf("\n", Math.max(0, selectionStart - 1)) + 1;
  const lineEndRaw = value.indexOf("\n", selectionEnd);
  const lineEnd = lineEndRaw === -1 ? value.length : lineEndRaw;
  const lines = value.slice(lineStart, lineEnd).split("\n");

  const nonEmpty = lines.filter((l) => l.trim().length > 0);
  const alreadyMatches =
    nonEmpty.length > 0 &&
    nonEmpty.every((l) => {
      if (kind === "ul") return /^\s*[-*+]\s+/.test(l);
      if (kind === "ol") return /^\s*\d+[.)]\s+/.test(l);
      return /^\s*>\s?/.test(l);
    });

  let orderCounter = 1;
  const transformed = lines.map((line) => {
    const clean = line
      .replace(/^\s*[-*+]\s+/, "")
      .replace(/^\s*\d+[.)]\s+/, "")
      .replace(/^\s*>\s?/, "");

    if (alreadyMatches) return clean;
    if (!clean.trim() && lines.length > 1) return "";
    if (kind === "ul") return `- ${clean || "List item"}`;
    if (kind === "ol") {
      const n = orderCounter;
      orderCounter += 1;
      return `${n}. ${clean || "List step"}`;
    }
    return `> ${clean || "Quoted passage"}`;
  });

  const replaced = transformed.join("\n");
  return {
    nextValue: value.slice(0, lineStart) + replaced + value.slice(lineEnd),
    selectionStart: lineStart,
    selectionEnd: lineStart + replaced.length,
  };
}

export function insertBlockSnippet(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  snippet: string
): EditorSelectionResult {
  const start = Math.max(0, Math.min(selectionStart, value.length));
  const end = Math.max(start, Math.min(selectionEnd, value.length));
  const before = value.slice(0, start);
  const after = value.slice(end);

  const prefix =
    before.length === 0
      ? ""
      : before.endsWith("\n\n")
        ? ""
        : before.endsWith("\n")
          ? "\n"
          : "\n\n";

  const suffix =
    after.length === 0
      ? ""
      : after.startsWith("\n\n")
        ? ""
        : after.startsWith("\n")
          ? "\n"
          : "\n\n";

  const inserted = `${prefix}${snippet}${suffix}`;
  const cursor = start + prefix.length + snippet.length;
  return {
    nextValue: before + inserted + after,
    selectionStart: cursor,
    selectionEnd: cursor,
  };
}

export function insertMarkdownLink(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  label: string,
  rawUrl: string
): EditorSelectionResult | { error: string } {
  const cleanUrl = rawUrl.trim();
  if (!isSafeMarkdownUrl(cleanUrl)) {
    return {
      error: "URL must start with https://, http://, mailto:, / or #.",
    };
  }
  const cleanLabel = label.trim() || cleanUrl;
  const safeLabel = cleanLabel.replace(/\[/g, "\\[").replace(/\]/g, "\\]");
  const markdownLink = `[${safeLabel}](${cleanUrl})`;
  const start = Math.max(0, Math.min(selectionStart, value.length));
  const end = Math.max(start, Math.min(selectionEnd, value.length));

  return {
    nextValue: value.slice(0, start) + markdownLink + value.slice(end),
    selectionStart: start,
    selectionEnd: start + markdownLink.length,
  };
}

export function clearSelectionFormatting(
  value: string,
  selectionStart: number,
  selectionEnd: number
): EditorSelectionResult {
  const start = Math.max(0, Math.min(selectionStart, value.length));
  const end = Math.max(start, Math.min(selectionEnd, value.length));
  if (start === end) {
    return { nextValue: value, selectionStart: start, selectionEnd: end };
  }

  const cleaned = value
    .slice(start, end)
    .split("\n")
    .map((line) =>
      line
        .replace(/^\s*#{1,6}\s+/, "")
        .replace(/^\s*>\s?/, "")
        .replace(/^\s*[-*+]\s+/, "")
        .replace(/^\s*\d+[.)]\s+/, "")
    )
    .join("\n")
    .replace(/\*\*([^*\n]+)\*\*/g, "$1")
    .replace(/__([^_\n]+)__/g, "$1")
    .replace(/~~([^~\n]+)~~/g, "$1")
    .replace(/\+\+([^+\n]+)\+\+/g, "$1")
    .replace(/`([^`\n]+)`/g, "$1")
    .replace(/\*([^*\n]+)\*/g, "$1")
    .replace(/(^|\s)_([^_\n]+)_(?=$|\s|[.,!?;:])/g, "$1$2");

  return {
    nextValue: value.slice(0, start) + cleaned + value.slice(end),
    selectionStart: start,
    selectionEnd: start + cleaned.length,
  };
}
