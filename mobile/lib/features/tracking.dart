import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:intl/intl.dart';
import 'package:latlong2/latlong.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/api.dart';
import '../ui/design.dart';
import '../ui/web_kit.dart';

// Mirrors components/fleetpulse/tracking-workspace.tsx + leaflet-map.tsx.

/// Reference coordinates for pickups / drops (lib/geo.ts).
const _cities = <String, (double, double)>{
  'Karachi': (24.8607, 67.0011), 'Lahore': (31.5204, 74.3587), 'Islamabad': (33.6844, 73.0479), 'Rawalpindi': (33.5651, 73.0169),
  'Faisalabad': (31.4504, 73.135), 'Multan': (30.1575, 71.5249), 'Peshawar': (34.0151, 71.5249), 'Quetta': (30.1798, 66.975),
  'Hyderabad': (25.396, 68.3578), 'Sialkot': (32.4945, 74.5229), 'Gujranwala': (32.1877, 74.1945), 'Sukkur': (27.7052, 68.8574),
  'Bahawalpur': (29.3956, 71.6836), 'Rahim Yar Khan': (28.4202, 70.2952), 'Sahiwal': (30.6682, 73.1114), 'Okara': (30.8138, 73.4534),
  'Sargodha': (32.0836, 72.6711), 'Jhelum': (32.9405, 73.7276), 'Sheikhupura': (31.7131, 73.9783), 'Kasur': (31.1187, 74.4463),
  'Dera Ghazi Khan': (30.0459, 70.6403), 'Mardan': (34.1986, 72.0404), 'Abbottabad': (34.1688, 73.2215), 'Nawabshah': (26.2483, 68.4096),
  'Larkana': (27.557, 68.2264), 'Gwadar': (25.1216, 62.3254), 'Turbat': (26.0031, 63.0544), 'Mirpur': (33.1478, 73.7518),
  'Dera Ismail Khan': (31.8314, 70.9019), 'Chiniot': (31.72, 72.9789), 'Jhang': (31.2681, 72.3181), 'Thatta': (24.7461, 67.9235),
};
const _areas = <String, (double, double)>{
  'Port Qasim': (24.785, 67.345), 'SITE Karachi': (24.905, 66.99), 'Korangi': (24.83, 67.13), 'Landhi': (24.855, 67.21),
  'Karachi Port': (24.84, 66.975), 'North Karachi': (25.0, 67.06), 'Sohrab Goth': (24.945, 67.095),
  'Kot Lakhpat': (31.455, 74.33), 'Sundar Estate': (31.325, 74.24), 'Ravi Road': (31.59, 74.305), 'Lahore Dry Port': (31.505, 74.41),
  'I-9 Industrial': (33.66, 73.05), 'Faisalabad Industrial': (31.39, 73.1), 'Multan Industrial': (30.23, 71.47),
  'Hayatabad Industrial': (33.98, 71.44), 'Hyderabad SITE': (25.37, 68.32), 'Sialkot Export Zone': (32.53, 74.49),
};

LatLng? resolvePoint(String? city, [String? address]) {
  if (address != null && address.isNotEmpty) {
    final lower = address.toLowerCase();
    for (final e in _areas.entries) {
      if (lower.contains(e.key.toLowerCase())) return LatLng(e.value.$1, e.value.$2);
    }
  }
  if (city == null || city.isEmpty) return null;
  final hit = _cities[city] ?? _areas[city];
  return hit == null ? null : LatLng(hit.$1, hit.$2);
}

LatLng? vehiclePoint(Json? v) {
  if (v == null || v['latitude'] == null || v['longitude'] == null) return null;
  final lat = double.tryParse('${v['latitude']}');
  final lng = double.tryParse('${v['longitude']}');
  if (lat == null || lng == null || !lat.isFinite || !lng.isFinite || lat.abs() > 90 || lng.abs() > 180) return null;
  return LatLng(lat, lng);
}

const _listColor = {'on_route': Color(0xFF0F5448), 'available': Color(0xFF0EA5E9), 'maintenance': Color(0xFFEF6C3B), 'offline': Color(0xFF94A3B8)};
const _pinColor = {'on_route': Color(0xFF08745C), 'available': Color(0xFF147FC4), 'maintenance': Color(0xFFCF531D), 'offline': Color(0xFF64748B)};
Color _color(Json v) => _listColor[text(v['status'], '')] ?? const Color(0xFF94A3B8);

String _when(Object? value) {
  final d = DateTime.tryParse(text(value, ''));
  return d == null ? '—' : DateFormat('dd MMM, hh:mm a').format(d.toLocal());
}

final _pakistan = LatLngBounds(const LatLng(23.6, 60.8), const LatLng(37.1, 77.8));

class _Badge extends StatelessWidget {
  const _Badge(this.status);
  final String status;
  @override
  Widget build(BuildContext context) {
    final (bg, fg) = switch (status) {
      'on_route' => (const Color(0xFFECFDF5), const Color(0xFF047857)),
      'available' => (const Color(0xFFF0F9FF), const Color(0xFF0369A1)),
      'maintenance' => (const Color(0xFFFFFBEB), const Color(0xFFB45309)),
      _ => (slate100, const Color(0xFF475569)),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(20)),
      child: Text(statusLabel('vehicle', status), style: TextStyle(color: fg, fontSize: 11, fontWeight: FontWeight.w700)),
    );
  }
}

class TrackingScreen extends StatefulWidget {
  const TrackingScreen(this.api, {super.key, this.vehicleId});
  final FleetApi api;
  final String? vehicleId;
  @override
  State<TrackingScreen> createState() => _TrackingScreenState();
}

