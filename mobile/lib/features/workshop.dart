import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../core/api.dart';
import '../ui/design.dart';
import '../ui/web_kit.dart';
import 'overview.dart';

// ---------- shared vocabulary (same keys as the web TMS: lib/workshop.ts) ----------

/// What a line on an MRER bill is.
const lineTypes = <String, String>{
  'part': 'Parts',
  'labour': 'Labour',
  'outside': 'Outside work',
  'consumable': 'Oil & consumables',
  'tyre': 'Tyres',
  'other': 'Other',
};
const lineColors = <String, Color>{
  'part': Color(0xFF4F46E5),
  'labour': Color(0xFF0F766E),
  'outside': Color(0xFFEA580C),
  'consumable': Color(0xFFCA8A04),
  'tyre': Color(0xFF0284C7),
  'other': Color(0xFF64748B),
};
const lineUnits = <String, String>{
  'part': 'pcs',
  'labour': 'hrs',
  'outside': 'job',
  'consumable': 'ltr',
  'tyre': 'pcs',
  'other': '',
};

/// Parts of the truck a job card or bill line belongs to.
const vehicleSystems = <String, String>{
  'engine': 'Engine',
  'transmission': 'Gearbox',
  'clutch': 'Clutch',
  'brakes': 'Brakes',
  'suspension': 'Suspension',
  'steering': 'Steering',
  'tyres': 'Tyres',
  'electrical': 'Electrical / battery',
  'cooling': 'Cooling / radiator',
  'fuel_system': 'Fuel system',
  'exhaust': 'Exhaust',
  'ac': 'AC',
  'body': 'Body & paint',
  'cabin': 'Cabin & seats',
  'service': 'Oil & filter service',
  'other': 'Other',
};

/// Old single-amount MRERs stored a category instead of lines.
const legacyCategory = <String, String>{
  'parts': 'part',
  'labor': 'labour',
  'external_service': 'outside',
  'other': 'other',
};
const pmScope =
    'Periodic service: change engine oil and oil / fuel / air filters, grease all points, '
    'check brakes, tyres, lights, belts, coolant and leaks.';

String reference(String prefix, Object? value) =>
    '$prefix-${text(value, '0').padLeft(5, '0')}';
String km(Object? value) => value == null ? '—' : '${count(value)} km';
String rupees(Object? value) =>
    'Rs ${NumberFormat.decimalPattern('en_PK').format(amount(value).round())}';
String rupees2(num value) =>
    'Rs ${NumberFormat('#,##0.##', 'en_PK').format(value)}';
String systemLabel(Object? key) => vehicleSystems[key] ?? readable(key);
String typeLabel(Object? key) => lineTypes[key] ?? readable(key);
num round2(num value) => (value * 100).round() / 100;

/// Text the server reads as "not given": empty strings are left out (the API rejects null text).
void putText(Json payload, String key, TextEditingController field) {
  final value = field.text.trim();
  if (value.isNotEmpty) payload[key] = value;
}

Future<T?> pushForm<T>(BuildContext context, String title, Widget body) =>
    Navigator.of(context).push<T>(
      MaterialPageRoute(
        builder: (_) => Scaffold(
          appBar: AppBar(
            title: Text(
              title,
              style: const TextStyle(fontWeight: FontWeight.w800),
            ),
          ),
          body: SafeArea(top: false, child: body),
        ),
      ),
    );

Future<String?> pickDate(
  BuildContext context,
  String current, {
  DateTime? first,
  DateTime? last,
}) async {
  final now = DateTime.now();
  final picked = await showDatePicker(
    context: context,
    initialDate: DateTime.tryParse(current) ?? now,
    firstDate: first ?? DateTime(now.year - 3),
    lastDate: last ?? DateTime(now.year + 3),
  );
  return picked == null ? null : isoDate(picked);
}

class Dot extends StatelessWidget {
  const Dot(this.color, {super.key, this.size = 9});
  final Color color;
  final double size;
  @override
  Widget build(BuildContext context) => Container(
    width: size,
    height: size,
    decoration: BoxDecoration(
      color: color,
      borderRadius: BorderRadius.circular(3),
    ),
  );
}

class Pill extends StatelessWidget {
  const Pill(this.label, {super.key, this.color = muted, this.icon});
  final String label;
  final Color color;
  final IconData? icon;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
    decoration: BoxDecoration(
      color: color.withValues(alpha: .1),
      borderRadius: BorderRadius.circular(20),
    ),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (icon != null) ...[
          Icon(icon, size: 13, color: color),
          const SizedBox(width: 4),
        ],
        Text(
          label,
          style: TextStyle(
            color: color,
            fontSize: 12,
            fontWeight: FontWeight.w700,
          ),
        ),
      ],
    ),
  );
}

// ======================================================================
// Job card list
// ======================================================================

const _jobStatus = <String, (String, Color, Color, Color)>{
  'planned': ('Planned', Color(0xFFEEF2FF), Color(0xFF4338CA), Color(0xFF6366F1)),
  'in_progress': ('In progress', Color(0xFFF0F9FF), Color(0xFF0369A1), Color(0xFF0EA5E9)),
  'completed': ('Completed', Color(0xFFECFDF5), Color(0xFF047857), Color(0xFF10B981)),
  'cancelled': ('Cancelled', Color(0xFFF1F5F9), Color(0xFF475569), Color(0xFF94A3B8)),
};

/// Rounded status chip with a dot (web StatusChip).
class JobStatusChip extends StatelessWidget {
  const JobStatusChip(this.status, {super.key});
  final String status;
  @override
  Widget build(BuildContext context) {
    final (label, bg, fg, dot) = _jobStatus[status] ?? _jobStatus['planned']!;
    return _WsChip(bg: bg, fg: fg, dot: dot, label: label);
  }
}

class _WsChip extends StatelessWidget {
  const _WsChip({required this.bg, required this.fg, required this.label, this.dot});
  final Color bg;
  final Color fg;
  final Color? dot;
  final String label;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
    decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(20), border: Border.all(color: fg.withValues(alpha: .25))),
    child: Row(mainAxisSize: MainAxisSize.min, children: [
      if (dot != null) ...[Container(width: 6, height: 6, decoration: BoxDecoration(color: dot, shape: BoxShape.circle)), const SizedBox(width: 6)],
      Flexible(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, softWrap: false, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: fg))),
    ]),
  );
}

String _wsDate(Object? value) {
  final raw = text(value, '');
  if (raw.isEmpty) return '—';
  final d = DateTime.tryParse(raw.length == 10 ? '${raw}T12:00:00+05:00' : raw);
  return d == null ? '—' : DateFormat('dd MMM yyyy').format(d.toLocal());
}

const _panelBorder = Color(0xFFE2E8F0);

BoxDecoration _panel({Color border = _panelBorder, double width = 1}) => BoxDecoration(
  color: Colors.white,
  borderRadius: BorderRadius.circular(16),
  border: Border.all(color: border, width: width),
  boxShadow: const [BoxShadow(color: Color(0x0A0F172A), blurRadius: 2, offset: Offset(0, 1))],
);

ButtonStyle _ghost() => OutlinedButton.styleFrom(
  foregroundColor: const Color(0xFF334155),
  backgroundColor: Colors.white,
  minimumSize: const Size(0, 36),
  padding: const EdgeInsets.symmetric(horizontal: 12),
  side: const BorderSide(color: _panelBorder),
  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
  textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 13, fontWeight: FontWeight.w600),
);
ButtonStyle _primary() => FilledButton.styleFrom(
  backgroundColor: forest,
  minimumSize: const Size(0, 36),
  padding: const EdgeInsets.symmetric(horizontal: 14),
  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
  textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 13, fontWeight: FontWeight.w600),
);

class WorkshopScreen extends StatefulWidget {
  const WorkshopScreen(this.api, this.account, {super.key});
  final FleetApi api;
  final FleetAccount account;
  @override
  State<WorkshopScreen> createState() => _WorkshopScreenState();
}

class _WorkshopScreenState extends State<WorkshopScreen> {
  String tab = 'jobs';
  String filter = 'all';
  final search = TextEditingController();
  Timer? debounce;
  Json? index;
  String? indexError;
  List<Json> extra = [];
  Object? next;
  bool paging = false;
  bool pageFailed = false;
  List<Json>? service;
  String? serviceError;
  int generation = 0;

  FleetApi get api => widget.api;

  @override
  void initState() {
    super.initState();
    loadAll();
  }

  @override
  void dispose() {
    debounce?.cancel();
    search.dispose();
    super.dispose();
  }

  Map<String, String> get params => {'q': search.text.trim().length > 120 ? search.text.trim().substring(0, 120) : search.text.trim(), 'filter': filter};

  Future<void> loadAll() => Future.wait([loadIndex(), loadService()]);

  Future<void> loadIndex() async {
    final version = ++generation;
    try {
      final data = await api.getObject('/api/workshop', params);
      if (!mounted || version != generation) return;
      setState(() {
        index = data;
        indexError = null;
        extra = [];
        next = data['next'];
        pageFailed = false;
      });
    } catch (e) {
      if (mounted && version == generation) setState(() => indexError = e is FleetApiError ? e.message : 'Could not load workshop data');
    }
  }

  Future<void> loadService() async {
    try {
      final rows = records(await api.get('/api/workshop', {'view': 'service'}));
      if (mounted) {
        setState(() {
          service = rows;
          serviceError = null;
        });
      }
    } catch (e) {
      if (mounted) setState(() => serviceError = e is FleetApiError ? e.message : 'Could not load workshop data');
    }
  }

  Future<void> showMore() async {
    if (next == null || paging || index == null) return;
    final version = generation;
    setState(() {
      paging = true;
      pageFailed = false;
    });
    try {
      final page = await api.getObject('/api/workshop', {...params, 'before': '$next'});
      if (!mounted || version != generation) return;
      setState(() {
        extra = [...extra, ...records(page['jobs'])];
        next = page['next'];
      });
    } catch (e) {
      if (mounted) {
        setState(() => pageFailed = true);
        notify(context, e is FleetApiError ? e.message : 'Could not load workshop data');
      }
    } finally {
      if (mounted) setState(() => paging = false);
    }
  }

  void setFilter(String value) {
    setState(() => filter = value);
    loadIndex();
  }

