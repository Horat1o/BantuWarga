import {
  COMMUNITY_ALERT_REPEAT_INTERVAL_MS,
  CommunityAlertResponse,
  INCIDENT_AUTO_TIMEOUT_MS,
  SosTriggerSource,
  isIncidentActive,
  shouldRepeatCommunityAlert,
  type CommunityAlert,
  type EmergencyIncident,
} from '../models/emergencyIncident';
import type { LocationHistoryPoint } from '../models/locationHistoryPoint';
import { canExternalResponderAccess, type MedicalId } from '../models/medicalId';
import type { MemberLocation } from '../models/memberLocation';

type MembersListener = (members: MemberLocation[]) => void;
type IncidentListener = (incident: EmergencyIncident | null) => void;
type CommunityAlertListener = (alert: CommunityAlert | null) => void;

class CircleRealtimeService {
  private membersListeners = new Set<MembersListener>();
  private incidentListeners = new Set<IncidentListener>();
  private communityAlertListeners = new Set<CommunityAlertListener>();

  private latestMembers = new Map<string, MemberLocation>();
  private historyByUser = new Map<string, LocationHistoryPoint[]>();

  private anchorLat = -6.2000;
  private anchorLng = 106.8166;
  private hasAnchoredToRealLocation = false;
  private activeGroupId = 'circle-utama';

  private activeIncident: EmergencyIncident | null = null;
  private activeCommunityAlert: CommunityAlert | null = null;

  private simulationIntervalId: number | null = null;
  private simulationTick = 0;
  private sosExpiryTimeoutId: number | null = null;
  private communityRepeatIntervalId: number | null = null;

  constructor() {
    this.seedMembersAround(this.anchorLat, this.anchorLng);
    this.startAmbientSimulation();
  }

  get anchorLatitude(): number {
    return this.anchorLat;
  }

  get anchorLongitude(): number {
    return this.anchorLng;
  }

  get currentMembers(): MemberLocation[] {
    return Array.from(this.latestMembers.values()).filter(
      (m) => m.groupId === this.activeGroupId || m.userId === 'user-01',
    );
  }

  get currentIncident(): EmergencyIncident | null {
    return isIncidentActive(this.activeIncident) ? this.activeIncident : null;
  }

  get currentCommunityAlert(): CommunityAlert | null {
    return this.activeCommunityAlert;
  }

  setActiveGroupId(groupId: string): void {
    if (!groupId || groupId === this.activeGroupId) return;
    this.activeGroupId = groupId;
    const selfMember = this.latestMembers.get('user-01');
    if (selfMember) {
      this.latestMembers.set('user-01', {
        ...selfMember,
        groupId,
      });
    }
    this.emitMembers();
  }

  anchorCircleToCurrentLocation(params: {
    latitude: number;
    longitude: number;
    selfName?: string;
    selfAvatarPath?: string;
  }): void {
    const movedSignificantly =
      Math.abs(this.anchorLat - params.latitude) > 0.01 ||
      Math.abs(this.anchorLng - params.longitude) > 0.01;

    this.anchorLat = params.latitude;
    this.anchorLng = params.longitude;

    if (!this.hasAnchoredToRealLocation || movedSignificantly) {
      this.hasAnchoredToRealLocation = true;
      this.seedMembersAround(params.latitude, params.longitude, {
        selfName: params.selfName,
        selfAvatarPath: params.selfAvatarPath,
      });
      this.emitMembers();
    } else if (params.selfAvatarPath !== undefined || params.selfName !== undefined) {
      const existingSelf = this.latestMembers.get('user-01');
      if (existingSelf) {
        this.latestMembers.set('user-01', {
          ...existingSelf,
          name: params.selfName ? `${params.selfName} (Saya)` : existingSelf.name,
          avatarPath: params.selfAvatarPath ?? existingSelf.avatarPath,
          latitude: params.latitude,
          longitude: params.longitude,
        });
        this.emitMembers();
      }
    }
  }

