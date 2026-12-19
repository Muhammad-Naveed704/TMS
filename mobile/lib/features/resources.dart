import 'dart:async';

import 'package:file_selector/file_selector.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/api.dart';
import '../ui/design.dart';
import '../ui/web_kit.dart';
import 'finance.dart';
import 'overview.dart' show isoDate;
import 'records.dart';
import 'shipments.dart' show rupeesInWords, dateTime;

// Vehicles, Drivers, Customer CRM and Invoices, built like components/fleetpulse/crm-resource-page.tsx.

String _id(Object? value) => Uri.encodeComponent(text(value, ''));

Widget _two(
  String top,
  String bottom, {
  Color topColor = const Color(0xFF153D34),
  double topSize = 14,
  FontWeight weight = FontWeight.w600,
}) => Column(
  crossAxisAlignment: CrossAxisAlignment.start,
  mainAxisSize: MainAxisSize.min,
  children: [
    Text(
      top,
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
      style: TextStyle(fontSize: topSize, fontWeight: weight, color: topColor),
    ),
    if (bottom.isNotEmpty) ...[
      const SizedBox(height: 3),
      Text(
        bottom,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: const TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w500,
          color: webLabel,
        ),
      ),
    ],
  ],
);

Widget _pill(Object? status, String kind) => Align(
  alignment: Alignment.centerLeft,
  child: StatusPill(text(status, ''), kind: kind),
);

Future<bool> _delete(
  BuildContext context,
  FleetApi api,
  String resource,
  Json row,
  String item,
) => archiveRecord(context, api, resource, row, item);

// ---------------------------------------------------------------- Vehicles

class VehiclesPage extends StatefulWidget {
  const VehiclesPage(this.api, {super.key});
  final FleetApi api;
  @override
  State<VehiclesPage> createState() => _VehiclesPageState();
}

class _VehiclesPageState extends State<VehiclesPage> {
  int reload = 0;
  FleetApi get api => widget.api;

  Future<void> open(Json row) async {
    await pushPage<void>(
      context,
      'View vehicle',
      VehicleView(api, text(row['id'], '')),
    );
    if (mounted) setState(() => reload++);
  }

  Future<void> edit(Json row) async {
    try {
      final full = await api.getObject('/api/crm/vehicles/${_id(row['id'])}');
      if (!mounted) return;
      final saved = await openEditor(
        context,
        api,
        resource: 'vehicles',
        fields: vehicleFields,
        item: 'vehicle',
        row: full,
      );
      if (saved != null && mounted) {
        notify(context, 'Vehicle updated.');
        setState(() => reload++);
      }
    } catch (failure) {
      if (mounted) notify(context, failure.toString());
    }
  }

  Widget fuel(Json row, {double? width}) {
    final level = amount(row['fuel_level']).clamp(0, 100).toDouble();
    return MiniBar(
      percent: level,
      width: width,
      color: level < 25 ? const Color(0xFFF43F5E) : forest,
      labelColor: level < 25 ? rose : const Color(0xFF54736B),
    );
  }

  Widget service(Json row) {
    final d = daysUntil(row['next_service_on']);
    return Text(
      day(row['next_service_on']),
      style: TextStyle(
        fontSize: 13,
        fontWeight: FontWeight.w600,
        color: d != null && d < 0 ? rose : webBody,
      ),
    );
  }

  Widget actions(Json row) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      RowIcon(Icons.edit_outlined, 'Edit', () => edit(row), bordered: true),
      const SizedBox(width: 6),
      RowIcon(
        Icons.delete_outline_rounded,
        'Delete',
        () async {
          if (await _delete(context, api, 'vehicles', row, 'vehicle') &&
              mounted) {
            setState(() => reload++);
          }
        },
        danger: true,
        bordered: true,
      ),
    ],
  );

  @override
  Widget build(BuildContext context) => ResourceList(
    api: api,
    path: '/api/crm/vehicles',
    item: 'vehicle',
    reloadKey: reload,
    searchHint: 'Search truck no., brand, model or location...',
    statuses: statusLabels['vehicle']!,
    tableWidth: 1100,
    actionsWidth: 110,
    header: WebHeader(
      icon: Icons.local_shipping_outlined,
      title: 'Vehicles',
      description: 'All trucks: capacity, fuel, location and service dates.',
      actions: [
        FilledButton.icon(
          onPressed: () async {
            if (await addVehicle(context, api) && mounted) {
              setState(() => reload++);
            }
          },
          icon: const Icon(Icons.add_rounded, size: 17),
          label: const Text('Add vehicle'),
        ),
      ],
    ),
    onOpen: open,
    actions: actions,
    columns: [
      WebColumn(
        'Vehicle no.',
        (r) =>
            _two(text(r['registration_number']), text(r['vehicle_type'], '—')),
        flex: 15,
      ),
      WebColumn(
        'Brand / model',
        (r) => _two(
          text(r['make']),
          text(r['model'], ''),
          topColor: webBody,
          topSize: 13,
          weight: FontWeight.w700,
        ),
        flex: 16,
      ),
      WebColumn(
        'Capacity',
        (r) => Text(
          '${count(r['capacity_tons'])} t',
          style: const TextStyle(fontSize: 14, color: ink),
        ),
        flex: 9,
      ),
      WebColumn('Fuel', (r) => fuel(r), flex: 14),
      WebColumn(
        'Location',
        (r) => Text(
          text(r['current_location']),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
        flex: 18,
      ),
      WebColumn('Next service', service, flex: 12),
      WebColumn('Status', (r) => _pill(r['status'], 'vehicle'), flex: 12),
    ],
    mobileCard: (row) => Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(
              child: _two(
                text(row['registration_number']),
                '${text(row['make'], '')} ${text(row['model'], '')} · ${text(row['vehicle_type'], '')}',
              ),
            ),
            StatusPill(text(row['status'], ''), kind: 'vehicle'),
          ],
        ),
        const SizedBox(height: 12),
        DefaultTextStyle(
          style: const TextStyle(
            fontFamily: fontFamily,
            fontSize: 12,
            color: Color(0xFF54736B),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text.rich(
                      TextSpan(
                        children: [
                          const TextSpan(
                            text: 'Capacity: ',
                            style: TextStyle(color: webLabel),
                          ),
                          TextSpan(
                            text: '${count(row['capacity_tons'])} t',
                            style: const TextStyle(
                              fontWeight: FontWeight.w700,
                              color: ink,
                            ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const Text(
                    'Next service: ',
                    style: TextStyle(color: webLabel),
                  ),
                  service(row),
                ],
              ),
              const SizedBox(height: 6),
              Text.rich(
                TextSpan(
                  children: [
                    const TextSpan(
                      text: 'Location: ',
                      style: TextStyle(color: webLabel),
                    ),
                    TextSpan(text: text(row['current_location'])),
                  ],
                ),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ],
          ),
        ),
        const SizedBox(height: 10),
        Row(
          children: [
            Expanded(child: fuel(row)),
            const SizedBox(width: 12),
            actions(row),
          ],
        ),
      ],
    ),
  );
}

class VehicleView extends StatefulWidget {
  const VehicleView(this.api, this.id, {super.key});
  final FleetApi api;
  final String id;
  @override
  State<VehicleView> createState() => _VehicleViewState();
}

class _VehicleViewState extends State<VehicleView> {
  int reload = 0;
  FleetApi get api => widget.api;

  @override
  Widget build(BuildContext context) => AsyncBody<Json>(
    reloadKey: reload,
    load: () => api.getObject('/api/crm/vehicles/${_id(widget.id)}'),
    builder: (row, refresh) {
      final fuel = amount(row['fuel_level']).clamp(0, 100).round();
      final fuelTone = fuel < 25
          ? rose
          : fuel < 50
          ? const Color(0xFFD97706)
          : forest;
      const papers = [
        ('next_service_on', 'Next service', Icons.build_outlined),
        ('insurance_expires_on', 'Insurance', Icons.verified_user_outlined),
        ('fitness_expires_on', 'Fitness certificate', Icons.verified_outlined),
      ];
      final attention = papers
          .where((p) => (daysUntil(row[p.$1]) ?? 999) <= 30)
          .length;
      final lat = double.tryParse(text(row['latitude'], ''));
      final lng = double.tryParse(text(row['longitude'], ''));
      return WebPage(
        onRefresh: refresh,
        children: [
          HeroBanner(
            leading: Container(
              width: 64,
              height: 64,
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: .1),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(color: Colors.white.withValues(alpha: .15)),
              ),
              child: const Icon(
                Icons.local_shipping_outlined,
                size: 30,
                color: Colors.white,
              ),
            ),
            above: Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: webInk, width: 2),
              ),
              child: Text(
                text(row['registration_number']),
                style: const TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w900,
                  letterSpacing: 2.5,
                  color: webInk,
                ),
              ),
            ),
            title: '${text(row['make'], '')} ${text(row['model'], '')}'.trim(),
            chips: [
              StatusPill(text(row['status'], ''), kind: 'vehicle'),
              if (text(row['vehicle_type'], '').isNotEmpty)
                HeroChip(text(row['vehicle_type'])),
              if (attention > 0)
                HeroChip('$attention need attention', warning: true),
            ],
            actions: [
              heroIconButton(Icons.delete_outline_rounded, 'Delete', () async {
                if (await _delete(context, api, 'vehicles', row, 'vehicle') &&
                    context.mounted) {
                  Navigator.of(context).pop();
                }
              }),
              heroButton('Edit vehicle', Icons.edit_outlined, () async {
                final saved = await openEditor(
                  context,
                  api,
                  resource: 'vehicles',
                  fields: vehicleFields,
                  item: 'vehicle',
                  row: row,
                );
                if (saved != null && mounted) setState(() => reload++);
              }),
            ],
          ),
          ResponsiveGrid(
            minWidth: 230,
            children: [
              StatTile(
                label: 'Fuel',
                value: '$fuel%',
                sub: fuel < 25 ? 'Refuel soon' : 'Tank level',
                leading: Ring(
                  percent: fuel.toDouble(),
                  color: fuelTone,
                  child: Icon(
                    Icons.local_gas_station_outlined,
                    size: 18,
                    color: fuelTone,
                  ),
                ),
              ),
              StatTile(
                label: 'Capacity',
                value: '${count(row['capacity_tons'])} t',
                sub: text(row['vehicle_type'], '—'),
                icon: Icons.speed_rounded,
              ),
              StatTile(
                label: 'Location',
                value: text(row['current_location'], 'Not reported'),
                sub: lat != null && lng != null
                    ? '${lat.toStringAsFixed(4)}, ${lng.toStringAsFixed(4)}'
                    : 'No GPS fix yet',
                icon: Icons.place_outlined,
              ),
              StatTile(
                label: 'Odometer',
                value: '${count(row['odometer_km'])} km',
                sub: 'Total distance',
                icon: Icons.route_outlined,
              ),
            ],
          ),
          InfoSection(
            icon: Icons.event_note_outlined,
            title: 'Service & papers',
            hint: 'Due dates for service, insurance and fitness.',
            child: ResponsiveGrid(
              minWidth: 220,
              maxColumns: 3,
              spacing: 12,
              children: [
                for (final (key, label, icon) in papers)
                  Builder(
                    builder: (context) {
                      final d = daysUntil(row[key]);
                      final bar = d == null
                          ? const Color(0xFFD3E2DC)
                          : d < 0
                          ? const Color(0xFFF43F5E)
                          : d <= 30
                          ? const Color(0xFFF59E0B)
                          : const Color(0xFF10B981);
                      final pct = d == null
                          ? 0.0
                          : d < 0
                          ? 100.0
                          : (100 - (d > 365 ? 365 : d) / 3.65)
                                .clamp(6, 100)
                                .toDouble();
                      return Container(
                        padding: const EdgeInsets.all(16),
                        decoration: BoxDecoration(
                          color: const Color(0xFFF8FBFA),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(color: const Color(0xFFE6EEEB)),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Row(
                              children: [
                                Icon(icon, size: 15, color: forest),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Text(
                                    label,
                                    style: const TextStyle(
                                      fontSize: 12,
                                      fontWeight: FontWeight.w700,
                                      color: Color(0xFF31584F),
                                    ),
                                  ),
                                ),
                                DueChip(row[key]),
                              ],
                            ),
                            const SizedBox(height: 12),
                            Text(
                              day(row[key]),
                              style: const TextStyle(
                                fontSize: 18,
                                fontWeight: FontWeight.w700,
                                color: webInk,
                              ),
                            ),
                            const SizedBox(height: 12),
                            MiniBar(percent: pct, color: bar, showLabel: false),
                          ],
                        ),
                      );
                    },
                  ),
              ],
            ),
          ),
          GpsPanel(
            api,
            text(row['id'], ''),
            text(row['registration_number'], ''),
          ),
          if (row['created_at'] != null || row['updated_at'] != null)
            Text(
              [
                if (row['created_at'] != null)
                  'Added ${day(row['created_at'])}',
                if (row['updated_at'] != null)
                  'Last updated ${day(row['updated_at'])}',
              ].join(' · '),
              textAlign: TextAlign.center,
              style: const TextStyle(fontSize: 12, color: Color(0xFF91A49F)),
            ),
        ],
      );
    },
  );
}

