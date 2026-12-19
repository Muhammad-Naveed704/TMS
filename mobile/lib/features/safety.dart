import 'dart:async';
import 'dart:math' as math;

import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../core/api.dart';
import '../ui/design.dart';
import '../ui/web_kit.dart';
import 'resources.dart' show DriverView, VehicleView;
import 'shipments.dart' show ShipmentDetailPage;

// Safety & documents, built like the web page (components/fleetpulse/compliance-workspace.tsx):
// five KPI cards, "Expiring documents" and "Accidents & problems" tabs, the document page with
// renew dialog, the problem page and the report / edit problem form.

const _types = ['accident', 'breakdown', 'traffic_violation', 'cargo_damage', 'theft', 'other'];
const _severities = ['low', 'medium', 'high', 'critical'];
const _statuses = ['open', 'investigating', 'resolved'];
const _typeUi = {
  'accident': (Icons.directions_car_outlined, Color(0xFFE11D48), Color(0xFFFFF1F2), Color(0xFFBE123C), 'Collision, truck hit or overturned'),
  'breakdown': (Icons.build_outlined, Color(0xFFEA580C), Color(0xFFFFF7ED), Color(0xFFC2410C), 'Engine, tyre burst, stopped on road'),
  'traffic_violation': (Icons.receipt_outlined, Color(0xFFCA8A04), Color(0xFFFEFCE8), Color(0xFF854D0E), 'Police / motorway challan'),
  'cargo_damage': (Icons.inventory_2_outlined, Color(0xFF7C3AED), Color(0xFFF5F3FF), Color(0xFF6D28D9), 'Goods broken, wet or short'),
  'theft': (Icons.shield_outlined, Color(0xFF0284C7), Color(0xFFF0F9FF), Color(0xFF0369A1), 'Goods, diesel or parts stolen'),
  'other': (Icons.info_outline_rounded, Color(0xFF64748B), Color(0xFFF1F5F9), Color(0xFF334155), 'Anything else'),
};
(IconData, Color, Color, Color, String) _type(Object? t) => _typeUi[t] ?? _typeUi['other']!;
const _severityUi = {
  'low': (Color(0xFFF1F5F9), Color(0xFF334155), Color(0xFF94A3B8), Color(0xFF334155)),
  'medium': (Color(0xFFFFFBEB), Color(0xFF92400E), Color(0xFFF59E0B), Color(0xFFF59E0B)),
  'high': (Color(0xFFFFF7ED), Color(0xFFC2410C), Color(0xFFEA580C), Color(0xFFEA580C)),
  'critical': (Color(0xFFFFF1F2), Color(0xFFBE123C), Color(0xFFE11D48), Color(0xFFE11D48)),
};
const _statusUi = {
  'open': (Color(0xFFFFFBEB), Color(0xFF92400E), Icons.warning_amber_rounded),
  'investigating': (Color(0xFFF0F9FF), Color(0xFF0369A1), Icons.search_rounded),
  'resolved': (Color(0xFFECFDF5), Color(0xFF047857), Icons.check_rounded),
};
const _stateUi = {
  'expired': ('Expired', Color(0xFFFFF1F2), Color(0xFFBE123C), Color(0xFFF43F5E), Color(0xFFE11D48)),
  'expiring': ('Expiring soon', Color(0xFFFFFBEB), Color(0xFF92400E), Color(0xFFF59E0B), Color(0xFFB45309)),
  'valid': ('Valid', Color(0xFFECFDF5), Color(0xFF047857), Color(0xFF10B981), slate700),
};
const _docTypes = ['Driving license', 'Insurance', 'Fitness certificate', 'Scheduled service'];
const _docIcons = {'Driving license': Icons.badge_outlined, 'Insurance': Icons.verified_user_outlined, 'Fitness certificate': Icons.workspace_premium_outlined, 'Scheduled service': Icons.build_outlined};
IconData _docIcon(Object? t) => _docIcons[t] ?? Icons.report_gmailerrorred_outlined;
String _docName(Object? t) => t == 'Scheduled service' ? 'Service due' : text(t);
String _docKey(Json r) => '${r['entity_id']}|${r['document_type']}';

final _money = NumberFormat.currency(locale: 'en_PK', symbol: 'PKR ', decimalDigits: 0);
String _pkr(Object? v) => _money.format(amount(v));
DateTime? _parse(Object? v) {
  final raw = text(v, '');
  if (raw.isEmpty) return null;
  return DateTime.tryParse(raw.length == 10 ? '${raw}T12:00:00+05:00' : raw)?.toUtc().add(const Duration(hours: 5));
}

String _date(Object? v) {
  final d = _parse(v);
  return d == null ? '—' : DateFormat('dd MMM yyyy').format(d);
}

String _dateTime(Object? v) {
  final d = _parse(v);
  return d == null ? '—' : DateFormat('dd MMM yyyy, hh:mm a').format(d);
}

String _iso(DateTime d) => DateFormat('yyyy-MM-dd').format(d);
DateTime _today() {
  final k = DateTime.now().toUtc().add(const Duration(hours: 5));
  return DateTime(k.year, k.month, k.day);
}

const _shadow = [BoxShadow(color: Color(0x0A0F172A), blurRadius: 2, offset: Offset(0, 1))];
BoxDecoration _card([Color border = slate200, double width = 1]) => BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: border, width: width), boxShadow: _shadow);

ButtonStyle _ghost({Color fg = slate700}) => OutlinedButton.styleFrom(
  foregroundColor: fg,
  backgroundColor: Colors.white,
  minimumSize: const Size(0, 36),
  padding: const EdgeInsets.symmetric(horizontal: 12),
  side: const BorderSide(color: slate200),
  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
  textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 13, fontWeight: FontWeight.w600),
);
ButtonStyle _primary({double height = 40}) => FilledButton.styleFrom(
  backgroundColor: forest,
  minimumSize: Size(0, height),
  padding: const EdgeInsets.symmetric(horizontal: 16),
  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)),
  textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 14, fontWeight: FontWeight.w600),
);

Widget _chip(Color bg, Color fg, String label, {IconData? icon, Color? dot}) => Container(
  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
  decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(20), border: Border.all(color: fg.withValues(alpha: .25))),
  child: Row(mainAxisSize: MainAxisSize.min, children: [
    if (icon != null) ...[Icon(icon, size: 11, color: fg), const SizedBox(width: 5)],
    if (dot != null) ...[Container(width: 6, height: 6, decoration: BoxDecoration(color: dot, shape: BoxShape.circle)), const SizedBox(width: 6)],
    Flexible(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, softWrap: false, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: fg))),
  ]),
);

Widget typeChip(Object? t) {
  final ui = _type(t);
  return _chip(ui.$3, ui.$4, statusLabel('incidentType', t), icon: ui.$1);
}

Widget severityChip(Object? s) {
  final ui = _severityUi[s] ?? _severityUi['low']!;
  return _chip(ui.$1, ui.$2, statusLabel('severity', s), dot: ui.$3);
}

Widget incidentStatusChip(Object? s) {
  final ui = _statusUi[s] ?? _statusUi['open']!;
  return _chip(ui.$1, ui.$2, statusLabel('incidentStatus', s), icon: ui.$3);
}

Widget _stateChip(Object? s) {
  final ui = _stateUi[s] ?? _stateUi['valid']!;
  return _chip(ui.$2, ui.$3, ui.$1, dot: ui.$4);
}

Widget _daysLeft(Json doc, {double size = 13}) {
  final d = amount(doc['days_left']).toInt();
  if (d < 0) return Text('${-d} days overdue', style: TextStyle(fontSize: size, fontWeight: FontWeight.w600, color: const Color(0xFFE11D48)));
  if (d == 0) return Text('Expires today', style: TextStyle(fontSize: size, fontWeight: FontWeight.w600, color: const Color(0xFFE11D48)));
  return Text('$d days left', style: TextStyle(fontSize: size, fontWeight: FontWeight.w600, color: (_stateUi[doc['state']] ?? _stateUi['valid']!).$5));
}

class _Panel extends StatelessWidget {
  const _Panel({required this.title, required this.child, this.subtitle, this.aside});
  final String title;
  final String? subtitle;
  final Widget? aside;
  final Widget child;
  @override
  Widget build(BuildContext context) => Container(
    clipBehavior: Clip.antiAlias,
    decoration: _card(),
    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Container(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
        decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: slate100))),
        child: Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, spacing: 12, runSpacing: 8, children: [
          Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
            Text(title, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: slate900)),
            if (subtitle != null) ...[const SizedBox(height: 2), Text(subtitle!, style: const TextStyle(fontSize: 12, color: slate500))],
          ]),
          ?aside,
        ]),
      ),
      child,
    ]),
  );
}

class _Fact extends StatelessWidget {
  const _Fact(this.icon, this.label, this.child);
  final IconData icon;
  final String label;
  final Widget child;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 12),
    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Container(width: 32, height: 32, decoration: BoxDecoration(color: slate100, borderRadius: BorderRadius.circular(8)), child: Icon(icon, size: 15, color: slate500)),
      const SizedBox(width: 12),
      Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(label.toUpperCase(), style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, letterSpacing: .7, color: slate400)),
          const SizedBox(height: 2),
          DefaultTextStyle.merge(style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: slate900), child: child),
        ]),
      ),
    ]),
  );
}

Widget _select(BuildContext context, {required String value, required Map<String, String> options, required ValueChanged<String> onChanged, double minWidth = 140, bool expand = false}) => Container(
  height: 36,
  constraints: BoxConstraints(minWidth: minWidth),
  padding: const EdgeInsets.symmetric(horizontal: 12),
  decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(8), border: Border.all(color: slate200)),
  child: DropdownButtonHideUnderline(
    child: DropdownButton<String>(
      value: options.containsKey(value) ? value : options.keys.first,
      isDense: true,
      isExpanded: expand,
      style: Theme.of(context).textTheme.bodyMedium!.copyWith(fontSize: 14, color: slate900),
      items: [for (final e in options.entries) DropdownMenuItem(value: e.key, child: Text(e.value, maxLines: 1, overflow: TextOverflow.ellipsis))],
      onChanged: (v) => onChanged(v ?? options.keys.first),
    ),
  ),
);

