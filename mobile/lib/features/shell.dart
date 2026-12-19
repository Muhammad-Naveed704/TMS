import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import 'package:window_manager/window_manager.dart';

import '../core/api.dart';
import '../ui/design.dart';
import 'access.dart';
import 'trips.dart';
import 'expenses.dart';
import 'management.dart';
import 'reports.dart';
import 'safety.dart';
import 'settings.dart';
import 'operations.dart';
import 'overview.dart';
import 'profit.dart';
import 'resources.dart';
import 'shipments.dart';
import 'tracking.dart';
import 'workshop.dart';

// The app frame, laid out like the web TMS (components/layout/sidebar.tsx and topbar.tsx):
// a white left menu in three groups that closes to an icon bar, and a top bar with the page
// title, today's date, alerts and the profile menu. On a phone the menu is a drawer.

class _Page {
  const _Page(
    this.id,
    this.label,
    this.subtitle,
    this.icon,
    this.href,
    this.build, {
    this.hint = '',
    this.countText,
  });
  final String id, label, subtitle, href, hint;
  final IconData icon;
  final String? countText;
  final Widget Function() build;
}

class _Group {
  const _Group(this.label, this.pages);
  final String label;
  final List<_Page> pages;
}

/// Alerts for the bell and the menu badges, shared by the whole frame (refreshed every minute).
class _Alerts extends ChangeNotifier {
  _Alerts(this.api);
  final FleetApi api;
  List<Json> items = [];
  Map<String, num> counts = {};
  bool loaded = false;
  final seen = <String>{};
  Timer? _timer;

  void start() {
    unawaited(refresh());
    _timer = Timer.periodic(
      const Duration(minutes: 1),
      (_) => unawaited(refresh()),
    );
  }

  Future<void> refresh() async {
    try {
      final data = await api.getObject('/api/notifications');
      items = records(data['items']);
      counts = {
        for (final entry in object(data['counts']).entries)
          entry.key: amount(entry.value),
      };
      loaded = true;
      notifyListeners();
    } catch (_) {
      /* keep the last alerts */
    }
  }

  int get unread => items.where((item) => !seen.contains(item['id'])).length;
  void markAllRead() {
    seen.addAll(items.map((item) => text(item['id'], '')));
    notifyListeners();
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }
}

class OwnerShell extends StatefulWidget {
  const OwnerShell({
    super.key,
    required this.api,
    required this.account,
    required this.onToggleTheme,
    required this.darkMode,
  });
  final FleetApi api;
  final FleetAccount account;
  final VoidCallback onToggleTheme;
  final bool darkMode;
  @override
  State<OwnerShell> createState() => _OwnerShellState();
}

class _OwnerShellState extends State<OwnerShell> {
  String selected = 'overview';
  final seen = <String>{};
  final pageNavigators = <String, GlobalKey<NavigatorState>>{};
  bool collapsed = false;
  final scaffold = GlobalKey<ScaffoldState>();
  late final alerts = _Alerts(widget.api);

  FleetApi get api => widget.api;
  FleetAccount get account => widget.account;

  @override
  void initState() {
    super.initState();
    if (!account.platform) alerts.start();
  }

  @override
  void dispose() {
    alerts.dispose();
    super.dispose();
  }

  // Everyone in a company opens Settings (password, two-step login, sessions); sections follow permissions.
  bool get canSettings => !account.platform;

  List<_Group> groups() {
    if (account.platform) {
      return [
        _Group('Platform', [
          _Page(
            'overview',
            'Overview',
            'Companies and platform health',
            Icons.speed_rounded,
            '/',
            () => OwnerOverview(api: api, account: account),
          ),
          _Page(
            'companies',
            'Companies',
            'Every company on FleetPulse',
            Icons.apartment_outlined,
            '/companies',
            () => CompaniesScreen(api),
          ),
          _Page(
            'activity',
            'Activity',
            'Platform activity',
            Icons.history_rounded,
            '/activity',
            () => PlatformActivityScreen(api),
          ),
        ]),
      ];
    }
    bool can(String permission) => account.can(permission);
    return [
      _Group('Daily work', [
        if (can('nav.control_tower'))
          _Page(
            'overview',
            'Dashboard',
            "Today's work at a glance",
            Icons.speed_rounded,
            '/',
            () => OwnerOverview(api: api, account: account, onOpen: open),
            hint: "Today's work and money at a glance",
          ),
        if (can('nav.shipments'))
          _Page(
            'orders',
            'Shipments',
            'Bookings, trucks and deliveries',
            Icons.inventory_2_outlined,
            '/shipments',
            () => ShipmentsScreen(
              api,
              account: account,
              onTrack: () => open('tracking'),
            ),
            hint: 'Bookings, bilty and delivery status',
            countText: '{count} bookings in progress',
          ),
        if (can('nav.tracking'))
          _Page(
            'tracking',
            'Live tracking',
            'Fleet positions and planned trips',
            Icons.map_outlined,
            '/tracking',
            () => TrackingScreen(api),
            hint: 'Where every truck is right now',
          ),
        if (can('nav.routes'))
          _Page(
            'trips',
            'Trip planning',
            'Put shipments on trucks',
            Icons.assignment_outlined,
            '/routes',
            () => TripsScreen(api, account),
            hint: 'Give bookings a truck and driver',
            countText: '{count} bookings without a truck',
          ),
      ]),
      _Group('Records', [
        if (can('nav.fleet'))
          _Page(
            'fleet',
            'Vehicles',
            'Trucks, capacity and service dates',
            Icons.local_shipping_outlined,
            '/fleet',
            () => VehiclesPage(api),
            hint: 'Trucks, papers and status',
          ),
        if (can('nav.drivers'))
          _Page(
            'drivers',
            'Drivers',
            'Driving hours, safety and who is free',
            Icons.groups_outlined,
            '/drivers',
            () => DriversPage(api),
            hint: 'Drivers, licences and duty',
          ),
        if (can('nav.clients'))
          _Page(
            'clients',
            'Customer CRM',
            'Contacts, credit and balances',
            Icons.apartment_outlined,
            '/clients',
            () => CustomersPage(api),
            hint: 'Customers, contacts and balances',
          ),
        if (can('nav.maintenance'))
          _Page(
            'workshop',
            'Maintenance',
            'Job cards, MRER bills and preventive service',
            Icons.build_outlined,
            '/maintenance/workshop',
            () => WorkshopScreen(api, account),
            hint: 'Truck service and repairs',
            countText: '{count} services due',
          ),
        if (can('nav.expenses'))
          _Page(
            'expenses',
            'Fuel & expenses',
            'Fuel, tolls and other costs',
            Icons.paid_outlined,
            '/expenses',
            () => ExpensesPage(api),
            hint: 'Diesel, tolls and trip costs',
          ),
        if (can('nav.invoices'))
          _Page(
            'invoices',
            'Invoices & payments',
            'Invoices and money to receive',
            Icons.description_outlined,
            '/invoices',
            () => InvoicesPage(api),
            hint: 'Bills, payments and receipts',
            countText: '{count} invoices overdue',
          ),
      ]),
      _Group('Reports', [
        if (can('nav.analytics'))
          _Page(
            'analytics',
            'Reports',
            'Business reports',
            Icons.bar_chart_rounded,
            '/analytics',
            () => ReportsScreen(api),
            hint: 'Business reports and charts',
          ),
        if (can('nav.profit'))
          _Page(
            'profit',
            'Trip profit',
            'Kiraya minus trip expenses, by trip, truck, route or customer.',
            Icons.trending_up_rounded,
            '/profit',
            () => ProfitScreen(api),
            hint: 'Profit or loss of each trip',
          ),
        if (can('nav.compliance'))
          _Page(
            'compliance',
            'Safety & documents',
            'Accidents and expiring papers',
            Icons.verified_user_outlined,
            '/compliance',
            () => SafetyScreen(api),
            hint: 'Expiring papers and problems',
            countText: '{count} open problems',
          ),
      ]),
    ].where((group) => group.pages.isNotEmpty).toList();
  }

