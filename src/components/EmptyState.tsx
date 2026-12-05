interface EmptyStateProps {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: EmptyStateProps) {
  return (
    <div className="mt-8 border border-[#E5E7EB] bg-[#FFFFFF] p-8 sm:p-10">
      <p className="font-serif text-[22px] font-medium text-[#111827]">
        {title}
      </p>
      <p className="mt-2 text-[14px] text-[#6B7280]">{description}</p>
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-5 inline-flex items-center border border-[#111827] bg-[#FFFFFF] px-4 py-2 text-[13px] font-medium text-[#111827] hover:border-[#2563EB] hover:text-[#2563EB] transition-colors"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}
