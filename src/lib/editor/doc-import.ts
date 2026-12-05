import { isSafeMarkdownUrl } from "../markdown.ts";

export interface DocImportStats {
  strippedFontStyles: boolean;
  headingsConverted: number;
  listsConverted: number;
  tablesConverted: number;
  linksPreserved: number;
  unsafeLinksStripped: number;
  imagesPreserved: number;
  skippedEmbeddedImages: number;
}

export interface ImportedDocResult {
  markdown: string;
  suggestedTitle: string | null;
  warnings: string[];
  stats: DocImportStats;
}

interface TextNode {
  kind: "text";
  value: string;
}

interface ElementNode {
  kind: "element";
  tag: string;
  attrs: Record<string, string>;
  children: HtmlNode[];
}

type HtmlNode = TextNode | ElementNode;

const VOID_HTML_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
]);

const SKIP_RAW_CONTENT_TAGS = new Set([
  "script",
  "style",
  "noscript",
  "xml",
  "head",
  "title",
  "template",
  "svg",
  "math",
]);

const NAMED_HTML_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ensp: " ",
  emsp: " ",
  thinsp: " ",
  ndash: "-",
  mdash: "\u2014",
  lsquo: "\u2018",
  rsquo: "\u2019",
  ldquo: "\u201c",
  rdquo: "\u201d",
  hellip: "...",
  bull: "\u2022",
  middot: "\u00b7",
  copy: "\u00a9",
  reg: "\u00ae",
  trade: "\u2122",
  deg: "\u00b0",
  euro: "\u20ac",
  pound: "\u00a3",
  times: "\u00d7",
  divide: "\u00f7",
};

export function decodeHtmlEntities(input: string): string {
  return input.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (full, entity: string) => {
    const lower = entity.toLowerCase();
    if (lower.startsWith("#x")) {
      const code = Number.parseInt(lower.slice(2), 16);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        return String.fromCodePoint(code);
      }
      return full;
    }
    if (lower.startsWith("#")) {
      const code = Number.parseInt(lower.slice(1), 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        return String.fromCodePoint(code);
      }
      return full;
    }
    return NAMED_HTML_ENTITIES[lower] ?? full;
  });
}

function parseAttributes(rawAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrPattern =
    /([a-zA-Z_:][-a-zA-Z0-9_:.]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  for (const match of rawAttrs.matchAll(attrPattern)) {
    const name = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? "";
    attrs[name] = decodeHtmlEntities(val);
  }
  return attrs;
}

function parseHtmlTree(rawHtml: string): ElementNode {
  // Strip Word conditional directives & HTML comments safely
  const cleaned = rawHtml
    .replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<\?[\s\S]*?\?>/g, "");

  const root: ElementNode = {
    kind: "element",
    tag: "root",
    attrs: {},
    children: [],
  };
  const stack: ElementNode[] = [root];

  let i = 0;
  let skippingTag: string | null = null;

  while (i < cleaned.length) {
    const lt = cleaned.indexOf("<", i);
    if (lt === -1) {
      const text = cleaned.slice(i);
      if (!skippingTag && text) {
        stack[stack.length - 1].children.push({
          kind: "text",
          value: decodeHtmlEntities(text),
        });
      }
      break;
    }

    if (lt > i) {
      const text = cleaned.slice(i, lt);
      if (!skippingTag && text) {
        stack[stack.length - 1].children.push({
          kind: "text",
          value: decodeHtmlEntities(text),
        });
      }
    }

    // Handle <!DOCTYPE ...> or stray declarations
    if (cleaned[lt + 1] === "!") {
      const gtDecl = cleaned.indexOf(">", lt + 2);
      i = gtDecl === -1 ? cleaned.length : gtDecl + 1;
      continue;
    }

    // Find tag close while respecting quotes
    let gt = -1;
    let quoteChar: '"' | "'" | null = null;
    for (let cursor = lt + 1; cursor < cleaned.length; cursor += 1) {
      const ch = cleaned[cursor];
      if (quoteChar) {
        if (ch === quoteChar) quoteChar = null;
      } else if (ch === '"' || ch === "'") {
        quoteChar = ch;
      } else if (ch === ">") {
        gt = cursor;
        break;
      }
    }
    if (gt === -1) {
      break;
    }

    const rawTag = cleaned.slice(lt + 1, gt).trim();
    i = gt + 1;

    if (!rawTag) continue;

    if (rawTag.startsWith("/")) {
      const closeTag = rawTag.slice(1).trim().toLowerCase().split(/\s+/)[0] ?? "";
      if (skippingTag) {
        if (closeTag === skippingTag) {
          skippingTag = null;
        }
        continue;
      }
      for (let s = stack.length - 1; s >= 1; s -= 1) {
        if (stack[s].tag === closeTag) {
          stack.length = s;
          break;
        }
      }
      continue;
    }

    const selfClosing = rawTag.endsWith("/");
    const innerTag = selfClosing ? rawTag.slice(0, -1).trim() : rawTag;
    const spaceMatch = /^([a-zA-Z0-9:_-]+)([\s\S]*)$/.exec(innerTag);
    if (!spaceMatch) continue;

    const tag = spaceMatch[1].toLowerCase();
    const rawAttrs = spaceMatch[2] ?? "";

    if (skippingTag) continue;

    if (SKIP_RAW_CONTENT_TAGS.has(tag)) {
      if (!selfClosing && !VOID_HTML_TAGS.has(tag)) {
        skippingTag = tag;
      }
      continue;
    }

    // Auto-close open paragraph if a block opener arrives implicitly
    const current = stack[stack.length - 1];
    if (
      current.tag === "p" &&
      (tag === "p" ||
        tag === "div" ||
        tag === "ul" ||
        tag === "ol" ||
        tag === "table" ||
        tag === "blockquote" ||
        tag === "pre" ||
        /^h[1-6]$/.test(tag))
    ) {
      stack.pop();
    }

    const node: ElementNode = {
      kind: "element",
      tag,
      attrs: parseAttributes(rawAttrs),
      children: [],
    };
    stack[stack.length - 1].children.push(node);

    if (!selfClosing && !VOID_HTML_TAGS.has(tag)) {
      stack.push(node);
    }
  }

  return root;
}

