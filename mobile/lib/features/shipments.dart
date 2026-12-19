import 'dart:async';

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/api.dart';
import '../ui/design.dart';
import 'booking.dart';
import 'dashboard.dart' show rs, plain;
import 'finance.dart';
import 'shipment_actions.dart';

// Bookings page and the shipment page, built like the web (components/fleetpulse/shipments-workspace.tsx).

const _ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const _tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
String _below100(int n) => n < 20 ? _ones[n] : '${_tens[n ~/ 10]}${n % 10 > 0 ? '-${_ones[n % 10]}' : ''}';
String _below1000(int n) => [if (n ~/ 100 > 0) '${_ones[n ~/ 100]} Hundred', if (n % 100 > 0) _below100(n % 100)].join(' ');

/// Pakistani-style amount in words: 185000 → "One Lakh Eighty-Five Thousand Rupees Only".
String rupeesInWords(num amount) {
  final value = (amount.clamp(0, double.infinity) * 100).round() / 100;
  var rupees = value.floor();
  final paisa = ((value - rupees) * 100).round();
  if (rupees == 0 && paisa == 0) return 'Zero Rupees Only';
  final parts = <String>[];
  final crore = rupees ~/ 10000000;
  rupees %= 10000000;
  final lakh = rupees ~/ 100000;
  rupees %= 100000;
  final thousand = rupees ~/ 1000;
  rupees %= 1000;
  if (crore > 0) parts.add('${crore >= 1000 ? rupeesInWords(crore).replaceAll(RegExp(r' Rupees Only$'), '') : _below1000(crore)} Crore');
  if (lakh > 0) parts.add('${_below100(lakh)} Lakh');
  if (thousand > 0) parts.add('${_below100(thousand)} Thousand');
  if (rupees > 0) parts.add(_below1000(rupees));
  final rupeeText = parts.isEmpty ? '' : '${parts.join(' ')} Rupees';
  final paisaText = paisa > 0 ? '${_below100(paisa)} Paisa' : '';
  return '${[rupeeText, paisaText].where((p) => p.isNotEmpty).join(' and ')} Only';
}

String tons(Object? value) {
  final n = amount(value);
  return '${NumberFormat('#,##0.##', 'en_PK').format(n)} t';
}

String dateTime(Object? value) {
  final d = DateTime.tryParse(text(value, ''));
  return d == null ? '—' : DateFormat('d MMM yyyy, h:mm a').format(d.toLocal());
}

String _initials(Object? name) {
  final parts = text(name, '?').trim().split(RegExp(r'\s+')).where((p) => p.isNotEmpty).take(2);
  final out = parts.map((p) => p[0].toUpperCase()).join();
  return out.isEmpty ? '?' : out;
}

/// Edge / bar colour per status (STATUS_UI on the web).
Color statusColor(String status) => switch (status) {
  'pending' => const Color(0xFFFBBF24),
  'assigned' => const Color(0xFF06B6D4),
  'in_transit' => const Color(0xFF0EA5E9),
  'delayed' => const Color(0xFFF43F5E),
  'delivered' => const Color(0xFF10B981),
  _ => const Color(0xFFCBD5E1),
};

/// Pill / stepper colours per status (DETAIL_THEME on the web).
({Color bg, Color fg, Color bar}) statusTheme(String status) => switch (status) {
  'pending' => (bg: const Color(0xFFFFFBEB), fg: const Color(0xFFB45309), bar: const Color(0xFFF59E0B)),
  'in_transit' => (bg: const Color(0xFFF0F9FF), fg: const Color(0xFF0369A1), bar: const Color(0xFF0EA5E9)),
  'delayed' => (bg: const Color(0xFFFFF1F2), fg: const Color(0xFFBE123C), bar: const Color(0xFFF43F5E)),
  'delivered' => (bg: const Color(0xFFECFDF5), fg: const Color(0xFF047857), bar: const Color(0xFF10B981)),
  'cancelled' => (bg: const Color(0xFFF1F5F9), fg: const Color(0xFF475569), bar: const Color(0xFF94A3B8)),
  _ => (bg: const Color(0xFFEEF2FF), fg: const Color(0xFF4338CA), bar: const Color(0xFF6366F1)),
};

Future<bool> openBooking(BuildContext context, FleetApi api) => openBookingEditor(context, api);

Future<void> createInvoiceFor(BuildContext context, FleetApi api, Json shipment) => Navigator.of(context).push<bool>(
  MaterialPageRoute(
    builder: (_) => Scaffold(
      appBar: AppBar(title: Text('Add invoice · ${text(shipment['consignment_number'])}')),
      body: InvoiceCreator(api, clientId: text(shipment['client_id'], ''), shipmentId: text(shipment['id'], '')),
    ),
  ),
);

class ShipmentsScreen extends StatefulWidget {
  const ShipmentsScreen(this.api, {super.key, this.account, this.onTrack});
  final FleetApi api;
  final FleetAccount? account;
  final VoidCallback? onTrack;
  @override
  State<ShipmentsScreen> createState() => _ShipmentsScreenState();
}

class _ShipmentsScreenState extends State<ShipmentsScreen> {
  static const _pageSize = 50;
  final query = TextEditingController();
  final scroll = ScrollController();
  String status = '';
  List<Json> rows = [];
  int total = 0;
  Json stats = {};
  bool ready = false, loading = true, loadingMore = false;
  String? busyId;
  Timer? debounce;
  int ticket = 0;

  FleetApi get api => widget.api;
  bool can(String permission) => widget.account?.can(permission) ?? true;

