const ALLOWED_MARKDOWN_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

function decodeHtmlEntitiesForSchemeCheck(input: string): string {
  return input
    .replace(/&#(\d+);?/g, (_, dec: string) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex: string) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : "";
    })
    .replace(/&colon;/gi, ":");
}

/**
 * Validates Markdown link URLs cleanly without allowing javascript:, data:, vbscript:,
 * file:, protocol-relative //, or entity-obfuscated schemes.
 */
export function isSafeMarkdownUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return false;

  const decoded = decodeHtmlEntitiesForSchemeCheck(trimmed);
  const normalized = decoded.replace(/[\u0000-\u0020\u007f]+/g, "");
  if (!normalized) return false;

  if (normalized.startsWith("//")) return false;
  if (normalized.startsWith("/") || normalized.startsWith("#")) {
    return !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(normalized);
  }

  try {
    const parsed = new URL(normalized);
    return ALLOWED_MARKDOWN_PROTOCOLS.has(parsed.protocol.toLowerCase());
  } catch {
    return false;
  }
}

export function isExternalMarkdownUrl(url: string): boolean {
  const trimmed = url.trim();
  return /^https?:/i.test(trimmed) || /^mailto:/i.test(trimmed);
}

export type MarkdownInlineNode =
  | { type: "text"; value: string }
  | { type: "strong"; children: MarkdownInlineNode[] }
  | { type: "em"; children: MarkdownInlineNode[] }
  | { type: "del"; children: MarkdownInlineNode[] }
  | { type: "underline"; children: MarkdownInlineNode[] }
  | { type: "code"; value: string }
  | { type: "link"; href: string; label: string }
  | { type: "image"; src: string; alt: string };

export type MarkdownTableAlignment = "left" | "center" | "right";

export type MarkdownBlockNode =
  | { type: "heading"; level: 2 | 3 | 4; children: MarkdownInlineNode[] }
  | { type: "paragraph"; children: MarkdownInlineNode[] }
  | { type: "figure"; src: string; alt: string }
  | { type: "blockquote"; paragraphs: MarkdownInlineNode[][] }
  | { type: "list"; ordered: boolean; items: MarkdownInlineNode[][] }
  | {
      type: "table";
      alignments: MarkdownTableAlignment[];
      headers: MarkdownInlineNode[][];
      rows: MarkdownInlineNode[][][];
    }
  | { type: "code"; language: string | null; value: string }
  | { type: "hr" };

function findClosingInlineDelimiter(
  input: string,
  startIndex: number,
  delimiter: string
): number {
  let cursor = startIndex;
  while (cursor < input.length) {
    const found = input.indexOf(delimiter, cursor);
    if (found === -1) return -1;
    // Avoid matching escaped delimiters
    if (found > 0 && input[found - 1] === "\\") {
      cursor = found + delimiter.length;
      continue;
    }
    if (found > startIndex) {
      return found;
    }
    return -1;
  }
  return -1;
}

