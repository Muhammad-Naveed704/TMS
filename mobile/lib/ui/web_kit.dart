import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../core/api.dart';
import 'design.dart';

// Building blocks that match the web pages (crm-resource-page.tsx and friends).

const webInk = Color(0xFF102D27);
const webLabel = Color(0xFF89A099);
const webBody = Color(0xFF46675E);
const webDivider = Color(0xFFEDF2EF);
const slate900 = Color(0xFF0F172A);
const slate700 = Color(0xFF334155);
const slate500 = Color(0xFF64748B);
const slate400 = Color(0xFF94A3B8);
const slate200 = Color(0xFFE2E8F0);
const slate100 = Color(0xFFF1F5F9);
const slate50 = Color(0xFFF8FAFC);

final _money = NumberFormat.currency(
  locale: 'en_PK',
  symbol: 'Rs ',
  decimalDigits: 0,
);
String money(Object? value) => _money.format(amount(value));

String day(Object? value) {
  final raw = text(value, '');
  if (raw.isEmpty) return '—';
  final d = DateTime.tryParse(raw.length >= 10 ? raw.substring(0, 10) : raw);
  return d == null ? '—' : DateFormat('dd MMM yyyy').format(d);
}

int? daysUntil(Object? iso) {
  final raw = text(iso, '');
  if (raw.length < 10) return null;
  final d = DateTime.tryParse(raw.substring(0, 10));
  if (d == null) return null;
  final now = DateTime.now();
  return DateTime.utc(
    d.year,
    d.month,
    d.day,
  ).difference(DateTime.utc(now.year, now.month, now.day)).inDays;
}

String initials(Object? name) {
  final parts = text(
    name,
    '?',
  ).trim().split(RegExp(r'\s+')).where((p) => p.isNotEmpty).take(2);
  final out = parts.map((p) => p[0].toUpperCase()).join();
  return out.isEmpty ? '?' : out;
}

const labelStyle = TextStyle(
  fontSize: 11,
  fontWeight: FontWeight.w600,
  color: webLabel,
  letterSpacing: .8,
);

/// White card with the web border and radius.
class WebCard extends StatelessWidget {
  const WebCard({
    super.key,
    required this.child,
    this.padding = EdgeInsets.zero,
    this.color = Colors.white,
    this.borderColor = line,
    this.radius = 16,
    this.gradient,
  });
  final Widget child;
  final EdgeInsetsGeometry padding;
  final Color color;
  final Color borderColor;
  final double radius;
  final Gradient? gradient;
  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      clipBehavior: Clip.antiAlias,
      padding: padding,
      decoration: BoxDecoration(
        color: gradient == null
            ? (dark && color == Colors.white
                  ? Theme.of(context).colorScheme.surface
                  : color)
            : null,
        gradient: gradient,
        borderRadius: BorderRadius.circular(radius),
        border: Border.all(
          color: dark && borderColor == line
              ? Theme.of(context).colorScheme.outline
              : borderColor,
        ),
      ),
      child: child,
    );
  }
}

class IconTile extends StatelessWidget {
  const IconTile(
    this.icon, {
    super.key,
    this.size = 44,
    this.bg = const Color(0xFFE8F5F1),
    this.fg = forest,
    this.radius = 12,
  });
  final IconData icon;
  final double size;
  final Color bg;
  final Color fg;
  final double radius;
  @override
  Widget build(BuildContext context) => Container(
    width: size,
    height: size,
    decoration: BoxDecoration(
      color: bg,
      borderRadius: BorderRadius.circular(radius),
    ),
    child: Icon(icon, size: size * .45, color: fg),
  );
}

/// Page title row: icon tile, title, description and buttons on the right.
class WebHeader extends StatelessWidget {
  const WebHeader({
    super.key,
    required this.title,
    required this.description,
    this.icon,
    this.actions = const [],
  });
  final String title;
  final String description;
  final IconData? icon;
  final List<Widget> actions;
  @override
  Widget build(BuildContext context) => Wrap(
    alignment: WrapAlignment.spaceBetween,
    crossAxisAlignment: WrapCrossAlignment.center,
    spacing: 16,
    runSpacing: 14,
    children: [
      Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            IconTile(icon!, radius: 16),
            const SizedBox(width: 12),
          ],
          Flexible(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  title,
                  style: TextStyle(
                    fontSize: 24,
                    fontWeight: FontWeight.w700,
                    color: Theme.of(context).colorScheme.onSurface,
                    letterSpacing: -.8,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  description,
                  style: const TextStyle(fontSize: 14, color: muted),
                ),
              ],
            ),
          ),
        ],
      ),
      if (actions.isNotEmpty)
        Wrap(spacing: 8, runSpacing: 8, children: actions),
    ],
  );
}