  @override
  void initState() {
    super.initState();
    scroll.addListener(() {
      if (scroll.position.extentAfter < 120) unawaited(loadMore());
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

  Map<String, String> params(int page) => {
    'page': '$page',
    'pageSize': '$_pageSize',
    if (query.text.trim().isNotEmpty) 'q': query.text.trim(),
    if (status.isNotEmpty) 'status': status,
  };

  Future<void> load() async {
    final mine = ++ticket;
    setState(() => loading = true);
    try {
      final result = await api.getObject('/api/shipments', params(1));
      if (!mounted || mine != ticket) return;
      setState(() {
        rows = records(result['rows']);
        total = amount(result['total']).toInt();
        stats = object(result['stats']);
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
      final result = await api.getObject('/api/shipments', params(rows.length ~/ _pageSize + 1));
      if (!mounted || mine != ticket) return;
      final ids = rows.map((r) => r['id']).toSet();
      setState(() {
        rows = [...rows, ...records(result['rows']).where((r) => !ids.contains(r['id']))];
        total = amount(result['total']).toInt();
      });
    } catch (failure) {
      if (mounted) notify(context, failure.toString());
    } finally {
      if (mounted) setState(() => loadingMore = false);
    }
  }

  void search(String _) {
    setState(() => loading = true);
    debounce?.cancel();
    debounce = Timer(const Duration(milliseconds: 220), load);
  }

  void filter(String value) {
    setState(() => status = value);
    unawaited(load());
  }

  Future<void> busy(Json row, Future<bool> Function() action) async {
    setState(() => busyId = text(row['id'], ''));
    try {
      if (await action() && mounted) await load();
    } finally {
      if (mounted) setState(() => busyId = null);
    }
  }

  Future<void> open(Json row) async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => Scaffold(
          appBar: AppBar(title: const Text('Shipment details')),
          body: ShipmentDetailPage(api: api, id: text(row['id'], ''), account: widget.account, onTrack: widget.onTrack),
        ),
      ),
    );
    if (mounted) unawaited(load());
  }

  Widget actions(Json row, {bool fill = false}) {
    final s = text(row['status'], '');
    final advance = ['assigned', 'in_transit', 'delayed'].contains(s);
    final isBusy = busyId == row['id'];
    Widget main(String label, IconData icon, {required bool primary, required VoidCallback onTap}) {
      final button = primary
          ? FilledButton.icon(
              onPressed: isBusy ? null : onTap,
              style: FilledButton.styleFrom(minimumSize: const Size(0, 36), padding: const EdgeInsets.symmetric(horizontal: 12), textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 12, fontWeight: FontWeight.w700)),
              icon: isBusy ? const SizedBox.square(dimension: 13, child: CircularProgressIndicator(strokeWidth: 1.8, color: Colors.white)) : Icon(icon, size: 14),
              label: Text(label),
            )
          : OutlinedButton.icon(
              onPressed: isBusy ? null : onTap,
              style: OutlinedButton.styleFrom(
                minimumSize: const Size(0, 36),
                foregroundColor: forest,
                side: const BorderSide(color: Color(0xFFCFE0DA)),
                padding: const EdgeInsets.symmetric(horizontal: 12),
                textStyle: const TextStyle(fontFamily: fontFamily, fontSize: 12, fontWeight: FontWeight.w700),
              ),
              icon: isBusy ? const SizedBox.square(dimension: 13, child: CircularProgressIndicator(strokeWidth: 1.8)) : Icon(icon, size: 14),
              label: Text(label),
            );
      return fill ? Expanded(child: button) : button;
    }

    Widget icon(IconData icon, String tip, VoidCallback onTap) => Tooltip(
      message: tip,
      child: SizedBox.square(
        dimension: 36,
        child: OutlinedButton(
          onPressed: onTap,
          style: OutlinedButton.styleFrom(padding: EdgeInsets.zero, minimumSize: const Size(36, 36), foregroundColor: const Color(0xFF45665D)),
          child: Icon(icon, size: 15),
        ),
      ),
    );
    final children = <Widget>[
      if (s == 'pending' && can('nav.shipments'))
        main('Assign truck', Icons.local_shipping_outlined, primary: true, onTap: () => busy(row, () => assignTruck(context, api, row))),
      if (advance && can('nav.shipments'))
        main(s == 'assigned' ? 'Start trip' : 'Mark delivered', s == 'assigned' ? Icons.route_outlined : Icons.check_rounded,
            primary: s == 'assigned', onTap: () => busy(row, () async => await advanceShipment(context, api, row) != null)),
      if (can('nav.invoices') && s == 'delivered')
        text(row['invoice_id'], '').isNotEmpty
            ? main('Invoice', Icons.print_outlined, primary: false, onTap: () => openPage(context, 'Invoice', InvoiceDetail(api, text(row['invoice_id'], ''))))
            : main('Create invoice', Icons.note_add_outlined, primary: true, onTap: () => busy(row, () async {
                await createInvoiceFor(context, api, row);
                return true;
              })),
      if (fill && s != 'pending' && !advance && s != 'delivered') const Spacer(),
      if (can('nav.shipments') && canEditBooking(row))
        icon(Icons.edit_outlined, 'Edit booking', () => busy(row, () => openBookingEditor(context, api, shipmentId: text(row['id']), number: text(row['shipment_number'], '')))),
      icon(Icons.print_outlined, 'View / print bilty', () => openPage(context, 'Bilty ${text(row['consignment_number'])}', BiltyDocument(api, text(row['id'], '')))),
      if (can('nav.tracking') && row['vehicle_id'] != null && advance && widget.onTrack != null) icon(Icons.place_outlined, 'Track truck', widget.onTrack!),
    ];
    return Row(
      mainAxisSize: fill ? MainAxisSize.max : MainAxisSize.min,
      children: [for (final (i, c) in children.indexed) ...[if (i > 0) const SizedBox(width: 6), c]],
    );
  }

  @override
  Widget build(BuildContext context) {
    if (!ready) return const Center(child: CircularProgressIndicator.adaptive());
    return LayoutBuilder(
      builder: (context, box) {
        final width = box.maxWidth;
        final pad = width >= 1024 ? 20.0 : 16.0;
        final table = width >= 1180;
        final cards = [
          ('OPEN ORDERS', plain(stats['active']), Icons.inventory_2_outlined, mint, forest, ''),
          ('WAITING FOR TRUCK', plain(stats['pending']), Icons.hourglass_empty_rounded, const Color(0xFFFFFBEB), const Color(0xFFD97706), 'pending'),
          ('ON THE WAY', plain(stats['transit']), Icons.local_shipping_outlined, const Color(0xFFF0F9FF), const Color(0xFF0284C7), 'in_transit'),
          ('BOOKED THIS MONTH', rs(stats['month_value']), Icons.route_outlined, const Color(0xFFF5F3FF), const Color(0xFF7C3AED), null),
        ];
        final columns = width >= 1180 ? 4 : 2;
        return ListView(
          padding: EdgeInsets.fromLTRB(pad, width >= 1024 ? 28 : 16, pad, 24),
          children: [
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              crossAxisAlignment: WrapCrossAlignment.center,
              runSpacing: 12,
              spacing: 12,
              children: [
                const Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text('Bookings', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w700, color: Color(0xFF102D27), letterSpacing: -.6)),
                    SizedBox(height: 4),
                    Text('Assign truck, start trip, mark delivered.', style: TextStyle(fontSize: 14, color: muted)),
                  ],
                ),
                if (can('nav.shipments'))
                  FilledButton.icon(
                    onPressed: () async {
                      if (await openBooking(context, api) && mounted) unawaited(load());
                    },
                    style: FilledButton.styleFrom(minimumSize: const Size(0, 44)),
                    icon: const Icon(Icons.add_rounded, size: 18),
                    label: const Text('New booking'),
                  ),
              ],
            ),
            const SizedBox(height: 24),
            LayoutBuilder(
              builder: (context, inner) {
                final w = (inner.maxWidth - 16 * (columns - 1)) / columns;
                return Wrap(
                  spacing: 16,
                  runSpacing: 12,
                  children: [
                    for (final (label, value, icon, bg, fg, f) in cards)
                      SizedBox(
                        width: w,
                        child: InkWell(
                          onTap: f == null ? null : () => filter(f),
                          borderRadius: BorderRadius.circular(18),
                          child: Container(
                            padding: EdgeInsets.all(width >= 600 ? 16 : 12),
                            decoration: BoxDecoration(
                              color: Colors.white,
                              borderRadius: BorderRadius.circular(18),
                              border: Border.all(color: f != null && f.isNotEmpty && status == f ? forest : line, width: f != null && f.isNotEmpty && status == f ? 2 : 1),
                            ),
                            child: Row(
                              children: [
                                Container(width: 44, height: 44, decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(12)), child: Icon(icon, size: 20, color: fg)),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(label, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFF89A099), letterSpacing: .8)),
                                      const SizedBox(height: 2),
                                      FittedBox(
                                        fit: BoxFit.scaleDown,
                                        alignment: Alignment.centerLeft,
                                        child: Text(value, style: TextStyle(fontSize: width >= 600 ? 24 : 18, fontWeight: FontWeight.w700, color: ink, letterSpacing: -.5)),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                  ],
                );
              },
            ),
            const SizedBox(height: 24),
            Container(
              clipBehavior: Clip.antiAlias,
              decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(18), border: Border.all(color: line)),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Padding(
                    padding: const EdgeInsets.all(16),
                    child: Column(
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: TextField(
                                controller: query,
                                onChanged: search,
                                decoration: InputDecoration(
                                  hintText: 'Search order, bilty no., customer or route...',
                                  fillColor: soft,
                                  prefixIcon: loading
                                      ? const Padding(padding: EdgeInsets.all(14), child: SizedBox.square(dimension: 14, child: CircularProgressIndicator(strokeWidth: 2)))
                                      : const Icon(Icons.search_rounded, size: 18, color: Color(0xFF8BA099)),
                                  suffixIcon: query.text.isEmpty
                                      ? null
                                      : IconButton(
                                          tooltip: 'Clear',
                                          onPressed: () {
                                            query.clear();
                                            unawaited(load());
                                          },
                                          icon: const Icon(Icons.close_rounded, size: 15),
                                        ),
                                ),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Tooltip(
                              message: 'Refresh',
                              child: OutlinedButton(
                                onPressed: load,
                                style: OutlinedButton.styleFrom(fixedSize: const Size(46, 46), padding: EdgeInsets.zero),
                                child: const Icon(Icons.refresh_rounded, size: 18),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        SizedBox(
                          height: 32,
                          child: ListView(
                            scrollDirection: Axis.horizontal,
                            children: [
                              for (final s in ['', 'pending', 'assigned', 'in_transit', 'delayed', 'delivered', 'cancelled'])
                                Padding(
                                  padding: const EdgeInsets.only(right: 6),
                                  child: InkWell(
                                    onTap: () => filter(s),
                                    borderRadius: BorderRadius.circular(20),
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 12),
                                      decoration: BoxDecoration(
                                        color: status == s ? forest : Colors.white,
                                        borderRadius: BorderRadius.circular(20),
                                        border: Border.all(color: status == s ? forest : line),
                                      ),
                                      child: Row(
                                        mainAxisSize: MainAxisSize.min,
                                        children: [
                                          if (s.isNotEmpty) ...[
                                            Container(width: 6, height: 6, decoration: BoxDecoration(color: statusColor(s), shape: BoxShape.circle)),
                                            const SizedBox(width: 6),
                                          ],
                                          Text(s.isEmpty ? 'All' : statusLabel('shipment', s), style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: status == s ? Colors.white : const Color(0xFF54736B))),
                                          if (status == s && s.isNotEmpty) ...[
                                            const SizedBox(width: 6),
                                            Container(
                                              padding: const EdgeInsets.symmetric(horizontal: 6),
                                              decoration: BoxDecoration(color: Colors.white.withValues(alpha: .2), borderRadius: BorderRadius.circular(10)),
                                              child: Text('$total', style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: Colors.white)),
                                            ),
                                          ],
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
                  ),
                  const Divider(color: Color(0xFFEDF2EF)),
                  table ? tableView(context) : cardList(),
                  const Divider(color: Color(0xFFEDF2EF)),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
                    child: Row(
                      children: [
                        Expanded(child: Text('Showing ${rows.length} of $total shipments', style: const TextStyle(fontSize: 12, color: muted))),
                        if (rows.length < total)
                          TextButton(onPressed: loadMore, child: Text(loadingMore ? 'Loading more shipments…' : 'Load more', style: const TextStyle(fontSize: 12))),
                      ],
                    ),
                  ),
                ],
              ),
            ),
          ],
        );
      },
    );
  }

  Widget empty() => const Padding(
    padding: EdgeInsets.symmetric(vertical: 60),
    child: Column(
      children: [
        Icon(Icons.inventory_2_outlined, size: 26, color: Color(0xFFB3C6C0)),
        SizedBox(height: 8),
        Text('No shipments found.', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: muted)),
      ],
    ),
  );

  Widget route(Json row) => Row(
    children: [
      const Icon(Icons.radio_button_checked_rounded, size: 12, color: forest),
      const SizedBox(width: 5),
      Flexible(child: Text(text(row['origin_city']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF6B847C)))),
      const Padding(padding: EdgeInsets.symmetric(horizontal: 5), child: Text('→', style: TextStyle(color: Color(0xFFB8CEC7)))),
      const Icon(Icons.place_outlined, size: 12, color: orange),
      const SizedBox(width: 3),
      Flexible(child: Text(text(row['destination_city']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF6B847C)))),
    ],
  );

  Widget bar(Json row) {
    final p = amount(row['progress']).clamp(0, 100).toDouble();
    return Row(
      children: [
        Expanded(
          child: ClipRRect(
            borderRadius: BorderRadius.circular(4),
            child: LinearProgressIndicator(value: p / 100, minHeight: 6, color: statusColor(text(row['status'], '')), backgroundColor: const Color(0xFFEDF3F1)),
          ),
        ),
        SizedBox(width: 40, child: Text('${p.round()}%', textAlign: TextAlign.right, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF6B847C)))),
      ],
    );
  }

  Widget charges(Json row, {bool short = false}) => amount(row['freight_amount']) > 0
      ? Text(rs(row['freight_amount']), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: ink))
      : Text(short ? 'Not set' : 'Charges not set', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFFD97706)));

  Widget cardList() => ConstrainedBox(
    constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * .68),
    child: ListView.separated(
      controller: scroll,
      shrinkWrap: true,
      padding: const EdgeInsets.all(12),
      itemCount: rows.isEmpty ? 1 : rows.length + (loadingMore ? 1 : 0),
      separatorBuilder: (_, _) => const SizedBox(height: 10),
      itemBuilder: (context, i) {
        if (rows.isEmpty) return loading ? const SizedBox(height: 60) : empty();
        if (i == rows.length) return const Center(child: Padding(padding: EdgeInsets.all(12), child: Text('Loading more shipments…', style: TextStyle(fontSize: 12, color: muted))));
        final row = rows[i];
        return InkWell(
          onTap: () => open(row),
          borderRadius: BorderRadius.circular(16),
          child: Container(
            clipBehavior: Clip.antiAlias,
            decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: const Color(0xFFE3ECE8))),
            child: IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Container(width: 4, color: statusColor(text(row['status'], ''))),
                  Expanded(
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(16, 14, 14, 14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(text(row['shipment_number']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: ink)),
                                    Text('${text(row['consignment_number'])}${row['group_number'] != null ? ' · ${row['group_number']}' : ''}', style: const TextStyle(fontSize: 12, color: Color(0xFF89A099))),
                                  ],
                                ),
                              ),
                              StatusPill(text(row['status'], ''), kind: 'shipment'),
                            ],
                          ),
                          const SizedBox(height: 10),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                            decoration: BoxDecoration(color: const Color(0xFFF8FBFA), borderRadius: BorderRadius.circular(12)),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(text(row['client_name']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Color(0xFF31584F))),
                                const SizedBox(height: 4),
                                route(row),
                              ],
                            ),
                          ),
                          const SizedBox(height: 10),
                          Row(
                            children: [
                              const Icon(Icons.local_shipping_outlined, size: 13, color: Color(0xFF54736B)),
                              const SizedBox(width: 6),
                              Expanded(child: Text('${text(row['registration_number'], 'No truck yet')} · ${text(row['driver_name'], 'No driver')}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: Color(0xFF54736B)))),
                              charges(row),
                            ],
                          ),
                          const SizedBox(height: 10),
                          bar(row),
                          const SizedBox(height: 12),
                          actions(row, fill: true),
                        ],
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        );
      },
    ),
  );

  Widget tableView(BuildContext context) {
    const heads = ['ORDER & BILTY', 'CUSTOMER & ROUTE', 'TRUCK & DRIVER', 'PROGRESS', 'CHARGES', 'STATUS', 'ACTION'];
    const flex = [15, 20, 15, 10, 10, 11, 19];
    const th = TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFF89A099), letterSpacing: .7);
    Widget cell(int i, Widget child) => Expanded(flex: flex[i], child: Padding(padding: EdgeInsets.only(left: i == 0 ? 24 : 12, right: 12), child: child));
    return Column(
      children: [
        Container(
          color: const Color(0xFFF9FBFA),
          padding: const EdgeInsets.symmetric(vertical: 14),
          child: Row(children: [for (final (i, h) in heads.indexed) cell(i, Text(h, style: th))]),
        ),
        const Divider(color: Color(0xFFE6EEEB)),
        if (rows.isEmpty && !loading) empty(),
        ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * .68),
          child: ListView.separated(
            controller: scroll,
            shrinkWrap: true,
            itemCount: rows.length + (loadingMore ? 1 : 0),
            separatorBuilder: (_, _) => const Divider(color: Color(0xFFEDF2EF)),
            itemBuilder: (context, index) {
              if (index == rows.length) return const Padding(padding: EdgeInsets.all(14), child: Center(child: Text('Loading more shipments…', style: TextStyle(fontSize: 12, color: muted))));
              final row = rows[index];
              return InkWell(
                onTap: () => open(row),
                hoverColor: const Color(0xFFF6FAF8),
                child: Stack(
                  children: [
                    Positioned(left: 8, top: 8, bottom: 8, child: Container(width: 4, decoration: BoxDecoration(color: statusColor(text(row['status'], '')), borderRadius: BorderRadius.circular(4)))),
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 14),
                      child: Row(
                        children: [
                          cell(0, Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(text(row['shipment_number']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: ink)),
                              const SizedBox(height: 2),
                              Text('${text(row['consignment_number'])}${row['group_number'] != null ? ' · ${row['group_number']}' : ''}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, color: Color(0xFF89A099), fontFeatures: [FontFeature.tabularFigures()])),
                            ],
                          )),
                          cell(1, Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(text(row['client_name']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: Color(0xFF31584F))),
                              const SizedBox(height: 4),
                              route(row),
                            ],
                          )),
                          cell(2, row['registration_number'] != null
                              ? Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                      decoration: BoxDecoration(color: const Color(0xFFF2F7F5), borderRadius: BorderRadius.circular(6)),
                                      child: Row(mainAxisSize: MainAxisSize.min, children: [
                                        const Icon(Icons.local_shipping_outlined, size: 12, color: Color(0xFF31584F)),
                                        const SizedBox(width: 5),
                                        Flexible(child: Text(text(row['registration_number']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF31584F)))),
                                      ]),
                                    ),
                                    const SizedBox(height: 4),
                                    Text('${text(row['driver_name'], 'No driver')}${row['load_number'] != null ? ' · ${row['load_number']}' : ''}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: Color(0xFF849B94))),
                                  ],
                                )
                              : Align(
                                  alignment: Alignment.centerLeft,
                                  child: Container(
                                    padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                    decoration: BoxDecoration(color: const Color(0xFFFFFBEB), borderRadius: BorderRadius.circular(6)),
                                    child: const Row(mainAxisSize: MainAxisSize.min, children: [
                                      Icon(Icons.hourglass_empty_rounded, size: 12, color: Color(0xFFB45309)),
                                      SizedBox(width: 5),
                                      Flexible(child: Text('No truck yet', maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFFB45309)))),
                                    ]),
                                  ),
                                )),
                          cell(3, bar(row)),
                          cell(4, Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              charges(row, short: true),
                              if (row['payment_mode'] != null)
                                Text(statusLabel('payment', row['payment_mode']).toUpperCase(), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: Color(0xFF9AAEA8), letterSpacing: .5)),
                            ],
                          )),
                          cell(5, Align(alignment: Alignment.centerLeft, child: StatusPill(text(row['status'], ''), kind: 'shipment'))),
                          cell(6, Align(alignment: Alignment.centerLeft, child: FittedBox(fit: BoxFit.scaleDown, child: actions(row)))),
                        ],
                      ),
                    ),
                  ],
                ),
              );
            },
          ),
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------- Shipment page

