import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/api.dart';
import '../ui/design.dart';
import 'records.dart';
import 'shipments.dart';

typedef RecordBatch = ({List<Json> rows, bool more});
typedef BatchLoader = Future<RecordBatch> Function(
  String query,
  String filter,
  int page,
);
typedef RowBuilder = Widget Function(BuildContext context, Json row);

class RecordBrowser extends StatefulWidget {
  const RecordBrowser({
    super.key,
    required this.title,
    required this.searchLabel,
    required this.load,
    required this.tile,
    this.filters = const {},
    this.leading,
    this.autoload = false,
    this.reloadKey,
  });
  final String title, searchLabel;
  final BatchLoader load;
  final RowBuilder tile;
  final Map<String, String> filters;
  final Widget? leading;
  final bool autoload;
  final Object? reloadKey;
  @override
  State<RecordBrowser> createState() => _RecordBrowserState();
}

class _RecordBrowserState extends State<RecordBrowser> {
  final search = TextEditingController();
  final scroll = ScrollController();
  Timer? debounce;
  String filter = '';
  bool loading = true, more = false, appending = false;
  String? error;
  int page = 1, generation = 0;
  List<Json> rows = [];

  @override
  void initState() {
    super.initState();
    scroll.addListener(() {
      if (widget.autoload &&
          scroll.position.extentAfter < 180 &&
          error == null) {
        unawaited(next());
      }
    });
    unawaited(reload());
  }

  @override
  void didUpdateWidget(covariant RecordBrowser oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.reloadKey != widget.reloadKey) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) unawaited(reload());
      });
    }
  }

  Future<void> reload({bool waitForTyping = false}) async {
    debounce?.cancel();
    final ticket = ++generation;
    setState(() {
      loading = true;
      error = null;
      rows = [];
      more = false;
      appending = false;
    });
    if (scroll.hasClients) scroll.jumpTo(0);
    Future<void> execute() async {
      try {
        final batch = await widget.load(search.text.trim(), filter, 1);
        if (!mounted || ticket != generation) return;
        setState(() {
          rows = batch.rows;
          more = batch.more;
          page = 1;
          loading = false;
        });
      } catch (failure) {
        if (!mounted || ticket != generation) return;
        setState(() {
          error = failure.toString();
          loading = false;
        });
      }
    }

    if (waitForTyping) {
      debounce = Timer(const Duration(milliseconds: 260), execute);
    } else {
      await execute();
    }
  }

  Future<void> next() async {
    if (!more || loading || appending) return;
    final ticket = generation;
    setState(() {
      appending = true;
      error = null;
    });
    try {
      final batch = await widget.load(search.text.trim(), filter, page + 1);
      if (!mounted || ticket != generation) return;
      final ids = rows.map((row) => row['id']).whereType<String>().toSet();
      setState(() {
        rows = [
          ...rows,
          ...batch.rows.where(
            (row) => row['id'] is! String || ids.add(row['id'] as String),
          ),
        ];
        page++;
        more = batch.more;
        appending = false;
      });
    } catch (failure) {
      if (!mounted || ticket != generation) return;
      setState(() {
        error = failure.toString();
        appending = false;
      });
    }
  }

  @override
  void dispose() {
    debounce?.cancel();
    scroll.dispose();
    search.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, constraints) {
      final inset = constraints.maxWidth >= 720 ? 24.0 : 14.0;
      final pad = mathInset(constraints.maxWidth, inset);
      return RefreshIndicator(
        onRefresh: reload,
        child: ListView.builder(
          controller: scroll,
          physics: const AlwaysScrollableScrollPhysics(),
          padding: EdgeInsets.fromLTRB(pad, 14, pad, 24),
          itemCount: rows.length + 2,
          itemBuilder: (context, index) {
            if (index == 0) {
              return Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (widget.leading != null)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 12),
                        child: widget.leading!,
                      ),
                    Surface(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          SectionTitle(widget.title),
                          const SizedBox(height: 12),
                          FleetField(
                            controller: search,
                            label: widget.searchLabel,
                            icon: Icons.search_rounded,
                            onChanged: (_) => reload(waitForTyping: true),
                            suffix: search.text.isEmpty
                                ? null
                                : IconButton(
                                    tooltip: 'Clear search',
                                    onPressed: () {
                                      search.clear();
                                      reload();
                                    },
                                    icon: const Icon(Icons.close_rounded),
                                  ),
                          ),
                          if (widget.filters.isNotEmpty) ...[
                            const SizedBox(height: 9),
                            Wrap(
                              spacing: 6,
                              runSpacing: 2,
                              children: [
                                for (final entry in widget.filters.entries)
                                  ChoiceChip(
                                    label: Text(entry.value),
                                    selected: filter == entry.key,
                                    onSelected: (selected) {
                                      if (selected) {
                                        filter = entry.key;
                                        reload();
                                      }
                                    },
                                  ),
                              ],
                            ),
                          ],
                        ],
                      ),
                    ),
                  ],
                ),
              );
            }
            if (index <= rows.length) {
              return Padding(
                padding: const EdgeInsets.only(bottom: 7),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(15),
                  child: widget.tile(context, rows[index - 1]),
                ),
              );
            }
            if (loading || appending) {
              return const Padding(
                padding: EdgeInsets.all(20),
                child: Center(child: CircularProgressIndicator.adaptive()),
              );
            }
            if (error != null) {
              return EmptyState(
                title: 'Could not load records',
                message: error,
                retry: rows.isEmpty ? reload : next,
              );
            }
            if (rows.isEmpty) {
              return const EmptyState(title: 'No matching records');
            }
            if (more) {
              return Center(
                child: TextButton.icon(
                  onPressed: next,
                  icon: const Icon(Icons.expand_more),
                  label: const Text('Load more'),
                ),
              );
            }
            return Center(
              child: Padding(
                padding: const EdgeInsets.all(8),
                child: Text(
                  '${rows.length} records',
                  style: const TextStyle(color: muted),
                ),
              ),
            );
          },
        ),
      );
    },
  );
}