class _TrackingScreenState extends State<TrackingScreen> {
  final _map = MapController();
  final _search = TextEditingController();
  Json? _data;
  bool _loading = true;
  bool _failed = false;
  bool _mapReady = false;
  String _query = '';
  String _status = 'all';
  String? _selectedId;
  bool _detailOpen = true;
  DateTime _now = DateTime.now();
  Timer? _clock;
  Timer? _poll;
  int _pollSeconds = 0;
  String _lastFit = '';
  int _fitAll = 0;

  List<LatLng> _history = [];
  int _historyCount = 0;
  bool _historyTruncated = false;
  bool _historyQueried = false;
  bool _historyLoading = false;
  int _historyRequest = 0;

  String _roadKey = '';
  Json? _road;

  @override
  void initState() {
    super.initState();
    _selectedId = widget.vehicleId;
    _load();
    _clock = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted) setState(() => _now = DateTime.now());
    });
  }

  @override
  void dispose() {
    _clock?.cancel();
    _poll?.cancel();
    _search.dispose();
    _map.dispose();
    super.dispose();
  }

  List<Json> get _vehicles => records(_data?['vehicles']);
  bool get _hasGps => _vehicles.any((v) => v['gps_device_id'] != null);
  bool get _live => _data?['live_tracking'] == true;

  Future<void> _load() async {
    if (_loading && _data != null) return;
    setState(() => _loading = true);
    try {
      final data = await widget.api.getObject('/api/tracking');
      if (!mounted) return;
      setState(() {
        _data = data;
        _failed = false;
      });
    } catch (_) {
      if (mounted) setState(() => _failed = true);
    } finally {
      if (mounted) {
        setState(() => _loading = false);
        _schedule();
        _syncCamera();
        _loadRoad();
      }
    }
  }

  // Auto-refresh only when live tracking is on (Settings → Tracking).
  void _schedule() {
    final seconds = !_live ? 0 : _hasGps ? 10 : 30;
    if (seconds == _pollSeconds) return;
    _pollSeconds = seconds;
    _poll?.cancel();
    if (seconds > 0) _poll = Timer.periodic(Duration(seconds: seconds), (_) => _load());
  }

  List<Json> get _filtered {
    final q = _query.trim().toLowerCase();
    return _vehicles.where((v) {
      if (_status != 'all' && v['status'] != _status) return false;
      if (q.isEmpty) return true;
      return ['registration_number', 'make', 'model', 'current_location', 'driver_name', 'origin_city', 'destination_city', 'load_number']
          .any((k) => text(v[k], '').toLowerCase().contains(q));
    }).toList();
  }

  Json? get _selected {
    for (final v in _vehicles) {
      if (v['id'] == _selectedId) return v;
    }
    return null;
  }

  void _choose(String id) {
    _historyRequest++;
    setState(() {
      _selectedId = id;
      _detailOpen = true;
      _history = [];
      _historyCount = 0;
      _historyQueried = false;
      _historyTruncated = false;
      _historyLoading = false;
    });
    _syncCamera();
    _loadRoad();
  }

  void _fitFleet() {
    _search.clear();
    setState(() {
      _selectedId = null;
      _status = 'all';
      _query = '';
      _fitAll++;
      _history = [];
    });
    _syncCamera();
  }

  Future<void> _showHistory(int days) async {
    final selected = _selected;
    if (selected?['gps_device_id'] == null) return;
    final request = ++_historyRequest;
    setState(() {
      _historyLoading = true;
      _historyQueried = false;
    });
    try {
      final end = DateTime.now().toUtc();
      final start = end.subtract(Duration(days: days));
      final points = <LatLng>[];
      int? offset = 0;
      while (offset != null && offset < 50000) {
        final page = await widget.api.getObject('/api/gps/history', {
          'vehicle_id': text(selected!['id']),
          'from': start.toIso8601String(),
          'to': end.toIso8601String(),
          'offset': '$offset',
        });
        if (_historyRequest != request) return;
        for (final p in records(page['positions'])) {
          final point = vehiclePoint(p);
          if (point != null) points.add(point);
        }
        final next = page['next_offset'];
        offset = next == null ? null : amount(next).toInt();
      }
      final stride = (points.length / 8000).ceil().clamp(1, 1 << 30);
      setState(() {
        _historyCount = points.length;
        _historyTruncated = offset != null;
        _historyQueried = true;
        _history = [for (final (i, p) in points.indexed) if (i % stride == 0 || i == points.length - 1) p];
      });
      _lastFit = '';
      _syncCamera();
    } catch (error) {
      if (_historyRequest == request && mounted) {
        setState(() {
          _history = [];
          _historyCount = 0;
        });
        ScaffoldMessenger.of(context).showSnackBar(SnackBar(content: Text(error is FleetApiError ? error.message : 'Could not load GPS history')));
      }
    } finally {
      if (_historyRequest == request && mounted) setState(() => _historyLoading = false);
    }
  }

  /// Pickup and drop pins for the selected trip.
  List<(LatLng, String, bool)> _stops(Json? v) {
    if (v == null || v['load_id'] == null) return [];
    List<(LatLng, String, bool)> ends(bool pickup, List<(String?, String?)> places) {
      final seen = <String>{};
      final out = <(LatLng, String, bool)>[];
      for (final (city, address) in places) {
        final p = resolvePoint(city, address);
        if (p == null || !seen.add('${p.latitude},${p.longitude}')) continue;
        out.add((p, (address?.isNotEmpty ?? false) ? address! : city ?? '', pickup));
      }
      return out;
    }

    final stops = records(v['stops']);
    final pickups = ends(true, [for (final s in stops) (s['origin_city'] as String?, s['origin_address'] as String?)]);
    final drops = ends(false, [for (final s in stops) (s['destination_city'] as String?, s['destination_address'] as String?)]);
    return [
      ...(pickups.isNotEmpty ? pickups : ends(true, [(v['origin_city'] as String?, null)])),
      ...(drops.isNotEmpty ? drops : ends(false, [(v['destination_city'] as String?, null)])),
    ];
  }

  List<LatLng> _routePoints(Json? v) {
    final out = <LatLng>[];
    for (final (p, _, _) in _stops(v)) {
      if (out.isEmpty || out.last != p) out.add(p);
    }
    return out;
  }

  Future<void> _loadRoad() async {
    final points = _routePoints(_selected);
    final key = points.length >= 2 && points.length <= 25 ? points.map((p) => '${p.latitude},${p.longitude}').join(';') : '';
    if (key == _roadKey) return;
    setState(() {
      _roadKey = key;
      _road = null;
    });
    if (key.isEmpty) return;
    Json result;
    try {
      result = object(await widget.api.post('/api/tracking/road-route', {
        'stops': [for (final p in points) [p.latitude, p.longitude]],
      }));
    } catch (_) {
      result = {'status': 'unavailable'};
    }
    if (mounted && _roadKey == key) setState(() => _road = result);
  }

  // Runs after layout so the fit uses the map's final size (the detail column changes it).
  void _syncCamera() => WidgetsBinding.instance.addPostFrameCallback((_) {
    if (mounted) _fitCamera();
  });

  void _fitCamera() {
    if (!_mapReady) return;
    final selected = _selected;
    final selection = _history.isNotEmpty
        ? _history
        : [?vehiclePoint(selected), ..._routePoints(selected)];
    final key = selected != null ? 'vehicle:${selected['id']}:${selection.isNotEmpty}:${_history.length}' : 'fleet:$_fitAll';
    if (key == _lastFit) return;
    _lastFit = key;
    final fleet = [for (final v in _filtered) ?vehiclePoint(v)];
    final target = selected != null && selection.isNotEmpty ? selection : fleet;
    try {
      if (target.isEmpty) {
        _map.fitCamera(CameraFit.bounds(bounds: _pakistan));
      } else {
        _map.fitCamera(CameraFit.coordinates(
          coordinates: target,
          padding: const EdgeInsets.symmetric(vertical: 72, horizontal: 48),
          maxZoom: selected != null ? 13 : 8,
        ));
      }
    } catch (_) {}
  }

  @override
  Widget build(BuildContext context) {
    if (_data == null) {
      return Center(
        child: _loading
            ? const Column(mainAxisSize: MainAxisSize.min, children: [CircularProgressIndicator(), SizedBox(height: 12), Text('Loading trucks', style: TextStyle(color: muted, fontWeight: FontWeight.w600))])
            : Column(mainAxisSize: MainAxisSize.min, children: [
                const Text('Could not load truck locations', style: TextStyle(color: Color(0xFF54736B), fontWeight: FontWeight.w600)),
                const SizedBox(height: 10),
                OutlinedButton.icon(onPressed: _load, icon: const Icon(Icons.refresh_rounded, size: 16), label: const Text('Try again')),
              ]),
      );
    }
    return LayoutBuilder(builder: (context, box) {
      final w = box.maxWidth;
      final pad = w >= 1024 ? 24.0 : 12.0;
      final showList = w >= 1024;
      final showDetail = w >= 1280 && _selected != null;
      return Padding(
        padding: EdgeInsets.all(pad),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (showList) ...[SizedBox(width: w >= 1536 ? 300 : 270, child: _list()), const SizedBox(width: 12)],
            Expanded(child: _mapPanel(compact: !showList, sheet: !showDetail)),
            if (showDetail) ...[
              const SizedBox(width: 12),
              SizedBox(
                width: w >= 1536 ? 330 : 300,
                child: WebCard(
                  borderColor: const Color(0xFFD4E2DD),
                  child: SingleChildScrollView(child: _Detail(vehicle: _selected!, state: this, desktop: true, onClose: () => setState(() => _selectedId = null))),
                ),
              ),
            ],
          ],
        ),
      );
    });
  }

  Widget _list() {
    final vehicles = _vehicles;
    final filtered = _filtered;
    final counts = object(_data?['counts']);
    return WebCard(
      borderColor: const Color(0xFFD4E2DD),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(
            padding: const EdgeInsets.all(16),
            decoration: const BoxDecoration(color: Color(0xFFFBFDFC), border: Border(bottom: BorderSide(color: Color(0xFFE2EBE8)))),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(children: [
                  const Icon(Icons.local_shipping_outlined, size: 17, color: Color(0xFF163D35)),
                  const SizedBox(width: 8),
                  const Expanded(child: Text('Fleet vehicles', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Color(0xFF163D35)))),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                    decoration: BoxDecoration(color: const Color(0xFFE9F3EF), borderRadius: BorderRadius.circular(6)),
                    child: Text('${filtered.length} / ${vehicles.length}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF315B4F), fontFeatures: [FontFeature.tabularFigures()])),
                  ),
                ]),
                const SizedBox(height: 12),
                SizedBox(
                  height: 44,
                  child: TextField(
                    controller: _search,
                    onChanged: (value) => setState(() => _query = value),
                    style: const TextStyle(fontSize: 14, color: Color(0xFF183A31)),
                    decoration: InputDecoration(
                      hintText: 'Vehicle, driver or load',
                      hintStyle: const TextStyle(color: Color(0xFF637E75), fontSize: 14),
                      prefixIcon: const Icon(Icons.search_rounded, size: 18, color: Color(0xFF57776E)),
                      suffixIcon: _query.isEmpty
                          ? null
                          : IconButton(
                              tooltip: 'Clear search',
                              icon: const Icon(Icons.close_rounded, size: 15),
                              onPressed: () {
                                _search.clear();
                                setState(() => _query = '');
                              },
                            ),
                      contentPadding: EdgeInsets.zero,
                      filled: true,
                      fillColor: Colors.white,
                      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFFD4E2DD))),
                      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFF368573))),
                    ),
                  ),
                ),
                const SizedBox(height: 12),
                Wrap(spacing: 6, runSpacing: 6, children: [
                  for (final s in const ['all', 'on_route', 'available', 'maintenance', 'offline'])
                    _FilterChip(
                      s == 'all' ? 'All (${vehicles.length})' : '${statusLabel('vehicle', s)} (${amount(counts[s]).toInt()})',
                      selected: _status == s,
                      onTap: () => setState(() => _status = s),
                    ),
                ]),
              ],
            ),
          ),
          Expanded(
            child: filtered.isEmpty
                ? Padding(
                    padding: const EdgeInsets.all(32),
                    child: Text(_loading ? '' : 'No vehicles match.', textAlign: TextAlign.center, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Color(0xFF54736B))),
                  )
                : ListView.builder(
                    itemCount: filtered.length,
                    itemBuilder: (context, i) => _ListRow(filtered[i], selected: filtered[i]['id'] == _selectedId, onTap: () => _choose(text(filtered[i]['id']))),
                  ),
          ),
        ],
      ),
    );
  }

  Widget _mapPanel({required bool compact, required bool sheet}) {
    final selected = _selected;
    final filtered = _filtered;
    final mapVehicles = selected != null && !filtered.any((v) => v['id'] == selected['id']) ? [...filtered, selected] : filtered;
    final stops = _stops(selected);
    final point = vehiclePoint(selected);
    final secondsAgo = DateTime.tryParse(text(_data?['fetched_at'], '')) == null
        ? null
        : _now.difference(DateTime.parse(text(_data?['fetched_at'])).toLocal()).inSeconds.clamp(0, 1 << 30);
    final road = _road;
    final roadReady = road?['status'] == 'ready';
    final roadPoints = roadReady ? [for (final p in (road!['points'] as List)) LatLng(amount((p as List)[0]).toDouble(), amount(p[1]).toDouble())] : <LatLng>[];
    final syncText = _failed
        ? 'Refresh failed'
        : !_live
            ? 'Manual refresh'
            : _hasGps
                ? 'GPS sync · 10 sec'
                : 'Saved positions · 30 sec';
    final topOffset = compact ? 120.0 : 72.0;

    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(color: const Color(0xFFEEF5F2), borderRadius: BorderRadius.circular(16), border: Border.all(color: const Color(0xFFCBDAD5))),
      child: Stack(
        children: [
          Positioned.fill(
            child: FlutterMap(
              mapController: _map,
              options: MapOptions(
                initialCameraFit: CameraFit.bounds(bounds: _pakistan),
                onMapReady: () {
                  _mapReady = true;
                  _fitCamera();
                },
              ),
              children: [
                TileLayer(urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', userAgentPackageName: 'com.fleetpulse.fleetpulse_owner', maxZoom: 19),
                if (_history.length >= 2) PolylineLayer(polylines: [Polyline(points: _history, color: const Color(0xFFF06430), strokeWidth: 5)]),
                if (_history.isEmpty && roadPoints.length >= 2)
                  PolylineLayer(polylines: [
                    Polyline(points: roadPoints, color: Colors.white, strokeWidth: 9),
                    Polyline(points: roadPoints, color: const Color(0xFF1465D4), strokeWidth: 5),
                  ]),
                MarkerLayer(markers: [
                  for (final (p, label, pickup) in stops)
                    Marker(
                      point: p,
                      width: 25,
                      height: 25,
                      child: Tooltip(
                        message: '${pickup ? 'Pickup' : 'Drop'} · $label',
                        child: _Pin(color: pickup ? const Color(0xFF174266) : const Color(0xFFC74619), size: 25, child: Text(pickup ? 'P' : 'D', style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w800))),
                      ),
                    ),
                ]),
                MarkerLayer(markers: [
                  for (final v in [...mapVehicles.where((v) => v['id'] != _selectedId), ...mapVehicles.where((v) => v['id'] == _selectedId)])
                    if (vehiclePoint(v) case final p?)
                      Marker(
                        point: p,
                        width: v['id'] == _selectedId ? 150 : 40,
                        height: v['id'] == _selectedId ? 110 : 40,
                        child: _TruckMarker(v, active: v['id'] == _selectedId, onTap: () => _choose(text(v['id']))),
                      ),
                ]),
                SimpleAttributionLayer.singleLink(
                  text: '© OpenStreetMap contributors',
                  backgroundColor: Colors.white,
                  onTap: () => launchUrl(Uri.https('www.openstreetmap.org', '/copyright')),
                ),
              ],
            ),
          ),
          // Sync status + refresh
          Positioned(
            left: 16,
            right: 16,
            top: 16,
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Flexible(
                  child: _Floating(
                    child: Row(mainAxisSize: MainAxisSize.min, children: [
                      Icon(Icons.sensors_rounded, size: 15, color: _failed ? const Color(0xFFD97706) : _live ? const Color(0xFF059669) : slate500),
                      const SizedBox(width: 8),
                      Flexible(
                        child: Text(
                          '$syncText${secondsAgo != null && !compact ? ' · synced ${secondsAgo}s ago' : ''}',
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF54736B)),
                        ),
                      ),
                      const SizedBox(width: 6),
                      SizedBox(
                        width: 28,
                        height: 28,
                        child: OutlinedButton(
                          onPressed: _loading ? null : _load,
                          style: OutlinedButton.styleFrom(padding: EdgeInsets.zero, side: const BorderSide(color: Color(0xFFDCE8E3)), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8))),
                          child: _loading
                              ? const SizedBox(width: 12, height: 12, child: CircularProgressIndicator(strokeWidth: 1.6))
                              : const Tooltip(message: 'Refresh positions', child: Icon(Icons.refresh_rounded, size: 14, color: Color(0xFF25483F))),
                        ),
                      ),
                    ]),
                  ),
                ),
                if (!compact) ...[
                  const Spacer(),
                  const _Floating(
                    child: Row(mainAxisSize: MainAxisSize.min, children: [
                      Icon(Icons.place_outlined, size: 14, color: Color(0xFF426259)),
                      SizedBox(width: 6),
                      Text('Last stored positions', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF426259))),
                    ]),
                  ),
                ],
              ],
            ),
          ),
          // Phone / tablet: truck selector replaces the side list.
          if (compact)
            Positioned(
              left: 16,
              right: 16,
              top: 64,
              child: _Floating(
                padding: const EdgeInsets.symmetric(horizontal: 12),
                child: DropdownButtonHideUnderline(
                  child: DropdownButton<String>(
                    isExpanded: true,
                    value: selected == null ? null : text(selected['id']),
                    hint: const Text('Select a truck to see its route', style: TextStyle(fontSize: 14, color: Color(0xFF637E75))),
                    style: Theme.of(context).textTheme.bodyMedium!.copyWith(fontSize: 14, color: webInk),
                    items: [
                      for (final v in _vehicles)
                        DropdownMenuItem(value: text(v['id']), child: Text('${text(v['registration_number'])} · ${statusLabel('vehicle', v['status'])}', overflow: TextOverflow.ellipsis)),
                    ],
                    onChanged: (id) => id == null ? null : _choose(id),
                  ),
                ),
              ),
            ),
          if (selected?['load_id'] != null && _history.isEmpty)
            Positioned(
              left: 12,
              top: topOffset,
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 360),
                child: _Floating(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                    if (roadReady)
                      Row(mainAxisSize: MainAxisSize.min, children: [
                        Container(width: 20, height: 4, decoration: BoxDecoration(color: const Color(0xFF1465D4), borderRadius: BorderRadius.circular(2))),
                        const SizedBox(width: 8),
                        Flexible(
                          child: Text(
                            'Planned road route · ${NumberFormat.decimalPattern('en_PK').format(amount(road!['distanceKm']).round())} km · ${amount(road['durationMinutes']).round()} min estimated',
                            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF264841)),
                          ),
                        ),
                      ])
                    else
                      Text(
                        _roadKey.isEmpty
                            ? 'Road route needs two to 25 mapped stops'
                            : road == null
                                ? 'Loading road route…'
                                : road['status'] == 'unconfigured'
                                    ? 'Road routing is not configured'
                                    : 'Road route unavailable',
                        style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF264841)),
                      ),
                    if (stops.isNotEmpty) const Text('Stop pins use area or city coordinates', style: TextStyle(fontSize: 12, color: Color(0xFF526E67))),
                  ]),
                ),
              ),
            ),
          // Zoom tools
          Positioned(
            right: 12,
            bottom: 28,
            child: Container(
              clipBehavior: Clip.antiAlias,
              decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0xFFCBDAD5)), boxShadow: const [BoxShadow(color: Color(0x22142D35), blurRadius: 10, offset: Offset(0, 3))]),
              child: Column(mainAxisSize: MainAxisSize.min, children: [
                _ZoomButton(Icons.add_rounded, 'Zoom in', () => _zoom(1)),
                const SizedBox(width: 40, child: Divider(height: 1, color: Color(0xFFE1EBE7))),
                _ZoomButton(Icons.remove_rounded, 'Zoom out', () => _zoom(-1)),
                if (point != null) ...[
                  const SizedBox(width: 40, child: Divider(height: 1, color: Color(0xFFE1EBE7))),
                  _ZoomButton(Icons.my_location_rounded, 'Center on vehicle', () => _map.move(point, _map.camera.zoom < 11 ? 11 : _map.camera.zoom)),
                ],
              ]),
            ),
          ),
          if (!(sheet && selected != null))
            Positioned(
              left: 12,
              bottom: 28,
              child: _ShowAll(onTap: _fitFleet),
            ),
          if (sheet && selected != null)
            Positioned(
              left: 16,
              right: 64,
              bottom: 24,
              child: Align(
                alignment: Alignment.bottomRight,
                child: ConstrainedBox(
                  constraints: BoxConstraints(maxWidth: compact ? double.infinity : 380),
                  child: _detailOpen
                      ? LayoutBuilder(builder: (context, _) {
                          final maxH = MediaQuery.sizeOf(context).height * .55;
                          return Container(
                            constraints: BoxConstraints(maxHeight: maxH),
                            clipBehavior: Clip.antiAlias,
                            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(20), border: Border.all(color: const Color(0xFFDCE8E3)), boxShadow: const [BoxShadow(color: Color(0x33142D35), blurRadius: 30, offset: Offset(0, 12))]),
                            child: SingleChildScrollView(child: _Detail(vehicle: selected, state: this, onClose: () => setState(() => _detailOpen = false))),
                          );
                        })
                      : Material(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(16),
                          elevation: 6,
                          child: InkWell(
                            borderRadius: BorderRadius.circular(16),
                            onTap: () => setState(() => _detailOpen = true),
                            child: Padding(
                              padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                              child: Row(children: [
                                IconTile(Icons.local_shipping_rounded, size: 36, bg: _color(selected), fg: Colors.white),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                    Text(text(selected['registration_number']), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: Color(0xFF153D34))),
                                    Text(text(selected['current_location']), overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: Color(0xFF789088))),
                                  ]),
                                ),
                                const Icon(Icons.keyboard_arrow_up_rounded, color: Color(0xFF54736B)),
                              ]),
                            ),
                          ),
                        ),
                ),
              ),
            ),
        ],
      ),
    );
  }

  void _zoom(double by) {
    try {
      _map.move(_map.camera.center, (_map.camera.zoom + by).clamp(2, 19));
    } catch (_) {}
  }
}

