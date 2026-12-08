/** Incident rows with the truck, driver, booking and customer they are linked to. */
export const incidentSelect = `
  SELECT i.*, v.registration_number, TRIM(COALESCE(v.make, '') || ' ' || COALESCE(v.model, '')) AS vehicle_model,
         d.name AS driver_name, d.employee_code AS driver_code, d.phone AS driver_phone,
         s.shipment_number, c.name AS client_name, s.origin_city, s.destination_city
  FROM compliance_incidents i
  LEFT JOIN vehicles v ON v.id = i.vehicle_id
  LEFT JOIN drivers d ON d.id = i.driver_id
  LEFT JOIN shipments s ON s.id = i.shipment_id
  LEFT JOIN clients c ON c.id = s.client_id
`;

