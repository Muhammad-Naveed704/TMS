import 'package:flutter/material.dart';

import '../core/api.dart';
import '../ui/design.dart';
import 'overview.dart';

// Add / edit / delete for drivers, vehicles and customers, with the same fields and rules as the
// web TMS (components/fleetpulse/crm-resource-page.tsx → /api/crm/<resource>).

enum FieldKind { text, number, integer, date, select, toggle, email, phone }

class FieldSpec {
  const FieldSpec(
    this.key,
    this.label, {
    this.kind = FieldKind.text,
    this.required = false,
    this.options = const {},
    this.hint,
    this.upper = false,
    this.auto = false,
    this.chips = const [],
  });
  final String key;
  final String label;
  final FieldKind kind;
  final bool required;
  /// For [FieldKind.select]: value → label.
  final Map<String, String> options;
  final String? hint;
  /// Typed text is turned into capitals (licence / registration numbers).
  final bool upper;
  /// Made by the server (staff code, customer code): shown on edit, never sent on create.
  final bool auto;
  /// Quick-pick values shown under a text field.
  final List<String> chips;
}

const driverStatuses = {
  'available': 'Available',
  'driving': 'Driving',
  'off_duty': 'Off duty',
  'suspended': 'Blocked',
};
const vehicleStatuses = {
  'available': 'Available',
  'on_route': 'On trip',
  'maintenance': 'In workshop',
  'offline': 'Out of service',
};

const driverFields = [
  FieldSpec('employee_code', 'Staff code', auto: true),
  FieldSpec('name', 'Full name', required: true, hint: 'e.g. Muhammad Tariq'),
  FieldSpec('phone', 'Phone', kind: FieldKind.phone, required: true, hint: 'e.g. 0300 4517822'),
  FieldSpec('cnic', 'CNIC', hint: 'e.g. 42101-1234567-1'),
  FieldSpec('license_number', 'License number', required: true, upper: true, hint: 'e.g. HTV-778812'),
  FieldSpec('license_type', 'License type', upper: true, chips: ['LTV', 'HTV', 'PSV', 'LTV + HTV', 'MOTORCYCLE']),
  FieldSpec('license_expires_on', 'License expiry', kind: FieldKind.date),
  FieldSpec('status', 'Duty status', kind: FieldKind.select, options: driverStatuses),
];
const vehicleFields = [
  FieldSpec('registration_number', 'Vehicle no.', required: true, upper: true, hint: 'e.g. LES-4419'),
  FieldSpec('make', 'Brand', required: true, hint: 'e.g. Hino'),
  FieldSpec('model', 'Model', required: true, hint: 'e.g. 500 FM'),
  FieldSpec('vehicle_type', 'Vehicle type', required: true, hint: 'e.g. 40ft Container'),
  FieldSpec('capacity_tons', 'Capacity (tons)', kind: FieldKind.number, required: true, hint: 'e.g. 28'),
  FieldSpec('status', 'Status', kind: FieldKind.select, options: vehicleStatuses),
  FieldSpec('next_service_on', 'Next service', kind: FieldKind.date),
  FieldSpec('insurance_expires_on', 'Insurance expiry', kind: FieldKind.date),
  FieldSpec('fitness_expires_on', 'Fitness expiry', kind: FieldKind.date),
];
const clientFields = [
  FieldSpec('code', 'Customer code', auto: true),
  FieldSpec('name', 'Company name', required: true, hint: 'e.g. Indus Valley Textiles'),
  FieldSpec('contact_name', 'Contact person', hint: 'e.g. Ahmed Raza'),
  FieldSpec('email', 'Email', kind: FieldKind.email, hint: 'e.g. logistics@company.pk'),
  FieldSpec('phone', 'Phone', kind: FieldKind.phone, hint: 'e.g. +92 21 3512 4488'),
  FieldSpec('credit_limit', 'Credit limit (PKR)', kind: FieldKind.number, hint: 'e.g. 5000000'),
  FieldSpec('outstanding', 'Opening balance - old unpaid (PKR)', kind: FieldKind.number, hint: 'e.g. 0'),
  FieldSpec('payment_terms_days', 'Credit days', kind: FieldKind.integer, hint: 'e.g. 30'),
  FieldSpec('active', 'Active customer', kind: FieldKind.toggle),
];

/// Formats a CNIC as 12345-1234567-1 while typing (same as the web form).
String maskCnic(String value) {
  final digits = value.replaceAll(RegExp(r'\D'), '');
  final d = digits.length > 13 ? digits.substring(0, 13) : digits;
  if (d.length <= 5) return d;
  if (d.length <= 12) return '${d.substring(0, 5)}-${d.substring(5)}';
  return '${d.substring(0, 5)}-${d.substring(5, 12)}-${d.substring(12)}';
}

