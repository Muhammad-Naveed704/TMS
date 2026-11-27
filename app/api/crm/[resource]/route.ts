import { apiError, created, ok } from "@/lib/server/api";
import { createResource, isCRMResource, listResource } from "@/lib/server/crm";
import { requirePermission } from "@/lib/server/auth";

type Context = { params: Promise<{ resource: string }> };
const permissions = { clients: "nav.clients", drivers: "nav.drivers", vehicles: "nav.fleet", invoices: "nav.invoices", maintenance: "nav.maintenance" } as const;

export async function GET(request: Request, { params }: Context) {
  try {
    const { resource } = await params;
    if (!isCRMResource(resource)) return Response.json({ error: "Unknown CRM resource" }, { status: 404 });
    const actor = await requirePermission(permissions[resource]);
    const url = new URL(request.url);
    return ok(await listResource(resource, actor.organizationId, url.searchParams.get("q") ?? undefined, url.searchParams.get("status") ?? undefined));
  } catch (error) { return apiError(error); }
}

export async function POST(request: Request, { params }: Context) {
  try {
    const { resource } = await params;
    if (!isCRMResource(resource)) return Response.json({ error: "Unknown CRM resource" }, { status: 404 });
    const actor = await requirePermission(permissions[resource]);
    return created(await createResource(resource, actor.organizationId, await request.json()));
  } catch (error) { return apiError(error); }
}
