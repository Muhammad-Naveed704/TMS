import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import 'package:qr_flutter/qr_flutter.dart';

import '../core/api.dart';
import '../ui/design.dart';
import '../ui/web_kit.dart';
import 'administration.dart';
import 'dashboard.dart' show Segmented;

// Settings, the same as the web (settings-home.tsx, settings-workspace.tsx,
// security-center.tsx, two-step-panel.tsx, profiles-panel.tsx). Text stays English.

class _Section {
  const _Section(this.id, this.group, this.label, this.description, this.icon);
  final String id, group, label, description;
  final IconData icon;
}

const _sections = [
  _Section('general', 'Company', 'Company details', 'Name, phone, NTN, address, and opening documents by QR scan', Icons.tune_rounded),
  _Section('notifications', 'Company', 'Notifications', 'Which alerts the team gets and when', Icons.notifications_active_outlined),
  _Section('tracking', 'Company', 'Tracking & trips', 'Live tracking and trip defaults', Icons.navigation_outlined),
  _Section('team', 'Team & access', 'Users & roles', 'Add staff, set roles and what each role can open', Icons.people_alt_outlined),
  _Section('profiles', 'Team & access', 'Profiles', 'Staff profiles and their activity', Icons.account_circle_outlined),
  _Section('security', 'Team & access', 'Change password', 'Update your own login password', Icons.key_rounded),
  _Section('two-factor', 'Team & access', 'Two-step login', 'A code from your phone after the password', Icons.smartphone_rounded),
  _Section('sessions', 'Team & access', 'Login sessions', 'Devices signed in; sign out any you do not know', Icons.devices_rounded),
  _Section('archive', 'Data', 'Archive', 'Deleted records for 30 days; restore or delete forever', Icons.inventory_2_outlined),
  _Section('audit', 'Logs', 'Activity history', 'Who changed what and when, with old and new values', Icons.history_rounded),
  _Section('errors', 'Logs', 'Error log', 'Failed requests with status, message and Error ID', Icons.warning_amber_rounded),
];
const _groups = ['Company', 'Team & access', 'Data', 'Logs'];

/// Sections opened lately (kept while the app runs, newest first).
final List<String> _recent = [];

const _rose50 = Color(0xFFFFF1F2);
const _rose700 = Color(0xFFBE123C);
const _amber50 = Color(0xFFFFFBEB);
const _amber200 = Color(0xFFFDE68A);
const _amber800 = Color(0xFF92400E);
const _emerald50 = Color(0xFFECFDF5);
const _sky50 = Color(0xFFF0F9FF);
const _sky700 = Color(0xFF0369A1);
const _mintBg = Color(0xFFEDF7F4);

String _short(Object? value) {
  final d = DateTime.tryParse(text(value, ''));
  return d == null ? '—' : DateFormat('d MMM, h:mm a').format(d.toLocal());
}

String _long(Object? value, [String never = 'Never']) {
  final d = DateTime.tryParse(text(value, ''));
  return d == null ? never : DateFormat('d MMM yyyy, h:mm a').format(d.toLocal());
}

String _ago(Object? value) {
  final d = DateTime.tryParse(text(value, ''));
  if (d == null) return '—';
  final s = DateTime.now().difference(d.toLocal()).inSeconds;
  if (s < 60) return 'just now';
  if (s < 3600) return '${s ~/ 60} min ago';
  if (s < 86400) return '${s ~/ 3600} h ago';
  return '${s ~/ 86400} d ago';
}

(String, Color, Color) _verb(String action) {
  final last = action.split('.').last;
  if (last.contains('created') || last.contains('received')) return ('Add', _emerald50, emerald);
  if (['deleted', 'removed', 'cancelled', 'void', 'ended'].any(last.contains)) return ('Remove', _rose50, _rose700);
  if (last == 'login' || last == 'logout') return (last == 'login' ? 'Login' : 'Logout', const Color(0xFFF2F6F4), const Color(0xFF5F7E75));
  return ('Edit', _sky50, _sky700);
}

String _auditTitle(Json row) {
  final words = text(row['action'], '').split('.').map((p) => p.replaceAll('_', ' ')).toList();
  final meta = object(row['metadata']);
  final reference = ['shipment_number', 'receipt_number', 'invoice_number', 'email'].map((k) => meta[k]).firstWhere((v) => v != null && '$v'.isNotEmpty, orElse: () => null);
  final first = words.isEmpty || words.first.isEmpty ? '' : '${words.first[0].toUpperCase()}${words.first.substring(1)}';
  return '$first ${words.skip(1).join(' ')}${reference == null ? '' : ' · $reference'}'.trim();
}

/// "Chrome on Windows" from a browser user agent.
String _device(Object? agent) {
  final ua = text(agent, '');
  if (ua.isEmpty) return 'Unknown device';
  final browser = ua.contains('Edg/')
      ? 'Edge'
      : ua.contains('Chrome/')
      ? 'Chrome'
      : ua.contains('Firefox/')
      ? 'Firefox'
      : ua.contains('Safari/')
      ? 'Safari'
      : ua.toLowerCase().contains('dart') || ua.toLowerCase().contains('fleetpulse')
      ? 'FleetPulse app'
      : 'Browser';
  final os = ua.contains('Windows')
      ? 'Windows'
      : ua.contains('Android')
      ? 'Android'
      : ua.contains('iPhone') || ua.contains('iPad')
      ? 'iPhone'
      : ua.contains('Mac OS')
      ? 'Mac'
      : ua.contains('Linux')
      ? 'Linux'
      : '';
  return os.isEmpty ? browser : '$browser on $os';
}

IconData _deviceIcon(Object? agent) {
  final ua = text(agent, '');
  return ua.contains('Android') || ua.contains('iPhone') ? Icons.smartphone_rounded : Icons.computer_rounded;
}

TextStyle _btn([Color? color]) => TextStyle(fontFamily: fontFamily, fontSize: 13, fontWeight: FontWeight.w600, color: color);

ButtonStyle _primary([Color bg = forest]) => FilledButton.styleFrom(
  backgroundColor: bg,
  minimumSize: const Size(0, 40),
  padding: const EdgeInsets.symmetric(horizontal: 16),
  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
  textStyle: _btn(),
);

ButtonStyle _secondary([Color fg = slate700]) => OutlinedButton.styleFrom(
  foregroundColor: fg,
  minimumSize: const Size(0, 40),
  padding: const EdgeInsets.symmetric(horizontal: 14),
  side: const BorderSide(color: slate200),
  shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
  textStyle: _btn(),
);

/// Card with a title row and a divider (web: Panel).
class _Panel extends StatelessWidget {
  const _Panel({required this.title, this.subtitle, this.icon, this.aside, required this.child, this.padding = const EdgeInsets.all(20)});
  final String title;
  final String? subtitle;
  final IconData? icon;
  final Widget? aside;
  final Widget child;
  final EdgeInsetsGeometry padding;
  @override
  Widget build(BuildContext context) => WebCard(
    radius: 18,
    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(20, 16, 20, 14),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          if (icon != null) ...[IconTile(icon!, size: 40, bg: const Color(0xFFF2F6F4), fg: const Color(0xFF5F7E75)), const SizedBox(width: 12)],
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: ink)),
              if (subtitle != null) ...[const SizedBox(height: 3), Text(subtitle!, style: const TextStyle(fontSize: 12, color: muted, height: 1.4))],
            ]),
          ),
          if (aside != null) ...[const SizedBox(width: 12), aside!],
        ]),
      ),
      const Divider(height: 1, color: Color(0xFFE8F0ED)),
      Padding(padding: padding, child: child),
    ]),
  );
}

class _Badge extends StatelessWidget {
  const _Badge(this.label, {this.bg = slate100, this.fg = slate500, this.icon});
  final String label;
  final Color bg, fg;
  final IconData? icon;
  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 4),
    decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(99)),
    child: Row(mainAxisSize: MainAxisSize.min, children: [
      if (icon != null) ...[Icon(icon, size: 13, color: fg), const SizedBox(width: 4)],
      Text(label, style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: fg)),
    ]),
  );
}

/// Search box in the web style (h-9, rounded-xl, slate border).
class _Search extends StatelessWidget {
  const _Search({required this.controller, required this.hint, required this.onChanged, this.width = 300});
  final TextEditingController controller;
  final String hint;
  final ValueChanged<String> onChanged;
  final double width;
  @override
  Widget build(BuildContext context) => SizedBox(
    width: width,
    height: 40,
    child: TextField(
      controller: controller,
      onChanged: onChanged,
      style: const TextStyle(fontSize: 13.5),
      decoration: InputDecoration(
        hintText: hint,
        isDense: true,
        filled: true,
        fillColor: Colors.white,
        prefixIcon: const Icon(Icons.search_rounded, size: 18, color: slate400),
        contentPadding: const EdgeInsets.symmetric(vertical: 10),
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: slate200)),
        focusedBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(12), borderSide: const BorderSide(color: slate400)),
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(12)),
      ),
    ),
  );
}

class _Pager extends StatelessWidget {
  const _Pager({required this.page, required this.total, required this.pageSize, required this.onPage});
  final int page, total, pageSize;
  final ValueChanged<int> onPage;
  @override
  Widget build(BuildContext context) {
    final pages = total == 0 ? 1 : ((total + pageSize - 1) ~/ pageSize);
    final from = total == 0 ? 0 : (page - 1) * pageSize + 1;
    final to = (page * pageSize).clamp(0, total);
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 10, 12, 10),
      child: Row(children: [
        Expanded(child: Text('$from–$to of $total', style: const TextStyle(fontSize: 12, color: slate500))),
        IconButton(tooltip: 'Previous page', visualDensity: VisualDensity.compact, onPressed: page > 1 ? () => onPage(page - 1) : null, icon: const Icon(Icons.chevron_left_rounded)),
        Text('$page / $pages', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: slate700)),
        IconButton(tooltip: 'Next page', visualDensity: VisualDensity.compact, onPressed: page < pages ? () => onPage(page + 1) : null, icon: const Icon(Icons.chevron_right_rounded)),
      ]),
    );
  }
}

Widget _empty(String message, {IconData icon = Icons.inbox_outlined, Color color = slate400}) => Padding(
  padding: const EdgeInsets.symmetric(vertical: 36, horizontal: 16),
  child: Column(children: [
    Icon(icon, size: 28, color: color),
    const SizedBox(height: 8),
    Text(message, textAlign: TextAlign.center, style: const TextStyle(fontSize: 13, color: slate500)),
  ]),
);

Widget _loading() => const Padding(padding: EdgeInsets.all(40), child: Center(child: CircularProgressIndicator.adaptive()));

