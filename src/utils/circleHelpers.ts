import type { MemberLocation } from '../models/memberLocation';

export const OSM_TILE_URL =
  'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';

export function getMapTileUrl(): string {
  return OSM_TILE_URL;
}

export function getMapTileContainerClass(isDark: boolean): string {
  return isDark ? 'bw-map-dark' : '';
}

export function stripSelfSuffix(name: string): string {
  return name.replace(/\s*\(Saya\)\s*$/i, '').trim();
}

export function formatMemberDisplayName(
  member: Pick<MemberLocation, 'userId' | 'name'>,
  currentUserId: string,
): string {
  const cleanName = stripSelfSuffix(member.name);
  const baseName = cleanName === '' ? 'Anggota Circle' : cleanName;
  if (member.userId === currentUserId) {
    return `${baseName} (Saya)`;
  }
  return baseName;
}

export function generateUniqueMemberId(existingIds: Iterable<string>): string {
  const existing = new Set(existingIds);
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const uuid =
      typeof globalThis.crypto !== 'undefined' &&
      typeof globalThis.crypto.randomUUID === 'function'
        ? globalThis.crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const candidate = `member-${uuid}`;
    if (!existing.has(candidate)) {
      return candidate;
    }
  }
  return `member-${Date.now()}-${Math.floor(Math.random() * 1_000_000)}`;
}

export function computeGForce(x: number, y: number, z: number): number {
  const totalAcceleration = Math.sqrt(x * x + y * y + z * z);
  return totalAcceleration / 9.80665;
}

export function shouldTriggerFallImpact(params: {
  gForce: number;
  sensitivityG: number;
  lastTriggerAtMs: number | null;
  nowMs: number;
  cooldownMs?: number;
}): boolean {
  const cooldownMs = params.cooldownMs ?? 15000;
  if (params.gForce < params.sensitivityG) return false;
  if (
    params.lastTriggerAtMs !== null &&
    params.nowMs - params.lastTriggerAtMs < cooldownMs
  ) {
    return false;
  }
  return true;
}
