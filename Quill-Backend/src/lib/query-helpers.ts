export const DEFAULT_PAGE_SIZE = 24;
export const MAX_PAGE_SIZE = 50;
export const CLOSING_SOON_DAYS = 10;

export function normalizePagination(
  rawPage?: number,
  rawPageSize?: number
): { page: number; pageSize: number; offset: number } {
  const page =
    typeof rawPage === "number" && Number.isFinite(rawPage)
      ? Math.max(1, Math.floor(rawPage))
      : 1;
  const pageSize =
    typeof rawPageSize === "number" && Number.isFinite(rawPageSize)
      ? Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(rawPageSize)))
      : DEFAULT_PAGE_SIZE;

  return {
    page,
    pageSize,
    offset: (page - 1) * pageSize,
  };
}

export function computePaginationMeta(
  page: number,
  pageSize: number,
  total: number
) {
  return {
    page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize),
  };
}

export function getClosingSoonCutoff(now: Date = new Date()): Date {
  return new Date(now.getTime() + CLOSING_SOON_DAYS * 24 * 60 * 60 * 1000);
}