/// GPS tracker of one vehicle (web: gps-device-panel.tsx).
class GpsPanel extends StatefulWidget {
  const GpsPanel(this.api, this.vehicleId, this.registration, {super.key});
  final FleetApi api;
  final String vehicleId;
  final String registration;
  @override
  State<GpsPanel> createState() => _GpsPanelState();
}

class _GpsPanelState extends State<GpsPanel> {
  Json? listing;
  List<Json> models = [];
  String brand = '', model = '';
  final imei = TextEditingController();
  bool busy = false;
  FleetApi get api => widget.api;

  @override
  void initState() {
    super.initState();
    unawaited(load());
  }

  @override
  void dispose() {
    imei.dispose();
    super.dispose();
  }

  Future<void> load() async {
    try {
      final results = await Future.wait([
        api.getObject('/api/gps/devices'),
        api.getObject('/api/gps/catalog'),
      ]);
      if (!mounted) return;
      setState(() {
        listing = results[0];
        models = records(results[1]['models']);
      });
    } catch (failure) {
      if (mounted) setState(() => listing = {'error': failure.toString()});
    }
  }

  Future<void> run(Future<void> Function() action, String done) async {
    setState(() => busy = true);
    try {
      await action();
      if (mounted) notify(context, done);
      await load();
    } catch (failure) {
      if (mounted) notify(context, failure.toString());
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final data = listing;
    final device = records(data?['devices'])
        .where((d) => d['vehicle_id'] == widget.vehicleId)
        .firstOrNull;
    final configured = data?['configured'] == true;
    final host = text(data?['host'], 'your public Traccar host');
    final brands = {for (final m in models) text(m['brand'], '')}
        .where((b) => b.isNotEmpty)
        .toList();
    final selected = models
        .where((m) => m['brand'] == brand && m['model'] == model)
        .firstOrNull;
    return WebCard(
      color: const Color(0xFFF8FBFA),
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Icon(Icons.sensors_rounded, size: 18, color: forest),
              const SizedBox(width: 8),
              const Expanded(
                child: Text(
                  'GPS tracker',
                  style: TextStyle(fontWeight: FontWeight.w700, color: ink),
                ),
              ),
              IconButton(
                tooltip: 'Refresh GPS status',
                onPressed: load,
                icon: const Icon(
                  Icons.refresh_rounded,
                  size: 16,
                  color: Color(0xFF54736B),
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          if (data == null)
            const Padding(
              padding: EdgeInsets.all(12),
              child: Center(
                child: SizedBox.square(
                  dimension: 18,
                  child: CircularProgressIndicator(strokeWidth: 2),
                ),
              ),
            )
          else if (data['error'] != null)
            Text(
              text(data['error']),
              style: const TextStyle(fontSize: 13, color: muted),
            )
          else if (device != null) ...[
            Wrap(
              spacing: 8,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                Text(
                  '${text(device['brand'])} · ${text(device['model'])}',
                  style: const TextStyle(
                    fontWeight: FontWeight.w700,
                    color: ink,
                  ),
                ),
                StatusPill(
                  device['status'] == 'online' ? 'active' : 'offline',
                  kind: 'x',
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              'Identifier: ${text(device['imei'])} · ${text(device['protocol'])} protocol',
              style: const TextStyle(fontSize: 14, color: Color(0xFF54736B)),
            ),
            Text(
              'Send tracker data to $host:${text(device['port'])}',
              style: const TextStyle(fontSize: 14, color: Color(0xFF54736B)),
            ),
            const SizedBox(height: 4),
            Text(
              'Last GPS fix: ${device['last_position_at'] == null ? 'Awaiting first position' : dateTime(device['last_position_at'])}',
              style: const TextStyle(fontSize: 12, color: muted),
            ),
            const SizedBox(height: 10),
            Align(
              alignment: Alignment.centerLeft,
              child: OutlinedButton.icon(
                onPressed: busy
                    ? null
                    : () async {
                        if (!await confirmAction(
                          context,
                          'Remove tracker?',
                          'Remove tracker ${text(device['imei'])} from ${widget.registration}?',
                        )) {
                          return;
                        }
                        await run(
                          () => api.delete(
                            '/api/gps/devices/${_id(device['id'])}',
                          ),
                          'GPS device removed.',
                        );
                      },
                style: OutlinedButton.styleFrom(
                  foregroundColor: const Color(0xFFBE123C),
                  side: const BorderSide(color: Color(0xFFFECDD3)),
                ),
                icon: const Icon(Icons.delete_outline_rounded, size: 14),
                label: const Text('Remove device'),
              ),
            ),
          ] else ...[
            if (!configured)
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 12,
                  vertical: 8,
                ),
                decoration: BoxDecoration(
                  color: const Color(0xFFE9F3EF),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: const Text(
                  'No GPS tracker is connected. This vehicle works normally without one. When your device arrives, configure Traccar and return here to register it.',
                  style: TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    color: Color(0xFF315B4F),
                  ),
                ),
              ),
            const SizedBox(height: 12),
            ResponsiveGrid(
              minWidth: 200,
              maxColumns: 3,
              spacing: 12,
              children: [
                DropdownButtonFormField<String>(
                  initialValue: brand.isEmpty ? null : brand,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Tracker brand'),
                  items: [
                    for (final b in brands)
                      DropdownMenuItem(value: b, child: Text(b)),
                  ],
                  onChanged: (v) => setState(() {
                    brand = v ?? '';
                    model = '';
                  }),
                ),
                DropdownButtonFormField<String>(
                  key: ValueKey(brand),
                  initialValue: model.isEmpty ? null : model,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Tracker model'),
                  items: [
                    for (final m in models.where((m) => m['brand'] == brand))
                      DropdownMenuItem(
                        value: text(m['model'], ''),
                        child: Text(text(m['model'])),
                      ),
                  ],
                  onChanged: (v) => setState(() => model = v ?? ''),
                ),
                TextField(
                  controller: imei,
                  decoration: const InputDecoration(
                    labelText: 'IMEI / device identifier',
                  ),
                ),
              ],
            ),
            if (selected != null) ...[
              const SizedBox(height: 8),
              Text(
                'Configure ${text(selected['protocol'])} TCP protocol at $host:${text(selected['port'])}. The device needs an active SIM/data plan and correct APN.',
                style: const TextStyle(fontSize: 12, color: Color(0xFF54736B)),
              ),
            ],
            const SizedBox(height: 12),
            Align(
              alignment: Alignment.centerLeft,
              child: FilledButton(
                onPressed: busy || !configured
                    ? null
                    : () {
                        if (selected == null ||
                            !RegExp(r'^[A-Za-z0-9_-]{8,32}$')
                                .hasMatch(imei.text.trim())) {
                          notify(
                            context,
                            'Choose a model and enter its tracker identifier',
                          );
                          return;
                        }
                        unawaited(
                          run(
                            () => api.post('/api/gps/devices', {
                              'vehicle_id': widget.vehicleId,
                              'brand': brand,
                              'model': model,
                              'imei': imei.text.trim(),
                            }),
                            'GPS device registered.',
                          ),
                        );
                      },
                child: const Text('Register tracker'),
              ),
            ),
          ],
        ],
      ),
    );
  }
}

// ---------------------------------------------------------------- Drivers

class DriversPage extends StatefulWidget {
  const DriversPage(this.api, {super.key});
  final FleetApi api;
  @override
  State<DriversPage> createState() => _DriversPageState();
}

class _DriversPageState extends State<DriversPage> {
  int reload = 0;
  FleetApi get api => widget.api;

  Future<void> open(Json row) async {
    await pushPage<void>(
      context,
      'View driver',
      DriverView(api, text(row['id'], '')),
    );
    if (mounted) setState(() => reload++);
  }

