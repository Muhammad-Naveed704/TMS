-- Speeds up per-invoice and per-shipment audit history without changing existing records.
CREATE INDEX IF NOT EXISTS idx_audit_entity_history
  ON audit_logs (organization_id, entity_type, entity_id, created_at DESC);
