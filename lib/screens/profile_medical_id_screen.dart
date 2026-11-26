import 'dart:io';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../models/emergency_incident.dart';
import '../models/medical_id.dart';
import '../models/user_profile.dart';
import '../services/auth_service.dart';
import '../services/fall_detection_service.dart';
import '../services/group_realtime_service.dart';

class ProfileMedicalIdScreen extends StatefulWidget {
  final AuthService authService;
  final CircleRealtimeRepository circleService;
  final FallDetectionService fallService;
  final VoidCallback onSimulateFallSos;

  const ProfileMedicalIdScreen({
    super.key,
    required this.authService,
    required this.circleService,
    required this.fallService,
    required this.onSimulateFallSos,
  });

  @override
  State<ProfileMedicalIdScreen> createState() =>
      _ProfileMedicalIdScreenState();
}

class _ProfileMedicalIdScreenState extends State<ProfileMedicalIdScreen> {
  final _imagePicker = ImagePicker();
  late TextEditingController _bloodController;
  late TextEditingController _allergyController;
  late TextEditingController _conditionController;
  late TextEditingController _medsController;
  late TextEditingController _emergencyContactController;
  late TextEditingController _emergencyPhoneController;

  @override
  void initState() {
    super.initState();
    final med = widget.authService.currentUser!.medicalId;
    _bloodController = TextEditingController(text: med.bloodType);
    _allergyController = TextEditingController(text: med.allergies);
    _conditionController = TextEditingController(text: med.medicalConditions);
    _medsController = TextEditingController(text: med.medications);
    _emergencyContactController =
        TextEditingController(text: med.emergencyContactName);
    _emergencyPhoneController =
        TextEditingController(text: med.emergencyContactPhone);
  }

  @override
  void dispose() {
    _bloodController.dispose();
    _allergyController.dispose();
    _conditionController.dispose();
    _medsController.dispose();
    _emergencyContactController.dispose();
    _emergencyPhoneController.dispose();
    super.dispose();
  }

  Future<void> _updateAvatar() async {
    try {
      final picked = await _imagePicker.pickImage(
        source: ImageSource.gallery,
        maxWidth: 512,
        maxHeight: 512,
      );
      if (picked != null) {
        await widget.authService.updateAvatarPath(picked.path);
        widget.circleService.anchorCircleToCurrentLocation(
          latitude: widget.circleService.anchorLatitude,
          longitude: widget.circleService.anchorLongitude,
          selfAvatarPath: picked.path,
        );
      }
    } catch (_) {
      // Abaikan jika emulator tidak memiliki galeri.
    }
  }