/// The small icon buttons used in table rows.
class RowIcon extends StatelessWidget {
  const RowIcon(
    this.icon,
    this.tooltip,
    this.onTap, {
    super.key,
    this.danger = false,
    this.bordered = false,
  });
  final IconData icon;
  final String tooltip;
  final VoidCallback? onTap;
  final bool danger;
  final bool bordered;
  @override
  Widget build(BuildContext context) => Tooltip(
    message: tooltip,
    child: InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(10),
      hoverColor: danger ? const Color(0xFFFFF1F2) : const Color(0xFFE9F5F1),
      child: Container(
        width: bordered ? 36 : 32,
        height: bordered ? 36 : 32,
        decoration: bordered
            ? BoxDecoration(
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: line),
                color: Colors.white,
              )
            : null,
        child: Icon(
          icon,
          size: 15,
          color: danger ? const Color(0xFF9AA9A5) : const Color(0xFF5F7E75),
        ),
      ),
    ),
  );
}

/// Small outlined text button for row actions ("Mark sent", "Receive payment").
class RowTextButton extends StatelessWidget {
  const RowTextButton(
    this.label,
    this.icon,
    this.onTap, {
    super.key,
    this.color = forest,
    this.border = line,
  });
  final String label;
  final IconData icon;
  final VoidCallback? onTap;
  final Color color;
  final Color border;
  @override
  Widget build(BuildContext context) => InkWell(
    onTap: onTap,
    borderRadius: BorderRadius.circular(10),
    child: Container(
      height: 32,
      padding: const EdgeInsets.symmetric(horizontal: 8),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: border),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 13, color: color),
          const SizedBox(width: 4),
          Text(
            label,
            style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w600,
              color: color,
            ),
          ),
        ],
      ),
    ),
  );
}

class WebColumn {
  const WebColumn(this.label, this.cell, {this.flex = 10, this.mobile = true});
  final String label;
  final Widget Function(Json row) cell;
  final int flex;

  /// Shown in the two-column grid of the phone card.
  final bool mobile;
}

/// A list page like the web CRM pages: search, status filter, refresh, entry count,
/// table on wide screens and cards on narrow ones, infinite scroll and a footer.
class ResourceList extends StatefulWidget {
  const ResourceList({
    super.key,
    required this.api,
    required this.path,
    required this.item,
    required this.columns,
    required this.searchHint,
    this.statuses = const {},
    this.allLabel = 'All statuses',
    this.actions,
    this.onOpen,
    this.header,
    this.above,
    this.mobileCard,
    this.reloadKey,
    this.tableWidth = 1180,
    this.actionsWidth = 150,
    this.initialStatus = '',
    this.params = const {},
  });
  final FleetApi api;
  final String path;
  final String item;
  final List<WebColumn> columns;
  final String searchHint;
  final Map<String, String> statuses;
  final String allLabel;
  final Widget Function(Json row)? actions;
  final ValueChanged<Json>? onOpen;
  final Widget? header;

  /// Shown between the header and the list card (stat tiles).
  final Widget Function(Json result)? above;
  final Widget Function(Json row)? mobileCard;
  final Object? reloadKey;
  final double tableWidth;
  final double actionsWidth;
  final String initialStatus;
  final Map<String, String> params;
  @override
  State<ResourceList> createState() => ResourceListState();
}

class ResourceListState extends State<ResourceList> {
  static const pageSize = 50;
  final query = TextEditingController();
  final scroll = ScrollController();
  late String status = widget.initialStatus;
  List<Json> rows = [];
  Json result = {};
  int total = 0;
  bool ready = false, loading = true, loadingMore = false;
  Timer? debounce;
  int ticket = 0;

  @override
  void initState() {
    super.initState();
    scroll.addListener(() {
      if (scroll.hasClients && scroll.position.extentAfter < 120) {
        unawaited(loadMore());
      }
    });
    unawaited(load());
  }