/// Settings: a hub of tiles, each opening its own section (web /settings).
class SettingsScreen extends StatefulWidget {
  const SettingsScreen(this.api, this.account, {super.key, this.initialTab});
  final FleetApi api;
  final FleetAccount account;
  final String? initialTab;
  @override
  State<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends State<SettingsScreen> {
  late String tab = widget.initialTab ?? 'home';

  FleetAccount get account => widget.api.account ?? widget.account;

  List<_Section> get visible {
    final a = account;
    final owner = a.data['isOwner'] == true;
    final canSettings = a.can('settings.manage');
    final canUsers = a.can('users.manage');
    final canRoles = a.can('roles.manage');
    final canLogs = a.can('audit.view');
    final canArchive = a.can('archive.manage');
    return _sections.where((s) {
      if (owner && (s.id == 'security' || s.id == 'two-factor')) return false;
      if (['security', 'profiles', 'sessions', 'two-factor'].contains(s.id)) return true;
      if (s.id == 'audit' || s.id == 'errors') return canLogs;
      if (s.id == 'archive') return canArchive;
      if (s.id == 'team') return canUsers || canRoles;
      return canSettings;
    }).toList();
  }

  void open(String id) {
    if (id != 'home') {
      _recent
        ..remove(id)
        ..insert(0, id);
      if (_recent.length > 5) _recent.removeLast();
    }
    setState(() => tab = id);
  }

  @override
  Widget build(BuildContext context) {
    final sections = visible;
    final section = sections.where((s) => s.id == tab).firstOrNull;
    if (section == null) {
      return _SettingsHub(api: widget.api, account: account, sections: sections, onOpen: open);
    }
    return LayoutBuilder(
      builder: (context, box) {
        final pad = box.maxWidth >= 1024 ? 24.0 : 16.0;
        return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Padding(
            padding: EdgeInsets.fromLTRB(pad, 18, pad, 0),
            child: Row(children: [
              Tooltip(
                message: 'Back to settings',
                child: InkWell(
                  onTap: () => open('home'),
                  borderRadius: BorderRadius.circular(12),
                  child: Container(
                    width: 40,
                    height: 40,
                    decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12), border: Border.all(color: line)),
                    child: const Icon(Icons.arrow_back_rounded, size: 18, color: Color(0xFF45665D)),
                  ),
                ),
              ),
              const SizedBox(width: 12),
              IconTile(section.icon, size: 40, bg: const Color(0xFFE9F5F1)),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('Settings · ${section.group}', style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: muted)),
                  Text(section.label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: webInk, letterSpacing: -.4)),
                ]),
              ),
            ]),
          ),
          Expanded(child: KeyedSubtree(key: ValueKey(section.id), child: _body(section.id))),
        ]);
      },
    );
  }

  Widget _body(String id) {
    final api = widget.api;
    return switch (id) {
      'general' => _CompanySection(api),
      'notifications' => _PreferenceSection(api, title: 'Alerts', items: const [
        ('email_alerts', 'Accident alerts', 'Show open serious accidents and problems in the alerts bell.', Icons.car_crash_outlined),
        ('dispatch_alerts', 'Late / waiting shipment alerts', 'Alert when shipments run late or are waiting for a truck.', Icons.local_shipping_outlined),
        ('maintenance_alerts', 'Maintenance reminders', 'Alert for services due and expiring licences, insurance and fitness.', Icons.build_outlined),
        ('invoice_alerts', 'Overdue invoice alerts', 'Alert when invoices pass their due date.', Icons.receipt_long_outlined),
      ]),
      'tracking' => _PreferenceSection(api, title: 'Tracking & trips', items: const [
        ('live_tracking', 'Live GPS tracking', 'Update the Live tracking map every 30 seconds.', Icons.gps_fixed_rounded),
        ('route_optimization', 'Suggest best truck', 'Suggest the best truck (the smallest one that can carry the weight) when making a load.', Icons.alt_route_rounded),
        ('driver_hours_alerts', 'Driver hours warnings', 'Alert when a driver reaches 7+ driving hours today.', Icons.timer_outlined),
      ]),
      'team' => _TeamSection(api, account),
      'profiles' => _ProfilesSection(api, account),
      'security' => _PasswordSection(api),
      'two-factor' => _TwoStepSection(api, canManageCompany: account.can('settings.manage')),
      'sessions' => _SessionsSection(api, canManage: account.can('users.manage')),
      'audit' => _AuditSection(api),
      'errors' => _ErrorsSection(api),
      'archive' => _ArchiveSection(api),
      _ => const SizedBox.shrink(),
    };
  }
}

// ---------------------------------------------------------------- hub

class _SettingsHub extends StatefulWidget {
  const _SettingsHub({required this.api, required this.account, required this.sections, required this.onOpen});
  final FleetApi api;
  final FleetAccount account;
  final List<_Section> sections;
  final ValueChanged<String> onOpen;
  @override
  State<_SettingsHub> createState() => _SettingsHubState();
}

class _SettingsHubState extends State<_SettingsHub> {
  Json? audit, errors;
  List<Json>? sessions;
  String group = 'All';
  final search = TextEditingController();

  bool get canLogs => widget.account.can('audit.view');
  bool get canUsers => widget.account.can('users.manage');

  @override
  void initState() {
    super.initState();
    load();
  }

  @override
  void dispose() {
    search.dispose();
    super.dispose();
  }

  Future<void> load() async {
    final api = widget.api;
    Future<Object?> safe(Future<Object?> Function() f) async {
      try {
        return await f();
      } catch (_) {
        return null;
      }
    }

    final results = await Future.wait<Object?>([
      canLogs ? safe(() => api.getObject('/api/audit', {'page': '1', 'pageSize': '5'})) : Future<Object?>.value(),
      canLogs ? safe(() => api.getObject('/api/errors', {'page': '1', 'pageSize': '4'})) : Future<Object?>.value(),
      safe(() => api.get('/api/auth/sessions', canUsers ? {'scope': 'company'} : null)),
    ]);
    if (!mounted) return;
    setState(() {
      audit = results[0] as Json?;
      errors = results[1] as Json?;
      sessions = results[2] == null ? <Json>[] : records(results[2]);
    });
  }

  @override
  Widget build(BuildContext context) {
    final a = widget.account;
    final owner = a.data['isOwner'] == true;
    final mustChange = a.mustChangePassword;
    final twoStep = a.data['twoFactorEnabled'] == true;
    final people = (sessions ?? const <Json>[]).map((s) => s['user_id']).toSet().length;
    final health = <(String, IconData, String, bool, String, String)>[
      if (!owner) ('security', Icons.key_rounded, 'Password', !mustChange, mustChange ? 'Still the given password' : 'Your own password', mustChange ? 'Change now' : 'Change'),
      if (!owner) ('two-factor', Icons.verified_user_outlined, 'Two-step login', twoStep, twoStep ? 'On' : 'Off: only a password protects this account', twoStep ? 'Manage' : 'Turn on'),
      (
        'sessions',
        Icons.devices_rounded,
        canUsers ? 'Signed in (company)' : 'Your devices',
        true,
        sessions == null ? 'Loading…' : '${sessions!.length} device${sessions!.length == 1 ? '' : 's'}${canUsers ? ' · $people ${people == 1 ? 'person' : 'people'}' : ''}',
        'View',
      ),
    ];
    final issues = health.where((h) => !h.$4).length;
    final roles = records(a.data['roles']).map((r) => text(r['name'], '')).where((n) => n.isNotEmpty).join(', ');
    final q = search.text.trim().toLowerCase();
    bool match(_Section s) => q.isEmpty || '${s.label} ${s.description}'.toLowerCase().contains(q);
    final groups = _groups.where((g) => widget.sections.any((s) => s.group == g)).toList();
    final shown = (group == 'All' ? groups : [group]).where((g) => widget.sections.any((s) => s.group == g && match(s))).toList();
    final recent = _recent.map((id) => widget.sections.where((s) => s.id == id).firstOrNull).whereType<_Section>().toList();

    return WebPage(
      onRefresh: load,
      children: [
        const Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Settings', style: TextStyle(fontSize: 24, fontWeight: FontWeight.w700, color: slate900, letterSpacing: -.5)),
          SizedBox(height: 4),
          Text('Your account security, company details, team access and data tools.', style: TextStyle(fontSize: 13.5, color: slate500)),
        ]),
        // account health
        WebCard(
          borderColor: slate200,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 16, 20, 16),
              child: Row(children: [
                Expanded(child: Row(children: [
                  CircleAvatar(radius: 22, backgroundColor: forest, child: Text(initials(a.name), style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700, color: Colors.white))),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(a.name, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: slate900)),
                      Text([a.email, roles].where((v) => v.isNotEmpty && v != '—').join(' · '), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: slate500)),
                    ]),
                  ),
                ])),
                const SizedBox(width: 12),
                issues > 0
                    ? _Badge('$issues thing${issues == 1 ? '' : 's'} to fix', bg: _amber50, fg: _amber800, icon: Icons.warning_amber_rounded)
                    : const _Badge('Account is secure', bg: _emerald50, fg: emerald, icon: Icons.check_circle_outline_rounded),
              ]),
            ),
            const Divider(height: 1, color: slate100),
            LayoutBuilder(
              builder: (context, box) {
                final wide = box.maxWidth >= 640;
                final cells = [
                  for (final h in health)
                    InkWell(
                      onTap: () => widget.onOpen(h.$1),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
                        child: Row(children: [
                          IconTile(h.$2, size: 36, radius: 12, bg: h.$4 ? slate100 : _amber50, fg: h.$4 ? const Color(0xFF475569) : amberInk),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Text(h.$3.toUpperCase(), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: slate500, letterSpacing: .6)),
                              Text(h.$5, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: h.$4 ? slate900 : _amber800)),
                            ]),
                          ),
                          const SizedBox(width: 8),
                          Text('${h.$6} →', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: h.$4 ? slate500 : _amber800)),
                        ]),
                      ),
                    ),
                ];
                if (!wide) {
                  return Column(children: [for (final (i, c) in cells.indexed) ...[if (i > 0) const Divider(height: 1, color: slate100), c]]);
                }
                return IntrinsicHeight(
                  child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    for (final (i, c) in cells.indexed) ...[if (i > 0) const VerticalDivider(width: 1, color: slate100), Expanded(child: c)],
                  ]),
                );
              },
            ),
          ]),
        ),
        if (canLogs)
          ResponsiveGrid(minWidth: 420, maxColumns: 2, children: [_recentChanges(), _recentErrors()]),
        // search + groups
        Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
          _Search(controller: search, hint: 'Search settings', width: 300, onChanged: (_) => setState(() {})),
          for (final name in ['All', ...groups])
            _groupChip(name, name == 'All' ? widget.sections.length : widget.sections.where((s) => s.group == name).length),
        ]),
        if (recent.isNotEmpty && q.isEmpty)
          Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
            const Padding(padding: EdgeInsets.only(right: 4), child: Text('Recently opened', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w500, color: slate500))),
            for (final s in recent)
              ActionChip(
                onPressed: () => widget.onOpen(s.id),
                avatar: Icon(s.icon, size: 14, color: slate500),
                label: Text(s.label),
                labelStyle: const TextStyle(fontFamily: fontFamily, fontSize: 12, fontWeight: FontWeight.w500, color: slate700),
                backgroundColor: Colors.white,
                side: const BorderSide(color: slate200),
                shape: const StadiumBorder(),
                visualDensity: VisualDensity.compact,
              ),
          ]),
        for (final name in shown)
          Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(name.toUpperCase(), style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: slate500, letterSpacing: 1.3)),
            const SizedBox(height: 12),
            ResponsiveGrid(
              minWidth: 260,
              maxColumns: 4,
              spacing: 12,
              children: [for (final s in widget.sections.where((s) => s.group == name && match(s))) _Tile(s, () => widget.onOpen(s.id))],
            ),
          ]),
        if (shown.isEmpty)
          Container(
            padding: const EdgeInsets.symmetric(vertical: 40),
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(16), border: Border.all(color: slate200)),
            child: Text('No settings match “${search.text}”.', textAlign: TextAlign.center, style: const TextStyle(fontSize: 13.5, color: slate500)),
          ),
      ],
    );
  }

  Widget _groupChip(String name, int n) {
    final active = group == name;
    return InkWell(
      onTap: () => setState(() => group = name),
      borderRadius: BorderRadius.circular(12),
      child: Container(
        height: 40,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        decoration: BoxDecoration(
          color: active ? _mintBg : Colors.white,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: active ? forest : slate200),
        ),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          if (name == 'All') ...[Icon(Icons.grid_view_rounded, size: 15, color: active ? forest : const Color(0xFF475569)), const SizedBox(width: 6)],
          Text(name, style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: active ? forest : const Color(0xFF475569))),
          const SizedBox(width: 8),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1),
            decoration: BoxDecoration(color: active ? forest : slate100, borderRadius: BorderRadius.circular(99)),
            child: Text('$n', style: TextStyle(fontSize: 11, color: active ? Colors.white : slate500)),
          ),
        ]),
      ),
    );
  }

  Widget _overviewCard({required IconData icon, required Color iconBg, required Color iconFg, required String title, Widget? badge, required String link, required String target, required List<Widget> rows}) => WebCard(
    borderColor: slate200,
    padding: const EdgeInsets.all(16),
    child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        IconTile(icon, size: 28, radius: 8, bg: iconBg, fg: iconFg),
        const SizedBox(width: 8),
        Text(title, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: slate900)),
        if (badge != null) ...[const SizedBox(width: 8), badge],
        const Spacer(),
        InkWell(
          onTap: () => widget.onOpen(target),
          child: Text(link, style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: forest)),
        ),
      ]),
      const SizedBox(height: 12),
      ...rows,
    ]),
  );

  Widget _logRow(Widget tag, String main, String sub) => Padding(
    padding: const EdgeInsets.only(bottom: 10),
    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      tag,
      const SizedBox(width: 10),
      Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(main, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500, color: slate700)),
          Text(sub, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11, color: slate400)),
        ]),
      ),
    ]),
  );

  Widget _tag(String label, Color bg, Color fg, double width) => Container(
    width: width,
    height: 20,
    margin: const EdgeInsets.only(top: 1),
    alignment: Alignment.center,
    decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(6)),
    child: Text(label, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: fg)),
  );

  Widget _recentChanges() {
    final rows = audit == null ? null : records(audit!['rows']);
    return _overviewCard(
      icon: Icons.history_rounded,
      iconBg: slate100,
      iconFg: const Color(0xFF475569),
      title: 'Recent changes',
      link: 'Activity history',
      target: 'audit',
      rows: [
        if (rows == null) _hint('Loading…'),
        if (rows != null && rows.isEmpty) _hint('No changes yet.'),
        for (final row in rows ?? const <Json>[])
          () {
            final v = _verb(text(row['action'], ''));
            return _logRow(_tag(v.$1, v.$2, v.$3, 64), _auditTitle(row), '${text(row['actor_name'], 'System')} · ${_short(row['created_at'])}');
          }(),
      ],
    );
  }

  Widget _recentErrors() {
    final rows = errors == null ? null : records(errors!['rows']);
    final today = errors == null ? null : amount(object(errors!['last24h'])['errors']).toInt();
    return _overviewCard(
      icon: Icons.warning_amber_rounded,
      iconBg: _rose50,
      iconFg: const Color(0xFFE11D48),
      title: 'Errors',
      badge: today == null ? null : _Badge(today > 0 ? '$today today' : 'none today', bg: today > 0 ? _rose50 : _emerald50, fg: today > 0 ? _rose700 : emerald),
      link: 'Error log',
      target: 'errors',
      rows: [
        if (rows == null) _hint('Loading…'),
        if (rows != null && rows.isEmpty) _hint('No errors. Everything is running fine.', color: emerald),
        for (final row in rows ?? const <Json>[])
          _logRow(
            _tag(text(row['status'], '—'), row['level'] == 'error' ? _rose50 : _amber50, row['level'] == 'error' ? _rose700 : amberInk, 48),
            text(row['message']),
            '${text(row['user_name'])} · ${_short(row['created_at'])}${text(row['path'], '').isEmpty ? '' : ' · ${row['path']}'}',
          ),
      ],
    );
  }

  Widget _hint(String message, {Color color = slate400}) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 16),
    child: Text(message, textAlign: TextAlign.center, style: TextStyle(fontSize: 12, color: color)),
  );
}

