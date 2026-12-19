import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../core/api.dart';

// Same palette as the web TMS (app/globals.css and the Tailwind classes used there).
const forest = Color(0xFF0F5448);
const pine = Color(0xFF0B4239);
const ink = Color(0xFF153D34);
const muted = Color(0xFF789088);
const orange = Color(0xFFEF6C3B);
const mint = Color(0xFFE9F5F1);
const line = Color(0xFFDCE8E3);
const canvas = Color(0xFFEEF4F1);
const slate = Color(0xFF64748B);
const soft = Color(0xFFF7FAF9);
const rose = Color(0xFFE11D48);
const emerald = Color(0xFF047857);
const amberInk = Color(0xFFB45309);
const fontFamily = 'Geist';

ThemeData fleetTheme() {
  final scheme = ColorScheme.fromSeed(seedColor: forest).copyWith(
    primary: forest,
    onPrimary: Colors.white,
    secondary: orange,
    surface: Colors.white,
    onSurface: ink,
    outline: line,
    outlineVariant: line,
    error: rose,
  );
  final radius = BorderRadius.circular(12);
  OutlineInputBorder border(Color color, [double width = 1]) =>
      OutlineInputBorder(
        borderRadius: radius,
        borderSide: BorderSide(color: color, width: width),
      );
  final base = ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    fontFamily: fontFamily,
  );
  return base.copyWith(
    scaffoldBackgroundColor: canvas,
    textTheme: base.textTheme.apply(
      bodyColor: ink,
      displayColor: ink,
      fontFamily: fontFamily,
    ),
    dividerTheme: const DividerThemeData(
      color: Color(0xFFEDF2EF),
      space: 1,
      thickness: 1,
    ),
    appBarTheme: const AppBarTheme(
      backgroundColor: Colors.white,
      foregroundColor: ink,
      surfaceTintColor: Colors.transparent,
      elevation: 0,
      scrolledUnderElevation: 0,
      shape: Border(bottom: BorderSide(color: line)),
      titleTextStyle: TextStyle(
        fontFamily: fontFamily,
        fontSize: 18,
        fontWeight: FontWeight.w700,
        color: Color(0xFF102D27),
        letterSpacing: -.4,
      ),
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: Colors.white,
      isDense: true,
      labelStyle: const TextStyle(
        fontWeight: FontWeight.w500,
        color: muted,
        fontSize: 14,
      ),
      floatingLabelStyle: const TextStyle(
        fontWeight: FontWeight.w600,
        color: forest,
      ),
      hintStyle: const TextStyle(color: Color(0xFFA9BBB5)),
      prefixIconColor: const Color(0xFF5F7E75),
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      border: border(line),
      enabledBorder: border(line),
      focusedBorder: border(const Color(0xFF66A595), 1.5),
      errorBorder: border(const Color(0xFFFDA4AF)),
      focusedErrorBorder: border(rose, 1.5),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        backgroundColor: forest,
        foregroundColor: Colors.white,
        minimumSize: const Size(40, 42),
        padding: const EdgeInsets.symmetric(horizontal: 16),
        shape: RoundedRectangleBorder(borderRadius: radius),
        textStyle: const TextStyle(
          fontFamily: fontFamily,
          fontWeight: FontWeight.w600,
          fontSize: 14,
        ),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        foregroundColor: const Color(0xFF45665D),
        backgroundColor: Colors.white,
        minimumSize: const Size(40, 42),
        padding: const EdgeInsets.symmetric(horizontal: 14),
        side: const BorderSide(color: line),
        shape: RoundedRectangleBorder(borderRadius: radius),
        textStyle: const TextStyle(
          fontFamily: fontFamily,
          fontWeight: FontWeight.w600,
          fontSize: 14,
        ),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        foregroundColor: forest,
        shape: RoundedRectangleBorder(borderRadius: radius),
        textStyle: const TextStyle(
          fontFamily: fontFamily,
          fontWeight: FontWeight.w600,
        ),
      ),
    ),
    chipTheme: ChipThemeData(
      backgroundColor: Colors.white,
      selectedColor: mint,
      side: const BorderSide(color: line),
      shape: RoundedRectangleBorder(borderRadius: radius),
      labelStyle: const TextStyle(
        fontFamily: fontFamily,
        fontWeight: FontWeight.w600,
        color: Color(0xFF45665D),
        fontSize: 13,
      ),
      checkmarkColor: forest,
    ),
    cardTheme: CardThemeData(
      color: Colors.white,
      elevation: 0,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(18),
        side: const BorderSide(color: Color(0xFFDFE8E4)),
      ),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: Colors.white,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
    ),
    popupMenuTheme: PopupMenuThemeData(
      color: Colors.white,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(16),
        side: const BorderSide(color: line),
      ),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: const Color(0xFF0B2A24),
      shape: RoundedRectangleBorder(borderRadius: radius),
    ),
    tooltipTheme: TooltipThemeData(
      decoration: BoxDecoration(
        color: const Color(0xFF0B2A24),
        borderRadius: BorderRadius.circular(8),
      ),
      textStyle: const TextStyle(
        fontFamily: fontFamily,
        color: Colors.white,
        fontSize: 12,
        fontWeight: FontWeight.w600,
      ),
    ),
    checkboxTheme: CheckboxThemeData(
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(5)),
    ),
    progressIndicatorTheme: const ProgressIndicatorThemeData(color: forest),
  );
}

