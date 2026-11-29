import AudioToolbox
import Capacitor
import CoreLocation
import CoreMotion
import Foundation
import UIKit
import UserNotifications

/**
 Plugin native iOS "BantuWargaGuard" — setara dengan
 `android/app/src/main/java/id/bantuwarga/app/nativebridge/BantuWargaGuardPlugin.java`.

 Tanggung jawab:
 1. Meminta izin lokasi secara berurutan (depan -> sepanjang waktu).
 2. Menjalankan pembaruan lokasi latar belakang lewat `CLLocationManager`.
 3. Memantau akselerometer lewat `CMMotionManager` dan mendeteksi benturan keras
    walau WebView sedang tidak aktif.
 4. Menyimpan `pending_impact_at` di `UserDefaults`, memicu getaran, memancarkan
    event `impact` ke JS, dan menjadwalkan notifikasi lokal darurat yang membuka
    deep link `bantuwarga://open/?sos=1&source=fall`.
 5. Menyediakan `consumePendingImpact()` agar web dapat melanjutkan hitung mundur
    SOS ketika aplikasi dibuka kembali.
 */
@objc(BantuWargaGuardPlugin)
public class BantuWargaGuardPlugin: CAPPlugin, CAPBridgedPlugin, CLLocationManagerDelegate {
    public let identifier = "BantuWargaGuardPlugin"
    public let jsName = "BantuWargaGuard"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "start", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "stop", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "isRunning", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestForegroundLocation", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestBackgroundLocation", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getPermissionStatus", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "requestIgnoreBatteryOptimizations", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openBatteryOptimizationSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "openAppSettings", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "setFallDetection", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "consumePendingImpact", returnType: CAPPluginReturnPromise)
    ]

    // Kunci UserDefaults disamakan dengan SharedPreferences Android.
    private static let pendingImpactKey = "pending_impact_at"
    private static let fallEnabledKey = "fall_enabled"
    private static let fallSensitivityKey = "fall_sensitivity_g"
    private static let impactCooldownMs: Double = 4000
    private static let fallDeepLink = "bantuwarga://open/?sos=1&source=fall"
    private static let minSensitivityG = 1.8
    private static let maxSensitivityG = 4.5

    private let locationManager = CLLocationManager()
    private let motionManager = CMMotionManager()

    private var tracking = false
    private var fallEnabled = true
    private var sensitivityG = 2.8
    private var lastImpactAtMs: Double = 0

    private var pendingForegroundCalls: [CAPPluginCall] = []
    private var pendingBackgroundCalls: [CAPPluginCall] = []
    private var pendingStartCalls: [CAPPluginCall] = []

    // MARK: - Lifecycle

    override public func load() {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            self.locationManager.delegate = self
            self.locationManager.desiredAccuracy = kCLLocationAccuracyBest
            self.locationManager.distanceFilter = 5
            self.motionManager.accelerometerUpdateInterval = 0.05
            self.restoreFallPreferences()
        }
    }

    private func restoreFallPreferences() {
        let defaults = UserDefaults.standard
        if defaults.object(forKey: Self.fallEnabledKey) != nil {
            fallEnabled = defaults.bool(forKey: Self.fallEnabledKey)
        }
        let storedSensitivity = defaults.double(forKey: Self.fallSensitivityKey)
        if storedSensitivity > 0 {
            sensitivityG = sanitizeSensitivity(storedSensitivity)
        }
    }

    // MARK: - Lokasi latar belakang

    @objc func start(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else {
                call.resolve(["started": false, "backgroundPermission": false])
                return
            }
            let status = self.locationManager.authorizationStatus
            if status == .authorizedAlways || status == .authorizedWhenInUse {
                self.startTracking()
                call.resolve([
                    "started": self.tracking,
                    "backgroundPermission": status == .authorizedAlways
                ])
                return
            }
            if status == .notDetermined {
                self.pendingStartCalls.append(call)
                self.locationManager.requestWhenInUseAuthorization()
                return
            }
            call.resolve(["started": false, "backgroundPermission": false])
        }
    }

    @objc func stop(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            self?.stopTracking()
            call.resolve()
        }
    }

    @objc func isRunning(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            call.resolve(["running": self?.tracking ?? false])
        }
    }

    private func startTracking() {
        locationManager.allowsBackgroundLocationUpdates = true
        locationManager.pausesLocationUpdatesAutomatically = false
        locationManager.desiredAccuracy = kCLLocationAccuracyBest
        locationManager.distanceFilter = 5
        locationManager.activityType = .otherNavigation
        locationManager.showsBackgroundLocationIndicator = true
        locationManager.startUpdatingLocation()
        tracking = true
        startFallMonitoring()
    }

    private func stopTracking() {
        locationManager.stopUpdatingLocation()
        stopFallMonitoring()
        tracking = false
    }

    // MARK: - Izin

    @objc func requestForegroundLocation(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else {
                call.resolve(["granted": false])
                return
            }
            let status = self.locationManager.authorizationStatus
            if status == .authorizedAlways || status == .authorizedWhenInUse {
                call.resolve(["granted": true])
                return
            }
            if status == .notDetermined {
                self.pendingForegroundCalls.append(call)
                self.locationManager.requestWhenInUseAuthorization()
                return
            }
            call.resolve(["granted": false])
        }
    }

    @objc func requestBackgroundLocation(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else {
                call.resolve(["granted": false])
                return
            }
            let status = self.locationManager.authorizationStatus
            if status == .authorizedAlways {
                call.resolve(["granted": true])
                return
            }
            if status == .denied || status == .restricted {
                call.resolve(["granted": false])
                return
            }
            // iOS menaikkan izin "saat digunakan" menjadi "selalu" lewat dialog ini.
            self.pendingBackgroundCalls.append(call)
            self.locationManager.requestAlwaysAuthorization()
        }
    }

    @objc func getPermissionStatus(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else {
                call.resolve([
                    "location": false,
                    "backgroundLocation": false,
                    "batteryOptimized": false,
                    "running": false
                ])
                return
            }
            let status = self.locationManager.authorizationStatus
            call.resolve([
                "location": status == .authorizedAlways || status == .authorizedWhenInUse,
                "backgroundLocation": status == .authorizedAlways,
                // iOS tidak memiliki pembatasan baterai ala Android.
                "batteryOptimized": false,
                "running": self.tracking
            ])
        }
    }

    public func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        let status = manager.authorizationStatus
        guard status != .notDetermined else { return }

        let foreground = status == .authorizedAlways || status == .authorizedWhenInUse
        let background = status == .authorizedAlways

        let foregroundCalls = pendingForegroundCalls
        pendingForegroundCalls.removeAll()
        foregroundCalls.forEach { $0.resolve(["granted": foreground]) }

        let backgroundCalls = pendingBackgroundCalls
        pendingBackgroundCalls.removeAll()
        backgroundCalls.forEach { $0.resolve(["granted": background]) }

        let startCalls = pendingStartCalls
        pendingStartCalls.removeAll()
        if !startCalls.isEmpty {
            if foreground {
                startTracking()
            }
            startCalls.forEach { call in
                call.resolve([
                    "started": foreground && self.tracking,
                    "backgroundPermission": background
                ])
            }
        }
    }

    @objc func openAppSettings(_ call: CAPPluginCall) {
        openSettings(call)
    }

    @objc func openBatteryOptimizationSettings(_ call: CAPPluginCall) {
        // iOS tidak punya layar optimasi baterai; pengaturan aplikasi adalah
        // tempat paling relevan untuk memeriksa izin lokasi & latar belakang.
        openSettings(call)
    }

    @objc func requestIgnoreBatteryOptimizations(_ call: CAPPluginCall) {
        // Tidak ada dialog yang setara di iOS; lapisan web memakai langkah
        // verifikasi "Always" + Background App Refresh.
        call.resolve(["requested": false])
    }

    private func openSettings(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            guard let url = URL(string: UIApplication.openSettingsURLString) else {
                call.reject("Tidak bisa membuka pengaturan aplikasi.")
                return
            }
            UIApplication.shared.open(url, options: [:]) { opened in
                if opened {
                    call.resolve()
                } else {
                    call.reject("Tidak bisa membuka pengaturan aplikasi.")
                }
            }
        }
    }

    // MARK: - Deteksi benturan

    @objc func setFallDetection(_ call: CAPPluginCall) {
        DispatchQueue.main.async { [weak self] in
            guard let self = self else {
                call.resolve(["enabled": false])
                return
            }
            let enabled = call.getBool("enabled", true)
            let sensitivity = self.sanitizeSensitivity(
                call.getDouble("sensitivityG", self.sensitivityG)
            )
            self.fallEnabled = enabled
            self.sensitivityG = sensitivity

            let defaults = UserDefaults.standard
            defaults.set(enabled, forKey: Self.fallEnabledKey)
            defaults.set(sensitivity, forKey: Self.fallSensitivityKey)

            if enabled {
                if self.tracking {
                    self.startFallMonitoring()
                }
            } else {
                self.stopFallMonitoring()
            }
            call.resolve(["enabled": enabled])
        }
    }

    @objc func consumePendingImpact(_ call: CAPPluginCall) {
        let defaults = UserDefaults.standard
        let storedImpactMs = defaults.double(forKey: Self.pendingImpactKey)
        guard storedImpactMs > 0 else {
            call.resolve(["detected": false, "ageMs": -1])
            return
        }
        defaults.removeObject(forKey: Self.pendingImpactKey)
        let nowMs = Date().timeIntervalSince1970 * 1000
        call.resolve([
            "detected": true,
            "ageMs": max(0, Int(nowMs - storedImpactMs))
        ])
    }

    private func startFallMonitoring() {
        guard fallEnabled, motionManager.isAccelerometerAvailable else { return }
        guard !motionManager.isAccelerometerActive else { return }

        motionManager.accelerometerUpdateInterval = 0.05
        motionManager.startAccelerometerUpdates(to: OperationQueue.main) { [weak self] data, _ in
            guard let self = self, let data = data else { return }
            let acceleration = data.acceleration
            let magnitude = sqrt(
                acceleration.x * acceleration.x +
                    acceleration.y * acceleration.y +
                    acceleration.z * acceleration.z
            )
            let nowMs = Date().timeIntervalSince1970 * 1000
            if magnitude >= self.sensitivityG &&
                nowMs - self.lastImpactAtMs >= Self.impactCooldownMs {
                self.lastImpactAtMs = nowMs
                self.handleImpact(atMs: nowMs)
            }
        }
    }

    private func stopFallMonitoring() {
        if motionManager.isAccelerometerActive {
            motionManager.stopAccelerometerUpdates()
        }
    }

    private func handleImpact(atMs: Double) {
        UserDefaults.standard.set(atMs, forKey: Self.pendingImpactKey)

        let feedback = UIImpactFeedbackGenerator(style: .heavy)
        feedback.prepare()
        feedback.impactOccurred()
        AudioServicesPlaySystemSound(kSystemSoundID_Vibrate)

        if hasListeners("impact") {
            notifyListeners("impact", data: ["timestamp": atMs])
        }

        scheduleImpactNotification()
    }

    private func sanitizeSensitivity(_ value: Double) -> Double {
        return min(Self.maxSensitivityG, max(Self.minSensitivityG, value))
    }

    // MARK: - Notifikasi darurat

    private func scheduleImpactNotification() {
        let center = UNUserNotificationCenter.current()
        center.getNotificationSettings { settings in
            switch settings.authorizationStatus {
            case .authorized, .provisional, .ephemeral:
                self.deliverImpactNotification(center: center)
            case .notDetermined:
                center.requestAuthorization(options: [.alert, .sound, .badge]) { granted, _ in
                    if granted {
                        self.deliverImpactNotification(center: center)
                    }
                }
            default:
                // Izin notifikasi ditolak: event JS + pending impact tetap ada,
                // jadi web masih bisa memulai hitung mundur saat dibuka.
                break
            }
        }
    }

    private func deliverImpactNotification(center: UNUserNotificationCenter) {
        let content = UNMutableNotificationContent()
        content.title = "Benturan terdeteksi"
        content.body = "Ketuk untuk memulai hitung mundur SOS."
        content.sound = .default
        content.categoryIdentifier = "BANTUWARGA_IMPACT"
        content.userInfo = ["url": Self.fallDeepLink]
        if #available(iOS 15.0, *) {
            content.interruptionLevel = .timeSensitive
        }

        let trigger = UNTimeIntervalNotificationTrigger(timeInterval: 0.5, repeats: false)
        let identifier = "bantuwarga-impact-\(Int(Date().timeIntervalSince1970 * 1000))"
        let request = UNNotificationRequest(
            identifier: identifier,
            content: content,
            trigger: trigger
        )
        center.add(request)
    }

    // MARK: - CLLocationManagerDelegate

    public func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let location = locations.last else { return }
        notifyListeners("location", data: [
            "latitude": location.coordinate.latitude,
            "longitude": location.coordinate.longitude,
            "accuracy": location.horizontalAccuracy,
            "speed": location.speed >= 0 ? location.speed : 0,
            "timestamp": location.timestamp.timeIntervalSince1970 * 1000
        ])
    }

    public func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        CAPLog.print("[BantuWargaGuard] Pembaruan lokasi gagal: \(error.localizedDescription)")
    }
}