class _Tile extends StatefulWidget {
  const _Tile(this.section, this.onTap);
  final _Section section;
  final VoidCallback onTap;
  @override
  State<_Tile> createState() => _TileState();
}

class _TileState extends State<_Tile> {
  bool hover = false;
  @override
  Widget build(BuildContext context) => MouseRegion(
    onEnter: (_) => setState(() => hover = true),
    onExit: (_) => setState(() => hover = false),
    child: GestureDetector(
      onTap: widget.onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 150),
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(16),
          border: Border.all(color: hover ? const Color(0xFFCBD5E1) : slate200),
          boxShadow: [BoxShadow(color: const Color(0xFF0F172A).withValues(alpha: hover ? .08 : .04), blurRadius: hover ? 14 : 2, offset: const Offset(0, 1))],
        ),
        child: Row(children: [
          IconTile(widget.section.icon, size: 40, radius: 12, bg: hover ? _mintBg : slate100, fg: hover ? forest : const Color(0xFF475569)),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(widget.section.label, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: slate900)),
              const SizedBox(height: 2),
              Text(widget.section.description, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: slate500, height: 1.35)),
            ]),
          ),
          const SizedBox(width: 8),
          Icon(Icons.chevron_right_rounded, size: 18, color: hover ? slate500 : const Color(0xFFCBD5E1)),
        ]),
      ),
    ),
  );
}

// ---------------------------------------------------------------- company

class _CompanySection extends StatelessWidget {
  const _CompanySection(this.api);
  final FleetApi api;
  @override
  Widget build(BuildContext context) => AsyncBody<Json>(
    load: () => api.getObject('/api/settings'),
    builder: (data, refresh) => WebPage(
      onRefresh: refresh,
      children: [_CompanyForm(api, data, refresh), _QrDocuments(api)],
    ),
  );
}

class _CompanyForm extends StatefulWidget {
  const _CompanyForm(this.api, this.data, this.refresh);
  final FleetApi api;
  final Json data;
  final Future<void> Function() refresh;
  @override
  State<_CompanyForm> createState() => _CompanyFormState();
}

class _CompanyFormState extends State<_CompanyForm> {
  static const fields = [
    ('name', 'Company name', 'e.g. Karachi Logistics (Pvt) Ltd', Icons.business_outlined),
    ('operations_email', 'Office email', 'e.g. ops@company.pk', Icons.mail_outline_rounded),
    ('phone', 'Company phone (printed on bilty)', 'e.g. +92 21 3512 4488', Icons.phone_outlined),
    ('ntn', 'NTN (printed on invoice)', 'e.g. 1234567-8', Icons.receipt_outlined),
    ('strn', 'Sales tax reg. no. (STRN / PRA / SRB)', 'e.g. 3277876123456', Icons.description_outlined),
    ('address', 'Company address (printed on bilty & invoice)', 'e.g. Plot 12, Sector 7-A, Korangi Industrial Area, Karachi', Icons.location_on_outlined),
  ];
  final form = GlobalKey<FormState>();
  late final controllers = {for (final f in fields) f.$1: TextEditingController(text: text(widget.data[f.$1], ''))};
  bool saving = false;
  bool dirty = false;

  @override
  void dispose() {
    for (final c in controllers.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> save() async {
    if (!form.currentState!.validate()) return;
    setState(() => saving = true);
    try {
      await widget.api.patch('/api/settings', {
        for (final e in controllers.entries) e.key: e.key == 'name' ? e.value.text.trim() : (e.value.text.trim().isEmpty ? null : e.value.text.trim()),
      });
      if (mounted) {
        notify(context, 'Company details saved.');
        setState(() => dirty = false);
      }
    } catch (error) {
      if (mounted) notify(context, error.toString());
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Widget input((String, String, String, IconData) f) => TextFormField(
    controller: controllers[f.$1],
    onChanged: (_) => dirty ? null : setState(() => dirty = true),
    keyboardType: f.$1 == 'operations_email' ? TextInputType.emailAddress : f.$1 == 'phone' ? TextInputType.phone : null,
    maxLines: f.$1 == 'address' ? 2 : 1,
    validator: f.$1 == 'name' ? (v) => (v?.trim().length ?? 0) < 2 ? 'Enter the company name' : null : null,
    decoration: InputDecoration(labelText: f.$2, hintText: f.$3, prefixIcon: Icon(f.$4, color: forest, size: 20)),
  );

  @override
  Widget build(BuildContext context) => _Panel(
    title: 'Company profile',
    subtitle: 'Printed on bilty, invoice and reports',
    child: Form(
      key: form,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        ResponsiveGrid(minWidth: 300, maxColumns: 2, children: [for (final f in fields.take(5)) input(f)]),
        const SizedBox(height: 16),
        input(fields.last),
        const SizedBox(height: 16),
        Row(children: [
          if (dirty) const Expanded(child: Text('You have changes that are not saved yet.', style: TextStyle(fontSize: 12, color: amberInk))) else const Spacer(),
          FilledButton.icon(
            style: _primary(),
            onPressed: saving ? null : save,
            icon: saving ? const SizedBox.square(dimension: 15, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Icon(Icons.save_outlined, size: 16),
            label: Text(saving ? 'Saving…' : 'Save company details'),
          ),
        ]),
      ]),
    ),
  );
}

// ---------------------------------------------------------------- QR documents

const _kinds = [
  ('bilty', 'Bilty', 'Consignment note: route, goods, sender, receiver, truck and driver.', Icons.local_shipping_outlined),
  ('invoice', 'Invoice', 'Freight invoice with all its bilties, tax and total.', Icons.description_outlined),
  ('receipt', 'Payment receipt', 'Money received, amount left and payment details.', Icons.receipt_long_outlined),
];

/// Settings → Company: "Open documents by QR scan" (web public-documents-panel.tsx).
class _QrDocuments extends StatefulWidget {
  const _QrDocuments(this.api);
  final FleetApi api;
  @override
  State<_QrDocuments> createState() => _QrDocumentsState();
}

class _QrDocumentsState extends State<_QrDocuments> {
  Json? status;
  bool saving = false;

  Map<String, bool> get kinds => {for (final k in _kinds) k.$1: object(status?['kinds'])[k.$1] != false};

  @override
  void initState() {
    super.initState();
    widget.api.getObject('/api/settings/public-documents').then((s) {
      if (mounted) setState(() => status = s);
    }).catchError((_) {
      if (mounted) setState(() => status = {'enabled': false, 'kinds': <String, Object?>{}});
    });
  }

  Future<void> save(bool enabled, {bool renew = false}) async {
    if (enabled && status?['enabled'] != true && !await confirmAction(context, 'Let anyone with the QR code open documents?', 'Anyone who scans a bilty, invoice or receipt QR can see that document and the documents linked to it, without logging in. Bank account numbers and driver licence numbers are partly hidden.')) {
      return;
    }
    if (renew && mounted && !await confirmAction(context, 'Make new links?', 'Every QR code printed before stops working. Print documents again to get the new QR.')) return;
    setState(() => saving = true);
    try {
      final next = object(await widget.api.patch('/api/settings/public-documents', {'enabled': enabled, 'renew': renew}));
      if (!mounted) return;
      setState(() => status = next);
      notify(context, renew ? 'New links made. Old QR codes no longer work.' : enabled ? 'Documents now open by QR scan.' : 'QR links switched off.');
    } catch (e) {
      if (mounted) notify(context, e.toString());
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  Future<void> saveKind(String key, String label, bool value) async {
    final previous = status;
    setState(() => status = {...?status, 'kinds': {...object(status?['kinds']), key: value}});
    try {
      final next = object(await widget.api.patch('/api/settings/public-documents', {'kinds': {key: value}}));
      if (!mounted) return;
      setState(() => status = next);
      notify(context, value ? '$label is shown when scanned.' : '$label is hidden. Its QR shows text only.');
    } catch (e) {
      if (mounted) {
        setState(() => status = previous);
        notify(context, e.toString());
      }
    }
  }

  Widget toggle(bool on, ValueChanged<bool>? onChanged, {bool small = false}) => Transform.scale(
    scale: small ? .8 : 1,
    child: Switch.adaptive(
      value: on,
      activeTrackColor: forest,
      inactiveTrackColor: const Color(0xFFDFE9E6),
      inactiveThumbColor: Colors.white,
      trackOutlineColor: const WidgetStatePropertyAll(Colors.transparent),
      onChanged: onChanged,
    ),
  );

  Widget bullets(IconData icon, String title, List<String> lines) => Container(
    padding: const EdgeInsets.all(16),
    decoration: BoxDecoration(color: const Color(0xFFF8FBFA), borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0xFFE3ECE8))),
    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Row(children: [
        Icon(icon, size: 15, color: forest),
        const SizedBox(width: 8),
        Text(title, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: Color(0xFF31584F))),
      ]),
      const SizedBox(height: 10),
      for (final l in lines)
        Padding(
          padding: const EdgeInsets.only(bottom: 6),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Padding(padding: EdgeInsets.only(top: 2), child: Icon(Icons.check_rounded, size: 13, color: Color(0xFF059669))),
            const SizedBox(width: 8),
            Expanded(child: Text(l, style: const TextStyle(fontSize: 12, color: Color(0xFF54736B), height: 1.35))),
          ]),
        ),
    ]),
  );

  @override
  Widget build(BuildContext context) {
    final on = status?['enabled'] == true;
    final k = kinds;
    final shown = _kinds.where((x) => k[x.$1]!).toList();
    final changed = DateTime.tryParse(text(status?['changed_at'], ''));
    return WebCard(
      borderColor: const Color(0xFFD8E5E0),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 16, 12, 16),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const IconTile(Icons.qr_code_2_rounded, size: 40, bg: Color(0xFFE8F5F1)),
            const SizedBox(width: 12),
            const Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Open documents by QR scan', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: ink)),
                SizedBox(height: 3),
                Text('Scanning the QR on a bilty, invoice or payment receipt opens it on the web, with all linked documents.', style: TextStyle(fontSize: 12, color: muted, height: 1.4)),
              ]),
            ),
            toggle(on, status == null || saving ? null : (v) => save(v)),
          ]),
        ),
        const Divider(height: 1, color: Color(0xFFE8F0ED)),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 16),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(children: [
              const Expanded(child: Text('Which documents to show', style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: Color(0xFF31584F)))),
              Text(on ? '${shown.length} of ${_kinds.length} shown' : 'Turn on the main switch first', style: const TextStyle(fontSize: 11, color: Color(0xFF91A49F))),
            ]),
            const SizedBox(height: 12),
            ResponsiveGrid(minWidth: 240, maxColumns: 3, spacing: 12, children: [
              for (final kind in _kinds)
                Opacity(
                  opacity: on ? 1 : .6,
                  child: Container(
                    padding: const EdgeInsets.fromLTRB(14, 14, 6, 14),
                    decoration: BoxDecoration(
                      color: on && k[kind.$1]! ? const Color(0xFFF3FAF7) : Colors.white,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: on && k[kind.$1]! ? const Color(0xFFBFE0D6) : const Color(0xFFE3ECE8)),
                    ),
                    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      IconTile(kind.$4, size: 36, radius: 8, bg: on && k[kind.$1]! ? forest : const Color(0xFFEEF3F1), fg: on && k[kind.$1]! ? Colors.white : muted),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(kind.$2, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: ink)),
                          const SizedBox(height: 2),
                          Text(kind.$3, style: const TextStyle(fontSize: 11, color: muted, height: 1.35)),
                          const SizedBox(height: 6),
                          Text(
                            on && k[kind.$1]! ? 'SHOWN WHEN SCANNED' : 'HIDDEN',
                            style: TextStyle(fontSize: 10, fontWeight: FontWeight.w700, letterSpacing: .8, color: on && k[kind.$1]! ? emerald : const Color(0xFF91A49F)),
                          ),
                        ]),
                      ),
                      toggle(k[kind.$1]!, !on || saving ? null : (v) => saveKind(kind.$1, kind.$2, v), small: true),
                    ]),
                  ),
                ),
            ]),
            if (on && shown.isEmpty) ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                decoration: BoxDecoration(color: _amber50, borderRadius: BorderRadius.circular(8)),
                child: const Text('All document types are hidden, so every QR shows text only.', style: TextStyle(fontSize: 12, color: _amber800)),
              ),
            ],
            if (on && k['receipt']! && !k['invoice']!) ...[
              const SizedBox(height: 12),
              const Text('The receipt QR still works with invoices hidden: it shows only the receipt.', style: TextStyle(fontSize: 11, color: Color(0xFF91A49F))),
            ],
          ]),
        ),
        const Divider(height: 1, color: Color(0xFFE8F0ED)),
        Padding(
          padding: const EdgeInsets.all(20),
          child: ResponsiveGrid(minWidth: 300, maxColumns: 2, children: [
            bullets(Icons.public_rounded, 'What the person who scans sees', const [
              'The scanned document, if its type is shown',
              'Linked documents of the shown types (invoices of a bilty, bilties of an invoice, receipts)',
              'Payment receipts with amount received and amount left',
              'Print or save each one as PDF',
            ]),
            bullets(Icons.visibility_off_outlined, 'Kept private', const [
              'Bank account, IBAN and payment reference: only the last 4 digits',
              'Driver licence number: only the last 4 digits',
              'Payment proof images (cheque / slip) are never shown',
              'Links cannot be guessed; each QR works for its own documents only',
            ]),
          ]),
        ),
        const Divider(height: 1, color: Color(0xFFE8F0ED)),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 14),
          child: Wrap(spacing: 12, runSpacing: 10, crossAxisAlignment: WrapCrossAlignment.center, alignment: WrapAlignment.spaceBetween, children: [
            Wrap(spacing: 12, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                decoration: BoxDecoration(color: on ? _emerald50 : slate100, borderRadius: BorderRadius.circular(99)),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  Container(width: 6, height: 6, decoration: BoxDecoration(color: on ? const Color(0xFF10B981) : slate400, shape: BoxShape.circle)),
                  const SizedBox(width: 6),
                  Text(
                    status == null
                        ? 'Loading…'
                        : on
                        ? (shown.isEmpty ? 'On, but all types hidden' : 'On: ${shown.map((x) => x.$2.toLowerCase()).join(', ')} open online')
                        : 'Off: QR codes show text only',
                    style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: on ? emerald : const Color(0xFF475569)),
                  ),
                ]),
              ),
              if (changed != null) Text('Changed ${DateFormat('d MMM yyyy, HH:mm').format(changed.toLocal())}', style: const TextStyle(fontSize: 11, color: Color(0xFF91A49F))),
            ]),
            if (on)
              OutlinedButton.icon(
                style: _secondary(const Color(0xFF45665D)),
                onPressed: saving ? null : () => save(true, renew: true),
                icon: const Icon(Icons.shield_outlined, size: 15),
                label: const Text('Make new links (old QR codes stop working)'),
              ),
          ]),
        ),
        Container(
          color: const Color(0xFFFBFCFC),
          padding: const EdgeInsets.fromLTRB(20, 12, 20, 12),
          child: const Text('The QR uses this website address. Print documents from your live website (not localhost) so customers can open them on their phones.', style: TextStyle(fontSize: 11, color: Color(0xFF91A49F))),
        ),
      ]),
    );
  }
}