class _Floating extends StatelessWidget {
  const _Floating({required this.child, this.padding = const EdgeInsets.symmetric(horizontal: 12, vertical: 8)});
  final Widget child;
  final EdgeInsetsGeometry padding;
  @override
  Widget build(BuildContext context) => Container(
    padding: padding,
    decoration: BoxDecoration(
      color: Colors.white.withValues(alpha: .95),
      borderRadius: BorderRadius.circular(12),
      border: Border.all(color: const Color(0xFFDCE8E3)),
      boxShadow: const [BoxShadow(color: Color(0x1F142D35), blurRadius: 14, offset: Offset(0, 4))],
    ),
    child: child,
  );
}

class _ShowAll extends StatelessWidget {
  const _ShowAll({required this.onTap});
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Material(
    color: Colors.white,
    borderRadius: BorderRadius.circular(12),
    elevation: 3,
    shadowColor: const Color(0x44142D35),
    child: InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: onTap,
      child: Container(
        height: 40,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0xFFCBDAD5))),
        child: const Row(mainAxisSize: MainAxisSize.min, children: [
          Icon(Icons.open_in_full_rounded, size: 15, color: Color(0xFF25483F)),
          SizedBox(width: 8),
          Text('Show all trucks', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF25483F))),
        ]),
      ),
    ),
  );
}