Widget _search(String hint, ValueChanged<String> onChanged, {TextEditingController? controller, double? width}) => SizedBox(
  width: width,
  height: 36,
  child: TextField(
    controller: controller,
    onChanged: onChanged,
    style: const TextStyle(fontSize: 14),
    decoration: InputDecoration(
      hintText: hint,
      hintStyle: const TextStyle(fontSize: 14, color: slate400),
      prefixIcon: const Icon(Icons.search_rounded, size: 15, color: slate400),
      contentPadding: EdgeInsets.zero,
      filled: true,
      fillColor: Colors.white,
      enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: const BorderSide(color: slate200)),
      focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: const BorderSide(color: slate400)),
    ),
  ),
);

// ======================================================================

class SafetyScreen extends StatefulWidget {
  const SafetyScreen(this.api, {super.key});
  final FleetApi api;
  @override
  State<SafetyScreen> createState() => _SafetyScreenState();
}

class _SafetyScreenState extends State<SafetyScreen> {
  FleetApi get api => widget.api;
  Json? data;
  String? error;
  bool loading = true;
  int windowDays = 30;
  String tab = 'documents';

  String docState = 'all', docEntity = 'all', docType = 'all', docQuery = '';
  int docLimit = 15;

  List<Json> incidents = [];
  int incTotal = 0, incPage = 0;
  bool incLoading = true, incError = false;
  String q = '', status = 'all', severity = 'all', type = 'all';
  final searchProblems = TextEditingController();
  Timer? debounce;
  int incRequest = 0;

  @override
  void initState() {
    super.initState();
    loadSummary();
    loadIncidents();
  }

  @override
  void dispose() {
    debounce?.cancel();
    searchProblems.dispose();
    super.dispose();
  }

  Future<void> loadSummary() async {
    setState(() => loading = true);
    try {
      final result = await api.getObject('/api/compliance', {'window': '$windowDays'});
      if (mounted) {
        setState(() {
          data = result;
          error = null;
        });
      }
    } catch (e) {
      final message = e is FleetApiError ? e.message : 'Could not load safety & documents data';
      if (mounted) {
        setState(() => error = message);
        if (data != null) notify(context, message);
      }
    } finally {
      if (mounted) setState(() => loading = false);
    }
  }

  Future<void> loadIncidents([int page = 1]) async {
    if (page > 1 && incLoading) return;
    final request = ++incRequest;
    setState(() {
      incLoading = true;
      incError = false;
    });
    try {
      final result = await api.getObject('/api/compliance/incidents', {
        'page': '$page',
        'pageSize': '15',
        'status': status,
        'severity': severity,
        'type': type,
        if (q.trim().isNotEmpty) 'q': q.trim(),
      });
      if (!mounted || request != incRequest) return;
      setState(() {
        final rows = records(result['rows']);
        if (page == 1) {
          incidents = rows;
        } else {
          final seen = {for (final r in incidents) r['id']};
          incidents = [...incidents, ...rows.where((r) => !seen.contains(r['id']))];
        }
        incTotal = amount(result['total']).toInt();
        incPage = page;
      });
    } catch (e) {
      if (!mounted || request != incRequest) return;
      setState(() => incError = true);
      notify(context, e is FleetApiError ? e.message : 'Could not load problems');
    } finally {
      if (mounted && request == incRequest) setState(() => incLoading = false);
    }
  }

  Future<void> refreshAll() => Future.wait([loadSummary(), loadIncidents()]);

  void setIncidentFilter(VoidCallback change) {
    setState(change);
    loadIncidents();
  }

  Future<void> openDoc(Json doc) async {
    await pushPage<void>(context, 'Document', _DocumentPage(api: api, docKey: _docKey(doc), documents: () => records(data?['documents']), reload: loadSummary));
  }

  Future<void> openIncident(Json incident) async {
    await pushPage<void>(context, text(incident['incident_number']), IncidentPage(api: api, incident: incident));
    if (mounted) refreshAll();
  }

  Future<void> report() async {
    final saved = await pushPage<bool>(context, 'Report a problem', IncidentForm(api: api));
    if (saved == true && mounted) {
      setState(() => tab = 'problems');
      refreshAll();
    }
  }

  Future<void> edit(Json incident) async {
    final saved = await pushPage<bool>(context, 'Edit problem', IncidentForm(api: api, incident: incident));
    if (saved == true && mounted) refreshAll();
  }

  Future<void> remove(Json incident) async {
    if (!await confirmAction(context, 'Delete ${text(incident['incident_number'])}?', 'This cannot be undone.')) return;
    try {
      await api.delete('/api/compliance/incidents/${incident['id']}');
      if (mounted) notify(context, 'Problem deleted');
      refreshAll();
    } catch (e) {
      if (mounted) notify(context, e is FleetApiError ? e.message : 'Delete failed');
    }
  }

  Future<void> renew(Json doc) async {
    final saved = await showDialog<bool>(context: context, builder: (_) => RenewDialog(api: api, document: doc));
    if (saved == true && mounted) loadSummary();
  }