  List<_Page> footer() => [
    if (!account.platform && canSettings)
      _Page(
        'settings',
        'Settings',
        'Account security, company details and team access',
        Icons.settings_outlined,
        '/settings',
        () => SettingsScreen(api, account),
        hint: 'Company, users and security',
      ),
    _Page(
      'account',
      'Account',
      'Profile, password and sign out',
      Icons.person_outline_rounded,
      '/account',
      () => AccountHub(api, account),
      hint: 'Profile, password and sign out',
    ),
  ];

  List<_Page> get pages => [
    for (final group in groups()) ...group.pages,
    ...footer(),
  ];

  void open(String id) {
    if (!pages.any((page) => page.id == id)) return;
    if (id == selected) {
      pageNavigators[id]?.currentState?.popUntil((route) => route.isFirst);
      return;
    }
    setState(() {
      seen.add(selected);
      selected = id;
      seen.add(id);
    });
  }

  /// Opens the page for a web link (search results and alerts use web paths).
  void openHref(String href) {
    final path = Uri.tryParse(href)?.path ?? href;
    final match =
        pages
            .where((page) => page.href != '/' && path.startsWith(page.href))
            .toList()
          ..sort((a, b) => b.href.length.compareTo(a.href.length));
    if (match.isNotEmpty) {
      open(match.first.id);
    } else if (path == '/') {
      open('overview');
    }
  }

  Future<void> search() async {
    final href = await showDialog<String>(
      context: context,
      barrierColor: const Color(0x73082D27),
      builder: (_) => _SearchDialog(api: api, pages: pages),
    );
    if (href != null) openHref(href);
  }

