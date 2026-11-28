import type { MedicalId } from './medicalId';

export interface TrustedCircleGroup {
  circleId: string;
  name: string;
  inviteCode: string;
}

export interface TrustedCircleMember {
  userId: string;
  name: string;
  relation: string;
  phoneNumber: string;
  canViewLocation24x7: boolean;
}

export const DEFAULT_CUSTOM_EMERGENCY_MESSAGE =
  'Membutuhkan bantuan darurat segera di lokasi terkini saya.';

export interface SafetyPreferences {
  shareLocation24x7: boolean;
  optInCommunity300mAlert: boolean;
  shareMedicalIdWithResponders: boolean;
  fallDetectionEnabled: boolean;
  fallSensitivityG: number;
  enforceDailySosQuota: boolean;
  dailySosQuotaLimit: number;
  sosTriggeredToday: number;
  customEmergencyMessage: string;
}

export const DEFAULT_SAFETY_PREFERENCES: SafetyPreferences = {
  shareLocation24x7: true,
  optInCommunity300mAlert: true,
  shareMedicalIdWithResponders: true,
  fallDetectionEnabled: true,
  fallSensitivityG: 2.8,
  enforceDailySosQuota: false,
  dailySosQuotaLimit: 3,
  sosTriggeredToday: 0,
  customEmergencyMessage: DEFAULT_CUSTOM_EMERGENCY_MESSAGE,
};

export function canTriggerSosToday(preferences: SafetyPreferences): boolean {
  if (!preferences.enforceDailySosQuota) return true;
  return preferences.sosTriggeredToday < preferences.dailySosQuotaLimit;
}

export interface UserProfile {
  userId: string;
  fullName: string;
  phoneNumber: string;
  email: string;
  avatarPath?: string;
  isPhoneVerified: boolean;
  isEmailVerified: boolean;
  activeCircleId: string;
  activeCircleName: string;
  circles: TrustedCircleGroup[];
  medicalId: MedicalId;
  trustedCircle: TrustedCircleMember[];
  preferences: SafetyPreferences;
}
