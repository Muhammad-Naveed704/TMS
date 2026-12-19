import 'package:flutter/material.dart';

import '../core/api.dart';
import '../ui/design.dart';

// Next-step actions for a booking, the same as the web (components/fleetpulse/shipment-actions.tsx
// and assign-truck-dialog.tsx): assign a truck, start the trip, mark delivered, cancel.

String _tons(Object? value) {
  final n = amount(value);
  final shown = n == n.roundToDouble() ? n.toStringAsFixed(0) : n.toStringAsFixed(2).replaceFirst(RegExp(r'0+$'), '');
  return '$shown t';
}

num _round6(num value) => (value * 1000000).round() / 1000000;

Future<bool> _confirm(BuildContext context, {required String title, required String detail, required String yes, bool danger = false}) async =>
    await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(title, style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700)),
        content: Text(detail, style: const TextStyle(color: muted, height: 1.4)),
        actions: [
          OutlinedButton(onPressed: () => Navigator.pop(context, false), child: const Text('No')),
          FilledButton(
            style: danger ? FilledButton.styleFrom(backgroundColor: rose) : null,
            onPressed: () => Navigator.pop(context, true),
            child: Text(yes),
          ),
        ],
      ),
    ) ??
    false;

/// Start the trip (assigned → on the way) or mark delivered (on the way → delivered), after a clear
/// question. Bookings on one trip move together, so the question says how many others it affects.
/// Returns the new status, or null when cancelled or failed.
Future<String?> advanceShipment(BuildContext context, FleetApi api, Json shipment) async {
  final status = text(shipment['status'], '');
  final next = status == 'assigned' ? 'in_transit' : (status == 'in_transit' || status == 'delayed' ? 'delivered' : null);
  if (next == null) return null;
  final starting = next == 'in_transit';
  final number = text(shipment['shipment_number']);
  var tripNo = text(shipment['load_number'], '');
  int? others = shipment['load_id'] == null ? 0 : null;
  if (shipment['load_id'] != null) {
    try {
      final trip = await api.getObject('/api/loads/${Uri.encodeComponent(text(shipment['load_id'], ''))}');
      tripNo = text(trip['load_number'], tripNo);
      others = records(trip['shipments'])
          .where((s) => s['id'] != shipment['id'] && (starting ? s['status'] == 'assigned' : !['delivered', 'cancelled'].contains(s['status'])))
          .length;
    } catch (_) {
      /* still ask, with a general message */
    }
  }
  String plural(int n) => n == 1 ? '$n shipment' : '$n shipments';
  final title = starting ? ((others ?? 0) > 0 ? 'Start the whole trip $tripNo?' : 'Start trip for $number?') : 'Mark $number as delivered?';
  final detail = starting
      ? (others == null
            ? 'This booking is on trip $tripNo. Starting it starts the whole trip with all its shipments.'
            : others > 0
            ? 'This starts the whole trip $tripNo with ${plural(others + 1)}. All of them will show as On the way.'
            : 'The truck leaves now. This booking will show as On the way.')
      : (others == null
            ? 'Only this booking is marked delivered. Trip $tripNo closes when all its shipments are delivered.'
            : others > 0
            ? 'Only this booking is marked delivered. Trip $tripNo stays on the road until its other ${plural(others)} ${others == 1 ? 'is' : 'are'} delivered.'
            : 'This booking will be marked Delivered and the truck and driver will be free again.');
  if (!context.mounted) return null;
  if (!await _confirm(context, title: title, detail: detail, yes: starting ? 'Yes, start' : 'Yes, delivered')) return null;
  try {
    await api.patch('/api/shipments/${Uri.encodeComponent(text(shipment['id'], ''))}', {
      'status': next,
      'progress': next == 'delivered' ? 100 : (amount(shipment['progress']) > 10 ? amount(shipment['progress']) : 10),
      'current_location': next == 'delivered' ? shipment['destination_city'] : shipment['origin_city'],
    });
    if (context.mounted) notify(context, next == 'delivered' ? 'Delivery completed · $number' : 'Trip started · ${tripNo.isEmpty ? number : tripNo}');
    return next;
  } catch (failure) {
    if (context.mounted) notify(context, failure.toString());
    return null;
  }
}

