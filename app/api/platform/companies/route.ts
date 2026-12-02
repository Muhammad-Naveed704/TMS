import { z } from "zod";
import { apiError, created, HttpError, ok } from "@/lib/server/api";
import { db, transaction } from "@/lib/server/db";
import { platformAudit, requirePlatformAdmin } from "@/lib/server/platform-auth";
import { appUrl } from "@/lib/server/mailer";
import { ensureOwnerUser } from "@/lib/server/owner";
import { DEFAULT_ADMIN_PASSWORD, provisionCompany, RESERVED_SLUGS } from "@/lib/server/tenants";
import { sendWelcomeMail } from "@/lib/server/welcome-mail";

/** Stats per company used by the list and detail views. */
const companyStatsSql = `
  SELECT o.id, o.name, o.slug, o.status, o.plan, o.contact_email, o.notes, o.timezone, o.currency, o.created_at,
    (SELECT COUNT(*) FROM users u WHERE u.organization_id = o.id AND u.platform_admin_id IS NULL)::int AS users,
    (SELECT COUNT(*) FROM users u WHERE u.organization_id = o.id AND u.platform_admin_id IS NULL AND u.status = 'active')::int AS active_users,
    (SELECT COUNT(*) FROM vehicles v WHERE v.organization_id = o.id)::int AS vehicles,
    (SELECT COUNT(*) FROM drivers d WHERE d.organization_id = o.id)::int AS drivers,
    (SELECT COUNT(*) FROM shipments s WHERE s.organization_id = o.id)::int AS shipments,
    (SELECT COUNT(*) FROM shipments s WHERE s.organization_id = o.id AND s.created_at >= now() - interval '30 days')::int AS shipments_30d,
    (SELECT MAX(u.last_login_at) FROM users u WHERE u.organization_id = o.id AND u.platform_admin_id IS NULL) AS last_login_at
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

/**
 * Create a company with its starter roles, its Company Admin (L1, first password Admin@123 unless one is given) and the
 * owner as hidden L0 user. The admin gets a welcome email with the sign-in details.
 */
export async function POST(request: Request) {
  try {
    const admin = await requirePlatformAdmin();
    const input = createSchema.parse(await request.json());
    if (RESERVED_SLUGS.has(input.slug)) throw new HttpError(`“${input.slug}” is reserved — choose another subdomain`, 422);
    const taken = await db().query("SELECT 1 FROM organizations WHERE slug = $1", [input.slug]);
    if (taken.rowCount) throw new HttpError(`The subdomain “${input.slug}” is already used by another company`);
    const password = input.admin_password ?? DEFAULT_ADMIN_PASSWORD;
    const result = await transaction(async (client) => {
      const provisioned = await provisionCompany(client, { ...input, admin_password: password });
      await ensureOwnerUser(client, provisioned.organization.id, admin);
      return provisioned;
    });
    const email = await sendWelcomeMail({ to: result.admin.email, name: result.admin.name, company: result.organization.name, loginUrl: `${appUrl(request)}/login`, password });
    await platformAudit(admin, "company.created", result.organization.id, { name: input.name, slug: input.slug, admin_email: input.admin_email, welcome_email: email.sent ? "sent" : email.dev ? "printed (no email key)" : `failed: ${email.error}` });
    return created({ company: result.organization, admin: result.admin, temporary_password: password, email });
  } catch (error) { return apiError(error); }
}
