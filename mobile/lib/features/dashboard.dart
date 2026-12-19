import 'dart:async';
import 'dart:io';
import 'dart:math' as math;

import 'package:file_selector/file_selector.dart';
import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';

import '../core/api.dart';
import '../ui/design.dart';
import 'booking.dart';
import 'finance.dart';
import 'operations.dart';
import 'overview.dart';
import 'shipment_actions.dart';

// The company dashboard, built like the web one (components/fleetpulse/executive-dashboard.tsx):
// date range + compare + filters, six KPI cards, the income chart, "Right now" and the orders list.

final _rupees = NumberFormat.decimalPattern('en_PK');
String rs(Object? value) {
  final n = amount(value).round();
  return '${n < 0 ? '-' : ''}Rs ${_rupees.format(n.abs())}';
}

String plain(Object? value) => _rupees.format(amount(value).round());
String signed(num value, [String unit = '%']) => '${value >= 0 ? '+' : ''}${_trim(value)}$unit';
String _trim(num value) => value == value.roundToDouble() ? value.toStringAsFixed(0) : value.toStringAsFixed(1);
String prettyDate(String value) {
  final date = DateTime.tryParse(value);
  return date == null ? '—' : DateFormat('MMM d, yyyy').format(date);
}

class _Preset {
  const _Preset(this.key, this.label, this.description, this.range);
  final String key, label, description;
  final ({String from, String to}) Function() range;
}

({String from, String to}) presetRange(String preset) {
  final to = DateTime.now();
  var from = to;
  switch (preset) {
    case '7d':
      from = to.subtract(const Duration(days: 6));
    case '30d':
      from = to.subtract(const Duration(days: 29));
    case '90d':
      from = to.subtract(const Duration(days: 89));
    case '6m':
      from = DateTime(to.year, to.month - 6, to.day);
    case '12m':
      from = DateTime(to.year - 1, to.month, to.day);
    case '2y':
      from = DateTime(to.year - 2, to.month, to.day);
  }
  return (from: isoDate(from), to: isoDate(to));
}

final _presets = [
  _Preset('today', 'Today', 'Current day', () => presetRange('today')),
  _Preset('7d', '7 days', 'This week', () => presetRange('7d')),
  _Preset('30d', '30 days', 'Recent sales', () => presetRange('30d')),
  _Preset('90d', '90 days', 'Quarter', () => presetRange('90d')),
  _Preset('6m', '6 months', 'Half year', () => presetRange('6m')),
  _Preset('12m', '12 months', 'Yearly view', () => presetRange('12m')),
  _Preset('2y', '2 years', 'Two-year view', () => presetRange('2y')),
];

typedef _Bar = ({String date, String day, num revenue, num delivered, num loads, bool partial});

class CompanyDashboard extends StatefulWidget {
  const CompanyDashboard({super.key, required this.api, required this.account, this.onOpen});
  final FleetApi api;
  final FleetAccount account;
  final ValueChanged<String>? onOpen;
  @override
  State<CompanyDashboard> createState() => _CompanyDashboardState();
}

class _CompanyDashboardState extends State<CompanyDashboard> {
  static const _pageSize = 50;
  ({String from, String to}) range = presetRange('90d');
  String compare = 'previous';
  final filters = <String, String>{'origin': '', 'corridor': '', 'vehicle_type': '', 'client_id': '', 'driver_id': ''};
  final search = TextEditingController();
  String status = '';
  Json data = {};
  String mode = 'loading';
  bool refreshing = false, loadingMore = false, exporting = false;
  String chartMode = 'revenue';
  String granularity = 'day';
  int? hovered;
  List<Json> rows = [];
  int total = 0;
  Timer? debounce;
  int ticket = 0;
  final ordersScroll = ScrollController();
  String? busyRow;

  FleetApi get api => widget.api;
  bool can(String permission) => widget.account.can(permission);

  @override
  void initState() {
    super.initState();
    ordersScroll.addListener(() {
      if (ordersScroll.position.extentAfter < 120) unawaited(loadMore());
    });
    unawaited(load());
  }

  @override
  void dispose() {
    debounce?.cancel();
    search.dispose();
    ordersScroll.dispose();
    super.dispose();
  }

  Map<String, String> query([int page = 1]) => {
    'from': range.from,
    'to': range.to,
    'compare': compare,
    'page': '$page',
    'pageSize': '$_pageSize',
    for (final entry in filters.entries)
      if (entry.value.isNotEmpty) entry.key: entry.value,
    if (search.text.trim().isNotEmpty) 'q': search.text.trim(),
    if (status.isNotEmpty) 'status': status,
  };

  Future<void> load() async {
    final mine = ++ticket;
    setState(() => refreshing = true);
    try {
      final next = await api.getObject('/api/dashboard', query());
      if (!mounted || mine != ticket) return;
      setState(() {
        data = next;
        rows = records(next['recentShipments']);
        total = amount(next['recentTotal']).toInt();
        mode = 'live';
      });
    } catch (failure) {
      if (!mounted || mine != ticket) return;
      setState(() => mode = mode == 'loading' ? 'error' : 'error');
      notify(context, failure.toString());
    } finally {
      if (mounted && mine == ticket) setState(() => refreshing = false);
    }
  }

  Future<void> loadMore() async {
    if (loadingMore || rows.length >= total || refreshing) return;
    setState(() => loadingMore = true);
    final mine = ticket;
    try {
      final next = await api.getObject('/api/dashboard', query(rows.length ~/ _pageSize + 1));
      if (!mounted || mine != ticket) return;
      final ids = rows.map((r) => r['id']).toSet();
      setState(() => rows = [...rows, ...records(next['recentShipments']).where((r) => !ids.contains(r['id']))]);
    } catch (failure) {
      if (mounted) notify(context, failure.toString());
    } finally {
      if (mounted) setState(() => loadingMore = false);
    }
  }

  void changed(VoidCallback update, {bool wait = false}) {
    setState(update);
    debounce?.cancel();
    if (wait) {
      debounce = Timer(const Duration(milliseconds: 300), load);
    } else {
      unawaited(load());
    }
  }

  Future<void> newBooking() async {
    if (await openBookingEditor(context, api) && mounted) unawaited(load());
  }

  // ------------------------------------------------------------------ data helpers

  Json get current => object(data['current']);
  Json get previous => object(data['previous']);
  Json get change => object(data['change']);
  Json get shipments => object(data['shipments']);
  Json get fleet => object(data['fleet']);
  Json get drivers => object(data['drivers']);
  Json get period => object(data['period']);
  Json get options => object(data['options']);