/// Cancel a booking that has not left yet. Returns true when cancelled.
Future<bool> cancelShipment(BuildContext context, FleetApi api, Json shipment) async {
  final number = text(shipment['shipment_number']);
  final yes = await _confirm(
    context,
    title: 'Cancel booking $number?',
    detail: shipment['status'] == 'assigned' ? 'The truck will be taken off this booking. This cannot be undone.' : 'This cannot be undone.',
    yes: 'Yes, cancel it',
    danger: true,
  );
  if (!yes) return false;
  try {
    await api.patch('/api/shipments/${Uri.encodeComponent(text(shipment['id'], ''))}', {'status': 'cancelled'});
    if (context.mounted) notify(context, 'Booking cancelled · $number');
    return true;
  } catch (failure) {
    if (context.mounted) notify(context, failure.toString());
    return false;
  }
}

/// Opens the assign sheet. Returns true when a truck (or a planned trip) was given.
Future<bool> assignTruck(BuildContext context, FleetApi api, Json shipment) async {
  final wide = MediaQuery.sizeOf(context).width >= 700;
  final sheet = AssignTruckSheet(api: api, shipment: shipment);
  final done = wide
      ? await showDialog<bool>(
          context: context,
          barrierColor: const Color(0x8C082D27),
          builder: (_) => Dialog(
            insetPadding: const EdgeInsets.all(24),
            backgroundColor: const Color(0xFFF4F8F6),
            shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
            clipBehavior: Clip.antiAlias,
            child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 760, maxHeight: 820), child: sheet),
          ),
        )
      : await showModalBottomSheet<bool>(
          context: context,
          isScrollControlled: true,
          useSafeArea: true,
          backgroundColor: const Color(0xFFF4F8F6),
          shape: const RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(24))),
          clipBehavior: Clip.antiAlias,
          builder: (_) => FractionallySizedBox(heightFactor: .94, child: sheet),
        );
  return done == true;
}

class AssignTruckSheet extends StatefulWidget {
  const AssignTruckSheet({super.key, required this.api, required this.shipment});
  final FleetApi api;
  final Json shipment;
  @override
  State<AssignTruckSheet> createState() => _AssignTruckSheetState();
}

class _AssignTruckSheetState extends State<AssignTruckSheet> {
  Json? options;
  String? error;
  String mode = 'new';
  String? vehicleId, driverId, tripId;
  bool partial = false, saving = false;
  final partWeight = TextEditingController();

  Json get shipment => widget.shipment;
  num get weight => amount(object(options?['shipment'])['cargo_weight_tons']);
  List<Json> get trucks => records(options?['trucks']);
  List<Json> get drivers => records(options?['drivers']);
  List<Json> get planned => records(options?['planned_trips']);

  @override
  void initState() {
    super.initState();
    widget.api.getObject('/api/shipments/${Uri.encodeComponent(text(shipment['id'], ''))}/assign').then((result) {
      if (!mounted) return;
      setState(() {
        options = result;
        final fitsTrip = planned.any((trip) => amount(trip['capacity_tons']) - amount(trip['used_tons']) > 0 && weight > 0);
        if (trucks.isEmpty && fitsTrip) mode = 'trip';
        final best = bestTruck;
        if (best != null) pickTruck(text(best['id'], ''));
        if (drivers.length == 1) driverId = text(drivers.first['id'], '');
      });
    }).catchError((Object failure) {
      if (mounted) setState(() => error = failure.toString());
    });
  }

  @override
  void dispose() {
    partWeight.dispose();
    super.dispose();
  }

  /// Best fit: the smallest free truck that carries the whole booking.
  Json? get bestTruck {
    final fit = trucks.where((t) => amount(t['capacity_tons']) >= weight).toList()
      ..sort((a, b) => amount(a['capacity_tons']).compareTo(amount(b['capacity_tons'])));
    return fit.firstOrNull;
  }

  List<Json> get trucksSorted {
    final list = [...trucks];
    list.sort((a, b) {
      final fa = amount(a['capacity_tons']) >= weight ? 0 : 1;
      final fb = amount(b['capacity_tons']) >= weight ? 0 : 1;
      if (fa != fb) return fa - fb;
      return fa == 0 ? amount(a['capacity_tons']).compareTo(amount(b['capacity_tons'])) : amount(b['capacity_tons']).compareTo(amount(a['capacity_tons']));
    });
    return list;
  }

