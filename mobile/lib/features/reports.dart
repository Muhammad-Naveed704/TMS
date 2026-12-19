import 'dart:io';
import 'dart:math' as math;

import 'package:file_selector/file_selector.dart';
import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';

import '../core/api.dart';
import '../ui/design.dart';
import '../ui/web_kit.dart';
import 'dashboard.dart' show Segmented, SelectChip;

// Business reports, built like the web page (components/fleetpulse/analytics-workspace.tsx):
// filter bar, four KPI cards, four charts, three report tables, a detail view and "Make report".

const _border = Color(0xFFDFE8E4);
const _green = Color(0xFF0F5448);
const _orange = Color(0xFFEF6C3B);
const _sky = Color(0xFF0EA5E9);
const _ink = Color(0xFF153D34);
const _sub = Color(0xFF789088);
const _axis = Color(0xFF87A098);
const _grid = Color(0xFFE9EFEC);

const _expenseTypes = {
  'fuel': ('Diesel / fuel', Color(0xFF0F766E)),
  'toll': ('Toll', Color(0xFFCA8A04)),
  'challan': ('Route challan', Color(0xFFDC2626)),
  'driver': ('Driver (food / allowance)', Color(0xFF4F46E5)),
  'maintenance': ('Maintenance / repair', Color(0xFFEA580C)),
  'parking': ('Parking', Color(0xFF7C3AED)),
  'insurance': ('Insurance', Color(0xFF0284C7)),
  'other': ('Other', Color(0xFF64748B)),
};
String _expenseLabel(Object? key) => _expenseTypes[key]?.$1 ?? readable(key);
Color _expenseColor(Object? key) => _expenseTypes[key]?.$2 ?? _expenseTypes['other']!.$2;

final _compact = NumberFormat.compact(locale: 'en');
final _plain = NumberFormat.decimalPattern('en_PK');

/// PKR 1.2M style above one lakh, full amount below (web pkr()).
String _pkr(Object? value, {bool compact = true}) {
  final v = amount(value);
  if (compact && v.abs() >= 100000) return 'PKR ${_compact.format(v)}';
  return 'PKR ${_plain.format(v.round())}';
}

String _num(Object? value, [int digits = 0]) => NumberFormat.decimalPatternDigits(locale: 'en_PK', decimalDigits: digits).format(amount(value));
String _pct(Object? value) => value == null ? '—' : '${_num(value, 1)}%';
double _share(Object? part, Object? total) => amount(total) > 0 ? 100 * amount(part) / amount(total) : 0;

num? _change(Object? current, Object? previous) {
  if (current == null || previous == null) return null;
  final a = amount(current), b = amount(previous);
  if (b == 0) return a == 0 ? 0 : 100;
  return ((a - b) / b.abs() * 1000).round() / 10;
}

String _iso(DateTime d) => DateFormat('yyyy-MM-dd').format(d);
DateTime _parse(String iso) => DateTime.parse('${iso}T12:00:00');

String bucketLabel(Object? iso, String grain) {
  final d = DateTime.tryParse('${text(iso, '')}T00:00:00Z');
  if (d == null) return '—';
  if (grain == 'month') return DateFormat("MMM ''yy").format(d);
  final label = DateFormat('dd MMM').format(d);
  return grain == 'week' ? 'Week $label' : label;
}

const _presets = [
  ('7d', '7 days', 'This week', 'day'),
  ('30d', '30 days', 'Recent sales', 'day'),
  ('90d', '90 days', 'Quarter', 'week'),
  ('12m', '12 months', 'Yearly view', 'month'),
  ('ytd', 'This year', 'Year to date', 'month'),
  ('all', 'All (2 years)', 'Full history', 'month'),
];

({String from, String to}) _presetRange(String key, String? minDate) {
  final now = DateTime.now();
  final to = _iso(now);
  String back(int days) => _iso(now.subtract(Duration(days: days)));
  return switch (key) {
    '7d' => (from: back(6), to: to),
    '30d' => (from: back(29), to: to),
    '90d' => (from: back(89), to: to),
    '12m' => (from: back(364), to: to),
    'ytd' => (from: '${now.year}-01-01', to: to),
    'all' => (from: minDate ?? back(729), to: to),
    _ => (from: back(89), to: to),
  };
}

/// Saves a CSV file (with a BOM so Excel reads Urdu names). Falls back to the clipboard.
Future<void> saveCsv(BuildContext context, String name, List<String> headers, List<List<Object?>> rows, String done) async {
  String cell(Object? v) => '"${'${v ?? ''}'.replaceAll('"', '""')}"';
  final csv = [headers.map(cell).join(','), for (final r in rows) r.map(cell).join(',')].join('\n');
  FileSaveLocation? location;
  try {
    location = await getSaveLocation(suggestedName: name, acceptedTypeGroups: const [XTypeGroup(label: 'CSV', extensions: ['csv'])]);
  } catch (_) {
    await Clipboard.setData(ClipboardData(text: csv));
    if (context.mounted) notify(context, 'Saving files is not available here. ${rows.length} rows copied as CSV.');
    return;
  }
  if (location == null) return;
  await File(location.path).writeAsString('﻿$csv');
  if (context.mounted) notify(context, done);
}

class ReportsScreen extends StatefulWidget {
  const ReportsScreen(this.api, {super.key});
  final FleetApi api;
  @override
  State<ReportsScreen> createState() => _ReportsScreenState();
}

class _ReportsScreenState extends State<ReportsScreen> {
  late ({String from, String to}) range = _presetRange('12m', null);
  String grain = 'month';
  String client = '', truckType = '', origin = '', destination = '';
  Json? data;
  String? error;
  bool loading = true;
  int generation = 0;

  @override
  void initState() {
    super.initState();
    load();
  }

  Map<String, String> get query => {
    'from': range.from,
    'to': range.to,
    'granularity': grain,
    if (client.isNotEmpty) 'client_id': client,
    if (truckType.isNotEmpty) 'vehicle_type': truckType,
    if (origin.isNotEmpty) 'origin': origin,
    if (destination.isNotEmpty) 'destination': destination,
  };

  Future<void> load() async {
    final version = ++generation;
    setState(() => loading = true);
    try {
      final result = await widget.api.getObject('/api/analytics', query);
      if (!mounted || version != generation) return;
      setState(() {
        data = result;
        error = null;
      });
    } catch (e) {
      if (!mounted || version != generation) return;
      final message = e is FleetApiError ? e.message : 'Could not load reports';
      setState(() => error = message);
      if (data != null) notify(context, message);
    } finally {
      if (mounted && version == generation) setState(() => loading = false);
    }
  }

  void set(VoidCallback change) {
    setState(change);
    load();
  }

  void reset() => set(() {
    range = _presetRange('12m', null);
    grain = 'month';
    client = truckType = origin = destination = '';
  });

  int get activeFilters => [client, truckType, origin, destination].where((v) => v.isNotEmpty).length;

  String get filterSummary {
    final clients = records(object(data?['options'])['clients']);
    final name = clients.where((c) => text(c['id'], '') == client).map((c) => text(c['name'])).firstOrNull;
    return [
      '${range.from} → ${range.to}',
      if (name != null) 'Client: $name',
      if (truckType.isNotEmpty) 'Truck: $truckType',
      if (origin.isNotEmpty) 'From: $origin',
      if (destination.isNotEmpty) 'To: $destination',
    ].join(' · ');
  }

  Future<void> exportSeries() async {
    final d = data;
    if (d == null) return;
    final g = text(object(d['range'])['granularity'], grain);
    final series = records(d['series']);
    await saveCsv(
      context,
      'fleetpulse-trend-${range.from}-to-${range.to}.csv',
      ['Period', 'Income (PKR)', 'Expenses (PKR)', 'Profit (PKR)', 'Shipments', 'Delivered'],
      [for (final r in series) ['${bucketLabel(r['bucket'], g)}${r['partial'] == true ? ' (not complete)' : ''}', r['revenue'], r['expenses'], r['profit'], r['shipments'], r['delivered']]],
      'Trend exported · ${series.length} rows downloaded as CSV',
    );
  }

