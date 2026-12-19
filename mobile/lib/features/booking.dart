import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:uuid/uuid.dart';

import '../core/api.dart';
import '../ui/design.dart';
import '../ui/web_kit.dart';
import 'finance.dart' show BiltyDocument;

// New booking / edit booking, the same as the web (components/fleetpulse/booking-dialog.tsx).

const _uuid = Uuid();

/// Major Pakistani cities and freight hubs (web lib/cities.ts).
const pakistanCities = [
  'Karachi', 'Port Qasim', 'Lahore', 'Faisalabad', 'Rawalpindi', 'Islamabad', 'Multan', 'Hyderabad',
  'Gujranwala', 'Peshawar', 'Quetta', 'Sialkot', 'Sukkur', 'Sahiwal', 'Bahawalpur', 'Sargodha',
  'D.G. Khan', 'D.I. Khan', 'Gwadar', 'Larkana', 'Nawabshah', 'Mirpur Khas', 'Jacobabad', 'Shikarpur',
  'Khairpur', 'Thatta', 'Hub', 'Rahim Yar Khan', 'Sadiqabad', 'Khanewal', 'Vehari', 'Okara',
  'Kasur', 'Sheikhupura', 'Jhang', 'Chiniot', 'Gujrat', 'Jhelum', 'Mandi Bahauddin', 'Hafizabad',
  'Wazirabad', 'Attock', 'Taxila', 'Wah Cantt', 'Chakwal', 'Mianwali', 'Bhakkar', 'Layyah',
  'Muzaffargarh', 'Lodhran', 'Pakpattan', 'Burewala', 'Toba Tek Singh', 'Kamalia', 'Mardan',
  'Nowshera', 'Kohat', 'Abbottabad', 'Mansehra', 'Swat', 'Chitral', 'Gilgit', 'Muzaffarabad',
  'Mirpur', 'Torkham', 'Chaman', 'Zhob', 'Khuzdar', 'Turbat', 'Sibi', 'Taftan',
];

String _key(String v) => v.toLowerCase().replaceAll(RegExp('[^a-z0-9]'), '');
final _known = {
  for (final c in pakistanCities) _key(c): c,
  'dgkhan': 'D.G. Khan', 'deraghazikhan': 'D.G. Khan', 'dikhan': 'D.I. Khan', 'deraismailkhan': 'D.I. Khan',
  'pindi': 'Rawalpindi', 'isb': 'Islamabad', 'khi': 'Karachi', 'lhr': 'Lahore', 'fsd': 'Faisalabad',
  'ryk': 'Rahim Yar Khan', 'mirpurkhas': 'Mirpur Khas', 'portqasim': 'Port Qasim', 'wah': 'Wah Cantt',
};

/// "  lahore " → "Lahore", "dg khan" → "D.G. Khan", "new town" → "New Town".
String normalizeCity(String value) {
  final cleaned = value.trim().replaceAll(RegExp(r'\s+'), ' ');
  if (cleaned.isEmpty) return cleaned;
  final match = _known[_key(cleaned)];
  if (match != null) return match;
  return cleaned.split(' ').map((w) => w.isEmpty ? w : '${w[0].toUpperCase()}${w.substring(1).toLowerCase()}').join(' ');
}

const _units = {'ton': 'Ton', 'kg': 'KG', 'bell': 'Bell', 'ltr': 'Ltr', 'nag': 'Nag', 'carton': 'Carton', 'bag': 'Bag', 'pallet': 'Pallet'};
const _payments = {'on_account': 'On account', 'to_pay': 'To pay', 'paid': 'Paid'};

double _round6(num n) => (n * 1000000).roundToDouble() / 1000000;
double _num(String s) => double.tryParse(s.trim()) ?? 0;
String _tons(num v) => NumberFormat('#,##0.######', 'en_US').format(v);
String _numText(Object? v) {
  if (v == null || '$v'.isEmpty) return '';
  final n = amount(v);
  return n == n.roundToDouble() ? n.toInt().toString() : '$n';
}

class _Station {
  _Station({String? id, String city = '', String address = ''}) : id = id ?? _uuid.v4(), city = TextEditingController(text: city), address = TextEditingController(text: address);
  final String id;
  final TextEditingController city, address;
  void dispose() {
    city.dispose();
    address.dispose();
  }
}

class _Item {
  _Item({String? id, this.stationId = 'final', String description = '', String weight = '', String quantity = '', this.unit = ''})
    : id = id ?? _uuid.v4(),
      description = TextEditingController(text: description),
      weight = TextEditingController(text: weight),
      quantity = TextEditingController(text: quantity);
  final String id;
  String stationId;
  String unit;
  final TextEditingController description, weight, quantity;
  double get tons => _num(weight.text);
  void dispose() {
    description.dispose();
    weight.dispose();
    quantity.dispose();
  }
}

class _Allocation {
  final id = _uuid.v4();
  String vehicleId = '', driverId = '';
  final weight = TextEditingController();
  final itemWeights = <String, TextEditingController>{};
  bool allStops = false;
  final extraStops = <String>{};
  double itemTons(String id) => _num(itemWeights[id]?.text ?? '');
  void dispose() {
    weight.dispose();
    for (final c in itemWeights.values) {
      c.dispose();
    }
  }
}

/// Opens the booking form as a page. Returns true when something was saved.
Future<bool> openBookingEditor(BuildContext context, FleetApi api, {String? shipmentId, String? number}) async =>
    await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => Scaffold(
          appBar: AppBar(title: Text(shipmentId == null ? 'New booking' : 'Edit booking${number == null ? '' : ' · $number'}')),
          body: SafeArea(top: false, child: BookingEditor(api, shipmentId: shipmentId)),
        ),
      ),
    ) ==
    true;

/// Web rule: pending or assigned bookings can be edited (grouped loads only while pending).
bool canEditBooking(Json shipment) {
  final status = text(shipment['status'], '');
  final grouped = text(shipment['shipment_group_id'], '').isNotEmpty;
  return (status == 'pending' || status == 'assigned') && (!grouped || status == 'pending');
}

class BookingEditor extends StatefulWidget {
  const BookingEditor(this.api, {super.key, this.shipmentId});
  final FleetApi api;
  final String? shipmentId;
  @override
  State<BookingEditor> createState() => _BookingEditorState();
}

class _BookingEditorState extends State<BookingEditor> {
  final origin = TextEditingController(), destination = TextEditingController();
  final originAddress = TextEditingController(), destinationAddress = TextEditingController();
  final goods = TextEditingController(), freight = TextEditingController(), packages = TextEditingController();
  final receiver = TextEditingController(), receiverPhone = TextEditingController(), notes = TextEditingController();
  final stations = <_Station>[];
  final items = <_Item>[];
  final quantities = <String, TextEditingController>{}; // unit → amount (when there are no items)
  final allocations = <_Allocation>[];
  String clientId = '';
  String paymentMode = 'on_account';
  DateTime? pickup, eta;
  bool assignNow = false, saving = false, loading = true;
  Object? loadError;
  List<Json> clients = const [], trucks = const [], drivers = const [];
  bool optionsLoaded = false;
  Json? original;

