import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/api.dart';
import '../ui/design.dart';
import '../ui/web_kit.dart';
import 'expenses.dart';
import 'finance.dart' show BiltyDocument;
import 'resources.dart' show InvoiceView;
import 'shipments.dart' show rupeesInWords;

// Mirrors components/fleetpulse/dispatch-board.tsx, load-view.tsx, trip-expenses.tsx
// and components/print/load-documents.tsx.

const _ink = Color(0xFF153D34);
const _muted = Color(0xFF789088);
const _soft = Color(0xFF8BA099);
const _faint = Color(0xFF9AAEA8);
const _border = Color(0xFFDCE8E3);
const _orange = Color(0xFFDF5D2D);

String tonsText(Object? value) => '${NumberFormat('#,##0.##', 'en_PK').format(amount(value))} t';
String? whenText(Object? value) {
  final d = DateTime.tryParse(text(value, ''));
  return d == null ? null : DateFormat('dd MMM, hh:mm a').format(d.toLocal());
}

String _dt(Object? value) {
  final d = DateTime.tryParse(text(value, ''));
  return d == null ? '—' : DateFormat('dd MMM yyyy, hh:mm a').format(d.toLocal());
}

String _amt(Object? value, [int dec = 0]) => NumberFormat(dec == 0 ? '#,##0' : '#,##0.##', 'en_PK').format(amount(value));

typedef _Meta = ({String title, String short, Color dot, Color bg, Color fg, Color ring, IconData icon});
const Map<String, _Meta> _meta = {
  'waiting': (title: 'Shipments waiting for truck', short: 'Waiting', dot: Color(0xFFF59E0B), bg: Color(0xFFFFFBEB), fg: Color(0xFFB45309), ring: Color(0xFFFDE68A), icon: Icons.hourglass_empty_rounded),
  'planned': (title: 'Planned loads', short: 'Planned', dot: Color(0xFF06B6D4), bg: Color(0xFFECFEFF), fg: Color(0xFF0E7490), ring: Color(0xFFA5F3FC), icon: Icons.event_note_outlined),
  'in_transit': (title: 'On trip', short: 'On trip', dot: forest, bg: Color(0xFFE8F5F1), fg: forest, ring: Color(0xFFB9D8CE), icon: Icons.local_shipping_outlined),
  'completed': (title: 'Completed', short: 'Completed', dot: Color(0xFF10B981), bg: Color(0xFFECFDF5), fg: Color(0xFF047857), ring: Color(0xFFA7F3D0), icon: Icons.check_circle_outline_rounded),
  'cancelled': (title: 'Cancelled', short: 'Cancelled', dot: Color(0xFFFB7185), bg: Color(0xFFFFF1F2), fg: Color(0xFFBE123C), ring: Color(0xFFFECDD3), icon: Icons.cancel_outlined),
};

double _weightOf(Iterable<Json> rows) => rows.fold(0.0, (sum, r) => sum + amount(r['cargo_weight_tons']).toDouble());
double _freightOf(Json load) => records(load['shipments']).fold(0.0, (sum, s) => sum + amount(s['freight_amount']).toDouble());
double _loadWeight(Json load) => _weightOf(records(load['shipments']).where((s) => s['status'] != 'cancelled'));
int _fill(double weight, Object? capacity) => math.min(100, (weight / math.max(amount(capacity).toDouble(), .01) * 100).round());

class _Pill extends StatelessWidget {
  const _Pill(this.status, {this.small = false});
  final String status;
  final bool small;
  @override
  Widget build(BuildContext context) {
    final m = _meta[status] ?? _meta['planned']!;
    return Container(
      padding: EdgeInsets.symmetric(horizontal: 8, vertical: small ? 2 : 3),
      decoration: BoxDecoration(color: m.bg, borderRadius: BorderRadius.circular(20), border: Border.all(color: m.ring)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        Container(width: 6, height: 6, decoration: BoxDecoration(color: m.dot, shape: BoxShape.circle)),
        const SizedBox(width: 4),
        Text(m.short, style: TextStyle(fontSize: small ? 10 : 11, fontWeight: FontWeight.w700, color: m.fg)),
      ]),
    );
  }
}

/// origin ── truck ──▶ destination
class RouteLine extends StatelessWidget {
  const RouteLine(this.from, this.to, {super.key, this.boxed = false});
  final String from;
  final String to;
  final bool boxed;
  @override
  Widget build(BuildContext context) {
    const style = TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF31584F));
    final row = Row(children: [
      const Icon(Icons.radio_button_checked_rounded, size: 12, color: forest),
      const SizedBox(width: 6),
      Flexible(child: Text(from, overflow: TextOverflow.ellipsis, style: style)),
      const SizedBox(width: 8),
      Expanded(
        child: Stack(alignment: Alignment.center, children: [
          const _Dashed(),
          Container(color: boxed ? const Color(0xFFF8FBFA) : Colors.white, padding: const EdgeInsets.symmetric(horizontal: 2), child: const Icon(Icons.local_shipping_outlined, size: 11, color: Color(0xFF8AA098))),
        ]),
      ),
      const SizedBox(width: 8),
      const Icon(Icons.place_outlined, size: 12, color: Color(0xFFEF6C3B)),
      const SizedBox(width: 6),
      Flexible(child: Text(to, overflow: TextOverflow.ellipsis, style: style)),
    ]);
    if (!boxed) return row;
    return Container(padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8), decoration: BoxDecoration(color: const Color(0xFFF8FBFA), borderRadius: BorderRadius.circular(12)), child: row);
  }
}

class _Dashed extends StatelessWidget {
  const _Dashed({this.color = const Color(0xFFB8CEC7)});
  final Color color;
  @override
  Widget build(BuildContext context) => LayoutBuilder(builder: (context, box) {
    final n = (box.maxWidth / 6).floor();
    return Row(children: [for (var i = 0; i < n; i++) Container(width: 3, height: 1, margin: const EdgeInsets.only(right: 3), color: color)]);
  });
}

Widget _chip(String label, {IconData? icon, Color bg = const Color(0xFFF4F8F6), Color fg = const Color(0xFF54736B)}) => Container(
  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
  decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(6)),
  child: Row(mainAxisSize: MainAxisSize.min, children: [
    if (icon != null) ...[Icon(icon, size: 12, color: fg), const SizedBox(width: 4)],
    Flexible(child: Text(label, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: fg))),
  ]),
);

ButtonStyle _outline({double h = 36}) => OutlinedButton.styleFrom(
  foregroundColor: const Color(0xFF45665D),
  minimumSize: Size(0, h),
  padding: const EdgeInsets.symmetric(horizontal: 12),
  side: const BorderSide(color: _border),
  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
  textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 12, fontWeight: FontWeight.w700),
);
ButtonStyle _filled({double h = 36, Color color = forest}) => FilledButton.styleFrom(
  backgroundColor: color,
  minimumSize: Size(0, h),
  padding: const EdgeInsets.symmetric(horizontal: 12),
  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
  textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 12, fontWeight: FontWeight.w700),
);

Future<bool> _confirm(BuildContext context, String title, String detail, {bool danger = false, String yes = 'Yes'}) async =>
    await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(title),
        content: Text(detail),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('No')),
          FilledButton(style: danger ? FilledButton.styleFrom(backgroundColor: const Color(0xFFE11D48)) : null, onPressed: () => Navigator.pop(context, true), child: Text(yes)),
        ],
      ),
    ) ??
    false;

/// Start / complete / cancel a load. Returns true when it worked.
Future<bool> loadAction(BuildContext context, FleetApi api, Json target, String action, {bool confirmed = false}) async {
  final number = text(target['load_number']);
  if (action == 'cancel' && !await _confirm(context, 'Cancel $number?', 'Its shipments will wait for a truck again.', danger: true)) return false;
  if (action == 'complete' && !confirmed && !context.mounted) return false;
  if (action == 'complete' && !confirmed && !await _confirm(context, 'Complete $number?', 'All shipments still on the truck will be marked delivered.')) return false;
  try {
    await api.patch('/api/loads/${Uri.encodeComponent(text(target['id'], ''))}', {'action': action});
    if (context.mounted) notify(context, '${action == 'start' ? 'Trip started' : action == 'complete' ? 'Load completed' : 'Load cancelled'} · $number');
    return true;
  } catch (error) {
    if (context.mounted) notify(context, error is FleetApiError ? error.message : 'Action failed');
    return false;
  }
}

// ================================================================ Board

class TripsScreen extends StatefulWidget {
  const TripsScreen(this.api, this.account, {super.key});
  final FleetApi api;
  final FleetAccount account;
  @override
  State<TripsScreen> createState() => _TripsScreenState();
}

class _TripsScreenState extends State<TripsScreen> {
  static const _page = 15;
  Json _board = {};
  bool _loading = true;
  bool _ready = false;
  String? _error;
  String? _busyId;
  String _period = 'all';
  String _view = 'board';
  String _status = 'all';
  String _city = '';
  String _driver = '';
  String _truck = '';
  final _search = TextEditingController();
  final Map<String, int> _limits = {};

