import 'dart:async';
import 'dart:convert';
import 'dart:io';

import 'package:flutter/foundation.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart' show MediaType;

typedef Json = Map<String, dynamic>;

Json object(Object? value) => value is Map<String, dynamic> ? value : {};
List<Json> records(Object? value) =>
    value is List ? value.whereType<Map<String, dynamic>>().toList() : [];
num amount(Object? value) =>
    value is num ? value : num.tryParse(value?.toString() ?? '') ?? 0;
String text(Object? value, [String fallback = '—']) {
  final result = value?.toString().trim();
  return result == null || result.isEmpty ? fallback : result;
}

enum AccountScope {
  company('Company workspace', '/api/auth', 'fleetpulse_session'),
  platform(
    'Platform owner',
    '/api/platform/auth',
    'fleetpulse_platform_session',
  );

  const AccountScope(this.label, this.authPath, this.cookie);
  final String label;
  final String authPath;
  final String cookie;
}

class FleetApiError implements Exception {
  const FleetApiError(this.message, [this.status]);
  final String message;
  final int? status;
  @override
  String toString() => message;
}

class FleetAccount {
  FleetAccount(this.scope, this.data);
  final AccountScope scope;
  final Json data;
  String get name => text(data['name'], 'FleetPulse');
  String get email => text(data['email']);
  bool get platform => scope == AccountScope.platform;
  bool get mustChangePassword => data['forcePasswordChange'] == true;
  bool can(String permission) =>
      (data['permissions'] as List?)?.contains(permission) ?? false;
}

/// Thrown by [FleetApi.login] when the password was right and the 6-digit code is needed next.
class TwoStepRequired implements Exception {
  const TwoStepRequired();
  @override
  String toString() => 'Enter the 6-digit code from your authenticator app.';
}

class FleetApi extends ChangeNotifier {
  static const productionUrl = 'https://tms.fontsora.com';

  FleetApi({
    http.Client? client,
    FlutterSecureStorage? storage,
    String? baseUrl,
  }) : _client = client ?? http.Client(),
       _storage =
           storage ??
           const FlutterSecureStorage(
             iOptions: IOSOptions(
               accessibility: KeychainAccessibility.unlocked_this_device,
             ),
           ),
       _configuredUrl = baseUrl ?? productionUrl;

  final http.Client _client;
  final FlutterSecureStorage _storage;
  final String _configuredUrl;
  FleetAccount? account;
  AccountScope? _scope;
  String? _token;
  bool starting = true;
  String? restoreError;
  int _sessionVersion = 0;
  String get serverLabel => origin.origin;

  Uri get origin {
    final url = Uri.tryParse(_configuredUrl.trim());
    if (url == null ||
        url.host.isEmpty ||
        url.userInfo.isNotEmpty ||
        url.hasQuery ||
        url.hasFragment ||
        (url.path.isNotEmpty && url.path != '/')) {
      throw const FleetApiError(
        'Configure the FleetPulse HTTPS server origin.',
      );
    }
    if (url.scheme != 'https' &&
        !(url.scheme == 'http' &&
            (_loopback(url.host) || (kDebugMode && _localHost(url.host))))) {
      throw const FleetApiError(
        'FleetPulse requires HTTPS outside a local debug environment.',
      );
    }
    return url.replace(path: '/');
  }

  static bool _loopback(String host) {
    if (host == 'localhost' || host == '::1' || host == '[::1]') return true;
    final ip = InternetAddress.tryParse(host);
    return ip != null && ip.isLoopback;
  }

  static bool _localHost(String host) {
    if (host == 'localhost' || host == '::1') return true;
    final ip = InternetAddress.tryParse(host);
    if (ip == null || ip.type != InternetAddressType.IPv4) return false;
    final bytes = ip.rawAddress;
    return bytes[0] == 10 ||
        bytes[0] == 127 ||
        (bytes[0] == 192 && bytes[1] == 168) ||
        (bytes[0] == 172 && bytes[1] >= 16 && bytes[1] <= 31);
  }

  String get _key => 'fleetpulse.owner.session.${origin.origin}';
  static final _validToken = RegExp(r'^[A-Za-z0-9_-]{43}$');

