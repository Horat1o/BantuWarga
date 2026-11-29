import UIKit
import Capacitor
import FirebaseCore
import UserNotifications

@UIApplicationMain
class AppDelegate: UIResponder, UIApplicationDelegate, UNUserNotificationCenterDelegate {

    var window: UIWindow?

    func application(_ application: UIApplication, didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        // GoogleService-Info.plist ikut disalin ke bundle lewat target App.
        // Konfigurasi eksplisit memastikan Firebase (Auth/Firestore/Google
        // Sign-In) aktif sebelum WebView & plugin dimuat. Plugin
        // FirebaseAuthentication juga memiliki fallback configure() bila perlu.
        if FirebaseApp.app() == nil,
           Bundle.main.path(forResource: "GoogleService-Info", ofType: "plist") != nil {
            FirebaseApp.configure()
        }

        // Notifikasi lokal deteksi benturan memakai delegate ini agar ketukan
        // notifikasi diteruskan ke Capacitor sebagai deep link SOS.
        UNUserNotificationCenter.current().delegate = self
        return true
    }

    // MARK: - Deep link (bantuwarga://) & callback Google Sign-In

    /// Skema yang harus diteruskan ke Capacitor agar `appUrlOpen` /
    /// `getLaunchUrl` bekerja: deep link SOS dan callback OAuth Google.
    private func shouldForwardToCapacitor(_ url: URL) -> Bool {
        let scheme = url.scheme?.lowercased() ?? ""
        return scheme == "bantuwarga" || scheme.hasPrefix("com.googleusercontent.apps.")
    }

    func application(_ app: UIApplication,
                     open url: URL,
                     options: [UIApplication.OpenURLOptionsKey: Any] = [:]) -> Bool {
        if shouldForwardToCapacitor(url) {
            return ApplicationDelegateProxy.shared.application(app, open: url, options: options)
        }
        return false
    }

    // MARK: - UNUserNotificationCenterDelegate

    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                willPresent notification: UNNotification,
                                withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void) {
        if #available(iOS 14.0, *) {
            completionHandler([.banner, .list, .sound])
        } else {
            completionHandler([.alert, .sound])
        }
    }

    func userNotificationCenter(_ center: UNUserNotificationCenter,
                                didReceive response: UNNotificationResponse,
                                withCompletionHandler completionHandler: @escaping () -> Void) {
        let userInfo = response.notification.request.content.userInfo
        let rawUrl = (userInfo["url"] as? String)
            ?? "bantuwarga://open/?sos=1&source=fall"

        DispatchQueue.main.async {
            if let url = URL(string: rawUrl), url.scheme?.lowercased() == "bantuwarga" {
                _ = ApplicationDelegateProxy.shared.application(
                    UIApplication.shared,
                    open: url,
                    options: [:]
                )
            }
            completionHandler()
        }
    }

    // MARK: - Lifecycle

    func applicationWillResignActive(_ application: UIApplication) {
        // Sent when the application is about to move from active to inactive state. This can occur for certain types of temporary interruptions (such as an incoming phone call or SMS message) or when the user quits the application and it begins the transition to the background state.
        // Use this method to pause ongoing tasks, disable timers, and invalidate graphics rendering callbacks. Games should use this method to pause the game.
    }

    func applicationDidEnterBackground(_ application: UIApplication) {
        // Use this method to release shared resources, save user data, invalidate timers, and store enough application state information to restore your application to its current state in case it is terminated later.
        // If your application supports background execution, this method is called instead of applicationWillTerminate: when the user quits.
    }

    func applicationWillEnterForeground(_ application: UIApplication) {
        // Called as part of the transition from the background to the active state; here you can undo many of the changes made on entering the background.
    }

    func applicationDidBecomeActive(_ application: UIApplication) {
        // Restart any tasks that were paused (or not yet started) while the application was inactive. If the application was previously in the background, optionally refresh the user interface.
    }

    func applicationWillTerminate(_ application: UIApplication) {
        // Called when the application is about to terminate. Save data if appropriate. See also applicationDidEnterBackground:.
    }

    func application(_ application: UIApplication,
                     configurationForConnecting connectingSceneSession: UISceneSession,
                     options: UIScene.ConnectionOptions) -> UISceneConfiguration {
        let config = UISceneConfiguration(name: "Default Configuration",
                                          sessionRole: connectingSceneSession.role)
        config.delegateClass = SceneDelegate.self
        return config
    }
}
