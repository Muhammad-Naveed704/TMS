import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { auditEntity, deleteResource, getListRow, getResourceRow, isCRMResource, updateResource } from "@/lib/server/crm";
import { audit, auditSnapshot, changedFields, requirePermission } from "@/lib/server/auth";

type Context = { params: Promise<{ resource: string; id: string }> };
const permissions = { clients: "nav.clients", drivers: "nav.drivers", vehicles: "nav.fleet", invoices: "nav.invoices", maintenance: "nav.maintenance" } as const;

/** One record as the list shows it (used to reopen a view / edit page after refresh). */
export async function GET(_request: Request, { params }: Context) {
  try {
    const { resource, id } = await params;
    if (!isCRMResource(resource)) return Response.json({ error: "Unknown CRM resource" }, { status: 404 });
    const actor = await requirePermission(permissions[resource]);
    const row = await getListRow(resource, actor.organizationId, z.uuid().parse(id));
    return row ? ok(row) : Response.json({ error: "Record not found" }, { status: 404 });
  } catch (error) { return apiError(error); }
}

export async function PATCH(request: Request, { params }: Context) {
  try {
    const { resource, id } = await params;
    if (!isCRMResource(resource)) return Response.json({ error: "Unknown CRM resource" }, { status: 404 });
    const actor = await requirePermission(permissions[resource]);
    const before = await getResourceRow(resource, actor.organizationId, id);
    const record = await updateResource(resource, actor.organizationId, id, await request.json());
    if (record) {
      const changes = changedFields(before, record);
      // Status changes on invoices (sent, void …) get their own action so they are easy to find.
      const action = resource === "invoices" && changes.status ? `invoice.${String(changes.status.to)}` : `${auditEntity[resource]}.updated`;
      if (Object.keys(changes).length) await audit(actor, action, auditEntity[resource], id, { changes });
    }
    return record ? ok(record) : Response.json({ error: "Record not found" }, { status: 404 });
  } catch (error) { return apiError(error); }
}

export async function DELETE(request: Request, { params }: Context) {
  try {
    const { resource, id } = await params;
    if (!isCRMResource(resource)) return Response.json({ error: "Unknown CRM resource" }, { status: 404 });
    const actor = await requirePermission(permissions[resource]);
    const before = await getResourceRow(resource, actor.organizationId, id);
    const archiveId = await deleteResource(resource, actor.organizationId, id, actor.id);
    if (!archiveId) return Response.json({ error: "Record not found" }, { status: 404 });
    await audit(actor, `${auditEntity[resource]}.archived`, auditEntity[resource], id, { archive_id: archiveId, record: auditSnapshot(before) });
    return ok({ success: true, archive_id: archiveId });
  } catch (error) { return apiError(error); }
}
