import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:window_manager/window_manager.dart';

import 'core/api.dart';
import 'features/access.dart';
import 'features/login_screen.dart';
import 'features/shell.dart';
import 'ui/design.dart';
import 'ui/startup_splash.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  if (Platform.isWindows) {
    final window = WindowManager.instance.getCurrent();
    window?.title = 'FleetPulse';
    window?.titleBarStyle = TitleBarStyle.hidden;
  }
  runApp(const FleetPulseApp());
}

class FleetPulseApp extends StatefulWidget {
  const FleetPulseApp({super.key, this.api});
  final FleetApi? api;
  @override
  State<FleetPulseApp> createState() => _FleetPulseAppState();
}

class _FleetPulseAppState extends State<FleetPulseApp> {
  final navigator = GlobalKey<NavigatorState>();
  late final FleetApi api = widget.api ?? FleetApi();
  bool signedIn = false;
  bool splashComplete = false;
  bool darkMode = false;
  static const themeStorage = FlutterSecureStorage();

  void toggleTheme() {
    setState(() => darkMode = !darkMode);
    unawaited(
      themeStorage.write(
        key: 'fleetpulse.theme',
        value: darkMode ? 'dark' : 'light',
      ),
    );
  }

  @override
  void initState() {
    super.initState();
    api.addListener(sessionChanged);
    unawaited(_start());
  }

  Future<void> _start() async {
    try {
      await Future.wait([
        api.restore(),
        themeStorage
            .read(key: 'fleetpulse.theme')
            .then((value) {
              if (mounted) setState(() => darkMode = value == 'dark');
            })
            .catchError((Object _) {}),
        Future<void>.delayed(const Duration(milliseconds: 1200)),
      ]);
    } finally {
      if (mounted) setState(() => splashComplete = true);
    }
  }

  void sessionChanged() {
    final next = api.account != null;
    if (signedIn && !next) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (api.account == null) {
          navigator.currentState?.popUntil((route) => route.isFirst);
        }
      });
    }
    signedIn = next;
  }

  @override
  void dispose() {
    api.removeListener(sessionChanged);
    if (widget.api == null) api.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => MaterialApp(
    title: 'FleetPulse',
    navigatorKey: navigator,
    debugShowCheckedModeBanner: false,
    theme: fleetTheme(),
    darkTheme: fleetDarkTheme(),
    themeMode: darkMode ? ThemeMode.dark : ThemeMode.light,
    builder: (context, child) => Platform.isWindows
        ? Column(
            children: [
              const DesktopTitleBar(),
              Expanded(child: child ?? const SizedBox.shrink()),
            ],
          )
        : child ?? const SizedBox.shrink(),
    home: ListenableBuilder(
      listenable: api,
      builder: (context, _) {
        final account = api.account;
        if (!splashComplete || api.starting) return const StartupSplash();
        if (account == null) return LoginScreen(api);
        if (account.mustChangePassword) {
          return Scaffold(
            appBar: AppBar(title: const Text('Secure your account')),
            body: PasswordScreen(api, requiredChange: true),
          );
        }
        return OwnerShell(
          key: ValueKey((account.scope, account.email)),
          api: api,
          account: account,
          darkMode: darkMode,
          onToggleTheme: toggleTheme,
        );
      },
    ),
  );
}
