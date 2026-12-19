import 'dart:async';
import 'dart:convert';
import 'dart:typed_data';

import 'package:file_selector/file_selector.dart';
import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/api.dart';
import '../ui/design.dart';
import '../ui/web_kit.dart';
import 'overview.dart' show isoDate;
import 'resources.dart' show VehicleView;

// Fuel & expenses, built like components/fleetpulse/expenses-workspace.tsx.

typedef ExpenseType = ({String label, IconData icon, Color bg, Color fg, Color color});
const Map<String, ExpenseType> expenseTypes = {
  'fuel': (label: 'Diesel / fuel', icon: Icons.local_gas_station_outlined, bg: Color(0xFFF0FDFA), fg: Color(0xFF0F766E), color: Color(0xFF0F766E)),
  'toll': (label: 'Toll', icon: Icons.payments_outlined, bg: Color(0xFFFEFCE8), fg: Color(0xFFA16207), color: Color(0xFFCA8A04)),
  'challan': (label: 'Route challan', icon: Icons.gpp_maybe_outlined, bg: Color(0xFFFEF2F2), fg: Color(0xFFB91C1C), color: Color(0xFFDC2626)),
  'driver': (label: 'Driver (food / allowance)', icon: Icons.restaurant_outlined, bg: Color(0xFFEEF2FF), fg: Color(0xFF4338CA), color: Color(0xFF4F46E5)),
  'maintenance': (label: 'Maintenance / repair', icon: Icons.build_outlined, bg: Color(0xFFFFF7ED), fg: Color(0xFFC2410C), color: Color(0xFFEA580C)),
  'parking': (label: 'Parking', icon: Icons.local_parking_rounded, bg: Color(0xFFF5F3FF), fg: Color(0xFF6D28D9), color: Color(0xFF7C3AED)),
  'insurance': (label: 'Insurance', icon: Icons.verified_user_outlined, bg: Color(0xFFF0F9FF), fg: Color(0xFF0369A1), color: Color(0xFF0284C7)),
  'other': (label: 'Other', icon: Icons.receipt_outlined, bg: slate100, fg: Color(0xFF475569), color: Color(0xFF64748B)),
};
ExpenseType catOf(Object? key) => expenseTypes[text(key, 'other')] ?? expenseTypes['other']!;

typedef _St = ({String label, Color bg, Color fg, Color bar, IconData icon});
const Map<String, _St> _status = {
  'paid': (label: 'Paid', bg: Color(0xFFECFDF5), fg: emerald, bar: Color(0xFF10B981), icon: Icons.check_circle_outline_rounded),
  'pending': (label: 'Waiting for approval', bg: Color(0xFFFFFBEB), fg: amberInk, bar: Color(0xFFF59E0B), icon: Icons.schedule_rounded),
  'rejected': (label: 'Rejected', bg: Color(0xFFFFF1F2), fg: Color(0xFFBE123C), bar: Color(0xFFF43F5E), icon: Icons.block_rounded),
};

String compactMoney(Object? value) => 'Rs ${NumberFormat.compact(locale: 'en_PK').format(amount(value))}';

class ExpenseStatusPill extends StatelessWidget {
  const ExpenseStatusPill(this.status, {super.key});
  final String status;
  @override
  Widget build(BuildContext context) {
    final s = _status[status] ?? _status['paid']!;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(color: s.bg, borderRadius: BorderRadius.circular(20), border: Border.all(color: s.bar.withValues(alpha: .35))),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        Icon(s.icon, size: 11, color: s.fg),
        const SizedBox(width: 4),
        Text(s.label, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: s.fg)),
      ]),
    );
  }
}

class CategoryIcon extends StatelessWidget {
  const CategoryIcon(this.category, {super.key, this.size = 36});
  final Object? category;
  final double size;
  @override
  Widget build(BuildContext context) {
    final c = catOf(category);
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(color: c.bg, borderRadius: BorderRadius.circular(size * .3), border: Border.all(color: c.fg.withValues(alpha: .2))),
      child: Icon(c.icon, size: size * .44, color: c.fg),
    );
  }
}

class ExpensesPage extends StatefulWidget {
  const ExpensesPage(this.api, {super.key});
  final FleetApi api;
  @override
  State<ExpensesPage> createState() => _ExpensesPageState();
}

class _ExpensesPageState extends State<ExpensesPage> {
  static const pageSize = 50;
  final query = TextEditingController();
  final scroll = ScrollController();
  late DateTimeRange range = _lastDays(90);
  String category = 'all', status = 'all', sort = 'newest';
  Json data = {};
  List<Json> rows = [];
  int total = 0, page = 1;
  bool ready = false, loading = true, loadingMore = false;
  Timer? debounce;
  int ticket = 0;
  FleetApi get api => widget.api;

  static DateTimeRange _lastDays(int days) {
    final now = DateTime.now();
    final to = DateTime(now.year, now.month, now.day);
    return DateTimeRange(start: to.subtract(Duration(days: days - 1)), end: to);
  }

  @override
  void initState() {
    super.initState();
    scroll.addListener(() {
      if (scroll.hasClients && scroll.position.extentAfter < 120) unawaited(loadMore());
    });
    unawaited(load());
  }

  @override
  void dispose() {
    debounce?.cancel();
    query.dispose();
    scroll.dispose();
    super.dispose();
  }

  Map<String, String> params(int p, [int size = pageSize]) => {
    'from': isoDate(range.start),
    'to': isoDate(range.end),
    'category': category,
    'status': status,
    'sort': sort,
    'page': '$p',
    'pageSize': '$size',
    if (query.text.trim().isNotEmpty) 'q': query.text.trim(),
  };

  Future<void> load() async {
    final mine = ++ticket;
    setState(() => loading = true);
    try {
      final result = await api.getObject('/api/expenses', params(1));
      if (!mounted || mine != ticket) return;
      setState(() {
        data = result;
        rows = records(result['transactions']);
        total = amount(result['total']).toInt();
        page = 1;
      });
    } catch (failure) {
      if (mounted && mine == ticket) notify(context, failure.toString());
    } finally {
      if (mounted && mine == ticket) {
        setState(() {
          loading = false;
          ready = true;
        });
      }
    }
  }

  Future<void> loadMore() async {
    if (loading || loadingMore || rows.length >= total) return;
    final mine = ticket;
    setState(() => loadingMore = true);
    try {
      final result = await api.getObject('/api/expenses', params(page + 1));
      if (!mounted || mine != ticket) return;
      setState(() {
        rows = [...rows, ...records(result['transactions'])];
        total = amount(result['total']).toInt();
        page++;
      });
    } catch (failure) {
      if (mounted) notify(context, failure.toString());
    } finally {
      if (mounted) setState(() => loadingMore = false);
    }
  }

  void filter(VoidCallback change) {
    setState(change);
    unawaited(load());
  }

  Future<void> pickRange() async {
    final picked = await showDialog<DateTimeRange>(
      context: context,
      builder: (context) => SimpleDialog(
        title: const Text('Expense date range'),
        children: [
          for (final (label, days) in [('7 days', 7), ('30 days', 30), ('90 days', 90), ('12 months', 365)])
            SimpleDialogOption(onPressed: () => Navigator.pop(context, _lastDays(days)), child: Text(label)),
          SimpleDialogOption(
            onPressed: () async {
              final custom = await showDateRangePicker(context: context, firstDate: DateTime(2015), lastDate: DateTime.now(), initialDateRange: range);
              if (custom != null && context.mounted) Navigator.pop(context, custom);
            },
            child: const Text('Custom dates…'),
          ),
        ],
      ),
    );
    if (picked != null) filter(() => range = picked);
  }

