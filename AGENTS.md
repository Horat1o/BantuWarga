# AGENTS.md — Aturan Standar Proyek BantuWarga

Dokumen ini adalah kontrak kerja untuk **setiap sesi agen baru** di repositori ini.
Baca seluruh isi file ini sebelum mengubah kode, konfigurasi build, atau workflow CI.
Semua aturan di bawah bersifat **wajib** kecuali ditandai sebagai saran.

> Repositori: `https://github.com/Horat1o/BantuWarga.git` — branch kerja utama: `main`.

---

## 1. Stack Proyek

| Lapisan | Teknologi |
| --- | --- |
| UI | React 19 + TypeScript 5.8 + Vite 6 + Tailwind CSS 4 + Leaflet |
| Mobile shell | Capacitor 8 (`@capacitor/core`, `@capacitor/android`, `@capacitor/cli` @ `^8.6.3`) |
| App ID | `id.bantuwarga.app` (lihat `capacitor.config.ts` — `appId`) |
| Backend | Firebase 11 (`firebase@^11.8.1`: Auth, Firestore) |
| Auth native | `@capacitor-firebase/authentication@^8.6.0` |
| Haptics | `@capacitor/haptics@^8` (fallback `navigator.vibrate` di web) |
| Notifikasi | `@capacitor/local-notifications@^8` (channel `bantuwarga-alerts-v2`, suara `res/raw/bantuwarga_alert.wav`) |
| Deep link | `@capacitor/app@^8` (skema `bantuwarga://`) |
| Lokasi latar belakang | Plugin lokal `BantuWargaGuard` (Foreground Service Android; CoreLocation + CoreMotion iOS) |
| iOS | `@capacitor/ios@^8`, proyek `ios/` (SPM + WidgetKit; build `.ipa` di CI/macOS) |

Struktur sumber: `src/components`, `src/screens`, `src/services`, `src/models`, `src/hooks`, `src/utils`, `src/data`.
Konfigurasi mobile berada di `android/`, konfigurasi web di `capacitor.config.ts` dan `vite.config.ts`.

**Widget & deep link.** Widget SOS layar utama Android ada di
`android/app/src/main/java/id/bantuwarga/app/BantuWargaWidgetProvider.java`, dengan tata letak
`res/layout/widget_bantuwarga.xml` dan info `res/xml/bantuwarga_widget_info.xml`. Padanan iOS ada di
`ios/App/BantuWargaWidget/BantuWargaWidget.swift` (target ekstensi `BantuWargaWidget` di
`ios/App/App.xcodeproj`) dan memakai `widgetURL(URL(string: "bantuwarga://open/?sos=1")!)`.
Widget membuka `bantuwarga://open/?sos=1`; kontrak parameter ini dibaca oleh
`extractAndCleanSosDeepLink` di `src/utils/sosBeaconHelpers.ts` (`sos=1` atau hash `#sos`) dan
diteruskan `src/App.tsx` lewat listener `appUrlOpen` / `getLaunchUrl`. Setiap perubahan alur SOS
harus lewat `src/utils/sosTiming.ts` (`SOS_COUNTDOWN_SECONDS`, `SOS_HOLD_MS`) — jangan menulis angka
hitung mundur sebagai literal.

**Panduan pengguna.** Seluruh teks tur, bantuan kontekstual, checklist kesiapan, dan FAQ berada di
`src/utils/onboardingGuide.ts`; jangan menduplikasi teks di komponen. Status "tur sudah pernah
dilihat" disimpan oleh `src/utils/onboardingStorage.ts` (kunci `bantuwarga_onboarding_tour_v1`).
Tur dijalankan `src/hooks/useOnboardingTour.ts` dan ditampilkan `src/components/OnboardingTour.tsx`;
tombol "Putar Ulang Tur" memanggil `start()`. Komponen panduan hanya dirender saat dibuka agar tidak
menambah beban render peta.

