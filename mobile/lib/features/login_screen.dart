import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/api.dart';
import '../ui/design.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen(this.api, {super.key});

  final FleetApi api;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final form = GlobalKey<FormState>();
  final email = TextEditingController();
  final password = TextEditingController();
  final code = TextEditingController();
  bool obscure = true;
  bool working = false;
  bool twoStep = false;
  String? error;
  List<Json>? ownerCompanies;

  @override
  void dispose() {
    email.dispose();
    password.dispose();
    code.dispose();
    super.dispose();
  }

  Future<void> submit() async {
    if (working || !form.currentState!.validate()) return;
    setState(() {
      working = true;
      error = null;
    });
    FocusScope.of(context).unfocus();
    try {
      if (twoStep) {
        await widget.api.verifyTwoStep(code.text);
      } else {
        final companies = await widget.api.login(
          AccountScope.company,
          email.text,
          password.text,
        );
        if (companies != null && mounted) {
          setState(() => ownerCompanies = companies);
        }
      }
      password.clear();
      code.clear();
    } on TwoStepRequired {
      if (mounted) setState(() => twoStep = true);
    } catch (failure) {
      if (mounted) setState(() => error = failure.toString());
    } finally {
      if (mounted) setState(() => working = false);
    }
  }

  Future<void> openCompany(String id) async {
    if (working) return;
    setState(() {
      working = true;
      error = null;
    });
    try {
      await widget.api.openOwnerCompany(id);
    } catch (failure) {
      if (mounted) setState(() => error = failure.toString());
    } finally {
      if (mounted) setState(() => working = false);
    }
  }

  Future<void> openOwnerConsole() async {
    if (working) return;
    setState(() {
      working = true;
      error = null;
    });
    try {
      await widget.api.openOwnerConsole();
    } catch (failure) {
      if (mounted) setState(() => error = failure.toString());
    } finally {
      if (mounted) setState(() => working = false);
    }
  }

  Future<void> backToPassword() async {
    if (ownerCompanies != null) {
      try {
        await widget.api.logout();
      } catch (_) {
        // The local session is cleared even when the server is unreachable.
      }
    } else {
      widget.api.cancelTwoStep();
    }
    if (!mounted) return;
    setState(() {
      ownerCompanies = null;
      twoStep = false;
      error = null;
      code.clear();
    });
  }

  Future<void> forgotPassword() async {
    final opened = await launchUrl(
      Uri.parse('${FleetApi.productionUrl}/forgot-password'),
      mode: LaunchMode.externalApplication,
    );
    if (!opened && mounted) {
      setState(() => error = 'Could not open the password reset page.');
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    backgroundColor: const Color(0xFFEAF2EF),
    body: SafeArea(
      child: LayoutBuilder(
        builder: (context, size) {
          final wide = size.maxWidth >= 900;
          final card = Center(
            child: SingleChildScrollView(
              padding: EdgeInsets.symmetric(
                horizontal: wide ? 28 : 20,
                vertical: wide ? 30 : 28,
              ),
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 490),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (!wide) ...[
                      const _MobileBrand(),
                      const SizedBox(height: 30),
                    ],
                    _loginCard(),
                    if (!wide) ...[
                      const SizedBox(height: 24),
                      const Center(
                        child: Text(
                          'FleetPulse Security',
                          style: TextStyle(color: muted, fontSize: 12),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          );
          return wide
              ? Row(
                  children: [
                    const Expanded(flex: 105, child: _BrandPanel()),
                    Expanded(flex: 95, child: card),
                  ],
                )
              : card;
        },
      ),
    ),
  );

  Widget _loginCard() => Container(
    padding: const EdgeInsets.all(36),
    decoration: BoxDecoration(
      color: Colors.white,
      border: Border.all(color: const Color(0xFFD6E4DF)),
      borderRadius: BorderRadius.circular(24),
      boxShadow: const [
        BoxShadow(
          color: Color(0x1F0F5448),
          blurRadius: 60,
          offset: Offset(0, 24),
        ),
      ],
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const Text(
          'WELCOME BACK',
          style: TextStyle(
            color: orange,
            fontSize: 11,
            fontWeight: FontWeight.w900,
            letterSpacing: 1.8,
          ),
        ),
        const SizedBox(height: 8),
        const Text(
          'Sign in to FleetPulse',
          style: TextStyle(
            color: ink,
            fontSize: 30,
            fontWeight: FontWeight.w900,
            letterSpacing: -1.2,
          ),
        ),
        const SizedBox(height: 8),
        Text(
          ownerCompanies != null
              ? 'Choose the company to open.'
              : twoStep
              ? 'Step 2 of 2 · Two-step login'
              : 'Sign in with your company email.',
          style: const TextStyle(color: muted, fontSize: 14),
        ),
        const SizedBox(height: 28),
        if (ownerCompanies != null) _companyPicker() else _credentialsForm(),
      ],
    ),
  );

  Widget _credentialsForm() => AutofillGroup(
    child: Form(
      key: form,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (twoStep) ...[
            const Text(
              'Open your authenticator app and enter its 6-digit code, or use a backup code.',
              style: TextStyle(color: ink, fontSize: 13),
            ),
            const SizedBox(height: 16),
            FleetField(
              controller: code,
              label: '6-digit code or backup code',
              hint: '123456',
              alwaysFloat: true,
              icon: Icons.key_rounded,
              autofillHints: const [AutofillHints.oneTimeCode],
              validator: (value) => (value?.trim().length ?? 0) < 6
                  ? 'Enter the 6-digit code.'
                  : null,
              onSubmitted: (_) => submit(),
            ),
          ] else ...[
            FleetField(
              controller: email,
              label: 'Email address',
              hint: 'e.g. you@company.com',
              alwaysFloat: true,
              icon: Icons.mail_outline_rounded,
              keyboardType: TextInputType.emailAddress,
              autofillHints: const [AutofillHints.username],
              validator: (value) =>
                  value != null &&
                      RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$')
                          .hasMatch(value.trim())
                  ? null
                  : 'Enter a valid email.',
            ),
            const SizedBox(height: 22),
            FleetField(
              controller: password,
              label: 'Password',
              hint: 'Your password',
              alwaysFloat: true,
              icon: Icons.lock_outline_rounded,
              obscure: obscure,
              autofillHints: const [AutofillHints.password],
              validator: (value) => value == null || value.isEmpty
                  ? 'Enter your password.'
                  : null,
              onSubmitted: (_) => submit(),
              suffix: IconButton(
                tooltip: obscure ? 'Show password' : 'Hide password',
                icon: Icon(
                  obscure
                      ? Icons.visibility_outlined
                      : Icons.visibility_off_outlined,
                ),
                onPressed: () => setState(() => obscure = !obscure),
              ),
            ),
            Align(
              alignment: Alignment.centerRight,
              child: TextButton(
                onPressed: forgotPassword,
                child: const Text('Forgot password?'),
              ),
            ),
          ],
          if (error != null || widget.api.restoreError != null) ...[
            const SizedBox(height: 8),
            _ErrorNotice(error ?? widget.api.restoreError!),
          ],
          const SizedBox(height: 16),
          FilledButton.icon(
            onPressed: working ? null : submit,
            style: FilledButton.styleFrom(
              minimumSize: const Size.fromHeight(52),
            ),
            icon: working
                ? const SizedBox(
                    width: 17,
                    height: 17,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: Colors.white,
                    ),
                  )
                : const Icon(Icons.verified_user_outlined, size: 19),
            label: Text(twoStep ? 'Verify and sign in' : 'Sign in'),
          ),
          if (twoStep)
            TextButton(
              onPressed: working ? null : backToPassword,
              child: const Text('Back to password'),
            ),
        ],
      ),
    ),
  );

  Widget _companyPicker() => Column(
    crossAxisAlignment: CrossAxisAlignment.stretch,
    children: [
      ConstrainedBox(
        constraints: const BoxConstraints(maxHeight: 290),
        child: ownerCompanies!.isEmpty
            ? const Padding(
                padding: EdgeInsets.all(18),
                child: Text('No companies yet. Open the owner console.'),
              )
            : ListView.separated(
                shrinkWrap: true,
                itemCount: ownerCompanies!.length,
                separatorBuilder: (_, _) => const SizedBox(height: 8),
                itemBuilder: (context, index) {
                  final company = ownerCompanies![index];
                  final active = company['status'] == 'active';
                  return OutlinedButton(
                    onPressed: working || !active
                        ? null
                        : () => openCompany(text(company['id'])),
                    style: OutlinedButton.styleFrom(
                      padding: const EdgeInsets.all(13),
                      alignment: Alignment.centerLeft,
                    ),
                    child: Row(
                      children: [
                        const Icon(Icons.business_outlined, size: 19),
                        const SizedBox(width: 12),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                text(company['name']),
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: const TextStyle(
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              Text(
                                active ? text(company['slug']) : 'Blocked',
                                style: const TextStyle(
                                  fontSize: 12,
                                  color: muted,
                                ),
                              ),
                            ],
                          ),
                        ),
                        const Icon(Icons.chevron_right_rounded, size: 18),
                      ],
                    ),
                  );
                },
              ),
      ),
      if (error != null) ...[const SizedBox(height: 14), _ErrorNotice(error!)],
      const SizedBox(height: 20),
      Row(
        children: [
          TextButton(
            onPressed: working ? null : backToPassword,
            child: const Text('Back'),
          ),
          const Spacer(),
          TextButton(
            onPressed: working ? null : openOwnerConsole,
            child: const Text('Open owner console'),
          ),
        ],
      ),
    ],
  );
}

