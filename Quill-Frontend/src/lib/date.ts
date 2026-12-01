const MONTHS: Record<string, string> = {
  january: "01",
  february: "02",
  march: "03",
  april: "04",
  may: "05",
  june: "06",
  july: "07",
  august: "08",
  september: "09",
  october: "10",
  november: "11",
  december: "12",
};

/**
 * Converts a display date (e.g. "November 28, 2026") or ISO date string
 * into an HTML5-valid YYYY-MM-DD dateTime value without timezone drift.
 */
export function toIsoDateString(value: string): string | undefined {
  const trimmed = value.trim();
  const isoMatch = /^(\d{4}-\d{2}-\d{2})/.exec(trimmed);
  if (isoMatch) {
    return isoMatch[1];
  }

  const longDateMatch = /^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/.exec(trimmed);
  if (!longDateMatch) {
    return undefined;
  }

  const month = MONTHS[longDateMatch[1].toLowerCase()];
  if (!month) {
    return undefined;
  }

  const day = longDateMatch[2].padStart(2, "0");
  const year = longDateMatch[3];
  return `${year}-${month}-${day}`;
}
