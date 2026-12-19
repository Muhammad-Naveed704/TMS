import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../core/api.dart';
import '../ui/design.dart';
import 'overview.dart';

// Expenses, invoices, payments and documents — the same rules as the web TMS
// (/api/expenses, /api/crm/invoices, /api/print/{bilty|invoice}/{id}).

const expenseCategories = {
  'fuel': 'Fuel',
  'maintenance': 'Maintenance',
  'toll': 'Toll',
  'driver': 'Driver',
  'insurance': 'Insurance',
  'parking': 'Parking',
  'challan': 'Challan',
  'other': 'Other',
};
const paymentMethods = {'cash': 'Cash', 'bank': 'Bank transfer', 'cheque': 'Cheque', 'online': 'Online'};

String _id(Object? value) => Uri.encodeComponent(text(value, ''));

Future<DateTime?> _pickDate(BuildContext context, DateTime initial) => showDatePicker(
  context: context,
  initialDate: initial,
  firstDate: DateTime(2015),
  lastDate: DateTime.now().add(const Duration(days: 730)),
);

Future<T?> _openForm<T>(BuildContext context, String title, Widget body) => Navigator.of(context).push<T>(
  MaterialPageRoute(
    builder: (_) => Scaffold(
      appBar: AppBar(title: Text(title, style: const TextStyle(fontWeight: FontWeight.w800))),
      body: SafeArea(top: false, child: body),
    ),
  ),
);

Widget _chips(Map<String, String> options, String value, ValueChanged<String> onChanged) => Wrap(
  spacing: 6,
  runSpacing: 4,
  children: [
    for (final entry in options.entries)
      ChoiceChip(
        label: Text(entry.value),
        selected: value == entry.key,
        onSelected: (selected) {
          if (selected) onChanged(entry.key);
        },
      ),
  ],
);

Widget _dateButton(BuildContext context, String label, DateTime value, ValueChanged<DateTime> onChanged) => OutlinedButton.icon(
  onPressed: () async {
    final picked = await _pickDate(context, value);
    if (picked != null) onChanged(picked);
  },
  icon: const Icon(Icons.event_outlined),
  label: Text('$label: ${isoDate(value)}'),
);

// ---------------------------------------------------------------- Online links

/// The public page for a document (the same link as the QR code on the printed copy), or null when
/// public documents are switched off in Settings or this document type is hidden.
Uri? publicLink(FleetApi api, Json data, String kind, {bool receipt = false}) {
  final token = text(data['public_token'], '');
  final kinds = (data['public_kinds'] is List) ? (data['public_kinds'] as List).map((e) => '$e').toList() : const <String>[];
  if (token.isEmpty || !kinds.contains(kind)) return null;
  return api.origin.replace(path: '/d/$token', queryParameters: receipt ? {'v': 'receipt'} : null);
}

