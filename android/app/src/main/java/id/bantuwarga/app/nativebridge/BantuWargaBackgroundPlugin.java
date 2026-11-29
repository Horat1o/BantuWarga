package id.bantuwarga.app.nativebridge;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.location.Location;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Plugin jembatan untuk layanan lokasi latar belakang BantuWarga.
 *
 * Meminta izin lokasi (depan) lewat mekanisme izin Capacitor, lalu memulai
 * Foreground Service. Izin lokasi "sepanjang waktu" (background) tidak diminta
 * paksa di sini karena Android 11+ mengharuskan pengguna memilihnya sendiri di
 * layar pengaturan; statusnya dilaporkan ke web untuk ditampilkan sebagai
 * panduan.
 */
@CapacitorPlugin(
    name = "BantuWargaBackground",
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
public class BantuWargaBackgroundPlugin extends Plugin {

    @Override
    public void load() {
        BantuWargaLocationService.setLocationCallback(location -> {
            JSObject data = new JSObject();
            data.put("latitude", location.getLatitude());
            data.put("longitude", location.getLongitude());
            data.put("accuracy", location.getAccuracy());
            data.put("speed", location.getSpeed());
            data.put("timestamp", location.getTime());
            notifyListeners("location", data);
        });
    }

    @PluginMethod
    public void start(PluginCall call) {
        if (getPermissionState("location") != PermissionState.GRANTED) {
            requestPermissionForAlias("location", call, "afterLocationPermission");
            return;
        }
        startServiceNow(call);
    }

    @PermissionCallback
    private void afterLocationPermission(PluginCall call) {
        if (getPermissionState("location") != PermissionState.GRANTED) {
            call.reject("Izin lokasi ditolak. Aktifkan izin lokasi untuk BantuWarga.");
            return;
        }
        startServiceNow(call);
    }

    private void startServiceNow(PluginCall call) {
        Context context = getContext();
        try {
            Intent intent = new Intent(context, BantuWargaLocationService.class);
            intent.setAction(BantuWargaLocationService.ACTION_START);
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
        context.stopService(new Intent(context, BantuWargaLocationService.class));
        call.resolve();
    }

    @PluginMethod
    public void isRunning(PluginCall call) {
        JSObject result = new JSObject();
        result.put("running", BantuWargaLocationService.isRunning());
        call.resolve(result);
    }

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
}