  @override
  Widget build(BuildContext context) {
    final all = pages;
    final index = all
        .indexWhere((page) => page.id == selected)
        .clamp(0, all.length - 1);
    final current = all[index];
    final content = IndexedStack(
      index: index,
      sizing: StackFit.expand,
      children: [
        for (final page in all)
          KeyedSubtree(
            key: ValueKey(page.id),
            child: page.id == current.id || seen.contains(page.id)
                ? TickerMode(
                    enabled: page.id == current.id,
                    child: Navigator(
                      key: pageNavigators.putIfAbsent(
                        page.id,
                        () => GlobalKey<NavigatorState>(),
                      ),
                      onGenerateRoute: (_) =>
                          MaterialPageRoute<void>(builder: (_) => page.build()),
                    ),
                  )
                : const SizedBox.shrink(),
          ),
      ],
    );
    return CallbackShortcuts(
      bindings: {
        const SingleActivator(LogicalKeyboardKey.keyK, control: true): search,
        const SingleActivator(LogicalKeyboardKey.keyK, meta: true): search,
      },
      child: Focus(
        autofocus: true,
        child: LayoutBuilder(
          builder: (context, size) {
            final desktop = size.maxWidth >= 1024;
            final rail = desktop && collapsed;
            Widget menu({required bool drawer}) => ListenableBuilder(
              listenable: alerts,
              builder: (context, _) => _Sidebar(
                groups: groups(),
                footer: footer(),
                selected: current.id,
                rail: rail && !drawer,
                counts: alerts.counts,
                onSelect: (id) {
                  if (drawer) Navigator.of(context).pop();
                  open(id);
                },
                onToggle: drawer
                    ? () => Navigator.of(context).pop()
                    : () => setState(() => collapsed = !collapsed),
                onSearch: () {
                  if (drawer) Navigator.of(context).pop();
                  search();
                },
                drawer: drawer,
              ),
            );
            return Scaffold(
              key: scaffold,
              backgroundColor: widget.darkMode
                  ? const Color(0xFF111715)
                  : canvas,
              drawer: desktop
                  ? null
                  : Drawer(
                      width: 280,
                      backgroundColor: Theme.of(context).colorScheme.surface,
                      shape: const RoundedRectangleBorder(),
                      child: menu(drawer: true),
                    ),
              body: Column(
                children: [
                  Expanded(
                    child: Row(
                      children: [
                        if (desktop)
                          AnimatedContainer(
                            duration: MediaQuery.disableAnimationsOf(context)
                                ? Duration.zero
                                : const Duration(milliseconds: 260),
                            curve: Curves.easeOutCubic,
                            width: rail ? 72 : 260,
                            child: menu(drawer: false),
                          ),
                        Expanded(
                          child: Column(
                            children: [
                              _TopBar(
                                title: current.label,
                                subtitle: current.subtitle,
                                account: account,
                                api: api,
                                alerts: account.platform ? null : alerts,
                                desktop: desktop,
                                onMenu: () =>
                                    scaffold.currentState?.openDrawer(),
                                onSearch: search,
                                onToggleTheme: widget.onToggleTheme,
                                darkMode: widget.darkMode,
                                onOpenHref: openHref,
                                onAccount: () => open('account'),
                                onSettings: canSettings && !account.platform
                                    ? () => open('settings')
                                    : null,
                              ),
                              Expanded(child: content),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            );
          },
        ),
      ),
    );
  }
}

class DesktopTitleBar extends StatelessWidget {
  const DesktopTitleBar({super.key});

  @override
  Widget build(BuildContext context) {
    final window = WindowManager.instance.getCurrent();
    return Container(
      height: 42,
      decoration: BoxDecoration(
        color: Theme.of(context).colorScheme.surface,
        border: Border(
          bottom: BorderSide(color: Theme.of(context).colorScheme.outline),
        ),
      ),
      child: LayoutBuilder(
        builder: (context, constraints) => Row(
          children: [
            Expanded(
              child: DragToMoveArea(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 14),
                  child: Row(
                    children: [
                      const BrandMark(size: 25),
                      const SizedBox(width: 9),
                      Text(
                        'FleetPulse',
                        style: TextStyle(
                          color: Theme.of(context).colorScheme.onSurface,
                          fontSize: 14,
                          fontWeight: FontWeight.w800,
                          letterSpacing: -.35,
                        ),
                      ),
                      if (constraints.maxWidth >= 700) ...[
                        const SizedBox(width: 9),
                        Container(width: 1, height: 15, color: line),
                        const SizedBox(width: 9),
                        const Text(
                          'TRANSPORT MANAGEMENT',
                          style: TextStyle(
                            color: muted,
                            fontSize: 9,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 1.1,
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ),
            _WindowControl(
              icon: Icons.remove_rounded,
              tooltip: 'Minimize',
              onTap: () => window?.minimize(),
            ),
            _WindowControl(
              icon: Icons.crop_square_rounded,
              tooltip: 'Maximize or restore',
              onTap: () {
                if (window?.isMaximized == true) {
                  window?.restore();
                } else {
                  window?.maximize();
                }
              },
            ),
            _WindowControl(
              icon: Icons.close_rounded,
              tooltip: 'Close',
              close: true,
              onTap: () => window?.close(),
            ),
          ],
        ),
      ),
    );
  }
}

class _WindowControl extends StatelessWidget {
  const _WindowControl({
    required this.icon,
    required this.tooltip,
    required this.onTap,
    this.close = false,
  });
  final IconData icon;
  final String tooltip;
  final VoidCallback onTap;
  final bool close;

  @override
  Widget build(BuildContext context) => Semantics(
    label: tooltip,
    button: true,
    child: Material(
      color: Colors.transparent,
      child: InkWell(
        onTap: onTap,
        hoverColor: close ? const Color(0xFFE5484D) : mint,
        child: SizedBox(
          width: 48,
          height: 42,
          child: Center(child: Icon(icon, size: 17, color: ink)),
        ),
      ),
    ),
  );
}

class _Sidebar extends StatelessWidget {
  const _Sidebar({
    required this.groups,
    required this.footer,
    required this.selected,
    required this.rail,
    required this.counts,
    required this.onSelect,
    required this.onToggle,
    required this.onSearch,
    required this.drawer,
  });
  final List<_Group> groups;
  final List<_Page> footer;
  final String selected;
  final bool rail, drawer;
  final Map<String, num> counts;
  final ValueChanged<String> onSelect;
  final VoidCallback onToggle, onSearch;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      color: Theme.of(context).colorScheme.surface,
      border: Border(
        right: BorderSide(color: Theme.of(context).colorScheme.outline),
      ),
    ),
    child: SafeArea(
      right: false,
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: rail ? 8 : 12, vertical: 16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (rail) ...[
              Center(
                child: Tooltip(
                  message: 'Dashboard',
                  child: InkWell(
                    onTap: () => onSelect(groups.first.pages.first.id),
                    child: const _Logo(size: 32),
                  ),
                ),
              ),
              const SizedBox(height: 6),
              _RailButton(
                icon: Icons.menu_rounded,
                tip: 'Open menu',
                onTap: onToggle,
              ),
              _RailButton(
                icon: Icons.search_rounded,
                tip: 'Search (Ctrl + K)',
                onTap: onSearch,
              ),
              const Padding(
                padding: EdgeInsets.only(top: 6),
                child: Divider(color: Color(0xFFE8F0ED)),
              ),
            ] else ...[
              Padding(
                padding: const EdgeInsets.fromLTRB(8, 0, 0, 16),
                child: Row(
                  children: [
                    const _Logo(size: 32),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'FleetPulse',
                            style: TextStyle(
                              fontSize: 17,
                              fontWeight: FontWeight.w700,
                              color: Theme.of(context).colorScheme.onSurface,
                              letterSpacing: -.5,
                            ),
                          ),
                          Text(
                            'TRANSPORT & CUSTOMER SYSTEM',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 9,
                              fontWeight: FontWeight.w600,
                              color: Color(0xFF8AA098),
                              letterSpacing: .9,
                            ),
                          ),
                        ],
                      ),
                    ),
                    IconButton(
                      tooltip: drawer ? 'Close navigation' : 'Close menu',
                      onPressed: onToggle,
                      icon: Icon(
                        drawer
                            ? Icons.close_rounded
                            : Icons.keyboard_double_arrow_left_rounded,
                        size: 19,
                        color: const Color(0xFF8AA098),
                      ),
                    ),
                  ],
                ),
              ),
              InkWell(
                onTap: onSearch,
                borderRadius: BorderRadius.circular(12),
                child: Container(
                  height: 40,
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  decoration: BoxDecoration(
                    color: const Color(0xFFF6FAF8),
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: line),
                  ),
                  child: Row(
                    children: [
                      const Icon(Icons.search_rounded, size: 17, color: muted),
                      const SizedBox(width: 8),
                      const Expanded(
                        child: Text(
                          'Search...',
                          style: TextStyle(color: muted, fontSize: 14),
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 6,
                          vertical: 2,
                        ),
                        decoration: BoxDecoration(
                          color: Colors.white,
                          borderRadius: BorderRadius.circular(6),
                          border: Border.all(color: line),
                        ),
                        child: const Text(
                          'Ctrl K',
                          style: TextStyle(fontSize: 10, color: muted),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 16),
            ],
            Expanded(
              child: ScrollConfiguration(
                behavior: ScrollConfiguration.of(context)
                    .copyWith(scrollbars: false),
                child: ListView(
                  padding: EdgeInsets.zero,
                  children: [
                    for (final (i, group) in groups.indexed)
                      _NavGroup(
                        group: group,
                        first: i == 0,
                        rail: rail,
                        selected: selected,
                        counts: counts,
                        onSelect: onSelect,
                      ),
                  ],
                ),
              ),
            ),
            const Divider(color: Color(0xFFE8F0ED)),
            const SizedBox(height: 8),
            if (rail)
              for (final page in footer)
                _NavItem(
                  page: page,
                  rail: true,
                  active: page.id == selected,
                  count: 0,
                  onTap: () => onSelect(page.id),
                )
            else
              Row(
                children: [
                  for (final page in footer)
                    Expanded(
                      child: TextButton.icon(
                        onPressed: () => onSelect(page.id),
                        style: TextButton.styleFrom(
                          foregroundColor: Theme.of(context)
                              .colorScheme
                              .onSurface,
                          backgroundColor: page.id == selected
                              ? (Theme.of(context).brightness == Brightness.dark
                                    ? const Color(0xFF174A3E)
                                    : mint)
                              : null,
                          minimumSize: const Size(0, 40),
                          textStyle: const TextStyle(
                            fontFamily: fontFamily,
                            fontSize: 13,
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                        icon: Icon(page.icon, size: 17),
                        label: Text(
                          page.label,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                    ),
                ],
              ),
          ],
        ),
      ),
    ),
  );
}

class _Logo extends StatelessWidget {
  const _Logo({this.size = 32});
  final double size;
  @override
  Widget build(BuildContext context) => BrandMark(size: size);
}

class _RailButton extends StatelessWidget {
  const _RailButton({
    required this.icon,
    required this.tip,
    required this.onTap,
  });
  final IconData icon;
  final String tip;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) => Center(
    child: Tooltip(
      message: tip,
      preferBelow: false,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: SizedBox.square(
          dimension: 40,
          child: Icon(icon, size: 19, color: const Color(0xFF36574E)),
        ),
      ),
    ),
  );
}

class _NavGroup extends StatefulWidget {
  const _NavGroup({
    required this.group,
    required this.first,
    required this.rail,
    required this.selected,
    required this.counts,
    required this.onSelect,
  });
  final _Group group;
  final bool first, rail;
  final String selected;
  final Map<String, num> counts;
  final ValueChanged<String> onSelect;
  @override
  State<_NavGroup> createState() => _NavGroupState();
}

class _NavGroupState extends State<_NavGroup> {
  bool open = true;
  @override
  Widget build(BuildContext context) {
    final items = [
      for (final page in widget.group.pages)
        _NavItem(
          page: page,
          rail: widget.rail,
          active: page.id == widget.selected,
          count: (widget.counts[page.href] ?? 0).toInt(),
          onTap: () => widget.onSelect(page.id),
        ),
    ];
    if (widget.rail) {
      return Column(
        children: [
          if (!widget.first)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 6),
              child: Divider(color: Color(0xFFE8F0ED)),
            ),
          ...items,
        ],
      );
    }
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          InkWell(
            onTap: () => setState(() => open = !open),
            borderRadius: BorderRadius.circular(8),
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      widget.group.label.toUpperCase(),
                      style: const TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                        color: Color(0xFF8AA098),
                        letterSpacing: 1.5,
                      ),
                    ),
                  ),
                  AnimatedRotation(
                    turns: open ? 0 : -.25,
                    duration: const Duration(milliseconds: 200),
                    child: const Icon(
                      Icons.expand_more_rounded,
                      size: 15,
                      color: Color(0xFF8AA098),
                    ),
                  ),
                ],
              ),
            ),
          ),
          AnimatedSize(
            duration: const Duration(milliseconds: 260),
            curve: Curves.easeOutCubic,
            alignment: Alignment.topCenter,
            child: open
                ? Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: items,
                  )
                : const SizedBox(width: double.infinity),
          ),
        ],
      ),
    );
  }
}