  Widget actions(Json row) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      RowIcon(Icons.edit_outlined, 'Edit', () async {
        final saved = await openEditor(
          context,
          api,
          resource: 'drivers',
          fields: driverFields,
          item: 'driver',
          row: row,
        );
        if (saved != null && mounted) setState(() => reload++);
      }),
      RowIcon(Icons.delete_outline_rounded, 'Delete', () async {
        if (await _delete(context, api, 'drivers', row, 'driver') && mounted) {
          setState(() => reload++);
        }
      }, danger: true),
    ],
  );

  @override
  Widget build(BuildContext context) {
    final today = isoDate(DateTime.now());
    return ResourceList(
      api: api,
      path: '/api/crm/drivers',
      item: 'driver',
      reloadKey: reload,
      searchHint: 'Search driver, staff code, phone or licence...',
      statuses: statusLabels['driver']!,
      actionsWidth: 100,
      header: WebHeader(
        icon: Icons.person_outline_rounded,
        title: 'Drivers',
        description: 'Licence, who is free, safety score and driving hours.',
        actions: [
          FilledButton.icon(
            onPressed: () async {
              final saved = await openEditor(
                context,
                api,
                resource: 'drivers',
                fields: driverFields,
                item: 'driver',
              );
              if (saved != null && mounted) {
                setState(() => reload++);
                unawaited(open(saved));
              }
            },
            icon: const Icon(Icons.add_rounded, size: 17),
            label: const Text('Add driver'),
          ),
        ],
      ),
      onOpen: open,
      actions: actions,
      columns: [
        WebColumn('ID', (r) => Text(text(r['employee_code'])), flex: 9),
        WebColumn(
          'Driver',
          (r) => Row(
            children: [
              DriverPhoto(api: api, row: r, size: 32),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  text(r['name']),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontWeight: FontWeight.w600,
                    color: slate900,
                  ),
                ),
              ),
            ],
          ),
          flex: 18,
        ),
        WebColumn('Phone', (r) => Text(text(r['phone'])), flex: 13),
        WebColumn('License', (r) => Text(text(r['license_number'])), flex: 12),
        WebColumn('Licence expiry', (r) {
          final expires = text(r['license_expires_on'], '');
          final expired = expires.isNotEmpty && expires.compareTo(today) < 0;
          return Text(
            day(expires),
            style: TextStyle(
              color: expired ? rose : null,
              fontWeight: expired ? FontWeight.w600 : null,
            ),
          );
        }, flex: 12),
        WebColumn(
          'Safety',
          (r) => Text(
            '${count(r['safety_score'])}/100',
            style: const TextStyle(fontWeight: FontWeight.w700, color: emerald),
          ),
          flex: 8,
        ),
        WebColumn(
          'Hours today',
          (r) => Text('${count(r['current_hours'])}h'),
          flex: 8,
        ),
        WebColumn('Status', (r) => _pill(r['status'], 'driver'), flex: 11),
      ],
    );
  }
}

class DriverView extends StatefulWidget {
  const DriverView(this.api, this.id, {super.key});
  final FleetApi api;
  final String id;
  @override
  State<DriverView> createState() => _DriverViewState();
}

class _DriverViewState extends State<DriverView> {
  int reload = 0;
  bool uploading = false;
  FleetApi get api => widget.api;