class OnlineLinkBar extends StatelessWidget {
  const OnlineLinkBar({super.key, required this.link, required this.label});
  final Uri? link;
  final String label;
  @override
  Widget build(BuildContext context) {
    if (link == null) {
      return const Surface(
        color: mint,
        padding: EdgeInsets.all(12),
        child: Row(
          children: [
            Icon(Icons.link_off_rounded, color: muted),
            SizedBox(width: 10),
            Expanded(
              child: Text(
                'Online link is off. Turn on public documents in Settings → Company to share by link or QR.',
                style: TextStyle(color: muted),
              ),
            ),
          ],
        ),
      );
    }
    return Wrap(
      spacing: 8,
      runSpacing: 8,
      children: [
        FilledButton.tonalIcon(
          onPressed: () => launchUrl(link!, mode: LaunchMode.externalApplication),
          icon: const Icon(Icons.open_in_new_rounded),
          label: Text('Open $label online'),
        ),
        OutlinedButton.icon(
          onPressed: () async {
            await Clipboard.setData(ClipboardData(text: link.toString()));
            if (context.mounted) notify(context, 'Link copied. Anyone with it can view this $label.');
          },
          icon: const Icon(Icons.copy_rounded),
          label: const Text('Copy link'),
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------- Expenses

// ---------------------------------------------------------------- Invoices

class InvoiceDetail extends StatefulWidget {
  const InvoiceDetail(this.api, this.id, {super.key});
  final FleetApi api;
  final String id;
  @override
  State<InvoiceDetail> createState() => _InvoiceDetailState();
}

class _InvoiceDetailState extends State<InvoiceDetail> {
  int revision = 0;
  bool busy = false;
  String get path => '/api/crm/invoices/${Uri.encodeComponent(widget.id)}';

  Future<void> run(Future<void> Function() action, String done) async {
    setState(() => busy = true);
    try {
      await action();
      if (!mounted) return;
      notify(context, done);
      setState(() => revision++);
    } catch (failure) {
      if (mounted) notify(context, failure.toString());
    } finally {
      if (mounted) setState(() => busy = false);
    }
  }

  Future<void> setStatus(String status) => run(() => widget.api.patch(path, {'status': status}), status == 'sent' ? 'Invoice marked as sent.' : 'Invoice updated.');

  Future<void> cancel() async {
    if (!await confirmAction(context, 'Cancel this invoice?', 'A cancelled invoice cannot be changed again. Its bilties become free to bill on a new invoice.')) return;
    await run(() => widget.api.patch(path, {'status': 'void'}), 'Invoice cancelled.');
  }

  Future<void> receive(Json invoice) async {
    final saved = await _openForm<bool>(context, 'Receive payment', PaymentEditor(widget.api, invoice));
    if (saved == true && mounted) setState(() => revision++);
  }

  Future<void> removePayment(Json payment) async {
    if (!await confirmAction(context, 'Remove this payment?', 'Use this only for a payment entered by mistake. The invoice balance goes back up.')) return;
    await run(() => widget.api.delete('$path/payments/${_id(payment['id'])}'), 'Payment removed.');
  }

  @override
  Widget build(BuildContext context) => AsyncBody<Json>(
    reloadKey: revision,
    load: () => widget.api.getObject('/api/print/invoice/${Uri.encodeComponent(widget.id)}'),
    builder: (invoice, refresh) {
      final status = text(invoice['status'], '');
      final balance = amount(invoice['balance']);
      final total = amount(invoice['total_amount']);
      final paid = amount(invoice['amount_paid']);
      final items = records(invoice['items']);
      final payments = records(invoice['payments']);
      final open = status != 'void' && status != 'paid';
      return PageBody(
        onRefresh: refresh,
        children: [
          HeroPanel(
            title: text(invoice['invoice_number']),
            caption: '${text(invoice['client_name'])} · Issued ${dateLabel(invoice['issued_on'])} · Due ${dateLabel(invoice['due_on'])}',
            icon: Icons.request_quote_rounded,
          ),
          Align(alignment: Alignment.centerLeft, child: StatusPill(status)),
          Metrics([
            (title: 'Invoice total', value: pkr(total), icon: Icons.receipt_long_outlined, featured: true),
            (title: 'Received', value: pkr(paid), icon: Icons.savings_outlined, featured: false),
            (title: 'Balance due', value: pkr(balance), icon: Icons.account_balance_wallet_outlined, featured: false),
            (title: 'Tax', value: pkr(invoice['tax_amount']), icon: Icons.percent_rounded, featured: false),
          ]),
          if (total > 0)
            Surface(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('${(paid / total * 100).clamp(0, 100).toStringAsFixed(0)}% received', style: const TextStyle(fontWeight: FontWeight.w800, color: ink)),
                  const SizedBox(height: 8),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(8),
                    child: LinearProgressIndicator(value: (paid / total).clamp(0, 1).toDouble(), minHeight: 9, color: forest, backgroundColor: mint),
                  ),
                ],
              ),
            ),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              if (open && balance > 0 && status != 'draft')
                FilledButton.icon(onPressed: busy ? null : () => receive(invoice), icon: const Icon(Icons.payments_outlined), label: const Text('Receive payment')),
              if (status == 'draft')
                FilledButton.icon(onPressed: busy ? null : () => setStatus('sent'), icon: const Icon(Icons.send_outlined), label: const Text('Mark as sent')),
              if (status == 'draft' && balance > 0)
                OutlinedButton.icon(onPressed: busy ? null : () => receive(invoice), icon: const Icon(Icons.payments_outlined), label: const Text('Receive payment')),
              if (status != 'void' && paid <= 0)
                OutlinedButton.icon(
                  onPressed: busy ? null : cancel,
                  style: OutlinedButton.styleFrom(foregroundColor: orange),
                  icon: const Icon(Icons.cancel_outlined),
                  label: const Text('Cancel invoice'),
                ),
            ],
          ),
          OnlineLinkBar(link: publicLink(widget.api, invoice, 'invoice'), label: 'invoice'),
          SectionTitle('Bilties on this invoice', caption: '${items.length} ${items.length == 1 ? 'bilty' : 'bilties'}'),
          if (items.isEmpty) const Surface(child: Text('No bilties on this invoice.')),
          ...items.map(
            (item) => Surface(
              padding: EdgeInsets.zero,
              child: RecordTile(
                icon: Icons.description_outlined,
                title: '${text(item['consignment_number'])} · ${pkr(item['amount'])}',
                subtitle: '${text(item['origin_city'])} → ${text(item['destination_city'])} · ${text(item['registration_number'], '')} · ${dateLabel(item['delivered_at'] ?? item['created_at'])}',
                onTap: item['shipment_id'] is String
                    ? () => openPage(context, text(item['consignment_number']), BiltyDocument(widget.api, item['shipment_id'] as String))
                    : null,
              ),
            ),
          ),
          SectionTitle('Payments received', caption: payments.isEmpty ? 'Nothing received yet' : '${payments.length} ${payments.length == 1 ? 'payment' : 'payments'}'),
          ...payments.map(
            (payment) => Surface(
              padding: const EdgeInsets.fromLTRB(14, 10, 6, 10),
              child: Row(
                children: [
                  const CircleAvatar(backgroundColor: mint, foregroundColor: forest, child: Icon(Icons.receipt_rounded)),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text('${pkr(payment['amount'])} · ${paymentMethods[payment['method']] ?? readable(payment['method'])}', style: const TextStyle(fontWeight: FontWeight.w800, color: ink)),
                        Text(
                          [
                            text(payment['receipt_number'], ''),
                            dateLabel(payment['paid_at']),
                            text(payment['bank_name'], ''),
                            text(payment['reference'], ''),
                          ].where((v) => v.isNotEmpty && v != '—').join(' · '),
                          style: const TextStyle(color: muted),
                        ),
                      ],
                    ),
                  ),
                  if (publicLink(widget.api, invoice, 'receipt', receipt: true) case final link?)
                    IconButton(
                      tooltip: 'Open receipt online',
                      onPressed: () => launchUrl(link, mode: LaunchMode.externalApplication),
                      icon: const Icon(Icons.open_in_new_rounded, color: forest),
                    ),
                  IconButton(
                    tooltip: 'Remove payment',
                    onPressed: busy ? null : () => removePayment(payment),
                    icon: const Icon(Icons.delete_outline_rounded, color: orange),
                  ),
                ],
              ),
            ),
          ),
          Facts([
            ('Customer', text(invoice['client_name'])),
            ('Customer code', text(invoice['client_code'])),
            ('Contact', text(invoice['client_contact'])),
            ('Phone', text(invoice['client_phone'])),
            ('Subtotal', pkr(invoice['subtotal'])),
            ('Terms (days)', count(invoice['payment_terms_days'])),
          ]),
        ],
      );
    },
  );
}