  List<_Bar> get bars {
    final daily = [
      for (final item in records(data['trend']))
        (
          date: text(item['date'], '').length >= 10 ? text(item['date'], '').substring(0, 10) : text(item['date'], ''),
          day: text(item['day'], ''),
          revenue: amount(item['revenue']),
          delivered: amount(item['delivered']),
          loads: amount(item['loads']),
          partial: false,
        ),
    ];
    if (granularity == 'day') return daily;
    final groups = <String, ({String date, String day, num revenue, num delivered, num loads, int days, int size})>{};
    for (final item in daily) {
      final date = DateTime.tryParse(item.date);
      if (date == null) continue;
      late String key, label;
      late int size;
      if (granularity == 'week') {
        final monday = date.subtract(Duration(days: (date.weekday + 6) % 7));
        key = isoDate(monday);
        label = DateFormat('dd MMM').format(monday);
        size = 7;
      } else {
        key = item.date.substring(0, 7);
        label = DateFormat("MMM ''yy").format(date);
        size = DateTime(date.year, date.month + 1, 0).day;
      }
      final old = groups[key];
      groups[key] = (
        date: key,
        day: label,
        revenue: (old?.revenue ?? 0) + item.revenue,
        delivered: (old?.delivered ?? 0) + item.delivered,
        loads: (old?.loads ?? 0) + item.loads,
        days: (old?.days ?? 0) + 1,
        size: size,
      );
    }
    return [
      for (final g in groups.values) (date: g.date, day: g.day, revenue: g.revenue, delivered: g.delivered, loads: g.loads, partial: g.days < g.size),
    ];
  }

  num valueOf(_Bar bar) => chartMode == 'revenue' ? bar.revenue : bar.loads;

  String get periodWord => granularity == 'day' ? 'day' : (granularity == 'week' ? 'week' : 'month');

  // ------------------------------------------------------------------ build

