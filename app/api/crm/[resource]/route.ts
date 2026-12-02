import { apiError, created, ok } from "@/lib/server/api";
import { auditEntity, createResource, isCRMResource, listResource } from "@/lib/server/crm";
import { audit, auditSnapshot, requirePermission } from "@/lib/server/auth";
import { readPaging } from "@/lib/server/paging";

type Context = { params: Promise<{ resource: string }> };
const permissions = { clients: "nav.clients", drivers: "nav.drivers", vehicles: "nav.fleet", invoices: "nav.invoices", maintenance: "nav.maintenance" } as const;

export async function GET(request: Request, { params }: Context) {
  try {
    const { resource } = await params;
    if (!isCRMResource(resource)) return Response.json({ error: "Unknown CRM resource" }, { status: 404 });
    const actor = await requirePermission(permissions[resource]);
    const url = new URL(request.url);
    const paging = readPaging(url);
    const result = await listResource(resource, actor.organizationId, url.searchParams.get("q") ?? undefined, url.searchParams.get("status") ?? undefined, paging);
    return ok(paging && !Array.isArray(result) ? { ...result, page: paging.page, pageSize: paging.pageSize } : result);
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const { resource } = await params;
    if (!isCRMResource(resource)) return Response.json({ error: "Unknown CRM resource" }, { status: 404 });
    const actor = await requirePermission(permissions[resource]);
    const record = await createResource(resource, actor.organizationId, await request.json());
    await audit(actor, `${auditEntity[resource]}.created`, auditEntity[resource], record?.id, { record: auditSnapshot(record) });
    return created(record);
  } catch (error) { return apiError(error); }
}
