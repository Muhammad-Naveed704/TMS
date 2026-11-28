import "server-only";

/** Reads `?page=&pageSize=` (1-based). Returns null when the caller did not ask for paging. */
export function readPaging(url: URL, defaultSize = 10) {
  if (!url.searchParams.has("page")) return null;
  const page = Math.max(1, Math.floor(Number(url.searchParams.get("page")) || 1));
  const pageSize = Math.min(200, Math.max(5, Math.floor(Number(url.searchParams.get("pageSize")) || defaultSize)));
  return { page, pageSize, limit: pageSize, offset: (page - 1) * pageSize };
}
