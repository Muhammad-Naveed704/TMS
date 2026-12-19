import 'dart:math' as math;

import 'package:fl_chart/fl_chart.dart';
import 'package:flutter_animate_plus/flutter_animate_plus.dart';
import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../core/api.dart';
import '../ui/design.dart';
import 'dashboard.dart';
import 'operations.dart';

class OwnerOverview extends StatefulWidget {
  const OwnerOverview({super.key, required this.api, required this.account, this.onOpen});
  final FleetApi api;
  final FleetAccount account;
  /// Opens another page of the app (by id), e.g. from a dashboard link.
  final ValueChanged<String>? onOpen;
  @override
  State<OwnerOverview> createState() => _OwnerOverviewState();
}

class _OwnerOverviewState extends State<OwnerOverview> {
  int days = 30;
  Future<Json> load() {
    if (widget.account.platform) {
      return widget.api.getObject('/api/platform/overview');
    }
    final end = DateTime.now();
    final start = end.subtract(Duration(days: days - 1));
    return widget.api.getObject('/api/dashboard', {
      'from': isoDate(start),
      'to': isoDate(end),
      'page': '1',
      'pageSize': '5',
    });
  }

  @override
  Widget build(BuildContext context) {
    final isPlatform = widget.account.platform;
    if (!isPlatform) return CompanyDashboard(api: widget.api, account: widget.account, onOpen: widget.onOpen);
    return AsyncBody<Json>(
      load: load,
      reloadKey: days,
      builder: (data, refresh) {
        final current = object(data['current']);
        final shipments = object(data['shipments']);
        final finance = object(data['finance']);
        final fleet = object(data['fleet']);
        final period = object(data['period']);
        final recent = records(data['recentShipments']);
        final trend = records(data[isPlatform ? 'growth' : 'trend']);
        return PageBody(
          storageKey: 'overview',
          onRefresh: refresh,
          children: [
            HeroPanel(
              title: isPlatform ? 'Platform overview' : 'Transport overview',
              caption: isPlatform
                  ? 'Company activity and network health'
                  : '${dateLabel(period['from'])} – ${dateLabel(period['to'])}',
              icon: isPlatform
                  ? Icons.apartment_rounded
                  : Icons.space_dashboard_rounded,
            ),
            if (!isPlatform)
              Align(
                alignment: Alignment.centerLeft,
                child: Wrap(
                  spacing: 7,
                  runSpacing: 4,
                  children: [
                    for (final option in [7, 30, 90])
                      ChoiceChip(
                        label: Text('$option days'),
                        selected: days == option,
                        onSelected: (selected) {
                          if (selected) setState(() => days = option);
                        },
                      ),
                  ],
                ),
              ),
            Metrics(
              isPlatform
                  ? [
                      (
                        title: 'Companies',
                        value: count(data['companies']),
                        icon: Icons.apartment_rounded,
                        featured: true,
                      ),
                      (
                        title: 'Active companies',
                        value: count(data['active_companies']),
                        icon: Icons.verified_rounded,
                        featured: false,
                      ),
                      (
                        title: 'Active users · 7 days',
                        value: count(data['users_active_7d']),
                        icon: Icons.groups_rounded,
                        featured: false,
                      ),
                      (
                        title: 'Shipments · 30 days',
                        value: count(data['shipments_30d']),
                        icon: Icons.inventory_2_rounded,
                        featured: false,
                      ),
                    ]
                  : [
                      (
                        title: 'Transport income',
                        value: pkr(current['revenue'], compact: true),
                        icon: Icons.trending_up_rounded,
                        featured: true,
                      ),
                      (
                        title: 'Operating profit',
                        value: pkr(current['profit'], compact: true),
                        icon: Icons.account_balance_wallet_rounded,
                        featured: false,
                      ),
                      (
                        title: 'Active shipments',
                        value: count(shipments['active_shipments']),
                        icon: Icons.inventory_2_rounded,
                        featured: false,
                      ),
                      (
                        title: 'Trucks on trip',
                        value: count(fleet['on_route']),
                        icon: Icons.local_shipping_rounded,
                        featured: false,
                      ),
                    ],
            ),
            MetricChart(
              title: isPlatform ? 'Company growth' : 'Daily freight income',
              values: trend
                  .map(
                    (row) =>
                        amount(row[isPlatform ? 'companies' : 'revenue'])
                            .toDouble(),
                  )
                  .toList(),
              labels: trend
                  .map((row) => text(row[isPlatform ? 'label' : 'day'], ''))
                  .toList(),
              monetary: !isPlatform,
            ),
            Facts(
              isPlatform
                  ? [
                      ('Registered users', count(data['users'])),
                      ('Fleet vehicles', count(data['vehicles'])),
                      ('Trial companies', count(data['trial_companies'])),
                      ('Suspended', count(data['suspended_companies'])),
                    ]
                  : [
                      ('Operating expenses', pkr(current['expenses'])),
                      ('Receivables', pkr(finance['receivables'])),
                      ('On-time delivery', percent(current['on_time_rate'])),
                      ('Shipments in period', count(current['shipments'])),
                    ],
            ),
            if (!isPlatform && recent.isNotEmpty)
              RecordList(
                title: 'Recent shipments',
                children: recent
                    .map(
                      (row) => shipmentTile(
                        context,
                        widget.api,
                        row,
                        open: widget.account.can('nav.shipments'),
                      ),
                    )
                    .toList(),
              ),
          ],
        );
      },
    );
  }
}