  FleetApi get api => widget.api;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _search.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final board = await api.getObject('/api/loads', {'done': _period});
      if (mounted) {
        setState(() {
          _board = board;
          _error = null;
        });
      }
    } catch (error) {
      if (mounted) setState(() => _error = error is FleetApiError ? error.message : 'Could not load trip planning');
    } finally {
      if (mounted) {
        setState(() {
          _loading = false;
          _ready = true;
        });
      }
    }
  }

  List<Json> get _loads => records(_board['loads']);
  List<Json> get _unassigned => records(_board['unassigned']);
  String get _q => _search.text.trim().toLowerCase();

  bool _matchesLoad(Json row) {
    final q = _q;
    final shipments = records(row['shipments']);
    final hay = [row['load_number'], row['registration_number'], row['driver_name'], row['origin_city'], row['destination_city'], for (final s in shipments) ...[s['shipment_number'], s['client_name'], s['destination_city']]];
    return (q.isEmpty || hay.any((v) => text(v, '').toLowerCase().contains(q))) &&
        (_city.isEmpty || [row['origin_city'], row['destination_city'], for (final s in shipments) s['destination_city']].contains(_city)) &&
        (_driver.isEmpty || row['driver_id'] == _driver) &&
        (_truck.isEmpty || row['vehicle_id'] == _truck);
  }

  bool _matchesShipment(Json s) {
    final q = _q;
    return _driver.isEmpty &&
        _truck.isEmpty &&
        (q.isEmpty || [s['shipment_number'], s['client_name'], s['origin_city'], s['destination_city'], s['cargo_description']].any((v) => text(v, '').toLowerCase().contains(q))) &&
        (_city.isEmpty || s['origin_city'] == _city || s['destination_city'] == _city);
  }

  Map<String, List<Json>> get _groups => {
    'waiting': _unassigned.where(_matchesShipment).toList(),
    for (final key in ['planned', 'in_transit', 'completed', 'cancelled']) key: _loads.where((r) => r['status'] == key && _matchesLoad(r)).toList(),
  };

  int get _activeFilters => [_q, _city, _driver, _truck].where((v) => v.isNotEmpty).length + (_status != 'all' ? 1 : 0) + (_period != 'all' ? 1 : 0);

  void _clearFilters() {
    _search.clear();
    setState(() {
      _city = _driver = _truck = '';
      _status = 'all';
      _limits.clear();
    });
    if (_period != 'all') {
      _period = 'all';
      _load();
    }
  }

  int _shown(String key) => _limits[key] ?? _page;
  void _more(String key) => setState(() => _limits[key] = _shown(key) + _page);

  Future<void> _act(Json row, String action) async {
    setState(() => _busyId = text(row['id']));
    final done = await loadAction(context, api, row, action);
    if (!mounted) return;
    setState(() => _busyId = null);
    if (!done) return;
    await _load();
    if (action == 'start' && mounted) _open(text(row['id']), banner: 'started');
  }

  Future<void> _open(String id, {String? banner, bool completing = false}) async {
    final row = _loads.where((r) => r['id'] == id).firstOrNull;
    await pushPage<void>(
      context,
      row == null ? 'Load' : 'Load ${text(row['load_number'])}',
      LoadView(api, id, banner: banner, completing: completing, board: _board),
    );
    if (mounted) _load();
  }

  Future<void> _form({Json? editing, String? preselect}) async {
    final id = await pushPage<String>(
      context,
      editing == null ? 'Create load' : 'Edit ${text(editing['load_number'])}',
      LoadForm(api, board: _board, editing: editing, preselect: preselect),
    );
    if (!mounted) return;
    await _load();
    if (id != null && mounted) _open(id, banner: editing == null ? 'created' : null);
  }

  Future<void> _addToLoad(Json shipment, Json load) async {
    try {
      await api.patch('/api/loads/${Uri.encodeComponent(text(load['id'], ''))}', {
        'action': 'update',
        'add_shipment_ids': [shipment['id']],
      });
      if (mounted) notify(context, '${text(shipment['shipment_number'])} added to trip');
      _load();
    } catch (error) {
      if (mounted) notify(context, error is FleetApiError ? error.message : 'Could not add to trip');
    }
  }

  /// Buttons for a load, same on the board and in the list.
  List<Widget> _loadActions(Json row, {bool small = false}) {
    final h = small ? 32.0 : 36.0;
    final busy = _busyId == row['id'];
    if (row['status'] == 'planned') {
      return [
        OutlinedButton.icon(style: _outline(h: h), onPressed: () => _form(editing: row), icon: const Icon(Icons.edit_outlined, size: 13), label: const Text('Edit')),
        TextButton(
          style: TextButton.styleFrom(foregroundColor: _muted, minimumSize: Size(0, h), textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 12, fontWeight: FontWeight.w700)),
          onPressed: busy ? null : () => _act(row, 'cancel'),
          child: const Text('Cancel'),
        ),
        if (!small) const Spacer(),
        FilledButton(
          style: _filled(h: h),
          onPressed: busy ? null : () => _act(row, 'start'),
          child: const Row(mainAxisSize: MainAxisSize.min, children: [Text('Start trip'), Icon(Icons.chevron_right_rounded, size: 16)]),
        ),
      ];
    }
    if (row['status'] == 'in_transit') {
      return [
        if (!small) const Spacer(),
        FilledButton.icon(
          style: _filled(h: h, color: const Color(0xFF059669)),
          onPressed: busy ? null : () => _open(text(row['id']), completing: true),
          icon: const Icon(Icons.check_rounded, size: 14),
          label: const Text('Complete load'),
        ),
      ];
    }
    return [];
  }

  @override
  Widget build(BuildContext context) {
    if (!_ready) return const Center(child: CircularProgressIndicator());
    final groups = _groups;
    final drivers = <String, String>{for (final l in _loads) text(l['driver_id'], ''): text(l['driver_name'])}..remove('');
    final trucks = <String, String>{for (final l in _loads) text(l['vehicle_id'], ''): text(l['registration_number'])}..remove('');
    final cities = <String>{
      for (final l in _loads) ...[text(l['origin_city'], ''), text(l['destination_city'], ''), for (final s in records(l['shipments'])) text(s['destination_city'], '')],
      for (final s in _unassigned) ...[text(s['origin_city'], ''), text(s['destination_city'], '')],
    }..remove('');
    final kpis = [
      ('waiting', groups['waiting']!.length, '${tonsText(_weightOf(groups['waiting']!))} · ${money(groups['waiting']!.fold<num>(0, (s, x) => s + amount(x['freight_amount'])))}'),
      ('planned', groups['planned']!.length, '${tonsText(groups['planned']!.fold<double>(0, (s, l) => s + _loadWeight(l)))} ready to leave'),
      ('in_transit', groups['in_transit']!.length, '${tonsText(groups['in_transit']!.fold<double>(0, (s, l) => s + _loadWeight(l)))} on the road'),
      ('completed', groups['completed']!.length, '${money(groups['completed']!.fold<double>(0, (s, l) => s + _freightOf(l)))} charges'),
    ];
    int countOf(String key) => key == 'all' ? ['waiting', 'planned', 'in_transit', 'completed'].fold(0, (s, k) => s + groups[k]!.length) : groups[key]!.length;

    return WebPage(
      onRefresh: _load,
      children: [
        LayoutBuilder(builder: (context, box) {
          final wide = box.maxWidth >= 768;
          final title = const Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('Trip planning', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w700, letterSpacing: -.8, color: webInk)),
            SizedBox(height: 4),
            Text('Put shipments on a truck, pick a driver, start the trip.', style: TextStyle(fontSize: 14, color: _muted)),
          ]);
          final actions = Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
            Container(
              padding: const EdgeInsets.all(4),
              decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12), border: Border.all(color: _border)),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                for (final (key, icon, label) in const [('board', Icons.grid_view_rounded, 'Board'), ('list', Icons.view_list_rounded, 'List')])
                  Material(
                    color: _view == key ? forest : Colors.transparent,
                    borderRadius: BorderRadius.circular(8),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(8),
                      onTap: () => setState(() => _view = key),
                      child: Container(
                        height: 36,
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                        child: Row(children: [
                          Icon(icon, size: 14, color: _view == key ? Colors.white : const Color(0xFF54736B)),
                          const SizedBox(width: 6),
                          Text(label, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: _view == key ? Colors.white : const Color(0xFF54736B))),
                        ]),
                      ),
                    ),
                  ),
              ]),
            ),
            SizedBox(
              width: 44,
              height: 44,
              child: OutlinedButton(
                style: OutlinedButton.styleFrom(padding: EdgeInsets.zero, side: const BorderSide(color: _border), backgroundColor: Colors.white, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
                onPressed: _loading ? null : _load,
                child: _loading ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2)) : const Tooltip(message: 'Refresh', child: Icon(Icons.refresh_rounded, size: 16, color: Color(0xFF54736B))),
              ),
            ),
            FilledButton.icon(
              style: _filled(h: 44).copyWith(textStyle: const WidgetStatePropertyAll(TextStyle(fontFamily: fontFamily, fontSize: 14, fontWeight: FontWeight.w600)), padding: const WidgetStatePropertyAll(EdgeInsets.symmetric(horizontal: 16))),
              onPressed: () => _form(),
              icon: const Icon(Icons.add_rounded, size: 17),
              label: const Text('Create load'),
            ),
          ]);
          return wide
              ? Row(children: [Expanded(child: title), actions])
              : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [title, const SizedBox(height: 16), actions]);
        }),
        if (_error != null) Container(padding: const EdgeInsets.all(14), decoration: BoxDecoration(color: const Color(0xFFFFF1F2), borderRadius: BorderRadius.circular(16)), child: Text(_error!, style: const TextStyle(color: Color(0xFFBE123C), fontWeight: FontWeight.w700))),
        // KPI cards double as quick filters
        ResponsiveGrid(
          minWidth: 165,
          maxColumns: 4,
          spacing: 12,
          children: [
            for (final (key, value, sub) in kpis)
              _Kpi(meta: _meta[key]!, value: value, sub: sub, selected: _status == key, onTap: () => setState(() {
                _status = _status == key ? 'all' : key;
                _limits.clear();
              })),
          ],
        ),
        _filters(groups, cities.toList()..sort(), drivers, trucks, countOf),
        if (_view == 'board') _boardView(groups) else _listView(groups),
      ],
    );
  }

  Widget _filters(Map<String, List<Json>> groups, List<String> cities, Map<String, String> drivers, Map<String, String> trucks, int Function(String) countOf) {
    Widget select(String value, String all, Map<String, String> options, ValueChanged<String> onChanged, {double width = 160}) => Container(
      height: 40,
      constraints: BoxConstraints(minWidth: width),
      padding: const EdgeInsets.symmetric(horizontal: 12),
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12), border: Border.all(color: _border)),
      child: DropdownButtonHideUnderline(
        child: DropdownButton<String>(
          value: value,
          isDense: true,
          style: Theme.of(context).textTheme.bodyMedium!.copyWith(fontSize: 13, color: _ink),
          icon: const Icon(Icons.keyboard_arrow_down_rounded, size: 18, color: _soft),
          items: [
            DropdownMenuItem(value: '', child: Text(all)),
            for (final e in options.entries) DropdownMenuItem(value: e.key, child: Text(e.value)),
          ],
          onChanged: (v) {
            onChanged(v ?? '');
            setState(_limits.clear);
          },
        ),
      ),
    );
    const periods = {'all': 'All time', '1': 'Today', '3': 'Last 3 days', '7': 'Last 7 days', '14': 'Last 14 days', '30': 'Last 30 days'};
    return WebCard(
      padding: const EdgeInsets.all(12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
          ConstrainedBox(
            constraints: const BoxConstraints(minWidth: 220, maxWidth: 420),
            child: SizedBox(
              height: 40,
              child: TextField(
                controller: _search,
                onChanged: (_) => setState(_limits.clear),
                style: const TextStyle(fontSize: 14),
                decoration: InputDecoration(
                  hintText: 'Search load, truck, driver, city, client…',
                  hintStyle: const TextStyle(fontSize: 14, color: Color(0xFFA9BBB5)),
                  prefixIcon: const Icon(Icons.search_rounded, size: 16, color: _soft),
                  suffixIcon: _search.text.isEmpty ? null : IconButton(tooltip: 'Clear', onPressed: () => setState(_search.clear), icon: const Icon(Icons.close_rounded, size: 14)),
                  filled: true,
                  fillColor: const Color(0xFFF7FAF9),
                  contentPadding: EdgeInsets.zero,
                  enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: _border)),
                  focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFF66A595))),
                ),
              ),
            ),
          ),
          select(_city, 'All cities', {for (final c in cities) c: c}, (v) => _city = v, width: 150),
          select(_driver, 'All drivers', Map.fromEntries(drivers.entries.toList()..sort((a, b) => a.value.compareTo(b.value))), (v) => _driver = v, width: 150),
          select(_truck, 'All trucks', Map.fromEntries(trucks.entries.toList()..sort((a, b) => a.value.compareTo(b.value))), (v) => _truck = v, width: 140),
          Container(
            height: 40,
            padding: const EdgeInsets.symmetric(horizontal: 12),
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12), border: Border.all(color: _border)),
            child: DropdownButtonHideUnderline(
              child: DropdownButton<String>(
                value: _period,
                isDense: true,
                style: Theme.of(context).textTheme.bodyMedium!.copyWith(fontSize: 13, color: _ink),
                icon: const Icon(Icons.keyboard_arrow_down_rounded, size: 18, color: _soft),
                items: [for (final e in periods.entries) DropdownMenuItem(value: e.key, child: Text('Finished: ${e.value}'))],
                onChanged: (v) {
                  if (v == null || v == _period) return;
                  setState(() {
                    _period = v;
                    _limits.clear();
                  });
                  _load();
                },
              ),
            ),
          ),
          if (_activeFilters > 0)
            TextButton.icon(
              style: TextButton.styleFrom(foregroundColor: const Color(0xFFE11D48), minimumSize: const Size(0, 40), textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 12, fontWeight: FontWeight.w700)),
              onPressed: _clearFilters,
              icon: const Icon(Icons.close_rounded, size: 14),
              label: Text('Clear ($_activeFilters)'),
            ),
        ]),
        const SizedBox(height: 12),
        const Divider(height: 1, color: webDivider),
        const SizedBox(height: 12),
        LayoutBuilder(builder: (context, box) {
          final chips = [
            const Row(mainAxisSize: MainAxisSize.min, children: [
              Icon(Icons.filter_alt_outlined, size: 12, color: _soft),
              SizedBox(width: 6),
              Text('STATUS', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, letterSpacing: .9, color: _soft)),
            ]),
            for (final key in const ['all', 'waiting', 'planned', 'in_transit', 'completed', 'cancelled'])
              _StatusTab(
                label: key == 'all' ? 'All' : _meta[key]!.short,
                dot: key == 'all' ? null : _meta[key]!.dot,
                count: countOf(key),
                selected: _status == key,
                onTap: () => setState(() {
                  _status = key;
                  _limits.clear();
                }),
              ),
          ];
          final free = Row(mainAxisSize: MainAxisSize.min, children: [
            const Icon(Icons.person_outline_rounded, size: 13, color: Color(0xFF059669)),
            const SizedBox(width: 6),
            Text('${records(_board['drivers']).length} drivers free', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: _muted)),
            const SizedBox(width: 12),
            const Icon(Icons.local_shipping_outlined, size: 13, color: Color(0xFF0284C7)),
            const SizedBox(width: 6),
            Text('${records(_board['vehicles']).length} trucks free', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: _muted)),
          ]);
          return box.maxWidth >= 900
              ? Row(children: [Expanded(child: Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: chips)), free])
              : Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: chips);
        }),
      ]),
    );
  }

  List<Widget> _items(String key, Map<String, List<Json>> groups) {
    final rows = groups[key]!.take(_shown(key));
    if (key == 'waiting') {
      return [
        for (final s in rows)
          _ShipmentCard(s, planned: groups['planned']!, onNew: () => _form(preselect: text(s['id'])), onAdd: (load) => _addToLoad(s, load)),
      ];
    }
    return [
      for (final row in rows)
        _LoadCard(
          row,
          key: ValueKey(row['id']),
          busy: _busyId == row['id'],
          compact: key == 'completed' || key == 'cancelled',
          onOpen: () => _open(text(row['id'])),
          actions: _loadActions(row),
        ),
    ];
  }

  Widget? _moreButton(String key, Map<String, List<Json>> groups) {
    final total = groups[key]!.length;
    if (total <= _shown(key)) return null;
    final left = total - _shown(key);
    return OutlinedButton(
      style: OutlinedButton.styleFrom(
        foregroundColor: forest,
        backgroundColor: Colors.white.withValues(alpha: .7),
        minimumSize: const Size.fromHeight(40),
        side: const BorderSide(color: Color(0xFFB8CEC7)),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
        textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 12, fontWeight: FontWeight.w700),
      ),
      onPressed: () => _more(key),
      child: Text('Show ${math.min(_page, left)} more of $left'),
    );
  }

  Widget? _empty(String key, Map<String, List<Json>> groups) {
    if (_loading || groups[key]!.isNotEmpty) return null;
    final m = _meta[key]!;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 40),
      decoration: BoxDecoration(color: Colors.white.withValues(alpha: .5), borderRadius: BorderRadius.circular(16), border: Border.all(color: const Color(0xFFCFDCD7))),
      child: Column(children: [
        IconTile(m.icon, size: 40, bg: m.bg, fg: m.fg, radius: 12),
        const SizedBox(height: 8),
        Text(_activeFilters > 0 ? 'No matches' : 'Nothing here', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF6B8A81))),
        if (key == 'waiting' && _activeFilters == 0) const Padding(padding: EdgeInsets.only(top: 2), child: Text('New bookings show up here.', style: TextStyle(fontSize: 11, color: _faint))),
      ]),
    );
  }

  Widget _boardView(Map<String, List<Json>> groups) {
    if (_status != 'all') {
      return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        ResponsiveGrid(minWidth: 320, maxColumns: 4, spacing: 16, children: _items(_status, groups)),
        if (_moreButton(_status, groups) case final b?) ...[const SizedBox(height: 12), b],
        ?_empty(_status, groups),
      ]);
    }
    final height = math.max(460.0, MediaQuery.sizeOf(context).height - 360);
    Widget column(String key) {
      final m = _meta[key]!;
      return Container(
        height: height,
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(color: const Color(0xFFF3F7F5), borderRadius: BorderRadius.circular(16), border: Border.all(color: const Color(0xFFE3ECE8))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12), boxShadow: const [BoxShadow(color: Color(0x0D102D27), blurRadius: 3, offset: Offset(0, 1))]),
            child: Row(children: [
              IconTile(m.icon, size: 28, bg: m.bg, fg: m.fg, radius: 8),
              const SizedBox(width: 8),
              Expanded(child: Text(m.title, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: Color(0xFF2A4A42)))),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                decoration: BoxDecoration(color: const Color(0xFFEEF3F1), borderRadius: BorderRadius.circular(20)),
                child: Text('${groups[key]!.length}', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF557269))),
              ),
            ]),
          ),
          const SizedBox(height: 12),
          Expanded(
            child: NotificationListener<ScrollNotification>(
              onNotification: (n) {
                if (n.metrics.extentAfter < 160 && groups[key]!.length > _shown(key)) _more(key);
                return false;
              },
              child: ListView(
                padding: EdgeInsets.zero,
                children: [
                  for (final (i, w) in [..._items(key, groups), ?_moreButton(key, groups), ?_empty(key, groups)].indexed) ...[if (i > 0) const SizedBox(height: 12), w],
                ],
              ),
            ),
          ),
        ]),
      );
    }

    const keys = ['waiting', 'planned', 'in_transit', 'completed'];
    return LayoutBuilder(builder: (context, box) {
      if (box.maxWidth >= 1280) {
        return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          for (final (i, key) in keys.indexed) ...[if (i > 0) const SizedBox(width: 16), Expanded(child: column(key))],
        ]);
      }
      final w = math.min(340.0, math.max(280.0, box.maxWidth * .86));
      return SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          for (final (i, key) in keys.indexed) ...[if (i > 0) const SizedBox(width: 16), SizedBox(width: w, child: column(key))],
        ]),
      );
    });
  }

  Widget _listView(Map<String, List<Json>> groups) {
    final keys = _status == 'all' ? const ['waiting', 'planned', 'in_transit', 'completed'] : [_status];
    final rows = [for (final key in keys) for (final r in groups[key]!) (key, r)];
    final listKey = 'list-$_status';
    final visible = rows.take(_shown(listKey) * 2).toList();
    final hasMore = rows.length > visible.length;
    const head = TextStyle(fontSize: 11, fontWeight: FontWeight.w600, letterSpacing: .7, color: webLabel);
    const widths = [190.0, 120.0, 260.0, 160.0, 130.0, 130.0, 130.0, 260.0];
    const titles = ['LOAD / SHIPMENT', 'STATUS', 'ROUTE', 'TRUCK · DRIVER', 'WEIGHT', 'CHARGES', 'TIME', ''];
    Widget cell(int i, Widget child) => SizedBox(width: widths[i], child: Padding(padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12), child: child));
    const bold = TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: _ink);
    const sub = TextStyle(fontSize: 12, color: _muted);

    Widget row((String, Json) entry) {
      final (key, r) = entry;
      if (key == 'waiting') {
        return Container(
          decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: Color(0xFFF1F5F3)))),
          child: Row(children: [
            cell(0, Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(text(r['shipment_number']), style: bold.copyWith(fontSize: 14)), Text(text(r['client_name']), overflow: TextOverflow.ellipsis, style: sub)])),
            cell(1, const Align(alignment: Alignment.centerLeft, child: _Pill('waiting'))),
            cell(2, RouteLine(text(r['origin_city']), text(r['destination_city']))),
            cell(3, const Text('Not assigned', style: TextStyle(fontSize: 12, color: _faint))),
            cell(4, Text(tonsText(r['cargo_weight_tons']), style: bold.copyWith(color: webBody))),
            cell(5, Text(money(r['freight_amount']), style: bold)),
            cell(6, const Text('—', style: TextStyle(fontSize: 12, color: _faint))),
            cell(7, Align(
              alignment: Alignment.centerRight,
              child: FilledButton.icon(
                style: _filled(h: 32, color: const Color(0xFFE8F5F1)).copyWith(foregroundColor: const WidgetStatePropertyAll(forest)),
                onPressed: () => _form(preselect: text(r['id'])),
                icon: const Icon(Icons.add_rounded, size: 13),
                label: const Text('New load'),
              ),
            )),
          ]),
        );
      }
      final w = _loadWeight(r);
      final fill = _fill(w, r['capacity_tons']);
      final shipments = records(r['shipments']).length;
      return InkWell(
        onTap: () => _open(text(r['id'])),
        hoverColor: const Color(0xFFF4FAF8),
        child: Container(
          decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: Color(0xFFF1F5F3)))),
          child: Row(children: [
            cell(0, Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(text(r['load_number']), style: bold.copyWith(fontSize: 14)), Text(shipments == 1 ? '1 shipment' : '$shipments shipments', style: sub)])),
            cell(1, Align(alignment: Alignment.centerLeft, child: _Pill(key))),
            cell(2, RouteLine(text(r['origin_city']), text(r['destination_city']))),
            cell(3, Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(text(r['registration_number']), style: bold), Text(text(r['driver_name']), overflow: TextOverflow.ellipsis, style: sub)])),
            cell(4, Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('${tonsText(w)} / ${tonsText(r['capacity_tons'])}', style: bold.copyWith(color: webBody)),
              const SizedBox(height: 4),
              SizedBox(width: 96, child: ClipRRect(borderRadius: BorderRadius.circular(4), child: LinearProgressIndicator(value: fill / 100, minHeight: 6, color: fill > 90 ? const Color(0xFFEF6C3B) : forest, backgroundColor: const Color(0xFFEDF3F1)))),
            ])),
            cell(5, Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(money(_freightOf(r)), style: bold),
              if (amount(r['expense_total']) > 0) Text('−${money(r['expense_total'])}', style: const TextStyle(fontSize: 11, color: _orange)),
            ])),
            cell(6, Text(whenText(r['completed_at'] ?? r['departed_at'] ?? r['planned_departure_at']) ?? '—', style: sub)),
            cell(7, Row(mainAxisAlignment: MainAxisAlignment.end, children: [
              ...[for (final (i, b) in _loadActions(r, small: true).indexed) ...[if (i > 0) const SizedBox(width: 6), b]],
              const SizedBox(width: 6),
              const Icon(Icons.chevron_right_rounded, size: 16, color: Color(0xFF9FB2AC)),
            ])),
          ]),
        ),
      );
    }

    final tableWidth = widths.reduce((a, b) => a + b);
    return WebCard(
      child: Column(children: [
        SizedBox(
          height: math.max(360.0, MediaQuery.sizeOf(context).height - 320),
          child: LayoutBuilder(builder: (context, box) {
            final width = math.max(tableWidth, box.maxWidth);
            return SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: SizedBox(
                width: width,
                child: Column(children: [
                  Container(
                    color: const Color(0xFFF8FBFA),
                    child: Row(children: [for (final (i, t) in titles.indexed) cell(i, Text(t, style: head))]),
                  ),
                  const Divider(height: 1, color: webDivider),
                  Expanded(
                    child: NotificationListener<ScrollNotification>(
                      onNotification: (n) {
                        if (hasMore && n.metrics.axis == Axis.vertical && n.metrics.extentAfter < 160) _more(listKey);
                        return false;
                      },
                      child: rows.isEmpty
                          ? Center(
                              child: Column(mainAxisSize: MainAxisSize.min, children: [
                                const Icon(Icons.route_outlined, size: 26, color: Color(0xFFB3C6C0)),
                                const SizedBox(height: 8),
                                Text(_activeFilters > 0 ? 'No matches' : 'Nothing here', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: Color(0xFF6B8A81))),
                              ]),
                            )
                          : ListView(children: [for (final e in visible) row(e)]),
                    ),
                  ),
                ]),
              ),
            );
          }),
        ),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          decoration: const BoxDecoration(border: Border(top: BorderSide(color: webDivider))),
          child: Row(children: [
            Expanded(child: Text('Showing ${visible.length} of ${rows.length}', style: const TextStyle(fontSize: 12, color: _muted))),
            Text(hasMore ? 'Scroll down for more' : rows.isNotEmpty ? 'All entries loaded' : '', style: const TextStyle(fontSize: 12, color: _muted)),
          ]),
        ),
      ]),
    );
  }
}

class _Kpi extends StatelessWidget {
  const _Kpi({required this.meta, required this.value, required this.sub, required this.selected, required this.onTap});
  final _Meta meta;
  final int value;
  final String sub;
  final bool selected;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Material(
    color: Colors.white,
    borderRadius: BorderRadius.circular(16),
    child: InkWell(
      borderRadius: BorderRadius.circular(16),
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: selected ? forest : _border, width: selected ? 1.5 : 1),
          boxShadow: selected ? const [BoxShadow(color: Color(0x260F5448), spreadRadius: 2)] : null,
        ),
        child: Stack(children: [
          Row(children: [
            IconTile(meta.icon, size: 44, bg: meta.bg, fg: meta.fg),
            const SizedBox(width: 16),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(meta.short.toUpperCase(), style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, letterSpacing: .9, color: webLabel)),
                Text('$value', style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700, height: 1.25, color: webInk)),
                Text(sub, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, color: Color(0xFF91A49F))),
              ]),
            ),
          ]),
          if (selected)
            Positioned(
              right: 0,
              top: 0,
              child: Container(width: 20, height: 20, decoration: const BoxDecoration(color: forest, shape: BoxShape.circle), child: const Icon(Icons.check_rounded, size: 12, color: Colors.white)),
            ),
        ]),
      ),
    ),
  );
}

class _StatusTab extends StatelessWidget {
  const _StatusTab({required this.label, required this.dot, required this.count, required this.selected, required this.onTap});
  final String label;
  final Color? dot;
  final int count;
  final bool selected;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Material(
    color: selected ? forest : Colors.white,
    shape: StadiumBorder(side: BorderSide(color: selected ? forest : _border)),
    child: InkWell(
      customBorder: const StadiumBorder(),
      onTap: onTap,
      child: Container(
        height: 32,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          if (dot != null) ...[Container(width: 6, height: 6, decoration: BoxDecoration(color: dot, shape: BoxShape.circle)), const SizedBox(width: 6)],
          Text(label, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: selected ? Colors.white : const Color(0xFF54736B))),
          const SizedBox(width: 6),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 6),
            decoration: BoxDecoration(color: selected ? Colors.white.withValues(alpha: .2) : const Color(0xFFEEF3F1), borderRadius: BorderRadius.circular(20)),
            child: Text('$count', style: TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: selected ? Colors.white : const Color(0xFF698078))),
          ),
        ]),
      ),
    ),
  );
}

/// Card with a coloured left edge, like the web's before:bg-* strip.
class _EdgeCard extends StatelessWidget {
  const _EdgeCard({required this.edge, required this.child, this.padding = const EdgeInsets.fromLTRB(20, 16, 16, 16), this.dim = false});
  final Color edge;
  final Widget child;
  final EdgeInsets padding;
  final bool dim;
  @override
  Widget build(BuildContext context) => Opacity(
    opacity: dim ? .6 : 1,
    child: Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: _border), boxShadow: const [BoxShadow(color: Color(0x0A102D27), blurRadius: 3, offset: Offset(0, 1))]),
      child: Stack(children: [
        Padding(padding: padding, child: child),
        Positioned(left: 0, top: 0, bottom: 0, child: Container(width: 4, color: edge)),
      ]),
    ),
  );
}