  @override
  void didUpdateWidget(covariant ResourceList oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.reloadKey != widget.reloadKey) unawaited(load());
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
    'pageSize': '$pageSize',
    ...widget.params,
    if (query.text.trim().isNotEmpty) 'q': query.text.trim(),
    if (status.isNotEmpty) 'status': status,
  };

  Future<void> load() async {
    final mine = ++ticket;
    if (mounted) setState(() => loading = true);
    try {
      final data = await widget.api.getObject(widget.path, params(1));
      if (!mounted || mine != ticket) return;
      setState(() {
        result = data;
        rows = records(data['rows']);
        total = amount(data['total']).toInt();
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
      final data = await widget.api.getObject(
        widget.path,
        params(rows.length ~/ pageSize + 1),
      );
      if (!mounted || mine != ticket) return;
      final ids = rows.map((r) => r['id']).toSet();
      setState(() {
        rows = [
          ...rows,
          ...records(data['rows']).where((r) => !ids.contains(r['id'])),
        ];
        total = amount(data['total']).toInt();
      });
    } catch (failure) {
      if (mounted) notify(context, failure.toString());
    } finally {
      if (mounted) setState(() => loadingMore = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (!ready) {
      return const Center(child: CircularProgressIndicator.adaptive());
    }
    return LayoutBuilder(
      builder: (context, box) {
        final width = box.maxWidth;
        final pad = width >= 1024 ? 24.0 : 16.0;
        final table = width >= widget.tableWidth;
        final wideBar = width >= 760;
        final searchField = TextField(
          controller: query,
          onChanged: (_) {
            setState(() => loading = true);
            debounce?.cancel();
            debounce = Timer(const Duration(milliseconds: 220), load);
          },
          decoration: InputDecoration(
            hintText: widget.searchHint,
            fillColor: Theme.of(context).brightness == Brightness.dark
                ? const Color(0xFF222E2A)
                : soft,
            prefixIcon: loading
                ? const Padding(
                    padding: EdgeInsets.all(14),
                    child: SizedBox.square(
                      dimension: 14,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    ),
                  )
                : const Icon(
                    Icons.search_rounded,
                    size: 18,
                    color: Color(0xFF8BA099),
                  ),
          ),
        );
        final controls = [
          if (widget.statuses.isNotEmpty)
            SizedBox(
              width: wideBar ? 190 : null,
              child: DropdownButtonFormField<String>(
                initialValue: status,
                isExpanded: true,
                decoration: const InputDecoration(
                  contentPadding: EdgeInsets.symmetric(
                    horizontal: 12,
                    vertical: 12,
                  ),
                ),
                items: [
                  DropdownMenuItem(
                    value: '',
                    child: Text(
                      widget.allLabel,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                  for (final e in widget.statuses.entries)
                    DropdownMenuItem(
                      value: e.key,
                      child: Text(e.value, overflow: TextOverflow.ellipsis),
                    ),
                ],
                onChanged: (v) {
                  setState(() => status = v ?? '');
                  unawaited(load());
                },
              ),
            ),
          Tooltip(
            message: 'Refresh',
            child: OutlinedButton(
              onPressed: load,
              style: OutlinedButton.styleFrom(
                fixedSize: const Size(46, 46),
                minimumSize: const Size(46, 46),
                padding: EdgeInsets.zero,
              ),
              child: const Icon(Icons.refresh_rounded, size: 17),
            ),
          ),
          Container(
            height: 46,
            padding: const EdgeInsets.symmetric(horizontal: 12),
            decoration: BoxDecoration(
              color: const Color(0xFFEEF7F4),
              borderRadius: BorderRadius.circular(12),
            ),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                const Icon(Icons.storage_rounded, size: 15, color: forest),
                const SizedBox(width: 8),
                Text(
                  '${NumberFormat.decimalPattern('en_PK').format(total)} entries',
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w700,
                    color: forest,
                  ),
                ),
              ],
            ),
          ),
        ];
        return ListView(
          padding: EdgeInsets.fromLTRB(pad, width >= 1024 ? 28 : 16, pad, 24),
          children: [
            ?widget.header,
            const SizedBox(height: 24),
            if (widget.above != null) ...[
              widget.above!(result),
              const SizedBox(height: 20),
            ],
            WebCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Padding(
                    padding: EdgeInsets.all(width >= 600 ? 16 : 12),
                    child: wideBar
                        ? Row(
                            children: [
                              Expanded(child: searchField),
                              for (final c in controls) ...[
                                const SizedBox(width: 12),
                                c,
                              ],
                            ],
                          )
                        : Column(
                            crossAxisAlignment: CrossAxisAlignment.stretch,
                            children: [
                              searchField,
                              const SizedBox(height: 8),
                              Row(
                                children: [
                                  if (widget.statuses.isNotEmpty)
                                    Expanded(child: controls.first),
                                  for (final c in controls.skip(
                                    widget.statuses.isNotEmpty ? 1 : 0,
                                  )) ...[const SizedBox(width: 8), c],
                                ],
                              ),
                            ],
                          ),
                  ),
                  Divider(color: Theme.of(context).colorScheme.outline),
                  ConstrainedBox(
                    constraints: BoxConstraints(
                      maxHeight: math.max(
                        320,
                        MediaQuery.sizeOf(context).height * .65,
                      ),
                    ),
                    child: table ? tableView() : cardView(),
                  ),
                  Divider(color: Theme.of(context).colorScheme.outline),
                  Padding(
                    padding: const EdgeInsets.symmetric(
                      horizontal: 16,
                      vertical: 12,
                    ),
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(
                            'Showing ${rows.length} of $total',
                            style: const TextStyle(fontSize: 12, color: muted),
                          ),
                        ),
                        Text(
                          loading
                              ? 'Loading'
                              : loadingMore
                              ? 'Loading more'
                              : rows.length < total
                              ? 'Scroll to load more'
                              : 'All entries loaded',
                          style: const TextStyle(
                            fontSize: 12,
                            color: muted,
                            fontWeight: FontWeight.w500,
                          ),
                        ),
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

  Widget empty() => Padding(
    padding: const EdgeInsets.symmetric(vertical: 56, horizontal: 20),
    child: Column(
      children: [
        const Icon(Icons.storage_rounded, size: 28, color: Color(0xFFA8BAB5)),
        const SizedBox(height: 12),
        const Text(
          'Nothing found',
          style: TextStyle(
            fontWeight: FontWeight.w700,
            color: Color(0xFF54736B),
          ),
        ),
        const SizedBox(height: 4),
        Text(
          'Add a new ${widget.item} or change your search.',
          textAlign: TextAlign.center,
          style: const TextStyle(fontSize: 14, color: Color(0xFF91A49F)),
        ),
      ],
    ),
  );

  Widget footerRow() => Padding(
    padding: const EdgeInsets.all(12),
    child: Center(
      child: Text(
        loadingMore ? 'Loading more' : 'Loading',
        style: const TextStyle(
          fontSize: 12,
          color: muted,
          fontWeight: FontWeight.w600,
        ),
      ),
    ),
  );

  Widget tableView() {
    final cols = widget.columns;
    Widget cell(int i, Widget child) => Expanded(
      flex: cols[i].flex,
      child: Padding(
        padding: EdgeInsets.only(left: i == 0 ? 20 : 12, right: 12),
        child: child,
      ),
    );
    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          color: Theme.of(context).brightness == Brightness.dark
              ? const Color(0xFF23302C)
              : soft,
          padding: const EdgeInsets.symmetric(vertical: 14),
          child: Row(
            children: [
              for (final (i, c) in cols.indexed)
                cell(
                  i,
                  Text(
                    c.label.toUpperCase(),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: labelStyle,
                  ),
                ),
              if (widget.actions != null)
                SizedBox(
                  width: widget.actionsWidth,
                  child: const Padding(
                    padding: EdgeInsets.only(right: 20),
                    child: Text(
                      'ACTIONS',
                      textAlign: TextAlign.right,
                      style: labelStyle,
                    ),
                  ),
                ),
            ],
          ),
        ),
        Flexible(
          child: rows.isEmpty
              ? (loading ? footerRow() : empty())
              : ListView.separated(
                  controller: scroll,
                  shrinkWrap: true,
                  itemCount: rows.length + (loadingMore ? 1 : 0),
                  separatorBuilder: (_, _) => const Divider(color: webDivider),
                  itemBuilder: (context, index) {
                    if (index == rows.length) return footerRow();
                    final row = rows[index];
                    return InkWell(
                      onTap: widget.onOpen == null
                          ? null
                          : () => widget.onOpen!(row),
                      hoverColor:
                          Theme.of(context).brightness == Brightness.dark
                          ? const Color(0xFF26342F)
                          : const Color(0xFFF4F9F7),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        child: Row(
                          children: [
                            for (final (i, c) in cols.indexed)
                              cell(
                                i,
                                DefaultTextStyle.merge(
                                  style: TextStyle(
                                    fontSize: 13,
                                    fontWeight: FontWeight.w600,
                                    color: Theme.of(context)
                                        .colorScheme
                                        .onSurface,
                                  ),
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  child: c.cell(row),
                                ),
                              ),
                            if (widget.actions != null)
                              SizedBox(
                                width: widget.actionsWidth,
                                child: Padding(
                                  padding: const EdgeInsets.only(right: 16),
                                  child: Align(
                                    alignment: Alignment.centerRight,
                                    child: FittedBox(
                                      fit: BoxFit.scaleDown,
                                      child: widget.actions!(row),
                                    ),
                                  ),
                                ),
                              ),
                          ],
                        ),
                      ),
                    );
                  },
                ),
        ),
      ],
    );
  }

  Widget cardView() {
    if (rows.isEmpty) return loading ? footerRow() : empty();
    return ListView.separated(
      controller: scroll,
      shrinkWrap: true,
      padding: const EdgeInsets.all(12),
      itemCount: rows.length + (loadingMore ? 1 : 0),
      separatorBuilder: (_, _) => const SizedBox(height: 8),
      itemBuilder: (context, index) {
        if (index == rows.length) return footerRow();
        final row = rows[index];
        final cols = widget.columns.where((c) => c.mobile).toList();
        return InkWell(
          onTap: widget.onOpen == null ? null : () => widget.onOpen!(row),
          borderRadius: BorderRadius.circular(12),
          child: Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: const Color(0xFFE4EDE8)),
            ),
            child:
                widget.mobileCard?.call(row) ??
                Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    LayoutBuilder(
                      builder: (context, b) {
                        final w = (b.maxWidth - 12) / 2;
                        return Wrap(
                          spacing: 12,
                          runSpacing: 12,
                          children: [
                            for (final c in cols)
                              SizedBox(
                                width: w,
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      c.label.toUpperCase(),
                                      style: const TextStyle(
                                        fontSize: 10,
                                        fontWeight: FontWeight.w700,
                                        color: webLabel,
                                        letterSpacing: .5,
                                      ),
                                    ),
                                    const SizedBox(height: 4),
                                    DefaultTextStyle.merge(
                                      style: const TextStyle(
                                        fontSize: 12,
                                        fontWeight: FontWeight.w600,
                                        color: Color(0xFF31584F),
                                      ),
                                      child: c.cell(row),
                                    ),
                                  ],
                                ),
                              ),
                          ],
                        );
                      },
                    ),
                    if (widget.actions != null) ...[
                      const SizedBox(height: 12),
                      const Divider(color: webDivider),
                      const SizedBox(height: 8),
                      Align(
                        alignment: Alignment.centerRight,
                        child: SingleChildScrollView(
                          scrollDirection: Axis.horizontal,
                          child: widget.actions!(row),
                        ),
                      ),
                    ],
                  ],
                ),
          ),
        );
      },
    );
  }
}