class _NavItem extends StatelessWidget {
  const _NavItem({
    required this.page,
    required this.rail,
    required this.active,
    required this.count,
    required this.onTap,
  });
  final _Page page;
  final bool rail, active;
  final int count;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final countLabel = count > 0
        ? (page.countText ?? '{count} need attention').replaceAll(
            '{count}',
            '$count',
          )
        : null;
    final dark = Theme.of(context).brightness == Brightness.dark;
    final iconColor = dark
        ? (active ? const Color(0xFF71DCBE) : const Color(0xFFA5B8B0))
        : (active ? forest : const Color(0xFF5F7E75));
    final icon = Stack(
      clipBehavior: Clip.none,
      children: [
        Icon(page.icon, size: 19, color: iconColor),
        if (rail && count > 0)
          Positioned(
            right: -3,
            top: -3,
            child: Container(
              width: 9,
              height: 9,
              decoration: BoxDecoration(
                color: orange,
                shape: BoxShape.circle,
                border: Border.all(color: Colors.white, width: 2),
              ),
            ),
          ),
      ],
    );
    final body = Material(
      color: active
          ? (dark ? const Color(0xFF174A3E) : mint)
          : Colors.transparent,
      borderRadius: BorderRadius.circular(12),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        hoverColor: dark ? const Color(0xFF25342F) : const Color(0xFFF2F7F5),
        child: SizedBox(
          height: 40,
          width: rail ? 40 : null,
          child: rail
              ? Center(child: icon)
              : Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 10),
                  child: Row(
                    children: [
                      SizedBox(width: 28, child: Center(child: icon)),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          page.label,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 14,
                            fontWeight: active
                                ? FontWeight.w600
                                : FontWeight.w500,
                            color: dark
                                ? (active
                                      ? const Color(0xFF8AE8CD)
                                      : Colors.white)
                                : (active ? forest : const Color(0xFF36574E)),
                          ),
                        ),
                      ),
                      if (count > 0)
                        Tooltip(
                          message: countLabel ?? '',
                          child: Container(
                            height: 20,
                            constraints: const BoxConstraints(minWidth: 20),
                            padding: const EdgeInsets.symmetric(horizontal: 6),
                            alignment: Alignment.center,
                            decoration: BoxDecoration(
                              color: active
                                  ? Colors.white
                                  : const Color(0xFFEEF3F1),
                              borderRadius: BorderRadius.circular(6),
                              border: active
                                  ? Border.all(color: const Color(0xFFCFE6DE))
                                  : null,
                            ),
                            child: Text(
                              count > 999 ? '999+' : '$count',
                              style: TextStyle(
                                fontSize: 11,
                                fontWeight: FontWeight.w600,
                                color: active
                                    ? forest
                                    : const Color(0xFF5F7E75),
                              ),
                            ),
                          ),
                        ),
                    ],
                  ),
                ),
        ),
      ),
    );
    return Padding(
      padding: const EdgeInsets.only(bottom: 4),
      child: rail
          ? Center(
              child: Tooltip(
                message: [
                  page.label,
                  ?countLabel,
                  if (page.hint.isNotEmpty) page.hint,
                ].join('\n'),
                preferBelow: false,
                child: body,
              ),
            )
          : body,
    );
  }
}