  Future<void> restore() async {
    starting = true;
    restoreError = null;
    notifyListeners();
    try {
      final saved = await _storage.read(key: _key);
      if (saved == null) return;
      final data = object(jsonDecode(saved));
      final token = data['token'];
      final matches = AccountScope.values.where(
        (scope) => scope.name == data['scope'],
      );
      if (matches.isEmpty || token is! String || !_validToken.hasMatch(token)) {
        await _storage.delete(key: _key);
        return;
      }
      _scope = matches.first;
      _token = token;
      account = FleetAccount(
        _scope!,
        await getObject('${_scope!.authPath}/me'),
      );
    } on FleetApiError catch (error) {
      if (error.status != 401) restoreError = error.message;
    } catch (_) {
      restoreError = 'Could not restore the saved sign-in.';
    } finally {
      starting = false;
      notifyListeners();
    }
  }

  /// Short-lived proof that the password was right, waiting for the two-step code.
  (AccountScope, String)? _challenge;
  bool get awaitingTwoStep => _challenge != null;
  void cancelTwoStep() => _challenge = null;

  static String? _cookieValue(String header, String name, RegExp value) {
    for (final match in RegExp(
      '(?:^|,\\s*)${RegExp.escape(name)}=([^;,]+)',
    ).allMatches(header)) {
      final found = match.group(1)!;
      if (value.hasMatch(found)) return found;
    }
    return null;
  }

  /// Returns companies when a platform owner signs in through the shared web
  /// login. A regular company sign-in completes immediately and returns null.
  Future<List<Json>?> login(
    AccountScope scope,
    String email,
    String password,
  ) async {
    _challenge = null;
    // Use a fresh session and never forward an existing cookie to a login call.
    final response = await _send(
      'POST',
      '${scope.authPath}/login',
      body: {'email': email.trim(), 'password': password},
      authenticated: false,
    );
    final cookie = response.headers['set-cookie'] ?? '';
    final result = object(_decode(response, lenient: true)['data']);
    if (scope == AccountScope.company && result['owner'] == true) {
      final token = _cookieValue(
        cookie,
        AccountScope.platform.cookie,
        _validToken,
      );
      if (token == null) {
        throw const FleetApiError(
          'The server did not return an owner session.',
        );
      }
      _sessionVersion++;
      _scope = AccountScope.platform;
      _token = token;
      return records(result['companies']);
    }
    if (result['twoFactor'] == true) {
      final challenge = _cookieValue(
        cookie,
        'fleetpulse_2fa',
        RegExp(r'^[A-Za-z0-9_-]{20,100}$'),
      );
      if (challenge == null) {
        throw const FleetApiError('The server did not start two-step login.');
      }
      _challenge = (scope, challenge);
      throw const TwoStepRequired();
    }
    await _finishLogin(scope, cookie);
    return null;
  }

  Future<void> openOwnerCompany(String id) async {
    if (_scope != AccountScope.platform || _token == null) {
      throw const FleetApiError('Sign in as the owner first.');
    }
    final response = await _send(
      'POST',
      '/api/platform/companies/$id/open',
      body: {},
    );
    await _finishLogin(
      AccountScope.company,
      response.headers['set-cookie'] ?? '',
    );
  }

  Future<void> openOwnerConsole() async {
    if (_scope != AccountScope.platform || _token == null) {
      throw const FleetApiError('Sign in as the owner first.');
    }
    await _finishLogin(
      AccountScope.platform,
      '${AccountScope.platform.cookie}=$_token',
    );
  }

  /// Second sign-in step: the 6-digit authenticator code or a backup code.
  Future<void> verifyTwoStep(String code) async {
    final pending = _challenge;
    if (pending == null) {
      throw const FleetApiError('Sign in with your password again.');
    }
    final response = await _send(
      'POST',
      '${pending.$1.authPath}/login/verify',
      body: {'code': code.trim()},
      authenticated: false,
      cookie: 'fleetpulse_2fa=${pending.$2}',
    );
    _challenge = null;
    await _finishLogin(pending.$1, response.headers['set-cookie'] ?? '');
  }