/// Dark green banner used at the top of the vehicle and driver pages.
class HeroBanner extends StatelessWidget {
  const HeroBanner({
    super.key,
    required this.leading,
    required this.title,
    this.above,
    this.chips = const [],
    this.actions = const [],
    this.watermark = Icons.local_shipping_outlined,
  });
  final Widget leading;
  final String title;
  final Widget? above;
  final List<Widget> chips;
  final List<Widget> actions;
  final IconData watermark;
  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final wide = box.maxWidth >= 760;
      final info = Row(
        children: [
          leading,
          const SizedBox(width: 20),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                ?above,
                const SizedBox(height: 6),
                Text(
                  title,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(
                    fontSize: 24,
                    fontWeight: FontWeight.w700,
                    color: Colors.white,
                    letterSpacing: -.5,
                  ),
                ),
                const SizedBox(height: 8),
                Wrap(spacing: 8, runSpacing: 6, children: chips),
              ],
            ),
          ),
        ],
      );
      return Container(
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(16),
          gradient: const LinearGradient(
            begin: Alignment.topLeft,
            end: Alignment.bottomRight,
            colors: [forest, Color(0xFF0D4A40), Color(0xFF0A352E)],
          ),
          boxShadow: const [
            BoxShadow(
              color: Color(0x400F5448),
              blurRadius: 40,
              offset: Offset(0, 10),
            ),
          ],
        ),
        child: Stack(
          children: [
            Positioned(
              right: -24,
              bottom: -48,
              child: Icon(
                watermark,
                size: 220,
                color: Colors.white.withValues(alpha: .06),
              ),
            ),
            Padding(
              padding: EdgeInsets.all(wide ? 28 : 20),
              child: wide
                  ? Row(
                      children: [
                        Expanded(child: info),
                        const SizedBox(width: 16),
                        Wrap(spacing: 8, children: actions),
                      ],
                    )
                  : Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        info,
                        const SizedBox(height: 20),
                        Wrap(spacing: 8, runSpacing: 8, children: actions),
                      ],
                    ),
            ),
          ],
        ),
      );
    },
  );
}

