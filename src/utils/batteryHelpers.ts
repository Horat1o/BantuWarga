export const CRITICAL_BATTERY_THRESHOLD = 15;

export interface BatterySnapshot {
  supported: boolean;
  level: number | null;
  isCharging: boolean;
}

export function normalizeBatteryRatioToPercent(ratio: number): number | null {
  if (!Number.isFinite(ratio)) return null;
  const clamped = Math.min(1, Math.max(0, ratio));
  return Math.round(clamped * 100);
}

export function formatBatteryBadgeText(
  batteryLevel: number | null | undefined,
  isCharging: boolean,
): string {
  if (
    batteryLevel === null ||
    batteryLevel === undefined ||
    !Number.isFinite(batteryLevel)
  ) {
    return 'N/A';
  }
  const rounded = Math.round(Math.min(100, Math.max(0, batteryLevel)));
  return isCharging ? `${rounded}% ⚡` : `${rounded}%`;
}

export function isBatteryLevelLow(
  batteryLevel: number | null | undefined,
  isCharging: boolean,
  threshold = CRITICAL_BATTERY_THRESHOLD,
): boolean {
  if (
    isCharging ||
    batteryLevel === null ||
    batteryLevel === undefined ||
    !Number.isFinite(batteryLevel)
  ) {
    return false;
  }
  return batteryLevel < threshold;
}

export function getLowBatteryMembers<
  T extends { userId: string; batteryLevel: number | null; isCharging: boolean },
>(members: readonly T[], currentUserId: string): T[] {
  return members
    .filter((m) => isBatteryLevelLow(m.batteryLevel, m.isCharging))
    .sort((a, b) => {
      if (a.userId === currentUserId) return -1;
      if (b.userId === currentUserId) return 1;
      return (a.batteryLevel ?? 100) - (b.batteryLevel ?? 100);
    });
}