export function parseMarkdownInlines(text: string): MarkdownInlineNode[] {
  const nodes: MarkdownInlineNode[] = [];
  let buffer = "";
  let i = 0;

  const flushText = () => {
    if (buffer) {
      nodes.push({ type: "text", value: buffer });
      buffer = "";
    }
  };

  while (i < text.length) {
    const ch = text[i];

    // Backslash escape for punctuation
    if (ch === "\\" && i + 1 < text.length) {
      const nextChar = text[i + 1];
      if ("\\`*_{}[]()#+-.!<>~|".includes(nextChar)) {
        buffer += nextChar;
        i += 2;
        continue;
      }
    }

    // Inline code: `code`
    if (ch === "`") {
      const close = text.indexOf("`", i + 1);
      if (close !== -1) {
        flushText();
        nodes.push({ type: "code", value: text.slice(i + 1, close) });
        i = close + 1;
        continue;
      }
    }

    // Safe autolinks: <https://...> or <http://...> or <mailto:...>
    if (ch === "<") {
      const closeAngle = text.indexOf(">", i + 1);
      if (closeAngle !== -1) {
        const candidate = text.slice(i + 1, closeAngle).trim();
        if (
          /^(?:https?:\/\/|mailto:)[^\s<>]+$/i.test(candidate) &&
          isSafeMarkdownUrl(candidate)
        ) {
          flushText();
          nodes.push({ type: "link", href: candidate, label: candidate });
          i = closeAngle + 1;
          continue;
        }
      }
    }

    // Inline images: ![alt](target)
    if (ch === "!" && text[i + 1] === "[") {
      const closeBracket = text.indexOf("]", i + 2);
      if (closeBracket !== -1 && text[closeBracket + 1] === "(") {
        const closeParen = text.indexOf(")", closeBracket + 2);
        if (closeParen !== -1) {
          const alt = text.slice(i + 2, closeBracket).trim();
          const rawInner = text.slice(closeBracket + 2, closeParen).trim();
          let target = rawInner;
          if (rawInner.startsWith("<")) {
            const closingAngle = rawInner.indexOf(">");
            target =
              closingAngle !== -1 ? rawInner.slice(1, closingAngle).trim() : "";
          } else {
            target = rawInner.split(/\s+/)[0] ?? "";
          }

          flushText();
          if (isSafeMarkdownUrl(target)) {
            nodes.push({ type: "image", src: target, alt });
          } else if (alt) {
            nodes.push({ type: "text", value: alt });
          }
          i = closeParen + 1;
          continue;
        }
      }
    }

    // Links: [label](target)
    if (ch === "[") {
      const closeBracket = text.indexOf("]", i + 1);
      if (closeBracket !== -1 && text[closeBracket + 1] === "(") {
        const closeParen = text.indexOf(")", closeBracket + 2);
        if (closeParen !== -1) {
          const label = text.slice(i + 1, closeBracket).trim();
          const rawInner = text.slice(closeBracket + 2, closeParen).trim();
          let target = rawInner;
          if (rawInner.startsWith("<")) {
            const closingAngle = rawInner.indexOf(">");
            target =
              closingAngle !== -1 ? rawInner.slice(1, closingAngle).trim() : "";
          } else {
            target = rawInner.split(/\s+/)[0] ?? "";
          }

          flushText();
          if (label && isSafeMarkdownUrl(target)) {
            nodes.push({ type: "link", href: target, label });
          } else {
            // Downgrade unsafe link targets to plain text (never render unsafe href)
            nodes.push({ type: "text", value: label || target });
          }
          i = closeParen + 1;
          continue;
        }
      }
    }

    // Strong emphasis: **text** or __text__
    if (
      (text.startsWith("**", i) || text.startsWith("__", i)) &&
      i + 2 < text.length
    ) {
      const delim = text.slice(i, i + 2);
      const close = findClosingInlineDelimiter(text, i + 2, delim);
      if (close !== -1) {
        flushText();
        nodes.push({
          type: "strong",
          children: parseMarkdownInlines(text.slice(i + 2, close)),
        });
        i = close + 2;
        continue;
      }
    }

    // Strikethrough: ~~text~~
    if (text.startsWith("~~", i) && i + 2 < text.length) {
      const nextChar = text[i + 2];
      if (nextChar !== " " && nextChar !== "~") {
        const close = findClosingInlineDelimiter(text, i + 2, "~~");
        if (close !== -1) {
          flushText();
          nodes.push({
            type: "del",
            children: parseMarkdownInlines(text.slice(i + 2, close)),
          });
          i = close + 2;
          continue;
        }
      }
    }

    // Underline: ++text++ (guard C++ tokens with boundary check)
    if (text.startsWith("++", i) && i + 2 < text.length) {
      const prevChar = i > 0 ? text[i - 1] : " ";
      const nextChar = text[i + 2];
      if (
        !/[a-zA-Z0-9+]/.test(prevChar) &&
        nextChar !== " " &&
        nextChar !== "+"
      ) {
        const close = findClosingInlineDelimiter(text, i + 2, "++");
        if (close !== -1) {
          const afterClose = close + 2 < text.length ? text[close + 2] : " ";
          if (!/[+]/.test(afterClose)) {
            flushText();
            nodes.push({
              type: "underline",
              children: parseMarkdownInlines(text.slice(i + 2, close)),
            });
            i = close + 2;
            continue;
          }
        }
      }
    }

    // Italic emphasis: *text* or _text_ (avoid splitting snake_case identifiers)
    if (ch === "*" || ch === "_") {
      const prevChar = i > 0 ? text[i - 1] : " ";
      const nextChar = i + 1 < text.length ? text[i + 1] : " ";
      const validUnderscoreStart =
        ch === "*" || !/[a-zA-Z0-9]/.test(prevChar);
      if (validUnderscoreStart && nextChar !== " " && nextChar !== ch) {
        const close = findClosingInlineDelimiter(text, i + 1, ch);
        if (close !== -1) {
          const afterClose = close + 1 < text.length ? text[close + 1] : " ";
          const validUnderscoreEnd =
            ch === "*" || !/[a-zA-Z0-9]/.test(afterClose);
          if (validUnderscoreEnd) {
            flushText();
            nodes.push({
              type: "em",
              children: parseMarkdownInlines(text.slice(i + 1, close)),
            });
            i = close + 1;
            continue;
          }
        }
      }
    }

    buffer += ch;
    i += 1;
  }

  flushText();
  return nodes;
}