class PaymentEditor extends StatefulWidget {
  const PaymentEditor(this.api, this.invoice, {super.key});
  final FleetApi api;
  final Json invoice;
  @override
  State<PaymentEditor> createState() => _PaymentEditorState();
}

class _PaymentEditorState extends State<PaymentEditor> {
  final form = GlobalKey<FormState>();
  late final amountField = TextEditingController(text: '${amount(widget.invoice['balance'])}');
  final bank = TextEditingController();
  final account = TextEditingController();
  final iban = TextEditingController();
  final reference = TextEditingController();
  final notes = TextEditingController();
  String method = 'bank';
  DateTime paidOn = DateTime.now();
  bool saving = false;
  String? error;

  @override
  void dispose() {
    for (final c in [amountField, bank, account, iban, reference, notes]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> save() async {
    if (!form.currentState!.validate()) return;
    final now = DateTime.now();
    final when = DateTime(paidOn.year, paidOn.month, paidOn.day, now.hour, now.minute);
    final fields = <String, String>{
      'paid_at': when.toUtc().toIso8601String(),
      'amount': amountField.text.trim().replaceAll(',', ''),
      'method': method,
      if (bank.text.trim().isNotEmpty && method != 'cash') 'payment_bank_name': bank.text.trim(),
      if (account.text.trim().isNotEmpty && method != 'cash') 'payer_account_number': account.text.trim(),
      if (iban.text.trim().isNotEmpty && method != 'cash') 'payer_iban': iban.text.trim(),
      if (reference.text.trim().isNotEmpty) 'payment_reference': reference.text.trim(),
      if (notes.text.trim().isNotEmpty) 'notes': notes.text.trim(),
    };
    setState(() {
      saving = true;
      error = null;
    });
    try {
      await widget.api.postFields('/api/crm/invoices/${_id(widget.invoice['id'])}/payment', fields);
      if (!mounted) return;
      notify(context, 'Payment recorded. A receipt number was issued.');
      Navigator.of(context).pop(true);
    } catch (failure) {
      if (mounted) setState(() => error = failure.toString());
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final balance = amount(widget.invoice['balance']);
    return Form(
      key: form,
      child: PageBody(
        children: [
          HeroPanel(
            title: '${pkr(balance)} due',
            caption: '${text(widget.invoice['invoice_number'])} · ${text(widget.invoice['client_name'])}',
            icon: Icons.payments_rounded,
          ),
          Surface(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                FleetField(
                  controller: amountField,
                  label: 'Amount received (PKR)',
                  icon: Icons.payments_outlined,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  validator: (value) {
                    final number = num.tryParse((value ?? '').trim().replaceAll(',', ''));
                    if (number == null || number <= 0) return 'Enter the amount received';
                    if (number > balance + 0.009) return 'More than the balance due (${pkr(balance)})';
                    return null;
                  },
                ),
                const SizedBox(height: 12),
                Align(alignment: Alignment.centerLeft, child: _dateButton(context, 'Received on', paidOn, (value) => setState(() => paidOn = value))),
                const SizedBox(height: 16),
                const SectionTitle('Method'),
                const SizedBox(height: 8),
                _chips(paymentMethods, method, (value) => setState(() => method = value)),
                if (method != 'cash') ...[
                  const SizedBox(height: 12),
                  FleetField(controller: bank, label: 'Bank name (optional)', icon: Icons.account_balance_outlined),
                  const SizedBox(height: 12),
                  FleetField(controller: account, label: 'Payer account number (optional)', icon: Icons.credit_card_outlined),
                  const SizedBox(height: 12),
                  FleetField(controller: iban, label: 'Payer IBAN (optional)', icon: Icons.account_balance_wallet_outlined),
                ],
                const SizedBox(height: 12),
                FleetField(controller: reference, label: method == 'cheque' ? 'Cheque number (optional)' : 'Reference / transaction ID (optional)', icon: Icons.tag_rounded),
                const SizedBox(height: 12),
                FleetField(controller: notes, label: 'Notes (optional)', icon: Icons.notes_rounded, maxLines: 2),
              ],
            ),
          ),
          if (error != null) Text(error!, style: const TextStyle(color: orange, fontWeight: FontWeight.w700)),
          FilledButton.icon(
            onPressed: saving ? null : save,
            icon: saving ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.check_rounded),
            label: const Text('Record payment'),
          ),
        ],
      ),
    );
  }
}