  private seedMembersAround(
    baseLat: number,
    baseLng: number,
    opts?: { selfName?: string; selfAvatarPath?: string },
  ): void {
    const now = Date.now();
    const iso = (offsetMs = 0) => new Date(now - offsetMs).toISOString();

    const seeded: MemberLocation[] = [
      {
        userId: 'user-01',
        name: `${opts?.selfName ?? 'Raka Pratama'} (Saya)`,
        groupId: this.activeGroupId,
        phoneNumber: '+6281223456789',
        roleLabel: 'Saya · Posisi Aktif',
        areaLabel: 'Lokasi Anda Saat Ini',
        avatarPath: opts?.selfAvatarPath,
        avatarColorHex: '#0F172A',
        latitude: baseLat,
        longitude: baseLng,
        accuracy: 7.5,
        speedMps: 0.6,
        batteryLevel: 76,
        isCharging: false,
        isSharingEnabled: true,
        isEmergency: false,
        updatedAt: iso(0),
      },
      {
        userId: 'user-02',
        name: 'Nadia Kusuma',
        groupId: 'circle-utama',
        phoneNumber: '+6281398765432',
        roleLabel: 'Teman Dekat',
        areaLabel: 'Sekitar 350 m di Utara Lokasi Anda',
        avatarColorHex: '#2563EB',
        latitude: baseLat + 0.0028,
        longitude: baseLng + 0.0014,
        accuracy: 9.8,
        speedMps: 1.2,
        batteryLevel: 14,
        isCharging: false,
        isSharingEnabled: true,
        isEmergency: false,
        updatedAt: iso(60 * 1000),
      },
      {
        userId: 'user-03',
        name: 'Bagas Wijaya',
        groupId: 'circle-utama',
        phoneNumber: '+6281577889900',
        roleLabel: 'Keluarga / Kakak',
        areaLabel: 'Sekitar 480 m di Timur Lokasi Anda',
        avatarColorHex: '#059669',
        latitude: baseLat - 0.0019,
        longitude: baseLng + 0.0036,
        accuracy: 8.1,
        speedMps: 3.4,
        batteryLevel: 64,
        isCharging: true,
        isSharingEnabled: true,
        isEmergency: false,
        updatedAt: iso(25 * 1000),
      },
      {
        userId: 'user-04',
        name: 'Tania Putri',
        groupId: 'circle-utama',
        phoneNumber: '+6281766554433',
        roleLabel: 'Sahabat',
        areaLabel: 'Sekitar 410 m di Barat Daya',
        avatarColorHex: '#7C3AED',
        latitude: baseLat - 0.0026,
        longitude: baseLng - 0.0022,
        accuracy: 10.5,
        speedMps: 0.4,
        batteryLevel: 49,
        isCharging: false,
        isSharingEnabled: true,
        isEmergency: false,
        updatedAt: iso(2 * 60 * 1000),
      },
      {
        userId: 'user-05',
        name: 'Ibu Sari',
        groupId: 'circle-keluarga',
        phoneNumber: '+6281122334455',
        roleLabel: 'Orang Tua',
        areaLabel: 'Sekitar 260 m di Selatan Lokasi Anda',
        avatarColorHex: '#0D9488',
        latitude: baseLat - 0.0021,
        longitude: baseLng + 0.0008,
        accuracy: 8.4,
        speedMps: 0.2,
        batteryLevel: 82,
        isCharging: true,
        isSharingEnabled: true,
        isEmergency: false,
        updatedAt: iso(45 * 1000),
      },
    ];

    this.latestMembers.clear();
    this.historyByUser.clear();
    for (const member of seeded) {
      this.latestMembers.set(member.userId, member);
      this.historyByUser.set(member.userId, this.buildInitialTrail(member, now));
    }
  }

  private buildInitialTrail(
    member: MemberLocation,
    nowMs: number,
  ): LocationHistoryPoint[] {
    const labels = [
      'Titik Awal Perjalanan',
      'Jalur Utama Sekitar',
      'Persimpangan Terdekat',
      member.areaLabel,
    ];
    return Array.from({ length: 5 }, (_, index) => {
      const offset = (4 - index) * 0.0009;
      return {
        id: `${member.userId}-hist-${index}`,
        userId: member.userId,
        latitude: member.latitude - offset,
        longitude: member.longitude - offset * 0.65,
        accuracy: 8.5 + index,
        batteryLevel: Math.min(100, member.batteryLevel + (4 - index) * 2),
        areaLabel: labels[index % labels.length],
        wasEmergency: false,
        recordedAt: new Date(nowMs - (4 - index) * 22 * 60 * 1000).toISOString(),
      };
    });
  }