  Future<void> pickRange() async {
    final minDate = text(object(data?['data_range'])['min'], '');
    final picked = await showDialog<(({String from, String to}), String?)>(
      context: context,
      builder: (context) => Dialog(
        insetPadding: const EdgeInsets.all(20),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 360),
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              const Padding(padding: EdgeInsets.fromLTRB(8, 4, 8, 8), child: Text('Date range', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: ink))),
              for (final (key, label, hint, g) in _presets)
                Builder(builder: (context) {
                  final r = _presetRange(key, minDate.isEmpty ? null : minDate);
                  final on = r.from == range.from && r.to == range.to;
                  return ListTile(
                    dense: true,
                    selected: on,
                    selectedTileColor: const Color(0xFFEDF7F4),
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                    title: Text(label, style: const TextStyle(fontWeight: FontWeight.w600)),
                    subtitle: Text(hint, style: const TextStyle(fontSize: 12, color: muted)),
                    trailing: on ? const Icon(Icons.check_rounded, color: forest, size: 18) : null,
                    onTap: () => Navigator.of(context).pop((r, g)),
                  );
                }),
              const Divider(),
              TextButton.icon(
                onPressed: () async {
                  final custom = await showDateRangePicker(
                    context: context,
                    firstDate: DateTime(2015),
                    lastDate: DateTime.now().add(const Duration(days: 365)),
                    initialDateRange: DateTimeRange(start: _parse(range.from), end: _parse(range.to)),
                  );
                  if (custom != null && context.mounted) Navigator.of(context).pop(((from: _iso(custom.start), to: _iso(custom.end)), null));
                },
                icon: const Icon(Icons.date_range_rounded),
                label: const Text('Custom range…'),
              ),
            ]),
          ),
        ),
      ),
    );
    if (picked == null) return;
    set(() {
      range = picked.$1;
      if (picked.$2 != null) grain = picked.$2!;
    });
  }

  void openDetail(String kind, Json row) {
    final d = data;
    if (d == null) return;
    final r = object(d['range']);
    pushPage<void>(context, 'Reports', ReportDetail(kind: kind, row: row, from: text(r['from'], range.from), to: text(r['to'], range.to), totalRevenue: object(d['kpis'])['revenue']));
  }

  @override
  Widget build(BuildContext context) {
    final d = data;
    if (d == null) {
      return error != null
          ? Center(child: Column(mainAxisSize: MainAxisSize.min, children: [Text(error!, style: const TextStyle(color: Color(0xFFBE123C))), const SizedBox(height: 12), OutlinedButton(onPressed: load, child: const Text('Try again'))]))
          : const Center(child: CircularProgressIndicator());
    }
    final k = object(d['kpis']);
    final p = object(d['previous']);
    final r = object(d['range']);
    final g = text(r['granularity'], grain);
    final series = records(d['series']);
    final options = object(d['options']);
    final partial = series.any((s) => s['partial'] == true);
    final partialNote = partial
        ? Padding(
            padding: const EdgeInsets.only(top: 8),
            child: Row(children: [
              Container(width: 10, height: 10, decoration: BoxDecoration(color: _green.withValues(alpha: .45), borderRadius: BorderRadius.circular(2))),
              const SizedBox(width: 6),
              Expanded(child: Text('Lighter bars: that $g is only partly inside the dates you picked, so it is not complete.', style: const TextStyle(fontSize: 11, color: Color(0xFF6B8780)))),
            ]),
          )
        : null;

    Widget gap(List<Widget> children, {double breakpoint = 1280, List<int> flex = const [1, 1]}) => LayoutBuilder(builder: (context, box) {
      if (box.maxWidth < breakpoint) return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [for (final (i, c) in children.indexed) ...[if (i > 0) const SizedBox(height: 20), c]]);
      return IntrinsicHeight(
        child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [for (final (i, c) in children.indexed) ...[if (i > 0) const SizedBox(width: 20), Expanded(flex: flex[i], child: c)]]),
      );
    });

    return WebPage(
      onRefresh: load,
      children: [
        _filterBar(options, d),
        AnimatedOpacity(
          duration: const Duration(milliseconds: 200),
          opacity: loading ? .6 : 1,
          child: ResponsiveGrid(minWidth: 240, maxColumns: 4, children: [
            _Kpi(featured: true, label: 'Transport income', value: _pkr(k['revenue']), delta: _change(k['revenue'], p['revenue']), note: 'From ${_num(k['delivered'])} deliveries · ${_num(k['tonnage'])} t delivered', icon: Icons.trending_up_rounded),
            _Kpi(label: 'Expenses', value: _pkr(k['expenses']), delta: _change(k['expenses'], p['expenses']), lowerIsBetter: true, note: '${_pkr(k['cost_per_load'])} trip cost per load (trip expenses only)', icon: Icons.account_balance_wallet_outlined),
            _Kpi(label: 'Profit', value: _pkr(k['profit']), delta: _change(k['profit'], p['profit']), note: 'Profit ${_pct(k['margin'])} of income (before: ${_pct(p['margin'])})', icon: Icons.bar_chart_rounded),
            _Kpi(label: 'On-time delivery', value: _pct(k['on_time_rate']), delta: _change(k['on_time_rate'], p['on_time_rate']), note: '${_num(k['delivered'])} delivered in this period', icon: Icons.schedule_rounded),
          ]),
        ),
        gap(flex: const [155, 85], [
          _Panel(
            title: 'Income, expenses & profit',
            subtitle: 'Per $g · income by delivery date, expenses by expense date · $filterSummary',
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              _ChartBox(height: 320, empty: !series.any((s) => amount(s['revenue']) != 0 || amount(s['expenses']) != 0), child: _MoneyChart(series: series, grain: g)),
              ?partialNote,
            ]),
          ),
          _Panel(title: 'Expenses by type', subtitle: 'Share of each expense type', child: _ExpenseBreakdown(records(d['expense_breakdown']))),
        ]),
        gap([
          _Panel(
            title: 'Number of shipments',
            subtitle: 'Booked (by booking date) vs delivered (by delivery date) per $g',
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              _ChartBox(height: 260, empty: !series.any((s) => amount(s['shipments']) != 0 || amount(s['delivered']) != 0), child: _CountChart(series: series, grain: g)),
              ?partialNote,
            ]),
          ),
          _Panel(title: 'Top routes', subtitle: 'Income from deliveries, by route (from → to)', child: _ChartBox(height: 260, empty: records(d['corridors']).isEmpty, child: _RouteBars(records(d['corridors'])))),
        ]),
        _PagedTable(
          title: 'Income by customer',
          icon: Icons.layers_outlined,
          rows: records(d['clients']),
          searchLabel: 'Search customers',
          matches: (row, q) => [row['name'], row['code']].any((v) => text(v, '').toLowerCase().contains(q)),
          onOpen: (row) => openDetail('customer', row),
          columns: [
            _Col('Client', 22, (r) => _two(text(r['name']), text(r['code']))),
            _Col('Booked', 10, (r) => Text(_num(r['shipments']))),
            _Col('Delivered (tons)', 13, (r) => Text('${_num(r['tonnage'])} t')),
            _Col('Income', 14, (r) => Text(_pkr(r['revenue']), style: const TextStyle(fontWeight: FontWeight.w700, color: _ink))),
            _Col('Share', 18, (r) => _Meter(_share(r['revenue'], k['revenue']))),
            _Col('Balance due (today)', 15, (r) {
              final high = amount(r['outstanding']) > amount(r['credit_limit']) * .5;
              return Text(_pkr(r['outstanding']), style: TextStyle(fontWeight: high ? FontWeight.w700 : FontWeight.w400, color: high ? const Color(0xFFDF5D2D) : null));
            }),
          ],
        ),
        _PagedTable(
          title: 'Truck report',
          subtitle: 'Income, cost and busy days (days on trip out of all days)',
          icon: Icons.local_shipping_outlined,
          rows: records(d['vehicles']),
          onOpen: (row) => openDetail('truck', row),
          columns: [
            _Col('Vehicle', 22, (r) => _two(text(r['registration_number']), '${text(r['make'], '')} ${text(r['model'], '')} · ${text(r['vehicle_type'], '')}')),
            _Col('Loads', 9, (r) => Text(_num(r['loads'])), right: true),
            _Col('Income', 14, (r) => Text(_pkr(r['revenue'])), right: true),
            _Col('Expenses', 14, (r) => Text(_pkr(r['expenses'])), right: true),
            _Col('Profit', 14, (r) => Text(_pkr(r['profit']), style: TextStyle(fontWeight: FontWeight.w700, color: amount(r['profit']) < 0 ? const Color(0xFFE11D48) : _ink)), right: true),
            _Col('Busy days %', 18, (r) => _Meter(amount(r['utilization']).toDouble())),
          ],
        ),
        _PagedTable(
          title: 'Driver report',
          subtitle: 'Trips, on-time, safety and accidents in the period',
          icon: Icons.inventory_2_outlined,
          rows: records(d['drivers']),
          onOpen: (row) => openDetail('driver', row),
          columns: [
            _Col('Driver', 22, (r) => _two(text(r['name']), '${text(r['employee_code'], '')} · ${statusLabel('driver', r['status'])}')),
            _Col('Loads', 9, (r) => Text(_num(r['loads'])), right: true),
            _Col('Income', 14, (r) => Text(_pkr(r['revenue'])), right: true),
            _Col('On-time', 18, (r) => r['on_time_rate'] == null ? const Text('No deliveries', style: TextStyle(fontSize: 12, color: Color(0xFF8BA099))) : _Meter(amount(r['on_time_rate']).toDouble(), warnBelow: 75)),
            _Col('Safety score', 18, (r) => _Meter(amount(r['safety_score']).toDouble(), warnBelow: 85)),
            _Col('Accidents', 10, (r) => Text('${r['incidents'] ?? 0}', style: TextStyle(fontWeight: amount(r['incidents']) > 0 ? FontWeight.w700 : FontWeight.w400, color: amount(r['incidents']) > 0 ? const Color(0xFFDF5D2D) : const Color(0xFF8BA099))), right: true),
          ],
        ),
      ],
    );
  }

  Widget _filterBar(Json options, Json d) {
    final r = object(d['range']);
    final previous = object(r['previous']);
    Map<String, String> list(Object? v, [String Function(String)? label]) => {for (final s in (v is List ? v : const [])) '$s': label == null ? '$s' : label('$s')};
    final ghost = OutlinedButton.styleFrom(
      foregroundColor: const Color(0xFF45665D),
      minimumSize: const Size(0, 36),
      padding: const EdgeInsets.symmetric(horizontal: 12),
      side: const BorderSide(color: line),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 14, fontWeight: FontWeight.w600),
    );
    return WebCard(
      borderColor: line,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: webDivider))),
          child: Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, spacing: 8, runSpacing: 8, children: [
            Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
              InkWell(
                onTap: pickRange,
                borderRadius: BorderRadius.circular(12),
                child: Container(
                  height: 36,
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12), border: Border.all(color: line)),
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    const Icon(Icons.calendar_month_outlined, size: 16, color: Color(0xFF334155)),
                    const SizedBox(width: 8),
                    Text('${DateFormat('MMM d, yyyy').format(_parse(range.from))} – ${DateFormat('MMM d, yyyy').format(_parse(range.to))}', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Color(0xFF334155))),
                    const SizedBox(width: 6),
                    const Icon(Icons.expand_more_rounded, size: 16, color: slate),
                  ]),
                ),
              ),
              Segmented(small: true, value: grain, options: const {'day': 'Day', 'week': 'Week', 'month': 'Month'}, onChanged: (v) => set(() => grain = v)),
            ]),
            Wrap(spacing: 8, runSpacing: 8, children: [
              SizedBox(
                width: 36,
                height: 36,
                child: OutlinedButton(
                  style: ghost.copyWith(padding: const WidgetStatePropertyAll(EdgeInsets.zero)),
                  onPressed: load,
                  child: Tooltip(message: 'Refresh', child: loading ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.refresh_rounded, size: 16)),
                ),
              ),
              OutlinedButton.icon(style: ghost, onPressed: exportSeries, icon: const Icon(Icons.download_rounded, size: 16), label: const Text('Export')),
              FilledButton.icon(
                style: FilledButton.styleFrom(
                  backgroundColor: const Color(0xFFCE4C20),
                  minimumSize: const Size(0, 36),
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                  textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 14, fontWeight: FontWeight.w600),
                ),
                onPressed: () => showDialog<void>(context: context, builder: (_) => _ReportDialog(data: d, summary: filterSummary)),
                icon: const Icon(Icons.auto_awesome_rounded, size: 16),
                label: const Text('Make report'),
              ),
            ]),
          ]),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          child: Wrap(spacing: 6, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
            SelectChip(value: client, placeholder: 'All clients', options: {for (final c in records(options['clients'])) text(c['id'], ''): text(c['name'])}, onChanged: (v) => set(() => client = v)),
            SelectChip(value: truckType, placeholder: 'All truck types', options: list(options['vehicle_types']), onChanged: (v) => set(() => truckType = v)),
            SelectChip(value: origin, placeholder: 'All from-cities', options: list(options['origins'], (c) => 'From $c'), onChanged: (v) => set(() => origin = v)),
            SelectChip(value: destination, placeholder: 'All to-cities', options: list(options['destinations'], (c) => 'To $c'), onChanged: (v) => set(() => destination = v)),
            TextButton.icon(
              style: TextButton.styleFrom(foregroundColor: const Color(0xFFB7411B), minimumSize: const Size(0, 36), padding: const EdgeInsets.symmetric(horizontal: 8), textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 12, fontWeight: FontWeight.w700)),
              onPressed: reset,
              icon: const Icon(Icons.restart_alt_rounded, size: 14),
              label: Text(activeFilters > 0 ? 'Reset ($activeFilters)' : 'Reset'),
            ),
            if (previous.isNotEmpty)
              Text('Compared with ${text(previous['from'])} → ${text(previous['to'])} (${text(r['days'])} days)', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: Color(0xFF52736A))),
          ]),
        ),
      ]),
    );
  }
}