  @override
  Widget build(BuildContext context) {
    if (mode == 'loading') return const _DashboardSkeleton();
    return LayoutBuilder(
      builder: (context, box) {
        final width = box.maxWidth;
        final pad = width >= 1024 ? 20.0 : (width >= 600 ? 24.0 : 16.0);
        final chartAndNow = width >= 1280
            ? Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(flex: 155, child: chartCard()),
                  const SizedBox(width: 20),
                  Expanded(flex: 85, child: rightNow()),
                ],
              )
            : Column(children: [chartCard(), const SizedBox(height: 20), rightNow()]);
        return RefreshIndicator(
          onRefresh: load,
          child: ListView(
            padding: EdgeInsets.fromLTRB(pad, width >= 1024 ? 28 : 16, pad, 28),
            children: [
              toolbar(width),
              const SizedBox(height: 20),
              AnimatedOpacity(opacity: refreshing ? .7 : 1, duration: const Duration(milliseconds: 200), child: kpis(width)),
              const SizedBox(height: 20),
              chartAndNow,
              const SizedBox(height: 20),
              orders(width),
            ],
          ),
        );
      },
    );
  }

  // ------------------------------------------------------------------ toolbar

  Widget toolbar(double width) {
    final active = filters.values.where((v) => v.isNotEmpty).length;
    final online = Container(
      height: 32,
      padding: const EdgeInsets.symmetric(horizontal: 8),
      decoration: BoxDecoration(
        color: mode == 'live' ? const Color(0xFFECFDF5) : const Color(0xFFFFF1F2),
        borderRadius: BorderRadius.circular(8),
        border: Border.all(color: mode == 'live' ? const Color(0xFFA7F3D0) : const Color(0xFFFECDD3)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(Icons.storage_rounded, size: 15, color: mode == 'live' ? emerald : const Color(0xFFBE123C)),
          const SizedBox(width: 6),
          Text(mode == 'live' ? 'Online' : 'No connection', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: mode == 'live' ? emerald : const Color(0xFFBE123C))),
        ],
      ),
    );
    return Container(
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: line)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            child: Wrap(
              spacing: 12,
              runSpacing: 10,
              crossAxisAlignment: WrapCrossAlignment.center,
              alignment: WrapAlignment.spaceBetween,
              children: [
                Wrap(
                  spacing: 12,
                  runSpacing: 8,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    _DateRangeButton(range: range, onApply: (next) => changed(() => range = next)),
                    Wrap(
                      crossAxisAlignment: WrapCrossAlignment.center, runSpacing: 8,
                      children: [
                        if (width >= 768) const Padding(padding: EdgeInsets.only(right: 8), child: Text('Compare with', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: slate))),
                        FittedBox(fit: BoxFit.scaleDown, child: Segmented(
                          value: compare,
                          options: const {'previous': 'Period before', 'last_month': 'Last month', 'last_year': 'Last year'},
                          tooltip: text(period['compareFrom'], '').isEmpty ? null : '${prettyDate(text(period['compareFrom'], ''))} – ${prettyDate(text(period['compareTo'], ''))}',
                          onChanged: (value) => changed(() => compare = value),
                        )),
                      ],
                    ),
                  ],
                ),
                Wrap(
                  crossAxisAlignment: WrapCrossAlignment.center, runSpacing: 8,
                  children: [
                    online,
                    const SizedBox(width: 8),
                    Tooltip(
                      message: 'Refresh',
                      child: OutlinedButton(
                        onPressed: load,
                        style: OutlinedButton.styleFrom(minimumSize: const Size(36, 36), padding: EdgeInsets.zero, fixedSize: const Size(36, 36)),
                        child: refreshing ? const SizedBox.square(dimension: 15, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.refresh_rounded, size: 18),
                      ),
                    ),
                    if (can('nav.shipments')) ...[
                      const SizedBox(width: 8),
                      FilledButton.icon(
                        onPressed: newBooking,
                        style: FilledButton.styleFrom(minimumSize: const Size(0, 36)),
                        icon: const Icon(Icons.add_rounded, size: 17),
                        label: const Text('New booking'),
                      ),
                    ],
                  ],
                ),
              ],
            ),
          ),
          const Divider(color: Color(0xFFEDF2EF)),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            child: Wrap(
              spacing: 6,
              runSpacing: 6,
              crossAxisAlignment: WrapCrossAlignment.center,
              children: [
                for (final (key, placeholder, choices) in [
                  ('origin', 'All from-cities', {for (final x in (options['hubs'] as List? ?? const [])) '$x': '$x'}),
                  ('corridor', 'All routes', {for (final x in (options['corridors'] as List? ?? const [])) '$x': '$x'.replaceAll('>', ' → ')}),
                  ('vehicle_type', 'All truck types', {for (final x in (options['vehicle_types'] as List? ?? const [])) '$x': readable(x)}),
                  ('client_id', 'All customers', {for (final x in records(options['clients'])) text(x['id'], ''): text(x['name'])}),
                  ('driver_id', 'All drivers', {for (final x in records(options['drivers'])) text(x['id'], ''): text(x['name'])}),
                ])
                  SelectChip(
                    value: filters[key]!,
                    placeholder: placeholder,
                    options: choices,
                    onChanged: (value) => changed(() => filters[key] = value),
                  ),
                if (active > 0)
                  TextButton.icon(
                    onPressed: () => changed(() => filters.updateAll((_, _) => '')),
                    style: TextButton.styleFrom(foregroundColor: rose, minimumSize: const Size(0, 36)),
                    icon: const Icon(Icons.close_rounded, size: 14),
                    label: Text('Clear $active', style: const TextStyle(fontSize: 12)),
                  ),
                if (refreshing)
                  const Padding(
                    padding: EdgeInsets.only(left: 8),
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        SizedBox.square(dimension: 12, child: CircularProgressIndicator(strokeWidth: 1.6)),
                        SizedBox(width: 6),
                        Text('Updating…', style: TextStyle(fontSize: 12, color: slate, fontWeight: FontWeight.w500)),
                      ],
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  // ------------------------------------------------------------------ KPI cards

  Widget kpis(double width) {
    final revenue = amount(current['revenue']);
    final onTimeKnown = amount(current['on_time_measured']) > 0;
    final cards = [
      KpiCard(
        featured: true,
        label: 'Transport income',
        number: revenue,
        format: rs,
        change: signed(amount(change['revenue'])),
        note: 'From ${plain(current['delivered'])} deliveries · profit ${rs(current['profit'])} (${_trim(amount(current['margin']))}%)',
        icon: Icons.local_shipping_outlined,
      ),
      KpiCard(
        label: 'Shipments booked',
        number: amount(current['shipments']),
        format: plain,
        change: signed(amount(change['shipments'])),
        note: 'Booked kiraya ${rs(current['booked_value'])} · ${plain(shipments['active_shipments'])} active now',
        icon: Icons.inventory_2_outlined,
      ),
      KpiCard(
        invert: true,
        label: 'Expenses',
        number: amount(current['expenses']),
        format: rs,
        change: signed(amount(change['expenses'])),
        note: revenue > 0
            ? '${_trim((amount(current['expenses']) / revenue * 1000).round() / 10)}% of income · profit ${rs(current['profit'])}'
            : 'Diesel, toll, challan, repairs…',
        icon: Icons.route_outlined,
      ),
      KpiCard(
        label: 'On-time delivery',
        text: onTimeKnown ? '${_trim(amount(current['on_time_rate']))}%' : '—',
        change: onTimeKnown && amount(previous['on_time_measured']) > 0 ? '${signed(amount(change['on_time_rate']), '')} points' : null,
        note: onTimeKnown
            ? '${plain(current['on_time_measured'])} deliveries checked · ${plain(shipments['exceptions'])} late right now'
            : 'Add expected delivery date on bookings',
        icon: Icons.schedule_rounded,
      ),
      KpiCard(
        label: 'Total vehicles',
        number: amount(fleet['total']),
        format: plain,
        tag: '${plain(fleet['on_route'])} on trip · ${_trim(amount(fleet['utilization']))}% busy',
        note: '${plain(fleet['available'])} available · ${plain(fleet['maintenance'])} in workshop · ${plain(fleet['offline'])} out of service',
        icon: Icons.local_shipping_outlined,
      ),
      KpiCard(
        label: 'Total drivers',
        number: amount(drivers['total']),
        format: plain,
        tag: '${plain(drivers['available'])} available',
        note: 'Safety average ${_trim(amount(drivers['average_score']))} · ${plain(drivers['hours_alerts'])} close to daily driving-hours limit',
        icon: Icons.person_outline_rounded,
      ),
    ];
    final columns = width >= 1500 ? 6 : (width >= 1100 ? 3 : (width >= 560 ? 2 : 1));
    const gap = 16.0;
    return LayoutBuilder(
      builder: (context, box) {
        final cardWidth = (box.maxWidth - gap * (columns - 1)) / columns;
        return Wrap(
          spacing: gap,
          runSpacing: gap,
          children: [
            for (final (i, card) in cards.indexed)
              SizedBox(
                width: cardWidth,
                child: TweenAnimationBuilder<double>(
                  tween: Tween(begin: 0, end: 1),
                  duration: Duration(milliseconds: 420 + i * 60),
                  curve: Curves.easeOut,
                  builder: (context, t, child) => Opacity(opacity: t, child: Transform.translate(offset: Offset(0, 16 * (1 - t)), child: child)),
                  child: card,
                ),
              ),
          ],
        );
      },
    );
  }

  // ------------------------------------------------------------------ chart

  Widget chartCard() {
    final list = bars;
    final values = list.map(valueOf).toList();
    final sum = values.fold<num>(0, (a, b) => a + b);
    final average = values.isEmpty ? 0 : sum / values.length;
    _Bar? best;
    for (final bar in list) {
      if (best == null || valueOf(bar) > valueOf(best)) best = bar;
    }
    if (best != null && valueOf(best) <= 0) best = null;
    final revenue = chartMode == 'revenue';
    String fmt(num v) => revenue ? rs(v) : plain(v);
    final stats = [
      (revenue ? 'Total income' : 'Total bookings', fmt(sum)),
      ('Average per $periodWord', revenue ? rs(average) : _trim((average * 10).round() / 10)),
      (best != null ? 'Best $periodWord: ${best.day}' : 'Best $periodWord', best == null ? '—' : fmt(valueOf(best))),
    ];
    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(18), border: Border.all(color: const Color(0xFFDFE8E4))),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 16, 20, 16),
            child: Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 12,
              runSpacing: 12,
              children: [
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(revenue ? 'Transport income' : 'Bookings', style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: Color(0xFF0F172A))),
                    const SizedBox(height: 4),
                    Text(
                      revenue ? 'Income from deliveries, by delivery date · best $periodWord highlighted' : 'Bookings by booking date · best $periodWord highlighted',
                      style: const TextStyle(fontSize: 12, color: slate),
                    ),
                  ],
                ),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    Segmented(small: true, value: chartMode, options: const {'revenue': 'Income', 'loads': 'Bookings'}, onChanged: (v) => setState(() {
                      chartMode = v;
                      hovered = null;
                    })),
                    Segmented(small: true, value: granularity, options: const {'day': 'Day', 'week': 'Week', 'month': 'Month'}, onChanged: (v) => setState(() {
                      granularity = v;
                      hovered = null;
                    })),
                  ],
                ),
              ],
            ),
          ),
          const Divider(color: Color(0xFFF1F5F9)),
          IntrinsicHeight(
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                for (final (i, stat) in stats.indexed) ...[
                  if (i > 0) const VerticalDivider(width: 1, color: Color(0xFFF1F5F9)),
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                      child: Column(
                        children: [
                          Text(stat.$1, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w500, color: slate)),
                          const SizedBox(height: 2),
                          FittedBox(
                            fit: BoxFit.scaleDown,
                            child: Text(stat.$2, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: Color(0xFF0F172A), fontFeatures: [FontFeature.tabularFigures()])),
                          ),
                        ],
                      ),
                    ),
                  ),
                ],
              ],
            ),
          ),
          const Divider(color: Color(0xFFF1F5F9)),
          SizedBox(
            height: 320,
            child: Padding(
              padding: const EdgeInsets.fromLTRB(8, 30, 16, 12),
              child: sum <= 0
                  ? Center(child: Text(revenue ? 'No deliveries in this period' : 'No bookings in this period', style: const TextStyle(color: Color(0xFF94A3B8), fontSize: 14)))
                  : _barChart(list, average.toDouble(), best),
            ),
          ),
          const Divider(color: Color(0xFFF1F5F9)),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 10),
            child: Wrap(
              spacing: 16,
              runSpacing: 4,
              children: [
                _legend(const LinearGradient(colors: [Color(0xFFFB923C), Color(0xFFEA580C)], begin: Alignment.topCenter, end: Alignment.bottomCenter), revenue ? 'Income' : 'Bookings'),
                _legend(const LinearGradient(colors: [Color(0xFF14806C), Color(0xFF0B4239)], begin: Alignment.topCenter, end: Alignment.bottomCenter), 'Best $periodWord'),
                Row(mainAxisSize: MainAxisSize.min, children: [
                  SizedBox(width: 16, child: CustomPaint(painter: _DashPainter(), size: const Size(16, 1))),
                  const SizedBox(width: 6),
                  const Text('Average', style: TextStyle(fontSize: 11, color: slate)),
                ]),
                if (list.any((b) => b.partial)) _legend(const LinearGradient(colors: [Color(0xFFFED7AA), Color(0xFFFED7AA)]), 'Not complete (cut by the date range)'),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _legend(Gradient gradient, String label) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      Container(width: 10, height: 10, decoration: BoxDecoration(gradient: gradient, shape: BoxShape.circle)),
      const SizedBox(width: 6),
      Text(label, style: const TextStyle(fontSize: 11, color: slate)),
    ],
  );

  Widget _barChart(List<_Bar> list, double average, _Bar? best) {
    final revenue = chartMode == 'revenue';
    final day = granularity == 'day';
    final peak = list.map(valueOf).fold<num>(0, math.max).toDouble();
    final maxY = math.max(peak, average) * 1.12;
    final bestIndex = best == null ? -1 : list.indexOf(best);
    return LayoutBuilder(
      builder: (context, box) {
        final slot = box.maxWidth / math.max(list.length, 1);
        final width = (slot * (day ? .64 : .5)).clamp(2.0, day ? 14.0 : 42.0);
        final stride = math.max(1, (list.length / (box.maxWidth / (day ? 70 : 56))).ceil());
        final showing = <int>{if (bestIndex >= 0) bestIndex, ?hovered};
        return BarChart(
          BarChartData(
            maxY: maxY <= 0 ? 1 : maxY,
            minY: 0,
            alignment: BarChartAlignment.spaceAround,
            borderData: FlBorderData(show: false),
            gridData: FlGridData(
              drawVerticalLine: false,
              getDrawingHorizontalLine: (_) => const FlLine(color: Color(0xFFF1F5F9), strokeWidth: 1),
            ),
            extraLinesData: ExtraLinesData(
              horizontalLines: [
                HorizontalLine(
                  y: average,
                  color: const Color(0x9964748B),
                  strokeWidth: 1,
                  dashArray: [5, 5],
                  label: HorizontalLineLabel(
                    show: true,
                    alignment: Alignment.topRight,
                    style: const TextStyle(fontFamily: fontFamily, fontSize: 10, fontWeight: FontWeight.w600, color: slate),
                    labelResolver: (_) => 'avg',
                  ),
                ),
              ],
            ),
            titlesData: FlTitlesData(
              topTitles: const AxisTitles(),
              rightTitles: const AxisTitles(),
              leftTitles: AxisTitles(
                sideTitles: SideTitles(
                  showTitles: true,
                  reservedSize: revenue ? 78 : 34,
                  getTitlesWidget: (value, meta) => value == meta.max
                      ? const SizedBox.shrink()
                      : Padding(
                          padding: const EdgeInsets.only(right: 6),
                          child: Text(revenue ? plain(value) : value.toStringAsFixed(0), textAlign: TextAlign.right, style: const TextStyle(fontSize: 11, color: Color(0xFF94A3B8))),
                        ),
                ),
              ),
              bottomTitles: AxisTitles(
                sideTitles: SideTitles(
                  showTitles: true,
                  reservedSize: 26,
                  getTitlesWidget: (value, _) {
                    final i = value.toInt();
                    if (i < 0 || i >= list.length || i % stride != 0) return const SizedBox.shrink();
                    return Padding(padding: const EdgeInsets.only(top: 8), child: Text(list[i].day, style: const TextStyle(fontSize: 11, color: Color(0xFF94A3B8))));
                  },
                ),
              ),
            ),
            barTouchData: BarTouchData(
              handleBuiltInTouches: false,
              touchCallback: (event, response) {
                final index = response?.spot?.touchedBarGroupIndex;
                if (event is FlPointerExitEvent || (event.isInterestedForInteractions && index == null)) {
                  if (hovered != null) setState(() => hovered = null);
                } else if (event.isInterestedForInteractions && index != hovered) {
                  setState(() => hovered = index);
                }
              },
              touchTooltipData: BarTouchTooltipData(
                fitInsideHorizontally: true,
                fitInsideVertically: true,
                tooltipMargin: 6,
                maxContentWidth: 240,
                tooltipBorderRadius: BorderRadius.circular(10),
                tooltipPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                getTooltipColor: (group) => group.x == hovered ? Colors.white : forest,
                tooltipBorder: const BorderSide(color: Color(0xFFE2E8F0)),
                getTooltipItem: (group, groupIndex, rod, rodIndex) {
                  final bar = list[group.x];
                  if (group.x == hovered) {
                    return BarTooltipItem(
                      '${bar.day}${bar.partial ? ' · not complete' : ''}\n',
                      const TextStyle(fontFamily: fontFamily, color: Color(0xFF0F172A), fontWeight: FontWeight.w600, fontSize: 12),
                      textAlign: TextAlign.left,
                      children: [
                        TextSpan(text: 'Income (delivered)  ', style: const TextStyle(fontWeight: FontWeight.w400, color: slate)),
                        TextSpan(text: '${rs(bar.revenue)}\n'),
                        TextSpan(text: 'Deliveries  ', style: const TextStyle(fontWeight: FontWeight.w400, color: slate)),
                        TextSpan(text: '${plain(bar.delivered)}\n'),
                        TextSpan(text: 'Bookings  ', style: const TextStyle(fontWeight: FontWeight.w400, color: slate)),
                        TextSpan(text: plain(bar.loads)),
                      ],
                    );
                  }
                  return BarTooltipItem(revenue ? rs(bar.revenue) : plain(bar.loads), const TextStyle(fontFamily: fontFamily, color: Colors.white, fontWeight: FontWeight.w700, fontSize: 10.5));
                },
              ),
            ),
            barGroups: [
              for (final (i, bar) in list.indexed)
                BarChartGroupData(
                  x: i,
                  showingTooltipIndicators: showing.contains(i) ? [0] : const [],
                  barRods: [
                    BarChartRodData(
                      toY: valueOf(bar).toDouble(),
                      width: width,
                      borderRadius: BorderRadius.vertical(top: Radius.circular(day ? 6 : 12), bottom: Radius.circular(day ? 2 : 4)),
                      gradient: LinearGradient(
                        begin: Alignment.topCenter,
                        end: Alignment.bottomCenter,
                        colors: i == bestIndex
                            ? const [Color(0xFF14806C), Color(0xFF0B4239)]
                            : bar.partial
                            ? const [Color(0xFFFED7AA), Color(0xFFFDBA74)]
                            : (i == hovered ? const [Color(0xFFF97316), Color(0xFFC2410C)] : const [Color(0xFFFB923C), Color(0xFFEA580C)]),
                      ),
                      backDrawRodData: day ? null : BackgroundBarChartRodData(show: true, toY: maxY, color: const Color(0xFFF8FAFC)),
                    ),
                  ],
                ),
            ],
          ),
          duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 500),
          curve: Curves.easeOut,
        );
      },
    );
  }

  // ------------------------------------------------------------------ right now

  Widget rightNow() {
    final score = amount(drivers['average_score']);
    final items = [
      ('Trucks on trip', amount(fleet['on_route']), math.max(amount(fleet['total']) - amount(fleet['offline']), 1), forest),
      ('Available drivers', amount(drivers['available']), amount(drivers['total']), orange),
      ('Delivered today', amount(shipments['delivered_today']), math.max(amount(shipments['delivered_today']) + amount(shipments['in_transit']), 1), const Color(0xFF0EA5E9)),
    ];
    final (badgeBg, badgeFg, badgeText) = score >= 85
        ? (const Color(0xFFECFDF5), emerald, 'Excellent')
        : score >= 70
        ? (const Color(0xFFFFFBEB), amberInk, 'Good')
        : (const Color(0xFFFFF1F2), const Color(0xFFBE123C), 'Needs attention');
    return Container(
      padding: const EdgeInsets.all(20),
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(24), border: Border.all(color: const Color(0xFFDFE8E4))),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text('Right now', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: ink)),
                    SizedBox(height: 4),
                    Text('Live status', style: TextStyle(fontSize: 12, color: muted)),
                  ],
                ),
              ),
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(color: const Color(0xFFF2F6F4), borderRadius: BorderRadius.circular(12)),
                child: const Icon(Icons.local_gas_station_outlined, size: 19, color: Color(0xFF5F7E75)),
              ),
            ],
          ),
          const SizedBox(height: 24),
          for (final (label, value, totalValue, color) in items) ...[
            Row(
              children: [
                Expanded(child: Text(label, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: Color(0xFF55756C)))),
                Text.rich(TextSpan(
                  text: plain(value),
                  style: const TextStyle(fontWeight: FontWeight.w700, color: ink, fontSize: 14),
                  children: [TextSpan(text: ' / ${plain(totalValue)}', style: const TextStyle(fontWeight: FontWeight.w500, color: Color(0xFF94A8A2)))],
                )),
              ],
            ),
            const SizedBox(height: 8),
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: TweenAnimationBuilder<double>(
                tween: Tween(begin: 0, end: totalValue <= 0 ? 0 : (value / totalValue).clamp(0, 1).toDouble()),
                duration: const Duration(milliseconds: 800),
                curve: Curves.easeOut,
                builder: (context, v, _) => LinearProgressIndicator(value: v, minHeight: 8, color: color, backgroundColor: const Color(0xFFEDF3F1)),
              ),
            ),
            const SizedBox(height: 20),
          ],
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(16),
              gradient: const LinearGradient(colors: [Color(0xFFECF8F4), Color(0xFFF7FBFA)], begin: Alignment.topLeft, end: Alignment.bottomRight),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('DRIVER SAFETY AVERAGE', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFF6B8D83), letterSpacing: 1.4)),
                const SizedBox(height: 8),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.end,
                  children: [
                    Expanded(child: Text(_trim(score), style: const TextStyle(fontSize: 30, fontWeight: FontWeight.w700, color: forest, letterSpacing: -.8))),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                      decoration: BoxDecoration(color: badgeBg, borderRadius: BorderRadius.circular(20)),
                      child: Row(mainAxisSize: MainAxisSize.min, children: [
                        Container(width: 6, height: 6, decoration: BoxDecoration(color: badgeFg, shape: BoxShape.circle)),
                        const SizedBox(width: 6),
                        Text(badgeText, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: badgeFg)),
                      ]),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                Text('${plain(drivers['hours_alerts'])} drivers close to daily driving-hours limit.', style: const TextStyle(fontSize: 12, color: muted)),
              ],
            ),
          ),
        ],
      ),
    );
  }

  // ------------------------------------------------------------------ orders

  Future<void> exportCsv() async {
    setState(() => exporting = true);
    try {
      final all = <Json>[];
      for (var page = 1; page <= (total / 200).ceil() && page <= 25; page++) {
        final q = query(page)..['pageSize'] = '200';
        all.addAll(records((await api.getObject('/api/dashboard', q))['recentShipments']));
      }
      String cell(Object? v) => '"${'${v ?? ''}'.replaceAll('"', '""')}"';
      final header = ['Shipment', 'Bilty no.', 'Customer', 'From', 'To', 'Vehicle', 'Driver', 'Status', 'Progress %', 'Transport charges (PKR)', 'Booked on'];
      final csv = [
        header.map(cell).join(','),
        for (final r in all)
          [
            r['shipment_number'], r['consignment_number'], r['client_name'], r['origin_city'], r['destination_city'],
            r['registration_number'], r['driver_name'], statusLabel('shipment', r['status']), r['progress'], r['freight_amount'],
            text(r['created_at'], '').length >= 10 ? text(r['created_at'], '').substring(0, 10) : '',
          ].map(cell).join(','),
      ].join('\n');
      final name = 'orders_${range.from}_${range.to}.csv';
      FileSaveLocation? location;
      try {
        location = await getSaveLocation(suggestedName: name, acceptedTypeGroups: const [XTypeGroup(label: 'CSV', extensions: ['csv'])]);
      } catch (_) {
        location = null;
        await Clipboard.setData(ClipboardData(text: csv));
        if (mounted) notify(context, 'Saving files is not available here. ${all.length} orders copied as CSV.');
        return;
      }
      if (location == null) return;
      await File(location.path).writeAsString(csv);
      if (mounted) notify(context, 'File downloaded · ${all.length} orders');
    } catch (failure) {
      if (mounted) notify(context, failure.toString());
    } finally {
      if (mounted) setState(() => exporting = false);
    }
  }

  Future<void> run(Json row, Future<bool> Function() action) async {
    setState(() => busyRow = text(row['id'], ''));
    try {
      if (await action() && mounted) await load();
    } finally {
      if (mounted) setState(() => busyRow = null);
    }
  }

  Widget mainAction(Json row) {
    final s = text(row['status'], '');
    final busy = busyRow == row['id'];
    final ship = can('nav.shipments');
    Widget button(String label, IconData icon, {required Color bg, required Color fg, Color? border, required VoidCallback onTap}) => SizedBox(
      width: 136,
      height: 32,
      child: TextButton.icon(
        onPressed: busy ? null : onTap,
        style: TextButton.styleFrom(
          backgroundColor: bg,
          foregroundColor: fg,
          padding: const EdgeInsets.symmetric(horizontal: 10),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8), side: border == null ? BorderSide.none : BorderSide(color: border)),
          textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 12, fontWeight: FontWeight.w600),
        ),
        icon: busy ? SizedBox.square(dimension: 13, child: CircularProgressIndicator(strokeWidth: 1.8, color: fg)) : Icon(icon, size: 14),
        label: Text(label, maxLines: 1),
      ),
    );
    if (s == 'pending' && ship) {
      return button('Assign truck', Icons.local_shipping_outlined, bg: forest, fg: Colors.white, onTap: () => run(row, () => assignTruck(context, api, row)));
    }
    if (s == 'assigned' && ship) {
      return button('Start trip', Icons.route_outlined, bg: forest, fg: Colors.white, onTap: () => run(row, () async => await advanceShipment(context, api, row) != null));
    }
    if ((s == 'in_transit' || s == 'delayed') && ship) {
      return button('Mark delivered', Icons.check_circle_outline_rounded, bg: const Color(0xFFECFDF5), fg: emerald, border: const Color(0xFFA7F3D0), onTap: () => run(row, () async => await advanceShipment(context, api, row) != null));
    }
    if (s == 'delivered' && can('nav.invoices')) {
      final invoice = text(row['invoice_id'], '');
      return invoice.isNotEmpty
          ? button('View invoice', Icons.description_outlined, bg: Colors.white, fg: const Color(0xFF334155), border: const Color(0xFFE2E8F0), onTap: () => openPage(context, 'Invoice', InvoiceDetail(api, invoice)))
          : button('Create invoice', Icons.note_add_outlined, bg: const Color(0xFFFFFBEB), fg: const Color(0xFF92400E), border: const Color(0xFFFDE68A), onTap: () async {
              final saved = await Navigator.of(context).push<bool>(MaterialPageRoute(
                builder: (_) => Scaffold(
                  appBar: AppBar(title: const Text('New invoice')),
                  body: InvoiceCreator(api, clientId: text(row['client_id'], ''), shipmentId: text(row['id'], '')),
                ),
              ));
              if (saved == true && mounted) unawaited(load());
            });
    }
    return const SizedBox(width: 136);
  }

  Widget iconAction(IconData icon, String tip, VoidCallback? onTap) => Tooltip(
    message: tip,
    child: SizedBox.square(
      dimension: 32,
      child: OutlinedButton(
        onPressed: onTap,
        style: OutlinedButton.styleFrom(
          padding: EdgeInsets.zero,
          minimumSize: const Size(32, 32),
          foregroundColor: slate,
          side: const BorderSide(color: Color(0xFFE2E8F0)),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
        ),
        child: Icon(icon, size: 14),
      ),
    ),
  );

  Widget actions(Json row) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      mainAction(row),
      const SizedBox(width: 6),
      iconAction(Icons.receipt_long_outlined, 'View / print bilty', () => openPage(context, 'Bilty ${text(row['consignment_number'])}', BiltyDocument(api, text(row['id'], '')))),
      const SizedBox(width: 6),
      if (can('nav.shipments') && ['pending', 'assigned'].contains(row['status']))
        iconAction(Icons.close_rounded, 'Cancel booking', () => run(row, () => cancelShipment(context, api, row)))
      else
        const SizedBox(width: 32),
    ],
  );

  Widget statusChip(Json row) => StatusPill(text(row['status'], ''), kind: 'shipment');

  Widget progress(Json row) {
    final p = amount(row['progress']).clamp(0, 100).toDouble();
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 96,
          height: 8,
          decoration: BoxDecoration(color: const Color(0xFFEDF3F1), borderRadius: BorderRadius.circular(8)),
          alignment: Alignment.centerLeft,
          child: FractionallySizedBox(
            widthFactor: p / 100,
            child: Container(decoration: BoxDecoration(borderRadius: BorderRadius.circular(8), gradient: const LinearGradient(colors: [forest, Color(0xFF3CA58D)]))),
          ),
        ),
        const SizedBox(width: 8),
        Text('${p.round()}%', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF55756C))),
      ],
    );
  }

  Widget orders(double width) {
    final table = width >= 1000;
    final header = Padding(
      padding: const EdgeInsets.fromLTRB(20, 12, 20, 12),
      child: Wrap(
        alignment: WrapAlignment.spaceBetween,
        crossAxisAlignment: WrapCrossAlignment.center,
        spacing: 12,
        runSpacing: 10,
        children: [
          Wrap(
            spacing: 20,
            runSpacing: 8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Orders in this period', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600, color: ink)),
                  const SizedBox(height: 4),
                  Text('${plain(total)} orders match the selected period and filters', style: const TextStyle(fontSize: 12, color: muted)),
                ],
              ),
              SizedBox(
                width: math.min(288, width - 80),
                height: 38,
                child: TextField(
                  controller: search,
                  onChanged: (_) => changed(() {}, wait: true),
                  style: const TextStyle(fontSize: 14),
                  decoration: const InputDecoration(
                    hintText: 'Search orders',
                    prefixIcon: Icon(Icons.search_rounded, size: 17, color: Color(0xFF54736B)),
                    fillColor: soft,
                    contentPadding: EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  ),
                ),
              ),
            ],
          ),
          Wrap(
            spacing: 8,
            children: [
              SelectChip(
                value: status,
                placeholder: 'All statuses',
                options: {for (final s in ['pending', 'assigned', 'in_transit', 'delayed', 'delivered', 'cancelled']) s: statusLabel('shipment', s)},
                onChanged: (value) => changed(() => status = value),
              ),
              OutlinedButton.icon(
                onPressed: exporting || total == 0 ? null : exportCsv,
                style: OutlinedButton.styleFrom(minimumSize: const Size(0, 36), textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 12, fontWeight: FontWeight.w700)),
                icon: exporting ? const SizedBox.square(dimension: 14, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.download_rounded, size: 15),
                label: const Text('Export'),
              ),
            ],
          ),
        ],
      ),
    );
    final empty = Padding(
      padding: const EdgeInsets.symmetric(vertical: 56),
      child: Center(child: Text(refreshing ? 'Loading…' : 'No orders match these filters.', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: muted))),
    );
    final more = loadingMore
        ? const Padding(padding: EdgeInsets.all(16), child: Center(child: Text('Loading…', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: muted))))
        : rows.length < total
        ? Center(child: TextButton.icon(onPressed: loadMore, icon: const Icon(Icons.expand_more_rounded), label: Text('Load more (${rows.length} of ${plain(total)})')))
        : const SizedBox(height: 8);
    void openRow(Json row) {
      if (can('nav.shipments')) openShipment(context, api, row);
    }

    Widget body;
    if (table) {
      const columns = ['ORDER & BILTY', 'CUSTOMER & ROUTE', 'TRUCK & DRIVER', 'PROGRESS', 'CHARGES', 'STATUS', 'ACTION'];
      const flex = [15, 18, 15, 14, 11, 11, 0];
      Widget cellAt(int i, Widget child) => i == 6 ? Padding(padding: const EdgeInsets.only(left: 12), child: child) : Expanded(flex: flex[i], child: Padding(padding: const EdgeInsets.only(right: 12), child: child));
      body = Column(
        children: [
          Container(
            color: soft,
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 13),
            child: Row(children: [
              for (final (i, c) in columns.indexed)
                cellAt(i, i == 6 ? SizedBox(width: 216, child: Text(c, style: _th)) : Text(c, style: _th)),
            ]),
          ),
          if (rows.isEmpty) empty,
          ConstrainedBox(
            constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * .65),
            child: ListView.separated(
              controller: ordersScroll,
              shrinkWrap: true,
              itemCount: rows.length + 1,
              separatorBuilder: (_, _) => const Divider(color: Color(0xFFEDF2EF)),
              itemBuilder: (context, index) {
                if (index == rows.length) return more;
                final row = rows[index];
                return InkWell(
                  onTap: can('nav.shipments') ? () => openRow(row) : null,
                  hoverColor: const Color(0xFFEDF7F4),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
                    child: Row(
                      children: [
                        cellAt(0, Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(children: [
                              Flexible(child: Text(text(row['shipment_number']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: forest))),
                              _CopyButton(value: text(row['shipment_number'], ''), label: 'Order no. copied'),
                            ]),
                            Row(children: [
                              Flexible(child: Text(text(row['consignment_number']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: Color(0xFF8CA19B)))),
                              _CopyButton(value: text(row['consignment_number'], ''), label: 'Bilty no. copied'),
                            ]),
                          ],
                        )),
                        cellAt(1, Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(text(row['client_name']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Color(0xFF365C52))),
                            const SizedBox(height: 4),
                            Row(children: [
                              const Icon(Icons.place_outlined, size: 13, color: Color(0xFF9FB2AC)),
                              const SizedBox(width: 4),
                              Flexible(child: Text('${text(row['origin_city'])} → ${text(row['destination_city'])}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: Color(0xFF849B94)))),
                            ]),
                          ],
                        )),
                        cellAt(2, Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(text(row['registration_number'], 'Waiting for truck'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Color(0xFF365C52))),
                            const SizedBox(height: 4),
                            Text(text(row['driver_name'], 'No driver yet'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: Color(0xFF849B94))),
                          ],
                        )),
                        cellAt(3, progress(row)),
                        cellAt(4, Text(rs(row['freight_amount']), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: ink))),
                        cellAt(5, Align(alignment: Alignment.centerLeft, child: statusChip(row))),
                        cellAt(6, actions(row)),
                      ],
                    ),
                  ),
                );
              },
            ),
          ),
        ],
      );
    } else {
      body = Column(
        children: [
          if (rows.isEmpty) empty,
          for (final row in rows) ...[
            InkWell(
              onTap: can('nav.shipments') ? () => openRow(row) : null,
              child: Padding(
                padding: const EdgeInsets.fromLTRB(16, 14, 16, 14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(text(row['shipment_number']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: forest)),
                              Text(text(row['consignment_number']), style: const TextStyle(fontSize: 12, color: Color(0xFF8CA19B))),
                            ],
                          ),
                        ),
                        statusChip(row),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Text(text(row['client_name']), style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Color(0xFF365C52))),
                    Text('${text(row['origin_city'])} → ${text(row['destination_city'])} · ${text(row['registration_number'], 'Waiting for truck')}', style: const TextStyle(fontSize: 12, color: Color(0xFF849B94))),
                    const SizedBox(height: 8),
                    Row(children: [Expanded(child: progress(row)), Text(rs(row['freight_amount']), style: const TextStyle(fontWeight: FontWeight.w600, color: ink))]),
                    const SizedBox(height: 10),
                    SingleChildScrollView(scrollDirection: Axis.horizontal, child: actions(row)),
                  ],
                ),
              ),
            ),
            const Divider(color: Color(0xFFEDF2EF)),
          ],
          more,
        ],
      );
    }
    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(24), border: Border.all(color: const Color(0xFFDFE8E4))),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [header, const Divider(color: Color(0xFFEDF2EF)), body],
      ),
    );
  }
}

