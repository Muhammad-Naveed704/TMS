import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { db } from "./db";
import { getBiltyData, getInvoiceData } from "./print-data";

/**
 * Public document links (QR on bilty, invoice and payment receipt).
 *
 * A link is /d/<token>. The token is the document type + id, signed with a random key kept
 * per company (organizations.settings.public_documents_key). Nobody can guess or change a token,
 * links only work while the company has the switch on, and "Make new links" changes the key
 * so every QR printed earlier stops working.
 */
export type PublicDocType = "bilty" | "invoice";
const TYPE_CODE: Record<PublicDocType, string> = { bilty: "b", invoice: "i" };
const CODE_TYPE: Record<string, PublicDocType> = { b: "bilty", i: "invoice" };
const TOKEN = /^([bi])([0-9a-f]{32})-([A-Za-z0-9_-]{22})$/;
const KEY = "public_documents_key";
const ENABLED = "public_documents";

type OrgSettings = Record<string, unknown> | null;
const enabled = (settings: OrgSettings) => settings?.[ENABLED] === true && typeof settings?.[KEY] === "string" && String(settings[KEY]).length >= 32;

/** Each document type can be shown or hidden on its own (Settings switches). New types start shown. */
export const PUBLIC_KINDS = ["bilty", "invoice", "receipt"] as const;
export type PublicKind = (typeof PUBLIC_KINDS)[number];
const KINDS = "public_documents_kinds";
function kindMap(settings: OrgSettings): Record<PublicKind, boolean> {
  const raw = settings?.[KINDS]; const saved = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  return Object.fromEntries(PUBLIC_KINDS.map((kind) => [kind, saved[kind] !== false])) as Record<PublicKind, boolean>;
}
/** Document types shown publicly right now (none when the main switch is off). */
const shownKinds = (settings: OrgSettings) => (enabled(settings) ? PUBLIC_KINDS.filter((kind) => kindMap(settings)[kind]) : []);
/** An invoice link serves the invoice and its payment receipt (the receipt QR uses the invoice link). */
const tokenWorks = (type: PublicDocType, kinds: PublicKind[]) => (type === "bilty" ? kinds.includes("bilty") : kinds.includes("invoice") || kinds.includes("receipt"));

