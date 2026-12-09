-- A company with a single MRER approver may approve its own bill. Such a decision is
-- flagged with self_approved = true. The four-eyes check stays for every other row: the
-- reviewer may equal the requester only when the row is marked self-approved.
ALTER TABLE workshop_requests ADD COLUMN IF NOT EXISTS self_approved boolean NOT NULL DEFAULT false;

ALTER TABLE workshop_requests DROP CONSTRAINT IF EXISTS workshop_requests_check;
ALTER TABLE workshop_requests DROP CONSTRAINT IF EXISTS workshop_requests_reviewer_check;
ALTER TABLE workshop_requests ADD CONSTRAINT workshop_requests_reviewer_check
  CHECK (reviewed_by IS NULL OR reviewed_by IS DISTINCT FROM requested_by OR self_approved);