// ---------------------------------------------------------------- preferences

class _PreferenceSection extends StatefulWidget {
  const _PreferenceSection(this.api, {required this.title, required this.items});
  final FleetApi api;
  final String title;
  final List<(String, String, String, IconData)> items;
  @override
  State<_PreferenceSection> createState() => _PreferenceSectionState();
}

class _PreferenceSectionState extends State<_PreferenceSection> {
  Json? values;
  Object? error;
  final busy = <String>{};

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    try {
      final data = await widget.api.getObject('/api/settings');
      if (mounted) setState(() => values = Map.of(object(data['settings'])));
    } catch (e) {
      if (mounted) setState(() => error = e);
    }
  }

  Future<void> toggle(String key, bool next) async {
    setState(() {
      values![key] = next;
      busy.add(key);
    });
    try {
      final updated = object(await widget.api.patch('/api/settings', {'settings': {key: next}}));
      final saved = object(updated['settings']);
      if (mounted && saved.isNotEmpty) setState(() => values = Map.of(saved));
      if (mounted) notify(context, 'Saved.');
    } catch (e) {
      if (mounted) {
        setState(() => values![key] = !next);
        notify(context, e.toString());
      }
    } finally {
      if (mounted) setState(() => busy.remove(key));
    }
  }

  @override
  Widget build(BuildContext context) {
    if (error != null) {
      return EmptyState(
        title: 'Could not load settings',
        message: '$error',
        retry: () => setState(() {
          error = null;
          load();
        }),
      );
    }
    return WebPage(onRefresh: load, children: [
      _Panel(
        title: widget.title,
        subtitle: 'Turn these on or off. Changes save right away.',
        padding: EdgeInsets.zero,
        child: values == null
            ? _loading()
            : Column(children: [
                for (final (i, item) in widget.items.indexed) ...[
                  if (i > 0) const Divider(height: 1, indent: 20, endIndent: 20, color: webDivider),
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
                    child: Row(children: [
                      IconTile(item.$4, size: 38, radius: 10, bg: const Color(0xFFF2F6F4), fg: const Color(0xFF5F7E75)),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(item.$2, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: ink)),
                          const SizedBox(height: 2),
                          Text(item.$3, style: const TextStyle(fontSize: 12, color: muted, height: 1.4)),
                        ]),
                      ),
                      const SizedBox(width: 12),
                      Switch.adaptive(
                        value: values![item.$1] != false,
                        activeTrackColor: forest,
                        inactiveTrackColor: const Color(0xFFCFDCD7),
                        inactiveThumbColor: Colors.white,
                        trackOutlineColor: const WidgetStatePropertyAll(Colors.transparent),
                        onChanged: busy.contains(item.$1) ? null : (v) => toggle(item.$1, v),
                      ),
                    ]),
                  ),
                ],
              ]),
      ),
    ]);
  }
}

// ---------------------------------------------------------------- team

class _TeamSection extends StatefulWidget {
  const _TeamSection(this.api, this.account);
  final FleetApi api;
  final FleetAccount account;
  @override
  State<_TeamSection> createState() => _TeamSectionState();
}

class _TeamSectionState extends State<_TeamSection> {
  late String view = widget.account.can('users.manage') ? 'users' : 'roles';
  @override
  Widget build(BuildContext context) {
    final options = {
      if (widget.account.can('users.manage')) 'users': 'Users',
      if (widget.account.can('roles.manage')) 'roles': 'Roles & permissions',
    };
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (options.length > 1)
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
          child: Align(alignment: Alignment.centerLeft, child: Segmented(value: view, options: options, onChanged: (v) => setState(() => view = v))),
        ),
      Expanded(child: view == 'users' ? UsersAdmin(widget.api) : RolesAdmin(widget.api)),
    ]);
  }
}

// ---------------------------------------------------------------- profiles

const _levels = {0: 'Super Admin', 1: 'Top management', 2: 'Middle management', 3: 'Lower management', 4: 'Staff / workers'};
String _levelLabel(Object? level) {
  final l = amount(level ?? 5).toInt();
  return l > 4 ? 'No role' : 'L$l · ${_levels[l]}';
}

class _ProfilesSection extends StatefulWidget {
  const _ProfilesSection(this.api, this.account);
  final FleetApi api;
  final FleetAccount account;
  @override
  State<_ProfilesSection> createState() => _ProfilesSectionState();
}

class _ProfilesSectionState extends State<_ProfilesSection> {
  List<Json>? profiles;
  Json? detail;
  String? selected;
  int page = 1;
  bool saving = false;
  final search = TextEditingController();
  final name = TextEditingController(), email = TextEditingController(), phone = TextEditingController(), title = TextEditingController();

  @override
  void initState() {
    super.initState();
    selected = text(widget.account.data['id'], '');
    if (selected!.isEmpty) selected = null;
    loadList();
    if (selected != null) loadDetail(selected!);
  }