  Json? get truck => trucks.where((t) => t['id'] == vehicleId).firstOrNull;
  Json? get trip => planned.where((t) => t['id'] == tripId).firstOrNull;
  num get space => mode == 'new' ? amount(truck?['capacity_tons']) : (amount(trip?['capacity_tons']) - amount(trip?['used_tons'])).clamp(0, double.infinity);
  bool get picked => mode == 'new' ? truck != null : trip != null;
  num get sending => partial ? (num.tryParse(partWeight.text.trim()) ?? 0) : weight;
  bool get tooHeavy => picked && sending > space + 0.000001;
  num get left => _round6((weight - sending).clamp(0, double.infinity));
  bool get canAssign => options != null && picked && sending > 0 && sending <= weight + 0.000001 && !tooHeavy && (mode == 'trip' || driverId != null);

  void fitTo(num free) {
    if (weight > free) {
      partial = true;
      partWeight.text = '${_round6(free)}';
    } else {
      partial = false;
      partWeight.clear();
    }
  }

  void pickTruck(String id) {
    vehicleId = id;
    fitTo(amount(truck?['capacity_tons']));
  }

  void pickTrip(String id) {
    tripId = id;
    fitTo((amount(trip?['capacity_tons']) - amount(trip?['used_tons'])).clamp(0, double.infinity));
  }