/// Pill on the dark banner.
class HeroChip extends StatelessWidget {
  const HeroChip(this.label, {super.key, this.warning = false, this.icon});
  final String label;
  final bool warning;
  final IconData? icon;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
    decoration: BoxDecoration(
      color: warning
          ? const Color(0x33FBBF24)
          : Colors.white.withValues(alpha: .1),
      borderRadius: BorderRadius.circular(20),
    ),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (icon != null || warning) ...[
          Icon(
            icon ?? Icons.warning_amber_rounded,
            size: 12,
            color: warning ? const Color(0xFFFDE68A) : Colors.white70,
          ),
          const SizedBox(width: 4),
        ],
        Text(
          label,
          style: TextStyle(
            fontSize: 12,
            fontWeight: FontWeight.w600,
            color: warning
                ? const Color(0xFFFDE68A)
                : Colors.white.withValues(alpha: .8),
          ),
        ),
      ],
    ),
  );
}

/// White primary / translucent buttons on the dark banner.
Widget heroButton(
  String label,
  IconData icon,
  VoidCallback? onTap, {
  bool primary = true,
}) => primary
    ? FilledButton.icon(
        onPressed: onTap,
        style: FilledButton.styleFrom(
          backgroundColor: Colors.white,
          foregroundColor: forest,
          minimumSize: const Size(0, 44),
          textStyle: const TextStyle(
            fontFamily: fontFamily,
            fontWeight: FontWeight.w700,
            fontSize: 14,
          ),
        ),
        icon: Icon(icon, size: 15),
        label: Text(label),
      )
    : FilledButton.icon(
        onPressed: onTap,
        style: FilledButton.styleFrom(
          backgroundColor: Colors.white.withValues(alpha: .1),
          foregroundColor: Colors.white,
          minimumSize: const Size(0, 44),
          side: BorderSide(color: Colors.white.withValues(alpha: .15)),
          textStyle: const TextStyle(
            fontFamily: fontFamily,
            fontWeight: FontWeight.w600,
            fontSize: 14,
          ),
        ),
        icon: Icon(icon, size: 15),
        label: Text(label),
      );

Widget heroIconButton(IconData icon, String tooltip, VoidCallback? onTap) =>
    Tooltip(
      message: tooltip,
      child: SizedBox.square(
        dimension: 44,
        child: FilledButton(
          onPressed: onTap,
          style: FilledButton.styleFrom(
            padding: EdgeInsets.zero,
            backgroundColor: Colors.white.withValues(alpha: .1),
            foregroundColor: Colors.white.withValues(alpha: .8),
            side: BorderSide(color: Colors.white.withValues(alpha: .15)),
          ),
          child: Icon(icon, size: 16),
        ),
      ),
    );

