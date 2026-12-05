"use client";

import {
  ClipboardEvent,
  KeyboardEvent,
  useRef,
  useState,
} from "react";
import {
  Bold,
  Check,
  Code,
  Columns2,
  Eye,
  FileCode2,
  FileUp,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Minus,
  PenLine,
  Quote,
  Redo2,
  RemoveFormatting,
  Strikethrough,
  Table2,
  Underline,
  Undo2,
  X,
} from "lucide-react";
import {
  convertHtmlToQuillMarkdown,
  looksLikeRichHtml,
  normalizePlainOrMarkdownImport,
  type ImportedDocResult,
} from "@/lib/editor/doc-import";
import {
  applyHeadingLevel,
  clearSelectionFormatting,
  insertBlockSnippet,
  insertMarkdownLink,
  toggleBlockLinePrefix,
  toggleInlineWrap,
  type EditorSelectionResult,
} from "@/lib/editor/formatting";
import { isSafeMarkdownUrl } from "@/lib/markdown";
import {
  MAX_DRAFT_BODY_LENGTH,
  toSafeWriterErrorMessage,
  writerClient,
} from "@/lib/writer";
import { MarkdownArticle } from "../MarkdownArticle";

interface StoryEditorProps {
  value: string;
  onChange: (nextMarkdown: string) => void;
  currentTitle?: string;
  onApplySuggestedTitle?: (suggestedTitle: string) => void;
  disabled?: boolean;
  error?: string;
  wordCount: number;
  estimatedMinutes: number;
}

type StoryViewMode = "write" | "split" | "preview";

interface PasteUndoBanner {
  previousValue: string;
  plainInsertion: string;
  selectionStart: number;
  selectionEnd: number;
  warnings: string[];
  suggestedTitle: string | null;
}

const SAMPLE_MARKDOWN_TABLE = [
  "| Column 1 | Column 2 | Column 3 |",
  "| --- | --- | --- |",
  "| Detail | Metric | Source |",
  "| Value | Value | Citation |",
].join("\n");