Widget _two(String title, String subtitle) => Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
  Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontWeight: FontWeight.w700, color: _ink)),
  Text(subtitle.trim(), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: Color(0xFF52736A))),
]);

// ---------------------------------------------------------------- pieces

class _Kpi extends StatelessWidget {
  const _Kpi({required this.label, required this.value, required this.delta, required this.note, required this.icon, this.featured = false, this.lowerIsBetter = false});
  final String label, value, note;
  final num? delta;
  final IconData icon;
  final bool featured, lowerIsBetter;
  @override
  Widget build(BuildContext context) {
    final good = delta == null || (lowerIsBetter ? delta! <= 0 : delta! >= 0);
    final fg = featured ? Colors.white : const Color(0xFF10211D);
    return Container(
      constraints: const BoxConstraints(minHeight: 180),
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(
        gradient: featured ? const LinearGradient(colors: [Color(0xFFFF8151), Color(0xFFE95B28)], begin: Alignment.topLeft, end: Alignment.bottomRight) : null,
        color: featured ? null : Colors.white,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: featured ? const Color(0xFFEF7040) : _border),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(color: featured ? Colors.white.withValues(alpha: .2) : const Color(0xFFEDF7F4), borderRadius: BorderRadius.circular(12)),
            child: Icon(icon, size: 20, color: featured ? Colors.white : _green),
          ),
          const Spacer(),
          if (delta != null)
            Tooltip(
              message: 'compared with before',
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                decoration: BoxDecoration(
                  color: featured ? Colors.white.withValues(alpha: .2) : good ? const Color(0xFFECFDF5) : const Color(0xFFFFF1F2),
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  Icon(delta! >= 0 ? Icons.north_east_rounded : Icons.south_east_rounded, size: 13, color: featured ? Colors.white : good ? emerald : const Color(0xFFBE123C)),
                  const SizedBox(width: 3),
                  Text('${delta! > 0 ? '+' : ''}${_num(delta, 1)}%', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: featured ? Colors.white : good ? emerald : const Color(0xFFBE123C))),
                ]),
              ),
            ),
        ]),
        const SizedBox(height: 20),
        Text(label, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: featured ? const Color(0xFFFFF7ED) : const Color(0xFF698078))),
        const SizedBox(height: 4),
        FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(value, style: TextStyle(fontSize: 28, fontWeight: FontWeight.w600, letterSpacing: -1.2, color: fg, fontFeatures: const [FontFeature.tabularFigures()]))),
        const SizedBox(height: 8),
        Text(note, style: TextStyle(fontSize: 12, height: 1.35, color: featured ? const Color(0xFFFFF7ED).withValues(alpha: .85) : const Color(0xFF91A29D))),
      ]),
    );
  }
}

