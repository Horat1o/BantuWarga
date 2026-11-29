# BantuWarga

Aplikasi web keselamatan pribadi, pemantauan Circle 24/7, dan respons darurat komunitas berbasis lokasi terkini — dibangun ulang dengan React, TypeScript, Vite, Tailwind CSS, dan Leaflet.

## Fitur Utama

- **Verifikasi Akun & Foto Profil**: Pendaftaran cepat dengan unggah/kamera foto profil dan verifikasi OTP simulasi.
- **Peta Circle Realtime (OpenStreetMap / Leaflet)**: Pemantauan lokasi anggota Circle 24/7, indikator baterai (termasuk peringatan baterai kritis `<15%`), histori pergerakan (1 jam / 6 jam / 24 jam), serta manajemen multi-Circle (`Buat` dan `Gabung` kode undangan).
- **One-Tap SOS & Countdown 5 Detik**: Layar hitung mundur SOS dengan efek strobo & getar, tombol batal besar, eskalasi ke mode darurat aktif (auto-timeout 30 menit), dan integrasi pelacakan presisi.
- **Notifikasi Warga Sekitar (Radius 300 m)**: Simulasi peringatan darurat komunitas dengan pengingat berkala tiap 2 menit, catatan keselamatan medis, serta aksi `Direct Me` (Google Maps), `Ignore`, dan panggilan `110`.
- **Pusat Darurat & Direktori**: Panggilan cepat `110`, `112`, `119`, `113`, `115`, `PMI`, filter kategori layanan, dan generator template pesan darurat WhatsApp / SMS otomatis.
- **Digital Medical ID & Pengaturan Sensor**: Penyimpanan data medis (golongan darah, alergi, riwayat penyakit, obat rutin, kontak darurat) yang otomatis terbuka hanya saat status SOS aktif, serta pengaturan sensitivitas akselerometer untuk deteksi benturan/jatuh.

## Menjalankan Aplikasi

```bash
npm ci --legacy-peer-deps
npm run dev
```

Aplikasi berjalan pada port `3000` (`http://localhost:3000`).

## Arsitektur Native (Android & iOS)

Aplikasi yang sama berjalan di dua shell native Capacitor 8. Lapisan web memilih jalur native lewat
`src/services/nativeBridge.ts` (`getPlatform()`, `isAndroidNative()`, `isIosNative()`); di web semua
fitur jatuh ke plugin Capacitor resmi + Geolocation API.

**Android** — plugin lokal `BantuWargaGuard` membungkus Foreground Service bertipe `location`
(`android/app/src/main/java/id/bantuwarga/app/nativebridge/`). Layanan menjaga pembaruan lokasi dan
memantau akselerometer (`Sensor.TYPE_ACCELEROMETER`) walau layar mati, menyimpan `pending_impact_at`,
dan memposting notifikasi kanal `bantuwarga-impact`.

**iOS** — proyek `ios/` memakai Swift Package Manager (`ios/App/CapApp-SPM/Package.swift`), bukan
CocoaPods.

- **Plugin Guard**: `ios/App/App/BantuWargaGuardPlugin.swift` (`CAPPlugin` + `CAPBridgedPlugin`,
  `jsName = "BantuWargaGuard"`) menyediakan `start`, `stop`, `isRunning`,
  `requestForegroundLocation`, `requestBackgroundLocation`, `getPermissionStatus`, `openAppSettings`,
  `setFallDetection`, dan `consumePendingImpact` — kontrak yang sama dengan Android.
  Lokasi latar belakang memakai `CLLocationManager`
  (`allowsBackgroundLocationUpdates = true`, `pausesLocationUpdatesAutomatically = false`,
  `desiredAccuracy = kCLLocationAccuracyBest`); benturan dideteksi `CMMotionManager`
  (`accelerometerUpdateInterval = 0.05`, cooldown 4 detik) dengan ambang `fall_sensitivity_g`.
- **Registrasi plugin**: `ios/App/App/BantuWargaBridgeViewController.swift` (subclass
  `CAPBridgeViewController`) mendaftarkan plugin di `capacitorDidLoad()`; dipakai `SceneDelegate`
  dan `Main.storyboard`.
- **Izin & latar belakang** (`ios/App/App/Info.plist`): `NSMotionUsageDescription`,
  `NSLocationWhenInUseUsageDescription`, `NSLocationAlwaysAndWhenInUseUsageDescription`,
  `NSLocationAlwaysUsageDescription`, `UIBackgroundModes` (`location`, `fetch`,
  `remote-notification`), dan skema URL `bantuwarga`.
