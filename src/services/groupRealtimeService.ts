import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  CommunityAlertResponse,
  COMMUNITY_ALERT_RADIUS_METERS,
  INCIDENT_AUTO_TIMEOUT_MS,
  SosTriggerSource,
  isIncidentActive,
  type ActiveSosBeacon,
  type ActiveSosMedicalCard,
  type CommunityAlert,
  type EmergencyIncident,
} from '../models/emergencyIncident';
import type { LocationHistoryPoint } from '../models/locationHistoryPoint';
import {
  canExternalResponderAccess,
  type MedicalId,
} from '../models/medicalId';
import type { MemberLocation } from '../models/memberLocation';
import type { UserProfile } from '../models/userProfile';
import { stripSelfSuffix } from '../utils/circleHelpers';
import {
  calculateHaversineMeters,
  clampLatLng,
  clampString,
  isFirestoreOfflineError,
  sanitizeFirestoreId,
  sanitizeIncidentPayload,
  sanitizeMemberLocationPayload,
} from '../utils/firebaseHelpers';
import {
  buildActiveSosMedicalCard,
  isSosBeaconActive,
  sanitizeActiveSosPayload,
} from '../utils/sosBeaconHelpers';
import {
  OperationType,
  getFirebaseServices,
  handleFirestoreError,
} from './firebaseClient';

type MembersListener = (members: MemberLocation[]) => void;
type IncidentListener = (incident: EmergencyIncident | null) => void;
type CommunityAlertListener = (alert: CommunityAlert | null) => void;
type ActiveSosBeaconsListener = (beacons: ActiveSosBeacon[]) => void;

interface FirestoreCircleDoc {
  circleId: string;
  name: string;
  inviteCode: string;
  ownerId: string;
  memberIds: string[];
}

interface FirestoreMemberDoc {
  userId: string;
  circleId: string;
  displayName: string;
  roleLabel: string;
  areaLabel: string;
  avatarPath?: string | null;
  avatarColorHex: string;
  latitude: number;
  longitude: number;
  accuracy: number;
  speedMps: number;
  batteryLevel?: number | null;
  isCharging: boolean;
  isSharingEnabled: boolean;
  isEmergency: boolean;
  updatedAt?: Timestamp | { toDate?: () => Date } | null;
}

interface FirestoreIncidentDoc {
  incidentId: string;
  circleId: string;
  victimUserId: string;
  victimName: string;
  latitude: number;
  longitude: number;
  source: SosTriggerSource;
  status: 'active' | 'resolved';
  startedAtMs: number;
  expiresAtMs: number;
}

interface FirestoreCommunityAlertDoc {
  alertId: string;
  incidentId: string;
  victimUserId: string;
  victimFirstName: string;
  areaHint: string;
  latitude: number;
  longitude: number;
  status: 'active' | 'resolved';
  triggeredAtMs: number;
  expiresAtMs: number;
}

interface FirestoreHistoryDoc {
  id: string;
  userId: string;
  latitude: number;
  longitude: number;
  accuracy: number;
  batteryLevel?: number | null;
  areaLabel: string;
  wasEmergency: boolean;
  recordedAtMs: number;
}

interface FirestoreActiveSosDoc {
  sosId: string;
  victimUserId: string;
  status: 'active' | 'resolved';
  latitude: number;
  longitude: number;
  source: SosTriggerSource;
  startedAtMs: number;
  expiresAtMs: number;
  medicalCard?: ActiveSosMedicalCard | null;
}