double mathInset(double width, double minimum) =>
    width > 1100 + minimum * 2 ? (width - 1100) / 2 : minimum;
const pageSize = 25;
Map<String, String> listQuery(String q, String status, int page) => {
  'page': '$page',
  'pageSize': '$pageSize',
  if (q.isNotEmpty) 'q': q,
  if (status.isNotEmpty) 'status': status,
};
RecordBatch paged(Json data, String key, int page) =>
    (rows: records(data[key]), more: page * pageSize < amount(data['total']));
RecordBatch localPage(List<Json> rows, int page) => (
  rows: rows.skip((page - 1) * pageSize).take(pageSize).toList(),
  more: page * pageSize < rows.length,
);
bool matchRow(Json row, String query, List<String> keys) => keys.any(
  (key) => text(row[key], '').toLowerCase().contains(query.toLowerCase()),
);

Widget shipmentTile(
  BuildContext context,
  FleetApi api,
  Json row, {
  bool open = true,
}) => RecordTile(
  icon: Icons.inventory_2_outlined,
  title: text(row['shipment_number']),
  subtitle:
      '${text(row['client_name'])} · ${text(row['origin_city'])} → ${text(row['destination_city'])}',
  status: text(row['status']),
  onTap: open && row['id'] is String ? () => openShipment(context, api, row) : null,
);

/// The shipment page, built like the web (see shipments.dart).
void openShipment(BuildContext context, FleetApi api, Json row) => Navigator.of(context).push<void>(
  MaterialPageRoute(
    builder: (_) => Scaffold(
      appBar: AppBar(title: Text(text(row['shipment_number'], 'Shipment details'))),
      body: ShipmentDetailPage(api: api, id: text(row['id'], '')),
    ),
  ),
);

List<Widget> timeline(
  List<Json> events,
  String type,
  String detail,
  String timestamp,
) => events.isEmpty
    ? [const Surface(child: Text('No activity recorded.'))]
    : events
          .map(
            (event) => Surface(
              padding: const EdgeInsets.all(12),
              child: RecordTile(
                icon: Icons.history_rounded,
                title: readable(event[type]),
                subtitle: [
                  text(event[detail], ''),
                  dateLabel(event[timestamp]),
                ].where((value) => value.isNotEmpty).join(' · '),
              ),
            ),
          )
          .toList();

class FleetScreen extends StatefulWidget {
  const FleetScreen(this.api, this.account, {super.key});
  final FleetApi api;
  final FleetAccount account;
  @override
  State<FleetScreen> createState() => _FleetScreenState();
}

class _FleetScreenState extends State<FleetScreen> {
  int revision = 0;
  FleetApi get api => widget.api;
  FleetAccount get account => widget.account;

  Future<void> open(BuildContext context, Json row) async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => Scaffold(
          appBar: AppBar(
            title: Text(
              text(row['registration_number']),
              style: const TextStyle(fontWeight: FontWeight.w800),
            ),
          ),
          body: SafeArea(top: false, child: VehicleDetail(row, api: api)),
        ),
      ),
    );
    if (mounted) setState(() => revision++);
  }

  @override
  Widget build(BuildContext context) => RecordBrowser(
    reloadKey: revision,
    title: 'Fleet vehicles',
    searchLabel: 'Truck registration, model or location',
    autoload: true,
    leading: Align(
      alignment: Alignment.centerRight,
      child: FilledButton.icon(
        onPressed: () async {
          if (await addVehicle(context, api) && mounted) {
            setState(() => revision++);
          }
        },
        icon: const Icon(Icons.add_rounded),
        label: const Text('Add vehicle'),
      ),
    ),
    filters: const {
      '': 'All',
      'on_route': 'On trip',
      'available': 'Available',
      'maintenance': 'In workshop',
      'offline': 'Out of service',
    },
    load: (q, status, page) async {
      if (account.can('nav.tracking')) {
        final filters = {
          if (q.isNotEmpty) 'q': q,
          if (status.isNotEmpty) 'status': status,
        };
        return localPage(
          records((await api.getObject('/api/tracking', filters))['vehicles']),
          page,
        );
      }
      return paged(
        await api.getObject('/api/crm/vehicles', listQuery(q, status, page)),
        'rows',
        page,
      );
    },
    tile: (context, row) => RecordTile(
      icon: Icons.local_shipping_outlined,
      title: text(row['registration_number']),
      subtitle:
          '${text(row['make'], '')} ${text(row['model'], '')} · ${text(row['current_location'], 'Location unavailable')}',
      status: text(row['status']),
      onTap: () => open(context, row),
    ),
  );
}