class InvoiceCreator extends StatefulWidget {
  const InvoiceCreator(this.api, {super.key, this.clientId, this.shipmentId});
  final FleetApi api;
  /// Opened from a delivered booking: that customer and bilty are chosen already.
  final String? clientId, shipmentId;
  @override
  State<InvoiceCreator> createState() => _InvoiceCreatorState();
}

class _InvoiceCreatorState extends State<InvoiceCreator> {
  List<Json> customers = [];
  List<Json> bilties = [];
  final Set<String> chosen = {};
  final tax = TextEditingController(text: '0');
  Json? customer;
  DateTime issued = DateTime.now();
  late DateTime due = DateTime.now().add(const Duration(days: 30));
  String status = 'sent';
  bool loading = true, loadingBilties = false, saving = false;
  String? error;

  @override
  void initState() {
    super.initState();
    widget.api.get('/api/crm/invoices/customers').then((data) {
      if (!mounted) return;
      setState(() {
        customers = records(data).where((c) => c['active'] != false).toList();
        loading = false;
      });
      final preset = customers.where((c) => c['id'] == widget.clientId).firstOrNull;
      if (preset != null) pick(preset);
    }).catchError((Object failure) {
      if (mounted) {
        setState(() {
          error = failure.toString();
          loading = false;
        });
      }
    });
  }

