import { z } from "zod";
import { apiError, created, ok } from "@/lib/server/api";
import { audit, requirePermission } from "@/lib/server/auth";
import { db, transaction } from "@/lib/server/db";

const schema = z.object({ code: z.string().trim().regex(/^[a-z][a-z0-9_]{2,39}$/), name: z.string().trim().min(2).max(80), description: z.string().trim().max(300).optional().nullable(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).default("#0f5448"), permission_ids: z.array(z.uuid()).default([]) });

export async function GET() {
  try { const actor = await requirePermission("roles.manage"); const result = await db().query(`SELECT r.*,
    COALESCE(jsonb_agg(DISTINCT jsonb_build_object('id',p.id,'code',p.code,'name',p.name,'module',p.module)) FILTER (WHERE p.id IS NOT NULL),'[]'::jsonb) AS permissions,
    COUNT(DISTINCT ur.user_id)::int AS user_count
    FROM roles r LEFT JOIN role_permissions rp ON rp.role_id=r.id LEFT JOIN permissions p ON p.id=rp.permission_id LEFT JOIN user_roles ur ON ur.role_id=r.id
    WHERE r.organization_id=$1 GROUP BY r.id ORDER BY r.is_system DESC,r.name`, [actor.organizationId]); return ok(result.rows); } catch (error) { return apiError(error); }
}

export async function POST(request: Request) {
  try { const actor = await requirePermission("roles.manage"); const input=schema.parse(await request.json()); const role=await transaction(async(client)=>{ const result=await client.query("INSERT INTO roles (organization_id,code,name,description,color) VALUES ($1,$2,$3,$4,$5) RETURNING *",[actor.organizationId,input.code,input.name,input.description,input.color]); for(const permissionId of input.permission_ids) await client.query("INSERT INTO role_permissions (role_id,permission_id) SELECT $1,id FROM permissions WHERE id=$2",[result.rows[0].id,permissionId]); return result.rows[0]; }); await audit(actor,"role.created","role",role.id,{permissions:input.permission_ids}); return created(role); } catch(error){return apiError(error);}
}
