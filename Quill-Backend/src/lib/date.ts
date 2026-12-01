const dateFormatter = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function toIsoDateString(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export function formatDisplayDate(value: Date | string | null | undefined): string {
  if (!value) return "Undated";
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "Undated";
  return dateFormatter.format(date);
}

export function getDaysUntil(value: Date | string | null | undefined): number | null {
  if (!value) return null;
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return null;
  const diffMs = date.getTime() - Date.now();
  return Math.ceil(diffMs / (1000 * 60 * 60 * 24));
}

export function isPastDeadline(value: Date | string | null | undefined): boolean {
  if (!value) return false;
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return false;
  return date.getTime() < Date.now();
}

export function formatDeadlineLabel(
  deadlineType: "fixed" | "rolling" | "ongoing",
  deadlineAt: Date | string | null | undefined
): string {
  if (deadlineType === "rolling") return "Rolling admissions";
  if (deadlineType === "ongoing") return "Ongoing";
  if (!deadlineAt) return "Deadline TBA";

  const days = getDaysUntil(deadlineAt);
  const formatted = formatDisplayDate(deadlineAt);

  if (days === null) return formatted;
  if (days < 0) return `Closed ${formatted}`;
  if (days === 0) return `Closes today (${formatted})`;
  if (days === 1) return `1 day left (${formatted})`;
  if (days <= 14) return `${days} days left (${formatted})`;
  return `Closes ${formatted}`;
}