  @override
  void dispose() {
    tax.dispose();
    super.dispose();
  }

  Future<void> pick(Json next) async {
    setState(() {
      customer = next;
      bilties = [];
      chosen.clear();
      loadingBilties = true;
      error = null;
      due = issued.add(Duration(days: amount(next['payment_terms_days']).toInt().clamp(0, 365)));
    });
    try {
      final data = await widget.api.get('/api/crm/invoices/billable', {'client_id': text(next['id'], '')});
      if (!mounted || customer != next) return;
      setState(() {
        bilties = records(data);
        chosen.addAll(bilties.where((b) => b['selected'] == true || b['id'] == widget.shipmentId).map((b) => text(b['id'], '')));
      });
    } catch (failure) {
      if (mounted) setState(() => error = failure.toString());
    } finally {
      if (mounted) setState(() => loadingBilties = false);
    }
  }

  num get subtotal => bilties.where((b) => chosen.contains(b['id'])).fold<num>(0, (sum, b) => sum + amount(b['freight_amount']));
  num get taxRate => num.tryParse(tax.text.trim()) ?? 0;

  Future<void> save() async {
    if (customer == null || chosen.isEmpty) {
      setState(() => error = 'Choose a customer and at least one delivered bilty.');
      return;
    }
    if (taxRate < 0 || taxRate > 100) {
      setState(() => error = 'Tax must be between 0 and 100%.');
      return;
    }
    setState(() {
      saving = true;
      error = null;
    });
    try {
      await widget.api.post('/api/crm/invoices', {
        'client_id': customer!['id'],
        'shipment_ids': chosen.toList(),
        'tax_rate': taxRate,
        'issued_on': isoDate(issued),
        'due_on': isoDate(due),
        'status': status,
      });
      if (!mounted) return;
      notify(context, 'Invoice created.');
      Navigator.of(context).pop(true);
    } catch (failure) {
      if (mounted) setState(() => error = failure.toString());
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (loading) return const Center(child: CircularProgressIndicator.adaptive());
    final taxAmount = subtotal * taxRate / 100;
    return PageBody(
      children: [
        Surface(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const SectionTitle('1. Customer'),
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                initialValue: customer == null ? null : text(customer!['id'], ''),
                isExpanded: true,
                decoration: const InputDecoration(labelText: 'Customer', prefixIcon: Icon(Icons.business_outlined, color: forest)),
                items: [
                  for (final c in customers)
                    DropdownMenuItem(value: text(c['id'], ''), child: Text('${text(c['name'])} · ${text(c['code'], '')}', overflow: TextOverflow.ellipsis)),
                ],
                onChanged: (value) {
                  final next = customers.where((c) => c['id'] == value).firstOrNull;
                  if (next != null) pick(next);
                },
              ),
            ],
          ),
        ),
        if (customer != null)
          Surface(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                SectionTitle('2. Delivered bilties', caption: '${chosen.length} of ${bilties.length} chosen · only delivered, not yet billed'),
                if (bilties.isNotEmpty)
                  Align(
                    alignment: Alignment.centerLeft,
                    child: TextButton(
                      onPressed: () => setState(() {
                        if (chosen.length == bilties.length) {
                          chosen.clear();
                        } else {
                          chosen.addAll(bilties.map((b) => text(b['id'], '')));
                        }
                      }),
                      child: Text(chosen.length == bilties.length ? 'Clear all' : 'Choose all'),
                    ),
                  ),
                if (loadingBilties) const Padding(padding: EdgeInsets.all(16), child: Center(child: CircularProgressIndicator.adaptive())),
                if (!loadingBilties && bilties.isEmpty)
                  const Padding(padding: EdgeInsets.symmetric(vertical: 10), child: Text('No delivered bilties waiting to be billed for this customer.', style: TextStyle(color: muted))),
                for (final b in bilties)
                  CheckboxListTile(
                    contentPadding: EdgeInsets.zero,
                    value: chosen.contains(b['id']),
                    onChanged: (on) => setState(() => on == true ? chosen.add(text(b['id'], '')) : chosen.remove(b['id'])),
                    title: Text('${text(b['consignment_number'] ?? b['shipment_number'])} · ${pkr(b['freight_amount'])}', style: const TextStyle(fontWeight: FontWeight.w700)),
                    subtitle: Text('${text(b['origin_city'])} → ${text(b['destination_city'])} · ${dateLabel(b['delivered_at'])}'),
                  ),
              ],
            ),
          ),
        if (customer != null)
          Surface(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const SectionTitle('3. Tax, dates and status'),
                const SizedBox(height: 10),
                FleetField(
                  controller: tax,
                  label: 'Tax rate (%)',
                  icon: Icons.percent_rounded,
                  keyboardType: const TextInputType.numberWithOptions(decimal: true),
                  onChanged: (_) => setState(() {}),
                ),
                const SizedBox(height: 12),
                Wrap(
                  spacing: 8,
                  runSpacing: 8,
                  children: [
                    _dateButton(context, 'Issued', issued, (value) => setState(() {
                      due = value.add(due.difference(issued));
                      issued = value;
                    })),
                    _dateButton(context, 'Due', due, (value) => setState(() => due = value)),
                  ],
                ),
                const SizedBox(height: 12),
                _chips(const {'draft': 'Save as draft', 'sent': 'Sent to customer'}, status, (value) => setState(() => status = value)),
                const SizedBox(height: 14),
                Facts([
                  ('Subtotal', pkr(subtotal)),
                  ('Tax', pkr(taxAmount)),
                  ('Invoice total', pkr(subtotal + taxAmount)),
                ]),
              ],
            ),
          ),
        if (error != null) Text(error!, style: const TextStyle(color: orange, fontWeight: FontWeight.w700)),
        FilledButton.icon(
          onPressed: saving || customer == null || chosen.isEmpty ? null : save,
          icon: saving ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2)) : const Icon(Icons.check_rounded),
          label: const Text('Create invoice'),
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------- Bilty document

