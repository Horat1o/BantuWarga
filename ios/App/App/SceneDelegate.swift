import UIKit
import Capacitor

class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession, options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }

        // URL peluncuran (widget SOS / notifikasi benturan) dicatat lebih dulu
        // ke ApplicationDelegateProxy supaya `App.getLaunchUrl()` sudah
        // mengembalikannya saat WebView pertama kali memuat. Plugin belum
        // terdaftar pada titik ini, jadi notifikasi appUrlOpen ditangani oleh
        // SceneDelegateProxy ketika view pertama kali tampil.
        if let launchUrl = connectionOptions.urlContexts.first?.url {
            let scheme = launchUrl.scheme?.lowercased() ?? ""
            if scheme == "bantuwarga" ||
                scheme.hasPrefix("com.googleusercontent.apps.") {
                _ = ApplicationDelegateProxy.shared.application(
                    UIApplication.shared,
                    open: launchUrl,
                    options: [:]
                )
            }
        }

        window = UIWindow(windowScene: windowScene)
        window?.rootViewController = BantuWargaBridgeViewController()
        window?.makeKeyAndVisible()

        SceneDelegateProxy.shared.scene(scene, willConnectTo: session, options: connectionOptions)
    }

    func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
        for context in URLContexts {
            let scheme = context.url.scheme?.lowercased() ?? ""
            if scheme == "bantuwarga" ||
                scheme.hasPrefix("com.googleusercontent.apps.") {
                // Deep link widget/notifikasi dan callback Google Sign-In:
                // teruskan ke Capacitor agar `appUrlOpen` dan `getLaunchUrl`
                // memicu SOS / menyelesaikan alur autentikasi.
                _ = ApplicationDelegateProxy.shared.application(
                    UIApplication.shared,
                    open: context.url,
                    options: [:]
                )
            } else {
                SceneDelegateProxy.shared.scene(scene, openURLContexts: [context])
            }
        }
    }

    func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
        SceneDelegateProxy.shared.scene(scene, continue: userActivity)
    }
}
