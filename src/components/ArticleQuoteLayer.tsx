"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { Check, Copy, Download, Quote, Share2, X } from "lucide-react";
import {
  exportQuotePngBlob,
  QUOTE_TEMPLATES,
  renderQuoteToCanvas,
  type QuotePayload,
  type QuoteTemplateId,
} from "@/lib/quote-templates";
import { QuillLogo } from "./QuillLogo";

interface ArticleQuoteLayerProps {
  articleTitle: string;
  articleSlug: string;
  authorName: string;
  authorRole?: string | null;
  timestampLabel: string;
  defaultQuote?: string;
  className?: string;
  children: React.ReactNode;
}

interface SelectionAnchor {
  text: string;
  top: number;
  left: number;
}

interface QuoteContextValue {
  openQuote: (text?: string) => void;
}

const QuoteContext = React.createContext<QuoteContextValue | null>(null);

function emptySubscribe() {
  return () => {};
}

function toSafeSlug(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function detectFileShareSupport(): boolean {
  if (
    typeof navigator === "undefined" ||
    typeof navigator.share !== "function" ||
    typeof navigator.canShare !== "function"
  ) {
    return false;
  }
  try {
    const probe = new File([""], "quote.png", { type: "image/png" });
    return navigator.canShare({ files: [probe] });
  } catch {
    return false;
  }
}

export function QuoteTriggerButton({
  fallbackText,
  className = "",
}: {
  fallbackText?: string;
  className?: string;
}) {
  const ctx = React.useContext(QuoteContext);
  if (!ctx) return null;

  return (
    <button
      type="button"
      data-quote-ignore="true"
      onClick={() => ctx.openQuote(fallbackText)}
      className={`inline-flex items-center gap-1.5 rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-1.5 text-[12px] font-medium text-[#111827] hover:border-[#2563EB] hover:text-[#2563EB] transition-colors cursor-pointer ${className}`}
    >
      <Quote className="h-3.5 w-3.5 text-[#2563EB]" aria-hidden="true" />
      <span>Quote</span>
    </button>
  );
}

export function ArticleQuoteLayer({
  articleTitle,
  articleSlug,
  authorName,
  authorRole,
  timestampLabel,
  defaultQuote = "",
  className,
  children,
}: ArticleQuoteLayerProps) {
  const isClient = React.useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const areaRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);

  const [anchor, setAnchor] = React.useState<SelectionAnchor | null>(null);
  const [modalQuote, setModalQuote] = React.useState<string | null>(null);
  const [templateId, setTemplateId] = React.useState<QuoteTemplateId>("paper");
  const [downloading, setDownloading] = React.useState(false);
  const [sharing, setSharing] = React.useState(false);
  const [canShareFiles, setCanShareFiles] = React.useState(false);
  const [copiedText, setCopiedText] = React.useState(false);

  const payload = React.useMemo<QuotePayload | null>(() => {
    if (modalQuote === null) return null;
    const cleaned = modalQuote.trim() || defaultQuote.trim() || articleTitle;
    return {
      text: cleaned,
      articleTitle,
      authorName,
      authorRole,
      timestampLabel,
    };
  }, [
    modalQuote,
    defaultQuote,
    articleTitle,
    authorName,
    authorRole,
    timestampLabel,
  ]);

  const inspectSelection = React.useCallback(() => {
    const container = areaRef.current;
    if (!container) return;

    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
      setAnchor(null);
      return;
    }

    const range = selection.getRangeAt(0);
    const startEl =
      range.startContainer instanceof Element
        ? range.startContainer
        : range.startContainer.parentElement;
    if (startEl?.closest("[data-quote-ignore='true']")) {
      setAnchor(null);
      return;
    }

    const insideContainer =
      container.contains(range.commonAncestorContainer) ||
      container.contains(range.startContainer) ||
      container.contains(range.endContainer);

    if (!insideContainer) {
      setAnchor(null);
      return;
    }

    const rawText = selection.toString().replace(/[ \t]+\n/g, "\n").trim();
    if (rawText.length < 3 || rawText.length > 900) {
      setAnchor(null);
      return;
    }

    const rect = range.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) {
      setAnchor(null);
      return;
    }

    const centerX = rect.left + rect.width / 2;
    const clampedLeft = Math.min(
      Math.max(centerX, 64),
      window.innerWidth - 64
    );
    const placeBelow = rect.top < 76;
    const top = placeBelow
      ? Math.min(rect.bottom + 12, window.innerHeight - 52)
      : Math.max(rect.top - 44, 12);

    setAnchor({
      text: rawText,
      top,
      left: clampedLeft,
    });
  }, []);

  React.useEffect(() => {
    const handleScroll = () => setAnchor(null);
    const handleSelectionChange = () => {
      window.requestAnimationFrame(inspectSelection);
    };

    document.addEventListener("selectionchange", handleSelectionChange);
    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("resize", handleScroll);

    return () => {
      document.removeEventListener("selectionchange", handleSelectionChange);
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("resize", handleScroll);
    };
  }, [inspectSelection]);

  React.useEffect(() => {
    if (modalQuote === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setModalQuote(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [modalQuote]);

  React.useEffect(() => {
    if (!payload || !canvasRef.current) return;
    void renderQuoteToCanvas(canvasRef.current, payload, templateId);
  }, [payload, templateId]);

  const openQuote = React.useCallback(
    (explicitText?: string) => {
      const selected = window
        .getSelection()
        ?.toString()
        .replace(/[ \t]+\n/g, "\n")
        .trim();
      const chosen =
        (selected && selected.length >= 3 && selected.length <= 900
          ? selected
          : undefined) ||
        explicitText?.trim() ||
        anchor?.text ||
        defaultQuote.trim() ||
        articleTitle;

      setCanShareFiles(detectFileShareSupport());
      setModalQuote(chosen);
      setAnchor(null);
      window.getSelection()?.removeAllRanges();
    },
    [anchor, defaultQuote, articleTitle]
  );

  const contextValue = React.useMemo<QuoteContextValue>(
    () => ({ openQuote }),
    [openQuote]
  );

  async function handleDownload() {
    if (!payload || downloading) return;
    setDownloading(true);
    try {
      const blob = await exportQuotePngBlob(payload, templateId);
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const safeSlug = toSafeSlug(articleSlug).slice(0, 40) || "article";
      link.href = url;
      link.download = `quill-quote-${safeSlug}-${templateId}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  }

  async function handleShareImage() {
    if (!payload || sharing) return;
    setSharing(true);
    try {
      const blob = await exportQuotePngBlob(payload, templateId);
      const safeSlug = toSafeSlug(articleSlug).slice(0, 40) || "article";
      const file = new File(
        [blob],
        `quill-quote-${safeSlug}-${templateId}.png`,
        { type: "image/png" }
      );
      await navigator.share({
        files: [file],
        title: articleTitle,
        text: `“${payload.text}” — ${payload.authorName} (${payload.timestampLabel})`,
        url: window.location.href,
      });
    } catch {
      // Ignore cancelled or blocked Web Share sheet
    } finally {
      setSharing(false);
    }
  }

  async function handleCopyText() {
    if (!payload) return;
    const attribution = `${payload.authorName} · ${payload.timestampLabel}`;
    try {
      await navigator.clipboard.writeText(`“${payload.text}”\n— ${attribution}`);
      setCopiedText(true);
      window.setTimeout(() => setCopiedText(false), 1800);
    } catch {
      // Clipboard API may be blocked in restricted browser contexts
    }
  }

  return (
    <QuoteContext.Provider value={contextValue}>
      <div
        ref={areaRef}
        className={className}
        onMouseUp={inspectSelection}
        onKeyUp={inspectSelection}
        onTouchEnd={() => window.setTimeout(inspectSelection, 60)}
      >
        {children}
      </div>

      {isClient &&
        createPortal(
          <>
            {anchor && modalQuote === null ? (
              <div
                style={{
                  position: "fixed",
                  top: anchor.top,
                  left: anchor.left,
                  transform: "translateX(-50%)",
                  zIndex: 60,
                }}
              >
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => openQuote(anchor.text)}
                  aria-label="Create shareable quote image from highlighted text"
                  className="inline-flex items-center gap-1.5 rounded-[8px] bg-[#111827] px-3.5 py-1.5 text-[12px] font-medium text-[#FAFAF9] shadow-lg ring-1 ring-black/10 transition-colors hover:bg-[#2563EB] cursor-pointer"
                >
                  <Quote className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Quote</span>
                </button>
              </div>
            ) : null}

            {modalQuote !== null && payload ? (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-[#111827]/45 p-4 backdrop-blur-[2px]"
                onClick={() => setModalQuote(null)}
                role="dialog"
                aria-modal="true"
                aria-labelledby="quote-export-title"
              >
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-[12px] border border-[#E5E7EB] bg-[#FFFFFF] p-6 shadow-xl"
                >
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#E5E7EB] pb-4">
                    <div className="flex items-center gap-3">
                      <QuillLogo showWordmark={false} />
                      <div>
                        <h2
                          id="quote-export-title"
                          className="font-serif text-[20px] font-medium leading-tight text-[#111827]"
                        >
                          Share quote
                        </h2>
                        <p className="text-[12px] text-[#6B7280]">
                          Export a Quill editorial card
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <div
                        role="tablist"
                        aria-label="Quote template"
                        className="inline-flex rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] p-0.5"
                      >
                        {QUOTE_TEMPLATES.map((tpl) => {
                          const active = tpl.id === templateId;
                          return (
                            <button
                              key={tpl.id}
                              type="button"
                              role="tab"
                              aria-selected={active}
                              onClick={() => setTemplateId(tpl.id)}
                              className={`rounded-[6px] px-2.5 py-1 text-[12px] font-medium transition-colors cursor-pointer ${
                                active
                                  ? "bg-[#111827] text-[#FFFFFF]"
                                  : "text-[#6B7280] hover:text-[#111827]"
                              }`}
                            >
                              {tpl.name}
                            </button>
                          );
                        })}
                      </div>

                      <button
                        type="button"
                        onClick={() => setModalQuote(null)}
                        aria-label="Close quote modal"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] text-[#6B7280] hover:bg-[#FAFAF9] hover:text-[#111827] cursor-pointer"
                      >
                        <X className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <div className="mt-4 overflow-hidden rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9]">
                    <canvas
                      ref={canvasRef}
                      aria-label="Preview of generated Quill quote image"
                      className="block h-auto w-full"
                    />
                  </div>

                  <div className="mt-3">
                    <label htmlFor="quill-quote-excerpt" className="sr-only">
                      Quoted text
                    </label>
                    <textarea
                      id="quill-quote-excerpt"
                      rows={2}
                      maxLength={900}
                      value={modalQuote}
                      onChange={(e) => setModalQuote(e.target.value)}
                      placeholder="Highlight lines in the article or edit your quote here..."
                      className="w-full resize-none rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] px-3 py-2 text-[12px] leading-relaxed text-[#111827] placeholder:text-[#6B7280] focus:border-[#2563EB] focus:bg-[#FFFFFF] focus:outline-none"
                    />
                  </div>

                  <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={handleCopyText}
                      className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] px-3 text-[12px] font-medium text-[#111827] hover:border-[#111827] transition-colors cursor-pointer"
                    >
                      {copiedText ? (
                        <>
                          <Check
                            className="h-3.5 w-3.5 text-[#16A34A]"
                            aria-hidden="true"
                          />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Copy text</span>
                        </>
                      )}
                    </button>

                    <div className="flex items-center gap-2">
                      {canShareFiles ? (
                        <button
                          type="button"
                          disabled={sharing}
                          onClick={handleShareImage}
                          className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] px-3 text-[12px] font-medium text-[#111827] hover:border-[#111827] disabled:opacity-60 transition-colors cursor-pointer"
                        >
                          <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{sharing ? "Sharing..." : "Share"}</span>
                        </button>
                      ) : null}

                      <button
                        type="button"
                        disabled={downloading}
                        onClick={handleDownload}
                        className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[#111827] bg-[#111827] px-3.5 text-[12px] font-medium text-[#FFFFFF] hover:border-[#2563EB] hover:bg-[#2563EB] disabled:opacity-60 transition-colors cursor-pointer"
                      >
                        <Download className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {downloading ? "Exporting..." : "Download PNG"}
                        </span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ) : null}
          </>,
          document.body
        )}
    </QuoteContext.Provider>
  );
}
