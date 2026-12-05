import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  convertHtmlToQuillMarkdown,
  looksLikeRichHtml,
} from "../src/lib/editor/doc-import.ts";
import {
  applyHeadingLevel,
  clearSelectionFormatting,
  insertBlockSnippet,
  insertMarkdownLink,
  toggleBlockLinePrefix,
  toggleInlineWrap,
} from "../src/lib/editor/formatting.ts";
import { parseMarkdownBlocks, parseMarkdownInlines } from "../src/lib/markdown.ts";
import { validateSafeMarkdown } from "../src/server/lib/markdown.ts";
import { importExternalDocumentFile } from "../src/server/lib/doc-importer.ts";

/** Builds a minimal valid uncompressed OOXML .docx archive for mammoth testing. */
function buildMinimalDocxFile(
  entries: Record<string, string>,
  filename = "article.docx"
): File {
  const crcTable = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crcTable[n] = c >>> 0;
  }
  const crc32 = (buf: Uint8Array) => {
    let crc = 0xffffffff;
    for (const byte of buf) {
      crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  };

  const localChunks: Buffer[] = [];
  const centralChunks: Buffer[] = [];
  let offset = 0;

  for (const [name, content] of Object.entries(entries)) {
    const nameBuf = Buffer.from(name, "utf8");
    const dataBuf = Buffer.from(content, "utf8");
    const crc = crc32(dataBuf);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(0, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(dataBuf.length, 18);
    localHeader.writeUInt32LE(dataBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localChunks.push(localHeader, nameBuf, dataBuf);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(dataBuf.length, 20);
    central.writeUInt32LE(dataBuf.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);

    centralChunks.push(central, nameBuf);
    offset += localHeader.length + nameBuf.length + dataBuf.length;
  }

  const centralSize = centralChunks.reduce((acc, b) => acc + b.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(Object.keys(entries).length, 8);
  eocd.writeUInt16LE(Object.keys(entries).length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  eocd.writeUInt16LE(0, 20);

  const archive = Buffer.concat([...localChunks, ...centralChunks, eocd]);
  return new File([archive], filename, {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
}

test("extended Markdown engine parses strikethrough, underline, figures, and tables while guarding C++ and unsafe URLs", () => {
  const inlines = parseMarkdownInlines(
    "Learn C++ with ++key emphasis++ and ~~outdated note~~ safely."
  );
  assert.ok(inlines.some((n) => n.type === "underline"));
  assert.ok(inlines.some((n) => n.type === "del"));
  const textCombined = inlines
    .filter((n) => n.type === "text")
    .map((n) => n.value)
    .join("");
  assert.match(textCombined, /C\+\+/);

  const blocks = parseMarkdownBlocks(
    [
      "![Grid map](https://cdn.example.com/grid.jpg)",
      "",
      "![Bad](javascript:alert(1))",
      "",
      "| Program | Deadline | Status |",
      "| --- | :---: | ---: |",
      "| **NELFUND** | Dec 8 | [Portal](https://nelfund.gov.ng) |",
    ].join("\n")
  );

  assert.equal(blocks[0]?.type, "figure");
  if (blocks[0]?.type === "figure") {
    assert.equal(blocks[0].src, "https://cdn.example.com/grid.jpg");
    assert.equal(blocks[0].alt, "Grid map");
  }

  // Unsafe javascript: image is downgraded cleanly, not rendered as figure
  assert.notEqual(blocks[1]?.type, "figure");

  const table = blocks.find((b) => b.type === "table");
  assert.ok(table && table.type === "table");
  if (table && table.type === "table") {
    assert.deepEqual(table.alignments, ["left", "center", "right"]);
    assert.equal(table.headers.length, 3);
    assert.equal(table.rows.length, 1);
  }
});

test("Google Docs HTML paste strips font families and sizes, avoids docs-internal-guid full bolding, and unwraps links", () => {
  const googleDocsHtml = `
    <b id="docs-internal-guid-abc123" style="font-weight:normal;">
      <h1 style="font-family:'Comic Sans MS';font-size:28pt;color:#ff0000;">National Power Reform</h1>
      <p style="font-family:'Times New Roman';font-size:18pt;">
        Regular sentence with
        <span style="font-family:'Georgia';font-size:22pt;font-weight:700;">bold claim</span>,
        <span style="font-style:italic;">italic context</span>,
        <span style="text-decoration:underline;">underlined term</span>, and
        <span style="text-decoration:line-through;">old estimate</span>.
      </p>
      <ul>
        <li aria-level="1">Primary bullet with <a href="https://www.google.com/url?q=https%3A%2F%2Fnerc.gov.ng%2Fbrief&sa=D">official filing</a></li>
        <li aria-level="2">Nested note</li>
      </ul>
      <p><a href="javascript:alert(1)">Dangerous link text</a></p>
    </b>
  `;

  assert.equal(looksLikeRichHtml(googleDocsHtml), true);
  const res = convertHtmlToQuillMarkdown(googleDocsHtml);

  assert.equal(res.stats.strippedFontStyles, true);
  assert.equal(res.suggestedTitle, "National Power Reform");
  assert.doesNotMatch(res.markdown, /Comic Sans|Times New Roman|Georgia|28pt|22pt|18pt|style=|color/i);
  assert.match(res.markdown, /## National Power Reform/);
  assert.match(res.markdown, /Regular sentence with \*\*bold claim\*\*/);
  assert.match(res.markdown, /\*italic context\*/);
  assert.match(res.markdown, /\+\+underlined term\+\+/);
  assert.match(res.markdown, /~~old estimate~~/);
  assert.match(res.markdown, /- Primary bullet with \[official filing\]\(https:\/\/nerc\.gov\.ng\/brief\)/);
  assert.match(res.markdown, /  - Nested note/);
  assert.doesNotMatch(res.markdown, /javascript:/i);
  assert.match(res.markdown, /Dangerous link text/);
  assert.equal(validateSafeMarkdown(res.markdown).valid, true);
});

test("Microsoft Word .docx import strips Word font styles & sizes via mammoth while keeping structure", async () => {
  const docx = buildMinimalDocxFile({
    "[Content_Types].xml":
      '<?xml version="1.0" encoding="UTF-8"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      "</Types>",
    "_rels/.rels":
      '<?xml version="1.0" encoding="UTF-8"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      "</Relationships>",
    "word/_rels/document.xml.rels":
      '<?xml version="1.0" encoding="UTF-8"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"/>',
    "word/document.xml":
      '<?xml version="1.0" encoding="UTF-8"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      "<w:body>" +
      '<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:rPr><w:rFonts w:ascii="Papyrus"/><w:sz w:val="56"/></w:rPr><w:t>Regional Solar Mini-Grids</w:t></w:r></w:p>' +
      '<w:p><w:r><w:rPr><w:rFonts w:ascii="Arial"/><w:sz w:val="40"/><w:b/></w:rPr><w:t>Key finding:</w:t></w:r><w:r><w:t xml:space="preserve"> adoption rose quickly in </w:t></w:r><w:r><w:rPr><w:i/></w:rPr><w:t>2026</w:t></w:r><w:r><w:t>.</w:t></w:r></w:p>' +
      '<w:tbl><w:tr><w:tc><w:p><w:r><w:t>State</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>Capacity</w:t></w:r></w:p></w:tc></w:tr>' +
      '<w:tr><w:tc><w:p><w:r><w:t>Kano</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>12 MW</w:t></w:r></w:p></w:tc></w:tr></w:tbl>' +
      "</w:body>" +
      "</w:document>",
  });

  const imported = await importExternalDocumentFile({
    file: docx,
  });

  assert.equal(imported.suggestedTitle, "Regional Solar Mini-Grids");
  assert.doesNotMatch(imported.markdown, /Papyrus|Arial|56|40|style=/i);
  assert.match(imported.markdown, /## Regional Solar Mini-Grids/);
  assert.match(imported.markdown, /\*\*Key finding:\*\* adoption rose quickly in \*2026\*\./);
  assert.match(imported.markdown, /\| State \| Capacity \|/);
  assert.match(imported.markdown, /\| Kano \| 12 MW \|/);
  assert.equal(validateSafeMarkdown(imported.markdown).valid, true);

  // Invalid non-ZIP spoofed .docx must be rejected cleanly
  const badDocx = new File([Buffer.from("not a zip archive")], "fake.docx", {
    type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  });
  await assert.rejects(
    () =>
      importExternalDocumentFile({
        file: badDocx,
      }),
    /valid Word document/i
  );
});

test("Story editorial formatting helpers transform text selections cleanly and safely", () => {
  const wrapped = toggleInlineWrap("Hello world", 6, 11, "**", "bold");
  assert.equal(wrapped.nextValue, "Hello **world**");
  const unwrapped = toggleInlineWrap(
    wrapped.nextValue,
    wrapped.selectionStart,
    wrapped.selectionEnd,
    "**",
    "bold"
  );
  assert.equal(unwrapped.nextValue, "Hello world");

  const heading = applyHeadingLevel("Section Title", 0, 13, 2);
  assert.equal(heading.nextValue, "## Section Title");

  const bullets = toggleBlockLinePrefix("First\nSecond", 0, 12, "ol");
  assert.equal(bullets.nextValue, "1. First\n2. Second");

  const cleared = clearSelectionFormatting("## **Bold** ++Title++", 0, 21);
  assert.equal(cleared.nextValue, "Bold Title");

  const unsafeLink = insertMarkdownLink("Click here", 0, 5, "Click", "javascript:alert(1)");
  assert.ok("error" in unsafeLink);

  const safeLink = insertMarkdownLink("Read report", 0, 11, "Read report", "https://quill.ng/brief");
  assert.ok("nextValue" in safeLink && safeLink.nextValue === "[Read report](https://quill.ng/brief)");

  const blockInsert = insertBlockSnippet("Intro line.", 11, 11, "---");
  assert.equal(blockInsert.nextValue, "Intro line.\n\n---");
});

test("StoryEditor and writer import API wire editorial tools, Word/Docs import, and auth guards", () => {
  const storyEditorSrc = fs.readFileSync(
    path.join(process.cwd(), "src", "components", "writer", "StoryEditor.tsx"),
    "utf8"
  );
  assert.match(storyEditorSrc, /Import Word \/ Docs/);
  assert.match(storyEditorSrc, /handleEditorPaste/);
  assert.match(storyEditorSrc, /Split/);

  const routeSrc = fs.readFileSync(
    path.join(
      process.cwd(),
      "src",
      "app",
      "api",
      "v1",
      "writer",
      "import-doc",
      "route.ts"
    ),
    "utf8"
  );
  assert.match(routeSrc, /requirePermissionSession/);
  assert.match(routeSrc, /content:edit_own_draft/);
  assert.match(routeSrc, /checkRateLimit/);
});
