import React, { useState, useMemo } from 'react';
import {
  LayoutDashboard,
  Award,
  FileCheck2,
  MapPin,
  Package,
  Truck,
  Users,
  Route,
  Building2,
  Wallet,
  Scale,
  Sparkles,
  Bot,
  Search,
  RefreshCw,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ArrowLeft,
  ArrowUpRight,
  ArrowDownRight,
  Plus,
  X,
  QrCode,
  Printer,
  CheckCircle2,
  Clock,
  AlertTriangle,
  Fuel,
  Gauge,
  Phone,
  Menu,
  Check,
  Send,
  Filter
} from 'lucide-react';

// --- EXECUTIVE MOCK DATA (Tailored for Regional Logistics & Freight Intelligence) ---
const DAILY_FREIGHT_SERIES = [
  { date: 'Aug 29', val: 195, trips: 14, diesel: 48, peak: false },
  { date: 'Aug 31', val: 315, trips: 22, diesel: 74, peak: false },
  { date: 'Sep 02', val: 280, trips: 19, diesel: 66, peak: false },
  { date: 'Sep 04', val: 145, trips: 11, diesel: 34, peak: false },
  { date: 'Sep 06', val: 220, trips: 16, diesel: 51, peak: false },
  { date: 'Sep 08', val: 365, trips: 26, diesel: 84, peak: true }, // Forest Green Peak Spike
  { date: 'Sep 10', val: 175, trips: 13, diesel: 42, peak: false },
  { date: 'Sep 12', val: 295, trips: 21, diesel: 69, peak: false },
  { date: 'Sep 14', val: 255, trips: 18, diesel: 60, peak: false },
  { date: 'Sep 16', val: 160, trips: 12, diesel: 38, peak: false },
  { date: 'Sep 18', val: 190, trips: 14, diesel: 44, peak: false },
  { date: 'Sep 20', val: 150, trips: 11, diesel: 36, peak: false },
  { date: 'Sep 22', val: 165, trips: 12, diesel: 39, peak: false },
  { date: 'Sep 24', val: 270, trips: 19, diesel: 63, peak: false },
  { date: 'Sep 26', val: 240, trips: 17, diesel: 56, peak: false },
  { date: 'Sep 28', val: 170, trips: 13, diesel: 40, peak: false },
  { date: 'Sep 30', val: 285, trips: 20, diesel: 67, peak: false },
  { date: 'Oct 02', val: 230, trips: 16, diesel: 54, peak: false },
  { date: 'Oct 04', val: 205, trips: 15, diesel: 49, peak: false },
  { date: 'Oct 06', val: 155, trips: 11, diesel: 37, peak: false },
  { date: 'Oct 08', val: 345, trips: 24, diesel: 81, peak: false },
  { date: 'Oct 10', val: 185, trips: 14, diesel: 44, peak: false },
  { date: 'Oct 12', val: 195, trips: 14, diesel: 46, peak: false },
  { date: 'Oct 14', val: 160, trips: 12, diesel: 38, peak: false },
  { date: 'Oct 16', val: 290, trips: 21, diesel: 68, peak: false },
  { date: 'Oct 18', val: 215, trips: 15, diesel: 50, peak: false },
  { date: 'Oct 20', val: 245, trips: 17, diesel: 57, peak: false },
  { date: 'Oct 22', val: 165, trips: 12, diesel: 39, peak: false },
  { date: 'Oct 24', val: 210, trips: 15, diesel: 49, peak: false },
  { date: 'Oct 26', val: 275, trips: 20, diesel: 65, peak: false },
  { date: 'Oct 28', val: 250, trips: 18, diesel: 58, peak: false },
  { date: 'Oct 30', val: 155, trips: 11, diesel: 36, peak: false },
  { date: 'Nov 02', val: 180, trips: 13, diesel: 42, peak: false },
  { date: 'Nov 05', val: 265, trips: 19, diesel: 62, peak: false },
  { date: 'Nov 08', val: 215, trips: 15, diesel: 51, peak: false },
  { date: 'Nov 11', val: 335, trips: 24, diesel: 78, peak: false },
  { date: 'Nov 14', val: 185, trips: 13, diesel: 44, peak: false },
  { date: 'Nov 17', val: 325, trips: 23, diesel: 76, peak: false },
  { date: 'Nov 20', val: 175, trips: 13, diesel: 41, peak: false },
  { date: 'Nov 23', val: 315, trips: 22, diesel: 74, peak: false },
  { date: 'Nov 25', val: 240, trips: 17, diesel: 56, peak: false },
  { date: 'Nov 27', val: 260, trips: 18, diesel: 61, peak: false }
];

const INITIAL_ORDERS = [
  {
    id: 'ORD-2026-1041',
    cnNumber: 'CN-KHI-88412',
    client: 'Lucky Textile Mills Ltd.',
    corridor: 'N-5 South-North',
    pickup: 'Karachi (Port Qasim)',
    dropoff: 'Lahore (Sundar Industrial)',
    vehicleType: '40ft Container',
    weight: '24 Tons',
    freight: 185000,
    status: 'In-Transit',
    driver: 'Muhammad Tariq',
    vehicleNo: 'TLA-892',
    date: 'Nov 26, 2026',
    eta: '6 hrs 20 mins',
    progress: 72,
    currentCity: 'Multan Bypass',
    speed: 68,
    fuel: 64
  },
  {
    id: 'ORD-2026-1042',
    cnNumber: 'CN-LHR-88413',
    client: 'Packages Mall Distributors',
    corridor: 'M-2 Motorway',
    pickup: 'Lahore (Kot Lakhpat)',
    dropoff: 'Islamabad (I-9 Sector)',
    vehicleType: '20ft Container',
    weight: '11 Tons',
    freight: 78000,
    status: 'In-Transit',
    driver: 'Zulfiqar Ali',
    vehicleNo: 'LES-4419',
    date: 'Nov 27, 2026',
    eta: '2 hrs 15 mins',
    progress: 84,
    currentCity: 'Kallar Kahar (M-2)',
    speed: 74,
    fuel: 51
  },
  {
    id: 'ORD-2026-1043',
    cnNumber: 'CN-KHI-88414',
    client: 'Engro Polymer & Chemicals',
    corridor: 'N-5 Central',
    pickup: 'Karachi (Bin Qasim)',
    dropoff: 'Faisalabad (Khurrianwala)',
    vehicleType: '40ft Flatbed',
    weight: '28 Tons',
    freight: 172000,
    status: 'Pending',
    driver: null,
    vehicleNo: null,
    date: 'Nov 27, 2026',
    eta: 'Unassigned',
    progress: 0,
    currentCity: 'Karachi Yard',
    speed: 0,
    fuel: 100
  },
  {
    id: 'ORD-2026-1044',
    cnNumber: 'CN-FSD-88415',
    client: 'Interloop Limited',
    corridor: 'N-5 Export Line',
    pickup: 'Faisalabad (Sargodha Rd)',
    dropoff: 'Karachi (S.I.T.E Area)',
    vehicleType: '40ft Container',
    weight: '22 Tons',
    freight: 168000,
    status: 'Assigned',
    driver: 'Kamran Khan',
    vehicleNo: 'KHI-9921',
    date: 'Nov 27, 2026',
    eta: '18 hrs 00 mins',
    progress: 12,
    currentCity: 'Faisalabad Loading Bay',
    speed: 0,
    fuel: 95
  },
  {
    id: 'ORD-2026-1045',
    cnNumber: 'CN-KHI-88416',
    client: 'Al-Karam Studio',
    corridor: 'N-5 South',
    pickup: 'Karachi (Landhi)',
    dropoff: 'Multan (Industrial Estate)',
    vehicleType: 'Mazda T-3500',
    weight: '5.5 Tons',
    freight: 65000,
    status: 'Pending',
    driver: null,
    vehicleNo: null,
    date: 'Nov 27, 2026',
    eta: 'Unassigned',
    progress: 0,
    currentCity: 'Karachi Yard',
    speed: 0,
    fuel: 100
  },
  {
    id: 'ORD-2026-1046',
    cnNumber: 'CN-ISB-88410',
    client: 'Nestlé Pakistan Ltd.',
    corridor: 'M-2 Motorway',
    pickup: 'Islamabad (Humak)',
    dropoff: 'Lahore (Sheikhupura Rd)',
    vehicleType: 'Shehzore',
    weight: '2.2 Tons',
    freight: 34000,
    status: 'Delivered',
    driver: 'Asif Mehmood',
    vehicleNo: 'RWP-3012',
    date: 'Nov 26, 2026',
    eta: 'Delivered',
    progress: 100,
    currentCity: 'Lahore Warehouse',
    speed: 0,
    fuel: 42
  }
];

const INITIAL_FLEET = [
  {
    regNo: 'TLA-892',
    make: 'Hino Prime Mover 500',
    type: '40ft Container',
    status: 'Active',
    driver: 'Muhammad Tariq',
    tokenTax: 'Valid (Jun 2027)',
    fitness: 'Valid (Mar 2027)',
    routePermit: 'All Pakistan - Valid',
    avgKmL: '3.4 km/L',
    odometer: '248,910 km',
    score: 96,
    alert: null
  },
  {
    regNo: 'LES-4419',
    make: 'Isuzu FVR Heavy',
    type: '20ft Container',
    status: 'Active',
    driver: 'Zulfiqar Ali',
    tokenTax: 'Valid (May 2027)',
    fitness: 'Expiring in 12 Days',
    routePermit: 'Punjab / KPK - Valid',
    avgKmL: '4.8 km/L',
    odometer: '182,400 km',
    score: 88,
    alert: 'Fitness Certificate due soon'
  },
  {
    regNo: 'KHI-9921',
    make: 'Volvo FH16 Tractor',
    type: '40ft Container',
    status: 'Active',
    driver: 'Kamran Khan',
    tokenTax: 'Valid (Aug 2027)',
    fitness: 'Valid (Jul 2027)',
    routePermit: 'All Pakistan - Valid',
    avgKmL: '3.2 km/L',
    odometer: '310,120 km',
    score: 94,
    alert: null
  },
  {
    regNo: 'KHI-4410',
    make: 'Mazda T-3500 Box',
    type: 'Mazda T-3500',
    status: 'In-Maintenance',
    driver: 'Unassigned',
    tokenTax: 'Valid (Apr 2027)',
    fitness: 'Valid (Feb 2027)',
    routePermit: 'Sindh / Punjab - Valid',
    avgKmL: '7.5 km/L',
    odometer: '145,600 km',
    score: 71,
    alert: 'Clutch Plate & Oil Service'
  },
  {
    regNo: 'RWP-3012',
    make: 'Hyundai Shehzore H100',
    type: 'Shehzore',
    status: 'Idle',
    driver: 'Asif Mehmood',
    tokenTax: 'Valid (Sep 2027)',
    fitness: 'Valid (Aug 2027)',
    routePermit: 'Punjab Local - Valid',
    avgKmL: '10.2 km/L',
    odometer: '96,300 km',
    score: 92,
    alert: null
  },
  {
    regNo: 'MNL-7105',
    make: 'Nissan Diesel UD',
    type: '40ft Flatbed',
    status: 'Idle',
    driver: 'Bashir Ahmed',
    tokenTax: 'Expired (5 Days Ago)',
    fitness: 'Valid (Jan 2027)',
    routePermit: 'All Pakistan - Valid',
    avgKmL: '3.5 km/L',
    odometer: '289,050 km',
    score: 79,
    alert: 'Token Tax Overdue'
  }
];