class _ShipmentCard extends StatelessWidget {
  const _ShipmentCard(this.s, {required this.planned, required this.onNew, required this.onAdd});
  final Json s;
  final List<Json> planned;
  final VoidCallback onNew;
  final ValueChanged<Json> onAdd;
  @override
  Widget build(BuildContext context) => _EdgeCard(
    edge: const Color(0xFFFBBF24),
    padding: const EdgeInsets.all(16),
    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(text(s['shipment_number']), overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: _ink)),
            const SizedBox(height: 2),
            Text(text(s['client_name']), overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: _muted)),
          ]),
        ),
        const SizedBox(width: 12),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
          decoration: BoxDecoration(color: const Color(0xFFF4F8F6), borderRadius: BorderRadius.circular(8)),
          child: Text(money(s['freight_amount']), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: _ink)),
        ),
      ]),
      const SizedBox(height: 12),
      RouteLine(text(s['origin_city']), text(s['destination_city']), boxed: true),
      const SizedBox(height: 10),
      Wrap(spacing: 6, runSpacing: 6, children: [
        _chip(text(s['cargo_description'], '—'), icon: Icons.inventory_2_outlined),
        _chip(tonsText(s['cargo_weight_tons'])),
      ]),
      const SizedBox(height: 12),
      const Divider(height: 1, color: webDivider),
      const SizedBox(height: 12),
      Row(children: [
        FilledButton.icon(
          style: _filled(h: 32, color: const Color(0xFFE8F5F1)).copyWith(foregroundColor: const WidgetStatePropertyAll(forest)),
          onPressed: onNew,
          icon: const Icon(Icons.add_rounded, size: 14),
          label: const Text('New load'),
        ),
        const SizedBox(width: 8),
        const Spacer(),
        if (planned.isNotEmpty)
          Flexible(flex: 4, child: PopupMenuButton<Json>(
            tooltip: 'Add to planned trip',
            onSelected: onAdd,
            itemBuilder: (context) => [
              for (final load in planned)
                () {
                  final used = _loadWeight(load);
                  final fits = used + amount(s['cargo_weight_tons']) <= amount(load['capacity_tons']);
                  return PopupMenuItem<Json>(
                    value: load,
                    enabled: fits,
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                      Text('${text(load['load_number'])} · ${text(load['registration_number'])}', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600)),
                      Text(
                        fits ? '${tonsText(used)} / ${tonsText(load['capacity_tons'])} used' : 'No space: ${tonsText(used)} / ${tonsText(load['capacity_tons'])} used',
                        style: const TextStyle(fontSize: 11, color: _muted),
                      ),
                    ]),
                  );
                }(),
            ],
            child: Container(
              height: 32,
              padding: const EdgeInsets.symmetric(horizontal: 10),
              decoration: BoxDecoration(color: const Color(0xFFF7FAF9), borderRadius: BorderRadius.circular(12), border: Border.all(color: _border)),
              child: const Row(mainAxisSize: MainAxisSize.min, children: [
                Flexible(child: Text('Add to trip…', overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: forest))),
                SizedBox(width: 4),
                Icon(Icons.keyboard_arrow_down_rounded, size: 16, color: forest),
              ]),
            ),
          )),
      ]),
    ]),
  );
}

class _LoadCard extends StatefulWidget {
  const _LoadCard(this.load, {super.key, required this.busy, required this.compact, required this.onOpen, required this.actions});
  final Json load;
  final bool busy;
  final bool compact;
  final VoidCallback onOpen;
  final List<Widget> actions;
  @override
  State<_LoadCard> createState() => _LoadCardState();
}

class _LoadCardState extends State<_LoadCard> {
  late bool open = !widget.compact;
  late bool showShipments = records(widget.load['shipments']).length <= 2;

  @override
  Widget build(BuildContext context) {
    final l = widget.load;
    final status = text(l['status'], 'planned');
    final m = _meta[status] ?? _meta['planned']!;
    final shipments = records(l['shipments']);
    final weight = _loadWeight(l);
    final fill = _fill(weight, l['capacity_tons']);
    final freight = _freightOf(l);
    final expenses = amount(l['expense_total']).toDouble();
    final profit = freight - expenses;
    final timeLabel = switch (status) {
      'planned' => whenText(l['planned_departure_at']) == null ? null : 'Leaves ${whenText(l['planned_departure_at'])}',
      'in_transit' => 'Left ${whenText(l['departed_at']) ?? '—'}',
      'completed' => 'Done ${whenText(l['completed_at']) ?? '—'}',
      _ => null,
    };

    if (!open) {
      return Material(
        color: Colors.white,
        borderRadius: BorderRadius.circular(12),
        child: InkWell(
          borderRadius: BorderRadius.circular(12),
          onTap: widget.onOpen,
          child: Container(
            clipBehavior: Clip.antiAlias,
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: _border)),
            child: Stack(children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 10, 12, 10),
                child: Row(children: [
                  IconTile(m.icon, size: 32, bg: m.bg, fg: m.fg, radius: 8),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text.rich(
                        TextSpan(children: [
                          TextSpan(text: text(l['load_number']), style: const TextStyle(fontWeight: FontWeight.w700, color: _ink)),
                          TextSpan(text: ' · ${text(l['registration_number'])}', style: const TextStyle(fontWeight: FontWeight.w600, color: _muted)),
                        ]),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 12),
                      ),
                      const SizedBox(height: 2),
                      Text('${text(l['origin_city'])} → ${text(l['destination_city'])} · ${money(freight)}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, color: Color(0xFF54736B))),
                    ]),
                  ),
                  Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                    Text(whenText(l['completed_at'] ?? l['departed_at']) ?? '', style: const TextStyle(fontSize: 10, color: _soft)),
                    const Icon(Icons.chevron_right_rounded, size: 14, color: _soft),
                  ]),
                ]),
              ),
              Positioned(left: 0, top: 0, bottom: 0, child: Container(width: 4, color: m.dot)),
            ]),
          ),
        ),
      );
    }

    Widget money3(String label, String value, Color color, Color bg, {String? tooltip}) => Expanded(
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 6),
        decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(8)),
        child: Column(children: [
          Text(label.toUpperCase(), style: const TextStyle(fontSize: 9, fontWeight: FontWeight.w600, letterSpacing: .5, color: _soft)),
          Tooltip(message: tooltip ?? '', child: Text(value, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: color))),
        ]),
      ),
    );

    return _EdgeCard(
      edge: m.dot,
      dim: widget.busy,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              InkWell(
                onTap: widget.onOpen,
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  const Icon(Icons.layers_outlined, size: 14, color: Color(0xFF9FB2AC)),
                  const SizedBox(width: 6),
                  Flexible(child: Text(text(l['load_number']), overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: _ink))),
                ]),
              ),
              const SizedBox(height: 6),
              _Pill(status, small: true),
            ]),
          ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
            decoration: BoxDecoration(color: const Color(0xFFEDF7F4), borderRadius: BorderRadius.circular(6)),
            child: Text(shipments.length == 1 ? '1 shipment' : '${shipments.length} shipments', style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: forest)),
          ),
          _tiny(Icons.chevron_right_rounded, 'Open load', widget.onOpen),
          if (widget.compact) _tiny(Icons.keyboard_arrow_up_rounded, 'Collapse', () => setState(() => open = false)),
        ]),
        const SizedBox(height: 12),
        RouteLine(text(l['origin_city']), text(l['destination_city']), boxed: true),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(
            child: _MiniBox(
              leading: const Icon(Icons.local_shipping_outlined, size: 14, color: forest),
              title: text(l['registration_number']),
              sub: '${text(l['vehicle_make'], '')} ${text(l['vehicle_model'], '')}',
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: _MiniBox(
              leading: Container(
                width: 24,
                height: 24,
                alignment: Alignment.center,
                decoration: const BoxDecoration(color: Color(0xFFE8F5F1), shape: BoxShape.circle),
                child: Text(initials(l['driver_name']), style: const TextStyle(fontSize: 9, fontWeight: FontWeight.w900, color: forest)),
              ),
              title: text(l['driver_name']),
              sub: text(l['driver_phone'], ''),
              onSubTap: text(l['driver_phone'], '').isEmpty ? null : () => launchUrl(Uri(scheme: 'tel', path: text(l['driver_phone']).replaceAll(' ', ''))),
            ),
          ),
        ]),
        const SizedBox(height: 12),
        Row(children: [
          Expanded(child: Text('${tonsText(weight)} / ${tonsText(l['capacity_tons'])}', style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: _muted))),
          Text('$fill% full', style: TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: fill > 90 ? _orange : _muted)),
        ]),
        const SizedBox(height: 4),
        _GradientBar(percent: fill / 100, hot: fill > 90),
        if (shipments.isNotEmpty) ...[
          const SizedBox(height: 12),
          InkWell(
            onTap: () => setState(() => showShipments = !showShipments),
            child: Row(children: [
              const Expanded(child: Text('Shipments', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF54736B)))),
              AnimatedRotation(turns: showShipments ? .5 : 0, duration: const Duration(milliseconds: 150), child: const Icon(Icons.keyboard_arrow_down_rounded, size: 14, color: Color(0xFF54736B))),
            ]),
          ),
          if (showShipments)
            for (final s in shipments)
              Container(
                margin: const EdgeInsets.only(top: 4),
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
                decoration: BoxDecoration(color: const Color(0xFFF8FBFA), borderRadius: BorderRadius.circular(8)),
                child: Row(children: [
                  Expanded(
                    child: Text.rich(
                      TextSpan(children: [
                        TextSpan(text: text(s['shipment_number']), style: const TextStyle(fontWeight: FontWeight.w700, color: _ink)),
                        TextSpan(text: ' · ${text(s['client_name'])} → ${text(s['destination_city'])}'),
                      ]),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 11, color: Color(0xFF54736B)),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                    decoration: BoxDecoration(
                      color: s['status'] == 'delivered' ? const Color(0xFFECFDF5) : s['status'] == 'cancelled' ? const Color(0xFFFFF1F2) : Colors.white,
                      borderRadius: BorderRadius.circular(4),
                    ),
                    child: Text(
                      statusLabel('shipment', s['status']).toUpperCase(),
                      style: TextStyle(fontSize: 9, fontWeight: FontWeight.w700, color: s['status'] == 'delivered' ? const Color(0xFF047857) : s['status'] == 'cancelled' ? const Color(0xFFE11D48) : slate500),
                    ),
                  ),
                ]),
              ),
        ],
        const SizedBox(height: 12),
        Row(children: [
          money3('Charges', freight > 0 ? money(freight) : 'Not set', freight > 0 ? _ink : const Color(0xFFD97706), const Color(0xFFF8FBFA), tooltip: freight > 0 ? null : 'Charges were left empty at booking'),
          const SizedBox(width: 6),
          money3('Expenses', expenses > 0 ? money(expenses) : '—', expenses > 0 ? _orange : _faint, const Color(0xFFF8FBFA)),
          const SizedBox(width: 6),
          money3(
            expenses > 0 && profit < 0 ? 'Loss' : 'Profit',
            expenses > 0 ? money(profit.abs()) : '—',
            expenses > 0 ? (profit < 0 ? const Color(0xFFE11D48) : const Color(0xFF047857)) : _faint,
            expenses > 0 ? (profit < 0 ? const Color(0xFFFFF1F2) : const Color(0xFFECFDF5)) : const Color(0xFFF8FBFA),
          ),
        ]),
        if (timeLabel != null) ...[
          const SizedBox(height: 8),
          Row(children: [
            const Icon(Icons.schedule_rounded, size: 11, color: _soft),
            const SizedBox(width: 4),
            Text(timeLabel, style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: _soft)),
          ]),
        ],
        const SizedBox(height: 12),
        const Divider(height: 1, color: webDivider),
        const SizedBox(height: 12),
        Row(children: [
          if (widget.actions.isEmpty) ...[
            const Spacer(),
            OutlinedButton(
              style: _outline().copyWith(foregroundColor: const WidgetStatePropertyAll(forest)),
              onPressed: widget.onOpen,
              child: const Row(mainAxisSize: MainAxisSize.min, children: [Text('Documents'), Icon(Icons.chevron_right_rounded, size: 14)]),
            ),
          ] else ...[
            Expanded(child: Wrap(spacing: 6, runSpacing: 6, children: [for (final a in widget.actions.where((a) => a is! Spacer).toList()..removeLast()) a])),
            const SizedBox(width: 6),
            widget.actions.last,
          ],
        ]),
      ]),
    );
  }

  Widget _tiny(IconData icon, String tip, VoidCallback onTap) => Tooltip(
    message: tip,
    child: InkWell(borderRadius: BorderRadius.circular(6), onTap: onTap, child: SizedBox(width: 24, height: 24, child: Icon(icon, size: 14, color: _soft))),
  );
}

class _MiniBox extends StatelessWidget {
  const _MiniBox({required this.leading, required this.title, required this.sub, this.onSubTap});
  final Widget leading;
  final String title;
  final String sub;
  final VoidCallback? onSubTap;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
    decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: webDivider)),
    child: Row(children: [
      leading,
      const SizedBox(width: 8),
      Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: _ink)),
          if (sub.trim().isNotEmpty)
            GestureDetector(onTap: onSubTap, child: Text(sub, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 10, color: _soft))),
        ]),
      ),
    ]),
  );
}

class _GradientBar extends StatelessWidget {
  const _GradientBar({required this.percent, this.hot = false});
  final double percent;
  final bool hot;
  static const height = 8.0;
  static const track = Color(0xFFEDF3F1);
  @override
  Widget build(BuildContext context) => ClipRRect(
    borderRadius: BorderRadius.circular(height),
    child: Container(
      height: height,
      color: track,
      alignment: Alignment.centerLeft,
      child: FractionallySizedBox(
        widthFactor: percent.clamp(0, 1),
        child: Container(
          decoration: BoxDecoration(
            gradient: LinearGradient(colors: hot ? const [Color(0xFFF59E0B), Color(0xFFEF6C3B)] : const [Color(0xFF14866F), forest]),
          ),
        ),
      ),
    ),
  );
}

// ================================================================ Create / edit load

class LoadForm extends StatefulWidget {
  const LoadForm(this.api, {super.key, required this.board, this.editing, this.preselect});
  final FleetApi api;
  final Json board;
  final Json? editing;
  final String? preselect;
  @override
  State<LoadForm> createState() => _LoadFormState();
}

class _LoadFormState extends State<LoadForm> {
  Json? get editing => widget.editing;
  late String vehicleId = text(editing?['vehicle_id'], '');
  late String driverId = text(editing?['driver_id'], '');
  late final List<String> original = [for (final s in records(editing?['shipments'])) if (s['status'] == 'assigned') text(s['id'])];
  late final Set<String> selected = editing != null ? {...original} : {?widget.preselect};
  late DateTime? departure = DateTime.tryParse(text(editing?['planned_departure_at'], ''))?.toLocal();
  late final notes = TextEditingController(text: text(editing?['notes'], ''));
  final find = TextEditingController();
  bool saving = false;

  @override
  void dispose() {
    notes.dispose();
    find.dispose();
    super.dispose();
  }

  List<Json> get vehicles => [
    if (editing != null)
      {'id': editing!['vehicle_id'], 'registration_number': editing!['registration_number'], 'make': editing!['vehicle_make'], 'model': editing!['vehicle_model'], 'capacity_tons': editing!['capacity_tons']},
    ...records(widget.board['vehicles']),
  ];
  List<Json> get drivers => [
    if (editing != null) {'id': editing!['driver_id'], 'name': editing!['driver_name'], 'employee_code': 'current'},
    ...records(widget.board['drivers']),
  ];
  List<Json> get candidates => [
    ...records(editing?['shipments']).where((s) => s['status'] == 'assigned'),
    ...records(widget.board['unassigned']),
  ];