  Future<void> create({Json? vehicle}) async {
    final id = await pushForm<String>(context, vehicle == null ? 'New job card' : 'Plan service', JobEditor(api: api, vehicle: vehicle));
    if (id == null || !mounted) return;
    notify(context, vehicle == null ? 'Job card opened.' : 'Preventive job card opened.');
    loadAll();
    openJob(id);
  }

  Future<void> openJob(String id) async {
    await pushPage<void>(context, 'Job card', WorkshopDetail(api, widget.account, id));
    if (mounted) loadAll();
  }

  @override
  Widget build(BuildContext context) {
    final due = (service ?? []).where((v) => v['due_in'] != null && amount(v['due_in']) <= 30 && v['open_preventive'] != true).length;
    return WebPage(
      onRefresh: loadAll,
      children: [
        Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, spacing: 8, runSpacing: 8, children: [
          Container(
            padding: const EdgeInsets.all(4),
            decoration: BoxDecoration(color: slate100, borderRadius: BorderRadius.circular(12)),
            child: Row(mainAxisSize: MainAxisSize.min, children: [
              for (final (value, label, icon) in const [('jobs', 'Job cards', Icons.assignment_outlined), ('service', 'Preventive service', Icons.event_note_outlined)])
                Material(
                  color: tab == value ? Colors.white : Colors.transparent,
                  borderRadius: BorderRadius.circular(8),
                  elevation: tab == value ? 1 : 0,
                  shadowColor: const Color(0x220F172A),
                  child: InkWell(
                    borderRadius: BorderRadius.circular(8),
                    onTap: () => setState(() => tab = value),
                    child: Container(
                      height: 36,
                      padding: const EdgeInsets.symmetric(horizontal: 12),
                      child: Row(mainAxisSize: MainAxisSize.min, children: [
                        Icon(icon, size: 15, color: tab == value ? slate900 : slate500),
                        const SizedBox(width: 8),
                        Text(label, style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: tab == value ? slate900 : slate500)),
                        if (value == 'service' && due > 0) ...[
                          const SizedBox(width: 8),
                          Container(
                            constraints: const BoxConstraints(minWidth: 20),
                            height: 20,
                            padding: const EdgeInsets.symmetric(horizontal: 6),
                            alignment: Alignment.center,
                            decoration: BoxDecoration(color: const Color(0xFFFEF3C7), borderRadius: BorderRadius.circular(20)),
                            child: Text('$due', style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: Color(0xFF92400E))),
                          ),
                        ],
                      ]),
                    ),
                  ),
                ),
            ]),
          ),
          Row(mainAxisSize: MainAxisSize.min, children: [
            SizedBox(
              width: 36,
              height: 36,
              child: OutlinedButton(style: _ghost().copyWith(padding: const WidgetStatePropertyAll(EdgeInsets.zero)), onPressed: loadAll, child: const Tooltip(message: 'Refresh', child: Icon(Icons.refresh_rounded, size: 15))),
            ),
            const SizedBox(width: 8),
            FilledButton.icon(style: _primary(), onPressed: () => create(), icon: const Icon(Icons.add_rounded, size: 15), label: const Text('New job card')),
          ]),
        ]),
        if (tab == 'service')
          _ServiceQueue(vehicles: service, error: serviceError, onPlan: (v) => create(vehicle: v), onOpenJob: openJob)
        else ...[
          _tiles(),
          _jobsTable(),
        ],
      ],
    );
  }

  Widget _tiles() {
    final counts = object(index?['counts']);
    final tiles = [
      ('Planned', counts['planned'], 'planned', Icons.event_note_outlined, const Color(0xFFEEF2FF), const Color(0xFF4F46E5)),
      ('In progress', counts['in_progress'], 'in_progress', Icons.build_outlined, const Color(0xFFF0F9FF), const Color(0xFF0284C7)),
      ('MRERs to approve', counts['review'], 'review', Icons.receipt_long_outlined, const Color(0xFFFFFBEB), const Color(0xFFB45309)),
      ('Completed', counts['completed'], 'completed', Icons.check_circle_outline_rounded, const Color(0xFFECFDF5), const Color(0xFF059669)),
    ];
    Widget tile(String label, String value, Widget icon, {VoidCallback? onTap, bool selected = false, double size = 24}) => Material(
      color: Colors.white,
      borderRadius: BorderRadius.circular(16),
      child: InkWell(
        borderRadius: BorderRadius.circular(16),
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.all(16),
          decoration: _panel(border: selected ? slate900 : _panelBorder, width: selected ? 1.5 : 1),
          child: Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(label.toUpperCase(), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, letterSpacing: .7, color: slate500)),
                const SizedBox(height: 4),
                Text(value, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: size, fontWeight: FontWeight.w700, color: slate900, fontFeatures: const [FontFeature.tabularFigures()])),
              ]),
            ),
            const SizedBox(width: 12),
            icon,
          ]),
        ),
      ),
    );
    Widget badge(IconData i, Color bg, Color fg) => Container(width: 36, height: 36, decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(8)), child: Icon(i, size: 17, color: fg));
    return LayoutBuilder(builder: (context, box) {
      final wide = box.maxWidth >= 1024;
      final cols = wide ? 5 : 2;
      final w = (box.maxWidth - (cols - 1) * 12) / cols;
      return Wrap(spacing: 12, runSpacing: 12, children: [
        for (final (label, value, key, icon, bg, fg) in tiles)
          SizedBox(width: w, child: tile(label, value == null ? '—' : count(value), badge(icon, bg, fg), selected: filter == key, onTap: () => setFilter(filter == key ? 'all' : key))),
        SizedBox(
          width: wide ? w : box.maxWidth,
          child: tile('Workshop cost this month', index == null ? '—' : rupees(counts['month_cost']), badge(Icons.monetization_on_outlined, slate100, const Color(0xFF475569)), size: 20),
        ),
      ]);
    });
  }

  Widget _message(String? error, [String? message]) => Padding(
    padding: const EdgeInsets.all(32),
    child: Center(
      child: error != null
          ? Text(error, textAlign: TextAlign.center, style: const TextStyle(fontSize: 14, color: Color(0xFFBE123C)))
          : message != null
              ? Text(message, textAlign: TextAlign.center, style: const TextStyle(fontSize: 14, color: slate500))
              : const CircularProgressIndicator(),
    ),
  );

  Widget _jobsTable() {
    final jobs = [...records(index?['jobs']), ...extra];
    const filters = {'all': 'All statuses', 'review': 'MRERs to approve', 'planned': 'Planned', 'in_progress': 'In progress', 'completed': 'Completed', 'cancelled': 'Cancelled'};
    const head = TextStyle(fontSize: 11, fontWeight: FontWeight.w600, letterSpacing: .9, color: slate500);
    const cols = [('JOB CARD', 25, false), ('TRUCK', 13, false), ('WORKSHOP / MECHANIC', 16, false), ('SCHEDULED', 11, false), ('STATUS', 11, false), ('APPROVED MRER', 12, true), ('FINAL COST', 12, true)];
    Widget cell(int i, Widget child) => Expanded(
      flex: cols[i].$2,
      child: Padding(padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12), child: Align(alignment: cols[i].$3 ? Alignment.centerRight : Alignment.centerLeft, child: child)),
    );
    Widget row(Json job) {
      final priority = text(job['priority'], 'normal');
      final pending = amount(job['pending']);
      return InkWell(
        onTap: () => openJob(text(job['id'], '')),
        hoverColor: slate50,
        child: Container(
          decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: slate100))),
          child: Row(children: [
            cell(0, Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(text(job['title']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: slate900)),
              const SizedBox(height: 2),
              Wrap(spacing: 6, runSpacing: 2, crossAxisAlignment: WrapCrossAlignment.center, children: [
                Text(reference('JC', job['number']), style: const TextStyle(fontSize: 12, color: slate500, fontFeatures: [FontFeature.tabularFigures()])),
                const Text('·', style: TextStyle(fontSize: 12, color: slate500)),
                Text(job['kind'] == 'preventive' ? 'Preventive' : 'Repair', style: const TextStyle(fontSize: 12, color: slate500)),
                if (priority != 'normal')
                  _WsChip(
                    label: priority == 'critical' ? 'Critical' : 'High',
                    bg: priority == 'critical' ? const Color(0xFFFFF1F2) : const Color(0xFFFFF7ED),
                    fg: priority == 'critical' ? const Color(0xFFBE123C) : const Color(0xFFC2410C),
                  ),
              ]),
            ])),
            cell(1, Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(text(job['registration_number']), style: const TextStyle(fontWeight: FontWeight.w600, color: Color(0xFF1E293B))),
              if (job['odometer_in'] != null) Text(km(job['odometer_in']), style: const TextStyle(fontSize: 12, color: slate500)),
            ])),
            cell(2, Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(text(job['workshop_name']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: slate700)),
              if (text(job['mechanic'], '').isNotEmpty) Text(text(job['mechanic']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: slate500)),
            ])),
            cell(3, Text(_wsDate(job['scheduled_on']), style: const TextStyle(color: slate700, fontFeatures: [FontFeature.tabularFigures()]))),
            cell(4, Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              JobStatusChip(text(job['status'], 'planned')),
              if (pending > 0) Padding(padding: const EdgeInsets.only(top: 4), child: Text('${count(pending)} MRER waiting', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFFB45309)))),
            ])),
            cell(5, amount(job['approved']) > 0 ? Text(rupees(job['approved']), style: const TextStyle(fontWeight: FontWeight.w600, color: slate900)) : const Text('—', style: TextStyle(color: slate400))),
            cell(6, job['actual_cost'] != null ? Text(rupees(job['actual_cost']), style: const TextStyle(fontWeight: FontWeight.w600, color: slate900)) : const Text('—', style: TextStyle(color: slate400))),
          ]),
        ),
      );
    }

    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: _panel(),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: slate100))),
          child: Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
            const Padding(padding: EdgeInsets.only(right: 8), child: Text('Job cards', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: slate900))),
            SizedBox(
              width: 320,
              height: 36,
              child: TextField(
                controller: search,
                maxLength: 120,
                onChanged: (_) {
                  debounce?.cancel();
                  debounce = Timer(const Duration(milliseconds: 250), loadIndex);
                },
                style: const TextStyle(fontSize: 14),
                decoration: InputDecoration(
                  counterText: '',
                  hintText: 'Search job no, truck, workshop, mechanic',
                  hintStyle: const TextStyle(fontSize: 14, color: slate400),
                  prefixIcon: const Icon(Icons.search_rounded, size: 15, color: slate400),
                  contentPadding: EdgeInsets.zero,
                  enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: const BorderSide(color: _panelBorder)),
                  focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: const BorderSide(color: slate400)),
                ),
              ),
            ),
            Container(
              height: 36,
              constraints: const BoxConstraints(minWidth: 150),
              padding: const EdgeInsets.symmetric(horizontal: 12),
              decoration: BoxDecoration(borderRadius: BorderRadius.circular(8), border: Border.all(color: _panelBorder)),
              child: DropdownButtonHideUnderline(
                child: DropdownButton<String>(
                  value: filter,
                  isDense: true,
                  style: Theme.of(context).textTheme.bodyMedium!.copyWith(fontSize: 14, color: slate900),
                  items: [for (final e in filters.entries) DropdownMenuItem(value: e.key, child: Text(e.value))],
                  onChanged: (v) => setFilter(v ?? 'all'),
                ),
              ),
            ),
          ]),
        ),
        if (index == null)
          _message(indexError)
        else if (jobs.isEmpty)
          _message(null, 'No job cards match these filters.')
        else
          LayoutBuilder(builder: (context, box) {
            final width = math.max(1120.0, box.maxWidth);
            return SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: SizedBox(
                width: width,
                child: Column(children: [
                  Container(
                    color: slate50,
                    child: Row(children: [for (final (i, c) in cols.indexed) cell(i, Text(c.$1, style: head))]),
                  ),
                  const Divider(height: 1, color: _panelBorder),
                  ConstrainedBox(
                    constraints: const BoxConstraints(maxHeight: 576),
                    child: NotificationListener<ScrollNotification>(
                      onNotification: (n) {
                        if (!pageFailed && n.metrics.axis == Axis.vertical && n.metrics.extentAfter < 80) showMore();
                        return false;
                      },
                      child: ListView(shrinkWrap: true, children: [for (final j in jobs) row(j)]),
                    ),
                  ),
                ]),
              ),
            );
          }),
        if (next != null)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            alignment: Alignment.centerLeft,
            decoration: const BoxDecoration(border: Border(top: BorderSide(color: slate100))),
            child: OutlinedButton(style: _ghost(), onPressed: paging ? null : showMore, child: Text(paging ? 'Loading…' : pageFailed ? 'Retry' : 'Load more')),
          ),
      ]),
    );
  }
}