  Future<void> add() async {
    final saved = await pushPage<bool>(context, 'Add an expense', ExpenseForm(api));
    if (saved == true && mounted) unawaited(load());
  }

  Future<void> edit(Json row) async {
    final saved = await pushPage<bool>(context, 'Edit expense', ExpenseForm(api, row: row));
    if (saved == true && mounted) unawaited(load());
  }

  Future<void> open(Json row) async {
    await pushPage<void>(context, 'Expense details', ExpenseView(api, row));
    if (mounted) unawaited(load());
  }

  Future<void> remove(Json row) async {
    if (!await confirmAction(context, 'Delete ${text(row['expense_number'])}?', 'It moves to the archive. You can restore it for 30 days.')) return;
    try {
      await api.delete('/api/expenses/${Uri.encodeComponent(text(row['id'], ''))}');
      if (mounted) {
        notify(context, 'Expense deleted');
        unawaited(load());
      }
    } catch (failure) {
      if (mounted) notify(context, failure.toString());
    }
  }

  Future<void> exportCsv() async {
    final all = <Json>[];
    try {
      for (var p = 1; p <= (total / 200).ceil().clamp(1, 30); p++) {
        all.addAll(records((await api.getObject('/api/expenses', params(p, 200)))['transactions']));
      }
    } catch (failure) {
      if (mounted) notify(context, failure.toString());
      return;
    }
    String cell(Object? v) => '"${text(v, '').replaceAll('"', '""')}"';
    final lines = [
      'Expense #,Date,Vendor,Category,Vehicle,Shipment,Load,Status,Amount,Receipt',
      for (final r in all)
        [r['expense_number'], text(r['incurred_at'], '').split('T').first, r['vendor'], r['category'], r['registration_number'], r['shipment_number'], r['load_number'], r['status'], r['amount'], r['receipt_number']].map(cell).join(','),
    ].join('\n');
    final location = await getSaveLocation(suggestedName: 'fleetpulse-expenses-${isoDate(DateTime.now())}.csv');
    if (location == null) return;
    await XFile.fromData(Uint8ListCodec.encode(lines), mimeType: 'text/csv', name: 'expenses.csv').saveTo(location.path);
    if (mounted) notify(context, 'Expense CSV downloaded');
  }

