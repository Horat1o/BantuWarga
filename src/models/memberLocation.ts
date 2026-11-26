export const CRITICAL_BATTERY_THRESHOLD = 15;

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
  batteryLevel: number;
  isCharging: boolean;
  isSharingEnabled: boolean;
  isEmergency: boolean;
  updatedAt: string; // ISO string
}

export function isMemberLowBattery(member: MemberLocation): boolean {
  return member.batteryLevel < CRITICAL_BATTERY_THRESHOLD && !member.isCharging;
}