/// Circle that fills like the web conic gradient ring.
class Ring extends StatelessWidget {
  const Ring({
    super.key,
    required this.percent,
    required this.color,
    required this.child,
    this.size = 64,
    this.track = const Color(0xFFEDF3F1),
  });
  final double percent;
  final Color color;
  final Widget child;
  final double size;
  final Color track;
  @override
  Widget build(BuildContext context) => SizedBox.square(
    dimension: size,
    child: CustomPaint(
      painter: _RingPainter(percent.clamp(0, 100) / 100, color, track),
      child: Center(child: child),
    ),
  );
}

class _RingPainter extends CustomPainter {
  _RingPainter(this.value, this.color, this.track);
  final double value;
  final Color color;
  final Color track;
  @override
  void paint(Canvas canvas, Size size) {
    final stroke = size.width * .125;
    final rect = Rect.fromLTWH(
      stroke / 2,
      stroke / 2,
      size.width - stroke,
      size.height - stroke,
    );
    canvas.drawArc(
      rect,
      0,
      math.pi * 2,
      false,
      Paint()
        ..color = track
        ..style = PaintingStyle.stroke
        ..strokeWidth = stroke,
    );
    if (value > 0) {
      canvas.drawArc(
        rect,
        -math.pi / 2,
        math.pi * 2 * value,
        false,
        Paint()
          ..color = color
          ..style = PaintingStyle.stroke
          ..strokeWidth = stroke,
      );
    }
  }

  @override
  bool shouldRepaint(covariant _RingPainter old) =>
      old.value != value || old.color != color;
}

/// Stat card: icon tile (or any leading), uppercase label, value and a note.
class StatTile extends StatelessWidget {
  const StatTile({
    super.key,
    required this.label,
    required this.value,
    this.sub,
    this.icon,
    this.leading,
    this.bg = const Color(0xFFE8F5F1),
    this.fg = forest,
    this.valueColor = webInk,
    this.onTap,
    this.selected = false,
  });
  final String label;
  final String value;
  final String? sub;
  final IconData? icon;
  final Widget? leading;
  final Color bg;
  final Color fg;
  final Color valueColor;
  final VoidCallback? onTap;
  final bool selected;
  @override
  Widget build(BuildContext context) => InkWell(
    onTap: onTap,
    borderRadius: BorderRadius.circular(16),
    child: Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        color: Colors.white,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(
          color: selected ? forest : line,
          width: selected ? 2 : 1,
        ),
      ),
      child: Row(
        children: [
          leading ??
              IconTile(icon ?? Icons.circle_outlined, size: 48, bg: bg, fg: fg),
          const SizedBox(width: 14),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  label.toUpperCase(),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: labelStyle,
                ),
                const SizedBox(height: 4),
                FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text(
                    value,
                    style: TextStyle(
                      fontSize: 20,
                      fontWeight: FontWeight.w700,
                      color: valueColor,
                      letterSpacing: -.4,
                    ),
                  ),
                ),
                if (sub != null)
                  Text(
                    sub!,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 12,
                      color: Color(0xFF91A49F),
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    ),
  );
}

/// Lays children out in equal columns that drop to fewer on smaller screens.
class ResponsiveGrid extends StatelessWidget {
  const ResponsiveGrid({
    super.key,
    required this.children,
    this.minWidth = 240,
    this.maxColumns = 4,
    this.spacing = 16,
  });
  final List<Widget> children;
  final double minWidth;
  final int maxColumns;
  final double spacing;
  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final columns = math.max(
        1,
        math.min(
          maxColumns,
          ((box.maxWidth + spacing) / (minWidth + spacing)).floor(),
        ),
      );
      final w = (box.maxWidth - spacing * (columns - 1)) / columns;
      return Wrap(
        spacing: spacing,
        runSpacing: spacing,
        children: [for (final c in children) SizedBox(width: w, child: c)],
      );
    },
  );
}

/// Section card with an icon tile, title and hint.
class InfoSection extends StatelessWidget {
  const InfoSection({
    super.key,
    required this.title,
    required this.child,
    this.hint,
    this.icon,
    this.aside,
    this.padding = const EdgeInsets.all(20),
  });
  final String title;
  final String? hint;
  final IconData? icon;
  final Widget child;
  final Widget? aside;
  final EdgeInsetsGeometry padding;
  @override
  Widget build(BuildContext context) => WebCard(
    padding: padding,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            if (icon != null) ...[
              IconTile(icon!, size: 40),
              const SizedBox(width: 12),
            ],
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    style: const TextStyle(
                      fontSize: 15,
                      fontWeight: FontWeight.w700,
                      color: webInk,
                    ),
                  ),
                  if (hint != null)
                    Text(
                      hint!,
                      style: const TextStyle(fontSize: 12, color: muted),
                    ),
                ],
              ),
            ),
            ?aside,
          ],
        ),
        const SizedBox(height: 16),
        child,
      ],
    ),
  );
}