// ======================================================================
// Preventive service queue
// ======================================================================

class _ServiceQueue extends StatefulWidget {
  const _ServiceQueue({required this.vehicles, required this.error, required this.onPlan, required this.onOpenJob});
  final List<Json>? vehicles;
  final String? error;
  final ValueChanged<Json> onPlan;
  final ValueChanged<String> onOpenJob;
  @override
  State<_ServiceQueue> createState() => _ServiceQueueState();
}

class _ServiceQueueState extends State<_ServiceQueue> {
  String view = 'action';

  @override
  Widget build(BuildContext context) {
    final data = widget.vehicles;
    if (data == null) {
      return Container(
        padding: const EdgeInsets.all(32),
        decoration: _panel(),
        child: Center(child: widget.error != null ? Text(widget.error!, style: const TextStyle(color: Color(0xFFBE123C))) : const CircularProgressIndicator()),
      );
    }
    num due(Json r) => amount(r['due_in']);
    bool dated(Json r) => r['due_in'] != null;
    bool open(Json r) => r['open_preventive'] == true;
    final overdue = data.where((r) => dated(r) && due(r) < 0 && !open(r)).toList();
    final week = data.where((r) => dated(r) && due(r) >= 0 && due(r) <= 7 && !open(r)).toList();
    final month = data.where((r) => dated(r) && due(r) > 7 && due(r) <= 30 && !open(r)).toList();
    final planned = data.where(open).toList();
    final noDate = data.where((r) => !dated(r)).toList();
    final rows = switch (view) {
      'planned' => planned,
      'all' => data,
      'nodate' => noDate,
      _ => [...overdue, ...week, ...month],
    };
    final tiles = [
      ('Overdue', 'Service date passed', overdue.length, const Color(0xFFE11D48), const Color(0xFFF43F5E), Icons.warning_amber_rounded, const Color(0xFFFFF1F2)),
      ('Due this week', 'Next 7 days', week.length, const Color(0xFFB45309), const Color(0xFFF59E0B), Icons.schedule_rounded, const Color(0xFFFFFBEB)),
      ('Due this month', '8 to 30 days', month.length, const Color(0xFF0369A1), const Color(0xFF0EA5E9), Icons.event_note_outlined, const Color(0xFFF0F9FF)),
      ('Job card open', 'Planned or in workshop', planned.length, const Color(0xFF047857), const Color(0xFF10B981), Icons.check_circle_outline_rounded, const Color(0xFFECFDF5)),
    ];
    final views = [
      ('action', 'Needs a job card', overdue.length + week.length + month.length),
      ('planned', 'Job card open', planned.length),
      ('all', 'All trucks', data.length),
      ('nodate', 'No service date', noDate.length),
    ];
    const head = TextStyle(fontSize: 11, fontWeight: FontWeight.w600, letterSpacing: .9, color: slate500);

    Widget row(Json v) {
      final d = v['due_in'] == null ? null : amount(v['due_in']).toInt();
      final (bg, fg) = d == null
          ? (slate100, const Color(0xFF475569))
          : d < 0
              ? (const Color(0xFFFFF1F2), const Color(0xFFBE123C))
              : d <= 7
                  ? (const Color(0xFFFFFBEB), const Color(0xFF92400E))
                  : d <= 30
                      ? (const Color(0xFFF0F9FF), const Color(0xFF0369A1))
                      : (const Color(0xFFECFDF5), const Color(0xFF047857));
      final last = [if (v['last_service_km'] != null) km(v['last_service_km']), if (v['last_service_cost'] != null) rupees(v['last_service_cost'])].join(' · ');
      return Container(
        decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: slate100))),
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        child: Row(children: [
          Expanded(
            flex: 3,
            child: Row(children: [
              Container(width: 36, height: 36, decoration: BoxDecoration(color: slate100, borderRadius: BorderRadius.circular(8)), child: const Icon(Icons.local_shipping_outlined, size: 16, color: slate500)),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(text(v['registration_number']), style: const TextStyle(fontWeight: FontWeight.w600, color: slate900)),
                  Text('${text(v['make'], '')} ${text(v['model'], '')}'.trim(), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: slate500)),
                ]),
              ),
            ]),
          ),
          Expanded(
            flex: 2,
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(_wsDate(v['next_service_on']), style: const TextStyle(fontWeight: FontWeight.w500, color: Color(0xFF1E293B))),
              const SizedBox(height: 4),
              _WsChip(bg: bg, fg: fg, label: d == null ? 'No date set' : d < 0 ? '${-d} days overdue' : d == 0 ? 'Due today' : 'In $d days'),
            ]),
          ),
          Expanded(
            flex: 2,
            child: v['last_service_at'] == null
                ? const Text('No PM job yet', style: TextStyle(fontSize: 12, color: slate400))
                : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(_wsDate(v['last_service_at']), style: const TextStyle(color: slate700)),
                    if (last.isNotEmpty) Text(last, style: const TextStyle(fontSize: 12, color: slate500)),
                  ]),
          ),
          Expanded(flex: 2, child: Text(km(v['odometer_km']), textAlign: TextAlign.end, style: const TextStyle(color: slate700))),
          Expanded(
            flex: 3,
            child: Align(
              alignment: Alignment.centerRight,
              child: v['open_job_id'] != null
                  ? OutlinedButton(
                      style: _ghost(),
                      onPressed: () => widget.onOpenJob(text(v['open_job_id'])),
                      child: Row(mainAxisSize: MainAxisSize.min, children: [
                        Text(reference('JC', v['open_job_number'])),
                        const SizedBox(width: 6),
                        JobStatusChip(text(v['open_job_status'], 'planned')),
                      ]),
                    )
                  : d != null && d <= 7
                      ? FilledButton.icon(style: _primary(), onPressed: () => widget.onPlan(v), icon: const Icon(Icons.add_rounded, size: 14), label: const Text('Plan service'))
                      : OutlinedButton.icon(style: _ghost(), onPressed: () => widget.onPlan(v), icon: const Icon(Icons.add_rounded, size: 14), label: const Text('Plan service')),
            ),
          ),
        ]),
      );
    }

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Container(
        padding: const EdgeInsets.all(20),
        decoration: _panel(),
        child: Wrap(spacing: 16, runSpacing: 12, crossAxisAlignment: WrapCrossAlignment.start, children: [
          Container(width: 44, height: 44, decoration: BoxDecoration(color: const Color(0xFF0F766E), borderRadius: BorderRadius.circular(12)), child: const Icon(Icons.event_note_outlined, size: 20, color: Colors.white)),
          ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 760),
            child: const Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Preventive service (PM)', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: slate900)),
              SizedBox(height: 2),
              Text(
                'Regular service by date (oil, filters, grease, brake and tyre check) before a truck breaks down on the road. Open a job card before the due date. When you close it, set the next service date so the cycle continues.',
                style: TextStyle(fontSize: 14, height: 1.5, color: Color(0xFF475569)),
              ),
            ]),
          ),
          Wrap(spacing: 6, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
            for (final (i, step) in const ['Due date', 'Plan job card', 'Service + MRER bill', 'Close & set next date'].indexed) ...[
              if (i > 0) const Text('→', style: TextStyle(color: Color(0xFFCBD5E1))),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(color: slate100, borderRadius: BorderRadius.circular(20)),
                child: Text('${i + 1}. $step', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFF475569))),
              ),
            ],
          ]),
        ]),
      ),
      const SizedBox(height: 20),
      ResponsiveGrid(minWidth: 170, maxColumns: 4, spacing: 12, children: [
        for (final (label, hint, n, tone, bar, icon, bg) in tiles)
          Container(
            clipBehavior: Clip.antiAlias,
            decoration: _panel(),
            child: Stack(children: [
              Positioned(left: 0, right: 0, top: 0, child: Container(height: 4, color: bar)),
              Padding(
                padding: const EdgeInsets.all(16),
                child: Row(children: [
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(label.toUpperCase(), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, letterSpacing: .7, color: slate500)),
                      const SizedBox(height: 4),
                      Text('$n', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w700, color: n > 0 ? tone : slate900)),
                      Text(hint, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, color: slate400)),
                    ]),
                  ),
                  Container(width: 36, height: 36, decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(8)), child: Icon(icon, size: 17, color: tone)),
                ]),
              ),
            ]),
          ),
      ]),
      const SizedBox(height: 20),
      Container(
        clipBehavior: Clip.antiAlias,
        decoration: _panel(),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
            alignment: Alignment.centerLeft,
            decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: slate100))),
            child: Container(
              padding: const EdgeInsets.all(4),
              decoration: BoxDecoration(color: slate100, borderRadius: BorderRadius.circular(12)),
              child: Wrap(spacing: 4, runSpacing: 4, children: [
                for (final (value, label, n) in views)
                  Material(
                    color: view == value ? Colors.white : Colors.transparent,
                    borderRadius: BorderRadius.circular(8),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(8),
                      onTap: () => setState(() => view = value),
                      child: Container(
                        height: 32,
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                        child: Row(mainAxisSize: MainAxisSize.min, children: [
                          Text(label, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: view == value ? slate900 : slate500)),
                          const SizedBox(width: 6),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 6),
                            decoration: BoxDecoration(color: view == value ? slate900 : Colors.white, borderRadius: BorderRadius.circular(20)),
                            child: Text('$n', style: TextStyle(fontSize: 10, color: view == value ? Colors.white : slate500)),
                          ),
                        ]),
                      ),
                    ),
                  ),
              ]),
            ),
          ),
          if (rows.isEmpty)
            Padding(
              padding: const EdgeInsets.all(32),
              child: Text(
                view == 'action' ? 'All trucks are covered. No service is due in the next 30 days without a job card.' : 'No trucks here.',
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 14, color: slate500),
              ),
            )
          else
            LayoutBuilder(builder: (context, box) {
              final width = math.max(920.0, box.maxWidth);
              return SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: SizedBox(
                  width: width,
                  child: Column(children: [
                    Container(
                      color: slate50,
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                      child: const Row(children: [
                        Expanded(flex: 3, child: Text('TRUCK', style: head)),
                        Expanded(flex: 2, child: Text('NEXT SERVICE', style: head)),
                        Expanded(flex: 2, child: Text('LAST SERVICE', style: head)),
                        Expanded(flex: 2, child: Text('ODOMETER NOW', textAlign: TextAlign.end, style: head)),
                        Expanded(flex: 3, child: Text('ACTION', textAlign: TextAlign.end, style: head)),
                      ]),
                    ),
                    const Divider(height: 1, color: _panelBorder),
                    ConstrainedBox(constraints: const BoxConstraints(maxHeight: 576), child: ListView(shrinkWrap: true, children: [for (final v in rows) row(v)])),
                  ]),
                ),
              );
            }),
        ]),
      ),
    ]);
  }
}

