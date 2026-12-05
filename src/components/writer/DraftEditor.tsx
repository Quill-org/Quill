"use client";

import {
  FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  History,
  ImagePlus,
  Save,
  Send,
  Trash2,
} from "lucide-react";
import {
  deriveDraftSlug,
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
import {
  DraftStepRail,
  type DraftCheckpointItem,
  type DraftStepId,
} from "./DraftStepRail";
import { StoryEditor } from "./StoryEditor";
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
    hint: "Long-form reporting, essays, or editorial analysis.",
  },
  {
    value: "news",
    label: "News dispatch",
    hint: "Timely reporting across Nigerian or international desks.",
  },
  {
    value: "guide",
    label: "Guide",
    hint: "Structured playbooks and practical how-to handbooks.",
  },
  {
    value: "discover",
    label: "Discover feature",
    hint: "Curated portals, spotlights, and directory indexes.",
  },
];

const STEP_ORDER: readonly DraftStepId[] = [
  "basics",
  "story",
  "media",
  "publish",
];

const AUTOSAVE_DEBOUNCE_MS = 2000;

type SaveIndicator = "idle" | "unsaved" | "saving" | "saved" | "error";

function parseDraftStep(raw: string | null): DraftStepId | null {
  if (
    raw === "basics" ||
    raw === "story" ||
    raw === "media" ||
    raw === "publish"
  ) {
    return raw;
  }
  return null;
}

function subscribePopstate(callback: () => void) {
  if (typeof window === "undefined") {
    return () => {};
  }
  window.addEventListener("popstate", callback);
  return () => {
    window.removeEventListener("popstate", callback);
  };
}

function getClientDraftStep(): DraftStepId | null {
  if (typeof window === "undefined") return null;
  return parseDraftStep(new URLSearchParams(window.location.search).get("step"));
}