class _ZoomButton extends StatelessWidget {
  const _ZoomButton(this.icon, this.tooltip, this.onTap);
  final IconData icon;
  final String tooltip;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Tooltip(
    message: tooltip,
    child: InkWell(onTap: onTap, child: SizedBox(width: 40, height: 40, child: Icon(icon, size: 17, color: const Color(0xFF25483F)))),
  );
}

class _Pin extends StatelessWidget {
  const _Pin({required this.color, required this.size, required this.child, this.active = false});
  final Color color;
  final double size;
  final Widget child;
  final bool active;
  @override
  Widget build(BuildContext context) => Container(
    width: size,
    height: size,
    alignment: Alignment.center,
    decoration: BoxDecoration(
      color: color,
      borderRadius: BorderRadius.circular(active ? 13 : size * .32),
      border: Border.all(color: Colors.white, width: 2),
      boxShadow: active
          ? const [BoxShadow(color: Color(0xB0FFFFFF), spreadRadius: 4), BoxShadow(color: Color(0x4508745C), spreadRadius: 7), BoxShadow(color: Color(0x60142D35), blurRadius: 16, offset: Offset(0, 5))]
          : const [BoxShadow(color: Color(0x4D142D35), blurRadius: 8, offset: Offset(0, 3))],
    ),
    child: child,
  );
}