function signature(key: string, type: PublicDocType, id: string) {
  return createHmac("sha256", key).update(`fp-doc:${type}:${id.toLowerCase()}`).digest().subarray(0, 16).toString("base64url");
}
export function makeToken(key: string, type: PublicDocType, id: string) {
  return `${TYPE_CODE[type]}${id.replace(/-/g, "").toLowerCase()}-${signature(key, type, id)}`;
}
const uuidFrom = (hex: string) => `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;

async function orgSettings(organizationId: string) {
  const result = await db().query<{ settings: OrgSettings }>("SELECT settings FROM organizations WHERE id = $1", [organizationId]);
  return result.rows[0]?.settings ?? null;
}

/** Status for the Settings switch (never exposes the key). */
export async function publicDocumentsStatus(organizationId: string) {
  const settings = await orgSettings(organizationId);
  return { enabled: enabled(settings), kinds: kindMap(settings), changed_at: (settings?.public_documents_changed_at as string | undefined) ?? null };
}

/** Turns public links on/off. `renew` makes a new key, so all QR codes printed before stop working. */
export async function setPublicDocuments(organizationId: string, change: { enabled?: boolean; renew?: boolean; kinds?: Partial<Record<PublicKind, boolean>> }) {
  const settings = await orgSettings(organizationId);
  const renew = Boolean(change.renew);
  const patch: Record<string, unknown> = { public_documents_changed_at: new Date().toISOString() };
  if (change.enabled !== undefined) patch[ENABLED] = change.enabled;
  if (change.kinds) patch[KINDS] = { ...kindMap(settings), ...change.kinds };
  if (renew || typeof settings?.[KEY] !== "string") patch[KEY] = randomBytes(32).toString("hex");
  await db().query("UPDATE organizations SET settings = COALESCE(settings, '{}'::jsonb) || $1::jsonb WHERE id = $2", [JSON.stringify(patch), organizationId]);
  return publicDocumentsStatus(organizationId);
}

/**
 * Link for a document's QR plus the types shown online, or nulls when this type is not shared
 * (main switch off, or its own switch off).
 */
export async function publicTokenFor(organizationId: string, type: PublicDocType, id: string) {
  const settings = await orgSettings(organizationId);
  const kinds = shownKinds(settings);
  return tokenWorks(type, kinds) ? { public_token: makeToken(String(settings![KEY]), type, id), public_kinds: kinds } : { public_token: null, public_kinds: [] as PublicKind[] };
}

/** Checks a token; returns the document it points to or why it does not work. */
async function resolve(token: string): Promise<{ ok: true; type: PublicDocType; id: string; organizationId: string; key: string; kinds: PublicKind[] } | { ok: false; reason: "invalid" | "disabled" }> {
  const match = TOKEN.exec(token);
  if (!match) return { ok: false, reason: "invalid" };
  const type = CODE_TYPE[match[1]]; const id = uuidFrom(match[2]);
  const table = type === "bilty" ? "shipments" : "invoices";
  const found = await db().query<{ organization_id: string; settings: OrgSettings }>(
    `SELECT d.organization_id, o.settings FROM ${table} d JOIN organizations o ON o.id = d.organization_id WHERE d.id = $1`, [id],
  );
  const row = found.rows[0];
  if (!row) return { ok: false, reason: "invalid" };
  const key = row.settings?.[KEY];
  if (typeof key !== "string") return { ok: false, reason: "invalid" };
  const expected = Buffer.from(signature(key, type, id)); const given = Buffer.from(match[3]);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { ok: false, reason: "invalid" };
  const kinds = shownKinds(row.settings);
  if (!tokenWorks(type, kinds)) return { ok: false, reason: "disabled" };
  return { ok: true, type, id, organizationId: row.organization_id, key, kinds };
}

/** Shows only the last digits of an account number / IBAN / licence on public pages. */
const mask = (value: unknown) => {
  if (value === null || value === undefined || value === "") return value ?? null;
  const text = String(value); return text.length <= 4 ? "••••" : `•••• ${text.slice(-4)}`;
};
const LIMIT = 40;

/**
 * Everything linked to the scanned document: the bilty, the invoices it is billed on, the other
 * bilties on those invoices, and the payments received. Private details are masked.
 */
export async function publicBundle(token: string) {
  const found = await resolve(token);
  if (!found.ok) return { ok: false as const, reason: found.reason };
  const { organizationId: org, key, kinds } = found;
  const showBilties = kinds.includes("bilty");

  const shipmentIds = new Set<string>(); const invoiceIds = new Set<string>();
  if (found.type === "bilty") {
    shipmentIds.add(found.id);
    const invoices = await db().query<{ id: string }>(
      `SELECT DISTINCT i.id, i.issued_on FROM invoices i
       WHERE i.organization_id = $1 AND i.status <> 'void'
         AND (i.shipment_id = $2 OR EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.invoice_id = i.id AND ii.shipment_id = $2))
       ORDER BY i.issued_on DESC LIMIT ${LIMIT}`, [org, found.id]);
    invoices.rows.forEach((row) => invoiceIds.add(row.id));
  } else invoiceIds.add(found.id);

  const invoices = [];
  for (const id of invoiceIds) {
    const invoice = await getInvoiceData(org, id);
    if (!invoice) continue;
    if (showBilties) invoice.items.forEach((item) => { if (shipmentIds.size < LIMIT) shipmentIds.add(String(item.shipment_id)); });
    // Only send fields used by the public sheets. Hidden invoice lines and payment metadata
    // must not remain accessible in the serialized page payload when only receipts are shared.
    const showInvoice = kinds.includes("invoice");
    const showReceipt = kinds.includes("receipt") && Number(invoice.amount_paid ?? (invoice.status === "paid" ? invoice.total_amount : 0)) > 0;
    if (!showInvoice && !showReceipt) continue;
    invoices.push({
      id: invoice.id, invoice_number: invoice.invoice_number,
      subtotal: invoice.subtotal, tax_amount: invoice.tax_amount, total_amount: invoice.total_amount,
      amount_paid: invoice.amount_paid, balance: invoice.balance, status: invoice.status,
      issued_on: invoice.issued_on, due_on: invoice.due_on, paid_at: invoice.paid_at,
      payment_bank_name: invoice.payment_bank_name,
      payer_account_number: mask(invoice.payer_account_number), payer_iban: mask(invoice.payer_iban),
      payment_reference: mask(invoice.payment_reference),
      items: showInvoice ? invoice.items : [],
      client_name: invoice.client_name, client_code: invoice.client_code,
      client_contact: invoice.client_contact, client_phone: invoice.client_phone,
      client_email: invoice.client_email, payment_terms_days: invoice.payment_terms_days,
      company_name: invoice.company_name, company_address: invoice.company_address,
      company_phone: invoice.company_phone, company_email: invoice.company_email,
      company_ntn: invoice.company_ntn, company_strn: invoice.company_strn,
      payments: showReceipt ? invoice.payments.map((p) => ({ id: p.id, receipt_number: p.receipt_number, amount: p.amount, paid_at: p.paid_at, method: p.method, bank_name: p.bank_name, reference: mask(p.reference) })) : [],
      has_payment_receipt: false, // proof images stay private
      public_token: makeToken(key, "invoice", id), public_kinds: kinds,
    });
  }
  const bilties = [];
  for (const id of showBilties ? shipmentIds : []) {
    const bilty = await getBiltyData(org, id);
    if (!bilty) continue;
    bilties.push({ ...bilty, driver_license: mask(bilty.driver_license), public_token: makeToken(key, "bilty", id), public_kinds: kinds });
  }
  const company = (bilties[0] ?? invoices[0]) as Record<string, unknown> | undefined;
  return {
    ok: true as const,
    focus: { type: found.type, id: found.id },
    kinds,
    company: company ? { name: company.company_name, address: company.company_address, phone: company.company_phone, email: company.company_email } : null,
    bilties, invoices,
  };
}