  @override
  Widget build(BuildContext context) {
    final d = data;
    if (d == null) {
      return error != null
          ? Center(child: Column(mainAxisSize: MainAxisSize.min, children: [Text(error!, style: const TextStyle(color: Color(0xFFBE123C))), const SizedBox(height: 12), OutlinedButton(onPressed: loadSummary, child: const Text('Try again'))]))
          : const Center(child: CircularProgressIndicator());
    }
    final s = object(d['summary']);
    final score = amount(s['compliance_score']).toDouble();
    final kpis = [
      ('Papers OK', '${count(score)}%', '${count(amount(s['total_documents']) - amount(s['expired_documents']))} of ${count(s['total_documents'])} not expired', Icons.verified_user_outlined, slate100, const Color(0xFF475569), slate900, true),
      ('Expired', count(s['expired_documents']), 'Renew these first', Icons.report_gmailerrorred_outlined, const Color(0xFFFFF1F2), const Color(0xFFE11D48), amount(s['expired_documents']) > 0 ? const Color(0xFFE11D48) : slate900, false),
      ('Expiring soon', count(s['expiring_documents']), 'Within ${d['window'] ?? windowDays} days', Icons.event_busy_outlined, const Color(0xFFFFFBEB), const Color(0xFFB45309), amount(s['expiring_documents']) > 0 ? const Color(0xFFB45309) : slate900, false),
      ('Open problems', count(s['open_incidents']), '${count(s['open_high_severity'])} serious · ${count(s['investigating_incidents'])} being checked', Icons.gpp_maybe_outlined, slate100, const Color(0xFF475569), slate900, false),
      ('Problem cost (this year)', _pkr(s['incident_cost_ytd']), '${count(s['incidents_ytd'])} problems this year · ${count(s['incidents_this_month'])} this month', Icons.monetization_on_outlined, slate100, const Color(0xFF475569), slate900, false),
    ];
    final tabs = [
      ('documents', 'Expiring documents', amount(s['expired_documents']) + amount(s['expiring_documents']), amount(s['expired_documents']) > 0),
      ('problems', 'Accidents & problems', amount(s['open_incidents']), amount(s['open_high_severity']) > 0),
    ];

    return WebPage(
      onRefresh: refreshAll,
      children: [
        AnimatedOpacity(
          duration: const Duration(milliseconds: 200),
          opacity: loading ? .6 : 1,
          child: LayoutBuilder(builder: (context, box) {
            final cols = box.maxWidth >= 1280 ? 5 : box.maxWidth >= 640 ? 2 : 1;
            final w = (box.maxWidth - 12 * (cols - 1)) / cols;
            return Wrap(spacing: 12, runSpacing: 12, children: [
              for (final (label, value, note, icon, bg, fg, valueColor, meter) in kpis)
                SizedBox(
                  width: w,
                  child: Container(
                    padding: const EdgeInsets.all(16),
                    decoration: _card(),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        Expanded(child: Text(label.toUpperCase(), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, letterSpacing: .7, color: slate500))),
                        Container(width: 32, height: 32, decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(8)), child: Icon(icon, size: 16, color: fg)),
                      ]),
                      const SizedBox(height: 8),
                      FittedBox(fit: BoxFit.scaleDown, alignment: Alignment.centerLeft, child: Text(value, style: TextStyle(fontSize: 24, fontWeight: FontWeight.w700, letterSpacing: -.5, color: valueColor, fontFeatures: const [FontFeature.tabularFigures()]))),
                      if (meter) ...[
                        const SizedBox(height: 8),
                        ClipRRect(
                          borderRadius: BorderRadius.circular(6),
                          child: LinearProgressIndicator(
                            value: score / 100,
                            minHeight: 6,
                            backgroundColor: slate100,
                            color: score >= 90 ? const Color(0xFF10B981) : score >= 75 ? const Color(0xFFF59E0B) : const Color(0xFFF43F5E),
                          ),
                        ),
                      ],
                      const SizedBox(height: 6),
                      Text(note, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: slate500)),
                    ]),
                  ),
                ),
            ]);
          }),
        ),
        LayoutBuilder(builder: (context, box) {
          final phone = box.maxWidth < 640;
          final switcher = Container(
            padding: const EdgeInsets.all(4),
            decoration: BoxDecoration(color: slate100, borderRadius: BorderRadius.circular(12)),
            child: Row(mainAxisSize: phone ? MainAxisSize.max : MainAxisSize.min, children: [
              for (final (i, (key, label, n, alert)) in tabs.indexed) ...[
                if (i > 0) const SizedBox(width: 4),
                Builder(builder: (context) {
                  final button = Material(
                    color: tab == key ? Colors.white : Colors.transparent,
                    elevation: tab == key ? 1 : 0,
                    shadowColor: const Color(0x220F172A),
                    borderRadius: BorderRadius.circular(8),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(8),
                      onTap: () => setState(() => tab = key),
                      child: Container(
                        height: 36,
                        padding: EdgeInsets.symmetric(horizontal: phone ? 8 : 16),
                        alignment: Alignment.center,
                        child: Row(mainAxisSize: MainAxisSize.min, children: [
                          Flexible(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: tab == key ? slate900 : slate500))),
                          if (n > 0) ...[
                            const SizedBox(width: 8),
                            Container(
                              constraints: const BoxConstraints(minWidth: 20),
                              height: 20,
                              padding: const EdgeInsets.symmetric(horizontal: 6),
                              alignment: Alignment.center,
                              decoration: BoxDecoration(color: alert ? const Color(0xFFFFE4E6) : slate200, borderRadius: BorderRadius.circular(20)),
                              child: Text(count(n), style: TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: alert ? const Color(0xFFBE123C) : slate700)),
                            ),
                          ],
                        ]),
                      ),
                    ),
                  );
                  return phone ? Expanded(child: button) : button;
                }),
              ],
            ]),
          );
          final actions = Row(children: [
            SizedBox(
              width: 40,
              height: 40,
              child: OutlinedButton(
                style: _ghost().copyWith(padding: const WidgetStatePropertyAll(EdgeInsets.zero), shape: WidgetStatePropertyAll(RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)))),
                onPressed: refreshAll,
                child: Tooltip(message: 'Refresh', child: loading || incLoading ? const SizedBox(width: 14, height: 14, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.refresh_rounded, size: 16)),
              ),
            ),
            const SizedBox(width: 8),
            if (phone)
              Expanded(child: FilledButton.icon(style: _primary(), onPressed: report, icon: const Icon(Icons.gpp_maybe_outlined, size: 16), label: const Text('Report a problem')))
            else
              FilledButton.icon(style: _primary(), onPressed: report, icon: const Icon(Icons.gpp_maybe_outlined, size: 16), label: const Text('Report a problem')),
          ]);
          return phone
              ? Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [switcher, const SizedBox(height: 12), actions])
              : Row(children: [switcher, const Spacer(), SizedBox(width: 240, child: Align(alignment: Alignment.centerRight, child: actions))]);
        }),
        if (tab == 'documents') ..._documents(d) else ..._problems(d),
      ],
    );
  }

  List<Widget> _documents(Json d) {
    final all = records(d['documents']);
    final needle = docQuery.trim().toLowerCase();
    final docs = all
        .where((x) =>
            (docState == 'all' || x['state'] == docState) &&
            (docEntity == 'all' || x['entity_type'] == docEntity) &&
            (docType == 'all' || x['document_type'] == docType) &&
            (needle.isEmpty || [x['entity_name'], x['entity_code'], x['document_type']].any((v) => text(v, '').toLowerCase().contains(needle))))
        .toList();
    int stateCount(String s) => s == 'all' ? all.length : all.where((x) => x['state'] == s).length;
    final shown = math.min(docLimit, docs.length);

    return [
      LayoutBuilder(builder: (context, box) {
        final cols = box.maxWidth >= 1024 ? 4 : 2;
        final w = (box.maxWidth - 12 * (cols - 1)) / cols;
        return Wrap(spacing: 12, runSpacing: 12, children: [
          for (final name in _docTypes)
            Builder(builder: (context) {
              final rows = all.where((x) => x['document_type'] == name);
              final expired = rows.where((x) => x['state'] == 'expired').length;
              final expiring = rows.where((x) => x['state'] == 'expiring').length;
              final on = docType == name;
              return SizedBox(
                width: w,
                child: Material(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(16),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(16),
                    onTap: () => setState(() {
                      docType = on ? 'all' : name;
                      docLimit = 15;
                    }),
                    child: Container(
                      padding: const EdgeInsets.all(14),
                      decoration: BoxDecoration(borderRadius: BorderRadius.circular(16), border: Border.all(color: on ? slate900 : slate200, width: on ? 1.5 : 1)),
                      child: Row(children: [
                        Container(width: 40, height: 40, decoration: BoxDecoration(color: slate100, borderRadius: BorderRadius.circular(12)), child: Icon(_docIcon(name), size: 18, color: const Color(0xFF475569))),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(_docName(name), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: slate900)),
                            const SizedBox(height: 2),
                            Wrap(spacing: 8, children: [
                              Text('${rows.length} total', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w500, color: slate500)),
                              if (expired > 0) Text('$expired expired', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w500, color: Color(0xFFE11D48))),
                              if (expiring > 0) Text('$expiring soon', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w500, color: Color(0xFFB45309))),
                            ]),
                          ]),
                        ),
                      ]),
                    ),
                  ),
                ),
              );
            }),
        ]);
      }),
      _Panel(
        title: 'Expiring documents list',
        subtitle: 'Licences, insurance, fitness and service dates of every truck and driver',
        aside: _select(context, value: '$windowDays', minWidth: 190, options: {for (final n in [15, 30, 60, 90]) '$n': 'Soon = within $n days'}, onChanged: (v) {
          setState(() {
            windowDays = int.parse(v);
            docLimit = 15;
          });
          loadSummary();
        }),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: slate100))),
            child: Wrap(alignment: WrapAlignment.spaceBetween, spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
              Wrap(spacing: 6, runSpacing: 6, children: [
                for (final st in ['all', 'expired', 'expiring', 'valid'])
                  InkWell(
                    borderRadius: BorderRadius.circular(20),
                    onTap: () => setState(() {
                      docState = st;
                      docLimit = 15;
                    }),
                    child: Container(
                      height: 32,
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      decoration: BoxDecoration(color: docState == st ? slate900 : Colors.white, borderRadius: BorderRadius.circular(20), border: Border.all(color: docState == st ? slate900 : slate200)),
                      child: Row(mainAxisSize: MainAxisSize.min, children: [
                        if (st != 'all') ...[Container(width: 6, height: 6, decoration: BoxDecoration(color: _stateUi[st]!.$4, shape: BoxShape.circle)), const SizedBox(width: 6)],
                        Text(st == 'all' ? 'All' : _stateUi[st]!.$1, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: docState == st ? Colors.white : const Color(0xFF475569))),
                        const SizedBox(width: 5),
                        Text('${stateCount(st)}', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: (docState == st ? Colors.white : const Color(0xFF475569)).withValues(alpha: .7))),
                      ]),
                    ),
                  ),
              ]),
              Wrap(spacing: 8, runSpacing: 8, children: [
                _search('Search truck, driver or code', (v) => setState(() {
                  docQuery = v;
                  docLimit = 15;
                }), width: 280),
                _select(context, value: docEntity, minWidth: 150, options: const {'all': 'Trucks & drivers', 'vehicle': 'Trucks only', 'driver': 'Drivers only'}, onChanged: (v) => setState(() {
                  docEntity = v;
                  docLimit = 15;
                })),
              ]),
            ]),
          ),
          _scrollTable(
            minWidth: 860,
            maxHeight: 512,
            onNearEnd: () {
              if (docLimit < docs.length) setState(() => docLimit = math.min(docLimit + 15, docs.length));
            },
            columns: const [('Truck / driver', 26, false), ('Document', 18, false), ('Expires on', 13, false), ('Time left', 16, false), ('Status', 12, false), ('Action', 15, true)],
            empty: !loading && docs.isEmpty ? 'No documents match this filter.' : null,
            rows: [
              for (final doc in docs.take(docLimit))
                (
                  () => openDoc(doc),
                  [
                    Row(children: [
                      Container(width: 36, height: 36, decoration: BoxDecoration(color: slate100, borderRadius: BorderRadius.circular(8)), child: Icon(doc['entity_type'] == 'driver' ? Icons.person_outline_rounded : Icons.local_shipping_outlined, size: 16, color: slate500)),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(text(doc['entity_name']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: slate900)),
                          Text('${doc['entity_type'] == 'driver' ? 'Driver' : 'Truck'} · ${text(doc['entity_code'], '')}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: slate500)),
                        ]),
                      ),
                    ]),
                    Row(children: [
                      Icon(_docIcon(doc['document_type']), size: 14, color: slate400),
                      const SizedBox(width: 6),
                      Expanded(child: Text(_docName(doc['document_type']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500, color: slate700))),
                    ]),
                    Text(_date(doc['expires_on']), style: const TextStyle(fontSize: 13, color: slate700, fontFeatures: [FontFeature.tabularFigures()])),
                    _daysLeft(doc),
                    _stateChip(doc['state']),
                    OutlinedButton.icon(style: _ghost(), onPressed: () => renew(doc), icon: const Icon(Icons.edit_calendar_outlined, size: 14), label: const Text('Renew')),
                  ],
                ),
            ],
          ),
          _footer(shown: shown, total: docs.length, loading: loading, more: docLimit < docs.length, onMore: () => setState(() => docLimit = math.min(docLimit + 15, docs.length))),
        ]),
      ),
    ];
  }

  List<Widget> _problems(Json d) {
    final byType = records(d['incidentsByType']);
    final byMonth = records(d['incidentsByMonth']);
    final monthTotal = byMonth.fold<num>(0, (s, m) => s + amount(m['count']));
    final filtered = status != 'all' || severity != 'all' || type != 'all' || q.isNotEmpty;
    final more = incPage * 15 < incTotal;
    Widget emptyChart() => const Center(child: Text('No problems in the last 12 months', style: TextStyle(fontSize: 14, color: slate400)));

    final typeChart = _Panel(
      title: 'Problems by type',
      subtitle: 'Last 12 months · number of problems',
      child: Container(
        height: 240,
        padding: const EdgeInsets.all(16),
        child: byType.isEmpty
            ? emptyChart()
            : LayoutBuilder(builder: (context, box) {
                final top = byType.map((r) => amount(r['count']).toDouble()).fold<double>(0, math.max);
                return Column(mainAxisAlignment: MainAxisAlignment.spaceEvenly, children: [
                  for (final r in byType)
                    Tooltip(
                      message: '${count(r['count'])} · ${_pkr(r['cost'])}',
                      child: Row(children: [
                        SizedBox(width: 140, child: Text(statusLabel('incidentType', r['incident_type']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFF475569)))),
                        Expanded(
                          child: LayoutBuilder(builder: (context, bar) {
                            final w = top <= 0 ? 0.0 : (bar.maxWidth - 30) * amount(r['count']) / top;
                            return Row(children: [
                              Container(width: math.max(2, w), height: 18, decoration: BoxDecoration(color: _type(r['incident_type']).$2, borderRadius: const BorderRadius.horizontal(right: Radius.circular(4)))),
                              const SizedBox(width: 6),
                              Text(count(r['count']), style: const TextStyle(fontSize: 11, color: slate400)),
                            ]);
                          }),
                        ),
                      ]),
                    ),
                ]);
              }),
      ),
    );
    final monthChart = _Panel(
      title: 'Problems per month',
      subtitle: '${count(monthTotal)} problems in the last 12 months',
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Container(
          height: 240,
          padding: const EdgeInsets.all(16),
          child: monthTotal == 0
              ? emptyChart()
              : BarChart(BarChartData(
                  minY: 0,
                  maxY: (byMonth.map((m) => amount(m['count']).toDouble()).fold<double>(0, math.max) * 1.2).ceilToDouble().clamp(1, double.infinity),
                  alignment: BarChartAlignment.spaceAround,
                  borderData: FlBorderData(show: false),
                  gridData: FlGridData(drawVerticalLine: false, getDrawingHorizontalLine: (_) => const FlLine(color: slate200, strokeWidth: 1, dashArray: [4, 5])),
                  titlesData: FlTitlesData(
                    topTitles: const AxisTitles(),
                    rightTitles: const AxisTitles(),
                    leftTitles: AxisTitles(sideTitles: SideTitles(showTitles: true, reservedSize: 28, getTitlesWidget: (v, meta) => v == meta.max || v != v.roundToDouble() ? const SizedBox.shrink() : Text(v.toStringAsFixed(0), style: const TextStyle(fontSize: 11, color: slate400)))),
                    bottomTitles: AxisTitles(sideTitles: SideTitles(showTitles: true, reservedSize: 24, getTitlesWidget: (v, _) {
                      final i = v.round();
                      if (i < 0 || i >= byMonth.length) return const SizedBox.shrink();
                      return Padding(padding: const EdgeInsets.only(top: 6), child: Text(text(byMonth[i]['label'], ''), style: const TextStyle(fontSize: 10, color: slate400)));
                    })),
                  ),
                  barTouchData: BarTouchData(
                    touchTooltipData: BarTouchTooltipData(
                      getTooltipColor: (_) => Colors.white,
                      tooltipBorder: const BorderSide(color: slate200),
                      tooltipBorderRadius: BorderRadius.circular(10),
                      getTooltipItem: (group, _, rod, _) => BarTooltipItem(
                        '${text(byMonth[group.x]['label'])}\n${count(byMonth[group.x]['count'])} · ${_pkr(byMonth[group.x]['cost'])}',
                        const TextStyle(fontFamily: fontFamily, fontSize: 12, fontWeight: FontWeight.w600, color: slate900),
                      ),
                    ),
                  ),
                  barGroups: [
                    for (final (i, m) in byMonth.indexed)
                      BarChartGroupData(x: i, barRods: [
                        BarChartRodData(toY: amount(m['count']).toDouble(), width: 22, color: slate700.withValues(alpha: m['partial'] == true ? .45 : 1), borderRadius: const BorderRadius.vertical(top: Radius.circular(4))),
                      ]),
                  ],
                )),
        ),
        if (monthTotal > 0) const Padding(padding: EdgeInsets.fromLTRB(20, 0, 20, 12), child: Text('Lighter bar: this month, not finished yet.', style: TextStyle(fontSize: 11, color: slate500))),
      ]),
    );

    return [
      LayoutBuilder(builder: (context, box) => box.maxWidth >= 1280
          ? Row(crossAxisAlignment: CrossAxisAlignment.start, children: [Expanded(child: typeChart), const SizedBox(width: 20), Expanded(child: monthChart)])
          : Column(children: [typeChart, const SizedBox(height: 20), monthChart])),
      _Panel(
        title: 'Accidents & problems',
        subtitle: 'Accidents, breakdowns, challans, goods damage and theft',
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: slate100))),
            child: Wrap(alignment: WrapAlignment.spaceBetween, spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
              _search('Search number, truck, driver, location...', (v) {
                q = v;
                debounce?.cancel();
                debounce = Timer(const Duration(milliseconds: 220), () => loadIncidents());
              }, controller: searchProblems, width: 360),
              Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
                _select(context, value: status, options: {'all': 'All statuses', for (final v in _statuses) v: statusLabel('incidentStatus', v)}, onChanged: (v) => setIncidentFilter(() => status = v)),
                _select(context, value: severity, options: {'all': 'All levels', for (final v in _severities) v: statusLabel('severity', v)}, onChanged: (v) => setIncidentFilter(() => severity = v)),
                _select(context, value: type, options: {'all': 'All types', for (final v in _types) v: statusLabel('incidentType', v)}, onChanged: (v) => setIncidentFilter(() => type = v)),
                if (filtered)
                  TextButton.icon(
                    style: TextButton.styleFrom(foregroundColor: slate500, minimumSize: const Size(0, 36), textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 12, fontWeight: FontWeight.w600)),
                    onPressed: () => setIncidentFilter(() {
                      status = severity = type = 'all';
                      q = '';
                      searchProblems.clear();
                    }),
                    icon: const Icon(Icons.close_rounded, size: 13),
                    label: const Text('Clear'),
                  ),
              ]),
            ]),
          ),
          _scrollTable(
            minWidth: 1040,
            maxHeight: 544,
            onNearEnd: () {
              if (!incError && !incLoading && more) loadIncidents(incPage + 1);
            },
            columns: const [('Problem', 17, false), ('Truck & driver', 16, false), ('What happened', 25, false), ('How serious', 10, false), ('Cost', 10, true), ('Status', 10, false), ('Action', 12, true)],
            empty: !incLoading && !incError && incidents.isEmpty ? 'Nothing found.' : null,
            rows: [
              for (final inc in incidents)
                (
                  () => openIncident(inc),
                  [
                    Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(text(inc['incident_number']), style: const TextStyle(fontFamily: 'monospace', fontSize: 13, fontWeight: FontWeight.w600, color: slate900)),
                      const SizedBox(height: 4),
                      typeChip(inc['incident_type']),
                      const SizedBox(height: 4),
                      Text(_dateTime(inc['occurred_at']), style: const TextStyle(fontSize: 11, color: slate500)),
                    ]),
                    Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      inc['registration_number'] == null
                          ? const Text('No truck', style: TextStyle(fontSize: 13, color: slate400))
                          : Text(text(inc['registration_number']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Color(0xFF1E293B))),
                      const SizedBox(height: 2),
                      Text(text(inc['driver_name'], 'No driver'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: slate500)),
                      if (inc['shipment_number'] != null) Text(text(inc['shipment_number']), style: const TextStyle(fontFamily: 'monospace', fontSize: 11, color: slate400)),
                    ]),
                    Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(text(inc['description'], ''), maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, color: slate700)),
                      if (text(inc['location'], '').isNotEmpty)
                        Padding(
                          padding: const EdgeInsets.only(top: 4),
                          child: Row(children: [
                            const Icon(Icons.place_outlined, size: 11, color: slate500),
                            const SizedBox(width: 4),
                            Expanded(child: Text(text(inc['location']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: slate500))),
                          ]),
                        ),
                    ]),
                    severityChip(inc['severity']),
                    amount(inc['cost']) != 0 ? Text(_pkr(inc['cost']), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: slate900)) : const Text('—', style: TextStyle(color: slate400)),
                    Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      incidentStatusChip(inc['status']),
                      if (inc['resolved_at'] != null) Padding(padding: const EdgeInsets.only(top: 4), child: Text(_date(inc['resolved_at']), style: const TextStyle(fontSize: 10, color: slate400))),
                    ]),
                    Row(mainAxisSize: MainAxisSize.min, children: [
                      OutlinedButton.icon(style: _ghost(), onPressed: () => edit(inc), icon: const Icon(Icons.edit_outlined, size: 13), label: const Text('Edit')),
                      const SizedBox(width: 6),
                      SizedBox(
                        width: 36,
                        height: 36,
                        child: OutlinedButton(
                          style: _ghost(fg: slate400).copyWith(padding: const WidgetStatePropertyAll(EdgeInsets.zero)),
                          onPressed: () => remove(inc),
                          child: Tooltip(message: 'Delete ${text(inc['incident_number'])}', child: const Icon(Icons.delete_outline_rounded, size: 15)),
                        ),
                      ),
                    ]),
                  ],
                ),
            ],
          ),
          _footer(shown: incidents.length, total: incTotal, loading: incLoading, more: more, error: incError, onMore: () => loadIncidents(incError ? math.max(1, incPage + 1) : incPage + 1)),
        ]),
      ),
    ];
  }

  Widget _scrollTable({
    required double minWidth,
    required double maxHeight,
    required VoidCallback onNearEnd,
    required List<(String, int, bool)> columns,
    required List<(VoidCallback, List<Widget>)> rows,
    String? empty,
  }) {
    Widget cell(int i, Widget child) => Expanded(
      flex: columns[i].$2,
      child: Padding(
        padding: EdgeInsets.fromLTRB(i == 0 ? 20 : 12, 12, i == columns.length - 1 ? 20 : 12, 12),
        child: Align(alignment: columns[i].$3 ? Alignment.centerRight : Alignment.centerLeft, child: child),
      ),
    );
    return LayoutBuilder(builder: (context, box) {
      return SingleChildScrollView(
        scrollDirection: Axis.horizontal,
        child: SizedBox(
          width: math.max(minWidth, box.maxWidth),
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Container(
              decoration: const BoxDecoration(color: slate50, border: Border(bottom: BorderSide(color: slate200))),
              child: Row(children: [for (final (i, c) in columns.indexed) cell(i, Text(c.$1.toUpperCase(), style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, letterSpacing: .9, color: slate500)))]),
            ),
            if (empty != null)
              Padding(padding: const EdgeInsets.symmetric(vertical: 56), child: Text(empty, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: slate500)))
            else
              ConstrainedBox(
                constraints: BoxConstraints(maxHeight: maxHeight),
                child: NotificationListener<ScrollNotification>(
                  onNotification: (n) {
                    if (n.metrics.axis == Axis.vertical && n.metrics.extentAfter < 100) onNearEnd();
                    return false;
                  },
                  child: ListView.builder(
                    shrinkWrap: true,
                    itemCount: rows.length,
                    itemBuilder: (context, i) => InkWell(
                      onTap: rows[i].$1,
                      hoverColor: slate50,
                      child: Container(
                        decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: slate100))),
                        child: Row(children: [for (final (j, w) in rows[i].$2.indexed) cell(j, w)]),
                      ),
                    ),
                  ),
                ),
              ),
          ]),
        ),
      );
    });
  }

  Widget _footer({required int shown, required int total, required bool loading, required bool more, bool error = false, required VoidCallback onMore}) => Container(
    constraints: const BoxConstraints(minHeight: 44),
    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 6),
    decoration: const BoxDecoration(border: Border(top: BorderSide(color: slate100))),
    child: Row(children: [
      Expanded(
        child: Text(
          loading ? 'Loading…' : error ? 'Could not load problems' : 'Showing ${shown == 0 ? 0 : 1}–$shown of $total',
          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: slate500),
        ),
      ),
      if (!loading && (more || error)) OutlinedButton(style: _ghost(), onPressed: onMore, child: Text(error ? 'Retry' : 'Load more')),
    ]),
  );
}