class _TruckMarker extends StatelessWidget {
  const _TruckMarker(this.v, {required this.active, required this.onTap});
  final Json v;
  final bool active;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final color = _pinColor[text(v['status'], '')] ?? slate500;
    final pin = GestureDetector(
      onTap: onTap,
      child: MouseRegion(
        cursor: SystemMouseCursors.click,
        child: _Pin(color: color, size: active ? 40 : 31, active: active, child: Icon(Icons.local_shipping_outlined, size: 18, color: Colors.white)),
      ),
    );
    if (!active) return Center(child: Tooltip(message: text(v['registration_number']), child: pin));
    // Selected truck keeps its number label above the pin, like the web.
    return Column(mainAxisAlignment: MainAxisAlignment.end, children: [
      Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(color: const Color(0xFF102D27), borderRadius: BorderRadius.circular(8)),
        child: Text(text(v['registration_number']), style: const TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w700)),
      ),
      const SizedBox(height: 10),
      pin,
      const SizedBox(height: 22),
    ]);
  }
}

class _FilterChip extends StatelessWidget {
  const _FilterChip(this.label, {required this.selected, required this.onTap});
  final String label;
  final bool selected;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Material(
    color: selected ? forest : const Color(0xFFEDF4F1),
    borderRadius: BorderRadius.circular(8),
    child: InkWell(
      borderRadius: BorderRadius.circular(8),
      onTap: onTap,
      child: Container(
        constraints: const BoxConstraints(minHeight: 32),
        padding: const EdgeInsets.symmetric(horizontal: 10),
        child: Center(widthFactor: 1, child: Text(label, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: selected ? Colors.white : const Color(0xFF315B4F)))),
      ),
    ),
  );
}

