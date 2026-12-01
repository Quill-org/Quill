interface FilterBarProps<T extends string> {
  options: readonly T[];
  selected: T;
  onSelect: (option: T) => void;
  ariaLabel: string;
}

export function FilterBar<T extends string>({
  options,
  selected,
  onSelect,
  ariaLabel,
}: FilterBarProps<T>) {
  return (
    <div
      className="flex flex-wrap items-center gap-2 border-b border-[#E5E7EB] pb-6"
      role="group"
      aria-label={ariaLabel}
    >
      {options.map((option) => {
        const active = selected === option;
        return (
          <button
            key={option}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(option)}
            className={`px-3.5 py-2 text-[13px] font-medium border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-1 ${
              active
                ? "border-[#111827] bg-[#111827] text-[#FFFFFF]"
                : "border-[#E5E7EB] bg-[#FFFFFF] text-[#6B7280] hover:border-[#111827] hover:text-[#111827]"
            }`}
          >
            {option}
          </button>
        );
      })}
    </div>
  );
}