  Future<void> pickDeparture() async {
    final now = DateTime.now();
    final current = departure ?? now;
    final day = await showDatePicker(context: context, initialDate: current, firstDate: DateTime(now.year - 1), lastDate: DateTime(now.year + 3));
    if (!mounted || day == null) return;
    final time = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(current));
    if (!mounted || time == null) return;
    setState(() => departure = DateTime(day.year, day.month, day.day, time.hour, time.minute));
  }

  void quickTime(String kind) {
    final d = DateTime.now();
    setState(() => departure = switch (kind) {
      '2h' => DateTime(d.year, d.month, d.day, d.hour + 2),
      'tomorrow' => DateTime(d.year, d.month, d.day + 1, 8),
      _ => d,
    });
  }

  Future<void> save() async {
    setState(() => saving = true);
    try {
      final body = <String, Object?>{
        'vehicle_id': vehicleId,
        'driver_id': driverId,
        'planned_departure_at': departure?.toUtc().toIso8601String(),
        'notes': notes.text.trim().isEmpty ? null : notes.text.trim(),
      };
      if (editing != null) {
        await widget.api.patch('/api/loads/${Uri.encodeComponent(text(editing!['id'], ''))}', {
          'action': 'update',
          ...body,
          'add_shipment_ids': [for (final id in selected) if (!original.contains(id)) id],
          'remove_shipment_ids': [for (final id in original) if (!selected.contains(id)) id],
        });
        if (!mounted) return;
        notify(context, 'Load updated · ${text(editing!['load_number'])}');
        Navigator.of(context).pop(text(editing!['id']));
      } else {
        final saved = object(await widget.api.post('/api/loads', {...body, 'shipment_ids': selected.toList()}));
        if (!mounted) return;
        notify(context, 'Load created · ${selected.length} shipment(s) planned on the truck');
        Navigator.of(context).pop(saved['id'] as String?);
      }
    } catch (error) {
      if (mounted) notify(context, error is FleetApiError ? error.message : 'Could not save load');
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final vehicle = vehicles.where((v) => v['id'] == vehicleId).firstOrNull;
    final driver = drivers.where((d) => d['id'] == driverId).firstOrNull;
    final capacity = amount(vehicle?['capacity_tons']).toDouble();
    final picked = candidates.where((s) => selected.contains(s['id'])).toList();
    final weight = _weightOf(picked);
    final freight = picked.fold<double>(0, (s, x) => s + amount(x['freight_amount']));
    final over = capacity > 0 && weight > capacity;
    final fill = capacity > 0 ? math.min(100, (weight / capacity * 100).round()) : 0;
    final stops = <String>{for (final s in picked) text(s['destination_city'])}.toList();
    final origin = picked.isEmpty ? null : text(picked.first['origin_city']);
    final suggestion = widget.board['route_optimization'] != false && weight > 0
        ? (vehicles.where((v) => amount(v['capacity_tons']) >= weight).toList()..sort((a, b) => amount(a['capacity_tons']).compareTo(amount(b['capacity_tons'])))).firstOrNull
        : null;
    final f = find.text.trim().toLowerCase();
    final list = candidates.where((s) => f.isEmpty || [s['shipment_number'], s['client_name'], s['origin_city'], s['destination_city'], s['cargo_description']].any((v) => text(v, '').toLowerCase().contains(f))).toList();
    final canSave = !saving && vehicleId.isNotEmpty && driverId.isNotEmpty && (editing != null || selected.isNotEmpty) && !over;
    final hint = editing == null && selected.isEmpty
            ? 'Tick at least one shipment'
            : vehicleId.isEmpty
                ? 'Pick a truck'
                : driverId.isEmpty
                    ? 'Pick a driver'
                    : over
                        ? 'Load is too heavy for this truck'
                        : '';

    final step1 = _Step(
      n: 1,
      icon: Icons.inventory_2_outlined,
      title: 'Shipments on this load',
      hint: 'Tick the shipments that travel together on one truck.',
      aside: candidates.isEmpty
          ? null
          : Row(mainAxisSize: MainAxisSize.min, children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(color: const Color(0xFFE8F5F1), borderRadius: BorderRadius.circular(20)),
                child: Text('${selected.length} selected', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: forest)),
              ),
              if (selected.isNotEmpty) TextButton(onPressed: () => setState(selected.clear), child: const Text('Clear', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: _muted))),
            ]),
      child: candidates.isEmpty
          ? Container(
              padding: const EdgeInsets.all(32),
              decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0xFFCFDCD7))),
              child: const Column(children: [
                Icon(Icons.inventory_2_outlined, size: 24, color: Color(0xFFB3C6C0)),
                SizedBox(height: 8),
                Text('No pending shipments. Create a booking on the Shipments page first.', textAlign: TextAlign.center, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Color(0xFF6B8A81))),
              ]),
            )
          : Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              if (candidates.length > 4) ...[
                SizedBox(
                  height: 40,
                  child: TextField(
                    controller: find,
                    onChanged: (_) => setState(() {}),
                    style: const TextStyle(fontSize: 14),
                    decoration: InputDecoration(
                      hintText: 'Find shipment, client or city…',
                      hintStyle: const TextStyle(fontSize: 14, color: Color(0xFFA9BBB5)),
                      prefixIcon: const Icon(Icons.search_rounded, size: 16, color: _soft),
                      filled: true,
                      fillColor: const Color(0xFFF7FAF9),
                      contentPadding: EdgeInsets.zero,
                      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: _border)),
                      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFF66A595))),
                    ),
                  ),
                ),
                const SizedBox(height: 12),
              ],
              ConstrainedBox(
                constraints: const BoxConstraints(maxHeight: 460),
                child: LayoutBuilder(builder: (context, box) {
                  final two = box.maxWidth >= 760;
                  final tiles = [
                    for (final s in list)
                      () {
                        final on = selected.contains(s['id']);
                        final wouldOver = !on && capacity > 0 && weight + amount(s['cargo_weight_tons']) > capacity;
                        return _ShipmentPick(s, on: on, wouldOver: wouldOver, onTap: () => setState(() => on ? selected.remove(s['id']) : selected.add(text(s['id']))));
                      }(),
                  ];
                  if (list.isEmpty) {
                    return Container(
                      padding: const EdgeInsets.all(16),
                      decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0xFFCFDCD7))),
                      child: const Text('No matches', textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: _muted)),
                    );
                  }
                  return SingleChildScrollView(
                    child: two
                        ? Wrap(spacing: 10, runSpacing: 10, children: [for (final t in tiles) SizedBox(width: (box.maxWidth - 10) / 2, child: t)])
                        : Column(children: [for (final (i, t) in tiles.indexed) ...[if (i > 0) const SizedBox(height: 10), t]]),
                  );
                }),
              ),
            ]),
    );

    final step2 = _Step(
      n: 2,
      icon: Icons.local_shipping_outlined,
      title: 'Truck & driver',
      hint: 'Only free trucks and drivers are listed.',
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        ResponsiveGrid(minWidth: 280, maxColumns: 2, spacing: 16, children: [
          _Select(
            label: 'Vehicle *',
            hint: 'Select a truck that can carry the weight',
            value: vehicleId,
            options: [
              for (final v in vehicles)
                (
                  text(v['id']),
                  '${text(v['registration_number'])} · ${text(v['make'], '')} ${text(v['model'], '')}',
                  '${tonsText(v['capacity_tons'])}${weight > 0 ? (amount(v['capacity_tons']) >= weight ? ' · fits' : ' · too small') : ''}',
                ),
            ],
            onChanged: (v) => setState(() => vehicleId = v),
          ),
          _Select(
            label: 'Driver *',
            hint: 'Select an available driver',
            value: driverId,
            options: [for (final d in drivers) (text(d['id']), text(d['name']), d['employee_code'] == 'current' ? 'Current driver' : text(d['employee_code'], ''))],
            onChanged: (v) => setState(() => driverId = v),
          ),
        ]),
        if (suggestion != null && suggestion['id'] != vehicleId) ...[
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            decoration: BoxDecoration(
              gradient: const LinearGradient(colors: [Color(0xFFECFDF5), Colors.white]),
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: const Color(0xFFA7F3D0)),
            ),
            child: Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, spacing: 12, runSpacing: 8, children: [
              Row(mainAxisSize: MainAxisSize.min, children: [
                const Icon(Icons.auto_awesome_outlined, size: 15, color: Color(0xFF059669)),
                const SizedBox(width: 8),
                Flexible(
                  child: Text.rich(
                    TextSpan(style: const TextStyle(fontSize: 12, color: Color(0xFF065F46)), children: [
                      const TextSpan(text: 'Best truck for '),
                      TextSpan(text: tonsText(weight), style: const TextStyle(fontWeight: FontWeight.w700)),
                      const TextSpan(text: ': '),
                      TextSpan(text: text(suggestion['registration_number']), style: const TextStyle(fontWeight: FontWeight.w700)),
                      TextSpan(text: ' (${tonsText(suggestion['capacity_tons'])})'),
                    ]),
                  ),
                ),
              ]),
              FilledButton(style: _filled(h: 30), onPressed: () => setState(() => vehicleId = text(suggestion['id'])), child: const Text('Use this truck')),
            ]),
          ),
        ],
        if (editing == null && (records(widget.board['vehicles']).isEmpty || records(widget.board['drivers']).isEmpty))
          Padding(
            padding: const EdgeInsets.only(top: 12),
            child: Text(records(widget.board['vehicles']).isEmpty ? 'No free truck right now.' : 'No free driver right now.', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFFB45309))),
          ),
      ]),
    );

    final step3 = _Step(
      n: 3,
      icon: Icons.event_note_outlined,
      title: 'Leaving time & notes',
      hint: 'Optional. The driver sees the notes.',
      child: ResponsiveGrid(minWidth: 280, maxColumns: 2, spacing: 16, children: [
        Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: pickDeparture,
            child: InputDecorator(
              decoration: InputDecoration(
                labelText: 'Leaving time',
                suffixIcon: const Icon(Icons.calendar_month_outlined, size: 18),
                border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFFD3E2DC))),
              ),
              child: Text(departure == null ? 'Not set' : DateFormat('dd MMM yyyy, hh:mm a').format(departure!), style: TextStyle(fontSize: 14, color: departure == null ? _faint : _ink)),
            ),
          ),
          const SizedBox(height: 8),
          Wrap(spacing: 6, runSpacing: 6, children: [
            for (final (k, label) in const [('now', 'Now'), ('2h', 'In 2 hours'), ('tomorrow', 'Tomorrow 8 AM')])
              ActionChip(
                label: Text(label),
                onPressed: () => quickTime(k),
                labelStyle: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFF54736B)),
                backgroundColor: Colors.white,
                side: const BorderSide(color: _border),
                shape: const StadiumBorder(),
                visualDensity: VisualDensity.compact,
              ),
            if (departure != null) TextButton(onPressed: () => setState(() => departure = null), child: const Text('Clear', style: TextStyle(fontSize: 11, color: _faint))),
          ]),
        ]),
        TextField(
          controller: notes,
          maxLines: 3,
          decoration: InputDecoration(
            labelText: 'Notes for driver / office',
            hintText: 'e.g. Loading at Gate 3, call client 30 min before arrival',
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
            enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFFD3E2DC))),
          ),
        ),
      ]),
    );

    Widget summaryRow(Widget leading, String label, Widget value) => Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Container(width: 36, height: 36, alignment: Alignment.center, decoration: BoxDecoration(color: const Color(0xFFE8F5F1), borderRadius: BorderRadius.circular(12)), child: leading),
      const SizedBox(width: 12),
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(label.toUpperCase(), style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w600, letterSpacing: .8, color: webLabel)), value])),
    ]);
    const none = TextStyle(fontWeight: FontWeight.w700, color: Color(0xFFA9BBB5));
    const strong = TextStyle(fontWeight: FontWeight.w700, color: _ink);

    final summary = WebCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Container(
          padding: const EdgeInsets.all(20),
          decoration: const BoxDecoration(gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [forest, Color(0xFF0B3D34)])),
          child: Stack(clipBehavior: Clip.none, children: [
            Positioned(right: -12, bottom: -16, child: Icon(Icons.local_shipping_outlined, size: 96, color: Colors.white.withValues(alpha: .1))),
            Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text('LOAD SUMMARY', style: TextStyle(fontSize: 10, fontWeight: FontWeight.w600, letterSpacing: 1.4, color: Colors.white.withValues(alpha: .6))),
              const SizedBox(height: 12),
              Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(tonsText(weight), style: const TextStyle(fontSize: 30, fontWeight: FontWeight.w700, height: 1, color: Colors.white)),
                    const SizedBox(height: 4),
                    Text(capacity > 0 ? 'of ${tonsText(capacity)} capacity' : 'Pick a truck to check space', style: TextStyle(fontSize: 12, color: Colors.white.withValues(alpha: .7))),
                  ]),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                  decoration: BoxDecoration(color: over ? const Color(0xFFF43F5E) : Colors.white.withValues(alpha: .15), borderRadius: BorderRadius.circular(20)),
                  child: Text(capacity > 0 ? '$fill%' : '—', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Colors.white)),
                ),
              ]),
              const SizedBox(height: 12),
              ClipRRect(
                borderRadius: BorderRadius.circular(6),
                child: LinearProgressIndicator(
                  value: capacity > 0 ? math.min(1, weight / capacity) : 0,
                  minHeight: 10,
                  backgroundColor: Colors.white.withValues(alpha: .15),
                  color: over ? const Color(0xFFFB7185) : fill > 90 ? const Color(0xFFFCD34D) : const Color(0xFF6EE7B7),
                ),
              ),
              if (over) Padding(padding: const EdgeInsets.only(top: 8), child: Text('Too heavy by ${tonsText(weight - capacity)}. Remove a shipment or pick a bigger truck.', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFFFECDD3)))),
            ]),
          ]),
        ),
        Padding(
          padding: const EdgeInsets.all(20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            summaryRow(const Icon(Icons.local_shipping_outlined, size: 16, color: forest), 'Truck', Text(vehicle == null ? 'Not picked' : '${text(vehicle['registration_number'])} · ${text(vehicle['make'], '')} ${text(vehicle['model'], '')}', overflow: TextOverflow.ellipsis, style: vehicle == null ? none : strong)),
            const SizedBox(height: 12),
            summaryRow(
              driver == null ? const Icon(Icons.person_outline_rounded, size: 16, color: forest) : Text(initials(driver['name']), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w900, color: forest)),
              'Driver',
              Text(driver == null ? 'Not picked' : text(driver['name']), overflow: TextOverflow.ellipsis, style: driver == null ? none : strong),
            ),
            const SizedBox(height: 12),
            summaryRow(const Icon(Icons.route_outlined, size: 16, color: forest), 'Route', origin == null ? const Text('Pick shipments', style: none) : Text([origin, ...stops].join(' → '), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, height: 1.5, color: _ink))),
            const SizedBox(height: 16),
            Row(children: [
              Expanded(child: _SummaryBox('Shipments', '${selected.length}')),
              const SizedBox(width: 8),
              Expanded(child: _SummaryBox('Charges', money(freight))),
            ]),
            if (departure != null) ...[
              const SizedBox(height: 12),
              Row(children: [
                const Icon(Icons.schedule_rounded, size: 13, color: Color(0xFF54736B)),
                const SizedBox(width: 6),
                Text('Leaves ${whenText(departure!.toIso8601String())}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF54736B))),
              ]),
            ],
            const SizedBox(height: 16),
            const Divider(height: 1, color: webDivider),
            const SizedBox(height: 16),
            FilledButton.icon(
              style: _filled(h: 44).copyWith(textStyle: const WidgetStatePropertyAll(TextStyle(fontFamily: fontFamily, fontSize: 14, fontWeight: FontWeight.w600))),
              onPressed: canSave ? save : null,
              icon: saving ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Icon(Icons.check_rounded, size: 16),
              label: Text(editing != null ? 'Save load' : 'Create load'),
            ),
            const SizedBox(height: 8),
            OutlinedButton(style: _outline(h: 44), onPressed: () => Navigator.of(context).pop(), child: const Text('Cancel')),
            if (!canSave && !saving && hint.isNotEmpty) Padding(padding: const EdgeInsets.only(top: 8), child: Text(hint, textAlign: TextAlign.center, style: const TextStyle(fontSize: 11, color: _faint))),
          ]),
        ),
      ]),
    );

    return WebPage(children: [
      Text(
        editing != null ? 'Edit ${text(editing!['load_number'])}' : 'Create load',
        style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700, letterSpacing: -.8, color: webInk),
      ),
      const Text('Pick a truck and driver, then choose the shipments that travel together.', style: TextStyle(fontSize: 14, color: _muted)),
      SplitLayout(main: [step1, step2, step3], side: [summary], sideWidth: 340, breakpoint: 1024),
    ]);
  }
}

class _SummaryBox extends StatelessWidget {
  const _SummaryBox(this.label, this.value);
  final String label;
  final String value;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(12),
    decoration: BoxDecoration(color: const Color(0xFFF8FBFA), borderRadius: BorderRadius.circular(12)),
    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(label.toUpperCase(), style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w600, letterSpacing: .8, color: webLabel)),
      const SizedBox(height: 2),
      Text(value, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: _ink)),
    ]),
  );
}

class _Step extends StatelessWidget {
  const _Step({required this.n, required this.icon, required this.title, required this.hint, required this.child, this.aside});
  final int n;
  final IconData icon;
  final String title;
  final String hint;
  final Widget child;
  final Widget? aside;
  @override
  Widget build(BuildContext context) => WebCard(
    padding: EdgeInsets.all(MediaQuery.sizeOf(context).width >= 640 ? 24 : 16),
    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, spacing: 12, runSpacing: 8, children: [
        Row(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
          Stack(clipBehavior: Clip.none, children: [
            IconTile(icon, size: 40, radius: 12),
            Positioned(
              right: -6,
              top: -6,
              child: Container(
                width: 20,
                height: 20,
                alignment: Alignment.center,
                decoration: BoxDecoration(color: forest, shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 2)),
                child: Text('$n', style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: Colors.white)),
              ),
            ),
          ]),
          const SizedBox(width: 12),
          Flexible(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: webInk)),
              const SizedBox(height: 2),
              Text(hint, style: const TextStyle(fontSize: 12, color: _muted)),
            ]),
          ),
        ]),
        ?aside,
      ]),
      const SizedBox(height: 20),
      child,
    ]),
  );
}

class _ShipmentPick extends StatelessWidget {
  const _ShipmentPick(this.s, {required this.on, required this.wouldOver, required this.onTap});
  final Json s;
  final bool on;
  final bool wouldOver;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Material(
    color: on ? const Color(0xFFF0F8F5) : Colors.white,
    borderRadius: BorderRadius.circular(12),
    child: InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: on ? forest : const Color(0xFFE1EBE7), width: 1.5)),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Container(
            width: 20,
            height: 20,
            margin: const EdgeInsets.only(top: 2),
            decoration: BoxDecoration(color: on ? forest : Colors.white, borderRadius: BorderRadius.circular(6), border: Border.all(color: on ? forest : const Color(0xFFC5D6D0), width: 1.5)),
            child: on ? const Icon(Icons.check_rounded, size: 13, color: Colors.white) : null,
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(text(s['shipment_number']), overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: _ink)),
                    Text(text(s['client_name']), overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: _muted)),
                  ]),
                ),
                Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                  Text(tonsText(s['cargo_weight_tons']), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: _ink)),
                  Text(money(s['freight_amount']), style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: _soft)),
                ]),
              ]),
              const SizedBox(height: 8),
              RouteLine(text(s['origin_city']), text(s['destination_city'])),
              if (text(s['cargo_description'], '').isNotEmpty) ...[
                const SizedBox(height: 6),
                Row(children: [
                  const Icon(Icons.inventory_2_outlined, size: 11, color: _soft),
                  const SizedBox(width: 4),
                  Expanded(child: Text(text(s['cargo_description']), overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, color: _soft))),
                ]),
              ],
              if (wouldOver) const Padding(padding: EdgeInsets.only(top: 6), child: Text('Will not fit on this truck', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFFB45309)))),
            ]),
          ),
        ]),
      ),
    ),
  );
}

class _Select extends StatelessWidget {
  const _Select({required this.label, required this.hint, required this.value, required this.options, required this.onChanged});
  final String label;
  final String hint;
  final String value;
  final List<(String, String, String)> options;
  final ValueChanged<String> onChanged;
  @override
  Widget build(BuildContext context) => DropdownButtonFormField<String>(
    initialValue: options.any((o) => o.$1 == value) ? value : null,
    isExpanded: true,
    decoration: InputDecoration(
      labelText: label,
      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFFD3E2DC))),
    ),
    hint: Text(hint, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, color: _faint)),
    selectedItemBuilder: (context) => [for (final o in options) Text(o.$2, overflow: TextOverflow.ellipsis)],
    items: [
      for (final o in options)
        DropdownMenuItem(
          value: o.$1,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            Text(o.$2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14)),
            if (o.$3.isNotEmpty) Text(o.$3, style: const TextStyle(fontSize: 11, color: _muted)),
          ]),
        ),
    ],
    onChanged: (v) => onChanged(v ?? ''),
  );
}

// ================================================================ Load page

class LoadView extends StatefulWidget {
  const LoadView(this.api, this.id, {super.key, this.banner, this.completing = false, this.board});
  final FleetApi api;
  final String id;
  final String? banner;
  final bool completing;
  final Json? board;
  @override
  State<LoadView> createState() => _LoadViewState();
}

class _LoadViewState extends State<LoadView> {
  Json? load;
  String error = '';
  late String? notice = widget.banner;
  late bool completing = widget.completing;
  bool busy = false;
  String? chargesId;
  final chargesField = TextEditingController();
  bool savingCharges = false;
  final scroll = ScrollController();

  FleetApi get api => widget.api;

  @override
  void initState() {
    super.initState();
    fetch();
  }

  @override
  void dispose() {
    chargesField.dispose();
    scroll.dispose();
    super.dispose();
  }

  Future<void> fetch() async {
    try {
      final data = await api.getObject('/api/print/load/${Uri.encodeComponent(widget.id)}');
      if (mounted) {
        setState(() {
          load = data;
          error = '';
        });
      }
    } catch (e) {
      if (mounted) setState(() => error = e is FleetApiError ? e.message : 'Could not load this load');
    }
  }

  Future<void> run(String action, {bool confirmed = false}) async {
    final l = load;
    if (l == null) return;
    setState(() => busy = true);
    final done = await loadAction(context, api, l, action, confirmed: confirmed);
    if (!mounted) return;
    setState(() => busy = false);
    if (!done) return;
    if (action == 'cancel') {
      Navigator.of(context).pop();
      return;
    }
    setState(() {
      completing = false;
      notice = action == 'start' ? 'started' : 'completed';
    });
    await fetch();
    if (scroll.hasClients) scroll.animateTo(0, duration: const Duration(milliseconds: 300), curve: Curves.easeOut);
  }

  Future<void> saveCharges() async {
    final id = chargesId;
    if (id == null) return;
    final value = num.tryParse(chargesField.text.trim().replaceAll(',', ''));
    if (value == null || value < 0) {
      notify(context, 'Enter the transport charges in rupees');
      return;
    }
    setState(() => savingCharges = true);
    try {
      await api.patch('/api/shipments/${Uri.encodeComponent(id)}/charges', {'freight_amount': value});
      if (!mounted) return;
      notify(context, 'Charges saved');
      setState(() => chargesId = null);
      await fetch();
    } catch (e) {
      if (mounted) notify(context, e is FleetApiError ? e.message : 'Could not save charges');
    } finally {
      if (mounted) setState(() => savingCharges = false);
    }
  }

  Future<void> edit() async {
    final l = load!;
    Json board = widget.board ?? {};
    try {
      board = await api.getObject('/api/loads', {'done': 'all'});
    } catch (_) {}
    final row = records(board['loads']).where((r) => r['id'] == l['id']).firstOrNull;
    if (!mounted || row == null) return;
    final id = await pushPage<String>(context, 'Edit ${text(l['load_number'])}', LoadForm(api, board: board, editing: row));
    if (id != null) fetch();
  }

  void openDoc(String kind) => pushPage<void>(context, '${_docs[kind]!.title} ${text(load!['load_number'])}', LoadDocumentPage(kind: kind, load: load!));
  void openBilty(Json s) => pushPage<void>(context, 'Bilty ${text(s['consignment_number'])}', BiltyDocument(api, text(s['id'], '')));

  List<String> get stops => <String>{for (final s in records(load!['shipments'])) if (s['status'] != 'cancelled') text(s['destination_city'])}.toList();