function timestampToIso(ts: unknown): string {
  if (
    ts &&
    typeof ts === 'object' &&
    'toDate' in ts &&
    typeof (ts as { toDate: () => Date }).toDate === 'function'
  ) {
    return (ts as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

class CircleRealtimeService {
  private membersListeners = new Set<MembersListener>();
  private incidentListeners = new Set<IncidentListener>();
  private communityAlertListeners = new Set<CommunityAlertListener>();
  private activeSosBeaconsListeners = new Set<ActiveSosBeaconsListener>();

  // State nyata (Firestore & lokasi perangkat pengguna)
  private realMembers = new Map<string, MemberLocation>();
  private realHistoryByUser = new Map<string, LocationHistoryPoint[]>();
  private realActiveSosBeacons = new Map<string, ActiveSosBeacon>();
  private currentCircleMemberIds: string[] = [];

  private selfUserId = '';
  private selfPhoneNumber = '';
  private selfOptInCommunity300m = true;
  private selfBatteryLevel: number | null = null;
  private selfIsCharging = false;
  private anchorLat = -6.2;
  private anchorLng = 106.8166;
  private activeGroupId = '';

  private activeIncident: EmergencyIncident | null = null;
  private activeCommunityAlert: CommunityAlert | null = null;
  private activeOwnCommunityAlertId: string | null = null;

  private sosExpiryTimeoutId: number | null = null;

  // Firestore real-time subscriptions
  private circleDocUnsub: Unsubscribe | null = null;
  private memberDocUnsubs = new Map<string, Unsubscribe>();
  private incidentsUnsub: Unsubscribe | null = null;
  private communityAlertsUnsub: Unsubscribe | null = null;
  private activeSosBeaconsUnsub: Unsubscribe | null = null;
  private subscribedSelfId: string | null = null;

  // Throttle tulis koordinat & breadcrumb ke Firestore
  private lastCloudLocationWriteMs = 0;
  private lastCloudLocationLat = 0;
  private lastCloudLocationLng = 0;
  private lastCloudBattery: number | null = null;
  private lastCloudCharging = false;
  private lastCloudEmergency = false;
  private lastCloudSharing = true;
  private lastHistoryWriteMs = 0;

  get anchorLatitude(): number {
    return this.anchorLat;
  }

  get anchorLongitude(): number {
    return this.anchorLng;
  }

  get currentMembers(): MemberLocation[] {
    if (!this.activeGroupId) {
      const selfMember = this.realMembers.get(this.selfUserId);
      return selfMember ? [selfMember] : [];
    }
    return Array.from(this.realMembers.values()).filter(
      (m) => m.groupId === this.activeGroupId || m.userId === this.selfUserId,
    );
  }

  get currentIncident(): EmergencyIncident | null {
    return isIncidentActive(this.activeIncident) ? this.activeIncident : null;
  }

  get currentCommunityAlert(): CommunityAlert | null {
    return this.activeCommunityAlert;
  }

  get currentActiveSosBeacons(): ActiveSosBeacon[] {
    const nowMs = Date.now();
    const list: ActiveSosBeacon[] = [];
    for (const beacon of this.realActiveSosBeacons.values()) {
      if (isSosBeaconActive(beacon, nowMs)) {
        list.push(beacon);
      }
    }
    return list;
  }

  private hasActiveFirebaseUser(): boolean {
    const { auth, db, isConfigured } = getFirebaseServices();
    return Boolean(isConfigured && auth?.currentUser && db);
  }

  syncCurrentUser(user: UserProfile): void {
    const previousSelf = this.selfUserId
      ? this.realMembers.get(this.selfUserId)
      : undefined;

    if (this.selfUserId && this.selfUserId !== user.userId) {
      if (previousSelf) {
        this.realMembers.delete(this.selfUserId);
      }
      this.realHistoryByUser.clear();
      this.realMembers.clear();
    }

    this.selfUserId = user.userId;
    this.selfPhoneNumber = user.phoneNumber;
    this.selfOptInCommunity300m = user.preferences.optInCommunity300mAlert;

    const groupChanged = this.activeGroupId !== user.activeCircleId;
    this.activeGroupId = user.activeCircleId;

    const baseSelf: MemberLocation = previousSelf ?? {
      userId: user.userId,
      name: stripSelfSuffix(user.fullName) || 'Pengguna BantuWarga',
      groupId: user.activeCircleId,
      phoneNumber: user.phoneNumber,
      roleLabel: 'Saya · Posisi Aktif',
      areaLabel: 'Menunggu sinyal GPS...',
      avatarPath: user.avatarPath,
      avatarColorHex: '#0F172A',
      latitude: this.anchorLat,
      longitude: this.anchorLng,
      accuracy: 0,
      speedMps: 0,
      batteryLevel: this.selfBatteryLevel,
      isCharging: this.selfIsCharging,
      isSharingEnabled: user.preferences.shareLocation24x7,
      isEmergency: isIncidentActive(this.activeIncident),
      updatedAt: new Date().toISOString(),
    };

    this.realMembers.set(user.userId, {
      ...baseSelf,
      userId: user.userId,
      name: stripSelfSuffix(user.fullName) || baseSelf.name,
      groupId: user.activeCircleId,
      phoneNumber: user.phoneNumber,
      avatarPath: user.avatarPath,
      batteryLevel: this.selfBatteryLevel ?? baseSelf.batteryLevel,
      isCharging: this.selfIsCharging,
      isSharingEnabled: user.preferences.shareLocation24x7,
    });

    if (groupChanged || this.subscribedSelfId !== user.userId) {
      this.setupFirestoreListeners();
    } else if (!user.preferences.optInCommunity300mAlert && this.communityAlertsUnsub) {
      this.communityAlertsUnsub();
      this.communityAlertsUnsub = null;
      this.activeCommunityAlert = null;
      this.emitCommunityAlert();
    } else if (user.preferences.optInCommunity300mAlert && !this.communityAlertsUnsub) {
      this.attachCommunityAlertListener();
    }

    this.emitMembers();
  }

  prepareLeaveCircle(circleId: string): void {
    if (!circleId || this.activeGroupId !== circleId) return;
    if (this.circleDocUnsub) {
      this.circleDocUnsub();
      this.circleDocUnsub = null;
    }
    for (const unsub of this.memberDocUnsubs.values()) {
      unsub();
    }
    this.memberDocUnsubs.clear();
    if (this.incidentsUnsub) {
      this.incidentsUnsub();
      this.incidentsUnsub = null;
    }
    this.currentCircleMemberIds = [];
    this.activeGroupId = '';
  }

  leaveCircleCleanup(leftCircleId: string, nextCircleId: string): void {
    this.currentCircleMemberIds = [];
    for (const [uid, member] of Array.from(this.realMembers.entries())) {
      if (uid !== this.selfUserId && member.groupId === leftCircleId) {
        this.realMembers.delete(uid);
      }
    }

    const selfMember = this.realMembers.get(this.selfUserId);
    if (selfMember) {
      this.realMembers.set(this.selfUserId, {
        ...selfMember,
        groupId: nextCircleId,
      });
    }

    this.activeGroupId = nextCircleId;
    if (this.activeIncident && this.activeIncident.circleId === leftCircleId) {
      this.activeIncident = null;
      this.emitIncident();
    }

    this.setupFirestoreListeners();
    this.emitMembers();
  }

  private teardownFirestoreListeners(): void {
    if (this.circleDocUnsub) {
      this.circleDocUnsub();
      this.circleDocUnsub = null;
    }
    for (const unsub of this.memberDocUnsubs.values()) {
      unsub();
    }
    this.memberDocUnsubs.clear();
    if (this.incidentsUnsub) {
      this.incidentsUnsub();
      this.incidentsUnsub = null;
    }
    if (this.communityAlertsUnsub) {
      this.communityAlertsUnsub();
      this.communityAlertsUnsub = null;
    }
    if (this.activeSosBeaconsUnsub) {
      this.activeSosBeaconsUnsub();
      this.activeSosBeaconsUnsub = null;
    }
    this.subscribedSelfId = null;
  }

  private setupFirestoreListeners(): void {
    this.teardownFirestoreListeners();

    if (!this.hasActiveFirebaseUser() || !this.selfUserId) {
      return;
    }

    const { db } = getFirebaseServices();
    if (!db) return;

    const circleId = this.activeGroupId;
    const selfId = this.selfUserId;
    this.subscribedSelfId = selfId;

    // Bersihkan anggota non-self dari circle sebelumnya sebelum snapshot baru masuk
    for (const key of Array.from(this.realMembers.keys())) {
      if (key !== selfId) {
        this.realMembers.delete(key);
      }
    }

    if (circleId) {
      // 1. Dengarkan dokumen Circle untuk daftar memberIds (max 25)
      const circlePath = `circles/${circleId}`;
      this.circleDocUnsub = onSnapshot(
        doc(db, 'circles', circleId),
        (snap) => {
          if (this.activeGroupId !== circleId) return;
          if (!snap.exists()) {
            this.currentCircleMemberIds = [];
            this.syncMemberDocListeners(circleId, []);
            return;
          }
          const data = snap.data() as FirestoreCircleDoc;
          const nextMemberIds = Array.isArray(data.memberIds)
            ? data.memberIds.slice(0, 25)
            : [selfId];
          this.currentCircleMemberIds = nextMemberIds;
          this.syncMemberDocListeners(circleId, nextMemberIds);
        },
        (error) => {
          if (this.activeGroupId !== circleId || isFirestoreOfflineError(error)) return;
          handleFirestoreError(error, OperationType.GET, circlePath);
        },
      );

      // 2. Dengarkan insiden SOS aktif dalam Circle (filter tunggal circleMemberIds)
      const incidentsPath = `circles/${circleId}/incidents`;
      this.incidentsUnsub = onSnapshot(
        query(
          collection(db, 'circles', circleId, 'incidents'),
          where('circleMemberIds', 'array-contains', selfId),
        ),
        (snap) => {
          if (this.activeGroupId !== circleId) return;
          let newestActive: EmergencyIncident | null = null;
          for (const docSnap of snap.docs) {
            const data = docSnap.data() as FirestoreIncidentDoc;
            const mapped: EmergencyIncident = {
              incidentId: data.incidentId,
              victimUserId: data.victimUserId,
              victimName: data.victimName,
              circleId: data.circleId,
              latitude: data.latitude,
              longitude: data.longitude,
              source: data.source,
              startedAt: new Date(data.startedAtMs).toISOString(),
              expiresAt: new Date(data.expiresAtMs).toISOString(),
              isResolved: data.status === 'resolved',
            };
            if (isIncidentActive(mapped)) {
              if (
                !newestActive ||
                Date.parse(mapped.startedAt) > Date.parse(newestActive.startedAt)
              ) {
                newestActive = mapped;
              }
            }
          }
          this.activeIncident = newestActive;
          this.emitIncident();
        },
        (error) => {
          if (this.activeGroupId !== circleId || isFirestoreOfflineError(error)) return;
          handleFirestoreError(error, OperationType.LIST, incidentsPath);
        },
      );
    }

    // 3. Dengarkan Community Alerts sekitar 300 m bila opt-in aktif
    if (this.selfOptInCommunity300m) {
      this.attachCommunityAlertListener();
    }

    // 4. Dengarkan semua pin SOS aktif di koleksi public active_sos (tampil untuk semua pengguna BantuWarga)
    this.attachActiveSosBeaconsListener();
  }

  private attachActiveSosBeaconsListener(): void {
    if (this.activeSosBeaconsUnsub || !this.hasActiveFirebaseUser()) return;
    const { db } = getFirebaseServices();
    if (!db) return;

    const sosPath = 'active_sos';
    this.activeSosBeaconsUnsub = onSnapshot(
      query(collection(db, 'active_sos'), where('status', '==', 'active')),
      (snap) => {
        const nextMap = new Map<string, ActiveSosBeacon>();
        const nowMs = Date.now();
        for (const docSnap of snap.docs) {
          const data = docSnap.data() as FirestoreActiveSosDoc;
          const beacon: ActiveSosBeacon = {
            sosId: data.sosId || docSnap.id,
            victimUserId: data.victimUserId,
            status: data.status,
            latitude: data.latitude,
            longitude: data.longitude,
            source: data.source,
            startedAtMs: data.startedAtMs,
            expiresAtMs: data.expiresAtMs,
            medicalCard: data.medicalCard ?? null,
          };
          if (isSosBeaconActive(beacon, nowMs)) {
            nextMap.set(beacon.sosId, beacon);
          }
        }
        this.realActiveSosBeacons = nextMap;
        this.emitActiveSosBeacons();
      },
      (error) => {
        if (isFirestoreOfflineError(error)) return;
        handleFirestoreError(error, OperationType.LIST, sosPath);
      },
    );
  }

  private attachCommunityAlertListener(): void {
    if (this.communityAlertsUnsub || !this.hasActiveFirebaseUser()) return;
    const { db } = getFirebaseServices();
    if (!db) return;

    const alertsPath = 'communityAlerts';
    this.communityAlertsUnsub = onSnapshot(
      query(
        collection(db, 'communityAlerts'),
        where('status', '==', 'active'),
      ),
      (snap) => {
        const now = Date.now();
        let bestAlert: CommunityAlert | null = null;

        for (const docSnap of snap.docs) {
          const data = docSnap.data() as FirestoreCommunityAlertDoc;
          if (data.victimUserId === this.selfUserId) continue;
          if (now >= data.expiresAtMs) continue;

          const distance = calculateHaversineMeters(
            this.anchorLat,
            this.anchorLng,
            data.latitude,
            data.longitude,
          );
          if (distance > COMMUNITY_ALERT_RADIUS_METERS) continue;

          if (!bestAlert || distance < bestAlert.distanceMeters) {
            bestAlert = {
              alertId: data.alertId,
              incidentId: data.incidentId,
              victimName: data.victimFirstName,
              areaHint: data.areaHint || 'Radius 300 m dari posisi Anda',
              latitude: data.latitude,
              longitude: data.longitude,
              distanceMeters: distance,
              triggeredAt: new Date(data.triggeredAtMs).toISOString(),
              lastNotifiedAt: new Date(data.triggeredAtMs).toISOString(),
              pingCount: 1,
              response: CommunityAlertResponse.pending,
            };
          }
        }

        this.activeCommunityAlert = bestAlert;
        this.emitCommunityAlert();
      },
      (error) => {
        if (isFirestoreOfflineError(error)) return;
        handleFirestoreError(error, OperationType.LIST, alertsPath);
      },
    );
  }

  private syncMemberDocListeners(circleId: string, memberIds: string[]): void {
    if (this.activeGroupId !== circleId) return;
    const { db } = getFirebaseServices();
    if (!db) return;

    const nextSet = new Set(memberIds);

    for (const [uid, unsub] of this.memberDocUnsubs.entries()) {
      if (!nextSet.has(uid)) {
        unsub();
        this.memberDocUnsubs.delete(uid);
        if (uid !== this.selfUserId) {
          this.realMembers.delete(uid);
        }
      }
    }

    for (const uid of memberIds) {
      if (this.memberDocUnsubs.has(uid)) continue;
      const memberPath = `circles/${circleId}/members/${uid}`;
      const unsub = onSnapshot(
        doc(db, 'circles', circleId, 'members', uid),
        (snap) => {
          if (this.activeGroupId !== circleId) return;
          if (!snap.exists()) return;
          const data = snap.data() as FirestoreMemberDoc;
          const mapped: MemberLocation = {
            userId: data.userId,
            name: stripSelfSuffix(data.displayName) || 'Anggota Circle',
            groupId: data.circleId,
            phoneNumber:
              data.userId === this.selfUserId ? this.selfPhoneNumber : '',
            roleLabel:
              data.userId === this.selfUserId
                ? 'Saya · Lokasi Aktif'
                : data.roleLabel || 'Anggota Circle',
            areaLabel: data.areaLabel || 'Lokasi Aktif',
            avatarPath:
              typeof data.avatarPath === 'string' ? data.avatarPath : undefined,
            avatarColorHex: data.avatarColorHex || '#2563EB',
            latitude: data.latitude,
            longitude: data.longitude,
            accuracy: data.accuracy ?? 10,
            speedMps: data.speedMps ?? 0,
            batteryLevel:
              data.userId === this.selfUserId && this.selfBatteryLevel !== null
                ? this.selfBatteryLevel
                : (data.batteryLevel ?? null),
            isCharging:
              data.userId === this.selfUserId
                ? this.selfIsCharging
                : Boolean(data.isCharging),
            isSharingEnabled: Boolean(data.isSharingEnabled),
            isEmergency: Boolean(data.isEmergency),
            updatedAt: timestampToIso(data.updatedAt),
          };
          this.realMembers.set(mapped.userId, mapped);
          this.emitMembers();
        },
        (error) => {
          if (this.activeGroupId !== circleId || isFirestoreOfflineError(error)) return;
          handleFirestoreError(error, OperationType.GET, memberPath);
        },
      );
      this.memberDocUnsubs.set(uid, unsub);
    }

    this.emitMembers();
  }

  updateSelfBattery(params: { level: number | null; isCharging: boolean }): void {
    this.selfBatteryLevel = params.level;
    this.selfIsCharging = params.isCharging;
    const selfMember = this.realMembers.get(this.selfUserId);
    if (!selfMember) return;
    if (
      selfMember.batteryLevel === params.level &&
      selfMember.isCharging === params.isCharging
    ) {
      return;
    }
    const updated: MemberLocation = {
      ...selfMember,
      batteryLevel: params.level,
      isCharging: params.isCharging,
      updatedAt: new Date().toISOString(),
    };
    this.realMembers.set(this.selfUserId, updated);
    this.emitMembers();

    if (this.hasActiveFirebaseUser() && this.activeGroupId) {
      void this.writeSelfLocationToFirestore(updated);
    }
  }

  setActiveGroupId(groupId: string): void {
    if (groupId === this.activeGroupId) return;
    this.activeGroupId = groupId;
    const selfMember = this.realMembers.get(this.selfUserId);
    if (selfMember) {
      this.realMembers.set(this.selfUserId, {
        ...selfMember,
        groupId,
      });
    }
    this.setupFirestoreListeners();
    this.emitMembers();
  }

  anchorCircleToCurrentLocation(params: {
    latitude: number;
    longitude: number;
    selfName?: string;
    selfAvatarPath?: string;
  }): void {
    this.anchorLat = params.latitude;
    this.anchorLng = params.longitude;

    const existingSelf = this.realMembers.get(this.selfUserId);
    if (existingSelf) {
      this.realMembers.set(this.selfUserId, {
        ...existingSelf,
        name: params.selfName
          ? stripSelfSuffix(params.selfName)
          : existingSelf.name,
        avatarPath: params.selfAvatarPath ?? existingSelf.avatarPath,
        latitude: params.latitude,
        longitude: params.longitude,
        areaLabel: 'Lokasi GPS Terkini',
      });
      this.emitMembers();
    }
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
    const current = this.currentCommunityAlert;
    for (const listener of this.communityAlertListeners) {
      listener(current);
    }
  }

  private emitActiveSosBeacons(): void {
    const current = this.currentActiveSosBeacons;
    for (const listener of this.activeSosBeaconsListeners) {
      listener(current);
    }
  }

  watchGroupLocations(
    groupId: string,
    listener: MembersListener,
  ): () => void {
    if (groupId !== this.activeGroupId) {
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
    listener(this.currentCommunityAlert);
    return () => {
      this.communityAlertListeners.delete(listener);
    };
  }

  watchActiveSosBeacons(listener: ActiveSosBeaconsListener): () => void {
    this.activeSosBeaconsListeners.add(listener);
    listener(this.currentActiveSosBeacons);
    return () => {
      this.activeSosBeaconsListeners.delete(listener);
    };
  }

  private async writeSelfLocationToFirestore(
    location: MemberLocation,
    force = false,
  ): Promise<void> {
    if (!this.hasActiveFirebaseUser()) return;
    const { auth, db } = getFirebaseServices();
    if (!auth?.currentUser || !db) return;

    const uid = auth.currentUser.uid;
    const rawCircleId = location.groupId || this.activeGroupId;
    if (!rawCircleId || location.userId !== uid) return;
    const circleId = sanitizeFirestoreId(rawCircleId);

    const nowMs = Date.now();
    const movedMeters =
      this.lastCloudLocationWriteMs === 0
        ? 999
        : calculateHaversineMeters(
            this.lastCloudLocationLat,
            this.lastCloudLocationLng,
            location.latitude,
            location.longitude,
          );
    const importantStateChanged =
      location.batteryLevel !== this.lastCloudBattery ||
      location.isCharging !== this.lastCloudCharging ||
      location.isEmergency !== this.lastCloudEmergency ||
      location.isSharingEnabled !== this.lastCloudSharing;

    if (
      !force &&
      !importantStateChanged &&
      movedMeters < 10 &&
      nowMs - this.lastCloudLocationWriteMs < 15000
    ) {
      return;
    }

    this.lastCloudLocationWriteMs = nowMs;
    this.lastCloudLocationLat = location.latitude;
    this.lastCloudLocationLng = location.longitude;
    this.lastCloudBattery = location.batteryLevel;
    this.lastCloudCharging = location.isCharging;
    this.lastCloudEmergency = location.isEmergency;
    this.lastCloudSharing = location.isSharingEnabled;

    const memberIds =
      this.currentCircleMemberIds.length > 0
        ? this.currentCircleMemberIds
        : [uid];
    const sanitized = sanitizeMemberLocationPayload({
      location,
      circleMemberIds: memberIds,
    });

    const memberPath = `circles/${circleId}/members/${uid}`;
    try {
      await setDoc(doc(db, 'circles', circleId, 'members', uid), {
        ...sanitized,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, memberPath);
    }

    // Rekam histori GPS berkala (setiap 60 detik atau saat SOS aktif)
    if (
      location.isSharingEnabled &&
      (location.isEmergency || nowMs - this.lastHistoryWriteMs >= 60000)
    ) {
      this.lastHistoryWriteMs = nowMs;
      const pointId = sanitizeFirestoreId(`pt-${nowMs}`);
      const coords = clampLatLng(location.latitude, location.longitude);
      const historyPath = `circles/${circleId}/members/${uid}/history/${pointId}`;
      try {
        await setDoc(
          doc(db, 'circles', circleId, 'members', uid, 'history', pointId),
          {
            id: pointId,
            userId: uid,
            circleId,
            circleMemberIds: sanitized.circleMemberIds,
            latitude: coords.lat,
            longitude: coords.lng,
            accuracy: sanitized.accuracy,
            batteryLevel: sanitized.batteryLevel,
            areaLabel: sanitized.areaLabel,
            wasEmergency: sanitized.isEmergency,
            recordedAtMs: nowMs,
            createdAt: serverTimestamp(),
          },
        );
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, historyPath);
      }
    }
  }

  async publishLocation(location: MemberLocation): Promise<void> {
    this.anchorLat = location.latitude;
    this.anchorLng = location.longitude;
    const isSelf = location.userId === this.selfUserId;
    if (isSelf && location.batteryLevel !== null) {
      this.selfBatteryLevel = location.batteryLevel;
      this.selfIsCharging = location.isCharging;
    }

    const sanitized: MemberLocation = {
      ...location,
      name: stripSelfSuffix(location.name) || 'Anggota Circle',
      batteryLevel: isSelf
        ? (location.batteryLevel ?? this.selfBatteryLevel)
        : location.batteryLevel,
      isCharging: isSelf
        ? location.batteryLevel !== null
          ? location.isCharging
          : this.selfIsCharging
        : location.isCharging,
    };
    this.realMembers.set(sanitized.userId, sanitized);

    const list = this.realHistoryByUser.get(sanitized.userId) ?? [];
    list.push({
      id: `${sanitized.userId}-${Date.now()}`,
      userId: sanitized.userId,
      latitude: sanitized.latitude,
      longitude: sanitized.longitude,
      accuracy: sanitized.accuracy,
      batteryLevel: sanitized.batteryLevel,
      areaLabel: sanitized.areaLabel,
      wasEmergency: sanitized.isEmergency,
      recordedAt: sanitized.updatedAt,
    });
    if (list.length > 100) {
      list.shift();
    }
    this.realHistoryByUser.set(sanitized.userId, list);

    if (
      this.activeIncident &&
      this.activeIncident.victimUserId === sanitized.userId &&
      isIncidentActive(this.activeIncident)
    ) {
      const coords = clampLatLng(sanitized.latitude, sanitized.longitude);
      this.activeIncident = {
        ...this.activeIncident,
        latitude: coords.lat,
        longitude: coords.lng,
      };
      this.emitIncident();

      const existingBeacon = this.realActiveSosBeacons.get(
        this.activeIncident.incidentId,
      );
      if (existingBeacon) {
        this.realActiveSosBeacons.set(this.activeIncident.incidentId, {
          ...existingBeacon,
          latitude: coords.lat,
          longitude: coords.lng,
        });
        this.emitActiveSosBeacons();
      }

      if (this.hasActiveFirebaseUser()) {
        const { db } = getFirebaseServices();
        if (db) {
          if (this.activeIncident.circleId) {
            void updateDoc(
              doc(
                db,
                'circles',
                this.activeIncident.circleId,
                'incidents',
                this.activeIncident.incidentId,
              ),
              {
                latitude: coords.lat,
                longitude: coords.lng,
                updatedAt: serverTimestamp(),
              },
            ).catch((err) => {
              console.error('Gagal perbarui koordinat insiden SOS:', err);
            });
          }

          void updateDoc(
            doc(db, 'active_sos', this.activeIncident.incidentId),
            {
              latitude: coords.lat,
              longitude: coords.lng,
              updatedAt: serverTimestamp(),
            },
          ).catch((err) => {
            console.error('Gagal perbarui koordinat beacon active_sos:', err);
          });
        }
      }
    }

    this.emitMembers();

    if (isSelf && this.hasActiveFirebaseUser() && this.activeGroupId) {
      await this.writeSelfLocationToFirestore(sanitized);
    }
  }

  async getLocationHistory(params: {
    userId: string;
    withinMs: number;
  }): Promise<LocationHistoryPoint[]> {
    const cutoffMs = Date.now() - params.withinMs;

    if (this.hasActiveFirebaseUser() && this.activeGroupId && this.selfUserId) {
      const { db } = getFirebaseServices();
      if (db) {
        const histPath = `circles/${this.activeGroupId}/members/${params.userId}/history`;
        try {
          const snap = await getDocs(
            query(
              collection(
                db,
                'circles',
                this.activeGroupId,
                'members',
                params.userId,
                'history',
              ),
              where('circleMemberIds', 'array-contains', this.selfUserId),
            ),
          );
          const cloudPoints: LocationHistoryPoint[] = [];
          for (const docSnap of snap.docs) {
            const d = docSnap.data() as FirestoreHistoryDoc;
            if (d.recordedAtMs >= cutoffMs) {
              cloudPoints.push({
                id: d.id,
                userId: d.userId,
                latitude: d.latitude,
                longitude: d.longitude,
                accuracy: d.accuracy,
                batteryLevel: d.batteryLevel ?? null,
                areaLabel: d.areaLabel,
                wasEmergency: Boolean(d.wasEmergency),
                recordedAt: new Date(d.recordedAtMs).toISOString(),
              });
            }
          }
          if (cloudPoints.length > 0) {
            return cloudPoints.sort(
              (a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt),
            );
          }
        } catch (error) {
          if (!isFirestoreOfflineError(error)) {
            handleFirestoreError(error, OperationType.LIST, histPath);
          }
        }
      }
    }

    const points = this.realHistoryByUser.get(params.userId) ?? [];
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
    medicalId?: MedicalId;
    shareMedicalIdWithResponders?: boolean;
    optInCommunityAlert?: boolean;
  }): Promise<EmergencyIncident> {
    if (this.sosExpiryTimeoutId !== null) {
      window.clearTimeout(this.sosExpiryTimeoutId);
      this.sosExpiryTimeoutId = null;
    }

    const nowMs = Date.now();
    const incidentId = sanitizeFirestoreId(`sos-${nowMs}`);
    const rawCircleId = params.circleId || this.activeGroupId;
    const circleId = rawCircleId ? sanitizeFirestoreId(rawCircleId) : '';
    const coords = clampLatLng(params.latitude, params.longitude);
    const incident: EmergencyIncident = {
      incidentId,
      victimUserId: params.victimUserId,
      victimName: stripSelfSuffix(params.victimName),
      circleId,
      latitude: coords.lat,
      longitude: coords.lng,
      source: params.source,
      startedAt: new Date(nowMs).toISOString(),
      expiresAt: new Date(nowMs + INCIDENT_AUTO_TIMEOUT_MS).toISOString(),
      isResolved: false,
    };

    this.activeIncident = incident;

    const medicalCard: ActiveSosMedicalCard | null =
      params.shareMedicalIdWithResponders !== false
        ? buildActiveSosMedicalCard({
            fullName: params.victimName,
            medicalId: params.medicalId ?? {
              bloodType: '',
              allergies: '',
              medicalConditions: '',
              medications: '',
              emergencyContactName: '',
              emergencyContactPhone: '',
              notes: '',
            },
          })
        : null;

    const activeSosPayload = sanitizeActiveSosPayload({
      sosId: incidentId,
      victimUserId: params.victimUserId,
      latitude: coords.lat,
      longitude: coords.lng,
      source: params.source,
      startedAtMs: nowMs,
      expiresAtMs: nowMs + INCIDENT_AUTO_TIMEOUT_MS,
      medicalCard,
    });

    this.realActiveSosBeacons.set(incidentId, activeSosPayload);
    this.emitActiveSosBeacons();

    const existingMember = this.realMembers.get(params.victimUserId);
    if (existingMember) {
      const emergencySelf: MemberLocation = {
        ...existingMember,
        latitude: coords.lat,
        longitude: coords.lng,
        isEmergency: true,
        updatedAt: new Date(nowMs).toISOString(),
      };
      this.realMembers.set(params.victimUserId, emergencySelf);
      this.emitMembers();
      if (this.hasActiveFirebaseUser() && circleId) {
        await this.writeSelfLocationToFirestore(emergencySelf, true);
      }
    }

    if (this.hasActiveFirebaseUser()) {
      const { db } = getFirebaseServices();
      if (db) {
        if (circleId) {
          const medicalSummary = medicalCard
            ? [
                medicalCard.bloodType
                  ? `Gol. Darah: ${medicalCard.bloodType}`
                  : null,
                medicalCard.allergies
                  ? `Alergi: ${medicalCard.allergies}`
                  : null,
                medicalCard.medicalConditions
                  ? `Kondisi Medis: ${medicalCard.medicalConditions}`
                  : null,
                medicalCard.medications
                  ? `Obat: ${medicalCard.medications}`
                  : null,
                medicalCard.emergencyContactPhone
                  ? `Kontak Darurat: ${medicalCard.emergencyContactName || 'Keluarga'} (${medicalCard.emergencyContactPhone})`
                  : null,
                medicalCard.notes ? `Catatan: ${medicalCard.notes}` : null,
              ]
                .filter(Boolean)
                .join('\n') || 'Belum ada catatan medis tambahan.'
            : null;
          const memberIds =
            this.currentCircleMemberIds.length > 0
              ? this.currentCircleMemberIds
              : [params.victimUserId];
          const incPayload = sanitizeIncidentPayload({
            incident,
            circleMemberIds: memberIds,
            medicalSummary,
          });
          const incPath = `circles/${circleId}/incidents/${incidentId}`;
          try {
            await setDoc(
              doc(db, 'circles', circleId, 'incidents', incidentId),
              {
                ...incPayload,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              },
            );
          } catch (error) {
            handleFirestoreError(error, OperationType.CREATE, incPath);
          }
        }

        const activeSosPath = `active_sos/${incidentId}`;
        try {
          await setDoc(doc(db, 'active_sos', incidentId), {
            ...activeSosPayload,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, activeSosPath);
        }

        if (params.optInCommunityAlert ?? this.selfOptInCommunity300m) {
          const alertId = sanitizeFirestoreId(`alert-${nowMs}`);
          this.activeOwnCommunityAlertId = alertId;
          const firstName =
            clampString(
              stripSelfSuffix(params.victimName).split(' ')[0] || 'Warga',
              60,
            ) || 'Warga';
          const alertPath = `communityAlerts/${alertId}`;
          try {
            await setDoc(doc(db, 'communityAlerts', alertId), {
              alertId,
              incidentId,
              victimUserId: sanitizeFirestoreId(params.victimUserId),
              victimFirstName: firstName,
              areaHint: 'Radius 300 m dari titik SOS aktif',
              latitude: coords.lat,
              longitude: coords.lng,
              status: 'active',
              triggeredAtMs: nowMs,
              expiresAtMs: nowMs + INCIDENT_AUTO_TIMEOUT_MS,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          } catch (error) {
            handleFirestoreError(error, OperationType.CREATE, alertPath);
          }
        }
      }
    }

    this.emitIncident();
    this.sosExpiryTimeoutId = window.setTimeout(() => {
      void this.resolveActiveSos();
    }, INCIDENT_AUTO_TIMEOUT_MS);

    return incident;
  }

  async syncActiveSosMedicalCard(params: {
    fullName: string;
    medicalId: MedicalId;
    shareMedicalIdWithResponders?: boolean;
  }): Promise<void> {
    if (!this.activeIncident || !isIncidentActive(this.activeIncident)) return;
    if (this.activeIncident.victimUserId !== this.selfUserId) return;

    const sosId = this.activeIncident.incidentId;
    const medicalCard =
      params.shareMedicalIdWithResponders !== false
        ? buildActiveSosMedicalCard({
            fullName: params.fullName,
            medicalId: params.medicalId,
          })
        : null;

    const existingBeacon = this.realActiveSosBeacons.get(sosId);
    if (existingBeacon) {
      this.realActiveSosBeacons.set(sosId, {
        ...existingBeacon,
        medicalCard,
      });
      this.emitActiveSosBeacons();
    }

    if (this.hasActiveFirebaseUser()) {
      const { db } = getFirebaseServices();
      if (db) {
        const activeSosPath = `active_sos/${sosId}`;
        try {
          await updateDoc(doc(db, 'active_sos', sosId), {
            medicalCard,
            updatedAt: serverTimestamp(),
          });
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, activeSosPath);
        }
      }
    }
  }

  async resolveSosBeaconById(sosId: string): Promise<void> {
    if (this.activeIncident && this.activeIncident.incidentId === sosId) {
      await this.resolveActiveSos();
      return;
    }

    const existing = this.realActiveSosBeacons.get(sosId);
    if (existing && existing.victimUserId === this.selfUserId) {
      this.realActiveSosBeacons.delete(sosId);
      this.emitActiveSosBeacons();
      if (this.hasActiveFirebaseUser()) {
        const { db } = getFirebaseServices();
        if (db) {
          const activeSosPath = `active_sos/${sosId}`;
          try {
            await updateDoc(doc(db, 'active_sos', sosId), {
              status: 'resolved',
              medicalCard: null,
              updatedAt: serverTimestamp(),
            });
          } catch (error) {
            handleFirestoreError(error, OperationType.UPDATE, activeSosPath);
          }
        }
      }
    }
  }

  async resolveActiveSos(): Promise<void> {
    if (this.sosExpiryTimeoutId !== null) {
      window.clearTimeout(this.sosExpiryTimeoutId);
      this.sosExpiryTimeoutId = null;
    }

    const prevIncident = this.activeIncident;
    if (prevIncident) {
      const victimId = prevIncident.victimUserId;

      // Optimistis: UI langsung tenang saat tombol "Matikan SOS" ditekan,
      // tanpa menunggu penulisan Firestore selesai (terasa lambat sebelumnya).
      this.activeIncident = null;
      this.emitIncident();

      this.realActiveSosBeacons.delete(prevIncident.incidentId);
      this.emitActiveSosBeacons();

      const existing = this.realMembers.get(victimId);
      if (existing) {
        const calmSelf: MemberLocation = {
          ...existing,
          isEmergency: false,
          updatedAt: new Date().toISOString(),
        };
        this.realMembers.set(victimId, calmSelf);
        this.emitMembers();
        if (
          this.hasActiveFirebaseUser() &&
          victimId === this.selfUserId &&
          prevIncident.circleId
        ) {
          await this.writeSelfLocationToFirestore(calmSelf, true);
        }
      }

      if (this.hasActiveFirebaseUser() && victimId === this.selfUserId) {
        const { db } = getFirebaseServices();
        if (db) {
          if (prevIncident.circleId) {
            const incPath = `circles/${prevIncident.circleId}/incidents/${prevIncident.incidentId}`;
            try {
              await updateDoc(
                doc(
                  db,
                  'circles',
                  prevIncident.circleId,
                  'incidents',
                  prevIncident.incidentId,
                ),
                {
                  status: 'resolved',
                  updatedAt: serverTimestamp(),
                },
              );
            } catch (error) {
              handleFirestoreError(error, OperationType.UPDATE, incPath);
            }
          }

          const activeSosPath = `active_sos/${prevIncident.incidentId}`;
          try {
            await updateDoc(doc(db, 'active_sos', prevIncident.incidentId), {
              status: 'resolved',
              medicalCard: null,
              updatedAt: serverTimestamp(),
            });
          } catch (error) {
            handleFirestoreError(error, OperationType.UPDATE, activeSosPath);
          }

          if (this.activeOwnCommunityAlertId) {
            const alertPath = `communityAlerts/${this.activeOwnCommunityAlertId}`;
            try {
              await updateDoc(
                doc(db, 'communityAlerts', this.activeOwnCommunityAlertId),
                {
                  status: 'resolved',
                  updatedAt: serverTimestamp(),
                },
              );
            } catch (error) {
              handleFirestoreError(error, OperationType.UPDATE, alertPath);
            }
            this.activeOwnCommunityAlertId = null;
          }
        }
      }
    }

    if (this.activeCommunityAlert) {
      this.activeCommunityAlert = null;
      this.emitCommunityAlert();
    }
  }

  async respondToCommunityAlert(response: CommunityAlertResponse): Promise<void> {
    const current = this.activeCommunityAlert;
    if (!current) return;
    this.activeCommunityAlert = { ...current, response };
    this.emitCommunityAlert();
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
    this.teardownFirestoreListeners();
    if (this.sosExpiryTimeoutId !== null) {
      window.clearTimeout(this.sosExpiryTimeoutId);
      this.sosExpiryTimeoutId = null;
    }
  }
}

export const circleService = new CircleRealtimeService();