  @override
  Widget build(BuildContext context) {
    if (!ready) return const Center(child: CircularProgressIndicator.adaptive());
    final summary = object(data['summary']);
    final rangeText = '${day(isoDate(range.start))} – ${day(isoDate(range.end))}';
    final spend = amount(summary['period_spend']);
    final breakdown = records(data['breakdown']);
    final breakdownTotal = breakdown.fold<num>(0, (s, b) => s + amount(b['amount']));
    final trend = records(data['trend']);
    final byVehicle = records(data['by_vehicle']);
    final vehiclePeak = byVehicle.fold<num>(1, (p, v) => amount(v['amount']) > p ? amount(v['amount']) : p);
    final byStatus = {for (final r in records(data['by_status'])) text(r['status'], ''): r};
    final statusSum = ['paid', 'pending', 'rejected'].fold<num>(0, (s, k) => s + amount(byStatus[k]?['amount']));

    return LayoutBuilder(builder: (context, box) {
      final width = box.maxWidth;
      final pad = width >= 1024 ? 24.0 : 16.0;
      final kpis = ResponsiveGrid(minWidth: 230, spacing: 12, children: [
        StatTile(label: 'Spent in period', value: money(spend), sub: '$rangeText · rejected not counted', icon: Icons.paid_outlined, bg: slate100, fg: const Color(0xFF475569), valueColor: slate900),
        StatTile(
          label: 'Fuel cost',
          value: money(summary['fuel_cost']),
          sub: '${NumberFormat('#,##0', 'en_PK').format(amount(summary['fuel_liters']))} liters · ${spend > 0 ? (amount(summary['fuel_cost']) / spend * 100).round() : 0}% of spend',
          icon: Icons.local_gas_station_outlined,
          bg: const Color(0xFFF0FDFA),
          fg: const Color(0xFF0F766E),
          valueColor: slate900,
          selected: category == 'fuel',
          onTap: () => filter(() => category = category == 'fuel' ? 'all' : 'fuel'),
        ),
        StatTile(label: 'Cost per km', value: money(summary['cost_per_km']), sub: 'All trucks · selected dates', icon: Icons.speed_rounded, bg: const Color(0xFFF0F9FF), fg: const Color(0xFF0369A1), valueColor: slate900),
        StatTile(
          label: 'Waiting for approval',
          value: count(summary['pending_count']),
          sub: '${money(summary['pending_amount'])} · all dates',
          icon: Icons.warning_amber_rounded,
          bg: const Color(0xFFFFFBEB),
          fg: amberInk,
          valueColor: slate900,
          selected: status == 'pending',
          onTap: () => filter(() => status = status == 'pending' ? 'all' : 'pending'),
        ),
      ]);

      final monthChart = PanelCard(
        title: 'Spend by month',
        aside: Container(
          padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
          decoration: BoxDecoration(color: slate100, borderRadius: BorderRadius.circular(20)),
          child: Text(rangeText, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF475569))),
        ),
        padding: const EdgeInsets.fromLTRB(12, 16, 16, 12),
        child: SizedBox(
          height: 250,
          child: trend.isEmpty
              ? const Center(child: Text('No expenses in these dates.', style: TextStyle(fontSize: 14, color: slate400)))
              : BarChart(BarChartData(
                  gridData: FlGridData(drawVerticalLine: false, getDrawingHorizontalLine: (_) => const FlLine(color: slate100, strokeWidth: 1)),
                  borderData: FlBorderData(show: false),
                  titlesData: FlTitlesData(
                    topTitles: const AxisTitles(),
                    rightTitles: const AxisTitles(),
                    leftTitles: AxisTitles(sideTitles: SideTitles(showTitles: true, reservedSize: 52, getTitlesWidget: (v, meta) => Text(compactMoney(v).replaceFirst('Rs ', ''), style: const TextStyle(fontSize: 11, color: slate400)))),
                    bottomTitles: AxisTitles(sideTitles: SideTitles(showTitles: true, getTitlesWidget: (v, meta) => Padding(padding: const EdgeInsets.only(top: 6), child: Text(text(trend[v.toInt()]['label'], ''), style: const TextStyle(fontSize: 11, color: slate400))))),
                  ),
                  barTouchData: BarTouchData(touchTooltipData: BarTouchTooltipData(
                    getTooltipColor: (_) => Colors.white,
                    tooltipBorder: const BorderSide(color: slate200),
                    tooltipBorderRadius: BorderRadius.circular(12),
                    getTooltipItem: (group, _, rod, _) => BarTooltipItem('${text(trend[group.x]['label'])}\n', const TextStyle(fontWeight: FontWeight.w600, color: slate900, fontSize: 12), children: [TextSpan(text: 'Spent ${money(rod.toY)}', style: const TextStyle(fontWeight: FontWeight.w400, color: Color(0xFF475569)))]),
                  )),
                  barGroups: [
                    for (final (i, t) in trend.indexed)
                      BarChartGroupData(x: i, barRods: [BarChartRodData(toY: amount(t['amount']).toDouble(), color: const Color(0xFF0F766E), width: 36, borderRadius: const BorderRadius.vertical(top: Radius.circular(4)))]),
                  ],
                )),
        ),
      );

      final typeCard = PanelCard(
        title: 'Spend by type',
        aside: Text(money(breakdownTotal), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: slate900)),
        padding: const EdgeInsets.all(16),
        child: breakdown.isEmpty
            ? const Padding(padding: EdgeInsets.symmetric(vertical: 24), child: Center(child: Text('No expenses in these dates.', style: TextStyle(fontSize: 14, color: slate400))))
            : Column(children: [
                const Align(alignment: Alignment.centerLeft, child: Text('Click a type to filter the list', style: TextStyle(fontSize: 12, color: slate500))),
                const SizedBox(height: 8),
                for (final b in breakdown)
                  Builder(builder: (context) {
                    final pct = breakdownTotal > 0 ? amount(b['amount']) / breakdownTotal * 100 : 0.0;
                    final on = category == b['category'];
                    return InkWell(
                      onTap: () => filter(() => category = on ? 'all' : text(b['category'], 'all')),
                      borderRadius: BorderRadius.circular(12),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
                        decoration: BoxDecoration(color: on ? slate100 : null, borderRadius: BorderRadius.circular(12)),
                        child: Column(children: [
                          Row(children: [
                            CategoryIcon(b['category'], size: 28),
                            const SizedBox(width: 8),
                            Expanded(child: Text(catOf(b['category']).label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: slate700))),
                            Text(compactMoney(b['amount']), style: const TextStyle(fontSize: 12, color: slate500)),
                            SizedBox(width: 44, child: Text('${pct > 0 && pct < 1 ? '<1' : pct.round()}%', textAlign: TextAlign.right, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: slate900))),
                          ]),
                          Padding(
                            padding: const EdgeInsets.only(left: 36, top: 6),
                            child: MiniBar(percent: pct == 0 ? 0 : pct.clamp(1.5, 100).toDouble(), color: const Color(0xFF0F766E), showLabel: false),
                          ),
                        ]),
                      ),
                    );
                  }),
              ]),
      );

      final trucksCard = PanelCard(
        title: 'Trucks that cost the most',
        padding: const EdgeInsets.all(20),
        child: byVehicle.isEmpty
            ? const Padding(padding: EdgeInsets.symmetric(vertical: 20), child: Center(child: Text('No truck expenses in these dates.', style: TextStyle(fontSize: 14, color: slate400))))
            : ResponsiveGrid(minWidth: 280, maxColumns: 2, spacing: 12, children: [
                for (final (i, v) in byVehicle.indexed)
                  InkWell(
                    onTap: () => pushPage<void>(context, 'View vehicle', VehicleView(api, text(v['id'], ''))),
                    child: Column(children: [
                      Row(children: [
                        Container(width: 24, height: 24, alignment: Alignment.center, decoration: const BoxDecoration(color: slate100, shape: BoxShape.circle), child: Text('${i + 1}', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF475569)))),
                        const SizedBox(width: 8),
                        Expanded(child: Text(text(v['registration_number']), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: slate900))),
                        Text('${count(v['count'])} entries  ', style: const TextStyle(fontSize: 12, color: slate400)),
                        Text(compactMoney(v['amount']), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: slate900)),
                      ]),
                      Padding(padding: const EdgeInsets.only(left: 32, top: 6), child: MiniBar(percent: amount(v['amount']) / vehiclePeak * 100, color: const Color(0xFF4F46E5), showLabel: false)),
                    ]),
                  ),
              ]),
      );

      final approvalCard = WebCard(
        borderColor: slate200,
        padding: const EdgeInsets.all(20),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            const Expanded(child: Text('By approval', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: slate900))),
            Text(money(statusSum), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: slate900)),
          ]),
          if (statusSum > 0) ...[
            const SizedBox(height: 12),
            ClipRRect(
              borderRadius: BorderRadius.circular(8),
              child: SizedBox(
                height: 12,
                child: Row(children: [
                  for (final k in ['paid', 'pending', 'rejected'])
                    if (amount(byStatus[k]?['amount']) > 0) Expanded(flex: (amount(byStatus[k]?['amount']) / statusSum * 1000).round().clamp(1, 1000), child: Container(margin: const EdgeInsets.only(right: 2), color: _status[k]!.bar)),
                ]),
              ),
            ),
          ],
          const SizedBox(height: 10),
          for (final k in ['paid', 'pending', 'rejected'])
            InkWell(
              onTap: () => filter(() => status = status == k ? 'all' : k),
              borderRadius: BorderRadius.circular(8),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
                decoration: BoxDecoration(color: status == k ? slate100 : null, borderRadius: BorderRadius.circular(8)),
                child: Row(children: [
                  Icon(_status[k]!.icon, size: 14, color: _status[k]!.bar),
                  const SizedBox(width: 8),
                  Expanded(child: Text.rich(TextSpan(children: [TextSpan(text: _status[k]!.label), TextSpan(text: ' · ${count(byStatus[k]?['count'] ?? 0)}', style: const TextStyle(color: slate400))]), style: const TextStyle(fontSize: 14, color: slate700))),
                  Text(money(byStatus[k]?['amount']), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: slate900)),
                ]),
              ),
            ),
        ]),
      );

      Widget chip(String label, bool on, VoidCallback onTap, {Color? dot}) => Padding(
        padding: const EdgeInsets.only(right: 6),
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(20),
          child: Container(
            height: 32,
            padding: const EdgeInsets.symmetric(horizontal: 12),
            decoration: BoxDecoration(color: on ? slate900 : Colors.white, borderRadius: BorderRadius.circular(20), border: Border.all(color: on ? slate900 : slate200)),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              if (dot != null) ...[Container(width: 6, height: 6, decoration: BoxDecoration(color: dot, shape: BoxShape.circle)), const SizedBox(width: 6)],
              Text(label, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: on ? Colors.white : const Color(0xFF475569))),
            ]),
          ),
        ),
      );

      final table = width >= 1000;
      final list = WebCard(
        borderColor: slate200,
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, alignment: WrapAlignment.spaceBetween, children: [
                Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                  const Text('Expenses', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: slate900)),
                  Text('${NumberFormat.decimalPattern('en_PK').format(total)} expenses found', style: const TextStyle(fontSize: 12, color: slate500)),
                ]),
                Row(mainAxisSize: MainAxisSize.min, children: [
                  SizedBox(
                    width: width >= 760 ? 380 : width - pad * 2 - 32 - 150 - 56,
                    child: TextField(
                      controller: query,
                      onChanged: (_) {
                        setState(() => loading = true);
                        debounce?.cancel();
                        debounce = Timer(const Duration(milliseconds: 220), load);
                      },
                      decoration: InputDecoration(
                        isDense: true,
                        hintText: 'Search expense no., truck, trip or place…',
                        fillColor: slate50,
                        prefixIcon: loading
                            ? const Padding(padding: EdgeInsets.all(12), child: SizedBox.square(dimension: 14, child: CircularProgressIndicator(strokeWidth: 2)))
                            : const Icon(Icons.search_rounded, size: 16, color: slate400),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  SizedBox(
                    width: 150,
                    child: DropdownButtonFormField<String>(
                      initialValue: sort,
                      isExpanded: true,
                      isDense: true,
                      style: const TextStyle(fontFamily: fontFamily, fontSize: 12, color: slate900),
                      items: const [
                        DropdownMenuItem(value: 'newest', child: Text('Newest first')),
                        DropdownMenuItem(value: 'oldest', child: Text('Oldest first')),
                        DropdownMenuItem(value: 'amount_desc', child: Text('Highest amount')),
                        DropdownMenuItem(value: 'amount_asc', child: Text('Lowest amount')),
                      ],
                      onChanged: (v) => filter(() => sort = v ?? 'newest'),
                    ),
                  ),
                  const SizedBox(width: 8),
                  RowIcon(Icons.refresh_rounded, 'Refresh expense data', load, bordered: true),
                ]),
              ]),
              const SizedBox(height: 12),
              SizedBox(
                height: 32,
                child: ListView(scrollDirection: Axis.horizontal, children: [
                  chip('All types', category == 'all', () => filter(() => category = 'all')),
                  for (final e in expenseTypes.entries) chip(e.value.label, category == e.key, () => filter(() => category = e.key), dot: e.value.color),
                  Container(width: 1, margin: const EdgeInsets.symmetric(horizontal: 4, vertical: 4), color: slate200),
                  chip('All statuses', status == 'all', () => filter(() => status = 'all')),
                  for (final e in _status.entries) chip(e.value.label, status == e.key, () => filter(() => status = e.key), dot: e.value.bar),
                ]),
              ),
            ]),
          ),
          const Divider(color: slate100),
          if (table)
            Container(
              color: slate50,
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
              child: const Row(children: [
                Expanded(flex: 26, child: Text('EXPENSE', style: _th)),
                Expanded(flex: 20, child: Text('PLACE / SLIP', style: _th)),
                Expanded(flex: 18, child: Text('TRUCK / TRIP', style: _th)),
                Expanded(flex: 13, child: Text('STATUS', style: _th)),
                Expanded(flex: 11, child: Text('AMOUNT', textAlign: TextAlign.right, style: _th)),
                SizedBox(width: 120),
              ]),
            ),
          ConstrainedBox(
            constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * .68),
            child: rows.isEmpty
                ? Padding(
                    padding: const EdgeInsets.symmetric(vertical: 48),
                    child: loading
                        ? const Center(child: Text('Loading expenses', style: TextStyle(color: slate500)))
                        : const Column(children: [
                            Icon(Icons.receipt_long_outlined, size: 28, color: Color(0xFFCBD5E1)),
                            SizedBox(height: 12),
                            Text('No matching expenses', style: TextStyle(fontWeight: FontWeight.w600, color: Color(0xFF475569))),
                            Text('Change the filters or record a new expense.', style: TextStyle(fontSize: 14, color: slate400)),
                          ]),
                  )
                : ListView.separated(
                    controller: scroll,
                    shrinkWrap: true,
                    itemCount: rows.length + (loadingMore ? 1 : 0),
                    separatorBuilder: (_, _) => const Divider(color: slate100),
                    itemBuilder: (context, i) {
                      if (i == rows.length) return const Padding(padding: EdgeInsets.all(12), child: Center(child: Text('Loading more', style: TextStyle(fontSize: 12, color: slate500))));
                      return table ? tableRow(rows[i]) : cardRow(rows[i]);
                    },
                  ),
          ),
          const Divider(color: slate100),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            child: Row(children: [
              Expanded(child: Text('Showing ${rows.length} of $total', style: const TextStyle(fontSize: 12, color: slate500))),
              Text(loading ? 'Loading expenses' : loadingMore ? 'Loading more' : rows.length < total ? 'Scroll to load more' : 'All expenses loaded', style: const TextStyle(fontSize: 12, color: slate500)),
            ]),
          ),
        ]),
      );

      return RefreshIndicator(
        onRefresh: load,
        child: ListView(
          padding: EdgeInsets.fromLTRB(pad, width >= 1024 ? 28 : 16, pad, 24),
          children: [
            Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.end, spacing: 12, runSpacing: 12, children: [
              const Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                Text('ACCOUNTS', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: slate500, letterSpacing: 1.5)),
                SizedBox(height: 4),
                Text('Fuel & Expenses', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w700, color: slate900, letterSpacing: -.6)),
                SizedBox(height: 4),
                Text('Track fuel and other costs, and profit per trip.', style: TextStyle(fontSize: 14, color: slate500)),
              ]),
              Wrap(spacing: 8, runSpacing: 8, children: [
                OutlinedButton.icon(onPressed: pickRange, icon: const Icon(Icons.event_outlined, size: 16), label: Text(rangeText)),
                OutlinedButton.icon(onPressed: exportCsv, icon: const Icon(Icons.download_rounded, size: 16), label: const Text('Export CSV')),
                FilledButton.icon(onPressed: add, icon: const Icon(Icons.add_rounded, size: 17), label: const Text('Add expense')),
              ]),
            ]),
            const SizedBox(height: 20),
            kpis,
            const SizedBox(height: 20),
            SplitLayout(sideWidth: width * .38, breakpoint: 1180, main: [monthChart], side: [typeCard]),
            const SizedBox(height: 20),
            SplitLayout(sideWidth: width * .38, breakpoint: 1180, main: [trucksCard], side: [approvalCard]),
            const SizedBox(height: 20),
            list,
          ],
        ),
      );
    });
  }

  Widget truckTrip(Json e) => Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
    if (e['registration_number'] != null)
      Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
        decoration: BoxDecoration(color: slate100, borderRadius: BorderRadius.circular(6)),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          const Icon(Icons.local_shipping_outlined, size: 11, color: slate700),
          const SizedBox(width: 5),
          Text(text(e['registration_number']), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: slate700)),
        ]),
      )
    else
      const Text('No truck', style: TextStyle(fontSize: 12, color: slate400)),
    const SizedBox(height: 2),
    Text(text(e['load_number'] ?? e['shipment_number'], 'No trip'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: slate400)),
  ]);

  Widget expenseCell(Json e) => Row(children: [
    CategoryIcon(e['category']),
    const SizedBox(width: 12),
    Expanded(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text.rich(
          TextSpan(children: [
            TextSpan(text: catOf(e['category']).label),
            if (e['liters'] != null) TextSpan(text: '  ${count(e['liters'])} L', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: slate400)),
          ]),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: slate900),
        ),
        Text('${text(e['expense_number'])} · ${day(e['incurred_at'])}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: slate400)),
      ]),
    ),
  ]);

  Widget rowActions(Json e) => Row(mainAxisSize: MainAxisSize.min, children: [
    RowIcon(Icons.visibility_outlined, 'View', () => open(e)),
    RowIcon(Icons.edit_outlined, 'Edit', () => edit(e)),
    RowIcon(Icons.delete_outline_rounded, 'Delete', () => remove(e), danger: true),
  ]);

  Widget tableRow(Json e) => InkWell(
    onTap: () => open(e),
    hoverColor: slate50,
    child: Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
      child: Row(children: [
        Expanded(flex: 26, child: expenseCell(e)),
        Expanded(
          flex: 20,
          child: Padding(
            padding: const EdgeInsets.only(left: 12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(text(e['vendor']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, color: Color(0xFF1E293B))),
              Text(e['receipt_number'] == null ? 'No slip no.' : '#${text(e['receipt_number'])}', style: const TextStyle(fontSize: 12, color: slate400)),
            ]),
          ),
        ),
        Expanded(flex: 18, child: Padding(padding: const EdgeInsets.only(left: 12), child: truckTrip(e))),
        Expanded(flex: 13, child: Padding(padding: const EdgeInsets.only(left: 12), child: Align(alignment: Alignment.centerLeft, child: ExpenseStatusPill(text(e['status'], 'paid'))))),
        Expanded(flex: 11, child: Text(money(e['amount']), textAlign: TextAlign.right, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: slate900))),
        SizedBox(width: 120, child: Align(alignment: Alignment.centerRight, child: rowActions(e))),
      ]),
    ),
  );

  Widget cardRow(Json e) => InkWell(
    onTap: () => open(e),
    child: Padding(
      padding: const EdgeInsets.all(14),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [Expanded(child: expenseCell(e)), const SizedBox(width: 8), Text(money(e['amount']), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: slate900))]),
        const SizedBox(height: 10),
        Row(children: [
          Expanded(child: truckTrip(e)),
          ExpenseStatusPill(text(e['status'], 'paid')),
          const SizedBox(width: 4),
          rowActions(e),
        ]),
      ]),
    ),
  );
}