class ShipmentDetailPage extends StatefulWidget {
  const ShipmentDetailPage({super.key, required this.api, required this.id, this.account, this.onTrack});
  final FleetApi api;
  final String id;
  final FleetAccount? account;
  final VoidCallback? onTrack;
  @override
  State<ShipmentDetailPage> createState() => _ShipmentDetailPageState();
}

class _ShipmentDetailPageState extends State<ShipmentDetailPage> {
  late String id = widget.id;
  int revision = 0;
  bool advancing = false;
  FleetApi get api => widget.api;
  bool can(String permission) => widget.account?.can(permission) ?? true;

  void reload() => setState(() => revision++);

  Future<void> step(Future<bool> Function() action) async {
    setState(() => advancing = true);
    try {
      if (await action() && mounted) reload();
    } finally {
      if (mounted) setState(() => advancing = false);
    }
  }

  @override
  Widget build(BuildContext context) => AsyncBody<Json>(
    reloadKey: '$id/$revision',
    load: () => api.getObject('/api/shipments/${Uri.encodeComponent(id)}'),
    builder: (s, refresh) => LayoutBuilder(
      builder: (context, box) {
        final wide = box.maxWidth >= 1180;
        final pad = box.maxWidth >= 1024 ? 24.0 : 16.0;
        final main = [journey(s), parties(s, box.maxWidth >= 768), cargo(s), if (records(s['sibling_bilties']).length > 1) split(s), if (text(s['notes'], '').isNotEmpty) panel('Booking notes', Text(text(s['notes']), style: const TextStyle(fontSize: 14, height: 1.5, color: Color(0xFF475569)))), activity(s)];
        final side = [money(s), truck(s)];
        Widget column(List<Widget> items) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [for (final (i, w) in items.indexed) ...[if (i > 0) const SizedBox(height: 20), w]]);
        return RefreshIndicator(
          onRefresh: refresh,
          child: ListView(
            padding: EdgeInsets.fromLTRB(pad, 20, pad, 28),
            children: [
              header(s, box.maxWidth),
              const SizedBox(height: 20),
              if (wide)
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [Expanded(child: column(main)), const SizedBox(width: 20), SizedBox(width: 360, child: column(side))],
                )
              else
                column([...side.take(1), ...main, side.last]),
            ],
          ),
        );
      },
    ),
  );

  Widget panel(String title, Widget child, {Widget? aside}) => Container(
    decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: const Color(0xFFE2E8F0))),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
          child: Row(children: [
            Expanded(child: Text(title.toUpperCase(), style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: slate, letterSpacing: 1))),
            ?aside,
          ]),
        ),
        const Divider(color: Color(0xFFF1F5F9)),
        Padding(padding: const EdgeInsets.all(20), child: child),
      ],
    ),
  );

  Widget header(Json s, double width) {
    final status = text(s['status'], '');
    final theme = statusTheme(status);
    final cancelled = status == 'cancelled';
    final editable = ['pending', 'assigned'].contains(status);
    final hasInvoice = text(s['invoice_id'], '').isNotEmpty;
    final trackable = can('nav.tracking') && s['vehicle_id'] != null && ['assigned', 'in_transit', 'delayed'].contains(status) && widget.onTrack != null;
    const order = ['pending', 'assigned', 'in_transit', 'delivered'];
    final reached = status == 'delayed' ? 2 : order.indexOf(status);
    String? eventTime(List<String> types) {
      for (final e in records(s['events'])) {
        if (types.contains(e['event_type'])) return text(e['occurred_at'], '');
      }
      return null;
    }

    final steps = [
      ('Booked', text(s['created_at'], ''), Icons.inventory_2_outlined),
      ('Truck assigned', eventTime(['assigned', 'added_to_load']), Icons.local_shipping_outlined),
      (status == 'delayed' ? 'Delayed' : 'On the way', eventTime(['in_transit', 'trip_started']), Icons.route_outlined),
      ('Delivered', text(s['delivered_at'], ''), Icons.check_circle_outline_rounded),
    ];
    ({String label, IconData icon, VoidCallback run})? next;
    if (status == 'pending' && can('nav.shipments')) {
      next = (label: 'Assign truck', icon: Icons.local_shipping_outlined, run: () => step(() => assignTruck(context, api, s)));
    } else if (status == 'assigned' && can('nav.shipments')) {
      next = (label: 'Start trip', icon: Icons.route_outlined, run: () => step(() async => await advanceShipment(context, api, s) != null));
    } else if (['in_transit', 'delayed'].contains(status) && can('nav.shipments')) {
      next = (label: 'Mark delivered', icon: Icons.check_circle_outline_rounded, run: () => step(() async => await advanceShipment(context, api, s) != null));
    } else if (status == 'delivered' && can('nav.invoices')) {
      next = hasInvoice
          ? (label: 'Print invoice', icon: Icons.print_outlined, run: () => openPage(context, 'Invoice', InvoiceDetail(api, text(s['invoice_id'], ''))))
          : (label: 'Create invoice', icon: Icons.note_add_outlined, run: () => step(() async {
              await createInvoiceFor(context, api, s);
              return true;
            }));
    }
    final buttons = [
      if (editable && can('nav.shipments'))
        TextButton.icon(
          onPressed: () => step(() => cancelShipment(context, api, s)),
          style: TextButton.styleFrom(foregroundColor: const Color(0xFFE11D48), minimumSize: const Size(0, 40)),
          icon: const Icon(Icons.block_rounded, size: 16),
          label: const Text('Cancel'),
        ),
      if (trackable) OutlinedButton.icon(onPressed: widget.onTrack, icon: const Icon(Icons.place_outlined, size: 16), label: const Text('Track')),
      if (can('nav.shipments') && canEditBooking(s))
        OutlinedButton.icon(
          onPressed: () => step(() => openBookingEditor(context, api, shipmentId: text(s['id']), number: text(s['shipment_number'], ''))),
          icon: const Icon(Icons.edit_outlined, size: 16),
          label: const Text('Edit'),
        ),
      OutlinedButton.icon(
        onPressed: () => openPage(context, 'Bilty ${text(s['consignment_number'])}', BiltyDocument(api, text(s['id'], ''))),
        icon: const Icon(Icons.print_outlined, size: 16),
        label: const Text('Bilty'),
      ),
      if (next != null)
        FilledButton.icon(
          onPressed: advancing ? null : next.run,
          icon: advancing ? const SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : Icon(next.icon, size: 16),
          label: Text(next.label),
        ),
    ];
    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: const Color(0xFFE2E8F0))),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(height: 4, color: theme.bar),
          Padding(
            padding: EdgeInsets.all(width >= 600 ? 28 : 20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Wrap(
                  alignment: WrapAlignment.spaceBetween,
                  runSpacing: 20,
                  spacing: 20,
                  children: [
                    ConstrainedBox(
                      constraints: BoxConstraints(maxWidth: width >= 1180 ? width * .55 : width),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Wrap(
                            spacing: 8,
                            runSpacing: 6,
                            crossAxisAlignment: WrapCrossAlignment.center,
                            children: [
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                                decoration: BoxDecoration(color: theme.bg, borderRadius: BorderRadius.circular(20), border: Border.all(color: theme.bar.withValues(alpha: .35))),
                                child: Row(mainAxisSize: MainAxisSize.min, children: [
                                  Container(width: 8, height: 8, decoration: BoxDecoration(color: theme.bar, shape: BoxShape.circle)),
                                  const SizedBox(width: 6),
                                  Text(statusLabel('shipment', status), style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: theme.fg)),
                                ]),
                              ),
                              Text(text(s['shipment_number']), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: slate)),
                              if (s['group_number'] != null)
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                                  decoration: BoxDecoration(color: const Color(0xFFF1F5F9), borderRadius: BorderRadius.circular(6)),
                                  child: Text(text(s['group_number']), style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: slate)),
                                ),
                            ],
                          ),
                          const SizedBox(height: 12),
                          Wrap(
                            crossAxisAlignment: WrapCrossAlignment.center,
                            spacing: 12,
                            children: [
                              Text(text(s['origin_city']), style: TextStyle(fontSize: width >= 600 ? 30 : 24, fontWeight: FontWeight.w700, color: const Color(0xFF0F172A), letterSpacing: -.8)),
                              const Row(mainAxisSize: MainAxisSize.min, children: [
                                SizedBox(width: 32, child: Divider(color: Color(0xFFCBD5E1))),
                                Icon(Icons.chevron_right_rounded, color: Color(0xFFCBD5E1)),
                              ]),
                              Text(text(s['destination_city']), style: TextStyle(fontSize: width >= 600 ? 30 : 24, fontWeight: FontWeight.w700, color: const Color(0xFF0F172A), letterSpacing: -.8)),
                            ],
                          ),
                          const SizedBox(height: 12),
                          Wrap(
                            spacing: 16,
                            runSpacing: 6,
                            children: [
                              _meta(Icons.apartment_outlined, text(s['client_name'])),
                              _meta(Icons.description_outlined, text(s['consignment_number'])),
                              if (s['load_number'] != null) _meta(Icons.layers_outlined, text(s['load_number'])),
                              _meta(Icons.event_outlined, dateTime(s['created_at'])),
                            ],
                          ),
                        ],
                      ),
                    ),
                    Wrap(spacing: 8, runSpacing: 8, children: buttons),
                  ],
                ),
                const SizedBox(height: 28),
                if (cancelled)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                    decoration: BoxDecoration(color: const Color(0xFFF8FAFC), borderRadius: BorderRadius.circular(12)),
                    child: const Row(children: [
                      Icon(Icons.block_rounded, size: 18, color: Color(0xFF475569)),
                      SizedBox(width: 12),
                      Text('This booking was cancelled.', style: TextStyle(fontWeight: FontWeight.w600, color: Color(0xFF475569))),
                    ]),
                  )
                else
                  LayoutBuilder(builder: (context, outer) => Stack(
                    children: [
                      Positioned(
                        left: outer.maxWidth / 8,
                        right: outer.maxWidth / 8,
                        top: 18,
                        child: LayoutBuilder(
                          builder: (context, b) => Stack(children: [
                            Container(height: 4, decoration: BoxDecoration(color: const Color(0xFFF1F5F9), borderRadius: BorderRadius.circular(4))),
                            Container(height: 4, width: b.maxWidth * (reached.clamp(0, 3) / 3), decoration: BoxDecoration(color: theme.bar, borderRadius: BorderRadius.circular(4))),
                          ]),
                        ),
                      ),
                      Row(
                        children: [
                          for (final (i, st) in steps.indexed)
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.center,
                                children: [
                                  Container(
                                    width: 40,
                                    height: 40,
                                    decoration: BoxDecoration(
                                      color: i <= reached ? theme.bar : const Color(0xFFF1F5F9),
                                      shape: BoxShape.circle,
                                      border: Border.all(color: Colors.white, width: 4),
                                      boxShadow: i == reached && status != 'delivered' ? const [BoxShadow(color: Color(0x0F0F172A), spreadRadius: 4)] : null,
                                    ),
                                    child: Icon(st.$3, size: 16, color: i <= reached ? Colors.white : const Color(0xFF94A3B8)),
                                  ),
                                  const SizedBox(height: 8),
                                  Text(st.$1, textAlign: TextAlign.center, style: TextStyle(fontSize: width >= 600 ? 14 : 12, fontWeight: FontWeight.w600, color: i <= reached ? const Color(0xFF0F172A) : const Color(0xFF94A3B8))),
                                  Text(i <= reached ? ((st.$2 ?? '').isNotEmpty ? dateTime(st.$2) : 'Done') : 'Not yet', textAlign: TextAlign.center, style: const TextStyle(fontSize: 11, color: Color(0xFF94A3B8))),
                                ],
                              ),
                            ),
                        ],
                      ),
                    ],
                  )),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _meta(IconData icon, String value) => Row(mainAxisSize: MainAxisSize.min, children: [
    Icon(icon, size: 14, color: const Color(0xFF94A3B8)),
    const SizedBox(width: 6),
    Text(value, style: const TextStyle(fontSize: 14, color: slate)),
  ]);

  Widget journey(Json s) {
    final status = text(s['status'], '');
    final stops = records(s['route_stops']);
    final mid = stops.isEmpty ? <Json>[] : stops.sublist(0, stops.length - 1);
    final points = [
      (kind: 'from', city: text(s['origin_city']), address: text(s['origin_address'], ''), label: 'PICKUP', time: text(s['pickup_at'], ''), who: text(s['client_name'], '')),
      for (final stop in mid) (kind: 'stop', city: text(stop['city']), address: text(stop['address'], ''), label: 'STOP', time: '', who: ''),
      (kind: 'to', city: text(s['destination_city']), address: text(s['destination_address'], ''), label: status == 'delivered' ? 'DELIVERED' : 'DELIVERY', time: text(status == 'delivered' ? s['delivered_at'] : s['eta'], ''), who: text(s['consignee_name'], '')),
    ];
    return panel(
      'Journey',
      aside: Text('${amount(s['progress']).clamp(0, 100).round()}% done', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: slate)),
      Column(
        children: [
          for (final (i, p) in points.indexed)
            IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  SizedBox(
                    width: 32,
                    child: Column(
                      children: [
                        Container(
                          width: 32,
                          height: 32,
                          decoration: BoxDecoration(
                            color: p.kind == 'from' ? const Color(0xFF4F46E5) : (p.kind == 'to' ? const Color(0xFFF97316) : const Color(0xFFE2E8F0)),
                            shape: BoxShape.circle,
                          ),
                          child: p.kind == 'stop'
                              ? Center(child: Text('$i', style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w700, color: Color(0xFF475569))))
                              : Icon(p.kind == 'from' ? Icons.radio_button_checked_rounded : Icons.place_rounded, size: 15, color: Colors.white),
                        ),
                        if (i < points.length - 1) Expanded(child: Container(width: 2, margin: const EdgeInsets.symmetric(vertical: 4), color: const Color(0xFFE2E8F0))),
                      ],
                    ),
                  ),
                  const SizedBox(width: 16),
                  Expanded(
                    child: Padding(
                      padding: EdgeInsets.only(bottom: i < points.length - 1 ? 20 : 0),
                      child: Container(
                        padding: const EdgeInsets.all(14),
                        decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0xFFE2E8F0))),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(children: [
                              Expanded(child: Text(p.label, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: Color(0xFF94A3B8), letterSpacing: .9))),
                              if (p.time.isNotEmpty) Text(dateTime(p.time), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: slate)),
                            ]),
                            const SizedBox(height: 2),
                            Text(p.city, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: Color(0xFF0F172A))),
                            Text(p.address.isEmpty ? 'Address not given' : p.address, style: const TextStyle(fontSize: 14, color: slate)),
                            if (p.who.isNotEmpty) ...[
                              const SizedBox(height: 6),
                              Text('${p.kind == 'from' ? 'Sender' : 'Receiver'}: ${p.who}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: Color(0xFF475569))),
                            ],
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
  }

  Widget parties(Json s, bool twoColumns) {
    Widget avatar(Object? name, Color bg, Color fg) => Container(
      width: 48,
      height: 48,
      alignment: Alignment.center,
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(12)),
      child: Text(_initials(name), style: TextStyle(fontWeight: FontWeight.w700, color: fg)),
    );
    final phone = text(s['consignee_phone'], '');
    final sender = panel('Sender', Row(children: [
      avatar(s['client_name'], const Color(0xFFEEF2FF), const Color(0xFF4338CA)),
      const SizedBox(width: 12),
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(text(s['client_name']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: Color(0xFF0F172A))),
        const Text('Customer', style: TextStyle(fontSize: 12, color: slate)),
      ])),
    ]));
    final receiver = panel('Receiver', Row(children: [
      avatar(s['consignee_name'] ?? s['client_name'], const Color(0xFFFFF7ED), const Color(0xFFC2410C)),
      const SizedBox(width: 12),
      Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(text(s['consignee_name'], 'As told by sender'), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700, color: Color(0xFF0F172A))),
        Text(phone.isEmpty ? 'No phone' : phone, style: const TextStyle(fontSize: 12, color: slate)),
      ])),
      if (phone.isNotEmpty)
        Tooltip(
          message: 'Call',
          child: OutlinedButton(
            onPressed: () => launchUrl(Uri(scheme: 'tel', path: phone.replaceAll(' ', ''))),
            style: OutlinedButton.styleFrom(fixedSize: const Size(40, 40), padding: EdgeInsets.zero),
            child: const Icon(Icons.phone_outlined, size: 16),
          ),
        ),
    ]));
    return twoColumns
        ? IntrinsicHeight(child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [Expanded(child: sender), const SizedBox(width: 20), Expanded(child: receiver)]))
        : Column(children: [sender, const SizedBox(height: 20), receiver]);
  }

  Widget cargo(Json s) {
    final quantities = records(s['cargo_quantities']).map((q) => '${count(q['quantity'])} ${text(q['unit'], '')}').join(' · ');
    final manifest = records(s['cargo_manifest']);
    final stops = records(s['route_stops']);
    final facts = [
      ('Goods', text(s['cargo_description'])),
      ('Weight', amount(s['cargo_weight_tons']) > 0 ? tons(s['cargo_weight_tons']) : '—'),
      ('Packages', s['packages'] == null ? '—' : count(s['packages'])),
      ('Quantities', quantities.isEmpty ? '—' : quantities),
    ];
    return panel('Cargo', Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        LayoutBuilder(builder: (context, b) {
          final cols = b.maxWidth >= 560 ? 4 : 2;
          final w = (b.maxWidth - 16 * (cols - 1)) / cols;
          return Wrap(spacing: 16, runSpacing: 16, children: [
            for (final (k, v) in facts)
              SizedBox(width: w, child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(k, style: const TextStyle(fontSize: 12, color: slate)),
                const SizedBox(height: 2),
                Text(v, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Color(0xFF0F172A))),
              ])),
          ]);
        }),
        if (manifest.length > 1) ...[
          const SizedBox(height: 20),
          Container(
            clipBehavior: Clip.antiAlias,
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0xFFE2E8F0))),
            child: Column(children: [
              Container(
                color: const Color(0xFFF8FAFC),
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                child: const Row(children: [
                  Expanded(flex: 3, child: Text('Item', style: TextStyle(fontSize: 12, color: slate))),
                  Expanded(flex: 2, child: Text('Unload at', style: TextStyle(fontSize: 12, color: slate))),
                  Expanded(child: Text('Weight', textAlign: TextAlign.right, style: TextStyle(fontSize: 12, color: slate))),
                ]),
              ),
              for (final item in manifest) ...[
                const Divider(color: Color(0xFFF1F5F9)),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                  child: Row(children: [
                    Expanded(flex: 3, child: Text('${text(item['description'])}${item['quantity'] != null ? '  ${count(item['quantity'])} ${text(item['unit'], '')}' : ''}', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: Color(0xFF0F172A)))),
                    Expanded(flex: 2, child: Text(text(stops.where((st) => st['id'] == item['station_id']).firstOrNull?['city'] ?? s['destination_city']), style: const TextStyle(fontSize: 14, color: Color(0xFF475569)))),
                    Expanded(child: Text(tons(item['weight_tons']), textAlign: TextAlign.right, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Color(0xFF0F172A)))),
                  ]),
                ),
              ],
            ]),
          ),
        ],
      ],
    ));
  }

  Widget split(Json s) {
    final siblings = records(s['sibling_bilties']);
    return panel(
      'Split across trucks',
      aside: Text('${siblings.length} bilties · ${tons(s['group_weight_tons'])}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: slate)),
      Wrap(spacing: 8, runSpacing: 8, children: [
        for (final b in siblings)
          SizedBox(
            width: 300,
            child: InkWell(
              onTap: b['id'] == s['id'] ? null : () => setState(() => id = text(b['id'], '')),
              borderRadius: BorderRadius.circular(12),
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                decoration: BoxDecoration(
                  color: b['id'] == s['id'] ? const Color(0xFFF8FAFC) : Colors.white,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: b['id'] == s['id'] ? const Color(0xFFCBD5E1) : const Color(0xFFE2E8F0)),
                ),
                child: Row(children: [
                  Container(width: 8, height: 8, decoration: BoxDecoration(color: statusTheme(text(b['status'], '')).bar, shape: BoxShape.circle)),
                  const SizedBox(width: 12),
                  Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(text(b['consignment_number']), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF0F172A))),
                    Text('${text(b['registration_number'], 'Waiting for truck')} · ${tons(b['cargo_weight_tons'])} · ${statusLabel('shipment', b['status'])}', maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: slate)),
                  ])),
                  b['id'] == s['id'] ? const Text('This one', style: TextStyle(fontSize: 10, fontWeight: FontWeight.w600, color: slate)) : const Icon(Icons.chevron_right_rounded, size: 16, color: Color(0xFFCBD5E1)),
                ]),
              ),
            ),
          ),
      ]),
    );
  }

  Widget activity(Json s) {
    final events = records(s['events']);
    final theme = statusTheme(text(s['status'], ''));
    return panel('Shipment activity', events.isEmpty
        ? const Text('No activity recorded yet.', style: TextStyle(fontSize: 14, color: slate))
        : Column(children: [
            for (final (i, e) in events.indexed)
              IntrinsicHeight(
                child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  SizedBox(
                    width: 12,
                    child: Column(children: [
                      const SizedBox(height: 6),
                      Container(width: 11, height: 11, decoration: BoxDecoration(color: i == 0 ? theme.bar : const Color(0xFFCBD5E1), shape: BoxShape.circle)),
                      if (i < events.length - 1) Expanded(child: Container(width: 1, color: const Color(0xFFE2E8F0))),
                    ]),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Padding(
                      padding: EdgeInsets.only(bottom: i < events.length - 1 ? 20 : 0),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Wrap(alignment: WrapAlignment.spaceBetween, spacing: 8, children: [
                          Text(text(e['title'], readable(e['event_type'])), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Color(0xFF0F172A))),
                          Text(dateTime(e['occurred_at']), style: const TextStyle(fontSize: 12, color: Color(0xFF94A3B8))),
                        ]),
                        if (text(e['description'], '').isNotEmpty) Text(text(e['description']), style: const TextStyle(fontSize: 14, color: slate)),
                        if (text(e['location'], '').isNotEmpty)
                          Row(children: [
                            const Icon(Icons.place_outlined, size: 11, color: Color(0xFF94A3B8)),
                            const SizedBox(width: 4),
                            Text(text(e['location']), style: const TextStyle(fontSize: 12, color: Color(0xFF94A3B8))),
                          ]),
                      ]),
                    ),
                  ),
                ]),
              ),
          ]));
  }

  Widget money(Json s) {
    final charges = amount(s['freight_amount']);
    final mode = text(s['payment_mode'], '');
    final status = text(s['status'], '');
    final (pbg, pfg) = mode == 'to_pay'
        ? (const Color(0xFFFFF7ED), const Color(0xFFC2410C))
        : mode == 'paid'
        ? (const Color(0xFFECFDF5), emerald)
        : (const Color(0xFFF1F5F9), const Color(0xFF334155));
    Widget row(String k, Widget v, {bool strong = false}) => Padding(
      padding: const EdgeInsets.symmetric(vertical: 10),
      child: Row(children: [
        Text(k, style: const TextStyle(fontSize: 14, color: slate)),
        const SizedBox(width: 16),
        Expanded(child: Align(alignment: Alignment.centerRight, child: v)),
      ]),
    );
    Widget value(String v, {bool strong = false}) => Text(v.isEmpty ? '—' : v, textAlign: TextAlign.right, style: TextStyle(fontSize: 14, fontWeight: strong ? FontWeight.w700 : FontWeight.w500, color: strong ? const Color(0xFF0F172A) : const Color(0xFF334155)));
    final expected = text(status == 'delivered' ? s['delivered_at'] : s['eta'], '');
    return Container(
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(16), border: Border.all(color: const Color(0xFFE2E8F0))),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 20, 20, 16),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Text('CHARGES', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: slate, letterSpacing: 1)),
              const SizedBox(height: 4),
              Text(charges > 0 ? rs(charges) : 'Not set', style: TextStyle(fontSize: 30, fontWeight: FontWeight.w700, letterSpacing: -.8, color: charges > 0 ? const Color(0xFF0F172A) : const Color(0xFFD97706))),
              if (charges > 0) Text(rupeesInWords(charges), style: const TextStyle(fontSize: 12, color: slate)),
            ]),
          ),
          const Divider(color: Color(0xFFF1F5F9)),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20),
            child: Column(children: [
              row('Payment', Container(
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                decoration: BoxDecoration(color: pbg, borderRadius: BorderRadius.circular(6)),
                child: Text(mode.isEmpty ? '—' : statusLabel('payment', mode), style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: pfg)),
              )),
              const Divider(color: Color(0xFFF1F5F9)),
              row('Weight', value(amount(s['cargo_weight_tons']) > 0 ? tons(s['cargo_weight_tons']) : '')),
              const Divider(color: Color(0xFFF1F5F9)),
              row('Packages', value(s['packages'] == null ? '' : count(s['packages']))),
              const Divider(color: Color(0xFFF1F5F9)),
              row('Pickup', value(text(s['pickup_at'], '').isEmpty ? '' : dateTime(s['pickup_at']))),
              const Divider(color: Color(0xFFF1F5F9)),
              row(status == 'delivered' ? 'Delivered' : 'Expected delivery', value(expected.isEmpty ? '' : dateTime(expected), strong: true)),
            ]),
          ),
          if (mode == 'to_pay' && charges > 0)
            Container(
              color: const Color(0xFFFFF7ED).withValues(alpha: .6),
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
              child: Text('Driver collects ${rs(charges)} at delivery', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: Color(0xFF9A3412))),
            ),
          if (charges <= 0)
            Container(
              color: const Color(0xFFFFFBEB).withValues(alpha: .6),
              padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
              child: const Text('Add the transport charges with Edit, or from the trip page after a truck is assigned.', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: Color(0xFF92400E))),
            ),
        ],
      ),
    );
  }

  Widget truck(Json s) {
    final status = text(s['status'], '');
    final trackable = can('nav.tracking') && s['vehicle_id'] != null && ['assigned', 'in_transit', 'delayed'].contains(status) && widget.onTrack != null;
    return panel('Truck & driver', s['registration_number'] != null
        ? Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(children: [
              Container(width: 44, height: 44, decoration: BoxDecoration(color: const Color(0xFFF1F5F9), borderRadius: BorderRadius.circular(12)), child: const Icon(Icons.local_shipping_outlined, size: 19, color: Color(0xFF475569))),
              const SizedBox(width: 12),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(text(s['registration_number']), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: Color(0xFF0F172A), letterSpacing: .6)),
                Text(s['load_number'] != null ? 'Trip ${text(s['load_number'])}' : 'Truck', style: const TextStyle(fontSize: 12, color: slate)),
              ])),
            ]),
            const SizedBox(height: 12),
            Row(children: [
              Container(width: 44, height: 44, alignment: Alignment.center, decoration: const BoxDecoration(color: Color(0xFFEEF2FF), shape: BoxShape.circle), child: Text(_initials(s['driver_name']), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF4338CA)))),
              const SizedBox(width: 12),
              Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(text(s['driver_name']), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Color(0xFF0F172A))),
                const Text('Driver', style: TextStyle(fontSize: 12, color: slate)),
              ])),
            ]),
            if (trackable) ...[
              const SizedBox(height: 12),
              OutlinedButton.icon(onPressed: widget.onTrack, icon: const Icon(Icons.place_outlined, size: 15), label: const Text('Track on map')),
            ],
          ])
        : Column(children: [
            Container(width: 48, height: 48, decoration: const BoxDecoration(color: Color(0xFFFFFBEB), shape: BoxShape.circle), child: const Icon(Icons.hourglass_empty_rounded, size: 20, color: Color(0xFFD97706))),
            const SizedBox(height: 12),
            const Text('No truck yet', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: Color(0xFF0F172A))),
            const SizedBox(height: 2),
            const Text('Assign a free truck and driver to send this booking.', textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: slate)),
            if (status == 'pending' && can('nav.shipments')) ...[
              const SizedBox(height: 16),
              SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  onPressed: () => step(() => assignTruck(context, api, s)),
                  icon: const Icon(Icons.local_shipping_outlined, size: 15),
                  label: const Text('Assign truck'),
                ),
              ),
            ],
          ]));
  }
}