class _ListRow extends StatelessWidget {
  const _ListRow(this.v, {required this.selected, required this.onTap});
  final Json v;
  final bool selected;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final progress = amount(v['progress']).toDouble().clamp(0, 100) / 100;
    return Material(
      color: selected ? const Color(0xFFEAF6F2) : Colors.white,
      child: InkWell(
        onTap: onTap,
        hoverColor: const Color(0xFFF3F8F6),
        child: Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(
            border: Border(
              bottom: const BorderSide(color: Color(0xFFE9EFEC)),
              left: BorderSide(color: selected ? forest : Colors.transparent, width: 3),
            ),
          ),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            IconTile(Icons.local_shipping_outlined, size: 40, bg: _color(v), fg: Colors.white),
            const SizedBox(width: 10),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(child: Text(text(v['registration_number']), overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: Color(0xFF153D34)))),
                  const SizedBox(width: 6),
                  _Badge(text(v['status'], 'offline')),
                ]),
                const SizedBox(height: 4),
                Text(
                  '${text(v['driver_name'], 'No driver assigned')} · ${text(v['make'], '')} ${text(v['model'], '')}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 12, color: Color(0xFF789088)),
                ),
                const SizedBox(height: 4),
                Row(children: [
                  const Icon(Icons.place_outlined, size: 12, color: Color(0xFF9FB2AC)),
                  const SizedBox(width: 4),
                  Expanded(child: Text(text(v['current_location'], 'Location not known'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: Color(0xFF54736B)))),
                ]),
                if (v['load_status'] == 'in_transit') ...[
                  const SizedBox(height: 8),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(4),
                    child: LinearProgressIndicator(value: progress.toDouble(), minHeight: 6, color: forest, backgroundColor: const Color(0xFFEDF3F1)),
                  ),
                ],
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}