export function StoryEditor({
  value,
  onChange,
  currentTitle = "",
  onApplySuggestedTitle,
  disabled = false,
  error,
  wordCount,
  estimatedMinutes,
}: StoryEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const inlineImageInputRef = useRef<HTMLInputElement>(null);
  const docFileInputRef = useRef<HTMLInputElement>(null);

  const [viewMode, setViewMode] = useState<StoryViewMode>("write");
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);

  // Inline composers / drawers
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkLabel, setLinkLabel] = useState("");
  const [linkUrl, setLinkUrl] = useState("https://");
  const [linkError, setLinkError] = useState<string | null>(null);
  const savedSelectionRef = useRef<{ start: number; end: number }>({
    start: 0,
    end: 0,
  });

  const [imageOpen, setImageOpen] = useState(false);
  const [imageAlt, setImageAlt] = useState("");
  const [imageUrlInput, setImageUrlInput] = useState("");
  const [imageError, setImageError] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);

  const [importOpen, setImportOpen] = useState(false);
  const [importMode, setImportMode] = useState<"replace" | "insert">("insert");
  const [importingDoc, setImportingDoc] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [pasteDraftResult, setPasteDraftResult] =
    useState<ImportedDocResult | null>(null);
  const [pasteNotice, setPasteNotice] = useState<PasteUndoBanner | null>(null);
  const [docStatusNotice, setDocStatusNotice] = useState<ImportedDocResult | null>(
    null
  );

  function pushUndoSnapshot(prevVal: string) {
    setUndoStack((prev) => [...prev.slice(-39), prevVal]);
    setRedoStack([]);
  }

  function applyEditorResult(result: EditorSelectionResult) {
    if (disabled) return;
    pushUndoSnapshot(value);
    onChange(result.nextValue);
    setPasteNotice(null);

    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(result.selectionStart, result.selectionEnd);
    });
  }

  function getSelectionRange(): { start: number; end: number } {
    const el = textareaRef.current;
    if (!el) {
      return { start: value.length, end: value.length };
    }
    return {
      start: el.selectionStart ?? value.length,
      end: el.selectionEnd ?? value.length,
    };
  }

  function handleUndo() {
    if (disabled || undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((r) => [...r.slice(-39), value]);
    onChange(prev);
  }

  function handleRedo() {
    if (disabled || redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1];
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((s) => [...s.slice(-39), value]);
    onChange(next);
  }

  function openLinkComposer() {
    if (disabled) return;
    const { start, end } = getSelectionRange();
    savedSelectionRef.current = { start, end };
    setLinkLabel(value.slice(start, end));
    setLinkUrl("https://");
    setLinkError(null);
    setImageOpen(false);
    setImportOpen(false);
    setLinkOpen((prev) => !prev);
  }

  function openImageComposer() {
    if (disabled) return;
    const { start, end } = getSelectionRange();
    savedSelectionRef.current = { start, end };
    setImageAlt(value.slice(start, end));
    setImageUrlInput("");
    setImageError(null);
    setLinkOpen(false);
    setImportOpen(false);
    setImageOpen((prev) => !prev);
  }

  function openImportPanel() {
    if (disabled) return;
    const { start, end } = getSelectionRange();
    savedSelectionRef.current = { start, end };
    setImportError(null);
    setPasteDraftResult(null);
    setLinkOpen(false);
    setImageOpen(false);
    if (!value.trim()) {
      setImportMode("replace");
    }
    setImportOpen((prev) => !prev);
  }

  function handleApplyLink() {
    const { start, end } = savedSelectionRef.current;
    const result = insertMarkdownLink(value, start, end, linkLabel, linkUrl);
    if ("error" in result) {
      setLinkError(result.error);
      return;
    }
    setLinkOpen(false);
    applyEditorResult(result);
  }

  async function handleInlineImageUpload(file: File | undefined) {
    if (!file || disabled || uploadingImage) return;
    setImageError(null);
    setUploadingImage(true);
    try {
      const uploaded = await writerClient.uploadMedia(
        file,
        imageAlt.trim() || currentTitle.trim() || "Article figure"
      );
      const cleanAlt = (imageAlt.trim() || uploaded.altText || "Article image")
        .replace(/[\[\]]/g, "")
        .trim();
      const { start, end } = savedSelectionRef.current;
      const result = insertBlockSnippet(
        value,
        start,
        end,
        `![${cleanAlt}](${uploaded.url})`
      );
      setImageOpen(false);
      setImageAlt("");
      setImageUrlInput("");
      applyEditorResult(result);
    } catch (err) {
      setImageError(toSafeWriterErrorMessage(err, "save"));
    } finally {
      setUploadingImage(false);
      if (inlineImageInputRef.current) {
        inlineImageInputRef.current.value = "";
      }
    }
  }

  function handleInsertExternalImageUrl() {
    const trimmedUrl = imageUrlInput.trim();
    if (!isSafeMarkdownUrl(trimmedUrl)) {
      setImageError(
        "Image URL must use https://, http://, or a valid relative path."
      );
      return;
    }
    const cleanAlt = (imageAlt.trim() || "Article image")
      .replace(/[\[\]]/g, "")
      .trim();
    const { start, end } = savedSelectionRef.current;
    const result = insertBlockSnippet(
      value,
      start,
      end,
      `![${cleanAlt}](${trimmedUrl})`
    );
    setImageOpen(false);
    setImageAlt("");
    setImageUrlInput("");
    applyEditorResult(result);
  }

  function commitImportedDocument(
    imported: ImportedDocResult,
    mode: "replace" | "insert"
  ) {
    const { start, end } = savedSelectionRef.current;
    pushUndoSnapshot(value);

    if (mode === "replace" || !value.trim()) {
      onChange(imported.markdown);
      requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(0, 0);
        }
      });
    } else {
      const inserted = insertBlockSnippet(value, start, end, imported.markdown);
      onChange(inserted.nextValue);
      requestAnimationFrame(() => {
        const el = textareaRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(inserted.selectionStart, inserted.selectionEnd);
        }
      });
    }

    setDocStatusNotice(imported);
    setImportOpen(false);
    setPasteDraftResult(null);
  }

  async function handleDocumentFileImport(file: File | undefined) {
    if (!file || disabled || importingDoc) return;
    setImportError(null);
    setImportingDoc(true);
    try {
      const imported = await writerClient.importDocument(file);
      commitImportedDocument(imported, importMode);
    } catch (err) {
      setImportError(toSafeWriterErrorMessage(err, "save"));
    } finally {
      setImportingDoc(false);
      if (docFileInputRef.current) {
        docFileInputRef.current.value = "";
      }
    }
  }

  function handleEditorPaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    if (disabled) return;
    const html = event.clipboardData?.getData("text/html") ?? "";
    const plain = event.clipboardData?.getData("text/plain") ?? "";

    if (!html || !looksLikeRichHtml(html)) {
      return;
    }

    const converted = convertHtmlToQuillMarkdown(html);
    if (!converted.markdown) {
      return;
    }

    // Intercept rich Google Docs / Microsoft Word HTML paste so fonts/sizes strip cleanly
    event.preventDefault();
    const { start, end } = getSelectionRange();
    const previousValue = value;
    pushUndoSnapshot(previousValue);

    const nextValue =
      previousValue.slice(0, start) +
      converted.markdown +
      previousValue.slice(end);
    onChange(nextValue);

    setPasteNotice({
      previousValue,
      plainInsertion: plain || converted.markdown,
      selectionStart: start,
      selectionEnd: end,
      warnings: converted.warnings,
      suggestedTitle: converted.suggestedTitle,
    });
    setDocStatusNotice(null);

    const nextCursor = start + converted.markdown.length;
    requestAnimationFrame(() => {
      const el = textareaRef.current;
      if (el) {
        el.focus();
        el.setSelectionRange(nextCursor, nextCursor);
      }
    });
  }

  function handleDedicatedPasteBox(event: ClipboardEvent<HTMLTextAreaElement>) {
    event.preventDefault();
    const html = event.clipboardData?.getData("text/html") ?? "";
    const plain = event.clipboardData?.getData("text/plain") ?? "";
    if (!html && !plain) return;

    const converted =
      html && looksLikeRichHtml(html)
        ? convertHtmlToQuillMarkdown(html)
        : normalizePlainOrMarkdownImport(plain);

    setImportError(null);
    setPasteDraftResult(converted);
  }

  function handleEditorKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (disabled) return;
    const isMod = event.ctrlKey || event.metaKey;
    if (!isMod) return;

    const key = event.key.toLowerCase();
    const { start, end } = getSelectionRange();

    if (key === "b") {
      event.preventDefault();
      applyEditorResult(toggleInlineWrap(value, start, end, "**", "bold text"));
    } else if (key === "i") {
      event.preventDefault();
      applyEditorResult(toggleInlineWrap(value, start, end, "*", "italic text"));
    } else if (key === "u") {
      event.preventDefault();
      applyEditorResult(
        toggleInlineWrap(value, start, end, "++", "underlined text")
      );
    } else if (key === "k") {
      event.preventDefault();
      openLinkComposer();
    } else if (key === "z" && event.shiftKey && redoStack.length > 0) {
      event.preventDefault();
      handleRedo();
    } else if (key === "z" && !event.shiftKey && undoStack.length > 0) {
      event.preventDefault();
      handleUndo();
    }
  }

  const toolbarBtnClass =
    "inline-flex h-8 min-w-8 items-center justify-center rounded-[6px] border border-transparent px-2 text-[12px] font-medium text-[#374151] hover:border-[#E5E7EB] hover:bg-[#FAFAF9] hover:text-[#111827] disabled:opacity-40 transition-colors cursor-pointer";

  return (
    <section className="rounded-[12px] border border-[#E5E7EB] bg-[#FFFFFF] p-5 sm:p-7 space-y-4">
      {/* Header Row */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] pb-4">
        <div>
          <h2 className="font-serif text-[24px] font-medium text-[#111827]">
            Story
          </h2>
          <p className="mt-0.5 text-[12px] text-[#6B7280]">
            {wordCount} words — ~{estimatedMinutes} min read — Normalized automatically to Quill typography
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Story editor view mode"
          className="inline-flex rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "write"}
            onClick={() => setViewMode("write")}
            className={`inline-flex items-center gap-1.5 rounded-[6px] px-3 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
              viewMode === "write"
                ? "bg-[#111827] text-[#FFFFFF]"
                : "text-[#6B7280] hover:text-[#111827]"
            }`}
          >
            <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Write</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "split"}
            onClick={() => setViewMode("split")}
            className={`hidden md:inline-flex items-center gap-1.5 rounded-[6px] px-3 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
              viewMode === "split"
                ? "bg-[#111827] text-[#FFFFFF]"
                : "text-[#6B7280] hover:text-[#111827]"
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Split</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={viewMode === "preview"}
            onClick={() => setViewMode("preview")}
            className={`inline-flex items-center gap-1.5 rounded-[6px] px-3 py-1.5 text-[12px] font-medium transition-colors cursor-pointer ${
              viewMode === "preview"
                ? "bg-[#111827] text-[#FFFFFF]"
                : "text-[#6B7280] hover:text-[#111827]"
            }`}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Preview</span>
          </button>
        </div>
      </div>

      {/* Full Editorial Formatting Toolbar */}
      {viewMode !== "preview" && !disabled && (
        <div
          role="toolbar"
          aria-label="Editorial formatting tools"
          className="rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] p-2 space-y-2"
        >
          <div className="flex flex-wrap items-center gap-1">
            {/* History */}
            <button
              type="button"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
              title="Undo formatting or import (Ctrl+Z)"
              aria-label="Undo formatting or import"
              className={toolbarBtnClass}
            >
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
              title="Redo formatting (Ctrl+Shift+Z)"
              aria-label="Redo formatting"
              className={toolbarBtnClass}
            >
              <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <span
              aria-hidden="true"
              className="mx-1 h-5 w-[1px] bg-[#E5E7EB]"
            />

            {/* Block Headings */}
            <button
              type="button"
              onClick={() => {
                const { start, end } = getSelectionRange();
                applyEditorResult(applyHeadingLevel(value, start, end, 0));
              }}
              title="Normal paragraph"
              className={toolbarBtnClass}
            >
              Body
            </button>
            <button
              type="button"
              onClick={() => {
                const { start, end } = getSelectionRange();
                applyEditorResult(applyHeadingLevel(value, start, end, 2));
              }}
              title="Section heading (H2)"
              className={toolbarBtnClass}
            >
              H2
            </button>
            <button
              type="button"
              onClick={() => {
                const { start, end } = getSelectionRange();
                applyEditorResult(applyHeadingLevel(value, start, end, 3));
              }}
              title="Subheading (H3)"
              className={toolbarBtnClass}
            >
              H3
            </button>
            <button
              type="button"
              onClick={() => {
                const { start, end } = getSelectionRange();
                applyEditorResult(applyHeadingLevel(value, start, end, 4));
              }}
              title="Minor heading (H4)"
              className={toolbarBtnClass}
            >
              H4
            </button>

            <span
              aria-hidden="true"
              className="mx-1 h-5 w-[1px] bg-[#E5E7EB]"
            />

            {/* Inline Formatting */}
            <button
              type="button"
              onClick={() => {
                const { start, end } = getSelectionRange();
                applyEditorResult(
                  toggleInlineWrap(value, start, end, "**", "bold text")
                );
              }}
              title="Bold (Ctrl+B)"
              aria-label="Bold"
              className={toolbarBtnClass}
            >
              <Bold className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                const { start, end } = getSelectionRange();
                applyEditorResult(
                  toggleInlineWrap(value, start, end, "*", "italic text")
                );
              }}
              title="Italic (Ctrl+I)"
              aria-label="Italic"
              className={toolbarBtnClass}
            >
              <Italic className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                const { start, end } = getSelectionRange();
                applyEditorResult(
                  toggleInlineWrap(value, start, end, "++", "underlined text")
                );
              }}
              title="Underline (Ctrl+U)"
              aria-label="Underline"
              className={toolbarBtnClass}
            >
              <Underline className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                const { start, end } = getSelectionRange();
                applyEditorResult(
                  toggleInlineWrap(value, start, end, "~~", "strikethrough")
                );
              }}
              title="Strikethrough"
              aria-label="Strikethrough"
              className={toolbarBtnClass}
            >
              <Strikethrough className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                const { start, end } = getSelectionRange();
                applyEditorResult(
                  toggleInlineWrap(value, start, end, "`", "code")
                );
              }}
              title="Inline code"
              aria-label="Inline code"
              className={toolbarBtnClass}
            >
              <Code className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <span
              aria-hidden="true"
              className="mx-1 h-5 w-[1px] bg-[#E5E7EB]"
            />

            {/* Lists, Quotes, Structural Blocks */}
            <button
              type="button"
              onClick={() => {
                const { start, end } = getSelectionRange();
                applyEditorResult(
                  toggleBlockLinePrefix(value, start, end, "ul")
                );
              }}
              title="Bulleted list"
              aria-label="Bulleted list"
              className={toolbarBtnClass}
            >
              <List className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                const { start, end } = getSelectionRange();
                applyEditorResult(
                  toggleBlockLinePrefix(value, start, end, "ol")
                );
              }}
              title="Numbered list"
              aria-label="Numbered list"
              className={toolbarBtnClass}
            >
              <ListOrdered className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                const { start, end } = getSelectionRange();
                applyEditorResult(
                  toggleBlockLinePrefix(value, start, end, "quote")
                );
              }}
              title="Blockquote"
              aria-label="Blockquote"
              className={toolbarBtnClass}
            >
              <Quote className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                const { start, end } = getSelectionRange();
                applyEditorResult(
                  insertBlockSnippet(value, start, end, SAMPLE_MARKDOWN_TABLE)
                );
              }}
              title="Insert data table"
              aria-label="Insert table"
              className={toolbarBtnClass}
            >
              <Table2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                const { start, end } = getSelectionRange();
                applyEditorResult(
                  insertBlockSnippet(
                    value,
                    start,
                    end,
                    "```\ncode or excerpt\n```"
                  )
                );
              }}
              title="Insert code block"
              aria-label="Insert code block"
              className={toolbarBtnClass}
            >
              <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                const { start, end } = getSelectionRange();
                applyEditorResult(insertBlockSnippet(value, start, end, "---"));
              }}
              title="Insert horizontal divider"
              aria-label="Insert horizontal divider"
              className={toolbarBtnClass}
            >
              <Minus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <span
              aria-hidden="true"
              className="mx-1 h-5 w-[1px] bg-[#E5E7EB]"
            />

            {/* Links & Images */}
            <button
              type="button"
              onClick={openLinkComposer}
              aria-expanded={linkOpen}
              title="Insert or edit link (Ctrl+K)"
              aria-label="Insert link"
              className={`${toolbarBtnClass} ${
                linkOpen ? "border-[#111827] bg-[#FAFAF9]" : ""
              }`}
            >
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={openImageComposer}
              aria-expanded={imageOpen}
              title="Insert image into story"
              aria-label="Insert image"
              className={`${toolbarBtnClass} ${
                imageOpen ? "border-[#111827] bg-[#FAFAF9]" : ""
              }`}
            >
              <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                const { start, end } = getSelectionRange();
                applyEditorResult(clearSelectionFormatting(value, start, end));
              }}
              title="Clear formatting on selection"
              aria-label="Clear formatting"
              className={toolbarBtnClass}
            >
              <RemoveFormatting className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            {/* Word & Google Docs Import Trigger */}
            <div className="ml-auto">
              <button
                type="button"
                onClick={openImportPanel}
                aria-expanded={importOpen}
                className={`inline-flex h-8 items-center gap-1.5 rounded-[6px] border px-2.5 text-[12px] font-medium transition-colors cursor-pointer ${
                  importOpen
                    ? "border-[#2563EB] bg-[#EFF6FF] text-[#1E40AF]"
                    : "border-[#E5E7EB] bg-[#FAFAF9] text-[#111827] hover:border-[#111827]"
                }`}
              >
                <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Import Word / Docs</span>
              </button>
            </div>
          </div>

          {/* Inline Link Composer */}
          {linkOpen && (
            <div className="rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] p-3 flex flex-wrap items-end gap-2.5">
              <div className="flex-1 min-w-[160px]">
                <label
                  htmlFor="story-link-label"
                  className="block text-[11px] font-medium text-[#374151]"
                >
                  Link text
                </label>
                <input
                  id="story-link-label"
                  type="text"
                  placeholder="Read the official brief"
                  value={linkLabel}
                  onChange={(e) => setLinkLabel(e.target.value)}
                  className="mt-1 w-full rounded-[6px] border border-[#E5E7EB] bg-[#FFFFFF] px-2.5 py-1.5 text-[13px] text-[#111827] focus:border-[#2563EB] focus:outline-none"
                />
              </div>
              <div className="flex-1 min-w-[200px]">
                <label
                  htmlFor="story-link-url"
                  className="block text-[11px] font-medium text-[#374151]"
                >
                  Destination URL
                </label>
                <input
                  id="story-link-url"
                  type="url"
                  placeholder="https://..."
                  value={linkUrl}
                  onChange={(e) => {
                    setLinkUrl(e.target.value);
                    setLinkError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleApplyLink();
                    }
                  }}
                  className="mt-1 w-full rounded-[6px] border border-[#E5E7EB] bg-[#FFFFFF] px-2.5 py-1.5 text-[13px] text-[#111827] focus:border-[#2563EB] focus:outline-none"
                />
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleApplyLink}
                  className="inline-flex h-8 items-center gap-1 rounded-[6px] bg-[#111827] px-3 text-[12px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Insert link</span>
                </button>
                <button
                  type="button"
                  onClick={() => setLinkOpen(false)}
                  aria-label="Close link tool"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-[6px] border border-[#E5E7EB] bg-[#FFFFFF] text-[#6B7280] hover:text-[#111827] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              {linkError && (
                <p className="w-full text-[12px] text-[#991B1B]">{linkError}</p>
              )}
            </div>
          )}

          {/* Inline Image Uploader / Inserter */}
          {imageOpen && (
            <div className="rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] p-3 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[12px] font-medium text-[#111827]">
                  Insert editorial image into story
                </p>
                <button
                  type="button"
                  onClick={() => setImageOpen(false)}
                  aria-label="Close image tool"
                  className="inline-flex h-7 w-7 items-center justify-center rounded-[6px] border border-[#E5E7EB] bg-[#FFFFFF] text-[#6B7280] hover:text-[#111827] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label
                    htmlFor="story-image-alt"
                    className="block text-[11px] font-medium text-[#374151]"
                  >
                    Caption / alt description
                  </label>
                  <input
                    id="story-image-alt"
                    type="text"
                    maxLength={200}
                    placeholder="Describe or caption this visual..."
                    value={imageAlt}
                    onChange={(e) => setImageAlt(e.target.value)}
                    className="mt-1 w-full rounded-[6px] border border-[#E5E7EB] bg-[#FFFFFF] px-2.5 py-1.5 text-[13px] text-[#111827] focus:border-[#2563EB] focus:outline-none"
                  />
                </div>
                <div>
                  <span className="block text-[11px] font-medium text-[#374151]">
                    Upload image (JPEG, PNG, WebP, AVIF)
                  </span>
                  <input
                    ref={inlineImageInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    className="sr-only"
                    onChange={(e) =>
                      void handleInlineImageUpload(e.target.files?.[0])
                    }
                  />
                  <button
                    type="button"
                    disabled={uploadingImage}
                    onClick={() => inlineImageInputRef.current?.click()}
                    className="mt-1 inline-flex h-[34px] w-full items-center justify-center gap-1.5 rounded-[6px] border border-[#111827] bg-[#111827] px-3 text-[12px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] disabled:opacity-60 cursor-pointer"
                  >
                    <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {uploadingImage ? "Uploading image..." : "+ Upload from device"}
                    </span>
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 border-t border-[#E5E7EB] pt-2.5">
                <input
                  type="url"
                  aria-label="Or paste HTTPS image URL"
                  placeholder="Or paste safe https:// image URL..."
                  value={imageUrlInput}
                  onChange={(e) => {
                    setImageUrlInput(e.target.value);
                    setImageError(null);
                  }}
                  className="flex-1 min-w-[200px] rounded-[6px] border border-[#E5E7EB] bg-[#FFFFFF] px-2.5 py-1.5 text-[12px] text-[#111827] focus:border-[#2563EB] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleInsertExternalImageUrl}
                  className="inline-flex h-8 items-center rounded-[6px] border border-[#E5E7EB] bg-[#FFFFFF] px-3 text-[12px] font-medium text-[#111827] hover:border-[#111827] cursor-pointer"
                >
                  Insert URL
                </button>
              </div>
              {imageError && (
                <p className="text-[12px] text-[#991B1B]">{imageError}</p>
              )}
            </div>
          )}

          {/* Microsoft Word & Google Docs Import Panel */}
          {importOpen && (
            <div className="rounded-[8px] border border-[#BFDBFE] bg-[#FAFAF9] p-4 space-y-3.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="text-[13px] font-semibold text-[#111827]">
                    Import from Microsoft Word or Google Docs
                  </p>
                  <p className="mt-0.5 text-[12px] text-[#4B5563]">
                    Headings, bold, italic, underline, strikethrough, lists, quotes, tables, links, and images stay intact — foreign font families and sizes strip cleanly so the article renders in Quill typography.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setImportOpen(false)}
                  aria-label="Close Word and Google Docs importer"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] border border-[#E5E7EB] bg-[#FFFFFF] text-[#6B7280] hover:text-[#111827] cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 text-[12px]">
                <span className="font-medium text-[#374151]">Import action:</span>
                <button
                  type="button"
                  onClick={() => setImportMode("insert")}
                  className={`rounded-[6px] border px-2.5 py-1 cursor-pointer ${
                    importMode === "insert"
                      ? "border-[#111827] bg-[#111827] text-[#FFFFFF]"
                      : "border-[#E5E7EB] bg-[#FFFFFF] text-[#4B5563]"
                  }`}
                >
                  Insert at cursor
                </button>
                <button
                  type="button"
                  onClick={() => setImportMode("replace")}
                  className={`rounded-[6px] border px-2.5 py-1 cursor-pointer ${
                    importMode === "replace"
                      ? "border-[#111827] bg-[#111827] text-[#FFFFFF]"
                      : "border-[#E5E7EB] bg-[#FFFFFF] text-[#4B5563]"
                  }`}
                >
                  Replace full story
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Upload Word .docx / Google Docs .html / .md */}
                <div className="rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] p-3.5 space-y-2">
                  <p className="text-[12px] font-medium text-[#111827]">
                    Upload Word (.docx) or Docs export (.html, .md, .txt)
                  </p>
                  <p className="text-[11px] text-[#6B7280]">
                    In Google Docs: File &rarr; Download &rarr; Microsoft Word (.docx) or Web Page (.html). Up to 10 MB for .docx.
                  </p>
                  <input
                    ref={docFileInputRef}
                    type="file"
                    accept=".docx,.html,.htm,.md,.markdown,.txt,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/html,text/markdown,text/plain"
                    disabled={importingDoc}
                    className="sr-only"
                    onChange={(e) =>
                      void handleDocumentFileImport(e.target.files?.[0])
                    }
                  />
                  <button
                    type="button"
                    disabled={importingDoc}
                    onClick={() => docFileInputRef.current?.click()}
                    className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-[6px] border border-[#111827] bg-[#111827] px-3 text-[12px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] disabled:opacity-60 cursor-pointer"
                  >
                    <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {importingDoc
                        ? "Importing & stripping fonts..."
                        : "+ Choose .docx / .html / .md file"}
                    </span>
                  </button>
                </div>

                {/* Paste directly from Google Docs or Word */}
                <div className="rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] p-3.5 space-y-2">
                  <label
                    htmlFor="story-docs-paste-box"
                    className="block text-[12px] font-medium text-[#111827]"
                  >
                    Or paste directly from Google Docs / Word
                  </label>
                  <textarea
                    id="story-docs-paste-box"
                    rows={2}
                    readOnly
                    value=""
                    placeholder="Click here and press Ctrl+V (or Cmd+V) to clean pasted formatting..."
                    onPaste={handleDedicatedPasteBox}
                    className="w-full rounded-[6px] border border-dashed border-[#CBD5E1] bg-[#FAFAF9] px-3 py-2 text-[12px] text-[#111827] placeholder:text-[#6B7280] focus:border-[#2563EB] focus:bg-[#FFFFFF] focus:outline-none"
                  />
                  <p className="text-[11px] text-[#6B7280]">
                    Pasting directly into the Story editor below also converts automatically.
                  </p>
                </div>
              </div>

              {pasteDraftResult && (
                <div className="rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-[#111827]">
                      Cleaned preview ready ({pasteDraftResult.markdown.length.toLocaleString()} chars — site typography applied)
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        commitImportedDocument(pasteDraftResult, importMode)
                      }
                      className="inline-flex h-7 items-center gap-1 rounded-[6px] bg-[#2563EB] px-3 text-[12px] font-medium text-[#FFFFFF] hover:bg-[#111827] cursor-pointer"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>
                        {importMode === "replace"
                          ? "Apply to story"
                          : "Insert at cursor"}
                      </span>
                    </button>
                  </div>
                  <pre className="max-h-32 overflow-y-auto rounded-[6px] border border-[#E5E7EB] bg-[#FAFAF9] p-2.5 font-mono text-[12px] text-[#374151] whitespace-pre-wrap">
                    {pasteDraftResult.markdown.slice(0, 800)}
                    {pasteDraftResult.markdown.length > 800 ? "\n..." : ""}
                  </pre>
                  {pasteDraftResult.warnings.map((w, idx) => (
                    <p key={idx} className="text-[11px] text-[#92400E]">
                      {w}
                    </p>
                  ))}
                </div>
              )}

              {importError && (
                <p role="alert" className="text-[12px] text-[#991B1B]">
                  {importError}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {/* Rich Clipboard Paste / Doc Import Feedback Banner */}
      {pasteNotice && !disabled && (
        <div
          role="status"
          className="rounded-[8px] border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-2.5 text-[12px] text-[#1E40AF] space-y-1.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Formatted content pasted from Word / Docs — foreign font styles and sizes defaulted to Quill design.
            </span>
            <div className="flex items-center gap-2">
              {pasteNotice.suggestedTitle &&
                onApplySuggestedTitle &&
                !currentTitle.trim() && (
                  <button
                    type="button"
                    onClick={() =>
                      onApplySuggestedTitle(pasteNotice.suggestedTitle!)
                    }
                    className="rounded-[4px] border border-[#2563EB] bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-medium text-[#1E40AF] hover:bg-[#2563EB] hover:text-[#FFFFFF] cursor-pointer"
                  >
                    Use &ldquo;{pasteNotice.suggestedTitle.slice(0, 40)}&rdquo; as headline
                  </button>
                )}
              <button
                type="button"
                onClick={() => {
                  const base = pasteNotice.previousValue;
                  const nextVal =
                    base.slice(0, pasteNotice.selectionStart) +
                    pasteNotice.plainInsertion +
                    base.slice(pasteNotice.selectionEnd);
                  pushUndoSnapshot(value);
                  onChange(nextVal);
                  setPasteNotice(null);
                }}
                className="underline hover:text-[#111827] cursor-pointer"
              >
                Paste plain text instead
              </button>
              <button
                type="button"
                onClick={() => setPasteNotice(null)}
                aria-label="Dismiss paste notice"
                className="text-[#1E40AF] hover:text-[#111827] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
          {pasteNotice.warnings.map((w, idx) => (
            <p key={idx} className="text-[11px] text-[#92400E]">
              {w}
            </p>
          ))}
        </div>
      )}

      {docStatusNotice && (
        <div
          role="status"
          className="rounded-[8px] border border-[#BFDBFE] bg-[#EFF6FF] px-4 py-2.5 text-[12px] text-[#1E40AF] space-y-1.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span>
              Document imported cleanly ({docStatusNotice.stats.headingsConverted} headings,{" "}
              {docStatusNotice.stats.listsConverted} lists,{" "}
              {docStatusNotice.stats.tablesConverted} tables preserved; fonts defaulted to Quill).
            </span>
            <div className="flex items-center gap-2">
              {docStatusNotice.suggestedTitle &&
                onApplySuggestedTitle &&
                !currentTitle.trim() && (
                  <button
                    type="button"
                    onClick={() =>
                      onApplySuggestedTitle(docStatusNotice.suggestedTitle!)
                    }
                    className="rounded-[4px] border border-[#2563EB] bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-medium text-[#1E40AF] hover:bg-[#2563EB] hover:text-[#FFFFFF] cursor-pointer"
                  >
                    Apply H1 as headline
                  </button>
                )}
              <button
                type="button"
                onClick={() => setDocStatusNotice(null)}
                aria-label="Dismiss import summary"
                className="text-[#1E40AF] hover:text-[#111827] cursor-pointer"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
          {docStatusNotice.warnings.map((w, idx) => (
            <p key={idx} className="text-[11px] text-[#92400E]">
              {w}
            </p>
          ))}
        </div>
      )}

      {/* Write / Split / Preview Canvas */}
      {viewMode === "preview" ? (
        <div className="min-h-[380px] rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] p-6 sm:p-8">
          {value.trim().length > 0 ? (
            <MarkdownArticle markdown={value} />
          ) : (
            <p className="text-[14px] text-[#6B7280]">
              Write in the editor or import a Word / Google Docs file to preview it in Quill typography.
            </p>
          )}
        </div>
      ) : (
        <div
          className={
            viewMode === "split"
              ? "grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch"
              : ""
          }
        >
          <div className="flex flex-col">
            <textarea
              ref={textareaRef}
              id="draft-body"
              name="bodyMarkdown"
              rows={viewMode === "split" ? 20 : 17}
              required
              disabled={disabled}
              maxLength={MAX_DRAFT_BODY_LENGTH}
              placeholder="Write or paste directly from Word / Google Docs — formatting transfers cleanly while Quill sets the font style and size..."
              value={value}
              onChange={(event) => {
                setPasteNotice(null);
                onChange(event.target.value);
              }}
              onPaste={handleEditorPaste}
              onKeyDown={handleEditorKeyDown}
              aria-invalid={Boolean(error)}
              className="w-full flex-1 rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] px-4 py-3 font-mono text-[14px] leading-relaxed text-[#111827] focus:border-[#2563EB] focus:bg-[#FFFFFF] focus:outline-none disabled:opacity-75"
            />
            <div className="mt-1.5 flex items-center justify-between text-[12px] text-[#6B7280]">
              <span className={error ? "text-[#991B1B]" : ""}>
                {error ??
                  "Minimum 20 characters. Raw HTML tags are stripped or blocked for security."}
              </span>
              <span className="tabular-nums">
                {value.length.toLocaleString()}/
                {MAX_DRAFT_BODY_LENGTH.toLocaleString()}
              </span>
            </div>
          </div>

          {viewMode === "split" && (
            <div className="hidden lg:block min-h-[420px] max-h-[600px] overflow-y-auto rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] p-6">
              {value.trim().length > 0 ? (
                <MarkdownArticle markdown={value} />
              ) : (
                <p className="text-[13px] text-[#6B7280]">
                  Live typography preview appears here as you write.
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