function isHorizontalRule(line: string): boolean {
  return /^(?:[-]{3,}|[*]{3,}|[_]{3,})$/.test(line.trim());
}

function parseHeadingLine(
  line: string
): { level: 2 | 3 | 4; text: string } | null {
  const match = /^(#{1,6})\s+(.+)$/.exec(line.trim());
  if (!match) return null;
  const depth = match[1].length;
  const level: 2 | 3 | 4 = depth <= 2 ? 2 : depth === 3 ? 3 : 4;
  return {
    level,
    text: match[2].replace(/\s+#+\s*$/, "").trim(),
  };
}

function parseFenceStart(
  line: string
): { marker: "```" | "~~~"; language: string | null } | null {
  const trimmed = line.trim();
  if (trimmed.startsWith("```")) {
    const lang = trimmed.slice(3).trim();
    return { marker: "```", language: lang || null };
  }
  if (trimmed.startsWith("~~~")) {
    const lang = trimmed.slice(3).trim();
    return { marker: "~~~", language: lang || null };
  }
  return null;
}

function parseUnorderedListLine(line: string): string | null {
  const match = /^\s{0,3}[-*+]\s+(.+)$/.exec(line);
  return match ? match[1].trim() : null;
}

function parseOrderedListLine(line: string): string | null {
  const match = /^\s{0,3}\d+[.)]\s+(.+)$/.exec(line);
  return match ? match[1].trim() : null;
}

function splitMarkdownTableCells(line: string): string[] {
  let trimmed = line.trim();
  if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
  if (trimmed.endsWith("|") && !trimmed.endsWith("\\|")) {
    trimmed = trimmed.slice(0, -1);
  }
  const cells: string[] = [];
  let current = "";
  for (let idx = 0; idx < trimmed.length; idx += 1) {
    const ch = trimmed[idx];
    if (ch === "\\" && trimmed[idx + 1] === "|") {
      current += "|";
      idx += 1;
      continue;
    }
    if (ch === "|") {
      cells.push(current.trim());
      current = "";
      continue;
    }
    current += ch;
  }
  cells.push(current.trim());
  return cells;
}

function parseTableSeparatorRow(
  line: string
): MarkdownTableAlignment[] | null {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return null;
  const cells = splitMarkdownTableCells(trimmed);
  if (cells.length === 0) return null;

  const alignments: MarkdownTableAlignment[] = [];
  for (const cell of cells) {
    if (!/^:?-{3,}:?$/.test(cell)) {
      return null;
    }
    const leftColon = cell.startsWith(":");
    const rightColon = cell.endsWith(":");
    if (leftColon && rightColon) {
      alignments.push("center");
    } else if (rightColon) {
      alignments.push("right");
    } else {
      alignments.push("left");
    }
  }
  return alignments;
}

function parseStandaloneImageBlock(
  line: string
): { src: string; alt: string } | null {
  const trimmed = line.trim();
  const match = /^!\[([^\]]*)\]\(([^)]+)\)$/.exec(trimmed);
  if (!match) return null;
  const alt = match[1].trim();
  const rawInner = match[2].trim();
  let target = rawInner;
  if (rawInner.startsWith("<")) {
    const closingAngle = rawInner.indexOf(">");
    target =
      closingAngle !== -1 ? rawInner.slice(1, closingAngle).trim() : "";
  } else {
    target = rawInner.split(/\s+/)[0] ?? "";
  }
  if (!isSafeMarkdownUrl(target)) return null;
  return { src: target, alt };
}

/**
 * Parses sanitized editorial Markdown into a pure structural AST (no HTML output,
 * no raw HTML passthrough, and strict URL scheme filtering on links).
 */