// ---------------------------------------------------------------- document page

class _DocumentPage extends StatefulWidget {
  const _DocumentPage({required this.api, required this.docKey, required this.documents, required this.reload});
  final FleetApi api;
  final String docKey;
  final List<Json> Function() documents;
  final Future<void> Function() reload;
  @override
  State<_DocumentPage> createState() => _DocumentPageState();
}

class _DocumentPageState extends State<_DocumentPage> {
  late String key = widget.docKey;

  @override
  Widget build(BuildContext context) {
    final all = widget.documents();
    final doc = all.where((d) => _docKey(d) == key).firstOrNull;
    if (doc == null) return const Center(child: Text('This document is no longer in the list.'));
    final others = all.where((d) => d['entity_id'] == doc['entity_id'] && d['document_type'] != doc['document_type']).toList();
    final days = amount(doc['days_left']).toInt();
    final gauge = days <= 0 ? 100.0 : (100 - days / 365 * 100).clamp(4, 100).toDouble();
    final ui = _stateUi[doc['state']] ?? _stateUi['valid']!;
    final driver = doc['entity_type'] == 'driver';
    void openEntity() => pushPage<void>(context, driver ? 'Driver' : 'Vehicle', driver ? DriverView(widget.api, text(doc['entity_id'])) : VehicleView(widget.api, text(doc['entity_id'])));
    Future<void> renew() async {
      final saved = await showDialog<bool>(context: context, builder: (_) => RenewDialog(api: widget.api, document: doc));
      if (saved == true) {
        await widget.reload();
        if (mounted) setState(() {});
      }
    }

    final main = Container(
      clipBehavior: Clip.antiAlias,
      decoration: _card(),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Container(
          padding: const EdgeInsets.all(20),
          decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: slate100))),
          child: Row(children: [
            Container(width: 56, height: 56, decoration: BoxDecoration(color: slate100, borderRadius: BorderRadius.circular(16)), child: Icon(_docIcon(doc['document_type']), size: 26, color: const Color(0xFF475569))),
            const SizedBox(width: 16),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(driver ? 'DRIVER DOCUMENT' : 'TRUCK DOCUMENT', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, letterSpacing: 1, color: slate500)),
                Text(_docName(doc['document_type']), style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700, letterSpacing: -.5, color: slate900)),
                Text('${text(doc['entity_name'])} · ${text(doc['entity_code'], '')}', style: const TextStyle(fontSize: 14, color: slate500)),
              ]),
            ),
            _stateChip(doc['state']),
          ]),
        ),
        Padding(
          padding: const EdgeInsets.all(20),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Wrap(spacing: 20, runSpacing: 16, crossAxisAlignment: WrapCrossAlignment.center, children: [
              Container(
                width: 128,
                height: 128,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  border: Border.all(width: 10, color: doc['state'] == 'expired' ? const Color(0xFFFFE4E6) : doc['state'] == 'expiring' ? const Color(0xFFFEF3C7) : const Color(0xFFD1FAE5)),
                ),
                child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                  Text('${days.abs()}', style: TextStyle(fontSize: 30, fontWeight: FontWeight.w700, color: ui.$5)),
                  Text(days < 0 ? 'DAYS OVERDUE' : 'DAYS LEFT', style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w600, letterSpacing: .6, color: slate500)),
                ]),
              ),
              ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 560),
                child: ResponsiveGrid(minWidth: 220, maxColumns: 2, spacing: 24, children: [
                  _Fact(Icons.event_busy_outlined, 'Expires on', Text(_date(doc['expires_on']))),
                  _Fact(Icons.schedule_rounded, 'Time left', _daysLeft(doc, size: 14)),
                  _Fact(driver ? Icons.person_outline_rounded : Icons.local_shipping_outlined, driver ? 'Driver' : 'Truck', InkWell(onTap: openEntity, child: Text(text(doc['entity_name'])))),
                  _Fact(Icons.badge_outlined, driver ? 'Employee code' : 'Make / model', Text(text(doc['entity_code'], '—'))),
                ]),
              ),
            ]),
            const SizedBox(height: 16),
            ClipRRect(borderRadius: BorderRadius.circular(6), child: LinearProgressIndicator(value: gauge / 100, minHeight: 8, backgroundColor: slate100, color: ui.$4)),
            const SizedBox(height: 8),
            Text(
              doc['state'] == 'expired'
                  ? 'This paper has expired. The truck or driver should not go on a trip until it is renewed.'
                  : doc['state'] == 'expiring'
                      ? 'Expiring soon. Start the renewal now so the truck does not stand idle.'
                      : 'All good. You will see it here again when it gets close to expiry.',
              style: const TextStyle(fontSize: 12, color: slate500),
            ),
          ]),
        ),
      ]),
    );
    final side = _Panel(
      title: driver ? 'Other papers of this driver' : 'Other papers of this truck',
      subtitle: text(doc['entity_name']),
      child: others.isEmpty
          ? const Padding(padding: EdgeInsets.symmetric(vertical: 32), child: Center(child: Text('No other papers with a date.', style: TextStyle(fontSize: 14, color: slate500))))
          : Column(children: [
              for (final (i, row) in others.indexed)
                InkWell(
                  onTap: () => setState(() => key = _docKey(row)),
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
                    decoration: BoxDecoration(border: i == 0 ? null : const Border(top: BorderSide(color: slate100))),
                    child: Row(children: [
                      Container(width: 36, height: 36, decoration: BoxDecoration(color: slate100, borderRadius: BorderRadius.circular(8)), child: Icon(_docIcon(row['document_type']), size: 16, color: slate500)),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(_docName(row['document_type']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: slate900)),
                          Row(children: [Text('${_date(row['expires_on'])} · ', style: const TextStyle(fontSize: 12, color: slate500)), Flexible(child: _daysLeft(row, size: 12))]),
                        ]),
                      ),
                      _stateChip(row['state']),
                    ]),
                  ),
                ),
            ]),
    );
    return WebPage(children: [
      Wrap(alignment: WrapAlignment.spaceBetween, spacing: 12, runSpacing: 12, children: [
        OutlinedButton.icon(style: _ghost(), onPressed: () => Navigator.of(context).maybePop(), icon: const Icon(Icons.arrow_back_rounded, size: 15), label: const Text('Back to list')),
        Wrap(spacing: 8, runSpacing: 8, children: [
          OutlinedButton.icon(style: _ghost(), onPressed: openEntity, icon: const Icon(Icons.open_in_new_rounded, size: 14), label: Text(driver ? 'Open driver' : 'Open truck')),
          FilledButton.icon(style: _primary(), onPressed: renew, icon: const Icon(Icons.edit_calendar_outlined, size: 16), label: const Text('Renew / change date')),
        ]),
      ]),
      SplitLayout(main: [main], side: [side], sideWidth: 360, breakpoint: 1024),
    ]);
  }
}