class _Panel extends StatelessWidget {
  const _Panel({required this.title, required this.child, this.subtitle});
  final String title;
  final String? subtitle;
  final Widget child;
  @override
  Widget build(BuildContext context) => WebCard(
    borderColor: _border,
    radius: 20,
    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Container(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
        decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: webDivider))),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: _ink)),
          if (subtitle != null) ...[const SizedBox(height: 4), Text(subtitle!, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: _sub))],
        ]),
      ),
      Padding(padding: const EdgeInsets.all(16), child: child),
    ]),
  );
}

class _ChartBox extends StatelessWidget {
  const _ChartBox({required this.height, required this.empty, required this.child});
  final double height;
  final bool empty;
  final Widget child;
  @override
  Widget build(BuildContext context) => SizedBox(
    height: height,
    child: empty
        ? Container(
            alignment: Alignment.center,
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0xFFCFDCD7))),
            child: const Text('No data for the selected period and filters', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF8BA099))),
          )
        : child,
  );
}

Widget _legendDot(Color color, String label, {bool line = false}) => Row(mainAxisSize: MainAxisSize.min, children: [
  line
      ? Container(width: 14, height: 2, color: color)
      : Container(width: 10, height: 10, decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(2))),
  const SizedBox(width: 5),
  Text(label, style: const TextStyle(fontSize: 11, color: Color(0xFF46675E))),
]);

String _axisMoney(double v) => _compact.format(v);

const _tooltipStyle = TextStyle(fontFamily: fontFamily, fontSize: 12, fontWeight: FontWeight.w600);

/// Income and expense bars with the profit line on top (web ComposedChart).
class _MoneyChart extends StatelessWidget {
  const _MoneyChart({required this.series, required this.grain});
  final List<Json> series;
  final String grain;
  @override
  Widget build(BuildContext context) {
    final n = series.length;
    final values = [for (final s in series) ...[amount(s['revenue']), amount(s['expenses']), amount(s['profit'])]].map((v) => v.toDouble());
    final top = values.fold<double>(0, math.max);
    final bottom = values.fold<double>(0, math.min);
    final maxY = top <= 0 ? 1.0 : top * 1.12;
    final minY = bottom < 0 ? bottom * 1.12 : 0.0;
    const left = 56.0, below = 26.0;
    return LayoutBuilder(builder: (context, box) {
      final stride = math.max(1, (n / ((box.maxWidth - left) / 64)).ceil());
      Widget bottomTitle(double value, TitleMeta meta) {
        final i = value.round();
        if (i < 0 || i >= n || i % stride != 0 || (value - i).abs() > .01) return const SizedBox.shrink();
        return Padding(padding: const EdgeInsets.only(top: 8), child: Text(bucketLabel(series[i]['bucket'], grain), style: const TextStyle(fontSize: 10, color: _axis)));
      }

      final titles = FlTitlesData(
        topTitles: const AxisTitles(),
        rightTitles: const AxisTitles(),
        leftTitles: AxisTitles(sideTitles: SideTitles(showTitles: true, reservedSize: left, getTitlesWidget: (v, meta) => v == meta.max || v == meta.min && v != 0 ? const SizedBox.shrink() : Text(_axisMoney(v), style: const TextStyle(fontSize: 10, color: _axis)))),
        bottomTitles: AxisTitles(sideTitles: SideTitles(showTitles: true, reservedSize: below, getTitlesWidget: bottomTitle)),
      );
      final rod = math.min(14.0, math.max(3.0, (box.maxWidth - left) / math.max(n, 1) * .28));
      return Column(children: [
        Expanded(
          child: Stack(children: [
            BarChart(BarChartData(
              minY: minY,
              maxY: maxY,
              alignment: BarChartAlignment.spaceAround,
              borderData: FlBorderData(show: false),
              gridData: FlGridData(drawVerticalLine: false, getDrawingHorizontalLine: (_) => const FlLine(color: _grid, strokeWidth: 1, dashArray: [4, 5])),
              titlesData: titles,
              barTouchData: BarTouchData(
                touchTooltipData: BarTouchTooltipData(
                  fitInsideHorizontally: true,
                  fitInsideVertically: true,
                  getTooltipColor: (_) => Colors.white,
                  tooltipBorder: const BorderSide(color: _border),
                  tooltipBorderRadius: BorderRadius.circular(12),
                  tooltipPadding: const EdgeInsets.all(10),
                  getTooltipItem: (group, _, rodData, rodIndex) {
                    if (rodIndex != 0) return null;
                    final s = series[group.x];
                    return BarTooltipItem('${bucketLabel(s['bucket'], grain)}\n', _tooltipStyle.copyWith(color: const Color(0xFF123F36)), textAlign: TextAlign.left, children: [
                      TextSpan(text: 'Income: ${_pkr(s['revenue'], compact: false)}\n', style: _tooltipStyle.copyWith(color: _green)),
                      TextSpan(text: 'Expenses: ${_pkr(s['expenses'], compact: false)}\n', style: _tooltipStyle.copyWith(color: _orange)),
                      TextSpan(text: 'Profit: ${_pkr(s['profit'], compact: false)}', style: _tooltipStyle.copyWith(color: _sky)),
                    ]);
                  },
                ),
              ),
              barGroups: [
                for (final (i, s) in series.indexed)
                  BarChartGroupData(x: i, barsSpace: 3, barRods: [
                    BarChartRodData(toY: amount(s['revenue']).toDouble(), width: rod, color: _green.withValues(alpha: s['partial'] == true ? .45 : 1), borderRadius: const BorderRadius.vertical(top: Radius.circular(4))),
                    BarChartRodData(toY: amount(s['expenses']).toDouble(), width: rod, color: _orange.withValues(alpha: s['partial'] == true ? .45 : 1), borderRadius: const BorderRadius.vertical(top: Radius.circular(4))),
                  ]),
              ],
            )),
            IgnorePointer(
              child: LineChart(LineChartData(
                minX: -.5,
                maxX: n - .5,
                minY: minY,
                maxY: maxY,
                borderData: FlBorderData(show: false),
                gridData: const FlGridData(show: false),
                lineTouchData: const LineTouchData(enabled: false),
                titlesData: FlTitlesData(
                  topTitles: const AxisTitles(),
                  rightTitles: const AxisTitles(),
                  leftTitles: AxisTitles(sideTitles: SideTitles(showTitles: true, reservedSize: left, getTitlesWidget: (_, _) => const SizedBox.shrink())),
                  bottomTitles: AxisTitles(sideTitles: SideTitles(showTitles: true, reservedSize: below, getTitlesWidget: (_, _) => const SizedBox.shrink())),
                ),
                lineBarsData: [
                  LineChartBarData(
                    spots: [for (final (i, s) in series.indexed) FlSpot(i.toDouble(), amount(s['profit']).toDouble())],
                    color: _sky,
                    barWidth: 2,
                    dotData: FlDotData(getDotPainter: (_, _, _, _) => FlDotCirclePainter(radius: 3, color: Colors.white, strokeColor: _sky, strokeWidth: 2)),
                  ),
                ],
              )),
            ),
          ]),
        ),
        const SizedBox(height: 8),
        Wrap(spacing: 16, children: [_legendDot(_green, 'Income'), _legendDot(_orange, 'Expenses'), _legendDot(_sky, 'Profit', line: true)]),
      ]);
    });
  }
}

