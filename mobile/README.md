# FleetPulse Owner

Flutter companion for the FleetPulse TMS. One codebase for:

- Android phones and tablets
- iPhone and iPad
- **Desktop:** Windows, macOS and Linux

## Server and sign-in

The Windows and mobile apps connect directly to `https://tms.fontsora.com`. The sign-in screen asks only for email and password, matching the web portal. Accounts with two-step login enter a code after the password. Platform owners choose a company or the owner console after signing in. There is no server or workspace field to configure.

## Run in development

From this `mobile` directory, run `flutter pub get`, then pick a target from `flutter devices`.

**Desktop:**

```powershell
flutter run -d windows        # or: -d macos / -d linux
```

**Android emulator:**

```powershell
flutter run -d <emulator-id>
```

**Physical phone:** install the APK and sign in with the same account used on the web portal. An internet connection is required.

## Release builds

| Target | Command | Output |
|---|---|---|
| Windows | `flutter build windows --release` | `build\windows\x64\runner\Release\` (copy the whole folder; run `FleetPulse.exe`) |
| Android | `flutter build apk --release` | `build\app\outputs\flutter-apk\app-release.apk` |
| macOS | `flutter build macos --release` (on a Mac) | `build/macos/Build/Products/Release/FleetPulse.app` |
| Linux | `flutter build linux --release` (on Linux) | `build/linux/x64/release/bundle/` |
| iOS | `flutter build ipa` (on a Mac with Xcode and signing) | `build/ios/ipa/` |

Platform notes:

- **Windows:**
  - Needs Visual Studio Build Tools with the "Desktop development with C++" workload.
  - If the build fails with *"Unable to find git in your PATH"* even though git is installed, your `PATH` is too long. It gets cut off inside MSBuild. Build from a shell with a short PATH:

    ```powershell
    $env:Path = "C:\src\flutter\bin;C:\Program Files\Git\cmd;C:\WINDOWS\system32;C:\WINDOWS;C:\WINDOWS\System32\WindowsPowerShell\v1.0\"
    flutter build windows --release
    ```

  - The window opens at 1440×900 and cannot be made smaller than 960×640. The layout switches to a side navigation rail on wide windows.
- **Android:**
  - Uses API 23 or newer.
  - Needs a working JDK 17. Set it with `flutter config --jdk-dir="C:\Program Files\Amazon Corretto\jdk17.0.16_8"`.
  - **Signing:** to sign with your own key, create `android/key.properties` with `storeFile`, `storePassword`, `keyAlias` and `keyPassword`. The `storeFile` path is relative to `android/app`. Do this before publishing to the Play Store. Without this file, the release APK is signed with the debug key, which is fine for testing.
  - `key.properties` and keystore files are already listed in `android/.gitignore`.
- **macOS:** the app has the `network.client` entitlement so it can reach the server.

## App icons

`tools/generate-icons.ps1` draws the FleetPulse truck icon and writes all icon sizes:

- Android
- iOS
- macOS (`AppIcon.appiconset`)
- Windows (`windows/runner/resources/app_icon.ico`)

Run it from this directory:

```powershell
powershell -ExecutionPolicy Bypass -File tools/generate-icons.ps1
```

## Workspaces

**Company workspace** uses company credentials and the existing role permissions. It covers:

- KPIs and freight charts
- Shipments and fleet positions
- Finance
- Customer and driver directories
- Safety records and alerts
- Workshop

Accounts with two-step login enabled on the web enter their authenticator or backup code after the password.

**Records** have the same add, edit and delete rules as the web TMS:

- **Drivers:** add, edit and delete drivers. Upload a driver photo (JPG, PNG or WebP, up to 2 MB) or remove it.
- **Vehicles:** add vehicles from the fleet list. Edit or delete a vehicle from its detail page.
- **Customers:** add, edit and delete customers. The account statement shows the balance, credit use, unpaid invoices and every entry.
- Deleted records go to the archive. You can restore them for 30 days from **Settings → Archive**.

**Bookings:**

- **New booking** uses the same form as the web: customer and route (with stops on the way), cargo and charges (items per stop, or weight and quantity units), receiver and notes, and an optional **Assign now** step with one or more trucks. A summary beside the form shows what is still needed.
- After saving a new booking, its bilty opens so it can be printed.
- **Edit booking** is on the bookings list and on the booking page while the booking is waiting for a truck or has a truck but has not left. A grouped load can be edited only while it is waiting. Weight and stops cannot change once a truck is on a single booking.

**Finance:**

- **Expenses:**
  - Add, edit and delete expenses: category, amount, litres for fuel, vendor, vehicle, date, receipt number and notes.
  - Approve or reject pending expenses, or move one back to pending.
- **Invoices:**
  - Create an invoice: choose the customer and its delivered, unbilled bilties, then set tax, dates and status.
  - The invoice page shows its bilties, payments, balance and progress.
  - Mark a draft as sent, or cancel an invoice that has no payments.
- **Payments:**
  - Receive a payment by cash, bank, cheque or online, with bank details and a reference.
  - Remove a payment entered by mistake.
- **Documents:** open a bilty from its shipment, or from an invoice line.
  - When public documents are on in Settings, **Open online** and **Copy link** use the same page as the QR code on the printed copy.
  - Each document type follows its own switch.

With trip planning permission, users can:

- Assign shipments, trucks and drivers
- Edit plans
- Start, complete or cancel trips

**Workshop** works the same way as the web TMS:

- **Job cards:**
  - Open from the list, or plan one from the preventive service queue.
  - Edit, start (odometer in, mechanic), close (final cost, odometer out, next service date for preventive jobs), or cancel (with a reason).
- **MRER bills:**
  - Itemised lines: type, part of the truck, description, part number, quantity, unit and rate.
  - Bill fields: vendor, bill number, bill date, tax and discount.
  - Managers with `workshop.approve` approve or reject bills.
  - If you are the only approver, you can approve your own bill, and it is marked **Self-approved**.
  - The requester can withdraw a bill.
- **Job cost:** a breakdown by line type from approved bills. The final cost is sent to Expenses when the job closes.
- **Preventive service queue:** shows trucks that are overdue, due this week or due this month, and trucks that already have a job card open.

**Settings** works the same way as the web. Everyone in a company can open it, and each section follows the user's permissions:

- **Account health:** password, two-step login and signed-in devices, with a link to fix each one.
- **Company:** company details printed on bilties and invoices, the QR document switches, alerts and tracking preferences.
- **Team & access:** users and roles, staff profiles, change password, two-step login (scan the QR code with an authenticator app, then save the backup codes), and login sessions.
- **Data and logs:** the archive, activity history and the error log.

**Platform owner** uses the separate platform admin credentials. It covers:

- Cross-company KPIs
- A company directory with company and administrator details
- Platform activity

## Structure and checks

### Branding and Windows shortcut

The FleetPulse mark is shared with the web favicon. Run `npm run brand:generate` from the repository root after changing `public/brand/fleetpulse-mark.svg` to regenerate the web, Android, iOS, macOS and Windows icons. The Flutter startup screen uses `assets/brand/mark.png`.

On Windows, `flutter build windows` includes the FleetPulse taskbar icon in the executable. Run `powershell -ExecutionPolicy Bypass -File tools/create-shortcut.ps1` from `mobile/` to place a shortcut for the built release app on the desktop. The app header switches between light and dark themes and remembers the choice on the device. Detail pages open inside the main navigation shell, keeping the desktop sidebar visible.

- `lib/core/api.dart`: production API address, API calls and device-protected sessions.
- `lib/ui/design.dart`: shared Material 3 fields, cards, responsive layouts and empty, loading and error states.
- `lib/features/`: access, navigation, dashboards, operations, records (`records.dart`), finance and documents (`finance.dart`), dispatch, fleet maps, reports and the workshop.
- `flutter analyze` and `flutter test` check the Dart code with mock API responses. The tests cover:
  - Session isolation
  - Phone and tablet navigation
  - Dispatch
  - MRER line items and approval
  - Self-approval
  - Production API address and two-field owner sign-in
  - Two-step login
  - Online document links
  - New expense fields
  - Payment limits

Vehicle maps show the last coordinates stored by FleetPulse. They use OpenStreetMap tiles with attribution. See the [OpenStreetMap tile usage policy](https://operations.osmfoundation.org/policies/tiles/).
