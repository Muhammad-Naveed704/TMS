-- Driver photo shown on the driver ID card and in lists. Kept in its own table so the
-- driver listings (SELECT t.*) never load image bytes; one photo per driver.
CREATE TABLE IF NOT EXISTS driver_photos (
  driver_id uuid PRIMARY KEY REFERENCES drivers(id) ON DELETE CASCADE,
  organization_id uuid NOT NULL,
  mime_type text NOT NULL CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
  file_data bytea NOT NULL CHECK (octet_length(file_data) BETWEEN 100 AND 2097152),
  updated_by uuid,
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS driver_photos_organization_idx ON driver_photos (organization_id);
