export interface MedicalId {
  bloodType: string;
  allergies: string;
  medicalConditions: string;
  medications: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  notes: string;
}

export function canExternalResponderAccess(isSosActive: boolean): boolean {
  return isSosActive;
}

export function formatMedicalEmergencySummary(medicalId: MedicalId): string {
  const lines = [
    `Golongan Darah: ${medicalId.bloodType}`,
    `Alergi: ${medicalId.allergies.trim() === '' ? 'Tidak ada' : medicalId.allergies}`,
    `Riwayat Penyakit: ${medicalId.medicalConditions.trim() === '' ? 'Tidak ada' : medicalId.medicalConditions}`,
    `Obat Rutin: ${medicalId.medications.trim() === '' ? '-' : medicalId.medications}`,
    `Kontak Darurat: ${medicalId.emergencyContactName} (${medicalId.emergencyContactPhone})`,
  ];

  if (medicalId.notes.trim() !== '') {
    lines.push(`Catatan Medis: ${medicalId.notes}`);
  }

  return lines.join('\n').trim();
}