/// The bilty as printed on the web (/api/print/bilty/{id}), with its online link.
class BiltyDocument extends StatelessWidget {
  const BiltyDocument(this.api, this.shipmentId, {super.key});
  final FleetApi api;
  final String shipmentId;
  @override
  Widget build(BuildContext context) => AsyncBody<Json>(
    load: () => api.getObject('/api/print/bilty/${Uri.encodeComponent(shipmentId)}'),
    builder: (bilty, refresh) => PageBody(
      onRefresh: refresh,
      children: [
        HeroPanel(
          title: 'Bilty ${text(bilty['consignment_number'])}',
          caption: '${text(bilty['origin_city'])} → ${text(bilty['destination_city'])} · ${text(bilty['company_name'], '')}',
          icon: Icons.description_rounded,
        ),
        Align(alignment: Alignment.centerLeft, child: StatusPill(text(bilty['status']))),
        OnlineLinkBar(link: publicLink(api, bilty, 'bilty'), label: 'bilty'),
        const SectionTitle('Consignor & consignee'),
        Facts([
          ('Consignor', text(bilty['client_name'])),
          ('Consignor phone', text(bilty['client_phone'])),
          ('Consignee', text(bilty['consignee_name'])),
          ('Consignee phone', text(bilty['consignee_phone'])),
          ('Pickup address', text(bilty['origin_address'])),
          ('Drop address', text(bilty['destination_address'])),
        ]),
        const SectionTitle('Goods & freight'),
        Facts([
          ('Goods', text(bilty['cargo_description'])),
          ('Weight (t)', count(bilty['cargo_weight_tons'])),
          ('Packages', count(bilty['packages'])),
          ('Freight', pkr(bilty['freight_amount'])),
          ('Payment', readable(bilty['payment_mode'])),
          ('Order', text(bilty['shipment_number'])),
        ]),
        const SectionTitle('Truck & driver'),
        Facts([
          ('Truck', text(bilty['registration_number'])),
          ('Truck type', readable(bilty['vehicle_type'])),
          ('Driver', text(bilty['driver_name'])),
          ('Driver phone', text(bilty['driver_phone'])),
          ('Trip', text(bilty['load_number'])),
          ('Pickup', dateLabel(bilty['pickup_at'])),
          ('ETA', dateLabel(bilty['eta'])),
          ('Delivered', dateLabel(bilty['delivered_at'])),
        ]),
        if (text(bilty['notes'], '').isNotEmpty) Surface(child: Text(text(bilty['notes']))),
      ],
    ),
  );
}