  @override
  Widget build(BuildContext context) {
    if (error.isNotEmpty) {
      return WebPage(children: [Container(padding: const EdgeInsets.all(16), decoration: BoxDecoration(color: const Color(0xFFFFF1F2), borderRadius: BorderRadius.circular(16)), child: Text(error, style: const TextStyle(fontWeight: FontWeight.w700, color: Color(0xFFBE123C))))]);
    }
    final l = load;
    if (l == null) return const Center(child: CircularProgressIndicator());
    final all = records(l['shipments']);
    final rows = all.where((s) => s['status'] != 'cancelled').toList();
    final weight = _weightOf(rows);
    final fill = _fill(weight, l['capacity_tons']);
    final freight = rows.fold<double>(0, (s, x) => s + amount(x['freight_amount']));
    final expenseRows = records(l['expenses']);
    final expenses = expenseRows.where((e) => e['status'] != 'rejected').fold<double>(0, (s, e) => s + amount(e['amount']));
    final profit = freight - expenses;
    final delivered = rows.where((s) => s['status'] == 'delivered').length;
    final missing = rows.where((s) => amount(s['freight_amount']) <= 0).toList();
    final collect = rows.where((s) => s['payment_mode'] == 'to_pay').fold<double>(0, (s, x) => s + amount(x['freight_amount']));
    final status = text(l['status'], 'planned');
    final cancelled = status == 'cancelled';
    final started = status == 'in_transit' || status == 'completed';
    final finished = status == 'completed';

    return RefreshIndicator(
      onRefresh: fetch,
      child: LayoutBuilder(builder: (context, box) {
        final pad = box.maxWidth >= 1024 ? 24.0 : 16.0;
        final children = <Widget>[
          Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Load ${text(l['load_number'])}', overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700, letterSpacing: -.8, color: webInk)),
                const SizedBox(height: 4),
                Text([text(l['origin_city']), ...stops].join(' → '), overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, color: _muted)),
              ]),
            ),
            RowIcon(Icons.refresh_rounded, 'Refresh', fetch, bordered: true),
          ]),
          if (notice != null) _banner(notice!),
          if (completing && status == 'in_transit') _completePanel(l, rows, freight, expenses, profit, missing),
          _hero(l, status),
          _timeline(l, cancelled, started, finished, delivered, rows.length),
          ResponsiveGrid(minWidth: 230, maxColumns: 4, spacing: 12, children: [
            WebCard(
              padding: const EdgeInsets.all(16),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Text('LOAD WEIGHT', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, letterSpacing: .9, color: webLabel)),
                const SizedBox(height: 4),
                Text.rich(TextSpan(children: [
                  TextSpan(text: tonsText(weight), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: webInk)),
                  TextSpan(text: ' / ${tonsText(l['capacity_tons'])}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF91A49F))),
                ])),
                const SizedBox(height: 8),
                ClipRRect(borderRadius: BorderRadius.circular(4), child: LinearProgressIndicator(value: fill / 100, minHeight: 8, color: fill > 90 ? const Color(0xFFEF6C3B) : forest, backgroundColor: const Color(0xFFEDF3F1))),
              ]),
            ),
            _Stat(
              icon: Icons.receipt_long_outlined,
              label: 'Charges',
              value: money(freight),
              sub: missing.isNotEmpty ? '${missing.length} bilty without charges' : collect > 0 ? '${money(collect)} to collect' : '${rows.length} shipments',
              tone: missing.isNotEmpty ? const Color(0xFFD97706) : null,
            ),
            _Stat(icon: Icons.account_balance_wallet_outlined, label: 'Expenses', value: expenses > 0 ? money(expenses) : '—', sub: '${expenseRows.length} entries', tone: expenses > 0 ? _orange : null),
            _Stat(
              icon: Icons.check_circle_outline_rounded,
              label: expenses > 0 && profit < 0 ? 'Loss' : 'Profit',
              value: expenses > 0 ? money(profit.abs()) : '—',
              sub: freight > 0 ? '${expenses > 0 ? (profit / freight * 100).round() : 100}% margin' : '',
              tone: expenses > 0 ? (profit < 0 ? const Color(0xFFE11D48) : const Color(0xFF047857)) : null,
            ),
          ]),
          SplitLayout(
            breakpoint: 1280,
            sideWidth: 400,
            main: [_shipments(all, missing), TripExpenses(api, load: l, onChanged: fetch, onOpenChallan: () => openDoc('expense_challan'))],
            side: [
              _documents(l, rows, cancelled, started, finished, collect, expenseRows.length, expenses),
              if (text(l['notes'], '').isNotEmpty)
                WebCard(
                  padding: const EdgeInsets.all(16),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    const Text('NOTES FOR DRIVER / OFFICE', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, letterSpacing: .9, color: webLabel)),
                    const SizedBox(height: 4),
                    Text(text(l['notes']), style: const TextStyle(fontSize: 14, color: Color(0xFF31584F))),
                  ]),
                ),
              Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                const Icon(Icons.schedule_rounded, size: 12, color: _faint),
                const SizedBox(width: 6),
                Text('Planned departure: ${whenText(l['planned_departure_at']) ?? '—'}', style: const TextStyle(fontSize: 11, color: _faint)),
              ]),
            ],
          ),
        ];
        return ListView(
          controller: scroll,
          physics: const AlwaysScrollableScrollPhysics(),
          padding: EdgeInsets.fromLTRB(pad, 20, pad, 28),
          children: [for (final (i, w) in children.indexed) ...[if (i > 0) const SizedBox(height: 20), w]],
        );
      }),
    );
  }

  Widget _banner(String kind) {
    final (title, body, doc, bg, border, fg) = switch (kind) {
      'created' => ('Truck assigned', 'The loading slip and bilties are ready. Print them for loading.', 'loading_slip', const Color(0xFFECFEFF), const Color(0xFFA5F3FC), const Color(0xFF164E63)),
      'started' => ('Trip started', 'Give these to the driver: trip sheet and the driver copy of every bilty.', 'trip_sheet', const Color(0xFFECFDF5), const Color(0xFFA7F3D0), const Color(0xFF064E3B)),
      _ => ('Trip completed', 'All documents for this trip are below: trip summary, bilties and invoices.', 'trip_summary', const Color(0xFFE8F5F1), const Color(0xFFB9D8CE), const Color(0xFF0F3F36)),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
      decoration: BoxDecoration(gradient: LinearGradient(colors: [bg, Colors.white]), borderRadius: BorderRadius.circular(16), border: Border.all(color: border)),
      child: Wrap(spacing: 12, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
        Container(width: 36, height: 36, decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12), boxShadow: const [BoxShadow(color: Color(0x14000000), blurRadius: 3)]), child: Icon(Icons.fact_check_outlined, size: 18, color: fg)),
        ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 520),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            Text(title, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: fg)),
            Text(body, style: TextStyle(fontSize: 12, color: fg.withValues(alpha: .8))),
          ]),
        ),
        FilledButton.icon(style: _filled(), onPressed: () => openDoc(doc), icon: const Icon(Icons.print_outlined, size: 14), label: Text(_docs[doc]!.title)),
        IconButton(tooltip: 'Close', onPressed: () => setState(() => notice = null), icon: Icon(Icons.close_rounded, size: 15, color: fg.withValues(alpha: .6))),
      ]),
    );
  }

  Widget _completePanel(Json l, List<Json> rows, double freight, double expenses, double profit, List<Json> missing) {
    final expenseRows = records(l['expenses']);
    final left = rows.where((s) => s['status'] != 'delivered').length;
    final result = Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(color: const Color(0xFFF8FBFA), borderRadius: BorderRadius.circular(12), border: Border.all(color: _border)),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          const Text('TRIP RESULT', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, letterSpacing: .9, color: webLabel)),
          const SizedBox(height: 12),
          Row(children: [const Expanded(child: Text('Charges', style: TextStyle(color: Color(0xFF54736B)))), Text(money(freight), style: const TextStyle(fontWeight: FontWeight.w700, color: _ink))]),
          const SizedBox(height: 8),
          Row(children: [const Expanded(child: Text('Expenses', style: TextStyle(color: Color(0xFF54736B)))), Text('− ${money(expenses)}', style: const TextStyle(fontWeight: FontWeight.w700, color: _orange))]),
          const SizedBox(height: 8),
          const _Dashed(color: Color(0xFFCFDCD7)),
          const SizedBox(height: 8),
          Row(children: [
            Expanded(child: Text(profit < 0 ? 'Loss' : 'Profit', style: const TextStyle(fontWeight: FontWeight.w700, color: _ink))),
            Text(money(profit.abs()), style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: profit < 0 ? const Color(0xFFE11D48) : const Color(0xFF047857))),
          ]),
        ]),
      ),
      const SizedBox(height: 12),
      _check(true, '$left shipments will be marked delivered'),
      _check(expenseRows.isNotEmpty, expenseRows.isNotEmpty ? '${expenseRows.length} expenses recorded' : 'No expenses yet. Profit will look higher than real.', icon: Icons.account_balance_wallet_outlined),
      if (missing.isNotEmpty) _check(false, 'Charges are missing on ${missing.length} bilty.', icon: Icons.receipt_long_outlined),
      const SizedBox(height: 12),
      FilledButton.icon(
        style: _filled(h: 48, color: const Color(0xFF059669)).copyWith(textStyle: const WidgetStatePropertyAll(TextStyle(fontFamily: fontFamily, fontSize: 14, fontWeight: FontWeight.w700))),
        onPressed: busy ? null : () => run('complete', confirmed: true),
        icon: busy ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Icon(Icons.check_circle_outline_rounded, size: 16),
        label: const Text('Complete load'),
      ),
      const SizedBox(height: 8),
      const Text('You can still add expenses after completing.', textAlign: TextAlign.center, style: TextStyle(fontSize: 11, color: _faint)),
    ]);
    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: forest, width: 2), boxShadow: const [BoxShadow(color: Color(0x260F5448), blurRadius: 40, offset: Offset(0, 10))]),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
          decoration: const BoxDecoration(gradient: LinearGradient(colors: [forest, Color(0xFF14705F)])),
          child: Row(children: [
            Container(width: 40, height: 40, decoration: BoxDecoration(color: Colors.white.withValues(alpha: .15), borderRadius: BorderRadius.circular(12)), child: const Icon(Icons.check_circle_outline_rounded, size: 20, color: Colors.white)),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Complete trip ${text(l['load_number'])}', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: Colors.white)),
                Text('Add the trip expenses first (diesel, tolls, driver), check the profit, then complete.', style: TextStyle(fontSize: 12, color: Colors.white.withValues(alpha: .75))),
              ]),
            ),
            IconButton(tooltip: 'Close', onPressed: () => setState(() => completing = false), style: IconButton.styleFrom(backgroundColor: Colors.white.withValues(alpha: .1)), icon: const Icon(Icons.close_rounded, size: 16, color: Colors.white)),
          ]),
        ),
        Padding(
          padding: const EdgeInsets.all(16),
          child: SplitLayout(
            breakpoint: 1280,
            sideWidth: 320,
            main: [TripExpenses(api, load: l, onChanged: fetch, onOpenChallan: () => openDoc('expense_challan'), compact: true)],
            side: [result],
          ),
        ),
      ]),
    );
  }

  Widget _check(bool ok, String label, {IconData icon = Icons.check_rounded}) => Padding(
    padding: const EdgeInsets.only(bottom: 6),
    child: Row(children: [
      Icon(ok ? Icons.check_rounded : icon, size: 14, color: ok ? const Color(0xFF059669) : const Color(0xFFB45309)),
      const SizedBox(width: 8),
      Expanded(child: Text(label, style: TextStyle(fontSize: 12, color: ok ? const Color(0xFF54736B) : const Color(0xFFB45309)))),
    ]),
  );

  Widget _hero(Json l, String status) {
    final (pillBg, pillFg, dot) = switch (status) {
      'planned' => (const Color(0x3322D3EE), const Color(0xFFCFFAFE), const Color(0xFF67E8F9)),
      'in_transit' => (const Color(0x3334D399), const Color(0xFFD1FAE5), const Color(0xFF6EE7B7)),
      'cancelled' => (const Color(0x33FB7185), const Color(0xFFFFE4E6), const Color(0xFFFDA4AF)),
      _ => (Colors.white.withValues(alpha: .15), Colors.white, Colors.white),
    };
    final cities = [text(l['origin_city']), ...stops];
    final phone = text(l['driver_phone'], '');
    Widget tile(Widget leading, String title, String sub, {Widget? trailing}) => Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: Colors.white.withValues(alpha: .08), borderRadius: BorderRadius.circular(12), border: Border.all(color: Colors.white.withValues(alpha: .1))),
      child: Row(children: [
        Container(width: 40, height: 40, alignment: Alignment.center, decoration: BoxDecoration(color: Colors.white.withValues(alpha: .12), borderRadius: BorderRadius.circular(8)), child: leading),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: .6, color: Colors.white)),
            Text(sub, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, color: Colors.white.withValues(alpha: .7))),
          ]),
        ),
        ?trailing,
      ]),
    );
    final heroButton = ButtonStyle(
      minimumSize: const WidgetStatePropertyAll(Size(0, 44)),
      padding: const WidgetStatePropertyAll(EdgeInsets.symmetric(horizontal: 18)),
      shape: WidgetStatePropertyAll(RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))),
      textStyle: const WidgetStatePropertyAll(TextStyle(fontFamily: fontFamily, fontSize: 14, fontWeight: FontWeight.w700)),
    );
    final actions = <Widget>[
      if (status == 'planned') ...[
        FilledButton.icon(
          style: heroButton.copyWith(backgroundColor: const WidgetStatePropertyAll(Colors.white), foregroundColor: const WidgetStatePropertyAll(forest)),
          onPressed: busy ? null : () => run('start'),
          icon: const Icon(Icons.route_outlined, size: 15),
          label: const Text('Start trip'),
        ),
        FilledButton.icon(
          style: heroButton.copyWith(backgroundColor: WidgetStatePropertyAll(Colors.white.withValues(alpha: .1)), foregroundColor: const WidgetStatePropertyAll(Colors.white)),
          onPressed: edit,
          icon: const Icon(Icons.edit_outlined, size: 15),
          label: const Text('Edit'),
        ),
        TextButton(
          style: heroButton.copyWith(foregroundColor: WidgetStatePropertyAll(Colors.white.withValues(alpha: .75))),
          onPressed: busy ? null : () => run('cancel'),
          child: const Text('Cancel load'),
        ),
      ],
      if (status == 'in_transit')
        FilledButton.icon(
          style: heroButton.copyWith(backgroundColor: const WidgetStatePropertyAll(Colors.white), foregroundColor: const WidgetStatePropertyAll(forest)),
          onPressed: busy
              ? null
              : () {
                  setState(() => completing = true);
                  if (scroll.hasClients) scroll.animateTo(0, duration: const Duration(milliseconds: 300), curve: Curves.easeOut);
                },
          icon: const Icon(Icons.check_rounded, size: 15),
          label: const Text('Complete load'),
        ),
    ];
    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(16),
        gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [forest, Color(0xFF0D4A40), Color(0xFF0A352E)]),
        boxShadow: const [BoxShadow(color: Color(0x400F5448), blurRadius: 40, offset: Offset(0, 10))],
      ),
      child: Stack(children: [
        Positioned(right: -32, bottom: -56, child: Icon(Icons.route_outlined, size: 240, color: Colors.white.withValues(alpha: .05))),
        Padding(
          padding: const EdgeInsets.all(24),
          child: LayoutBuilder(builder: (context, box) {
            final info = Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Wrap(spacing: 8, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                Text(text(l['load_number']), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, letterSpacing: 1.4, color: Color(0xFFFFB08F), fontFeatures: [FontFeature.tabularFigures()])),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 2),
                  decoration: BoxDecoration(color: pillBg, borderRadius: BorderRadius.circular(20)),
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    Container(width: 6, height: 6, decoration: BoxDecoration(color: dot, shape: BoxShape.circle)),
                    const SizedBox(width: 6),
                    Text(statusLabel('load', status), style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: pillFg)),
                  ]),
                ),
              ]),
              const SizedBox(height: 16),
              Wrap(spacing: 0, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
                for (final (i, city) in cities.indexed) ...[
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                    decoration: BoxDecoration(
                      color: i == 0 ? Colors.white : i == cities.length - 1 ? const Color(0xFFEF6C3B) : Colors.white.withValues(alpha: .1),
                      borderRadius: BorderRadius.circular(12),
                    ),
                    child: Row(mainAxisSize: MainAxisSize.min, children: [
                      Icon(i == 0 ? Icons.radio_button_checked_rounded : Icons.place_outlined, size: 14, color: i == 0 ? forest : Colors.white),
                      const SizedBox(width: 6),
                      Text(city, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: i == 0 ? forest : Colors.white)),
                    ]),
                  ),
                  if (i < cities.length - 1)
                    SizedBox(
                      width: box.maxWidth >= 640 ? 64 : 40,
                      child: Row(children: [
                        const SizedBox(width: 8),
                        Expanded(child: _Dashed(color: Colors.white.withValues(alpha: .4))),
                        Icon(Icons.chevron_right_rounded, size: 14, color: Colors.white.withValues(alpha: .5)),
                      ]),
                    ),
                ],
              ]),
              const SizedBox(height: 20),
              ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 672),
                child: ResponsiveGrid(minWidth: 260, maxColumns: 2, spacing: 12, children: [
                  tile(
                    const Icon(Icons.local_shipping_outlined, size: 18, color: Colors.white),
                    text(l['registration_number']),
                    '${text(l['vehicle_make'], '')} ${text(l['vehicle_model'], '')}${text(l['vehicle_type'], '').isEmpty ? '' : ' · ${text(l['vehicle_type'])}'}',
                  ),
                  tile(
                    Text(initials(l['driver_name']), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w900, color: Colors.white)),
                    text(l['driver_name']),
                    '${text(l['driver_code'], '')} · $phone',
                    trailing: phone.isEmpty
                        ? null
                        : IconButton(
                            tooltip: 'Call',
                            style: IconButton.styleFrom(backgroundColor: Colors.white.withValues(alpha: .1), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8))),
                            onPressed: () => launchUrl(Uri(scheme: 'tel', path: phone.replaceAll(' ', ''))),
                            icon: const Icon(Icons.phone_outlined, size: 14, color: Colors.white),
                          ),
                  ),
                ]),
              ),
            ]);
            if (box.maxWidth >= 1000 && actions.isNotEmpty) {
              return Row(children: [
                Expanded(child: info),
                const SizedBox(width: 24),
                IntrinsicWidth(child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [for (final (i, a) in actions.indexed) ...[if (i > 0) const SizedBox(height: 8), a]])),
              ]);
            }
            return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [info, if (actions.isNotEmpty) ...[const SizedBox(height: 24), Wrap(spacing: 8, runSpacing: 8, children: actions)]]);
          }),
        ),
      ]),
    );
  }

  Widget _timeline(Json l, bool cancelled, bool started, bool finished, int delivered, int total) {
    if (cancelled) {
      return const WebCard(
        padding: EdgeInsets.all(20),
        child: Row(children: [
          Icon(Icons.cancel_outlined, size: 20, color: Color(0xFFBE123C)),
          SizedBox(width: 12),
          Expanded(child: Text('This load was cancelled. Its shipments went back to waiting.', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: Color(0xFFBE123C)))),
        ]),
      );
    }
    final steps = [
      ('Truck assigned', l['created_at'], true, Icons.local_shipping_outlined, null),
      ('Trip started', l['departed_at'], started, Icons.route_outlined, null),
      ('Delivered', l['completed_at'], finished, Icons.check_circle_outline_rounded, total > 0 ? '$delivered of $total delivered' : null),
    ];
    Widget step(int i) {
      final (title, time, done, icon, sub) = steps[i];
      return Row(children: [
        Container(
          width: 40,
          height: 40,
          decoration: BoxDecoration(color: done ? forest : const Color(0xFFEEF3F1), shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 4)),
          child: Icon(icon, size: 17, color: done ? Colors.white : _faint),
        ),
        const SizedBox(width: 12),
        Flexible(
          child: Container(
            color: Colors.white,
            padding: const EdgeInsets.only(right: 8),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: done ? _ink : _faint)),
              Text('${done ? (whenText(time) ?? '—') : 'Not yet'}${sub != null ? ' · $sub' : ''}', style: const TextStyle(fontSize: 11, color: _soft)),
            ]),
          ),
        ),
      ]);
    }

    return WebCard(
      padding: const EdgeInsets.all(20),
      child: LayoutBuilder(builder: (context, box) {
        if (box.maxWidth < 640) return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [for (var i = 0; i < 3; i++) ...[if (i > 0) const SizedBox(height: 16), step(i)]]);
        final col = (box.maxWidth - 32) / 3;
        return Stack(children: [
          for (var i = 0; i < 2; i++)
            Positioned(left: i * (col + 16) + 48, top: 19, width: col - 40, child: Container(height: 2, color: steps[i + 1].$3 ? forest : const Color(0xFFE3ECE8))),
          Row(children: [for (var i = 0; i < 3; i++) ...[if (i > 0) const SizedBox(width: 16), Expanded(child: step(i))]]),
        ]);
      }),
    );
  }

  Widget _shipments(List<Json> all, List<Json> missing) => WebCard(
    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const Padding(
        padding: EdgeInsets.symmetric(horizontal: 20, vertical: 16),
        child: Row(children: [
          IconTile(Icons.inventory_2_outlined, size: 36, radius: 12),
          SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Shipments', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: webInk)),
              Text('Who receives, where, and the bilty for each.', style: TextStyle(fontSize: 12, color: _muted)),
            ]),
          ),
        ]),
      ),
      const Divider(height: 1, color: webDivider),
      if (missing.isNotEmpty)
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
          decoration: const BoxDecoration(color: Color(0xFFFFFBEB), border: Border(bottom: BorderSide(color: Color(0xFFFEF3C7)))),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Icon(Icons.receipt_long_outlined, size: 16, color: Color(0xFFD97706)),
            const SizedBox(width: 12),
            Expanded(
              child: Text.rich(
                TextSpan(style: const TextStyle(fontSize: 12, color: Color(0xFF78350F)), children: [
                  TextSpan(text: 'Charges are missing on ${missing.length} bilty. ', style: const TextStyle(fontWeight: FontWeight.w700)),
                  const TextSpan(text: 'Transport charges come from the booking. They were left empty, so Rs 0 was saved. Add them below; the trip summary, profit and invoice use this amount.'),
                ]),
              ),
            ),
          ]),
        ),
      for (final (i, s) in all.indexed) ...[
        if (i > 0) const Divider(height: 1, color: Color(0xFFF0F4F2)),
        Opacity(opacity: s['status'] == 'cancelled' ? .5 : 1, child: _shipmentRow(i, s)),
      ],
    ]),
  );

  Widget _shipmentRow(int i, Json s) {
    final status = text(s['status'], '');
    final (pb, pf) = switch (status) {
      'delivered' => (const Color(0xFFECFDF5), const Color(0xFF047857)),
      'cancelled' => (const Color(0xFFFFF1F2), const Color(0xFFE11D48)),
      'in_transit' => (const Color(0xFFF0F9FF), const Color(0xFF0369A1)),
      _ => (slate50, slate500),
    };
    final freight = amount(s['freight_amount']);
    final editing = chargesId == s['id'];
    final info = Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Wrap(spacing: 8, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
        Text(text(s['consignment_number']), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: _ink)),
        Text(text(s['shipment_number']), style: const TextStyle(fontSize: 12, color: _soft)),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
          decoration: BoxDecoration(color: pb, borderRadius: BorderRadius.circular(20)),
          child: Text(statusLabel('shipment', status).toUpperCase(), style: TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: pf)),
        ),
      ]),
      const SizedBox(height: 4),
      Text.rich(
        TextSpan(style: const TextStyle(fontSize: 12, color: Color(0xFF54736B)), children: [
          TextSpan(text: text(s['client_name']), style: const TextStyle(fontWeight: FontWeight.w700, color: Color(0xFF31584F))),
          TextSpan(text: ' → ${text(s['consignee_name'], 'Receiver not set')}${text(s['consignee_phone'], '').isEmpty ? '' : ' · ${text(s['consignee_phone'])}'}'),
        ]),
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
      ),
      const SizedBox(height: 2),
      Row(children: [
        const Icon(Icons.place_outlined, size: 11, color: Color(0xFFEF6C3B)),
        const SizedBox(width: 4),
        Expanded(child: Text('${text(s['destination_city'])}${text(s['destination_address'], '').isEmpty ? '' : ' · ${text(s['destination_address'])}'}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: _soft))),
      ]),
    ]);
    final money_ = editing
        ? Row(mainAxisSize: MainAxisSize.min, children: [
            SizedBox(
              width: 144,
              height: 36,
              child: TextField(
                controller: chargesField,
                autofocus: true,
                keyboardType: TextInputType.number,
                onSubmitted: (_) => saveCharges(),
                style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
                decoration: InputDecoration(
                  prefixText: 'Rs ',
                  hintText: 'e.g. 185000',
                  contentPadding: const EdgeInsets.symmetric(horizontal: 10),
                  enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: forest, width: 1.5)),
                  focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: forest, width: 1.5)),
                ),
              ),
            ),
            const SizedBox(width: 6),
            IconButton.filled(tooltip: 'Save', style: IconButton.styleFrom(backgroundColor: forest, shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))), onPressed: savingCharges ? null : saveCharges, icon: const Icon(Icons.check_rounded, size: 15)),
            IconButton.outlined(tooltip: 'Cancel', style: IconButton.styleFrom(side: const BorderSide(color: _border), shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12))), onPressed: () => setState(() => chargesId = null), icon: const Icon(Icons.close_rounded, size: 15, color: _muted)),
          ])
        : Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
            Text(tonsText(s['cargo_weight_tons']), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: _ink)),
            if (status != 'cancelled' && freight <= 0)
              InkWell(
                onTap: () => setState(() {
                  chargesId = text(s['id']);
                  chargesField.text = '';
                }),
                child: Container(
                  margin: const EdgeInsets.only(top: 2),
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                  decoration: BoxDecoration(color: const Color(0xFFFFFBEB), borderRadius: BorderRadius.circular(8), border: Border.all(color: const Color(0xFFFDE68A))),
                  child: const Row(mainAxisSize: MainAxisSize.min, children: [
                    Icon(Icons.edit_outlined, size: 11, color: Color(0xFFB45309)),
                    SizedBox(width: 4),
                    Text('Add charges', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFFB45309))),
                  ]),
                ),
              )
            else
              InkWell(
                onTap: status == 'cancelled'
                    ? null
                    : () => setState(() {
                        chargesId = text(s['id']);
                        chargesField.text = '${freight.round()}';
                      }),
                child: Tooltip(
                  message: 'Change charges',
                  child: Text(
                    s['payment_mode'] == 'to_pay' ? 'Collect ${money(freight)}' : money(freight),
                    style: TextStyle(fontSize: 11, fontWeight: s['payment_mode'] == 'to_pay' ? FontWeight.w700 : FontWeight.w400, color: s['payment_mode'] == 'to_pay' ? _orange : _soft),
                  ),
                ),
              ),
          ]);
    final bilty = OutlinedButton.icon(style: _outline().copyWith(foregroundColor: const WidgetStatePropertyAll(forest)), onPressed: () => openBilty(s), icon: const Icon(Icons.description_outlined, size: 14), label: const Text('Bilty'));
    final number = Container(
      width: 32,
      height: 32,
      alignment: Alignment.center,
      decoration: const BoxDecoration(color: Color(0xFFF2F7F5), shape: BoxShape.circle),
      child: Text('${i + 1}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF54736B))),
    );
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
      child: LayoutBuilder(builder: (context, box) {
        if (box.maxWidth >= 640) {
          return Row(children: [number, const SizedBox(width: 12), Expanded(child: info), const SizedBox(width: 16), money_, const SizedBox(width: 16), bilty]);
        }
        return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [number, const SizedBox(width: 12), Expanded(child: info)]),
          const SizedBox(height: 12),
          Wrap(spacing: 16, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [money_, bilty]),
        ]);
      }),
    );
  }

  Widget _documents(Json l, List<Json> rows, bool cancelled, bool started, bool finished, double collect, int expenseCount, double expenses) {
    final status = text(l['status'], '');
    final invoices = records(l['invoices']);
    return WebCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
          decoration: const BoxDecoration(gradient: LinearGradient(colors: [forest, Color(0xFF14705F)])),
          child: Row(children: [
            Container(width: 36, height: 36, decoration: BoxDecoration(color: Colors.white.withValues(alpha: .15), borderRadius: BorderRadius.circular(12)), child: const Icon(Icons.assignment_outlined, size: 17, color: Colors.white)),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Text('Documents', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: Colors.white)),
                Text('Ready to print at each step of the trip.', style: TextStyle(fontSize: 12, color: Colors.white.withValues(alpha: .7))),
              ]),
            ),
          ]),
        ),
        Padding(
          padding: const EdgeInsets.all(20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            _DocStage(n: 1, title: 'Truck assigned', hint: 'For loading the truck', unlocked: !cancelled, current: status == 'planned', children: [
              _DocRow(icon: Icons.assignment_outlined, title: 'Loading slip', desc: 'Goods list with tick boxes and signatures', onOpen: () => openDoc('loading_slip'), disabled: cancelled),
              for (final s in rows) _DocRow(icon: Icons.description_outlined, title: 'Bilty ${text(s['consignment_number'])}', desc: '${text(s['client_name'])} → ${text(s['destination_city'])}', onOpen: () => openBilty(s), small: true),
            ]),
            const SizedBox(height: 20),
            _DocStage(n: 2, title: 'Give to driver', hint: started ? 'Given at trip start' : 'Print before the truck leaves', unlocked: !cancelled, current: status == 'in_transit', children: [
              _DocRow(
                icon: Icons.article_outlined,
                title: 'Driver trip sheet',
                desc: collect > 0 ? 'Drop-off list, phones, ${money(collect)} to collect' : 'Drop-off list, phones and expense log',
                onOpen: () => openDoc('trip_sheet'),
                disabled: cancelled,
                highlight: status == 'in_transit' || notice == 'started',
              ),
              const Padding(padding: EdgeInsets.only(left: 4), child: Text('Also give the driver copy of each bilty (step 1).', style: TextStyle(fontSize: 11, color: _soft))),
              _DocRow(
                icon: Icons.account_balance_wallet_outlined,
                title: 'Expense challan',
                desc: expenseCount > 0 ? '$expenseCount expenses · ${money(expenses)} · driver settlement' : 'Expense voucher with driver settlement lines',
                onOpen: () => openDoc('expense_challan'),
                disabled: cancelled,
              ),
            ]),
            const SizedBox(height: 20),
            _DocStage(n: 3, title: 'Trip completed', hint: finished ? 'Everything linked to this trip' : 'Opens when the load is completed', unlocked: finished, current: finished, children: [
              _DocRow(icon: Icons.fact_check_outlined, title: 'Trip summary', desc: 'Delivered, charges, expenses and profit', onOpen: () => openDoc('trip_summary'), disabled: !finished, highlight: notice == 'completed'),
              for (final inv in invoices)
                _DocRow(
                  icon: Icons.receipt_long_outlined,
                  title: 'Invoice ${text(inv['invoice_number'])}',
                  desc: '${text(inv['client_name'])} · ${money(inv['total_amount'])} · ${statusLabel('invoice', inv['status'])}',
                  onOpen: () => pushPage<void>(context, 'Invoice ${text(inv['invoice_number'])}', InvoiceView(api, text(inv['id']))),
                  small: true,
                ),
              if (finished && invoices.isEmpty) const Padding(padding: EdgeInsets.only(left: 4), child: Text('No invoice yet. Make one on the Invoices page.', style: TextStyle(fontSize: 11, color: _soft))),
            ]),
          ]),
        ),
      ]),
    );
  }
}