  @override
  void dispose() {
    for (final c in [search, name, email, phone, title]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> loadList() async {
    try {
      final rows = records(await widget.api.get('/api/profiles'));
      if (!mounted) return;
      setState(() => profiles = rows);
      if (selected == null && rows.isNotEmpty) select(text(rows.firstWhere((r) => r['is_self'] == true, orElse: () => rows.first)['id']));
    } catch (e) {
      if (mounted) {
        setState(() => profiles = []);
        notify(context, e.toString());
      }
    }
  }

  Future<void> loadDetail(String id) async {
    try {
      final data = await widget.api.getObject('/api/profiles/$id');
      if (!mounted || selected != id) return;
      setState(() {
        detail = data;
        name.text = text(data['name'], '');
        email.text = text(data['email'], '');
        phone.text = text(data['phone'], '');
        title.text = text(data['job_title'], '');
      });
    } catch (e) {
      if (mounted) notify(context, e.toString());
    }
  }

  void select(String id) {
    setState(() {
      selected = id;
      detail = null;
    });
    loadDetail(id);
  }

  Future<void> save() async {
    final d = detail;
    if (d == null) return;
    if (name.text.trim().length < 2) return notify(context, 'Enter the full name.');
    setState(() => saving = true);
    try {
      await widget.api.patch('/api/profiles/${d['id']}', {
        'name': name.text.trim(),
        'phone': phone.text.trim().isEmpty ? null : phone.text.trim(),
        'job_title': title.text.trim().isEmpty ? null : title.text.trim(),
        if (d['manageable'] == true) 'email': email.text.trim(),
      });
      if (!mounted) return;
      notify(context, d['is_self'] == true ? 'Your profile was updated' : "${name.text.trim()}'s profile was updated");
      await Future.wait([loadDetail(text(d['id'])), loadList()]);
      if (d['is_self'] == true) unawaited(widget.api.reloadAccount().catchError((_) {}));
    } catch (e) {
      if (mounted) notify(context, e.toString());
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  List<Json> get filtered {
    final q = search.text.trim().toLowerCase();
    return (profiles ?? const <Json>[]).where((p) {
      if (q.isEmpty) return true;
      return [p['name'], p['email'], p['job_title'], ...records(p['roles']).map((r) => r['name'])].any((v) => text(v, '').toLowerCase().contains(q));
    }).toList();
  }

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, box) {
      final wide = box.maxWidth >= 1000;
      return WebPage(onRefresh: loadList, children: [
        WebCard(
          radius: 18,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 16, 20, 16),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const Text('User profiles', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: ink)),
                const SizedBox(height: 4),
                Text('Everyone in your company. You can edit your own profile, and profiles below your level (${_levelLabel(widget.account.data['level'])}).', style: const TextStyle(fontSize: 12, color: muted)),
              ]),
            ),
            const Divider(height: 1, color: Color(0xFFE8F0ED)),
            if (wide)
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                SizedBox(width: 300, child: _list()),
                Expanded(
                  child: Container(
                    constraints: const BoxConstraints(minHeight: 560),
                    padding: const EdgeInsets.all(20),
                    decoration: const BoxDecoration(border: Border(left: BorderSide(color: Color(0xFFE8F0ED)))),
                    child: _detail(),
                  ),
                ),
              ])
            else ...[
              _list(),
              const Divider(height: 1, color: Color(0xFFE8F0ED)),
              Padding(padding: const EdgeInsets.all(16), child: _detail()),
            ],
          ]),
        ),
      ]);
    },
  );

  Widget _list() {
    final rows = filtered;
    final pages = (rows.length / 10).ceil().clamp(1, 9999);
    final current = page.clamp(1, pages);
    final slice = rows.skip((current - 1) * 10).take(10);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Padding(
        padding: const EdgeInsets.all(12),
        child: _Search(controller: search, hint: 'Search name, email, role…', width: double.infinity, onChanged: (_) => setState(() => page = 1)),
      ),
      if (profiles == null) _loading(),
      if (profiles != null && rows.isEmpty) _empty('No users match.'),
      for (final p in slice)
        Padding(
          padding: const EdgeInsets.fromLTRB(8, 0, 8, 4),
          child: Material(
            color: selected == text(p['id']) ? _mintBg : Colors.transparent,
            borderRadius: BorderRadius.circular(10),
            child: InkWell(
              borderRadius: BorderRadius.circular(10),
              onTap: () => select(text(p['id'])),
              child: Padding(
                padding: const EdgeInsets.all(10),
                child: Row(children: [
                  Container(
                    width: 36,
                    height: 36,
                    alignment: Alignment.center,
                    decoration: BoxDecoration(color: const Color(0xFFE9F5F1), borderRadius: BorderRadius.circular(10)),
                    child: Text(initials(p['name']), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: forest)),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        Flexible(child: Text(text(p['name']), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: Color(0xFF31584F)))),
                        if (p['is_self'] == true) ...[
                          const SizedBox(width: 6),
                          Container(
                            padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                            decoration: BoxDecoration(color: forest, borderRadius: BorderRadius.circular(4)),
                            child: const Text('YOU', style: TextStyle(fontSize: 9, fontWeight: FontWeight.w600, color: Colors.white)),
                          ),
                        ],
                        if (p['editable'] != true) ...[const SizedBox(width: 6), const Icon(Icons.lock_outline_rounded, size: 12, color: Color(0xFF9AABA6))],
                      ]),
                      Text(
                        '${_levelLabel(p['level'])} · ${records(p['roles']).isEmpty ? 'No role' : text(records(p['roles']).first['name'])}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 11, color: Color(0xFF8AA098)),
                      ),
                    ]),
                  ),
                ]),
              ),
            ),
          ),
        ),
      if (rows.length > 10) _Pager(page: current, total: rows.length, pageSize: 10, onPage: (p) => setState(() => page = p)),
      const SizedBox(height: 8),
    ]);
  }

  Widget _detail() {
    final d = detail;
    if (d == null) {
      return const Padding(
        padding: EdgeInsets.all(60),
        child: Center(child: Text('Loading profile…', style: TextStyle(fontSize: 13, color: muted))),
      );
    }
    final status = text(d['status'], 'active');
    final activity = d['activity'] == null ? null : records(d['activity']);
    final self = d['is_self'] == true;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Container(
        padding: const EdgeInsets.all(20),
        decoration: BoxDecoration(borderRadius: BorderRadius.circular(16), gradient: const LinearGradient(colors: [Color(0xFFF1F8F6), Colors.white])),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Container(
            width: 64,
            height: 64,
            alignment: Alignment.center,
            decoration: BoxDecoration(color: forest, borderRadius: BorderRadius.circular(16)),
            child: Text(initials(d['name']), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: Colors.white)),
          ),
          const SizedBox(width: 16),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Wrap(spacing: 8, runSpacing: 6, crossAxisAlignment: WrapCrossAlignment.center, children: [
                Text(text(d['name']), style: const TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: ink, letterSpacing: -.3)),
                if (self) const _Badge('You', bg: _sky50, fg: _sky700),
                _Badge(
                  readable(status),
                  bg: status == 'active' ? _emerald50 : status == 'suspended' ? _rose50 : _amber50,
                  fg: status == 'active' ? emerald : status == 'suspended' ? _rose700 : amberInk,
                ),
              ]),
              const SizedBox(height: 2),
              Text(text(d['job_title'], 'Team member'), style: const TextStyle(fontSize: 13.5, color: Color(0xFF5D7A72))),
              const SizedBox(height: 8),
              Wrap(spacing: 6, runSpacing: 6, children: [
                _Badge(_levelLabel(d['level']), bg: Colors.white, fg: forest, icon: Icons.verified_user_outlined),
                for (final r in records(d['roles'])) _Badge(text(r['name']), bg: const Color(0xFFE9F5F1), fg: forest),
              ]),
            ]),
          ),
        ]),
      ),
      const SizedBox(height: 16),
      ResponsiveGrid(minWidth: 170, maxColumns: 4, spacing: 12, children: [
        for (final (icon, label, value) in [
          (Icons.mail_outline_rounded, 'EMAIL', text(d['email'])),
          (Icons.phone_outlined, 'PHONE', text(d['phone'])),
          (Icons.person_outline_rounded, 'MEMBER SINCE', _long(d['created_at'])),
          (Icons.schedule_rounded, 'LAST LOGIN', _long(d['last_login_at'])),
        ])
          Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0xFFE3ECE8))),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Icon(icon, size: 11, color: const Color(0xFF8BA099)),
                const SizedBox(width: 4),
                Text(label, style: const TextStyle(fontSize: 10, fontWeight: FontWeight.w700, color: Color(0xFF8BA099), letterSpacing: .4)),
              ]),
              const SizedBox(height: 4),
              Text(value, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: Color(0xFF31584F))),
            ]),
          ),
      ]),
      const SizedBox(height: 16),
      if (d['editable'] == true)
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(borderRadius: BorderRadius.circular(16), border: Border.all(color: const Color(0xFFE3ECE8))),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text(self ? 'Edit your profile' : 'Edit profile', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: ink)),
            const SizedBox(height: 16),
            ResponsiveGrid(minWidth: 260, maxColumns: 2, children: [
              TextField(controller: name, decoration: const InputDecoration(labelText: 'Full name', hintText: 'e.g. Muhammad Ali')),
              TextField(
                controller: email,
                enabled: d['manageable'] == true,
                keyboardType: TextInputType.emailAddress,
                decoration: InputDecoration(
                  labelText: 'Email',
                  hintText: 'e.g. name@company.pk',
                  helperText: d['manageable'] == true ? null : 'Only someone above your level can change your email',
                ),
              ),
              TextField(controller: phone, keyboardType: TextInputType.phone, decoration: const InputDecoration(labelText: 'Phone', hintText: 'e.g. +92 300 1234567')),
              TextField(controller: title, decoration: const InputDecoration(labelText: 'Designation', hintText: 'e.g. Operations Manager')),
            ]),
            const SizedBox(height: 16),
            Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, spacing: 12, runSpacing: 8, children: [
              Text(self ? 'Roles, level and status are set by someone above you.' : 'Roles and status are changed in Users & roles.', style: const TextStyle(fontSize: 11, color: Color(0xFF8AA098))),
              FilledButton.icon(
                style: _primary(),
                onPressed: saving ? null : save,
                icon: saving ? const SizedBox.square(dimension: 15, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Icon(Icons.check_rounded, size: 16),
                label: const Text('Save profile'),
              ),
            ]),
          ]),
        )
      else
        Container(
          padding: const EdgeInsets.all(12),
          decoration: BoxDecoration(color: _amber50, borderRadius: BorderRadius.circular(12), border: Border.all(color: _amber200)),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            const Icon(Icons.lock_outline_rounded, size: 15, color: _amber800),
            const SizedBox(width: 8),
            Expanded(
              child: Text(
                'View only. This profile is ${_levelLabel(d['level'])} and you are ${_levelLabel(widget.account.data['level'])}. Only a higher level with permission to manage users can change it.',
                style: const TextStyle(fontSize: 12, color: _amber800),
              ),
            ),
          ]),
        ),
      if (activity != null) ...[
        const SizedBox(height: 16),
        Container(
          decoration: BoxDecoration(borderRadius: BorderRadius.circular(16), border: Border.all(color: const Color(0xFFE3ECE8))),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            const Padding(padding: EdgeInsets.fromLTRB(16, 12, 16, 12), child: Text('Recent activity', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: ink))),
            const Divider(height: 1, color: webDivider),
            if (activity.isEmpty) _empty('No activity recorded yet.'),
            for (final (i, a) in activity.indexed) ...[
              if (i > 0) const Divider(height: 1, color: webDivider),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
                child: Row(children: [
                  Expanded(child: Text(_sentence(a['action']), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w700, color: Color(0xFF31584F)))),
                  Text(_long(a['created_at']), style: const TextStyle(fontSize: 12, color: Color(0xFF8BA099))),
                ]),
              ),
            ],
          ]),
        ),
      ],
    ]);
  }
}

// ---------------------------------------------------------------- password

class _PasswordSection extends StatefulWidget {
  const _PasswordSection(this.api);
  final FleetApi api;
  @override
  State<_PasswordSection> createState() => _PasswordSectionState();
}

class _PasswordSectionState extends State<_PasswordSection> {
  final form = GlobalKey<FormState>();
  final current = TextEditingController(), next = TextEditingController();
  bool saving = false, showCurrent = false, showNext = false;

  @override
  void dispose() {
    current.dispose();
    next.dispose();
    super.dispose();
  }

  String? rule(String? value) {
    final v = value ?? '';
    if (v.length < 10) return 'Use at least 10 characters';
    if (!RegExp('[A-Z]').hasMatch(v) || !RegExp('[a-z]').hasMatch(v) || !RegExp('[0-9]').hasMatch(v)) return 'Add an uppercase letter, a lowercase letter and a number';
    return null;
  }

  Future<void> save() async {
    if (!form.currentState!.validate()) return;
    setState(() => saving = true);
    try {
      await widget.api.changePassword(current.text, next.text);
      if (!mounted) return;
      current.clear();
      next.clear();
      notify(context, 'Password updated');
    } catch (e) {
      if (mounted) notify(context, e.toString());
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final checks = [
      ('10+ characters', next.text.length >= 10),
      ('Uppercase', RegExp('[A-Z]').hasMatch(next.text)),
      ('Lowercase', RegExp('[a-z]').hasMatch(next.text)),
      ('Number', RegExp('[0-9]').hasMatch(next.text)),
    ];
    return WebPage(children: [
      _Panel(
        title: 'Change password',
        subtitle: 'Use at least 10 characters with uppercase, lowercase and a number',
        child: Form(
          key: form,
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            ResponsiveGrid(minWidth: 280, maxColumns: 2, children: [
              TextFormField(
                controller: current,
                obscureText: !showCurrent,
                autofillHints: const [AutofillHints.password],
                validator: (v) => (v ?? '').isEmpty ? 'Enter your current password' : null,
                decoration: InputDecoration(
                  labelText: 'Current password',
                  prefixIcon: const Icon(Icons.lock_outline_rounded, color: forest, size: 20),
                  suffixIcon: IconButton(tooltip: showCurrent ? 'Hide' : 'Show', onPressed: () => setState(() => showCurrent = !showCurrent), icon: Icon(showCurrent ? Icons.visibility_off_outlined : Icons.visibility_outlined, size: 19)),
                ),
              ),
              TextFormField(
                controller: next,
                obscureText: !showNext,
                autofillHints: const [AutofillHints.newPassword],
                onChanged: (_) => setState(() {}),
                validator: rule,
                decoration: InputDecoration(
                  labelText: 'New password',
                  prefixIcon: const Icon(Icons.key_rounded, color: forest, size: 20),
                  suffixIcon: IconButton(tooltip: showNext ? 'Hide' : 'Show', onPressed: () => setState(() => showNext = !showNext), icon: Icon(showNext ? Icons.visibility_off_outlined : Icons.visibility_outlined, size: 19)),
                ),
              ),
            ]),
            const SizedBox(height: 12),
            Wrap(spacing: 8, runSpacing: 6, children: [
              for (final (label, ok) in checks)
                _Badge(label, bg: ok ? _emerald50 : slate100, fg: ok ? emerald : slate500, icon: ok ? Icons.check_rounded : Icons.circle_outlined),
            ]),
            const SizedBox(height: 16),
            Align(
              alignment: Alignment.centerRight,
              child: FilledButton.icon(
                style: _primary(),
                onPressed: saving ? null : save,
                icon: saving ? const SizedBox.square(dimension: 15, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Icon(Icons.key_rounded, size: 16),
                label: const Text('Update password'),
              ),
            ),
          ]),
        ),
      ),
    ]);
  }
}

// ---------------------------------------------------------------- two-step login

class _TwoStepSection extends StatefulWidget {
  const _TwoStepSection(this.api, {required this.canManageCompany});
  final FleetApi api;
  final bool canManageCompany;
  @override
  State<_TwoStepSection> createState() => _TwoStepSectionState();
}

class _TwoStepSectionState extends State<_TwoStepSection> {
  Json? status;
  bool? rule;
  // idle | password | scan | codes
  String stage = 'idle';
  String purpose = 'setup'; // setup | codes | off
  String secret = '', uri = '';
  List<String> codes = const [];
  bool busy = false, saved = false;
  final password = TextEditingController(), code = TextEditingController();

  @override
  void initState() {
    super.initState();
    load();
  }

