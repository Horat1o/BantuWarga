import {
  CRITICAL_BATTERY_THRESHOLD,
  isBatteryLevelLow,
} from '../utils/batteryHelpers';

export { CRITICAL_BATTERY_THRESHOLD };

export interface MemberLocation {
  userId: string;
  name: string;
  groupId: string;
  phoneNumber: string;
  roleLabel: string;
  areaLabel: string;
  avatarPath?: string;
  avatarColorHex: string; // CSS hex like '#0F172A'
  latitude: number;
  longitude: number;
  accuracy: number;
  speedMps: number;
  batteryLevel: number | null;
  isCharging: boolean;
  isSharingEnabled: boolean;
  isEmergency: boolean;
  updatedAt: string; // ISO string
}

export function isMemberLowBattery(member: MemberLocation): boolean {
  return isBatteryLevelLow(member.batteryLevel, member.isCharging);
}