/// Panel with an uppercase grey heading and a divider (shipment / invoice pages).
class PanelCard extends StatelessWidget {
  const PanelCard({
    super.key,
    required this.title,
    required this.child,
    this.aside,
    this.padding = const EdgeInsets.all(20),
    this.upper = false,
  });
  final String title;
  final Widget child;
  final Widget? aside;
  final EdgeInsetsGeometry padding;
  final bool upper;
  @override
  Widget build(BuildContext context) => WebCard(
    borderColor: slate200,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  upper ? title.toUpperCase() : title,
                  style: upper
                      ? const TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: slate500,
                          letterSpacing: 1,
                        )
                      : const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w600,
                          color: slate900,
                        ),
                ),
              ),
              ?aside,
            ],
          ),
        ),
        const Divider(color: slate100),
        Padding(padding: padding, child: child),
      ],
    ),
  );
}

/// Grey info tile: icon, small label and a bold value.
class InfoTile extends StatelessWidget {
  const InfoTile(
    this.label,
    this.value, {
    super.key,
    this.icon,
    this.valueColor = const Color(0xFF31584F),
    this.trailing,
  });
  final String label;
  final String value;
  final IconData? icon;
  final Color valueColor;
  final Widget? trailing;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(14),
    decoration: BoxDecoration(
      color: const Color(0xFFF8FBFA),
      borderRadius: BorderRadius.circular(12),
      border: Border.all(color: const Color(0xFFE6EEEB)),
    ),
    child: Row(
      children: [
        if (icon != null) ...[
          Icon(icon, size: 16, color: forest),
          const SizedBox(width: 12),
        ],
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                label.toUpperCase(),
                style: const TextStyle(
                  fontSize: 10,
                  fontWeight: FontWeight.w600,
                  color: webLabel,
                  letterSpacing: .8,
                ),
              ),
              const SizedBox(height: 2),
              Text(
                value.isEmpty ? '—' : value,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w700,
                  color: valueColor,
                ),
              ),
            ],
          ),
        ),
        ?trailing,
      ],
    ),
  );
}

/// "Expired" / "12 days left" chip for a due date.
class DueChip extends StatelessWidget {
  const DueChip(this.iso, {super.key});
  final Object? iso;
  @override
  Widget build(BuildContext context) {
    final d = daysUntil(iso);
    if (d == null) return const SizedBox.shrink();
    final (label, bg, fg) = d < 0
        ? (
            'Expired ${-d}d ago',
            const Color(0xFFFFF1F2),
            const Color(0xFFBE123C),
          )
        : d <= 30
        ? (
            d == 0 ? 'Due today' : '$d days left',
            const Color(0xFFFFFBEB),
            amberInk,
          )
        : ('$d days left', const Color(0xFFECFDF5), emerald);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        label,
        style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: fg),
      ),
    );
  }
}

/// Thin progress bar with a percent label.
class MiniBar extends StatelessWidget {
  const MiniBar({
    super.key,
    required this.percent,
    this.color = forest,
    this.width,
    this.showLabel = true,
    this.labelColor = const Color(0xFF54736B),
  });
  final double percent;
  final Color color;
  final double? width;
  final bool showLabel;
  final Color labelColor;
  @override
  Widget build(BuildContext context) {
    final bar = ClipRRect(
      borderRadius: BorderRadius.circular(4),
      child: LinearProgressIndicator(
        value: percent.clamp(0, 100) / 100,
        minHeight: 6,
        color: color,
        backgroundColor: const Color(0xFFEDF3F1),
      ),
    );
    return Row(
      mainAxisSize: width == null ? MainAxisSize.max : MainAxisSize.min,
      children: [
        if (width == null)
          Expanded(child: bar)
        else
          SizedBox(width: width, child: bar),
        if (showLabel) ...[
          const SizedBox(width: 8),
          Text(
            '${percent.round()}%',
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: labelColor,
            ),
          ),
        ],
      ],
    );
  }
}

/// Opens a page with the shell-style app bar.
Future<T?> pushPage<T>(BuildContext context, String title, Widget body) =>
    Navigator.of(context).push<T>(
      MaterialPageRoute(
        builder: (_) => Scaffold(
          appBar: AppBar(title: Text(title)),
          body: SafeArea(top: false, child: body),
        ),
      ),
    );

/// Wide / narrow two-column layout with a side panel (web: grid xl:grid-cols-[1fr_380px]).
class SplitLayout extends StatelessWidget {
  const SplitLayout({
    super.key,
    required this.main,
    required this.side,
    this.sideWidth = 380,
    this.breakpoint = 1180,
    this.sideFirst = false,
  });
  final List<Widget> main;
  final List<Widget> side;
  final double sideWidth;
  final double breakpoint;
  final bool sideFirst;
  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      Widget column(List<Widget> items) => Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final (i, w) in items.indexed) ...[
            if (i > 0) const SizedBox(height: 20),
            w,
          ],
        ],
      );
      if (box.maxWidth >= breakpoint) {
        return Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Expanded(child: column(main)),
            const SizedBox(width: 20),
            SizedBox(width: sideWidth, child: column(side)),
          ],
        );
      }
      return column(sideFirst ? [...side, ...main] : [...main, ...side]);
    },
  );
}

