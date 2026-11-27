import { apiError, ok } from "@/lib/server/api";
import { requirePermission } from "@/lib/server/auth";
import { db } from "@/lib/server/db";

export async function GET(){try{const user=await requirePermission("audit.view");const result=await db().query(`SELECT a.id,a.action,a.entity_type,a.entity_id,a.metadata,a.created_at,u.name AS actor_name,u.email AS actor_email FROM audit_logs a LEFT JOIN users u ON u.id=a.actor_user_id WHERE a.organization_id=$1 ORDER BY a.created_at DESC LIMIT 100`,[user.organizationId]);return ok(result.rows);}catch(error){return apiError(error);}}