class _CountChart extends StatelessWidget {
  const _CountChart({required this.series, required this.grain});
  final List<Json> series;
  final String grain;
  @override
  Widget build(BuildContext context) {
    final n = series.length;
    final top = [for (final s in series) ...[amount(s['shipments']), amount(s['delivered'])]].fold<num>(0, math.max).toDouble();
    return LayoutBuilder(builder: (context, box) {
      final stride = math.max(1, (n / ((box.maxWidth - 36) / 64)).ceil());
      final rod = math.min(11.0, math.max(3.0, (box.maxWidth - 36) / math.max(n, 1) * .26));
      return Column(children: [
        Expanded(
          child: BarChart(BarChartData(
            minY: 0,
            maxY: top <= 0 ? 1 : (top * 1.15).ceilToDouble(),
            alignment: BarChartAlignment.spaceAround,
            borderData: FlBorderData(show: false),
            gridData: FlGridData(drawVerticalLine: false, getDrawingHorizontalLine: (_) => const FlLine(color: _grid, strokeWidth: 1, dashArray: [4, 5])),
            titlesData: FlTitlesData(
              topTitles: const AxisTitles(),
              rightTitles: const AxisTitles(),
              leftTitles: AxisTitles(sideTitles: SideTitles(showTitles: true, reservedSize: 36, getTitlesWidget: (v, meta) => v == meta.max || v != v.roundToDouble() ? const SizedBox.shrink() : Text(v.toStringAsFixed(0), style: const TextStyle(fontSize: 10, color: _axis)))),
              bottomTitles: AxisTitles(sideTitles: SideTitles(showTitles: true, reservedSize: 26, getTitlesWidget: (v, _) {
                final i = v.round();
                if (i < 0 || i >= n || i % stride != 0) return const SizedBox.shrink();
                return Padding(padding: const EdgeInsets.only(top: 8), child: Text(bucketLabel(series[i]['bucket'], grain), style: const TextStyle(fontSize: 10, color: _axis)));
              })),
            ),
            barTouchData: BarTouchData(
              touchTooltipData: BarTouchTooltipData(
                fitInsideHorizontally: true,
                fitInsideVertically: true,
                getTooltipColor: (_) => Colors.white,
                tooltipBorder: const BorderSide(color: _border),
                tooltipBorderRadius: BorderRadius.circular(12),
                getTooltipItem: (group, _, _, rodIndex) {
                  if (rodIndex != 0) return null;
                  final s = series[group.x];
                  return BarTooltipItem('${bucketLabel(s['bucket'], grain)}\n', _tooltipStyle.copyWith(color: const Color(0xFF123F36)), textAlign: TextAlign.left, children: [
                    TextSpan(text: 'Booked: ${_num(s['shipments'])}\n', style: _tooltipStyle.copyWith(color: _green)),
                    TextSpan(text: 'Delivered: ${_num(s['delivered'])}', style: _tooltipStyle.copyWith(color: _orange)),
                  ]);
                },
              ),
            ),
            barGroups: [
              for (final (i, s) in series.indexed)
                BarChartGroupData(x: i, barsSpace: 2, barRods: [
                  BarChartRodData(toY: amount(s['shipments']).toDouble(), width: rod, color: _green.withValues(alpha: s['partial'] == true ? .45 : 1), borderRadius: const BorderRadius.vertical(top: Radius.circular(4))),
                  BarChartRodData(toY: amount(s['delivered']).toDouble(), width: rod, color: _orange.withValues(alpha: s['partial'] == true ? .45 : 1), borderRadius: const BorderRadius.vertical(top: Radius.circular(4))),
                ]),
            ],
          )),
        ),
        const SizedBox(height: 8),
        Wrap(spacing: 16, children: [_legendDot(_green, 'Booked'), _legendDot(_orange, 'Delivered')]),
      ]);
    });
  }
}

/// Horizontal bars for the eight best routes.
class _RouteBars extends StatelessWidget {
  const _RouteBars(this.corridors);
  final List<Json> corridors;
  @override
  Widget build(BuildContext context) {
    final rows = corridors.take(8).toList();
    final top = rows.map((r) => amount(r['revenue']).toDouble()).fold<double>(0, math.max);
    return Column(mainAxisAlignment: MainAxisAlignment.spaceEvenly, children: [
      for (final r in rows)
        Tooltip(
          message: 'Income: ${_pkr(r['revenue'], compact: false)} · ${_num(r['delivered'])} delivered',
          child: Row(children: [
            SizedBox(
              width: 128,
              child: Text('${text(r['origin_city'])} → ${text(r['destination_city'])}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: Color(0xFF46675E))),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: LayoutBuilder(builder: (context, box) {
                final w = top <= 0 ? 0.0 : box.maxWidth * .82 * amount(r['revenue']) / top;
                return Row(children: [
                  Container(width: math.max(2, w), height: 18, decoration: const BoxDecoration(color: _green, borderRadius: BorderRadius.horizontal(right: Radius.circular(5)))),
                  const SizedBox(width: 6),
                  Flexible(child: Text(_axisMoney(amount(r['revenue']).toDouble()), maxLines: 1, style: const TextStyle(fontSize: 10, color: _axis))),
                ]);
              }),
            ),
          ]),
        ),
    ]);
  }
}

class _ExpenseBreakdown extends StatelessWidget {
  const _ExpenseBreakdown(this.rows);
  final List<Json> rows;
  @override
  Widget build(BuildContext context) {
    final total = rows.fold<num>(0, (s, e) => s + amount(e['amount']));
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      _ChartBox(
        height: 220,
        empty: rows.isEmpty,
        child: PieChart(PieChartData(
          sectionsSpace: 2,
          centerSpaceRadius: 58,
          startDegreeOffset: -90,
          sections: [
            for (final e in rows)
              PieChartSectionData(value: amount(e['amount']).toDouble(), color: _expenseColor(e['category']), radius: 38, showTitle: false),
          ],
        )),
      ),
      const SizedBox(height: 12),
      for (final e in rows) ...[
        Builder(builder: (context) {
          final share = total > 0 ? amount(e['amount']) / total * 100 : 0;
          final color = _expenseColor(e['category']);
          return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(children: [
              Container(width: 10, height: 10, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
              const SizedBox(width: 8),
              Expanded(
                child: Text.rich(
                  TextSpan(text: _expenseLabel(e['category']), children: [TextSpan(text: ' · ${e['count'] ?? 0}', style: const TextStyle(fontWeight: FontWeight.w500, color: Color(0xFF8BA099)))]),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF46675E)),
                ),
              ),
              Text('${_pkr(e['amount'])} · ${_num(share, 1)}%', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF46675E))),
            ]),
            const SizedBox(height: 4),
            ClipRRect(
              borderRadius: BorderRadius.circular(4),
              child: LinearProgressIndicator(value: share / 100, minHeight: 6, color: color, backgroundColor: const Color(0xFFEDF3F1)),
            ),
          ]);
        }),
        const SizedBox(height: 8),
      ],
    ]);
  }
}