  @override
  void dispose() {
    password.dispose();
    code.dispose();
    super.dispose();
  }

  Future<void> load() async {
    try {
      final data = await widget.api.getObject('/api/auth/two-factor');
      if (mounted) {
        setState(() {
          status = data;
          rule = data['companyRequiresForAdmins'] == true;
        });
      }
    } catch (e) {
      if (mounted) notify(context, e.toString());
    }
  }

  void reset() => setState(() {
    stage = 'idle';
    password.clear();
    code.clear();
    secret = '';
    uri = '';
  });

  Future<void> submitPassword() async {
    if (password.text.isEmpty) return notify(context, 'Enter your password.');
    if (purpose == 'off' && code.text.trim().isEmpty) return notify(context, 'Enter a 6-digit code or a backup code.');
    setState(() => busy = true);
    try {
      if (purpose == 'setup') {
        final result = object(await widget.api.post('/api/auth/two-factor/setup', {'password': password.text}));
        setState(() {
          secret = text(result['secret'], '');
          uri = text(result['uri'], '');
          stage = 'scan';
          code.clear();
        });
      } else if (purpose == 'codes') {
        final result = object(await widget.api.post('/api/auth/two-factor/backup-codes', {'password': password.text}));
        setState(() {
          codes = [for (final c in (result['backupCodes'] as List? ?? const [])) '$c'];
          saved = false;
          stage = 'codes';
        });
      } else {
        await widget.api.deleteWith('/api/auth/two-factor', {'password': password.text, 'code': code.text.trim()});
        if (!mounted) return;
        notify(context, 'Two-step login is off');
        reset();
        await load();
        unawaited(widget.api.reloadAccount().catchError((_) {}));
      }
      password.clear();
    } catch (e) {
      if (mounted) notify(context, e.toString());
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> confirmCode() async {
    if (code.text.length != 6) return;
    setState(() => busy = true);
    try {
      final result = object(await widget.api.put('/api/auth/two-factor/setup', {'code': code.text}));
      if (!mounted) return;
      notify(context, 'Two-step login is on');
      setState(() {
        codes = [for (final c in (result['backupCodes'] as List? ?? const [])) '$c'];
        saved = false;
        stage = 'codes';
      });
      await load();
      unawaited(widget.api.reloadAccount().catchError((_) {}));
    } catch (e) {
      if (mounted) notify(context, e.toString());
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> saveRule(bool next) async {
    setState(() => rule = next);
    try {
      await widget.api.patch('/api/settings', {'settings': {'require_two_factor_admins': next}});
      if (mounted) notify(context, next ? 'Two-step login is now required for company admins' : 'Two-step login is now optional for company admins');
      await load();
    } catch (e) {
      if (mounted) {
        setState(() => rule = !next);
        notify(context, e.toString());
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final s = status;
    if (s == null) return WebPage(children: [WebCard(child: _loading())]);
    final enabled = s['enabled'] == true;
    final mustKeep = s['requiredForMe'] == true && s['companyRequiresForAdmins'] == true;
    return WebPage(onRefresh: load, children: [
      if (mustKeep && !enabled)
        Container(
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(color: _amber50, borderRadius: BorderRadius.circular(14), border: Border.all(color: _amber200)),
          child: const Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Icon(Icons.shield_outlined, size: 18, color: Color(0xFF78350F)),
            SizedBox(width: 12),
            Expanded(
              child: Text.rich(
                TextSpan(children: [
                  TextSpan(text: 'Your company requires two-step login for company admins. ', style: TextStyle(fontWeight: FontWeight.w600)),
                  TextSpan(text: 'Turn it on below to keep using FleetPulse.'),
                ]),
                style: TextStyle(fontSize: 13.5, color: Color(0xFF78350F)),
              ),
            ),
          ]),
        ),
      _Panel(
        title: 'Two-step login',
        icon: Icons.smartphone_rounded,
        subtitle: 'After your password, FleetPulse asks for a 6-digit code from an app on your phone (Google Authenticator, Microsoft Authenticator or Authy). A stolen password alone is then not enough.',
        aside: _Badge(enabled ? 'On' : 'Off', bg: enabled ? const Color(0xFFE9F5F1) : const Color(0xFFF2F6F4), fg: enabled ? forest : const Color(0xFF5F7E75), icon: enabled ? Icons.verified_user_outlined : Icons.remove_moderator_outlined),
        child: switch (stage) {
          'password' => _passwordStep(),
          'scan' => _scanStep(),
          'codes' => _codesStep(),
          _ => enabled ? _onView(s, mustKeep) : Align(
            alignment: Alignment.centerLeft,
            child: FilledButton.icon(
              style: _primary(),
              onPressed: () => setState(() {
                purpose = 'setup';
                stage = 'password';
              }),
              icon: const Icon(Icons.verified_user_outlined, size: 17),
              label: const Text('Turn on two-step login'),
            ),
          ),
        },
      ),
      if (widget.canManageCompany)
        WebCard(
          radius: 18,
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
          child: Wrap(alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, spacing: 16, runSpacing: 12, children: [
            ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 640),
              child: const Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                IconTile(Icons.key_rounded, size: 40, bg: Color(0xFFF2F6F4), fg: Color(0xFF5F7E75)),
                SizedBox(width: 12),
                Flexible(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text('Require for company admins', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: ink)),
                    SizedBox(height: 3),
                    Text(
                      'Company admins (Level 1) can change almost everything, so their accounts matter most. When on, an admin without two-step login is sent here to turn it on before using the app.',
                      style: TextStyle(fontSize: 12, color: muted, height: 1.4),
                    ),
                  ]),
                ),
              ]),
            ),
            Row(mainAxisSize: MainAxisSize.min, children: [
              Switch.adaptive(value: rule == true, activeTrackColor: forest, inactiveTrackColor: const Color(0xFFCFDCD7), inactiveThumbColor: Colors.white, trackOutlineColor: const WidgetStatePropertyAll(Colors.transparent), onChanged: saveRule),
              const SizedBox(width: 6),
              Text(rule == true ? 'Required' : 'Optional', style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: Color(0xFF36574E))),
            ]),
          ]),
        ),
    ]);
  }

  Widget _onView(Json s, bool mustKeep) {
    final left = amount(s['backupCodesLeft']).toInt();
    final on = DateTime.tryParse(text(s['enabledAt'], ''));
    Widget fact(String label, String value, [Color color = ink]) => Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0xFFE8F0ED))),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(label, style: const TextStyle(fontSize: 12, color: webLabel)),
        const SizedBox(height: 4),
        Text(value, style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: color)),
      ]),
    );
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      ResponsiveGrid(minWidth: 220, maxColumns: 2, spacing: 12, children: [
        fact('Turned on', on == null ? '—' : DateFormat('d MMM yyyy').format(on.toLocal())),
        fact('Backup codes left', '$left of 10', left <= 3 ? amberInk : ink),
      ]),
      const SizedBox(height: 16),
      Wrap(spacing: 8, runSpacing: 8, children: [
        OutlinedButton.icon(
          style: _secondary(),
          onPressed: () => setState(() {
            purpose = 'codes';
            stage = 'password';
          }),
          icon: const Icon(Icons.refresh_rounded, size: 16),
          label: const Text('New backup codes'),
        ),
        if (!mustKeep)
          OutlinedButton.icon(
            style: _secondary(_rose700),
            onPressed: () => setState(() {
              purpose = 'off';
              stage = 'password';
            }),
            icon: const Icon(Icons.remove_moderator_outlined, size: 16),
            label: const Text('Turn off'),
          ),
      ]),
    ]);
  }

  Widget _passwordStep() => Align(
    alignment: Alignment.centerLeft,
    child: ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 380),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(
          purpose == 'setup'
              ? 'Enter your password to start.'
              : purpose == 'codes'
              ? 'Enter your password. Your old backup codes will stop working.'
              : 'Enter your password and a code from your app (or a backup code).',
          style: const TextStyle(fontSize: 13.5, color: Color(0xFF36574E)),
        ),
        const SizedBox(height: 12),
        TextField(
          controller: password,
          autofocus: true,
          obscureText: true,
          autofillHints: const [AutofillHints.password],
          onSubmitted: (_) => purpose == 'off' ? null : submitPassword(),
          decoration: const InputDecoration(hintText: 'Your password', prefixIcon: Icon(Icons.lock_outline_rounded, size: 19, color: forest)),
        ),
        if (purpose == 'off') ...[
          const SizedBox(height: 12),
          TextField(
            controller: code,
            autofillHints: const [AutofillHints.oneTimeCode],
            onSubmitted: (_) => submitPassword(),
            style: const TextStyle(letterSpacing: 3),
            decoration: const InputDecoration(hintText: '6-digit code or backup code', prefixIcon: Icon(Icons.pin_outlined, size: 19, color: forest)),
          ),
        ],
        const SizedBox(height: 12),
        Row(children: [
          FilledButton.icon(
            style: _primary(purpose == 'off' ? _rose700 : forest),
            onPressed: busy ? null : submitPassword,
            icon: busy ? const SizedBox.square(dimension: 15, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : Icon(purpose == 'off' ? Icons.remove_moderator_outlined : Icons.arrow_forward_rounded, size: 16),
            label: Text(purpose == 'off' ? 'Turn off' : 'Continue'),
          ),
          const SizedBox(width: 8),
          OutlinedButton(style: _secondary(), onPressed: reset, child: const Text('Cancel')),
        ]),
      ]),
    ),
  );

  Widget _scanStep() {
    final grouped = RegExp('.{1,4}').allMatches(secret).map((m) => m.group(0)).join(' ');
    final qr = Column(children: [
      Container(
        padding: const EdgeInsets.all(10),
        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(14), border: Border.all(color: const Color(0xFFE8F0ED))),
        child: uri.isEmpty ? const SizedBox.square(dimension: 180) : QrImageView(data: uri, size: 180, padding: EdgeInsets.zero, eyeStyle: const QrEyeStyle(eyeShape: QrEyeShape.square, color: Color(0xFF153D34)), dataModuleStyle: const QrDataModuleStyle(dataModuleShape: QrDataModuleShape.square, color: Color(0xFF153D34))),
      ),
      const SizedBox(height: 8),
      const Text('Scan with your authenticator app', style: TextStyle(fontSize: 11, color: webLabel)),
    ]);
    Widget step(int n, InlineSpan body) => Padding(
      padding: const EdgeInsets.only(bottom: 6),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        SizedBox(width: 20, child: Text('$n.', style: const TextStyle(fontSize: 13.5, color: Color(0xFF36574E)))),
        Expanded(child: Text.rich(body, style: const TextStyle(fontSize: 13.5, color: Color(0xFF36574E), height: 1.4))),
      ]),
    );
    const b = TextStyle(fontWeight: FontWeight.w600);
    final form = ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: 460),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        step(1, const TextSpan(children: [TextSpan(text: 'Open the authenticator app on your phone and tap '), TextSpan(text: '+', style: b), TextSpan(text: ' / '), TextSpan(text: 'Add account', style: b), TextSpan(text: '.')])),
        step(2, const TextSpan(children: [TextSpan(text: 'Scan the QR code. It appears as '), TextSpan(text: 'FleetPulse', style: b), TextSpan(text: '.')])),
        step(3, const TextSpan(text: 'Type the 6-digit code the app shows.')),
        const SizedBox(height: 10),
        Theme(
          data: Theme.of(context).copyWith(dividerColor: Colors.transparent),
          child: Container(
            decoration: BoxDecoration(borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0xFFE8F0ED))),
            child: ExpansionTile(
              dense: true,
              tilePadding: const EdgeInsets.symmetric(horizontal: 12),
              childrenPadding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
              expandedCrossAxisAlignment: CrossAxisAlignment.start,
              title: const Text('Cannot scan? Enter this key instead', style: TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: Color(0xFF36574E))),
              children: [
                Row(children: [
                  Flexible(
                    child: Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
                      decoration: BoxDecoration(color: const Color(0xFFF6FAF8), borderRadius: BorderRadius.circular(8)),
                      child: SelectableText(grouped, style: const TextStyle(fontSize: 13, letterSpacing: 1.2, color: ink, fontWeight: FontWeight.w600)),
                    ),
                  ),
                  IconButton(
                    tooltip: 'Copy key',
                    onPressed: () async {
                      await Clipboard.setData(ClipboardData(text: secret));
                      if (mounted) notify(context, 'Key copied');
                    },
                    icon: const Icon(Icons.copy_rounded, size: 16),
                  ),
                ]),
                const SizedBox(height: 4),
                const Text('Account: your email · Type: time based', style: TextStyle(fontSize: 12, color: Color(0xFF5F7E75))),
              ],
            ),
          ),
        ),
        const SizedBox(height: 14),
        SizedBox(
          width: 200,
          child: TextField(
            controller: code,
            autofocus: true,
            keyboardType: TextInputType.number,
            maxLength: 6,
            textAlign: TextAlign.center,
            inputFormatters: [FilteringTextInputFormatter.digitsOnly],
            autofillHints: const [AutofillHints.oneTimeCode],
            onChanged: (_) => setState(() {}),
            onSubmitted: (_) => confirmCode(),
            style: const TextStyle(fontSize: 18, letterSpacing: 8, fontWeight: FontWeight.w600),
            decoration: const InputDecoration(hintText: '123456', counterText: ''),
          ),
        ),
        const SizedBox(height: 14),
        Row(children: [
          FilledButton.icon(
            style: _primary(),
            onPressed: busy || code.text.length != 6 ? null : confirmCode,
            icon: busy ? const SizedBox.square(dimension: 15, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white)) : const Icon(Icons.check_rounded, size: 16),
            label: const Text('Turn on'),
          ),
          const SizedBox(width: 8),
          OutlinedButton(style: _secondary(), onPressed: reset, child: const Text('Cancel')),
        ]),
      ]),
    );
    return LayoutBuilder(
      builder: (context, box) => box.maxWidth >= 640
          ? Row(crossAxisAlignment: CrossAxisAlignment.start, children: [qr, const SizedBox(width: 24), Expanded(child: form)])
          : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Center(child: qr), const SizedBox(height: 20), form]),
    );
  }

  Widget _codesStep() {
    final all = 'FleetPulse backup codes\nEach code works once. Keep them somewhere safe.\n\n${codes.join('\n')}\n';
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: _amber50, borderRadius: BorderRadius.circular(12), border: Border.all(color: _amber200)),
        child: const Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(Icons.shield_outlined, size: 17, color: Color(0xFF78350F)),
          SizedBox(width: 10),
          Expanded(
            child: Text.rich(
              TextSpan(children: [
                TextSpan(text: 'Save these backup codes now. ', style: TextStyle(fontWeight: FontWeight.w600)),
                TextSpan(text: 'If you lose your phone, each code lets you sign in once. They will not be shown again.'),
              ]),
              style: TextStyle(fontSize: 13.5, color: Color(0xFF78350F)),
            ),
          ),
        ]),
      ),
      const SizedBox(height: 14),
      Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(color: const Color(0xFFF6FAF8), borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0xFFE8F0ED))),
        child: Wrap(spacing: 10, runSpacing: 10, children: [
          for (final c in codes)
            Container(
              width: 130,
              padding: const EdgeInsets.symmetric(vertical: 8),
              alignment: Alignment.center,
              decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(8), border: Border.all(color: const Color(0xFFE8F0ED))),
              child: SelectableText(c, style: const TextStyle(fontSize: 14, letterSpacing: 1.5, fontWeight: FontWeight.w600, color: ink)),
            ),
        ]),
      ),
      const SizedBox(height: 14),
      Wrap(spacing: 8, runSpacing: 8, children: [
        OutlinedButton.icon(
          style: _secondary(),
          onPressed: () async {
            await Clipboard.setData(ClipboardData(text: all));
            if (!mounted) return;
            setState(() => saved = true);
            notify(context, 'Backup codes copied');
          },
          icon: const Icon(Icons.copy_rounded, size: 16),
          label: const Text('Copy codes'),
        ),
        FilledButton.icon(
          style: _primary(),
          onPressed: saved ? reset : null,
          icon: const Icon(Icons.check_rounded, size: 16),
          label: const Text('I saved them'),
        ),
      ]),
    ]);
  }
}