  Future<void> submit() async {
    if (!canAssign) return;
    setState(() => saving = true);
    try {
      final body = mode == 'trip'
          ? {'load_id': tripId, 'weight_tons': sending}
          : {'driver_id': driverId, 'vehicle_id': vehicleId, 'weight_tons': sending};
      await widget.api.post('/api/shipments/${Uri.encodeComponent(text(shipment['id'], ''))}/assign', body);
      if (!mounted) return;
      notify(context, left > 0 ? '${mode == 'trip' ? 'Added to ${text(trip?['load_number'])}' : 'Truck assigned'} · ${_tons(left)} is still waiting for another truck' : (mode == 'trip' ? 'Added to ${text(trip?['load_number'])}' : 'Truck assigned · ${text(shipment['shipment_number'])}'));
      Navigator.of(context).pop(true);
    } catch (failure) {
      if (mounted) notify(context, failure.toString());
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Widget header() => Container(
    padding: const EdgeInsets.fromLTRB(20, 16, 12, 16),
    decoration: const BoxDecoration(gradient: LinearGradient(colors: [forest, Color(0xFF14705F)])),
    child: Column(
      children: [
        Row(
          children: [
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(color: Colors.white.withValues(alpha: .15), borderRadius: BorderRadius.circular(12)),
              child: const Icon(Icons.local_shipping_outlined, color: Colors.white, size: 20),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Assign truck & driver', style: TextStyle(color: Colors.white, fontSize: 18, fontWeight: FontWeight.w700)),
                  Text('${text(shipment['shipment_number'])} · ${text(shipment['client_name'])}', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(color: Colors.white.withValues(alpha: .75), fontSize: 12)),
                ],
              ),
            ),
            IconButton(
              tooltip: 'Close',
              onPressed: () => Navigator.of(context).pop(false),
              style: IconButton.styleFrom(backgroundColor: Colors.white.withValues(alpha: .1)),
              icon: const Icon(Icons.close_rounded, color: Colors.white, size: 18),
            ),
          ],
        ),
        const SizedBox(height: 14),
        Row(
          children: [
            for (final (label, value) in [
              ('ROUTE', '${text(shipment['origin_city'])} → ${text(shipment['destination_city'])}'),
              ('WEIGHT', options == null ? '…' : _tons(weight)),
              ('CHARGES', amount(shipment['freight_amount']) > 0 ? pkr(shipment['freight_amount']) : 'Not set'),
            ]) ...[
              Expanded(
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
                  decoration: BoxDecoration(color: Colors.white.withValues(alpha: .1), borderRadius: BorderRadius.circular(12)),
                  child: Column(
                    children: [
                      Text(label, style: TextStyle(color: Colors.white.withValues(alpha: .6), fontSize: 10, letterSpacing: .8)),
                      const SizedBox(height: 2),
                      Text(value, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontSize: 13, fontWeight: FontWeight.w700)),
                    ],
                  ),
                ),
              ),
              if (label != 'CHARGES') const SizedBox(width: 8),
            ],
          ],
        ),
      ],
    ),
  );

  Widget modeCard(String key, IconData icon, String title, String detail, String note, bool off) {
    final on = mode == key;
    return InkWell(
      onTap: off ? null : () => setState(() => mode = key),
      borderRadius: BorderRadius.circular(16),
      child: Opacity(
        opacity: off ? .55 : 1,
        child: Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(16),
            border: Border.all(color: on ? forest : line, width: 2),
          ),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(color: on ? forest : mint, borderRadius: BorderRadius.circular(12)),
                child: Icon(icon, size: 18, color: on ? Colors.white : forest),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: ink)),
                    const SizedBox(height: 2),
                    Text(detail, style: const TextStyle(fontSize: 11, color: muted, height: 1.3)),
                    const SizedBox(height: 6),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                      decoration: BoxDecoration(color: off ? const Color(0xFFF1F5F9) : mint, borderRadius: BorderRadius.circular(20)),
                      child: Text(note, style: TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: off ? slate : forest)),
                    ),
                  ],
                ),
              ),
              if (on) const Icon(Icons.check_circle_rounded, color: forest, size: 20),
            ],
          ),
        ),
      ),
    );
  }

  Widget choice({required bool on, required VoidCallback onTap, required String title, required String detail, String? tag, bool warn = false}) => InkWell(
    onTap: onTap,
    borderRadius: BorderRadius.circular(14),
    child: Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
      decoration: BoxDecoration(
        color: on ? const Color(0xFFEDF7F4) : Colors.white,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: on ? forest : line, width: on ? 1.6 : 1),
      ),
      child: Row(
        children: [
          Icon(on ? Icons.radio_button_checked_rounded : Icons.radio_button_off_rounded, size: 18, color: on ? forest : const Color(0xFFA9BBB5)),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: ink)),
                Text(detail, style: const TextStyle(fontSize: 12, color: muted)),
              ],
            ),
          ),
          if (tag != null)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
              decoration: BoxDecoration(color: warn ? const Color(0xFFFFFBEB) : const Color(0xFFECFDF5), borderRadius: BorderRadius.circular(20)),
              child: Text(tag, style: TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: warn ? amberInk : emerald)),
            ),
        ],
      ),
    ),
  );

  Widget label(String value) => Padding(
    padding: const EdgeInsets.only(bottom: 8, top: 4),
    child: Text(value.toUpperCase(), style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF6B8D83), letterSpacing: 1)),
  );

  @override
  Widget build(BuildContext context) {
    if (error != null) {
      return Column(
        mainAxisSize: MainAxisSize.min,
        children: [header(), EmptyState(title: 'Could not load free trucks and drivers', message: error)],
      );
    }
    if (options == null) {
      return Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          header(),
          const Padding(
            padding: EdgeInsets.symmetric(vertical: 60),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2)),
                SizedBox(width: 10),
                Text('Loading free trucks and drivers…', style: TextStyle(fontWeight: FontWeight.w600, color: muted)),
              ],
            ),
          ),
        ],
      );
    }
    final city = text(shipment['origin_city']);
    final best = bestTruck?['id'];
    final modes = [
      modeCard('new', Icons.local_shipping_outlined, 'Send on a new truck', 'Pick a free truck and driver. A new trip is made for this booking.',
          trucks.isNotEmpty ? '${trucks.length} trucks free' : 'No truck free right now', false),
      modeCard('trip', Icons.groups_outlined, 'Share a planned truck', 'Put it on a truck that is already planned from $city and has space.',
          planned.isNotEmpty ? '${planned.length} planned trucks' : 'No planned truck from $city', planned.isEmpty),
    ];
    return Column(
      children: [
        header(),
        Expanded(
          child: ListView(
            padding: const EdgeInsets.all(20),
            children: [
              LayoutBuilder(
                builder: (context, box) => box.maxWidth >= 560
                    ? IntrinsicHeight(child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [Expanded(child: modes[0]), const SizedBox(width: 8), Expanded(child: modes[1])]))
                    : Column(children: [modes[0], const SizedBox(height: 8), modes[1]]),
              ),
              const SizedBox(height: 16),
              if (mode == 'new') ...[
                label('Truck'),
                if (trucks.isEmpty) const Text('No truck is free right now.', style: TextStyle(color: muted)),
                for (final t in trucksSorted) ...[
                  choice(
                    on: t['id'] == vehicleId,
                    onTap: () => setState(() => pickTruck(text(t['id'], ''))),
                    title: text(t['registration_number']),
                    detail: '${text(t['make'], '')} ${text(t['model'], '')} · carries ${_tons(t['capacity_tons'])}'.trim(),
                    tag: t['id'] == best ? 'Best fit' : (amount(t['capacity_tons']) < weight ? 'Part only' : null),
                    warn: amount(t['capacity_tons']) < weight,
                  ),
                  const SizedBox(height: 6),
                ],
                const SizedBox(height: 10),
                label('Driver'),
                DropdownButtonFormField<String>(
                  initialValue: driverId,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Driver', prefixIcon: Icon(Icons.badge_outlined)),
                  items: [
                    for (final d in drivers)
                      DropdownMenuItem(value: text(d['id'], ''), child: Text('${text(d['name'])} · ${text(d['employee_code'], '')}', overflow: TextOverflow.ellipsis)),
                  ],
                  onChanged: (value) => setState(() => driverId = value),
                ),
                if (drivers.isEmpty) const Padding(padding: EdgeInsets.only(top: 6), child: Text('No driver is free right now.', style: TextStyle(color: rose, fontSize: 12))),
              ] else ...[
                label('Planned trucks from $city'),
                for (final p in planned) ...[
                  choice(
                    on: p['id'] == tripId,
                    onTap: () => setState(() => pickTrip(text(p['id'], ''))),
                    title: '${text(p['load_number'])} · ${text(p['registration_number'])}',
                    detail: '${text(p['origin_city'])} → ${text(p['destination_city'])} · ${text(p['driver_name'])} · ${count(p['shipment_count'])} on board',
                    tag: '${_tons((amount(p['capacity_tons']) - amount(p['used_tons'])).clamp(0, double.infinity))} free',
                    warn: amount(p['capacity_tons']) - amount(p['used_tons']) < weight,
                  ),
                  const SizedBox(height: 6),
                ],
              ],
              const SizedBox(height: 14),
              Container(
                padding: const EdgeInsets.all(14),
                decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: line)),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    SwitchListTile.adaptive(
                      contentPadding: EdgeInsets.zero,
                      value: partial,
                      onChanged: (on) => setState(() {
                        partial = on;
                        if (on && partWeight.text.isEmpty) partWeight.text = '${_round6(space > 0 && space < weight ? space : weight)}';
                      }),
                      title: const Text('Send only part of the goods', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700)),
                      subtitle: Text(partial ? 'The rest waits for another truck.' : 'The whole booking (${_tons(weight)}) goes on this truck.', style: const TextStyle(fontSize: 12, color: muted)),
                    ),
                    if (partial) ...[
                      const SizedBox(height: 6),
                      FleetField(
                        controller: partWeight,
                        label: 'Weight to send now (t)',
                        icon: Icons.scale_outlined,
                        keyboardType: const TextInputType.numberWithOptions(decimal: true),
                        onChanged: (_) => setState(() {}),
                      ),
                      const SizedBox(height: 6),
                      Text('${_tons(left)} stays waiting for another truck.', style: const TextStyle(fontSize: 12, color: muted)),
                    ],
                    if (tooHeavy)
                      Padding(
                        padding: const EdgeInsets.only(top: 8),
                        child: Text('Too heavy: only ${_tons(space)} fits. Send part of it, or choose another truck.', style: const TextStyle(color: rose, fontSize: 12, fontWeight: FontWeight.w600)),
                      ),
                  ],
                ),
              ),
            ],
          ),
        ),
        Container(
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 16),
          decoration: const BoxDecoration(color: Colors.white, border: Border(top: BorderSide(color: line))),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  !picked ? (mode == 'new' ? 'Choose a truck' : 'Choose a planned truck') : (mode == 'new' && driverId == null ? 'Choose a driver' : 'Sending ${_tons(sending)}${left > 0 ? ' · ${_tons(left)} waits' : ''}'),
                  style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: muted),
                ),
              ),
              OutlinedButton(onPressed: () => Navigator.of(context).pop(false), child: const Text('Cancel')),
              const SizedBox(width: 8),
              FilledButton.icon(
                onPressed: canAssign && !saving ? submit : null,
                icon: saving ? const SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Icon(Icons.check_rounded, size: 18),
                label: Text(mode == 'trip' ? 'Add to trip' : 'Assign truck'),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
