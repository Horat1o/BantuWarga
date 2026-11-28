import {
  SOS_TRIGGER_SOURCE_LABELS,
  isIncidentActive,
  type EmergencyIncident,
} from '../models/emergencyIncident';
import {
  canExternalResponderAccess,
  formatMedicalEmergencySummary,
  type MedicalId,
} from '../models/medicalId';
import { loadSavedEmergencyTemplate } from './authService';
import { buildWhatsappSosLink } from '../utils/whatsappContacts';

function openExternalLink(url: string): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.target = '_blank';
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

export class ExternalActionService {
  static launchGoogleMapsDirectMe(latitude: number, longitude: number): string {
    const url = `https://www.google.com/maps/dir/?api=1&destination=${latitude},${longitude}`;
    openExternalLink(url);
    return url;
  }

  static callNumber(phoneNumber: string): string {
    const cleaned = phoneNumber.replace(/[^0-9+]/g, '');
    const url = `tel:${cleaned}`;
    window.location.href = url;
    return cleaned;
  }

  static buildMapsLocationLink(latitude: number, longitude: number): string {
    return `https://maps.google.com/?q=${latitude},${longitude}`;
  }

  static buildEmergencyMessageTemplate(params: {
    senderName: string;
    latitude: number;
    longitude: number;
    activeIncident: EmergencyIncident | null | undefined;
    medicalId: MedicalId;
    allowResponderAccess?: boolean;
    customNote?: string;
  }): string {
    const isSosActive = isIncidentActive(params.activeIncident);
    const allowAccess = params.allowResponderAccess ?? true;
    const canIncludeMedicalId =
      canExternalResponderAccess(isSosActive) && allowAccess;
    const mapsLink = ExternalActionService.buildMapsLocationLink(
      params.latitude,
      params.longitude,
    );
    const savedNote = loadSavedEmergencyTemplate();
    const note =
      params.customNote && params.customNote.trim() !== ''
        ? params.customNote.trim()
        : savedNote;

    const lines: string[] = [
      '[DARURAT BANTUWARGA]',
      `Nama: ${params.senderName}`,
      `Status: ${
        isSosActive && params.activeIncident
          ? `SOS AKTIF (${SOS_TRIGGER_SOURCE_LABELS[params.activeIncident.source]})`
          : 'Peringatan Circle'
      }`,
      `Pesan: ${note}`,
      `Lokasi Google Maps: ${mapsLink}`,
      `Koordinat: ${params.latitude.toFixed(5)}, ${params.longitude.toFixed(5)}`,
    ];

    if (canIncludeMedicalId) {
      lines.push('');
      lines.push('--- DIGITAL MEDICAL ID (TERBUKA SAAT SOS) ---');
      lines.push(formatMedicalEmergencySummary(params.medicalId));
    } else if (isSosActive && !allowAccess) {
      lines.push('');
      lines.push(
        'Catatan: Digital Medical ID disembunyikan oleh pengguna dari responder.',
      );
    } else {
      lines.push('');
      lines.push(
        'Catatan: Digital Medical ID terkunci karena status SOS belum aktif.',
      );
    }

    return lines.join('\n').trim();
  }

  static sendWhatsAppMessage(phoneNumber: string, message: string): string {
    const url = buildWhatsappSosLink(phoneNumber, message);
    openExternalLink(url);
    return url;
  }

  static sendSmsMessage(phoneNumber: string, message: string): string {
    const cleaned = phoneNumber.replace(/[^0-9+]/g, '');
    const url = `sms:${cleaned}?body=${encodeURIComponent(message)}`;
    window.location.href = url;
    return url;
  }
}
