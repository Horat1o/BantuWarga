package id.bantuwarga.app.nativebridge;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.util.Log;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

import id.bantuwarga.app.MainActivity;
import id.bantuwarga.app.R;

/**
 * Foreground Service "guard" yang menjaga pembaruan lokasi tetap berjalan saat
 * layar mati atau aplikasi berada di latar belakang.
 *
 * Notifikasi "berbagi lokasi" selalu terlihat selama layanan ini hidup, sesuai
 * kebijakan Android untuk layanan lokasi latar belakang.
 */
public class BantuWargaGuardService extends Service implements LocationListener {

    public static final String ACTION_START = "id.bantuwarga.app.action.START_BACKGROUND_LOCATION";
    public static final String CHANNEL_ID = "bantuwarga-location";

    private static final String TAG = "BantuWargaGuard";
    private static final int NOTIFICATION_ID = 7421;
    private static final long MIN_TIME_MS = 5000L;
    private static final float MIN_DISTANCE_M = 5f;

    /** Callback ke plugin Capacitor; dipasang saat plugin dimuat. */
    public interface LocationCallback {
        void onLocation(Location location);
    }

    private static LocationCallback locationCallback;
    private static boolean running = false;

    private LocationManager locationManager;

    public static void setLocationCallback(@Nullable LocationCallback callback) {
        locationCallback = callback;
    }

    public static boolean isRunning() {
        return running;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        locationManager = (LocationManager) getSystemService(LOCATION_SERVICE);
        createNotificationChannel();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        startForegroundWithNotification();
        if (!startLocationUpdates()) {
            Log.w(TAG, "Tidak ada penyedia lokasi aktif; menghentikan layanan.");
            stopSelf();
        }
        return START_STICKY;
    }

    @Nullable
    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public void onDestroy() {
        running = false;
        if (locationManager != null) {
            try {
                locationManager.removeUpdates(this);
            } catch (SecurityException exception) {
                Log.w(TAG, "Gagal melepas pembaruan lokasi", exception);
            }
        }
        super.onDestroy();
    }

    @Override
    public void onLocationChanged(Location location) {
        LocationCallback callback = locationCallback;
        if (callback != null) {
            callback.onLocation(location);
        }
    }

    @Override
    public void onProviderEnabled(String provider) {
        startLocationUpdates();
    }

    @Override
    public void onProviderDisabled(String provider) {
        // Penyedia dimatikan pengguna: biarkan layanan berjalan, pembaruan lain tetap aktif.
    }

    @Override
    public void onStatusChanged(String provider, int status, Bundle extras) {
        // Diperlukan untuk kompatibilitas; tidak ada aksi khusus.
    }

    private boolean startLocationUpdates() {
        if (locationManager == null) {
            return false;
        }
        boolean requested = false;
        try {
            if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                locationManager.requestLocationUpdates(
                    LocationManager.GPS_PROVIDER,
                    MIN_TIME_MS,
                    MIN_DISTANCE_M,
                    this
                );
                requested = true;
            }
            if (locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                locationManager.requestLocationUpdates(
                    LocationManager.NETWORK_PROVIDER,
                    MIN_TIME_MS,
                    MIN_DISTANCE_M,
                    this
                );
                requested = true;
            }
        } catch (SecurityException exception) {
            Log.e(TAG, "Izin lokasi tidak tersedia", exception);
            return false;
        } catch (IllegalArgumentException exception) {
            Log.e(TAG, "Penyedia lokasi tidak valid", exception);
            return false;
        }
        running = requested;
        return requested;
    }

    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) {
            return;
        }
        NotificationChannel channel = new NotificationChannel(
            CHANNEL_ID,
            "Berbagi Lokasi BantuWarga",
            NotificationManager.IMPORTANCE_LOW
        );
        channel.setDescription("Menampilkan status saat lokasi Anda dibagikan ke Circle.");
        manager.createNotificationChannel(channel);
    }

    private void startForegroundWithNotification() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);

        int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pendingIntent = PendingIntent.getActivity(
            this,
            NOTIFICATION_ID,
            openIntent,
            pendingFlags
        );

        Notification notification = new NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("BantuWarga membagikan lokasi Anda")
            .setContentText("Circle Anda dapat melihat posisi terkini selama fitur ini aktif.")
            .setSmallIcon(R.mipmap.ic_launcher)
            .setOngoing(true)
            .setContentIntent(pendingIntent)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build();

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ServiceCompat.startForeground(
                this,
                NOTIFICATION_ID,
                notification,
                ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
            );
        } else {
            startForeground(NOTIFICATION_ID, notification);
        }
    }
}
