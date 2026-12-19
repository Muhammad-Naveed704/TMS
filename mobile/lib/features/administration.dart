import 'package:flutter/material.dart';

import '../core/api.dart';
import '../ui/design.dart';
import 'operations.dart';

class UsersAdmin extends StatefulWidget {
  const UsersAdmin(this.api, {super.key});
  final FleetApi api;

  @override
  State<UsersAdmin> createState() => _UsersAdminState();
}

class _UsersAdminState extends State<UsersAdmin> {
  int revision = 0;

  Future<void> edit(Json? user) async {
    final changed = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => Scaffold(
          appBar: AppBar(
            title: Text(user == null ? 'Create user' : 'Edit user'),
          ),
          body: UserEditor(widget.api, user),
        ),
      ),
    );
    if (changed == true && mounted) setState(() => revision++);
  }

  @override
  Widget build(BuildContext context) => RecordBrowser(
    key: ValueKey(revision),
    title: 'Workspace users',
    searchLabel: 'Name or email',
    leading: FilledButton.icon(
      onPressed: () => edit(null),
      icon: const Icon(Icons.add_rounded),
      label: const Text('Create user'),
    ),
    load: (q, status, page) async => localPage(
      records(await widget.api.get('/api/users'))
          .where((r) => matchRow(r, q, ['name', 'email', 'job_title']))
          .toList(),
      page,
    ),
    tile: (context, row) => RecordTile(
      title: text(row['name']),
      subtitle:
          '${text(row['email'])} · ${records(row['roles']).map((r) => text(r['name'])).join(', ')}',
      icon: Icons.person_outline_rounded,
      status: text(row['status']),
      onTap: () => edit(row),
    ),
  );
}

class UserEditor extends StatefulWidget {
  const UserEditor(this.api, this.user, {super.key});
  final FleetApi api;
  final Json? user;

  @override
  State<UserEditor> createState() => _UserEditorState();
}

class _UserEditorState extends State<UserEditor> {
  final form = GlobalKey<FormState>();
  late final name = TextEditingController(text: text(widget.user?['name'], ''));
  late final email = TextEditingController(
    text: text(widget.user?['email'], ''),
  );
  late final phone = TextEditingController(
    text: text(widget.user?['phone'], ''),
  );
  late final title = TextEditingController(
    text: text(widget.user?['job_title'], ''),
  );
  final password = TextEditingController();
  late String status = text(widget.user?['status'], 'active');
  late final selected = records(widget.user?['roles'])
      .map((r) => text(r['id']))
      .toSet();
  bool saving = false;