**Lokasi latar belakang & notifikasi.** Plugin lokal `BantuWargaGuard`
(`android/app/src/main/java/id/bantuwarga/app/nativebridge/`) membungkus `BantuWargaGuardService`
yang berjalan sebagai Foreground Service bertipe `location`. Plugin didaftarkan di `MainActivity`
sebelum `super.onCreate`. Kontrak API-nya ada di `src/services/nativeBridge.ts`, dan
`locationTrackerService` memakai jalur native saat `nativeBridge.isAvailable()` (fallback ke
`navigator.geolocation` di web). `stopTracking({ keepNativeRunning: true })` dipakai ketika
`preferences.shareLocation24x7` aktif agar layanan tidak berhenti saat layar mati. Kanal notifikasi
`bantuwarga-alerts-v2` sengaja memakai id baru (channel Android tidak bisa diubah setelah dibuat);
jangan menurunkan id-nya kembali ke `bantuwarga-alerts`. Di iOS plugin yang sama memakai
`CLLocationManager` + `CMMotionManager` (lihat bagian iOS).

**Wizard izin awal.** `src/hooks/usePermissionWizard.ts` + `src/components/PermissionWizard.tsx`
menjalankan urutan wajib **lokasi depan → lokasi sepanjang waktu → notifikasi → uji getaran →
pengecualian optimasi baterai (Android) / verifikasi "Always" + Background App Refresh (iOS)**, satu
dialog per langkah dan selalu `await` sebelum lanjut. Teks tiap langkah ada di
`src/utils/permissionGuide.ts` (`NATIVE_PERMISSION_STEPS`, `IOS_PERMISSION_STEPS`,
`WEB_PERMISSION_STEPS`, dipilih lewat `getPermissionSteps(platform)`). Penanda
`first_launch_permissions_requested` (`src/utils/permissionWizardStorage.ts`) membuat wizard hanya
muncul sekali; tombol "Aktifkan Semua Izin" di Profil memicunya ulang. Di `GroupMapScreen` urutannya:
wizard izin dulu, baru tur panduan (`useOnboardingTour({ autoStart: false })`). Jangan memindahkan
permintaan izin ke dalam satu `Promise.all`.

**Deteksi benturan latar belakang.** `BantuWargaGuardService` juga mendengarkan akselerometer
(`Sensor.TYPE_ACCELEROMETER`) sesuai preferensi `fall_enabled` / `fall_sensitivity_g` di
SharedPreferences `bantuwarga_guard`. Saat benturan terdeteksi, layanan menyimpan
`pending_impact_at`, memposting notifikasi kanal `bantuwarga-impact`, dan mengirim event `impact` ke
web (bila proses hidup). Di iOS, `BantuWargaGuardPlugin.swift` melakukan hal setara dengan
`CMMotionManager` (interval 0,05 dtk, cooldown 4 dtk) dan `UserDefaults`; notifikasi lokal 0,5 dtk
membawa payload `bantuwarga://open/?sos=1&source=fall`. Di web,
`nativeBridge.consumePendingImpact()` dipanggil saat layar utama tampil atau kembali aktif untuk
melanjutkan hitung mundur `SOS_COUNTDOWN_SECONDS`; `fallDetectionService` menangani event `impact`
iOS dan Android tetap memakai listener di `GroupMapScreen`. Deep link
`bantuwarga://open/?sos=1&source=fall` dipakai agar SOS dari notifikasi memakai sumber
`SosTriggerSource.fallDetector`.

**iOS.** Proyek iOS ada di `ios/` (Capacitor 8 memakai Swift Package Manager lewat
`ios/App/CapApp-SPM/Package.swift`, bukan CocoaPods).

- Plugin native: `ios/App/App/BantuWargaGuardPlugin.swift` (`CAPPlugin` + `CAPBridgedPlugin`,
  `jsName = "BantuWargaGuard"`) berisi lokasi latar belakang (`CLLocationManager`,
  `allowsBackgroundLocationUpdates = true`, `pausesLocationUpdatesAutomatically = false`,
  `desiredAccuracy = kCLLocationAccuracyBest`), deteksi benturan (`CMMotionManager`,
  `accelerometerUpdateInterval = 0.05`), getaran, penyimpanan `pending_impact_at` di `UserDefaults`,
  dan notifikasi lokal 0,5 detik dengan payload `bantuwarga://open/?sos=1&source=fall`.