const _th = TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: slate500, letterSpacing: .6);

/// Encodes CSV text as UTF-8 bytes.
class Uint8ListCodec {
  static Uint8List encode(String value) => Uint8List.fromList(const Utf8Encoder().convert(value));
}

// ---------------------------------------------------------------- One expense

class ExpenseView extends StatefulWidget {
  const ExpenseView(this.api, this.initial, {super.key});
  final FleetApi api;
  final Json initial;
  @override
  State<ExpenseView> createState() => _ExpenseViewState();
}

class _ExpenseViewState extends State<ExpenseView> {
  late Json e = widget.initial;
  List<Json>? slips;
  bool busy = false, uploading = false;
  int history = 0;
  FleetApi get api => widget.api;
  String get id => Uri.encodeComponent(text(widget.initial['id'], ''));

  @override
  void initState() {
    super.initState();
    unawaited(refresh());
  }

  Future<void> refresh() async {
    try {
      final next = await api.getObject('/api/expenses/$id');
      if (mounted) setState(() => e = next);
    } catch (_) {}
    try {
      final list = records(await api.get('/api/expenses/$id/slips'));
      if (mounted) setState(() => slips = list);
    } catch (_) {
      if (mounted) setState(() => slips = []);
    }
  }

  Future<void> setStatus(String status) async {
    setState(() => busy = true);
    try {
      await api.patch('/api/expenses/$id', {'status': status});
      if (mounted) notify(context, status == 'paid' ? 'Marked as paid' : status == 'rejected' ? 'Expense rejected' : 'Sent back for approval');
      await refresh();
      if (mounted) setState(() => history++);
    } catch (failure) {
      if (mounted) notify(context, failure.toString());
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> upload() async {
    const group = XTypeGroup(label: 'Slips', extensions: ['jpg', 'jpeg', 'png', 'webp', 'pdf'], mimeTypes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'], uniformTypeIdentifiers: ['public.jpeg', 'public.png', 'org.webmproject.webp', 'com.adobe.pdf']);
    final files = await openFiles(acceptedTypeGroups: [group]);
    if (files.isEmpty) return;
    setState(() => uploading = true);
    try {
      for (final file in files) {
        final bytes = await file.readAsBytes();
        final name = file.name.toLowerCase();
        final type = name.endsWith('.png') ? 'image/png' : name.endsWith('.webp') ? 'image/webp' : name.endsWith('.pdf') ? 'application/pdf' : 'image/jpeg';
        if (bytes.length > 5 * 1024 * 1024) throw const FleetApiError('Use JPG, PNG, WEBP or PDF files up to 5 MB each');
        await api.postFile('/api/expenses/$id/slips', bytes, file.name, type);
      }
      if (mounted) notify(context, 'Slip uploaded');
      await refresh();
      if (mounted) setState(() => history++);
    } catch (failure) {
      if (mounted) notify(context, failure.toString());
    } finally {
      if (mounted) setState(() => uploading = false);
    }
  }

  Future<void> removeSlip(Json slip) async {
    if (!await confirmAction(context, 'Remove this slip?', text(slip['file_name']))) return;
    try {
      await api.delete('/api/expenses/$id/slips/${Uri.encodeComponent(text(slip['id'], ''))}');
      await refresh();
      if (mounted) setState(() => history++);
    } catch (failure) {
      if (mounted) notify(context, failure.toString());
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = catOf(e['category']);
    final s = text(e['status'], 'paid');
    final liters = amount(e['liters']);
    final rate = e['category'] == 'fuel' && liters > 0 ? amount(e['amount']) / liters : null;
    final header = WebCard(
      borderColor: slate200,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Container(height: 4, color: c.color),
        Padding(
          padding: const EdgeInsets.all(24),
          child: Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, spacing: 20, runSpacing: 16, children: [
            Row(mainAxisSize: MainAxisSize.min, children: [
              CategoryIcon(e['category'], size: 56),
              const SizedBox(width: 16),
              Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Wrap(spacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                    decoration: BoxDecoration(color: slate100, borderRadius: BorderRadius.circular(6)),
                    child: Text(text(e['expense_number']), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF475569))),
                  ),
                  ExpenseStatusPill(s),
                  Text(c.label, style: const TextStyle(fontSize: 12, color: slate500)),
                ]),
                const SizedBox(height: 6),
                Text(money(e['amount']), style: const TextStyle(fontSize: 30, fontWeight: FontWeight.w900, color: slate900, letterSpacing: -.6)),
                Text([text(e['vendor'], ''), day(e['incurred_at'])].where((v) => v.isNotEmpty).join(' · '), style: const TextStyle(fontSize: 14, color: slate500)),
              ]),
            ]),
            Wrap(spacing: 8, runSpacing: 8, children: [
              IconButton(
                tooltip: 'Delete',
                onPressed: () async {
                  if (!await confirmAction(context, 'Delete ${text(e['expense_number'])}?', 'It moves to the archive. You can restore it for 30 days.')) return;
                  try {
                    await api.delete('/api/expenses/$id');
                    if (context.mounted) Navigator.of(context).pop();
                  } catch (failure) {
                    if (context.mounted) notify(context, failure.toString());
                  }
                },
                icon: const Icon(Icons.delete_outline_rounded, size: 18, color: slate400),
              ),
              OutlinedButton.icon(
                onPressed: () async {
                  final saved = await pushPage<bool>(context, 'Edit expense', ExpenseForm(api, row: e));
                  if (saved == true) await refresh();
                },
                icon: const Icon(Icons.edit_outlined, size: 15),
                label: const Text('Edit expense'),
              ),
              if (s == 'pending') ...[
                OutlinedButton.icon(
                  onPressed: busy ? null : () => setStatus('rejected'),
                  style: OutlinedButton.styleFrom(foregroundColor: rose, side: const BorderSide(color: Color(0xFFFECDD3))),
                  icon: const Icon(Icons.block_rounded, size: 15),
                  label: const Text('Reject'),
                ),
                FilledButton.icon(
                  onPressed: busy ? null : () => setStatus('paid'),
                  style: FilledButton.styleFrom(backgroundColor: const Color(0xFF059669)),
                  icon: const Icon(Icons.check_circle_outline_rounded, size: 15),
                  label: const Text('Mark as paid'),
                ),
              ] else
                TextButton.icon(onPressed: busy ? null : () => setStatus('pending'), icon: const Icon(Icons.undo_rounded, size: 14), label: const Text('Back to waiting')),
            ]),
          ]),
        ),
        if (s == 'pending')
          Container(
            color: const Color(0xFFFFFBEB),
            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 10),
            child: const Row(children: [
              Icon(Icons.schedule_rounded, size: 14, color: Color(0xFF78350F)),
              SizedBox(width: 8),
              Expanded(child: Text('Waiting for approval. Check the slip, then mark it paid or reject it.', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF78350F)))),
            ]),
          ),
      ]),
    );

    Widget fact(IconData icon, String k, String v, {String? sub}) => WebCard(
      borderColor: slate200,
      padding: const EdgeInsets.all(16),
      child: Row(children: [
        IconTile(icon, size: 40, bg: slate100, fg: slate500),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(k.toUpperCase(), style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: slate500, letterSpacing: .8)),
            Text(v, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: slate900)),
            if (sub != null) Text(sub, style: const TextStyle(fontSize: 11, color: slate400)),
          ]),
        ),
      ]),
    );
    final facts = ResponsiveGrid(minWidth: 220, spacing: 12, children: [
      fact(Icons.local_shipping_outlined, 'Truck', text(e['registration_number'], 'No truck')),
      fact(Icons.layers_outlined, 'Trip', text(e['load_number'], 'No trip')),
      if (e['category'] == 'fuel')
        fact(Icons.local_gas_station_outlined, 'Fuel', liters > 0 ? '${count(liters)} L' : '—', sub: rate == null ? null : 'Rs ${rate.toStringAsFixed(1)} / L')
      else
        fact(Icons.receipt_long_outlined, e['category'] == 'challan' ? 'Challan no.' : 'Receipt / slip no.', text(e['receipt_number'])),
      fact(Icons.description_outlined, 'Shipment', text(e['shipment_number'], 'No shipment')),
    ]);

    final list = slips;
    final slipsCard = WebCard(
      borderColor: slate200,
      padding: const EdgeInsets.all(20),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          const Icon(Icons.photo_camera_outlined, size: 16, color: slate900),
          const SizedBox(width: 8),
          const Text('Slips', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: slate900)),
          if (list != null && list.isNotEmpty) ...[
            const SizedBox(width: 6),
            Container(padding: const EdgeInsets.symmetric(horizontal: 8), decoration: BoxDecoration(color: slate100, borderRadius: BorderRadius.circular(20)), child: Text('${list.length}', style: const TextStyle(fontSize: 12, color: Color(0xFF475569)))),
          ],
          const Spacer(),
          FilledButton.icon(
            onPressed: uploading ? null : upload,
            style: FilledButton.styleFrom(backgroundColor: slate900, minimumSize: const Size(0, 36), textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 12, fontWeight: FontWeight.w600)),
            icon: uploading ? const SizedBox.square(dimension: 13, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Icon(Icons.add_photo_alternate_outlined, size: 14),
            label: const Text('Upload slip'),
          ),
        ]),
        const SizedBox(height: 12),
        if (list == null)
          const Text('Loading', style: TextStyle(fontSize: 14, color: slate500))
        else if (list.isEmpty)
          InkWell(
            onTap: upload,
            borderRadius: BorderRadius.circular(12),
            child: Container(
              padding: const EdgeInsets.symmetric(vertical: 28),
              decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: slate200, width: 2)),
              child: const Column(children: [
                Icon(Icons.photo_camera_outlined, size: 22, color: slate400),
                SizedBox(height: 6),
                Text('No slip yet', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: slate400)),
                Text('Upload a photo of the slip, ticket or challan', style: TextStyle(fontSize: 12, color: slate400)),
              ]),
            ),
          )
        else
          ResponsiveGrid(minWidth: 160, spacing: 12, children: [
            for (final slip in list)
              Container(
                clipBehavior: Clip.antiAlias,
                decoration: BoxDecoration(color: slate50, borderRadius: BorderRadius.circular(12), border: Border.all(color: slate200)),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  InkWell(
                    onTap: () => launchUrl(api.url('/api/expenses/$id/slips/${slip['id']}'), mode: LaunchMode.externalApplication),
                    child: AspectRatio(
                      aspectRatio: 4 / 3,
                      child: text(slip['mime_type'], '').startsWith('image/')
                          ? Image.network(api.url('/api/expenses/$id/slips/${slip['id']}').toString(), headers: api.authHeaders, fit: BoxFit.cover, errorBuilder: (_, _, _) => const Icon(Icons.image_outlined, color: slate400))
                          : const ColoredBox(color: Colors.white, child: Icon(Icons.description_outlined, size: 28, color: slate400)),
                    ),
                  ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(8, 6, 4, 6),
                    child: Row(children: [
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(text(slip['file_name']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFF1E293B))),
                          Text('${text(slip['uploaded_by_name'], '')} · ${day(slip['uploaded_at'])}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 10, color: slate400)),
                        ]),
                      ),
                      RowIcon(Icons.close_rounded, 'Remove', () => removeSlip(slip), danger: true),
                    ]),
                  ),
                ]),
              ),
          ]),
      ]),
    );

    Widget who(IconData icon, String k, Object? name, Object? at) => WebCard(
      borderColor: slate200,
      padding: const EdgeInsets.all(16),
      child: Row(children: [
        IconTile(icon, size: 40, bg: slate100, fg: slate500),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(k.toUpperCase(), style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: slate500, letterSpacing: .8)),
            Text(text(name, '—'), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: slate900)),
            Text(at == null ? 'Not yet' : _when(at), style: const TextStyle(fontSize: 11, color: slate400)),
          ]),
        ),
      ]),
    );

    return WebPage(onRefresh: refresh, children: [
      header,
      facts,
      SplitLayout(
        main: [
          slipsCard,
          if (text(e['notes'], '').isNotEmpty)
            WebCard(
              borderColor: slate200,
              padding: const EdgeInsets.all(20),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Text('Notes', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: slate900)),
                const SizedBox(height: 8),
                Text(text(e['notes']), style: const TextStyle(fontSize: 14, height: 1.5, color: slate700)),
              ]),
            ),
          ActivityHistory(key: ValueKey(history), api: api, entity: 'expense', id: text(e['id'], '')),
        ],
        side: [
          who(Icons.add_rounded, 'Entered by', e['created_by_name'], e['created_at']),
          who(Icons.edit_outlined, 'Last edited by', e['updated_by_name'], e['updated_at']),
          who(s == 'rejected' ? Icons.block_rounded : Icons.check_circle_outline_rounded, s == 'rejected' ? 'Rejected by' : 'Approved by', s == 'pending' ? null : e['approved_by_name'], s == 'pending' ? null : e['approved_at']),
        ],
      ),
    ]);
  }
}