  @override
  void dispose() {
    for (final c in [name, email, phone, title, password]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> save() async {
    if (!form.currentState!.validate()) return;
    if (selected.isEmpty) {
      notify(context, 'Assign at least one role.');
      return;
    }
    setState(() => saving = true);
    try {
      final body = <String, dynamic>{
        'name': name.text.trim(),
        'email': email.text.trim(),
        'phone': phone.text.trim(),
        'job_title': title.text.trim(),
        'role_ids': selected.toList(),
        if (widget.user?['is_self'] != true) 'status': status,
        if (password.text.isNotEmpty) 'password': password.text,
      };
      if (widget.user == null) {
        await widget.api.post('/api/users', body);
      } else {
        await widget.api.patch('/api/users/${widget.user!['id']}', body);
      }
      if (mounted) Navigator.pop(context, true);
    } catch (error) {
      if (mounted) notify(context, error.toString());
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) => AsyncBody<List<Json>>(
    load: () async => records(await widget.api.get('/api/roles')),
    builder: (roles, _) => PageBody(
      children: [
        SectionTitle(
          widget.user == null ? 'Create user' : text(widget.user!['name']),
          caption: 'Account details and role assignments',
        ),
        Surface(
          child: Form(
            key: form,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                _GridFields([
                  FleetField(
                    controller: name,
                    label: 'Full name',
                    icon: Icons.person_outline,
                    validator: (v) => (v?.trim().length ?? 0) < 2
                        ? 'Enter a full name'
                        : null,
                  ),
                  FleetField(
                    controller: email,
                    label: 'Email',
                    icon: Icons.mail_outline,
                    keyboardType: TextInputType.emailAddress,
                    validator: (v) =>
                        !RegExp(r'^[^@ ]+@[^@ ]+\.[^@ ]+$').hasMatch(v ?? '')
                        ? 'Enter a valid email'
                        : null,
                  ),
                  FleetField(
                    controller: phone,
                    label: 'Phone',
                    icon: Icons.phone_outlined,
                  ),
                  FleetField(
                    controller: title,
                    label: 'Job title',
                    icon: Icons.work_outline,
                  ),
                  FleetField(
                    controller: password,
                    label: widget.user == null
                        ? 'Temporary password'
                        : 'New password (optional)',
                    icon: Icons.lock_outline,
                    obscure: true,
                    validator: (v) =>
                        widget.user == null && (v?.length ?? 0) < 12
                        ? 'At least 12 characters'
                        : null,
                  ),
                  if (widget.user?['is_self'] != true)
                    DropdownButtonFormField<String>(
                      initialValue: status,
                      decoration: const InputDecoration(
                        labelText: 'Status',
                        prefixIcon: Icon(Icons.toggle_on_outlined),
                      ),
                      items: const ['active', 'invited', 'suspended']
                          .map(
                            (v) => DropdownMenuItem(value: v, child: Text(v)),
                          )
                          .toList(),
                      onChanged: (v) {
                        if (v != null) setState(() => status = v);
                      },
                    ),
                ]),
                const SizedBox(height: 16),
                const SectionTitle('Assigned roles'),
                Wrap(
                  spacing: 8,
                  runSpacing: 4,
                  children: [
                    for (final role in roles)
                      FilterChip(
                        label: Text(text(role['name'])),
                        selected: selected.contains(text(role['id'])),
                        onSelected:
                            widget.user?['is_self'] == true ||
                                (widget.user != null &&
                                    widget.user!['manageable'] != true)
                            ? null
                            : (value) => setState(() {
                                if (value) {
                                  selected.add(text(role['id']));
                                } else {
                                  selected.remove(text(role['id']));
                                }
                              }),
                      ),
                  ],
                ),
                const SizedBox(height: 18),
                Wrap(
                  alignment: WrapAlignment.end,
                  spacing: 8,
                  children: [
                    if (widget.user != null &&
                        widget.user!['manageable'] == true)
                      OutlinedButton.icon(
                        onPressed: () async {
                          if (!await confirmAction(
                            context,
                            'Delete user?',
                            'This account will lose access immediately.',
                          )) {
                            return;
                          }
                          try {
                            await widget.api.delete(
                              '/api/users/${widget.user!['id']}',
                            );
                            if (context.mounted) Navigator.pop(context, true);
                          } catch (e) {
                            if (context.mounted) notify(context, e.toString());
                          }
                        },
                        icon: const Icon(Icons.delete_outline),
                        label: const Text('Delete'),
                      ),
                    FilledButton.icon(
                      onPressed:
                          saving ||
                              (widget.user != null &&
                                  widget.user!['manageable'] != true &&
                                  widget.user!['is_self'] != true)
                          ? null
                          : save,
                      icon: const Icon(Icons.save_outlined),
                      label: Text(saving ? 'Saving…' : 'Save user'),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ],
    ),
  );
}

class RolesAdmin extends StatefulWidget {
  const RolesAdmin(this.api, {super.key});
  final FleetApi api;
  @override
  State<RolesAdmin> createState() => _RolesAdminState();
}

class _RolesAdminState extends State<RolesAdmin> {
  int revision = 0;
  Future<void> edit(Json? role) async {
    final changed = await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        builder: (_) => Scaffold(
          appBar: AppBar(
            title: Text(role == null ? 'Create role' : 'Edit role'),
          ),
          body: RoleEditor(widget.api, role),
        ),
      ),
    );
    if (changed == true && mounted) setState(() => revision++);
  }

  @override
  Widget build(BuildContext context) => RecordBrowser(
    key: ValueKey(revision),
    title: 'Roles & permissions',
    searchLabel: 'Role name or code',
    leading: FilledButton.icon(
      onPressed: () => edit(null),
      icon: const Icon(Icons.add_rounded),
      label: const Text('New role'),
    ),
    load: (q, status, page) async => localPage(
      records(await widget.api.get('/api/roles'))
          .where((r) => matchRow(r, q, ['name', 'code']))
          .toList(),
      page,
    ),
    tile: (context, row) => RecordTile(
      title: text(row['name']),
      subtitle:
          'Level ${text(row['level'])} · ${count(row['user_count'])} users · ${records(row['permissions']).length} permissions',
      icon: Icons.admin_panel_settings_outlined,
      onTap: () => edit(row),
    ),
  );
}

class RoleEditor extends StatefulWidget {
  const RoleEditor(this.api, this.role, {super.key});
  final FleetApi api;
  final Json? role;
  @override
  State<RoleEditor> createState() => _RoleEditorState();
}

class _RoleEditorState extends State<RoleEditor> {
  final form = GlobalKey<FormState>();
  late final name = TextEditingController(text: text(widget.role?['name'], ''));
  late final code = TextEditingController(text: text(widget.role?['code'], ''));
  late final description = TextEditingController(
    text: text(widget.role?['description'], ''),
  );
  late final selected = records(widget.role?['permissions'])
      .map((r) => text(r['id']))
      .toSet();
  late int level = (widget.role?['level'] as num?)?.toInt() ?? 4;
  bool saving = false;

  @override
  void dispose() {
    name.dispose();
    code.dispose();
    description.dispose();
    super.dispose();
  }

  Future<void> save() async {
    if (!form.currentState!.validate()) return;
    setState(() => saving = true);
    try {
      final body = <String, dynamic>{
        'name': name.text.trim(),
        'description': description.text.trim(),
        'level': level,
        'permission_ids': selected.toList(),
        if (widget.role == null) 'code': code.text.trim(),
      };
      if (widget.role == null) {
        await widget.api.post('/api/roles', body);
      } else {
        await widget.api.patch('/api/roles/${widget.role!['id']}', body);
      }
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (mounted) notify(context, e.toString());
    } finally {
      if (mounted) setState(() => saving = false);
    }
  }

  @override
  Widget build(BuildContext context) => AsyncBody<List<Json>>(
    load: () async => records(await widget.api.get('/api/permissions')),
    builder: (permissions, _) {
      final modules = <String, List<Json>>{};
      for (final permission in permissions) {
        modules
            .putIfAbsent(text(permission['module']), () => [])
            .add(permission);
      }
      return PageBody(
        children: [
          SectionTitle(
            widget.role == null ? 'New role' : text(widget.role!['name']),
            caption: 'Choose access by module',
          ),
          Surface(
            child: Form(
              key: form,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _GridFields([
                    FleetField(
                      controller: name,
                      label: 'Role name',
                      icon: Icons.badge_outlined,
                      validator: (v) =>
                          (v?.trim().length ?? 0) < 2 ? 'Enter a name' : null,
                    ),
                    FleetField(
                      controller: code,
                      label: 'Code',
                      icon: Icons.code_rounded,
                      validator: (v) =>
                          widget.role == null &&
                              !RegExp(r'^[a-z][a-z0-9_]{2,39}$')
                                  .hasMatch(v ?? '')
                          ? 'Use lowercase letters, numbers or underscore'
                          : null,
                    ),
                    FleetField(
                      controller: description,
                      label: 'Description',
                      icon: Icons.description_outlined,
                    ),
                    DropdownButtonFormField<int>(
                      initialValue: level,
                      decoration: const InputDecoration(
                        labelText: 'Access level',
                        prefixIcon: Icon(Icons.layers_outlined),
                      ),
                      items: [1, 2, 3, 4]
                          .map(
                            (v) => DropdownMenuItem(
                              value: v,
                              child: Text('Level $v'),
                            ),
                          )
                          .toList(),
                      onChanged: widget.role?['is_system'] == true
                          ? null
                          : (v) {
                              if (v != null) setState(() => level = v);
                            },
                    ),
                  ]),
                  const SizedBox(height: 18),
                  for (final entry in modules.entries) ...[
                    SectionTitle(entry.key),
                    const SizedBox(height: 5),
                    for (final permission in entry.value)
                      SwitchListTile.adaptive(
                        contentPadding: EdgeInsets.zero,
                        title: Text(text(permission['name'])),
                        subtitle: Text(
                          text(
                            permission['description'],
                            text(permission['code']),
                          ),
                        ),
                        value: selected.contains(text(permission['id'])),
                        onChanged:
                            widget.role != null &&
                                widget.role!['manageable'] != true
                            ? null
                            : (v) => setState(() {
                                if (v) {
                                  selected.add(text(permission['id']));
                                } else {
                                  selected.remove(text(permission['id']));
                                }
                              }),
                      ),
                    const Divider(),
                  ],
                  Wrap(
                    alignment: WrapAlignment.end,
                    spacing: 8,
                    children: [
                      if (widget.role != null &&
                          widget.role!['manageable'] == true &&
                          widget.role!['is_system'] != true &&
                          amount(widget.role!['user_count']) == 0)
                        OutlinedButton.icon(
                          onPressed: () async {
                            if (!await confirmAction(
                              context,
                              'Delete role?',
                              'This role will be removed.',
                            )) {
                              return;
                            }
                            try {
                              await widget.api.delete(
                                '/api/roles/${widget.role!['id']}',
                              );
                              if (context.mounted) Navigator.pop(context, true);
                            } catch (e) {
                              if (context.mounted) {
                                notify(context, e.toString());
                              }
                            }
                          },
                          icon: const Icon(Icons.delete_outline),
                          label: const Text('Delete'),
                        ),
                      FilledButton.icon(
                        onPressed:
                            saving ||
                                (widget.role != null &&
                                    widget.role!['manageable'] != true)
                            ? null
                            : save,
                        icon: const Icon(Icons.save_outlined),
                        label: Text(saving ? 'Saving…' : 'Save role'),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          ),
        ],
      );
    },
  );
}

class _GridFields extends StatelessWidget {
  const _GridFields(this.fields);
  final List<Widget> fields;
  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (context, bounds) {
      final columns = bounds.maxWidth >= 720 ? 2 : 1;
      final width = (bounds.maxWidth - (columns - 1) * 12) / columns;
      return Wrap(
        spacing: 12,
        runSpacing: 12,
        children: [
          for (final child in fields) SizedBox(width: width, child: child),
        ],
      );
    },
  );
}
