/**
 * Konstanta waktu untuk alur SOS.
 *
 * Nilai di sini adalah SATU-SATUNYA sumber kebenaran. Jangan menulis angka
 * hitung mundur atau durasi tahan tombol secara literal di layar/komponen,
 * karena SOS manual maupun deteksi benturan memakai layar hitung mundur yang sama.
 */

/** Lama hitung mundur sebelum SOS benar-benar aktif (detik). */
export const SOS_COUNTDOWN_SECONDS = 5;

/** Lama menahan tombol SOS agar langsung memicu SOS (milidetik). */
export const SOS_HOLD_MS = 3000;

/** Lama menahan tombol SOS dalam satuan detik, untuk teks UI. */
export const SOS_HOLD_SECONDS = SOS_HOLD_MS / 1000;

/** Jarak geser jari maksimum sebelum gestur tahan dianggap batal (piksel). */
export const SOS_HOLD_MOVE_TOLERANCE_PX = 14;