class _Stat extends StatelessWidget {
  const _Stat({required this.icon, required this.label, required this.value, required this.sub, this.tone});
  final IconData icon;
  final String label;
  final String value;
  final String sub;
  final Color? tone;
  @override
  Widget build(BuildContext context) => WebCard(
    padding: const EdgeInsets.all(16),
    child: Row(children: [
      IconTile(icon, size: 40, radius: 12),
      const SizedBox(width: 12),
      Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label.toUpperCase(), style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, letterSpacing: .9, color: webLabel)),
          Text(value, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: tone ?? webInk)),
          if (sub.isNotEmpty) Text(sub, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, color: Color(0xFF91A49F))),
        ]),
      ),
    ]),
  );
}

class _DocStage extends StatelessWidget {
  const _DocStage({required this.n, required this.title, required this.hint, required this.unlocked, required this.current, required this.children});
  final int n;
  final String title;
  final String hint;
  final bool unlocked;
  final bool current;
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => Opacity(
    opacity: unlocked ? 1 : .6,
    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        Container(
          width: 24,
          height: 24,
          alignment: Alignment.center,
          decoration: BoxDecoration(color: current ? const Color(0xFFEF6C3B) : unlocked ? forest : const Color(0xFFEEF3F1), shape: BoxShape.circle),
          child: unlocked ? Text('$n', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: Colors.white)) : const Icon(Icons.lock_outline_rounded, size: 11, color: _faint),
        ),
        const SizedBox(width: 10),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: _ink)),
            Text(hint, style: const TextStyle(fontSize: 11, color: _soft)),
          ]),
        ),
        if (current)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
            decoration: BoxDecoration(color: const Color(0xFFFFF1EA), borderRadius: BorderRadius.circular(20)),
            child: const Text('Now', style: TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: _orange)),
          ),
      ]),
      const SizedBox(height: 8),
      Container(
        margin: const EdgeInsets.only(left: 12),
        padding: const EdgeInsets.only(left: 16),
        decoration: const BoxDecoration(border: Border(left: BorderSide(color: Color(0xFFE3ECE8), width: 2))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [for (final (i, c) in children.indexed) ...[if (i > 0) const SizedBox(height: 6), c]]),
      ),
    ]),
  );
}

class _DocRow extends StatelessWidget {
  const _DocRow({required this.icon, required this.title, required this.desc, required this.onOpen, this.disabled = false, this.highlight = false, this.small = false});
  final IconData icon;
  final String title;
  final String desc;
  final VoidCallback onOpen;
  final bool disabled;
  final bool highlight;
  final bool small;
  @override
  Widget build(BuildContext context) => Material(
    color: highlight ? const Color(0xFFFFF8F4) : Colors.white,
    borderRadius: BorderRadius.circular(12),
    child: InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: disabled ? null : onOpen,
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: 12, vertical: small ? 8 : 10),
        decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: highlight ? const Color(0xFFEF6C3B) : const Color(0xFFE6EEEB))),
        child: Row(children: [
          IconTile(icon, size: small ? 28 : 36, radius: 8, bg: small ? const Color(0xFFF4F8F6) : const Color(0xFFE8F5F1), fg: small ? const Color(0xFF54736B) : forest),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: small ? 12 : 14, fontWeight: FontWeight.w700, color: _ink)),
              Text(desc, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, color: _soft)),
            ]),
          ),
          if (disabled)
            const Icon(Icons.lock_outline_rounded, size: 14, color: Color(0xFFB3C6C0))
          else
            Row(mainAxisSize: MainAxisSize.min, children: [
              const Icon(Icons.print_outlined, size: 13, color: forest),
              if (!small) const Padding(padding: EdgeInsets.only(left: 4), child: Text('Open', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: forest))),
            ]),
        ]),
      ),
    ),
  );
}

// ================================================================ Trip expenses

class TripExpenses extends StatefulWidget {
  const TripExpenses(this.api, {super.key, required this.load, required this.onChanged, this.onOpenChallan, this.compact = false});
  final FleetApi api;
  final Json load;
  final Future<void> Function() onChanged;
  final VoidCallback? onOpenChallan;
  final bool compact;
  @override
  State<TripExpenses> createState() => _TripExpensesState();
}

class _TripExpensesState extends State<TripExpenses> {
  String? busyId;
  bool editingAdvance = false;
  final advanceField = TextEditingController();
  final noteField = TextEditingController();
  bool savingAdvance = false;

  Json get load => widget.load;
  FleetApi get api => widget.api;
  bool get cancelled => load['status'] == 'cancelled';

  @override
  void dispose() {
    advanceField.dispose();
    noteField.dispose();
    super.dispose();
  }

  Json _linked(Json e) => {...e, 'load_id': load['id'], 'vehicle_id': load['vehicle_id']};

  Future<void> add() async {
    final saved = await pushPage<bool>(context, 'Add trip expense · ${text(load['load_number'])}', ExpenseForm(api, row: {'load_id': load['id'], 'vehicle_id': load['vehicle_id']}));
    if (saved == true) await widget.onChanged();
  }

  Future<void> edit(Json e) async {
    final saved = await pushPage<bool>(context, 'Edit expense', ExpenseForm(api, row: _linked(e)));
    if (saved == true) await widget.onChanged();
  }

  Future<void> view(Json e) async {
    await pushPage<void>(context, 'Expense details', ExpenseView(api, _linked(e)));
    await widget.onChanged();
  }

  Future<void> quickStatus(Json e, String status) async {
    setState(() => busyId = text(e['id']));
    try {
      await api.patch('/api/expenses/${Uri.encodeComponent(text(e['id'], ''))}', {'status': status});
      if (mounted) notify(context, '${status == 'paid' ? 'Marked as paid' : 'Expense rejected'} · ${catOf(e['category']).label} · ${money(e['amount'])}');
      await widget.onChanged();
    } catch (err) {
      if (mounted) notify(context, err is FleetApiError ? err.message : 'Could not update the expense');
    } finally {
      if (mounted) setState(() => busyId = null);
    }
  }

  Future<void> remove(Json e) async {
    if (!await _confirm(context, 'Delete this expense?', '${catOf(e['category']).label} · ${money(e['amount'])}. It moves to the archive with its slips. You can restore it for 30 days.', danger: true)) return;
    setState(() => busyId = text(e['id']));
    try {
      await api.delete('/api/expenses/${Uri.encodeComponent(text(e['id'], ''))}');
      if (mounted) notify(context, 'Expense deleted');
      await widget.onChanged();
    } catch (err) {
      if (mounted) notify(context, err is FleetApiError ? err.message : 'Could not delete the expense');
    } finally {
      if (mounted) setState(() => busyId = null);
    }
  }

