import { apiError, ok } from "@/lib/server/api";
import { ARCHIVE, listArchive } from "@/lib/server/archive";
import { requirePermission } from "@/lib/server/auth";
import { readPaging } from "@/lib/server/paging";

/** Deleted records that can still be restored: ?entity=&q=&page=&pageSize= */
export async function GET(request: Request) {
  try {
    const user = await requirePermission("archive.manage");
    const url = new URL(request.url);
    const paging = readPaging(url, 25) ?? { page: 1, pageSize: 25, limit: 25, offset: 0 };
    const result = await listArchive(user.organizationId, {
      entity: url.searchParams.get("entity"),
      q: url.searchParams.get("q")?.trim() || null,
      limit: paging.limit,
      offset: paging.offset,
    });
    return ok({ ...result, page: paging.page, pageSize: paging.pageSize, entities: Object.keys(ARCHIVE) });
  } catch (error) { return apiError(error); }
}
