// Pure helpers for the audit trail (no Next / database imports) so they can be unit-tested directly.

/** Fields never copied into the audit trail (secrets, files, noise). */
const AUDIT_SKIP = new Set(["password_hash", "two_factor_secret", "two_factor_backup_codes", "two_factor_last_step", "proof_data", "receipt_data", "file_data", "updated_at", "created_at", "organization_id", "search_vector"]);
const auditValue = (value: unknown) => (value instanceof Date ? value.toISOString() : value === undefined ? null : value);

/** Old → new for every field that really changed between two versions of a row. */
export function changedFields(before: Record<string, unknown> | null | undefined, after: Record<string, unknown> | null | undefined) {
  const changes: Record<string, { from: unknown; to: unknown }> = {};
  if (!before || !after) return changes;
  for (const key of Object.keys(after)) {
    if (AUDIT_SKIP.has(key) || !(key in before)) continue;
    const from = auditValue(before[key]); const to = auditValue(after[key]);
    if (JSON.stringify(from) !== JSON.stringify(to)) changes[key] = { from, to };
  }
  return changes;
}

/** Short copy of a row for create / delete entries (no secrets, files or very long text). */
export function auditSnapshot(row: Record<string, unknown> | null | undefined) {
  if (!row) return {};
  return Object.fromEntries(Object.entries(row)
    .filter(([key, value]) => !AUDIT_SKIP.has(key) && !(typeof value === "string" && value.length > 500))
    .map(([key, value]) => [key, auditValue(value)]));
}