/// Create or edit form for one CRM record. Pops with the saved row.
class CrmEditor extends StatefulWidget {
  const CrmEditor({
    super.key,
    required this.api,
    required this.resource,
    required this.fields,
    required this.item,
    this.row,
  });
  final FleetApi api;
  /// drivers | vehicles | clients
  final String resource;
  final List<FieldSpec> fields;
  /// "driver", "vehicle", "customer" (button text).
  final String item;
  final Json? row;
  @override
  State<CrmEditor> createState() => _CrmEditorState();
}

class _CrmEditorState extends State<CrmEditor> {
  final form = GlobalKey<FormState>();
  late final editing = widget.row != null;
  late final controllers = {
    for (final f in widget.fields)
      if (f.kind != FieldKind.select && f.kind != FieldKind.toggle && f.kind != FieldKind.date)
        f.key: TextEditingController(text: text(widget.row?[f.key], '')),
  };
  late final values = <String, String>{
    for (final f in widget.fields)
      if (f.kind == FieldKind.select || f.kind == FieldKind.date)
        f.key: _dateOrText(widget.row?[f.key], f.kind),
  };
  late final toggles = <String, bool>{
    for (final f in widget.fields)
      if (f.kind == FieldKind.toggle) f.key: widget.row?[f.key] != false,
  };
  bool saving = false;
  String? error;

  static String _dateOrText(Object? value, FieldKind kind) {
    final raw = text(value, '');
    return kind == FieldKind.date && raw.length >= 10 ? raw.substring(0, 10) : raw;
  }