// ======================================================================
// Job card detail
// ======================================================================

class WorkshopDetail extends StatefulWidget {
  const WorkshopDetail(this.api, this.account, this.id, {super.key});
  final FleetApi api;
  final FleetAccount account;
  final String id;
  @override
  State<WorkshopDetail> createState() => _WorkshopDetailState();
}

class _WorkshopDetailState extends State<WorkshopDetail> {
  int reload = 0;
  FleetApi get api => widget.api;

  Future<void> afterSave(Future<Object?> action, String message) async {
    final saved = await action;
    if (saved == null || saved == false || !mounted) return;
    notify(context, message);
    setState(() => reload++);
  }

  @override
  Widget build(BuildContext context) => AsyncBody<Json>(
    reloadKey: reload,
    load: () => api.getObject('/api/workshop', {'id': widget.id}),
    builder: (data, refresh) {
      final job = object(data['job']);
      final costs = object(data['costs']);
      final requests = records(data['requests']);
      final status = text(job['status']);
      final open = status == 'planned' || status == 'in_progress';
      final waiting = requests.where((r) => r['status'] == 'pending').length;
      final soleApprover = amount(data['other_approvers']) == 0;
      final systems = (job['systems'] as List?)?.map((e) => e.toString()).toList() ?? const <String>[];
      return PageBody(
        onRefresh: refresh,
        children: [
          HeroPanel(
            title: text(job['title']),
            caption:
                '${reference('JC', job['number'])} · ${text(job['registration_number'])} · ${readable(status)}',
            icon: job['kind'] == 'preventive'
                ? Icons.event_repeat_rounded
                : Icons.handyman_rounded,
          ),
          _Progress(job),
          if (open)
            Wrap(
              spacing: 8,
              runSpacing: 8,
              children: [
                if (status == 'planned')
                  FilledButton.icon(
                    onPressed: () => afterSave(
                      showJobAction(context, api, job, 'start', costs),
                      'Work started.',
                    ),
                    icon: const Icon(Icons.play_arrow_rounded),
                    label: const Text('Start work'),
                  ),
                if (status == 'in_progress')
                  FilledButton.icon(
                    onPressed: waiting > 0
                        ? null
                        : () => afterSave(
                            showJobAction(context, api, job, 'complete', costs),
                            'Job closed.',
                          ),
                    icon: const Icon(Icons.task_alt_rounded),
                    label: const Text('Close job'),
                  ),
                FilledButton.tonalIcon(
                  onPressed: () => afterSave(
                    pushForm<bool>(context, 'New MRER bill', MrerEditor(api: api, job: job)),
                    'MRER submitted for approval.',
                  ),
                  icon: const Icon(Icons.receipt_long_outlined),
                  label: const Text('Add MRER bill'),
                ),
                OutlinedButton.icon(
                  onPressed: () => afterSave(
                    pushForm<String>(context, 'Edit job card', JobEditor(api: api, job: job)),
                    'Job card saved.',
                  ),
                  icon: const Icon(Icons.edit_outlined),
                  label: const Text('Edit'),
                ),
                OutlinedButton.icon(
                  onPressed: () => afterSave(
                    showJobAction(context, api, job, 'cancel', costs),
                    'Job card cancelled.',
                  ),
                  icon: const Icon(Icons.block_rounded),
                  label: const Text('Cancel job'),
                ),
              ],
            ),
          if (open && waiting > 0)
            Surface(
              color: const Color(0xFFFFF7E8),
              child: Text(
                '$waiting bill(s) waiting for approval. Approve them so they count in the job cost, then close the job. '
                'Withdraw only a wrong bill.',
                style: const TextStyle(color: Color(0xFF8A4705)),
              ),
            ),
          Facts([
            ('Truck', text(job['registration_number'])),
            ('Workshop', text(job['workshop_name'])),
            ('Mechanic', text(job['mechanic'])),
            ('Reported by', text(job['reported_by'])),
            ('Scheduled', dateLabel(job['scheduled_on'])),
            ('Priority', readable(job['priority'])),
            ('Odometer in', km(job['odometer_in'])),
            ('Odometer out', km(job['odometer_out'])),
            ('Closed', dateLabel(job['closed_at'])),
          ]),
          Surface(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const SectionTitle('Work to be done'),
                const SizedBox(height: 6),
                Text(text(job['scope'])),
                if (systems.isNotEmpty) ...[
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [for (final s in systems) Pill(systemLabel(s))],
                  ),
                ],
                if (job['completion_notes'] != null) ...[
                  const SizedBox(height: 12),
                  Text(
                    status == 'cancelled' ? 'Reason for cancelling' : 'Closing notes',
                    style: const TextStyle(fontWeight: FontWeight.w800),
                  ),
                  Text(text(job['completion_notes'])),
                ],
              ],
            ),
          ),
          _CostCard(job: job, costs: costs),
          Row(
            children: [
              const Expanded(
                child: SectionTitle(
                  'MRER book',
                  caption: 'Bills of this job. Approved bills make the job cost.',
                ),
              ),
              if (open)
                IconButton.filledTonal(
                  tooltip: 'Add MRER bill',
                  icon: const Icon(Icons.add_rounded),
                  onPressed: () => afterSave(
                    pushForm<bool>(context, 'New MRER bill', MrerEditor(api: api, job: job)),
                    'MRER submitted for approval.',
                  ),
                ),
            ],
          ),
          if (requests.isEmpty)
            Surface(
              child: Text(
                open
                    ? 'No bills yet. Add a bill for every part bought, labour charged or outside work done.'
                    : 'This job was closed without any bills.',
                style: const TextStyle(color: muted),
              ),
            ),
          ...requests.map((request) {
            final own = request['requested_by'] == widget.account.data['id'];
            final pending = open && request['status'] == 'pending';
            final mayDecide = widget.account.can('workshop.approve') && (!own || soleApprover);
            return _MrerCard(
              request: request,
              actions: !pending
                  ? const []
                  : [
                      if (mayDecide) ...[
                        FilledButton.tonal(
                          onPressed: () => afterSave(
                            decide(context, request, 'approved'),
                            'MRER approved.',
                          ),
                          child: const Text('Approve'),
                        ),
                        OutlinedButton(
                          onPressed: () => afterSave(
                            decide(context, request, 'rejected'),
                            'MRER rejected.',
                          ),
                          child: const Text('Reject'),
                        ),
                      ],
                      if (own)
                        OutlinedButton(
                          onPressed: () => afterSave(
                            decide(context, request, 'withdrawn'),
                            'MRER withdrawn.',
                          ),
                          child: const Text('Withdraw'),
                        ),
                    ],
              note: !pending
                  ? null
                  : own && mayDecide
                  ? 'You are the only approver, so you can approve your own bill. It will be marked self-approved.'
                  : own
                  ? 'Another person with approval rights must approve your own bill.'
                  : !mayDecide
                  ? 'Waiting for a manager to approve.'
                  : null,
            );
          }),
          RecordList(
            title: 'Activity history',
            children: records(data['history'])
                .map(
                  (event) => RecordTile(
                    title: historyLabel(text(event['action'])),
                    subtitle:
                        '${text(event['actor'])} · ${dateLabel(event['created_at'])}',
                    icon: Icons.history_outlined,
                  ),
                )
                .toList(),
          ),
        ],
      );
    },
  );

  Future<bool?> decide(BuildContext context, Json request, String decision) =>
      showModalBottomSheet<bool>(
        context: context,
        isScrollControlled: true,
        useSafeArea: true,
        showDragHandle: true,
        constraints: const BoxConstraints(maxWidth: 640),
        builder: (context) => RequestEditor(
          api: api,
          job: widget.id,
          request: request,
          decision: decision,
        ),
      );
}

