class MedicalId {
  final String bloodType;
  final String allergies;
  final String medicalConditions;
  final String medications;
  final String emergencyContactName;
  final String emergencyContactPhone;
  final String notes;

  const MedicalId({
    required this.bloodType,
    required this.allergies,
    required this.medicalConditions,
    required this.medications,
    required this.emergencyContactName,
    required this.emergencyContactPhone,
    this.notes = '',
  });

  /// Data Digital Medical ID hanya terbuka bagi penerima darurat saat SOS aktif.
  static bool canExternalResponderAccess({required bool isSosActive}) {
    return isSosActive;
  }

  Map<String, dynamic> toMap() => {
        'bloodType': bloodType,
        'allergies': allergies,
        'medicalConditions': medicalConditions,
        'medications': medications,
        'emergencyContactName': emergencyContactName,
        'emergencyContactPhone': emergencyContactPhone,
        'notes': notes,
      };

  factory MedicalId.fromMap(Map<dynamic, dynamic> map) => MedicalId(
        bloodType: (map['bloodType'] ?? 'O+') as String,
        allergies: (map['allergies'] ?? '') as String,
        medicalConditions: (map['medicalConditions'] ?? '') as String,
        medications: (map['medications'] ?? '') as String,
        emergencyContactName: (map['emergencyContactName'] ?? '') as String,
        emergencyContactPhone: (map['emergencyContactPhone'] ?? '') as String,
        notes: (map['notes'] ?? '') as String,
      );

  MedicalId copyWith({
    String? bloodType,
    String? allergies,
    String? medicalConditions,
    String? medications,
    String? emergencyContactName,
    String? emergencyContactPhone,
    String? notes,
  }) {
    return MedicalId(
      bloodType: bloodType ?? this.bloodType,
      allergies: allergies ?? this.allergies,
      medicalConditions: medicalConditions ?? this.medicalConditions,
      medications: medications ?? this.medications,
      emergencyContactName: emergencyContactName ?? this.emergencyContactName,
      emergencyContactPhone:
          emergencyContactPhone ?? this.emergencyContactPhone,
      notes: notes ?? this.notes,
    );
  }

  String toEmergencySummary() {
    final buffer = StringBuffer()
      ..writeln('Golongan Darah: $bloodType')
      ..writeln('Alergi: ${allergies.isEmpty ? "Tidak ada" : allergies}')
      ..writeln(
        'Riwayat Penyakit: ${medicalConditions.isEmpty ? "Tidak ada" : medicalConditions}',
      )
      ..writeln('Obat Rutin: ${medications.isEmpty ? "-" : medications}')
      ..writeln('Kontak Darurat: $emergencyContactName ($emergencyContactPhone)');
    if (notes.isNotEmpty) {
      buffer.writeln('Catatan Medis: $notes');
    }
    return buffer.toString().trim();
  }
}