import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { getQuoteTemplate, QUOTE_TEMPLATES } from "../src/lib/quote-templates.ts";

test("quote templates include Paper, Ink, and Press minimalist presets with Quill brand logo tokens", () => {
  assert.deepEqual(
    QUOTE_TEMPLATES.map((t) => t.id),
    ["paper", "ink", "press"]
  );
  assert.equal(getQuoteTemplate("ink").background, "#111827");
  assert.equal(getQuoteTemplate("press").layout, "minimal-press");
  assert.equal(getQuoteTemplate("paper").accent, "#2563EB");
  assert.equal(getQuoteTemplate("paper").logoStemStroke, "#2563EB");
  assert.equal(getQuoteTemplate("ink").logoRingStroke, "#FAFAF9");

  const src = fs.readFileSync(
    path.join(process.cwd(), "src", "lib", "quote-templates.ts"),
    "utf8"
  );
  assert.match(src, /function drawQuillLogoMark\(/);
  assert.doesNotMatch(src, /fillText\(\s*"Q"/);
  assert.doesNotMatch(src, /fillText\(\s*"Quill"/);
  assert.match(src, /fillText\(\s*"uill"/);
  assert.match(src, /300 22px/);
  assert.match(src, /lineCap = "square"/);

  const logoSrc = fs.readFileSync(
    path.join(process.cwd(), "src", "components", "QuillLogo.tsx"),
    "utf8"
  );
  assert.doesNotMatch(logoSrc, /<rect/);
  assert.match(logoSrc, /strokeLinecap="square"/);
  assert.doesNotMatch(logoSrc, /strokeLinecap="round"/);
  assert.match(logoSrc, /font-light/);
  assert.match(logoSrc, /uill/);
});
