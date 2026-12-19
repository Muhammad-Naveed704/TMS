import 'package:flutter/material.dart';

import '../core/api.dart';
import '../ui/design.dart';
import 'operations.dart';
import 'overview.dart';

class CompaniesScreen extends StatelessWidget {
  const CompaniesScreen(this.api, {super.key});
  final FleetApi api;
  @override
  Widget build(BuildContext context) => RecordBrowser(
    title: 'Companies',
    searchLabel: 'Company name, slug or email',
    autoload: true,
    filters: const {'': 'All', 'active': 'Active', 'suspended': 'Suspended'},
    load: (query, status, page) async => localPage(
      records(await api.get('/api/platform/companies'))
          .where(
            (row) =>
                (status.isEmpty || row['status'] == status) &&
                matchRow(row, query, ['name', 'slug', 'contact_email']),
          )
          .toList(),
      page,
    ),
    tile: (context, row) => RecordTile(
      icon: Icons.apartment_outlined,
      title: text(row['name']),
      subtitle:
          '${readable(row['plan'])} · ${count(row['users'])} users · ${count(row['vehicles'])} vehicles',
      status: text(row['status']),
      onTap: () => openPage(
        context,
        text(row['name']),
        AsyncBody<Json>(
          load: () => api.getObject(
            '/api/platform/companies/${Uri.encodeComponent(text(row['id'], ''))}',
          ),
          builder: (company, refresh) => PageBody(
            onRefresh: refresh,
            children: [
              SectionTitle(
                text(company['name']),
                caption: text(company['slug']),
              ),
              Align(
                alignment: Alignment.centerLeft,
                child: StatusPill(text(company['status'])),
              ),
              Facts([
                ('Plan', readable(company['plan'])),
                ('Users', count(company['users'])),
                ('Active users', count(company['active_users'])),
                ('Vehicles', count(company['vehicles'])),
                ('Drivers', count(company['drivers'])),
                ('Customers', count(company['clients'])),
                ('Shipments · 30 days', count(company['shipments_30d'])),
                (
                  'Freight · 30 days',
                  pkr(
                    company['revenue_30d'],
                    currency: text(company['currency'], 'PKR'),
                  ),
                ),
                ('Last company sign-in', dateLabel(company['last_login_at'])),
              ]),
              RecordList(
                title: 'Company administrators',
                children: records(company['admins'])
                    .map(
                      (admin) => RecordTile(
                        icon: Icons.admin_panel_settings_outlined,
                        title: text(admin['name']),
                        subtitle: text(admin['email']),
                        status: text(admin['status']),
                      ),
                    )
                    .toList(),
              ),
              RecordList(
                title: 'Recent platform activity',
                children: records(company['activity'])
                    .map(platformEvent)
                    .toList(),
              ),
            ],
          ),
        ),
      ),
    ),
  );
}

Widget platformEvent(Json row) => RecordTile(
  icon: Icons.history_rounded,
  title: readable(text(row['action']).replaceAll('.', ' · ')),
  subtitle: [
    text(row['company_name'], ''),
    text(row['admin_name'], ''),
    dateLabel(row['created_at']),
  ].where((value) => value.isNotEmpty).join(' · '),
);

class PlatformActivityScreen extends StatelessWidget {
  const PlatformActivityScreen(this.api, {super.key});
  final FleetApi api;
  @override
  Widget build(BuildContext context) => RecordBrowser(
    title: 'Platform activity',
    searchLabel: 'Company, admin or action',
    load: (query, _, page) async => localPage(
      records(await api.get('/api/platform/activity'))
          .where(
            (row) =>
                matchRow(row, query, ['company_name', 'admin_name', 'action']),
          )
          .toList(),
      page,
    ),
    tile: (_, row) => platformEvent(row),
  );
}