function parseCssDeclarations(styleAttr: string | undefined): Record<string, string> {
  const map: Record<string, string> = {};
  if (!styleAttr) return map;
  for (const part of styleAttr.split(";")) {
    const colonIdx = part.indexOf(":");
    if (colonIdx === -1) continue;
    const prop = part.slice(0, colonIdx).trim().toLowerCase();
    const val = part.slice(colonIdx + 1).trim().toLowerCase();
    if (prop) {
      map[prop] = val;
    }
  }
  return map;
}

function detectsStrippedFontStyling(style: Record<string, string>, tag: string, attrs: Record<string, string>): boolean {
  if (tag === "font") return true;
  if (style["font-family"] || style["font-size"] || style["line-height"]) return true;
  if (attrs.face || attrs.size) return true;
  if (attrs.class && /Mso/i.test(attrs.class)) return true;
  return Object.keys(style).some((k) => k.startsWith("mso-"));
}

function unwrapGoogleDocsHref(rawHref: string): string {
  const trimmed = rawHref.trim();
  if (!trimmed) return "";
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (
      (host === "www.google.com" || host === "google.com") &&
      parsed.pathname === "/url"
    ) {
      const target = parsed.searchParams.get("q") || parsed.searchParams.get("url");
      if (target) return target;
    }
  } catch {
    // Keep rawHref for isSafeMarkdownUrl validation
  }
  return trimmed;
}

interface InlineState {
  inLink: boolean;
  stats: DocImportStats;
}

function wrapDelimiterPreservingWhitespace(text: string, delim: string): string {
  if (!text.trim()) return text;
  const leading = text.match(/^\s*/)?.[0] ?? "";
  const trailing = text.match(/\s*$/)?.[0] ?? "";
  const core = text.slice(leading.length, text.length - trailing.length);
  return `${leading}${delim}${core}${delim}${trailing}`;
}

function serializeInlineCode(code: string): string {
  const collapsed = code.replace(/\r?\n/g, " ");
  if (!collapsed) return "";
  if (collapsed.includes("`")) {
    return `\`\` ${collapsed} \`\``;
  }
  return `\`${collapsed}\``;
}

function extractPlainText(nodes: HtmlNode[]): string {
  return nodes
    .map((node) => {
      if (node.kind === "text") return node.value;
      if (node.tag === "br") return "\n";
      return extractPlainText(node.children);
    })
    .join("");
}

