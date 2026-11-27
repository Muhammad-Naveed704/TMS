export const shipments = [
  { id: "SHP-10982", customer: "Atlas Retail", route: "Karachi → Lahore", vehicle: "TRK-204", driver: "Hamza Ali", status: "In transit", eta: "Today, 18:40", progress: 68 },
  { id: "SHP-10981", customer: "Nova Foods", route: "Islamabad → Peshawar", vehicle: "TRK-118", driver: "Fahad Khan", status: "On time", eta: "Today, 16:15", progress: 84 },
  { id: "SHP-10979", customer: "Vertex Pharma", route: "Lahore → Multan", vehicle: "TRK-086", driver: "Usman Raza", status: "Delayed", eta: "Tomorrow, 09:20", progress: 42 },
  { id: "SHP-10976", customer: "Metro Supply", route: "Quetta → Karachi", vehicle: "TRK-171", driver: "Bilal Ahmed", status: "In transit", eta: "Tomorrow, 13:30", progress: 55 },
  { id: "SHP-10974", customer: "Apex Textiles", route: "Faisalabad → Sialkot", vehicle: "VAN-033", driver: "Ali Hassan", status: "Delivered", eta: "Delivered 14:08", progress: 100 },
];

export const vehicles = [
  { id: "TRK-204", model: "Hino 500", type: "Container", driver: "Hamza Ali", status: "On route", utilization: 88, location: "M-3, Faisalabad", service: "12 days" },
  { id: "TRK-118", model: "Isuzu F-Series", type: "Box truck", driver: "Fahad Khan", status: "On route", utilization: 76, location: "M-1, Swabi", service: "28 days" },
  { id: "TRK-086", model: "Daewoo Novus", type: "Reefer", driver: "Usman Raza", status: "Delayed", utilization: 69, location: "N-5, Okara", service: "5 days" },
  { id: "TRK-171", model: "Master Foton", type: "Container", driver: "Bilal Ahmed", status: "On route", utilization: 81, location: "N-25, Khuzdar", service: "19 days" },
  { id: "VAN-033", model: "Toyota Hiace", type: "Delivery van", driver: "Ali Hassan", status: "Available", utilization: 62, location: "Faisalabad Hub", service: "34 days" },
  { id: "TRK-055", model: "Hino 300", type: "Flatbed", driver: "Unassigned", status: "Maintenance", utilization: 48, location: "Karachi Workshop", service: "In service" },
];

export const drivers = [
  { name: "Hamza Ali", id: "DRV-042", score: 96, trips: 182, hours: "6h 24m", status: "Driving", phone: "+92 300 451 7822" },
  { name: "Fahad Khan", id: "DRV-031", score: 94, trips: 164, hours: "5h 18m", status: "Driving", phone: "+92 321 667 1290" },
  { name: "Usman Raza", id: "DRV-074", score: 89, trips: 129, hours: "7h 41m", status: "Driving", phone: "+92 333 218 7401" },
  { name: "Bilal Ahmed", id: "DRV-019", score: 92, trips: 207, hours: "4h 52m", status: "Driving", phone: "+92 302 991 4705" },
  { name: "Ali Hassan", id: "DRV-088", score: 91, trips: 98, hours: "2h 12m", status: "Available", phone: "+92 315 640 8832" },
];

export const monthlyPerformance = [
  { month: "Jan", revenue: 142, cost: 93, deliveries: 118 },
  { month: "Feb", revenue: 156, cost: 96, deliveries: 126 },
  { month: "Mar", revenue: 168, cost: 101, deliveries: 139 },
  { month: "Apr", revenue: 161, cost: 98, deliveries: 132 },
  { month: "May", revenue: 184, cost: 107, deliveries: 151 },
  { month: "Jun", revenue: 196, cost: 112, deliveries: 163 },
  { month: "Jul", revenue: 209, cost: 116, deliveries: 176 },
];

export const deliveryTrend = [
  { day: "Mon", completed: 42, delayed: 4 },
  { day: "Tue", completed: 49, delayed: 5 },
  { day: "Wed", completed: 44, delayed: 3 },
  { day: "Thu", completed: 58, delayed: 6 },
  { day: "Fri", completed: 53, delayed: 4 },
  { day: "Sat", completed: 61, delayed: 2 },
  { day: "Sun", completed: 46, delayed: 3 },
];

export const alerts = [
  { title: "Temperature threshold exceeded", meta: "TRK-086 · Reefer cargo", time: "8 min ago", tone: "danger" },
  { title: "Driver break required", meta: "Usman Raza · 7h 41m driving", time: "14 min ago", tone: "warning" },
  { title: "Preventive service due", meta: "TRK-055 · Brake inspection", time: "1 hour ago", tone: "info" },
];