- Registrasi: `ios/App/App/BantuWargaBridgeViewController.swift` (subclass
  `CAPBridgeViewController`) memanggil `bridge?.registerPluginInstance(...)` di `capacitorDidLoad()`;
  kelas itu dipakai `SceneDelegate` dan `Main.storyboard`. Jangan mengandalkan
  `capacitor.config.json` karena file itu ditulis ulang oleh `npx cap sync ios`.
- Izin & mode latar belakang ada di `ios/App/App/Info.plist`: `NSMotionUsageDescription`,
  `NSLocationWhenInUseUsageDescription`, `NSLocationAlwaysAndWhenInUseUsageDescription`,
  `NSLocationAlwaysUsageDescription`, `UIBackgroundModes` (`location`, `fetch`,
  `remote-notification`), dan `CFBundleURLTypes` (`bantuwarga`).
- Deep link: `SceneDelegate` meneruskan URL `bantuwarga://` **dan callback OAuth Google**
  (`com.googleusercontent.apps.…`) ke `ApplicationDelegateProxy.shared` (sehingga `appUrlOpen` +
  `getLaunchUrl` memicu SOS / menyelesaikan autentikasi), dan `AppDelegate` menjadi
  `UNUserNotificationCenterDelegate` untuk notifikasi benturan.
- Widget: ekstensi WidgetKit `BantuWargaWidget` (`ios/App/BantuWargaWidget/`) dengan
  `.widgetURL(URL(string: "bantuwarga://open/?sos=1")!)`.
- Firebase iOS: `ios/App/App/GoogleService-Info.plist` (project `bantu-warga-73529`, bundle
  `id.bantuwarga.app`) **wajib** terdaftar di `PBXResourcesBuildPhase` target `App` agar tersalin ke
  bundle. `AppDelegate.swift` memanggil `FirebaseApp.configure()` secara eksplisit (plugin
  FirebaseAuthentication tetap punya fallback). Skema `REVERSED_CLIENT_ID`
  (`com.googleusercontent.apps.…`) harus ada di `CFBundleURLTypes` `Info.plist` di samping
  `bantuwarga`, dan URL callback OAuth diteruskan ke `ApplicationDelegateProxy`. Jangan mengarang
  atau mengganti nilai `GOOGLE_APP_ID`/`CLIENT_ID`; ambil dari Firebase Console.
- `src/` memakai platform yang sama: `nativeBridge.isIosNative()` mengaktifkan jalur native,
  `usePermissionWizard` memakai `IOS_PERMISSION_STEPS` (lokasi → selalu → notifikasi → getaran →
  verifikasi "Always" + Background App Refresh), dan `fallDetectionService` memulihkan
  `consumePendingImpact()` saat aplikasi kembali aktif.
- Sinkronisasi aset: `npx cap sync ios` (di Windows hanya menyalin aset dan menulis
  `Package.swift`). Build `.ipa` penuh **wajib di macOS dengan Xcode**:
  `npx cap open ios` → atur Team signing → Product → Archive. CI juga membangun `.ipa` unsigned
  lewat `.github/workflows/build-ios.yml` (lihat bagian Workflow).

**Aturan:** Jangan menaikkan versi mayor Capacitor, Firebase, atau plugin authentication tanpa
pembahasan eksplisit. `@capacitor-firebase/authentication` 8.x dipasangkan dengan Capacitor 8 dan
Firebase 11 — kombinasi ini sudah terverifikasi, perubahan versi berisiko merusak Auth Android.

---

## 2. Aturan Auth Android

File acuan: **`src/services/authService.ts`** (method `signInWithFirebaseGoogle`).

Alur wajib untuk platform native:

```ts
if (Capacitor.isNativePlatform()) {
  const nativeResult = await FirebaseAuthentication.signInWithGoogle({
    useCredentialManager: false,
  });
  const idToken = nativeResult.credential?.idToken;
  // lalu tukar: GoogleAuthProvider.credential(idToken) -> signInWithCredential(auth, credential)
}
```

Aturan yang mengikat:

- **Selalu** gerbang dengan `Capacitor.isNativePlatform()`; jalur web memakai `signInWithPopup` dengan
  `prompt: 'select_account'`. Jangan mencampur kedua jalur tanpa gerbang platform.
