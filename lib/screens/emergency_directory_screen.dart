import 'package:flutter/material.dart';
import '../models/bandung_emergency_contact.dart';
import '../models/emergency_incident.dart';
import '../models/user_profile.dart';
import '../services/external_action_service.dart';
import '../services/group_realtime_service.dart';

class EmergencyDirectoryScreen extends StatefulWidget {
  final UserProfile userProfile;
  final CircleRealtimeRepository circleService;
  final double currentLatitude;
  final double currentLongitude;
  final VoidCallback onTriggerOneTapSos;

  const EmergencyDirectoryScreen({
    super.key,
    required this.userProfile,
    required this.circleService,
    required this.currentLatitude,
    required this.currentLongitude,
    required this.onTriggerOneTapSos,
  });

  @override
  State<EmergencyDirectoryScreen> createState() =>
      _EmergencyDirectoryScreenState();
}

class _EmergencyDirectoryScreenState extends State<EmergencyDirectoryScreen> {
  EmergencyCategory? _selectedCategory;

  @override
  Widget build(BuildContext context) {
    final contacts = BandungEmergencyDirectory.contacts.where((c) {
      if (_selectedCategory == null) return true;
      return c.category == _selectedCategory;
    }).toList();

    return StreamBuilder<EmergencyIncident?>(
      stream: widget.circleService.watchActiveIncident(),
      initialData: widget.circleService.currentIncident,
      builder: (context, snapshot) {
        final activeIncident = snapshot.data;
        final template = ExternalActionService.buildEmergencyMessageTemplate(
          senderName: widget.userProfile.fullName,
          latitude: widget.currentLatitude,
          longitude: widget.currentLongitude,
          activeIncident: activeIncident,
          medicalId: widget.userProfile.medicalId,
          allowResponderAccess:
              widget.userProfile.preferences.shareMedicalIdWithResponders,
        );

        final emergencyPhone =
            widget.userProfile.medicalId.emergencyContactPhone;

        return Container(
          color: const Color(0xFFF8FAFC),
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
            children: [
              Container(
                padding: const EdgeInsets.all(20),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: const Color(0xFFFECACA)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Text(
                      'Pusat Darurat SOS',
                      style: TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                        color: Color(0xFF0F172A),
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Posisi Anda: ${widget.currentLatitude.toStringAsFixed(5)}, ${widget.currentLongitude.toStringAsFixed(5)}',
                      style: const TextStyle(
                        fontSize: 12,
                        color: Color(0xFF475569),
                      ),
                    ),
                    const SizedBox(height: 14),
                    SizedBox(
                      height: 60,
                      child: FilledButton.icon(
                        onPressed: widget.onTriggerOneTapSos,
                        style: FilledButton.styleFrom(
                          backgroundColor: const Color(0xFFDC2626),
                          foregroundColor: Colors.white,
                          shape: RoundedRectangleBorder(
                            borderRadius: BorderRadius.circular(14),
                          ),
                        ),
                        icon: const Icon(Icons.sos, size: 26),
                        label: Text(
                          activeIncident?.isActive == true
                              ? 'BUKA PANEL SOS AKTIF'
                              : 'ONE-TAP SOS (COUNTDOWN 10 DETIK)',
                          style: const TextStyle(
                            fontSize: 15,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: const Color(0xFF0F172A),
                  borderRadius: BorderRadius.circular(14),
                ),
                child: Row(
                  children: [
                    const Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Panggilan Polisi Darurat 110',
                            style: TextStyle(
                              color: Colors.white,
                              fontSize: 16,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          SizedBox(height: 4),
                          Text(
                            'Tersambung ke layanan darurat 24 jam terdekat.',
                            style: TextStyle(color: Colors.white70, fontSize: 12),
                          ),
                        ],
                      ),
                    ),
                    FilledButton.icon(
                      onPressed: () => ExternalActionService.callNumber('110'),
                      style: FilledButton.styleFrom(
                        backgroundColor: const Color(0xFFDC2626),
                        foregroundColor: Colors.white,
                      ),
                      icon: const Icon(Icons.call),
                      label: const Text('110'),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),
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
                      'Template Pesan Siap Kirim (WhatsApp / SMS)',
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Container(
                      width: double.infinity,
                      padding: const EdgeInsets.all(12),
                      decoration: BoxDecoration(
                        color: const Color(0xFFF8FAFC),
                        borderRadius: BorderRadius.circular(8),
                        border: Border.all(color: const Color(0xFFE2E8F0)),
                      ),
                      child: Text(
                        template,
                        style: const TextStyle(
                          fontSize: 12,
                          height: 1.45,
                          fontFamily: 'monospace',
                        ),
                      ),
                    ),
                    const SizedBox(height: 12),
                    Row(
                      children: [
                        Expanded(
                          child: FilledButton.icon(
                            onPressed: () =>
                                ExternalActionService.sendWhatsAppMessage(
                              phoneNumber: emergencyPhone,
                              message: template,
                            ),
                            style: FilledButton.styleFrom(
                              backgroundColor: const Color(0xFF16A34A),
                            ),
                            icon: const Icon(Icons.chat_outlined),
                            label: const Text('WhatsApp'),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: OutlinedButton.icon(
                            onPressed: () =>
                                ExternalActionService.sendSmsMessage(
                              phoneNumber: emergencyPhone,
                              message: template,
                            ),
                            icon: const Icon(Icons.sms_outlined),
                            label: const Text('SMS'),
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(
                  children: [
                    FilterChip(
                      label: const Text('Semua'),
                      selected: _selectedCategory == null,
                      onSelected: (_) => setState(() => _selectedCategory = null),
                    ),
                    const SizedBox(width: 8),
                    ...EmergencyCategory.values.map(
                      (cat) => Padding(
                        padding: const EdgeInsets.only(right: 8),
                        child: FilterChip(
                          label: Text(cat.label),
                          selected: _selectedCategory == cat,
                          onSelected: (_) =>
                              setState(() => _selectedCategory = cat),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 12),
              ...contacts.map(
                (contact) => Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: ListTile(
                    tileColor: Colors.white,
                    shape: RoundedRectangleBorder(
                      borderRadius: BorderRadius.circular(12),
                      side: const BorderSide(color: Color(0xFFE2E8F0)),
                    ),
                    title: Text(
                      contact.name,
                      style: const TextStyle(fontWeight: FontWeight.w700),
                    ),
                    subtitle: Text(
                      '${contact.coverageArea}\n${contact.address}',
                    ),
                    isThreeLine: true,
                    trailing: FilledButton.tonalIcon(
                      onPressed: () =>
                          ExternalActionService.callNumber(contact.phoneNumber),
                      icon: const Icon(Icons.call, size: 18),
                      label: Text(contact.phoneNumber),
                    ),
                  ),
                ),
              ),
            ],
          ),
        );
      },
    );
  }
}