  Future<void> _saveMedicalId() async {
    final current = widget.authService.currentUser!.medicalId;
    await widget.authService.updateMedicalId(
      current.copyWith(
        bloodType: _bloodController.text.trim(),
        allergies: _allergyController.text.trim(),
        medicalConditions: _conditionController.text.trim(),
        medications: _medsController.text.trim(),
        emergencyContactName: _emergencyContactController.text.trim(),
        emergencyContactPhone: _emergencyPhoneController.text.trim(),
      ),
    );
    if (!mounted) return;
    ScaffoldMessenger.of(context).showSnackBar(
      const SnackBar(content: Text('Digital Medical ID berhasil diperbarui.')),
    );
  }

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<UserProfile?>(
      stream: widget.authService.watchCurrentUser(),
      initialData: widget.authService.currentUser,
      builder: (context, snapshot) {
        final user = snapshot.data;
        if (user == null) {
          return const Center(child: Text('Belum masuk.'));
        }

        return StreamBuilder<EmergencyIncident?>(
          stream: widget.circleService.watchActiveIncident(),
          initialData: widget.circleService.currentIncident,
          builder: (context, incidentSnap) {
            final isSosActive = incidentSnap.data?.isActive ?? false;
            final isExternalUnlocked = MedicalId.canExternalResponderAccess(
                  isSosActive: isSosActive,
                ) &&
                user.preferences.shareMedicalIdWithResponders;

            final activeCircle = user.circles.firstWhere(
              (c) => c.circleId == user.activeCircleId,
              orElse: () => user.circles.first,
            );

            return Container(
              color: const Color(0xFFF8FAFC),
              child: ListView(
                padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
                children: [
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: const Color(0xFFE2E8F0)),
                    ),
                    child: Row(
                      children: [
                        GestureDetector(
                          onTap: _updateAvatar,
                          child: CircleAvatar(
                            radius: 30,
                            backgroundColor: const Color(0xFF0F172A),
                            backgroundImage: user.avatarPath != null
                                ? FileImage(File(user.avatarPath!))
                                : null,
                            child: user.avatarPath == null
                                ? Text(
                                    user.fullName.substring(0, 1).toUpperCase(),
                                    style: const TextStyle(
                                      color: Colors.white,
                                      fontWeight: FontWeight.w800,
                                      fontSize: 20,
                                    ),
                                  )
                                : null,
                          ),
                        ),
                        const SizedBox(width: 14),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                user.fullName,
                                style: const TextStyle(
                                  fontSize: 17,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                '${user.phoneNumber} · ${user.email}',
                                style: const TextStyle(
                                  fontSize: 12,
                                  color: Color(0xFF475569),
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(
                                'Circle: ${activeCircle.name} · Kode ${activeCircle.inviteCode}',
                                style: const TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w600,
                                  color: Color(0xFF0F172A),
                                ),
                              ),
                            ],
                          ),
                        ),
                        IconButton(
                          tooltip: 'Ubah Foto Profil',
                          onPressed: _updateAvatar,
                          icon: const Icon(Icons.photo_camera_outlined),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: isExternalUnlocked
                          ? const Color(0xFFFEF2F2)
                          : Colors.white,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(
                        color: isExternalUnlocked
                            ? const Color(0xFFFECACA)
                            : const Color(0xFFE2E8F0),
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Row(
                          children: [
                            Icon(
                              isExternalUnlocked
                                  ? Icons.lock_open_rounded
                                  : Icons.lock_outline_rounded,
                              color: isExternalUnlocked
                                  ? const Color(0xFFDC2626)
                                  : const Color(0xFF16A34A),
                            ),
                            const SizedBox(width: 8),
                            Expanded(
                              child: Text(
                                isExternalUnlocked
                                    ? 'Digital Medical ID TERBUKA (SOS Aktif)'
                                    : 'Digital Medical ID TERKUNCI (Kondisi Normal)',
                                style: const TextStyle(
                                  fontWeight: FontWeight.w700,
                                  fontSize: 14,
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 6),
                        const Text(
                          'Data medis hanya terbuka bagi responder darurat saat SOS aktif dan izin tampil aktif.',
                          style: TextStyle(fontSize: 12, color: Color(0xFF475569)),
                        ),
                        SwitchListTile(
                          contentPadding: EdgeInsets.zero,
                          title: const Text(
                            'Tampilkan ke Responder Saat SOS Aktif',
                            style: TextStyle(fontSize: 13),
                          ),
                          value: user.preferences.shareMedicalIdWithResponders,
                          onChanged: (v) {
                            widget.authService.updatePreferences(
                              user.preferences.copyWith(
                                shareMedicalIdWithResponders: v,
                              ),
                            );
                          },
                        ),
                        const SizedBox(height: 8),
                        TextField(
                          controller: _bloodController,
                          decoration: const InputDecoration(
                            labelText: 'Golongan Darah',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: _allergyController,
                          decoration: const InputDecoration(
                            labelText: 'Alergi',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: _conditionController,
                          decoration: const InputDecoration(
                            labelText: 'Riwayat Penyakit',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: _medsController,
                          decoration: const InputDecoration(
                            labelText: 'Obat Darurat / Rutin',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: _emergencyContactController,
                          decoration: const InputDecoration(
                            labelText: 'Nama Kontak Darurat',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                        const SizedBox(height: 10),
                        TextField(
                          controller: _emergencyPhoneController,
                          decoration: const InputDecoration(
                            labelText: 'Telepon Kontak Darurat',
                            border: OutlineInputBorder(),
                            isDense: true,
                          ),
                        ),
                        const SizedBox(height: 12),
                        FilledButton(
                          onPressed: _saveMedicalId,
                          child: const Text('Simpan Digital Medical ID'),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 16),
                  Container(
                    padding: const EdgeInsets.all(16),
                    decoration: BoxDecoration(
                      color: Colors.white,
                      borderRadius: BorderRadius.circular(12),
                      border: Border.all(color: const Color(0xFFE2E8F0)),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const Text(
                          'Pengaturan Circle, Sensor & Kebijakan',
                          style: TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        SwitchListTile(
                          contentPadding: EdgeInsets.zero,
                          title: const Text('Bagikan Lokasi 24/7 ke Circle'),
                          value: user.preferences.shareLocation24x7,
                          onChanged: (v) {
                            widget.authService.updatePreferences(
                              user.preferences.copyWith(shareLocation24x7: v),
                            );
                          },
                        ),
                        SwitchListTile(
                          contentPadding: EdgeInsets.zero,
                          title: const Text(
                            'Opt-In Notifikasi Warga Sekitar (300 m)',
                          ),
                          subtitle: const Text(
                            'Diulang tiap 2 menit hingga Ignore/Direct Me/Resolve',
                          ),
                          value: user.preferences.optInCommunity300mAlert,
                          onChanged: (v) {
                            widget.authService.updatePreferences(
                              user.preferences
                                  .copyWith(optInCommunity300mAlert: v),
                            );
                          },
                        ),
                        SwitchListTile(
                          contentPadding: EdgeInsets.zero,
                          title: const Text('Deteksi Benturan / Jatuh Keras'),
                          value: user.preferences.fallDetectionEnabled,
                          onChanged: (v) {
                            final next = user.preferences
                                .copyWith(fallDetectionEnabled: v);
                            widget.authService.updatePreferences(next);
                            widget.fallService.configure(
                              enabled: next.fallDetectionEnabled,
                              sensitivityG: next.fallSensitivityG,
                            );
                          },
                        ),
                        Text(
                          'Sensitivitas Akselerometer: ${user.preferences.fallSensitivityG.toStringAsFixed(1)} G',
                          style: const TextStyle(fontSize: 13),
                        ),
                        Slider(
                          min: 1.8,
                          max: 4.5,
                          divisions: 9,
                          value: user.preferences.fallSensitivityG,
                          onChanged: (value) {
                            final next = user.preferences
                                .copyWith(fallSensitivityG: value);
                            widget.authService.updatePreferences(next);
                            widget.fallService.configure(
                              enabled: next.fallDetectionEnabled,
                              sensitivityG: value,
                            );
                          },
                        ),
                        OutlinedButton.icon(
                          onPressed: widget.onSimulateFallSos,
                          icon: const Icon(Icons.vibration),
                          label: const Text(
                            'Uji Pemicu Benturan (Emulator Test)',
                          ),
                        ),
                        const Divider(height: 24),
                        SwitchListTile(
                          contentPadding: EdgeInsets.zero,
                          title: const Text('Aktifkan Batas Kuota SOS Harian'),
                          subtitle: const Text(
                            'Kebijakan belum dikunci (default nonaktif untuk pengujian & diskusi juri).',
                          ),
                          value: user.preferences.enforceDailySosQuota,
                          onChanged: (v) {
                            widget.authService.updatePreferences(
                              user.preferences
                                  .copyWith(enforceDailySosQuota: v),
                            );
                          },
                        ),
                      ],
                    ),
                  ),
                ],
              ),
            );
          },
        );
      },
    );
  }
}