String historyLabel(String action) => switch (action) {
  'job.created' => 'Job card created',
  'job.edited' => 'Job card edited',
  'job.started' => 'Work started',
  'job.completed' => 'Job closed',
  'job.cancelled' => 'Job cancelled',
  'job.expense_recorded' => 'Cost sent to Expenses',
  'mrer.submitted' => 'MRER submitted',
  'mrer.approved' => 'MRER approved',
  'mrer.rejected' => 'MRER rejected',
  'mrer.withdrawn' => 'MRER withdrawn',
  _ => readable(action.replaceAll('.', ' · ')),
};

class _Progress extends StatelessWidget {
  const _Progress(this.job);
  final Json job;
  @override
  Widget build(BuildContext context) {
    final status = text(job['status']);
    if (status == 'cancelled') {
      return const Surface(
        child: Row(
          children: [
            Icon(Icons.block_rounded, color: muted),
            SizedBox(width: 10),
            Text('This job card was cancelled.'),
          ],
        ),
      );
    }
    final index = const ['planned', 'in_progress', 'completed'].indexOf(status);
    final steps = [
      ('Job card opened', job['created_at']),
      ('Work in workshop', job['started_at']),
      ('Closed & costed', job['closed_at']),
    ];
    return Surface(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      child: Row(
        children: [
          for (var i = 0; i < steps.length; i++) ...[
            if (i > 0)
              Expanded(
                flex: 0,
                child: Container(
                  width: 18,
                  height: 2,
                  color: i <= index ? forest : line,
                ),
              ),
            Expanded(
              child: Row(
                children: [
                  CircleAvatar(
                    radius: 13,
                    backgroundColor: i <= index ? forest : line,
                    child: i <= index
                        ? const Icon(Icons.check_rounded, size: 15, color: Colors.white)
                        : Text('${i + 1}', style: const TextStyle(fontSize: 12, color: muted)),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          steps[i].$1,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 12.5,
                            color: i <= index ? ink : muted,
                          ),
                        ),
                        Text(
                          i <= index ? dateLabel(steps[i].$2) : '—',
                          style: const TextStyle(fontSize: 11, color: muted),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class _CostCard extends StatelessWidget {
  const _CostCard({required this.job, required this.costs});
  final Json job, costs;
  @override
  Widget build(BuildContext context) {
    final byType = object(costs['by_type']);
    final rows = [
      for (final key in lineTypes.keys)
        if (amount(byType[key]) > 0) (key, amount(byType[key])),
    ];
    final total = rows.fold<num>(0, (sum, row) => sum + row.$2);
    return Surface(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const SectionTitle('Job cost', caption: 'From approved MRER bills'),
          const SizedBox(height: 12),
          if (rows.isEmpty)
            const Text('No approved bills yet.', style: TextStyle(color: muted))
          else ...[
            ClipRRect(
              borderRadius: BorderRadius.circular(6),
              child: Row(
                children: [
                  for (final row in rows)
                    Expanded(
                      flex: (row.$2 / total * 1000).round().clamp(1, 1000),
                      child: Container(height: 10, color: lineColors[row.$1]),
                    ),
                ],
              ),
            ),
            const SizedBox(height: 10),
            for (final row in rows)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 3),
                child: Row(
                  children: [
                    Dot(lineColors[row.$1]!),
                    const SizedBox(width: 8),
                    Expanded(child: Text(typeLabel(row.$1))),
                    Text(rupees(row.$2), style: const TextStyle(fontWeight: FontWeight.w700)),
                  ],
                ),
              ),
            if (amount(costs['tax']) > 0)
              _line('Tax', '+ ${rupees(costs['tax'])}'),
            if (amount(costs['discount']) > 0)
              _line('Discount', '− ${rupees(costs['discount'])}'),
          ],
          const Divider(height: 22),
          Row(
            children: [
              const Expanded(
                child: Text('Approved total', style: TextStyle(fontWeight: FontWeight.w700)),
              ),
              Text(
                rupees(costs['approved']),
                style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w800, color: ink),
              ),
            ],
          ),
          if (amount(costs['pending']) > 0)
            _line('Waiting for approval', rupees(costs['pending']), color: const Color(0xFF8A4705)),
          if (job['actual_cost'] != null) ...[
            const SizedBox(height: 8),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(color: mint, borderRadius: BorderRadius.circular(12)),
              child: Row(
                children: [
                  const Expanded(
                    child: Text(
                      'Final cost (sent to Expenses)',
                      style: TextStyle(color: forest, fontWeight: FontWeight.w700),
                    ),
                  ),
                  Text(
                    rupees(job['actual_cost']),
                    style: const TextStyle(color: forest, fontWeight: FontWeight.w800),
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _line(String label, String value, {Color color = muted}) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 3),
    child: Row(
      children: [
        Expanded(child: Text(label, style: TextStyle(color: color))),
        Text(value, style: TextStyle(color: color, fontWeight: FontWeight.w700)),
      ],
    ),
  );
}

class _MrerCard extends StatelessWidget {
  const _MrerCard({required this.request, required this.actions, this.note});
  final Json request;
  final List<Widget> actions;
  final String? note;
  @override
  Widget build(BuildContext context) {
    final lines = records(request['lines']);
    final status = text(request['status']);
    final faded = status == 'withdrawn' || status == 'rejected';
    final meta = [
      if (request['vendor'] != null) 'Vendor ${text(request['vendor'])}',
      if (request['bill_number'] != null) 'Bill ${text(request['bill_number'])}',
      if (request['bill_date'] != null) dateLabel(request['bill_date']),
      if (request['requester'] != null) 'By ${text(request['requester'])}',
    ].join(' · ');
    return Surface(
      color: faded ? const Color(0xFFF8FAF9) : Colors.white,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: Wrap(
                  spacing: 8,
                  runSpacing: 6,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(
                      reference('MRER', request['number']),
                      style: const TextStyle(fontWeight: FontWeight.w800),
                    ),
                    StatusPill(status),
                    if (request['self_approved'] == true)
                      const Pill('Self-approved', color: Color(0xFF8A4705)),
                  ],
                ),
              ),
              Text(
                rupees(request['amount']),
                style: TextStyle(
                  fontWeight: FontWeight.w800,
                  fontSize: 18,
                  color: faded ? muted : ink,
                  decoration: faded ? TextDecoration.lineThrough : null,
                ),
              ),
            ],
          ),
          if (meta.isNotEmpty) ...[
            const SizedBox(height: 4),
            Text(meta, style: const TextStyle(color: muted, fontSize: 12.5)),
          ],
          const SizedBox(height: 10),
          if (lines.isEmpty)
            Text(
              '${typeLabel(legacyCategory[request['category']])} · ${text(request['description'])}',
            )
          else ...[
            for (final l in lines)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 5),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Padding(
                      padding: const EdgeInsets.only(top: 5),
                      child: Dot(lineColors[l['line_type']] ?? muted),
                    ),
                    const SizedBox(width: 9),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(text(l['description']), style: const TextStyle(fontWeight: FontWeight.w600)),
                          Text(
                            [
                              typeLabel(l['line_type']),
                              systemLabel(l['system']),
                              if (l['part_number'] != null) text(l['part_number']),
                              '${count(l['quantity'])} ${text(l['unit'], '')} × ${rupees2(amount(l['unit_price']))}',
                            ].join(' · '),
                            style: const TextStyle(color: muted, fontSize: 12),
                          ),
                        ],
                      ),
                    ),
                    Text(rupees2(amount(l['amount'])), style: const TextStyle(fontWeight: FontWeight.w700)),
                  ],
                ),
              ),
            const Divider(height: 16),
            _total('Subtotal', amount(request['subtotal'] ?? request['amount'])),
            if (amount(request['tax_amount']) > 0) _total('Tax', amount(request['tax_amount']), sign: '+ '),
            if (amount(request['discount_amount']) > 0) _total('Discount', amount(request['discount_amount']), sign: '− '),
            _total('Bill total', amount(request['amount']), bold: true),
          ],
          if (request['decision_note'] != null) ...[
            const SizedBox(height: 8),
            Text(
              '${text(request['reviewer'], 'Reviewer')}: ${text(request['decision_note'])}',
              style: TextStyle(color: status == 'rejected' ? orange : muted),
            ),
          ],
          if (actions.isNotEmpty) ...[
            const SizedBox(height: 10),
            Wrap(spacing: 8, runSpacing: 6, children: actions),
          ],
          if (note != null) ...[
            const SizedBox(height: 6),
            Text(note!, style: const TextStyle(color: muted, fontSize: 12)),
          ],
        ],
      ),
    );
  }

  Widget _total(String label, num value, {String sign = '', bool bold = false}) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 2),
    child: Row(
      children: [
        Expanded(
          child: Text(
            label,
            textAlign: TextAlign.end,
            style: TextStyle(color: bold ? ink : muted, fontWeight: bold ? FontWeight.w800 : null),
          ),
        ),
        const SizedBox(width: 16),
        SizedBox(
          width: 120,
          child: Text(
            '$sign${rupees2(value)}',
            textAlign: TextAlign.end,
            style: TextStyle(fontWeight: bold ? FontWeight.w800 : FontWeight.w600),
          ),
        ),
      ],
    ),
  );
}

// ======================================================================
// Job card form (create / edit)
// ======================================================================

class JobEditor extends StatefulWidget {
  const JobEditor({super.key, required this.api, this.job, this.vehicle});
  final FleetApi api;
  /// Edit this job card; null opens a new one.
  final Json? job;
  /// Pre-selected truck for a preventive service from the service queue.
  final Json? vehicle;
  @override
  State<JobEditor> createState() => _JobEditorState();
}

class _JobEditorState extends State<JobEditor> {
  final form = GlobalKey<FormState>();
  late final job = widget.job;
  late final preventive = widget.vehicle != null;
  late final title = TextEditingController(text: text(job?['title'], preventive ? 'Preventive service' : ''));
  late final scope = TextEditingController(text: text(job?['scope'], preventive ? pmScope : ''));
  late final workshop = TextEditingController(text: text(job?['workshop_name'], ''));
  late final mechanic = TextEditingController(text: text(job?['mechanic'], ''));
  late final reported = TextEditingController(text: text(job?['reported_by'], ''));
  late final odometer = TextEditingController(
    text: text(job?['odometer_in'] ?? widget.vehicle?['odometer_km'], ''),
  );
  late String kind = text(job?['kind'], preventive ? 'preventive' : 'corrective');
  late String priority = text(job?['priority'], 'normal');
  late String scheduled = _initialDate();
  late final systems = <String>{
    ...((job?['systems'] as List?)?.map((e) => e.toString()) ?? (preventive ? const ['service', 'engine', 'brakes'] : const <String>[])),
  };
  String? vehicleId;
  List<Json>? vehicles;
  String? error;
  bool saving = false;