  @override
  void dispose() {
    for (final c in controllers.values) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> save() async {
    if (saving || !form.currentState!.validate()) return;
    setState(() {
      saving = true;
      error = null;
    });
    // Same rules as the web: empty fields are left out on create (server defaults apply),
    // and on edit an emptied optional field is cleared.
    final payload = <String, dynamic>{};
    for (final f in widget.fields) {
      if (f.auto && !editing) continue;
      if (f.kind == FieldKind.toggle) {
        payload[f.key] = toggles[f.key];
        continue;
      }
      final raw = (controllers[f.key]?.text ?? values[f.key] ?? '').trim();
      if (raw.isEmpty) {
        if (editing && !f.required && !f.auto) payload[f.key] = null;
        continue;
      }
      payload[f.key] = switch (f.kind) {
        FieldKind.number => num.parse(raw),
        FieldKind.integer => int.parse(raw),
        _ => raw,
      };
    }
    try {
      final saved = editing
          ? await widget.api.patch('/api/crm/${widget.resource}/${widget.row!['id']}', payload)
          : await widget.api.post('/api/crm/${widget.resource}', payload);
      if (mounted) Navigator.of(context).pop(object(saved));
    } catch (failure) {
      if (mounted) {
        setState(() {
          saving = false;
          error = failure.toString();
        });
      }
    }
  }

  String? _validate(FieldSpec f, String? value) {
    final raw = value?.trim() ?? '';
    if (raw.isEmpty) return f.required ? '${f.label} is required.' : null;
    switch (f.kind) {
      case FieldKind.number:
        final n = num.tryParse(raw);
        if (n == null || n < 0) return 'Enter a number.';
      case FieldKind.integer:
        final n = int.tryParse(raw);
        if (n == null || n < 0) return 'Enter a whole number.';
      case FieldKind.email:
        if (!RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(raw)) return 'Enter a valid email.';
      case FieldKind.phone:
        if (raw.length < 7) return 'Enter a valid phone number.';
      default:
        if (f.required && raw.length < 2) return 'Too short.';
    }
    return null;
  }

  Widget _field(FieldSpec f) {
    final label = f.required ? '${f.label} *' : f.label;
    switch (f.kind) {
      case FieldKind.toggle:
        return SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: Text(f.label, style: const TextStyle(fontWeight: FontWeight.w700)),
          value: toggles[f.key] ?? true,
          onChanged: saving ? null : (v) => setState(() => toggles[f.key] = v),
        );
      case FieldKind.select:
        return Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(f.label, style: const TextStyle(fontWeight: FontWeight.w700, color: muted)),
            const SizedBox(height: 6),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: [
                for (final entry in f.options.entries)
                  ChoiceChip(
                    label: Text(entry.value),
                    selected: values[f.key] == entry.key,
                    onSelected: saving
                        ? null
                        : (on) => setState(() => values[f.key] = on ? entry.key : ''),
                  ),
              ],
            ),
            if (!editing && (values[f.key] ?? '').isEmpty)
              const Padding(
                padding: EdgeInsets.only(top: 4),
                child: Text('Leave empty for Available.', style: TextStyle(color: muted, fontSize: 12)),
              ),
          ],
        );
      case FieldKind.date:
        final value = values[f.key] ?? '';
        return Row(
          children: [
            Expanded(
              child: OutlinedButton.icon(
                onPressed: saving
                    ? null
                    : () async {
                        final now = DateTime.now();
                        final picked = await showDatePicker(
                          context: context,
                          initialDate: DateTime.tryParse(value) ?? now,
                          firstDate: DateTime(now.year - 10),
                          lastDate: DateTime(now.year + 15),
                        );
                        if (picked != null) setState(() => values[f.key] = isoDate(picked));
                      },
                icon: const Icon(Icons.event_outlined),
                label: Align(
                  alignment: Alignment.centerLeft,
                  child: Text('${f.label}: ${value.isEmpty ? 'not set' : dateLabel(value)}'),
                ),
              ),
            ),
            if (value.isNotEmpty)
              IconButton(
                tooltip: 'Clear',
                onPressed: saving ? null : () => setState(() => values[f.key] = ''),
                icon: const Icon(Icons.close_rounded),
              ),
          ],
        );
      default:
        final controller = controllers[f.key]!;
        if (f.auto) {
          return editing
              ? FleetField(controller: controller, label: '${f.label} (made automatically)', icon: Icons.tag_rounded, readOnly: true)
              : const SizedBox.shrink();
        }
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            FleetField(
              controller: controller,
              label: f.hint == null ? label : '$label · ${f.hint}',
              icon: switch (f.kind) {
                FieldKind.phone => Icons.phone_outlined,
                FieldKind.email => Icons.mail_outline_rounded,
                FieldKind.number || FieldKind.integer => Icons.numbers_rounded,
                _ => Icons.edit_note_rounded,
              },
              keyboardType: switch (f.kind) {
                FieldKind.phone => TextInputType.phone,
                FieldKind.email => TextInputType.emailAddress,
                FieldKind.number => const TextInputType.numberWithOptions(decimal: true),
                FieldKind.integer => TextInputType.number,
                _ => TextInputType.text,
              },
              validator: (v) => _validate(f, v),
              onChanged: (value) {
                final next = f.key == 'cnic' ? maskCnic(value) : f.upper ? value.toUpperCase() : value;
                if (next != value) {
                  controller.value = TextEditingValue(
                    text: next,
                    selection: TextSelection.collapsed(offset: next.length),
                  );
                }
                if (f.chips.isNotEmpty) setState(() {});
              },
            ),
            if (f.chips.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 6),
                child: Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    for (final chip in f.chips)
                      ChoiceChip(
                        label: Text(chip),
                        selected: controller.text == chip,
                        onSelected: saving ? null : (_) => setState(() => controller.text = chip),
                      ),
                  ],
                ),
              ),
          ],
        );
    }
  }

  @override
  Widget build(BuildContext context) {
    final required = widget.fields.where((f) => f.required).toList();
    final filled = required.where((f) => (controllers[f.key]?.text.trim() ?? '').isNotEmpty).length;
    return Form(
      key: form,
      onChanged: () => setState(() {}),
      child: PageBody(
        children: [
          Surface(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: SectionTitle(
                        editing ? 'Edit ${widget.item}' : 'New ${widget.item}',
                        caption: 'Fields marked * must be filled.',
                      ),
                    ),
                    Text('$filled/${required.length}', style: const TextStyle(fontWeight: FontWeight.w800, color: forest)),
                  ],
                ),
                const SizedBox(height: 8),
                ClipRRect(
                  borderRadius: BorderRadius.circular(8),
                  child: LinearProgressIndicator(
                    value: required.isEmpty ? 1 : filled / required.length,
                    minHeight: 6,
                    backgroundColor: line,
                    color: forest,
                  ),
                ),
                const SizedBox(height: 16),
                for (final f in widget.fields) ...[
                  _field(f),
                  if (!(f.auto && !editing)) const SizedBox(height: 12),
                ],
              ],
            ),
          ),
          if (error != null) Text(error!, style: const TextStyle(color: orange)),
          FilledButton.icon(
            onPressed: saving ? null : save,
            icon: saving
                ? const SizedBox(width: 16, height: 16, child: CircularProgressIndicator(strokeWidth: 2))
                : const Icon(Icons.check_rounded),
            label: Text(saving ? 'Saving…' : 'Save ${widget.item}'),
          ),
        ],
      ),
    );
  }
}