class _ErrorNotice extends StatelessWidget {
  const _ErrorNotice(this.message);
  final String message;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.all(12),
    decoration: BoxDecoration(
      color: const Color(0xFFFFF1F2),
      borderRadius: BorderRadius.circular(12),
    ),
    child: Text(message, style: const TextStyle(color: rose, fontSize: 13)),
  );
}

class _MobileBrand extends StatelessWidget {
  const _MobileBrand();

  @override
  Widget build(BuildContext context) => const Row(
    children: [
      BrandMark(size: 44),
      SizedBox(width: 12),
      Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'FleetPulse',
              style: TextStyle(fontSize: 20, fontWeight: FontWeight.w900),
            ),
            Text(
              'TRANSPORT & CUSTOMER SYSTEM',
              style: TextStyle(
                color: orange,
                fontSize: 10,
                fontWeight: FontWeight.w800,
                letterSpacing: 1,
              ),
            ),
          ],
        ),
      ),
    ],
  );
}

class _BrandPanel extends StatelessWidget {
  const _BrandPanel();

  @override
  Widget build(BuildContext context) => Container(
    color: forest,
    child: Stack(
      fit: StackFit.expand,
      children: [
        const CustomPaint(painter: _RouteWallpaperPainter()),
        Padding(
          padding: const EdgeInsets.all(48),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Row(
                children: [
                  BrandMark(size: 52),
                  SizedBox(width: 14),
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'FleetPulse',
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: 22,
                          fontWeight: FontWeight.w900,
                        ),
                      ),
                      Text(
                        'TRANSPORT & CUSTOMER SYSTEM',
                        style: TextStyle(
                          color: Color(0xFF8FD8C3),
                          fontSize: 11,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 1.3,
                        ),
                      ),
                    ],
                  ),
                ],
              ),
              Expanded(
                child: Center(
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 620),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'SAFE LOGIN FOR YOUR OFFICE',
                          style: TextStyle(
                            color: Color(0xFF8FD8C3),
                            fontSize: 11,
                            fontWeight: FontWeight.w800,
                            letterSpacing: 2,
                          ),
                        ),
                        const SizedBox(height: 20),
                        const Text(
                          'Run your transport\nbusiness easily.',
                          style: TextStyle(
                            color: Colors.white,
                            fontSize: 48,
                            fontWeight: FontWeight.w900,
                            height: 1.1,
                            letterSpacing: -1.7,
                          ),
                        ),
                        const SizedBox(height: 24),
                        const Text(
                          'Bookings, trip planning, trucks, drivers, money and reports—each user sees only their own pages.',
                          style: TextStyle(
                            color: Color(0xFFB7DDCF),
                            fontSize: 18,
                            height: 1.6,
                          ),
                        ),
                        const SizedBox(height: 42),
                        Row(
                          children: const [
                            Expanded(child: _TrustCard('Set who sees what')),
                            SizedBox(width: 12),
                            Expanded(child: _TrustCard('Safe login')),
                            SizedBox(width: 12),
                            Expanded(
                              child: _TrustCard('Every change recorded'),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              const Text(
                'FleetPulse Security · 2026',
                style: TextStyle(color: Color(0xFF81B9A8), fontSize: 12),
              ),
            ],
          ),
        ),
      ],
    ),
  );
}