// ---------------------------------------------------------------- renew dialog

class RenewDialog extends StatefulWidget {
  const RenewDialog({super.key, required this.api, required this.document});
  final FleetApi api;
  final Json document;
  @override
  State<RenewDialog> createState() => _RenewDialogState();
}

class _RenewDialogState extends State<RenewDialog> {
  late final String current = text(widget.document['expires_on'], '').substring(0, 10);
  late String expiresOn = current;
  bool saving = false;

  DateTime get today => _today();
  DateTime get base {
    final c = DateTime.parse(current);
    return c.isAfter(today) ? c : today;
  }

  String addMonths(DateTime d, int months) => _iso(DateTime(d.year, d.month + months, d.day));

  Future<void> save() async {
    if (saving) return;
    setState(() => saving = true);
    try {
      await widget.api.patch('/api/compliance/documents', {'entity_id': widget.document['entity_id'], 'document_type': widget.document['document_type'], 'expires_on': expiresOn});
      if (!mounted) return;
      notify(context, 'Document updated · ${text(widget.document['entity_name'])} · ${text(widget.document['document_type'])} → ${_date(expiresOn)}');
      Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) notify(context, e is FleetApiError ? e.message : 'Update failed');
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final doc = widget.document;
    final left = DateTime.parse(expiresOn).difference(today).inDays;
    return Dialog(
      clipBehavior: Clip.antiAlias,
      insetPadding: const EdgeInsets.all(16),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 448),
        child: SingleChildScrollView(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Container(
              padding: const EdgeInsets.all(20),
              decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: slate100))),
              child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Container(width: 44, height: 44, decoration: BoxDecoration(color: slate100, borderRadius: BorderRadius.circular(12)), child: Icon(_docIcon(doc['document_type']), size: 20, color: const Color(0xFF475569))),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    const Text('Renew document', style: TextStyle(fontSize: 18, fontWeight: FontWeight.w600, color: slate900)),
                    Text('${text(doc['entity_name'])} · ${_docName(doc['document_type'])}', style: const TextStyle(fontSize: 14, color: slate500)),
                  ]),
                ),
                IconButton(tooltip: 'Close', onPressed: saving ? null : () => Navigator.of(context).pop(), icon: const Icon(Icons.close_rounded, size: 16, color: slate400)),
              ]),
            ),
            Padding(
              padding: const EdgeInsets.all(20),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
                  decoration: BoxDecoration(color: slate50, borderRadius: BorderRadius.circular(12)),
                  child: Row(children: [
                    const Expanded(child: Text('Current expiry', style: TextStyle(fontSize: 14, color: slate500))),
                    Text(_date(current), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: slate900)),
                    const SizedBox(width: 8),
                    _stateChip(doc['state']),
                  ]),
                ),
                const SizedBox(height: 16),
                Text('Quick renew from ${_date(_iso(base))}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: slate500)),
                const SizedBox(height: 8),
                Row(children: [
                  for (final (i, (label, months)) in const [('+3 months', 3), ('+6 months', 6), ('+1 year', 12)].indexed) ...[
                    if (i > 0) const SizedBox(width: 8),
                    Expanded(
                      child: Builder(builder: (context) {
                        final value = addMonths(base, months);
                        final on = expiresOn == value;
                        return Material(
                          color: on ? slate900 : Colors.white,
                          borderRadius: BorderRadius.circular(12),
                          child: InkWell(
                            borderRadius: BorderRadius.circular(12),
                            onTap: () => setState(() => expiresOn = value),
                            child: Container(
                              padding: const EdgeInsets.symmetric(vertical: 8, horizontal: 4),
                              decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: on ? slate900 : slate200)),
                              child: Column(children: [
                                Text(label, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: on ? Colors.white : slate700)),
                                Text(_date(value), style: TextStyle(fontSize: 10, color: on ? const Color(0xFFCBD5E1) : slate500)),
                              ]),
                            ),
                          ),
                        );
                      }),
                    ),
                  ],
                ]),
                const SizedBox(height: 16),
                InkWell(
                  borderRadius: BorderRadius.circular(12),
                  onTap: () async {
                    final picked = await showDatePicker(context: context, initialDate: DateTime.parse(expiresOn), firstDate: DateTime(2000), lastDate: DateTime(today.year + 20));
                    if (picked != null) setState(() => expiresOn = _iso(picked));
                  },
                  child: InputDecorator(
                    decoration: InputDecoration(
                      labelText: 'New expiry date *',
                      suffixIcon: const Icon(Icons.calendar_today_outlined, size: 16),
                      border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
                    ),
                    child: Text(DateFormat('dd/MM/yyyy').format(DateTime.parse(expiresOn))),
                  ),
                ),
                const SizedBox(height: 8),
                Text(
                  left < 0 ? 'This date is already past (${-left} days ago).' : 'Valid for $left days from today.',
                  style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: left < 0 ? const Color(0xFFE11D48) : left <= 30 ? const Color(0xFFB45309) : emerald),
                ),
                const SizedBox(height: 16),
                const Divider(color: slate100),
                const SizedBox(height: 12),
                Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                  OutlinedButton(style: _ghost().copyWith(minimumSize: const WidgetStatePropertyAll(Size(0, 40))), onPressed: saving ? null : () => Navigator.of(context).pop(), child: const Text('Cancel')),
                  const SizedBox(width: 8),
                  FilledButton.icon(
                    style: _primary(),
                    onPressed: saving || expiresOn == current ? null : save,
                    icon: saving ? const SizedBox(width: 15, height: 15, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Icon(Icons.check_rounded, size: 15),
                    label: const Text('Save new date'),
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

// ---------------------------------------------------------------- problem page

class IncidentPage extends StatefulWidget {
  const IncidentPage({super.key, required this.api, required this.incident});
  final FleetApi api;
  final Json incident;
  @override
  State<IncidentPage> createState() => _IncidentPageState();
}

class _IncidentPageState extends State<IncidentPage> {
  late Json incident = widget.incident;
  bool busy = false;
  int version = 0;

  Future<void> reload() async {
    try {
      final fresh = await widget.api.getObject('/api/compliance/incidents/${incident['id']}');
      if (mounted) {
        setState(() {
          incident = fresh;
          version++;
        });
      }
    } catch (_) {}
  }

  Future<void> changeStatus(String next) async {
    if (incident['status'] == next) return;
    setState(() => busy = true);
    try {
      await widget.api.patch('/api/compliance/incidents/${incident['id']}', {'status': next});
      await reload();
      if (mounted) notify(context, 'Status changed to ${statusLabel('incidentStatus', next)}');
    } catch (e) {
      if (mounted) notify(context, e is FleetApiError ? e.message : 'Update failed');
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> delete() async {
    if (!await confirmAction(context, 'Delete ${text(incident['incident_number'])}?', 'This cannot be undone.')) return;
    try {
      await widget.api.delete('/api/compliance/incidents/${incident['id']}');
      if (!mounted) return;
      notify(context, 'Problem deleted');
      Navigator.of(context).pop();
    } catch (e) {
      if (mounted) notify(context, e is FleetApiError ? e.message : 'Delete failed');
    }
  }

  Future<void> edit() async {
    final saved = await pushPage<bool>(context, 'Edit problem', IncidentForm(api: widget.api, incident: incident));
    if (saved == true) reload();
  }

  @override
  Widget build(BuildContext context) {
    final i = incident;
    final ui = _type(i['incident_type']);
    final route = text(i['origin_city'], '').isNotEmpty && text(i['destination_city'], '').isNotEmpty ? '${i['origin_city']} → ${i['destination_city']}' : null;
    Widget link(String label, VoidCallback onTap, {bool mono = false}) => InkWell(onTap: onTap, child: Text(label, style: TextStyle(fontFamily: mono ? 'monospace' : null, decoration: TextDecoration.underline, decorationColor: slate200)));
    const none = TextStyle(fontWeight: FontWeight.w400, color: slate400);
    return WebPage(children: [
      Wrap(alignment: WrapAlignment.spaceBetween, spacing: 12, runSpacing: 12, children: [
        OutlinedButton.icon(style: _ghost(), onPressed: () => Navigator.of(context).maybePop(), icon: const Icon(Icons.arrow_back_rounded, size: 15), label: const Text('Back to list')),
        Wrap(spacing: 8, children: [
          OutlinedButton.icon(style: _ghost(), onPressed: delete, icon: const Icon(Icons.delete_outline_rounded, size: 14), label: const Text('Delete')),
          FilledButton.icon(style: _primary(), onPressed: edit, icon: const Icon(Icons.edit_outlined, size: 15), label: const Text('Edit')),
        ]),
      ]),
      Container(
        clipBehavior: Clip.antiAlias,
        decoration: _card(),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Padding(
            padding: const EdgeInsets.all(20),
            child: Wrap(spacing: 16, runSpacing: 12, crossAxisAlignment: WrapCrossAlignment.center, alignment: WrapAlignment.spaceBetween, children: [
              Row(mainAxisSize: MainAxisSize.min, children: [
                Container(width: 56, height: 56, decoration: BoxDecoration(color: ui.$2, borderRadius: BorderRadius.circular(16)), child: Icon(ui.$1, size: 26, color: Colors.white)),
                const SizedBox(width: 16),
                Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                  Text(text(i['incident_number']), style: const TextStyle(fontFamily: 'monospace', fontSize: 12, fontWeight: FontWeight.w600, color: slate500)),
                  Text(statusLabel('incidentType', i['incident_type']), style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700, letterSpacing: -.5, color: slate900)),
                  const SizedBox(height: 6),
                  Wrap(spacing: 6, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                    severityChip(i['severity']),
                    incidentStatusChip(i['status']),
                    Text(_dateTime(i['occurred_at']), style: const TextStyle(fontSize: 12, color: slate500)),
                  ]),
                ]),
              ]),
              Column(crossAxisAlignment: CrossAxisAlignment.end, mainAxisSize: MainAxisSize.min, children: [
                const Text('COST', style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, letterSpacing: .7, color: slate500)),
                Text(_pkr(i['cost']), style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700, color: slate900)),
              ]),
            ]),
          ),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
            decoration: const BoxDecoration(color: Color(0xB3F8FAFC), border: Border(top: BorderSide(color: slate100))),
            child: Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
              const Text('Status:', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: slate500)),
              for (final value in _statuses)
                Builder(builder: (context) {
                  final on = i['status'] == value;
                  return InkWell(
                    borderRadius: BorderRadius.circular(20),
                    onTap: busy || on ? null : () => changeStatus(value),
                    child: Opacity(
                      opacity: busy && !on ? .6 : 1,
                      child: Container(
                        height: 32,
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                        decoration: BoxDecoration(color: on ? slate900 : Colors.white, borderRadius: BorderRadius.circular(20), border: Border.all(color: on ? slate900 : slate200)),
                        child: Row(mainAxisSize: MainAxisSize.min, children: [
                          Icon(_statusUi[value]!.$3, size: 12, color: on ? Colors.white : const Color(0xFF475569)),
                          const SizedBox(width: 6),
                          Text(statusLabel('incidentStatus', value), style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: on ? Colors.white : const Color(0xFF475569))),
                        ]),
                      ),
                    ),
                  );
                }),
              if (i['resolved_at'] != null) Text('Closed on ${_dateTime(i['resolved_at'])}', style: const TextStyle(fontSize: 12, color: slate500)),
            ]),
          ),
        ]),
      ),
      SplitLayout(
        sideWidth: 360,
        breakpoint: 1024,
        main: [
          _Panel(
            title: 'What happened',
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Padding(padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16), child: Text(text(i['description'], ''), style: const TextStyle(fontSize: 14, height: 1.6, color: slate700))),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 20),
                decoration: const BoxDecoration(border: Border(top: BorderSide(color: slate100))),
                child: ResponsiveGrid(minWidth: 240, maxColumns: 2, spacing: 24, children: [
                  _Fact(Icons.event_outlined, 'When did it happen?', Text(_dateTime(i['occurred_at']))),
                  _Fact(Icons.place_outlined, 'Location', Text(text(i['location'], '—'))),
                  _Fact(Icons.monetization_on_outlined, 'Cost (repair, fine or loss)', Text(_pkr(i['cost']))),
                  _Fact(Icons.schedule_rounded, 'Reported on', Text(_dateTime(i['created_at']))),
                ]),
              ),
            ]),
          ),
          ActivityHistory(key: ValueKey('${i['id']}-${i['status']}-$version'), api: widget.api, entity: 'incident', id: text(i['id'])),
        ],
        side: [
          _Panel(
            title: 'Linked truck, driver & booking',
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20),
              child: Column(children: [
                _Fact(
                  Icons.local_shipping_outlined,
                  'Truck',
                  Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    i['vehicle_id'] != null ? link(text(i['registration_number']), () => pushPage<void>(context, 'Vehicle', VehicleView(widget.api, text(i['vehicle_id'])))) : const Text('No truck', style: none),
                    if (i['vehicle_model'] != null) Text(text(i['vehicle_model']), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w400, color: slate500)),
                  ]),
                ),
                const Divider(height: 1, color: slate100),
                _Fact(
                  Icons.person_outline_rounded,
                  'Driver',
                  Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    i['driver_id'] != null ? link(text(i['driver_name']), () => pushPage<void>(context, 'Driver', DriverView(widget.api, text(i['driver_id'])))) : const Text('No driver', style: none),
                    if (i['driver_phone'] != null)
                      Row(children: [const Icon(Icons.phone_outlined, size: 11, color: slate500), const SizedBox(width: 4), Text(text(i['driver_phone']), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w400, color: slate500))]),
                  ]),
                ),
                const Divider(height: 1, color: slate100),
                _Fact(
                  Icons.inventory_2_outlined,
                  'Booking',
                  Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    i['shipment_id'] != null ? link(text(i['shipment_number']), () => pushPage<void>(context, 'Shipment', ShipmentDetailPage(api: widget.api, id: text(i['shipment_id']))), mono: true) : const Text('No booking', style: none),
                    if (i['client_name'] != null) Text('${text(i['client_name'])}${route == null ? '' : ' · $route'}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w400, color: slate500)),
                  ]),
                ),
              ]),
            ),
          ),
        ],
      ),
    ]);
  }
}