Future<Json?> openEditor(
  BuildContext context,
  FleetApi api, {
  required String resource,
  required List<FieldSpec> fields,
  required String item,
  Json? row,
}) => Navigator.of(context).push<Json>(
  MaterialPageRoute(
    builder: (_) => Scaffold(
      appBar: AppBar(title: Text(row == null ? 'New $item' : 'Edit $item', style: const TextStyle(fontWeight: FontWeight.w800))),
      body: SafeArea(
        top: false,
        child: CrmEditor(api: api, resource: resource, fields: fields, item: item, row: row),
      ),
    ),
  ),
);

/// Moves a record to the archive (restorable for 30 days on the web). Returns true when deleted.
Future<bool> archiveRecord(BuildContext context, FleetApi api, String resource, Json row, String item) async {
  if (!await confirmAction(context, 'Delete this $item?', 'It moves to the archive. You can restore it for 30 days from Settings on the web.')) return false;
  try {
    await api.delete('/api/crm/$resource/${row['id']}');
    if (context.mounted) notify(context, '${item[0].toUpperCase()}${item.substring(1)} deleted.');
    return true;
  } catch (failure) {
    if (context.mounted) notify(context, failure.toString());
    return false;
  }
}

Widget editDeleteBar(BuildContext context, {required VoidCallback onEdit, required VoidCallback onDelete, String item = ''}) => Wrap(
  spacing: 8,
  runSpacing: 8,
  children: [
    FilledButton.icon(onPressed: onEdit, icon: const Icon(Icons.edit_outlined), label: Text('Edit $item'.trim())),
    OutlinedButton.icon(
      onPressed: onDelete,
      style: OutlinedButton.styleFrom(foregroundColor: orange),
      icon: const Icon(Icons.delete_outline_rounded),
      label: const Text('Delete'),
    ),
  ],
);

/// Driver photo (or initials) from `/api/crm/drivers/{id}/photo`, sent with the session cookie.
class DriverPhoto extends StatelessWidget {
  const DriverPhoto({super.key, required this.api, required this.row, this.size = 44, this.bytes});
  final FleetApi api;
  final Json row;
  final double size;
  /// A just-picked photo shown before the list reloads.
  final List<int>? bytes;
  @override
  Widget build(BuildContext context) {
    final name = text(row['name'], '?');
    final initials = name.trim().split(RegExp(r'\s+')).take(2).map((p) => p.isEmpty ? '' : p[0].toUpperCase()).join();
    final version = row['photo_version'];
    final fallback = Center(
      child: Text(initials.isEmpty ? '?' : initials, style: TextStyle(fontWeight: FontWeight.w900, color: forest, fontSize: size * .34)),
    );
    return Container(
      width: size,
      height: size * 1.25,
      decoration: BoxDecoration(color: mint, borderRadius: BorderRadius.circular(size * .22)),
      clipBehavior: Clip.antiAlias,
      child: version == null
          ? fallback
          : Image.network(
              api.url('/api/crm/drivers/${row['id']}/photo', {'v': text(version)}).toString(),
              headers: api.authHeaders,
              fit: BoxFit.cover,
              errorBuilder: (context, _, _) => fallback,
            ),
    );
  }
}

// ---------------------------------------------------------------- Vehicles

/// Edit / delete actions for a vehicle (loads the full record first: the tracking list has fewer fields).
class VehicleActions extends StatelessWidget {
  const VehicleActions(this.api, this.row, {super.key});
  final FleetApi api;
  final Json row;
  @override
  Widget build(BuildContext context) => editDeleteBar(
    context,
    item: 'vehicle',
    onEdit: () async {
      try {
        final full = await api.getObject('/api/crm/vehicles/${row['id']}');
        if (!context.mounted) return;
        final saved = await openEditor(context, api, resource: 'vehicles', fields: vehicleFields, item: 'vehicle', row: full);
        if (saved != null && context.mounted) {
          notify(context, 'Vehicle updated.');
          Navigator.of(context).pop();
        }
      } catch (failure) {
        if (context.mounted) notify(context, failure.toString());
      }
    },
    onDelete: () async {
      if (await archiveRecord(context, api, 'vehicles', row, 'vehicle') && context.mounted) Navigator.of(context).pop();
    },
  );
}

Future<bool> addVehicle(BuildContext context, FleetApi api) async {
  final saved = await openEditor(context, api, resource: 'vehicles', fields: vehicleFields, item: 'vehicle');
  if (saved != null && context.mounted) notify(context, 'Vehicle ${text(saved['registration_number'])} added.');
  return saved != null;
}