class _TrustCard extends StatelessWidget {
  const _TrustCard(this.label);
  final String label;

  @override
  Widget build(BuildContext context) => Container(
    height: 120,
    padding: const EdgeInsets.all(16),
    decoration: BoxDecoration(
      color: const Color(0x18123E35),
      border: Border.all(color: const Color(0x2BFFFFFF)),
      borderRadius: BorderRadius.circular(18),
    ),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        const Icon(Icons.shield_outlined, size: 20, color: Color(0xFF8FD8C3)),
        Text(
          label,
          style: const TextStyle(
            color: Colors.white,
            fontWeight: FontWeight.w700,
            fontSize: 14,
          ),
        ),
      ],
    ),
  );
}

class _RouteWallpaperPainter extends CustomPainter {
  const _RouteWallpaperPainter();

  @override
  void paint(Canvas canvas, Size size) {
    final dot = Paint()..color = Colors.white.withValues(alpha: .07);
    for (double x = 2; x < size.width; x += 28) {
      for (double y = 2; y < size.height; y += 28) {
        canvas.drawCircle(Offset(x, y), 1.1, dot);
      }
    }
    canvas.save();
    canvas.scale(size.width / 800, size.height / 1000);
    final road = Paint()
      ..color = Colors.white.withValues(alpha: .075)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 1.5;
    final paths = [
      Path()
        ..moveTo(-50, 820)
        ..cubicTo(150, 760, 260, 640, 420, 600)
        ..cubicTo(580, 560, 700, 470, 860, 380),
      Path()
        ..moveTo(-40, 300)
        ..cubicTo(120, 340, 240, 420, 330, 520)
        ..cubicTo(430, 620, 520, 760, 700, 1060),
      Path()
        ..moveTo(120, -40)
        ..cubicTo(160, 140, 300, 220, 460, 240)
        ..cubicTo(620, 260, 760, 300, 860, 220),
      Path()
        ..moveTo(-60, 560)
        ..cubicTo(80, 540, 180, 600, 260, 700)
        ..cubicTo(330, 770, 380, 920, 360, 1060),
    ];
    for (final path in paths) {
      canvas.drawPath(path, road);
    }
    final trip = Paint()
      ..color = const Color(0xFF8FD8C3).withValues(alpha: .32)
      ..style = PaintingStyle.stroke
      ..strokeWidth = 2;
    final journey = Path()
      ..moveTo(110, 905)
      ..cubicTo(260, 830, 360, 720, 520, 676)
      ..cubicTo(680, 630, 740, 560, 800, 500);
    canvas.drawPath(journey, trip);
    final stop = Paint()..color = const Color(0xFF8FD8C3).withValues(alpha: .5);
    for (final point in [
      const Offset(110, 905),
      const Offset(520, 676),
      const Offset(800, 500),
    ]) {
      canvas.drawCircle(point, 5, stop);
    }
    canvas.restore();
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
