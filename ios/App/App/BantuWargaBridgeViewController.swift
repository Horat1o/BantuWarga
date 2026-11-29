import Capacitor
import UIKit

/**
 Subclass `CAPBridgeViewController` yang mendaftarkan plugin lokal
 `BantuWargaGuardPlugin` setelah bridge selesai dibuat.

 Capacitor 8 hanya mendaftarkan plugin yang tercantum di `packageClassList`
 pada `capacitor.config.json`. Plugin lokal milik aplikasi tidak masuk daftar
 itu (dan file tersebut ditulis ulang oleh `npx cap sync`), sehingga plugin
 didaftarkan lewat hook resmi `capacitorDidLoad()`.
 */
@objc(BantuWargaBridgeViewController)
public class BantuWargaBridgeViewController: CAPBridgeViewController {
    public override func capacitorDidLoad() {
        bridge?.registerPluginInstance(BantuWargaGuardPlugin())
    }
}