class _Meter extends StatelessWidget {
  const _Meter(this.value, {this.warnBelow});
  final double value;
  final double? warnBelow;
  @override
  Widget build(BuildContext context) {
    final v = value.clamp(0, 100).toDouble();
    final warn = warnBelow != null && v < warnBelow!;
    return Row(children: [
      Expanded(
        child: Container(
          height: 8,
          clipBehavior: Clip.antiAlias,
          decoration: BoxDecoration(color: const Color(0xFFEDF3F1), borderRadius: BorderRadius.circular(8)),
          child: FractionallySizedBox(
            alignment: Alignment.centerLeft,
            widthFactor: v / 100,
            child: Container(
              decoration: BoxDecoration(
                color: warn ? _orange : null,
                gradient: warn ? null : const LinearGradient(colors: [_green, Color(0xFF3CA58D)]),
                borderRadius: BorderRadius.circular(8),
              ),
            ),
          ),
        ),
      ),
      SizedBox(width: 48, child: Text('${_num(v, 1)}%', textAlign: TextAlign.end, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: warn ? const Color(0xFFDF5D2D) : const Color(0xFF54736B)))),
    ]);
  }
}

class _Col {
  const _Col(this.label, this.flex, this.cell, {this.right = false});
  final String label;
  final int flex;
  final Widget Function(Json) cell;
  final bool right;
}

/// Report table that shows ten rows and adds ten more as you scroll (web PagedTable).
class _PagedTable extends StatefulWidget {
  const _PagedTable({required this.title, required this.icon, required this.rows, required this.columns, this.subtitle, this.searchLabel, this.matches, this.onOpen});
  final String title;
  final String? subtitle;
  final IconData icon;
  final List<Json> rows;
  final List<_Col> columns;
  final String? searchLabel;
  final bool Function(Json, String)? matches;
  final ValueChanged<Json>? onOpen;
  @override
  State<_PagedTable> createState() => _PagedTableState();
}

class _PagedTableState extends State<_PagedTable> {
  int limit = 10;
  String term = '';

  @override
  void didUpdateWidget(covariant _PagedTable old) {
    super.didUpdateWidget(old);
    if (!identical(old.rows, widget.rows)) limit = 10;
  }

  @override
  Widget build(BuildContext context) {
    final q = term.trim().toLowerCase();
    final rows = widget.matches != null && q.isNotEmpty ? widget.rows.where((r) => widget.matches!(r, q)).toList() : widget.rows;
    final visible = math.min(limit, rows.length);
    final more = visible < rows.length;
    void showMore() {
      if (more) setState(() => limit = math.min(limit + 10, rows.length));
    }

    final searchable = widget.searchLabel != null;
    final head = searchable
        ? const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF52736A))
        : const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, letterSpacing: .9, color: Color(0xFF89A099));
    Widget cell(_Col c, Widget child) => Expanded(
      flex: c.flex,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
        child: Align(alignment: c.right ? Alignment.centerRight : Alignment.centerLeft, child: child),
      ),
    );
    return WebCard(
      borderColor: _border,
      radius: 20,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: webDivider))),
          child: Wrap(spacing: 16, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
            Row(mainAxisSize: MainAxisSize.min, children: [
              IconTile(widget.icon, size: 36, bg: const Color(0xFFEDF7F4), fg: _green),
              const SizedBox(width: 12),
              Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                Text(widget.title, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: _ink)),
                if (widget.subtitle != null) Text(widget.subtitle!, style: const TextStyle(fontSize: 12, color: _sub)),
              ]),
            ]),
            if (searchable)
              SizedBox(
                width: 256,
                height: 36,
                child: TextField(
                  onChanged: (v) => setState(() {
                    term = v;
                    limit = 10;
                  }),
                  style: const TextStyle(fontSize: 14, color: _ink),
                  decoration: InputDecoration(
                    hintText: widget.searchLabel,
                    hintStyle: const TextStyle(fontSize: 14, color: Color(0xFF52736A)),
                    prefixIcon: const Icon(Icons.search_rounded, size: 16, color: Color(0xFF52736A)),
                    filled: true,
                    fillColor: const Color(0xFFF7FAF9),
                    contentPadding: EdgeInsets.zero,
                    enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: const BorderSide(color: line)),
                    focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: const BorderSide(color: Color(0xFF66A595))),
                  ),
                ),
              ),
          ]),
        ),
        LayoutBuilder(builder: (context, box) {
          final width = math.max(860.0, box.maxWidth);
          return SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: SizedBox(
              width: width,
              child: Column(children: [
                Container(
                  color: searchable ? const Color(0xFFF3F8F6) : const Color(0xFFF7FAF9),
                  child: Row(children: [for (final c in widget.columns) cell(c, Text(searchable ? c.label : c.label.toUpperCase(), style: head))]),
                ),
                if (rows.isEmpty)
                  const Padding(padding: EdgeInsets.symmetric(vertical: 48), child: Text('Nothing found for the selected filters.', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: _sub)))
                else
                  ConstrainedBox(
                    constraints: const BoxConstraints(maxHeight: 400),
                    child: NotificationListener<ScrollNotification>(
                      onNotification: (n) {
                        if (n.metrics.axis == Axis.vertical && n.metrics.extentAfter < 72) showMore();
                        return false;
                      },
                      child: ListView.builder(
                        shrinkWrap: true,
                        itemCount: visible,
                        itemBuilder: (context, i) {
                          final row = rows[i];
                          return InkWell(
                            onTap: widget.onOpen == null ? null : () => widget.onOpen!(row),
                            hoverColor: const Color(0xFFEDF7F4),
                            child: Container(
                              decoration: const BoxDecoration(border: Border(top: BorderSide(color: webDivider))),
                              child: DefaultTextStyle.merge(
                                style: const TextStyle(fontSize: 13, color: Color(0xFF46675E), fontFeatures: [FontFeature.tabularFigures()]),
                                child: Row(children: [
                                  for (final (j, c) in widget.columns.indexed)
                                    cell(
                                      c,
                                      j == 0 && widget.onOpen != null
                                          ? Row(mainAxisSize: MainAxisSize.min, children: [Flexible(child: c.cell(row)), const SizedBox(width: 8), const Icon(Icons.chevron_right_rounded, size: 16, color: Color(0xFF52736A))])
                                          : c.cell(row),
                                    ),
                                ]),
                              ),
                            ),
                          );
                        },
                      ),
                    ),
                  ),
              ]),
            ),
          );
        }),
        Container(
          constraints: const BoxConstraints(minHeight: 44),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
          decoration: const BoxDecoration(border: Border(top: BorderSide(color: webDivider))),
          child: Row(children: [
            Expanded(child: Text('Showing ${visible == 0 ? 0 : 1}–$visible of ${rows.length}', style: const TextStyle(fontSize: 12, color: Color(0xFF52736A)))),
            if (more)
              OutlinedButton(
                style: OutlinedButton.styleFrom(
                  foregroundColor: _green,
                  minimumSize: const Size(0, 28),
                  padding: const EdgeInsets.symmetric(horizontal: 10),
                  side: const BorderSide(color: line),
                  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                  textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 12, fontWeight: FontWeight.w600),
                ),
                onPressed: showMore,
                child: const Text('Load more'),
              ),
          ]),
        ),
      ]),
    );
  }
}

// ---------------------------------------------------------------- detail view

class ReportDetail extends StatelessWidget {
  const ReportDetail({super.key, required this.kind, required this.row, required this.from, required this.to, required this.totalRevenue});
  final String kind;
  final Json row;
  final String from, to;
  final Object? totalRevenue;