  String _initialDate() {
    final existing = text(job?['scheduled_on'], '');
    if (existing.length >= 10) return existing.substring(0, 10);
    final today = isoDate(DateTime.now());
    final due = text(widget.vehicle?['next_service_on'], '');
    return due.length >= 10 && due.compareTo(today) > 0 ? due.substring(0, 10) : today;
  }

  @override
  void initState() {
    super.initState();
    vehicleId = widget.vehicle?['id']?.toString();
    if (job == null) loadVehicles();
  }

  Future<void> loadVehicles() async {
    try {
      final rows = records(await widget.api.get('/api/workshop', {'view': 'service'}));
      if (mounted) setState(() => vehicles = rows);
    } catch (failure) {
      if (mounted) setState(() => error = failure.toString());
    }
  }

  @override
  void dispose() {
    for (final field in [title, scope, workshop, mechanic, reported, odometer]) {
      field.dispose();
    }
    super.dispose();
  }

  Future<void> save() async {
    if (saving || !form.currentState!.validate()) return;
    if (job == null && vehicleId == null) {
      setState(() => error = 'Select the truck.');
      return;
    }
    setState(() {
      saving = true;
      error = null;
    });
    final payload = <String, dynamic>{
      'action': job == null ? 'create' : 'edit',
      if (job == null) 'vehicle_id': vehicleId else 'job_id': job!['id'],
      'title': title.text.trim(),
      'scope': scope.text.trim(),
      'kind': kind,
      'priority': priority,
      'scheduled_on': scheduled,
      'systems': systems.toList(),
      'odometer_in': int.tryParse(odometer.text.trim()),
    };
    putText(payload, 'workshop_name', workshop);
    putText(payload, 'mechanic', mechanic);
    putText(payload, 'reported_by', reported);
    try {
      final result = object(await widget.api.post('/api/workshop', payload));
      if (mounted) Navigator.of(context).pop(text(result['id'], text(job?['id'], '')));
    } catch (failure) {
      if (mounted) {
        setState(() {
          error = failure.toString();
          saving = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => Form(
    key: form,
    child: PageBody(
      children: [
        Surface(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              SectionTitle(
                job == null ? 'Truck & work' : '${reference('JC', job!['number'])} · ${text(job!['registration_number'])}',
                caption: 'Open a job card when a truck goes to the workshop.',
              ),
              const SizedBox(height: 14),
              if (job == null)
                vehicles == null && widget.vehicle == null
                    ? const LinearProgressIndicator()
                    : DropdownButtonFormField<String>(
                        initialValue: vehicleId,
                        isExpanded: true,
                        decoration: const InputDecoration(
                          labelText: 'Truck',
                          prefixIcon: Icon(Icons.local_shipping_outlined, color: forest),
                        ),
                        items: [
                          for (final v in vehicles ?? [widget.vehicle!])
                            DropdownMenuItem(
                              value: v['id'].toString(),
                              child: Text(
                                '${text(v['registration_number'])} · ${text(v['make'], '')} ${text(v['model'], '')}',
                                overflow: TextOverflow.ellipsis,
                              ),
                            ),
                        ],
                        onChanged: saving
                            ? null
                            : (value) => setState(() {
                                vehicleId = value;
                                final v = vehicles?.firstWhere((row) => row['id'].toString() == value, orElse: () => {});
                                if (odometer.text.isEmpty && v?['odometer_km'] != null) {
                                  odometer.text = text(v!['odometer_km'], '');
                                }
                              }),
                        validator: (value) => value == null ? 'Select the truck.' : null,
                      ),
              const SizedBox(height: 12),
              FleetField(
                controller: title,
                label: 'Job title',
                icon: Icons.title_rounded,
                validator: (value) {
                  final size = value?.trim().length ?? 0;
                  return size < 3 || size > 140 ? 'Use 3 to 140 characters.' : null;
                },
              ),
              const SizedBox(height: 12),
              const Text('Type', style: TextStyle(fontWeight: FontWeight.w700, color: muted)),
              const SizedBox(height: 6),
              SegmentedButton<String>(
                segments: const [
                  ButtonSegment(value: 'corrective', label: Text('Repair'), icon: Icon(Icons.build_outlined)),
                  ButtonSegment(value: 'preventive', label: Text('Preventive'), icon: Icon(Icons.event_repeat_outlined)),
                ],
                selected: {kind},
                onSelectionChanged: job?['status'] == 'in_progress' || saving
                    ? null
                    : (value) => setState(() => kind = value.first),
              ),
              const SizedBox(height: 12),
              const Text('Priority', style: TextStyle(fontWeight: FontWeight.w700, color: muted)),
              const SizedBox(height: 6),
              SegmentedButton<String>(
                segments: const [
                  ButtonSegment(value: 'normal', label: Text('Normal')),
                  ButtonSegment(value: 'high', label: Text('High')),
                  ButtonSegment(value: 'critical', label: Text('Critical')),
                ],
                selected: {priority},
                onSelectionChanged: saving ? null : (value) => setState(() => priority = value.first),
              ),
              const SizedBox(height: 12),
              OutlinedButton.icon(
                onPressed: saving
                    ? null
                    : () async {
                        final picked = await pickDate(context, scheduled);
                        if (picked != null) setState(() => scheduled = picked);
                      },
                icon: const Icon(Icons.event_outlined),
                label: Text('Scheduled on · ${dateLabel(scheduled)}'),
              ),
            ],
          ),
        ),
        Surface(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SectionTitle('Workshop', caption: 'Where, who, and the km reading when the truck comes in.'),
              const SizedBox(height: 12),
              FleetField(controller: workshop, label: 'Workshop (e.g. Own workshop)', icon: Icons.store_mall_directory_outlined, validator: _max140),
              const SizedBox(height: 12),
              FleetField(controller: mechanic, label: 'Mechanic', icon: Icons.engineering_outlined, validator: _max140),
              const SizedBox(height: 12),
              FleetField(controller: reported, label: 'Reported by (e.g. driver)', icon: Icons.person_outline_rounded, validator: _max140),
              const SizedBox(height: 12),
              FleetField(
                controller: odometer,
                label: 'Odometer in (km)',
                icon: Icons.speed_outlined,
                keyboardType: TextInputType.number,
                validator: (value) {
                  final raw = value?.trim() ?? '';
                  if (raw.isEmpty) return null;
                  final number = int.tryParse(raw);
                  return number == null || number < 0 || number > 9999999 ? 'Enter whole km.' : null;
                },
              ),
            ],
          ),
        ),
        Surface(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SectionTitle('Parts of the truck to work on'),
              const SizedBox(height: 10),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  for (final entry in vehicleSystems.entries)
                    FilterChip(
                      label: Text(entry.value),
                      selected: systems.contains(entry.key),
                      onSelected: saving
                          ? null
                          : (on) => setState(() => on ? systems.add(entry.key) : systems.remove(entry.key)),
                    ),
                ],
              ),
              const SizedBox(height: 14),
              FleetField(
                controller: scope,
                label: 'Work to be done',
                icon: Icons.notes_outlined,
                maxLines: 4,
                validator: (value) {
                  final size = value?.trim().length ?? 0;
                  return size < 5 || size > 3000 ? 'Describe the work (5 to 3000 characters).' : null;
                },
              ),
            ],
          ),
        ),
        if (error != null) Text(error!, style: const TextStyle(color: orange)),
        FilledButton.icon(
          onPressed: saving ? null : save,
          icon: saving
              ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
              : const Icon(Icons.check_rounded),
          label: Text(saving ? 'Saving…' : (job == null ? 'Open job card' : 'Save changes')),
        ),
      ],
    ),
  );

  static String? _max140(String? value) =>
      (value?.trim().length ?? 0) > 140 ? 'Use at most 140 characters.' : null;
}

// ======================================================================
// Start / close / cancel
// ======================================================================

Future<bool?> showJobAction(
  BuildContext context,
  FleetApi api,
  Json job,
  String action,
  Json costs,
) => showModalBottomSheet<bool>(
  context: context,
  isScrollControlled: true,
  useSafeArea: true,
  showDragHandle: true,
  constraints: const BoxConstraints(maxWidth: 640),
  builder: (context) => JobActionSheet(api: api, job: job, action: action, costs: costs),
);

class JobActionSheet extends StatefulWidget {
  const JobActionSheet({
    super.key,
    required this.api,
    required this.job,
    required this.action,
    required this.costs,
  });
  final FleetApi api;
  final Json job, costs;
  /// start | complete | cancel
  final String action;
  @override
  State<JobActionSheet> createState() => _JobActionSheetState();
}

class _JobActionSheetState extends State<JobActionSheet> {
  final form = GlobalKey<FormState>();
  late final approved = amount(widget.costs['approved']);
  late final cost = TextEditingController(text: approved == 0 ? '0' : approved.toString());
  final note = TextEditingController();
  late final odometer = TextEditingController(
    text: widget.action == 'start' ? text(widget.job['odometer_in'], '') : '',
  );
  late final mechanic = TextEditingController(text: text(widget.job['mechanic'], ''));
  late String nextService = widget.job['kind'] == 'preventive'
      ? isoDate(DateTime.now().add(const Duration(days: 90)))
      : '';
  bool zeroConfirmed = false;
  bool saving = false;
  String? error;

  bool get zeroClose => widget.action == 'complete' && (num.tryParse(cost.text.trim()) ?? 0) == 0;

  @override
  void dispose() {
    for (final field in [cost, note, odometer, mechanic]) {
      field.dispose();
    }
    super.dispose();
  }

