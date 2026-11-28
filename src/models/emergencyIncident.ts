export enum SosTriggerSource {
  inAppButton = 'inAppButton',
  lockscreenAction = 'lockscreenAction',
  homescreenWidget = 'homescreenWidget',
  fallDetector = 'fallDetector',
}

export const SOS_TRIGGER_SOURCE_LABELS: Record<SosTriggerSource, string> = {
  [SosTriggerSource.inAppButton]: 'Tombol SOS Aplikasi',
  [SosTriggerSource.lockscreenAction]: 'Aksi Layar Kunci',
  [SosTriggerSource.homescreenWidget]: 'Widget Homescreen',
  [SosTriggerSource.fallDetector]: 'Deteksi Benturan / Jatuh',
};

export enum CommunityAlertResponse {
  pending = 'pending',
  directedViaMaps = 'directedViaMaps',
}

export const INCIDENT_AUTO_TIMEOUT_MS = 30 * 60 * 1000;
export const COMMUNITY_ALERT_RADIUS_METERS = 300;
export const COMMUNITY_ALERT_REPEAT_INTERVAL_MS = 2 * 60 * 1000;
export const COMMUNITY_SAFETY_CAUTION_NOTE =
  'Peringatan Keselamatan: Kondisi korban belum diketahui. Jangan memindahkan tubuh korban secara sembarangan jika diduga mengalami patah tulang atau cedera serius.';

export interface EmergencyIncident {
  incidentId: string;
  victimUserId: string;
  victimName: string;
  circleId: string;
  latitude: number;
  longitude: number;
  source: SosTriggerSource;
  startedAt: string; // ISO string
  expiresAt: string; // ISO string
  isResolved: boolean;
  resolvedAt?: string;
}

export function isIncidentActive(incident: EmergencyIncident | null | undefined): boolean {
  if (!incident || incident.isResolved) return false;
  return Date.now() < Date.parse(incident.expiresAt);
}

export function getIncidentRemainingMs(incident: EmergencyIncident | null | undefined): number {
  if (!isIncidentActive(incident) || !incident) return 0;
  const diff = Date.parse(incident.expiresAt) - Date.now();
  return diff > 0 ? diff : 0;
}

export interface CommunityAlert {
  alertId: string;
  incidentId: string;
  victimName: string;
  areaHint: string;
  latitude: number;
  longitude: number;
  distanceMeters: number;
  triggeredAt: string; // ISO string
  lastNotifiedAt: string; // ISO string
  pingCount: number;
  response: CommunityAlertResponse;
}

export function shouldRepeatCommunityAlert(alert: CommunityAlert): boolean {
  return alert.response === CommunityAlertResponse.pending;
}

export interface ActiveSosMedicalCard {
  fullName: string;
  bloodType: string;
  allergies: string;
  medicalConditions: string;
  medications: string;
  emergencyContactName: string;
  emergencyContactPhone: string;
  notes: string;
}

export interface ActiveSosBeacon {
  sosId: string;
  victimUserId: string;
  status: 'active' | 'resolved';
  latitude: number;
  longitude: number;
  source: SosTriggerSource;
  startedAtMs: number;
  expiresAtMs: number;
  medicalCard: ActiveSosMedicalCard | null;
}