  Future<void> _finishLogin(AccountScope scope, String cookie) async {
    final token = _cookieValue(
      cookie,
      scope.cookie,
      RegExp(r'^[A-Za-z0-9_-]{43}$'),
    );
    if (token == null) {
      throw const FleetApiError(
        'The server did not return a FleetPulse session.',
      );
    }
    _sessionVersion++;
    _scope = scope;
    _token = token;
    try {
      final profile = await getObject('${scope.authPath}/me');
      await _storage.write(
        key: _key,
        value: jsonEncode({'scope': scope.name, 'token': token}),
      );
      account = FleetAccount(scope, profile);
      restoreError = null;
      notifyListeners();
    } catch (_) {
      try {
        await logout();
      } on FleetApiError {
        /* Keep the original sign-in failure. */
      }
      rethrow;
    }
  }

  Future<void> logout() async {
    final scope = _scope;
    var revoked = true;
    try {
      if (scope != null && _token != null) {
        await _send(
          'POST',
          '${scope.authPath}/logout',
          authenticated: true,
          clearOnUnauthorized: false,
        );
      }
    } on FleetApiError catch (error) {
      revoked = error.status == 401;
    }
    await _clear();
    if (!revoked) {
      throw const FleetApiError(
        'Signed out on this device. The server could not be reached to revoke the session.',
      );
    }
  }

  Future<void> _clear() async {
    _sessionVersion++;
    account = null;
    _scope = null;
    _token = null;
    restoreError = null;
    try {
      await _storage.delete(key: _key);
    } catch (_) {
      restoreError = 'The device could not clear its saved sign-in.';
    }
    notifyListeners();
  }

  Future<void> changePassword(String current, String next) async {
    final scope = _scope;
    if (scope == null) throw const FleetApiError('Sign in again.', 401);
    await post('${scope.authPath}/password', {
      'current_password': current,
      'new_password': next,
    });
    account = FleetAccount(scope, await getObject('${scope.authPath}/me'));
    notifyListeners();
  }

  /// Loads the signed-in account again (after two-step login or profile changes).
  Future<void> reloadAccount() async {
    final scope = _scope;
    if (scope == null) return;
    account = FleetAccount(scope, await getObject('${scope.authPath}/me'));
    notifyListeners();
  }

  Future<Object?> get(String path, [Map<String, String>? query]) async =>
      _decode(await _send('GET', path, query: query))['data'];

  Future<Json> getObject(String path, [Map<String, String>? query]) async =>
      object(await get(path, query));

  Future<Object?> post(String path, Json body) async =>
      _decode(await _send('POST', path, body: body))['data'];

  Future<Object?> patch(String path, Json body) async =>
      _decode(await _send('PATCH', path, body: body))['data'];

  /// Full address of an API path (e.g. for images shown with [authHeaders]).
  Uri url(String path, [Map<String, String>? query]) =>
      origin.replace(path: path, queryParameters: query);

  /// Session cookie for requests made outside this class (Image.network).
  Map<String, String> get authHeaders {
    final scope = _scope;
    final token = _token;
    return scope == null || token == null
        ? const {}
        : {'Cookie': '${scope.cookie}=$token'};
  }

