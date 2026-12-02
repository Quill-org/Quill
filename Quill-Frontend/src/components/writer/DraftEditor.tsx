"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Eye, History, PenLine, Save, Send } from "lucide-react";
import {
  deriveDraftSlug,
  MAX_DRAFT_BODY_LENGTH,
  toSafeWriterErrorMessage,
  validateWriterDraftCreateInput,
  validateWriterDraftUpdateInput,
  validateWriterSubmissionNoteInput,
  WRITER_CONTENT_TYPES,
  writerClient,
  type WriterDraftFieldErrors,
} from "@/lib/writer";
import { isApiError } from "@/lib/api";
import { getTaxonomy } from "@/services";
import type { Category, Tag } from "@/types/content";
import type { WriterContentType, WriterDraft } from "@/types/writer";
import { ErrorState, LoadingState } from "../AsyncFeedback";
import { useAuth } from "../AuthProvider";
import { MarkdownArticle } from "../MarkdownArticle";
import { WriterNav } from "./WriterNav";

interface DraftEditorProps {
  mode: "create" | "edit";
  draftId?: string;
}

const CONTENT_TYPE_OPTIONS: ReadonlyArray<{
  value: WriterContentType;
  label: string;
  hint: string;
}> = [
  {
    value: "article",
    label: "Article",
    hint: "Long-form reporting, essays, or deep-dive editorial analysis.",
  },
  {
    value: "news",
    label: "News Dispatch",
    hint: "Timely reporting across Nigeria or international desks.",
  },
  {
    value: "guide",
    label: "Guide",
    hint: "Structured playbooks and practical how-to handbooks.",
  },
  {
    value: "discover",
    label: "Discover Feature",
    hint: "Curated discoveries, spotlights, and career intelligence.",
  },
];

const AUTOSAVE_DEBOUNCE_MS = 2000;

type SaveIndicator = "idle" | "unsaved" | "saving" | "saved" | "error";

function formatShortTime(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  return new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
  }).format(parsed);
}

function estimateWords(markdown: string): number {
  return markdown.trim().split(/\s+/).filter(Boolean).length;
}

