import 'dart:convert';
import 'dart:io';

import 'package:fleetpulse_owner/core/api.dart';
import 'package:fleetpulse_owner/features/expenses.dart';
import 'package:fleetpulse_owner/features/finance.dart';
import 'package:fleetpulse_owner/features/trips.dart';
import 'package:fleetpulse_owner/features/workshop.dart';
import 'package:fleetpulse_owner/main.dart';
import 'package:flutter/material.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

final sessionToken = List.filled(43, 'x').join();
const baseUrl = 'https://fleetpulse.example.test';
const key = 'fleetpulse.owner.session.$baseUrl';

http.Response ok(Object value) =>
    http.Response(jsonEncode({'data': value}), 200);

void main() {
  setUp(() => FlutterSecureStorage.setMockInitialValues({}));

  test('Platform session signs in, restores and expires independently', () async {
    var expired = false;
    final client = MockClient((request) async {
      expect(request.url.origin, baseUrl);
      expect(request.followRedirects, isFalse);
      switch (request.url.path) {
        case '/api/platform/auth/login':
          expect(request.headers.containsKey('Cookie'), isFalse);
          expect(jsonDecode(request.body)['email'], 'owner@example.test');
          return http.Response(
            '{}',
            200,
            headers: {
              'set-cookie':
                  'fleetpulse_platform_session=$sessionToken; HttpOnly; Secure; SameSite=strict',
            },
          );
        case '/api/platform/auth/me':
          expect(
            request.headers['Cookie'],
            'fleetpulse_platform_session=$sessionToken',
          );
          return ok({
            'id': 'owner',
            'name': 'Owner',
            'email': 'owner@example.test',
          });
        case '/api/platform/overview':
          expect(
            request.headers['Cookie'],
            'fleetpulse_platform_session=$sessionToken',
          );
          if (expired) return http.Response('{"error":"Sign in again"}', 401);
          return ok({'companies': 4});
        default:
          throw StateError(request.url.path);
      }
    });
    final api = FleetApi(client: client, baseUrl: baseUrl);
    await api.login(
      AccountScope.platform,
      'owner@example.test',
      'test-password',
    );
    expect(api.account?.platform, isTrue);
    final restored = FleetApi(client: client, baseUrl: baseUrl);
    await restored.restore();
    expect(restored.account?.name, 'Owner');
    expired = true;
    await expectLater(
      restored.get('/api/platform/overview'),
      throwsA(isA<FleetApiError>()),
    );
    expect(restored.account, isNull);
    expect(await const FlutterSecureStorage().read(key: key), isNull);
    api.dispose();
    restored.dispose();
  });

  test('Two-field owner sign-in opens a selected company', () async {
    final ownerToken = List.filled(43, 'y').join();
    const companyId = '00000000-0000-4000-8000-000000000001';
    final client = MockClient((request) async {
      expect(request.url.origin, baseUrl);
      switch (request.url.path) {
        case '/api/auth/login':
          expect(jsonDecode(request.body)['email'], 'owner@example.test');
          return http.Response(
            jsonEncode({
              'data': {
                'authenticated': false,
                'owner': true,
                'companies': [
                  {
                    'id': companyId,
                    'name': 'Acme Transport',
                    'status': 'active',
                  },
                ],
              },
            }),
            200,
            headers: {'set-cookie': 'fleetpulse_platform_session=$ownerToken'},
          );
        case '/api/platform/companies/$companyId/open':
          expect(
            request.headers['Cookie'],
            'fleetpulse_platform_session=$ownerToken',
          );
          return http.Response(
            '{"data":{"success":true}}',
            200,
            headers: {'set-cookie': 'fleetpulse_session=$sessionToken'},
          );
        case '/api/auth/me':
          expect(request.headers['Cookie'], 'fleetpulse_session=$sessionToken');
          return ok({'name': 'Owner', 'email': 'owner@example.test'});
        default:
          throw StateError(request.url.path);
      }
    });
    final api = FleetApi(client: client, baseUrl: baseUrl);
    final companies = await api.login(
      AccountScope.company,
      'owner@example.test',
      'test-password',
    );
    expect(companies?.single['name'], 'Acme Transport');
    expect(api.account, isNull);
    await api.openOwnerCompany(companyId);
    expect(api.account?.name, 'Owner');
    expect(api.account?.platform, isFalse);
    api.dispose();
  });

  testWidgets('Sign-in fits a narrow phone', (tester) async {
    await tester.binding.setSurfaceSize(const Size(360, 780));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final api = FleetApi(baseUrl: baseUrl);
    addTearDown(api.dispose);
    await tester.pumpWidget(FleetPulseApp(api: api));
    await tester.pumpAndSettle();
    expect(find.text('Sign in to FleetPulse'), findsOneWidget);
    expect(find.text('Email address'), findsOneWidget);
    expect(find.text('Password'), findsOneWidget);
    expect(find.byType(TextFormField), findsNWidgets(2));
    expect(find.text('Workspace'), findsNothing);
    expect(find.text('Server'), findsNothing);
    expect(find.byTooltip('Show password'), findsOneWidget);
    if (Platform.isWindows) {
      expect(find.byIcon(Icons.remove_rounded), findsOneWidget);
      expect(find.byIcon(Icons.crop_square_rounded), findsOneWidget);
      expect(find.byIcon(Icons.close_rounded), findsOneWidget);
    }
    expect(tester.takeException(), isNull);
  });

  testWidgets('Sign-in shows the split layout on desktop', (tester) async {
    await tester.binding.setSurfaceSize(const Size(1280, 850));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final api = FleetApi(baseUrl: baseUrl);
    addTearDown(api.dispose);
    await tester.pumpWidget(FleetPulseApp(api: api));
    await tester.pumpAndSettle();
    expect(find.text('Run your transport\nbusiness easily.'), findsOneWidget);
    expect(find.text('Sign in to FleetPulse'), findsOneWidget);
    expect(find.byType(TextFormField), findsNWidgets(2));
    expect(tester.takeException(), isNull);
  });

  testWidgets('Company tabs show shipments and switch to a tablet rail', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(390, 844));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    FlutterSecureStorage.setMockInitialValues({
      key: jsonEncode({'scope': 'company', 'token': sessionToken}),
    });
    final api = FleetApi(
      baseUrl: baseUrl,
      client: MockClient((request) async {
        expect(request.headers['Cookie'], 'fleetpulse_session=$sessionToken');
        return switch (request.url.path) {
          '/api/auth/me' => ok({
            'id': 'company',
            'name': 'Company owner',
            'email': 'company@example.test',
            'permissions': [
              'nav.control_tower',
              'nav.shipments',
              'nav.tracking',
              'nav.expenses',
            ],
          }),
          '/api/dashboard' => ok({
            'current': {'revenue': 87000, 'profit': 30000},
            'shipments': {'active_shipments': 2},
            'fleet': {'on_route': 1},
            'trend': [
              {'day': 'Mon', 'revenue': 87000},
            ],
            'recentShipments': [],
          }),
          '/api/notifications' => ok({
            'items': [],
            'counts': {'/shipments': 3},
          }),
          '/api/shipments' => ok({
            'total': 1,
            'rows': [
              {
                'id': 'shipment-id',
                'shipment_number': 'ORD-001',
                'client_name': 'Customer A',
                'origin_city': 'Karachi',
                'destination_city': 'Lahore',
                'status': 'in_transit',
              },
            ],
          }),
          '/api/shipments/shipment-id' => ok({
            'client_name': 'Customer A',
            'consignment_number': 'CN-001',
            'status': 'in_transit',
            'origin_city': 'Karachi',
            'destination_city': 'Lahore',
            'events': [],
          }),
          _ => throw StateError(request.url.path),
        };
      }),
    );
    addTearDown(api.dispose);
    await tester.pumpWidget(FleetPulseApp(api: api));
    await tester.pumpAndSettle();
    // Phone: the web menu becomes a drawer behind the menu button.
    expect(find.byTooltip('Open menu'), findsOneWidget);
    expect(find.text('Transport income'), findsOneWidget);
    await tester.tap(find.byTooltip('Open menu'));
    await tester.pumpAndSettle();
    expect(find.text('DAILY WORK'), findsOneWidget);
    await tester.tap(find.text('Shipments').last);
    await tester.pumpAndSettle();
    await tester.tap(find.text('ORD-001'));
    await tester.pumpAndSettle();
    expect(find.text('CN-001'), findsOneWidget);
    await tester.binding.setSurfaceSize(const Size(1280, 850));
    await tester.pumpAndSettle();
    expect(find.text('DAILY WORK'), findsOneWidget);
    expect(find.text('CN-001'), findsOneWidget);
    await tester.tap(find.byTooltip('Dark mode'));
    await tester.pumpAndSettle();
    expect(find.byTooltip('Light mode'), findsOneWidget);
    await tester.pageBack();
    await tester.pumpAndSettle();
    // Computer: the menu stays open on the left and can close to an icon bar.
    expect(find.byTooltip('Open menu'), findsNothing);
    expect(find.text('DAILY WORK'), findsOneWidget);
    expect(find.text('ORD-001'), findsOneWidget);
    await tester.tap(find.byTooltip('Close menu'));
    await tester.pumpAndSettle();
    expect(find.text('DAILY WORK'), findsNothing);
    expect(find.byTooltip('Open menu'), findsOneWidget);
    final e = tester.takeException();
    if (e is FlutterError) debugPrint(e.toStringDeep());
    expect(e, isNull);
  });

  testWidgets('MRER approval sends the job and request IDs', (tester) async {
    final api = FleetApi(
      baseUrl: baseUrl,
      client: MockClient((request) async {
        expect(request.method, 'POST');
        expect(request.url.path, '/api/workshop');
        expect(jsonDecode(request.body), {
          'job_id': 'job-1',
          'action': 'decide',
          'request_id': 'request-1',
          'decision': 'approved',
          'note': '',
        });
        return ok({'id': 'job-1'});
      }),
    );
    addTearDown(api.dispose);
    bool? saved;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              onPressed: () async {
                saved = await showModalBottomSheet<bool>(
                  context: context,
                  isScrollControlled: true,
                  builder: (_) => RequestEditor(
                    api: api,
                    job: 'job-1',
                    decision: 'approved',
                    request: const {
                      'id': 'request-1',
                      'number': 12,
                      'amount': 2500,
                    },
                  ),
                );
              },
              child: const Text('Review request'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Review request'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Approve MRER'));
    await tester.pumpAndSettle();
    expect(saved, isTrue);
    expect(find.byType(RequestEditor), findsNothing);
  });

  testWidgets('MRER bill sends itemised lines and leaves out empty text', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(900, 2400));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    Object? body;
    final api = FleetApi(
      baseUrl: baseUrl,
      client: MockClient((request) async {
        body = jsonDecode(request.body);
        return ok({'id': 'job-1'});
      }),
    );
    addTearDown(api.dispose);
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: MrerEditor(
            api: api,
            job: const {
              'id': 'job-1',
              'number': 7,
              'registration_number': 'TLA-101',
              'title': 'Clutch repair',
              'systems': ['clutch'],
            },
          ),
        ),
      ),
    );
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Item (e.g. Clutch plate)'),
      'Clutch plate',
    );
    await tester.enterText(find.widgetWithText(TextFormField, 'Qty'), '2');
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Rate (PKR)'),
      '1500',
    );
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Tax (PKR)'),
      '100',
    );
    await tester.pump();
    expect(find.text('Rs 3,100'), findsOneWidget);
    await tester.tap(find.text('Submit for approval'));
    await tester.pumpAndSettle();
    final sent = body as Map<String, dynamic>;
    expect(sent['action'], 'request');
    expect(sent['job_id'], 'job-1');
    expect(sent['tax_amount'], 100);
    expect(sent['discount_amount'], 0);
    expect(sent.containsKey('vendor'), isFalse);
    expect(sent.containsKey('bill_number'), isFalse);
    expect(sent['lines'], [
      {
        'line_type': 'part',
        'system': 'clutch',
        'description': 'Clutch plate',
        'quantity': 2,
        'unit': 'pcs',
        'unit_price': 1500,
      },
    ]);
  });

  testWidgets('Sole approver can approve their own MRER on a job card', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(1000, 2600));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final api = FleetApi(
      baseUrl: baseUrl,
      client: MockClient((request) async {
        expect(request.url.queryParameters['id'], 'job-1');
        return ok({
          'job': {
            'id': 'job-1',
            'number': 7,
            'title': 'Clutch repair',
            'status': 'in_progress',
            'kind': 'corrective',
            'registration_number': 'TLA-101',
            'scope': 'Replace clutch plate',
            'systems': ['clutch'],
            'workshop_name': 'Own workshop',
          },
          'costs': {
            'by_type': {'part': 0},
            'approved': 0,
            'pending': 3100,
          },
          'requests': [
            {
              'id': 'request-1',
              'number': 3,
              'status': 'pending',
              'amount': 3100,
              'subtotal': 3000,
              'tax_amount': 100,
              'requested_by': 'me',
              'requester': 'Owner',
              'lines': [
                {
                  'line_type': 'part',
                  'system': 'clutch',
                  'description': 'Clutch plate',
                  'quantity': 2,
                  'unit': 'pcs',
                  'unit_price': 1500,
                  'amount': 3000,
                },
              ],
            },
          ],
          'history': [],
          'other_approvers': 0,
        });
      }),
    );
    addTearDown(api.dispose);
    final account = FleetAccount(AccountScope.company, {
      'id': 'me',
      'name': 'Owner',
      'email': 'owner@example.test',
      'permissions': ['workshop.approve'],
    });
    await tester.pumpWidget(
      MaterialApp(home: Scaffold(body: WorkshopDetail(api, account, 'job-1'))),
    );
    await tester.pumpAndSettle();
    expect(find.text('Clutch plate'), findsOneWidget);
    expect(find.text('MRER-00003'), findsOneWidget);
    expect(find.widgetWithText(FilledButton, 'Approve'), findsOneWidget);
    expect(find.widgetWithText(OutlinedButton, 'Withdraw'), findsOneWidget);
    expect(find.textContaining('only approver'), findsOneWidget);
    expect(tester.takeException(), isNull);
  });

  test('Production server ignores the previously saved address', () async {
    FlutterSecureStorage.setMockInitialValues({
      'fleetpulse.owner.server': 'https://old.example.test',
    });
    final api = FleetApi();
    await api.restore();
    expect(api.serverLabel, FleetApi.productionUrl);
    expect(api.origin.scheme, 'https');
    api.dispose();
  });

  testWidgets('Load form rejects overweight cargo and saves shipment changes', (
    tester,
  ) async {
    await tester.binding.setSurfaceSize(const Size(390, 1600));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    final writes = <Json>[];
    final api = FleetApi(
      baseUrl: baseUrl,
      client: MockClient((request) async {
        expect(request.method, 'PATCH');
        expect(request.url.path, '/api/loads/trip-1');
        writes.add(object(jsonDecode(request.body)));
        return ok({'load_number': 'LD-001'});
      }),
    );
    addTearDown(api.dispose);
    String? saved;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              child: const Text('Edit load'),
              onPressed: () async {
                saved = await Navigator.of(context).push<String>(
                  MaterialPageRoute(
                    builder: (_) => Scaffold(
                      body: LoadForm(
                        api,
                        board: const {
                          'unassigned': [
                            {
                              'id': 'new',
                              'shipment_number': 'ORD-002',
                              'cargo_weight_tons': 8,
                            },
                          ],
                        },
                        editing: const {
                          'id': 'trip-1',
                          'load_number': 'LD-001',
                          'vehicle_id': 'truck-1',
                          'driver_id': 'driver-1',
                          'registration_number': 'TRK-001',
                          'driver_name': 'Test driver',
                          'capacity_tons': '10.00',
                          'shipments': [
                            {
                              'id': 'old',
                              'shipment_number': 'ORD-001',
                              'cargo_weight_tons': 4,
                              'status': 'assigned',
                            },
                          ],
                        },
                      ),
                    ),
                  ),
                );
              },
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Edit load'));
    await tester.pumpAndSettle();
    final save = find.widgetWithText(FilledButton, 'Save load');
    await tester.ensureVisible(find.text('ORD-002'));
    await tester.tap(find.text('ORD-002'));
    await tester.pumpAndSettle();
    expect(find.textContaining('Too heavy by'), findsOneWidget);
    expect(tester.widget<FilledButton>(save).onPressed, isNull);
    await tester.ensureVisible(find.text('ORD-001'));
    await tester.tap(find.text('ORD-001'));
    await tester.pumpAndSettle();
    await tester.ensureVisible(save);
    await tester.tap(save);
    await tester.pumpAndSettle();
    expect(writes, [
      {
        'action': 'update',
        'vehicle_id': 'truck-1',
        'driver_id': 'driver-1',
        'planned_departure_at': null,
        'notes': null,
        'add_shipment_ids': ['new'],
        'remove_shipment_ids': ['old'],
      },
    ]);
    expect(saved, 'trip-1');
    expect(tester.takeException(), isNull);
  });

  testWidgets('Trip planning starts and completes a load', (tester) async {
    await tester.binding.setSurfaceSize(const Size(1400, 1800));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    var status = 'planned';
    final actions = <String>[];
    Json load() => {
      'id': 'trip-1',
      'load_number': 'LD-001',
      'status': status,
      'registration_number': 'TRK-001',
      'driver_name': 'Test driver',
      'driver_id': 'driver-1',
      'vehicle_id': 'truck-1',
      'capacity_tons': 10,
      'origin_city': 'Karachi',
      'destination_city': 'Lahore',
      'shipments': [
        {
          'id': 's1',
          'shipment_number': 'ORD-001',
          'consignment_number': 'BLT-1',
          'client_name': 'Client',
          'destination_city': 'Lahore',
          'cargo_weight_tons': 4,
          'freight_amount': 50000,
          'status': status == 'planned' ? 'assigned' : 'in_transit',
        },
      ],
      'expenses': [],
      'invoices': [],
    };
    final api = FleetApi(
      baseUrl: baseUrl,
      client: MockClient((request) async {
        if (request.method == 'PATCH') {
          expect(request.url.path, '/api/loads/trip-1');
          final action = object(jsonDecode(request.body))['action'] as String;
          actions.add(action);
          status = action == 'start' ? 'in_transit' : 'completed';
          return ok({'status': status});
        }
        if (request.url.path == '/api/print/load/trip-1') return ok(load());
        expect(request.url.path, '/api/loads');
        return ok({
          'loads': [load()],
          'unassigned': [],
          'vehicles': [],
          'drivers': [],
        });
      }),
    );
    addTearDown(api.dispose);
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: TripsScreen(
            api,
            FleetAccount(AccountScope.company, const {
              'permissions': ['nav.routes'],
            }),
          ),
        ),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.text('LD-001').first);
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Start trip'));
    await tester.pumpAndSettle();
    expect(actions, ['start']);
    expect(find.text('Trip started'), findsWidgets);
    await tester.tap(find.widgetWithText(FilledButton, 'Complete load').first);
    await tester.pumpAndSettle();
    expect(find.text('Complete trip LD-001'), findsOneWidget);
    expect(
      find.text('No expenses yet. Profit will look higher than real.'),
      findsOneWidget,
    );
    final complete = find.widgetWithText(FilledButton, 'Complete load').first;
    await tester.ensureVisible(complete);
    await tester.tap(complete);
    await tester.pumpAndSettle();
    expect(actions, ['start', 'complete']);
    expect(find.text('Trip completed'), findsWidgets);
    expect(tester.takeException(), isNull);
  });

  test('Two-step login sends the code with the challenge cookie', () async {
    final challenge = List.filled(32, 'c').join();
    final client = MockClient((request) async {
      switch (request.url.path) {
        case '/api/auth/login':
          return http.Response(
            jsonEncode({
              'data': {'twoFactor': true},
            }),
            200,
            headers: {
              'set-cookie':
                  'fleetpulse_2fa=$challenge; Path=/api/auth; HttpOnly',
            },
          );
        case '/api/auth/login/verify':
          expect(request.headers['Cookie'], 'fleetpulse_2fa=$challenge');
          expect(jsonDecode(request.body), {'code': '123456'});
          return http.Response(
            '{}',
            200,
            headers: {
              'set-cookie': 'fleetpulse_session=$sessionToken; HttpOnly',
            },
          );
        case '/api/auth/me':
          expect(request.headers['Cookie'], 'fleetpulse_session=$sessionToken');
          return ok({
            'id': 'u1',
            'name': 'Accountant',
            'email': 'a@example.test',
            'permissions': <String>[],
          });
        default:
          throw StateError(request.url.path);
      }
    });
    final api = FleetApi(client: client, baseUrl: baseUrl);
    addTearDown(api.dispose);
    await expectLater(
      api.login(AccountScope.company, 'a@example.test', 'pw'),
      throwsA(isA<TwoStepRequired>()),
    );
    expect(api.awaitingTwoStep, isTrue);
    await api.verifyTwoStep(' 123456 ');
    expect(api.account?.name, 'Accountant');
    expect(api.awaitingTwoStep, isFalse);
  });

  test('Online links follow the public document switches', () {
    final api = FleetApi(baseUrl: baseUrl);
    addTearDown(api.dispose);
    final data = {
      'public_token': 'iabc',
      'public_kinds': ['invoice'],
    };
    expect(publicLink(api, data, 'invoice').toString(), '$baseUrl/d/iabc');
    expect(publicLink(api, data, 'receipt'), isNull);
    expect(
      publicLink(api, {
        'public_kinds': ['bilty'],
      }, 'bilty'),
      isNull,
    );
    expect(
      publicLink(
        api,
        {
          'public_token': 'iabc',
          'public_kinds': ['receipt'],
        },
        'receipt',
        receipt: true,
      ).toString(),
      '$baseUrl/d/iabc?v=receipt',
    );
  });

  testWidgets('New expense sends only filled fields', (tester) async {
    Map<String, dynamic>? sent;
    final api = FleetApi(
      baseUrl: baseUrl,
      client: MockClient((request) async {
        if (request.url.path == '/api/crm/vehicles') {
          return ok({'rows': [], 'total': 0});
        }
        expect(request.method, 'POST');
        expect(request.url.path, '/api/expenses');
        sent = jsonDecode(request.body) as Map<String, dynamic>;
        return ok({'id': 'e1'});
      }),
    );
    addTearDown(api.dispose);
    await tester.binding.setSurfaceSize(const Size(420, 1400));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    bool? saved;
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: Builder(
            builder: (context) => TextButton(
              onPressed: () async {
                saved = await Navigator.of(context).push<bool>(
                  MaterialPageRoute(
                    builder: (_) => Scaffold(body: ExpenseForm(api)),
                  ),
                );
              },
              child: const Text('Add'),
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Add'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextField, 'Amount (PKR)'),
      '4,500',
    );
    await tester.enterText(find.widgetWithText(TextField, 'Liters'), '15');
    await tester.pump();
    await tester.ensureVisible(find.text('Save expense'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Save expense'));
    await tester.pumpAndSettle();
    expect(saved, isTrue);
    expect(sent!['category'], 'fuel');
    expect(sent!['amount'], 4500);
    expect(sent!['liters'], 15);
    expect(sent!['status'], 'paid');
    expect(sent!.containsKey('vendor'), isFalse);
    expect(sent!.containsKey('vehicle_id'), isFalse);
    expect(DateTime.parse(sent!['incurred_at'] as String).isUtc, isTrue);
  });

  testWidgets('Payment cannot exceed the balance and posts form fields', (
    tester,
  ) async {
    Map<String, String>? fields;
    final api = FleetApi(
      baseUrl: baseUrl,
      client: MockClient((request) async {
        expect(request.url.path, '/api/crm/invoices/inv-1/payment');
        fields = {
          for (final m in RegExp(
            r'name="([a-z_]+)"\r\n\r\n([^\r]*)',
          ).allMatches(request.body))
            m.group(1)!: m.group(2)!,
        };
        return ok({'status': 'paid'});
      }),
    );
    addTearDown(api.dispose);
    await tester.binding.setSurfaceSize(const Size(420, 1600));
    addTearDown(() => tester.binding.setSurfaceSize(null));
    await tester.pumpWidget(
      MaterialApp(
        home: Scaffold(
          body: PaymentEditor(api, const {
            'id': 'inv-1',
            'invoice_number': 'INV-1',
            'balance': 1000,
          }),
        ),
      ),
    );
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Amount received (PKR)'),
      '1200',
    );
    await tester.tap(find.widgetWithText(FilledButton, 'Record payment'));
    await tester.pumpAndSettle();
    expect(find.textContaining('More than the balance due'), findsOneWidget);
    expect(fields, isNull);
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Amount received (PKR)'),
      '600',
    );
    await tester.tap(find.text('Cash'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Record payment'));
    await tester.pumpAndSettle();
    expect(fields?['amount'], '600');
    expect(fields?['method'], 'cash');
    expect(fields?.containsKey('payment_bank_name'), isFalse);
  });
}
