-- GPS metadata and location history are tenant scoped. Traccar owns protocol decoding.
CREATE TABLE IF NOT EXISTS gps_tracker_models (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  organization_id uuid REFERENCES organizations(id) ON DELETE CASCADE,
  brand text NOT NULL,
  model text NOT NULL,
  protocol text NOT NULL,
  port integer NOT NULL CHECK (port BETWEEN 1 AND 65535),
  source_url text NOT NULL,
  custom boolean NOT NULL DEFAULT false,
  enabled boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_gps_models_global ON gps_tracker_models (brand, model) WHERE organization_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_gps_models_tenant ON gps_tracker_models (organization_id, brand, model) WHERE organization_id IS NOT NULL;
INSERT INTO gps_tracker_models (brand, model, protocol, port, source_url) VALUES
 ('Teltonika','FMC920','teltonika',5027,'https://www.traccar.org/devices/'),
 ('Teltonika','FMB920','teltonika',5027,'https://www.traccar.org/devices/'),
 ('Concox / Jimi IoT','Concox GT06N','gt06',5023,'https://www.traccar.org/devices/'),
 ('Concox / Jimi IoT','Concox GT02','gt02',5022,'https://www.traccar.org/devices/'),
 ('Concox / Jimi IoT','Jimi IoT JM01','gt06',5023,'https://www.traccar.org/devices/'),
 ('Concox / Jimi IoT','Jimi IoT JC181 (GT06 firmware)','gt06',5023,'https://www.traccar.org/devices/'),
 ('Concox / Jimi IoT','Jimi IoT JC181 (JT808 firmware)','jt808',5015,'https://www.traccar.org/devices/'),
 ('Queclink','GV300','gl200',5004,'https://www.traccar.org/devices/'),
 ('Queclink','GV300N','gl200',5004,'https://www.traccar.org/devices/'),
 ('Queclink','GV500','gl200',5004,'https://www.traccar.org/devices/'),
 ('Meitrack','T333L','meitrack',5020,'https://www.traccar.org/devices/'),
 ('Meitrack','T622','meitrack',5020,'https://www.traccar.org/devices/'),
 ('Meitrack','MT90','meitrack',5020,'https://www.traccar.org/devices/')
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS gps_devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  vehicle_id uuid NOT NULL UNIQUE REFERENCES vehicles(id) ON DELETE CASCADE,
  traccar_device_id bigint NOT NULL UNIQUE,
  imei text NOT NULL UNIQUE,
  brand text NOT NULL,
  model text NOT NULL,
  protocol text NOT NULL,
  port integer NOT NULL CHECK (port BETWEEN 1 AND 65535),
  status text NOT NULL DEFAULT 'unknown' CHECK (status IN ('online','offline','unknown')),
  last_position_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (length(imei) BETWEEN 8 AND 32)
);
CREATE INDEX IF NOT EXISTS idx_gps_devices_org ON gps_devices (organization_id, vehicle_id);
CREATE TABLE IF NOT EXISTS gps_positions (
  traccar_position_id bigint PRIMARY KEY,
  organization_id uuid NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  vehicle_id uuid NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  device_id uuid NOT NULL REFERENCES gps_devices(id) ON DELETE CASCADE,
  fix_time timestamptz NOT NULL,
  latitude numeric(10,7) NOT NULL,
  longitude numeric(10,7) NOT NULL,
  speed_kmh numeric(9,2),
  course numeric(7,2),
  ignition boolean,
  valid boolean NOT NULL DEFAULT true,
  attributes jsonb NOT NULL DEFAULT '{}'::jsonb,
  received_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_gps_positions_tenant_vehicle_time ON gps_positions (organization_id, vehicle_id, fix_time DESC);