  @override
  Widget build(BuildContext context) {
    final r = row;
    final (title, subtitle, stats, detailsTitle, details) = switch (kind) {
      'customer' => (
        text(r['name']),
        text(r['code'], ''),
        [('Income', _pkr(r['revenue'], compact: false)), ('Share', _pct(_share(r['revenue'], totalRevenue))), ('Shipments', _num(r['shipments'])), ('Weight (tons)', _num(r['tonnage'], 2))],
        'Account balance',
        [('Balance due (today)', _pkr(r['outstanding'], compact: false)), ('Credit limit', _pkr(r['credit_limit'], compact: false))],
      ),
      'truck' => (
        text(r['registration_number']),
        '${text(r['make'], '')} ${text(r['model'], '')}'.trim(),
        [('Income', _pkr(r['revenue'], compact: false)), ('Expenses', _pkr(r['expenses'], compact: false)), ('Profit', _pkr(r['profit'], compact: false)), ('Busy days %', _pct(r['utilization']))],
        'Truck report',
        [
          ('Status', statusLabel('vehicle', r['status'])),
          ('Type', text(r['vehicle_type'], '')),
          ('Capacity (tons)', _num(r['capacity_tons'], 2)),
          ('Loads', _num(r['loads'])),
          ('Shipments', _num(r['shipments'])),
          ('Active days', _num(r['active_days'])),
        ],
      ),
      _ => (
        text(r['name']),
        text(r['employee_code'], ''),
        [('Income', _pkr(r['revenue'], compact: false)), ('On-time delivery', r['on_time_rate'] == null ? 'No deliveries' : _pct(r['on_time_rate'])), ('Safety score', _num(r['safety_score'], 1)), ('Accidents', _num(r['incidents']))],
        'Driver report',
        [('Status', statusLabel('driver', r['status'])), ('Loads', _num(r['loads'])), ('Shipments', _num(r['shipments']))],
      ),
    };
    return WebPage(children: [
      WebCard(
        borderColor: line,
        padding: const EdgeInsets.all(20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          OutlinedButton.icon(
            style: OutlinedButton.styleFrom(
              foregroundColor: const Color(0xFF31584F),
              minimumSize: const Size(0, 36),
              side: const BorderSide(color: line),
              shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
              textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 14, fontWeight: FontWeight.w600),
            ),
            onPressed: () => Navigator.of(context).maybePop(),
            icon: const Icon(Icons.arrow_back_rounded, size: 16),
            label: const Text('Back to reports'),
          ),
          const SizedBox(height: 16),
          Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.end, spacing: 12, runSpacing: 12, children: [
            Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
              if (subtitle.isNotEmpty) Text(subtitle, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Color(0xFF52736A))),
              Text(title, style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700, letterSpacing: -.5, color: _ink)),
            ]),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              decoration: BoxDecoration(color: const Color(0xFFEDF7F4), borderRadius: BorderRadius.circular(8)),
              child: Text('$from – $to', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: Color(0xFF31584F))),
            ),
          ]),
        ]),
      ),
      ResponsiveGrid(minWidth: 220, maxColumns: 4, spacing: 12, children: [
        for (final (label, value) in stats)
          WebCard(
            borderColor: line,
            padding: const EdgeInsets.all(20),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(label, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Color(0xFF52736A))),
              const SizedBox(height: 6),
              Text(value, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: _ink, fontFeatures: [FontFeature.tabularFigures()])),
            ]),
          ),
      ]),
      WebCard(
        borderColor: line,
        padding: const EdgeInsets.all(20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text(detailsTitle, style: const TextStyle(fontWeight: FontWeight.w700, color: _ink)),
          const SizedBox(height: 16),
          ResponsiveGrid(minWidth: 200, maxColumns: 3, spacing: 16, children: [
            for (final (label, value) in details)
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(label, style: const TextStyle(fontSize: 14, color: Color(0xFF52736A))),
                const SizedBox(height: 4),
                Text(value.isEmpty ? '—' : value, style: const TextStyle(fontWeight: FontWeight.w700, color: _ink)),
              ]),
          ]),
        ]),
      ),
    ]);
  }
}

// ---------------------------------------------------------------- report builder

const _reports = [
  ('executive', 'Summary', 'Main numbers compared with before'),
  ('clients', 'Income by customer', 'Shipments, weight, income and balance due per customer'),
  ('corridors', 'Route report', 'Shipments, income, weight and on-time per route'),
  ('vehicles', 'Truck report', 'Loads, income, cost, profit and busy days per truck'),
  ('drivers', 'Driver report', 'Loads, income, on-time %, safety and accidents'),
  ('expenses', 'Expenses by type', 'Share of each expense type'),
];

({List<String> headers, List<List<Object?>> rows}) buildReport(String key, Json data) {
  final k = object(data['kpis']), p = object(data['previous']);
  final grain = text(object(data['range'])['granularity'], 'month');
  int r0(Object? v) => amount(v).round();
  switch (key) {
    case 'executive':
      List<Object?> line(String label, String field, {bool money = false}) {
        final c = _change(k[field], p[field]);
        return [label, money ? r0(k[field]) : k[field], money ? r0(p[field]) : p[field], c == null ? '' : '$c%'];
      }
      return (
        headers: ['Item', 'This period', 'Period before', 'Change'],
        rows: [
          line('Income (PKR)', 'revenue', money: true),
          line('Expenses (PKR)', 'expenses', money: true),
          line('Profit (PKR)', 'profit', money: true),
          line('Profit %', 'margin'),
          line('Shipments', 'shipments'),
          line('Delivered', 'delivered'),
          line('Loads', 'loads'),
          line('On-time delivery %', 'on_time_rate'),
          line('Weight delivered (tons)', 'tonnage'),
          line('Average income per delivery (PKR)', 'avg_freight', money: true),
          line('Cost per load (PKR)', 'cost_per_load', money: true),
          ['', '', '', ''],
          ['Period', 'Income (PKR)', 'Expenses (PKR)', 'Shipments'],
          for (final s in records(data['series'])) [bucketLabel(s['bucket'], grain), r0(s['revenue']), r0(s['expenses']), s['shipments']],
        ],
      );
    case 'clients':
      return (
        headers: ['Code', 'Client', 'Booked', 'Delivered (tons)', 'Income (PKR)', 'Balance due today (PKR)', 'Credit limit (PKR)'],
        rows: [for (final r in records(data['clients'])) [r['code'], r['name'], r['shipments'], _num(r['tonnage'], 1), r0(r['revenue']), r0(r['outstanding']), r0(r['credit_limit'])]],
      );
    case 'corridors':
      return (
        headers: ['From', 'To', 'Booked', 'Delivered', 'Income (PKR)', 'Average weight (tons)', 'On-time %'],
        rows: [for (final r in records(data['corridors'])) [r['origin_city'], r['destination_city'], r['shipments'], r['delivered'], r0(r['revenue']), r['avg_weight'], r['on_time_rate']]],
      );
    case 'vehicles':
      return (
        headers: ['Vehicle no.', 'Brand / model', 'Type', 'Capacity (t)', 'Loads', 'Income (PKR)', 'Expenses (PKR)', 'Profit (PKR)', 'Active days', 'Busy days %'],
        rows: [
          for (final r in records(data['vehicles']))
            [r['registration_number'], '${text(r['make'], '')} ${text(r['model'], '')}'.trim(), r['vehicle_type'], r['capacity_tons'], r['loads'], r0(r['revenue']), r0(r['expenses']), r0(r['profit']), r['active_days'], r['utilization']],
        ],
      );
    case 'drivers':
      return (
        headers: ['Code', 'Driver', 'Status', 'Loads', 'Shipments', 'Income (PKR)', 'On-time %', 'Safety score', 'Accidents'],
        rows: [
          for (final r in records(data['drivers']))
            [r['employee_code'], r['name'], statusLabel('driver', r['status']), r['loads'], r['shipments'], r0(r['revenue']), r['on_time_rate'], r['safety_score'], r['incidents']],
        ],
      );
    default:
      final list = records(data['expense_breakdown']);
      final total = list.fold<num>(0, (s, e) => s + amount(e['amount']));
      return (
        headers: ['Category', 'Entries', 'Amount (PKR)', 'Share %'],
        rows: [
          for (final e in list) [_expenseLabel(e['category']), e['count'], r0(e['amount']), total > 0 ? _num(amount(e['amount']) / total * 100, 1) : 0],
          ['Total', list.fold<num>(0, (s, e) => s + amount(e['count'])), r0(total), 100],
        ],
      );
  }
}

