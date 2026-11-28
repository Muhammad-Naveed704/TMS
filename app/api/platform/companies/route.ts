import { z } from "zod";
import { apiError, created, HttpError, ok } from "@/lib/server/api";
import { db, transaction } from "@/lib/server/db";
import { platformAudit, requirePlatformAdmin } from "@/lib/server/platform-auth";
import { provisionCompany, RESERVED_SLUGS, temporaryPassword } from "@/lib/server/tenants";

/** Stats per company used by the list and detail views. */
const companyStatsSql = `
  SELECT o.id, o.name, o.slug, o.status, o.plan, o.contact_email, o.notes, o.timezone, o.currency, o.created_at,
    (SELECT COUNT(*) FROM users u WHERE u.organization_id = o.id)::int AS users,
    (SELECT COUNT(*) FROM users u WHERE u.organization_id = o.id AND u.status = 'active')::int AS active_users,
    (SELECT COUNT(*) FROM vehicles v WHERE v.organization_id = o.id)::int AS vehicles,
    (SELECT COUNT(*) FROM drivers d WHERE d.organization_id = o.id)::int AS drivers,
    (SELECT COUNT(*) FROM shipments s WHERE s.organization_id = o.id)::int AS shipments,
    (SELECT COUNT(*) FROM shipments s WHERE s.organization_id = o.id AND s.created_at >= now() - interval '30 days')::int AS shipments_30d,
    (SELECT MAX(u.last_login_at) FROM users u WHERE u.organization_id = o.id) AS last_login_at
  FROM organizations o`;

const createSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z.string().trim().toLowerCase().regex(/^[a-z][a-z0-9-]{1,38}[a-z0-9]$/, "Use 3–40 lowercase letters, numbers or hyphens, starting with a letter"),
  plan: z.enum(["trial", "standard", "enterprise"]).default("standard"),
  contact_email: z.email().optional().nullable(),
  timezone: z.string().trim().max(60).default("Asia/Karachi"),
  currency: z.string().trim().length(3).default("PKR"),
  admin_name: z.string().trim().min(2).max(120),
  admin_email: z.email(),
  admin_password: z.string().min(10).max(200).optional(),
});

export async function GET() {
  try {
    await requirePlatformAdmin();
    const result = await db().query(`${companyStatsSql} ORDER BY o.created_at DESC`);
    return ok(result.rows);
  } catch (error) { return apiError(error); }
}

/** Create a company (tenant) with starter roles and its first Super Admin. Returns the one-time password. */
export async function POST(request: Request) {
  try {
    const admin = await requirePlatformAdmin();
    const input = createSchema.parse(await request.json());
    if (RESERVED_SLUGS.has(input.slug)) throw new HttpError(`“${input.slug}” is reserved — choose another subdomain`, 422);
    const taken = await db().query("SELECT 1 FROM organizations WHERE slug = $1", [input.slug]);
    if (taken.rowCount) throw new HttpError(`The subdomain “${input.slug}” is already used by another company`);
    const password = input.admin_password ?? temporaryPassword();
    const result = await transaction((client) => provisionCompany(client, { ...input, admin_password: password }));
    await platformAudit(admin, "company.created", result.organization.id, { name: input.name, slug: input.slug, admin_email: input.admin_email });
    return created({ company: result.organization, admin: result.admin, temporary_password: password });
  } catch (error) { return apiError(error); }
}