const _th = TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFF86A099), letterSpacing: 1);

class _CopyButton extends StatefulWidget {
  const _CopyButton({required this.value, required this.label});
  final String value, label;
  @override
  State<_CopyButton> createState() => _CopyButtonState();
}

class _CopyButtonState extends State<_CopyButton> {
  bool done = false;
  @override
  Widget build(BuildContext context) => widget.value.isEmpty
      ? const SizedBox.shrink()
      : Tooltip(
          message: widget.label.replaceAll(' copied', ''),
          child: InkWell(
            borderRadius: BorderRadius.circular(6),
            onTap: () async {
              await Clipboard.setData(ClipboardData(text: widget.value));
              if (!mounted) return;
              setState(() => done = true);
              notify(this.context, widget.label);
              Future<void>.delayed(const Duration(milliseconds: 1500), () {
                if (mounted) setState(() => done = false);
              });
            },
            child: Padding(
              padding: const EdgeInsets.all(5),
              child: Icon(done ? Icons.check_rounded : Icons.copy_rounded, size: 13, color: done ? emerald : const Color(0xFF94A3B8)),
            ),
          ),
        );
}

class _DashPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = const Color(0xFF94A3B8)
      ..strokeWidth = 1;
    for (double x = 0; x < size.width; x += 4) {
      canvas.drawLine(Offset(x, 0), Offset(math.min(x + 2, size.width), 0), paint);
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

/// One KPI card: icon, trend badge (or a neutral tag), label, value that counts up, and a note.
class KpiCard extends StatelessWidget {
  const KpiCard({
    super.key,
    required this.label,
    required this.note,
    required this.icon,
    this.number,
    this.format,
    this.text,
    this.change,
    this.tag,
    this.featured = false,
    this.invert = false,
  });
  final String label, note;
  final IconData icon;
  final num? number;
  final String Function(Object?)? format;
  final String? text, change, tag;
  final bool featured, invert;

  @override
  Widget build(BuildContext context) {
    final up = change == null || !change!.startsWith('-');
    final good = invert ? !up : up;
    final fg = featured ? Colors.white : const Color(0xFF0F172A);
    return Container(
      constraints: const BoxConstraints(minHeight: 196),
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: featured ? forest : Colors.white,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: featured ? forest : const Color(0xFFE2E8F0)),
      ),
      child: Stack(
        children: [
          Positioned(
            right: -32,
            bottom: -40,
            child: Container(
              width: 112,
              height: 112,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: featured ? Colors.white.withValues(alpha: .08) : const Color(0xFFF1F5F9).withValues(alpha: .7),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Container(
                      width: 40,
                      height: 40,
                      decoration: BoxDecoration(
                        color: featured ? Colors.white.withValues(alpha: .18) : const Color(0xFFF1F5F9),
                        borderRadius: BorderRadius.circular(12),
                      ),
                      child: Icon(icon, size: 20, color: featured ? Colors.white : const Color(0xFF475569)),
                    ),
                    const SizedBox(width: 8),
                    Expanded(child: Align(alignment: Alignment.topRight, child: change != null
                      ? Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                        decoration: BoxDecoration(
                          color: featured ? Colors.white.withValues(alpha: .18) : (good ? const Color(0xFFECFDF5) : const Color(0xFFFFF1F2)),
                          borderRadius: BorderRadius.circular(20),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(up ? Icons.north_east_rounded : Icons.south_east_rounded, size: 13, color: featured ? Colors.white : (good ? emerald : const Color(0xFFBE123C))),
                            const SizedBox(width: 3),
                            Text(change!, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: featured ? Colors.white : (good ? emerald : const Color(0xFFBE123C)))),
                          ],
                        ),
                      )
                    : tag != null
                      ? Container(
                          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
                          decoration: BoxDecoration(color: const Color(0xFFF1F5F9), borderRadius: BorderRadius.circular(20)),
                          child: Text(tag!, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF475569))),
                        )
                      : const SizedBox.shrink())),
                  ],
                ),
                const SizedBox(height: 20),
                Text(label, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: featured ? const Color(0xFFECFDF5) : slate)),
                const SizedBox(height: 4),
                FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: number == null
                      ? Text(text ?? '—', style: TextStyle(fontSize: 26, fontWeight: FontWeight.w600, color: fg, letterSpacing: -1))
                      : TweenAnimationBuilder<double>(
                          tween: Tween(begin: 0, end: number!.toDouble()),
                          duration: MediaQuery.disableAnimationsOf(context) ? Duration.zero : const Duration(milliseconds: 700),
                          curve: Curves.easeOut,
                          builder: (context, v, _) => Text(
                            format!(v),
                            style: TextStyle(fontSize: 26, fontWeight: FontWeight.w600, color: fg, letterSpacing: -1, fontFeatures: const [FontFeature.tabularFigures()]),
                          ),
                        ),
                ),
                const SizedBox(height: 8),
                Text(note, style: TextStyle(fontSize: 12, height: 1.35, color: featured ? const Color(0xFFECFDF5).withValues(alpha: .85) : slate)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

/// Segmented buttons with a sliding highlight, like the web's Segmented control.
class Segmented extends StatelessWidget {
  const Segmented({super.key, required this.value, required this.options, required this.onChanged, this.small = false, this.tooltip});
  final String value;
  final Map<String, String> options;
  final ValueChanged<String> onChanged;
  final bool small;
  final String? tooltip;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(4),
    decoration: BoxDecoration(color: const Color(0xFFF1F5F9), borderRadius: BorderRadius.circular(12)),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        for (final entry in options.entries)
          Tooltip(
            message: entry.key == value ? (tooltip ?? '') : '',
            child: GestureDetector(
              onTap: () => onChanged(entry.key),
              child: MouseRegion(
                cursor: SystemMouseCursors.click,
                child: AnimatedContainer(
                  duration: const Duration(milliseconds: 220),
                  curve: Curves.easeOutCubic,
                  height: small ? 28 : 32,
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: entry.key == value ? forest : Colors.transparent,
                    borderRadius: BorderRadius.circular(8),
                    boxShadow: entry.key == value ? const [BoxShadow(color: Color(0x1A000000), blurRadius: 2, offset: Offset(0, 1))] : null,
                  ),
                  child: Text(
                    entry.value,
                    style: TextStyle(fontSize: small ? 12 : 13, fontWeight: FontWeight.w600, color: entry.key == value ? Colors.white : const Color(0xFF475569)),
                  ),
                ),
              ),
            ),
          ),
      ],
    ),
  );
}