ThemeData fleetDarkTheme() {
  final base = fleetTheme();
  final scheme =
      ColorScheme.fromSeed(
        seedColor: const Color(0xFF4CC0A5),
        brightness: Brightness.dark,
      ).copyWith(
        primary: const Color(0xFF6AD4B9),
        onPrimary: const Color(0xFF082B25),
        surface: const Color(0xFF19211F),
        onSurface: const Color(0xFFF0F7F4),
        outline: const Color(0xFF3A4B46),
      );
  return base.copyWith(
    brightness: Brightness.dark,
    colorScheme: scheme,
    scaffoldBackgroundColor: const Color(0xFF111715),
    canvasColor: const Color(0xFF111715),
    cardColor: scheme.surface,
    textTheme: base.textTheme.apply(
      bodyColor: scheme.onSurface,
      displayColor: scheme.onSurface,
    ),
    appBarTheme: AppBarTheme(
      backgroundColor: scheme.surface,
      foregroundColor: scheme.onSurface,
      surfaceTintColor: Colors.transparent,
    ),
    inputDecorationTheme: base.inputDecorationTheme.copyWith(
      fillColor: const Color(0xFF222E2A),
      labelStyle: TextStyle(color: scheme.onSurface),
      hintStyle: const TextStyle(color: Color(0xFFA5B8B0)),
      enabledBorder: OutlineInputBorder(
        borderRadius: BorderRadius.circular(12),
        borderSide: BorderSide(color: scheme.outline),
      ),
    ),
  );
}

String readable(Object? value) => text(value)
    .replaceAll('_', ' ')
    .split(' ')
    .map(
      (part) =>
          part.isEmpty ? '' : '${part[0].toUpperCase()}${part.substring(1)}',
    )
    .join(' ');
String count(Object? value) => value == null
    ? '—'
    : NumberFormat.decimalPattern('en_PK').format(amount(value));
String pkr(Object? value, {bool compact = false, String currency = 'PKR'}) {
  if (value == null) return '—';
  final symbol = currency == 'PKR' ? 'Rs ' : '$currency ';
  return compact
      ? '$symbol${NumberFormat.compact(locale: 'en').format(amount(value))}'
      : NumberFormat.currency(
          locale: 'en_PK',
          symbol: symbol,
          decimalDigits: 2,
        ).format(amount(value));
}

String dateLabel(Object? value) {
  final parsed = DateTime.tryParse(text(value, ''));
  return parsed == null
      ? '—'
      : DateFormat('d MMM yyyy').format(parsed.toLocal());
}

class BrandMark extends StatelessWidget {
  const BrandMark({super.key, this.size = 42});
  final double size;
  @override
  Widget build(BuildContext context) => Image.asset(
    'assets/brand/mark.png',
    width: size,
    height: size,
    filterQuality: FilterQuality.high,
    semanticLabel: 'FleetPulse',
  );
}

class Surface extends StatelessWidget {
  const Surface({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(18),
    this.color = Colors.white,
  });
  final Widget child;
  final EdgeInsets padding;
  final Color color;
  @override
  Widget build(BuildContext context) => Container(
    padding: padding,
    decoration: BoxDecoration(
      color: color,
      borderRadius: BorderRadius.circular(18),
      border: Border.all(color: const Color(0xFFDFE8E4)),
    ),
    child: child,
  );
}