  private hashString(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i += 1) {
      hash = (hash << 5) - hash + str.charCodeAt(i);
      hash |= 0;
    }
    return hash;
  }

  private startAmbientSimulation(): void {
    this.simulationIntervalId = window.setInterval(() => {
      this.simulationTick += 1;
      const nowIso = new Date().toISOString();

      for (const [key, current] of this.latestMembers.entries()) {
        if (key === 'user-01') continue;
        const seed = this.hashString(key);
        const deltaLat = Math.sin(this.simulationTick + seed) * 0.00016;
        const deltaLng = Math.cos(this.simulationTick + seed) * 0.00016;

        const nextBattery = current.isCharging
          ? Math.min(100, current.batteryLevel + 1)
          : Math.max(5, current.batteryLevel - (this.simulationTick % 4 === 0 ? 1 : 0));

        this.latestMembers.set(key, {
          ...current,
          latitude: current.latitude + deltaLat,
          longitude: current.longitude + deltaLng,
          batteryLevel: nextBattery,
          updatedAt: nowIso,
        });
      }

      this.emitMembers();
    }, 8000);
  }

  private emitMembers(): void {
    const members = this.currentMembers;
    for (const listener of this.membersListeners) {
      listener(members);
    }
  }

  private emitIncident(): void {
    const current = this.currentIncident;
    for (const listener of this.incidentListeners) {
      listener(current);
    }
  }

  private emitCommunityAlert(): void {
    for (const listener of this.communityAlertListeners) {
      listener(this.activeCommunityAlert);
    }
  }

  watchGroupLocations(
    groupId: string,
    listener: MembersListener,
  ): () => void {
    if (groupId && groupId !== this.activeGroupId) {
      this.setActiveGroupId(groupId);
    }
    this.membersListeners.add(listener);
    listener(this.currentMembers);
    return () => {
      this.membersListeners.delete(listener);
    };
  }

  watchActiveIncident(listener: IncidentListener): () => void {
    this.incidentListeners.add(listener);
    listener(this.currentIncident);
    return () => {
      this.incidentListeners.delete(listener);
    };
  }

  watchCommunityAlert(listener: CommunityAlertListener): () => void {
    this.communityAlertListeners.add(listener);
    listener(this.activeCommunityAlert);
    return () => {
      this.communityAlertListeners.delete(listener);
    };
  }

  async publishLocation(location: MemberLocation): Promise<void> {
    this.anchorLat = location.latitude;
    this.anchorLng = location.longitude;
    this.latestMembers.set(location.userId, location);

    const list = this.historyByUser.get(location.userId) ?? [];
    list.push({
      id: `${location.userId}-${Date.now()}`,
      userId: location.userId,
      latitude: location.latitude,
      longitude: location.longitude,
      accuracy: location.accuracy,
      batteryLevel: location.batteryLevel,
      areaLabel: location.areaLabel,
      wasEmergency: location.isEmergency,
      recordedAt: location.updatedAt,
    });
    if (list.length > 100) {
      list.shift();
    }
    this.historyByUser.set(location.userId, list);

    if (
      this.activeIncident &&
      this.activeIncident.victimUserId === location.userId &&
      isIncidentActive(this.activeIncident)
    ) {
      this.activeIncident = {
        ...this.activeIncident,
        latitude: location.latitude,
        longitude: location.longitude,
      };
      this.emitIncident();
    }

    this.emitMembers();
  }

  async addSimulatedMember(params: {
    groupId: string;
    name: string;
    relation: string;
    phoneNumber: string;
  }): Promise<MemberLocation> {
    const now = Date.now();
    const idx = this.latestMembers.size + 1;
    const angle = idx * 1.3;
    const targetGroup = params.groupId || this.activeGroupId;

    const newMember: MemberLocation = {
      userId: `user-0${idx}-${now}`,
      name: params.name.trim() === '' ? `Anggota Baru ${idx}` : params.name.trim(),
      groupId: targetGroup,
      phoneNumber: params.phoneNumber.trim(),
      roleLabel:
        params.relation.trim() === '' ? 'Anggota Circle' : params.relation.trim(),
      areaLabel: 'Sekitar 280 m dari Lokasi Anda',
      avatarColorHex: '#0284C7',
      latitude: this.anchorLat + Math.sin(angle) * 0.0022,
      longitude: this.anchorLng + Math.cos(angle) * 0.0022,
      accuracy: 9.0,
      speedMps: 0.5,
      batteryLevel: 88,
      isCharging: false,
      isSharingEnabled: true,
      isEmergency: false,
      updatedAt: new Date(now).toISOString(),
    };

    this.latestMembers.set(newMember.userId, newMember);
    this.historyByUser.set(newMember.userId, this.buildInitialTrail(newMember, now));
    this.emitMembers();
    return newMember;
  }

  async getLocationHistory(params: {
    userId: string;
    withinMs: number;
  }): Promise<LocationHistoryPoint[]> {
    const cutoffMs = Date.now() - params.withinMs;
    const points = this.historyByUser.get(params.userId) ?? [];
    return points
      .filter((p) => Date.parse(p.recordedAt) >= cutoffMs)
      .slice()
      .reverse();
  }

  async activateSos(params: {
    victimUserId: string;
    victimName: string;
    circleId: string;
    latitude: number;
    longitude: number;
    source: SosTriggerSource;
  }): Promise<EmergencyIncident> {
    if (this.sosExpiryTimeoutId !== null) {
      window.clearTimeout(this.sosExpiryTimeoutId);
      this.sosExpiryTimeoutId = null;
    }

    const nowMs = Date.now();
    const incident: EmergencyIncident = {
      incidentId: `sos-${nowMs}`,
      victimUserId: params.victimUserId,
      victimName: params.victimName,
      circleId: params.circleId,
      latitude: params.latitude,
      longitude: params.longitude,
      source: params.source,
      startedAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + INCIDENT_AUTO_TIMEOUT_MS).toISOString(),
      isResolved: false,
    };

    this.activeIncident = incident;
    const existingMember = this.latestMembers.get(params.victimUserId);
    if (existingMember) {
      this.latestMembers.set(params.victimUserId, {
        ...existingMember,
        latitude: params.latitude,
        longitude: params.longitude,
        isEmergency: true,
        updatedAt: new Date(nowMs).toISOString(),
      });
      this.emitMembers();
    }

    this.emitIncident();
    this.sosExpiryTimeoutId = window.setTimeout(() => {
      void this.resolveActiveSos();
    }, INCIDENT_AUTO_TIMEOUT_MS);

    return incident;
  }

  async resolveActiveSos(): Promise<void> {
    if (this.sosExpiryTimeoutId !== null) {
      window.clearTimeout(this.sosExpiryTimeoutId);
      this.sosExpiryTimeoutId = null;
    }

    if (this.activeIncident) {
      const victimId = this.activeIncident.victimUserId;
      const existing = this.latestMembers.get(victimId);
      if (existing) {
        this.latestMembers.set(victimId, {
          ...existing,
          isEmergency: false,
          updatedAt: new Date().toISOString(),
        });
        this.emitMembers();
      }
      this.activeIncident = null;
      this.emitIncident();
    }

    this.stopCommunityRepeat();
    if (this.activeCommunityAlert) {
      this.activeCommunityAlert = null;
      this.emitCommunityAlert();
    }
  }

  async triggerSimulatedNeighborAlert(params: {
    victimLat: number;
    victimLng: number;
    victimName?: string;
    areaHint?: string;
  }): Promise<void> {
    this.stopCommunityRepeat();
    const nowIso = new Date().toISOString();
    const alert: CommunityAlert = {
      alertId: `alert-${Date.now()}`,
      incidentId: `sos-neighbor-${Date.now()}`,
      victimName: params.victimName ?? 'Pengguna Sekitar',
      areaHint: params.areaHint ?? 'Radius 300 m dari posisi Anda saat ini',
      latitude: params.victimLat,
      longitude: params.victimLng,
      distanceMeters: 215,
      triggeredAt: nowIso,
      lastNotifiedAt: nowIso,
      pingCount: 1,
      response: CommunityAlertResponse.pending,
    };

    this.activeCommunityAlert = alert;
    this.emitCommunityAlert();

    this.communityRepeatIntervalId = window.setInterval(() => {
      const current = this.activeCommunityAlert;
      if (!current || !shouldRepeatCommunityAlert(current)) {
        this.stopCommunityRepeat();
        return;
      }

      const expired =
        Date.now() - Date.parse(current.triggeredAt) >= INCIDENT_AUTO_TIMEOUT_MS;
      if (expired) {
        this.activeCommunityAlert = null;
        this.emitCommunityAlert();
        this.stopCommunityRepeat();
        return;
      }

      this.activeCommunityAlert = {
        ...current,
        lastNotifiedAt: new Date().toISOString(),
        pingCount: current.pingCount + 1,
      };
      this.emitCommunityAlert();
    }, COMMUNITY_ALERT_REPEAT_INTERVAL_MS);
  }

  async respondToCommunityAlert(response: CommunityAlertResponse): Promise<void> {
    const current = this.activeCommunityAlert;
    if (!current) return;

    this.activeCommunityAlert = {
      ...current,
      response,
    };
    this.stopCommunityRepeat();

    if (response === CommunityAlertResponse.ignored) {
      this.activeCommunityAlert = null;
    }
    this.emitCommunityAlert();
  }

  private stopCommunityRepeat(): void {
    if (this.communityRepeatIntervalId !== null) {
      window.clearInterval(this.communityRepeatIntervalId);
      this.communityRepeatIntervalId = null;
    }
  }

  getAuthorizedMedicalId(params: {
    ownerMedicalId: MedicalId;
    allowResponderAccess?: boolean;
  }): MedicalId | null {
    const active = isIncidentActive(this.activeIncident);
    const allowed = params.allowResponderAccess ?? true;
    if (!canExternalResponderAccess(active) || !allowed) {
      return null;
    }
    return params.ownerMedicalId;
  }

  dispose(): void {
    if (this.simulationIntervalId !== null) {
      window.clearInterval(this.simulationIntervalId);
      this.simulationIntervalId = null;
    }
    if (this.sosExpiryTimeoutId !== null) {
      window.clearTimeout(this.sosExpiryTimeoutId);
      this.sosExpiryTimeoutId = null;
    }
    this.stopCommunityRepeat();
  }
}

export const circleService = new CircleRealtimeService();