function serializeInlines(nodes: HtmlNode[], state: InlineState, collapseWs = true): string {
  let out = "";

  for (const node of nodes) {
    if (node.kind === "text") {
      out += collapseWs ? node.value.replace(/[\t\r\n ]+/g, " ") : node.value;
      continue;
    }

    const tag = node.tag;
    if (tag === "br") {
      out += "  \n";
      continue;
    }

    if (tag === "img") {
      const rawSrc = (node.attrs.src ?? "").trim();
      const alt = (node.attrs.alt ?? "").replace(/[\[\]]/g, "").trim();
      if (rawSrc && isSafeMarkdownUrl(rawSrc)) {
        state.stats.imagesPreserved += 1;
        out += `![${alt}](${rawSrc})`;
      } else if (rawSrc.startsWith("data:") || rawSrc.startsWith("blob:")) {
        state.stats.skippedEmbeddedImages += 1;
        if (alt) out += `[Image: ${alt}]`;
      }
      continue;
    }

    if (tag === "code" || tag === "kbd" || tag === "samp") {
      out += serializeInlineCode(extractPlainText(node.children));
      continue;
    }

    const css = parseCssDeclarations(node.attrs.style);
    if (detectsStrippedFontStyling(css, tag, node.attrs)) {
      state.stats.strippedFontStyles = true;
    }

    if (tag === "a") {
      const rawHref = unwrapGoogleDocsHref(node.attrs.href ?? "");
      const label = serializeInlines(node.children, {
        ...state,
        inLink: true,
      })
        .replace(/\r?\n+/g, " ")
        .trim();

      if (!label) continue;
      if (rawHref && isSafeMarkdownUrl(rawHref)) {
        state.stats.linksPreserved += 1;
        const safeLabel = label.replace(/\[/g, "\\[").replace(/\]/g, "\\]");
        out += `[${safeLabel}](${rawHref})`;
      } else {
        if (rawHref) state.stats.unsafeLinksStripped += 1;
        out += label;
      }
      continue;
    }

    let inner = serializeInlines(node.children, state, collapseWs);
    if (!inner) continue;

    // Detect semantic emphasis strictly ignoring font-family & font-size
    const weight = css["font-weight"];
    const numericWeight = weight ? Number.parseInt(weight, 10) : NaN;
    const isGoogleDocsNormalWrapper =
      tag === "b" &&
      (node.attrs.id?.startsWith("docs-internal-guid") ||
        weight === "normal" ||
        weight === "lighter" ||
        (Number.isFinite(numericWeight) && numericWeight <= 500));

    const isBold =
      !isGoogleDocsNormalWrapper &&
      (tag === "strong" ||
        tag === "b" ||
        weight === "bold" ||
        weight === "bolder" ||
        (Number.isFinite(numericWeight) && numericWeight >= 600));

    const isItalic =
      css["font-style"] === "italic" ||
      css["font-style"] === "oblique" ||
      ((tag === "em" || tag === "i" || tag === "cite") &&
        css["font-style"] !== "normal");

    const textDeco =
      css["text-decoration-line"] || css["text-decoration"] || "";

    const isStrike =
      tag === "del" ||
      tag === "s" ||
      tag === "strike" ||
      textDeco.includes("line-through");

    const isUnderline =
      !state.inLink &&
      (tag === "u" || tag === "ins" || textDeco.includes("underline"));

    if (isUnderline) {
      inner = wrapDelimiterPreservingWhitespace(inner, "++");
    }
    if (isStrike) {
      inner = wrapDelimiterPreservingWhitespace(inner, "~~");
    }
    if (isItalic) {
      inner = wrapDelimiterPreservingWhitespace(inner, "*");
    }
    if (isBold) {
      inner = wrapDelimiterPreservingWhitespace(inner, "**");
    }

    out += inner;
  }

  return out;
}