const INITIAL_DRIVERS = [
  {
    id: 'DRV-01',
    name: 'Muhammad Tariq',
    cnic: '42201-8839201-3',
    phone: '+92 300-8291044',
    licenseType: 'HTV (Heavy Transport)',
    licenseExpiry: '2028-04-15',
    licenseStatus: 'Valid',
    assignedVehicle: 'TLA-892',
    totalTrips: 142,
    advanceGiven: 35000,
    payableSalary: 68000,
    onTimePct: 98.2
  },
  {
    id: 'DRV-02',
    name: 'Zulfiqar Ali',
    cnic: '35202-4419283-1',
    phone: '+92 321-4490122',
    licenseType: 'HTV (Heavy Transport)',
    licenseExpiry: '2027-11-20',
    licenseStatus: 'Valid',
    assignedVehicle: 'LES-4419',
    totalTrips: 98,
    advanceGiven: 20000,
    payableSalary: 54000,
    onTimePct: 95.4
  },
  {
    id: 'DRV-03',
    name: 'Kamran Khan',
    cnic: '17301-9928172-5',
    phone: '+92 333-9182736',
    licenseType: 'HTV / PSV',
    licenseExpiry: '2026-12-10',
    licenseStatus: 'Expiring Soon',
    assignedVehicle: 'KHI-9921',
    totalTrips: 176,
    advanceGiven: 40000,
    payableSalary: 72000,
    onTimePct: 94.1
  },
  {
    id: 'DRV-04',
    name: 'Asif Mehmood',
    cnic: '37405-1122334-9',
    phone: '+92 312-5566778',
    licenseType: 'LTV (Light Transport)',
    licenseExpiry: '2028-09-01',
    licenseStatus: 'Valid',
    assignedVehicle: 'RWP-3012',
    totalTrips: 215,
    advanceGiven: 10000,
    payableSalary: 42000,
    onTimePct: 99.0
  },
  {
    id: 'DRV-05',
    name: 'Bashir Ahmed',
    cnic: '36302-7766554-7',
    phone: '+92 301-7788990',
    licenseType: 'HTV (Heavy Transport)',
    licenseExpiry: '2027-06-30',
    licenseStatus: 'Valid',
    assignedVehicle: 'MNL-7105',
    totalTrips: 119,
    advanceGiven: 15000,
    payableSalary: 58000,
    onTimePct: 91.8
  }
];

const INITIAL_CLIENTS = [
  {
    id: 'CL-01',
    name: 'Lucky Textile Mills Ltd.',
    contactPerson: 'Mr. Salman Siddiqui',
    phone: '+92 21-35019920',
    city: 'Karachi',
    creditLimit: 2500000,
    usedCredit: 1450000,
    contractRoute: 'KHI ↔ LHR (40ft Fixed)',
    contractRate: 'PKR 185,000',
    activeOrders: 4
  },
  {
    id: 'CL-02',
    name: 'Packages Mall Distributors',
    contactPerson: 'Ms. Ayesha Noor',
    phone: '+92 42-35811920',
    city: 'Lahore',
    creditLimit: 1500000,
    usedCredit: 620000,
    contractRoute: 'LHR ↔ ISB (20ft Fixed)',
    contractRate: 'PKR 78,000',
    activeOrders: 2
  },
  {
    id: 'CL-03',
    name: 'Engro Polymer & Chemicals',
    contactPerson: 'Mr. Fahad Mustafa',
    phone: '+92 21-34750111',
    city: 'Karachi',
    creditLimit: 4000000,
    usedCredit: 3100000,
    contractRoute: 'KHI ↔ FSD (Flatbed)',
    contractRate: 'PKR 172,000',
    activeOrders: 6
  },
  {
    id: 'CL-04',
    name: 'Interloop Limited',
    contactPerson: 'Mr. Usman Tariq',
    phone: '+92 41-4360400',
    city: 'Faisalabad',
    creditLimit: 2000000,
    usedCredit: 480000,
    contractRoute: 'FSD ↔ KHI (Export)',
    contractRate: 'PKR 168,000',
    activeOrders: 3
  }
];

const INITIAL_INVOICES = [
  {
    invNo: 'INV-2026-0891',
    cnRef: 'CN-KHI-88412',
    client: 'Lucky Textile Mills Ltd.',
    route: 'Karachi → Lahore',
    freight: 185000,
    fuelCost: 78000,
    tollBhatta: 24000,
    status: 'Unpaid',
    dueDate: 'Dec 05, 2026'
  },
  {
    invNo: 'INV-2026-0892',
    cnRef: 'CN-LHR-88413',
    client: 'Packages Mall Distributors',
    route: 'Lahore → Islamabad',
    freight: 78000,
    fuelCost: 26000,
    tollBhatta: 11500,
    status: 'Paid',
    dueDate: 'Nov 28, 2026'
  },
  {
    invNo: 'INV-2026-0893',
    cnRef: 'CN-FSD-88415',
    client: 'Interloop Limited',
    route: 'Faisalabad → Karachi',
    freight: 168000,
    fuelCost: 72000,
    tollBhatta: 21000,
    status: 'Unpaid',
    dueDate: 'Dec 10, 2026'
  },
  {
    invNo: 'INV-2026-0894',
    cnRef: 'CN-ISB-88410',
    client: 'Nestlé Pakistan Ltd.',
    route: 'Islamabad → Lahore',
    freight: 34000,
    fuelCost: 11000,
    tollBhatta: 5500,
    status: 'Paid',
    dueDate: 'Nov 25, 2026'
  }
];

const ROUTE_BASE_RATES = {
  'Karachi-Lahore': 185000,
  'Lahore-Karachi': 168000,
  'Karachi-Islamabad': 210000,
  'Islamabad-Karachi': 195000,
  'Karachi-Faisalabad': 172000,
  'Faisalabad-Karachi': 165000,
  'Karachi-Multan': 135000,
  'Multan-Karachi': 128000,
  'Lahore-Islamabad': 78000,
  'Islamabad-Lahore': 72000,
  'Lahore-Multan': 68000,
  'Multan-Lahore': 65000,
  'Faisalabad-Islamabad': 64000,
  'Islamabad-Faisalabad': 60000
};

const VEHICLE_MULTIPLIER = {
  '40ft Container': 1.0,
  '40ft Flatbed': 0.96,
  '20ft Container': 0.68,
  'Mazda T-3500': 0.45,
  'Shehzore': 0.28
};

const formatPKR = (amount) => 'PKR ' + Number(amount).toLocaleString('en-PK');