// ---------------------------------------------------------------- sessions

class _SessionsSection extends StatefulWidget {
  const _SessionsSection(this.api, {required this.canManage});
  final FleetApi api;
  final bool canManage;
  @override
  State<_SessionsSection> createState() => _SessionsSectionState();
}

class _SessionsSectionState extends State<_SessionsSection> {
  String scope = 'mine';
  List<Json>? rows;
  String? busy;

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    try {
      final data = records(await widget.api.get('/api/auth/sessions', scope == 'company' ? {'scope': 'company'} : null));
      if (mounted) setState(() => rows = data);
    } catch (e) {
      if (mounted) {
        setState(() => rows = []);
        notify(context, e.toString());
      }
    }
  }

  Future<void> run(String key, Future<String> Function() action) async {
    setState(() => busy = key);
    try {
      final message = await action();
      if (mounted) notify(context, message);
      await load();
    } catch (e) {
      if (mounted) notify(context, e.toString());
    } finally {
      if (mounted) setState(() => busy = null);
    }
  }

  Future<void> endOne(Json s) async {
    if (!await confirmAction(context, 'Sign out this device?', '${_device(s['user_agent'])} will need to sign in again.')) return;
    await run(text(s['id']), () async {
      await widget.api.delete('/api/auth/sessions/${s['id']}');
      return 'Device signed out';
    });
  }

  Future<void> endOthers() async {
    if (!await confirmAction(context, 'Sign out all other devices?', 'Every device except this one will need to sign in again.')) return;
    await run('others', () async {
      final result = object(await widget.api.deleteWith('/api/auth/sessions/others'));
      return '${count(result['ended'])} device(s) signed out';
    });
  }

  Future<void> endUser(Json s) async {
    if (!await confirmAction(context, 'Sign out ${text(s['user_name'], 'this person')} everywhere?', 'All of their devices will need to sign in again.')) return;
    await run('user-${s['user_id']}', () async {
      final result = object(await widget.api.deleteWith('/api/users/${s['user_id']}/sessions'));
      return '${count(result['ended'])} device(s) signed out';
    });
  }

  @override
  Widget build(BuildContext context) {
    final list = rows;
    final others = (list ?? const <Json>[]).where((s) => s['current'] != true).length;
    return WebPage(onRefresh: load, children: [
      _Panel(
        title: scope == 'company' ? 'Everyone signed in' : 'Your devices',
        icon: Icons.devices_rounded,
        subtitle: scope == 'company'
            ? 'Every device signed in to this company. Sign out any you do not recognise.'
            : 'Devices where you are signed in. If you do not recognise one, sign it out and change your password.',
        padding: EdgeInsets.zero,
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 14, 20, 14),
            child: Wrap(spacing: 8, runSpacing: 8, alignment: WrapAlignment.spaceBetween, crossAxisAlignment: WrapCrossAlignment.center, children: [
              if (widget.canManage)
                Segmented(
                  value: scope,
                  options: const {'mine': 'My devices', 'company': 'Whole company'},
                  onChanged: (v) => setState(() {
                    scope = v;
                    rows = null;
                    load();
                  }),
                )
              else
                const SizedBox.shrink(),
              if (scope == 'mine')
                OutlinedButton.icon(
                  style: _secondary(_rose700),
                  onPressed: others == 0 || busy != null ? null : endOthers,
                  icon: const Icon(Icons.logout_rounded, size: 16),
                  label: Text(others == 0 ? 'No other devices' : 'Sign out other devices ($others)'),
                ),
            ]),
          ),
          const Divider(height: 1, color: webDivider),
          if (list == null) _loading(),
          if (list != null && list.isEmpty) _empty('No active sessions.', icon: Icons.devices_rounded),
          for (final (i, s) in (list ?? const <Json>[]).indexed) ...[
            if (i > 0) const Divider(height: 1, indent: 20, endIndent: 20, color: webDivider),
            _sessionRow(s),
          ],
        ]),
      ),
    ]);
  }

  Widget _sessionRow(Json s) {
    final current = s['current'] == true;
    final company = scope == 'company';
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 14),
      child: Row(children: [
        IconTile(_deviceIcon(s['user_agent']), size: 40, radius: 12, bg: current ? const Color(0xFFE9F5F1) : slate100, fg: current ? forest : const Color(0xFF475569)),
        const SizedBox(width: 14),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Wrap(spacing: 8, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
              Text(company ? text(s['user_name'], 'Unknown user') : _device(s['user_agent']), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: slate900)),
              if (current) const _Badge('This device', bg: Color(0xFFE9F5F1), fg: forest),
            ]),
            const SizedBox(height: 2),
            Text(
              [if (company) _device(s['user_agent']), text(s['ip_address'], ''), 'Active ${_ago(s['last_seen_at'])}', 'Signed in ${_short(s['created_at'])}'].where((v) => v.isNotEmpty).join(' · '),
              style: const TextStyle(fontSize: 12, color: slate500),
            ),
            if (company && text(s['user_email'], '').isNotEmpty) Text(text(s['user_email']), style: const TextStyle(fontSize: 11.5, color: slate400)),
          ]),
        ),
        const SizedBox(width: 8),
        if (!current)
          busy == s['id']
              ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2))
              : PopupMenuButton<String>(
                  tooltip: 'Sign out',
                  onSelected: (v) => v == 'one' ? endOne(s) : endUser(s),
                  itemBuilder: (_) => [
                    const PopupMenuItem(value: 'one', child: Text('Sign out this device')),
                    if (company) PopupMenuItem(value: 'user', child: Text('Sign out ${text(s['user_name'], 'user')} everywhere')),
                  ],
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    decoration: BoxDecoration(borderRadius: BorderRadius.circular(10), border: Border.all(color: slate200)),
                    child: const Row(mainAxisSize: MainAxisSize.min, children: [
                      Icon(Icons.logout_rounded, size: 15, color: _rose700),
                      SizedBox(width: 6),
                      Text('Sign out', style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w600, color: _rose700)),
                    ]),
                  ),
                ),
      ]),
    );
  }
}

// ---------------------------------------------------------------- shared log list

/// Server-paged list with search and one dropdown filter (audit, errors, archive).
abstract class _LogState<T extends StatefulWidget> extends State<T> {
  final search = TextEditingController();
  Timer? debounce;
  int page = 1;
  String filter = '';
  Json? data;
  Object? error;
  final open = <String>{};

  FleetApi get api;
  String get path;
  String get filterKey;
  Map<String, String> get extra => const {};

  @override
  void initState() {
    super.initState();
    load();
  }

  @override
  void dispose() {
    debounce?.cancel();
    search.dispose();
    super.dispose();
  }

  Future<void> load() async {
    try {
      final result = await api.getObject(path, {
        'page': '$page',
        'pageSize': '25',
        if (search.text.trim().isNotEmpty) 'q': search.text.trim(),
        if (filter.isNotEmpty) filterKey: filter,
        ...extra,
      });
      if (mounted) {
        setState(() {
          data = result;
          error = null;
        });
      }
    } catch (e) {
      if (mounted) setState(() => error = e);
    }
  }

  void typed(String _) {
    debounce?.cancel();
    debounce = Timer(const Duration(milliseconds: 350), () {
      page = 1;
      load();
    });
  }

  void setFilter(String value) {
    setState(() {
      filter = value;
      page = 1;
    });
    load();
  }

  Widget dropdown(Map<String, String> options) => Container(
    height: 40,
    padding: const EdgeInsets.symmetric(horizontal: 12),
    decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(12), border: Border.all(color: slate200)),
    child: DropdownButtonHideUnderline(
      child: DropdownButton<String>(
        value: options.containsKey(filter) ? filter : '',
        isDense: true,
        borderRadius: BorderRadius.circular(12),
        style: Theme.of(context).textTheme.bodyMedium!.copyWith(fontSize: 13.5, color: slate700),
        items: [for (final e in options.entries) DropdownMenuItem(value: e.key, child: Text(e.value))],
        onChanged: (v) => setFilter(v ?? ''),
      ),
    ),
  );

  Widget frame({required String title, required String subtitle, required IconData icon, required List<Widget> tools, required Widget Function(Json row) row, required String empty, Widget? aside}) {
    final rows = data == null ? null : records(data!['rows']);
    return WebPage(onRefresh: load, children: [
      _Panel(
        title: title,
        subtitle: subtitle,
        icon: icon,
        aside: aside,
        padding: EdgeInsets.zero,
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 14, 20, 14),
            child: Wrap(spacing: 8, runSpacing: 8, crossAxisAlignment: WrapCrossAlignment.center, children: [
              _Search(controller: search, hint: 'Search', width: 280, onChanged: typed),
              ...tools,
              IconButton(tooltip: 'Refresh', onPressed: load, icon: const Icon(Icons.refresh_rounded, size: 19, color: slate500)),
            ]),
          ),
          const Divider(height: 1, color: webDivider),
          if (error != null) _empty('Could not load: $error', icon: Icons.error_outline_rounded, color: _rose700),
          if (error == null && rows == null) _loading(),
          if (error == null && rows != null && rows.isEmpty) _empty(empty),
          if (error == null)
            for (final (i, r) in (rows ?? const <Json>[]).indexed) ...[if (i > 0) const Divider(height: 1, color: webDivider), row(r)],
          if (rows != null && rows.isNotEmpty) ...[
            const Divider(height: 1, color: webDivider),
            _Pager(
              page: page,
              total: amount(data!['total']).toInt(),
              pageSize: 25,
              onPage: (p) {
                setState(() => page = p);
                load();
              },
            ),
          ],
        ]),
      ),
    ]);
  }

  void toggle(String id) => setState(() => open.contains(id) ? open.remove(id) : open.add(id));

  Map<String, String> entityOptions(String all, [Map<String, String> names = const {}]) => {
    '': all,
    for (final e in (data?['entities'] as List? ?? const [])) '$e': names['$e'] ?? readable('$e'),
  };
}