  Future<void> save() async {
    if (saving || !form.currentState!.validate()) return;
    if (zeroClose && !zeroConfirmed) {
      setState(() => error = 'Confirm that this job had no cost.');
      return;
    }
    setState(() {
      saving = true;
      error = null;
    });
    final payload = <String, dynamic>{'action': widget.action, 'job_id': widget.job['id']};
    if (widget.action == 'start') {
      payload['odometer_in'] = int.tryParse(odometer.text.trim());
      putText(payload, 'mechanic', mechanic);
    } else {
      payload['note'] = note.text.trim();
    }
    if (widget.action == 'complete') {
      payload['actual_cost'] = round2(num.tryParse(cost.text.trim()) ?? 0);
      payload['odometer_out'] = int.tryParse(odometer.text.trim());
      if (nextService.isNotEmpty) payload['next_service_on'] = nextService;
    }
    try {
      await widget.api.post('/api/workshop', payload);
      if (mounted) Navigator.of(context).pop(true);
    } catch (failure) {
      if (mounted) {
        setState(() {
          error = failure.toString();
          saving = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final action = widget.action;
    final odoIn = widget.job['odometer_in'];
    final heading = switch (action) {
      'start' => 'Start work',
      'complete' => 'Close job card',
      _ => 'Cancel job card',
    };
    final byType = object(widget.costs['by_type']);
    return PopScope(
      canPop: !saving,
      child: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(20, 4, 20, MediaQuery.viewInsetsOf(context).bottom + 24),
        child: Form(
          key: form,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              SectionTitle(
                heading,
                caption: '${reference('JC', widget.job['number'])} · ${text(widget.job['registration_number'])}',
              ),
              const SizedBox(height: 12),
              if (action == 'start') ...[
                const Text('Note the odometer when the truck enters the workshop.', style: TextStyle(color: muted)),
                const SizedBox(height: 10),
                FleetField(controller: odometer, label: 'Odometer in (km)', icon: Icons.speed_outlined, keyboardType: TextInputType.number, validator: _km),
                const SizedBox(height: 12),
                FleetField(controller: mechanic, label: 'Mechanic', icon: Icons.engineering_outlined),
              ],
              if (action == 'complete') ...[
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(color: canvas, borderRadius: BorderRadius.circular(14)),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const Text('Approved MRER bills', style: TextStyle(fontWeight: FontWeight.w700, color: muted)),
                      const SizedBox(height: 6),
                      for (final key in lineTypes.keys)
                        if (amount(byType[key]) > 0)
                          Row(
                            children: [
                              Dot(lineColors[key]!),
                              const SizedBox(width: 8),
                              Expanded(child: Text(typeLabel(key))),
                              Text(rupees(byType[key])),
                            ],
                          ),
                      if (approved == 0) const Text('No approved bills. The job will close with no cost.'),
                      const Divider(),
                      Row(
                        children: [
                          const Expanded(child: Text('Approved total', style: TextStyle(fontWeight: FontWeight.w800))),
                          Text(rupees(approved), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 17)),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                FleetField(
                  controller: cost,
                  label: 'Final cost (PKR)',
                  icon: Icons.payments_outlined,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  onChanged: (_) => setState(() {}),
                  validator: (value) {
                    final number = num.tryParse(value?.trim() ?? '');
                    if (number == null || number < 0) return 'Enter the final cost.';
                    if (number > approved + .001) return 'Cannot be more than the approved total.';
                    return null;
                  },
                ),
                const SizedBox(height: 12),
                FleetField(
                  controller: odometer,
                  label: 'Odometer out (km)${odoIn == null ? '' : ' · in ${count(odoIn)}'}',
                  icon: Icons.speed_outlined,
                  keyboardType: TextInputType.number,
                  validator: (value) {
                    final basic = _km(value);
                    if (basic != null || (value?.trim() ?? '').isEmpty || odoIn == null) return basic;
                    final out = int.parse(value!.trim());
                    final start = amount(odoIn).toInt();
                    if (out < start) return 'Cannot be less than odometer in.';
                    if (out - start > 2000) return 'More than 2,000 km above odometer in. Check the reading.';
                    return null;
                  },
                ),
                if (widget.job['kind'] == 'preventive') ...[
                  const SizedBox(height: 12),
                  Text('Next service date · ${dateLabel(nextService)}', style: const TextStyle(fontWeight: FontWeight.w700)),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 6,
                    runSpacing: 6,
                    children: [
                      for (final days in const [30, 60, 90, 120])
                        ChoiceChip(
                          label: Text('+$days days'),
                          selected: nextService == isoDate(DateTime.now().add(Duration(days: days))),
                          onSelected: (_) => setState(() => nextService = isoDate(DateTime.now().add(Duration(days: days)))),
                        ),
                      ActionChip(
                        avatar: const Icon(Icons.event_outlined, size: 16),
                        label: const Text('Pick date'),
                        onPressed: () async {
                          final picked = await pickDate(
                            context,
                            nextService,
                            first: DateTime.now().add(const Duration(days: 1)),
                          );
                          if (picked != null) setState(() => nextService = picked);
                        },
                      ),
                    ],
                  ),
                ],
                if (zeroClose) ...[
                  const SizedBox(height: 10),
                  CheckboxListTile(
                    value: zeroConfirmed,
                    contentPadding: EdgeInsets.zero,
                    controlAffinity: ListTileControlAffinity.leading,
                    onChanged: (value) => setState(() => zeroConfirmed = value ?? false),
                    title: const Text('This job will close with Rs 0 cost.', style: TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: const Text('Only if the work really cost nothing (warranty or free check). Withdrawn or rejected bills do not count.'),
                  ),
                ],
                const SizedBox(height: 12),
              ],
              if (action != 'start')
                FleetField(
                  controller: note,
                  label: action == 'complete' ? 'Closing notes (what was done)' : 'Reason for cancelling',
                  icon: Icons.notes_outlined,
                  maxLines: 3,
                  validator: (value) {
                    final size = value?.trim().length ?? 0;
                    return size < 5 ? 'Write at least 5 characters.' : size > (action == 'complete' ? 3000 : 1000) ? 'The note is too long.' : null;
                  },
                ),
              if (action == 'complete' && (num.tryParse(cost.text.trim()) ?? 0) > 0)
                Padding(
                  padding: const EdgeInsets.only(top: 8),
                  child: Text(
                    '${rupees(num.tryParse(cost.text.trim()))} will be added to Fuel & expenses as a maintenance cost of ${text(widget.job['registration_number'])}.',
                    style: const TextStyle(color: muted, fontSize: 12),
                  ),
                ),
              if (error != null)
                Padding(
                  padding: const EdgeInsets.only(top: 10),
                  child: Text(error!, style: const TextStyle(color: orange)),
                ),
              const SizedBox(height: 14),
              FilledButton(
                style: action == 'cancel' ? FilledButton.styleFrom(backgroundColor: orange) : null,
                onPressed: saving ? null : save,
                child: Text(saving ? 'Saving…' : heading),
              ),
            ],
          ),
        ),
      ),
    );
  }

  static String? _km(String? value) {
    final raw = value?.trim() ?? '';
    if (raw.isEmpty) return null;
    final number = int.tryParse(raw);
    return number == null || number < 0 || number > 9999999 ? 'Enter whole km.' : null;
  }
}

// ======================================================================
// MRER bill with line items
// ======================================================================

class _LineDraft {
  _LineDraft(this.type, this.system) : unit = TextEditingController(text: lineUnits[type]);
  String type;
  String system;
  final description = TextEditingController();
  final part = TextEditingController();
  final quantity = TextEditingController(text: '1');
  final TextEditingController unit;
  final rate = TextEditingController();
  num get total => round2((num.tryParse(quantity.text.trim()) ?? 0) * (num.tryParse(rate.text.trim()) ?? 0));
  void dispose() {
    for (final field in [description, part, quantity, unit, rate]) {
      field.dispose();
    }
  }
}

class MrerEditor extends StatefulWidget {
  const MrerEditor({super.key, required this.api, required this.job});
  final FleetApi api;
  final Json job;
  @override
  State<MrerEditor> createState() => _MrerEditorState();
}

class _MrerEditorState extends State<MrerEditor> {
  final form = GlobalKey<FormState>();
  late final firstSystem = ((widget.job['systems'] as List?)?.isNotEmpty ?? false)
      ? (widget.job['systems'] as List).first.toString()
      : 'other';
  late final lines = <_LineDraft>[_LineDraft('part', firstSystem)];
  late final vendor = TextEditingController(text: text(widget.job['workshop_name'], ''));
  final billNumber = TextEditingController();
  final tax = TextEditingController();
  final discount = TextEditingController();
  final note = TextEditingController();
  String billDate = isoDate(DateTime.now());
  bool saving = false;
  String? error;

  num get subtotal => lines.fold<num>(0, (sum, line) => sum + line.total);
  num get total => round2(subtotal + (num.tryParse(tax.text.trim()) ?? 0) - (num.tryParse(discount.text.trim()) ?? 0));

  @override
  void dispose() {
    for (final line in lines) {
      line.dispose();
    }
    for (final field in [vendor, billNumber, tax, discount, note]) {
      field.dispose();
    }
    super.dispose();
  }

  void addLine(String type) => setState(
    () => lines.add(_LineDraft(type, lines.isEmpty ? firstSystem : lines.last.system)),
  );

  Future<void> save() async {
    if (saving || !form.currentState!.validate()) return;
    if (total <= 0) {
      setState(() => error = 'The bill total must be more than zero.');
      return;
    }
    setState(() {
      saving = true;
      error = null;
    });
    final payload = <String, dynamic>{
      'action': 'request',
      'job_id': widget.job['id'],
      'bill_date': billDate,
      'tax_amount': round2(num.tryParse(tax.text.trim()) ?? 0),
      'discount_amount': round2(num.tryParse(discount.text.trim()) ?? 0),
      'lines': [
        for (final line in lines)
          {
            'line_type': line.type,
            'system': line.system,
            'description': line.description.text.trim(),
            if (line.part.text.trim().isNotEmpty) 'part_number': line.part.text.trim(),
            'quantity': round2(num.parse(line.quantity.text.trim())),
            if (line.unit.text.trim().isNotEmpty) 'unit': line.unit.text.trim(),
            'unit_price': round2(num.parse(line.rate.text.trim())),
          },
      ],
    };
    putText(payload, 'vendor', vendor);
    putText(payload, 'bill_number', billNumber);
    putText(payload, 'description', note);
    try {
      await widget.api.post('/api/workshop', payload);
      if (mounted) Navigator.of(context).pop(true);
    } catch (failure) {
      if (mounted) {
        setState(() {
          error = failure.toString();
          saving = false;
        });
      }
    }
  }

  String? _money(String? value, {bool required = false}) {
    final raw = value?.trim() ?? '';
    if (raw.isEmpty) return required ? 'Required' : null;
    final number = num.tryParse(raw);
    return number == null || number < 0 || number > 100000000 ? 'Invalid' : null;
  }

  @override
  Widget build(BuildContext context) {
    final byType = <String, num>{};
    for (final line in lines) {
      byType[line.type] = (byType[line.type] ?? 0) + line.total;
    }
    return Form(
      key: form,
      onChanged: () => setState(() {}),
      child: PageBody(
        children: [
          Surface(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                SectionTitle(
                  'Bill details',
                  caption: '${reference('JC', widget.job['number'])} · ${text(widget.job['registration_number'])} · ${text(widget.job['title'])}',
                ),
                const SizedBox(height: 12),
                FleetField(controller: vendor, label: 'Vendor / workshop', icon: Icons.storefront_outlined, validator: (v) => (v?.trim().length ?? 0) > 140 ? 'Too long.' : null),
                const SizedBox(height: 12),
                FleetField(controller: billNumber, label: 'Bill / invoice no.', icon: Icons.tag_rounded, validator: (v) => (v?.trim().length ?? 0) > 60 ? 'Too long.' : null),
                const SizedBox(height: 12),
                OutlinedButton.icon(
                  onPressed: () async {
                    final picked = await pickDate(context, billDate, last: DateTime.now());
                    if (picked != null) setState(() => billDate = picked);
                  },
                  icon: const Icon(Icons.event_outlined),
                  label: Text('Bill date · ${dateLabel(billDate)}'),
                ),
              ],
            ),
          ),
          Row(
            children: [
              const Expanded(child: SectionTitle('Items', caption: 'One line per part, labour or service. Amount = qty × rate.')),
            ],
          ),
          for (var i = 0; i < lines.length; i++) _lineCard(i),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              for (final entry in lineTypes.entries)
                ActionChip(
                  avatar: Dot(lineColors[entry.key]!),
                  label: Text('+ ${entry.value}'),
                  onPressed: saving || lines.length >= 60 ? null : () => addLine(entry.key),
                ),
            ],
          ),
          Surface(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: FleetField(controller: tax, label: 'Tax (PKR)', icon: Icons.percent_rounded, keyboardType: const TextInputType.numberWithOptions(decimal: true), validator: _money),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: FleetField(controller: discount, label: 'Discount (PKR)', icon: Icons.discount_outlined, keyboardType: const TextInputType.numberWithOptions(decimal: true), validator: _money),
                    ),
                  ],
                ),
                const SizedBox(height: 12),
                FleetField(controller: note, label: 'Note (optional)', icon: Icons.notes_outlined, maxLines: 2, validator: (v) => (v?.trim().length ?? 0) > 2000 ? 'Too long.' : null),
              ],
            ),
          ),
          Surface(
            color: canvas,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Text('Bill summary · ${lines.length} line${lines.length == 1 ? '' : 's'}', style: const TextStyle(fontWeight: FontWeight.w700, color: muted)),
                const SizedBox(height: 8),
                for (final entry in byType.entries)
                  if (entry.value > 0)
                    Row(
                      children: [
                        Dot(lineColors[entry.key]!),
                        const SizedBox(width: 8),
                        Expanded(child: Text(typeLabel(entry.key))),
                        Text(rupees2(entry.value)),
                      ],
                    ),
                const Divider(),
                Row(
                  children: [
                    const Expanded(child: Text('Bill total', style: TextStyle(fontWeight: FontWeight.w800))),
                    Text(rupees2(total < 0 ? 0 : total), style: const TextStyle(fontWeight: FontWeight.w800, fontSize: 20, color: ink)),
                  ],
                ),
              ],
            ),
          ),
          if (error != null) Text(error!, style: const TextStyle(color: orange)),
          FilledButton.icon(
            onPressed: saving ? null : save,
            icon: saving
                ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.send_rounded),
            label: Text(saving ? 'Submitting…' : 'Submit for approval'),
          ),
          const Text(
            'A manager approves the bill. Approved bills add up to the job cost.',
            textAlign: TextAlign.center,
            style: TextStyle(color: muted, fontSize: 12),
          ),
        ],
      ),
    );
  }

  Widget _lineCard(int index) {
    final l = lines[index];
    return Surface(
      key: ObjectKey(l),
      padding: const EdgeInsets.fromLTRB(14, 10, 8, 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Dot(lineColors[l.type]!, size: 11),
              const SizedBox(width: 8),
              Text('Line ${index + 1}', style: const TextStyle(fontWeight: FontWeight.w800)),
              const Spacer(),
              Text(rupees2(l.total), style: const TextStyle(fontWeight: FontWeight.w800)),
              IconButton(
                tooltip: 'Remove line',
                onPressed: lines.length == 1 || saving
                    ? null
                    : () => setState(() => lines.removeAt(index).dispose()),
                icon: const Icon(Icons.delete_outline_rounded),
              ),
            ],
          ),
          Padding(
            padding: const EdgeInsets.only(right: 6),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        initialValue: l.type,
                        isExpanded: true,
                        decoration: const InputDecoration(labelText: 'Type'),
                        items: [for (final e in lineTypes.entries) DropdownMenuItem(value: e.key, child: Text(e.value))],
                        onChanged: (value) => setState(() {
                          if (value == null) return;
                          if (l.unit.text == lineUnits[l.type]) l.unit.text = lineUnits[value] ?? '';
                          l.type = value;
                        }),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        initialValue: l.system,
                        isExpanded: true,
                        decoration: const InputDecoration(labelText: 'Part of truck'),
                        items: [for (final e in vehicleSystems.entries) DropdownMenuItem(value: e.key, child: Text(e.value, overflow: TextOverflow.ellipsis))],
                        onChanged: (value) => setState(() => l.system = value ?? l.system),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                FleetField(
                  controller: l.description,
                  label: l.type == 'labour' ? 'Work done (e.g. Engine overhaul labour)' : l.type == 'tyre' ? 'Tyre (e.g. 11R22.5)' : 'Item (e.g. Clutch plate)',
                  icon: Icons.inventory_2_outlined,
                  validator: (v) {
                    final size = v?.trim().length ?? 0;
                    return size < 2 || size > 300 ? 'Describe the item.' : null;
                  },
                ),
                const SizedBox(height: 10),
                FleetField(controller: l.part, label: 'Part no. (optional)', icon: Icons.qr_code_2_rounded, validator: (v) => (v?.trim().length ?? 0) > 80 ? 'Too long.' : null),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: TextFormField(
                        controller: l.quantity,
                        keyboardType: const TextInputType.numberWithOptions(decimal: true),
                        decoration: const InputDecoration(labelText: 'Qty'),
                        validator: (v) {
                          final n = num.tryParse(v?.trim() ?? '');
                          return n == null || n <= 0 || n > 100000 ? 'Qty > 0' : null;
                        },
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: TextFormField(
                        controller: l.unit,
                        decoration: const InputDecoration(labelText: 'Unit'),
                        validator: (v) => (v?.trim().length ?? 0) > 20 ? 'Too long' : null,
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      flex: 2,
                      child: TextFormField(
                        controller: l.rate,
                        keyboardType: const TextInputType.numberWithOptions(decimal: true),
                        decoration: const InputDecoration(labelText: 'Rate (PKR)'),
                        validator: (v) => _money(v, required: true),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

// ======================================================================
// Approve / reject / withdraw an MRER
// ======================================================================

class RequestEditor extends StatefulWidget {
  const RequestEditor({
    super.key,
    required this.api,
    required this.job,
    required this.request,
    required this.decision,
  });
  final FleetApi api;
  final String job;
  final Json request;
  /// approved | rejected | withdrawn
  final String decision;
  @override
  State<RequestEditor> createState() => _RequestEditorState();
}

class _RequestEditorState extends State<RequestEditor> {
  final form = GlobalKey<FormState>();
  final note = TextEditingController();
  String? error;
  bool saving = false;
  @override
  void dispose() {
    note.dispose();
    super.dispose();
  }

  Future<void> save() async {
    if (saving || !form.currentState!.validate()) return;
    setState(() {
      saving = true;
      error = null;
    });
    try {
      await widget.api.post('/api/workshop', {
        'job_id': widget.job,
        'action': 'decide',
        'request_id': widget.request['id'],
        'decision': widget.decision,
        'note': note.text.trim(),
      });
      if (mounted) Navigator.of(context).pop(true);
    } catch (failure) {
      if (mounted) {
        setState(() {
          error = failure.toString();
          saving = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final title = switch (widget.decision) {
      'approved' => 'Approve MRER',
      'rejected' => 'Reject MRER',
      _ => 'Withdraw MRER',
    };
    return PopScope(
      canPop: !saving,
      child: SingleChildScrollView(
        padding: EdgeInsets.fromLTRB(20, 4, 20, MediaQuery.viewInsetsOf(context).bottom + 24),
        child: Form(
          key: form,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              SectionTitle(
                title,
                caption: '${reference('MRER', widget.request['number'])} · ${rupees(widget.request['amount'])}',
              ),
              const SizedBox(height: 12),
              if (widget.decision == 'withdrawn')
                const Padding(
                  padding: EdgeInsets.only(bottom: 10),
                  child: Text(
                    'A withdrawn bill is cancelled: it will NOT be added to the job cost. Withdraw only if the bill was wrong.',
                    style: TextStyle(color: Color(0xFF8A4705)),
                  ),
                ),
              FleetField(
                controller: note,
                label: widget.decision == 'rejected' ? 'Reason (the requester will see it)' : 'Note (optional)',
                icon: Icons.notes_outlined,
                maxLines: 3,
                validator: (value) {
                  final size = value?.trim().length ?? 0;
                  if (widget.decision == 'rejected' && size == 0) return 'Enter a reason.';
                  if (size > 1000) return 'The note is too long.';
                  return null;
                },
              ),
              if (error != null)
                Padding(
                  padding: const EdgeInsets.only(top: 10),
                  child: Text(error!, style: const TextStyle(color: orange)),
                ),
              const SizedBox(height: 14),
              FilledButton(
                style: widget.decision == 'rejected' ? FilledButton.styleFrom(backgroundColor: orange) : null,
                onPressed: saving ? null : save,
                child: Text(saving ? 'Saving…' : title),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