export function parseMarkdownBlocks(markdown: string): MarkdownBlockNode[] {
  const normalized = markdown.replace(/\r\n?/g, "\n").trim();
  if (!normalized) return [];

  const lines = normalized.split("\n");
  const blocks: MarkdownBlockNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Fenced code block
    const fence = parseFenceStart(line);
    if (fence) {
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length) {
        if (lines[i].trim().startsWith(fence.marker)) {
          i += 1;
          break;
        }
        codeLines.push(lines[i]);
        i += 1;
      }
      blocks.push({
        type: "code",
        language: fence.language,
        value: codeLines.join("\n"),
      });
      continue;
    }

    // Horizontal rule
    if (isHorizontalRule(line)) {
      blocks.push({ type: "hr" });
      i += 1;
      continue;
    }

    // ATX Heading
    const heading = parseHeadingLine(line);
    if (heading) {
      blocks.push({
        type: "heading",
        level: heading.level,
        children: parseMarkdownInlines(heading.text),
      });
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      const quoteParagraphs = quoteLines
        .join("\n")
        .split(/\n\s*\n/)
        .map((p) => p.replace(/\n/g, " ").trim())
        .filter(Boolean)
        .map((p) => parseMarkdownInlines(p));

      if (quoteParagraphs.length > 0) {
        blocks.push({ type: "blockquote", paragraphs: quoteParagraphs });
      }
      continue;
    }

    // Unordered list
    const unorderedFirst = parseUnorderedListLine(line);
    if (unorderedFirst !== null) {
      const items: string[] = [unorderedFirst];
      i += 1;
      while (i < lines.length) {
        const nextItem = parseUnorderedListLine(lines[i]);
        if (nextItem === null) break;
        items.push(nextItem);
        i += 1;
      }
      blocks.push({
        type: "list",
        ordered: false,
        items: items.map((item) => parseMarkdownInlines(item)),
      });
      continue;
    }

    // Ordered list
    const orderedFirst = parseOrderedListLine(line);
    if (orderedFirst !== null) {
      const items: string[] = [orderedFirst];
      i += 1;
      while (i < lines.length) {
        const nextItem = parseOrderedListLine(lines[i]);
        if (nextItem === null) break;
        items.push(nextItem);
        i += 1;
      }
      blocks.push({
        type: "list",
        ordered: true,
        items: items.map((item) => parseMarkdownInlines(item)),
      });
      continue;
    }

    // Standalone editorial image figure
    const figureBlock = parseStandaloneImageBlock(trimmed);
    if (figureBlock) {
      blocks.push({
        type: "figure",
        src: figureBlock.src,
        alt: figureBlock.alt,
      });
      i += 1;
      continue;
    }

    // Markdown pipe table
    if (trimmed.includes("|") && i + 1 < lines.length) {
      const alignments = parseTableSeparatorRow(lines[i + 1]);
      if (alignments) {
        const rawHeaders = splitMarkdownTableCells(line);
        const colCount = alignments.length;
        const normalizeRow = (cells: string[]) =>
          Array.from({ length: colCount }, (_, colIdx) =>
            parseMarkdownInlines(cells[colIdx] ?? "")
          );

        const headers = normalizeRow(rawHeaders);
        const rows: MarkdownInlineNode[][][] = [];
        i += 2;
        while (i < lines.length) {
          const rowLine = lines[i];
          const rowTrimmed = rowLine.trim();
          if (
            !rowTrimmed ||
            !rowTrimmed.includes("|") ||
            parseFenceStart(rowLine) ||
            isHorizontalRule(rowLine) ||
            parseHeadingLine(rowLine)
          ) {
            break;
          }
          rows.push(normalizeRow(splitMarkdownTableCells(rowLine)));
          i += 1;
        }
        blocks.push({ type: "table", alignments, headers, rows });
        continue;
      }
    }

    // Paragraph (accumulate until blank line or another block opener)
    const paragraphLines: string[] = [trimmed];
    i += 1;
    while (i < lines.length) {
      const next = lines[i];
      const nextTrimmed = next.trim();
      if (
        !nextTrimmed ||
        parseFenceStart(next) ||
        isHorizontalRule(next) ||
        parseHeadingLine(next) ||
        nextTrimmed.startsWith(">") ||
        parseUnorderedListLine(next) !== null ||
        parseOrderedListLine(next) !== null ||
        parseStandaloneImageBlock(nextTrimmed) !== null ||
        (nextTrimmed.includes("|") &&
          i + 1 < lines.length &&
          parseTableSeparatorRow(lines[i + 1]) !== null)
      ) {
        break;
      }
      paragraphLines.push(nextTrimmed);
      i += 1;
    }

    blocks.push({
      type: "paragraph",
      children: parseMarkdownInlines(paragraphLines.join(" ")),
    });
  }

  return blocks;
}