class _Detail extends StatelessWidget {
  const _Detail({required this.vehicle, required this.state, this.onClose, this.desktop = false});
  final Json vehicle;
  final _TrackingScreenState state;
  final VoidCallback? onClose;
  final bool desktop;

  static const _small = TextStyle(fontSize: 10, fontWeight: FontWeight.w700, letterSpacing: .6, color: Color(0xFF8BA099));

  @override
  Widget build(BuildContext context) {
    final v = vehicle;
    final origin = text(v['origin_city'], '');
    final destination = text(v['destination_city'], '');
    final local = origin.isNotEmpty && origin == destination;
    final progress = amount(v['progress']).toDouble().clamp(0, 100);
    final shipments = amount(v['shipment_count']).toInt();
    final fuel = amount(v['fuel_level']).toDouble();
    final service = DateTime.tryParse(text(v['next_service_on'], ''));
    final stops = records(v['stops']);
    final hasGps = v['gps_device_id'] != null;
    final speed = v['gps_speed_kmh'];
    final ignition = v['gps_ignition'];
    const divider = BorderSide(color: Color(0xFFEDF2EF));

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, mainAxisSize: MainAxisSize.min, children: [
      Container(
        padding: const EdgeInsets.all(16),
        decoration: const BoxDecoration(color: Color(0xFFF3F9F6), border: Border(bottom: BorderSide(color: Color(0xFFDCE8E3)))),
        child: Row(children: [
          IconTile(Icons.local_shipping_outlined, size: 44, radius: 16, bg: _color(v), fg: Colors.white),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Wrap(spacing: 8, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                Text(text(v['registration_number']), style: const TextStyle(fontWeight: FontWeight.w700, color: Color(0xFF153D34), fontSize: 15)),
                _Badge(text(v['status'], 'offline')),
              ]),
              const SizedBox(height: 4),
              Text(
                '${text(v['make'], '')} ${text(v['model'], '')} · ${text(v['vehicle_type'], '')} · ${amount(v['capacity_tons'])} t',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontSize: 12, color: Color(0xFF789088)),
              ),
            ]),
          ),
          if (onClose != null)
            IconButton(
              tooltip: desktop ? 'Close vehicle details' : 'Minimise details',
              onPressed: onClose,
              icon: Icon(desktop ? Icons.close_rounded : Icons.keyboard_arrow_down_rounded, size: 18, color: const Color(0xFF426259)),
            ),
        ]),
      ),
      Container(
        padding: const EdgeInsets.all(16),
        decoration: const BoxDecoration(border: Border(bottom: divider)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Text('GPS DEVICE', style: _small),
          if (!hasGps)
            const Padding(padding: EdgeInsets.only(top: 4), child: Text('No tracker registered. Add one from Vehicles.', style: TextStyle(fontSize: 12, color: Color(0xFF789088))))
          else ...[
            const SizedBox(height: 8),
            Row(children: [
              Text(readable(text(v['gps_status'], 'unknown')), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF153D34))),
              const Spacer(),
              Flexible(
                child: Text(
                  '${speed == null ? '—' : '${amount(speed).toStringAsFixed(1)} km/h'} · ignition ${ignition == null ? '—' : ignition == true ? 'on' : 'off'}',
                  textAlign: TextAlign.end,
                  style: const TextStyle(fontSize: 12, color: Color(0xFF54736B)),
                ),
              ),
            ]),
            const SizedBox(height: 4),
            Text('Last fix: ${v['gps_fix_time'] == null ? 'Awaiting first position' : _when(v['gps_fix_time'])}', style: const TextStyle(fontSize: 12, color: Color(0xFF789088))),
            const SizedBox(height: 12),
            Row(children: [
              _SmallButton('24h route', state._historyLoading ? null : () => state._showHistory(1)),
              const SizedBox(width: 8),
              _SmallButton('7d route', state._historyLoading ? null : () => state._showHistory(7)),
              if (state._historyLoading) ...[const SizedBox(width: 10), const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 1.6))],
            ]),
            if (state._historyQueried)
              Padding(
                padding: const EdgeInsets.only(top: 8),
                child: Text(
                  state._historyCount > 0 ? '${state._historyCount}${state._historyTruncated ? '+' : ''} recorded fixes on the map' : 'No GPS fixes in this period',
                  style: const TextStyle(fontSize: 12, color: Color(0xFF54736B)),
                ),
              ),
          ],
        ]),
      ),
      if (v['load_number'] != null)
        Container(
          padding: const EdgeInsets.all(16),
          decoration: const BoxDecoration(border: Border(bottom: divider)),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              const Icon(Icons.layers_outlined, size: 14, color: Color(0xFF9FB2AC)),
              const SizedBox(width: 6),
              Text(text(v['load_number']), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF153D34))),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  '${statusLabel('load', v['load_status'])} · ${shipments == 1 ? '1 shipment' : '$shipments shipments'} · ${amount(v['load_weight'])} t',
                  textAlign: TextAlign.end,
                  style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF54736B)),
                ),
              ),
            ]),
            const SizedBox(height: 8),
            Row(children: [
              const Icon(Icons.navigation_outlined, size: 14, color: Color(0xFF46675E)),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  local ? 'Within $origin (local delivery)' : '$origin → $destination',
                  style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: Color(0xFF46675E)),
                ),
              ),
            ]),
            const SizedBox(height: 12),
            Row(children: [
              const Text('Trip progress', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF789088))),
              const Spacer(),
              Text('${progress.round()}%', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF789088))),
            ]),
            const SizedBox(height: 4),
            ClipRRect(
              borderRadius: BorderRadius.circular(4),
              child: LinearProgressIndicator(value: progress / 100, minHeight: 8, color: forest, backgroundColor: const Color(0xFFEDF3F1)),
            ),
            const SizedBox(height: 8),
            Text(
              v['load_status'] == 'planned' ? 'Leaving time ${_when(v['planned_departure_at'])}' : 'Left ${_when(v['departed_at'])}',
              style: const TextStyle(fontSize: 11, color: Color(0xFF8BA099)),
            ),
            if (stops.isNotEmpty) ...[
              const SizedBox(height: 12),
              for (final (i, s) in stops.indexed)
                Container(
                  margin: const EdgeInsets.only(bottom: 6),
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
                  decoration: BoxDecoration(color: const Color(0xFFF7FAF9), borderRadius: BorderRadius.circular(8)),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('${i + 1}. ${text(s['shipment_number'])} · ${text(s['client_name'])}', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFF153D34))),
                    const SizedBox(height: 2),
                    Text.rich(
                      TextSpan(style: const TextStyle(fontSize: 11, color: Color(0xFF54736B)), children: [
                        const TextSpan(text: 'A ', style: TextStyle(fontWeight: FontWeight.w700, color: forest)),
                        TextSpan(text: text(s['origin_address'], text(s['origin_city']))),
                        const TextSpan(text: ' → '),
                        const TextSpan(text: 'B ', style: TextStyle(fontWeight: FontWeight.w700, color: Color(0xFFDF5D2D))),
                        TextSpan(text: text(s['destination_address'], text(s['destination_city']))),
                        TextSpan(text: ' · ${statusLabel('shipment', s['status'])}', style: const TextStyle(color: Color(0xFF8BA099))),
                      ]),
                    ),
                  ]),
                ),
            ],
          ]),
        )
      else
        Container(
          padding: const EdgeInsets.all(16),
          decoration: const BoxDecoration(border: Border(bottom: divider)),
          child: const Text('Not on a trip now.', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF789088))),
        ),
      Container(
        color: const Color(0xFFEDF2EF),
        child: Column(children: [
          for (final pair in [
            [
              _info(Icons.person_outline_rounded, 'DRIVER', text(v['driver_name'])),
              _info(Icons.phone_outlined, 'DRIVER PHONE', text(v['driver_phone'])),
            ],
            [
              _info(Icons.place_outlined, 'CURRENT LOCATION', text(v['current_location'], 'Location not known')),
              _info(Icons.speed_rounded, 'KM READING', '${count(v['odometer_km'])} km'),
            ],
            [
              _fuel(fuel),
              _info(
                Icons.build_outlined,
                'NEXT SERVICE',
                service == null ? 'Not scheduled' : DateFormat('dd MMM yyyy').format(service),
                warn: service != null && service.isBefore(DateTime.now()),
              ),
            ],
          ])
            Padding(
              padding: const EdgeInsets.only(bottom: 1),
              child: IntrinsicHeight(
                child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [Expanded(child: pair[0]), const SizedBox(width: 1), Expanded(child: pair[1])]),
              ),
            ),
        ]),
      ),
    ]);
  }

  Widget _info(IconData icon, String label, String value, {bool warn = false}) => Container(
    color: Colors.white,
    padding: const EdgeInsets.all(16),
    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [Icon(icon, size: 11, color: const Color(0xFF8BA099)), const SizedBox(width: 4), Flexible(child: Text(label, overflow: TextOverflow.ellipsis, style: _small))]),
      const SizedBox(height: 4),
      Text(value, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: warn ? const Color(0xFFE11D48) : const Color(0xFF46675E))),
    ]),
  );

  Widget _fuel(double fuel) {
    final low = fuel < 25;
    final c = low ? const Color(0xFFF43F5E) : forest;
    return Container(
      color: Colors.white,
      padding: const EdgeInsets.all(16),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        const Row(children: [Icon(Icons.local_gas_station_outlined, size: 11, color: Color(0xFF8BA099)), SizedBox(width: 4), Text('FUEL LEVEL', style: _small)]),
        const SizedBox(height: 4),
        Text('${fuel.round()}%', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: low ? const Color(0xFFE11D48) : forest)),
        const SizedBox(height: 6),
        ClipRRect(borderRadius: BorderRadius.circular(4), child: LinearProgressIndicator(value: (fuel / 100).clamp(0, 1), minHeight: 6, color: c, backgroundColor: const Color(0xFFEDF3F1))),
      ]),
    );
  }
}

class _SmallButton extends StatelessWidget {
  const _SmallButton(this.label, this.onTap);
  final String label;
  final VoidCallback? onTap;
  @override
  Widget build(BuildContext context) => OutlinedButton(
    onPressed: onTap,
    style: OutlinedButton.styleFrom(
      foregroundColor: forest,
      minimumSize: const Size(0, 32),
      padding: const EdgeInsets.symmetric(horizontal: 10),
      side: const BorderSide(color: Color(0xFFDCE8E3)),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
      textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 12, fontWeight: FontWeight.w600),
    ),
    child: Text(label),
  );
}
