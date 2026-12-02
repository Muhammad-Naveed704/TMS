import { z } from "zod";
import { apiError, HttpError, ok } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/auth";
import { transaction } from "@/lib/server/db";

const documentFields = {
  "Driving license": { table: "drivers", column: "license_expires_on" },
  Insurance: { table: "vehicles", column: "insurance_expires_on" },
  "Fitness certificate": { table: "vehicles", column: "fitness_expires_on" },
  "Scheduled service": { table: "vehicles", column: "next_service_on" },
} as const;

const schema = z.object({
  entity_id: z.uuid(),
  document_type: z.enum(["Driving license", "Insurance", "Fitness certificate", "Scheduled service"]),
  expires_on: z.iso.date(),
});

export async function PATCH(request: Request) {
  try {
    const actor = await requirePermission("nav.compliance");
    const input = schema.parse(await request.json());
    const { table, column } = documentFields[input.document_type];
    const updated = await transaction(async (client) => {
      const result = await client.query(
        `UPDATE ${table} SET ${column} = $1::date
         WHERE id = $2 AND organization_id = $3 AND ${column} IS NOT NULL
         RETURNING ${column} AS expires_on`,
        [input.expires_on, input.entity_id, actor.organizationId],
      );
      if (!result.rowCount) throw new HttpError("Document not found", 404);
      await client.query(
        `INSERT INTO audit_logs (organization_id, actor_user_id, action, entity_type, entity_id, metadata)
         VALUES ($1, $2, 'document.updated', 'document', $3, $4)`,
        [actor.organizationId, actor.id, input.entity_id, JSON.stringify(input)],
      );
      return result.rows[0];
    });
    return ok(updated);
  } catch (error) {
    return apiError(error);
  }
}
