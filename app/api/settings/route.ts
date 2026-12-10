import { z } from "zod";
import { apiError, ok } from "@/lib/server/api";
import { audit, requireAnyPermission, requirePermission } from "@/lib/server/auth";
import { db } from "@/lib/server/db";

/** The public-link signing key is managed only by /api/settings/public-documents. */
const PRIVATE_SETTINGS = ["public_documents_key", "public_documents", "public_documents_kinds", "public_documents_changed_at"];
function hidePrivate<T extends { settings?: unknown }>(row: T): T {
  if (!row?.settings || typeof row.settings !== "object") return row;
  const settings = { ...(row.settings as Record<string, unknown>) };
  delete settings.public_documents_key;
  return { ...row, settings };
}

const schema=z.object({name:z.string().trim().min(2).max(120).optional(),business_id:z.string().trim().max(80).optional().nullable(),operations_email:z.email().optional().nullable(),timezone:z.string().trim().max(80).optional(),currency:z.string().length(3).optional(),distance_unit:z.enum(["km","mi"]).optional(),address:z.string().trim().max(300).optional().nullable(),phone:z.string().trim().max(60).optional().nullable(),ntn:z.string().trim().max(40).optional().nullable(),strn:z.string().trim().max(40).optional().nullable(),settings:z.record(z.string(),z.unknown()).optional()});
export async function GET(){try{const actor=await requireAnyPermission(["settings.manage","users.manage","roles.manage","audit.view"]);const result=await db().query("SELECT id,name,slug,business_id,operations_email,timezone,currency,distance_unit,address,phone,ntn,strn,settings FROM organizations WHERE id=$1",[actor.organizationId]);return ok(hidePrivate(result.rows[0]));}catch(error){return apiError(error);}}
export async function PATCH(request:Request){try{const actor=await requirePermission("settings.manage");const input=schema.parse(await request.json());if(input.settings){input.settings=Object.fromEntries(Object.entries(input.settings).filter(([key])=>!PRIVATE_SETTINGS.includes(key)));if(!Object.keys(input.settings).length)delete input.settings;}const entries=Object.entries(input);if(!entries.length)return Response.json({error:"No settings supplied"},{status:422});const values=entries.map(([,value])=>value);const assignments=entries.map(([key],index)=>key==="settings"?`settings=settings || $${index+1}::jsonb`:`${key}=$${index+1}`);values.push(actor.organizationId);const result=await db().query(`UPDATE organizations SET ${assignments.join(",")} WHERE id=$${values.length} RETURNING id,name,slug,business_id,operations_email,timezone,currency,distance_unit,address,phone,ntn,strn,settings`,values);await audit(actor,"settings.updated","organization",actor.organizationId,{fields:Object.keys(input)});return ok(hidePrivate(result.rows[0]));}catch(error){return apiError(error);}}