String isoDate(DateTime date) => DateFormat('yyyy-MM-dd').format(date);
String percent(Object? value) => value == null ? '—' : '${amount(value)}%';

/// Page heading card, styled like the web page headers: an icon tile, a bold title and a short line.
class HeroPanel extends StatelessWidget {
  const HeroPanel({super.key, required this.title, required this.caption, required this.icon});
  final String title, caption;
  final IconData icon;
  @override
  Widget build(BuildContext context) =>
      Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(18),
              border: Border.all(color: const Color(0xFFDFE8E4)),
            ),
            child: Row(
              children: [
                Container(
                  width: 48,
                  height: 48,
                  decoration: BoxDecoration(borderRadius: BorderRadius.circular(14), color: mint),
                  child: Icon(icon, size: 23, color: forest),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(title, style: const TextStyle(color: Color(0xFF102D27), fontWeight: FontWeight.w700, fontSize: 22, letterSpacing: -.7)),
                      const SizedBox(height: 3),
                      Text(caption, style: const TextStyle(color: muted, fontSize: 13)),
                    ],
                  ),
                ),
              ],
            ),
          )
          .animate()
          .fadeIn(duration: 300.ms)
          .slideY(begin: 0.04, end: 0, duration: 300.ms);
}

class MetricChart extends StatelessWidget {
  const MetricChart({
    super.key,
    required this.title,
    required this.values,
    required this.labels,
    this.monetary = false,
  });
  final String title;
  final List<double> values;
  final List<String> labels;
  final bool monetary;

  @override
  Widget build(BuildContext context) {
    final peak = values.fold(0.0, math.max);
    final low = values.fold(0.0, math.min);
    final maximum = peak == 0 && low == 0 ? 1.0 : peak * 1.15;
    final minimum = low * 1.15;
    return Surface(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SectionTitle(title),
          const SizedBox(height: 14),
          if (values.isEmpty)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 24),
              child: Text(
                'No figures in this period.',
                style: TextStyle(color: muted),
              ),
            )
          else
            SizedBox(
              height: 215,
              child: LayoutBuilder(
                builder: (context, constraints) {
                  final stride = math.max(
                    1,
                    (values.length / (constraints.maxWidth / 74).clamp(3, 12))
                        .ceil(),
                  );
                  return BarChart(
                    BarChartData(
                      minY: minimum,
                      maxY: maximum,
                      gridData: const FlGridData(
                        show: true,
                        drawVerticalLine: false,
                      ),
                      borderData: FlBorderData(show: false),
                      titlesData: FlTitlesData(
                        topTitles: const AxisTitles(),
                        rightTitles: const AxisTitles(),
                        leftTitles: AxisTitles(
                          sideTitles: SideTitles(
                            showTitles: true,
                            reservedSize: 45,
                            getTitlesWidget: (value, _) => Text(
                              NumberFormat.compact().format(value),
                              style: const TextStyle(
                                fontSize: 10,
                                color: muted,
                              ),
                            ),
                          ),
                        ),
                        bottomTitles: AxisTitles(
                          sideTitles: SideTitles(
                            showTitles: true,
                            reservedSize: 24,
                            getTitlesWidget: (value, _) {
                              final i = value.toInt();
                              return i < 0 ||
                                      i >= labels.length ||
                                      i % stride != 0
                                  ? const SizedBox.shrink()
                                  : Padding(
                                      padding: const EdgeInsets.only(top: 6),
                                      child: Text(
                                        labels[i],
                                        style: const TextStyle(
                                          fontSize: 10,
                                          color: muted,
                                        ),
                                      ),
                                    );
                            },
                          ),
                        ),
                      ),
                      barTouchData: BarTouchData(
                        touchTooltipData: BarTouchTooltipData(
                          getTooltipItem: (group, _, rod, _) => BarTooltipItem(
                            '${labels[group.x]}\n${monetary ? pkr(rod.toY) : count(rod.toY)}',
                            const TextStyle(
                              color: Colors.white,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                      ),
                      barGroups: List.generate(
                        values.length,
                        (i) => BarChartGroupData(
                          x: i,
                          barRods: [
                            BarChartRodData(
                              toY: values[i],
                              color: values[i] == peak && peak > 0
                                  ? forest
                                  : const Color(0xFFE46A40),
                              width:
                                  (constraints.maxWidth / (values.length * 1.8))
                                      .clamp(2.0, 22.0),
                              borderRadius: const BorderRadius.vertical(
                                top: Radius.circular(4),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                    duration: MediaQuery.disableAnimationsOf(context)
                        ? Duration.zero
                        : const Duration(milliseconds: 260),
                  );
                },
              ),
            ),
        ],
      ),
    );
  }
}

class RecordList extends StatelessWidget {
  const RecordList({super.key, required this.title, required this.children});
  final String title;
  final List<Widget> children;
  @override
  Widget build(BuildContext context) => Surface(
    padding: EdgeInsets.zero,
    child: ClipRRect(
      borderRadius: BorderRadius.circular(19),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 14, 16, 12),
            child: SectionTitle(title),
          ),
          if (children.isEmpty)
            const Padding(
              padding: EdgeInsets.fromLTRB(16, 4, 16, 18),
              child: Text(
                'No records to show.',
                style: TextStyle(color: muted),
              ),
            ),
          for (final child in children) ...[
            const Divider(height: 1, color: line),
            child,
          ],
        ],
      ),
    ),
  );
}
