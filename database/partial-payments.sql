-- Part payments (qiston mein ada'igi): an invoice can be paid in several instalments.
-- Safe to run more than once. Only adds things; existing data is copied, never changed or deleted.

CREATE TABLE IF NOT EXISTS invoice_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  invoice_id uuid NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  client_id uuid NOT NULL REFERENCES clients(id),
  receipt_number text NOT NULL,
  amount numeric(14,2) NOT NULL CHECK (amount > 0),
  paid_at timestamptz NOT NULL,
  method text CHECK (method IS NULL OR method IN ('cash', 'bank', 'cheque', 'online')),
  bank_name text,
  account_number text,
  iban text,
  reference text,
  notes text,
  proof_file_name text,
  proof_mime_type text CHECK (proof_mime_type IS NULL OR proof_mime_type IN ('application/pdf', 'image/jpeg', 'image/png')),
  proof_data bytea,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (organization_id, receipt_number)
);
CREATE INDEX IF NOT EXISTS idx_invoice_payments_invoice ON invoice_payments (invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoice_payments_client ON invoice_payments (organization_id, client_id, paid_at);

-- Money received so far on the invoice (kept equal to the sum of its payments by the app).
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS amount_paid numeric(14,2) NOT NULL DEFAULT 0;

-- Backfill: every invoice already marked paid gets one payment for its full total,
-- with the bank details and proof file that were saved on the invoice.
INSERT INTO invoice_payments (organization_id, invoice_id, client_id, receipt_number, amount, paid_at, method,
  bank_name, account_number, iban, reference, proof_file_name, proof_mime_type, proof_data)
SELECT i.organization_id, i.id, i.client_id, 'RCPT-' || i.invoice_number, i.total_amount, COALESCE(i.paid_at, i.updated_at),
  CASE WHEN COALESCE(i.payment_bank_name, i.payer_account_number, i.payer_iban) IS NOT NULL THEN 'bank' END,
  i.payment_bank_name, i.payer_account_number, i.payer_iban, i.payment_reference, r.file_name, r.mime_type, r.file_data
FROM invoices i
LEFT JOIN invoice_payment_receipts r ON r.invoice_id = i.id
WHERE i.status = 'paid' AND i.total_amount > 0
  AND NOT EXISTS (SELECT 1 FROM invoice_payments p WHERE p.invoice_id = i.id)
ON CONFLICT (organization_id, receipt_number) DO NOTHING;

UPDATE invoices i SET amount_paid = x.paid
FROM (SELECT inv.id, COALESCE(SUM(p.amount), 0) AS paid FROM invoices inv LEFT JOIN invoice_payments p ON p.invoice_id = inv.id GROUP BY inv.id) x
WHERE x.id = i.id AND i.amount_paid IS DISTINCT FROM x.paid;
