interface LoadingStateProps {
  message?: string;
}

export function LoadingState({
  message = "Loading editorial content...",
}: LoadingStateProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8"
    >
      <p className="text-[14px] text-[#6B7280]">{message}</p>
    </div>
  );
}

interface ErrorStateProps {
  title?: string;
  message?: string;
  onRetry?: () => void;
  retryLabel?: string;
}

export function ErrorState({
  title = "Unable to load content",
  message = "Something went wrong while retrieving this information.",
  onRetry,
  retryLabel = "Try again",
}: ErrorStateProps) {
  return (
    <div
      role="alert"
      className="border border-[#E5E7EB] bg-[#FFFFFF] p-6 sm:p-8"
    >
      <p className="font-serif text-[22px] font-medium text-[#111827]">
        {title}
      </p>
      <p className="mt-2 text-[14px] text-[#6B7280]">{message}</p>
      {onRetry && (
        <button
          type="button"
          onClick={onRetry}
          className="mt-5 inline-flex items-center border border-[#111827] bg-[#FFFFFF] px-4 py-2 text-[13px] font-medium text-[#111827] hover:border-[#2563EB] hover:text-[#2563EB] transition-colors"
        >
          {retryLabel}
        </button>
      )}
    </div>
  );
}