  Future<void> saveAdvance() async {
    final value = advanceField.text.trim().isEmpty ? 0 : num.tryParse(advanceField.text.trim().replaceAll(',', ''));
    if (value == null || value < 0) {
      notify(context, 'Enter the advance in rupees');
      return;
    }
    setState(() => savingAdvance = true);
    try {
      await api.patch('/api/loads/${Uri.encodeComponent(text(load['id'], ''))}/advance', {'amount': value, 'note': noteField.text.trim().isEmpty ? null : noteField.text.trim()});
      if (!mounted) return;
      notify(context, 'Driver advance saved');
      setState(() => editingAdvance = false);
      await widget.onChanged();
    } catch (err) {
      if (mounted) notify(context, err is FleetApiError ? err.message : 'Could not save the advance');
    } finally {
      if (mounted) setState(() => savingAdvance = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final rows = records(load['expenses']);
    double sum(String s) => rows.where((e) => e['status'] == s).fold(0.0, (a, e) => a + amount(e['amount']));
    final paid = sum('paid');
    final pending = sum('pending');
    final pendingCount = rows.where((e) => e['status'] == 'pending').length;

    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(widget.compact ? 12 : 16), border: Border.all(color: _border)),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
          child: Wrap(spacing: 12, runSpacing: 10, crossAxisAlignment: WrapCrossAlignment.center, alignment: WrapAlignment.spaceBetween, children: [
            Row(mainAxisSize: MainAxisSize.min, children: [
              const IconTile(Icons.account_balance_wallet_outlined, size: 36, radius: 12, bg: Color(0xFFFFF1EA), fg: _orange),
              const SizedBox(width: 12),
              Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                const Text('Trip expenses', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: webInk)),
                rows.isEmpty
                    ? const Text('Diesel, tolls, driver food and other costs of this trip.', style: TextStyle(fontSize: 12, color: _muted))
                    : Text.rich(TextSpan(style: const TextStyle(fontSize: 12, color: _muted), children: [
                        const TextSpan(text: 'Paid '),
                        TextSpan(text: money(paid), style: const TextStyle(fontWeight: FontWeight.w700, color: forest)),
                        if (pending > 0) ...[const TextSpan(text: ' · Waiting '), TextSpan(text: money(pending), style: const TextStyle(fontWeight: FontWeight.w700, color: Color(0xFFB45309)))],
                      ])),
              ]),
            ]),
            Row(mainAxisSize: MainAxisSize.min, children: [
              if (widget.onOpenChallan != null) OutlinedButton.icon(style: _outline().copyWith(foregroundColor: const WidgetStatePropertyAll(forest)), onPressed: widget.onOpenChallan, icon: const Icon(Icons.print_outlined, size: 14), label: const Text('Challan')),
              if (!cancelled) ...[const SizedBox(width: 8), FilledButton.icon(style: _filled(), onPressed: add, icon: const Icon(Icons.add_rounded, size: 14), label: const Text('Add expense'))],
            ]),
          ]),
        ),
        const Divider(height: 1, color: webDivider),
        _advance(paid + pending),
        if (pendingCount > 0)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 8),
            decoration: const BoxDecoration(color: Color(0xFFFFFBEB), border: Border(bottom: BorderSide(color: Color(0xFFFEF3C7)))),
            child: Row(children: [
              const Icon(Icons.schedule_rounded, size: 14, color: Color(0xFF78350F)),
              const SizedBox(width: 8),
              Expanded(child: Text('$pendingCount waiting for approval. Use ✓ to mark paid or open an expense to check its slip.', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF78350F)))),
            ]),
          ),
        if (rows.isEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 32),
            child: Column(children: [
              const IconTile(Icons.local_gas_station_outlined, size: 44, radius: 12, bg: Color(0xFFFFF1EA), fg: _orange),
              const SizedBox(height: 8),
              const Text('No expenses recorded for this trip.', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: Color(0xFF54736B))),
              const SizedBox(height: 2),
              const Text('Add diesel, tolls and driver costs to see the real profit.', textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: _faint)),
              if (!cancelled) ...[
                const SizedBox(height: 12),
                OutlinedButton.icon(style: _outline().copyWith(foregroundColor: const WidgetStatePropertyAll(forest)), onPressed: add, icon: const Icon(Icons.add_rounded, size: 14), label: const Text('Add first expense')),
              ],
            ]),
          )
        else
          for (final (i, e) in rows.indexed) ...[if (i > 0) const Divider(height: 1, color: Color(0xFFF0F4F2)), _row(e)],
      ]),
    );
  }

  Widget _advance(double spent) {
    final advance = amount(load['driver_advance']).toDouble();
    final balance = advance - spent;
    final input = InputDecoration(
      isDense: true,
      contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: Color(0xFFD3E2DC), width: 1.5)),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: forest, width: 1.5)),
    );
    Widget box({required Widget icon, required Color iconBg, required String label, required String value, required Color valueColor, required String sub, Color bg = Colors.white, Color border = _border, double width = 1, Widget? trailing}) => Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(12), border: Border.all(color: border, width: width)),
      child: Row(children: [
        Container(width: 40, height: 40, alignment: Alignment.center, decoration: BoxDecoration(color: iconBg, borderRadius: BorderRadius.circular(12)), child: icon),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label.toUpperCase(), style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w600, letterSpacing: .8, color: webLabel)),
            Text(value, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: valueColor)),
            Text(sub, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 10, color: _faint)),
          ]),
        ),
        ?trailing,
      ]),
    );
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
      decoration: const BoxDecoration(gradient: LinearGradient(colors: [Color(0xFFF7FBF9), Colors.white]), border: Border(bottom: BorderSide(color: webDivider))),
      child: editingAdvance
          ? Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.end, children: [
              SizedBox(
                width: 180,
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Text('Driver advance (PKR)', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF45665D))),
                  const SizedBox(height: 4),
                  TextField(controller: advanceField, autofocus: true, keyboardType: TextInputType.number, style: const TextStyle(fontWeight: FontWeight.w700), decoration: input.copyWith(prefixText: 'Rs ', hintText: 'e.g. 50000')),
                ]),
              ),
              SizedBox(
                width: 260,
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Text('Note', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF45665D))),
                  const SizedBox(height: 4),
                  TextField(controller: noteField, decoration: input.copyWith(hintText: 'e.g. Cash from office, JazzCash')),
                ]),
              ),
              OutlinedButton(style: _outline(h: 44), onPressed: () => setState(() => editingAdvance = false), child: const Text('Cancel')),
              FilledButton.icon(
                style: _filled(h: 44),
                onPressed: savingAdvance ? null : saveAdvance,
                icon: savingAdvance ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Icon(Icons.check_rounded, size: 14),
                label: const Text('Save advance'),
              ),
            ])
          : ResponsiveGrid(minWidth: 210, maxColumns: 3, spacing: 12, children: [
              box(
                icon: const Icon(Icons.payments_outlined, size: 18, color: Color(0xFF0369A1)),
                iconBg: const Color(0xFFF0F9FF),
                label: 'Driver advance',
                value: advance > 0 ? money(advance) : '—',
                valueColor: webInk,
                sub: text(load['driver_advance_by_name'], '').isNotEmpty ? '${text(load['driver_advance_by_name'])} · ${whenText(load['driver_advance_at']) ?? ''}' : 'Cash given for the trip',
                trailing: cancelled
                    ? null
                    : RowIcon(advance > 0 ? Icons.edit_outlined : Icons.add_rounded, 'Edit advance', () => setState(() {
                        advanceField.text = advance > 0 ? '${advance.round()}' : '';
                        noteField.text = text(load['driver_advance_note'], '');
                        editingAdvance = true;
                      })),
              ),
              box(
                icon: const Icon(Icons.account_balance_wallet_outlined, size: 18, color: _orange),
                iconBg: const Color(0xFFFFF1EA),
                label: 'Spent on trip',
                value: money(spent),
                valueColor: _orange,
                sub: 'Paid + waiting',
              ),
              box(
                icon: Icon(balance >= 0 ? Icons.south_west_rounded : Icons.north_east_rounded, size: 18, color: advance <= 0 ? _soft : balance >= 0 ? const Color(0xFF047857) : const Color(0xFFE11D48)),
                iconBg: advance <= 0 ? const Color(0xFFF2F7F5) : Colors.white,
                label: advance <= 0 ? 'Settlement' : balance >= 0 ? 'Driver returns' : 'Office pays driver',
                value: advance > 0 ? money(balance.abs()) : '—',
                valueColor: advance <= 0 ? _faint : balance >= 0 ? const Color(0xFF047857) : const Color(0xFFE11D48),
                sub: advance > 0 ? 'Advance − spent' : 'Add the advance to settle',
                bg: advance <= 0 ? Colors.white : balance >= 0 ? const Color(0xFFECFDF5) : const Color(0xFFFFF1F2),
                border: advance <= 0 ? _border : balance >= 0 ? const Color(0xFFA7F3D0) : const Color(0xFFFECDD3),
                width: 2,
              ),
            ]),
    );
  }

  Widget _row(Json e) {
    final c = catOf(e['category']);
    final busy = busyId == e['id'];
    final status = text(e['status'], 'paid');
    final meta = [
      text(e['vendor'], ''),
      text(e['expense_number'], ''),
      if (text(e['receipt_number'], '').isNotEmpty) e['category'] == 'challan' ? 'Challan #${text(e['receipt_number'])}' : '#${text(e['receipt_number'])}',
      whenText(e['incurred_at']) ?? '',
    ].where((v) => v.isNotEmpty).join(' · ');
    final info = InkWell(
      onTap: () => view(e),
      child: Row(children: [
        CategoryIcon(e['category'], size: 40),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Wrap(spacing: 8, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
              Text(c.label, style: TextStyle(fontWeight: FontWeight.w700, color: _ink, decoration: status == 'rejected' ? TextDecoration.lineThrough : null)),
              if (amount(e['liters']) > 0) Text('${amount(e['liters'])} L', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: _soft)),
              ExpenseStatusPill(status),
              if (amount(e['slip_count']) > 0)
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                  decoration: BoxDecoration(color: const Color(0xFFEEF3F1), borderRadius: BorderRadius.circular(20)),
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    const Icon(Icons.photo_camera_outlined, size: 10, color: Color(0xFF557269)),
                    const SizedBox(width: 3),
                    Text('${amount(e['slip_count']).toInt()}', style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: Color(0xFF557269))),
                  ]),
                ),
            ]),
            const SizedBox(height: 2),
            Text(meta, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: _soft)),
            const SizedBox(height: 2),
            Text(
              '${text(e['created_by_name'], 'Unknown')}${text(e['updated_by_name'], '').isNotEmpty && e['updated_at'] != null ? ' · edited by ${text(e['updated_by_name'])} ${whenText(e['updated_at']) ?? ''}' : ''}',
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(fontSize: 11, color: _faint),
            ),
          ]),
        ),
      ]),
    );
    final actions = Row(mainAxisSize: MainAxisSize.min, children: [
      if (status == 'pending') ...[
        IconButton(tooltip: 'Mark as paid', onPressed: busy ? null : () => quickStatus(e, 'paid'), icon: const Icon(Icons.check_circle_outline_rounded, size: 16, color: Color(0xFF059669))),
        IconButton(tooltip: 'Reject', onPressed: busy ? null : () => quickStatus(e, 'rejected'), icon: const Icon(Icons.block_rounded, size: 15, color: Color(0xFFF43F5E))),
      ],
      IconButton(tooltip: 'View', onPressed: () => view(e), icon: const Icon(Icons.visibility_outlined, size: 15, color: _soft)),
      if (!cancelled) IconButton(tooltip: 'Edit', onPressed: () => edit(e), icon: const Icon(Icons.edit_outlined, size: 14, color: _soft)),
      IconButton(
        tooltip: 'Delete',
        onPressed: busy || cancelled ? null : () => remove(e),
        icon: busy ? const SizedBox(width: 13, height: 13, child: CircularProgressIndicator(strokeWidth: 1.6)) : const Icon(Icons.delete_outline_rounded, size: 14, color: _faint),
      ),
    ]);
    final amountText = Text(money(e['amount']), textAlign: TextAlign.end, style: const TextStyle(fontWeight: FontWeight.w700, color: _ink));
    return Opacity(
      opacity: busy ? .6 : 1,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
        child: LayoutBuilder(builder: (context, box) {
          if (box.maxWidth >= 640) return Row(children: [Expanded(child: info), SizedBox(width: 110, child: amountText), actions]);
          return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [info, Row(children: [Expanded(child: amountText), actions])]);
        }),
      ),
    );
  }
}

// ================================================================ Load documents

typedef _Doc = ({String title, String code});
const Map<String, _Doc> _docs = {
  'loading_slip': (title: 'Loading slip', code: 'LS'),
  'trip_sheet': (title: 'Driver trip sheet', code: 'TS'),
  'trip_summary': (title: 'Trip summary', code: 'TR'),
  'expense_challan': (title: 'Expense challan', code: 'EC'),
};

/// On-screen copy of the printed load documents (A4 sheet look).
class LoadDocumentPage extends StatelessWidget {
  const LoadDocumentPage({super.key, required this.kind, required this.load});
  final String kind;
  final Json load;

  List<Json> get active => records(load['shipments']).where((s) => s['status'] != 'cancelled').toList();
  List<String> get stops => <String>{for (final s in active) text(s['destination_city'])}.toList();

  static const _th = TextStyle(fontSize: 10, fontWeight: FontWeight.w700, letterSpacing: .8, color: Colors.white);
  static const _td = TextStyle(fontSize: 11, color: _ink);
  static const _tdSub = TextStyle(fontSize: 9, color: Color(0xFF54736B));
  static const _h3 = TextStyle(fontSize: 11, fontWeight: FontWeight.w900, letterSpacing: .9, color: forest);