String _when(Object? value) {
  final d = DateTime.tryParse(text(value, ''));
  return d == null ? '—' : DateFormat('dd MMM yyyy, hh:mm a').format(d.toLocal());
}

// ---------------------------------------------------------------- Add / edit

class ExpenseForm extends StatefulWidget {
  const ExpenseForm(this.api, {super.key, this.row});
  final FleetApi api;
  final Json? row;
  @override
  State<ExpenseForm> createState() => _ExpenseFormState();
}

class _ExpenseFormState extends State<ExpenseForm> {
  late final Json row = widget.row ?? {};
  late final amountField = TextEditingController(text: row['amount'] == null ? '' : count(row['amount']).replaceAll(',', ''));
  late final liters = TextEditingController(text: row['liters'] == null ? '' : '${amount(row['liters'])}');
  late final vendor = TextEditingController(text: text(row['vendor'], ''));
  late final receipt = TextEditingController(text: text(row['receipt_number'], ''));
  late final notes = TextEditingController(text: text(row['notes'], ''));
  late String category = text(row['category'], 'fuel');
  late String status = text(row['status'], 'paid');
  late String? vehicleId = row['vehicle_id'] as String?;
  late String? loadId = row['load_id'] as String?;
  late DateTime date = DateTime.tryParse(text(row['incurred_at'], ''))?.toLocal() ?? DateTime.now();
  late final String originalDate = isoDate(date);
  List<Json> vehicles = [], loads = [];
  bool saving = false;
  bool get editing => row['id'] is String;
  FleetApi get api => widget.api;