class VehicleDetail extends StatelessWidget {
  const VehicleDetail(this.row, {super.key, this.api});
  final Json row;
  /// When given (and the row has an id), edit / delete actions are shown.
  final FleetApi? api;
  @override
  Widget build(BuildContext context) {
    final lat = double.tryParse(text(row['latitude'], ''));
    final lng = double.tryParse(text(row['longitude'], ''));
    final valid =
        lat != null &&
        lng != null &&
        lat.isFinite &&
        lng.isFinite &&
        lat.abs() <= 90 &&
        lng.abs() <= 180;
    return PageBody(
      children: [
        SectionTitle(
          '${text(row['make'], '')} ${text(row['model'], '')}'.trim(),
          caption: text(row['vehicle_type'], 'Vehicle details'),
        ),
        Align(
          alignment: Alignment.centerLeft,
          child: StatusPill(text(row['status'])),
        ),
        if (api != null && row['id'] is String) VehicleActions(api!, row),
        if (valid)
          Surface(
            padding: EdgeInsets.zero,
            child: ClipRRect(
              borderRadius: BorderRadius.circular(19),
              child: SizedBox(
                height: 270,
                child: FlutterMap(
                  options: MapOptions(
                    initialCenter: LatLng(lat, lng),
                    initialZoom: 10,
                    maxZoom: 19,
                  ),
                  children: [
                    TileLayer(
                      urlTemplate:
                          'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                      userAgentPackageName: 'com.fleetpulse.fleetpulse_owner',
                      maxNativeZoom: 19,
                    ),
                    MarkerLayer(
                      markers: [
                        Marker(
                          point: LatLng(lat, lng),
                          width: 44,
                          height: 44,
                          child: const CircleAvatar(
                            backgroundColor: forest,
                            foregroundColor: Colors.white,
                            child: Icon(Icons.local_shipping_rounded),
                          ),
                        ),
                      ],
                    ),
                    SimpleAttributionLayer.singleLink(
                      text: '© OpenStreetMap contributors',
                      backgroundColor: Colors.white,
                      onTap: () => launchUrl(
                        Uri.https('www.openstreetmap.org', '/copyright'),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        const SectionTitle(
          'Vehicle details',
          caption: 'Position reflects the last stored coordinates.',
        ),
        Facts([
          ('Location', text(row['current_location'])),
          ('Driver', text(row['driver_name'])),
          ('Trip', text(row['load_number'])),
          ('Next service', dateLabel(row['next_service_on'])),
          ('Odometer (km)', count(row['odometer_km'])),
          ('Capacity (t)', count(row['capacity_tons'])),
          (
            'Fuel level',
            row['fuel_level'] == null ? '—' : '${amount(row['fuel_level'])}%',
          ),
        ]),
        if (records(row['stops']).isNotEmpty) ...[
          const SectionTitle('Trip stops'),
          ...records(row['stops']).map(
            (stop) => Surface(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    text(stop['shipment_number']),
                    style: const TextStyle(fontWeight: FontWeight.w800),
                  ),
                  Text(
                    '${text(stop['origin_city'])} → ${text(stop['destination_city'])}',
                  ),
                  Text(
                    text(stop['client_name']),
                    style: const TextStyle(color: muted),
                  ),
                ],
              ),
            ),
          ),
        ],
      ],
    );
  }
}

class AlertsScreen extends StatelessWidget {
  const AlertsScreen(this.api, {super.key});
  final FleetApi api;
  @override
  Widget build(BuildContext context) => AsyncBody<Json>(
    load: () => api.getObject('/api/notifications'),
    builder: (data, refresh) => PageBody(
      onRefresh: refresh,
      children: [
        const SectionTitle('Operations alerts'),
        if (records(data['items']).isEmpty)
          const EmptyState(title: 'No alerts'),
        ...records(data['items']).map(
          (row) => Surface(
            padding: EdgeInsets.zero,
            child: RecordTile(
              icon: Icons.notifications_outlined,
              title: text(row['title']),
              subtitle: text(row['detail']),
              status: text(row['severity']),
            ),
          ),
        ),
      ],
    ),
  );
}