  Future<void> pickPhoto() async {
    const group = XTypeGroup(
      label: 'Photos',
      extensions: ['jpg', 'jpeg', 'png', 'webp'],
      mimeTypes: ['image/jpeg', 'image/png', 'image/webp'],
      uniformTypeIdentifiers: [
        'public.jpeg',
        'public.png',
        'org.webmproject.webp',
      ],
    );
    final file = await openFile(acceptedTypeGroups: [group]);
    if (file == null) return;
    final bytes = await file.readAsBytes();
    if (bytes.length > 2 * 1024 * 1024) {
      if (mounted) {
        notify(
          context,
          'The photo must be smaller than 2 MB. Use a smaller photo.',
        );
      }
      return;
    }
    final name = file.name.toLowerCase();
    final type = name.endsWith('.png')
        ? 'image/png'
        : name.endsWith('.webp')
        ? 'image/webp'
        : 'image/jpeg';
    setState(() => uploading = true);
    try {
      await api.putBytes(
        '/api/crm/drivers/${_id(widget.id)}/photo',
        bytes,
        type,
      );
      if (mounted) notify(context, 'Photo updated.');
    } catch (failure) {
      if (mounted) notify(context, failure.toString());
    } finally {
      if (mounted) {
        setState(() {
          uploading = false;
          reload++;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => AsyncBody<(Json, Json)>(
    reloadKey: reload,
    load: () async {
      final row = await api.getObject('/api/crm/drivers/${_id(widget.id)}');
      Json card = {};
      try {
        card = await api.getObject('/api/print/driver-card/${_id(widget.id)}');
      } catch (_) {}
      return (row, card);
    },
    builder: (data, refresh) {
      final (row, card) = data;
      final safety = amount(row['safety_score']).round().clamp(0, 100);
      final safetyTone = safety < 60
          ? rose
          : safety < 80
          ? const Color(0xFFD97706)
          : forest;
      final hours = amount(row['current_hours']);
      const limit = 11;
      final licenceDays = daysUntil(row['license_expires_on']);
      final phone = text(row['phone'], '');
      final details = InfoSection(
        icon: Icons.badge_outlined,
        title: 'Details',
        hint: 'Contact, CNIC and licence.',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            ResponsiveGrid(
              minWidth: 200,
              spacing: 12,
              children: [
                InfoTile('Phone', phone, icon: Icons.phone_outlined),
                InfoTile(
                  'CNIC',
                  text(row['cnic'], ''),
                  icon: Icons.badge_outlined,
                ),
                InfoTile(
                  'License number',
                  text(row['license_number'], ''),
                  icon: Icons.verified_outlined,
                ),
                InfoTile(
                  'License type',
                  text(row['license_type'], ''),
                  icon: Icons.local_shipping_outlined,
                ),
              ],
            ),
            const SizedBox(height: 12),
            InfoTile(
              'License expiry',
              day(row['license_expires_on']),
              icon: Icons.event_outlined,
              valueColor: licenceDays != null && licenceDays < 0
                  ? rose
                  : const Color(0xFF31584F),
              trailing: DueChip(row['license_expires_on']),
            ),
          ],
        ),
      );
      final stats = ResponsiveGrid(
        minWidth: 240,
        maxColumns: 2,
        children: [
          StatTile(
            label: 'Safety score',
            value: safety >= 80
                ? 'Good'
                : safety >= 60
                ? 'Needs care'
                : 'At risk',
            sub: 'out of 100',
            leading: Ring(
              percent: safety.toDouble(),
              color: safetyTone,
              child: Text(
                '$safety',
                style: TextStyle(
                  fontWeight: FontWeight.w900,
                  color: safetyTone,
                ),
              ),
            ),
          ),
          WebCard(
            padding: const EdgeInsets.all(18),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    const IconTile(Icons.schedule_rounded, size: 48),
                    const SizedBox(width: 14),
                    Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text('HOURS TODAY', style: labelStyle),
                        Text.rich(
                          TextSpan(
                            children: [
                              TextSpan(
                                text: '${count(hours)}h ',
                                style: const TextStyle(
                                  fontSize: 18,
                                  fontWeight: FontWeight.w700,
                                  color: webInk,
                                ),
                              ),
                              const TextSpan(
                                text: '/ ${limit}h',
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w600,
                                  color: Color(0xFF91A49F),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                MiniBar(
                  percent: (hours / limit * 100).clamp(0, 100).toDouble(),
                  showLabel: false,
                  color: hours >= limit
                      ? const Color(0xFFF43F5E)
                      : hours >= limit - 2
                      ? const Color(0xFFF59E0B)
                      : forest,
                ),
              ],
            ),
          ),
        ],
      );
      final idCard = WebCard(
        gradient: const LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          colors: [Color(0xFFEEF6F3), Colors.white],
        ),
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text(
              'Driver ID card',
              style: TextStyle(
                fontSize: 15,
                fontWeight: FontWeight.w700,
                color: webInk,
              ),
            ),
            const Text(
              'Front of the card printed from the web.',
              style: TextStyle(fontSize: 12, color: muted),
            ),
            const SizedBox(height: 20),
            Center(
              child: card.isEmpty
                  ? const Text(
                      'Card not available',
                      style: TextStyle(color: muted),
                    )
                  : _DriverCard(api: api, row: row, card: card),
            ),
          ],
        ),
      );
      return WebPage(
        onRefresh: refresh,
        children: [
          HeroBanner(
            watermark: Icons.person_outline_rounded,
            leading: Tooltip(
              message: 'Change photo',
              child: InkWell(
                onTap: uploading ? null : pickPhoto,
                borderRadius: BorderRadius.circular(16),
                child: Stack(
                  children: [
                    DriverPhoto(api: api, row: row, size: 64),
                    Positioned.fill(
                      child: Container(
                        alignment: Alignment.bottomRight,
                        padding: const EdgeInsets.all(4),
                        child: uploading
                            ? const Center(
                                child: SizedBox.square(
                                  dimension: 18,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2,
                                    color: Colors.white,
                                  ),
                                ),
                              )
                            : const CircleAvatar(
                                radius: 11,
                                backgroundColor: Colors.white,
                                child: Icon(
                                  Icons.photo_camera_outlined,
                                  size: 12,
                                  color: forest,
                                ),
                              ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            above: Text(
              text(row['employee_code']),
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                letterSpacing: 1.6,
                color: Color(0xFFFFB08F),
              ),
            ),
            title: text(row['name']),
            chips: [
              StatusPill(text(row['status'], ''), kind: 'driver'),
              if (text(row['license_type'], '').isNotEmpty)
                HeroChip(text(row['license_type'])),
              if (licenceDays != null && licenceDays <= 30)
                HeroChip(
                  licenceDays < 0 ? 'Licence expired' : 'Licence expires soon',
                  warning: true,
                ),
            ],
            actions: [
              if (phone.isNotEmpty)
                heroButton(
                  'Call',
                  Icons.phone_outlined,
                  () => launchUrl(
                    Uri(scheme: 'tel', path: phone.replaceAll(' ', '')),
                  ),
                  primary: false,
                ),
              heroIconButton(Icons.delete_outline_rounded, 'Delete', () async {
                if (await _delete(context, api, 'drivers', row, 'driver') &&
                    context.mounted) {
                  Navigator.of(context).pop();
                }
              }),
              heroButton('Edit driver', Icons.edit_outlined, () async {
                final saved = await openEditor(
                  context,
                  api,
                  resource: 'drivers',
                  fields: driverFields,
                  item: 'driver',
                  row: row,
                );
                if (saved != null && mounted) setState(() => reload++);
              }),
            ],
          ),
          SplitLayout(sideWidth: 480, main: [stats, details], side: [idCard]),
        ],
      );
    },
  );
}

/// Front of the driver ID card (web: driver-id-card.tsx).
class _DriverCard extends StatelessWidget {
  const _DriverCard({required this.api, required this.row, required this.card});
  final FleetApi api;
  final Json row;
  final Json card;
  @override
  Widget build(BuildContext context) {
    Widget field(String k, String v) => Padding(
      padding: const EdgeInsets.only(bottom: 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            k.toUpperCase(),
            style: const TextStyle(
              fontSize: 7.5,
              fontWeight: FontWeight.w700,
              letterSpacing: .6,
              color: Color(0xFF6B8A81),
            ),
          ),
          Text(
            v.isEmpty ? '—' : v,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: const TextStyle(
              fontSize: 10.5,
              fontWeight: FontWeight.w700,
              color: webInk,
            ),
          ),
        ],
      ),
    );
    return FittedBox(
      child: Container(
        width: 400,
        height: 252,
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(14),
          boxShadow: const [
            BoxShadow(
              color: Color(0x22000000),
              blurRadius: 18,
              offset: Offset(0, 8),
            ),
          ],
        ),
        child: Column(
          children: [
            Container(
              height: 52,
              padding: const EdgeInsets.symmetric(horizontal: 16),
              decoration: const BoxDecoration(
                gradient: LinearGradient(colors: [forest, Color(0xFF0A352E)]),
              ),
              child: Row(
                children: [
                  const Icon(
                    Icons.local_shipping_rounded,
                    color: Colors.white,
                    size: 20,
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Text(
                      text(card['company_name']),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        color: Colors.white,
                        fontWeight: FontWeight.w800,
                        fontSize: 14,
                      ),
                    ),
                  ),
                  const Text(
                    'DRIVER ID',
                    style: TextStyle(
                      color: Color(0xFFFFB08F),
                      fontWeight: FontWeight.w800,
                      fontSize: 10,
                      letterSpacing: 1.4,
                    ),
                  ),
                ],
              ),
            ),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    DriverPhoto(api: api, row: row, size: 84),
                    const SizedBox(width: 16),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            text(card['name']),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w800,
                              color: webInk,
                            ),
                          ),
                          Text(
                            text(card['employee_code']),
                            style: const TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w700,
                              color: orange,
                              letterSpacing: 1.2,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Row(
                            children: [
                              Expanded(
                                child: field(
                                  'Licence',
                                  text(card['license_number'], ''),
                                ),
                              ),
                              Expanded(
                                child: field(
                                  'Type',
                                  text(card['license_type'], ''),
                                ),
                              ),
                            ],
                          ),
                          Row(
                            children: [
                              Expanded(
                                child: field('CNIC', text(card['cnic'], '')),
                              ),
                              Expanded(
                                child: field(
                                  'Valid till',
                                  day(card['license_expires_on']),
                                ),
                              ),
                            ],
                          ),
                          field('Phone', text(card['phone'], '')),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
            ),
            Container(
              height: 22,
              color: const Color(0xFFEEF6F3),
              alignment: Alignment.center,
              child: Text(
                text(card['company_phone'], text(card['company_address'], '')),
                style: const TextStyle(
                  fontSize: 9,
                  color: Color(0xFF54736B),
                  fontWeight: FontWeight.w600,
                ),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------- Customers

class CustomersPage extends StatefulWidget {
  const CustomersPage(this.api, {super.key});
  final FleetApi api;
  @override
  State<CustomersPage> createState() => _CustomersPageState();
}

class _CustomersPageState extends State<CustomersPage> {
  int reload = 0;
  FleetApi get api => widget.api;

  Future<void> open(Json row) async {
    await pushPage<void>(
      context,
      'View client',
      ClientView(api, text(row['id'], '')),
    );
    if (mounted) setState(() => reload++);
  }

  Widget actions(Json row) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      RowIcon(
        Icons.menu_book_outlined,
        'Statement (khata)',
        () => pushPage<void>(
          context,
          'Statement · ${text(row['name'])}',
          ClientStatementPage(api, row),
        ),
      ),
      RowIcon(Icons.edit_outlined, 'Edit', () async {
        final saved = await openEditor(
          context,
          api,
          resource: 'clients',
          fields: clientFields,
          item: 'client',
          row: row,
        );
        if (saved != null && mounted) setState(() => reload++);
      }),
      RowIcon(Icons.delete_outline_rounded, 'Delete', () async {
        if (await _delete(context, api, 'clients', row, 'client') && mounted) {
          setState(() => reload++);
        }
      }, danger: true),
    ],
  );

  @override
  Widget build(BuildContext context) => ResourceList(
    api: api,
    path: '/api/crm/clients',
    item: 'client',
    reloadKey: reload,
    searchHint: 'Search company, contact, email or code...',
    statuses: const {'active': 'Active', 'inactive': 'Inactive'},
    allLabel: 'All clients',
    actionsWidth: 130,
    header: WebHeader(
      icon: Icons.apartment_outlined,
      title: 'Customer CRM',
      description:
          'Customers, contact persons, credit days and unpaid balances.',
      actions: [
        FilledButton.icon(
          onPressed: () async {
            final saved = await openEditor(
              context,
              api,
              resource: 'clients',
              fields: clientFields,
              item: 'client',
            );
            if (saved != null && mounted) {
              setState(() => reload++);
              unawaited(open(saved));
            }
          },
          icon: const Icon(Icons.add_rounded, size: 17),
          label: const Text('Add client'),
        ),
      ],
    ),
    onOpen: open,
    actions: actions,
    columns: [
      WebColumn(
        'Company',
        (r) => Row(
          children: [
            Container(
              width: 36,
              height: 36,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: const Color(0xFFEEF2FF),
                borderRadius: BorderRadius.circular(8),
              ),
              child: Text(
                initials(r['name']),
                style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  color: Color(0xFF4338CA),
                ),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: _two(
                text(r['name']),
                text(r['code'], ''),
                topColor: Theme.of(context).colorScheme.onSurface,
              ),
            ),
          ],
        ),
        flex: 30,
      ),
      WebColumn(
        'Contact',
        (r) => _two(
          text(r['contact_name']),
          text(r['phone'], ''),
          topColor: Theme.of(context).colorScheme.onSurface,
          weight: FontWeight.w500,
        ),
        flex: 20,
      ),
      WebColumn(
        'Credit',
        (r) => _two(
          '${count(r['payment_terms_days'] ?? 0)} days',
          'limit ${money(r['credit_limit'])}',
          topColor: Theme.of(context).colorScheme.onSurface,
          weight: FontWeight.w500,
        ),
        flex: 15,
      ),
      WebColumn('Balance due', (r) {
        final due = amount(r['balance_due'] ?? r['outstanding']);
        final limit = amount(r['credit_limit']);
        final pct = limit > 0
            ? (due / limit * 100).clamp(0, 100).round()
            : null;
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              money(due),
              style: TextStyle(
                fontWeight: FontWeight.w700,
                color: due > 0
                    ? Theme.of(context).colorScheme.onSurface
                    : emerald,
              ),
            ),
            if (pct != null) ...[
              const SizedBox(height: 4),
              MiniBar(
                percent: pct.toDouble(),
                width: 80,
                color: pct >= 100
                    ? const Color(0xFFF43F5E)
                    : pct >= 80
                    ? const Color(0xFFF59E0B)
                    : forest,
                labelColor: pct >= 100 ? rose : slate400,
              ),
            ],
          ],
        );
      }, flex: 20),
      WebColumn(
        'Status',
        (r) => _pill(r['active'] == false ? 'inactive' : 'active', 'client'),
        flex: 10,
      ),
    ],
  );
}

class ClientView extends StatefulWidget {
  const ClientView(this.api, this.id, {super.key});
  final FleetApi api;
  final String id;
  @override
  State<ClientView> createState() => _ClientViewState();
}

class _ClientViewState extends State<ClientView> {
  int reload = 0;
  String activity = 'all';
  FleetApi get api => widget.api;

  static const aging = [
    ('Not due yet', Color(0xFF94A3B8)),
    ('1–30 days late', Color(0xFFF59E0B)),
    ('31–60 days late', Color(0xFFF97316)),
    ('61–90 days late', Color(0xFFEF4444)),
    ('90+ days late', Color(0xFFB91C1C)),
  ];
  static int bucket(num d) => d <= 0
      ? 0
      : d <= 30
      ? 1
      : d <= 60
      ? 2
      : d <= 90
      ? 3
      : 4;

  @override
  Widget build(BuildContext context) => AsyncBody<(Json, Json)>(
    reloadKey: reload,
    load: () async {
      final row = await api.getObject('/api/crm/clients/${_id(widget.id)}');
      Json summary = {};
      try {
        final now = DateTime.now();
        summary = await api.getObject(
          '/api/crm/clients/${_id(widget.id)}/statement',
          {'from': '${now.year}-01-01', 'to': isoDate(now)},
        );
      } catch (_) {}
      return (row, summary);
    },
    builder: (data, refresh) {
      final (row, summary) = data;
      final balance = amount(row['balance_due'] ?? row['outstanding']);
      final limit = amount(row['credit_limit']);
      final use = limit > 0
          ? (balance / limit * 100).clamp(0, 100).round()
          : null;
      final useTone = use == null
          ? forest
          : use >= 100
          ? rose
          : use >= 80
          ? const Color(0xFFD97706)
          : forest;
      final unpaid = records(summary['unpaid_invoices']);
      final late = unpaid.where((u) => amount(u['days_late']) > 0).toList();
      final entries = records(summary['entries']);
      final recent = entries.reversed
          .where((e) => activity == 'all' || e['kind'] == activity)
          .take(10)
          .toList();
      final billed = amount(summary['billed']);
      final received = amount(summary['received']);
      final collect = billed > 0 ? (received / billed * 100).round() : null;
      final buckets = List<num>.filled(5, 0);
      final bucketCounts = List<int>.filled(5, 0);
      for (final u in unpaid) {
        final b = bucket(amount(u['days_late']));
        buckets[b] += amount(u['balance']);
        bucketCounts[b]++;
      }
      final unpaidTotal = buckets.fold<num>(0, (s, v) => s + v);
      final now = DateTime.now();
      final months = [
        for (var m = 1; m <= now.month; m++)
          (
            label: const [
              'Jan',
              'Feb',
              'Mar',
              'Apr',
              'May',
              'Jun',
              'Jul',
              'Aug',
              'Sep',
              'Oct',
              'Nov',
              'Dec',
            ][m - 1],
            billed: entries
                .where(
                  (e) => text(
                    e['date'],
                    '',
                  ).startsWith('${now.year}-${m.toString().padLeft(2, '0')}'),
                )
                .fold<num>(0, (s, e) => s + amount(e['debit'])),
            received: entries
                .where(
                  (e) => text(
                    e['date'],
                    '',
                  ).startsWith('${now.year}-${m.toString().padLeft(2, '0')}'),
                )
                .fold<num>(0, (s, e) => s + amount(e['credit'])),
          ),
      ];
      final peak = months.fold<num>(
        1,
        (p, m) => [p, m.billed, m.received].reduce((a, b) => a > b ? a : b),
      );
      final phone = text(row['phone'], '');
      final email = text(row['email'], '');
      void openStatement() => pushPage<void>(
        context,
        'Statement · ${text(row['name'])}',
        ClientStatementPage(api, row),
      );

      final hero = WebCard(
        borderColor: slate200,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Container(
              padding: const EdgeInsets.all(24),
              decoration: const BoxDecoration(
                gradient: LinearGradient(
                  colors: [slate50, Colors.white, Color(0x66EEF2FF)],
                ),
              ),
              child: Wrap(
                spacing: 24,
                runSpacing: 20,
                crossAxisAlignment: WrapCrossAlignment.center,
                alignment: WrapAlignment.spaceBetween,
                children: [
                  Row(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Container(
                        width: 64,
                        height: 64,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          color: const Color(0xFF4F46E5),
                          borderRadius: BorderRadius.circular(16),
                          boxShadow: const [
                            BoxShadow(
                              color: Color(0x8C4F46E5),
                              blurRadius: 20,
                              offset: Offset(0, 8),
                              spreadRadius: -6,
                            ),
                          ],
                        ),
                        child: Text(
                          initials(row['name']),
                          style: const TextStyle(
                            fontSize: 20,
                            fontWeight: FontWeight.w700,
                            color: Colors.white,
                          ),
                        ),
                      ),
                      const SizedBox(width: 16),
                      Flexible(
                        child: ConstrainedBox(
                          constraints: const BoxConstraints(maxWidth: 420),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Wrap(
                                spacing: 8,
                                runSpacing: 4,
                                children: [
                                  Container(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 8,
                                      vertical: 2,
                                    ),
                                    decoration: BoxDecoration(
                                      color: slate100,
                                      borderRadius: BorderRadius.circular(6),
                                    ),
                                    child: Text(
                                      text(row['code']),
                                      style: const TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w600,
                                        color: Color(0xFF475569),
                                      ),
                                    ),
                                  ),
                                  StatusPill(
                                    row['active'] == false
                                        ? 'inactive'
                                        : 'active',
                                    kind: 'client',
                                  ),
                                  if (late.isNotEmpty)
                                    StatusPill('overdue', kind: 'x'),
                                ],
                              ),
                              const SizedBox(height: 6),
                              Text(
                                text(row['name']),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontSize: 26,
                                  fontWeight: FontWeight.w700,
                                  color: slate900,
                                  letterSpacing: -.5,
                                ),
                              ),
                              Text(
                                'Customer since ${day(row['created_at'])}',
                                style: const TextStyle(
                                  fontSize: 14,
                                  color: slate500,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                  Container(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 12,
                    ),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: slate200),
                    ),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Ring(
                          percent: (use ?? 0).toDouble(),
                          color: useTone,
                          track: slate100,
                          child: Text(
                            use == null ? '—' : '$use%',
                            style: TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              color: useTone,
                            ),
                          ),
                        ),
                        const SizedBox(width: 16),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const Text(
                              'BALANCE DUE',
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w600,
                                color: slate500,
                                letterSpacing: .8,
                              ),
                            ),
                            Text(
                              money(balance),
                              style: TextStyle(
                                fontSize: 20,
                                fontWeight: FontWeight.w700,
                                color: balance > 0
                                    ? const Color(0xFFEA580C)
                                    : emerald,
                              ),
                            ),
                            Text(
                              limit > 0
                                  ? 'of ${money(limit)} limit'
                                  : 'No credit limit',
                              style: const TextStyle(
                                fontSize: 11,
                                color: slate400,
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      IconButton(
                        tooltip: 'Delete',
                        onPressed: () async {
                          if (await _delete(
                                context,
                                api,
                                'clients',
                                row,
                                'client',
                              ) &&
                              context.mounted) {
                            Navigator.of(context).pop();
                          }
                        },
                        icon: const Icon(
                          Icons.delete_outline_rounded,
                          size: 18,
                          color: slate400,
                        ),
                      ),
                      OutlinedButton.icon(
                        onPressed: () async {
                          final saved = await openEditor(
                            context,
                            api,
                            resource: 'clients',
                            fields: clientFields,
                            item: 'client',
                            row: row,
                          );
                          if (saved != null && mounted) {
                            setState(() => reload++);
                          }
                        },
                        icon: const Icon(Icons.edit_outlined, size: 15),
                        label: const Text('Edit client'),
                      ),
                      FilledButton.icon(
                        onPressed: openStatement,
                        icon: const Icon(Icons.menu_book_outlined, size: 15),
                        label: const Text('Statement (khata)'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
            const Divider(color: slate100),
            ResponsiveGrid(
              minWidth: 230,
              spacing: 0,
              children: [
                for (final (icon, k, v, copy) in [
                  (
                    Icons.person_outline_rounded,
                    'Contact person',
                    text(row['contact_name'], ''),
                    false,
                  ),
                  (Icons.phone_outlined, 'Phone', phone, true),
                  (Icons.mail_outline_rounded, 'Email', email, true),
                  (
                    Icons.event_outlined,
                    'Credit terms',
                    amount(row['payment_terms_days']) > 0
                        ? '${count(row['payment_terms_days'])} days'
                        : 'Cash',
                    false,
                  ),
                ])
                  Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 20,
                      vertical: 14,
                    ),
                    child: Row(
                      children: [
                        IconTile(
                          icon,
                          size: 36,
                          bg: slate100,
                          fg: slate500,
                          radius: 8,
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                k.toUpperCase(),
                                style: const TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w600,
                                  color: slate400,
                                  letterSpacing: .8,
                                ),
                              ),
                              Text(
                                v.isEmpty ? '—' : v,
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontSize: 14,
                                  fontWeight: FontWeight.w600,
                                  color: v.isEmpty
                                      ? const Color(0xFFCBD5E1)
                                      : slate900,
                                ),
                              ),
                            ],
                          ),
                        ),
                        if (copy && v.isNotEmpty)
                          IconButton(
                            tooltip: 'Copy',
                            visualDensity: VisualDensity.compact,
                            onPressed: () async {
                              await Clipboard.setData(ClipboardData(text: v));
                              if (context.mounted) notify(context, 'Copied');
                            },
                            icon: const Icon(
                              Icons.copy_rounded,
                              size: 13,
                              color: Color(0xFFCBD5E1),
                            ),
                          ),
                      ],
                    ),
                  ),
              ],
            ),
          ],
        ),
      );