  Widget _info(String k, String v) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
    decoration: BoxDecoration(borderRadius: BorderRadius.circular(6), border: Border.all(color: const Color(0xFFE3ECE8))),
    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Text(k.toUpperCase(), style: const TextStyle(fontSize: 8, fontWeight: FontWeight.w700, letterSpacing: .8, color: _muted)),
      const SizedBox(height: 2),
      Text(v.trim().isEmpty ? '—' : v, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: _ink)),
    ]),
  );

  Widget _grid(List<Widget> cells, int columns) => LayoutBuilder(builder: (context, box) {
    final cols = box.maxWidth < 520 ? 2 : columns;
    final w = (box.maxWidth - (cols - 1) * 8) / cols;
    return Wrap(spacing: 8, runSpacing: 8, children: [for (final c in cells) SizedBox(width: w, child: c)]);
  });

  Widget _table(List<(String, int, TextAlign)> head, List<List<Widget>> rows, {List<Widget>? foot, Color headBg = forest, TextStyle headStyle = _th}) {
    Widget cell(Widget child, int flex, TextAlign align, {Color? bg}) => Expanded(
      flex: flex,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
        decoration: BoxDecoration(color: bg, border: Border.all(color: const Color(0xFFCFDCD7), width: .5)),
        alignment: align == TextAlign.end ? Alignment.centerRight : align == TextAlign.center ? Alignment.center : Alignment.centerLeft,
        child: child,
      ),
    );
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      IntrinsicHeight(child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [for (final (t, f, a) in head) cell(Text(t.toUpperCase(), textAlign: a, style: headStyle), f, a, bg: headBg)])),
      for (final r in rows) IntrinsicHeight(child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [for (final (i, c) in r.indexed) cell(c, head[i].$2, head[i].$3)])),
      if (foot != null) IntrinsicHeight(child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [for (final (i, c) in foot.indexed) cell(c, i < head.length ? head[i].$2 : 1, i < head.length ? head[i].$3 : TextAlign.start, bg: const Color(0xFFF2F7F5))])),
    ]);
  }

  Widget _signatures(List<String> items) => Padding(
    padding: const EdgeInsets.only(top: 32),
    child: Row(children: [
      for (final (i, s) in items.indexed) ...[
        if (i > 0) const SizedBox(width: 16),
        Expanded(
          child: Column(children: [
            Container(height: 36, decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: _ink)))),
            const SizedBox(height: 4),
            Text(s, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: webBody)),
          ]),
        ),
      ],
    ]),
  );

  Widget _box(String title, List<Widget> children) => Container(
    padding: const EdgeInsets.all(12),
    decoration: BoxDecoration(borderRadius: BorderRadius.circular(8), border: Border.all(color: const Color(0xFFCFDCD7))),
    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text(title.toUpperCase(), style: const TextStyle(fontSize: 9, fontWeight: FontWeight.w900, letterSpacing: .9, color: Color(0xFFEF6C3B))),
      const SizedBox(height: 8),
      ...children,
    ]),
  );

  Widget _tick() => Container(width: 14, height: 14, decoration: BoxDecoration(borderRadius: BorderRadius.circular(3), border: Border.all(color: _ink, width: 1.5)));

  Widget _head(String? badge, {Color badgeColor = _ink}) {
    final l = load;
    final doc = _docs[kind]!;
    final company = text(l['company_name'], '');
    final contact = [text(l['company_address'], ''), text(l['company_phone'], ''), text(l['company_email'], '')].where((v) => v.isNotEmpty).join(' · ');
    final tax = [if (text(l['company_ntn'], '').isNotEmpty) 'NTN ${text(l['company_ntn'])}', if (text(l['company_strn'], '').isNotEmpty) 'STRN ${text(l['company_strn'])}'].join(' · ');
    return Container(
      padding: const EdgeInsets.only(bottom: 12),
      decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: forest, width: 2))),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(company, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w900, color: forest)),
            if (contact.isNotEmpty) Text(contact, style: const TextStyle(fontSize: 10, color: webBody)),
            if (tax.isNotEmpty) Text(tax, style: const TextStyle(fontSize: 10, color: webBody)),
          ]),
        ),
        Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Text(doc.title.toUpperCase(), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w900, letterSpacing: 1, color: _ink)),
          Text('${doc.code}-${text(l['load_number']).replaceFirst(RegExp('^LD-'), '')}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFFEF6C3B))),
          const SizedBox(height: 4),
          Text.rich(TextSpan(style: const TextStyle(fontSize: 12, color: webBody), children: [const TextSpan(text: 'Load: '), TextSpan(text: text(l['load_number']), style: const TextStyle(fontWeight: FontWeight.w700))])),
          Text.rich(TextSpan(style: const TextStyle(fontSize: 12, color: webBody), children: [const TextSpan(text: 'Printed: '), TextSpan(text: _dt(DateTime.now().toIso8601String()), style: const TextStyle(fontWeight: FontWeight.w700))])),
          if (badge != null)
            Container(
              margin: const EdgeInsets.only(top: 4),
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
              decoration: BoxDecoration(borderRadius: BorderRadius.circular(4), border: Border.all(color: badgeColor, width: badgeColor == _ink ? 1 : 2)),
              child: Text(badge.toUpperCase(), style: TextStyle(fontSize: 10, fontWeight: FontWeight.w900, color: badgeColor)),
            ),
        ]),
      ]),
    );
  }

  Widget _truckDriver() {
    final l = load;
    return _grid([
      _info('Vehicle no.', text(l['registration_number'])),
      _info('Vehicle', '${text(l['vehicle_make'], '')} ${text(l['vehicle_model'], '')}'),
      _info('Vehicle type', text(l['vehicle_type'], '')),
      _info('Capacity', '${_amt(l['capacity_tons'], 2)} t'),
      _info('Driver', text(l['driver_name'])),
      _info('Driver phone', text(l['driver_phone'], '')),
      _info('Licence no.', text(l['driver_license'], '')),
      _info('CNIC', text(l['driver_cnic'], '')),
    ], 4);
  }

  List<Widget> _loadingSlip() {
    final l = load;
    final rows = active;
    final weight = _weightOf(rows);
    final packages = rows.fold<num>(0, (s, r) => s + amount(r['packages']));
    return [
      _head(null),
      const SizedBox(height: 16),
      _grid([_info('Loading at', text(l['origin_city'])), _info('Drop-off stops', stops.join(' → ')), _info('Planned departure', _dt(l['planned_departure_at']))], 3),
      const SizedBox(height: 16),
      _truckDriver(),
      const SizedBox(height: 16),
      _table(
        const [('#', 1, TextAlign.center), ('Bilty / shipment', 5, TextAlign.start), ('Description of goods', 4, TextAlign.start), ('Unload at', 4, TextAlign.start), ('Packages (nag)', 2, TextAlign.center), ('Weight', 2, TextAlign.center), ('Loaded', 2, TextAlign.center)],
        [
          for (final (i, s) in rows.indexed)
            [
              Text('${i + 1}', style: _td),
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(text(s['consignment_number']), style: _td.copyWith(fontWeight: FontWeight.w700)), Text('${text(s['shipment_number'])} · ${text(s['client_name'])}', style: _tdSub)]),
              Text(text(s['cargo_description'], '—'), style: _td),
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(text(s['destination_city']), style: _td.copyWith(fontWeight: FontWeight.w700)), if (text(s['consignee_name'], '').isNotEmpty) Text(text(s['consignee_name']), style: _tdSub)]),
              Text(s['packages'] == null ? '—' : '${s['packages']}', style: _td),
              Text('${_amt(s['cargo_weight_tons'], 2)} t', style: _td.copyWith(fontWeight: FontWeight.w700)),
              _tick(),
            ],
        ],
        foot: [
          const Text('', style: _td),
          const Text('Total', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w900, color: _ink)),
          const Text(''),
          const Text(''),
          Text(packages > 0 ? '$packages' : '—', style: _td.copyWith(fontWeight: FontWeight.w900)),
          Text('${_amt(weight, 2)} t', style: _td.copyWith(fontWeight: FontWeight.w900)),
          Text('${_fill(weight, l['capacity_tons'])}%', style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w900, color: _ink)),
        ],
      ),
      const SizedBox(height: 16),
      IntrinsicHeight(
        child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Expanded(
            child: _box('Before the truck leaves', [
              for (final c in const ['Goods counted and match the bilties', 'Load tied and covered (tarpaulin)', 'Weight within truck capacity', 'Driver has bilty copies and trip sheet', 'Truck papers and licence with driver'])
                Padding(padding: const EdgeInsets.symmetric(vertical: 2), child: Row(children: [_tick(), const SizedBox(width: 8), Expanded(child: Text(c, style: _td))])),
            ]),
          ),
          const SizedBox(width: 12),
          Expanded(child: _box('Remarks', [Text(text(l['notes'], ''), style: _td)])),
        ]),
      ),
      _signatures(const ['Loading in-charge', 'Driver signature', 'Gate / security']),
    ];
  }

  List<Widget> _tripSheet() {
    final l = load;
    final rows = active;
    final collect = rows.where((s) => s['payment_mode'] == 'to_pay').fold<double>(0, (s, x) => s + amount(x['freight_amount']));
    return [
      _head(collect > 0 ? 'Collect: Rs ${_amt(collect)}' : null, badgeColor: const Color(0xFFEF6C3B)),
      const SizedBox(height: 16),
      _truckDriver(),
      const SizedBox(height: 12),
      _grid([
        _info('From', text(l['origin_city'])),
        _info('Route', [text(l['origin_city']), ...stops].join(' → ')),
        _info('Left at', _dt(l['departed_at'] ?? l['planned_departure_at'])),
        _info('Odometer at start', amount(l['odometer_km']) > 0 ? '${_amt(l['odometer_km'])} km' : '________'),
      ], 4),
      const SizedBox(height: 20),
      const Text('DROP-OFF LIST', style: _h3),
      const SizedBox(height: 6),
      _table(
        const [('#', 1, TextAlign.center), ('Deliver to', 4, TextAlign.start), ('Address', 4, TextAlign.start), ('Bilty / goods', 4, TextAlign.start), ('Collect (PKR)', 3, TextAlign.end), ('Received by', 3, TextAlign.center)],
        [
          for (final (i, s) in rows.indexed)
            [
              Text('${i + 1}', style: _td),
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(text(s['consignee_name'], text(s['client_name'])), style: _td.copyWith(fontWeight: FontWeight.w700)),
                Text(text(s['consignee_phone'], text(s['client_phone'])), style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: _ink)),
              ]),
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Text(text(s['destination_city']), style: _td.copyWith(fontWeight: FontWeight.w700)), Text(text(s['destination_address']), style: _tdSub)]),
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(text(s['consignment_number']), style: _td.copyWith(fontWeight: FontWeight.w700)),
                Text('${text(s['cargo_description'], '')} · ${_amt(s['cargo_weight_tons'], 2)} t${amount(s['packages']) > 0 ? ' · ${s['packages']} nag' : ''}', style: _tdSub),
              ]),
              s['payment_mode'] == 'to_pay'
                  ? Text(_amt(s['freight_amount']), style: _td.copyWith(fontWeight: FontWeight.w900))
                  : Text(statusLabel('payment', s['payment_mode']).toUpperCase(), style: const TextStyle(fontSize: 9, fontWeight: FontWeight.w700, color: _muted)),
              const SizedBox(height: 20),
            ],
        ],
        foot: collect > 0
            ? [
                const Text(''),
                Text.rich(TextSpan(children: [
                  const TextSpan(text: 'Total cash to collect ', style: TextStyle(fontWeight: FontWeight.w900)),
                  TextSpan(text: '(${rupeesInWords(collect)})', style: const TextStyle(fontSize: 9, color: webBody)),
                ]), style: _td),
                const Text(''),
                const Text(''),
                Text(_amt(collect), style: _td.copyWith(fontWeight: FontWeight.w900)),
                const Text(''),
              ]
            : null,
      ),
      const SizedBox(height: 20),
      const Text('TRIP EXPENSES (FILL ON THE WAY)', style: _h3),
      const SizedBox(height: 6),
      _table(
        const [('Date', 2, TextAlign.start), ('Diesel / toll / food / other', 4, TextAlign.start), ('Place', 3, TextAlign.start), ('Amount (PKR)', 2, TextAlign.end)],
        [for (var i = 0; i < 6; i++) [for (var j = 0; j < 4; j++) const SizedBox(height: 12)]],
        headBg: const Color(0xFFF2F7F5),
        headStyle: const TextStyle(fontSize: 9, fontWeight: FontWeight.w700, color: _ink),
      ),
      const SizedBox(height: 12),
      _grid([
        _info('Odometer at end', '________'),
        _info('Advance given', amount(l['driver_advance']) > 0 ? 'Rs ${_amt(l['driver_advance'])}' : 'Rs ________'),
        _info('Office phone', text(l['company_phone'], '')),
      ], 3),
      if (text(l['notes'], '').isNotEmpty)
        Container(
          margin: const EdgeInsets.only(top: 12),
          padding: const EdgeInsets.all(10),
          decoration: BoxDecoration(color: const Color(0xFFF7FAF9), borderRadius: BorderRadius.circular(8)),
          child: Text.rich(TextSpan(style: _td, children: [const TextSpan(text: 'Remarks: ', style: TextStyle(fontWeight: FontWeight.w700)), TextSpan(text: text(l['notes']))])),
        ),
      _signatures(const ['Dispatcher', 'Driver signature']),
    ];
  }

  List<Widget> _challan() {
    final l = load;
    final expenses = records(l['expenses']);
    double sum(String s) => expenses.where((e) => e['status'] == s).fold(0.0, (a, e) => a + amount(e['amount']));
    final paid = sum('paid');
    final pending = sum('pending');
    final rejected = sum('rejected');
    final byCat = <String, double>{};
    for (final e in expenses.where((e) => e['status'] != 'rejected')) {
      byCat[text(e['category'], 'other')] = (byCat[text(e['category'], 'other')] ?? 0) + amount(e['amount']);
    }
    final liters = expenses.where((e) => e['category'] == 'fuel' && e['status'] != 'rejected').fold<num>(0, (s, e) => s + amount(e['liters']));
    String statusText(Object? s) => s == 'paid' ? 'Paid' : s == 'pending' ? 'Waiting for approval' : 'Rejected';
    final advance = amount(l['driver_advance']).toDouble();
    final spent = paid + pending;
    final balance = advance - spent;
    String d(Object? v) {
      final x = DateTime.tryParse(text(v, ''));
      return x == null ? '—' : DateFormat('dd MMM yyyy').format(x.toLocal());
    }

    return [
      _head(statusLabel('load', l['status'])),
      const SizedBox(height: 16),
      _grid([
        _info('Vehicle no.', text(l['registration_number'])),
        _info('Driver', '${text(l['driver_name'])} · ${text(l['driver_code'], '')}'),
        _info('Route', [text(l['origin_city']), ...stops].join(' → ')),
        _info('Trip dates', '${d(l['departed_at'] ?? l['planned_departure_at'])} – ${d(l['completed_at'])}'),
      ], 4),
      const SizedBox(height: 12),
      _grid([
        for (final (i, (k, v, c)) in [('Paid', paid, forest), ('Waiting for approval', pending, const Color(0xFFB45309)), ('Rejected', rejected, _faint), ('Total to settle', paid + pending, _ink)].indexed)
          Container(
            padding: const EdgeInsets.all(10),
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(8), border: Border.all(color: i == 3 ? forest : const Color(0xFFCFDCD7), width: i == 3 ? 2 : 1)),
            child: Column(children: [
              Text(k.toUpperCase(), textAlign: TextAlign.center, style: const TextStyle(fontSize: 8.5, fontWeight: FontWeight.w700, letterSpacing: .8, color: _muted)),
              const SizedBox(height: 2),
              Text('Rs ${_amt(v)}', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w900, color: c)),
            ]),
          ),
      ], 4),
      const SizedBox(height: 16),
      _table(
        const [('#', 1, TextAlign.center), ('Date', 3, TextAlign.start), ('Expense', 4, TextAlign.start), ('Paid to / place', 3, TextAlign.start), ('Slip / challan no.', 3, TextAlign.start), ('Entered / approved by', 3, TextAlign.start), ('Status', 2, TextAlign.start), ('Amount', 2, TextAlign.end)],
        expenses.isEmpty
            ? [
                [const Text(''), const Text(''), const Text('No expenses recorded for this trip.', style: TextStyle(fontSize: 11, color: _muted)), const Text(''), const Text(''), const Text(''), const Text(''), const Text('')],
              ]
            : [
                for (final (i, e) in expenses.indexed)
                  () {
                    final rej = e['status'] == 'rejected';
                    final st = _td.copyWith(color: rej ? _faint : _ink, decoration: rej ? TextDecoration.lineThrough : null);
                    return [
                      Text('${i + 1}', style: st),
                      Text(_dt(e['incurred_at']), style: st),
                      Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(catOf(e['category']).label, style: st.copyWith(fontWeight: FontWeight.w700)),
                        Text('${text(e['expense_number'], '')}${amount(e['liters']) > 0 ? ' · ${_amt(e['liters'])} L' : ''}', style: _tdSub),
                      ]),
                      Text(text(e['vendor']), style: st),
                      Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(text(e['receipt_number']), style: st),
                        if (amount(e['slip_count']) > 0) Text('${amount(e['slip_count']).toInt()} photo(s)', style: const TextStyle(fontSize: 9, fontWeight: FontWeight.w700, color: forest)),
                      ]),
                      Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(text(e['created_by_name']), style: st),
                        if (text(e['approved_by_name'], '').isNotEmpty) Text('✓ ${text(e['approved_by_name'])}', style: _tdSub),
                      ]),
                      Text(statusText(e['status']).toUpperCase(), style: TextStyle(fontSize: 9, fontWeight: FontWeight.w900, color: e['status'] == 'paid' ? forest : e['status'] == 'pending' ? const Color(0xFFB45309) : _faint)),
                      Text(_amt(e['amount']), style: st.copyWith(fontWeight: FontWeight.w700)),
                    ];
                  }(),
              ],
        foot: expenses.isEmpty
            ? null
            : [
                const Text(''),
                Text.rich(TextSpan(children: [
                  const TextSpan(text: 'Total (paid + waiting) ', style: TextStyle(fontWeight: FontWeight.w900)),
                  TextSpan(text: '(${rupeesInWords(paid + pending)})', style: const TextStyle(fontSize: 9, color: webBody)),
                ]), style: _td),
                const Text(''),
                const Text(''),
                const Text(''),
                const Text(''),
                const Text(''),
                Text(_amt(paid + pending), style: _td.copyWith(fontWeight: FontWeight.w900)),
              ],
      ),
      const SizedBox(height: 16),
      IntrinsicHeight(
        child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Expanded(
            child: _box('By type', [
              if (byCat.isEmpty) const Text('—', style: TextStyle(color: _muted)),
              for (final e in byCat.entries)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 3),
                  child: Row(children: [
                    Expanded(child: Text('${catOf(e.key).label}${e.key == 'fuel' && liters > 0 ? ' (${_amt(liters)} L)' : ''}', style: _td)),
                    Text('Rs ${_amt(e.value)}', style: _td.copyWith(fontWeight: FontWeight.w700)),
                  ]),
                ),
            ]),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: _box('Driver settlement', [
              for (final (i, (k, v)) in [
                ('Advance given to driver', advance > 0 ? 'Rs ${_amt(advance)}' : 'Rs ________'),
                ('Expenses (paid + waiting)', 'Rs ${_amt(spent)}'),
                (advance > 0 ? (balance >= 0 ? 'Driver returns to office' : 'Office pays driver') : 'Balance (return / pay)', advance > 0 ? 'Rs ${_amt(balance.abs())}' : 'Rs ________'),
              ].indexed)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 4),
                  child: Row(children: [
                    Expanded(child: Text(k, style: _td.copyWith(fontWeight: i == 2 && advance > 0 ? FontWeight.w900 : null, color: i == 2 && advance > 0 ? forest : null))),
                    Text(v, style: _td.copyWith(fontWeight: FontWeight.w700, color: i == 2 && advance > 0 ? forest : null)),
                  ]),
                ),
              if (text(l['driver_advance_by_name'], '').isNotEmpty)
                Text('Advance by ${text(l['driver_advance_by_name'])} · ${_dt(l['driver_advance_at'])}${text(l['driver_advance_note'], '').isNotEmpty ? ' · ${text(l['driver_advance_note'])}' : ''}', style: const TextStyle(fontSize: 9, color: _muted)),
            ]),
          ),
        ]),
      ),
      _signatures(const ['Driver signature', 'Prepared by', 'Approved by (accounts)']),
    ];
  }

  List<Widget> _summary() {
    final l = load;
    final rows = records(l['shipments']);
    final freight = active.fold<double>(0, (s, x) => s + amount(x['freight_amount']));
    final expenses = records(l['expenses']).where((e) => e['status'] != 'rejected').fold<double>(0, (s, e) => s + amount(e['amount']));
    final profit = freight - expenses;
    final missing = active.where((s) => amount(s['freight_amount']) <= 0).length;
    final left = DateTime.tryParse(text(l['departed_at'], ''));
    final done = DateTime.tryParse(text(l['completed_at'], ''));
    final hours = left != null && done != null ? math.max(0, done.difference(left).inMinutes) / 60 : null;
    final invoices = records(l['invoices']);
    Widget money3(String k, double v, Color color, {bool strong = false}) => Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(borderRadius: BorderRadius.circular(8), border: Border.all(color: strong ? (profit < 0 ? const Color(0xFFFB7185) : forest) : const Color(0xFFCFDCD7), width: strong ? 2 : 1)),
      child: Column(children: [
        Text(k.toUpperCase(), style: const TextStyle(fontSize: 9, fontWeight: FontWeight.w700, letterSpacing: .8, color: _muted)),
        const SizedBox(height: 4),
        Text('Rs ${_amt(v)}', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w900, color: color)),
      ]),
    );
    return [
      _head(statusLabel('load', l['status'])),
      const SizedBox(height: 16),
      _truckDriver(),
      const SizedBox(height: 12),
      _grid([
        _info('Route', [text(l['origin_city']), ...stops].join(' → ')),
        _info('Left at', _dt(l['departed_at'])),
        _info('Completed', _dt(l['completed_at'])),
        _info('Trip time', hours == null ? '—' : '${hours.floor()}h ${((hours % 1) * 60).round()}m'),
      ], 4),
      const SizedBox(height: 16),
      _grid([
        money3('Charges', freight, _ink),
        money3('Expenses', expenses, _orange),
        money3(profit < 0 ? 'Loss' : 'Profit', profit.abs(), profit < 0 ? const Color(0xFFE11D48) : forest, strong: true),
      ], 3),
      const SizedBox(height: 20),
      const Text('SHIPMENTS', style: _h3),
      const SizedBox(height: 6),
      _table(
        const [('Bilty', 3, TextAlign.start), ('Client', 4, TextAlign.start), ('To', 3, TextAlign.start), ('Weight', 2, TextAlign.center), ('Status', 3, TextAlign.start), ('Delivered', 3, TextAlign.start), ('Charges', 2, TextAlign.end)],
        [
          for (final s in rows)
            () {
              final c = s['status'] == 'cancelled';
              final st = _td.copyWith(color: c ? _faint : _ink, decoration: c ? TextDecoration.lineThrough : null);
              return [
                Text(text(s['consignment_number']), style: st.copyWith(fontWeight: FontWeight.w700)),
                Text(text(s['client_name']), style: st),
                Text(text(s['destination_city']), style: st),
                Text('${_amt(s['cargo_weight_tons'], 2)} t', style: st),
                Text(statusLabel('shipment', s['status']), style: st),
                Text(_dt(s['delivered_at']), style: st),
                amount(s['freight_amount']) > 0 || c
                    ? Text(_amt(s['freight_amount']), style: st.copyWith(fontWeight: FontWeight.w700))
                    : const Text('NOT ENTERED', style: TextStyle(fontSize: 9, fontWeight: FontWeight.w900, color: Color(0xFFC2531F))),
              ];
            }(),
        ],
      ),
      if (missing > 0)
        Container(
          margin: const EdgeInsets.only(top: 8),
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
          decoration: BoxDecoration(color: const Color(0xFFFFF6F0), borderRadius: BorderRadius.circular(8), border: Border.all(color: const Color(0xFFF3C9AD))),
          child: Text('Charges were not entered for $missing bilty, so the totals above are incomplete.', style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: Color(0xFF9A3D12))),
        ),
      const SizedBox(height: 20),
      const Text('TRIP EXPENSES', style: _h3),
      const SizedBox(height: 6),
      if (records(l['expenses']).isEmpty)
        Container(padding: const EdgeInsets.all(10), decoration: BoxDecoration(color: const Color(0xFFF7FAF9), borderRadius: BorderRadius.circular(8)), child: const Text('No expenses recorded for this trip.', style: TextStyle(fontSize: 11, color: _muted)))
      else
        _table(
          const [('Date', 2, TextAlign.start), ('Expense no.', 2, TextAlign.start), ('Type', 3, TextAlign.start), ('Paid to', 3, TextAlign.start), ('Status', 2, TextAlign.start), ('Amount', 2, TextAlign.end)],
          [
            for (final e in records(l['expenses']))
              () {
                final rej = e['status'] == 'rejected';
                final st = _td.copyWith(color: rej ? _faint : _ink, decoration: rej ? TextDecoration.lineThrough : null);
                final d = DateTime.tryParse(text(e['incurred_at'], ''));
                return [
                  Text(d == null ? '—' : DateFormat('dd MMM yyyy').format(d.toLocal()), style: st),
                  Text(text(e['expense_number']), style: st),
                  Text('${text(e['category'])}${amount(e['liters']) > 0 ? ' · ${_amt(e['liters'])} L' : ''}', style: st),
                  Text(text(e['vendor']), style: st),
                  Text(text(e['status']), style: st),
                  Text(_amt(e['amount']), style: st.copyWith(fontWeight: FontWeight.w700)),
                ];
              }(),
          ],
          headBg: const Color(0xFFF2F7F5),
          headStyle: const TextStyle(fontSize: 9, fontWeight: FontWeight.w700, color: _ink),
        ),
      if (invoices.isNotEmpty)
        Padding(
          padding: const EdgeInsets.only(top: 12),
          child: Text.rich(TextSpan(style: const TextStyle(fontSize: 11, color: webBody), children: [
            const TextSpan(text: 'Invoices: ', style: TextStyle(fontWeight: FontWeight.w700)),
            TextSpan(text: invoices.map((i) => '${text(i['invoice_number'])} (${text(i['client_name'])})').join(', ')),
          ])),
        ),
      _signatures(const ['Prepared by', 'Checked by', 'Driver signature']),
    ];
  }

  @override
  Widget build(BuildContext context) {
    final body = switch (kind) {
      'loading_slip' => _loadingSlip(),
      'trip_sheet' => _tripSheet(),
      'expense_challan' => _challan(),
      _ => _summary(),
    };
    return Container(
      color: const Color(0xFFE9EFEC),
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 860),
              child: Container(
                padding: const EdgeInsets.all(28),
                decoration: const BoxDecoration(color: Colors.white, boxShadow: [BoxShadow(color: Color(0x1F0F5448), blurRadius: 40, offset: Offset(0, 10))]),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: body),
              ),
            ),
          ),
        ],
      ),
    );
  }
}
