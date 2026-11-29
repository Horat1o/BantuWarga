package id.bantuwarga.app.nativebridge;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.media.AudioAttributes;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.IBinder;
import android.os.SystemClock;
import android.util.Log;

import androidx.annotation.Nullable;
import androidx.core.app.NotificationCompat;
import androidx.core.app.ServiceCompat;

import id.bantuwarga.app.MainActivity;
import id.bantuwarga.app.R;

/**
 * Foreground Service "guard" BantuWarga.
 *
 * Tugasnya:
 * 1. menjaga pembaruan lokasi tetap berjalan saat layar mati / aplikasi di
 *    latar belakang, dan
 * 2. mendeteksi benturan keras lewat akselerometer tanpa bergantung pada
 *    WebView, sehingga peringatan tetap muncul meski aplikasi ditutup.
 */
public class BantuWargaGuardService extends Service implements LocationListener, SensorEventListener {

    public static final String ACTION_START = "id.bantuwarga.app.action.START_BACKGROUND_LOCATION";
    public static final String ACTION_UPDATE_FALL_SETTINGS = "id.bantuwarga.app.action.UPDATE_FALL_SETTINGS";
    public static final String EXTRA_FALL_ENABLED = "fallEnabled";
    public static final String EXTRA_FALL_SENSITIVITY = "fallSensitivityG";
    public static final String CHANNEL_ID = "bantuwarga-location";
    public static final String IMPACT_CHANNEL_ID = "bantuwarga-impact";

    public static final String PREFS_NAME = "bantuwarga_guard";
    public static final String KEY_FALL_ENABLED = "fall_enabled";
    public static final String KEY_FALL_SENSITIVITY = "fall_sensitivity_g";
    public static final String KEY_PENDING_IMPACT_AT = "pending_impact_at";

    private static final String TAG = "BantuWargaGuard";
    private static final int NOTIFICATION_ID = 7421;
    private static final int IMPACT_NOTIFICATION_ID = 7422;
    private static final long MIN_TIME_MS = 5000L;
    private static final float MIN_DISTANCE_M = 5f;
    private static final long IMPACT_COOLDOWN_MS = 4000L;

    /** Callback lokasi ke plugin Capacitor; dipasang saat plugin dimuat. */
    public interface LocationCallback {
        void onLocation(Location location);
    }

    /** Callback benturan ke plugin Capacitor. */
    public interface ImpactCallback {
        void onImpact(long timestampMs);
    }

    private static LocationCallback locationCallback;
    private static ImpactCallback impactCallback;
    private static boolean running = false;

    private LocationManager locationManager;
    private SensorManager sensorManager;
    private Sensor accelerometer;
    private boolean sensorListening = false;

    private boolean fallEnabled = true;
    private float sensitivityG = 2.8f;
    private long lastImpactAtMs = 0L;

    public static void setLocationCallback(@Nullable LocationCallback callback) {
        locationCallback = callback;
    }

    public static void setImpactCallback(@Nullable ImpactCallback callback) {
        impactCallback = callback;
    }