      final numbers = ResponsiveGrid(
        minWidth: 220,
        spacing: 12,
        children: [
          StatTile(
            label: 'Billed this year',
            value: money(billed),
            sub:
                '${entries.where((e) => e['kind'] == 'invoice').length} invoices',
            icon: Icons.description_outlined,
            bg: const Color(0xFFEEF2FF),
            fg: const Color(0xFF4F46E5),
            valueColor: slate900,
          ),
          StatTile(
            label: 'Received this year',
            value: money(received),
            sub:
                '${entries.where((e) => e['kind'] == 'payment').length} payments',
            icon: Icons.account_balance_wallet_outlined,
            bg: const Color(0xFFECFDF5),
            fg: const Color(0xFF059669),
            valueColor: slate900,
          ),
          StatTile(
            label: 'Collection rate',
            value: collect == null ? '—' : '$collect%',
            sub: 'received ÷ billed this year',
            icon: Icons.speed_rounded,
            bg: const Color(0xFFF0F9FF),
            fg: const Color(0xFF0284C7),
            valueColor: slate900,
          ),
          StatTile(
            label: 'Late money',
            value: money(late.fold<num>(0, (s, u) => s + amount(u['balance']))),
            sub: '${late.length} invoices late',
            icon: Icons.warning_amber_rounded,
            bg: late.isEmpty ? slate100 : const Color(0xFFFFF1F2),
            fg: late.isEmpty ? slate500 : rose,
            valueColor: slate900,
          ),
        ],
      );