class PageBody extends StatelessWidget {
  const PageBody({
    super.key,
    required this.children,
    this.onRefresh,
    this.storageKey,
  });
  final List<Widget> children;
  final Future<void> Function()? onRefresh;
  final String? storageKey;
  @override
  Widget build(BuildContext context) {
    final body = LayoutBuilder(
      builder: (context, constraints) => ListView(
        key: storageKey == null ? null : PageStorageKey(storageKey),
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.fromLTRB(
          constraints.maxWidth >= 720 ? 26 : 16,
          14,
          constraints.maxWidth >= 720 ? 26 : 16,
          24,
        ),
        children: [
          Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 1540),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  for (var i = 0; i < children.length; i++) ...[
                    if (i > 0) const SizedBox(height: 14),
                    children[i],
                  ],
                ],
              ),
            ),
          ),
        ],
      ),
    );
    return onRefresh == null
        ? body
        : RefreshIndicator(onRefresh: onRefresh!, child: body);
  }
}

class SectionTitle extends StatelessWidget {
  const SectionTitle(this.title, {super.key, this.caption});
  final String title;
  final String? caption;
  @override
  Widget build(BuildContext context) => Column(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Text(
        title,
        style: TextStyle(
          fontSize: 16,
          fontWeight: FontWeight.w600,
          color: Theme.of(context).colorScheme.onSurface,
          letterSpacing: -.2,
        ),
      ),
      if (caption != null) ...[
        const SizedBox(height: 3),
        Text(caption!, style: const TextStyle(color: muted, fontSize: 12)),
      ],
    ],
  );
}

class FleetField extends StatelessWidget {
  const FleetField({
    super.key,
    required this.controller,
    required this.label,
    required this.icon,
    this.hint,
    this.alwaysFloat = false,
    this.keyboardType,
    this.obscure = false,
    this.suffix,
    this.validator,
    this.onChanged,
    this.onSubmitted,
    this.autofillHints,
    this.maxLines = 1,
    this.readOnly = false,
  });
  final TextEditingController controller;
  final String label;
  final IconData icon;
  final String? hint;
  final bool alwaysFloat;
  final TextInputType? keyboardType;
  final bool obscure;
  final Widget? suffix;
  final String? Function(String?)? validator;
  final ValueChanged<String>? onChanged;
  final ValueChanged<String>? onSubmitted;
  final Iterable<String>? autofillHints;
  final int maxLines;
  final bool readOnly;
  @override
  Widget build(BuildContext context) => TextFormField(
    controller: controller,
    readOnly: readOnly,
    keyboardType: keyboardType,
    obscureText: obscure,
    maxLines: maxLines,
    autofillHints: autofillHints,
    onChanged: onChanged,
    onFieldSubmitted: onSubmitted,
    validator: validator,
    autocorrect: keyboardType != TextInputType.emailAddress && !obscure,
    decoration: InputDecoration(
      labelText: label,
      hintText: hint,
      floatingLabelBehavior: alwaysFloat
          ? FloatingLabelBehavior.always
          : FloatingLabelBehavior.auto,
      prefixIcon: Icon(icon, color: forest),
      suffixIcon: suffix,
    ),
  );
}

/// Plain-English words for status codes, the same as the web (lib/labels.ts).
const statusLabels = <String, Map<String, String>>{
  'shipment': {
    'pending': 'Waiting for truck',
    'assigned': 'Truck assigned',
    'in_transit': 'On the way',
    'delayed': 'Late',
    'delivered': 'Delivered',
    'cancelled': 'Cancelled',
  },
  'load': {
    'planned': 'Planned',
    'in_transit': 'On trip',
    'completed': 'Completed',
    'cancelled': 'Cancelled',
  },
  'vehicle': {
    'available': 'Available',
    'on_route': 'On trip',
    'maintenance': 'In workshop',
    'offline': 'Out of service',
  },
  'driver': {
    'available': 'Available',
    'driving': 'Driving',
    'off_duty': 'Off duty',
    'suspended': 'Blocked',
  },
  'invoice': {
    'draft': 'Draft (not sent)',
    'sent': 'Sent',
    'partial': 'Part paid',
    'paid': 'Paid',
    'overdue': 'Overdue',
    'void': 'Cancelled',
  },
  'expense': {
    'paid': 'Paid',
    'pending': 'Waiting for approval',
    'rejected': 'Rejected',
  },
  'maintenance': {
    'scheduled': 'Scheduled',
    'in_progress': 'In progress',
    'completed': 'Completed',
    'cancelled': 'Cancelled',
  },
  'payment': {
    'to_pay': 'Receiver pays',
    'paid': 'Paid at booking',
    'on_account': 'Credit (bill later)',
  },
  'priority': {'normal': 'Normal', 'high': 'High', 'critical': 'Urgent'},
  'severity': {
    'low': 'Low',
    'medium': 'Medium',
    'high': 'High',
    'critical': 'Very serious',
  },
  'incidentStatus': {
    'open': 'Open',
    'investigating': 'Checking',
    'resolved': 'Closed',
  },
  'incidentType': {
    'accident': 'Accident',
    'breakdown': 'Breakdown',
    'traffic_violation': 'Challan (traffic fine)',
    'cargo_damage': 'Goods damaged',
    'theft': 'Theft',
    'other': 'Other',
  },
  'user': {
    'active': 'Active',
    'invited': 'Not joined yet',
    'suspended': 'Blocked',
  },
  'payMethod': {
    'cash': 'Cash',
    'bank': 'Bank transfer',
    'cheque': 'Cheque',
    'online': 'Online (Easypaisa / JazzCash)',
  },
  'client': {'active': 'Active', 'inactive': 'Inactive'},
};

