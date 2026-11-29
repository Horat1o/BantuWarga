# BantuWarga

Aplikasi web keselamatan pribadi, pemantauan Circle 24/7, dan respons darurat komunitas berbasis lokasi terkini — dibangun ulang dengan React, TypeScript, Vite, Tailwind CSS, dan Leaflet.

## Fitur Utama

- **Verifikasi Akun & Foto Profil**: Pendaftaran cepat dengan unggah/kamera foto profil dan verifikasi OTP simulasi.
- **Peta Circle Realtime (OpenStreetMap / Leaflet)**: Pemantauan lokasi anggota Circle 24/7, indikator baterai (termasuk peringatan baterai kritis `<15%`), histori pergerakan (1 jam / 6 jam / 24 jam), serta manajemen multi-Circle (`Buat` dan `Gabung` kode undangan).
- **One-Tap SOS & Countdown 5 Detik**: Layar hitung mundur SOS dengan efek strobo & getar, tombol batal besar, eskalasi ke mode darurat aktif (auto-timeout 30 menit), dan integrasi pelacakan presisi.
- **Notifikasi Warga Sekitar (Radius 300 m)**: Simulasi peringatan darurat komunitas dengan pengingat berkala tiap 2 menit, catatan keselamatan medis, serta aksi `Direct Me` (Google Maps), `Ignore`, dan panggilan `110`.
- **Pusat Darurat & Direktori**: Panggilan cepat `110`, `112`, `119`, `113`, `115`, `PMI`, filter kategori layanan, dan generator template pesan darurat WhatsApp / SMS otomatis.
- **Digital Medical ID & Pengaturan Sensor**: Penyimpanan data medis (golongan darah, alergi, riwayat penyakit, obat rutin, kontak darurat) yang otomatis terbuka hanya saat status SOS aktif, serta pengaturan sensitivitas akselerometer untuk deteksi benturan/jatuh.

## Menjalankan Aplikasi

```bash
npm ci --legacy-peer-deps
npm run dev
```

Aplikasi berjalan pada port `3000` (`http://localhost:3000`).

## Build Android & iOS

- **APK Android** dibangun otomatis oleh GitHub Actions (`.github/workflows/build-apk.yml`) pada
  setiap push ke `main`, memakai keystore debug permanen `android/app/debug.keystore`.
  Sinkronisasi manual: `npm run build && npx cap sync android`.
- **iOS** memakai proyek Capacitor di `ios/`. Sinkronisasi aset: `npx cap sync ios`.
  Build, signing, dan arsip `.ipa` **wajib dijalankan di macOS dengan Xcode**
  (`npx cap open ios` → atur Team signing → Product → Archive). CI repositori ini hanya
  membangun APK Android.