- **Selalu** kirim `useCredentialManager: false` secara literal pada pemanggilan
  `FirebaseAuthentication.signInWithGoogle`. Ini kompatibilitas perangkat Android lama dan merupakan
  perbaikan yang sudah divalidasi (commit `c306c3d`, `3233644`). Jangan menghapus, memindahkan ke
  variabel, atau membungkusnya dengan kondisi.
- **Jangan** mengandalkan Credential Manager / Google One Tap untuk login native.
- Sesudah `signInWithCredential`, profil harus diproses lewat `handleFirebaseAuthStateChanged` agar
  dokumen `users/{uid}` di Firestore ikut tersinkron.
- Jika `idToken` tidak ada, lempar error yang jelas — jangan lanjut dengan sesi setengah jadi.

---

## 3. Signing & Build (APK Debug)

- Debug APK **wajib** ditandatangani memakai keystore permanen yang ter-commit:
  **`android/app/debug.keystore`**
- SHA-1 keystore: **`C1:21:DF:E8:F5:3A:E2:7B:A6:AE:C4:4D:E6:C7:47:3A:D8:7F:C7:36`**
  (SHA-256: `2B:3E:96:0E:EB:07:A4:04:B1:98:B5:9D:3F:EF:F5:C5:FA:C0:2F:F9:20:47:26:F8:AC:C9:38:4B:CD:46:AF:50`).
- Konfigurasi signing terkunci di **`android/app/build.gradle`** pada blok `signingConfigs.debug`:
  `storeFile file('debug.keystore')`, `storePassword 'android'`, `keyAlias 'androiddebugkey'`,
  `keyPassword 'android'`, dan `buildTypes.debug.signingConfig signingConfigs.debug`. Jangan
  mengarahkan ulang ke keystore lain dan jangan membuat signing config debug baru.
- **`android/app/google-services.json` wajib sinkron** dengan keystore di atas. Client
  `id.bantuwarga.app` harus memuat OAuth client `client_type: 1` dengan
  `certificate_hash: c121dfe8f53ae27ba6aec44de6c7473ad87fc736` — yaitu SHA-1 di atas tanpa titik dua,
  huruf kecil. Jika keystore berganti, `certificate_hash` harus ikut diperbarui, kalau tidak Google
  Sign-In native akan gagal dengan `DEVELOPER_ERROR` / `10`.
- `debug.keystore` adalah satu-satunya file yang di-*un-ignore* di `.gitignore`
  (`!android/app/debug.keystore`). Jangan menambahkan pola ignore yang menutupinya, dan jangan
  pernah menghapus file tersebut dari repositori.
- Sebelum mengubah apa pun di jalur signing, jalankan verifikasi:

  ```powershell
  & "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" `
    -list -v -keystore android/app/debug.keystore `
    -alias androiddebugkey -storepass android -keypass android
  ```

  SHA-1 hasil perintah ini harus persis sama dengan nilai di atas.

---

## 4. Aturan Encoding & Git

**Encoding**

- Semua file konfigurasi — `build.gradle`, `*.yml` / `*.yaml`, `*.ts`, `*.json` — disimpan sebagai
  **UTF-8 tanpa BOM**. BOM merusak parser Gradle (mis. `BuildScript` / `unexpected character`) dan
  sudah pernah menyebabkan build CI gagal (lihat commit `8a4c1dc`).
- Akhiran baris: LF untuk file yang dibangun di CI (`.yml`, `*.gradle`); jangan menyimpan ulang file
  dengan CRLF hanya karena editor Windows.
- Periksa BOM sebelum commit (PowerShell):

  ```powershell
  $b = [System.IO.File]::ReadAllBytes((Resolve-Path 'android/app/build.gradle'))
  "BOM=$($b[0] -eq 0xEF -and $b[1] -eq 0xBB -and $b[2] -eq 0xBF)"
  ```

  Nilai yang benar adalah `BOM=False` untuk semua file konfigurasi.

**Dependensi**