  /// Uploads a file as the raw request body (e.g. a driver photo).
  Future<Object?> putBytes(
    String path,
    List<int> bytes,
    String contentType,
  ) async {
    if (!path.startsWith('/api/') || path.contains('..')) {
      throw const FleetApiError('Invalid FleetPulse endpoint.');
    }
    final request = http.Request('PUT', url(path))
      ..followRedirects = false
      ..bodyBytes = bytes
      ..headers.addAll({
        'Accept': 'application/json',
        'Content-Type': contentType,
        ...authHeaders,
      });
    final http.Response response;
    try {
      response = await _client
          .send(request)
          .then(http.Response.fromStream)
          .timeout(const Duration(seconds: 60));
    } on Exception {
      throw const FleetApiError('Could not upload. Check your connection.');
    }
    final data = _decode(response, lenient: true);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw FleetApiError(
        text(data['error'], 'Upload failed (${response.statusCode}).'),
        response.statusCode,
      );
    }
    return data['data'];
  }

  /// Uploads one file as multipart form data (field `file`), e.g. an expense slip.
  Future<Object?> postFile(
    String path,
    List<int> bytes,
    String fileName,
    String contentType,
  ) async {
    if (!path.startsWith('/api/') || path.contains('..')) {
      throw const FleetApiError('Invalid FleetPulse endpoint.');
    }
    final request = http.MultipartRequest('POST', url(path))
      ..followRedirects = false
      ..headers.addAll({'Accept': 'application/json', ...authHeaders})
      ..files.add(
        http.MultipartFile.fromBytes(
          'file',
          bytes,
          filename: fileName,
          contentType: MediaType.parse(contentType),
        ),
      );
    final http.Response response;
    try {
      response = await _client
          .send(request)
          .then(http.Response.fromStream)
          .timeout(const Duration(seconds: 60));
    } on Exception {
      throw const FleetApiError('Could not upload. Check your connection.');
    }
    final data = _decode(response, lenient: true);
    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw FleetApiError(
        text(data['error'], 'Upload failed (${response.statusCode}).'),
        response.statusCode,
      );
    }
    return data['data'];
  }

  /// Sends form fields (multipart), for endpoints that also accept a file upload.
  Future<Object?> postFields(String path, Map<String, String> fields) async =>
      _decode(await _send('POST', path, fields: fields))['data'];

  Future<void> delete(String path) async {
    _decode(await _send('DELETE', path));
  }

  Future<Object?> put(String path, Json body) async =>
      _decode(await _send('PUT', path, body: body))['data'];

  /// DELETE that sends a JSON body and returns the response data.
  Future<Object?> deleteWith(String path, [Json? body]) async =>
      _decode(await _send('DELETE', path, body: body))['data'];

  Future<http.Response> _send(
    String method,
    String path, {
    Json? body,
    Map<String, String>? query,
    bool authenticated = true,
    bool clearOnUnauthorized = true,
    String? cookie,
    Map<String, String>? fields,
  }) async {
    if (!path.startsWith('/api/') || path.contains('..')) {
      throw const FleetApiError('Invalid FleetPulse endpoint.');
    }
    final url = origin.replace(path: path, queryParameters: query);
    final scope = _scope;
    final token = _token;
    final version = _sessionVersion;
    final http.BaseRequest request;
    if (fields != null) {
      request = http.MultipartRequest(method, url)..fields.addAll(fields);
    } else {
      final plain = http.Request(method, url);
      if (body != null) {
        plain.headers['Content-Type'] = 'application/json; charset=utf-8';
        plain.body = jsonEncode(body);
      }
      request = plain;
    }
    request.followRedirects = false;
    request.headers['Accept'] = 'application/json';
    if (authenticated && scope != null && token != null) {
      request.headers['Cookie'] = '${scope.cookie}=$token';
    } else if (cookie != null) {
      request.headers['Cookie'] = cookie;
    }
    late final http.Response response;
    try {
      response = await _client
          .send(request)
          .then(http.Response.fromStream)
          .timeout(const Duration(seconds: 15));
    } on TimeoutException {
      throw const FleetApiError('The server took too long. Please retry.');
    } on Exception {
      throw const FleetApiError(
        'Could not reach FleetPulse. Check your internet connection.',
      );
    }
    if (authenticated && version != _sessionVersion) {
      throw const FleetApiError('This session has changed.', 401);
    }
    if (response.statusCode < 200 || response.statusCode >= 300) {
      if (response.statusCode == 401 &&
          authenticated &&
          token != null &&
          clearOnUnauthorized) {
        await _clear();
      }
      String fallback = 'Request failed (${response.statusCode}).';
      if (response.statusCode >= 500) {
        fallback = 'FleetPulse could not complete the request.';
      }
      throw FleetApiError(
        response.statusCode >= 500
            ? fallback
            : text(_decode(response, lenient: true)['error'], fallback),
        response.statusCode,
      );
    }
    return response;
  }

  static Json _decode(http.Response response, {bool lenient = false}) {
    try {
      final data = jsonDecode(utf8.decode(response.bodyBytes));
      if (data is Map<String, dynamic>) return data;
    } on FormatException {
      if (lenient) return {};
    }
    if (lenient) return {};
    throw const FleetApiError('The server returned an invalid response.');
  }

  @override
  void dispose() {
    _client.close();
    super.dispose();
  }
}