// ---------------------------------------------------------------- report / edit form

class IncidentForm extends StatefulWidget {
  const IncidentForm({super.key, required this.api, this.incident});
  final FleetApi api;
  final Json? incident;
  @override
  State<IncidentForm> createState() => _IncidentFormState();
}

class _IncidentFormState extends State<IncidentForm> {
  Json? get incident => widget.incident;
  List<(String, String)> vehicles = [], drivers = [];
  List<(String, String, String?, String?)> shipments = [];
  bool optionsLoading = true, saving = false;
  late String incidentType = text(incident?['incident_type'], '');
  late String severity = text(incident?['severity'], 'medium');
  late String status = text(incident?['status'], 'open');
  late String vehicleId = text(incident?['vehicle_id'], '');
  late String driverId = text(incident?['driver_id'], '');
  late String shipmentId = text(incident?['shipment_id'], '');
  late final location = TextEditingController(text: text(incident?['location'], ''));
  late final description = TextEditingController(text: text(incident?['description'], ''));
  late final cost = TextEditingController(text: incident != null && amount(incident!['cost']) != 0 ? '${amount(incident!['cost']).round()}' : '');
  late DateTime occurredAt = _parse(incident?['occurred_at']) ?? DateTime.now().toUtc().add(const Duration(hours: 5));
  late final DateTime originalOccurred = occurredAt;