function getServerDraftStep(): DraftStepId | null {
  return null;
}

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

  const [stepOverride, setStepOverride] = useState<DraftStepId | null>(null);
  const urlStep = useSyncExternalStore(
    subscribePopstate,
    getClientDraftStep,
    getServerDraftStep
  );
  const activeStep: DraftStepId = stepOverride ?? urlStep ?? "basics";

  const selectStep = useCallback((nextStep: DraftStepId) => {
    setStepOverride(nextStep);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (nextStep === "basics") {
        url.searchParams.delete("step");
      } else {
        url.searchParams.set("step", nextStep);
      }
      window.history.pushState({}, "", url.toString());
    }
  }, []);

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

  const [fieldErrors, setFieldErrors] = useState<WriterDraftFieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saveIndicator, setSaveIndicator] = useState<SaveIndicator>("idle");
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [coverError, setCoverError] = useState<string | null>(null);
  const [writerNote, setWriterNote] = useState("");
  const [workflowActionPending, setWorkflowActionPending] = useState(false);
  const [workflowError, setWorkflowError] = useState<string | null>(null);
  const [workflowSuccess, setWorkflowSuccess] = useState<string | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [showDiscardConfirm, setShowDiscardConfirm] = useState(false);

  const savingRef = useRef(false);
  const coverInputRef = useRef<HTMLInputElement>(null);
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
        // Non-blocking: draft editing works without taxonomy dropdowns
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

  function focusFirstErroredStep(errors: WriterDraftFieldErrors) {
    if (
      errors.contentType ||
      errors.title ||
      errors.slug ||
      errors.summary
    ) {
      selectStep("basics");
      return;
    }
    if (errors.bodyMarkdown) {
      selectStep("story");
      return;
    }
    if (errors.coverImageUrl || errors.topics) {
      selectStep("media");
      return;
    }
    if (errors.sourceUrl) {
      selectStep("publish");
    }
  }

  async function saveDraftAction() {
    if (savingRef.current || isReadOnly) return;

    setFormError(null);
    setFieldErrors({});

    const rawPayload = buildPayload();

    if (mode === "create") {
      const check = validateWriterDraftCreateInput(rawPayload);
      if (!check.valid || !check.data) {
        setFieldErrors(check.fieldErrors);
        setFormError(check.message || "Please review highlighted draft fields.");
        focusFirstErroredStep(check.fieldErrors);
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
      focusFirstErroredStep(check.fieldErrors);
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

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void saveDraftAction();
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
          focusFirstErroredStep(updateCheck.fieldErrors);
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

  async function handleCoverUpload(file: File | undefined) {
    if (!file || isReadOnly || uploadingCover) return;
    setCoverError(null);
    setUploadingCover(true);
    try {
      const uploaded = await writerClient.uploadMedia(
        file,
        coverImageAlt.trim() || title.trim() || "Article cover image"
      );
      setCoverImageUrl(uploaded.url);
      if (!coverImageAlt.trim() && title.trim()) {
        setCoverImageAlt(title.trim());
      }
      markDirty();
    } catch (error) {
      setCoverError(toSafeWriterErrorMessage(error, "save"));
    } finally {
      setUploadingCover(false);
      if (coverInputRef.current) {
        coverInputRef.current.value = "";
      }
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
      ? "Not yet saved — saves privately"
      : "Draft ready";
  }

  const wordCount = estimateWords(bodyMarkdown);
  const estimatedMinutes = Math.max(1, Math.ceil(wordCount / 220));

  const basicsComplete =
    title.trim().length >= 5 && summary.trim().length >= 10;
  const storyComplete = bodyMarkdown.trim().length >= 20;
  const mediaComplete =
    Boolean(coverImageUrl.trim()) ||
    Boolean(region.trim()) ||
    parsedTopics.length > 0 ||
    selectedTagIds.length > 0;
  const publishComplete =
    loadedDraft !== null && loadedDraft.status !== "draft";

  const checkpoints: DraftCheckpointItem[] = [
    {
      id: "basics",
      label: "Basics",
      description: basicsComplete ? "Headline & summary set" : "Format, title & summary",
      completed: basicsComplete,
      hasError: Boolean(
        fieldErrors.contentType ||
          fieldErrors.title ||
          fieldErrors.slug ||
          fieldErrors.summary
      ),
    },
    {
      id: "story",
      label: "Story",
      description: storyComplete
        ? `${wordCount} words drafted`
        : "Write your article body",
      completed: storyComplete,
      hasError: Boolean(fieldErrors.bodyMarkdown),
    },
    {
      id: "media",
      label: "Media & tags",
      description: mediaComplete
        ? "Image or taxonomy added"
        : "Cover image, region & tags",
      completed: mediaComplete,
      hasError: Boolean(fieldErrors.coverImageUrl || fieldErrors.topics),
    },
    {
      id: "publish",
      label: "Sources & submit",
      description: publishComplete
        ? `Status: ${loadedDraft?.status.replace(/_/g, " ")}`
        : "Citations, SEO & submit",
      completed: publishComplete,
      hasError: Boolean(fieldErrors.sourceUrl),
    },
  ];

  const stepIndex = STEP_ORDER.indexOf(activeStep);
  const previousStep = stepIndex > 0 ? STEP_ORDER[stepIndex - 1] : null;
  const nextStep =
    stepIndex < STEP_ORDER.length - 1 ? STEP_ORDER[stepIndex + 1] : null;
  const nextStepMeta = checkpoints.find((item) => item.id === nextStep);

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
        <div className="flex flex-row items-start gap-4 sm:gap-8 lg:gap-10">
          {/* Left Side Vertical Stylized Ink Chain & Checkpoint Rail */}
          <DraftStepRail
            steps={checkpoints}
            activeStep={activeStep}
            onSelectStep={selectStep}
          />

          <div className="flex-1 min-w-0 max-w-4xl space-y-6">
            {/* Top bar */}
            <div className="rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] px-4 py-3.5 sm:px-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                {isDirty ? (
                  <button
                    type="button"
                    onClick={() => setShowDiscardConfirm(true)}
                    className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] px-3 text-[13px] font-medium text-[#111827] hover:border-[#111827] transition-colors cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>All drafts</span>
                  </button>
                ) : (
                  <Link
                    href="/writer"
                    className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] px-3 text-[13px] font-medium text-[#111827] hover:border-[#111827] transition-colors"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>All drafts</span>
                  </Link>
                )}

                <span className="rounded-[4px] border border-[#BFDBFE] bg-[#EFF6FF] px-2.5 py-0.5 text-[12px] font-medium capitalize text-[#1E40AF]">
                  {loadedDraft ? loadedDraft.status.replace(/_/g, " ") : "Draft"}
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
                {!isReadOnly && (
                  <button
                    type="button"
                    disabled={isSubmitting || workflowActionPending || isOffline}
                    onClick={() => void saveDraftAction()}
                    className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[#111827] bg-[#111827] px-3 text-[12px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    <Save className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>
                      {isSubmitting
                        ? "Saving..."
                        : mode === "create"
                          ? "Create draft"
                          : "Save draft"}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {showDiscardConfirm && (
              <div
                role="alertdialog"
                aria-labelledby="discard-draft-title"
                className="rounded-[8px] border border-[#FDE68A] bg-[#FFFBEB] p-5 flex flex-wrap items-center justify-between gap-4"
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
                    className="rounded-[8px] border border-[#111827] bg-[#FFFFFF] px-3.5 py-1.5 text-[13px] font-medium text-[#111827] cursor-pointer"
                  >
                    Keep editing
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsDirty(false);
                      router.push("/writer");
                    }}
                    className="rounded-[8px] border border-[#92400E] bg-[#92400E] px-3.5 py-1.5 text-[13px] font-medium text-[#FFFFFF] cursor-pointer"
                  >
                    Discard &amp; leave
                  </button>
                </div>
              </div>
            )}

            {loadedDraft?.status === "revision_requested" && (
              <div
                role="alert"
                className="rounded-[8px] border border-[#FDE68A] bg-[#FFFBEB] p-5 space-y-2"
              >
                <p className="text-[12px] font-semibold text-[#92400E]">
                  Revisions requested by Editorial Desk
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
                className="rounded-[8px] border border-[#BFDBFE] bg-[#EFF6FF] px-5 py-4 text-[13px] text-[#1E40AF]"
              >
                {workflowSuccess}
              </div>
            )}

            {isReadOnly && (
              <div
                role="note"
                className="rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] px-5 py-4 text-[13px] text-[#4B5563]"
              >
                This entry is currently in{" "}
                <span className="font-medium capitalize text-[#111827]">
                  {loadedDraft?.status.replace(/_/g, " ")}
                </span>{" "}
                status. Editing is locked while it progresses through editorial review and publishing.
              </div>
            )}

            <div className="space-y-6">
              <form onSubmit={handleSubmit} noValidate>
                {/* STEP 1: BASICS */}
                {activeStep === "basics" && (
                  <section className="rounded-[12px] border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8 space-y-6">
                    <div className="border-b border-[#E5E7EB] pb-4">
                      <h2 className="font-serif text-[24px] font-medium text-[#111827]">
                        Basics
                      </h2>
                      <p className="mt-1 text-[13px] text-[#6B7280]">
                        Choose the publication format, headline, category, and reader summary.
                      </p>
                    </div>

                    <div>
                      <label
                        htmlFor="draft-content-type"
                        className="block text-[13px] font-medium text-[#111827]"
                      >
                        Content format
                      </label>
                      <div
                        id="draft-content-type"
                        className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-2.5"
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
                              className={`text-left rounded-[8px] border p-3.5 transition-colors disabled:opacity-60 cursor-pointer ${
                                active
                                  ? "border-[#111827] bg-[#111827] text-[#FFFFFF]"
                                  : "border-[#E5E7EB] bg-[#FAFAF9] text-[#111827] hover:border-[#111827]"
                              }`}
                            >
                              <p className="text-[13px] font-medium">
                                {option.label}
                              </p>
                              <p
                                className={`mt-1 text-[12px] leading-snug ${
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
                        className="block text-[13px] font-medium text-[#111827]"
                      >
                        Headline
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
                        className="mt-2 w-full rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 font-serif text-[20px] text-[#111827] focus:border-[#2563EB] focus:bg-[#FFFFFF] focus:outline-none disabled:opacity-75"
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
                            className="block text-[13px] font-medium text-[#111827]"
                          >
                            URL slug
                          </label>
                          {!isReadOnly && (
                            <button
                              type="button"
                              onClick={() => {
                                setSlug(deriveDraftSlug(title));
                                setSlugManuallyEdited(false);
                                markDirty();
                              }}
                              className="text-[12px] text-[#2563EB] hover:underline cursor-pointer"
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
                          className="mt-2 w-full rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2 text-[13px] font-mono text-[#111827] focus:border-[#2563EB] focus:bg-[#FFFFFF] focus:outline-none disabled:opacity-75"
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
                          className="block text-[13px] font-medium text-[#111827]"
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
                          className="mt-2 w-full rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2 text-[14px] text-[#111827] focus:border-[#2563EB] focus:bg-[#FFFFFF] focus:outline-none disabled:opacity-75"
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
                        className="block text-[13px] font-medium text-[#111827]"
                      >
                        Summary
                      </label>
                      <textarea
                        id="draft-summary"
                        name="summary"
                        rows={3}
                        required
                        disabled={isReadOnly}
                        maxLength={600}
                        placeholder="Concise 10-600 character summary shown on story cards..."
                        value={summary}
                        onChange={(event) => {
                          setSummary(event.target.value);
                          markDirty();
                        }}
                        aria-invalid={Boolean(fieldErrors.summary)}
                        className="mt-2 w-full rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 text-[14px] leading-relaxed text-[#111827] focus:border-[#2563EB] focus:bg-[#FFFFFF] focus:outline-none disabled:opacity-75"
                      />
                      <div className="mt-1 flex items-center justify-between text-[12px] text-[#6B7280]">
                        <span className={fieldErrors.summary ? "text-[#991B1B]" : ""}>
                          {fieldErrors.summary ?? "10 to 600 characters."}
                        </span>
                        <span>{summary.length}/600</span>
                      </div>
                    </div>
                  </section>
                )}

                {/* STEP 2: STORY BODY */}
                {activeStep === "story" && (
                  <StoryEditor
                    value={bodyMarkdown}
                    onChange={(nextMarkdown) => {
                      setBodyMarkdown(nextMarkdown);
                      markDirty();
                    }}
                    currentTitle={title}
                    onApplySuggestedTitle={(nextTitle) => {
                      if (!title.trim()) {
                        setTitle(nextTitle);
                        if (!slugManuallyEdited) {
                          setSlug(deriveDraftSlug(nextTitle));
                        }
                        markDirty();
                      }
                    }}
                    disabled={isReadOnly}
                    error={fieldErrors.bodyMarkdown}
                    wordCount={wordCount}
                    estimatedMinutes={estimatedMinutes}
                  />
                )}

                {/* STEP 3: MEDIA & TAXONOMY */}
                {activeStep === "media" && (
                  <section className="rounded-[12px] border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8 space-y-6">
                    <div className="border-b border-[#E5E7EB] pb-4">
                      <h2 className="font-serif text-[24px] font-medium text-[#111827]">
                        Media &amp; tags
                      </h2>
                      <p className="mt-1 text-[13px] text-[#6B7280]">
                        Upload an optional cover image, set region context, and tag relevant topics.
                      </p>
                    </div>

                    <div>
                      <span className="block text-[13px] font-medium text-[#111827] mb-2">
                        Cover image (optional)
                      </span>
                      <input
                        ref={coverInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/avif"
                        disabled={isReadOnly || uploadingCover}
                        className="sr-only"
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          void handleCoverUpload(file);
                        }}
                      />

                      {coverImageUrl ? (
                        <div className="rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] p-4 space-y-4">
                          <div className="overflow-hidden rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] max-h-64">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={coverImageUrl}
                              alt={coverImageAlt || title || "Draft cover preview"}
                              className="h-full w-full max-h-64 object-cover"
                            />
                          </div>
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            {!isReadOnly && (
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={uploadingCover}
                                  onClick={() => coverInputRef.current?.click()}
                                  className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] px-3 text-[12px] font-medium text-[#111827] hover:border-[#111827] cursor-pointer"
                                >
                                  <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>{uploadingCover ? "Uploading..." : "Replace image"}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCoverImageUrl("");
                                    setCoverImageAlt("");
                                    markDirty();
                                  }}
                                  className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] px-3 text-[12px] font-medium text-[#991B1B] hover:border-[#DC2626] cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                                  <span>Remove</span>
                                </button>
                              </div>
                            )}
                          </div>
                          <div>
                            <label
                              htmlFor="draft-cover-alt"
                              className="block text-[12px] font-medium text-[#111827]"
                            >
                              Cover image alt text (accessibility description)
                            </label>
                            <input
                              id="draft-cover-alt"
                              type="text"
                              disabled={isReadOnly}
                              maxLength={240}
                              placeholder="Describe what appears in the image..."
                              value={coverImageAlt}
                              onChange={(event) => {
                                setCoverImageAlt(event.target.value);
                                markDirty();
                              }}
                              className="mt-1.5 w-full rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 py-2 text-[13px] text-[#111827] focus:border-[#2563EB] focus:outline-none disabled:opacity-75"
                            />
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isReadOnly || uploadingCover}
                          onClick={() => coverInputRef.current?.click()}
                          className="w-full rounded-[8px] border border-dashed border-[#D1D5DB] bg-[#FAFAF9] p-6 text-center hover:border-[#111827] hover:bg-[#FFFFFF] disabled:opacity-60 transition-colors cursor-pointer"
                        >
                          <ImagePlus
                            className="mx-auto h-6 w-6 text-[#6B7280]"
                            aria-hidden="true"
                          />
                          <p className="mt-2 text-[13px] font-medium text-[#111827]">
                            {uploadingCover ? "Uploading image..." : "+ Add cover image"}
                          </p>
                          <p className="mt-0.5 text-[12px] text-[#6B7280]">
                            JPEG, PNG, WebP, or AVIF up to 4 MB
                          </p>
                        </button>
                      )}
                      {coverError && (
                        <p className="mt-1.5 text-[12px] text-[#991B1B]">
                          {coverError}
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                      <div>
                        <label
                          htmlFor="draft-region"
                          className="block text-[13px] font-medium text-[#111827]"
                        >
                          Region / desk (optional)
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
                          className="mt-2 w-full rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2 text-[14px] text-[#111827] focus:border-[#2563EB] focus:bg-[#FFFFFF] focus:outline-none disabled:opacity-75"
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="draft-topics"
                          className="block text-[13px] font-medium text-[#111827]"
                        >
                          Topics (comma-separated)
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
                          className="mt-2 w-full rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2 text-[14px] text-[#111827] focus:border-[#2563EB] focus:bg-[#FFFFFF] focus:outline-none disabled:opacity-75"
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
                        <p className="text-[13px] font-medium text-[#111827]">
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
                                className={`rounded-[6px] border px-3 py-1 text-[12px] transition-colors disabled:opacity-60 cursor-pointer ${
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
                  </section>
                )}

                {/* STEP 4: SOURCES, SEO & SUBMIT */}
                {activeStep === "publish" && (
                  <div className="space-y-6">
                    <section className="rounded-[12px] border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8 space-y-6">
                      <div className="border-b border-[#E5E7EB] pb-4">
                        <h2 className="font-serif text-[24px] font-medium text-[#111827]">
                          Sources &amp; SEO
                        </h2>
                        <p className="mt-1 text-[13px] text-[#6B7280]">
                          Cite primary institutions accurately and optionally customize search metadata.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                        <div>
                          <label
                            htmlFor="draft-source-name"
                            className="block text-[13px] font-medium text-[#111827]"
                          >
                            Primary source name (optional)
                          </label>
                          <input
                            id="draft-source-name"
                            type="text"
                            disabled={isReadOnly}
                            maxLength={160}
                            placeholder="e.g. NELFUND / Official Press Release"
                            value={sourceName}
                            onChange={(event) => {
                              setSourceName(event.target.value);
                              markDirty();
                            }}
                            className="mt-2 w-full rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2 text-[14px] text-[#111827] focus:border-[#2563EB] focus:bg-[#FFFFFF] focus:outline-none disabled:opacity-75"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="draft-source-url"
                            className="block text-[13px] font-medium text-[#111827]"
                          >
                            Primary source URL (optional)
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
                            className="mt-2 w-full rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2 text-[14px] text-[#111827] focus:border-[#2563EB] focus:bg-[#FFFFFF] focus:outline-none disabled:opacity-75"
                          />
                          {fieldErrors.sourceUrl && (
                            <p className="mt-1 text-[12px] text-[#991B1B]">
                              {fieldErrors.sourceUrl}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-4 border-t border-[#E5E7EB]">
                        <div>
                          <label
                            htmlFor="draft-seo-title"
                            className="block text-[13px] font-medium text-[#111827]"
                          >
                            SEO title (optional)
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
                            className="mt-2 w-full rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2 text-[14px] text-[#111827] focus:border-[#2563EB] focus:bg-[#FFFFFF] focus:outline-none disabled:opacity-75"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="draft-seo-description"
                            className="block text-[13px] font-medium text-[#111827]"
                          >
                            SEO description (optional)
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
                            className="mt-2 w-full rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2 text-[14px] text-[#111827] focus:border-[#2563EB] focus:bg-[#FFFFFF] focus:outline-none disabled:opacity-75"
                          />
                        </div>
                      </div>

                      {/* Readiness Checklist */}
                      <div className="rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] p-4 space-y-2.5">
                        <p className="text-[13px] font-medium text-[#111827]">
                          Submission checklist
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[12px]">
                          {checkpoints.slice(0, 3).map((item) => (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => selectStep(item.id)}
                              className="flex items-center gap-2 rounded-[6px] border border-[#E5E7EB] bg-[#FFFFFF] px-3 py-2 text-left hover:border-[#111827] cursor-pointer"
                            >
                              <CheckCircle2
                                className={`h-4 w-4 shrink-0 ${
                                  item.completed
                                    ? "text-[#16A34A]"
                                    : "text-[#9CA3AF]"
                                }`}
                                aria-hidden="true"
                              />
                              <span className="truncate font-medium text-[#111827]">
                                {item.label}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    </section>

                    {mode === "edit" &&
                      loadedDraft &&
                      (loadedDraft.canSubmit || loadedDraft.canResubmit) && (
                        <section className="rounded-[12px] border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8 space-y-4">
                          <div className="border-b border-[#E5E7EB] pb-4">
                            <h3 className="font-serif text-[22px] font-medium text-[#111827]">
                              {loadedDraft.canResubmit
                                ? "Resubmit revised draft"
                                : "Submit draft for review"}
                            </h3>
                            <p className="mt-1 text-[13px] text-[#6B7280]">
                              {loadedDraft.canResubmit
                                ? "Editors will review your updates while keeping prior feedback rounds."
                                : "Submitting moves your draft into the review queue and locks editing until reviewed."}
                            </p>
                          </div>

                          <div>
                            <label
                              htmlFor="writer-submission-note"
                              className="block text-[13px] font-medium text-[#111827]"
                            >
                              Note to editors (optional)
                            </label>
                            <textarea
                              id="writer-submission-note"
                              rows={3}
                              maxLength={500}
                              placeholder={
                                loadedDraft.canResubmit
                                  ? "Summarize updates made in response to feedback..."
                                  : "Add sourcing context or timing notes for reviewers..."
                              }
                              value={writerNote}
                              onChange={(event) => {
                                setWriterNote(event.target.value);
                                setWorkflowError(null);
                              }}
                              className="mt-2 w-full rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 py-2.5 text-[14px] text-[#111827] focus:border-[#2563EB] focus:bg-[#FFFFFF] focus:outline-none"
                            />
                            <p className="mt-1 text-right text-[12px] text-[#6B7280]">
                              {writerNote.length}/500
                            </p>
                          </div>

                          {workflowError && (
                            <div
                              role="alert"
                              className="rounded-[8px] border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#991B1B]"
                            >
                              {workflowError}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-4">
                            <p className="text-[12px] text-[#6B7280]">
                              Unsaved draft changes save automatically first.
                            </p>
                            <button
                              type="button"
                              disabled={
                                isSubmitting || workflowActionPending || isOffline
                              }
                              onClick={() => void handleWorkflowSubmit()}
                              className="inline-flex h-9 items-center gap-2 rounded-[8px] border border-[#2563EB] bg-[#2563EB] px-4 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#111827] hover:border-[#111827] disabled:opacity-50 transition-colors cursor-pointer"
                            >
                              <Send className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>
                                {workflowActionPending
                                  ? "Submitting..."
                                  : loadedDraft.canResubmit
                                    ? "Resubmit for review"
                                    : "Submit for review"}
                              </span>
                            </button>
                          </div>
                        </section>
                      )}
                  </div>
                )}

                {formError && (
                  <div
                    role="alert"
                    className="mt-4 rounded-[8px] border border-[#FECACA] bg-[#FEF2F2] px-4 py-3 text-[13px] text-[#991B1B]"
                  >
                    {formError}
                  </div>
                )}

                {/* Bottom Checkpoint Navigation */}
                <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] px-5 py-4">
                  <div>
                    {previousStep ? (
                      <button
                        type="button"
                        onClick={() => selectStep(previousStep)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[#E5E7EB] bg-[#FFFFFF] px-3.5 text-[13px] font-medium text-[#111827] hover:border-[#111827] transition-colors cursor-pointer"
                      >
                        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Previous</span>
                      </button>
                    ) : (
                      <span className="text-[12px] text-[#6B7280]">
                        {checkpoints[stepIndex]?.label ?? "Basics"}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {!isReadOnly && (
                      <button
                        type="submit"
                        disabled={
                          isSubmitting || workflowActionPending || isOffline
                        }
                        className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] px-3.5 text-[13px] font-medium text-[#111827] hover:border-[#111827] disabled:opacity-50 transition-colors cursor-pointer"
                      >
                        <Save className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          {isSubmitting
                            ? mode === "create"
                              ? "Creating..."
                              : "Saving..."
                            : mode === "create"
                              ? "Create draft"
                              : "Save draft"}
                        </span>
                      </button>
                    )}

                    {nextStep && nextStepMeta && (
                      <button
                        type="button"
                        onClick={() => selectStep(nextStep)}
                        className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-[#111827] bg-[#111827] px-4 text-[13px] font-medium text-[#FFFFFF] hover:bg-[#2563EB] hover:border-[#2563EB] transition-colors cursor-pointer"
                      >
                        <span>Next: {nextStepMeta.label}</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              </form>

              {mode === "edit" &&
                loadedDraft &&
                loadedDraft.reviews.length > 0 && (
                  <section className="rounded-[12px] border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8 space-y-4">
                    <div className="flex items-center gap-2 border-b border-[#E5E7EB] pb-3">
                      <History
                        className="h-4 w-4 text-[#111827]"
                        aria-hidden="true"
                      />
                      <h2 className="font-serif text-[22px] font-medium text-[#111827]">
                        Submission &amp; feedback history
                      </h2>
                    </div>

                    <div className="space-y-3">
                      {loadedDraft.reviews.map((rev) => (
                        <div
                          key={rev.id}
                          className="rounded-[8px] border border-[#E5E7EB] bg-[#FAFAF9] p-4 space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-[12px] font-semibold text-[#111827]">
                                Round #{rev.roundNumber}
                              </span>
                              <span className="rounded-[4px] border border-[#E5E7EB] bg-[#FFFFFF] px-2 py-0.5 text-[11px] font-medium capitalize text-[#4B5563]">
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
                                Your note:
                              </span>{" "}
                              {rev.writerNote}
                            </p>
                          )}

                          {rev.feedback && (
                            <div className="border-l-2 border-[#2563EB] bg-[#FFFFFF] px-3.5 py-2.5 text-[13px] text-[#111827]">
                              <p className="text-[12px] font-medium text-[#2563EB]">
                                Editorial feedback
                              </p>
                              <p className="mt-1 whitespace-pre-wrap">
                                {rev.feedback}
                              </p>
                            </div>
                          )}

                          {rev.reviewerName && (
                            <p className="text-[12px] text-[#6B7280]">
                              Reviewer: {rev.reviewerName}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </section>
                )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
