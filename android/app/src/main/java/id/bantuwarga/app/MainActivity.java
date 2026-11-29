package id.bantuwarga.app;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

import id.bantuwarga.app.nativebridge.BantuWargaGuardPlugin;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Didaftarkan sebelum super.onCreate agar bridge sudah mengenal plugin
        // saat WebView dimuat. Tidak menyentuh jalur login Google native.
        registerPlugin(BantuWargaGuardPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
