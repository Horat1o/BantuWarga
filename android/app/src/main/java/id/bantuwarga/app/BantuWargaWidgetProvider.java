package id.bantuwarga.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;

/**
 * Widget layar utama BantuWarga.
 *
 * Seluruh area widget adalah tombol: sekali diketuk, aplikasi dibuka lewat deep
 * link {@link #SOS_DEEP_LINK} sehingga layar SOS langsung dimulai. Penanganan
 * deep link ada di lapisan web (lihat src/App.tsx) agar logika hitung mundur
 * tetap satu sumber: SOS_COUNTDOWN_SECONDS.
 */
public class BantuWargaWidgetProvider extends AppWidgetProvider {

    /**
     * Harus cocok dengan pola yang dibaca src/utils/sosBeaconHelpers.ts
     * (extractAndCleanSosDeepLink): parameter `sos=1` atau hash `#sos`.
     */
    private static final String SOS_DEEP_LINK = "bantuwarga://open/?sos=1";

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            RemoteViews views = new RemoteViews(
                context.getPackageName(),
                R.layout.widget_bantuwarga
            );
            views.setOnClickPendingIntent(R.id.widget_sos_button, buildSosPendingIntent(context, appWidgetId));
            appWidgetManager.updateAppWidget(appWidgetId, views);
        }
    }

    private PendingIntent buildSosPendingIntent(Context context, int appWidgetId) {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(SOS_DEEP_LINK));
        intent.setPackage(context.getPackageName());
        intent.setFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_CLEAR_TOP
                | Intent.FLAG_ACTIVITY_SINGLE_TOP
        );

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (android.os.Build.VERSION.SDK_INT >= android.os.Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getActivity(context, appWidgetId, intent, flags);
    }
}
