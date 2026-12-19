import 'package:flutter/material.dart';

import '../core/api.dart';
import '../ui/design.dart';

class PasswordScreen extends StatefulWidget {
  const PasswordScreen(this.api, {super.key, this.requiredChange = false});
  final FleetApi api;
  final bool requiredChange;
  @override
  State<PasswordScreen> createState() => _PasswordScreenState();
}

class _PasswordScreenState extends State<PasswordScreen> {
  final current = TextEditingController();
  final next = TextEditingController();
  final form = GlobalKey<FormState>();
  bool saving = false;
  String? error;
  @override
  void dispose() {
    current.dispose();
    next.dispose();
    super.dispose();
  }

  Future<void> submit() async {
    if (saving || !form.currentState!.validate()) return;
    setState(() {
      saving = true;
      error = null;
    });
    try {
      await widget.api.changePassword(current.text, next.text);
      if (mounted && !widget.requiredChange) {
        notify(context, 'Password updated.');
        Navigator.of(context).pop();
      }
    } catch (failure) {
      if (mounted) {
        setState(() {
          saving = false;
          error = failure.toString();
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => PageBody(
    children: [
      Surface(
        child: Form(
          key: form,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              SectionTitle(
                widget.requiredChange
                    ? 'Set a new password'
                    : 'Change password',
                caption: 'Use at least 10 characters with uppercase, lowercase and a number.',
              ),
              const SizedBox(height: 14),
              FleetField(
                controller: current,
                label: 'Current password',
                icon: Icons.lock_outline_rounded,
                obscure: true,
                validator: (value) => value == null || value.isEmpty
                    ? 'Enter the current password.'
                    : null,
              ),
              const SizedBox(height: 12),
              FleetField(
                controller: next,
                label: 'New password',
                icon: Icons.password_rounded,
                obscure: true,
                validator: (value) =>
                    value == null ||
                        value.length < 10 ||
                        value.length > 200 ||
                        !RegExp(r'[A-Z]').hasMatch(value) ||
                        !RegExp(r'[a-z]').hasMatch(value) ||
                        !RegExp(r'[0-9]').hasMatch(value)
                    ? 'Choose a password that meets the requirements.'
                    : null,
              ),
              if (error != null)
                Padding(
                  padding: const EdgeInsets.only(top: 10),
                  child: Text(error!, style: const TextStyle(color: orange)),
                ),
              const SizedBox(height: 14),
              FilledButton(
                onPressed: saving ? null : submit,
                child: Text(saving ? 'Saving…' : 'Save password'),
              ),
              if (widget.requiredChange)
                TextButton(
                  onPressed: saving ? null : () => signOut(context, widget.api),
                  child: const Text('Sign out'),
                ),
            ],
          ),
        ),
      ),
    ],
  );
}

Future<void> signOut(BuildContext context, FleetApi api) async {
  final messenger = ScaffoldMessenger.of(context);
  try {
    await api.logout();
  } catch (failure) {
    if (messenger.mounted) {
      messenger.showSnackBar(SnackBar(content: Text(failure.toString())));
    }
  }
}