- **Notifikasi benturan**: getaran `UIImpactFeedbackGenerator` +
  `AudioServicesPlaySystemSound(kSystemSoundID_Vibrate)`, lalu notifikasi lokal
  `UNTimeIntervalNotificationTrigger` 0,5 detik dengan payload
  `bantuwarga://open/?sos=1&source=fall`. `consumePendingImpact()` dipulihkan
  `src/services/fallDetectionService.ts` saat aplikasi kembali aktif sehingga web langsung memicu
  getar + hitung mundur `SOS_COUNTDOWN_SECONDS`.
- **Widget layar utama**: ekstensi WidgetKit `BantuWargaWidget`
  (`ios/App/BantuWargaWidget/BantuWargaWidget.swift`, target di `ios/App/App.xcodeproj`) dengan
  `.widgetURL(URL(string: "bantuwarga://open/?sos=1")!)`.
- **Deep link & auth callback**: `SceneDelegate` meneruskan `bantuwarga://` dan callback OAuth Google
  ke `ApplicationDelegateProxy`, dan `AppDelegate` menjadi `UNUserNotificationCenterDelegate` untuk
  ketukan notifikasi; `appUrlOpen` / `getLaunchUrl` di `src/App.tsx` langsung memicu SOS.
- **Firebase iOS**: `ios/App/App/GoogleService-Info.plist` (project `bantu-warga-73529`, bundle
  `id.bantuwarga.app`) terdaftar sebagai resource target `App` sehingga ikut di `Payload/App.app`.
  `AppDelegate` memanggil `FirebaseApp.configure()` saat aplikasi mulai, dan skema OAuth
  `REVERSED_CLIENT_ID` (`com.googleusercontent.apps.…`) terdaftar di `CFBundleURLTypes` bersama
  `bantuwarga` agar callback Google Sign-In kembali ke aplikasi.
- **Wizard izin** menampilkan langkah berbeda per platform: Android meminta pengecualian optimasi
  baterai; iOS memverifikasi izin “Always” + Background App Refresh lewat Pengaturan Aplikasi
  (`IOS_PERMISSION_STEPS` di `src/utils/permissionGuide.ts`).
- **Fitur UI** (tahan SOS 3 detik aktif seketika, label “SOS SEDANG AKTIF” + “Matikan SOS” di menu
  SOS, lingkaran merah pudar 300 m, clustering marker ≤ 30 m) berjalan dari kode web yang sama di
  kedua platform.

## Build Android & iOS

Kedua artefak dibangun otomatis oleh GitHub Actions pada setiap push ke `main` (dan bisa dipicu
manual lewat `workflow_dispatch`):

| Workflow | Runner | Artefak | Nama unduhan |
| --- | --- | --- | --- |
| `.github/workflows/build-apk.yml` (`Build Android Debug APK`) | `ubuntu-latest` | `app-debug.apk` | `BantuWarga-debug-apk` |
| `.github/workflows/build-ios.yml` (`Build iOS Unsigned IPA`) | `macos-latest` | `BantuWarga-ios-unsigned.ipa` | `BantuWarga-ios-unsigned-ipa` |

### Mengunduh APK & IPA

1. Buka tab **Actions** repositori, pilih workflow **Build Android Debug APK** atau
   **Build iOS Unsigned IPA**, lalu buka run terbaru yang berstatus **success**.
2. Di bagian **Artifacts**, unduh `BantuWarga-debug-apk` (berisi `.apk`) atau
   `BantuWarga-ios-unsigned-ipa` (berisi `BantuWarga-ios-unsigned.ipa`).
3. Lewat CLI:

   ```bash
   gh run list --limit 5
   gh run download <run-id> -n BantuWarga-debug-apk
   gh run download <run-id> -n BantuWarga-ios-unsigned-ipa
   ```

> **Catatan IPA:** artefak iOS dibuat *unsigned* (`CODE_SIGNING_ALLOWED=NO`) sehingga tidak bisa
> langsung dipasang di iPhone biasa. Untuk pemasangan nyata, buka `ios/App/App.xcodeproj` di Xcode
> pada macOS, pilih Team signing Anda, lalu Product → Archive (atau tanda tangani ulang `.ipa`
> dengan sertifikat/provisioning profile milik Anda). IPA unsigned tetap berguna untuk inspeksi
> build dan validasi CI.

### Build lokal

```bash
npm ci --legacy-peer-deps
npm run build                 # tsc -b && vite build
npx cap sync android          # salin dist/ -> android
npx cap sync ios              # salin dist/ -> ios (SPM)
```

Build iOS release tanpa tanda tangan (macOS/Xcode):

```bash
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Release \
  -sdk iphoneos -destination 'generic/platform=iOS' \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" build
```

Workflow iOS menjalankan `npm ci --legacy-peer-deps`, `npm run build`, `npx cap sync ios`,
`xcodebuild` Release unsigned, mengemas `App.app` ke `Payload/` + `BantuWarga-ios-unsigned.ipa`,
lalu mengunggahnya sebagai artefak `BantuWarga-ios-unsigned-ipa`.