// ---------------------------------------------------------------- activity history

class _AuditSection extends StatefulWidget {
  const _AuditSection(this.api);
  final FleetApi api;
  @override
  State<_AuditSection> createState() => _AuditSectionState();
}

class _AuditSectionState extends _LogState<_AuditSection> {
  @override
  FleetApi get api => widget.api;
  @override
  String get path => '/api/audit';
  @override
  String get filterKey => 'entity';

  @override
  Widget build(BuildContext context) => frame(
    title: 'Activity history',
    subtitle: 'Who changed what and when, with old and new values. Tap a row to see the details.',
    icon: Icons.history_rounded,
    tools: [dropdown(entityOptions('All records'))],
    empty: 'No changes match.',
    row: (row) {
      final id = text(row['id']);
      final v = _verb(text(row['action'], ''));
      final meta = object(row['metadata']);
      final changes = object(meta['changes']);
      final expanded = open.contains(id);
      return InkWell(
        onTap: () => toggle(id),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Container(
                width: 64,
                height: 22,
                alignment: Alignment.center,
                decoration: BoxDecoration(color: v.$2, borderRadius: BorderRadius.circular(6)),
                child: Text(v.$1, style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: v.$3)),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(_auditTitle(row), style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: slate900)),
                  const SizedBox(height: 2),
                  Text(
                    '${text(row['actor_name'], 'System')} · ${readable(row['entity_type'])} · ${_long(row['created_at'])}${changes.isEmpty ? '' : ' · ${changes.length} field${changes.length == 1 ? '' : 's'} changed'}',
                    style: const TextStyle(fontSize: 12, color: slate500),
                  ),
                ]),
              ),
              Icon(expanded ? Icons.expand_less_rounded : Icons.expand_more_rounded, size: 20, color: slate400),
            ]),
            if (expanded) ...[
              const SizedBox(height: 10),
              Container(
                margin: const EdgeInsets.only(left: 76),
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(color: slate50, borderRadius: BorderRadius.circular(10), border: Border.all(color: slate100)),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  if (changes.isEmpty)
                    const Text('No field changes recorded.', style: TextStyle(fontSize: 12, color: slate500))
                  else
                    for (final e in changes.entries)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 6),
                        child: Wrap(spacing: 6, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                          Text(readable(e.key), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: slate700)),
                          _Badge(_value(object(e.value)['from']), bg: _rose50, fg: _rose700),
                          const Icon(Icons.arrow_forward_rounded, size: 13, color: slate400),
                          _Badge(_value(object(e.value)['to']), bg: _emerald50, fg: emerald),
                        ]),
                      ),
                  const SizedBox(height: 4),
                  Text(
                    [if (text(row['actor_email'], '').isNotEmpty) row['actor_email'], if (text(row['ip_address'], '').isNotEmpty) 'IP ${row['ip_address']}', if (text(row['user_agent'], '').isNotEmpty) _device(row['user_agent'])].join(' · '),
                    style: const TextStyle(fontSize: 11, color: slate400),
                  ),
                ]),
              ),
            ],
          ]),
        ),
      );
    },
  );
}

String _sentence(Object? action) {
  final t = text(action, '').replaceAll(RegExp(r'[._]'), ' ');
  return t.isEmpty ? '—' : '${t[0].toUpperCase()}${t.substring(1)}';
}

String _value(Object? v) {
  if (v == null || (v is String && v.isEmpty)) return 'empty';
  if (v is bool) return v ? 'Yes' : 'No';
  final s = v is Map || v is List ? '…' : '$v';
  return s.length > 60 ? '${s.substring(0, 60)}…' : s;
}

// ---------------------------------------------------------------- error log

class _ErrorsSection extends StatefulWidget {
  const _ErrorsSection(this.api);
  final FleetApi api;
  @override
  State<_ErrorsSection> createState() => _ErrorsSectionState();
}

class _ErrorsSectionState extends _LogState<_ErrorsSection> {
  @override
  FleetApi get api => widget.api;
  @override
  String get path => '/api/errors';
  @override
  String get filterKey => 'level';

  @override
  Widget build(BuildContext context) {
    final last = object(data?['last24h']);
    final errs = amount(last['errors']).toInt(), warns = amount(last['warnings']).toInt();
    return frame(
      title: 'Error log',
      subtitle: 'Failed requests with status, message and Error ID. Share the Error ID with support.',
      icon: Icons.warning_amber_rounded,
      aside: data == null
          ? null
          : Wrap(spacing: 6, children: [
              _Badge('$errs error${errs == 1 ? '' : 's'} · 24h', bg: errs > 0 ? _rose50 : _emerald50, fg: errs > 0 ? _rose700 : emerald),
              if (warns > 0) _Badge('$warns warning${warns == 1 ? '' : 's'}', bg: _amber50, fg: amberInk),
            ]),
      tools: [dropdown(const {'': 'Errors and warnings', 'error': 'Errors only', 'warning': 'Warnings only'})],
      empty: 'No errors. Everything is running fine.',
      row: (row) {
        final id = text(row['id']);
        final error = row['level'] == 'error';
        final expanded = open.contains(id);
        return InkWell(
          onTap: () => toggle(id),
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Container(
                  width: 52,
                  height: 22,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(color: error ? _rose50 : _amber50, borderRadius: BorderRadius.circular(6)),
                  child: Text(text(row['status'], '—'), style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: error ? _rose700 : amberInk)),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(text(row['message']), maxLines: expanded ? null : 2, overflow: expanded ? null : TextOverflow.ellipsis, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: slate900)),
                    const SizedBox(height: 2),
                    Text(
                      [text(row['method'], ''), text(row['path'], ''), text(row['user_name'], ''), _long(row['created_at'])].where((v) => v.isNotEmpty).join(' · '),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 12, color: slate500),
                    ),
                  ]),
                ),
                Icon(expanded ? Icons.expand_less_rounded : Icons.expand_more_rounded, size: 20, color: slate400),
              ]),
              if (expanded) ...[
                const SizedBox(height: 10),
                Container(
                  margin: const EdgeInsets.only(left: 64),
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(color: slate50, borderRadius: BorderRadius.circular(10), border: Border.all(color: slate100)),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      const Text('Error ID ', style: TextStyle(fontSize: 12, color: slate500)),
                      Flexible(child: SelectableText(text(row['request_id'], text(row['id'])), style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600, color: slate700))),
                      IconButton(
                        tooltip: 'Copy Error ID',
                        visualDensity: VisualDensity.compact,
                        onPressed: () async {
                          await Clipboard.setData(ClipboardData(text: text(row['request_id'], text(row['id']))));
                          if (mounted) notify(this.context, 'Error ID copied');
                        },
                        icon: const Icon(Icons.copy_rounded, size: 14),
                      ),
                    ]),
                    if (text(row['error_code'], '').isNotEmpty) Text('Code: ${row['error_code']}', style: const TextStyle(fontSize: 12, color: slate700)),
                    if (text(row['user_email'], '').isNotEmpty) Text('User: ${row['user_email']}', style: const TextStyle(fontSize: 12, color: slate700)),
                    if (text(row['ip_address'], '').isNotEmpty) Text('IP: ${row['ip_address']} · ${_device(row['user_agent'])}', style: const TextStyle(fontSize: 12, color: slate700)),
                    if (row['details'] != null && row['details'] is! String || text(row['details'], '').isNotEmpty) ...[
                      const SizedBox(height: 6),
                      SelectableText(row['details'] is String ? text(row['details']) : '${row['details']}', style: const TextStyle(fontSize: 11.5, color: slate500)),
                    ],
                    if (text(row['stack'], '').isNotEmpty) ...[
                      const SizedBox(height: 6),
                      Container(
                        constraints: const BoxConstraints(maxHeight: 180),
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(color: Colors.white, borderRadius: BorderRadius.circular(8), border: Border.all(color: slate100)),
                        child: SingleChildScrollView(child: SelectableText(text(row['stack']), style: const TextStyle(fontSize: 11, color: slate500))),
                      ),
                    ],
                  ]),
                ),
              ],
            ]),
          ),
        );
      },
    );
  }
}

// ---------------------------------------------------------------- archive

const _entityNames = {
  'client': 'Customer',
  'driver': 'Driver',
  'vehicle': 'Vehicle',
  'invoice': 'Invoice',
  'maintenance': 'Maintenance',
  'shipment': 'Booking',
  'expense': 'Expense',
};

class _ArchiveSection extends StatefulWidget {
  const _ArchiveSection(this.api);
  final FleetApi api;
  @override
  State<_ArchiveSection> createState() => _ArchiveSectionState();
}

class _ArchiveSectionState extends _LogState<_ArchiveSection> {
  @override
  FleetApi get api => widget.api;
  String? busy;
  @override
  String get path => '/api/archive';
  @override
  String get filterKey => 'entity';

  Future<void> restore(Json row) async {
    setState(() => busy = text(row['id']));
    try {
      await widget.api.post('/api/archive/${row['id']}/restore', const {});
      if (mounted) notify(context, '${text(row['label'])} restored');
      await load();
    } catch (e) {
      if (mounted) notify(context, e.toString());
    } finally {
      if (mounted) setState(() => busy = null);
    }
  }

  Future<void> purge(Json row) async {
    final related = amount(row['related_rows']).toInt();
    if (!await confirmAction(
      context,
      'Delete forever?',
      '${text(row['label'])} will be removed for good${related > 0 ? ' with $related linked record${related == 1 ? '' : 's'}' : ''}. This cannot be undone.',
    )) {
      return;
    }
    setState(() => busy = text(row['id']));
    try {
      await widget.api.delete('/api/archive/${row['id']}');
      if (mounted) notify(context, 'Deleted forever');
      await load();
    } catch (e) {
      if (mounted) notify(context, e.toString());
    } finally {
      if (mounted) setState(() => busy = null);
    }
  }

  @override
  Widget build(BuildContext context) => frame(
    title: 'Archive',
    subtitle: 'Deleted records stay here for 30 days. Restore one to bring it back, or delete it forever.',
    icon: Icons.inventory_2_outlined,
    tools: [dropdown(entityOptions('All types', _entityNames))],
    empty: 'The archive is empty.',
    row: (row) {
      final days = amount(row['days_left']).toInt();
      final type = text(row['entity_type'], '');
      final working = busy == text(row['id']);
      return Padding(
        padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
        child: Row(children: [
          IconTile(
            switch (type) {
              'client' => Icons.business_outlined,
              'driver' => Icons.badge_outlined,
              'vehicle' => Icons.local_shipping_outlined,
              'invoice' => Icons.receipt_long_outlined,
              'maintenance' => Icons.build_outlined,
              'shipment' => Icons.inventory_2_outlined,
              'expense' => Icons.payments_outlined,
              _ => Icons.description_outlined,
            },
            size: 38,
            radius: 10,
            bg: slate100,
            fg: const Color(0xFF475569),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Wrap(spacing: 8, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                Text(text(row['label']), style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, color: slate900)),
                _Badge(_entityNames[type] ?? readable(type)),
              ]),
              const SizedBox(height: 2),
              Text(
                'Deleted ${_short(row['archived_at'])} by ${text(row['archived_by_name'], 'someone')}${amount(row['related_rows']) > 0 ? ' · ${count(row['related_rows'])} linked' : ''}',
                style: const TextStyle(fontSize: 12, color: slate500),
              ),
            ]),
          ),
          const SizedBox(width: 8),
          _Badge(days <= 0 ? 'Deletes today' : '$days day${days == 1 ? '' : 's'} left', bg: days <= 5 ? _amber50 : slate100, fg: days <= 5 ? amberInk : slate500),
          const SizedBox(width: 8),
          if (working)
            const Padding(padding: EdgeInsets.all(10), child: SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2)))
          else ...[
            IconButton(tooltip: 'Restore', onPressed: () => restore(row), icon: const Icon(Icons.restore_rounded, size: 19, color: forest)),
            IconButton(tooltip: 'Delete forever', onPressed: () => purge(row), icon: const Icon(Icons.delete_forever_outlined, size: 19, color: _rose700)),
          ],
        ]),
      );
    },
  );
}