export function DraftEditor({ mode, draftId }: DraftEditorProps) {
  const router = useRouter();
  const { refreshSession } = useAuth();

  const [loadedDraft, setLoadedDraft] = useState<WriterDraft | null>(null);
  const [loading, setLoading] = useState(mode === "edit");
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const [categories, setCategories] = useState<Category[]>([]);
  const [tags, setTags] = useState<Tag[]>([]);

  // Form fields
  const [contentType, setContentType] = useState<WriterContentType>("article");
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(mode === "edit");
  const [summary, setSummary] = useState("");
  const [bodyMarkdown, setBodyMarkdown] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [region, setRegion] = useState("");
  const [sourceName, setSourceName] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [topicsInput, setTopicsInput] = useState("");
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([]);
  const [coverImageUrl, setCoverImageUrl] = useState("");
  const [coverImageAlt, setCoverImageAlt] = useState("");
  const [seoTitle, setSeoTitle] = useState("");
  const [seoDescription, setSeoDescription] = useState("");

  const [bodyTab, setBodyTab] = useState<"write" | "preview">("write");
  const [fieldErrors, setFieldErrors] = useState<WriterDraftFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saveIndicator, setSaveIndicator] = useState<SaveIndicator>("idle");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [writerNote, setWriterNote] = useState("");
  const [workflowActionPending, setWorkflowActionPending] = useState(false);
  const [workflowError, setWorkflowError] = useState<string | null>(null);
  const [workflowSuccess, setWorkflowSuccess] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  const savingRef = useRef(false);
  const changeSeqRef = useRef(0);
  const [autosaveSeq, setAutosaveSeq] = useState(0);

  // Track browser online/offline state safely outside SSR
  useEffect(() => {
    if (typeof window === "undefined") return;
    const syncOnline = () => setIsOffline(!window.navigator.onLine);
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, []);

  // Load taxonomy options (categories & tags)
  useEffect(() => {
    let active = true;
    getTaxonomy()
      .then((taxonomy) => {
        if (!active) return;
        setCategories(taxonomy.categories);
        setTags(taxonomy.tags);
      })
      .catch(() => {
        // Non-blocking: draft editing still works cleanly without taxonomy dropdowns
      });
    return () => {
      active = false;
    };
  }, []);

  // Load existing draft in edit mode
  useEffect(() => {
    if (mode !== "edit" || !draftId) return;
    let active = true;

    writerClient
      .getDraft(draftId)
      .then((draft) => {
        if (!active) return;
        setLoadedDraft(draft);
        setContentType(draft.contentType);
        setTitle(draft.title);
        setSlug(draft.slug);
        setSlugManuallyEdited(true);
        setSummary(draft.summary);
        setBodyMarkdown(draft.bodyMarkdown);
        setCategoryId(draft.categoryId ?? "");
        setRegion(draft.region ?? "");
        setSourceName(draft.sourceName ?? "");
        setSourceUrl(draft.sourceUrl ?? "");
        setTopicsInput(draft.topics.join(", "));
        setSelectedTagIds(draft.tagIds);
        setCoverImageUrl(draft.coverImageUrl ?? "");
        setCoverImageAlt(draft.coverImageAlt ?? "");
        setSeoTitle(draft.seoTitle ?? "");
        setSeoDescription(draft.seoDescription ?? "");
        setLastSavedAt(draft.updatedAt);
        setSaveIndicator("saved");
        setIsDirty(false);
        setLoadError(null);
      })
      .catch((error: unknown) => {
        if (!active) return;
        if (isApiError(error) && (error.status === 401 || error.status === 403)) {
          void refreshSession({ authoritative: true });
        }
        setLoadError(toSafeWriterErrorMessage(error, "load"));
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [draftId, mode, refreshSession, reloadNonce]);

  // Warn before closing tab with unsaved changes
  useEffect(() => {
    if (!isDirty || typeof window === "undefined") return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", handleBeforeUnload);
    };
  }, [isDirty]);

  const parsedTopics = topicsInput
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  function markDirty() {
    changeSeqRef.current += 1;
    setAutosaveSeq(changeSeqRef.current);
    setIsDirty(true);
    setSaveIndicator("unsaved");
    setFormError(null);
  }

  function buildPayload() {
    return {
      title,
      slug: slug.trim() || undefined,
      contentType,
      summary,
      bodyMarkdown,
      coverImageUrl: coverImageUrl.trim() || null,
      coverImageAlt: coverImageAlt.trim() || null,
      categoryId: categoryId || null,
      region: region.trim() || null,
      sourceName: sourceName.trim() || null,
      sourceUrl: sourceUrl.trim() || null,
      topics: parsedTopics,
      tagIds: selectedTagIds,
      seoTitle: seoTitle.trim() || null,
      seoDescription: seoDescription.trim() || null,
    };
  }

  const isReadOnly =
    mode === "edit" && loadedDraft !== null && !loadedDraft.isEditable;

  // Debounced autosave in edit mode when editable, dirty, valid, and online
  useEffect(() => {
    if (
      mode !== "edit" ||
      !draftId ||
      !loadedDraft?.isEditable ||
      !isDirty ||
      autosaveSeq === 0 ||
      isOffline
    ) {
      return;
    }

    const payloadSnapshot = {
      title,
      slug: slug.trim() || undefined,
      contentType,
      summary,
      bodyMarkdown,
      coverImageUrl: coverImageUrl.trim() || null,
      coverImageAlt: coverImageAlt.trim() || null,
      categoryId: categoryId || null,
      region: region.trim() || null,
      sourceName: sourceName.trim() || null,
      sourceUrl: sourceUrl.trim() || null,
      topics: topicsInput
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean),
      tagIds: selectedTagIds,
      seoTitle: seoTitle.trim() || null,
      seoDescription: seoDescription.trim() || null,
    };

    const timer = window.setTimeout(() => {
      if (savingRef.current) return;
      const check = validateWriterDraftUpdateInput(payloadSnapshot);
      if (!check.valid || !check.data) {
        return;
      }

      const capturedSeq = changeSeqRef.current;
      savingRef.current = true;
      setSaveIndicator("saving");

      writerClient
        .updateDraft(draftId, check.data)
        .then((updated) => {
          setLoadedDraft(updated);
          setLastSavedAt(updated.updatedAt);
          if (changeSeqRef.current === capturedSeq) {
            setIsDirty(false);
            setSaveIndicator("saved");
            setFieldErrors({});
            setFormError(null);
          } else {
            // Newer edits occurred while autosave was in flight
            setIsDirty(true);
            setSaveIndicator("unsaved");
          }
        })
        .catch((error: unknown) => {
          if (isApiError(error) && (error.status === 401 || error.status === 403)) {
            void refreshSession({ authoritative: true });
          }
          setSaveIndicator("error");
          setFormError(toSafeWriterErrorMessage(error, "save"));
        })
        .finally(() => {
          savingRef.current = false;
        });
    }, AUTOSAVE_DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
    };
  }, [
    autosaveSeq,
    bodyMarkdown,
    categoryId,
    contentType,
    coverImageAlt,
    coverImageUrl,
    draftId,
    isDirty,
    isOffline,
    loadedDraft?.isEditable,
    mode,
    refreshSession,
    region,
    selectedTagIds,
    seoDescription,
    seoTitle,
    slug,
    sourceName,
    sourceUrl,
    summary,
    title,
    topicsInput,
  ]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current || isReadOnly) return;

    setFormError(null);
    setFieldErrors({});

    const rawPayload = buildPayload();

    if (mode === "create") {
      const check = validateWriterDraftCreateInput(rawPayload);
      if (!check.valid || !check.data) {
        setFieldErrors(check.fieldErrors);
        setFormError(check.message || "Please review highlighted draft fields.");
        return;
      }

      savingRef.current = true;
      setIsSubmitting(true);
      setSaveIndicator("saving");
      try {
        const created = await writerClient.createDraft(check.data);
        setIsDirty(false);
        setSaveIndicator("saved");
        router.replace(`/writer/drafts/${created.id}`);
      } catch (error) {
        if (isApiError(error) && (error.status === 401 || error.status === 403)) {
          void refreshSession({ authoritative: true });
        }
        setSaveIndicator("error");
        setFormError(toSafeWriterErrorMessage(error, "create"));
      } finally {
        savingRef.current = false;
        setIsSubmitting(false);
      }
      return;
    }

    if (!draftId) return;
    const check = validateWriterDraftUpdateInput(rawPayload);
    if (!check.valid || !check.data) {
      setFieldErrors(check.fieldErrors);
      setFormError(check.message || "Please review highlighted draft fields.");
      return;
    }

    const capturedSeq = changeSeqRef.current;
    savingRef.current = true;
    setIsSubmitting(true);
    setSaveIndicator("saving");

    try {
      const updated = await writerClient.updateDraft(draftId, check.data);
      setLoadedDraft(updated);
      setSlug(updated.slug);
      setLastSavedAt(updated.updatedAt);
      if (changeSeqRef.current === capturedSeq) {
        setIsDirty(false);
        setSaveIndicator("saved");
      }
    } catch (error) {
      if (isApiError(error) && (error.status === 401 || error.status === 403)) {
        void refreshSession({ authoritative: true });
      }
      setSaveIndicator("error");
      setFormError(toSafeWriterErrorMessage(error, "save"));
    } finally {
      savingRef.current = false;
      setIsSubmitting(false);
    }
  }

  async function handleWorkflowSubmit() {
    if (
      mode !== "edit" ||
      !draftId ||
      !loadedDraft ||
      savingRef.current ||
      isOffline
    ) {
      return;
    }

    const isResubmit = loadedDraft.status === "revision_requested";
    if (!loadedDraft.canSubmit && !isResubmit) {
      return;
    }

    setFormError(null);
    setWorkflowError(null);
    setWorkflowSuccess(null);
    setFieldErrors({});

    const noteCheck = validateWriterSubmissionNoteInput({ writerNote });
    if (!noteCheck.valid || !noteCheck.data) {
      setWorkflowError(noteCheck.message || "Invalid submission note.");
      return;
    }

    savingRef.current = true;
    setWorkflowActionPending(true);

    try {
      if (isDirty) {
        const updateCheck = validateWriterDraftUpdateInput(buildPayload());
        if (!updateCheck.valid || !updateCheck.data) {
          setFieldErrors(updateCheck.fieldErrors);
          setWorkflowError(
            updateCheck.message ||
              "Please fix validation errors before submitting for review."
          );
          return;
        }
        const savedDraft = await writerClient.updateDraft(
          draftId,
          updateCheck.data
        );
        setLoadedDraft(savedDraft);
        setIsDirty(false);
        setLastSavedAt(savedDraft.updatedAt);
        setSaveIndicator("saved");
      }

      const nextDraft = isResubmit
        ? await writerClient.resubmitDraft(draftId, noteCheck.data)
        : await writerClient.submitDraft(draftId, noteCheck.data);

      setLoadedDraft(nextDraft);
      setWriterNote("");
      setIsDirty(false);
      setSaveIndicator("saved");
      setWorkflowSuccess(
        isResubmit
          ? "Revised draft resubmitted to the editorial queue."
          : "Draft submitted to the editorial queue for review."
      );
    } catch (error) {
      if (isApiError(error) && (error.status === 401 || error.status === 403)) {
        void refreshSession({ authoritative: true });
      }
      setWorkflowError(
        toSafeWriterErrorMessage(error, isResubmit ? "resubmit" : "submit")
      );
    } finally {
      savingRef.current = false;
      setWorkflowActionPending(false);
    }
  }

  function toggleTag(tagId: string) {
    if (isReadOnly) return;
    setSelectedTagIds((prev) =>
      prev.includes(tagId)
        ? prev.filter((item) => item !== tagId)
        : prev.length >= 15
          ? prev
          : [...prev, tagId]
    );
    markDirty();
  }

  function renderSaveStatusBadge(): string {
    if (isOffline) return "Offline — reconnect to save";
    if (saveIndicator === "saving") return "Saving draft...";
    if (saveIndicator === "unsaved") return "Unsaved changes";
    if (saveIndicator === "error") return "Save failed";
    if (saveIndicator === "saved" && lastSavedAt) {
      return `Saved at ${formatShortTime(lastSavedAt)}`;
    }
    return mode === "create"
      ? "Not yet saved — saves privately as a draft"
      : "Draft ready";
  }

  const wordCount = estimateWords(bodyMarkdown);
  const estimatedMinutes = Math.max(1, Math.ceil(wordCount / 220));

  return (
    <div>
      <WriterNav />

      {loading ? (
        <LoadingState message="Loading draft workspace..." />
      ) : loadError ? (
        <ErrorState
          title="Unable to open draft"
          message={loadError}
          onRetry={() => {
            setLoadError(null);
            setLoading(true);
            setReloadNonce((prev) => prev + 1);
          }}
        />
      ) : (
        <div className="space-y-6">
          {/* Top toolbar */}
          <div className="border border-[#E5E7EB] bg-[#FFFFFF] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              {isDirty ? (
                <button
                  type="button"
                  onClick={() => setShowDiscardConfirm(true)}
                  className="inline-flex items-center gap-1.5 border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-1.5 text-[13px] font-medium text-[#111827] hover:border-[#111827] transition-colors"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Back to Drafts</span>
                </button>
              ) : (
                <Link
                  href="/writer"
                  className="inline-flex items-center gap-1.5 border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-1.5 text-[13px] font-medium text-[#111827] hover:border-[#111827] transition-colors"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Back to Drafts</span>
                </Link>
              )}

              <span className="border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#1E40AF]">
                {loadedDraft ? loadedDraft.status.replace(/_/g, " ") : "draft"}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <span
                role="status"
                aria-live="polite"
                className={`text-[12px] ${
                  saveIndicator === "error" || isOffline
                    ? "text-[#991B1B]"
                    : "text-[#6B7280]"
                }`}
              >
                {renderSaveStatusBadge()}
              </span>
            </div>
          </div>

          {showDiscardConfirm && (
            <div
              role="alertdialog"
              aria-labelledby="discard-draft-title"
              className="border border-[#FDE68A] bg-[#FFFBEB] p-5 flex flex-wrap items-center justify-between gap-4"
            >
              <div>
                <p
                  id="discard-draft-title"
                  className="text-[14px] font-medium text-[#92400E]"
                >
                  You have unsaved changes in this draft.
                </p>
                <p className="mt-1 text-[13px] text-[#92400E]">
                  Leave now and discard unpersisted edits, or continue writing?
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowDiscardConfirm(false)}
                  className="border border-[#111827] bg-[#FFFFFF] px-3.5 py-1.5 text-[13px] font-medium text-[#111827]"
                >
                  Keep Editing
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setIsDirty(false);
                    router.push("/writer");
                  }}
                  className="border border-[#92400E] bg-[#92400E] px-3.5 py-1.5 text-[13px] font-medium text-[#FFFFFF]"
                >
                  Discard & Leave
                </button>
              </div>
            </div>
          )}

          {loadedDraft?.status === "revision_requested" && (
            <div
              role="alert"
              className="border border-[#FDE68A] bg-[#FFFBEB] p-5 space-y-2"
            >
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#92400E]">
                Revisions Requested by Editorial Desk
              </p>
              <p className="text-[14px] text-[#92400E] whitespace-pre-wrap">
                {loadedDraft.latestReview?.feedback ||
                  "An editor requested revisions before approval. Review your piece and resubmit when ready."}
              </p>
              {loadedDraft.latestReview?.reviewerName && (
                <p className="text-[12px] text-[#92400E]">
                  Reviewed by {loadedDraft.latestReview.reviewerName}
                </p>
              )}
            </div>
          )}

          {workflowSuccess && (
            <div
              role="status"
              className="border border-[#BFDBFE] bg-[#EFF6FF] px-5 py-4 text-[13px] text-[#1E40AF]"
            >
              {workflowSuccess}
            </div>
          )}

          {isReadOnly && (
            <div
              role="note"
              className="border border-[#E5E7EB] bg-[#FFFFFF] px-5 py-4 text-[13px] text-[#4B5563]"
            >
              This entry is currently in{" "}
              <span className="font-semibold uppercase text-[#111827]">
                {loadedDraft?.status.replace(/_/g, " ")}
              </span>{" "}
              status. Editing is locked while it progresses through editorial
              review and publishing.
            </div>
          )}

          <form onSubmit={handleSubmit} noValidate className="space-y-6">
            {/* Core Story Fields */}
            <section className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8 space-y-5">
              <div>
                <label
                  htmlFor="draft-content-type"
                  className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#111827]"
                >
                  Content Format
                </label>
                <div
                  id="draft-content-type"
                  className="mt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5"
                >
                  {CONTENT_TYPE_OPTIONS.map((option) => {
                    const active = contentType === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        disabled={isReadOnly}
                        onClick={() => {
                          if (!WRITER_CONTENT_TYPES.includes(option.value)) {
                            return;
                          }
                          setContentType(option.value);
                          markDirty();
                        }}
                        className={`text-left border p-3 transition-colors disabled:opacity-60 ${
                          active
                            ? "border-[#111827] bg-[#111827] text-[#FFFFFF]"
                            : "border-[#E5E7EB] bg-[#FFFFFF] text-[#111827] hover:border-[#111827]"
                        }`}
                      >
                        <p className="text-[13px] font-medium">{option.label}</p>
                        <p
                          className={`mt-1 text-[11px] leading-snug ${
                            active ? "text-[#E5E7EB]" : "text-[#6B7280]"
                          }`}
                        >
                          {option.hint}
                        </p>
                      </button>
                    );
                  })}
                </div>
                {fieldErrors.contentType && (
                  <p className="mt-1.5 text-[12px] text-[#991B1B]">
                    {fieldErrors.contentType}
                  </p>
                )}
              </div>

              <div>
                <label
                  htmlFor="draft-title"
                  className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#111827]"
                >
                  Headline / Title
                </label>
                <input
                  id="draft-title"
                  name="title"
                  type="text"
                  required
                  disabled={isReadOnly}
                  maxLength={220}
                  placeholder="Write a clear, factual headline..."
                  value={title}
                  onChange={(event) => {
                    const nextTitle = event.target.value;
                    setTitle(nextTitle);
                    if (!slugManuallyEdited) {
                      setSlug(deriveDraftSlug(nextTitle));
                    }
                    markDirty();
                  }}
                  aria-invalid={Boolean(fieldErrors.title)}
                  className="mt-2 w-full border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2.5 font-serif text-[20px] text-[#111827] focus:border-[#111827] focus:outline-none disabled:bg-[#FAFAF9]"
                />
                {fieldErrors.title && (
                  <p className="mt-1.5 text-[12px] text-[#991B1B]">
                    {fieldErrors.title}
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <div className="flex items-center justify-between">
                    <label
                      htmlFor="draft-slug"
                      className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#111827]"
                    >
                      URL Slug (Optional)
                    </label>
                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={() => {
                          setSlug(deriveDraftSlug(title));
                          setSlugManuallyEdited(false);
                          markDirty();
                        }}
                        className="text-[12px] text-[#2563EB] hover:underline"
                      >
                        Sync from title
                      </button>
                    )}
                  </div>
                  <input
                    id="draft-slug"
                    name="slug"
                    type="text"
                    disabled={isReadOnly}
                    maxLength={220}
                    placeholder="auto-generated-from-title"
                    value={slug}
                    onChange={(event) => {
                      setSlug(event.target.value.toLowerCase());
                      setSlugManuallyEdited(true);
                      markDirty();
                    }}
                    aria-invalid={Boolean(fieldErrors.slug)}
                    className="mt-2 w-full border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2 text-[13px] font-mono text-[#111827] focus:border-[#111827] focus:outline-none disabled:bg-[#FAFAF9]"
                  />
                  {fieldErrors.slug && (
                    <p className="mt-1.5 text-[12px] text-[#991B1B]">
                      {fieldErrors.slug}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="draft-category"
                    className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#111827]"
                  >
                    Category
                  </label>
                  <select
                    id="draft-category"
                    disabled={isReadOnly}
                    value={categoryId}
                    onChange={(event) => {
                      setCategoryId(event.target.value);
                      markDirty();
                    }}
                    className="mt-2 w-full border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none disabled:bg-[#FAFAF9]"
                  >
                    <option value="">Uncategorized</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label
                  htmlFor="draft-summary"
                  className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#111827]"
                >
                  Summary / Deck
                </label>
                <textarea
                  id="draft-summary"
                  name="summary"
                  rows={3}
                  required
                  disabled={isReadOnly}
                  maxLength={600}
                  placeholder="Concise 10-600 character standfirst summarizing the piece for readers..."
                  value={summary}
                  onChange={(event) => {
                    setSummary(event.target.value);
                    markDirty();
                  }}
                  aria-invalid={Boolean(fieldErrors.summary)}
                  className="mt-2 w-full border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] leading-relaxed text-[#111827] focus:border-[#111827] focus:outline-none disabled:bg-[#FAFAF9]"
                />
                <div className="mt-1 flex items-center justify-between text-[12px] text-[#6B7280]">
                  <span className={fieldErrors.summary ? "text-[#991B1B]" : ""}>
                    {fieldErrors.summary ?? "10 to 600 characters."}
                  </span>
                  <span>{summary.length}/600</span>
                </div>
              </div>
            </section>

            {/* Markdown Body & Safe Preview */}
            <section className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5E7EB] pb-4">
                <div>
                  <h2 className="font-serif text-[22px] font-medium text-[#111827]">
                    Story Body (Markdown)
                  </h2>
                  <p className="mt-0.5 text-[12px] text-[#6B7280]">
                    {wordCount} words · ~{estimatedMinutes} min read · Safe
                    Markdown only (no raw HTML or unsafe link schemes)
                  </p>
                </div>

                <div
                  role="tablist"
                  aria-label="Body editor view mode"
                  className="inline-flex border border-[#E5E7EB]"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={bodyTab === "write"}
                    onClick={() => setBodyTab("write")}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                      bodyTab === "write"
                        ? "bg-[#111827] text-[#FFFFFF]"
                        : "bg-[#FFFFFF] text-[#4B5563] hover:text-[#111827]"
                    }`}
                  >
                    <PenLine className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Write</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={bodyTab === "preview"}
                    onClick={() => setBodyTab("preview")}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-[13px] font-medium transition-colors ${
                      bodyTab === "preview"
                        ? "bg-[#111827] text-[#FFFFFF]"
                        : "bg-[#FFFFFF] text-[#4B5563] hover:text-[#111827]"
                    }`}
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Preview</span>
                  </button>
                </div>
              </div>

              {bodyTab === "write" ? (
                <div>
                  <textarea
                    id="draft-body"
                    name="bodyMarkdown"
                    rows={16}
                    required
                    disabled={isReadOnly}
                    maxLength={MAX_DRAFT_BODY_LENGTH}
                    placeholder="## Key Section&#10;&#10;Write your draft in clean Markdown using headings (##), lists, blockquotes, and verified links..."
                    value={bodyMarkdown}
                    onChange={(event) => {
                      setBodyMarkdown(event.target.value);
                      markDirty();
                    }}
                    aria-invalid={Boolean(fieldErrors.bodyMarkdown)}
                    className="w-full border border-[#E5E7EB] bg-[#FAFAF9] px-4 py-3 font-mono text-[14px] leading-relaxed text-[#111827] focus:border-[#111827] focus:bg-[#FFFFFF] focus:outline-none disabled:opacity-75"
                  />
                  <div className="mt-1.5 flex items-center justify-between text-[12px] text-[#6B7280]">
                    <span
                      className={
                        fieldErrors.bodyMarkdown ? "text-[#991B1B]" : ""
                      }
                    >
                      {fieldErrors.bodyMarkdown ??
                        "Minimum 20 characters. Raw HTML is blocked."}
                    </span>
                    <span>
                      {bodyMarkdown.length.toLocaleString()}/
                      {MAX_DRAFT_BODY_LENGTH.toLocaleString()}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="min-h-[320px] border border-[#E5E7EB] bg-[#FAFAF9] p-6 sm:p-8">
                  {bodyMarkdown.trim().length > 0 ? (
                    <MarkdownArticle markdown={bodyMarkdown} />
                  ) : (
                    <p className="text-[14px] text-[#6B7280]">
                      Start writing in the Write tab to preview your formatted
                      editorial layout.
                    </p>
                  )}
                </div>
              )}
            </section>

            {/* Editorial Metadata & Taxonomy */}
            <section className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8 space-y-5">
              <h2 className="font-serif text-[20px] font-medium text-[#111827] border-b border-[#E5E7EB] pb-3">
                Editorial Metadata & Taxonomy
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label
                    htmlFor="draft-region"
                    className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#111827]"
                  >
                    Region / Desk (Optional)
                  </label>
                  <input
                    id="draft-region"
                    type="text"
                    disabled={isReadOnly}
                    maxLength={100}
                    placeholder="e.g. Nigeria or International"
                    value={region}
                    onChange={(event) => {
                      setRegion(event.target.value);
                      markDirty();
                    }}
                    className="mt-2 w-full border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none disabled:bg-[#FAFAF9]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="draft-topics"
                    className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#111827]"
                  >
                    Topics (Comma-Separated)
                  </label>
                  <input
                    id="draft-topics"
                    type="text"
                    disabled={isReadOnly}
                    placeholder="AI Policy, Higher Education, Research"
                    value={topicsInput}
                    onChange={(event) => {
                      setTopicsInput(event.target.value);
                      markDirty();
                    }}
                    aria-invalid={Boolean(fieldErrors.topics)}
                    className="mt-2 w-full border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none disabled:bg-[#FAFAF9]"
                  />
                  {fieldErrors.topics && (
                    <p className="mt-1 text-[12px] text-[#991B1B]">
                      {fieldErrors.topics}
                    </p>
                  )}
                </div>
              </div>

              {tags.length > 0 && (
                <div>
                  <p className="text-[12px] font-semibold uppercase tracking-[0.08em] text-[#111827]">
                    Tags ({selectedTagIds.length}/15)
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {tags.map((tag) => {
                      const active = selectedTagIds.includes(tag.id);
                      return (
                        <button
                          key={tag.id}
                          type="button"
                          disabled={isReadOnly}
                          onClick={() => toggleTag(tag.id)}
                          className={`border px-3 py-1 text-[12px] transition-colors disabled:opacity-60 ${
                            active
                              ? "border-[#2563EB] bg-[#2563EB] text-[#FFFFFF]"
                              : "border-[#E5E7EB] bg-[#FFFFFF] text-[#4B5563] hover:border-[#111827]"
                          }`}
                        >
                          #{tag.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label
                    htmlFor="draft-cover-url"
                    className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#111827]"
                  >
                    Cover Image URL (Optional)
                  </label>
                  <input
                    id="draft-cover-url"
                    type="url"
                    disabled={isReadOnly}
                    maxLength={2048}
                    placeholder="https://..."
                    value={coverImageUrl}
                    onChange={(event) => {
                      setCoverImageUrl(event.target.value);
                      markDirty();
                    }}
                    aria-invalid={Boolean(fieldErrors.coverImageUrl)}
                    className="mt-2 w-full border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none disabled:bg-[#FAFAF9]"
                  />
                  {fieldErrors.coverImageUrl && (
                    <p className="mt-1 text-[12px] text-[#991B1B]">
                      {fieldErrors.coverImageUrl}
                    </p>
                  )}
                </div>

                <div>
                  <label
                    htmlFor="draft-cover-alt"
                    className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#111827]"
                  >
                    Cover Image Alt Text (Optional)
                  </label>
                  <input
                    id="draft-cover-alt"
                    type="text"
                    disabled={isReadOnly}
                    maxLength={240}
                    placeholder="Describe the lead photograph or illustration"
                    value={coverImageAlt}
                    onChange={(event) => {
                      setCoverImageAlt(event.target.value);
                      markDirty();
                    }}
                    className="mt-2 w-full border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none disabled:bg-[#FAFAF9]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label
                    htmlFor="draft-source-name"
                    className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#111827]"
                  >
                    External Source Name (Optional)
                  </label>
                  <input
                    id="draft-source-name"
                    type="text"
                    disabled={isReadOnly}
                    maxLength={160}
                    placeholder="For News/Discover citations"
                    value={sourceName}
                    onChange={(event) => {
                      setSourceName(event.target.value);
                      markDirty();
                    }}
                    className="mt-2 w-full border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none disabled:bg-[#FAFAF9]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="draft-source-url"
                    className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#111827]"
                  >
                    External Source URL (Optional)
                  </label>
                  <input
                    id="draft-source-url"
                    type="url"
                    disabled={isReadOnly}
                    maxLength={2048}
                    placeholder="https://..."
                    value={sourceUrl}
                    onChange={(event) => {
                      setSourceUrl(event.target.value);
                      markDirty();
                    }}
                    aria-invalid={Boolean(fieldErrors.sourceUrl)}
                    className="mt-2 w-full border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none disabled:bg-[#FAFAF9]"
                  />
                  {fieldErrors.sourceUrl && (
                    <p className="mt-1 text-[12px] text-[#991B1B]">
                      {fieldErrors.sourceUrl}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2 border-t border-[#E5E7EB]">
                <div>
                  <label
                    htmlFor="draft-seo-title"
                    className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#111827]"
                  >
                    SEO Title (Optional)
                  </label>
                  <input
                    id="draft-seo-title"
                    type="text"
                    disabled={isReadOnly}
                    maxLength={160}
                    value={seoTitle}
                    onChange={(event) => {
                      setSeoTitle(event.target.value);
                      markDirty();
                    }}
                    className="mt-2 w-full border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none disabled:bg-[#FAFAF9]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="draft-seo-description"
                    className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#111827]"
                  >
                    SEO Description (Optional)
                  </label>
                  <input
                    id="draft-seo-description"
                    type="text"
                    disabled={isReadOnly}
                    maxLength={320}
                    value={seoDescription}
                    onChange={(event) => {
                      setSeoDescription(event.target.value);
                      markDirty();
                    }}
                    className="mt-2 w-full border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none disabled:bg-[#FAFAF9]"
                  />
                </div>
              </div>
            </section>

            {formError && (
              <div
                role="alert"
                className="border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#991B1B]"
              >
                {formError}
              </div>
            )}

            {!isReadOnly && (
              <div className="flex flex-wrap items-center justify-between gap-4 border border-[#E5E7EB] bg-[#FFFFFF] p-5">
                <p className="text-[13px] text-[#6B7280]">
                  {mode === "create"
                    ? "Drafts are stored privately under your account and remain unpublished."
                    : "Changes autosave automatically after you pause typing, or you can save immediately."}
                </p>
                <button
                  type="submit"
                  disabled={isSubmitting || workflowActionPending || isOffline}
                  className="inline-flex items-center gap-2 border border-[#111827] bg-[#111827] px-5 py-2.5 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] disabled:opacity-50 transition-colors"
                >
                  <Save className="h-4 w-4" aria-hidden="true" />
                  <span>
                    {isSubmitting
                      ? mode === "create"
                        ? "Creating Draft..."
                        : "Saving Draft..."
                      : mode === "create"
                        ? "Create Draft"
                        : "Save Draft"}
                  </span>
                </button>
              </div>
            )}
          </form>

          {mode === "edit" &&
            loadedDraft &&
            (loadedDraft.canSubmit || loadedDraft.canResubmit) && (
              <section className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8 space-y-4">
                <div className="border-b border-[#E5E7EB] pb-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#2563EB]">
                    Editorial Workflow
                  </p>
                  <h2 className="mt-1 font-serif text-[22px] font-medium text-[#111827]">
                    {loadedDraft.canResubmit
                      ? "Resubmit Revised Draft"
                      : "Submit Draft for Editorial Review"}
                  </h2>
                  <p className="mt-1 text-[13px] text-[#6B7280]">
                    {loadedDraft.canResubmit
                      ? "Once submitted, an editor will review your updates. Previous feedback and review rounds remain preserved."
                      : "Submitting moves this draft into the editorial queue and locks editing until an editor reviews or requests revisions."}
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="writer-submission-note"
                    className="block text-[12px] font-semibold uppercase tracking-[0.08em] text-[#111827]"
                  >
                    Note to Editors (Optional)
                  </label>
                  <textarea
                    id="writer-submission-note"
                    rows={3}
                    maxLength={500}
                    placeholder={
                      loadedDraft.canResubmit
                        ? "Summarize the updates made in response to editorial feedback..."
                        : "Add sourcing context or timing notes for the reviewing editor..."
                    }
                    value={writerNote}
                    onChange={(event) => {
                      setWriterNote(event.target.value);
                      setWorkflowError(null);
                    }}
                    className="mt-2 w-full border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2.5 text-[14px] text-[#111827] focus:border-[#111827] focus:outline-none"
                  />
                  <p className="mt-1 text-right text-[12px] text-[#6B7280]">
                    {writerNote.length}/500
                  </p>
                </div>

                {workflowError && (
                  <div
                    role="alert"
                    className="border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#991B1B]"
                  >
                    {workflowError}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-4">
                  <p className="text-[12px] text-[#6B7280]">
                    Any unsaved draft changes will be saved automatically first.
                  </p>
                  <button
                    type="button"
                    disabled={isSubmitting || workflowActionPending || isOffline}
                    onClick={() => {
                      void handleWorkflowSubmit();
                    }}
                    className="inline-flex items-center gap-2 border border-[#2563EB] bg-[#2563EB] px-5 py-2.5 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#111827] hover:border-[#111827] disabled:opacity-50 transition-colors"
                  >
                    <Send className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {workflowActionPending
                        ? "Submitting..."
                        : loadedDraft.canResubmit
                          ? "Resubmit for Review"
                          : "Submit for Review"}
                    </span>
                  </button>
                </div>
              </section>
            )}

          {mode === "edit" &&
            loadedDraft &&
            loadedDraft.reviews.length > 0 && (
              <section className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8 space-y-4">
                <div className="flex items-center gap-2 border-b border-[#E5E7EB] pb-3">
                  <History
                    className="h-4 w-4 text-[#111827]"
                    aria-hidden="true"
                  />
                  <h2 className="font-serif text-[22px] font-medium text-[#111827]">
                    Submission & Feedback History
                  </h2>
                </div>

                <div className="space-y-3">
                  {loadedDraft.reviews.map((rev) => (
                    <div
                      key={rev.id}
                      className="border border-[#E5E7EB] bg-[#FAFAF9] p-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-[12px] font-semibold uppercase tracking-[0.1em] text-[#111827]">
                            Round #{rev.roundNumber}
                          </span>
                          <span className="border border-[#E5E7EB] bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-medium uppercase text-[#4B5563]">
                            {rev.status.replace(/_/g, " ")}
                          </span>
                        </div>
                        <span className="text-[12px] text-[#6B7280]">
                          Submitted {formatShortTime(rev.submittedAt)}
                        </span>
                      </div>

                      {rev.writerNote && (
                        <p className="text-[13px] text-[#4B5563]">
                          <span className="font-medium text-[#111827]">
                            Your Note:
                          </span>{" "}
                          {rev.writerNote}
                        </p>
                      )}

                      {rev.feedback && (
                        <div className="border-l-2 border-[#2563EB] bg-[#FFFFFF] px-3.5 py-2.5 text-[13px] text-[#111827]">
                          <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#2563EB]">
                            Editorial Feedback
                          </p>
                          <p className="mt-1 whitespace-pre-wrap">
                            {rev.feedback}
                          </p>
                        </div>
                      )}

                      {rev.reviewerName && (
                        <p className="text-[11px] text-[#6B7280]">
                          Reviewer: {rev.reviewerName}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              </section>
            )}
        </div>
      )}
    </div>
  );
}