  @override
  void initState() {
    super.initState();
    for (final c in [location, description, cost]) {
      c.addListener(() => setState(() {}));
    }
    loadOptions();
  }

  @override
  void dispose() {
    location.dispose();
    description.dispose();
    cost.dispose();
    super.dispose();
  }

  Future<void> loadOptions() async {
    try {
      final results = await Future.wait([
        widget.api.getObject('/api/crm/vehicles', {'pageSize': '200'}),
        widget.api.getObject('/api/crm/drivers', {'pageSize': '200'}),
        widget.api.get('/api/shipments', {'pageSize': '200'}),
      ]);
      final shipmentRows = results[2] is List ? records(results[2]) : records(object(results[2])['rows']);
      final i = incident;
      setState(() {
        vehicles = [for (final v in records(object(results[0])['rows'])) (text(v['id']), '${text(v['registration_number'])} · ${text(v['make'], '')} ${text(v['model'], '')}'.trim())];
        drivers = [for (final d in records(object(results[1])['rows'])) (text(d['id']), '${text(d['name'])} · ${text(d['employee_code'], '')}')];
        shipments = [
          for (final s in shipmentRows)
            (text(s['id']), '${text(s['shipment_number'])} · ${text(s['client_name'], '')} · ${text(s['origin_city'], '')} → ${text(s['destination_city'], '')}', s['vehicle_id'] as String?, s['driver_id'] as String?),
        ];
        if (i != null) {
          if (i['vehicle_id'] != null && !vehicles.any((v) => v.$1 == i['vehicle_id'])) vehicles.insert(0, (text(i['vehicle_id']), text(i['registration_number'], '')));
          if (i['driver_id'] != null && !drivers.any((v) => v.$1 == i['driver_id'])) drivers.insert(0, (text(i['driver_id']), text(i['driver_name'], '')));
          if (i['shipment_id'] != null && !shipments.any((v) => v.$1 == i['shipment_id'])) {
            shipments.insert(0, (text(i['shipment_id']), text(i['shipment_number'], ''), i['vehicle_id'] as String?, i['driver_id'] as String?));
          }
        }
      });
    } catch (_) {
      if (mounted) notify(context, 'Could not load vehicles, drivers or shipments');
    } finally {
      if (mounted) setState(() => optionsLoading = false);
    }
  }

  void pickShipment(String id) {
    final s = shipments.where((o) => o.$1 == id).firstOrNull;
    setState(() {
      shipmentId = id;
      if (vehicleId.isEmpty) vehicleId = s?.$3 ?? '';
      if (driverId.isEmpty) driverId = s?.$4 ?? '';
    });
  }

  bool get valid => incidentType.isNotEmpty && severity.isNotEmpty && description.text.trim().length >= 5;

  Future<void> pickWhen() async {
    final maxWhen = DateTime.now().toUtc().add(const Duration(hours: 5, minutes: 5));
    final day = await showDatePicker(context: context, initialDate: occurredAt.isAfter(maxWhen) ? maxWhen : occurredAt, firstDate: DateTime(2015), lastDate: maxWhen);
    if (day == null || !mounted) return;
    final time = await showTimePicker(context: context, initialTime: TimeOfDay.fromDateTime(occurredAt));
    if (!mounted) return;
    setState(() => occurredAt = DateTime(day.year, day.month, day.day, time?.hour ?? occurredAt.hour, time?.minute ?? occurredAt.minute));
  }

  String get occurredIso {
    if (incident != null && occurredAt == originalOccurred) return text(incident!['occurred_at']);
    // The picked time is Pakistan time.
    return DateTime.utc(occurredAt.year, occurredAt.month, occurredAt.day, occurredAt.hour, occurredAt.minute).subtract(const Duration(hours: 5)).toIso8601String();
  }