String statusLabel(String? kind, Object? value) {
  final code = text(value, '');
  if (code.isEmpty) return '—';
  return statusLabels[kind]?[code] ?? readable(code);
}

class StatusPill extends StatelessWidget {
  const StatusPill(this.status, {super.key, this.kind});
  final String status;

  /// shipment, vehicle, driver, invoice, expense… picks the web wording.
  final String? kind;
  @override
  Widget build(BuildContext context) {
    final value = status.toLowerCase();
    final (background, foreground) = switch (value) {
      'delivered' ||
      'completed' ||
      'approved' ||
      'paid' ||
      'active' ||
      'valid' ||
      'available' ||
      'resolved' => (const Color(0xFFECFDF5), emerald),
      'delayed' ||
      'expired' ||
      'suspended' ||
      'rejected' ||
      'danger' ||
      'overdue' ||
      'critical' ||
      'cancelled' ||
      'void' ||
      'offline' ||
      'inactive' ||
      'open' => (const Color(0xFFFFF1F2), const Color(0xFFBE123C)),
      'pending' ||
      'warning' ||
      'expiring' ||
      'maintenance' ||
      'draft' ||
      'partial' ||
      'scheduled' ||
      'high' ||
      'medium' ||
      'investigating' ||
      'invited' => (const Color(0xFFFFFBEB), amberInk),
      'off_duty' ||
      'normal' ||
      'low' => (const Color(0xFFF1F5F9), const Color(0xFF475569)),
      _ => (const Color(0xFFEEF2FF), const Color(0xFF4338CA)),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(20),
      ),
      child: Text(
        statusLabel(kind, status),
        style: TextStyle(
          color: foreground,
          fontSize: 12,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
  }
}

class RecordTile extends StatelessWidget {
  const RecordTile({
    super.key,
    required this.title,
    required this.subtitle,
    required this.icon,
    this.status,
    this.onTap,
    this.trailing,
  });
  final String title, subtitle;
  final String? status;
  final IconData icon;
  final VoidCallback? onTap;
  final String? trailing;
  @override
  Widget build(BuildContext context) => Material(
    color: Theme.of(context).colorScheme.surface,
    child: ListTile(
      onTap: onTap,
      contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
      leading: Container(
        width: 40,
        height: 40,
        decoration: BoxDecoration(
          color: mint,
          borderRadius: BorderRadius.circular(12),
        ),
        child: Icon(icon, size: 20, color: forest),
      ),
      title: Text(
        title,
        style: TextStyle(
          fontWeight: FontWeight.w800,
          color: Theme.of(context).colorScheme.onSurface,
        ),
      ),
      subtitle: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(subtitle, style: const TextStyle(color: muted)),
          if (status != null)
            Padding(
              padding: const EdgeInsets.only(top: 5),
              child: StatusPill(status!),
            ),
        ],
      ),
      trailing: trailing != null
          ? Text(
              trailing!,
              style: const TextStyle(
                fontWeight: FontWeight.w800,
                color: forest,
              ),
            )
          : (onTap == null
                ? null
                : const Icon(Icons.chevron_right_rounded, color: muted)),
    ),
  );
}