/// A compact dropdown button that turns green when a value is chosen (the web's CustomSelect).
class SelectChip extends StatelessWidget {
  const SelectChip({super.key, required this.value, required this.placeholder, required this.options, required this.onChanged});
  final String value, placeholder;
  final Map<String, String> options;
  final ValueChanged<String> onChanged;
  @override
  Widget build(BuildContext context) {
    final on = value.isNotEmpty;
    return PopupMenuButton<String>(
      tooltip: placeholder,
      initialValue: value,
      onSelected: onChanged,
      constraints: const BoxConstraints(minWidth: 200, maxHeight: 420),
      position: PopupMenuPosition.under,
      itemBuilder: (context) => [
        PopupMenuItem(value: '', height: 38, child: Text(placeholder, style: TextStyle(fontSize: 14, fontWeight: value.isEmpty ? FontWeight.w700 : FontWeight.w500))),
        for (final entry in options.entries)
          PopupMenuItem(
            value: entry.key,
            height: 38,
            child: Row(
              children: [
                Expanded(child: Text(entry.value, style: TextStyle(fontSize: 14, fontWeight: entry.key == value ? FontWeight.w700 : FontWeight.w500, color: entry.key == value ? forest : ink))),
                if (entry.key == value) const Icon(Icons.check_rounded, size: 16, color: forest),
              ],
            ),
          ),
      ],
      child: Container(
        height: 36,
        constraints: const BoxConstraints(maxWidth: 220),
        padding: const EdgeInsets.symmetric(horizontal: 12),
        decoration: BoxDecoration(
          color: on ? const Color(0xFFEDF7F4) : Colors.white,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: on ? forest : const Color(0xFFE2E8F0)),
          boxShadow: on ? const [BoxShadow(color: Color(0x1A0F5448), spreadRadius: 2)] : null,
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Flexible(
              child: Text(
                on ? (options[value] ?? value) : placeholder,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 13, fontWeight: on ? FontWeight.w600 : FontWeight.w500, color: on ? forest : const Color(0xFF334155)),
              ),
            ),
            const SizedBox(width: 6),
            Icon(Icons.expand_more_rounded, size: 16, color: on ? forest : const Color(0xFF64748B)),
          ],
        ),
      ),
    );
  }
}