    public static boolean isRunning() {
        return running;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        locationManager = (LocationManager) getSystemService(LOCATION_SERVICE);
        sensorManager = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
        if (sensorManager != null) {
            accelerometer = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
        }
        createNotificationChannels();
        loadFallPreferences();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        startForegroundWithNotification();

        if (intent != null && ACTION_UPDATE_FALL_SETTINGS.equals(intent.getAction())) {
            fallEnabled = intent.getBooleanExtra(EXTRA_FALL_ENABLED, fallEnabled);
            sensitivityG = sanitizeSensitivity(
                intent.getFloatExtra(EXTRA_FALL_SENSITIVITY, sensitivityG)
            );
            loadFallPreferences();
        } else {
            startLocationUpdates();
        }

        startFallMonitoringIfEnabled();

        if (!running) {
            Log.w(TAG, "Tidak ada penyedia lokasi aktif; notifikasi tetap berjalan untuk deteksi benturan.");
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
        stopFallMonitoring();
        super.onDestroy();
    }

    // -------------------------------------------------------------- lokasi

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
        // Penyedia dimatikan pengguna: biarkan layanan berjalan.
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

    // ------------------------------------------------------------- benturan

    private void loadFallPreferences() {
        SharedPreferences preferences =
            getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        fallEnabled = preferences.getBoolean(KEY_FALL_ENABLED, true);
        sensitivityG = sanitizeSensitivity(
            preferences.getFloat(KEY_FALL_SENSITIVITY, sensitivityG)
        );
    }

    private float sanitizeSensitivity(float value) {
        return Math.min(4.5f, Math.max(1.8f, value));
    }

    private void startFallMonitoringIfEnabled() {
        if (!fallEnabled || sensorManager == null || accelerometer == null) {
            stopFallMonitoring();
            return;
        }
        if (sensorListening) {
            return;
        }
        // SENSOR_DELAY_NORMAL cukup untuk mendeteksi benturan dan hemat baterai.
        sensorListening = sensorManager.registerListener(
            this,
            accelerometer,
            SensorManager.SENSOR_DELAY_NORMAL
        );
        Log.i(TAG, "Pemantauan benturan aktif=" + sensorListening);
    }

    private void stopFallMonitoring() {
        if (sensorManager != null && sensorListening) {
            sensorManager.unregisterListener(this);
        }
        sensorListening = false;
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (!fallEnabled || event.sensor == null || event.sensor.getType() != Sensor.TYPE_ACCELEROMETER) {
            return;
        }
        float x = event.values[0];
        float y = event.values[1];
        float z = event.values[2];
        double gForce = Math.sqrt(x * x + y * y + z * z) / SensorManager.GRAVITY_EARTH;

        long now = System.currentTimeMillis();
        if (gForce >= sensitivityG && now - lastImpactAtMs >= IMPACT_COOLDOWN_MS) {
            lastImpactAtMs = now;
            handleImpact(now, gForce);
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
        // Tidak ada aksi khusus.
    }

    private void handleImpact(long atMs, double gForce) {
        Log.i(TAG, "Benturan terdeteksi g=" + gForce);
        getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putLong(KEY_PENDING_IMPACT_AT, atMs)
            .apply();

        postImpactNotification();

        ImpactCallback callback = impactCallback;
        if (callback != null) {
            callback.onImpact(atMs);
        }
    }

    private void postImpactNotification() {
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse("bantuwarga://open/?sos=1&source=fall"));
        intent.setPackage(getPackageName());
        intent.setFlags(
            Intent.FLAG_ACTIVITY_NEW_TASK
                | Intent.FLAG_ACTIVITY_CLEAR_TOP
                | Intent.FLAG_ACTIVITY_SINGLE_TOP
        );

        int pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            pendingFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pendingIntent = PendingIntent.getActivity(
            this,
            IMPACT_NOTIFICATION_ID,
            intent,
            pendingFlags
        );

        Notification notification = new NotificationCompat.Builder(this, IMPACT_CHANNEL_ID)
            .setContentTitle("Benturan terdeteksi")
            .setContentText("Ketuk untuk memulai hitung mundur SOS.")
            .setSmallIcon(R.mipmap.ic_launcher)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setAutoCancel(true)
            .setContentIntent(pendingIntent)
            .build();

        NotificationManager manager =
            (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager != null) {
            manager.notify(IMPACT_NOTIFICATION_ID, notification);
        }
    }

    // ---------------------------------------------------------- notifikasi

    private void createNotificationChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
            return;
        }
        NotificationManager manager = getSystemService(NotificationManager.class);
        if (manager == null) {
            return;
        }

        NotificationChannel locationChannel = new NotificationChannel(
            CHANNEL_ID,
            "Berbagi Lokasi BantuWarga",
            NotificationManager.IMPORTANCE_LOW
        );
        locationChannel.setDescription("Menampilkan status saat lokasi Anda dibagikan ke Circle.");
        manager.createNotificationChannel(locationChannel);

        NotificationChannel impactChannel = new NotificationChannel(
            IMPACT_CHANNEL_ID,
            "Deteksi Benturan BantuWarga",
            NotificationManager.IMPORTANCE_HIGH
        );
        impactChannel.setDescription("Peringatan saat perangkat mendeteksi benturan keras.");
        impactChannel.enableVibration(true);
        impactChannel.enableLights(true);
        impactChannel.setLightColor(0xFFDC2626);
        try {
            Uri soundUri = Uri.parse(
                "android.resource://" + getPackageName() + "/" + R.raw.bantuwarga_alert
            );
            AudioAttributes audioAttributes = new AudioAttributes.Builder()
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                .build();
            impactChannel.setSound(soundUri, audioAttributes);
        } catch (Exception exception) {
            Log.w(TAG, "Gagal memasang suara kanal benturan", exception);
        }
        manager.createNotificationChannel(impactChannel);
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
