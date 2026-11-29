package id.bantuwarga.app.nativebridge;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Plugin "guard" BantuWarga: menjembatani izin lokasi (depan & latar belakang),
 * pengecualian optimasi baterai, dan layanan lokasi latar belakang.
 *
 * Setiap permintaan izin dipanggil SATU PER SATU dari lapisan web; plugin tidak
 * pernah menumpuk dua dialog izin dalam satu waktu.
 */
@CapacitorPlugin(
    name = "BantuWargaGuard",
    permissions = {
        @Permission(
            alias = "location",
            strings = {
                Manifest.permission.ACCESS_FINE_LOCATION,
                Manifest.permission.ACCESS_COARSE_LOCATION
            }
        ),
        @Permission(
            alias = "backgroundLocation",
            strings = { Manifest.permission.ACCESS_BACKGROUND_LOCATION }
        )
    }
)
public class BantuWargaGuardPlugin extends Plugin {

    private static final String TAG = "BantuWargaGuardPlugin";

    @Override
    public void load() {
        BantuWargaGuardService.setLocationCallback(location -> {
            JSObject data = new JSObject();
            data.put("latitude", location.getLatitude());
            data.put("longitude", location.getLongitude());
            data.put("accuracy", location.getAccuracy());
            data.put("speed", location.getSpeed());
            data.put("timestamp", location.getTime());
            notifyListeners("location", data);
        });

        BantuWargaGuardService.setImpactCallback(timestampMs -> {
            JSObject data = new JSObject();
            data.put("timestamp", timestampMs);
            notifyListeners("impact", data);
        });
    }

    // ------------------------------------------------------------ benturan

    /** Menyimpan preferensi deteksi benturan dan meneruskannya ke layanan. */
    @PluginMethod
    public void setFallDetection(PluginCall call) {
        boolean enabled = call.getBoolean("enabled", true);
        double sensitivity = call.getDouble("sensitivityG", 2.8);

        Context context = getContext();
        SharedPreferences preferences = context.getSharedPreferences(
            BantuWargaGuardService.PREFS_NAME,
            Context.MODE_PRIVATE
        );
        preferences
            .edit()
            .putBoolean(BantuWargaGuardService.KEY_FALL_ENABLED, enabled)
            .putFloat(BantuWargaGuardService.KEY_FALL_SENSITIVITY, (float) sensitivity)
            .apply();

        if (BantuWargaGuardService.isRunning()) {
            try {
                Intent intent = new Intent(context, BantuWargaGuardService.class);
                intent.setAction(BantuWargaGuardService.ACTION_UPDATE_FALL_SETTINGS);
                intent.putExtra(BantuWargaGuardService.EXTRA_FALL_ENABLED, enabled);
                intent.putExtra(
                    BantuWargaGuardService.EXTRA_FALL_SENSITIVITY,
                    (float) sensitivity
                );
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(intent);
                } else {
                    context.startService(intent);
                }
            } catch (Exception exception) {
                Log.w(TAG, "Gagal memperbarui pengaturan deteksi benturan di layanan", exception);
            }
        }

