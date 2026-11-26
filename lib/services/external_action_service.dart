import 'package:url_launcher/url_launcher.dart';
import '../models/emergency_incident.dart';
import '../models/medical_id.dart';

class ExternalActionService {
  /// Membuka navigasi turn-by-turn eksternal di Google Maps agar aplikasi tetap ringan.
  static Future<bool> launchGoogleMapsDirectMe({
    required double latitude,
    required double longitude,
  }) async {
    final uri = Uri.parse(
      'https://www.google.com/maps/dir/?api=1&destination=$latitude,$longitude',
    );
    return launchUrl(uri, mode: LaunchMode.externalApplication);
  }

  /// Melakukan panggilan telepon langsung ke nomor darurat (misal 110 / 112 / 119).
  static Future<bool> callNumber(String phoneNumber) async {
    final cleaned = phoneNumber.replaceAll(RegExp(r'[^0-9+]'), '');
    final uri = Uri(scheme: 'tel', path: cleaned);
    return launchUrl(uri);
  }

  static String buildMapsLocationLink(double latitude, double longitude) {
    return 'https://maps.google.com/?q=$latitude,$longitude';
  }

  /// Menyusun pesan darurat WhatsApp/SMS. Medical ID hanya disertakan saat SOS aktif dan diizinkan.
  static String buildEmergencyMessageTemplate({
    required String senderName,
    required double latitude,
    required double longitude,
    required EmergencyIncident? activeIncident,
    required MedicalId medicalId,
    bool allowResponderAccess = true,
    String customNote = 'Membutuhkan bantuan darurat segera di lokasi terkini saya.',
  }) {
    final isSosActive = activeIncident?.isActive ?? false;
    final canIncludeMedicalId =
        MedicalId.canExternalResponderAccess(isSosActive: isSosActive) &&
            allowResponderAccess;
    final mapsLink = buildMapsLocationLink(latitude, longitude);

    final buffer = StringBuffer()
      ..writeln('[DARURAT BANTUWARGA]')
      ..writeln('Nama: $senderName')
      ..writeln(
        'Status: ${isSosActive ? "SOS AKTIF (${activeIncident!.source.label})" : "Peringatan Circle"}',
      )
      ..writeln('Pesan: $customNote')
      ..writeln('Lokasi Google Maps: $mapsLink')
      ..writeln(
        'Koordinat: ${latitude.toStringAsFixed(5)}, ${longitude.toStringAsFixed(5)}',
      );

    if (canIncludeMedicalId) {
      buffer
        ..writeln('')
        ..writeln('--- DIGITAL MEDICAL ID (TERBUKA SAAT SOS) ---')
        ..writeln(medicalId.toEmergencySummary());
    } else if (isSosActive && !allowResponderAccess) {
      buffer
        ..writeln('')
        ..writeln(
          'Catatan: Digital Medical ID disembunyikan oleh pengguna dari responder.',
        );
    } else {
      buffer
        ..writeln('')
        ..writeln(
          'Catatan: Digital Medical ID terkunci karena status SOS belum aktif.',
        );
    }

    return buffer.toString().trim();
  }

  static Future<bool> sendWhatsAppMessage({
    required String phoneNumber,
    required String message,
  }) async {
    final digits = phoneNumber.replaceAll(RegExp(r'[^0-9]'), '');
    final normalized =
        digits.startsWith('0') ? '62${digits.substring(1)}' : digits;
    final uri = Uri.parse(
      'https://wa.me/$normalized?text=${Uri.encodeComponent(message)}',
    );
    return launchUrl(uri, mode: LaunchMode.externalApplication);
  }

  static Future<bool> sendSmsMessage({
    required String phoneNumber,
    required String message,
  }) async {
    final cleaned = phoneNumber.replaceAll(RegExp(r'[^0-9+]'), '');
    final uri = Uri(
      scheme: 'sms',
      path: cleaned,
      queryParameters: <String, String>{'body': message},
    );
    return launchUrl(uri);
  }
}