function getHeadingLevel(node: ElementNode): 1 | 2 | 3 | 4 | null {
  const match = /^h([1-6])$/.exec(node.tag);
  if (match) {
    const raw = Number(match[1]);
    return raw === 1 ? 1 : raw === 2 ? 2 : raw === 3 ? 3 : 4;
  }
  const role = node.attrs.role?.toLowerCase();
  const ariaLevel = Number.parseInt(node.attrs["aria-level"] ?? "", 10);
  if (role === "heading" && Number.isFinite(ariaLevel)) {
    return ariaLevel <= 1 ? 1 : ariaLevel === 2 ? 2 : ariaLevel === 3 ? 3 : 4;
  }
  const cls = node.attrs.class ?? "";
  if (/\bMsoTitle\b|\bMsoHeading1\b/i.test(cls)) return 1;
  if (/\bMsoHeading2\b|\bMsoSubtitle\b/i.test(cls)) return 2;
  if (/\bMsoHeading3\b/i.test(cls)) return 3;
  if (/\bMsoHeading[4-6]\b/i.test(cls)) return 4;
  return null;
}

function collectTableRows(tableNode: ElementNode): ElementNode[][] {
  const rows: ElementNode[][] = [];

  const visit = (children: HtmlNode[]) => {
    for (const child of children) {
      if (child.kind !== "element") continue;
      if (child.tag === "tr") {
        const cells = child.children.filter(
          (c): c is ElementNode =>
            c.kind === "element" && (c.tag === "th" || c.tag === "td")
        );
        if (cells.length > 0) rows.push(cells);
      } else if (
        child.tag === "thead" ||
        child.tag === "tbody" ||
        child.tag === "tfoot"
      ) {
        visit(child.children);
      }
    }
  };

  visit(tableNode.children);
  return rows;
}

function serializeTable(tableNode: ElementNode, stats: DocImportStats): string {
  const rows = collectTableRows(tableNode);
  if (rows.length === 0) return "";

  const colCount = Math.max(...rows.map((r) => r.length));
  if (colCount === 0) return "";

  stats.tablesConverted += 1;
  const formatRow = (cells: ElementNode[]) => {
    const formattedCells = Array.from({ length: colCount }, (_, idx) => {
      const cell = cells[idx];
      if (!cell) return "";
      const text = serializeInlines(cell.children, { inLink: false, stats })
        .replace(/\r?\n+/g, " ")
        .replace(/\|/g, "\\|")
        .trim();
      return text;
    });
    return `| ${formattedCells.join(" | ")} |`;
  };

  const lines: string[] = [
    formatRow(rows[0]),
    `| ${Array.from({ length: colCount }, () => "---").join(" | ")} |`,
    ...rows.slice(1).map(formatRow),
  ];

  return lines.join("\n");
}

function serializeList(
  listNode: ElementNode,
  ordered: boolean,
  depth: number,
  stats: DocImportStats
): string {
  stats.listsConverted += 1;
  const outLines: string[] = [];

  for (const child of listNode.children) {
    if (child.kind !== "element") continue;
    if (child.tag === "ul" || child.tag === "ol") {
      const nested = serializeList(child, child.tag === "ol", depth + 1, stats);
      if (nested) outLines.push(nested);
      continue;
    }
    if (child.tag !== "li") continue;

    // Google Docs stores nesting depth on <li aria-level="2"> inside flat lists
    const ariaDepth = Number.parseInt(child.attrs["aria-level"] ?? "", 10);
    const effectiveDepth =
      Number.isFinite(ariaDepth) && ariaDepth >= 1 ? ariaDepth - 1 : depth;
    const indent = "  ".repeat(Math.min(effectiveDepth, 5));

    const inlineChildren: HtmlNode[] = [];
    const nestedLists: ElementNode[] = [];

    for (const liChild of child.children) {
      if (
        liChild.kind === "element" &&
        (liChild.tag === "ul" || liChild.tag === "ol")
      ) {
        nestedLists.push(liChild);
      } else {
        inlineChildren.push(liChild);
      }
    }

    const text = serializeInlines(inlineChildren, { inLink: false, stats })
      .replace(/  \n/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (text) {
      const prefix = ordered ? "1." : "-";
      outLines.push(`${indent}${prefix} ${text}`);
    }

    for (const nested of nestedLists) {
      const nestedMd = serializeList(
        nested,
        nested.tag === "ol",
        effectiveDepth + 1,
        stats
      );
      if (nestedMd) outLines.push(nestedMd);
    }
  }

  return outLines.join("\n");
}

interface BlockContext {
  stats: DocImportStats;
  suggestedTitle: string | null;
}

const BLOCK_ELEMENT_TAGS = new Set([
  "p",
  "div",
  "section",
  "article",
  "header",
  "footer",
  "main",
  "aside",
  "figure",
  "figcaption",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "blockquote",
  "pre",
  "ul",
  "ol",
  "table",
  "hr",
]);

function hasNestedBlockElements(node: ElementNode): boolean {
  return node.children.some(
    (child) =>
      child.kind === "element" &&
      (BLOCK_ELEMENT_TAGS.has(child.tag) || hasNestedBlockElements(child))
  );
}

function detectWordListParagraph(
  node: ElementNode,
  serializedText: string
): { ordered: boolean; text: string } | null {
  const cls = node.attrs.class ?? "";
  const style = node.attrs.style ?? "";
  if (!/MsoListParagraph/i.test(cls) && !/mso-list\s*:/i.test(style)) {
    return null;
  }
  const bulletMatch = /^[·•\u2022\u00b7\u25aa\u25cb\uf0b7\uf0a7o-]\s+([\s\S]+)$/.exec(
    serializedText
  );
  if (bulletMatch) {
    return { ordered: false, text: bulletMatch[1].trim() };
  }
  const orderedMatch = /^(?:\d+|[a-zA-Z])[.)]\s+([\s\S]+)$/.exec(serializedText);
  if (orderedMatch) {
    return { ordered: true, text: orderedMatch[1].trim() };
  }
  return { ordered: false, text: serializedText };
}