export default function App() {
  // Navigation & Layout State
  const [activeTab, setActiveTab] = useState('dashboard');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');

  // Period & Comparison Pills (Matching Screenshot)
  const [selectedPeriod, setSelectedPeriod] = useState('90 days');
  const [selectedCompare, setSelectedCompare] = useState('Last year');
  const [chartGranularity, setChartGranularity] = useState('Day');
  const [hoveredBar, setHoveredBar] = useState(null);

  // Filter Dropdowns State
  const [corridorFilter, setCorridorFilter] = useState('All corridors');
  const [hubFilter, setHubFilter] = useState('All hubs');
  const [truckFilter, setTruckFilter] = useState('All truck types');
  const [clientFilter, setClientFilter] = useState('All clients');
  const [driverFilter, setDriverFilter] = useState('All drivers');

  // Operational Data State
  const [orders, setOrders] = useState(INITIAL_ORDERS);
  const [fleet, setFleet] = useState(INITIAL_FLEET);
  const [drivers] = useState(INITIAL_DRIVERS);
  const [clients] = useState(INITIAL_CLIENTS);
  const [invoices, setInvoices] = useState(INITIAL_INVOICES);

  // Modals & Notifications
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [biltyModalOrder, setBiltyModalOrder] = useState(null);
  const [assignModalOrder, setAssignModalOrder] = useState(null);
  const [selectedDriverForAssign, setSelectedDriverForAssign] = useState('');
  const [selectedVehicleForAssign, setSelectedVehicleForAssign] = useState('');
  const [toastMessage, setToastMessage] = useState(null);

  // AI Assistant Chat State
  const [aiQuery, setAiQuery] = useState('');
  const [aiMessages, setAiMessages] = useState([
    {
      role: 'assistant',
      text: 'Assalam-o-Alaikum Naveed! Net freight revenue is up +4.1% to PKR 18,126,110 across 1,428 completed trips. Ask me about corridor margins, Multan hub detention, or vehicle fuel averages.'
    }
  ]);

  // Live Tracking Selection
  const activeTrips = useMemo(
    () => orders.filter((o) => o.status === 'In-Transit' || o.status === 'Assigned'),
    [orders]
  );
  const [selectedTrackingId, setSelectedTrackingId] = useState(INITIAL_ORDERS[0].id);
  const selectedTrackedOrder = useMemo(
    () => activeTrips.find((t) => t.id === selectedTrackingId) || activeTrips[0] || orders[0],
    [activeTrips, selectedTrackingId, orders]
  );

  // New Booking Form State
  const [newBooking, setNewBooking] = useState({
    client: 'Lucky Textile Mills Ltd.',
    pickupCity: 'Karachi',
    pickupArea: 'Port Qasim',
    dropoffCity: 'Lahore',
    dropoffArea: 'Sundar Industrial',
    vehicleType: '40ft Container',
    weight: '24 Tons'
  });

  const calculatedFreight = useMemo(() => {
    if (newBooking.pickupCity === newBooking.dropoffCity) return 28000;
    const key = `${newBooking.pickupCity}-${newBooking.dropoffCity}`;
    const base = ROUTE_BASE_RATES[key] || 140000;
    const mult = VEHICLE_MULTIPLIER[newBooking.vehicleType] || 1.0;
    return Math.round((base * mult) / 500) * 500;
  }, [newBooking]);

  const triggerToast = (msg) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3400);
  };

  // Period-adjusted KPI numbers so switching timeframe pills updates the dashboard dynamically
  const periodMetrics = useMemo(() => {
    const scaleMap = {
      'Latest day': { mult: 0.015, trips: 19, tons: 510, avg: 14315, delta: '+6.2%' },
      '7 days': { mult: 0.095, trips: 134, tons: 3620, avg: 12848, delta: '+3.8%' },
      '30 days': { mult: 0.36, trips: 512, tons: 13840, avg: 12745, delta: '+4.9%' },
      '90 days': { mult: 1.0, trips: 1428, tons: 38450, avg: 12693, delta: '+4.1%' },
      '12 months': { mult: 3.85, trips: 5490, tons: 148200, avg: 12711, delta: '+11.4%' }
    };
    const cfg = scaleMap[selectedPeriod] || scaleMap['90 days'];
    const netFreight = Math.round(18126110 * cfg.mult);
    const lastYearFreight = Math.round(17410200 * cfg.mult);
    return {
      netFreight,
      lastYearFreight,
      trips: cfg.trips,
      lastYearTrips: Math.round(cfg.trips * 0.946),
      tons: cfg.tons,
      lineQty: Math.round(cfg.tons * 0.939),
      avgTrip: cfg.avg,
      lastYearAvg: Math.round(cfg.avg * 1.0145),
      delta: cfg.delta
    };
  }, [selectedPeriod]);

  // Chart bars based on granularity
  const displayedBars = useMemo(() => {
    if (chartGranularity === 'Week') {
      return DAILY_FREIGHT_SERIES.filter((_, idx) => idx % 3 === 0).map((b, i) => ({
        ...b,
        val: Math.min(395, Math.round(b.val * 1.15)),
        peak: i === 2
      }));
    }
    if (chartGranularity === 'Month') {
      return [
        { date: 'Jun', val: 280, trips: 410, diesel: 920, peak: false },
        { date: 'Jul', val: 310, trips: 455, diesel: 1010, peak: false },
        { date: 'Aug', val: 295, trips: 430, diesel: 970, peak: false },
        { date: 'Sep', val: 375, trips: 512, diesel: 1120, peak: true },
        { date: 'Oct', val: 330, trips: 478, diesel: 1050, peak: false },
        { date: 'Nov', val: 350, trips: 495, diesel: 1090, peak: false }
      ];
    }
    return DAILY_FREIGHT_SERIES;
  }, [chartGranularity]);

  // Handlers
  const handleCreateBooking = (e) => {
    e.preventDefault();
    const randomNum = Math.floor(1047 + Math.random() * 900);
    const cnRandom = Math.floor(88420 + Math.random() * 500);
    const cityCode = newBooking.pickupCity.slice(0, 3).toUpperCase();

    const created = {
      id: `ORD-2026-${randomNum}`,
      cnNumber: `CN-${cityCode}-${cnRandom}`,
      client: newBooking.client,
      corridor: 'N-5 Express',
      pickup: `${newBooking.pickupCity} (${newBooking.pickupArea || 'Main Hub'})`,
      dropoff: `${newBooking.dropoffCity} (${newBooking.dropoffArea || 'Main Terminal'})`,
      vehicleType: newBooking.vehicleType,
      weight: newBooking.weight,
      freight: calculatedFreight,
      status: 'Pending',
      driver: null,
      vehicleNo: null,
      date: 'Nov 27, 2026',
      eta: 'Unassigned',
      progress: 0,
      currentCity: `${newBooking.pickupCity} Yard`,
      speed: 0,
      fuel: 100
    };

    setOrders([created, ...orders]);
    setShowBookingModal(false);
    triggerToast(`Bilty ${created.cnNumber} generated (${formatPKR(created.freight)})`);
  };

  const handleConfirmAssign = (e) => {
    e.preventDefault();
    if (!assignModalOrder || !selectedDriverForAssign || !selectedVehicleForAssign) return;

    setOrders((prev) =>
      prev.map((ord) =>
        ord.id === assignModalOrder.id
          ? {
              ...ord,
              status: 'In-Transit',
              driver: selectedDriverForAssign,
              vehicleNo: selectedVehicleForAssign,
              eta: '14 hrs 30 mins',
              progress: 16,
              speed: 66,
              fuel: 94
            }
          : ord
      )
    );

    setFleet((prev) =>
      prev.map((v) =>
        v.regNo === selectedVehicleForAssign
          ? { ...v, status: 'Active', driver: selectedDriverForAssign }
          : v
      )
    );

    triggerToast(`Dispatched ${assignModalOrder.cnNumber} via ${selectedVehicleForAssign}`);
    setAssignModalOrder(null);
  };

  const toggleInvoiceStatus = (invNo) => {
    setInvoices((prev) =>
      prev.map((inv) =>
        inv.invNo === invNo ? { ...inv, status: inv.status === 'Paid' ? 'Unpaid' : 'Paid' } : inv
      )
    );
    triggerToast(`Reconciled invoice ${invNo}`);
  };

  const handleAskAi = (e) => {
    e.preventDefault();
    if (!aiQuery.trim()) return;
    const q = aiQuery.trim();
    let reply =
      'Based on verified bilty logs (Aug 28 – Nov 27), Karachi → Lahore N-5 corridor generated PKR 7.84M (+14.2% YoY) with 3.4 km/L average diesel efficiency on Hino Prime Movers.';
    if (q.toLowerCase().includes('multan') || q.toLowerCase().includes('delay')) {
      reply =
        'Multan Hub recorded 18 detention incidents averaging 4.2 hours due to weighbridge congestion. Re-routing 20ft containers via M-4 Motorway saves 1.8 hours per trip.';
    } else if (q.toLowerCase().includes('driver') || q.toLowerCase().includes('fuel')) {
      reply =
        'Top fuel-efficient driver is Asif Mehmood (RWP-3012) at 10.2 km/L, followed by Muhammad Tariq (TLA-892) at 3.4 km/L on 40ft heavy loads.';
    }
    setAiMessages([...aiMessages, { role: 'user', text: q }, { role: 'assistant', text: reply }]);
    setAiQuery('');
  };

  // Categorized Sidebar Structure (Exact Match to Screenshot)
  const navGroups = [
    {
      title: 'OPERATIONS',
      items: [
        { id: 'dashboard', label: 'Operations Dashboard', icon: LayoutDashboard },
        { id: 'scorecard', label: 'Fleet Scorecard', icon: Award },
        { id: 'dispatch', label: 'Dispatch & Bilty', icon: FileCheck2 },
        { id: 'tracking', label: 'Live GPS Map', icon: MapPin }
      ]
    },
    {
      title: 'ORDERS & FLEET',
      items: [
        { id: 'orders', label: 'Orders & Bookings', icon: Package },
        { id: 'fleet', label: 'Vehicles & Maintenance', icon: Truck },
        { id: 'drivers', label: 'Drivers Khata', icon: Users },
        { id: 'routes', label: 'Route Optimization', icon: Route }
      ]
    },
    {
      title: 'CRM & FINANCE',
      items: [
        { id: 'clients', label: 'Customers / Shippers', icon: Building2 },
        { id: 'accounts', label: 'Accounts & Billing', icon: Wallet },
        { id: 'reconciliation', label: 'Trip P&L Reconciliation', icon: Scale }
      ]
    },
    {
      title: 'TOOLS',
      items: [
        { id: 'ai', label: 'Ask TMS AI', icon: Sparkles },
        { id: 'advisor', label: 'Route Advisor', icon: Bot }
      ]
    }
  ];

  const activeNavLabel =
    navGroups.flatMap((g) => g.items).find((i) => i.id === activeTab)?.label ||
    'Operations Dashboard';

  const getBadgeStyle = (status) => {
    switch (status) {
      case 'Delivered':
      case 'Paid':
      case 'Active':
      case 'Valid':
        return 'bg-[#E7F3EF] text-[#12453B] border-[#C5E2D9]';
      case 'In-Transit':
      case 'Assigned':
        return 'bg-[#FDF1EC] text-[#C85A2B] border-[#F5D2C3]';
      case 'Pending':
      case 'Unpaid':
      case 'Expiring Soon':
        return 'bg-amber-50 text-amber-800 border-amber-200';
      case 'In-Maintenance':
        return 'bg-rose-50 text-rose-700 border-rose-200';
      default:
        return 'bg-stone-100 text-stone-700 border-stone-200';
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F6F4] text-[#1A1D1C] flex font-sans antialiased selection:bg-[#DF6D3B]/20 selection:text-[#12453B]">
      {/* Subtle Executive Toast */}
      {toastMessage && (
        <div className="fixed bottom-5 right-5 z-50 bg-[#12453B] text-white px-4 py-3 rounded-xl shadow-xl border border-[#1E6355] flex items-center gap-2.5 text-xs font-medium">
          <span className="w-5 h-5 rounded-full bg-[#DF6D3B] text-white flex items-center justify-center shrink-0">
            <Check className="w-3.5 h-3.5" />
          </span>
          <span>{toastMessage}</span>
        </div>
      )}

      {/* Mobile Overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/40 backdrop-blur-xs z-30 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* =================================================================== */}
      {/* LEFT SIDEBAR: DEEP FOREST EMERALD TEAL (#12453B)                    */}
      {/* =================================================================== */}
      <aside
        className={`fixed lg:sticky top-0 inset-y-0 left-0 z-40 h-screen bg-[#12453B] border-r border-[#0D352D] text-[#A7C4BC] flex flex-col transition-all duration-200 shrink-0 ${
          sidebarCollapsed ? 'w-[76px]' : 'w-[244px]'
        } ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
      >
        {/* Top Brand Block (Matching Screenshot Coral Badge + Title) */}
        <div className="px-4 pt-4 pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#DF6D3B] flex items-center justify-center text-white shadow-sm shrink-0">
                <Truck className="w-5 h-5" />
              </div>
              {!sidebarCollapsed && (
                <div className="min-w-0">
                  <div className="text-white font-bold text-[15px] tracking-tight truncate leading-tight">
                    FleetPulse TMS
                  </div>
                  <div className="text-[11px] text-[#8FB5AB] truncate mt-0.5">
                    Logistics Intelligence
                  </div>
                </div>
              )}
            </div>
            <button
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1 text-[#A7C4BC] hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Back to Dispatch Hub Pill Button */}
          {!sidebarCollapsed && (
            <button
              onClick={() => setActiveTab('dispatch')}
              className="mt-3.5 w-full flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#195448] hover:bg-[#1E6254] text-[#D8EAE5] text-xs font-medium transition-colors border border-[#246A5C]/60"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#8FB5AB]" />
              <span>Back to Dispatch Hub</span>
            </button>
          )}
        </div>

        {/* Categorized Navigation Groups */}
        <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-4 scrollbar-none">
          {navGroups.map((group) => (
            <div key={group.title}>
              {!sidebarCollapsed && (
                <div className="px-2.5 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-[#6A998E]">
                  {group.title}
                </div>
              )}
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      onClick={() => {
                        setActiveTab(item.id);
                        setMobileMenuOpen(false);
                      }}
                      title={sidebarCollapsed ? item.label : undefined}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-[10px] text-[13px] transition-all ${
                        isActive
                          ? 'bg-[#EDF2F0] text-[#12453B] font-semibold shadow-xs'
                          : 'text-[#B5CFC8] hover:text-white hover:bg-[#185347] font-medium'
                      } ${sidebarCollapsed ? 'justify-center px-2' : ''}`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-[#12453B]' : 'text-[#89B0A6]'
                        }`}
                      />
                      {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* Bottom Advisory Note & Collapse Menu Toggle */}
        <div className="p-3.5 border-t border-[#1A564A] space-y-2.5">
          {!sidebarCollapsed && (
            <p className="text-[10.5px] leading-relaxed text-[#7BA69B] px-1">
              Advisory only. Every dispatch needs manager approval.
            </p>
          )}
          <button
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className="w-full flex items-center gap-2 px-2 py-1.5 rounded-lg text-xs font-medium text-[#B5CFC8] hover:text-white hover:bg-[#195448] transition-colors"
          >
            <ChevronLeft
              className={`w-4 h-4 transition-transform ${sidebarCollapsed ? 'rotate-180 mx-auto' : ''}`}
            />
            {!sidebarCollapsed && <span>Collapse menu</span>}
          </button>
        </div>
      </aside>

      {/* =================================================================== */}
      {/* MAIN CONTENT SHELL                                                  */}
      {/* =================================================================== */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Global Header Bar (64px height, crisp white) */}
        <header className="min-h-[68px] bg-white border-b border-[#EAEAE6] px-4 sm:px-7 py-2.5 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-20">
          {/* Left Breadcrumb + Page Title */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg text-stone-600 hover:bg-stone-100"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#DF6D3B]">
                OPERATIONS · DISPATCH INTELLIGENCE
              </div>
              <h1 className="text-lg sm:text-[21px] font-bold text-[#1A1D1C] tracking-tight leading-tight">
                {activeNavLabel}
              </h1>
              <p className="text-[11.5px] text-[#787C7A] hidden sm:block">
                Fleet KPIs, graphs, breakdowns and route performance
              </p>
            </div>
          </div>

          {/* Center Pill Search Bar with Ctrl K */}
          <div className="hidden md:flex items-center flex-1 max-w-md mx-4">
            <div className="relative w-full">
              <Search className="w-3.5 h-3.5 text-[#8A8E8C] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && globalSearch.trim()) {
                    setActiveTab('orders');
                  }
                }}
                placeholder="Search shipments, biltys or ask AI..."
                className="w-full bg-[#F5F5F3] hover:bg-[#EFEFED] focus:bg-white text-xs text-[#1A1D1C] placeholder-[#8A8E8C] pl-9 pr-14 py-2.5 rounded-full border border-[#E5E5E0] focus:border-[#12453B] focus:outline-none transition-all"
              />
              <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-[#787C7A] bg-white px-1.5 py-0.5 rounded border border-[#E2E2DD]">
                Ctrl K
              </span>
            </div>
          </div>

          {/* Right Live Status Pill, Refresh, New Booking & Admin Profile */}
          <div className="flex items-center gap-2.5">
            <div className="hidden xl:flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#F7F7F5] border border-[#E6E6E2] text-[11.5px] font-medium text-[#4A4E4C]">
              <span className="w-2 h-2 rounded-full bg-[#1C7C54]" />
              <span>Trips through Nov 27, 2026</span>
            </div>

            <button
              onClick={() => triggerToast('Synced live GPS & bilty telemetry')}
              className="p-2 rounded-full bg-white hover:bg-[#F5F5F3] border border-[#E6E6E2] text-[#4A4E4C] transition-colors"
              title="Refresh Data"
            >
              <RefreshCw className="w-3.5 h-3.5" />
            </button>

            <button
              onClick={() => setShowBookingModal(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#12453B] hover:bg-[#0E362E] text-white text-xs font-semibold shadow-2xs transition-colors"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Bilty</span>
            </button>

            {/* User Profile Pill (Muhammad Naveed / Admin) */}
            <div className="flex items-center gap-2.5 pl-2 pr-3 py-1 rounded-full bg-[#F7F7F5] border border-[#E6E6E2]">
              <div className="w-7 h-7 rounded-full bg-[#12453B] text-white flex items-center justify-center text-[11px] font-bold">
                MN
              </div>
              <div className="hidden sm:block text-left leading-tight">
                <div className="text-[11.5px] font-bold text-[#1A1D1C]">Muhammad Naveed</div>
                <div className="text-[10px] text-[#787C7A]">Admin</div>
              </div>
            </div>
          </div>
        </header>

        {/* ================================================================= */}
        {/* MAIN WORKSPACE CANVAS (#F6F6F4)                                   */}
        {/* ================================================================= */}
        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto space-y-4">
          {/* =============================================================== */}
          {/* VIEW 1: OPERATIONS DASHBOARD (1:1 EXECUTIVE LAYOUT)             */}
          {/* =============================================================== */}
          {activeTab === 'dashboard' && (
            <>
              {/* Top Period & Filters White Card */}
              <div className="bg-white rounded-[16px] border border-[#E8E8E4] p-4 shadow-[0_1px_3px_rgba(0,0,0,0.02)] space-y-3.5">
                {/* Row 1: PERIOD + Timeframe Pills + COMPARE WITH Pills */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-[#F0F0EC]">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#8A8E8C] mr-1">
                      PERIOD
                    </span>
                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F8F8F6] border border-[#E5E5E0] text-xs font-medium text-[#2A2E2C]">
                      <Calendar className="w-3.5 h-3.5 text-[#787C7A]" />
                      <span>Aug 28, 2026</span>
                    </div>
                    <span className="text-xs text-[#8A8E8C]">→</span>
                    <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F8F8F6] border border-[#E5E5E0] text-xs font-medium text-[#2A2E2C]">
                      <Calendar className="w-3.5 h-3.5 text-[#787C7A]" />
                      <span>Nov 27, 2026</span>
                    </div>

                    {/* Period Quick Pills */}
                    <div className="flex flex-wrap items-center gap-1 ml-1">
                      {['Latest day', '7 days', '30 days', '90 days', '12 months'].map((p) => (
                        <button
                          key={p}
                          onClick={() => setSelectedPeriod(p)}
                          className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
                            selectedPeriod === p
                              ? 'bg-[#12453B] text-white font-semibold shadow-2xs'
                              : 'bg-[#F6F6F4] text-[#5C605E] hover:bg-[#ECECE8]'
                          }`}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Compare With Controls */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#8A8E8C] mr-1">
                      COMPARE WITH <span className="normal-case font-medium text-[#5C605E]">vs Aug 28 – Nov 25, 2025</span>
                    </span>
                    {['Last year', 'Previous period', 'Last month', 'Last week', 'Last day'].map(
                      (cmp) => (
                        <button
                          key={cmp}
                          onClick={() => setSelectedCompare(cmp)}
                          className={`px-3 py-1.5 rounded-full text-xs font-medium transition-all ${
                            selectedCompare === cmp
                              ? 'bg-[#DF6D3B] text-white font-semibold shadow-2xs'
                              : 'bg-[#F6F6F4] text-[#5C605E] hover:bg-[#ECECE8]'
                          }`}
                        >
                          {cmp}
                        </button>
                      )
                    )}
                  </div>
                </div>

                {/* Row 2: FILTERS Dropdown Pills + Right Summary Line */}
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#8A8E8C] mr-1">
                      FILTERS
                    </span>

                    {[
                      {
                        val: corridorFilter,
                        setter: setCorridorFilter,
                        opts: ['All corridors', 'N-5 South-North', 'M-2 Motorway', 'N-5 Central']
                      },
                      {
                        val: hubFilter,
                        setter: setHubFilter,
                        opts: ['All hubs', 'Karachi Port', 'Lahore Sundar', 'Islamabad I-9', 'Multan']
                      },
                      {
                        val: truckFilter,
                        setter: setTruckFilter,
                        opts: ['All truck types', '40ft Container', '40ft Flatbed', '20ft Container', 'Mazda T-3500']
                      },
                      {
                        val: clientFilter,
                        setter: setClientFilter,
                        opts: ['All clients', 'Lucky Textile', 'Packages Mall', 'Engro Polymer', 'Interloop']
                      },
                      {
                        val: driverFilter,
                        setter: setDriverFilter,
                        opts: ['All drivers', 'Muhammad Tariq', 'Zulfiqar Ali', 'Kamran Khan', 'Asif Mehmood']
                      }
                    ].map((f, i) => (
                      <div key={i} className="relative">
                        <select
                          value={f.val}
                          onChange={(e) => f.setter(e.target.value)}
                          className="appearance-none bg-[#F8F8F6] hover:bg-[#F0F0EC] border border-[#E5E5E0] rounded-full pl-3.5 pr-7 py-1.5 text-xs font-medium text-[#2A2E2C] focus:outline-none focus:border-[#12453B] cursor-pointer"
                        >
                          {f.opts.map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-[#787C7A] absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      </div>
                    ))}
                  </div>

                  {/* Right Summary Line */}
                  <div className="text-[11.5px] text-[#6E7270]">
                    <strong className="font-semibold text-[#1A1D1C]">Aug 28, 2026 – Nov 27, 2026</strong>{' '}
                    · {periodMetrics.trips.toLocaleString()} trips ·{' '}
                    <strong className="font-semibold text-[#1A1D1C]">
                      {formatPKR(periodMetrics.netFreight)}
                    </strong>{' '}
                    net
                  </div>
                </div>
              </div>

              {/* MAIN ASYMMETRIC 12-COLUMN GRID (5 Cols 2x2 KPIs + 7 Cols Freight Analytics Chart) */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* LEFT 5 COLS: 2x2 KPI CARDS */}
                <div className="lg:col-span-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* CARD 1: HERO BURNT TERRACOTTA CARD (#DF6D3B) */}
                  <div className="rounded-[16px] bg-gradient-to-br from-[#E37340] to-[#D46231] p-5 text-white shadow-xs flex flex-col justify-between min-h-[168px]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-2xl xl:text-[26px] font-bold tracking-tight leading-none">
                        {formatPKR(periodMetrics.netFreight)}
                      </div>
                      <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-white/20 text-white text-[11px] font-semibold shrink-0">
                        <ArrowUpRight className="w-3 h-3" />
                        {periodMetrics.delta}
                      </span>
                    </div>

                    <div className="mt-6">
                      <div className="text-[13px] font-semibold text-white">
                        Net Freight Revenue
                      </div>
                      <p className="text-[11px] text-white/85 leading-snug mt-1">
                        Accepted biltys including detention and fuel surcharge · vs same period last year ({formatPKR(periodMetrics.lastYearFreight)})
                      </p>
                    </div>
                  </div>

                  {/* CARD 2: COMPLETED TRIPS (White Card) */}
                  <div className="rounded-[16px] bg-white border border-[#E8E8E4] p-5 shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex flex-col justify-between min-h-[168px]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-2xl xl:text-[27px] font-bold text-[#1A1D1C] tracking-tight leading-none">
                        {periodMetrics.trips.toLocaleString()}
                      </div>
                      <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#E7F4EE] text-[#17724B] text-[11px] font-semibold shrink-0">
                        <ArrowUpRight className="w-3 h-3" />
                        +5.6%
                      </span>
                    </div>

                    <div className="mt-6">
                      <div className="text-[13px] font-semibold text-[#1A1D1C]">
                        Completed Trips
                      </div>
                      <p className="text-[11px] text-[#787C7A] leading-snug mt-1">
                        Distinct dispatched biltys with verified POD · last year {periodMetrics.lastYearTrips.toLocaleString()}
                      </p>
                    </div>
                  </div>

                  {/* CARD 3: CARGO MOVED TONNAGE (White Card) */}
                  <div className="rounded-[16px] bg-white border border-[#E8E8E4] p-5 shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex flex-col justify-between min-h-[168px]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-2xl xl:text-[26px] font-bold text-[#1A1D1C] tracking-tight leading-none">
                        {periodMetrics.tons.toLocaleString()} <span className="text-base font-bold">Tons</span>
                      </div>
                      <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#E7F4EE] text-[#17724B] text-[11px] font-semibold shrink-0">
                        <ArrowUpRight className="w-3 h-3" />
                        +6.4%
                      </span>
                    </div>

                    <div className="mt-6">
                      <div className="text-[13px] font-semibold text-[#1A1D1C]">
                        Cargo Moved · <span className="font-normal text-[#787C7A]">report</span>
                      </div>
                      <p className="text-[11px] text-[#787C7A] leading-snug mt-1">
                        Signed bilty tonnage excluding empty returns · line qty {periodMetrics.lineQty.toLocaleString()}
                      </p>
                    </div>
                  </div>

                  {/* CARD 4: AVG. TRIP REVENUE (White Card with soft red negative pill) */}
                  <div className="rounded-[16px] bg-white border border-[#E8E8E4] p-5 shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex flex-col justify-between min-h-[168px]">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-2xl xl:text-[26px] font-bold text-[#1A1D1C] tracking-tight leading-none">
                        {formatPKR(periodMetrics.avgTrip)}
                      </div>
                      <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[#FCECEB] text-[#C83E37] text-[11px] font-semibold shrink-0">
                        <ArrowDownRight className="w-3 h-3" />
                        -1.4%
                      </span>
                    </div>

                    <div className="mt-6">
                      <div className="text-[13px] font-semibold text-[#1A1D1C]">
                        Avg. Trip Revenue
                      </div>
                      <p className="text-[11px] text-[#787C7A] leading-snug mt-1">
                        Reconciled net ÷ trip count · last year {formatPKR(periodMetrics.lastYearAvg)}
                      </p>
                    </div>
                  </div>
                </div>

                {/* RIGHT 7 COLS: FREIGHT ANALYTICS VERTICAL BAR CHART */}
                <div className="lg:col-span-7 rounded-[16px] bg-white border border-[#E8E8E4] p-5 shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex flex-col justify-between">
                  {/* Chart Header + Granularity Segmented Toggle */}
                  <div className="flex items-start justify-between gap-4 mb-3">
                    <div>
                      <h2 className="text-[15px] font-bold text-[#1A1D1C]">Freight Analytics</h2>
                      <p className="text-[11.5px] text-[#787C7A]">
                        Net freight by {chartGranularity.toLowerCase()} (in PKR thousands)
                      </p>
                    </div>

                    <div className="inline-flex items-center p-1 rounded-full bg-[#F6F6F4] border border-[#E8E8E4]">
                      {['Day', 'Week', 'Month'].map((gran) => (
                        <button
                          key={gran}
                          onClick={() => setChartGranularity(gran)}
                          className={`px-3 py-1 rounded-full text-xs font-medium transition-all ${
                            chartGranularity === gran
                              ? 'bg-[#12453B] text-white font-semibold'
                              : 'text-[#5C605E] hover:text-[#1A1D1C]'
                          }`}
                        >
                          {gran}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Hover Tooltip Readout Bar */}
                  <div className="h-6 mb-1 flex items-center justify-end">
                    {hoveredBar ? (
                      <div className="inline-flex items-center gap-3 px-3 py-1 rounded-full bg-[#F6F6F4] border border-[#E5E5E0] text-[11px]">
                        <span className="font-bold text-[#12453B]">{hoveredBar.date}, 2026</span>
                        <span className="text-[#5C605E]">
                          Net Freight: <strong className="text-[#DF6D3B]">PKR {hoveredBar.val}K</strong>
                        </span>
                        <span className="text-[#5C605E]">
                          Trips: <strong className="text-[#1A1D1C]">{hoveredBar.trips}</strong>
                        </span>
                      </div>
                    ) : (
                      <span className="text-[11px] text-[#9A9E9C]">
                        Hover any bar to inspect daily freight & trip count
                      </span>
                    )}
                  </div>

                  {/* Custom SVG Vertical Bar Chart matching screenshot proportions */}
                  <div className="relative w-full h-[225px] flex">
                    {/* Y-Axis Labels */}
                    <div className="w-14 flex flex-col justify-between text-[10.5px] text-[#8A8E8C] pb-6 pr-2 text-right select-none">
                      <span>PKR 400K</span>
                      <span>PKR 300K</span>
                      <span>PKR 200K</span>
                      <span>PKR 100K</span>
                      <span>PKR 0</span>
                    </div>

                    {/* Bars Area */}
                    <div className="flex-1 flex flex-col">
                      <div className="flex-1 relative border-b border-[#EAEAE6] flex items-end justify-between gap-[3px] sm:gap-[5px] px-1">
                        {/* Subtle Horizontal Gridlines */}
                        <div className="absolute inset-x-0 top-0 border-t border-dashed border-[#F0F0EC] pointer-events-none" />
                        <div className="absolute inset-x-0 top-1/4 border-t border-dashed border-[#F0F0EC] pointer-events-none" />
                        <div className="absolute inset-x-0 top-2/4 border-t border-dashed border-[#F0F0EC] pointer-events-none" />
                        <div className="absolute inset-x-0 top-3/4 border-t border-dashed border-[#F0F0EC] pointer-events-none" />

                        {displayedBars.map((bar, idx) => {
                          const heightPct = Math.min(100, Math.round((bar.val / 400) * 100));
                          const isHovered = hoveredBar?.date === bar.date;
                          return (
                            <div
                              key={idx}
                              onMouseEnter={() => setHoveredBar(bar)}
                              onMouseLeave={() => setHoveredBar(null)}
                              className="flex-1 h-full flex items-end justify-center group cursor-pointer z-10"
                            >
                              <div
                                style={{ height: `${heightPct}%` }}
                                className={`w-full max-w-[10px] rounded-t-[3px] transition-all duration-150 ${
                                  bar.peak
                                    ? 'bg-[#12453B]'
                                    : isHovered
                                    ? 'bg-[#12453B]'
                                    : 'bg-[#DF6D3B] group-hover:bg-[#C85A2B]'
                                }`}
                              />
                            </div>
                          );
                        })}
                      </div>

                      {/* X-Axis Date Labels */}
                      <div className="h-6 pt-1.5 flex items-center justify-between text-[10px] text-[#8A8E8C] px-1 select-none">
                        <span>Aug 29</span>
                        <span>Sep 09</span>
                        <span>Sep 20</span>
                        <span>Oct 01</span>
                        <span>Oct 12</span>
                        <span>Oct 23</span>
                        <span>Nov 05</span>
                        <span>Nov 17</span>
                        <span>Nov 27</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* FULL-WIDTH SLIM RECONCILIATION STRIP */}
              <div className="bg-white rounded-[14px] border border-[#E8E8E4] px-5 py-3 shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex flex-wrap items-center justify-between gap-x-6 gap-y-2 text-xs">
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                  <span className="font-bold text-[#1A1D1C]">Trip reconciliation</span>
                  <span className="text-[#5C605E]">
                    Gross Freight <strong className="font-semibold text-[#1A1D1C]">PKR 21,322,732</strong>
                  </span>
                  <span className="text-[#5C605E]">
                    Diesel & Toll <strong className="font-semibold text-[#1A1D1C]">PKR -2,840,500</strong>
                  </span>
                  <span className="text-[#5C605E]">
                    Detention/Other <strong className="font-semibold text-[#1A1D1C]">PKR 412,300</strong>
                  </span>
                  <span className="text-[#5C605E]">
                    Claims/Deductions <strong className="font-semibold text-[#1A1D1C]">PKR -768,422</strong>
                  </span>
                  <span className="text-[#1A1D1C] font-bold">
                    Net PKR 18,126,110
                  </span>
                </div>

                <div className="text-[11px] text-[#787C7A]">
                  Bilty signed <strong className="text-[#1A1D1C]">1,394</strong> · detention billed{' '}
                  <strong className="text-[#1A1D1C]">34</strong> · report trips{' '}
                  <strong className="text-[#1A1D1C]">1,428</strong> · verified POD{' '}
                  <strong className="text-[#1A1D1C]">1,394</strong>
                </div>
              </div>

              {/* BOTTOM DEEP FOREST EMERALD AI DISPATCH INSIGHTS CARD (#12453B) */}
              <div className="rounded-[16px] bg-[#12453B] p-5 sm:p-6 text-white shadow-sm border border-[#0D352D]">
                <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-[#1C5B4E] border border-[#2A7263] flex items-center justify-center text-[#8FE3C7] shrink-0">
                      <Sparkles className="w-4 h-4" />
                    </div>
                    <div>
                      <h3 className="text-[15px] font-bold text-white leading-tight">
                        AI Dispatch Insights
                      </h3>
                      <p className="text-[11.5px] text-[#9BC0B6]">
                        What changed against the same period last year, and what needs attention
                      </p>
                    </div>
                  </div>

                  <span className="inline-flex items-center px-3 py-1 rounded-full bg-[#DF6D3B] text-white text-[11px] font-semibold shadow-2xs">
                    AI-written · numbers verified
                  </span>
                </div>

                <p className="text-[13px] leading-relaxed text-[#E3F1ED] font-normal">
                  Net freight revenue rose <strong className="text-white font-semibold">4.1% vs last year</strong> to{' '}
                  <strong className="text-white font-semibold">PKR 18,126,110</strong> this period against PKR 17,410,200 in the same period last year, driven by a 5.6% surge in completed biltys to 1,428 trips. The strongest margin expansion came from the{' '}
                  <strong className="text-white font-semibold">Karachi → Lahore N-5 corridor</strong>, which increased by PKR 1,073,992 to reach PKR 7,840,500 (+14.2%) on 40ft container contracts with Lucky Textile and Interloop. The primary operational bottleneck was{' '}
                  <strong className="text-white font-semibold">Multan Hub detention</strong>, where weighbridge delays averaged 4.2 hours and reduced average trip yield by 1.4%. As a next step, shift 20ft northbound dispatches to the M-4 Motorway bypass and renew overdue token tax on vehicle{' '}
                  <strong className="text-white font-semibold">MNL-7105</strong> before weekend loading.
                </p>
              </div>
            </>
          )}

          {/* =============================================================== */}
          {/* VIEW 2: ORDERS & BOOKINGS                                       */}
          {/* =============================================================== */}
          {activeTab === 'orders' && (
            <div className="bg-white rounded-[16px] border border-[#E8E8E4] shadow-[0_1px_3px_rgba(0,0,0,0.02)] overflow-hidden">
              <div className="p-5 border-b border-[#EFEFEB] flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-bold text-[#1A1D1C]">Active Freight Bookings & Biltys</h2>
                  <p className="text-xs text-[#787C7A]">
                    Manage consignments, dispatch trucks, and generate digital Bilty / CN receipts
                  </p>
                </div>
                <button
                  onClick={() => setShowBookingModal(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#DF6D3B] hover:bg-[#C85A2B] text-white text-xs font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  Create New Booking
                </button>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F8F8F6] text-[10.5px] font-bold uppercase tracking-wider text-[#787C7A] border-b border-[#E8E8E4]">
                      <th className="py-3.5 px-5">Bilty / Order ID</th>
                      <th className="py-3.5 px-4">Shipper / Client</th>
                      <th className="py-3.5 px-4">Origin → Destination</th>
                      <th className="py-3.5 px-4">Vehicle & Weight</th>
                      <th className="py-3.5 px-4">Net Freight</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-5 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F0EC] text-xs">
                    {orders
                      .filter(
                        (o) =>
                          !globalSearch ||
                          o.cnNumber.toLowerCase().includes(globalSearch.toLowerCase()) ||
                          o.client.toLowerCase().includes(globalSearch.toLowerCase()) ||
                          o.pickup.toLowerCase().includes(globalSearch.toLowerCase()) ||
                          o.dropoff.toLowerCase().includes(globalSearch.toLowerCase())
                      )
                      .map((ord) => (
                        <tr key={ord.id} className="hover:bg-[#FAF9F6] transition-colors">
                          <td className="py-3.5 px-5">
                            <div className="font-bold text-[#12453B]">{ord.cnNumber}</div>
                            <div className="text-[11px] text-[#787C7A]">
                              {ord.id} · {ord.date}
                            </div>
                          </td>
                          <td className="py-3.5 px-4 font-semibold text-[#1A1D1C]">{ord.client}</td>
                          <td className="py-3.5 px-4">
                            <div className="font-medium text-[#1A1D1C]">{ord.pickup}</div>
                            <div className="text-[#787C7A]">→ {ord.dropoff}</div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-[#1A1D1C]">{ord.vehicleType}</div>
                            <div className="text-[#787C7A]">{ord.weight}</div>
                          </td>
                          <td className="py-3.5 px-4 font-bold text-[#1A1D1C]">
                            {formatPKR(ord.freight)}
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${getBadgeStyle(
                                ord.status
                              )}`}
                            >
                              {ord.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-5 text-right space-x-2">
                            {ord.status === 'Pending' && (
                              <button
                                onClick={() => {
                                  setAssignModalOrder(ord);
                                  setSelectedDriverForAssign(drivers[0].name);
                                  setSelectedVehicleForAssign(fleet[4].regNo);
                                }}
                                className="px-3 py-1.5 rounded-full bg-[#12453B] hover:bg-[#0D352D] text-white font-semibold"
                              >
                                Dispatch
                              </button>
                            )}
                            <button
                              onClick={() => setBiltyModalOrder(ord)}
                              className="px-3 py-1.5 rounded-full bg-[#F4F4F1] hover:bg-[#E8E8E3] text-[#1A1D1C] font-semibold border border-[#E2E2DD]"
                            >
                              Digital Bilty
                            </button>
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* VIEW 3: DISPATCH & BILTY MANAGEMENT                             */}
          {/* =============================================================== */}
          {activeTab === 'dispatch' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Unassigned Queue */}
              <div className="bg-white rounded-[16px] border border-[#E8E8E4] p-5 shadow-[0_1px_3px_rgba(0,0,0,0.02)]">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-base font-bold text-[#1A1D1C]">Pending Dispatch Queue</h2>
                    <p className="text-xs text-[#787C7A]">Assign available vehicles & HTV drivers</p>
                  </div>
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#FDF1EC] text-[#DF6D3B]">
                    {orders.filter((o) => o.status === 'Pending').length} Unassigned
                  </span>
                </div>

                <div className="space-y-3">
                  {orders
                    .filter((o) => o.status === 'Pending')
                    .map((ord) => (
                      <div
                        key={ord.id}
                        className="p-4 rounded-[14px] bg-[#FAF9F6] border border-[#E8E8E4] space-y-2.5"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-[#12453B] bg-[#E7F3EF] px-2.5 py-0.5 rounded-full">
                            {ord.cnNumber}
                          </span>
                          <span className="text-xs font-bold text-[#1A1D1C]">
                            {formatPKR(ord.freight)}
                          </span>
                        </div>
                        <div className="text-sm font-bold text-[#1A1D1C]">{ord.client}</div>
                        <div className="text-xs text-[#5C605E]">
                          {ord.pickup} → {ord.dropoff}
                        </div>
                        <div className="pt-2.5 border-t border-[#EAEAE6] flex items-center justify-between">
                          <span className="text-xs text-[#787C7A]">
                            Req: <strong className="text-[#1A1D1C]">{ord.vehicleType}</strong> ({ord.weight})
                          </span>
                          <button
                            onClick={() => {
                              setAssignModalOrder(ord);
                              setSelectedDriverForAssign(drivers[3].name);
                              setSelectedVehicleForAssign(fleet[4].regNo);
                            }}
                            className="px-3.5 py-1.5 rounded-full bg-[#12453B] hover:bg-[#DF6D3B] text-white text-xs font-semibold transition-colors"
                          >
                            Assign Truck & Driver
                          </button>
                        </div>
                      </div>
                    ))}
                </div>
              </div>

              {/* Active Dispatched Trips */}
              <div className="bg-white rounded-[16px] border border-[#E8E8E4] p-5 shadow-[0_1px_3px_rgba(0,0,0,0.02)]">
                <div className="flex items-center justify-between mb-4">
                  <div>
                    <h2 className="text-base font-bold text-[#1A1D1C]">Active Corridor Dispatches</h2>
                    <p className="text-xs text-[#787C7A]">Print Consignment Notes (Bilty) or track GPS</p>
                  </div>
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-[#E7F3EF] text-[#12453B]">
                    {activeTrips.length} On Route
                  </span>
                </div>

                <div className="space-y-3">
                  {activeTrips.map((trip) => (
                    <div
                      key={trip.id}
                      className="p-4 rounded-[14px] bg-white border border-[#E8E8E4] space-y-2.5"
                    >
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-[#1A1D1C]">{trip.cnNumber}</span>
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold border ${getBadgeStyle(
                              trip.status
                            )}`}
                          >
                            {trip.status}
                          </span>
                        </div>
                        <span className="text-xs font-bold text-[#12453B] bg-[#EDF2F0] px-2.5 py-0.5 rounded-full">
                          {trip.vehicleNo}
                        </span>
                      </div>

                      <div className="text-xs font-semibold text-[#1A1D1C]">
                        {trip.pickup} → {trip.dropoff}
                      </div>
                      <div className="text-[11px] text-[#787C7A]">
                        Driver: <strong className="text-[#1A1D1C]">{trip.driver}</strong> · Checkpoint:{' '}
                        {trip.currentCity}
                      </div>

                      <div className="w-full h-1.5 bg-[#F0F0EC] rounded-full overflow-hidden">
                        <div
                          style={{ width: `${trip.progress}%` }}
                          className="h-full bg-[#DF6D3B] rounded-full"
                        />
                      </div>

                      <div className="pt-2 flex items-center justify-between">
                        <button
                          onClick={() => {
                            setSelectedTrackingId(trip.id);
                            setActiveTab('tracking');
                          }}
                          className="text-xs font-semibold text-[#12453B] hover:underline"
                        >
                          Track on Live GPS →
                        </button>
                        <button
                          onClick={() => setBiltyModalOrder(trip)}
                          className="px-3 py-1.5 rounded-full bg-[#FDF1EC] text-[#C85A2B] hover:bg-[#DF6D3B] hover:text-white text-xs font-semibold transition-colors"
                        >
                          Open Digital Bilty
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* VIEW 4: LIVE GPS MAP                                            */}
          {/* =============================================================== */}
          {activeTab === 'tracking' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Left 8 Cols: Deep Forest Emerald Corridor Map */}
              <div className="lg:col-span-8 rounded-[16px] bg-[#12453B] border border-[#0D352D] p-5 text-white flex flex-col justify-between min-h-[450px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-[#DF6D3B] animate-ping" />
                      <h2 className="text-base font-bold">
                        N-5 & M-2 National Freight Corridor Telemetry
                      </h2>
                    </div>
                    <p className="text-xs text-[#9BC0B6] mt-0.5">
                      Select any vehicle marker to inspect live speed, fuel & checkpoint ETA
                    </p>
                  </div>
                  <span className="px-3 py-1 rounded-full bg-[#195448] border border-[#286F60] text-[11px] font-semibold text-[#B5DFD2]">
                    GPS Satellite Active
                  </span>
                </div>

                {/* Stylized Vector Highway Corridor */}
                <div className="my-4 flex-1 flex items-center justify-center">
                  <svg viewBox="0 0 600 340" className="w-full h-full max-h-[320px] select-none">
                    <path
                      d="M 100,285 Q 195,245 245,215 T 345,160 T 435,112 L 490,62"
                      fill="none"
                      stroke="#1D5E51"
                      strokeWidth="8"
                      strokeLinecap="round"
                    />
                    <path
                      d="M 100,285 Q 195,245 245,215 T 345,160 T 435,112 L 490,62"
                      fill="none"
                      stroke="#DF6D3B"
                      strokeWidth="2.5"
                      strokeDasharray="6 6"
                    />

                    {[
                      { name: 'Karachi Port', x: 100, y: 285 },
                      { name: 'Sukkur', x: 225, y: 225 },
                      { name: 'Multan Hub', x: 325, y: 170 },
                      { name: 'Faisalabad', x: 388, y: 134 },
                      { name: 'Lahore', x: 442, y: 110 },
                      { name: 'Islamabad', x: 490, y: 62 }
                    ].map((city) => (
                      <g key={city.name}>
                        <circle
                          cx={city.x}
                          cy={city.y}
                          r="5"
                          fill="#12453B"
                          stroke="#A7C4BC"
                          strokeWidth="2"
                        />
                        <text
                          x={city.x}
                          y={city.y + 18}
                          textAnchor="middle"
                          fill="#D8EAE5"
                          fontSize="11"
                          fontWeight="600"
                        >
                          {city.name}
                        </text>
                      </g>
                    ))}

                    {activeTrips.map((trip, idx) => {
                      const coords = [
                        { x: 325, y: 170 },
                        { x: 468, y: 86 },
                        { x: 388, y: 134 }
                      ][idx % 3];
                      const isSel = selectedTrackedOrder?.id === trip.id;
                      return (
                        <g
                          key={trip.id}
                          onClick={() => setSelectedTrackingId(trip.id)}
                          className="cursor-pointer"
                        >
                          {isSel && (
                            <circle
                              cx={coords.x}
                              cy={coords.y}
                              r="18"
                              fill="rgba(223, 109, 59, 0.3)"
                            />
                          )}
                          <circle
                            cx={coords.x}
                            cy={coords.y}
                            r="10"
                            fill={isSel ? '#DF6D3B' : '#EDF2F0'}
                            stroke="#12453B"
                            strokeWidth="2.5"
                          />
                          <rect
                            x={coords.x - 34}
                            y={coords.y - 30}
                            width="68"
                            height="17"
                            rx="8"
                            fill={isSel ? '#DF6D3B' : '#195448'}
                          />
                          <text
                            x={coords.x}
                            y={coords.y - 18.5}
                            textAnchor="middle"
                            fill="#FFFFFF"
                            fontSize="9.5"
                            fontWeight="700"
                          >
                            {trip.vehicleNo}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>

                <div className="flex flex-wrap gap-2">
                  {activeTrips.map((trip) => (
                    <button
                      key={trip.id}
                      onClick={() => setSelectedTrackingId(trip.id)}
                      className={`px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all ${
                        selectedTrackedOrder?.id === trip.id
                          ? 'bg-[#DF6D3B] text-white'
                          : 'bg-[#195448] text-[#D8EAE5] hover:bg-[#216658]'
                      }`}
                    >
                      {trip.vehicleNo} · {trip.pickup.split(' ')[0]} → {trip.dropoff.split(' ')[0]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Right 4 Cols: Vehicle Telemetry White Card */}
              {selectedTrackedOrder && (
                <div className="lg:col-span-4 bg-white rounded-[16px] border border-[#E8E8E4] p-5 shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex flex-col justify-between space-y-4">
                  <div>
                    <div className="flex items-start justify-between pb-3.5 border-b border-[#F0F0EC]">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#DF6D3B]">
                          LIVE TELEMETRY
                        </span>
                        <h3 className="text-xl font-bold text-[#1A1D1C]">
                          {selectedTrackedOrder.vehicleNo}
                        </h3>
                        <p className="text-xs text-[#787C7A]">
                          {selectedTrackedOrder.vehicleType} · {selectedTrackedOrder.cnNumber}
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${getBadgeStyle(
                          selectedTrackedOrder.status
                        )}`}
                      >
                        {selectedTrackedOrder.status}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-3 my-4">
                      <div className="p-3.5 rounded-[12px] bg-[#F8F8F6] border border-[#EAEAE6]">
                        <div className="flex items-center gap-1.5 text-[11px] text-[#787C7A]">
                          <Gauge className="w-3.5 h-3.5 text-[#12453B]" />
                          Speed
                        </div>
                        <div className="text-lg font-bold text-[#1A1D1C] mt-1">
                          {selectedTrackedOrder.speed} <span className="text-xs font-normal">km/h</span>
                        </div>
                      </div>
                      <div className="p-3.5 rounded-[12px] bg-[#F8F8F6] border border-[#EAEAE6]">
                        <div className="flex items-center gap-1.5 text-[11px] text-[#787C7A]">
                          <Fuel className="w-3.5 h-3.5 text-[#DF6D3B]" />
                          Fuel Tank
                        </div>
                        <div className="text-lg font-bold text-[#1A1D1C] mt-1">
                          {selectedTrackedOrder.fuel}%
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2.5 text-xs">
                      <div className="flex justify-between py-1.5 border-b border-[#F3F3EF]">
                        <span className="text-[#787C7A]">Driver</span>
                        <span className="font-bold text-[#1A1D1C]">{selectedTrackedOrder.driver}</span>
                      </div>
                      <div className="flex justify-between py-1.5 border-b border-[#F3F3EF]">
                        <span className="text-[#787C7A]">Current Checkpoint</span>
                        <span className="font-bold text-[#12453B]">
                          {selectedTrackedOrder.currentCity}
                        </span>
                      </div>
                      <div className="flex justify-between py-1.5 border-b border-[#F3F3EF]">
                        <span className="text-[#787C7A]">Estimated Arrival</span>
                        <span className="font-bold text-[#1A1D1C]">{selectedTrackedOrder.eta}</span>
                      </div>
                    </div>
                  </div>

                  <button
                    onClick={() => setBiltyModalOrder(selectedTrackedOrder)}
                    className="w-full py-2.5 rounded-full bg-[#12453B] hover:bg-[#0D352D] text-white text-xs font-semibold"
                  >
                    Inspect Digital Bilty / CN
                  </button>
                </div>
              )}
            </div>
          )}

          {/* =============================================================== */}
          {/* VIEW 5: FLEET SCORECARD & VEHICLES / MAINTENANCE                */}
          {/* =============================================================== */}
          {(activeTab === 'fleet' || activeTab === 'scorecard') && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {fleet.map((vehicle) => (
                <div
                  key={vehicle.regNo}
                  className="bg-white rounded-[16px] border border-[#E8E8E4] p-5 shadow-[0_1px_3px_rgba(0,0,0,0.02)] flex flex-col justify-between space-y-4"
                >
                  <div>
                    <div className="flex items-start justify-between">
                      <div>
                        <span className="text-lg font-bold text-[#1A1D1C]">{vehicle.regNo}</span>
                        <p className="text-xs text-[#787C7A]">{vehicle.make}</p>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${getBadgeStyle(
                          vehicle.status
                        )}`}
                      >
                        {vehicle.status}
                      </span>
                    </div>

                    <div className="mt-3 flex items-center gap-2 text-xs">
                      <span className="px-2.5 py-1 rounded-full bg-[#F6F6F4] font-semibold text-[#1A1D1C]">
                        {vehicle.type}
                      </span>
                      <span className="px-2.5 py-1 rounded-full bg-[#E7F3EF] font-semibold text-[#12453B]">
                        Score: {vehicle.score}/100
                      </span>
                    </div>

                    <div className="mt-4 pt-3 border-t border-[#F0F0EC] space-y-2 text-xs">
                      <div className="flex justify-between">
                        <span className="text-[#787C7A]">Assigned Driver</span>
                        <span className="font-semibold text-[#1A1D1C]">{vehicle.driver}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#787C7A]">Token Tax</span>
                        <span
                          className={`font-semibold ${
                            vehicle.tokenTax.includes('Expired')
                              ? 'text-[#C83E37]'
                              : 'text-[#12453B]'
                          }`}
                        >
                          {vehicle.tokenTax}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#787C7A]">Fitness Certificate</span>
                        <span className="font-semibold text-[#1A1D1C]">{vehicle.fitness}</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#787C7A]">Diesel Efficiency</span>
                        <span className="font-bold text-[#DF6D3B]">{vehicle.avgKmL}</span>
                      </div>
                    </div>
                  </div>

                  {vehicle.alert ? (
                    <div className="p-2.5 rounded-xl bg-[#FDF1EC] border border-[#F5D2C3] text-[#C85A2B] text-[11px] font-semibold flex items-center gap-2">
                      <AlertTriangle className="w-4 h-4 shrink-0" />
                      <span>{vehicle.alert}</span>
                    </div>
                  ) : (
                    <div className="p-2.5 rounded-xl bg-[#E7F3EF] border border-[#C5E2D9] text-[#12453B] text-[11px] font-semibold flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span>Cleared for Highway Dispatch · {vehicle.odometer}</span>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {/* =============================================================== */}
          {/* VIEW 6: DRIVERS KHATA                                           */}
          {/* =============================================================== */}
          {activeTab === 'drivers' && (
            <div className="bg-white rounded-[16px] border border-[#E8E8E4] shadow-[0_1px_3px_rgba(0,0,0,0.02)] overflow-hidden">
              <div className="p-5 border-b border-[#EFEFEB]">
                <h2 className="text-base font-bold text-[#1A1D1C]">Drivers Khata & License Ledger</h2>
                <p className="text-xs text-[#787C7A]">
                  HTV/LTV license compliance, trip advances (Bhatta), and net payable balances
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F8F8F6] text-[10.5px] font-bold uppercase tracking-wider text-[#787C7A] border-b border-[#E8E8E4]">
                      <th className="py-3.5 px-5">Driver & CNIC</th>
                      <th className="py-3.5 px-4">License & Expiry</th>
                      <th className="py-3.5 px-4">Vehicle & OTD %</th>
                      <th className="py-3.5 px-4">Trip Advance</th>
                      <th className="py-3.5 px-5">Net Payable</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F0EC] text-xs">
                    {drivers.map((drv) => (
                      <tr key={drv.id} className="hover:bg-[#FAF9F6]">
                        <td className="py-3.5 px-5">
                          <div className="font-bold text-[#1A1D1C] text-sm">{drv.name}</div>
                          <div className="text-[#787C7A]">CNIC: {drv.cnic}</div>
                          <div className="text-[#787C7A] flex items-center gap-1 mt-0.5">
                            <Phone className="w-3 h-3" /> {drv.phone}
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-[#1A1D1C]">{drv.licenseType}</div>
                          <span
                            className={`inline-flex mt-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold border ${getBadgeStyle(
                              drv.licenseStatus
                            )}`}
                          >
                            Exp: {drv.licenseExpiry}
                          </span>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-bold text-[#12453B]">{drv.assignedVehicle}</div>
                          <div className="text-[#787C7A]">
                            {drv.totalTrips} trips · {drv.onTimePct}% On-Time
                          </div>
                        </td>
                        <td className="py-3.5 px-4 font-semibold text-[#DF6D3B]">
                          {formatPKR(drv.advanceGiven)}
                        </td>
                        <td className="py-3.5 px-5 font-bold text-[#12453B]">
                          {formatPKR(drv.payableSalary - drv.advanceGiven)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* VIEW 7: CUSTOMERS / SHIPPERS & ROUTE OPTIMIZATION               */}
          {/* =============================================================== */}
          {(activeTab === 'clients' || activeTab === 'routes') && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {clients.map((client) => {
                const usagePct = Math.round((client.usedCredit / client.creditLimit) * 100);
                return (
                  <div
                    key={client.id}
                    className="bg-white rounded-[16px] border border-[#E8E8E4] p-5 shadow-[0_1px_3px_rgba(0,0,0,0.02)] space-y-4"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#DF6D3B]">
                          {client.city} Corporate Shipper
                        </span>
                        <h3 className="text-base font-bold text-[#1A1D1C] mt-0.5">{client.name}</h3>
                        <p className="text-xs text-[#787C7A]">
                          POC: {client.contactPerson} · {client.phone}
                        </p>
                      </div>
                      <span className="px-3 py-1 rounded-full bg-[#EDF2F0] text-[#12453B] text-xs font-bold">
                        {client.activeOrders} Active Biltys
                      </span>
                    </div>

                    <div className="p-3 rounded-[12px] bg-[#F8F8F6] border border-[#EAEAE6] flex items-center justify-between text-xs">
                      <span className="text-[#787C7A]">Contract Corridor Tariff:</span>
                      <span className="font-bold text-[#1A1D1C]">
                        {client.contractRoute} · {client.contractRate}
                      </span>
                    </div>

                    <div>
                      <div className="flex justify-between text-xs mb-1.5">
                        <span className="text-[#787C7A]">
                          Credit Utilized:{' '}
                          <strong className="text-[#1A1D1C]">{formatPKR(client.usedCredit)}</strong>
                        </span>
                        <span className="text-[#787C7A]">
                          Limit: <strong>{formatPKR(client.creditLimit)}</strong> ({usagePct}%)
                        </span>
                      </div>
                      <div className="w-full h-2 bg-[#F0F0EC] rounded-full overflow-hidden">
                        <div
                          style={{ width: `${usagePct}%` }}
                          className={`h-full rounded-full ${
                            usagePct > 75 ? 'bg-[#DF6D3B]' : 'bg-[#12453B]'
                          }`}
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* =============================================================== */}
          {/* VIEW 8: ACCOUNTS, BILLING & TRIP P&L RECONCILIATION             */}
          {/* =============================================================== */}
          {(activeTab === 'accounts' || activeTab === 'reconciliation') && (
            <div className="bg-white rounded-[16px] border border-[#E8E8E4] shadow-[0_1px_3px_rgba(0,0,0,0.02)] overflow-hidden">
              <div className="p-5 border-b border-[#EFEFEB]">
                <h2 className="text-base font-bold text-[#1A1D1C]">
                  Client Invoices & Trip P&L Reconciliation
                </h2>
                <p className="text-xs text-[#787C7A]">
                  Gross freight minus diesel, toll & driver bhatta per consignment note
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-[#F8F8F6] text-[10.5px] font-bold uppercase tracking-wider text-[#787C7A] border-b border-[#E8E8E4]">
                      <th className="py-3.5 px-5">Invoice & Bilty</th>
                      <th className="py-3.5 px-4">Client & Corridor</th>
                      <th className="py-3.5 px-4">Gross Freight</th>
                      <th className="py-3.5 px-4">Fuel & Toll Cost</th>
                      <th className="py-3.5 px-4">Net Trip Profit</th>
                      <th className="py-3.5 px-4">Status</th>
                      <th className="py-3.5 px-5 text-right">Reconcile</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#F0F0EC] text-xs">
                    {invoices.map((inv) => {
                      const exp = inv.fuelCost + inv.tollBhatta;
                      const profit = inv.freight - exp;
                      return (
                        <tr key={inv.invNo} className="hover:bg-[#FAF9F6]">
                          <td className="py-3.5 px-5">
                            <div className="font-bold text-[#1A1D1C]">{inv.invNo}</div>
                            <div className="text-[#787C7A]">Ref: {inv.cnRef}</div>
                          </td>
                          <td className="py-3.5 px-4">
                            <div className="font-semibold text-[#1A1D1C]">{inv.client}</div>
                            <div className="text-[#787C7A]">{inv.route}</div>
                          </td>
                          <td className="py-3.5 px-4 font-bold text-[#1A1D1C]">
                            {formatPKR(inv.freight)}
                          </td>
                          <td className="py-3.5 px-4 font-medium text-[#DF6D3B]">
                            -{formatPKR(exp)}
                          </td>
                          <td className="py-3.5 px-4 font-bold text-[#12453B]">
                            {formatPKR(profit)}
                          </td>
                          <td className="py-3.5 px-4">
                            <span
                              className={`inline-flex px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${getBadgeStyle(
                                inv.status
                              )}`}
                            >
                              {inv.status}
                            </span>
                          </td>
                          <td className="py-3.5 px-5 text-right">
                            <button
                              onClick={() => toggleInvoiceStatus(inv.invNo)}
                              className="px-3.5 py-1.5 rounded-full bg-[#12453B] hover:bg-[#DF6D3B] text-white font-semibold transition-colors"
                            >
                              {inv.status === 'Paid' ? 'Mark Unpaid' : 'Mark Paid'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* =============================================================== */}
          {/* VIEW 9: ASK TMS AI & ROUTE ADVISOR                              */}
          {/* =============================================================== */}
          {(activeTab === 'ai' || activeTab === 'advisor') && (
            <div className="rounded-[16px] bg-[#12453B] text-white p-6 border border-[#0D352D] space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-[#DF6D3B] flex items-center justify-center text-white">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold">FleetPulse AI Dispatch Advisor</h2>
                    <p className="text-xs text-[#9BC0B6]">
                      Ask natural language questions about corridor margins, fuel leakage, or delays
                    </p>
                  </div>
                </div>
                <span className="px-3 py-1 rounded-full bg-[#DF6D3B] text-[11px] font-semibold">
                  AI-written · numbers verified
                </span>
              </div>

              <div className="bg-[#0E372F] rounded-[14px] p-4 space-y-3 max-h-72 overflow-y-auto border border-[#1E6053]">
                {aiMessages.map((m, idx) => (
                  <div
                    key={idx}
                    className={`p-3 rounded-xl text-xs leading-relaxed ${
                      m.role === 'assistant'
                        ? 'bg-[#164F44] text-[#E3F1ED] border border-[#246A5C]'
                        : 'bg-[#DF6D3B] text-white ml-auto max-w-md font-medium'
                    }`}
                  >
                    {m.text}
                  </div>
                ))}
              </div>

              <form onSubmit={handleAskAi} className="flex gap-2">
                <input
                  type="text"
                  value={aiQuery}
                  onChange={(e) => setAiQuery(e.target.value)}
                  placeholder="Ask e.g. 'Why did Multan hub have detention delays?' or 'Top driver fuel average?'"
                  className="flex-1 px-4 py-2.5 rounded-full bg-[#0E372F] border border-[#246A5C] text-xs text-white placeholder-[#8FB5AB] focus:outline-none focus:border-[#DF6D3B]"
                />
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-full bg-[#DF6D3B] hover:bg-[#C85A2B] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  Ask AI
                </button>
              </form>
            </div>
          )}
        </main>
      </div>

      {/* =================================================================== */}
      {/* MODAL 1: CREATE NEW BOOKING / BILTY                                 */}
      {/* =================================================================== */}
      {showBookingModal && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-[18px] max-w-lg w-full border border-[#E8E8E4] shadow-2xl overflow-hidden">
            <div className="px-6 py-4 bg-[#12453B] text-white flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">New Freight Booking</h3>
                <p className="text-[11px] text-[#A7C4BC]">
                  Auto-calculates corridor tariff & issues Consignment Note
                </p>
              </div>
              <button
                onClick={() => setShowBookingModal(false)}
                className="p-1.5 rounded-full text-[#A7C4BC] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateBooking} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-[#1A1D1C] mb-1">Shipper / Client</label>
                <select
                  value={newBooking.client}
                  onChange={(e) => setNewBooking({ ...newBooking, client: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E5E0] bg-[#FAF9F6] font-medium"
                >
                  {clients.map((c) => (
                    <option key={c.id} value={c.name}>
                      {c.name}
                    </option>
                  ))}
                  <option value="Nestlé Pakistan Ltd.">Nestlé Pakistan Ltd.</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#1A1D1C] mb-1">Origin City</label>
                  <select
                    value={newBooking.pickupCity}
                    onChange={(e) => setNewBooking({ ...newBooking, pickupCity: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E5E0] bg-[#FAF9F6]"
                  >
                    {['Karachi', 'Lahore', 'Islamabad', 'Faisalabad', 'Multan'].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#1A1D1C] mb-1">Pickup Hub</label>
                  <input
                    type="text"
                    value={newBooking.pickupArea}
                    onChange={(e) => setNewBooking({ ...newBooking, pickupArea: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E5E0]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#1A1D1C] mb-1">Destination City</label>
                  <select
                    value={newBooking.dropoffCity}
                    onChange={(e) => setNewBooking({ ...newBooking, dropoffCity: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E5E0] bg-[#FAF9F6]"
                  >
                    {['Lahore', 'Islamabad', 'Karachi', 'Faisalabad', 'Multan'].map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#1A1D1C] mb-1">Drop-off Terminal</label>
                  <input
                    type="text"
                    value={newBooking.dropoffArea}
                    onChange={(e) => setNewBooking({ ...newBooking, dropoffArea: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E5E0]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-[#1A1D1C] mb-1">Truck Type</label>
                  <select
                    value={newBooking.vehicleType}
                    onChange={(e) => setNewBooking({ ...newBooking, vehicleType: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E5E0] bg-[#FAF9F6]"
                  >
                    {Object.keys(VEHICLE_MULTIPLIER).map((v) => (
                      <option key={v} value={v}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#1A1D1C] mb-1">Cargo Weight</label>
                  <input
                    type="text"
                    value={newBooking.weight}
                    onChange={(e) => setNewBooking({ ...newBooking, weight: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E5E0]"
                  />
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#FDF1EC] border border-[#F5D2C3] flex items-center justify-between">
                <div>
                  <div className="text-[11px] font-bold uppercase text-[#C85A2B]">
                    Calculated Corridor Freight
                  </div>
                  <div className="text-[11px] text-[#787C7A]">
                    {newBooking.pickupCity} → {newBooking.dropoffCity} ({newBooking.vehicleType})
                  </div>
                </div>
                <div className="text-lg font-extrabold text-[#DF6D3B]">
                  {formatPKR(calculatedFreight)}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowBookingModal(false)}
                  className="px-4 py-2 rounded-full bg-[#F4F4F1] text-[#5C605E] font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-full bg-[#12453B] hover:bg-[#0D352D] text-white font-semibold"
                >
                  Confirm & Issue Bilty
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 2: ASSIGN DRIVER & VEHICLE                                    */}
      {/* =================================================================== */}
      {assignModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-[18px] max-w-md w-full border border-[#E8E8E4] shadow-2xl overflow-hidden">
            <div className="px-6 py-4 bg-[#12453B] text-white flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold">Dispatch Consignment</h3>
                <p className="text-[11px] text-[#A7C4BC]">
                  {assignModalOrder.cnNumber} · {assignModalOrder.pickup} → {assignModalOrder.dropoff}
                </p>
              </div>
              <button
                onClick={() => setAssignModalOrder(null)}
                className="p-1 text-[#A7C4BC] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmAssign} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-[#1A1D1C] mb-1">Assign Vehicle</label>
                <select
                  value={selectedVehicleForAssign}
                  onChange={(e) => setSelectedVehicleForAssign(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E5E0] bg-[#FAF9F6] font-semibold"
                >
                  {fleet
                    .filter((v) => v.status !== 'In-Maintenance')
                    .map((v) => (
                      <option key={v.regNo} value={v.regNo}>
                        {v.regNo} — {v.type} ({v.status})
                      </option>
                    ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#1A1D1C] mb-1">Assign HTV Driver</label>
                <select
                  value={selectedDriverForAssign}
                  onChange={(e) => setSelectedDriverForAssign(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5E5E0] bg-[#FAF9F6] font-semibold"
                >
                  {drivers.map((d) => (
                    <option key={d.id} value={d.name}>
                      {d.name} ({d.licenseType})
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAssignModalOrder(null)}
                  className="px-4 py-2 rounded-full bg-[#F4F4F1] text-[#5C605E] font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-full bg-[#DF6D3B] hover:bg-[#C85A2B] text-white font-semibold"
                >
                  Confirm Dispatch
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* MODAL 3: DIGITAL BILTY / CONSIGNMENT NOTE                           */}
      {/* =================================================================== */}
      {biltyModalOrder && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-[18px] max-w-xl w-full border border-[#E8E8E4] shadow-2xl overflow-hidden">
            <div className="bg-[#12453B] text-white px-6 py-4 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#DF6D3B] flex items-center justify-center font-extrabold text-white">
                  CN
                </div>
                <div>
                  <h3 className="text-base font-bold">DIGITAL BILTY / CONSIGNMENT NOTE</h3>
                  <p className="text-[11px] text-[#A7C4BC]">
                    FleetPulse TMS · Verified Electronic Proof of Dispatch
                  </p>
                </div>
              </div>
              <button
                onClick={() => setBiltyModalOrder(null)}
                className="p-1 text-[#A7C4BC] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-xs">
              <div className="flex items-center justify-between pb-4 border-b border-dashed border-[#D8D8D2]">
                <div>
                  <span className="text-[10px] font-bold uppercase text-[#8A8E8C]">
                    Consignment Number
                  </span>
                  <div className="text-xl font-black text-[#12453B]">{biltyModalOrder.cnNumber}</div>
                  <div className="text-[#787C7A] mt-0.5">
                    {biltyModalOrder.id} · {biltyModalOrder.date}
                  </div>
                </div>
                <div className="flex items-center gap-3 p-2.5 rounded-xl bg-[#F8F8F6] border border-[#E5E5E0]">
                  <QrCode className="w-10 h-10 text-[#12453B]" />
                  <div className="text-[10px] text-[#5C605E]">
                    <strong className="text-[#1A1D1C] block">E-POD QR Verified</strong>
                    Scan at Weighbridge
                    <br />& Destination Hub
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-[#F8F8F6] border border-[#EAEAE6]">
                  <span className="text-[10px] font-bold uppercase text-[#8A8E8C]">Consignor</span>
                  <div className="font-bold text-[#1A1D1C] text-sm mt-1">{biltyModalOrder.client}</div>
                  <div className="text-[#5C605E] mt-0.5">{biltyModalOrder.pickup}</div>
                </div>
                <div className="p-3.5 rounded-xl bg-[#F8F8F6] border border-[#EAEAE6]">
                  <span className="text-[10px] font-bold uppercase text-[#8A8E8C]">Consignee</span>
                  <div className="font-bold text-[#1A1D1C] text-sm mt-1">Regional Freight Hub</div>
                  <div className="text-[#5C605E] mt-0.5">{biltyModalOrder.dropoff}</div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-[#FDF1EC] border border-[#F5D2C3] flex items-center justify-between">
                <div>
                  <div className="font-bold text-[#1A1D1C]">Total Agreed Freight</div>
                  <div className="text-[11px] text-[#787C7A]">
                    Vehicle: {biltyModalOrder.vehicleNo || 'Pending'} · Driver:{' '}
                    {biltyModalOrder.driver || 'Unassigned'}
                  </div>
                </div>
                <div className="text-lg font-black text-[#DF6D3B]">
                  {formatPKR(biltyModalOrder.freight)}
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  onClick={() => {
                    triggerToast(`Printed ${biltyModalOrder.cnNumber}`);
                    setBiltyModalOrder(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full bg-[#12453B] hover:bg-[#0D352D] text-white font-semibold"
                >
                  <Printer className="w-4 h-4" />
                  Print Bilty
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}