  @override
  void initState() {
    super.initState();
    api.getObject('/api/crm/vehicles', {'pageSize': '200'}).then((d) {
      if (mounted) setState(() => vehicles = records(d['rows']));
    }).catchError((_) {});
    api.get('/api/loads/options').then((d) {
      if (mounted) setState(() => loads = records(d));
    }).catchError((_) {});
    for (final c in [amountField, liters, vendor]) {
      c.addListener(() => setState(() {}));
    }
  }

  @override
  void dispose() {
    for (final c in [amountField, liters, vendor, receipt, notes]) {
      c.dispose();
    }
    super.dispose();
  }

  num get value => num.tryParse(amountField.text.trim().replaceAll(',', '')) ?? 0;
  String? opt(TextEditingController c) => c.text.trim().isEmpty ? null : c.text.trim();

  Future<void> save() async {
    if (value <= 0) {
      notify(context, 'Enter the amount');
      return;
    }
    final fuel = category == 'fuel';
    final body = <String, Object?>{
      'category': category,
      'vendor': opt(vendor),
      'amount': value,
      'vehicle_id': vehicleId,
      'load_id': loadId,
      'liters': fuel && liters.text.trim().isNotEmpty ? num.tryParse(liters.text.trim().replaceAll(',', '')) : null,
      'receipt_number': opt(receipt),
      'notes': opt(notes),
      'status': status,
    };
    final noon = DateTime(date.year, date.month, date.day, 12).toUtc().toIso8601String();
    if (!editing) {
      body['incurred_at'] = noon;
      body.removeWhere((_, v) => v == null);
    } else if (isoDate(date) != originalDate) {
      body['incurred_at'] = noon;
    }
    setState(() => saving = true);
    try {
      final saved = object(editing ? await api.patch('/api/expenses/${Uri.encodeComponent(text(row['id'], ''))}', body) : await api.post('/api/expenses', body));
      if (!mounted) return;
      final linked = text(saved['auto_load_number'], '');
      notify(context, '${editing ? 'Expense updated' : 'Expense saved'} · ${vendor.text.trim().isEmpty ? catOf(category).label : vendor.text.trim()} · ${money(value)}${linked.isEmpty ? '' : ' · added to trip $linked'}');
      Navigator.of(context).pop(true);
    } catch (failure) {
      if (mounted) notify(context, failure.toString());
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Widget section(String title, String? hint, Widget child) => WebCard(
    borderColor: slate200,
    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Padding(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: slate900)),
          if (hint != null) Text(hint, style: const TextStyle(fontSize: 12, color: slate500)),
        ]),
      ),
      const Divider(color: slate100),
      Padding(padding: const EdgeInsets.all(20), child: child),
    ]),
  );

  Widget label(String t, {bool required = false}) => Padding(
    padding: const EdgeInsets.only(bottom: 4),
    child: Text.rich(TextSpan(children: [TextSpan(text: t), if (required) const TextSpan(text: ' *', style: TextStyle(color: Color(0xFFF43F5E)))]), style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFF475569))),
  );

  @override
  Widget build(BuildContext context) {
    final fuel = category == 'fuel';
    final challan = category == 'challan';
    final litres = num.tryParse(liters.text.trim()) ?? 0;
    final rate = fuel && value > 0 && litres > 0 ? value / litres : null;
    final truck = vehicles.where((v) => v['id'] == vehicleId).firstOrNull;
    final trip = loads.where((l) => l['id'] == loadId).firstOrNull;
    final c = catOf(category);
    final now = DateTime.now();
    final yesterday = now.subtract(const Duration(days: 1));

    final what = section('What was paid', 'Type, amount and where it was paid.', Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Wrap(spacing: 6, runSpacing: 6, children: [
        for (final e in expenseTypes.entries)
          InkWell(
            onTap: () => setState(() => category = e.key),
            borderRadius: BorderRadius.circular(20),
            child: Container(
              height: 36,
              padding: const EdgeInsets.only(left: 4, right: 12),
              decoration: BoxDecoration(color: category == e.key ? slate900 : Colors.white, borderRadius: BorderRadius.circular(20), border: Border.all(color: category == e.key ? slate900 : slate200, width: 1.5)),
              child: Row(mainAxisSize: MainAxisSize.min, children: [
                Container(
                  width: 28,
                  height: 28,
                  decoration: BoxDecoration(color: category == e.key ? Colors.white.withValues(alpha: .15) : e.value.bg, shape: BoxShape.circle),
                  child: Icon(e.value.icon, size: 13, color: category == e.key ? Colors.white : e.value.fg),
                ),
                const SizedBox(width: 6),
                Flexible(child: Text(e.value.label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: category == e.key ? Colors.white : const Color(0xFF475569)))),
              ]),
            ),
          ),
      ]),
      const SizedBox(height: 16),
      ResponsiveGrid(minWidth: 220, maxColumns: 2, spacing: 12, children: [
        Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          label('Amount (PKR)', required: true),
          TextField(
            controller: amountField,
            keyboardType: const TextInputType.numberWithOptions(decimal: true),
            style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w900, color: slate900),
            decoration: const InputDecoration(labelText: 'Amount (PKR)', floatingLabelBehavior: FloatingLabelBehavior.never, hintText: '38,500', prefixText: 'Rs  '),
          ),
        ]),
        if (fuel)
          Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            label('Liters'),
            TextField(
              controller: liters,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700),
              decoration: InputDecoration(labelText: 'Liters', floatingLabelBehavior: FloatingLabelBehavior.never, hintText: '270', suffixText: rate == null ? 'L' : 'Rs ${rate.toStringAsFixed(1)}/L'),
            ),
          ])
        else
          Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            label(challan ? 'Challan no.' : 'Receipt / slip no.'),
            TextField(controller: receipt, textCapitalization: challan ? TextCapitalization.characters : TextCapitalization.none, decoration: InputDecoration(hintText: challan ? 'e.g. NHMP-458812' : 'Optional')),
          ]),
      ]),
      const SizedBox(height: 12),
      ResponsiveGrid(minWidth: 220, maxColumns: 2, spacing: 12, children: [
        Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          label(fuel ? 'Pump / place' : challan ? 'Issued by / place' : 'Paid to / place'),
          TextField(controller: vendor, decoration: InputDecoration(hintText: fuel ? 'e.g. PSO Hyderabad' : challan ? 'e.g. Motorway police, M-9' : 'e.g. M-Tag Motorway')),
        ]),
        Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          label('Date', required: true),
          OutlinedButton.icon(
            onPressed: () async {
              final picked = await showDatePicker(context: context, initialDate: date, firstDate: DateTime(2015), lastDate: now);
              if (picked != null) setState(() => date = picked);
            },
            style: OutlinedButton.styleFrom(minimumSize: const Size.fromHeight(46), alignment: Alignment.centerLeft),
            icon: const Icon(Icons.event_outlined, size: 16),
            label: Text(day(isoDate(date))),
          ),
          const SizedBox(height: 6),
          Row(children: [
            for (final (l, d) in [('Today', now), ('Yesterday', yesterday)])
              Padding(
                padding: const EdgeInsets.only(right: 6),
                child: ChoiceChip(label: Text(l), selected: isoDate(date) == isoDate(d), onSelected: (_) => setState(() => date = d)),
              ),
          ]),
        ]),
        if (fuel)
          Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            label('Receipt / slip no.'),
            TextField(controller: receipt, decoration: const InputDecoration(hintText: 'e.g. PSO-88412')),
          ]),
      ]),
    ]));

    final link = section('Truck & trip', "Linking it puts the cost on the trip's expenses, challan and profit.", ResponsiveGrid(minWidth: 240, maxColumns: 2, spacing: 12, children: [
      DropdownButtonFormField<String?>(
        initialValue: vehicles.any((v) => v['id'] == vehicleId) ? vehicleId : null,
        isExpanded: true,
        decoration: const InputDecoration(labelText: 'Truck'),
        items: [
          const DropdownMenuItem<String?>(value: null, child: Text('No truck')),
          for (final v in vehicles) DropdownMenuItem<String?>(value: v['id'] as String?, child: Text('${text(v['registration_number'])} · ${text(v['make'], '')} ${text(v['model'], '')}', overflow: TextOverflow.ellipsis)),
        ],
        onChanged: (v) => setState(() => vehicleId = v),
      ),
      DropdownButtonFormField<String?>(
        key: ValueKey('trip-${loads.length}-$loadId'),
        initialValue: loads.any((l) => l['id'] == loadId) ? loadId : null,
        isExpanded: true,
        decoration: InputDecoration(labelText: 'Trip', helperText: loadId == null && vehicleId != null ? "Empty: added to this truck's trip on that date" : null),
        items: [
          const DropdownMenuItem<String?>(value: null, child: Text('No trip')),
          for (final l in loads)
            DropdownMenuItem<String?>(
              value: l['id'] as String?,
              child: Text('${text(l['load_number'])} · ${text(l['registration_number'])} · ${text(l['origin_city'])} → ${text(l['destination_city'])}', overflow: TextOverflow.ellipsis),
            ),
        ],
        onChanged: (v) => setState(() {
          loadId = v;
          final picked = loads.where((l) => l['id'] == v).firstOrNull;
          if (picked != null && picked['vehicle_id'] != null) vehicleId = picked['vehicle_id'] as String?;
        }),
      ),
    ]));

    final statusSection = section('Status & notes', null, Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Align(
        alignment: Alignment.centerLeft,
        child: Container(
          padding: const EdgeInsets.all(4),
          decoration: BoxDecoration(color: slate50, borderRadius: BorderRadius.circular(12), border: Border.all(color: slate200)),
          child: Wrap(children: [
            for (final k in editing ? ['paid', 'pending', 'rejected'] : ['paid', 'pending'])
              InkWell(
                onTap: () => setState(() => status = k),
                borderRadius: BorderRadius.circular(8),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  decoration: BoxDecoration(
                    color: status == k ? (k == 'paid' ? const Color(0xFF059669) : k == 'pending' ? const Color(0xFFF59E0B) : const Color(0xFFF43F5E)) : null,
                    borderRadius: BorderRadius.circular(8),
                  ),
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    Icon(_status[k]!.icon, size: 13, color: status == k ? Colors.white : const Color(0xFF475569)),
                    const SizedBox(width: 6),
                    Text(_status[k]!.label, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: status == k ? Colors.white : const Color(0xFF475569))),
                  ]),
                ),
              ),
          ]),
        ),
      ),
      const SizedBox(height: 16),
      TextField(controller: notes, maxLines: 3, decoration: InputDecoration(labelText: 'Notes', hintText: challan ? 'e.g. Overspeeding near Jamshoro' : 'e.g. Diesel at Sukkur on the way to Karachi')),
    ]));

    Widget kv(String k, String v) => Padding(
      padding: const EdgeInsets.symmetric(vertical: 8),
      child: Row(children: [
        Text(k, style: const TextStyle(fontSize: 14, color: slate500)),
        const SizedBox(width: 12),
        Expanded(child: Text(v, textAlign: TextAlign.right, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: Color(0xFF1E293B)))),
      ]),
    );
    final summary = WebCard(
      borderColor: slate200,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
          child: Row(children: [
            CategoryIcon(category),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text((editing ? text(row['expense_number']) : 'New expense').toUpperCase(), style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: slate500, letterSpacing: .8)),
                Text(c.label, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: slate900)),
              ]),
            ),
          ]),
        ),
        const Divider(color: slate100),
        Padding(
          padding: const EdgeInsets.all(20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(value > 0 ? money(value) : 'Rs 0', style: TextStyle(fontSize: 30, fontWeight: FontWeight.w900, letterSpacing: -.6, color: value > 0 ? slate900 : const Color(0xFFCBD5E1))),
            const SizedBox(height: 8),
            Align(alignment: Alignment.centerLeft, child: ExpenseStatusPill(status)),
            const SizedBox(height: 12),
            kv('Date', day(isoDate(date))),
            const Divider(color: slate100),
            kv(fuel ? 'Pump' : 'Place', vendor.text.trim().isEmpty ? '—' : vendor.text.trim()),
            if (fuel && litres > 0) ...[const Divider(color: slate100), kv('Fuel', '${count(litres)} L${rate == null ? '' : ' · Rs ${rate.toStringAsFixed(1)}/L'}')],
            const Divider(color: slate100),
            kv('Truck', text(truck?['registration_number'], '—')),
            const Divider(color: slate100),
            kv('Trip', text(trip?['load_number'], vehicleId != null ? 'Found on save' : '—')),
          ]),
        ),
        Container(
          color: slate50,
          padding: const EdgeInsets.all(20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            FilledButton.icon(
              onPressed: saving || value <= 0 ? null : save,
              icon: saving ? const SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Icon(Icons.check_rounded, size: 16),
              label: Text(editing ? 'Save changes' : 'Save expense'),
            ),
            const SizedBox(height: 8),
            OutlinedButton(onPressed: () => Navigator.of(context).pop(false), child: const Text('Cancel')),
            const SizedBox(height: 8),
            const Text('Saved with your name and the time.', textAlign: TextAlign.center, style: TextStyle(fontSize: 11, color: slate400)),
          ]),
        ),
      ]),
    );

    return WebPage(children: [
      SplitLayout(breakpoint: 1000, sideWidth: 340, main: [what, link, statusSection], side: [summary]),
    ]);
  }
}