- Instalasi dependensi di CI maupun sesi ini memakai **`npm ci --legacy-peer-deps`**
  (`--legacy-peer-deps` diperlukan untuk resolusi peer dependency plugin Capacitor/Firebase).
- Jangan menjalankan `npm install` biasa untuk memperbarui lockfile tanpa persetujuan, karena
  `package-lock.json` adalah sumber kebenaran versi di CI.

**Workflow & Monitoring**

- Workflow CI:
  - **`.github/workflows/build-apk.yml`** (`Build Android Debug APK`) — artefak
    `BantuWarga-debug-apk` (`app-debug.apk`).
  - **`.github/workflows/build-ios.yml`** (`Build iOS Unsigned IPA`) — `runs-on: macos-latest`,
    `xcodebuild -sdk iphoneos -configuration Release` dengan
    `CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY=""`, lalu mengemas
    `App.app` menjadi `Payload/` + `BantuWarga-ios-unsigned.ipa` (artefak
    `BantuWarga-ios-unsigned-ipa`).
  - Keduanya dipicu oleh push ke `main` dan `workflow_dispatch`.
- Pantau status build dengan **`gh` CLI**, bukan dengan membuka browser:

  ```bash
  gh run list --limit 2
  gh run watch <run-id> --exit-status
  gh run view <run-id> --log-failed
  ```

- Unduh artefak dari UI GitHub Actions (halaman run → *Artifacts*) atau lewat CLI:

  ```bash
  gh run download <run-id> -n BantuWarga-debug-apk
  gh run download <run-id> -n BantuWarga-ios-unsigned-ipa
  ```

- Workflow mengandalkan repository secrets `VITE_FIREBASE_*`. Jangan menulis nilai rahasia ke file
  yang ter-commit; gunakan `.env.example` sebagai dokumentasi kunci saja.

**Git**

- Dilarang melakukan `git commit`, `git push`, `git tag`, atau `git reset --hard` tanpa konfirmasi
  eksplisit dari pengguna pada sesi tersebut.
- Jangan pernah `git add -A` secara buta; tinjau `git status -s` lebih dulu. Direktori hasil build
  seperti `apk-latest/`, `dist/`, dan `node_modules/` tidak boleh ikut ter-commit.
- Pesan commit: kalimat imperatif Bahasa Inggris yang spesifik, mis.
  `Pass useCredentialManager false directly to signInWithGoogle`.

---

## 5. Perintah Operasional

```bash
npm ci --legacy-peer-deps   # instalasi dependensi (wajib)
npm run dev                 # Vite dev server, port 3000
npm run build               # tsc -b && vite build
npm run lint                # eslint
npx cap sync android        # sinkronisasi web build -> proyek Android
npx cap sync ios            # sinkronisasi web build -> proyek iOS (SPM + widget)
```

Verifikasi cepat lingkungan kerja:

```bash
git remote -v          # origin -> Horat1o/BantuWarga
git status -s          # permukaan kerja harus bersih sebelum menilai perubahan
gh run list --limit 2  # status workflow terakhir
```

---

## 6. Checklist Sebelum Menyerahkan Perubahan

1. `npm run build` lulus (TypeScript tanpa error).
2. `npm run lint` lulus.
3. Tidak ada BOM pada file konfigurasi yang disentuh; `android/app/debug.keystore` utuh dan
   SHA-1-nya masih `C1:21:...:C7:36`.
4. `android/app/build.gradle` dan `android/app/google-services.json` tetap sinkron.
5. `src/services/authService.ts` masih memakai `Capacitor.isNativePlatform()` +
   `signInWithGoogle({ useCredentialManager: false })`.
6. Jalur iOS tetap utuh: `ios/App/App/BantuWargaGuardPlugin.swift` + `BantuWargaBridgeViewController`
   terdaftar, `Info.plist` memuat izin lokasi/gerak + `UIBackgroundModes`, target `BantuWargaWidget`
   ada, `GoogleService-Info.plist` terdaftar di Resources target `App` + skema
   `REVERSED_CLIENT_ID` ada di `CFBundleURLTypes`, dan `npx cap sync ios` lulus.
7. `git status -s` ditinjau; belum ada commit/push tanpa konfirmasi pengguna.