/// Scrollable page body with web paddings.
class WebPage extends StatelessWidget {
  const WebPage({super.key, required this.children, this.onRefresh});
  final List<Widget> children;
  final Future<void> Function()? onRefresh;
  @override
  Widget build(BuildContext context) {
    final list = LayoutBuilder(
      builder: (context, box) {
        final pad = box.maxWidth >= 1024 ? 24.0 : 16.0;
        return ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: EdgeInsets.fromLTRB(pad, 20, pad, 28),
          children: [
            for (final (i, w) in children.indexed) ...[
              if (i > 0) const SizedBox(height: 20),
              w,
            ],
          ],
        );
      },
    );
    return onRefresh == null
        ? list
        : RefreshIndicator(onRefresh: onRefresh!, child: list);
  }
}

const _activityLabels = {
  'invoice.created': 'Invoice created',
  'invoice.updated': 'Invoice updated',
  'invoice.sent': 'Invoice marked as sent',
  'invoice.paid': 'Invoice paid',
  'invoice.void': 'Invoice cancelled',
  'invoice.payment_received': 'Payment received',
  'invoice.payment_removed': 'Payment removed',
  'shipment.created': 'Booking created',
  'shipment.updated': 'Booking updated',
  'shipment.cancelled': 'Booking cancelled',
  'shipment.assigned': 'Truck assigned',
  'shipment.added_to_load': 'Added to trip',
  'shipment.in_transit': 'Trip started',
  'shipment.delivered': 'Delivery completed',
  'shipment.charges_updated': 'Transport charges updated',
  'expense.created': 'Expense added',
  'expense.updated': 'Expense edited',
  'expense.paid': 'Marked as paid',
  'expense.pending': 'Sent back for approval',
  'expense.rejected': 'Expense rejected',
  'expense.slip_uploaded': 'Slip uploaded',
  'expense.slip_removed': 'Slip removed',
  'incident.created': 'Problem reported',
  'incident.updated': 'Problem updated',
  'incident.open': 'Marked as open',
  'incident.investigating': 'Marked as checking',
  'incident.resolved': 'Marked as closed',
};

/// Who did what and when (web: activity-history.tsx).
class ActivityHistory extends StatelessWidget {
  const ActivityHistory({
    super.key,
    required this.api,
    required this.entity,
    required this.id,
  });
  final FleetApi api;
  final String entity;
  final String id;
  @override
  Widget build(BuildContext context) => WebCard(
    radius: 18,
    padding: const EdgeInsets.all(20),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Row(
          children: [
            Icon(Icons.schedule_rounded, size: 16, color: ink),
            SizedBox(width: 8),
            Text(
              'Activity history',
              style: TextStyle(
                fontSize: 14,
                fontWeight: FontWeight.w700,
                color: ink,
              ),
            ),
          ],
        ),
        const SizedBox(height: 16),
        FutureBuilder<Object?>(
          future: api.get('/api/activity/$entity/${Uri.encodeComponent(id)}'),
          builder: (context, snap) {
            if (snap.connectionState != ConnectionState.done) {
              return const Text(
                'Loading activity',
                style: TextStyle(fontSize: 12, color: muted),
              );
            }
            if (snap.hasError) {
              return const Text(
                'Activity could not be loaded',
                style: TextStyle(fontSize: 12, color: Color(0xFFA14437)),
              );
            }
            final rows = records(snap.data);
            if (rows.isEmpty) {
              return const Text(
                'No activity recorded yet.',
                style: TextStyle(fontSize: 12, color: muted),
              );
            }
            return Column(
              children: [
                for (final (i, r) in rows.indexed) ...[
                  if (i > 0) const Divider(color: webDivider, height: 20),
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              _activityLabels[r['action']] ??
                                  text(r['action'])
                                      .replaceAll(RegExp(r'[._]'), ' '),
                              style: const TextStyle(
                                fontSize: 14,
                                fontWeight: FontWeight.w600,
                                color: Color(0xFF31584F),
                              ),
                            ),
                            Text(
                              text(r['actor_name']),
                              style: const TextStyle(
                                fontSize: 12,
                                color: muted,
                              ),
                            ),
                          ],
                        ),
                      ),
                      Text(
                        _stamp(r['created_at']),
                        style: const TextStyle(fontSize: 12, color: muted),
                      ),
                    ],
                  ),
                ],
              ],
            );
          },
        ),
      ],
    ),
  );
}

String _stamp(Object? value) {
  final d = DateTime.tryParse(text(value, ''));
  return d == null ? '—' : DateFormat('d MMM yyyy, h:mm a').format(d.toLocal());
}