function serializeBlockChildren(nodes: HtmlNode[], ctx: BlockContext): string[] {
  const blocks: string[] = [];
  let inlineBuffer: HtmlNode[] = [];

  const flushInlineBuffer = () => {
    if (inlineBuffer.length === 0) return;
    const text = serializeInlines(inlineBuffer, {
      inLink: false,
      stats: ctx.stats,
    })
      .replace(/\n{3,}/g, "\n\n")
      .trim();
    if (text) blocks.push(text);
    inlineBuffer = [];
  };

  for (const node of nodes) {
    if (node.kind === "text") {
      inlineBuffer.push(node);
      continue;
    }

    const css = parseCssDeclarations(node.attrs.style);
    if (detectsStrippedFontStyling(css, node.tag, node.attrs)) {
      ctx.stats.strippedFontStyles = true;
    }

    if (!BLOCK_ELEMENT_TAGS.has(node.tag)) {
      if (hasNestedBlockElements(node)) {
        flushInlineBuffer();
        blocks.push(...serializeBlockChildren(node.children, ctx));
        continue;
      }
      inlineBuffer.push(node);
      continue;
    }

    flushInlineBuffer();

    if (node.tag === "hr") {
      blocks.push("---");
      continue;
    }

    if (node.tag === "pre") {
      const code = extractPlainText(node.children).replace(/\r\n?/g, "\n").trimEnd();
      if (code) {
        blocks.push(`\`\`\`\n${code}\n\`\`\``);
      }
      continue;
    }

    if (node.tag === "blockquote" || /\bMso(?:Intense)?Quote\b/i.test(node.attrs.class ?? "")) {
      const innerBlocks = serializeBlockChildren(node.children, ctx);
      if (innerBlocks.length > 0) {
        const quoted = innerBlocks
          .join("\n\n")
          .split("\n")
          .map((line) => (line.trim() ? `> ${line}` : ">"))
          .join("\n");
        blocks.push(quoted);
      }
      continue;
    }

    if (node.tag === "ul" || node.tag === "ol") {
      const mdList = serializeList(node, node.tag === "ol", 0, ctx.stats);
      if (mdList) blocks.push(mdList);
      continue;
    }

    if (node.tag === "table") {
      const mdTable = serializeTable(node, ctx.stats);
      if (mdTable) blocks.push(mdTable);
      continue;
    }

    const headingLevel = getHeadingLevel(node);
    if (headingLevel !== null) {
      const text = serializeInlines(node.children, {
        inLink: false,
        stats: ctx.stats,
      })
        .replace(/\r?\n+/g, " ")
        .trim();
      if (text) {
        if (headingLevel === 1 && !ctx.suggestedTitle) {
          const plainHeading = text.replace(/[*_`~+]/g, "").trim();
          if (plainHeading.length >= 3 && plainHeading.length <= 220) {
            ctx.suggestedTitle = plainHeading;
          }
        }
        ctx.stats.headingsConverted += 1;
        const hashCount = headingLevel <= 2 ? 2 : headingLevel === 3 ? 3 : 4;
        blocks.push(`${"#".repeat(hashCount)} ${text}`);
      }
      continue;
    }

    // Container wrappers like div/section/figure/header may hold nested block elements
    if (hasNestedBlockElements(node) && node.tag !== "p") {
      blocks.push(...serializeBlockChildren(node.children, ctx));
      continue;
    }

    const paragraphText = serializeInlines(node.children, {
      inLink: false,
      stats: ctx.stats,
    })
      .replace(/[ \t]+\n/g, "\n")
      .trim();

    if (!paragraphText) continue;

    if (node.tag === "p") {
      const wordList = detectWordListParagraph(node, paragraphText);
      if (wordList) {
        ctx.stats.listsConverted += 1;
        blocks.push(`${wordList.ordered ? "1." : "-"} ${wordList.text}`);
        continue;
      }
    }

    blocks.push(paragraphText);
  }

  flushInlineBuffer();
  return blocks;
}

export function looksLikeRichHtml(html: string): boolean {
  if (!html || !html.trim()) return false;
  return (
    /docs-internal-guid/i.test(html) ||
    /class\s*=\s*["']?Mso/i.test(html) ||
    /<(?:h[1-6]|p|strong|b|em|i|u|s|del|strike|blockquote|ul|ol|li|table|tr|th|td|a\s+href|img\s+src|hr|pre|code)\b/i.test(
      html
    ) ||
    /font-weight\s*:|font-style\s*:|text-decoration(?:-line)?\s*:/i.test(html)
  );
}

function buildImportWarnings(stats: DocImportStats): string[] {
  const warnings: string[] = [];
  if (stats.skippedEmbeddedImages > 0) {
    warnings.push(
      `${stats.skippedEmbeddedImages} inline image${
        stats.skippedEmbeddedImages === 1 ? " was" : "s were"
      } skipped during paste because direct data: URIs are blocked. Upload .docx or use Insert Image in the toolbar.`
    );
  }
  if (stats.unsafeLinksStripped > 0) {
    warnings.push(
      `${stats.unsafeLinksStripped} link${
        stats.unsafeLinksStripped === 1 ? " was" : "s were"
      } stripped to plain text because only http:, https:, mailto:, or relative URLs are permitted.`
    );
  }
  return warnings;
}

/**
 * Converts HTML pasted or exported from Google Docs or Microsoft Word into clean Quill
 * Markdown, intentionally dropping foreign font-family / font-size overrides so all text
 * renders in Quill's design typography while preserving semantic structure and formatting.
 */
export function convertHtmlToQuillMarkdown(html: string): ImportedDocResult {
  const stats: DocImportStats = {
    strippedFontStyles: false,
    headingsConverted: 0,
    listsConverted: 0,
    tablesConverted: 0,
    linksPreserved: 0,
    unsafeLinksStripped: 0,
    imagesPreserved: 0,
    skippedEmbeddedImages: 0,
  };

  const tree = parseHtmlTree(html);
  const ctx: BlockContext = {
    stats,
    suggestedTitle: null,
  };

  const blocks = serializeBlockChildren(tree.children, ctx);
  const markdown = blocks
    .join("\n\n")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  return {
    markdown,
    suggestedTitle: ctx.suggestedTitle,
    warnings: buildImportWarnings(stats),
    stats,
  };
}

export function normalizePlainOrMarkdownImport(rawText: string): ImportedDocResult {
  const normalized = rawText
    .replace(/^\uFEFF/, "")
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+$/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  let suggestedTitle: string | null = null;
  const firstHeading = /^#\s+(.+)$/m.exec(normalized);
  if (firstHeading?.[1]) {
    const clean = firstHeading[1].replace(/[*_`~+]/g, "").trim();
    if (clean.length >= 3 && clean.length <= 220) {
      suggestedTitle = clean;
    }
  }

  return {
    markdown: normalized,
    suggestedTitle,
    warnings: [],
    stats: {
      strippedFontStyles: false,
      headingsConverted: firstHeading ? 1 : 0,
      listsConverted: 0,
      tablesConverted: 0,
      linksPreserved: 0,
      unsafeLinksStripped: 0,
      imagesPreserved: 0,
      skippedEmbeddedImages: 0,
    },
  };
}
