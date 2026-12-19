import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../core/api.dart';
import '../ui/design.dart';
import '../ui/web_kit.dart';
import 'reports.dart' show saveCsv;
import 'trips.dart' show LoadView;

// Trip profit, built like the web page (components/fleetpulse/profit-report.tsx):
// four stat cards, notes, a Trip / Truck / Route / Customer switch, period + dates, and the table.

final _money = NumberFormat.currency(locale: 'en_PK', symbol: 'PKR ', decimalDigits: 0);
String _pkr(Object? v) => _money.format(amount(v));
String _pct(Object? v) => '${NumberFormat.decimalPatternDigits(locale: 'en_PK', decimalDigits: 1).format(amount(v)).replaceAll(RegExp(r'\.0$'), '')}%';
String _iso(DateTime d) => DateFormat('yyyy-MM-dd').format(d);
String _short(Object? v) {
  final d = DateTime.tryParse(text(v, ''));
  return d == null ? '—' : DateFormat('dd MMM yyyy').format(d.toUtc().add(const Duration(hours: 5)));
}

bool _open(Json r) => r['status'] == 'planned' || r['status'] == 'in_transit';
bool _noExpenses(Json r) => !_open(r) && amount(r['kiraya']) > 0 && amount(r['expenses']) == 0;
String _route(Json r) => text(r['origin_city'], '').isNotEmpty && text(r['destination_city'], '').isNotEmpty ? '${r['origin_city']} → ${r['destination_city']}' : '—';

const _rose = Color(0xFFE11D48);

({String from, String to}) _presetRange(String preset) {
  final now = DateTime.now().toUtc().add(const Duration(hours: 5));
  final today = _iso(now);
  return switch (preset) {
    'last_month' => (from: _iso(DateTime(now.year, now.month - 1, 1)), to: _iso(DateTime(now.year, now.month, 0))),
    'quarter' => (from: _iso(DateTime(now.year, now.month - 2, 1)), to: today),
    'year' => (from: '${now.year}-01-01', to: today),
    _ => (from: _iso(DateTime(now.year, now.month, 1)), to: today),
  };
}

const _presets = {'month': 'This month', 'last_month': 'Last month', 'quarter': 'Last 3 months', 'year': 'This year', 'custom': 'Custom dates'};
const _groups = [('trip', 'Trip', Icons.north_east_rounded), ('vehicle', 'Truck', Icons.local_shipping_outlined), ('route', 'Route', Icons.place_outlined), ('client', 'Customer', Icons.account_balance_wallet_outlined)];
const _hints = {
  'trip': 'Trips by the day they finished (or left, if still on the road). Totals count only completed trips. Expenses are the ones added on the trip or its bookings.',
  'vehicle': "Kiraya of bookings delivered in this period. Expenses are all the truck's costs in this period, including diesel, toll and workshop.",
  'route': "Kiraya of bookings delivered in this period. Costs are each booking's own costs plus its share of the trip's costs, split by kiraya.",
  'client': "Kiraya of bookings delivered in this period. Costs are each booking's own costs plus its share of the trip's costs, split by kiraya.",
};
const _statusUi = {
  'completed': (Color(0xFFECFDF5), Color(0xFF047857), Color(0xFFA7F3D0)),
  'in_transit': (Color(0xFFF0F9FF), Color(0xFF0369A1), Color(0xFFBAE6FD)),
  'planned': (Color(0xFFEEF2FF), Color(0xFF4338CA), Color(0xFFC7D2FE)),
};

class ProfitScreen extends StatefulWidget {
  const ProfitScreen(this.api, {super.key});
  final FleetApi api;
  @override
  State<ProfitScreen> createState() => _ProfitScreenState();
}

