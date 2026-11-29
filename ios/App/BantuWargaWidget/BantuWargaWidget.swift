import SwiftUI
import WidgetKit

/**
 Widget layar utama iOS: tombol cepat SOS.

 Seluruh permukaan widget membuka deep link `bantuwarga://open/?sos=1` yang
 ditangani `SceneDelegate` -> `ApplicationDelegateProxy` -> `App.addListener
 ('appUrlOpen')` di `src/App.tsx`.
 */
struct BantuWargaWidgetEntry: TimelineEntry {
    let date: Date
}

struct BantuWargaWidgetProvider: TimelineProvider {
    func placeholder(in context: Context) -> BantuWargaWidgetEntry {
        BantuWargaWidgetEntry(date: Date())
    }

    func getSnapshot(in context: Context,
                     completion: @escaping (BantuWargaWidgetEntry) -> Void) {
        completion(BantuWargaWidgetEntry(date: Date()))
    }

    func getTimeline(in context: Context,
                     completion: @escaping (Timeline<BantuWargaWidgetEntry>) -> Void) {
        completion(Timeline(entries: [BantuWargaWidgetEntry(date: Date())],
                            policy: .never))
    }
}

struct BantuWargaWidgetEntryView: View {
    var entry: BantuWargaWidgetEntry

    var body: some View {
        ZStack {
            ContainerRelativeShape()
                .fill(Color(red: 0.86, green: 0.15, blue: 0.15))
            VStack(spacing: 6) {
                Text("SOS")
                    .font(.system(size: 30, weight: .black, design: .rounded))
                    .foregroundColor(.white)
                Text("BantuWarga")
                    .font(.system(size: 11, weight: .semibold, design: .rounded))
                    .foregroundColor(.white.opacity(0.9))
            }
            .padding(8)
        }
        // Tombol cepat SOS: satu ketukan membuka aplikasi dan memulai
        // hitung mundur SOS 5 detik lewat deep link bantuwarga://.
        .widgetURL(URL(string: "bantuwarga://open/?sos=1")!)
    }
}

@main
struct BantuWargaWidget: Widget {
    let kind: String = "BantuWargaWidget"

    var body: some WidgetConfiguration {
        StaticConfiguration(kind: kind,
                            provider: BantuWargaWidgetProvider()) { entry in
            if #available(iOS 17.0, *) {
                BantuWargaWidgetEntryView(entry: entry)
                    .containerBackground(for: .widget) {
                        Color(red: 0.86, green: 0.15, blue: 0.15)
                    }
            } else {
                BantuWargaWidgetEntryView(entry: entry)
            }
        }
        .configurationDisplayName("SOS BantuWarga")
        .description("Ketuk untuk memulai hitung mundur SOS BantuWarga.")
        .supportedFamilies([.systemSmall, .systemMedium])
    }
}