      const billedColor = Color(0xFF4F46E5);
      const receivedColor = Color(0xFF10B981);
      final chart = WebCard(
        borderColor: slate200,
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              spacing: 12,
              runSpacing: 8,
              children: [
                const Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      'Billed vs received',
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w600,
                        color: slate900,
                      ),
                    ),
                    Text(
                      'Each month this year',
                      style: TextStyle(fontSize: 12, color: slate500),
                    ),
                  ],
                ),
                Wrap(
                  spacing: 16,
                  children: [
                    for (final (label, color, value) in [
                      ('Billed', billedColor, billed),
                      ('Received', receivedColor, received),
                    ])
                      Row(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Container(
                            width: 10,
                            height: 10,
                            decoration: BoxDecoration(
                              color: color,
                              borderRadius: BorderRadius.circular(2),
                            ),
                          ),
                          const SizedBox(width: 6),
                          Text(
                            '$label ',
                            style: const TextStyle(
                              fontSize: 12,
                              color: Color(0xFF475569),
                            ),
                          ),
                          Text(
                            money(value),
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w700,
                              color: slate900,
                            ),
                          ),
                        ],
                      ),
                  ],
                ),
              ],
            ),
            const SizedBox(height: 20),
            SizedBox(
              height: 160,
              child: Container(
                decoration: const BoxDecoration(
                  border: Border(bottom: BorderSide(color: slate200)),
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    for (final m in months)
                      Expanded(
                        child: Tooltip(
                          message:
                              '${m.label}\nBilled ${money(m.billed)}\nReceived ${money(m.received)}',
                          child: Row(
                            mainAxisAlignment: MainAxisAlignment.center,
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: [
                              for (final (v, c) in [
                                (m.billed, billedColor),
                                (m.received, receivedColor),
                              ])
                                Flexible(
                                  child: Container(
                                    constraints: const BoxConstraints(
                                      maxWidth: 18,
                                    ),
                                    margin: const EdgeInsets.symmetric(
                                      horizontal: 1,
                                    ),
                                    height: v <= 0
                                        ? 0
                                        : (v / peak * 156)
                                              .clamp(2, 156)
                                              .toDouble(),
                                    decoration: BoxDecoration(
                                      color: c,
                                      borderRadius: const BorderRadius.vertical(
                                        top: Radius.circular(4),
                                      ),
                                    ),
                                  ),
                                ),
                            ],
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 6),
            Row(
              children: [
                for (final m in months)
                  Expanded(
                    child: Text(
                      m.label,
                      textAlign: TextAlign.center,
                      style: const TextStyle(
                        fontSize: 10,
                        fontWeight: FontWeight.w500,
                        color: slate400,
                      ),
                    ),
                  ),
              ],
            ),
          ],
        ),
      );

      final activityCard = PanelCard(
        title: 'Recent activity',
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
        aside: Wrap(
          spacing: 8,
          crossAxisAlignment: WrapCrossAlignment.center,
          children: [
            Container(
              padding: const EdgeInsets.all(2),
              decoration: BoxDecoration(
                color: slate100,
                borderRadius: BorderRadius.circular(8),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  for (final (k, l) in [
                    ('all', 'All'),
                    ('invoice', 'Invoices'),
                    ('payment', 'Payments'),
                  ])
                    InkWell(
                      onTap: () => setState(() => activity = k),
                      borderRadius: BorderRadius.circular(6),
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: activity == k ? Colors.white : null,
                          borderRadius: BorderRadius.circular(6),
                        ),
                        child: Text(
                          l,
                          style: TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w600,
                            color: activity == k ? slate900 : slate500,
                          ),
                        ),
                      ),
                    ),
                ],
              ),
            ),
            TextButton(
              onPressed: openStatement,
              child: const Text(
                'Full statement',
                style: TextStyle(fontSize: 12),
              ),
            ),
          ],
        ),
        child: recent.isEmpty
            ? const Padding(
                padding: EdgeInsets.symmetric(vertical: 24),
                child: Center(
                  child: Text(
                    'No invoices or payments this year.',
                    style: TextStyle(fontSize: 14, color: slate400),
                  ),
                ),
              )
            : Column(
                children: [
                  for (final e in recent)
                    Padding(
                      padding: const EdgeInsets.only(bottom: 10),
                      child: Row(
                        children: [
                          Container(
                            width: 36,
                            height: 36,
                            decoration: BoxDecoration(
                              color: e['kind'] == 'invoice'
                                  ? const Color(0xFFEEF2FF)
                                  : const Color(0xFFECFDF5),
                              shape: BoxShape.circle,
                            ),
                            child: Icon(
                              e['kind'] == 'invoice'
                                  ? Icons.description_outlined
                                  : Icons.account_balance_wallet_outlined,
                              size: 15,
                              color: e['kind'] == 'invoice'
                                  ? const Color(0xFF4F46E5)
                                  : const Color(0xFF059669),
                            ),
                          ),
                          const SizedBox(width: 14),
                          Expanded(
                            child: InkWell(
                              onTap: () => pushPage<void>(
                                context,
                                'Invoice',
                                InvoiceView(api, text(e['invoice_id'], '')),
                              ),
                              borderRadius: BorderRadius.circular(12),
                              child: Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 14,
                                  vertical: 10,
                                ),
                                decoration: BoxDecoration(
                                  borderRadius: BorderRadius.circular(12),
                                  border: Border.all(color: slate200),
                                ),
                                child: Row(
                                  children: [
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            '${e['kind'] == 'invoice' ? 'Invoice' : 'Payment'} ${text(e['number'])}',
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(
                                              fontSize: 14,
                                              fontWeight: FontWeight.w600,
                                              color: slate900,
                                            ),
                                          ),
                                          Text(
                                            day(e['date']),
                                            style: const TextStyle(
                                              fontSize: 12,
                                              color: slate500,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                    Text(
                                      e['kind'] == 'invoice'
                                          ? money(e['debit'])
                                          : '− ${money(e['credit'])}',
                                      style: TextStyle(
                                        fontSize: 14,
                                        fontWeight: FontWeight.w700,
                                        color: e['kind'] == 'invoice'
                                            ? slate900
                                            : emerald,
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    const Icon(
                                      Icons.visibility_outlined,
                                      size: 14,
                                      color: Color(0xFFCBD5E1),
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                ],
              ),
      );

      final agingCard = WebCard(
        borderColor: slate200,
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const Expanded(
                  child: Text(
                    'Unpaid by age',
                    style: TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w600,
                      color: slate900,
                    ),
                  ),
                ),
                Text(
                  money(unpaidTotal),
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: slate900,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 12),
            if (unpaidTotal > 0) ...[
              ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: SizedBox(
                  height: 12,
                  child: Row(
                    children: [
                      for (final (i, b) in aging.indexed)
                        if (buckets[i] > 0)
                          Expanded(
                            flex: (buckets[i] / unpaidTotal * 1000)
                                .round()
                                .clamp(1, 1000),
                            child: Container(
                              color: b.$2,
                              margin: const EdgeInsets.only(right: 2),
                            ),
                          ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 12),
              for (final (i, b) in aging.indexed)
                Opacity(
                  opacity: buckets[i] > 0 ? 1 : .4,
                  child: Padding(
                    padding: const EdgeInsets.only(bottom: 6),
                    child: Row(
                      children: [
                        Container(
                          width: 10,
                          height: 10,
                          decoration: BoxDecoration(
                            color: b.$2,
                            borderRadius: BorderRadius.circular(2),
                          ),
                        ),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            '${b.$1}${bucketCounts[i] > 0 ? ' · ${bucketCounts[i]}' : ''}',
                            style: const TextStyle(
                              fontSize: 12,
                              color: Color(0xFF475569),
                            ),
                          ),
                        ),
                        Text(
                          money(buckets[i]),
                          style: const TextStyle(
                            fontSize: 12,
                            fontWeight: FontWeight.w700,
                            color: slate900,
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
            ] else
              const Row(
                children: [
                  Icon(
                    Icons.check_circle_outline_rounded,
                    size: 15,
                    color: emerald,
                  ),
                  SizedBox(width: 8),
                  Text(
                    'Nothing unpaid',
                    style: TextStyle(fontSize: 14, color: emerald),
                  ),
                ],
              ),
          ],
        ),
      );

      final sorted = [...unpaid]
        ..sort(
          (a, b) => amount(b['days_late']).compareTo(amount(a['days_late'])),
        );
      final unpaidCard = PanelCard(
        title: 'Unpaid invoices',
        padding: EdgeInsets.zero,
        aside: Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
          decoration: BoxDecoration(
            color: slate100,
            borderRadius: BorderRadius.circular(20),
          ),
          child: Text(
            '${unpaid.length}',
            style: const TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w600,
              color: Color(0xFF475569),
            ),
          ),
        ),
        child: sorted.isEmpty
            ? const Padding(
                padding: EdgeInsets.symmetric(vertical: 24),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    Icon(
                      Icons.check_circle_outline_rounded,
                      size: 15,
                      color: emerald,
                    ),
                    SizedBox(width: 8),
                    Text(
                      'Nothing unpaid',
                      style: TextStyle(fontSize: 14, color: emerald),
                    ),
                  ],
                ),
              )
            : Column(
                children: [
                  for (final u in sorted)
                    InkWell(
                      onTap: () => pushPage<void>(
                        context,
                        'Invoice',
                        InvoiceView(api, text(u['id'], '')),
                      ),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 20,
                          vertical: 12,
                        ),
                        child: Row(
                          children: [
                            Container(
                              width: 4,
                              height: 36,
                              decoration: BoxDecoration(
                                color: aging[bucket(amount(u['days_late']))].$2,
                                borderRadius: BorderRadius.circular(4),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    text(u['invoice_number']),
                                    style: const TextStyle(
                                      fontSize: 14,
                                      fontWeight: FontWeight.w600,
                                      color: slate900,
                                    ),
                                  ),
                                  Text.rich(
                                    TextSpan(
                                      children: [
                                        TextSpan(
                                          text: 'due ${day(u['due_on'])}',
                                        ),
                                        if (amount(u['days_late']) > 0)
                                          TextSpan(
                                            text:
                                                ' · ${count(u['days_late'])} days late',
                                            style: const TextStyle(
                                              fontWeight: FontWeight.w600,
                                              color: rose,
                                            ),
                                          ),
                                      ],
                                    ),
                                    style: const TextStyle(
                                      fontSize: 12,
                                      color: slate500,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            Text(
                              money(u['balance']),
                              style: const TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w700,
                                color: slate900,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
      );

      return WebPage(
        onRefresh: refresh,
        children: [
          hero,
          numbers,
          SplitLayout(
            sideWidth: 400,
            main: [chart, activityCard],
            side: [agingCard, unpaidCard],
          ),
        ],
      );
    },
  );
}

/// Customer statement (khata) with running balance (web: client-statement.tsx).
class ClientStatementPage extends StatefulWidget {
  const ClientStatementPage(this.api, this.client, {super.key});
  final FleetApi api;
  final Json client;
  @override
  State<ClientStatementPage> createState() => _ClientStatementPageState();
}

class _ClientStatementPageState extends State<ClientStatementPage> {
  late DateTime from = DateTime(DateTime.now().year, 1, 1);
  DateTime to = DateTime.now();

  Future<void> pick(bool start) async {
    final value = await showDatePicker(
      context: context,
      initialDate: start ? from : to,
      firstDate: DateTime(2015),
      lastDate: DateTime(2100),
    );
    if (value != null) setState(() => start ? from = value : to = value);
  }

  @override
  Widget build(BuildContext context) => AsyncBody<Json>(
    reloadKey: '${isoDate(from)}/${isoDate(to)}',
    load: () => widget.api.getObject(
      '/api/crm/clients/${_id(widget.client['id'])}/statement',
      {'from': isoDate(from), 'to': isoDate(to)},
    ),
    builder: (s, refresh) {
      final entries = records(s['entries']);
      return WebPage(
        onRefresh: refresh,
        children: [
          WebHeader(
            icon: Icons.menu_book_outlined,
            title: 'Statement (khata)',
            description:
                '${text(widget.client['name'])} (${text(widget.client['code'])})',
            actions: [
              OutlinedButton.icon(
                onPressed: () => pick(true),
                icon: const Icon(Icons.event_outlined, size: 15),
                label: Text('From ${day(isoDate(from))}'),
              ),
              OutlinedButton.icon(
                onPressed: () => pick(false),
                icon: const Icon(Icons.event_outlined, size: 15),
                label: Text('To ${day(isoDate(to))}'),
              ),
            ],
          ),
          ResponsiveGrid(
            minWidth: 200,
            spacing: 12,
            children: [
              StatTile(
                label: 'Opening balance',
                value: money(s['opening_balance']),
                icon: Icons.history_rounded,
              ),
              StatTile(
                label: 'Billed',
                value: money(s['billed']),
                icon: Icons.description_outlined,
                bg: const Color(0xFFEEF2FF),
                fg: const Color(0xFF4F46E5),
              ),
              StatTile(
                label: 'Received',
                value: money(s['received']),
                icon: Icons.account_balance_wallet_outlined,
                bg: const Color(0xFFECFDF5),
                fg: const Color(0xFF059669),
              ),
              StatTile(
                label: 'Closing balance',
                value: money(s['closing_balance']),
                icon: Icons.account_balance_outlined,
                bg: const Color(0xFFFFF7ED),
                fg: const Color(0xFFEA580C),
              ),
            ],
          ),
          PanelCard(
            title: 'Entries',
            padding: EdgeInsets.zero,
            aside: Text(
              '${entries.length}',
              style: const TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w600,
                color: slate500,
              ),
            ),
            child: entries.isEmpty
                ? const Padding(
                    padding: EdgeInsets.all(28),
                    child: Center(
                      child: Text(
                        'No invoices or payments in this period.',
                        style: TextStyle(color: slate400),
                      ),
                    ),
                  )
                : SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(minWidth: 720),
                      child: DataTable(
                        headingRowColor: const WidgetStatePropertyAll(slate50),
                        headingTextStyle: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w600,
                          color: slate500,
                          letterSpacing: .6,
                        ),
                        columns: const [
                          DataColumn(label: Text('DATE')),
                          DataColumn(label: Text('ENTRY')),
                          DataColumn(label: Text('DETAIL')),
                          DataColumn(label: Text('DEBIT'), numeric: true),
                          DataColumn(label: Text('CREDIT'), numeric: true),
                          DataColumn(label: Text('BALANCE'), numeric: true),
                        ],
                        rows: [
                          for (final e in entries)
                            DataRow(
                              cells: [
                                DataCell(Text(day(e['date']))),
                                DataCell(
                                  Text(
                                    '${e['kind'] == 'payment' ? 'Payment' : 'Invoice'} ${text(e['number'])}',
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w600,
                                    ),
                                  ),
                                ),
                                DataCell(Text(text(e['detail'], ''))),
                                DataCell(
                                  Text(
                                    amount(e['debit']) > 0
                                        ? money(e['debit'])
                                        : '',
                                  ),
                                ),
                                DataCell(
                                  Text(
                                    amount(e['credit']) > 0
                                        ? money(e['credit'])
                                        : '',
                                    style: const TextStyle(color: emerald),
                                  ),
                                ),
                                DataCell(
                                  Text(
                                    money(e['balance']),
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                        ],
                      ),
                    ),
                  ),
          ),
        ],
      );
    },
  );
}

// ---------------------------------------------------------------- Invoices

const _invoiceBar = {
  'draft': Color(0xFF94A3B8),
  'sent': Color(0xFF6366F1),
  'partial': Color(0xFFF59E0B),
  'overdue': Color(0xFFF43F5E),
  'paid': Color(0xFF10B981),
  'void': Color(0xFFCBD5E1),
};

Future<bool> setInvoiceStatus(
  BuildContext context,
  FleetApi api,
  Json row,
  String next,
) async {
  if (next == 'paid') {
    final saved = await pushPage<bool>(
      context,
      'Receive payment',
      PaymentEditor(api, {
        ...row,
        'balance': row['balance'] ?? row['total_amount'],
      }),
    );
    return saved == true;
  }
  final number = text(row['invoice_number']);
  final ok = await confirmAction(
    context,
    next == 'sent'
        ? 'Mark invoice $number as sent?'
        : 'Cancel invoice $number?',
    next == 'sent'
        ? 'Do this after you give or send the invoice to the customer.'
        : 'The invoice stays in the list as Cancelled and its bilties can be billed again. This cannot be undone.',
  );
  if (!ok || !context.mounted) return false;
  try {
    await api.patch('/api/crm/invoices/${_id(row['id'])}', {'status': next});
    if (context.mounted) {
      notify(
        context,
        next == 'sent' ? 'Invoice marked as sent' : 'Invoice cancelled',
      );
    }
    return true;
  } catch (failure) {
    if (context.mounted) notify(context, failure.toString());
    return false;
  }
}

class InvoicesPage extends StatefulWidget {
  const InvoicesPage(this.api, {super.key});
  final FleetApi api;
  @override
  State<InvoicesPage> createState() => _InvoicesPageState();
}

class _InvoicesPageState extends State<InvoicesPage> {
  int reload = 0;
  FleetApi get api => widget.api;

  Future<void> open(Json row) async {
    await pushPage<void>(
      context,
      'View invoice',
      InvoiceView(api, text(row['id'], '')),
    );
    if (mounted) setState(() => reload++);
  }

  Future<void> status(Json row, String next) async {
    if (await setInvoiceStatus(context, api, row, next) && mounted) {
      setState(() => reload++);
    }
  }

  Widget actions(Json row) {
    final s = text(row['status'], '');
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (s == 'draft') ...[
          RowTextButton(
            'Mark sent',
            Icons.send_outlined,
            () => status(row, 'sent'),
          ),
          const SizedBox(width: 4),
        ],
        if (['sent', 'overdue', 'partial'].contains(s)) ...[
          RowTextButton(
            'Receive payment',
            Icons.check_circle_outline_rounded,
            () => status(row, 'paid'),
            color: emerald,
            border: const Color(0xFFA7F3D0),
          ),
          const SizedBox(width: 4),
        ],
        RowIcon(
          Icons.print_outlined,
          'View / print',
          () => openPage(
            context,
            'Invoice ${text(row['invoice_number'])}',
            InvoiceDetail(api, text(row['id'], '')),
          ),
        ),
        if (s != 'void')
          RowIcon(
            Icons.block_rounded,
            'Cancel invoice',
            () => status(row, 'void'),
            danger: true,
          ),
        if (['draft', 'void'].contains(s))
          RowIcon(Icons.delete_outline_rounded, 'Delete', () async {
            if (await _delete(context, api, 'invoices', row, 'invoice') &&
                mounted) {
              setState(() => reload++);
            }
          }, danger: true),
      ],
    );
  }

  @override
  Widget build(BuildContext context) => ResourceList(
    api: api,
    path: '/api/crm/invoices',
    item: 'invoice',
    reloadKey: reload,
    searchHint: 'Search invoice, bilty or client...',
    statuses: const {
      'draft': 'Draft (not sent)',
      'sent': 'Sent',
      'partial': 'Part paid',
      'overdue': 'Overdue',
      'paid': 'Paid',
      'void': 'Cancelled',
    },
    actionsWidth: 230,
    tableWidth: 1240,
    header: WebHeader(
      icon: Icons.account_balance_wallet_outlined,
      title: 'Invoices & payments',
      description: 'Make invoices and track customer payments.',
      actions: [
        FilledButton.icon(
          onPressed: () async {
            final saved = await pushPage<bool>(
              context,
              'Add invoice',
              InvoiceCreator(api),
            );
            if (saved == true && mounted) setState(() => reload++);
          },
          icon: const Icon(Icons.add_rounded, size: 17),
          label: const Text('Add invoice'),
        ),
      ],
    ),
    onOpen: open,
    actions: actions,
    columns: [
      WebColumn(
        'Invoice',
        (r) =>
            Text(text(r['invoice_number']), style: const TextStyle(color: ink)),
        flex: 13,
      ),
      WebColumn(
        'Bilties',
        (r) => Text(
          '${amount(r['bilty_count']) > 1 ? '${count(r['bilty_count'])} bilties · ' : ''}${text(r['bilty_numbers'] ?? r['shipment_number'])}',
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
        flex: 15,
      ),
      WebColumn(
        'Client',
        (r) => Text(
          text(r['client_name']),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
        flex: 15,
      ),
      WebColumn(
        'Total',
        (r) => Text(
          money(r['total_amount']),
          style: const TextStyle(fontWeight: FontWeight.w700, color: ink),
        ),
        flex: 11,
      ),
      WebColumn('Left to pay', (r) {
        final s = text(r['status'], '');
        final b = amount(r['balance']);
        return Text(
          ['draft', 'void', 'paid'].contains(s) || b <= 0 ? '—' : money(b),
          style: const TextStyle(fontWeight: FontWeight.w700),
        );
      }, flex: 11),
      WebColumn(
        'Date',
        (r) => Text(day(r['issued_on'])),
        flex: 10,
        mobile: false,
      ),
      WebColumn('Due', (r) => Text(day(r['due_on'])), flex: 10),
      WebColumn('Status', (r) => _pill(r['status'], 'invoice'), flex: 11),
    ],
  );
}

class InvoiceView extends StatefulWidget {
  const InvoiceView(this.api, this.id, {super.key});
  final FleetApi api;
  final String id;
  @override
  State<InvoiceView> createState() => _InvoiceViewState();
}

class _InvoiceViewState extends State<InvoiceView> {
  int reload = 0;
  bool busy = false;
  FleetApi get api => widget.api;

  Future<void> status(Json row, String next) async {
    if (await setInvoiceStatus(context, api, row, next) && mounted) {
      setState(() => reload++);
    }
  }

  Future<void> removePayment(Json payment) async {
    if (!await confirmAction(
      context,
      'Remove this payment?',
      'Use this only for a payment entered by mistake. The invoice balance goes back up.',
    )) {
      return;
    }
    try {
      await api.delete(
        '/api/crm/invoices/${_id(widget.id)}/payments/${_id(payment['id'])}',
      );
      if (mounted) {
        notify(context, 'Payment removed.');
        setState(() => reload++);
      }
    } catch (failure) {
      if (mounted) notify(context, failure.toString());
    }
  }

  @override
  Widget build(BuildContext context) => AsyncBody<(Json, Json)>(
    reloadKey: reload,
    load: () async {
      final results = await Future.wait([
        api.getObject('/api/crm/invoices/${_id(widget.id)}'),
        api.getObject('/api/print/invoice/${_id(widget.id)}'),
      ]);
      return (results[0], results[1]);
    },
    builder: (data, refresh) {
      final (row, detail) = data;
      final s = text(row['status'], 'draft');
      final bar = _invoiceBar[s] ?? _invoiceBar['draft']!;
      final total = amount(row['total_amount']);
      final subtotal = amount(row['subtotal']);
      final tax = amount(row['tax_amount']);
      final paid = amount(row['amount_paid']);
      final left = ['draft', 'void'].contains(s)
          ? 0
          : (amount(row['balance'] ?? total - paid)).clamp(0, double.infinity);
      final pct = total > 0 ? (paid / total * 100).clamp(0, 100).round() : 0;
      final taxRate = subtotal > 0 ? (tax / subtotal * 1000).round() / 10 : 0;
      final dueDays = daysUntil(row['due_on']);
      final open = ['sent', 'overdue', 'partial'].contains(s);
      final items = records(detail['items']);
      final payments = records(detail['payments']);
      final biltyCount = amount(row['bilty_count'] ?? items.length).toInt();

      final header = WebCard(
        borderColor: slate200,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Container(height: 4, color: bar),
            Padding(
              padding: const EdgeInsets.all(24),
              child: Wrap(
                alignment: WrapAlignment.spaceBetween,
                spacing: 20,
                runSpacing: 16,
                children: [
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      Wrap(
                        spacing: 8,
                        runSpacing: 6,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 8,
                              vertical: 2,
                            ),
                            decoration: BoxDecoration(
                              color: slate100,
                              borderRadius: BorderRadius.circular(6),
                            ),
                            child: Text(
                              text(row['invoice_number']),
                              style: const TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                                color: Color(0xFF475569),
                              ),
                            ),
                          ),
                          StatusPill(s, kind: 'invoice'),
                          if (open && dueDays != null && dueDays < 0)
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 10,
                                vertical: 3,
                              ),
                              decoration: BoxDecoration(
                                color: const Color(0xFFFFF1F2),
                                borderRadius: BorderRadius.circular(20),
                              ),
                              child: Text(
                                '${-dueDays} days late',
                                style: const TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w600,
                                  color: Color(0xFFBE123C),
                                ),
                              ),
                            ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      InkWell(
                        onTap: () => pushPage<void>(
                          context,
                          'View client',
                          ClientView(api, text(row['client_id'], '')),
                        ),
                        child: Text(
                          text(row['client_name']),
                          style: const TextStyle(
                            fontSize: 28,
                            fontWeight: FontWeight.w700,
                            color: slate900,
                            letterSpacing: -.5,
                          ),
                        ),
                      ),
                      const SizedBox(height: 8),
                      Wrap(
                        spacing: 16,
                        runSpacing: 4,
                        children: [
                          _meta(
                            Icons.event_outlined,
                            'Issued ${day(row['issued_on'])}',
                          ),
                          _meta(
                            Icons.schedule_rounded,
                            'Due ${day(row['due_on'])}${open && dueDays != null && dueDays >= 0 ? ' · ${dueDays == 0 ? 'today' : 'in $dueDays days'}' : ''}',
                            color: open && dueDays != null && dueDays < 0
                                ? rose
                                : slate500,
                          ),
                          _meta(
                            Icons.receipt_long_outlined,
                            biltyCount == 1 ? '1 bilty' : '$biltyCount bilties',
                          ),
                        ],
                      ),
                    ],
                  ),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      if (['draft', 'void'].contains(s))
                        IconButton(
                          tooltip: 'Delete',
                          onPressed: () async {
                            if (await _delete(
                                  context,
                                  api,
                                  'invoices',
                                  row,
                                  'invoice',
                                ) &&
                                context.mounted) {
                              Navigator.of(context).pop();
                            }
                          },
                          icon: const Icon(
                            Icons.delete_outline_rounded,
                            size: 18,
                            color: slate400,
                          ),
                        ),
                      if (s != 'void')
                        TextButton.icon(
                          onPressed: () => status(row, 'void'),
                          style: TextButton.styleFrom(foregroundColor: rose),
                          icon: const Icon(Icons.block_rounded, size: 15),
                          label: const Text('Cancel invoice'),
                        ),
                      OutlinedButton.icon(
                        onPressed: () => openPage(
                          context,
                          'Invoice ${text(row['invoice_number'])}',
                          InvoiceDetail(api, widget.id),
                        ),
                        icon: const Icon(Icons.print_outlined, size: 15),
                        label: const Text('View / print'),
                      ),
                      if (s == 'draft')
                        FilledButton.icon(
                          onPressed: () => status(row, 'sent'),
                          icon: const Icon(Icons.send_outlined, size: 15),
                          label: const Text('Mark sent'),
                        ),
                      if (open)
                        FilledButton.icon(
                          onPressed: () => status(row, 'paid'),
                          style: FilledButton.styleFrom(
                            backgroundColor: const Color(0xFF059669),
                          ),
                          icon: const Icon(
                            Icons.check_circle_outline_rounded,
                            size: 15,
                          ),
                          label: const Text('Receive payment'),
                        ),
                    ],
                  ),
                ],
              ),
            ),
            const Divider(color: slate100),
            ResponsiveGrid(
              minWidth: 220,
              maxColumns: 3,
              spacing: 0,
              children: [
                for (final (k, v, tone) in [
                  ('Invoice total', money(total), slate900),
                  ('Received', money(paid), emerald),
                  (
                    'Left to pay',
                    s == 'void'
                        ? '—'
                        : left > 0
                        ? money(left)
                        : 'Nothing',
                    left > 0 ? const Color(0xFFEA580C) : emerald,
                  ),
                ])
                  Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 24,
                      vertical: 16,
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          k.toUpperCase(),
                          style: const TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w600,
                            color: slate500,
                            letterSpacing: .8,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          v,
                          style: TextStyle(
                            fontSize: 24,
                            fontWeight: FontWeight.w700,
                            color: tone,
                            letterSpacing: -.5,
                          ),
                        ),
                      ],
                    ),
                  ),
              ],
            ),
            if (s != 'void' && s != 'draft') ...[
              const Divider(color: slate100),
              Padding(
                padding: const EdgeInsets.symmetric(
                  horizontal: 24,
                  vertical: 12,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    ClipRRect(
                      borderRadius: BorderRadius.circular(8),
                      child: LinearProgressIndicator(
                        value: pct / 100,
                        minHeight: 8,
                        color: const Color(0xFF10B981),
                        backgroundColor: slate100,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '$pct% received',
                      style: const TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w500,
                        color: slate500,
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ],
        ),
      );

      final bilties = PanelCard(
        title: 'Bilties on this invoice',
        padding: EdgeInsets.zero,
        aside: Text(
          '${items.length}',
          style: const TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w600,
            color: slate500,
          ),
        ),
        child: items.isEmpty
            ? const Padding(
                padding: EdgeInsets.all(28),
                child: Center(
                  child: Text(
                    'No bilties found for this invoice.',
                    style: TextStyle(fontSize: 14, color: slate400),
                  ),
                ),
              )
            : Column(
                children: [
                  Container(
                    color: slate50,
                    padding: const EdgeInsets.symmetric(
                      horizontal: 20,
                      vertical: 10,
                    ),
                    child: const Row(
                      children: [
                        Expanded(
                          flex: 3,
                          child: Text(
                            'BILTY',
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w600,
                              color: slate500,
                              letterSpacing: .6,
                            ),
                          ),
                        ),
                        Expanded(
                          flex: 3,
                          child: Text(
                            'ROUTE',
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w600,
                              color: slate500,
                              letterSpacing: .6,
                            ),
                          ),
                        ),
                        Expanded(
                          flex: 3,
                          child: Text(
                            'GOODS',
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w600,
                              color: slate500,
                              letterSpacing: .6,
                            ),
                          ),
                        ),
                        Expanded(
                          flex: 3,
                          child: Text(
                            'CHARGES',
                            textAlign: TextAlign.right,
                            style: TextStyle(
                              fontSize: 11,
                              fontWeight: FontWeight.w600,
                              color: slate500,
                              letterSpacing: .6,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                  for (final it in items) ...[
                    const Divider(color: slate100),
                    InkWell(
                      onTap: it['shipment_id'] is String
                          ? () => openPage(
                              context,
                              'Bilty ${text(it['consignment_number'])}',
                              BiltyDocument(api, it['shipment_id'] as String),
                            )
                          : null,
                      child: Padding(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 20,
                          vertical: 12,
                        ),
                        child: Row(
                          children: [
                            Expanded(
                              flex: 3,
                              child: _two(
                                text(it['consignment_number']),
                                text(
                                  it['registration_number'] ??
                                      it['shipment_number'],
                                  '',
                                ),
                                topColor: slate900,
                                topSize: 12,
                              ),
                            ),
                            Expanded(
                              flex: 3,
                              child: Text(
                                '${text(it['origin_city'])} → ${text(it['destination_city'])}',
                                style: const TextStyle(
                                  fontSize: 13,
                                  color: slate700,
                                ),
                              ),
                            ),
                            Expanded(
                              flex: 3,
                              child: _two(
                                text(it['cargo_description']),
                                '${amount(it['cargo_weight_tons']) > 0 ? '${count(it['cargo_weight_tons'])} t' : ''}${it['packages'] != null ? ' · ${count(it['packages'])} nag' : ''} · ${day(it['delivered_at'] ?? it['created_at'])}',
                                topColor: slate700,
                                topSize: 13,
                                weight: FontWeight.w400,
                              ),
                            ),
                            Expanded(
                              flex: 3,
                              child: Text(
                                money(it['amount']),
                                textAlign: TextAlign.right,
                                style: const TextStyle(
                                  fontWeight: FontWeight.w600,
                                  color: slate900,
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ],
              ),
      );

      final paymentsCard = s == 'draft'
          ? null
          : PanelCard(
              title: 'Payments received',
              padding: EdgeInsets.zero,
              aside: Text(
                payments.isEmpty
                    ? 'Nothing received yet'
                    : '${payments.length}',
                style: const TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: slate500,
                ),
              ),
              child: payments.isEmpty
                  ? const Padding(
                      padding: EdgeInsets.all(24),
                      child: Center(
                        child: Text(
                          'No payments yet.',
                          style: TextStyle(color: slate400),
                        ),
                      ),
                    )
                  : Column(
                      children: [
                        for (final p in payments)
                          Padding(
                            padding: const EdgeInsets.fromLTRB(20, 10, 8, 10),
                            child: Row(
                              children: [
                                const IconTile(
                                  Icons.receipt_rounded,
                                  size: 36,
                                  bg: Color(0xFFECFDF5),
                                  fg: Color(0xFF059669),
                                  radius: 18,
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: _two(
                                    '${money(p['amount'])} · ${statusLabel('payMethod', p['method'])}',
                                    [
                                          text(p['receipt_number'], ''),
                                          day(p['paid_at']),
                                          text(p['bank_name'], ''),
                                          text(p['reference'], ''),
                                        ]
                                        .where((v) => v.isNotEmpty && v != '—')
                                        .join(' · '),
                                    topColor: slate900,
                                  ),
                                ),
                                if (publicLink(
                                      api,
                                      detail,
                                      'receipt',
                                      receipt: true,
                                    )
                                    case final link?)
                                  IconButton(
                                    tooltip: 'Open receipt online',
                                    onPressed: () => launchUrl(
                                      link,
                                      mode: LaunchMode.externalApplication,
                                    ),
                                    icon: const Icon(
                                      Icons.open_in_new_rounded,
                                      size: 16,
                                      color: forest,
                                    ),
                                  ),
                                IconButton(
                                  tooltip: 'Remove payment',
                                  onPressed: busy
                                      ? null
                                      : () => removePayment(p),
                                  icon: const Icon(
                                    Icons.delete_outline_rounded,
                                    size: 16,
                                    color: slate400,
                                  ),
                                ),
                              ],
                            ),
                          ),
                      ],
                    ),
            );

      final amountCard = WebCard(
        borderColor: slate200,
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text(
              'AMOUNT',
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: slate500,
                letterSpacing: 1,
              ),
            ),
            const SizedBox(height: 12),
            _line('Amount before tax', money(subtotal)),
            _line('Sales tax ($taxRate%)', money(tax)),
            const Divider(color: slate100),
            Row(
              children: [
                const Expanded(
                  child: Text(
                    'Total',
                    style: TextStyle(
                      fontWeight: FontWeight.w600,
                      color: slate900,
                    ),
                  ),
                ),
                Text(
                  money(total),
                  style: const TextStyle(
                    fontSize: 20,
                    fontWeight: FontWeight.w700,
                    color: slate900,
                  ),
                ),
              ],
            ),
            const SizedBox(height: 8),
            Text(
              rupeesInWords(total),
              style: const TextStyle(
                fontSize: 11,
                height: 1.5,
                color: slate400,
              ),
            ),
          ],
        ),
      );

      final customerCard = WebCard(
        borderColor: slate200,
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const Text(
              'CUSTOMER',
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: slate500,
                letterSpacing: 1,
              ),
            ),
            const SizedBox(height: 8),
            InkWell(
              onTap: () => pushPage<void>(
                context,
                'View client',
                ClientView(api, text(row['client_id'], '')),
              ),
              borderRadius: BorderRadius.circular(12),
              child: Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: slate200),
                ),
                child: Row(
                  children: [
                    Container(
                      width: 40,
                      height: 40,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        color: const Color(0xFFEEF2FF),
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(
                        initials(row['client_name']),
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: Color(0xFF4338CA),
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: _two(
                        text(row['client_name']),
                        [
                              text(detail['client_contact'], ''),
                              text(detail['client_phone'], ''),
                            ]
                            .where((v) => v.isNotEmpty)
                            .join(' · ')
                            .ifEmpty(
                              '${count(row['payment_terms_days'])} credit days',
                            ),
                        topColor: slate900,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ],
        ),
      );

      return WebPage(
        onRefresh: refresh,
        children: [
          header,
          OnlineLinkBar(
            link: publicLink(api, detail, 'invoice'),
            label: 'invoice',
          ),
          SplitLayout(
            main: [bilties, ?paymentsCard],
            side: [amountCard, customerCard],
          ),
        ],
      );
    },
  );

  Widget _meta(IconData icon, String value, {Color color = slate500}) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      Icon(icon, size: 14, color: slate400),
      const SizedBox(width: 6),
      Text(
        value,
        style: TextStyle(
          fontSize: 14,
          color: color,
          fontWeight: color == rose ? FontWeight.w600 : FontWeight.w400,
        ),
      ),
    ],
  );

  Widget _line(String k, String v) => Padding(
    padding: const EdgeInsets.only(bottom: 8),
    child: Row(
      children: [
        Expanded(
          child: Text(k, style: const TextStyle(fontSize: 14, color: slate500)),
        ),
        Text(
          v,
          style: const TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w600,
            color: slate900,
          ),
        ),
      ],
    ),
  );
}

extension on String {
  String ifEmpty(String fallback) => isEmpty ? fallback : this;
}
