import { apiError, ok } from "@/lib/server/api";
import { deleteResource, isCRMResource, updateResource } from "@/lib/server/crm";
import { requirePermission } from "@/lib/server/auth";

type Context = { params: Promise<{ resource: string; id: string }> };
const permissions = { clients: "nav.clients", drivers: "nav.drivers", vehicles: "nav.fleet", invoices: "nav.invoices", maintenance: "nav.maintenance" } as const;

export async function PATCH(request: Request, { params }: Context) {
  try {
    const { resource, id } = await params;
    if (!isCRMResource(resource)) return Response.json({ error: "Unknown CRM resource" }, { status: 404 });
    const actor = await requirePermission(permissions[resource]);
    const record = await updateResource(resource, actor.organizationId, id, await request.json());
    return record ? ok(record) : Response.json({ error: "Record not found" }, { status: 404 });
  } catch (error) { return apiError(error); }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    const { resource, id } = await params;
    if (!isCRMResource(resource)) return Response.json({ error: "Unknown CRM resource" }, { status: 404 });
    const actor = await requirePermission(permissions[resource]);
    return (await deleteResource(resource, actor.organizationId, id))
      ? Response.json({ success: true })
      : Response.json({ error: "Record not found" }, { status: 404 });
  } catch (error) { return apiError(error); }
}