class _ProfitScreenState extends State<ProfitScreen> {
  String group = 'trip';
  String preset = 'month';
  late ({String from, String to}) range = _presetRange('month');
  Json? data;
  String? error;
  bool loading = true;
  int generation = 0;

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    final version = ++generation;
    setState(() => loading = true);
    try {
      final result = await widget.api.getObject('/api/reports/profit', {'from': range.from, 'to': range.to, 'group': group});
      if (!mounted || version != generation) return;
      setState(() {
        data = result;
        error = null;
      });
    } catch (e) {
      if (!mounted || version != generation) return;
      final message = e is FleetApiError ? e.message : 'Could not load the profit report';
      setState(() => error = message);
      if (data != null) notify(context, message);
    } finally {
      if (mounted && version == generation) setState(() => loading = false);
    }
  }

  void choosePreset(String value) {
    setState(() {
      preset = value;
      if (value != 'custom') range = _presetRange(value);
    });
    if (value != 'custom') load();
  }

  Future<void> pickDate(bool from) async {
    final current = DateTime.parse(from ? range.from : range.to);
    final picked = await showDatePicker(
      context: context,
      initialDate: current,
      firstDate: from ? DateTime(2015) : DateTime.parse(range.from),
      lastDate: from ? DateTime.parse(range.to) : DateTime.now().add(const Duration(days: 365)),
    );
    if (picked == null) return;
    setState(() {
      preset = 'custom';
      range = from ? (from: _iso(picked), to: range.to) : (from: range.from, to: _iso(picked));
    });
    load();
  }

  Future<void> exportCsv(String shown, List<Json> rows) async {
    if (rows.isEmpty) {
      notify(context, 'Nothing to export');
      return;
    }
    final money = ['Kiraya', 'Expenses', 'Profit', 'Margin'];
    List<Object?> moneyCells(Json r) => [r['kiraya'], r['expenses'], r['profit'], _open(r) || _noExpenses(r) ? '' : r['margin']];
    final (headers, cells) = switch (shown) {
      'trip' => (
        ['Trip', 'Date', 'Truck & driver', 'Route', 'Shipments', 'Status', ...money],
        (Json r) => [
          r['name'],
          text(r['date'], '').length >= 10 ? _iso(DateTime.parse(text(r['date'])).toUtc().add(const Duration(hours: 5))) : '',
          [r['truck'], r['driver']].whereType<Object>().join(' · '),
          _route(r),
          r['shipments'],
          statusLabel('load', r['status']),
          ...moneyCells(r),
        ],
      ),
      'vehicle' => (['Truck', 'Trips', 'Shipments', ...money], (Json r) => [r['name'], r['trips'] ?? '', r['shipments'], ...moneyCells(r)]),
      'route' => (['Route', 'Trips', 'Shipments', ...money], (Json r) => [r['name'], r['trips'] ?? '', r['shipments'], ...moneyCells(r)]),
      _ => (['Customer', 'Trips', 'Shipments', ...money], (Json r) => [r['name'], r['trips'] ?? '', r['shipments'], ...moneyCells(r)]),
    };
    final r = object(data?['range']);
    await saveCsv(context, 'trip-profit-$shown-${text(r['from'])}-to-${text(r['to'])}.csv', headers, [for (final row in rows) cells(row)], 'Profit report downloaded · ${rows.length} rows');
  }

  void openTrip(Json row) => pushPage<void>(context, 'Trip', LoadView(widget.api, text(row['id'])));

  @override
  Widget build(BuildContext context) {
    final d = data;
    if (d == null) {
      return error != null
          ? Center(child: Column(mainAxisSize: MainAxisSize.min, children: [Text(error!, style: const TextStyle(color: Color(0xFFBE123C))), const SizedBox(height: 12), OutlinedButton(onPressed: load, child: const Text('Try again'))]))
          : const Center(child: CircularProgressIndicator());
    }
    final summary = object(d['summary']);
    final rows = records(d['rows']);
    final shown = text(object(d['range'])['group'], group);
    final loss = amount(summary['profit']) < 0;
    final kiraya = amount(summary['kiraya']);
    final stats = [
      ('Kiraya', _pkr(summary['kiraya']), shown == 'trip' ? 'completed trips' : 'delivered bookings', Icons.account_balance_wallet_outlined, slate100, const Color(0xFF475569), slate900),
      (
        shown == 'vehicle' ? 'Truck expenses' : 'Trip expenses',
        _pkr(summary['expenses']),
        kiraya > 0 ? '${_pct((amount(summary['expenses']) / kiraya * 1000).round() / 10)} of kiraya' : '',
        Icons.receipt_long_outlined,
        slate100,
        const Color(0xFF475569),
        slate900,
      ),
      (loss ? 'Loss' : 'Profit', _pkr(summary['profit']), 'Kiraya minus expenses', loss ? Icons.trending_down_rounded : Icons.trending_up_rounded, loss ? const Color(0xFFFFF1F2) : const Color(0xFFECFDF5), loss ? _rose : emerald, loss ? _rose : slate900),
      ('Margin', _pct(summary['margin']), 'Profit out of every Rs 100 kiraya', Icons.percent_rounded, slate100, const Color(0xFF475569), loss ? _rose : slate900),
    ];
    final notes = <(String, String)>[
      if (amount(summary['no_expense_rows']) > 0)
        (
          'amber',
          shown == 'trip'
              ? '${count(summary['no_expense_rows'])} completed trips have no expenses added, so their profit shows the full kiraya. Add their diesel, toll etc. for a true profit.'
              : '${count(summary['no_expense_rows'])} rows have no expenses added, so their profit shows the full kiraya.',
        ),
      if (shown == 'trip' && amount(summary['open_trips']) > 0)
        ('sky', '${count(summary['open_trips'])} trips are still planned or on the road (${_pkr(summary['open_kiraya'])} kiraya). They are listed but not counted in the totals until completed.'),
      if (amount(summary['other_count']) > 0)
        (
          'slate',
          shown == 'vehicle'
              ? 'Other expenses not linked to any truck: ${_pkr(summary['other_expenses'])} (${count(summary['other_count'])} entries). Not counted above.'
              : 'Other expenses not linked to any trip or booking: ${_pkr(summary['other_expenses'])} (${count(summary['other_count'])} entries). Not counted above.',
        ),
    ];

    return WebPage(
      onRefresh: load,
      children: [
        AnimatedOpacity(
          duration: const Duration(milliseconds: 200),
          opacity: loading ? .6 : 1,
          child: LayoutBuilder(builder: (context, box) {
            final cols = box.maxWidth >= 1280 ? 4 : 2;
            final gap = box.maxWidth >= 640 ? 16.0 : 12.0;
            final w = (box.maxWidth - gap * (cols - 1)) / cols;
            return Wrap(spacing: gap, runSpacing: gap, children: [
              for (final (label, value, note, icon, bg, fg, valueColor) in stats)
                SizedBox(
                  width: w,
                  child: Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(16),
                      border: Border.all(color: slate200),
                      boxShadow: const [BoxShadow(color: Color(0x0A0F172A), blurRadius: 2, offset: Offset(0, 1))],
                    ),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        Expanded(child: Text(label.toUpperCase(), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, letterSpacing: .7, color: slate500))),
                        Container(width: 32, height: 32, decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(8)), child: Icon(icon, size: 16, color: fg)),
                      ]),
                      const SizedBox(height: 8),
                      FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: Alignment.centerLeft,
                        child: Text(value, style: TextStyle(fontSize: box.maxWidth >= 640 ? 24 : 20, fontWeight: FontWeight.w700, letterSpacing: -.5, color: valueColor, fontFeatures: const [FontFeature.tabularFigures()])),
                      ),
                      const SizedBox(height: 2),
                      Text(note.isEmpty ? ' ' : note, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: slate500)),
                    ]),
                  ),
                ),
            ]);
          }),
        ),
        if (notes.isNotEmpty)
          Column(children: [
            for (final (i, (tone, message)) in notes.indexed) ...[
              if (i > 0) const SizedBox(height: 8),
              Builder(builder: (context) {
                final (bg, border, fg) = switch (tone) {
                  'amber' => (const Color(0xB3FFFBEB), const Color(0xFFFDE68A), const Color(0xFF92400E)),
                  'sky' => (const Color(0xB3F0F9FF), const Color(0xFFBAE6FD), const Color(0xFF075985)),
                  _ => (slate50, slate200, const Color(0xFF475569)),
                };
                return Container(
                  width: double.infinity,
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                  decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(12), border: Border.all(color: border)),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Icon(tone == 'amber' ? Icons.warning_amber_rounded : Icons.info_outline_rounded, size: 14, color: fg),
                    const SizedBox(width: 8),
                    Expanded(child: Text(message, style: TextStyle(fontSize: 12, height: 1.5, fontWeight: FontWeight.w500, color: fg))),
                  ]),
                );
              }),
            ],
          ]),
        _table(shown, rows, summary, d['truncated'] == true),
      ],
    );
  }

  Widget _toolbar(double width, String shown, List<Json> rows) {
    final wide = width >= 1280;
    final groupSwitch = Container(
      height: 40,
      width: wide ? 400 : double.infinity,
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(color: slate100, borderRadius: BorderRadius.circular(12)),
      child: Row(children: [
        for (final (i, (value, label, icon)) in _groups.indexed) ...[
          if (i > 0) const SizedBox(width: 4),
          Expanded(
            child: Material(
              color: group == value ? Colors.white : Colors.transparent,
              elevation: group == value ? 1 : 0,
              shadowColor: const Color(0x220F172A),
              borderRadius: BorderRadius.circular(8),
              child: InkWell(
                borderRadius: BorderRadius.circular(8),
                onTap: () {
                  if (group == value) return;
                  setState(() => group = value);
                  load();
                },
                child: Row(mainAxisAlignment: MainAxisAlignment.center, children: [
                  if (width >= 640) ...[Icon(icon, size: 14, color: group == value ? slate900 : slate500), const SizedBox(width: 6)],
                  Flexible(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: group == value ? slate900 : slate500))),
                ]),
              ),
            ),
          ),
        ],
      ]),
    );
    final box = BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12), border: Border.all(color: slate200));
    Widget dateField(String label, String value, bool from) => InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: () => pickDate(from),
      child: Container(
        height: 40,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        decoration: box,
        child: Row(children: [
          Column(mainAxisAlignment: MainAxisAlignment.center, crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label, style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: slate500)),
            Text(DateFormat('dd/MM/yyyy').format(DateTime.parse(value)), style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500, color: slate900)),
          ]),
          const Spacer(),
          const Icon(Icons.calendar_today_outlined, size: 14, color: slate400),
        ]),
      ),
    );
    final period = Container(
      height: 40,
      constraints: const BoxConstraints(minWidth: 160),
      padding: const EdgeInsets.symmetric(horizontal: 12),
      decoration: box,
      child: DropdownButtonHideUnderline(
        child: DropdownButton<String>(
          value: preset,
          isDense: true,
          isExpanded: width < 640,
          style: Theme.of(context).textTheme.bodyMedium!.copyWith(fontSize: 14, color: slate900),
          items: [for (final e in _presets.entries) DropdownMenuItem(value: e.key, child: Text(e.value))],
          onChanged: (v) => choosePreset(v ?? 'month'),
        ),
      ),
    );
    final ghost = OutlinedButton.styleFrom(
      foregroundColor: slate700,
      minimumSize: const Size(40, 40),
      padding: const EdgeInsets.symmetric(horizontal: 12),
      side: const BorderSide(color: slate200),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
      textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 14, fontWeight: FontWeight.w600),
    );
    final buttons = Row(mainAxisSize: width < 640 ? MainAxisSize.max : MainAxisSize.min, children: [
      SizedBox(
        width: 40,
        height: 40,
        child: OutlinedButton(
          style: ghost.copyWith(padding: const WidgetStatePropertyAll(EdgeInsets.zero)),
          onPressed: load,
          child: Tooltip(message: 'Refresh', child: loading ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.refresh_rounded, size: 16)),
        ),
      ),
      const SizedBox(width: 8),
      if (width < 640)
        Expanded(child: OutlinedButton.icon(style: ghost, onPressed: loading || rows.isEmpty ? null : () => exportCsv(shown, rows), icon: const Icon(Icons.download_rounded, size: 16), label: const Text('Export CSV')))
      else
        OutlinedButton.icon(style: ghost, onPressed: loading || rows.isEmpty ? null : () => exportCsv(shown, rows), icon: const Icon(Icons.download_rounded, size: 16), label: const Text('Export CSV')),
    ]);
    final dates = Row(mainAxisSize: width < 640 ? MainAxisSize.max : MainAxisSize.min, children: [
      if (width < 640) ...[
        Expanded(child: dateField('From', range.from, true)),
        const SizedBox(width: 8),
        Expanded(child: dateField('To', range.to, false)),
      ] else ...[
        SizedBox(width: 150, child: dateField('From', range.from, true)),
        const SizedBox(width: 8),
        SizedBox(width: 150, child: dateField('To', range.to, false)),
      ],
    ]);
    final controls = width < 640
        ? Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [period, const SizedBox(height: 8), dates, const SizedBox(height: 8), buttons])
        : Wrap(alignment: wide ? WrapAlignment.end : WrapAlignment.start, spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [period, dates, buttons]);
    return Padding(
      padding: EdgeInsets.all(width >= 640 ? 16 : 12),
      child: wide
          ? Row(children: [groupSwitch, const SizedBox(width: 12), Expanded(child: controls)])
          : Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [groupSwitch, const SizedBox(height: 12), controls]),
    );
  }

  Widget _status(Object? status) {
    final (bg, fg, ring) = _statusUi[status] ?? (slate100, const Color(0xFF475569), slate200);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(20), border: Border.all(color: ring)),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        Container(width: 6, height: 6, decoration: BoxDecoration(color: fg, shape: BoxShape.circle)),
        const SizedBox(width: 6),
        Flexible(child: Text(statusLabel('load', status), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: fg))),
      ]),
    );
  }

  Widget _margin(Json row) {
    if (_open(row)) return const Text('Not final', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: slate400));
    if (_noExpenses(row)) return const Tooltip(message: 'No expenses added yet', child: Text('—', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: slate400)));
    final m = amount(row['margin']).toDouble();
    final negative = amount(row['profit']) < 0;
    return Row(mainAxisSize: MainAxisSize.min, children: [
      Container(
        width: 48,
        height: 6,
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(color: slate100, borderRadius: BorderRadius.circular(6)),
        child: FractionallySizedBox(alignment: Alignment.centerLeft, widthFactor: m < 0 ? 1 : m.clamp(0, 100) / 100, child: Container(color: m < 0 ? const Color(0xFFF43F5E) : slate700)),
      ),
      const SizedBox(width: 8),
      SizedBox(width: 58, child: Text(_pct(m), maxLines: 1, softWrap: false, textAlign: TextAlign.end, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: negative ? _rose : slate900, fontFeatures: const [FontFeature.tabularFigures()]))),
    ]);
  }

  Widget _amount(Object? v, {Color color = slate900}) => Text(_pkr(v), maxLines: 1, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: color, fontFeatures: const [FontFeature.tabularFigures()]));

  Widget _notAdded() => Tooltip(
    message: 'No expenses added yet',
    child: Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
      decoration: BoxDecoration(color: const Color(0xFFFFFBEB), borderRadius: BorderRadius.circular(20), border: Border.all(color: const Color(0xFFFDE68A))),
      child: const Row(mainAxisSize: MainAxisSize.min, children: [
        Icon(Icons.warning_amber_rounded, size: 11, color: Color(0xFFB45309)),
        SizedBox(width: 4),
        Text('Not added', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFFB45309))),
      ]),
    ),
  );

  Widget _name(String main, String? sub) => Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
    Text(main, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: slate900)),
    if (sub != null && sub.isNotEmpty) ...[const SizedBox(height: 2), Text(sub, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: slate500))],
  ]);

  Widget _table(String shown, List<Json> rows, Json summary, bool truncated) {
    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: slate200),
        boxShadow: const [BoxShadow(color: Color(0x0A0F172A), blurRadius: 2, offset: Offset(0, 1))],
      ),
      child: LayoutBuilder(builder: (context, box) {
        final phone = box.maxWidth < 768;
        return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          _toolbar(box.maxWidth, shown, rows),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            decoration: const BoxDecoration(color: Color(0x99F8FAFC), border: Border.symmetric(horizontal: BorderSide(color: slate100))),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Padding(padding: EdgeInsets.only(top: 1), child: Icon(Icons.info_outline_rounded, size: 13, color: slate500)),
              const SizedBox(width: 8),
              Expanded(child: Text(_hints[shown] ?? '', style: const TextStyle(fontSize: 12, color: slate500))),
            ]),
          ),
          AnimatedOpacity(
            duration: const Duration(milliseconds: 200),
            opacity: loading ? .6 : 1,
            child: ConstrainedBox(
              constraints: BoxConstraints(maxHeight: math.max(420, MediaQuery.sizeOf(context).height * .65)),
              child: rows.isEmpty
                  ? const Padding(padding: EdgeInsets.symmetric(vertical: 64), child: Center(child: Text('Nothing found for these dates.', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: slate500))))
                  : phone
                      ? _cards(shown, rows)
                      : _grid(shown, rows, box.maxWidth),
            ),
          ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            decoration: const BoxDecoration(border: Border(top: BorderSide(color: slate100))),
            child: Wrap(alignment: WrapAlignment.spaceBetween, spacing: 12, runSpacing: 4, children: [
              Text(
                shown == 'trip' ? 'Showing ${rows.length} of ${count(summary['rows'])} trips · newest first' : 'Showing ${rows.length} of ${count(summary['rows'])} rows · best profit first',
                style: const TextStyle(fontSize: 12, color: slate500),
              ),
              if (truncated) Text('Only the first ${rows.length} rows are shown. Pick fewer dates to see the rest.', style: const TextStyle(fontSize: 12, color: slate500)),
            ]),
          ),
        ]);
      }),
    );
  }

  Widget _cards(String shown, List<Json> rows) => ListView.separated(
    shrinkWrap: true,
    itemCount: rows.length,
    separatorBuilder: (_, _) => const Divider(height: 1, color: slate100),
    itemBuilder: (context, i) {
      final r = rows[i];
      final trip = shown == 'trip';
      final profitColor = _open(r) || _noExpenses(r) ? slate400 : amount(r['profit']) < 0 ? _rose : slate900;
      return InkWell(
        onTap: trip ? () => openTrip(r) : null,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(text(r['name']), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: slate900, fontFamily: trip ? 'monospace' : null)),
                  const SizedBox(height: 2),
                  Text(
                    trip ? '${_short(r['date'])} · ${_route(r)}' : [text(r['detail'], ''), '${r['trips'] ?? 0} trips · ${r['shipments'] ?? 0} shipments'].where((v) => v.isNotEmpty).join(' · '),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(fontSize: 12, color: slate500),
                  ),
                ]),
              ),
              const SizedBox(width: 12),
              trip ? _status(r['status']) : _margin(r),
            ]),
            if (trip) ...[
              const SizedBox(height: 12),
              Row(children: [
                const Icon(Icons.local_shipping_outlined, size: 13, color: slate500),
                const SizedBox(width: 6),
                Expanded(child: Text('${text(r['truck'])} · ${text(r['driver'])} · ${r['shipments'] ?? 0} shipments', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: slate500))),
              ]),
            ],
            const SizedBox(height: 12),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(color: slate50, borderRadius: BorderRadius.circular(12)),
              child: Row(children: [
                for (final (label, value, color) in [
                  ('Kiraya', _pkr(r['kiraya']), slate900),
                  ('Expenses', _noExpenses(r) ? 'Not added' : _pkr(r['expenses']), _noExpenses(r) ? const Color(0xFFB45309) : const Color(0xFF475569)),
                  (amount(r['profit']) < 0 ? 'Loss' : 'Profit', _pkr(r['profit']), profitColor),
                ])
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(label.toUpperCase(), style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w600, letterSpacing: .8, color: slate400)),
                      const SizedBox(height: 2),
                      Text(value, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: color, fontFeatures: const [FontFeature.tabularFigures()])),
                    ]),
                  ),
              ]),
            ),
          ]),
        ),
      );
    },
  );

  Widget _grid(String shown, List<Json> rows, double width) {
    Widget moneyCell(String key, Json r) => switch (key) {
      'kiraya' => _amount(r['kiraya']),
      'expenses' => _noExpenses(r) ? _notAdded() : _amount(r['expenses'], color: const Color(0xFF475569)),
      'profit' => _amount(r['profit'], color: _open(r) || _noExpenses(r) ? slate400 : amount(r['profit']) < 0 ? _rose : slate900),
      _ => _margin(r),
    };
    Widget countCell(Object? v) => Text(v == null ? '—' : '$v', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Color(0xFF475569), fontFeatures: [FontFeature.tabularFigures()]));
    final moneyCols = <(String, int, bool, Widget Function(Json))>[
      ('Kiraya', 11, true, (r) => moneyCell('kiraya', r)),
      ('Expenses', 12, true, (r) => moneyCell('expenses', r)),
      ('Profit', 11, true, (r) => moneyCell('profit', r)),
      ('Margin', 10, true, (r) => moneyCell('margin', r)),
    ];
    final countCols = <(String, int, bool, Widget Function(Json))>[
      ('Trips', 8, true, (r) => countCell(r['trips'])),
      ('Shipments', 9, true, (r) => countCell(r['shipments'])),
    ];
    final cols = switch (shown) {
      'trip' => <(String, int, bool, Widget Function(Json))>[
        ('Trip', 15, false, (r) => _name(text(r['name']), _short(r['date']))),
        ('Truck & driver', 14, false, (r) => _name(text(r['truck']), r['driver'] == null ? null : text(r['driver']))),
        ('Route', 15, false, (r) => Row(children: [const Icon(Icons.place_outlined, size: 13, color: slate400), const SizedBox(width: 6), Expanded(child: Text(_route(r), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: Color(0xFF475569))))])),
        ('Shipments', 8, true, (r) => countCell(r['shipments'])),
        ('Status', 10, false, (r) => _status(r['status'])),
        ...moneyCols,
      ],
      'route' => <(String, int, bool, Widget Function(Json))>[
        ('Route', 26, false, (r) => Row(children: [const Icon(Icons.place_outlined, size: 14, color: slate400), const SizedBox(width: 6), Expanded(child: Text(text(r['name']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: slate900)))])),
        ...countCols,
        ...moneyCols,
      ],
      'vehicle' => <(String, int, bool, Widget Function(Json))>[
        ('Truck', 26, false, (r) => _name(text(r['name']), [text(r['detail'], ''), text(r['truck'], '')].where((v) => v.isNotEmpty).join(' · '))),
        ...countCols,
        ...moneyCols,
      ],
      _ => <(String, int, bool, Widget Function(Json))>[
        ('Customer', 26, false, (r) => _name(text(r['name']), r['detail'] == null ? null : text(r['detail']))),
        ...countCols,
        ...moneyCols,
      ],
    };
    Widget cell(int i, Widget child) => Expanded(
      flex: cols[i].$2,
      child: Padding(
        padding: EdgeInsets.fromLTRB(i == 0 ? 20 : 12, 12, i == cols.length - 1 ? 20 : 12, 12),
        child: Align(alignment: cols[i].$3 ? Alignment.centerRight : Alignment.centerLeft, child: child),
      ),
    );
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      child: SizedBox(
        width: math.max(980, width),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Container(
            decoration: const BoxDecoration(color: slate50, border: Border(bottom: BorderSide(color: slate200))),
            child: Row(children: [for (final (i, c) in cols.indexed) cell(i, Text(c.$1.toUpperCase(), style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, letterSpacing: .9, color: slate500)))]),
          ),
          Flexible(
            child: ListView.builder(
              shrinkWrap: true,
              itemCount: rows.length,
              itemBuilder: (context, i) {
                final r = rows[i];
                return InkWell(
                  onTap: shown == 'trip' ? () => openTrip(r) : null,
                  hoverColor: slate50,
                  child: Container(
                    decoration: BoxDecoration(color: _open(r) ? const Color(0x66F8FAFC) : null, border: const Border(bottom: BorderSide(color: slate100))),
                    child: Row(children: [for (final (j, c) in cols.indexed) cell(j, c.$4(r))]),
                  ),
                );
              },
            ),
          ),
        ]),
      ),
    );
  }
}