class _DateRangeButton extends StatelessWidget {
  const _DateRangeButton({required this.range, required this.onApply});
  final ({String from, String to}) range;
  final ValueChanged<({String from, String to})> onApply;

  Future<void> open(BuildContext context) async {
    final picked = await showDialog<({String from, String to})>(
      context: context,
      builder: (context) => Dialog(
        insetPadding: const EdgeInsets.all(20),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 360),
          child: Padding(
            padding: const EdgeInsets.all(12),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const Padding(
                  padding: EdgeInsets.fromLTRB(8, 4, 8, 8),
                  child: Text('Date range', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700, color: ink)),
                ),
                for (final preset in _presets)
                  Builder(builder: (context) {
                    final r = preset.range();
                    final on = r.from == range.from && r.to == range.to;
                    return ListTile(
                      dense: true,
                      selected: on,
                      selectedTileColor: const Color(0xFFEDF7F4),
                      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
                      title: Text(preset.label, style: const TextStyle(fontWeight: FontWeight.w600)),
                      subtitle: Text(preset.description, style: const TextStyle(fontSize: 12, color: muted)),
                      trailing: on ? const Icon(Icons.check_rounded, color: forest, size: 18) : null,
                      onTap: () => Navigator.of(context).pop(r),
                    );
                  }),
                const Divider(),
                TextButton.icon(
                  onPressed: () async {
                    final custom = await showDateRangePicker(
                      context: context,
                      firstDate: DateTime(2015),
                      lastDate: DateTime.now().add(const Duration(days: 365)),
                      initialDateRange: DateTimeRange(start: DateTime.parse(range.from), end: DateTime.parse(range.to)),
                    );
                    if (custom != null && context.mounted) Navigator.of(context).pop((from: isoDate(custom.start), to: isoDate(custom.end)));
                  },
                  icon: const Icon(Icons.date_range_rounded),
                  label: const Text('Custom range…'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
    if (picked != null) onApply(picked);
  }

  @override
  Widget build(BuildContext context) => InkWell(
    onTap: () => open(context),
    borderRadius: BorderRadius.circular(12),
    child: Container(
      height: 38,
      padding: const EdgeInsets.symmetric(horizontal: 12),
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0xFFE2E8F0))),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Icon(Icons.calendar_month_outlined, size: 16, color: Color(0xFF334155)),
          const SizedBox(width: 8),
          const Text('Date range', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Color(0xFF334155))),
          const SizedBox(width: 8),
          Flexible(child: Text('${prettyDate(range.from)} – ${prettyDate(range.to)}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, color: slate))),
          const SizedBox(width: 6),
          const Icon(Icons.expand_more_rounded, size: 16, color: slate),
        ],
      ),
    ),
  );
}

class _DashboardSkeleton extends StatelessWidget {
  const _DashboardSkeleton();
  @override
  Widget build(BuildContext context) {
    Widget block(double h, [double r = 18]) => Container(height: h, decoration: BoxDecoration(color: const Color(0xFFE3ECE8), borderRadius: BorderRadius.circular(r)));
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: .5, end: 1),
      duration: const Duration(milliseconds: 900),
      builder: (context, v, child) => Opacity(opacity: v, child: child),
      child: ListView(
        padding: const EdgeInsets.all(20),
        physics: const NeverScrollableScrollPhysics(),
        children: [
          block(104, 16),
          const SizedBox(height: 20),
          Row(children: [for (var i = 0; i < 3; i++) ...[if (i > 0) const SizedBox(width: 16), Expanded(child: block(190, 22))]]),
          const SizedBox(height: 20),
          block(420),
          const SizedBox(height: 16),
          const Center(child: Text('Loading dashboard', style: TextStyle(color: muted, fontWeight: FontWeight.w600))),
        ],
      ),
    );
  }
}