        JSObject result = new JSObject();
        result.put("enabled", enabled);
        call.resolve(result);
    }

    /** Mengambil (sekali pakai) benturan yang terdeteksi saat aplikasi tertutup. */
    @PluginMethod
    public void consumePendingImpact(PluginCall call) {
        Context context = getContext();
        SharedPreferences preferences = context.getSharedPreferences(
            BantuWargaGuardService.PREFS_NAME,
            Context.MODE_PRIVATE
        );
        long stored = preferences.getLong(BantuWargaGuardService.KEY_PENDING_IMPACT_AT, 0L);

        JSObject result = new JSObject();
        if (stored <= 0L) {
            result.put("detected", false);
            result.put("ageMs", -1);
            call.resolve(result);
            return;
        }

        preferences
            .edit()
            .remove(BantuWargaGuardService.KEY_PENDING_IMPACT_AT)
            .apply();

        result.put("detected", true);
        result.put("ageMs", Math.max(0L, System.currentTimeMillis() - stored));
        call.resolve(result);
    }

    // ---------------------------------------------------------------- izin

    @PluginMethod
    public void requestForegroundLocation(PluginCall call) {
        if (getPermissionState("location") == PermissionState.GRANTED) {
            resolveGranted(call, "location");
            return;
        }
        requestPermissionForAlias("location", call, "afterForegroundLocation");
    }

    @PermissionCallback
    private void afterForegroundLocation(PluginCall call) {
        resolveGranted(call, "location");
    }

    @PluginMethod
    public void requestBackgroundLocation(PluginCall call) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) {
            resolveGranted(call, "backgroundLocation");
            return;
        }
        if (getPermissionState("backgroundLocation") == PermissionState.GRANTED) {
            resolveGranted(call, "backgroundLocation");
            return;
        }
        requestPermissionForAlias("backgroundLocation", call, "afterBackgroundLocation");
    }

    @PermissionCallback
    private void afterBackgroundLocation(PluginCall call) {
        resolveGranted(call, "backgroundLocation");
    }

    @PluginMethod
    public void getPermissionStatus(PluginCall call) {
        JSObject result = new JSObject();
        result.put("location", getPermissionState("location") == PermissionState.GRANTED);
        result.put(
            "backgroundLocation",
            Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
                || getPermissionState("backgroundLocation") == PermissionState.GRANTED
        );
        result.put("batteryOptimized", isBatteryOptimized());
        result.put("running", BantuWargaGuardService.isRunning());
        call.resolve(result);
    }

    // ------------------------------------------------------------- baterai

    /**
     * Menampilkan dialog sistem "Izinkan BantuWarga berjalan di latar belakang?"
     * (ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).
     */
    @PluginMethod
    public void requestIgnoreBatteryOptimizations(PluginCall call) {
        Context context = getContext();
        try {
            Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
            intent.setData(Uri.parse("package:" + context.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);
            JSObject result = new JSObject();
            result.put("requested", true);
            call.resolve(result);
        } catch (Exception exception) {
            call.reject(
                "Tidak bisa membuka dialog optimasi baterai: " + exception.getMessage(),
                exception
            );
        }
    }

    /** Membuka daftar pengaturan baterai (cadangan bila dialog tidak muncul). */
    @PluginMethod
    public void openBatteryOptimizationSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception exception) {
            call.reject(
                "Tidak bisa membuka pengaturan optimasi baterai: " + exception.getMessage(),
                exception
            );
        }
    }

    /** Membuka halaman izin aplikasi (untuk lokasi "sepanjang waktu"). */
    @PluginMethod
    public void openAppSettings(PluginCall call) {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception exception) {
            call.reject(
                "Tidak bisa membuka pengaturan aplikasi: " + exception.getMessage(),
                exception
            );
        }
    }

    // ------------------------------------------------------------- layanan

    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("location") != PermissionState.GRANTED) {
            requestPermissionForAlias("location", call, "afterStartPermission");
            return;
        }
        startServiceNow(call);
    }

    @PermissionCallback
    private void afterStartPermission(PluginCall call) {
        if (getPermissionState("location") != PermissionState.GRANTED) {
            call.reject("Izin lokasi ditolak. Aktifkan izin lokasi untuk BantuWarga.");
            return;
        }
        startServiceNow(call);
    }

    private void startServiceNow(PluginCall call) {
        Context context = getContext();
        try {
            Intent intent = new Intent(context, BantuWargaGuardService.class);
            intent.setAction(BantuWargaGuardService.ACTION_START);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent);
            } else {
                context.startService(intent);
            }
        } catch (Exception exception) {
            call.reject("Gagal memulai layanan lokasi: " + exception.getMessage(), exception);
            return;
        }

        boolean backgroundGranted =
            getPermissionState("backgroundLocation") == PermissionState.GRANTED;

        JSObject result = new JSObject();
        result.put("started", true);
        result.put("backgroundPermission", backgroundGranted);
        call.resolve(result);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Context context = getContext();
        context.stopService(new Intent(context, BantuWargaGuardService.class));
        call.resolve();
    }

    @PluginMethod
    public void isRunning(PluginCall call) {
        JSObject result = new JSObject();
        result.put("running", BantuWargaGuardService.isRunning());
        call.resolve(result);
    }

    // -------------------------------------------------------------- helper

    private void resolveGranted(PluginCall call, String alias) {
        JSObject result = new JSObject();
        result.put("granted", getPermissionState(alias) == PermissionState.GRANTED);
        call.resolve(result);
    }

    private boolean isBatteryOptimized() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
            return false;
        }
        PowerManager powerManager =
            (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        if (powerManager == null) {
            return false;
        }
        return !powerManager.isIgnoringBatteryOptimizations(getContext().getPackageName());
    }
}