class Metrics extends StatelessWidget {
  const Metrics(this.items, {super.key});
  final List<({String title, String value, IconData icon, bool featured})>
  items;
  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, width) {
      final columns = width.maxWidth >= 780
          ? 4
          : (width.maxWidth >= 305 ? 2 : 1);
      final itemWidth = (width.maxWidth - (columns - 1) * 10) / columns;
      return Wrap(
        spacing: 10,
        runSpacing: 10,
        children: items
            .map(
              (item) => SizedBox(
                width: itemWidth,
                child: Surface(
                  color: item.featured ? forest : Colors.white,
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Icon(
                        item.icon,
                        color: item.featured ? const Color(0xFFBEE6D7) : forest,
                        size: 21,
                      ),
                      const SizedBox(height: 10),
                      Text(
                        item.title,
                        style: TextStyle(
                          fontSize: 13,
                          fontWeight: FontWeight.w600,
                          color: item.featured
                              ? const Color(0xFFDBF1E9)
                              : muted,
                        ),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        item.value,
                        style: TextStyle(
                          fontSize: 23,
                          fontWeight: FontWeight.w800,
                          letterSpacing: -.6,
                          color: item.featured ? Colors.white : ink,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            )
            .toList(),
      );
    },
  );
}

class Facts extends StatelessWidget {
  const Facts(this.items, {super.key});
  final List<(String, String)> items;
  @override
  Widget build(BuildContext context) => Surface(
    child: LayoutBuilder(
      builder: (context, box) {
        final columns = box.maxWidth >= 640 ? 3 : (box.maxWidth >= 300 ? 2 : 1);
        return Wrap(
          spacing: 12,
          runSpacing: 18,
          children: items
              .map(
                (item) => SizedBox(
                  width: (box.maxWidth - (columns - 1) * 12) / columns,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        item.$1,
                        style: const TextStyle(color: muted, fontSize: 13),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        item.$2,
                        style: const TextStyle(
                          color: ink,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ],
                  ),
                ),
              )
              .toList(),
        );
      },
    ),
  );
}

class AsyncBody<T> extends StatefulWidget {
  const AsyncBody({
    super.key,
    required this.load,
    required this.builder,
    this.reloadKey,
  });
  final Future<T> Function() load;
  final Widget Function(T data, Future<void> Function() refresh) builder;
  final Object? reloadKey;
  @override
  State<AsyncBody<T>> createState() => _AsyncBodyState<T>();
}

class _AsyncBodyState<T> extends State<AsyncBody<T>> {
  late Future<T> future = widget.load();
  @override
  void didUpdateWidget(covariant AsyncBody<T> oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.reloadKey != oldWidget.reloadKey) future = widget.load();
  }

  Future<void> refresh() async {
    final request = widget.load();
    setState(() => future = request);
    try {
      await request;
    } catch (_) {
      /* rendered by FutureBuilder */
    }
  }

  @override
  Widget build(BuildContext context) => FutureBuilder<T>(
    future: future,
    builder: (context, state) {
      if (state.connectionState != ConnectionState.done && !state.hasData) {
        return const Center(child: CircularProgressIndicator.adaptive());
      }
      if (state.hasError) {
        return EmptyState(
          title: 'Could not load this screen',
          message: state.error.toString(),
          retry: refresh,
        );
      }
      return widget.builder(state.requireData, refresh);
    },
  );
}

class EmptyState extends StatelessWidget {
  const EmptyState({
    super.key,
    required this.title,
    this.message,
    this.retry,
    this.icon = Icons.inbox_outlined,
  });
  final String title;
  final String? message;
  final VoidCallback? retry;
  final IconData icon;
  @override
  Widget build(BuildContext context) => Center(
    child: Padding(
      padding: const EdgeInsets.all(18),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 470),
        child: Surface(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, size: 32, color: forest),
              const SizedBox(height: 9),
              Text(
                title,
                textAlign: TextAlign.center,
                style: const TextStyle(
                  fontSize: 17,
                  color: ink,
                  fontWeight: FontWeight.w800,
                ),
              ),
              if (message != null)
                Padding(
                  padding: const EdgeInsets.only(top: 4),
                  child: Text(
                    message!,
                    textAlign: TextAlign.center,
                    style: const TextStyle(color: muted),
                  ),
                ),
              if (retry != null)
                Padding(
                  padding: const EdgeInsets.only(top: 12),
                  child: FilledButton.tonalIcon(
                    onPressed: retry,
                    icon: const Icon(Icons.refresh),
                    label: const Text('Retry'),
                  ),
                ),
            ],
          ),
        ),
      ),
    ),
  );
}

void openPage(BuildContext context, String title, Widget body) {
  Navigator.of(context).push<void>(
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
}

void notify(BuildContext context, String message) =>
    ScaffoldMessenger.of(context)
        .showSnackBar(SnackBar(content: Text(message)));

Future<bool> confirmAction(
  BuildContext context,
  String title,
  String detail,
) async =>
    await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(title),
        content: Text(detail),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Continue'),
          ),
        ],
      ),
    ) ??
    false;