class _TopBar extends StatelessWidget {
  const _TopBar({
    required this.title,
    required this.subtitle,
    required this.account,
    required this.api,
    required this.alerts,
    required this.desktop,
    required this.onMenu,
    required this.onSearch,
    required this.onToggleTheme,
    required this.darkMode,
    required this.onOpenHref,
    required this.onAccount,
    required this.onSettings,
  });
  final String title, subtitle;
  final FleetAccount account;
  final FleetApi api;
  final _Alerts? alerts;
  final bool desktop;
  final VoidCallback onMenu, onSearch, onAccount;
  final VoidCallback onToggleTheme;
  final bool darkMode;
  final VoidCallback? onSettings;
  final ValueChanged<String> onOpenHref;

  void _showLanguage(BuildContext context) => showDialog<void>(
    context: context,
    builder: (context) => AlertDialog(
      title: const Text('Language'),
      content: const ListTile(
        leading: Icon(Icons.translate_rounded, color: forest),
        title: Text('English'),
        subtitle: Text('Current app language'),
        trailing: Icon(Icons.check_circle_rounded, color: forest),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(context),
          child: const Text('Close'),
        ),
      ],
    ),
  );

  void _showHelp(BuildContext context) => showAboutDialog(
    context: context,
    applicationName: 'FleetPulse',
    applicationVersion: '1.0.0',
    applicationIcon: const BrandMark(size: 42),
    children: [
      const Text('Transport Management System'),
      const SizedBox(height: 8),
      const Text('Search: Ctrl + K · Use the left menu to open each module.'),
      Text('Server: ${api.serverLabel}'),
    ],
  );

  @override
  Widget build(BuildContext context) {
    final wide = desktop && MediaQuery.sizeOf(context).width >= 1280;
    final compact = !desktop;
    return Material(
      color: Theme.of(context).colorScheme.surface,
      child: SafeArea(
        bottom: false,
        child: Container(
          height: 76,
          padding: EdgeInsets.symmetric(horizontal: desktop ? 32 : 12),
          decoration: const BoxDecoration(
            border: Border(bottom: BorderSide(color: line)),
          ),
          child: Row(
            children: [
              if (!desktop) ...[
                _BoxButton(
                  icon: Icons.menu_rounded,
                  tip: 'Open menu',
                  onTap: onMenu,
                ),
                const SizedBox(width: 8),
                const BrandMark(size: 28),
                const SizedBox(width: 8),
              ],
              Expanded(
                child: Column(
                  mainAxisAlignment: MainAxisAlignment.center,
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.w700,
                        color: Theme.of(context).colorScheme.onSurface,
                        letterSpacing: -.5,
                      ),
                    ),
                    if (MediaQuery.sizeOf(context).width >= 600)
                      Text(
                        subtitle,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 12, color: muted),
                      ),
                  ],
                ),
              ),
              if (!desktop && !compact) ...[
                _BoxButton(
                  icon: Icons.search_rounded,
                  tip: 'Search',
                  onTap: onSearch,
                ),
                const SizedBox(width: 8),
              ],
              if (wide) ...[
                Container(
                  height: 36,
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  decoration: BoxDecoration(
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: line),
                  ),
                  child: Row(
                    children: [
                      const Icon(
                        Icons.calendar_today_outlined,
                        size: 15,
                        color: Color(0xFF45665D),
                      ),
                      const SizedBox(width: 8),
                      Text(
                        DateFormat('EEE, dd MMM yyyy').format(DateTime.now()),
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w700,
                          color: Color(0xFF45665D),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 10),
              ],
              if (!compact) ...[
                _BoxButton(
                  icon: darkMode
                      ? Icons.light_mode_outlined
                      : Icons.dark_mode_outlined,
                  tip: darkMode ? 'Light mode' : 'Dark mode',
                  onTap: onToggleTheme,
                ),
                const SizedBox(width: 7),
                _BoxButton(
                  icon: Icons.translate_rounded,
                  tip: 'Language',
                  onTap: () => _showLanguage(context),
                ),
                const SizedBox(width: 7),
                _BoxButton(
                  icon: Icons.help_outline_rounded,
                  tip: 'Help & information',
                  onTap: () => _showHelp(context),
                ),
                const SizedBox(width: 9),
              ] else ...[
                PopupMenuButton<String>(
                  tooltip: 'Search, appearance, language and help',
                  icon: const Icon(Icons.more_horiz_rounded),
                  onSelected: (value) {
                    if (value == 'search') onSearch();
                    if (value == 'appearance') onToggleTheme();
                    if (value == 'language') _showLanguage(context);
                    if (value == 'help') _showHelp(context);
                  },
                  itemBuilder: (_) => const [
                    PopupMenuItem(
                      value: 'search',
                      child: ListTile(
                        leading: Icon(Icons.search_rounded),
                        title: Text('Search'),
                      ),
                    ),
                    PopupMenuItem(
                      value: 'appearance',
                      child: ListTile(
                        leading: Icon(Icons.dark_mode_outlined),
                        title: Text('Dark mode'),
                      ),
                    ),
                    PopupMenuItem(
                      value: 'language',
                      child: ListTile(
                        leading: Icon(Icons.translate_rounded),
                        title: Text('Language'),
                      ),
                    ),
                    PopupMenuItem(
                      value: 'help',
                      child: ListTile(
                        leading: Icon(Icons.help_outline_rounded),
                        title: Text('Help & information'),
                      ),
                    ),
                  ],
                ),
              ],
              if (alerts != null) ...[
                _Bell(
                  alerts: alerts!,
                  onOpenHref: onOpenHref,
                  onSettings: onSettings,
                ),
                const SizedBox(width: 10),
              ],
              _ProfileButton(
                account: account,
                api: api,
                compact: !desktop,
                onAccount: onAccount,
                onSettings: onSettings,
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _BoxButton extends StatelessWidget {
  const _BoxButton({
    required this.icon,
    required this.tip,
    required this.onTap,
    this.badge,
  });
  final IconData icon;
  final String tip;
  final VoidCallback onTap;
  final int? badge;
  @override
  Widget build(BuildContext context) => Tooltip(
    message: tip,
    child: Material(
      color: Colors.white,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: const BorderSide(color: Color(0xFFE2E8F0)),
      ),
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(12),
        child: SizedBox.square(
          dimension: 40,
          child: Stack(
            clipBehavior: Clip.none,
            alignment: Alignment.center,
            children: [
              Icon(icon, size: 19, color: const Color(0xFF475569)),
              if ((badge ?? 0) > 0)
                Positioned(
                  right: -6,
                  top: -6,
                  child: Container(
                    height: 20,
                    constraints: const BoxConstraints(minWidth: 20),
                    padding: const EdgeInsets.symmetric(horizontal: 4),
                    alignment: Alignment.center,
                    decoration: BoxDecoration(
                      color: const Color(0xFFF43F5E),
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(color: Colors.white, width: 2),
                    ),
                    child: Text(
                      badge! > 9 ? '9+' : '$badge',
                      style: const TextStyle(
                        color: Colors.white,
                        fontSize: 10,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ),
                ),
            ],
          ),
        ),
      ),
    ),
  );
}

class _Bell extends StatelessWidget {
  const _Bell({
    required this.alerts,
    required this.onOpenHref,
    required this.onSettings,
  });
  final _Alerts alerts;
  final ValueChanged<String> onOpenHref;
  final VoidCallback? onSettings;

  Future<void> show(BuildContext context) async {
    final box = context.findRenderObject() as RenderBox;
    final origin = box.localToGlobal(Offset.zero);
    final screen = MediaQuery.sizeOf(context);
    final width = screen.width - 32 < 380 ? screen.width - 32 : 380.0;
    final href = await showDialog<String>(
      context: context,
      barrierColor: Colors.transparent,
      builder: (context) => Stack(
        children: [
          Positioned(
            top: origin.dy + box.size.height + 10,
            right: (screen.width - origin.dx - box.size.width).clamp(
              16,
              screen.width,
            ),
            width: width,
            child: Material(
              color: Colors.white,
              elevation: 18,
              shadowColor: const Color(0x33000000),
              shape: RoundedRectangleBorder(
                borderRadius: BorderRadius.circular(16),
                side: const BorderSide(color: line),
              ),
              clipBehavior: Clip.antiAlias,
              child: ListenableBuilder(
                listenable: alerts,
                builder: (context, _) => Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Padding(
                      padding: const EdgeInsets.fromLTRB(16, 12, 8, 12),
                      child: Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                const Text(
                                  'Notifications',
                                  style: TextStyle(
                                    fontWeight: FontWeight.w600,
                                    fontSize: 14,
                                    color: ink,
                                  ),
                                ),
                                Text(
                                  '${alerts.items.length} ${alerts.items.length == 1 ? 'alert' : 'alerts'} · ${alerts.unread} unread',
                                  style: const TextStyle(
                                    fontSize: 11,
                                    color: muted,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          TextButton.icon(
                            onPressed: alerts.unread == 0
                                ? null
                                : alerts.markAllRead,
                            icon: const Icon(Icons.done_all_rounded, size: 15),
                            label: const Text(
                              'Mark all read',
                              style: TextStyle(fontSize: 12),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const Divider(),
                    ConstrainedBox(
                      constraints: const BoxConstraints(maxHeight: 420),
                      child: !alerts.loaded
                          ? const Padding(
                              padding: EdgeInsets.all(24),
                              child: Center(
                                child: Text(
                                  'Loading…',
                                  style: TextStyle(fontSize: 12, color: muted),
                                ),
                              ),
                            )
                          : alerts.items.isEmpty
                          ? const Padding(
                              padding: EdgeInsets.all(32),
                              child: Center(
                                child: Text(
                                  'No new alerts 🎉',
                                  style: TextStyle(
                                    fontWeight: FontWeight.w600,
                                    color: muted,
                                  ),
                                ),
                              ),
                            )
                          : ListView.separated(
                              shrinkWrap: true,
                              padding: EdgeInsets.zero,
                              itemCount: alerts.items.length,
                              separatorBuilder: (_, _) =>
                                  const Divider(color: Color(0xFFF1F5F3)),
                              itemBuilder: (context, i) {
                                final item = alerts.items[i];
                                final severity = text(item['severity'], 'info');
                                final unread = !alerts.seen.contains(
                                  item['id'],
                                );
                                final (bg, fg) = switch (severity) {
                                  'danger' => (
                                    const Color(0xFFFFF1F2),
                                    const Color(0xFFE11D48),
                                  ),
                                  'warning' => (
                                    const Color(0xFFFFFBEB),
                                    const Color(0xFFD97706),
                                  ),
                                  _ => (
                                    const Color(0xFFF0F9FF),
                                    const Color(0xFF0284C7),
                                  ),
                                };
                                return InkWell(
                                  onTap: () {
                                    alerts.seen.add(text(item['id'], ''));
                                    Navigator.of(context)
                                        .pop(text(item['href'], '/'));
                                  },
                                  child: Container(
                                    color: unread
                                        ? const Color(0xFFFBFDFC)
                                        : null,
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: 16,
                                      vertical: 12,
                                    ),
                                    child: Row(
                                      crossAxisAlignment:
                                          CrossAxisAlignment.start,
                                      children: [
                                        Container(
                                          width: 32,
                                          height: 32,
                                          decoration: BoxDecoration(
                                            color: bg,
                                            borderRadius: BorderRadius.circular(
                                              8,
                                            ),
                                          ),
                                          child: Icon(
                                            severity == 'info'
                                                ? Icons.info_outline_rounded
                                                : Icons.warning_amber_rounded,
                                            size: 16,
                                            color: fg,
                                          ),
                                        ),
                                        const SizedBox(width: 12),
                                        Expanded(
                                          child: Column(
                                            crossAxisAlignment:
                                                CrossAxisAlignment.start,
                                            children: [
                                              Row(
                                                children: [
                                                  Flexible(
                                                    child: Text(
                                                      text(item['title']),
                                                      maxLines: 1,
                                                      overflow:
                                                          TextOverflow.ellipsis,
                                                      style: const TextStyle(
                                                        fontSize: 13,
                                                        fontWeight:
                                                            FontWeight.w700,
                                                        color: ink,
                                                      ),
                                                    ),
                                                  ),
                                                  if (unread) ...[
                                                    const SizedBox(width: 6),
                                                    Container(
                                                      width: 6,
                                                      height: 6,
                                                      decoration:
                                                          const BoxDecoration(
                                                            color: orange,
                                                            shape:
                                                                BoxShape.circle,
                                                          ),
                                                    ),
                                                  ],
                                                ],
                                              ),
                                              const SizedBox(height: 2),
                                              Text(
                                                text(item['detail'], ''),
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                                style: const TextStyle(
                                                  fontSize: 12,
                                                  color: muted,
                                                ),
                                              ),
                                            ],
                                          ),
                                        ),
                                      ],
                                    ),
                                  ),
                                );
                              },
                            ),
                    ),
                    const Divider(),
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: 4),
                      child: Wrap(
                        alignment: WrapAlignment.center,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          const Text(
                            'Choose which alerts appear in',
                            style: TextStyle(
                              fontSize: 11,
                              color: Color(0xFF8BA099),
                            ),
                          ),
                          TextButton(
                            onPressed: onSettings == null
                                ? null
                                : () => Navigator.of(context).pop('/settings'),
                            child: const Text(
                              'Settings → Notifications',
                              style: TextStyle(fontSize: 11),
                            ),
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
      ),
    );
    if (href != null) onOpenHref(href);
  }

  @override
  Widget build(BuildContext context) => ListenableBuilder(
    listenable: alerts,
    builder: (context, _) => Builder(
      builder: (context) => _BoxButton(
        icon: Icons.notifications_none_rounded,
        tip: alerts.unread > 0
            ? 'Notifications (${alerts.unread} unread)'
            : 'Notifications',
        badge: alerts.unread,
        onTap: () => show(context),
      ),
    ),
  );
}

String initialsOf(String name) => name
    .trim()
    .split(RegExp(r'\s+'))
    .where((p) => p.isNotEmpty)
    .take(2)
    .map((p) => p[0].toUpperCase())
    .join();

class _ProfileButton extends StatelessWidget {
  const _ProfileButton({
    required this.account,
    required this.api,
    required this.compact,
    required this.onAccount,
    required this.onSettings,
  });
  final FleetAccount account;
  final FleetApi api;
  final bool compact;
  final VoidCallback onAccount;
  final VoidCallback? onSettings;

  String get role {
    final roles = records(account.data['roles']);
    if (roles.isNotEmpty) return text(roles.first['name']);
    if (account.platform) return 'Platform owner';
    return text(account.data['jobTitle'], 'Team member');
  }

  @override
  Widget build(BuildContext context) {
    final avatar = Container(
      width: 32,
      height: 32,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: forest,
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        initialsOf(account.name),
        style: const TextStyle(
          color: Colors.white,
          fontSize: 11,
          fontWeight: FontWeight.w600,
        ),
      ),
    );
    return PopupMenuButton<String>(
      tooltip: 'Open profile menu',
      offset: const Offset(0, 54),
      constraints: const BoxConstraints(minWidth: 290, maxWidth: 290),
      onSelected: (value) async {
        switch (value) {
          case 'account':
            onAccount();
          case 'password':
            openPage(context, 'Change password', PasswordScreen(api));
          case 'settings':
            onSettings?.call();
          case 'signout':
            await signOut(context, api);
        }
      },
      itemBuilder: (context) => [
        PopupMenuItem<String>(
          enabled: false,
          child: Container(
            padding: const EdgeInsets.all(12),
            decoration: BoxDecoration(
              color: soft,
              borderRadius: BorderRadius.circular(12),
            ),
            child: Row(
              children: [
                Container(
                  width: 44,
                  height: 44,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: forest,
                    borderRadius: BorderRadius.circular(12),
                  ),
                  child: Text(
                    initialsOf(account.name),
                    style: const TextStyle(
                      color: Colors.white,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        account.name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontWeight: FontWeight.w600,
                          fontSize: 14,
                          color: ink,
                        ),
                      ),
                      Text(
                        account.email,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(fontSize: 12, color: muted),
                      ),
                      const SizedBox(height: 4),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 2,
                        ),
                        decoration: BoxDecoration(
                          color: mint,
                          borderRadius: BorderRadius.circular(20),
                        ),
                        child: Text(
                          role,
                          style: const TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.w600,
                            color: forest,
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
        const PopupMenuDivider(),
        _menuItem('account', Icons.person_outline_rounded, 'My profile'),
        _menuItem('password', Icons.key_outlined, 'Change password'),
        if (onSettings != null)
          _menuItem('settings', Icons.settings_outlined, 'Settings'),
        const PopupMenuDivider(),
        _menuItem('signout', Icons.logout_rounded, 'Sign out', danger: true),
      ],
      child: Container(
        height: 46,
        padding: EdgeInsets.fromLTRB(6, 6, compact ? 6 : 12, 6),
        decoration: BoxDecoration(
          color: Colors.white,
          borderRadius: BorderRadius.circular(12),
          border: Border.all(color: line),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            avatar,
            if (!compact) ...[
              const SizedBox(width: 8),
              ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 128),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      account.name,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: ink,
                      ),
                    ),
                    Text(
                      role,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(fontSize: 10, color: muted),
                    ),
                  ],
                ),
              ),
              const SizedBox(width: 6),
              const Icon(Icons.expand_more_rounded, size: 15, color: muted),
            ],
          ],
        ),
      ),
    );
  }

  PopupMenuItem<String> _menuItem(
    String value,
    IconData icon,
    String label, {
    bool danger = false,
  }) => PopupMenuItem<String>(
    value: value,
    height: 40,
    child: Row(
      children: [
        Icon(icon, size: 17, color: danger ? rose : const Color(0xFF31584F)),
        const SizedBox(width: 10),
        Text(
          label,
          style: TextStyle(
            fontSize: 14,
            fontWeight: FontWeight.w600,
            color: danger ? rose : const Color(0xFF31584F),
          ),
        ),
      ],
    ),
  );
}

class _SearchDialog extends StatefulWidget {
  const _SearchDialog({required this.api, required this.pages});
  final FleetApi api;
  final List<_Page> pages;
  @override
  State<_SearchDialog> createState() => _SearchDialogState();
}

class _SearchDialogState extends State<_SearchDialog> {
  final query = TextEditingController();
  Timer? debounce;
  List<Json> hits = [];
  bool loading = false;
  int active = 0;

  List<({String group, String label, String sub, String href})> get results {
    final q = query.text.trim().toLowerCase();
    return [
      for (final hit in hits)
        (
          group: text(hit['group']),
          label: text(hit['label']),
          sub: text(hit['sub'], ''),
          href: text(hit['href'], '/'),
        ),
      for (final page in widget.pages)
        if (page.href != '/account' &&
            (q.isEmpty || page.label.toLowerCase().contains(q)))
          (
            group: 'Go to page',
            label: page.label,
            sub: page.subtitle,
            href: page.href,
          ),
    ];
  }

  void changed(String value) {
    debounce?.cancel();
    setState(() => active = 0);
    debounce = Timer(const Duration(milliseconds: 220), () async {
      final term = value.trim();
      if (term.length < 2) {
        if (mounted) setState(() => hits = []);
        return;
      }
      setState(() => loading = true);
      try {
        final data = await widget.api.get('/api/search', {'q': term});
        if (mounted && query.text.trim() == term) {
          setState(() => hits = records(data));
        }
      } catch (_) {
        if (mounted) setState(() => hits = []);
      } finally {
        if (mounted) setState(() => loading = false);
      }
    });
  }

  @override
  void dispose() {
    debounce?.cancel();
    query.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final list = results;
    String? lastGroup;
    return Align(
      alignment: const Alignment(0, -.6),
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 576),
          child: Material(
            color: Colors.white,
            elevation: 24,
            shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(16),
              side: const BorderSide(color: line),
            ),
            clipBehavior: Clip.antiAlias,
            child: CallbackShortcuts(
              bindings: {
                const SingleActivator(LogicalKeyboardKey.arrowDown): () =>
                    setState(
                      () => active = (active + 1).clamp(0, list.length - 1),
                    ),
                const SingleActivator(LogicalKeyboardKey.arrowUp): () =>
                    setState(
                      () => active = (active - 1).clamp(0, list.length - 1),
                    ),
                const SingleActivator(LogicalKeyboardKey.enter): () {
                  if (list.isNotEmpty) {
                    Navigator.of(context).pop(list[active].href);
                  }
                },
              },
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 16),
                    child: Row(
                      children: [
                        const Icon(
                          Icons.search_rounded,
                          color: Color(0xFF8BA099),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          child: TextField(
                            controller: query,
                            autofocus: true,
                            onChanged: changed,
                            decoration: const InputDecoration(
                              hintText: 'Search by order no., bilty no., truck no., customer, driver or invoice…',
                              border: InputBorder.none,
                              enabledBorder: InputBorder.none,
                              focusedBorder: InputBorder.none,
                              filled: false,
                              contentPadding: EdgeInsets.symmetric(
                                vertical: 20,
                              ),
                            ),
                          ),
                        ),
                        if (loading)
                          const SizedBox.square(
                            dimension: 16,
                            child: CircularProgressIndicator(strokeWidth: 2),
                          ),
                        IconButton(
                          tooltip: 'Close search',
                          onPressed: () => Navigator.of(context).pop(),
                          icon: const Icon(
                            Icons.close_rounded,
                            size: 17,
                            color: Color(0xFF8BA099),
                          ),
                        ),
                      ],
                    ),
                  ),
                  const Divider(),
                  ConstrainedBox(
                    constraints: BoxConstraints(
                      maxHeight: MediaQuery.sizeOf(context).height * .55,
                    ),
                    child: ListView(
                      shrinkWrap: true,
                      padding: const EdgeInsets.symmetric(vertical: 8),
                      children: [
                        if (query.text.trim().length >= 2 &&
                            !loading &&
                            hits.isEmpty)
                          Padding(
                            padding: const EdgeInsets.fromLTRB(16, 8, 16, 8),
                            child: Text(
                              'Nothing found for “${query.text.trim()}”.',
                              style: const TextStyle(
                                fontSize: 12,
                                color: muted,
                              ),
                            ),
                          ),
                        for (final (i, hit) in list.indexed) ...[
                          if (hit.group != lastGroup) ...[
                            Builder(
                              builder: (_) {
                                lastGroup = hit.group;
                                return Padding(
                                  padding: const EdgeInsets.fromLTRB(
                                    16,
                                    12,
                                    16,
                                    4,
                                  ),
                                  child: Text(
                                    hit.group.toUpperCase(),
                                    style: const TextStyle(
                                      fontSize: 10,
                                      fontWeight: FontWeight.w600,
                                      color: Color(0xFF8BA099),
                                      letterSpacing: 1.2,
                                    ),
                                  ),
                                );
                              },
                            ),
                          ],
                          MouseRegion(
                            onEnter: (_) => setState(() => active = i),
                            child: InkWell(
                              onTap: () => Navigator.of(context).pop(hit.href),
                              child: Container(
                                color: i == active
                                    ? const Color(0xFFEDF7F4)
                                    : null,
                                padding: const EdgeInsets.symmetric(
                                  horizontal: 16,
                                  vertical: 10,
                                ),
                                child: Row(
                                  children: [
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            hit.label,
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(
                                              fontSize: 14,
                                              fontWeight: FontWeight.w700,
                                              color: ink,
                                            ),
                                          ),
                                          Text(
                                            hit.sub,
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                            style: const TextStyle(
                                              fontSize: 12,
                                              color: muted,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                    if (i == active)
                                      const Icon(
                                        Icons.subdirectory_arrow_left_rounded,
                                        size: 15,
                                        color: forest,
                                      ),
                                  ],
                                ),
                              ),
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                  const Divider(),
                  const Padding(
                    padding: EdgeInsets.symmetric(horizontal: 16, vertical: 8),
                    child: Text(
                      '↑ ↓ to move    Enter to open    Esc to close',
                      style: TextStyle(fontSize: 11, color: Color(0xFF8BA099)),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class AccountHub extends StatelessWidget {
  const AccountHub(this.api, this.account, {super.key});
  final FleetApi api;
  final FleetAccount account;
  @override
  Widget build(BuildContext context) => PageBody(
    children: [
      Surface(
        child: Row(
          children: [
            Container(
              width: 52,
              height: 52,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: forest,
                borderRadius: BorderRadius.circular(14),
              ),
              child: Text(
                initialsOf(account.name),
                style: const TextStyle(
                  color: Colors.white,
                  fontWeight: FontWeight.w600,
                  fontSize: 17,
                ),
              ),
            ),
            const SizedBox(width: 14),
            Expanded(child: SectionTitle(account.name, caption: account.email)),
          ],
        ),
      ),
      if (!account.platform)
        menuCard(
          context,
          'Operations alerts',
          'Company alerts visible to your role',
          Icons.notifications_outlined,
          AlertsScreen(api),
        ),
      menuCard(
        context,
        'Change password',
        'Update your FleetPulse credentials',
        Icons.lock_outline_rounded,
        PasswordScreen(api),
      ),
      Align(
        alignment: Alignment.centerLeft,
        child: OutlinedButton.icon(
          onPressed: () => signOut(context, api),
          style: OutlinedButton.styleFrom(foregroundColor: rose),
          icon: const Icon(Icons.logout_rounded),
          label: const Text('Sign out'),
        ),
      ),
    ],
  );
}

Widget menuCard(
  BuildContext context,
  String title,
  String subtitle,
  IconData icon,
  Widget page,
) => Surface(
  padding: EdgeInsets.zero,
  child: ClipRRect(
    borderRadius: BorderRadius.circular(18),
    child: RecordTile(
      title: title,
      subtitle: subtitle,
      icon: icon,
      onTap: () => openPage(context, title, page),
    ),
  ),
);