  Future<void> submit() async {
    if (saving || !valid) return;
    setState(() => saving = true);
    try {
      final payload = <String, Object?>{
        'incident_type': incidentType,
        'severity': severity,
        'description': description.text.trim(),
        'cost': num.tryParse(cost.text.trim()) ?? 0,
        'location': location.text.trim().isEmpty ? null : location.text.trim(),
        'vehicle_id': vehicleId.isEmpty ? null : vehicleId,
        'driver_id': driverId.isEmpty ? null : driverId,
        'shipment_id': shipmentId.isEmpty ? null : shipmentId,
        'occurred_at': occurredIso,
      };
      if (incident != null) {
        await widget.api.patch('/api/compliance/incidents/${incident!['id']}', {...payload, 'status': status});
        if (mounted) notify(context, 'Problem updated · ${text(incident!['incident_number'])}');
      } else {
        final created = object(await widget.api.post('/api/compliance/incidents', payload));
        if (status != 'open') await widget.api.patch('/api/compliance/incidents/${created['id']}', {'status': status});
        if (mounted) notify(context, 'Problem reported · ${text(created['incident_number'])}');
      }
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      if (mounted) notify(context, e is FleetApiError ? e.message : incident != null ? 'Update failed' : 'Could not report problem');
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Widget _block(int n, IconData icon, String title, String hint, Widget child) => Container(
    decoration: _card(),
    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Container(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
        decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: slate100))),
        child: Row(children: [
          SizedBox(
            width: 40,
            height: 40,
            child: Stack(clipBehavior: Clip.none, children: [
              Positioned(left: 0, top: 4, child: Container(width: 36, height: 36, decoration: BoxDecoration(color: slate100, borderRadius: BorderRadius.circular(12)), child: Icon(icon, size: 17, color: const Color(0xFF475569)))),
              Positioned(
                right: 0,
                top: 0,
                child: Container(
                  width: 16,
                  height: 16,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(color: slate900, shape: BoxShape.circle, border: Border.all(color: Colors.white, width: 2)),
                  child: Text('$n', style: const TextStyle(fontSize: 8, fontWeight: FontWeight.w700, color: Colors.white)),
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
        ]),
      ),
      Padding(padding: const EdgeInsets.all(20), child: child),
    ]),
  );

  Widget _pick(String label, String value, List<(String, String)> options, String none, ValueChanged<String> onChanged) => DropdownButtonFormField<String>(
    initialValue: options.any((o) => o.$1 == value) ? value : '',
    isExpanded: true,
    decoration: InputDecoration(labelText: label, border: OutlineInputBorder(borderRadius: BorderRadius.circular(12))),
    items: [
      DropdownMenuItem(value: '', child: Text(none)),
      for (final o in options) DropdownMenuItem(value: o.$1, child: Text(o.$2, maxLines: 1, overflow: TextOverflow.ellipsis)),
    ],
    onChanged: optionsLoading ? null : (v) => onChanged(v ?? ''),
  );

  Widget _toggle({required bool on, required VoidCallback onTap, required Widget child, Color onColor = slate900, double height = 40}) => Material(
    color: on ? onColor : Colors.white,
    borderRadius: BorderRadius.circular(12),
    child: InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: onTap,
      child: Container(
        height: height,
        alignment: Alignment.center,
        decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: on ? onColor : slate200)),
        child: child,
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final tui = incidentType.isEmpty ? null : _type(incidentType);
    String first(List<(String, String)> list, String id) => list.where((o) => o.$1 == id).map((o) => o.$2.split(' · ').first).firstOrNull ?? '—';
    final shipmentLabel = shipments.where((o) => o.$1 == shipmentId).map((o) => o.$2.split(' · ').first).firstOrNull ?? '—';
    final descLength = description.text.trim().length;

    final blocks = [
      _block(1, Icons.gpp_maybe_outlined, 'What happened', 'Pick the type and how serious it is.', Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        LayoutBuilder(builder: (context, box) {
          final cols = box.maxWidth >= 560 ? 3 : 2;
          final w = (box.maxWidth - 8 * (cols - 1)) / cols;
          return Wrap(spacing: 8, runSpacing: 8, children: [
            for (final value in _types)
              SizedBox(
                width: w,
                child: Builder(builder: (context) {
                  final ui = _type(value);
                  final on = incidentType == value;
                  return Material(
                    color: on ? slate50 : Colors.white,
                    borderRadius: BorderRadius.circular(12),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(12),
                      onTap: () => setState(() => incidentType = value),
                      child: Container(
                        constraints: const BoxConstraints(minHeight: 72),
                        padding: const EdgeInsets.all(12),
                        decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: on ? slate900 : slate200, width: on ? 1.5 : 1)),
                        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Container(width: 32, height: 32, decoration: BoxDecoration(color: ui.$2, borderRadius: BorderRadius.circular(8)), child: Icon(ui.$1, size: 15, color: Colors.white)),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Text(statusLabel('incidentType', value), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: slate900)),
                              Text(ui.$5, style: const TextStyle(fontSize: 11, height: 1.3, color: slate500)),
                            ]),
                          ),
                        ]),
                      ),
                    ),
                  );
                }),
              ),
          ]);
        }),
        const SizedBox(height: 20),
        const Text.rich(TextSpan(text: 'How serious ', children: [TextSpan(text: '*', style: TextStyle(color: Color(0xFFF43F5E)))]), style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF475569))),
        const SizedBox(height: 8),
        ResponsiveGrid(minWidth: 110, maxColumns: 4, spacing: 8, children: [
          for (final value in _severities)
            Builder(builder: (context) {
              final ui = _severityUi[value]!;
              final on = severity == value;
              return _toggle(
                on: on,
                onColor: ui.$4,
                onTap: () => setState(() => severity = value),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  if (!on) ...[Container(width: 8, height: 8, decoration: BoxDecoration(color: ui.$3, shape: BoxShape.circle)), const SizedBox(width: 8)],
                  Text(statusLabel('severity', value), style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: on ? Colors.white : slate700)),
                ]),
              );
            }),
        ]),
      ])),
      _block(2, Icons.local_shipping_outlined, 'Truck, driver & booking', 'Optional. Picking a booking fills its truck and driver.', Column(children: [
        _pick('Booking', shipmentId, [for (final s in shipments) (s.$1, s.$2)], 'No booking', pickShipment),
        const SizedBox(height: 16),
        ResponsiveGrid(minWidth: 240, maxColumns: 2, spacing: 16, children: [
          _pick('Truck', vehicleId, vehicles, 'No truck', (v) => setState(() => vehicleId = v)),
          _pick('Driver', driverId, drivers, 'No driver', (v) => setState(() => driverId = v)),
        ]),
      ])),
      _block(3, Icons.event_outlined, 'When, where & cost', 'Cost is the repair bill, fine or value of the loss.', Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        ResponsiveGrid(minWidth: 240, maxColumns: 2, spacing: 16, children: [
          InkWell(
            borderRadius: BorderRadius.circular(12),
            onTap: pickWhen,
            child: InputDecorator(
              decoration: InputDecoration(labelText: 'When did it happen? *', suffixIcon: const Icon(Icons.calendar_today_outlined, size: 16), border: OutlineInputBorder(borderRadius: BorderRadius.circular(12))),
              child: Text(DateFormat('dd/MM/yyyy, hh:mm a').format(occurredAt)),
            ),
          ),
          TextField(
            controller: cost,
            keyboardType: TextInputType.number,
            decoration: InputDecoration(labelText: 'Cost (PKR)', hintText: 'e.g. 15000', prefixText: 'Rs ', border: OutlineInputBorder(borderRadius: BorderRadius.circular(12))),
          ),
        ]),
        const SizedBox(height: 16),
        TextField(
          controller: location,
          decoration: InputDecoration(labelText: 'Location', hintText: 'e.g. M-2 Motorway near Kallar Kahar', prefixIcon: const Icon(Icons.place_outlined, size: 16), border: OutlineInputBorder(borderRadius: BorderRadius.circular(12))),
        ),
        const SizedBox(height: 20),
        const Text('Status', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF475569))),
        const SizedBox(height: 8),
        Row(children: [
          for (final (n, value) in _statuses.indexed) ...[
            if (n > 0) const SizedBox(width: 8),
            Expanded(
              child: _toggle(
                on: status == value,
                onTap: () => setState(() => status = value),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  Icon(_statusUi[value]!.$3, size: 14, color: status == value ? Colors.white : slate700),
                  const SizedBox(width: 6),
                  Flexible(child: Text(statusLabel('incidentStatus', value), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: status == value ? Colors.white : slate700))),
                ]),
              ),
            ),
          ],
        ]),
      ])),
      _block(4, Icons.report_gmailerrorred_outlined, 'Details', 'What happened, any injuries, what was done.', Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        TextField(
          controller: description,
          minLines: 5,
          maxLines: 10,
          maxLength: 2000,
          buildCounter: (_, {required currentLength, required isFocused, maxLength}) => null,
          decoration: InputDecoration(labelText: 'What happened? *', hintText: 'e.g. Front tyre burst, truck stopped on shoulder, no injuries', alignLabelWithHint: true, border: OutlineInputBorder(borderRadius: BorderRadius.circular(12))),
        ),
        const SizedBox(height: 6),
        Text(descLength < 5 ? 'At least 5 letters' : '${description.text.length} / 2000', textAlign: TextAlign.end, style: TextStyle(fontSize: 11, color: descLength < 5 ? slate400 : slate500)),
      ])),
    ];

    Widget row(String label, Widget value) => Padding(
      padding: const EdgeInsets.only(bottom: 10),
      child: Row(children: [
        Text(label, style: const TextStyle(fontSize: 14, color: slate500)),
        const SizedBox(width: 12),
        Expanded(child: Align(alignment: Alignment.centerRight, child: value)),
      ]),
    );
    Widget strong(String v, {bool mono = false}) => Text(v, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontFamily: mono ? 'monospace' : null, fontSize: mono ? 13 : 14, fontWeight: FontWeight.w600, color: slate900));
    final summary = Container(
      clipBehavior: Clip.antiAlias,
      decoration: _card(),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
          decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: slate100))),
          child: Row(children: [
            Container(width: 44, height: 44, decoration: BoxDecoration(color: tui?.$2 ?? const Color(0xFFCBD5E1), borderRadius: BorderRadius.circular(12)), child: Icon(tui?.$1 ?? Icons.gpp_maybe_outlined, size: 20, color: Colors.white)),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text((incident == null ? 'New problem' : text(incident!['incident_number'])).toUpperCase(), style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, letterSpacing: 1, color: slate500)),
                Text(incidentType.isEmpty ? 'Pick a type' : statusLabel('incidentType', incidentType), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: slate900)),
              ]),
            ),
          ]),
        ),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 6),
          child: Column(children: [
            row('How serious', severityChip(severity)),
            row('Status', incidentStatusChip(status)),
            row('When', strong(DateFormat('dd MMM yyyy, hh:mm a').format(occurredAt))),
            row('Truck', strong(first(vehicles, vehicleId))),
            row('Driver', strong(first(drivers, driverId))),
            row('Booking', strong(shipmentLabel, mono: true)),
            const Divider(color: slate100),
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Row(children: [
                const Text('Cost', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: slate700)),
                const Spacer(),
                Text(_pkr(num.tryParse(cost.text.trim()) ?? 0), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: slate900)),
              ]),
            ),
          ]),
        ),
        Container(
          padding: const EdgeInsets.all(20),
          decoration: const BoxDecoration(color: Color(0x99F8FAFC), border: Border(top: BorderSide(color: slate100))),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            FilledButton.icon(
              style: _primary(height: 44),
              onPressed: saving || !valid ? null : submit,
              icon: saving ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Icon(Icons.check_rounded, size: 16),
              label: Text(incident == null ? 'Report problem' : 'Save changes'),
            ),
            const SizedBox(height: 8),
            OutlinedButton(style: _ghost().copyWith(minimumSize: const WidgetStatePropertyAll(Size(0, 44))), onPressed: saving ? null : () => Navigator.of(context).maybePop(), child: const Text('Cancel')),
            if (!valid) ...[
              const SizedBox(height: 8),
              Text(incidentType.isEmpty ? 'Pick what happened to continue.' : 'Write at least 5 letters about what happened.', textAlign: TextAlign.center, style: const TextStyle(fontSize: 11, color: slate400)),
            ],
          ]),
        ),
      ]),
    );

    return WebPage(children: [
      Row(children: [
        SizedBox(
          width: 40,
          height: 40,
          child: OutlinedButton(
            style: _ghost().copyWith(padding: const WidgetStatePropertyAll(EdgeInsets.zero), shape: WidgetStatePropertyAll(RoundedRectangleBorder(borderRadius: BorderRadius.circular(12)))),
            onPressed: saving ? null : () => Navigator.of(context).maybePop(),
            child: const Tooltip(message: 'Back', child: Icon(Icons.arrow_back_rounded, size: 17)),
          ),
        ),
        const SizedBox(width: 12),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(incident == null ? 'Report a problem' : 'Edit problem', style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w700, letterSpacing: -.4, color: slate900)),
            Text(incident == null ? 'Enter an accident, breakdown, challan or goods damage.' : text(incident!['incident_number']), style: TextStyle(fontFamily: incident == null ? null : 'monospace', fontSize: 14, color: slate500)),
          ]),
        ),
      ]),
      SplitLayout(main: blocks, side: [summary], sideWidth: 380, breakpoint: 1024),
    ]);
  }
}