class _ReportDialog extends StatefulWidget {
  const _ReportDialog({required this.data, required this.summary});
  final Json data;
  final String summary;
  @override
  State<_ReportDialog> createState() => _ReportDialogState();
}

class _ReportDialogState extends State<_ReportDialog> {
  String type = 'executive';
  String format = 'csv';

  Future<void> generate() async {
    final report = buildReport(type, widget.data);
    final meta = _reports.firstWhere((r) => r.$1 == type);
    if (report.rows.isEmpty) {
      notify(context, 'Nothing to report for the selected filters');
      return;
    }
    final range = object(widget.data['range']);
    final navigator = Navigator.of(context);
    if (format == 'csv') {
      await saveCsv(context, 'fleetpulse-$type-${text(range['from'])}-to-${text(range['to'])}.csv', report.headers, report.rows, '${meta.$2} downloaded · ${report.rows.length} rows · CSV');
      if (mounted) navigator.pop();
    } else {
      navigator.pop();
      final previous = object(range['previous']);
      pushPage<void>(
        navigator.context,
        meta.$2,
        _ReportSheet(title: meta.$2, summary: '${widget.summary} · compared with ${text(previous['from'])} → ${text(previous['to'])}', headers: report.headers, rows: report.rows),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    Widget option({required bool on, required VoidCallback onTap, required Widget child}) => Material(
      color: on ? const Color(0xFFEDF7F4) : Colors.white,
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: on ? _green : line)),
          child: child,
        ),
      ),
    );
    return Dialog(
      clipBehavior: Clip.antiAlias,
      insetPadding: const EdgeInsets.all(16),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(24)),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 576),
        child: SingleChildScrollView(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Container(
              color: _green,
              padding: const EdgeInsets.fromLTRB(24, 20, 16, 20),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('Make report', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: Colors.white)),
                    SizedBox(height: 4),
                    Text('Uses the period and filters currently applied.', style: TextStyle(fontSize: 14, color: Color(0xCCD1FAE5))),
                  ]),
                ),
                IconButton(
                  tooltip: 'Close',
                  style: IconButton.styleFrom(backgroundColor: Colors.white.withValues(alpha: .1), foregroundColor: Colors.white),
                  onPressed: () => Navigator.of(context).pop(),
                  icon: const Icon(Icons.close_rounded, size: 18),
                ),
              ]),
            ),
            Padding(
              padding: const EdgeInsets.all(24),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  decoration: BoxDecoration(color: const Color(0xFFF7FAF9), borderRadius: BorderRadius.circular(12)),
                  child: Text(widget.summary, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF54736B))),
                ),
                const SizedBox(height: 20),
                const Text('Report type', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: Color(0xFF23463E))),
                const SizedBox(height: 8),
                ResponsiveGrid(minWidth: 220, maxColumns: 2, spacing: 8, children: [
                  for (final (key, label, hint) in _reports)
                    option(
                      on: type == key,
                      onTap: () => setState(() => type = key),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Row(children: [
                          Icon(type == key ? Icons.check_rounded : Icons.description_outlined, size: 14, color: type == key ? _green : const Color(0xFF8BA099)),
                          const SizedBox(width: 8),
                          Expanded(child: Text(label, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: _ink))),
                        ]),
                        const SizedBox(height: 4),
                        Text(hint, maxLines: 2, style: const TextStyle(fontSize: 11, color: _sub)),
                      ]),
                    ),
                ]),
                const SizedBox(height: 20),
                const Text('Format', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: Color(0xFF23463E))),
                const SizedBox(height: 8),
                Row(children: [
                  for (final (i, (value, label, icon)) in const [('csv', 'CSV (Excel)', Icons.download_rounded), ('print', 'Print view', Icons.print_outlined)].indexed) ...[
                    if (i > 0) const SizedBox(width: 8),
                    Expanded(
                      child: option(
                        on: format == value,
                        onTap: () => setState(() => format = value),
                        child: Row(children: [
                          Icon(icon, size: 16, color: format == value ? _green : const Color(0xFF54736B)),
                          const SizedBox(width: 8),
                          Flexible(child: Text(label, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: format == value ? _green : const Color(0xFF54736B)))),
                        ]),
                      ),
                    ),
                  ],
                ]),
                const SizedBox(height: 20),
                const Divider(color: webDivider),
                const SizedBox(height: 12),
                Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                  OutlinedButton(
                    style: OutlinedButton.styleFrom(
                      foregroundColor: const Color(0xFF45665D),
                      minimumSize: const Size(0, 44),
                      side: const BorderSide(color: line),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 14, fontWeight: FontWeight.w700),
                    ),
                    onPressed: () => Navigator.of(context).pop(),
                    child: const Text('Cancel'),
                  ),
                  const SizedBox(width: 8),
                  FilledButton.icon(
                    style: FilledButton.styleFrom(
                      backgroundColor: _green,
                      minimumSize: const Size(0, 44),
                      padding: const EdgeInsets.symmetric(horizontal: 20),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
                      textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 14, fontWeight: FontWeight.w600),
                    ),
                    onPressed: generate,
                    icon: Icon(format == 'csv' ? Icons.download_rounded : Icons.print_outlined, size: 16),
                    label: Text(format == 'csv' ? 'Download' : 'Open'),
                  ),
                ]),
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}

/// On-screen version of the printed report (web: the print pop-up).
class _ReportSheet extends StatelessWidget {
  const _ReportSheet({required this.title, required this.summary, required this.headers, required this.rows});
  final String title, summary;
  final List<String> headers;
  final List<List<Object?>> rows;
  @override
  Widget build(BuildContext context) {
    String show(Object? v) => v is num ? _plain.format(v) : '${v ?? ''}';
    return Container(
      color: const Color(0xFFE5E7EB),
      child: ListView(padding: const EdgeInsets.all(16), children: [
        Center(
          child: Container(
            constraints: const BoxConstraints(maxWidth: 1000),
            padding: const EdgeInsets.all(32),
            color: Colors.white,
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text(title, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700, color: _ink)),
              const SizedBox(height: 6),
              Text(summary, style: const TextStyle(fontSize: 12, color: Color(0xFF5F7D74))),
              const SizedBox(height: 18),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: ConstrainedBox(
                  constraints: const BoxConstraints(minWidth: 900),
                  child: Table(
                    defaultColumnWidth: const IntrinsicColumnWidth(flex: 1),
                    children: [
                      TableRow(
                        decoration: const BoxDecoration(color: _green),
                        children: [for (final h in headers) Padding(padding: const EdgeInsets.all(8), child: Text(h, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Colors.white)))],
                      ),
                      for (final (i, row) in rows.indexed)
                        TableRow(
                          decoration: BoxDecoration(color: i.isOdd ? const Color(0xFFF7FAF9) : Colors.white, border: const Border(bottom: BorderSide(color: Color(0xFFE3ECE8)))),
                          children: [
                            for (final (j, cell) in row.indexed)
                              Padding(
                                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 7),
                                child: Text(show(cell), textAlign: j > 0 && cell is num ? TextAlign.end : TextAlign.start, style: const TextStyle(fontSize: 12, color: _ink)),
                              ),
                            for (var j = row.length; j < headers.length; j++) const SizedBox.shrink(),
                          ],
                        ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 18),
              Text('Generated by FleetPulse TMS on ${DateFormat('d MMM yyyy, h:mm a').format(DateTime.now())}', style: const TextStyle(fontSize: 11, color: Color(0xFF8BA099))),
            ]),
          ),
        ),
      ]),
    );
  }
}