  bool get editing => widget.shipmentId != null;
  bool get canEditCargo => !editing || text(original?['shipment_group_id'], '').isNotEmpty;

  @override
  void initState() {
    super.initState();
    for (final c in [origin, destination, freight]) {
      c.addListener(_refresh);
    }
    load();
  }

  void _refresh() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    for (final c in [origin, destination, originAddress, destinationAddress, goods, freight, packages, receiver, receiverPhone, notes, ...quantities.values]) {
      c.dispose();
    }
    for (final s in stations) {
      s.dispose();
    }
    for (final i in items) {
      i.dispose();
    }
    for (final a in allocations) {
      a.dispose();
    }
    for (final f in _focus.values) {
      f.dispose();
    }
    super.dispose();
  }

  Future<void> load() async {
    setState(() {
      loading = true;
      loadError = null;
    });
    try {
      clients = records(await widget.api.get('/api/shipments/customers'));
      if (!editing) {
        try {
          final options = object(await widget.api.get('/api/shipments/assignment-options'));
          trucks = records(options['trucks']);
          drivers = records(options['drivers']);
          optionsLoaded = true;
        } catch (e) {
          if (mounted) notify(context, 'Could not load free trucks and drivers: $e');
        }
      } else {
        final s = await widget.api.getObject('/api/shipments/${widget.shipmentId}');
        original = s;
        _fill(s);
      }
    } catch (e) {
      loadError = e;
    }
    if (mounted) setState(() => loading = false);
  }

  void _fill(Json s) {
    clientId = text(s['client_id'], '');
    origin.text = text(s['origin_city'], '');
    destination.text = text(s['destination_city'], '');
    originAddress.text = text(s['origin_address'], '');
    destinationAddress.text = text(s['destination_address'], '');
    goods.text = text(s['cargo_description'], '');
    freight.text = s['freight_amount'] == null ? '' : _numText(s['freight_amount']);
    packages.text = _numText(s['packages']);
    receiver.text = text(s['consignee_name'], '');
    receiverPhone.text = text(s['consignee_phone'], '');
    notes.text = text(s['notes'], '');
    paymentMode = text(s['payment_mode'], '').isEmpty ? 'on_account' : text(s['payment_mode']);
    pickup = DateTime.tryParse(text(s['pickup_at'], ''))?.toLocal();
    eta = DateTime.tryParse(text(s['eta'], ''))?.toLocal();
    final q = records(s['cargo_quantities']);
    if (q.isNotEmpty) {
      for (final row in q) {
        quantities[text(row['unit'])] = TextEditingController(text: _numText(row['quantity']));
      }
    } else if (amount(s['cargo_weight_tons']) > 0) {
      quantities['ton'] = TextEditingController(text: _numText(s['cargo_weight_tons']));
    }
    if (text(s['shipment_group_id'], '').isNotEmpty) {
      final stops = records(s['route_stops']);
      final finalId = stops.isEmpty ? null : text(stops.last['id']);
      for (final stop in stops.take(stops.isEmpty ? 0 : stops.length - 1)) {
        stations.add(_Station(id: text(stop['id']), city: text(stop['city'], ''), address: text(stop['address'], '')));
      }
      for (final item in records(s['group_items'])) {
        items.add(_Item(
          id: text(item['id']),
          stationId: text(item['station_id']) == finalId ? 'final' : text(item['station_id']),
          description: text(item['description'], ''),
          weight: _numText(item['weight_tons']),
          quantity: _numText(item['quantity']),
          unit: text(item['unit'], ''),
        ));
      }
    }
  }

  // ---------------------------------------------------------------- derived values

  List<Map<String, Object>> get quantityRows => [
    for (final e in quantities.entries)
      if (e.value.text.trim().isNotEmpty) {'unit': e.key, 'quantity': _num(e.value.text)},
  ];

  double get mass {
    if (items.isNotEmpty) return items.fold(0.0, (sum, i) => sum + i.tons);
    var t = 0.0;
    for (final row in quantityRows) {
      final q = row['quantity'] as double;
      if (row['unit'] == 'ton') t += q;
      if (row['unit'] == 'kg') t += q / 1000;
    }
    return _round6(t);
  }

  double get allocated => allocations.fold(0.0, (sum, a) => sum + _num(a.weight.text));

  /// Stops that have items, in route order (web stationGroups).
  List<(String, String, List<_Item>)> get stationGroups => [
    for (final (i, s) in stations.indexed) (s.id, s.city.text.trim().isEmpty ? 'Station ${i + 1}' : s.city.text.trim(), items.where((it) => it.stationId == s.id).toList()),
    ('final', destination.text.trim().isEmpty ? 'Final destination' : destination.text.trim(), items.where((it) => it.stationId == 'final').toList()),
  ].where((g) => g.$3.isNotEmpty).toList();

  String? get clientName {
    final c = clients.where((c) => text(c['id']) == clientId).firstOrNull;
    if (c != null) return text(c['name']);
    if (original != null && clientId == text(original!['client_id'])) return text(original!['client_name'], 'Current customer');
    return null;
  }

  // ---------------------------------------------------------------- actions

  void itemChanged(_Item item) {
    if (item.unit == 'kg' || item.unit == 'ton') {
      final q = double.tryParse(item.quantity.text.trim());
      item.weight.text = item.quantity.text.trim().isNotEmpty && q != null && q >= 0 ? _numText(_round6(item.unit == 'kg' ? q / 1000 : q)) : '';
    }
    setState(() {});
  }

  void selectTruck(_Allocation a, String vehicleId) {
    a.vehicleId = vehicleId;
    a.allStops = false;
    a.extraStops.clear();
    final capacity = amount(trucks.where((t) => text(t['id']) == vehicleId).firstOrNull?['capacity_tons']).toDouble();
    final others = allocations.where((o) => o != a);
    if (items.isNotEmpty) {
      var space = capacity < 0 ? 0.0 : capacity;
      for (final c in a.itemWeights.values) {
        c.text = '';
      }
      for (final g in stationGroups) {
        for (final item in g.$3) {
          final used = others.fold(0.0, (sum, o) => sum + o.itemTons(item.id));
          final available = (item.tons - used).clamp(0, double.infinity);
          final taken = _round6(space < available ? space : available);
          if (taken > 0) a.itemWeights.putIfAbsent(item.id, TextEditingController.new).text = _numText(taken);
          space = _round6(space - taken);
        }
      }
      a.weight.text = _numText(_round6(items.fold(0.0, (s, i) => s + a.itemTons(i.id))));
    } else {
      final rest = mass - others.fold(0.0, (sum, o) => sum + _num(o.weight.text));
      a.weight.text = _numText(_round6([capacity, rest < 0 ? 0.0 : rest].reduce((x, y) => x < y ? x : y)));
    }
    setState(() {});
  }

  void itemOnTruck(_Allocation a, String stationId) {
    a.extraStops.add(stationId);
    a.weight.text = _numText(_round6(items.fold(0.0, (s, i) => s + a.itemTons(i.id))));
    setState(() {});
  }

  Future<void> pickDate(bool isPickup) async {
    final value = await showDatePicker(
      context: context,
      firstDate: DateTime(2020),
      lastDate: DateTime(2100),
      initialDate: (isPickup ? pickup : eta) ?? DateTime.now(),
      helpText: isPickup ? 'Pickup date' : 'Expected delivery date',
    );
    if (value != null) setState(() => isPickup ? pickup = value : eta = value);
  }

  Future<void> submit() async {
    if (saving) return;
    if (clientId.isEmpty) return notify(context, 'Please select the customer');
    if (origin.text.trim().length < 2 || destination.text.trim().length < 2) return notify(context, 'Enter the from and to city');
    if (items.any((i) => i.description.text.trim().isEmpty || i.tons <= 0)) return notify(context, 'Enter a description and positive weight for every item');
    if (stations.any((s) => s.city.text.trim().isEmpty)) return notify(context, 'Enter the city for every delivery station');
    final m = mass;
    if (assignNow && (m == 0 || allocations.isEmpty || allocations.any((a) => a.vehicleId.isEmpty || a.driverId.isEmpty || _num(a.weight.text) <= 0))) {
      return notify(context, 'Choose each truck, driver and a positive cargo weight');
    }
    if (assignNow && allocated > m + 0.000001) return notify(context, 'Allocated weight exceeds booking weight');
    if (assignNow && (allocations.map((a) => a.vehicleId).toSet().length != allocations.length || allocations.map((a) => a.driverId).toSet().length != allocations.length)) {
      return notify(context, 'A truck or driver is selected more than once');
    }
    if (assignNow && items.any((i) => allocations.fold(0.0, (s, a) => s + a.itemTons(i.id)) > i.tons + 0.000001)) {
      return notify(context, "An item's allocated weight exceeds its total weight");
    }
    final overloaded = !assignNow
        ? <String>[]
        : [
            for (final a in allocations)
              if (trucks.where((t) => text(t['id']) == a.vehicleId).firstOrNull case final truck? when _num(a.weight.text) > amount(truck['capacity_tons']) + 0.000001)
                '${text(truck['registration_number'])}: ${_tons(_num(a.weight.text))} t / ${_tons(amount(truck['capacity_tons']))} t',
          ];
    if (overloaded.isNotEmpty &&
        !await confirmAction(context, 'Truck capacity exceeded', '${overloaded.join(' · ')}. This load is over capacity. Confirm only if you intend to create it anyway; the override will be recorded with your name and time.')) {
      return;
    }
    if (!mounted) return;
    if (!(_num(freight.text) > 0) &&
        !await confirmAction(context, 'Transport charges are empty', 'The bilty, trip summary and invoice will show Rs 0. You can add the charges later from the load page. Save anyway?')) {
      return;
    }
    final stops = records(original?['route_stops']);
    final finalId = stops.isNotEmpty ? text(stops.last['id']) : _uuid.v4();
    String? date(DateTime? d, bool endOfDay) => d == null ? null : DateTime(d.year, d.month, d.day, endOfDay ? 23 : 0, endOfDay ? 59 : 0).toUtc().toIso8601String();
    String? blank(TextEditingController c) => c.text.trim().isEmpty ? null : c.text.trim();
    final payload = <String, Object?>{
      'client_id': clientId,
      'origin_city': normalizeCity(origin.text),
      'destination_city': normalizeCity(destination.text),
      'cargo_description': goods.text.trim(),
      'cargo_quantities': items.isNotEmpty ? const [] : quantityRows,
      'cargo_weight_tons': m,
      if (canEditCargo) ...{
        'route_stops': [
          for (final s in stations) {'id': s.id, 'city': normalizeCity(s.city.text), 'address': s.address.text.trim()},
          {'id': finalId, 'city': normalizeCity(destination.text), 'address': destinationAddress.text.trim()},
        ],
        'cargo_items': [
          for (final i in items)
            {
              'id': i.id,
              'description': i.description.text.trim(),
              'station_id': i.stationId == 'final' ? finalId : i.stationId,
              'weight_tons': i.tons,
              if (i.quantity.text.trim().isNotEmpty) 'quantity': _num(i.quantity.text),
              if (i.unit.isNotEmpty) 'unit': i.unit,
            },
        ],
        if (!editing) ...{
          'confirm_over_capacity': overloaded.isNotEmpty,
          'allocations': !assignNow
              ? const []
              : [
                  for (final a in allocations)
                    {
                      'vehicle_id': a.vehicleId,
                      'driver_id': a.driverId,
                      'weight_tons': _num(a.weight.text),
                      if (items.isNotEmpty)
                        'item_weights': [
                          for (final i in items)
                            if (a.itemTons(i.id) > 0) {'item_id': i.id, 'weight_tons': a.itemTons(i.id)},
                        ],
                    },
                ],
        },
      },
      'freight_amount': _num(freight.text),
      'eta': date(eta, true),
      'pickup_at': date(pickup, false),
      'origin_address': blank(originAddress),
      'destination_address': blank(destinationAddress),
      'consignee_name': blank(receiver),
      'consignee_phone': blank(receiverPhone),
      'packages': packages.text.trim().isEmpty ? null : _num(packages.text),
      'payment_mode': paymentMode,
      'notes': blank(notes),
    };
    // Only send the customer when it changed, so an old (inactive) customer does not block other edits.
    if (original != null && text(original!['client_id']) == clientId) payload.remove('client_id');
    setState(() => saving = true);
    try {
      if (editing) {
        final record = object(await widget.api.patch('/api/shipments/${widget.shipmentId}', payload));
        if (!mounted) return;
        notify(context, 'Booking updated · ${text(record['shipment_number'], '')}');
        Navigator.of(context).pop(true);
      } else {
        final record = object(await widget.api.post('/api/shipments', payload));
        if (!mounted) return;
        notify(
          context,
          assignNow
              ? 'Booking saved · ${allocations.length} truck${allocations.length == 1 ? '' : 's'} assigned · ${_tons((m - allocated).clamp(0, double.infinity))} t awaiting allocation'
              : 'Booking saved · Bilty ${text(record['consignment_number'])} is ready to print. Shipment is waiting for a truck.',
        );
        // Open the bilty right away so it can be printed (web: printAfterCreate).
        Navigator.of(context).pushReplacement(
          MaterialPageRoute(
            builder: (_) => Scaffold(
              appBar: AppBar(title: Text('Bilty ${text(record['consignment_number'])}')),
              body: SafeArea(top: false, child: BiltyDocument(widget.api, text(record['id']))),
            ),
          ),
          result: true,
        );
      }
    } catch (e) {
      if (mounted) notify(context, e.toString());
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  // ---------------------------------------------------------------- build

  @override
  Widget build(BuildContext context) {
    if (loading) return const Center(child: CircularProgressIndicator.adaptive());
    if (loadError != null) return EmptyState(title: editing ? 'Could not load this booking' : 'Could not load customers', message: '$loadError', retry: load);
    return ColoredBox(
      color: slate50,
      child: LayoutBuilder(
        builder: (context, box) {
          final wide = box.maxWidth >= 1024;
          final pad = box.maxWidth >= 1024 ? 24.0 : 16.0;
          final blocks = [_routeBlock(), _cargoBlock(), _receiverBlock(), _truckBlock()];
          if (wide) {
            return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Expanded(
                child: ListView(
                  padding: EdgeInsets.fromLTRB(pad, 20, 10, 28),
                  children: [for (final (i, b) in blocks.indexed) ...[if (i > 0) const SizedBox(height: 20), b]],
                ),
              ),
              SizedBox(
                width: box.maxWidth >= 1280 ? 360 : 320,
                child: SingleChildScrollView(padding: EdgeInsets.fromLTRB(10, 20, pad, 28), child: _summary()),
              ),
            ]);
          }
          return ListView(
            padding: EdgeInsets.fromLTRB(pad, 16, pad, 28),
            children: [for (final b in [...blocks, _summary()]) ...[b, const SizedBox(height: 16)]],
          );
        },
      ),
    );
  }

  Widget _block({required int n, required IconData icon, required String title, required String hint, Widget? aside, required Widget child}) => Container(
    decoration: BoxDecoration(
      color: Colors.white,
      borderRadius: BorderRadius.circular(16),
      border: Border.all(color: slate200),
      boxShadow: [BoxShadow(color: slate900.withValues(alpha: .04), blurRadius: 2, offset: const Offset(0, 1))],
    ),
    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(20, 14, 20, 14),
        child: Row(children: [
          SizedBox(
            width: 40,
            height: 40,
            child: Stack(clipBehavior: Clip.none, children: [
              Positioned.fill(child: IconTile(icon, size: 36, radius: 12, bg: slate100, fg: const Color(0xFF475569))),
              Positioned(
                right: 0,
                top: -4,
                child: Container(
                  width: 17,
                  height: 17,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(color: slate900, shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 2)),
                  child: Text('$n', style: const TextStyle(fontSize: 9, fontWeight: FontWeight.w700, color: Colors.white)),
                ),
              ),
            ]),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: slate900)),
              Text(hint, style: const TextStyle(fontSize: 12, color: slate500)),
            ]),
          ),
          if (aside != null) ...[const SizedBox(width: 8), aside],
        ]),
      ),
      const Divider(height: 1, color: slate100),
      Padding(padding: const EdgeInsets.all(20), child: child),
    ]),
  );

  InputDecoration _dec(String label, {String? hint, Widget? suffix, Color? fill}) => InputDecoration(
    labelText: label,
    hintText: hint,
    suffixIcon: suffix,
    filled: fill != null,
    fillColor: fill,
  );

  Widget _field(TextEditingController c, String label, {String? hint, TextInputType? keyboard, int maxLines = 1, bool readOnly = false, ValueChanged<String>? onChanged, Color? fill}) => TextField(
    controller: c,
    keyboardType: keyboard,
    maxLines: maxLines,
    readOnly: readOnly,
    onChanged: onChanged ?? (_) => setState(() {}),
    decoration: _dec(label, hint: hint, fill: fill),
  );

  Widget _select(String label, String value, Map<String, String> options, ValueChanged<String> onChanged, {String? hint, Set<String> disabled = const {}, Color? fill}) => DropdownButtonFormField<String>(
    initialValue: options.containsKey(value) ? value : null,
    isExpanded: true,
    hint: hint == null ? null : Text(hint, overflow: TextOverflow.ellipsis),
    style: Theme.of(context).textTheme.bodyMedium!.copyWith(fontSize: 14, color: slate900),
    decoration: _dec(label, fill: fill),
    items: [
      for (final e in options.entries)
        DropdownMenuItem(
          value: e.key,
          enabled: !disabled.contains(e.key),
          child: Text(e.value, overflow: TextOverflow.ellipsis, style: TextStyle(color: disabled.contains(e.key) ? slate400 : null)),
        ),
    ],
    onChanged: (v) {
      if (v != null) onChanged(v);
    },
  );

  final _focus = <TextEditingController, FocusNode>{};

  Widget _city(TextEditingController c, String label, String hint) => RawAutocomplete<String>(
    textEditingController: c,
    focusNode: _focus.putIfAbsent(c, FocusNode.new),
    optionsBuilder: (v) => pakistanCities.where((city) => city.toLowerCase().contains(v.text.trim().toLowerCase())).take(8),
    onSelected: (v) => setState(() => c.text = v),
    fieldViewBuilder: (context, controller, focus, submit) => Focus(
      onFocusChange: (has) {
        if (!has && controller.text.trim().isNotEmpty) {
          final n = normalizeCity(controller.text);
          if (n != controller.text) controller.text = n;
        }
      },
      child: TextField(
        controller: controller,
        focusNode: focus,
        onSubmitted: (_) => submit(),
        decoration: _dec(label, hint: hint, suffix: const Icon(Icons.expand_more_rounded, size: 18, color: muted)),
      ),
    ),
    optionsViewBuilder: (context, select, options) => Align(
      alignment: Alignment.topLeft,
      child: Material(
        elevation: 8,
        borderRadius: BorderRadius.circular(12),
        color: Colors.white,
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxHeight: 256, maxWidth: 280),
          child: ListView(
            padding: const EdgeInsets.all(6),
            shrinkWrap: true,
            children: [
              for (final city in options)
                InkWell(
                  borderRadius: BorderRadius.circular(8),
                  onTap: () => select(city),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
                    child: Text(city, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w500, color: Color(0xFF31584F))),
                  ),
                ),
            ],
          ),
        ),
      ),
    ),
  );

  Widget _grid(List<Widget> children, {double minWidth = 240, int max = 2, double spacing = 16}) => ResponsiveGrid(minWidth: minWidth, maxColumns: max, spacing: spacing, children: children);

  Widget _smallButton(String label, IconData icon, VoidCallback onTap) => OutlinedButton.icon(
    onPressed: onTap,
    style: OutlinedButton.styleFrom(
      foregroundColor: slate700,
      minimumSize: const Size(0, 34),
      padding: const EdgeInsets.symmetric(horizontal: 10),
      side: const BorderSide(color: slate200),
      backgroundColor: Colors.white,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
      textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 12, fontWeight: FontWeight.w600),
    ),
    icon: Icon(icon, size: 14),
    label: Text(label),
  );

  Widget _remove(String tooltip, VoidCallback onTap) => IconButton(
    tooltip: tooltip,
    onPressed: onTap,
    style: IconButton.styleFrom(hoverColor: const Color(0xFFFFF1F2)),
    icon: const Icon(Icons.close_rounded, size: 17, color: slate400),
  );

  // 1. customer & route
  Widget _routeBlock() {
    final clientOptions = {for (final c in clients) text(c['id']): text(c['name'])};
    if (original != null && !clientOptions.containsKey(text(original!['client_id']))) {
      clientOptions[text(original!['client_id'])] = text(original!['client_name'], 'Current customer');
    }
    final df = DateFormat('dd MMM yyyy');
    Widget dateField(String label, DateTime? value, bool isPickup) => InkWell(
      onTap: () => pickDate(isPickup),
      borderRadius: BorderRadius.circular(12),
      child: InputDecorator(
        decoration: _dec(
          label,
          suffix: value == null
              ? const Icon(Icons.calendar_today_outlined, size: 17, color: muted)
              : IconButton(tooltip: 'Clear date', onPressed: () => setState(() => isPickup ? pickup = null : eta = null), icon: const Icon(Icons.close_rounded, size: 17)),
        ),
        child: Text(value == null ? 'Select date' : df.format(value), style: TextStyle(fontSize: 14, color: value == null ? slate400 : slate900)),
      ),
    );
    return _block(
      n: 1,
      icon: Icons.place_outlined,
      title: 'Customer & route',
      hint: 'Who is booking and where the goods go.',
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        LayoutBuilder(
          builder: (context, box) {
            final customer = _select('Customer', clientId, clientOptions, (v) => setState(() => clientId = v), hint: 'Select the customer who is booking');
            final cities = Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Expanded(child: _city(origin, 'From city', 'e.g. Karachi')),
              Padding(
                padding: const EdgeInsets.fromLTRB(8, 6, 8, 0),
                child: Tooltip(
                  message: 'Swap cities',
                  child: InkWell(
                    customBorder: const CircleBorder(),
                    onTap: () => setState(() {
                      final a = origin.text;
                      origin.text = destination.text;
                      destination.text = a;
                    }),
                    child: Container(
                      width: 40,
                      height: 40,
                      decoration: BoxDecoration(color: Colors.white, shape: BoxShape.circle, border: Border.all(color: slate200)),
                      child: const Icon(Icons.swap_horiz_rounded, size: 17, color: slate500),
                    ),
                  ),
                ),
              ),
              Expanded(child: _city(destination, 'To city', 'e.g. Lahore')),
            ]);
            if (box.maxWidth >= 760) {
              return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Expanded(flex: 10, child: customer), const SizedBox(width: 16), Expanded(flex: 16, child: cities)]);
            }
            return Column(children: [customer, const SizedBox(height: 16), cities]);
          },
        ),
        const SizedBox(height: 16),
        _grid([
          _field(originAddress, 'Pickup address', hint: 'e.g. Plot 12, SITE Area'),
          _field(destinationAddress, 'Delivery address', hint: 'e.g. Sundar Industrial Estate'),
        ]),
        if (canEditCargo) ...[
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(color: slate50, borderRadius: BorderRadius.circular(12), border: Border.all(color: slate200)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, spacing: 8, runSpacing: 8, children: [
                Text.rich(
                  TextSpan(children: [
                    const TextSpan(text: 'Stops on the way', style: TextStyle(fontWeight: FontWeight.w600, color: Color(0xFF475569))),
                    TextSpan(text: ' · ${stations.length + 1} stops including the final city', style: const TextStyle(color: slate400)),
                  ]),
                  style: const TextStyle(fontSize: 12),
                ),
                _smallButton('Add stop', Icons.add_rounded, () => setState(() => stations.add(_Station()))),
              ]),
              for (final (i, stop) in stations.indexed) ...[
                const SizedBox(height: 10),
                Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Container(
                    width: 24,
                    height: 24,
                    margin: const EdgeInsets.only(top: 14, right: 8),
                    alignment: Alignment.center,
                    decoration: const BoxDecoration(color: slate200, shape: BoxShape.circle),
                    child: Text('${i + 1}', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF475569))),
                  ),
                  Expanded(
                    child: _grid([
                      _city(stop.city, 'Stop city', 'e.g. Hyderabad'),
                      _field(stop.address, 'Stop address (optional)', fill: Colors.white),
                    ], spacing: 8, minWidth: 200),
                  ),
                  Padding(
                    padding: const EdgeInsets.only(top: 4),
                    child: _remove('Remove stop', () => setState(() {
                      stations.remove(stop);
                      for (final item in items.where((it) => it.stationId == stop.id)) {
                        item.stationId = 'final';
                      }
                      _focus.remove(stop.city)?.dispose();
                      stop.dispose();
                    })),
                  ),
                ]),
              ],
            ]),
          ),
        ],
        const SizedBox(height: 16),
        _grid([dateField('Pickup date', pickup, true), dateField('Expected delivery date', eta, false)]),
      ]),
    );
  }

  // 2. cargo & charges
  Widget _cargoBlock() {
    final m = mass;
    final stationOptions = {
      for (final (i, s) in stations.indexed) s.id: '${i + 1}. ${s.city.text.trim().isEmpty ? 'New stop' : s.city.text.trim()}',
      'final': 'Final · ${destination.text.trim().isEmpty ? 'destination' : destination.text.trim()}',
    };
    return _block(
      n: 2,
      icon: Icons.inventory_2_outlined,
      title: 'Cargo & charges',
      hint: 'What is sent, how much it weighs and what the customer pays.',
      aside: Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        decoration: BoxDecoration(color: slate100, borderRadius: BorderRadius.circular(99)),
        child: Text(m > 0 ? '${_tons(m)} t' : 'No weight yet', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF475569))),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        LayoutBuilder(
          builder: (context, box) {
            final a = _field(goods, 'Goods', hint: 'e.g. Textile rolls, 400 cartons');
            final b = _field(freight, 'Transport charges (PKR)', hint: 'e.g. 185000', keyboard: const TextInputType.numberWithOptions(decimal: true));
            final c = _field(packages, 'Packages (nag)', hint: 'e.g. 400', keyboard: TextInputType.number);
            if (box.maxWidth >= 760) {
              return Row(children: [Expanded(flex: 16, child: a), const SizedBox(width: 16), Expanded(flex: 10, child: b), const SizedBox(width: 16), Expanded(flex: 7, child: c)]);
            }
            return Column(children: [a, const SizedBox(height: 16), _grid([b, c], minWidth: 160)]);
          },
        ),
        const SizedBox(height: 16),
        const Text('Who pays the transport charges?', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF475569))),
        const SizedBox(height: 8),
        _grid([
          for (final e in _payments.entries)
            InkWell(
              onTap: () => setState(() => paymentMode = e.key),
              borderRadius: BorderRadius.circular(12),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
                decoration: BoxDecoration(
                  color: paymentMode == e.key ? slate900 : Colors.white,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: paymentMode == e.key ? slate900 : slate200),
                ),
                child: Row(children: [
                  Container(
                    width: 16,
                    height: 16,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(shape: BoxShape.circle, border: Border.all(color: paymentMode == e.key ? Colors.white : const Color(0xFFCBD5E1), width: 2)),
                    child: paymentMode == e.key ? Container(width: 6, height: 6, decoration: const BoxDecoration(color: Colors.white, shape: BoxShape.circle)) : null,
                  ),
                  const SizedBox(width: 8),
                  Text(e.value, style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: paymentMode == e.key ? Colors.white : slate700)),
                ]),
              ),
            ),
        ], minWidth: 150, max: 3, spacing: 8),
        if (canEditCargo) ...[
          const SizedBox(height: 20),
          Container(
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: slate200)),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
                child: Row(children: [
                  const Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text('Items', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: slate900)),
                      Text('Optional. Add items when goods go to different stops or need their own weight.', style: TextStyle(fontSize: 12, color: slate500)),
                    ]),
                  ),
                  const SizedBox(width: 8),
                  _smallButton('Add item', Icons.add_rounded, () => setState(() => items.add(_Item()))),
                ]),
              ),
              if (items.isNotEmpty) ...[
                const Divider(height: 1, color: slate100),
                Padding(
                  padding: const EdgeInsets.all(12),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    for (final (i, item) in items.indexed)
                      Container(
                        margin: const EdgeInsets.only(bottom: 8),
                        padding: const EdgeInsets.all(10),
                        decoration: BoxDecoration(color: slate50, borderRadius: BorderRadius.circular(10)),
                        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Expanded(
                            child: LayoutBuilder(
                              builder: (context, box) {
                                final desc = _field(item.description, 'Item ${i + 1}', hint: 'Description', fill: Colors.white);
                                final at = _select('Unload at', stationOptions.containsKey(item.stationId) ? item.stationId : 'final', stationOptions, (v) => setState(() => item.stationId = v), fill: Colors.white);
                                final w = _field(item.weight, 'Weight (t)', keyboard: const TextInputType.numberWithOptions(decimal: true), readOnly: item.unit == 'kg' || item.unit == 'ton', fill: Colors.white);
                                final q = _field(item.quantity, 'Qty', keyboard: const TextInputType.numberWithOptions(decimal: true), onChanged: (_) => itemChanged(item), fill: Colors.white);
                                final u = _select('Unit', item.unit, _units, (v) {
                                  item.unit = v;
                                  itemChanged(item);
                                }, fill: Colors.white);
                                if (box.maxWidth >= 900) {
                                  return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                    Expanded(flex: 20, child: desc),
                                    const SizedBox(width: 8),
                                    Expanded(flex: 13, child: at),
                                    const SizedBox(width: 8),
                                    Expanded(flex: 9, child: w),
                                    const SizedBox(width: 8),
                                    Expanded(flex: 8, child: q),
                                    const SizedBox(width: 8),
                                    Expanded(flex: 9, child: u),
                                  ]);
                                }
                                return _grid([desc, at, w, q, u], minWidth: 200, spacing: 8);
                              },
                            ),
                          ),
                          _remove('Remove item', () => setState(() {
                            items.remove(item);
                            for (final a in allocations) {
                              a.itemWeights.remove(item.id)?.dispose();
                            }
                            item.dispose();
                          })),
                        ]),
                      ),
                    Text('Total: ${_tons(m)} t', textAlign: TextAlign.end, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF475569))),
                  ]),
                ),
              ],
            ]),
          ),
        ],
        if (items.isEmpty) ...[
          const SizedBox(height: 16),
          DashedBox(
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Wrap(spacing: 12, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
                PopupMenuButton<String>(
                  tooltip: 'Select quantity units',
                  onSelected: (unit) => setState(() {
                    if (quantities.containsKey(unit)) {
                      quantities.remove(unit)?.dispose();
                    } else {
                      quantities[unit] = TextEditingController();
                    }
                  }),
                  itemBuilder: (_) => [
                    for (final e in _units.entries)
                      CheckedPopupMenuItem(value: e.key, checked: quantities.containsKey(e.key), child: Text(e.value)),
                  ],
                  child: Container(
                    height: 36,
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                    decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(8), border: Border.all(color: slate200)),
                    child: const Row(mainAxisSize: MainAxisSize.min, children: [
                      Icon(Icons.add_rounded, size: 14, color: slate700),
                      SizedBox(width: 6),
                      Text('Weight / quantity units', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: slate700)),
                      SizedBox(width: 4),
                      Icon(Icons.expand_more_rounded, size: 14, color: slate700),
                    ]),
                  ),
                ),
                const Text('Pick ton, kg, bags, cartons… and enter the amount. The weight is worked out for you.', style: TextStyle(fontSize: 12, color: slate500)),
              ]),
              if (quantities.isNotEmpty) ...[
                const SizedBox(height: 12),
                _grid([
                  for (final e in quantities.entries) _field(e.value, _units[e.key] ?? e.key, hint: 'Enter quantity', keyboard: const TextInputType.numberWithOptions(decimal: true)),
                ], minWidth: 160, max: 4, spacing: 12),
              ],
            ]),
          ),
        ],
      ]),
    );
  }

  // 3. receiver
  Widget _receiverBlock() => _block(
    n: 3,
    icon: Icons.person_outline_rounded,
    title: 'Receiver & notes',
    hint: 'Printed on the bilty and the driver trip sheet.',
    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      _grid([
        _field(receiver, 'Receiver name', hint: 'e.g. Al-Noor Traders'),
        _field(receiverPhone, 'Receiver phone', hint: 'e.g. 0300 1234567', keyboard: TextInputType.phone),
      ]),
      const SizedBox(height: 16),
      _field(notes, 'Notes', hint: 'Anything the office or driver should know', maxLines: 3),
    ]),
  );

  // 4. trucks
  Widget _truckBlock() {
    if (editing) {
      final reg = text(original?['registration_number'], '');
      return _block(
        n: 4,
        icon: Icons.local_shipping_outlined,
        title: 'Truck',
        hint: 'Trucks are assigned from the booking page.',
        child: reg.isNotEmpty
            ? Text.rich(
                TextSpan(children: [
                  const TextSpan(text: 'On truck '),
                  TextSpan(text: reg, style: const TextStyle(fontWeight: FontWeight.w700, color: slate900)),
                  TextSpan(text: '${text(original?['driver_name'], '').isEmpty ? '' : ' · ${original!['driver_name']}'}. Weight and stops cannot change once a truck is on it.'),
                ]),
                style: const TextStyle(fontSize: 13.5, color: Color(0xFF475569)),
              )
            : const Text('No truck yet. Save, then use “Assign truck” on the booking.', style: TextStyle(fontSize: 13.5, color: Color(0xFF475569))),
      );
    }
    final m = mass;
    final unassigned = (m - allocated).clamp(0, double.infinity);
    return _block(
      n: 4,
      icon: Icons.local_shipping_outlined,
      title: 'Assign truck',
      hint: 'Optional. You can also assign a truck later from the booking.',
      aside: Row(mainAxisSize: MainAxisSize.min, children: [
        const Text('Assign now', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF475569))),
        Switch.adaptive(
          value: assignNow,
          activeTrackColor: forest,
          inactiveTrackColor: const Color(0xFFCBD5E1),
          inactiveThumbColor: Colors.white,
          trackOutlineColor: const WidgetStatePropertyAll(Colors.transparent),
          onChanged: (v) => setState(() {
            assignNow = v;
            if (v && allocations.isEmpty) allocations.add(_Allocation());
          }),
        ),
      ]),
      child: !assignNow
          ? Container(
              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
              decoration: BoxDecoration(color: slate50, borderRadius: BorderRadius.circular(12)),
              child: const Text('The booking will wait for a truck. Turn on “Assign now” to pick trucks and drivers here.', style: TextStyle(fontSize: 13.5, color: slate500)),
            )
          : Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              const Text('Each truck gets its own bilty. Weight left over stays waiting for another truck.', style: TextStyle(fontSize: 12, color: slate500)),
              const SizedBox(height: 12),
              for (final (i, a) in allocations.indexed) ...[_truckCard(i, a), const SizedBox(height: 12)],
              Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, spacing: 12, runSpacing: 8, children: [
                _smallButton(allocations.isEmpty ? 'Add truck' : 'Add another truck', Icons.add_rounded, () => setState(() => allocations.add(_Allocation()))),
                Text(
                  'Waiting for a truck: ${_tons(unassigned)} t',
                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: unassigned > 0 && allocations.isNotEmpty ? amberInk : slate500),
                ),
              ]),
              if (!optionsLoaded) const Padding(padding: EdgeInsets.only(top: 8), child: Text('Loading free trucks and drivers…', style: TextStyle(fontSize: 12, color: slate500))),
            ]),
    );
  }

  Widget _truckCard(int index, _Allocation a) {
    final truck = trucks.where((t) => text(t['id']) == a.vehicleId).firstOrNull;
    final used = _num(a.weight.text);
    final capacity = amount(truck?['capacity_tons']).toDouble();
    final over = truck != null && used > capacity + 0.000001;
    final pct = capacity > 0 ? (used / capacity).clamp(0.0, 1.0) : 0.0;
    final groups = stationGroups;
    final visible = groups.where((g) => a.allStops || a.extraStops.contains(g.$1) || g.$3.any((it) => a.itemTons(it.id) > 0)).toList();
    final hidden = groups.where((g) => !visible.contains(g)).toList();
    return Container(
      decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: slate200)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 8, 8),
          child: Row(children: [
            const IconTile(Icons.local_shipping_outlined, size: 28, radius: 8, bg: slate100, fg: Color(0xFF475569)),
            const SizedBox(width: 10),
            Text('Truck ${index + 1}', style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: slate900)),
            if (truck != null) ...[const SizedBox(width: 8), Flexible(child: Text(text(truck['registration_number']), overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: slate500)))],
            const Spacer(),
            if (MediaQuery.sizeOf(context).width >= 640)
              Container(
                width: 96,
                height: 6,
                margin: const EdgeInsets.only(right: 8),
                decoration: BoxDecoration(color: slate100, borderRadius: BorderRadius.circular(99)),
                alignment: Alignment.centerLeft,
                child: FractionallySizedBox(
                  widthFactor: pct,
                  child: Container(decoration: BoxDecoration(color: over ? const Color(0xFFF59E0B) : forest, borderRadius: BorderRadius.circular(99))),
                ),
              ),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
              decoration: BoxDecoration(color: over ? const Color(0xFFFFFBEB) : slate100, borderRadius: BorderRadius.circular(99)),
              child: Text('${_tons(used)}${truck != null ? ' / ${_tons(capacity)}' : ''} t', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: over ? amberInk : slate700)),
            ),
            _remove('Remove truck', () => setState(() {
              allocations.remove(a);
              a.dispose();
            })),
          ]),
        ),
        const Divider(height: 1, color: slate100),
        Padding(
          padding: const EdgeInsets.all(16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            LayoutBuilder(
              builder: (context, box) {
                final t = _select(
                  'Free truck',
                  a.vehicleId,
                  {for (final c in trucks) text(c['id']): '${text(c['registration_number'])} · ${_tons(amount(c['capacity_tons']))} t'},
                  (v) => selectTruck(a, v),
                  hint: 'Select a truck',
                  disabled: {for (final o in allocations) if (o != a && o.vehicleId.isNotEmpty) o.vehicleId},
                );
                final d = _select(
                  'Free driver',
                  a.driverId,
                  {for (final c in drivers) text(c['id']): '${text(c['name'])} · ${text(c['employee_code'], '')}'},
                  (v) => setState(() => a.driverId = v),
                  hint: 'Select a driver',
                  disabled: {for (final o in allocations) if (o != a && o.driverId.isNotEmpty) o.driverId},
                );
                final w = _field(a.weight, 'Load (t)', keyboard: const TextInputType.numberWithOptions(decimal: true), readOnly: items.isNotEmpty);
                if (box.maxWidth >= 700) {
                  return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Expanded(child: t), const SizedBox(width: 12), Expanded(child: d), const SizedBox(width: 12), SizedBox(width: 160, child: w)]);
                }
                return _grid([t, d, w], minWidth: 220, spacing: 12);
              },
            ),
            if (over) ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                decoration: BoxDecoration(color: const Color(0xFFFFFBEB), borderRadius: BorderRadius.circular(8)),
                child: Text('${_tons(used - capacity)} t over capacity. Saving will ask you to confirm.', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF92400E))),
              ),
            ],
            if (items.isNotEmpty) ...[
              const SizedBox(height: 12),
              const Divider(height: 1, color: slate100),
              const SizedBox(height: 12),
              Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, spacing: 8, runSpacing: 8, children: [
                const Text('Items on this truck', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF475569))),
                Wrap(spacing: 6, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                  if (truck != null)
                    TextButton.icon(
                      onPressed: () => selectTruck(a, a.vehicleId),
                      style: TextButton.styleFrom(foregroundColor: const Color(0xFF475569), textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 12, fontWeight: FontWeight.w600), visualDensity: VisualDensity.compact),
                      icon: const Icon(Icons.refresh_rounded, size: 13),
                      label: const Text('Auto-fill'),
                    ),
                  _miniToggle(a),
                  if (!a.allStops && hidden.isNotEmpty)
                    PopupMenuButton<String>(
                      tooltip: 'Show a stop',
                      onSelected: (id) => setState(() => a.extraStops.add(id)),
                      itemBuilder: (_) => [for (final g in hidden) PopupMenuItem(value: g.$1, child: Text(g.$2))],
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
                        decoration: BoxDecoration(borderRadius: BorderRadius.circular(8), border: Border.all(color: const Color(0xFFCBD5E1))),
                        child: const Row(mainAxisSize: MainAxisSize.min, children: [
                          Icon(Icons.add_rounded, size: 12, color: Color(0xFF475569)),
                          SizedBox(width: 4),
                          Text('Stop', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF475569))),
                        ]),
                      ),
                    ),
                ]),
              ]),
              const SizedBox(height: 8),
              if (visible.isEmpty)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                  decoration: BoxDecoration(borderRadius: BorderRadius.circular(8), border: Border.all(color: const Color(0xFFCBD5E1))),
                  child: const Text('Pick a truck to fill its items, or add a stop above.', style: TextStyle(fontSize: 12, color: slate500)),
                )
              else
                _grid([
                  for (final g in visible)
                    Container(
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(color: slate50, borderRadius: BorderRadius.circular(8)),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                        Row(children: [
                          const Icon(Icons.place_outlined, size: 13, color: Color(0xFFF97316)),
                          const SizedBox(width: 4),
                          Expanded(child: Text(g.$2, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: slate900))),
                          Text(
                            '${_tons(g.$3.fold(0.0, (s, it) => s + a.itemTons(it.id)))} / ${_tons(g.$3.fold(0.0, (s, it) => s + it.tons))} t',
                            style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: slate500),
                          ),
                        ]),
                        const SizedBox(height: 8),
                        for (final it in g.$3)
                          Padding(
                            padding: const EdgeInsets.only(bottom: 8),
                            child: Row(children: [
                              Expanded(
                                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                  Text(it.description.text.trim().isEmpty ? 'Item' : it.description.text.trim(), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: slate700)),
                                  Text('${_tons(it.tons)} t', style: const TextStyle(fontSize: 11, color: slate400)),
                                ]),
                              ),
                              const SizedBox(width: 8),
                              SizedBox(
                                width: 120,
                                child: TextField(
                                  controller: a.itemWeights.putIfAbsent(it.id, TextEditingController.new),
                                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                                  onChanged: (_) => itemOnTruck(a, g.$1),
                                  decoration: _dec('On truck (t)', fill: Colors.white),
                                ),
                              ),
                            ]),
                          ),
                      ]),
                    ),
                ], minWidth: 280, spacing: 8),
            ],
          ]),
        ),
      ]),
    );
  }

  Widget _miniToggle(_Allocation a) => Container(
    padding: const EdgeInsets.all(2),
    decoration: BoxDecoration(color: slate100, borderRadius: BorderRadius.circular(8)),
    child: Row(mainAxisSize: MainAxisSize.min, children: [
      for (final (label, value) in [('On truck', false), ('All stops', true)])
        GestureDetector(
          onTap: () => setState(() => a.allStops = value),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
            decoration: BoxDecoration(color: a.allStops == value ? Colors.white : Colors.transparent, borderRadius: BorderRadius.circular(6)),
            child: Text(label, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: a.allStops == value ? slate900 : slate500)),
          ),
        ),
    ]),
  );

  // summary
  Widget _summary() {
    final m = mass;
    final charges = _num(freight.text);
    final missing = [
      if (clientId.isEmpty) 'customer',
      if (origin.text.trim().length < 2) 'from city',
      if (destination.text.trim().length < 2) 'to city',
    ];
    final cities = [
      (origin.text.trim().isEmpty ? 'From' : origin.text.trim(), origin.text.trim().isNotEmpty),
      for (final (i, s) in stations.indexed) (s.city.text.trim().isEmpty ? 'Station ${i + 1}' : s.city.text.trim(), s.city.text.trim().isNotEmpty),
      (destination.text.trim().isEmpty ? 'To' : destination.text.trim(), destination.text.trim().isNotEmpty),
    ];
    final df = DateFormat('yyyy-MM-dd');
    Widget fact(String label, String value, {Color color = slate900}) => Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(label, style: const TextStyle(fontSize: 13.5, color: slate500)),
        const SizedBox(width: 12),
        Expanded(child: Text(value, textAlign: TextAlign.end, style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: color))),
      ]),
    );
    final facts = [
      fact('Weight', m > 0 ? '${_tons(m)} t' : '—'),
      fact('Charges', charges > 0 ? money(charges) : 'Not set', color: charges > 0 ? slate900 : const Color(0xFFD97706)),
      fact('Payment', _payments[paymentMode] ?? 'On account'),
      if (pickup != null || eta != null) fact('Dates', '${pickup == null ? '—' : df.format(pickup!)} → ${eta == null ? '—' : df.format(eta!)}'),
      if (!editing && assignNow) fact('Trucks', '${allocations.where((a) => a.vehicleId.isNotEmpty).length} · ${_tons(allocated)} t'),
    ];
    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: slate200),
        boxShadow: [BoxShadow(color: slate900.withValues(alpha: .06), blurRadius: 3, offset: const Offset(0, 1))],
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(editing ? 'BOOKING' : 'NEW BOOKING', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: slate500, letterSpacing: 1)),
            const SizedBox(height: 4),
            Text(clientName ?? 'Customer', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: clientName == null ? const Color(0xFFCBD5E1) : slate900)),
          ]),
        ),
        const Divider(height: 1, color: slate100),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            for (final (i, c) in cities.indexed)
              SizedBox(
                height: 30,
                child: Stack(children: [
                  if (i < cities.length - 1) Positioned(left: 7, top: 18, bottom: -2, child: Container(width: 2, color: slate200)),
                  Row(children: [
                    Container(
                      width: 16,
                      height: 16,
                      decoration: BoxDecoration(
                        color: Colors.white,
                        shape: BoxShape.circle,
                        border: Border.all(width: 3, color: i == 0 ? const Color(0xFF4F46E5) : i == cities.length - 1 ? const Color(0xFFF97316) : const Color(0xFFCBD5E1)),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(child: Text(c.$1, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: c.$2 ? slate900 : const Color(0xFFCBD5E1)))),
                  ]),
                ]),
              ),
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12),
              decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: slate200)),
              child: Column(children: [for (final (i, f) in facts.indexed) ...[if (i > 0) const Divider(height: 1, color: slate100), f]]),
            ),
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(color: missing.isEmpty ? const Color(0xFFECFDF5) : const Color(0xFFFFFBEB), borderRadius: BorderRadius.circular(12)),
              child: Row(children: [
                if (missing.isEmpty) ...[const Icon(Icons.check_rounded, size: 14, color: Color(0xFF065F46)), const SizedBox(width: 8)],
                Expanded(
                  child: Text(
                    missing.isEmpty ? 'Ready to save' : 'Still needed: ${missing.join(', ')}',
                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: missing.isEmpty ? const Color(0xFF065F46) : const Color(0xFF92400E)),
                  ),
                ),
              ]),
            ),
          ]),
        ),
        Container(
          color: const Color(0x99F8FAFC),
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            FilledButton.icon(
              onPressed: saving ? null : submit,
              style: FilledButton.styleFrom(
                backgroundColor: forest,
                minimumSize: const Size(0, 44),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 14, fontWeight: FontWeight.w600),
              ),
              icon: saving ? const SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Icon(Icons.check_rounded, size: 16),
              label: Text(editing ? 'Save changes' : 'Save & make bilty'),
            ),
            const SizedBox(height: 8),
            OutlinedButton(
              onPressed: () => Navigator.of(context).maybePop(),
              style: OutlinedButton.styleFrom(
                foregroundColor: slate700,
                backgroundColor: Colors.white,
                minimumSize: const Size(0, 44),
                side: const BorderSide(color: slate200),
                shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 14, fontWeight: FontWeight.w600),
              ),
              child: Text(editing ? 'Cancel' : 'Close'),
            ),
          ]),
        ),
      ]),
    );
  }
}

/// Box with a dashed border (web: border-dashed).
class DashedBox extends StatelessWidget {
  const DashedBox({super.key, required this.child});
  final Widget child;
  @override
  Widget build(BuildContext context) => CustomPaint(
    painter: _DashPainter(),
    child: Padding(padding: const EdgeInsets.all(12), child: child),
  );
}

class _DashPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = const Color(0xFFCBD5E1)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1;
    final path = Path()..addRRect(RRect.fromRectAndRadius(Offset.zero & size, const Radius.circular(12)));
    for (final metric in path.computeMetrics()) {
      for (var d = 0.0; d < metric.length; d += 9) {
        canvas.drawPath(metric.extractPath(d, d + 5), paint);
      }
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
