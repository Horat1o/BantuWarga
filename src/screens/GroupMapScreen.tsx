import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  BatteryWarning,
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Copy,
  Cross,
  Crosshair,
  History,
  HelpCircle,
  ListFilter,
  LogOut,
  Navigation,
  Plus,
  RefreshCw,
  Settings,
  Share2,
  UserPlus,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { ActiveSosMedicalModal } from '../components/ActiveSosMedicalModal';
import { CircleLeafletMap } from '../components/CircleLeafletMap';
import { CircleSetupView } from '../components/CircleSetupView';
import { EmergencyFacilitiesPanel } from '../components/EmergencyFacilitiesPanel';
import { GuideCenter } from '../components/GuideCenter';
import { MemberAvatar } from '../components/MemberAvatar';
import { OnboardingTour } from '../components/OnboardingTour';
import { PermissionWizard } from '../components/PermissionWizard';
import { QuickHelpSheet } from '../components/QuickHelpSheet';
import { SosViewerQuickCalls } from '../components/SosViewerQuickCalls';
import { EMERGENCY_FACILITIES } from '../data/emergencyFacilities';
import { useTheme } from '../hooks/useTheme';
import { useCircleNotifications } from '../hooks/useCircleNotifications';
import { useOnboardingTour } from '../hooks/useOnboardingTour';
import { usePermissionWizard } from '../hooks/usePermissionWizard';
import {
  COMMUNITY_ALERT_RADIUS_METERS,
  COMMUNITY_SAFETY_CAUTION_NOTE,
  CommunityAlertResponse,
  SosTriggerSource,
  isIncidentActive,
  type ActiveSosBeacon,
  type CommunityAlert,
  type EmergencyIncident,
} from '../models/emergencyIncident';
import type { LocationHistoryPoint } from '../models/locationHistoryPoint';
import { isMemberLowBattery, type MemberLocation } from '../models/memberLocation';
import { canTriggerSosToday, type UserProfile } from '../models/userProfile';
import { authService } from '../services/authService';
import { batteryStatusService } from '../services/batteryStatusService';
import { ExternalActionService } from '../services/externalActionService';
import { fallDetectionService } from '../services/fallDetectionService';
import { circleService } from '../services/groupRealtimeService';
import { locationTrackerService } from '../services/locationTrackerService';
import { lockscreenWidgetService } from '../services/lockscreenWidgetService';
import { nativeBridge } from '../services/nativeBridge';
import { vibrate } from '../utils/sosFeedback';
import {
  notificationService,
  type NotificationPermissionState,
} from '../services/notificationService';
import {
  formatBatteryBadgeText,
  getLowBatteryMembers,
} from '../utils/batteryHelpers';
import { formatMemberDisplayName } from '../utils/circleHelpers';
import {
  buildFacilityDirectionsUrl,
  computeFacilityDistances,
} from '../utils/facilityHelpers';
import type { ClassifiedGeolocationError } from '../utils/firebaseHelpers';
import { calculateHaversineMeters } from '../utils/firebaseHelpers';
import {
  computeBeaconsWithDistance,
  findNearbyActiveSosBeacons,
  loadAlertSoundMuted,
  saveAlertSoundMuted,
  triggerEmergencyAlertFeedback,
} from '../utils/sosBeaconHelpers';
import {
  ONBOARDING_TOUR_STEPS,
  type QuickHelpPageId,
} from '../utils/onboardingGuide';
import { hasCompletedOnboardingTour } from '../utils/onboardingStorage';
import { hasCompletedPermissionWizard } from '../utils/permissionWizardStorage';
import { EmergencyDirectoryScreen } from './EmergencyDirectoryScreen';
import { ProfileMedicalIdScreen } from './ProfileMedicalIdScreen';
import { SosCountdownScreen } from './SosCountdownScreen';

interface GroupMapScreenProps {
  userProfile: UserProfile;
  initialDeepLinkSource?: SosTriggerSource | null;
  onConsumeDeepLink?: () => void;
}

const HOUR_MS = 60 * 60 * 1000;

/** Tinggi sheet anggota Circle saat terlipat (piksel). */
const SHEET_COLLAPSED_PX: number = 196;
/** Titik snap tengah & penuh, sebagai rasio tinggi area peta. */
const SHEET_HALF_RATIO = 0.54;
const SHEET_FULL_RATIO = 0.88;
/** Sisakan ruang di atas agar peta & tombol atas tetap terlihat. */
const SHEET_MAX_TOP_GAP_PX = 72;
/** Ambang gerak (piksel) sebelum sentuhan dianggap drag, bukan tap. */
const SHEET_DRAG_THRESHOLD_PX = 4;
/** Jarak minimum (meter) sebelum update GPS dianggap perlu me-render ulang. */
const TELEMETRY_MIN_MOVE_METERS = 5;
/** Selang minimum (milidetik) antar render saat perangkat relatif diam. */
const TELEMETRY_MIN_INTERVAL_MS = 2000;

function toUiPermissionState(
  state: NotificationPermissionState,
): NotificationPermission | 'unsupported' {
  if (state === 'granted') return 'granted';
  if (state === 'denied') return 'denied';
  if (state === 'unsupported') return 'unsupported';
  return 'default';
}

function formatClockHHMM(iso: string): string {
  const d = new Date(iso);
  return `${d.getHours().toString().padStart(2, '0')}:${d
    .getMinutes()
    .toString()
    .padStart(2, '0')}`;
}

function formatClockHHMMSS(iso: string): string {
  const d = new Date(iso);
  return `${d.getHours().toString().padStart(2, '0')}:${d
    .getMinutes()
    .toString()
    .padStart(2, '0')}:${d.getSeconds().toString().padStart(2, '0')}`;
}

export function GroupMapScreen({
  userProfile,
  initialDeepLinkSource,
  onConsumeDeepLink,
}: GroupMapScreenProps) {
  const { isDark } = useTheme();
  const [selectedTabIndex, setSelectedTabIndex] = useState<0 | 1 | 2>(0);
  const [members, setMembers] = useState<MemberLocation[]>(
    () => circleService.currentMembers,
  );
  const [activeIncident, setActiveIncident] = useState<EmergencyIncident | null>(
    () => circleService.currentIncident,
  );
  const [communityAlert, setCommunityAlert] = useState<CommunityAlert | null>(
    () => circleService.currentCommunityAlert,
  );
  const [activeSosBeacons, setActiveSosBeacons] = useState<ActiveSosBeacon[]>(
    () => circleService.currentActiveSosBeacons,
  );
  const [selectedActiveSosId, setSelectedActiveSosId] = useState<string | null>(
    null,
  );
  const alertedSosIdsRef = useRef<Set<string>>(new Set());

  const [isAlertSoundMuted, setIsAlertSoundMuted] = useState<boolean>(() =>
    loadAlertSoundMuted(),
  );
  const [notifPermission, setNotifPermission] = useState<
    NotificationPermission | 'unsupported'
  >('default');

  const [currentLat, setCurrentLat] = useState(-6.2);
  const [currentLng, setCurrentLng] = useState(106.8166);
  const [flyToTarget, setFlyToTarget] = useState<{
    lat: number;
    lng: number;
    zoom: number;
    nonce: number;
  } | null>(null);
  const hasCenteredOnUserRef = useRef(false);
  const permissionGrantedRef = useRef(false);
  const lastTelemetryRef = useRef({ lat: 0, lng: 0, at: 0 });

  const [gpsError, setGpsError] = useState<ClassifiedGeolocationError | null>(
    null,
  );
  const [hasRealGpsFix, setHasRealGpsFix] = useState(false);
  const [quotaBanner, setQuotaBanner] = useState<string | null>(null);
  const [mediumImpactBanner, setMediumImpactBanner] = useState(false);

  const [countdownSource, setCountdownSource] =
    useState<SosTriggerSource | null>(null);

  const [historyMember, setHistoryMember] = useState<MemberLocation | null>(
    null,
  );
  const [historyRangeMs, setHistoryRangeMs] = useState<number>(6 * HOUR_MS);
  const [historyPoints, setHistoryPoints] = useState<LocationHistoryPoint[]>(
    [],
  );

  const [sheetHeight, setSheetHeight] = useState(SHEET_COLLAPSED_PX);
  const [isSheetDragging, setIsSheetDragging] = useState(false);
  const [sheetAreaHeight, setSheetAreaHeight] = useState(0);
  const mainRef = useRef<HTMLElement | null>(null);
  const sheetDragRef = useRef<{
    startY: number;
    startHeight: number;
    moved: boolean;
  } | null>(null);

  // Gestur pada tombol Circle di kiri atas (geser ganti Circle / buka daftar).
  const circleSwipeRef = useRef<{
    startX: number;
    startY: number;
    moved: boolean;
  } | null>(null);
  const suppressCircleClickRef = useRef(false);
  const [isCircleSwiping, setIsCircleSwiping] = useState(false);
  const [showAddPersonSheet, setShowAddPersonSheet] = useState(false);
  const [showCircleSwitcherSheet, setShowCircleSwitcherSheet] = useState(false);
  const [detailMember, setDetailMember] = useState<MemberLocation | null>(null);
  const [clusterMembers, setClusterMembers] = useState<MemberLocation[] | null>(
    null,
  );
  const [showFacilitiesLayer, setShowFacilitiesLayer] = useState(true);
  const [showFacilitiesDrawer, setShowFacilitiesDrawer] = useState(false);
  const [copiedInviteNotice, setCopiedInviteNotice] = useState(false);

  // Panduan pengguna: tur singkat sekali pakai, bantuan kontekstual, pusat FAQ.
  const tour = useOnboardingTour({ autoStart: false });
  const permissionWizard = usePermissionWizard({
    onFinished: () => {
      if (!hasCompletedOnboardingTour()) {
        tour.start();
      }
    },
  });
  const [quickHelpPage, setQuickHelpPage] = useState<QuickHelpPageId | null>(
    null,
  );
  const [isGuideOpen, setIsGuideOpen] = useState(false);

  // Urutan pembukaan pertama: wizard izin dulu, lalu tur panduan.
  useEffect(() => {
    if (hasCompletedPermissionWizard() && !hasCompletedOnboardingTour()) {
      tour.start();
    }
    // Dijalankan sekali saat layar utama pertama kali tampil.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ikuti tab yang relevan dengan langkah tur agar konteksnya terlihat jelas.
  useEffect(() => {
    if (!tour.isOpen) return;
    const stepTab = ONBOARDING_TOUR_STEPS[tour.stepIndex]?.tab;
    if (stepTab === undefined) return;
    setSelectedTabIndex((current) => (current === stepTab ? current : stepTab));
  }, [tour.isOpen, tour.stepIndex]);

  const [newCircleName, setNewCircleName] = useState('');
  const [joinInviteCode, setJoinInviteCode] = useState('');
  const [circleActionError, setCircleActionError] = useState<string | null>(
    null,
  );
  const [confirmLeaveCircleId, setConfirmLeaveCircleId] = useState<string | null>(
    null,
  );
  const [isCircleBusy, setIsCircleBusy] = useState(false);
  const [waSettingsScrollNonce, setWaSettingsScrollNonce] = useState(0);

  const openWhatsappSettings = useCallback(() => {
    setSelectedTabIndex(2);
    setWaSettingsScrollNonce((n) => n + 1);
  }, []);

  // ---- Sheet anggota Circle: geser (drag) dengan tiga titik snap ----

  const sheetSnapPoints = useMemo(() => {
    const area = sheetAreaHeight > 0 ? sheetAreaHeight : 640;
    const min = SHEET_COLLAPSED_PX;
    const max = Math.max(min + 40, area - SHEET_MAX_TOP_GAP_PX);
    const half = Math.min(max, Math.max(min, area * SHEET_HALF_RATIO));
    const full = Math.min(max, Math.max(half, area * SHEET_FULL_RATIO));
    return [min, Math.round(half), Math.round(full)] as const;
  }, [sheetAreaHeight]);

  const isSheetExpanded = sheetHeight > SHEET_COLLAPSED_PX + 24;

  useEffect(() => {
    const el = mainRef.current;
    if (!el) return;
    const update = () => setSheetAreaHeight(el.clientHeight);
    update();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update);
      return () => window.removeEventListener('resize', update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const snapSheetToNearest = useCallback(
    (height: number) => {
      let best = sheetSnapPoints[0];
      let bestDistance = Math.abs(height - best);
      for (const point of sheetSnapPoints) {
        const distance = Math.abs(height - point);
        if (distance < bestDistance) {
          best = point;
          bestDistance = distance;
        }
      }
      setSheetHeight(best);
    },
    [sheetSnapPoints],
  );

  const toggleSheetSize = useCallback(() => {
    setSheetHeight((current) =>
      current > SHEET_COLLAPSED_PX + 24
        ? sheetSnapPoints[0]
        : sheetSnapPoints[1],
    );
  }, [sheetSnapPoints]);

  const handleSheetDragStart = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      sheetDragRef.current = {
        startY: event.clientY,
        startHeight: sheetHeight,
        moved: false,
      };
      setIsSheetDragging(true);
      event.currentTarget.setPointerCapture?.(event.pointerId);
    },
    [sheetHeight],
  );

  const handleSheetDragMove = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const drag = sheetDragRef.current;
      if (!drag) return;
      const deltaY = event.clientY - drag.startY;
      if (Math.abs(deltaY) > SHEET_DRAG_THRESHOLD_PX) {
        drag.moved = true;
      }
      const area = sheetAreaHeight > 0 ? sheetAreaHeight : 640;
      const max = Math.max(
        SHEET_COLLAPSED_PX + 40,
        area - SHEET_MAX_TOP_GAP_PX,
      );
      const next = Math.min(
        max,
        Math.max(SHEET_COLLAPSED_PX, drag.startHeight - deltaY),
      );
      setSheetHeight(Math.round(next));
    },
    [sheetAreaHeight],
  );

  const handleSheetDragEnd = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const drag = sheetDragRef.current;
      sheetDragRef.current = null;
      setIsSheetDragging(false);
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      if (!drag) return;
      if (!drag.moved) {
        // Ketukan pada gagang: perilaku lama (buka/tutup) tetap dipertahankan.
        toggleSheetSize();
        return;
      }
      snapSheetToNearest(sheetHeight);
    },
    [sheetHeight, snapSheetToNearest, toggleSheetSize],
  );

  // ---- Gestur tombol Circle di kiri atas ----

  const handleCirclePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      circleSwipeRef.current = {
        startX: event.clientX,
        startY: event.clientY,
        moved: false,
      };
      setIsCircleSwiping(true);
      event.currentTarget.setPointerCapture?.(event.pointerId);
    },
    [],
  );

  const handleCirclePointerMove = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const start = circleSwipeRef.current;
      if (!start) return;
      if (
        Math.hypot(event.clientX - start.startX, event.clientY - start.startY) >
        10
      ) {
        start.moved = true;
      }
    },
    [],
  );

  const handleCirclePointerEnd = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      const start = circleSwipeRef.current;
      circleSwipeRef.current = null;
      setIsCircleSwiping(false);
      if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      if (!start) return;

      const deltaX = event.clientX - start.startX;
      const deltaY = event.clientY - start.startY;
      if (!start.moved) return; // tap: biarkan onClick membuka daftar

      suppressCircleClickRef.current = true;

      const SWIPE_THRESHOLD_PX = 40;
      const absX = Math.abs(deltaX);
      const absY = Math.abs(deltaY);

      if (absX >= absY && absX >= SWIPE_THRESHOLD_PX) {
        const circles = userProfile.circles;
        if (circles.length > 1) {
          const currentIndex = circles.findIndex(
            (circle) => circle.circleId === userProfile.activeCircleId,
          );
          const step = deltaX < 0 ? 1 : -1;
          const nextIndex =
            (Math.max(currentIndex, 0) + step + circles.length) % circles.length;
          const nextCircle = circles[nextIndex];
          if (nextCircle) {
            void authService.switchActiveCircle(nextCircle.circleId);
          }
        }
        return;
      }

      if (deltaY >= SWIPE_THRESHOLD_PX) {
        setShowCircleSwitcherSheet(true);
      }
    },
    [userProfile.activeCircleId, userProfile.circles],
  );

  const currentLatRef = useRef(currentLat);
  currentLatRef.current = currentLat;
  const currentLngRef = useRef(currentLng);
  currentLngRef.current = currentLng;
  const userProfileRef = useRef(userProfile);
  userProfileRef.current = userProfile;
  const countdownSourceRef = useRef(countdownSource);
  countdownSourceRef.current = countdownSource;

  const moveMap = useCallback((lat: number, lng: number, zoom = 15.5) => {
    setFlyToTarget({ lat, lng, zoom, nonce: Date.now() + Math.random() });
  }, []);

  const handleSelectMember = useCallback((member: MemberLocation) => {
    setDetailMember(member);
  }, []);

  const triggerSosCountdown = useCallback((source: SosTriggerSource) => {
    if (countdownSourceRef.current !== null) return;
    const latestUser = authService.currentUser ?? userProfileRef.current;
    if (!canTriggerSosToday(latestUser.preferences)) {
      setQuotaBanner('Batas kuota SOS harian telah tercapai.');
      window.setTimeout(() => setQuotaBanner(null), 3500);
      return;
    }
    setCountdownSource(source);
  }, []);

  /**
   * Aktifkan SOS seketika tanpa hitung mundur.
   *
   * Dipakai saat tombol SOS ditahan penuh 3 detik: pengguna sudah memberi
   * konfirmasi fisik, jadi tidak perlu menunggu 5 detik lagi. Tidak berpindah
   * layar — status berubah langsung di menu SOS.
   */
  const activateSosImmediately = useCallback(
    async (source: SosTriggerSource) => {
      if (isIncidentActive(circleService.currentIncident)) {
        // Sudah aktif: cukup beri konfirmasi getar, jangan buat insiden baru.
        vibrate('confirm');
        return;
      }
      const latestUser = authService.currentUser ?? userProfileRef.current;
      if (!canTriggerSosToday(latestUser.preferences)) {
        setQuotaBanner('Batas kuota SOS harian telah tercapai.');
        window.setTimeout(() => setQuotaBanner(null), 3500);
        return;
      }

      vibrate('confirm');
      try {
        await circleService.activateSos({
          victimUserId: latestUser.userId,
          victimName: latestUser.fullName,
          circleId: latestUser.activeCircleId,
          latitude: currentLatRef.current,
          longitude: currentLngRef.current,
          source,
          medicalId: latestUser.medicalId,
          shareMedicalIdWithResponders:
            latestUser.preferences.shareMedicalIdWithResponders,
          optInCommunityAlert:
            latestUser.preferences.optInCommunity300mAlert,
        });
        await authService.incrementSosCountToday();
        lockscreenWidgetService.syncHomescreenWidgetState(true);
      } catch (error) {
        console.warn('[BantuWarga] Gagal mengaktifkan SOS langsung:', error);
        setQuotaBanner('SOS gagal diaktifkan. Coba lagi atau hubungi 110.');
        window.setTimeout(() => setQuotaBanner(null), 4000);
      }
    },
    [],
  );

  /** Hentikan SOS aktif langsung dari menu SOS. */
  const stopActiveSos = useCallback(async () => {
    try {
      await circleService.resolveActiveSos();
    } catch (error) {
      console.warn('[BantuWarga] Gagal menghentikan SOS:', error);
    }
    lockscreenWidgetService.syncHomescreenWidgetState(false);
  }, []);

  useEffect(() => {
    circleService.syncCurrentUser(userProfile);
  }, [userProfile]);

  useEffect(() => {
    if (initialDeepLinkSource) {
      triggerSosCountdown(initialDeepLinkSource);
      onConsumeDeepLink?.();
    }
  }, [initialDeepLinkSource, onConsumeDeepLink, triggerSosCountdown]);

  useEffect(() => {
    const unsubMembers = circleService.watchGroupLocations(
      userProfile.activeCircleId,
      (nextMembers) => setMembers(nextMembers),
    );
    const unsubIncident = circleService.watchActiveIncident((inc) =>
      setActiveIncident(inc),
    );
    const unsubAlert = circleService.watchCommunityAlert((alert) =>
      setCommunityAlert(alert),
    );
    const unsubActiveSos = circleService.watchActiveSosBeacons((beacons) =>
      setActiveSosBeacons(beacons),
    );

    return () => {
      unsubMembers();
      unsubIncident();
      unsubAlert();
      unsubActiveSos();
    };
  }, [userProfile.activeCircleId]);

  const bindLocationStream = useCallback(async () => {
    if (!permissionGrantedRef.current) return;
    const emergencyNow = isIncidentActive(circleService.currentIncident);

    await locationTrackerService.startTracking({
      isEmergency: emergencyNow,
      onTelemetryChanged: (snapshot) => {
        const latestUser = authService.currentUser ?? userProfileRef.current;
        const pos = snapshot.position;

        // Throttle: GPS sering mengirim update ~1 Hz. Saat perangkat relatif
        // diam, jangan render ulang seluruh layar setiap detik. Saat status
        // darurat aktif, semua update tetap diteruskan.
        const nowMs = Date.now();
        const last = lastTelemetryRef.current;
        const emergencyActive = isIncidentActive(circleService.currentIncident);
        if (!emergencyActive && last.at > 0) {
          const elapsedMs = nowMs - last.at;
          const movedMeters = calculateHaversineMeters(
            last.lat,
            last.lng,
            pos.latitude,
            pos.longitude,
          );
          if (
            elapsedMs < TELEMETRY_MIN_INTERVAL_MS &&
            movedMeters < TELEMETRY_MIN_MOVE_METERS
          ) {
            return;
          }
        }
        lastTelemetryRef.current = {
          lat: pos.latitude,
          lng: pos.longitude,
          at: nowMs,
        };

        setCurrentLat(pos.latitude);
        setCurrentLng(pos.longitude);
        setGpsError(null);
        setHasRealGpsFix(true);

        circleService.anchorCircleToCurrentLocation({
          latitude: pos.latitude,
          longitude: pos.longitude,
          selfName: latestUser.fullName,
          selfAvatarPath: latestUser.avatarPath,
        });

        if (!hasCenteredOnUserRef.current) {
          hasCenteredOnUserRef.current = true;
          moveMap(pos.latitude, pos.longitude, 15.5);
        }

        void circleService.publishLocation({
          userId: latestUser.userId,
          name: latestUser.fullName,
          groupId: latestUser.activeCircleId,
          phoneNumber: latestUser.phoneNumber,
          roleLabel: 'Saya · Lokasi Aktif',
          areaLabel: 'Lokasi GPS Terkini',
          avatarPath: latestUser.avatarPath,
          avatarColorHex: '#0F172A',
          latitude: pos.latitude,
          longitude: pos.longitude,
          accuracy: pos.accuracy,
          speedMps: pos.speed,
          batteryLevel: snapshot.batteryLevel,
          isCharging: snapshot.isCharging,
          isSharingEnabled: latestUser.preferences.shareLocation24x7,
          isEmergency: isIncidentActive(circleService.currentIncident),
          updatedAt: new Date().toISOString(),
        });
      },
      onError: (err) => {
        setGpsError(err);
      },
    });
  }, [moveMap]);

  const centerOnUserLocation = useCallback(async () => {
    const res = await locationTrackerService.getCurrentPositionWithResult();
    if (!res.ok) {
      setGpsError(res.error);
      if (hasRealGpsFix) {
        moveMap(currentLatRef.current, currentLngRef.current, 15.5);
      }
      return;
    }

    const pos = res.position;
    const latestUser = authService.currentUser ?? userProfileRef.current;
    permissionGrantedRef.current = true;
    setCurrentLat(pos.latitude);
    setCurrentLng(pos.longitude);
    setGpsError(null);
    setHasRealGpsFix(true);
    hasCenteredOnUserRef.current = true;

    circleService.anchorCircleToCurrentLocation({
      latitude: pos.latitude,
      longitude: pos.longitude,
      selfName: latestUser.fullName,
      selfAvatarPath: latestUser.avatarPath,
    });
    const bat = await locationTrackerService.readBatteryStatus();
    void circleService.publishLocation({
      userId: latestUser.userId,
      name: latestUser.fullName,
      groupId: latestUser.activeCircleId,
      phoneNumber: latestUser.phoneNumber,
      roleLabel: 'Saya · Lokasi Aktif',
      areaLabel: 'Lokasi GPS Terkini',
      avatarPath: latestUser.avatarPath,
      avatarColorHex: '#0F172A',
      latitude: pos.latitude,
      longitude: pos.longitude,
      accuracy: pos.accuracy,
      speedMps: pos.speed,
      batteryLevel: bat.level,
      isCharging: bat.isCharging,
      isSharingEnabled: latestUser.preferences.shareLocation24x7,
      isEmergency: isIncidentActive(circleService.currentIncident),
      updatedAt: new Date().toISOString(),
    });
    moveMap(pos.latitude, pos.longitude, 15.5);
  }, [hasRealGpsFix, moveMap]);

  const requestAndStartGps = useCallback(async () => {
    const perm = await locationTrackerService.getPermissionState();
    if (perm === 'unsupported') {
      permissionGrantedRef.current = false;
      setGpsError({
        kind: 'unsupported',
        title: 'GPS tidak tersedia di browser ini',
        message: 'Gunakan browser modern dengan dukungan Geolocation API.',
      });
      return;
    }

    const res = await locationTrackerService.getCurrentPositionWithResult();
    if (!res.ok) {
      permissionGrantedRef.current = res.error.kind !== 'denied';
      setGpsError(res.error);
      if (res.error.kind === 'denied') return;
    } else {
      permissionGrantedRef.current = true;
      setGpsError(null);
      setHasRealGpsFix(true);
      const pos = res.position;
      const latestUser = authService.currentUser ?? userProfileRef.current;
      setCurrentLat(pos.latitude);
      setCurrentLng(pos.longitude);
      hasCenteredOnUserRef.current = true;
      circleService.anchorCircleToCurrentLocation({
        latitude: pos.latitude,
        longitude: pos.longitude,
        selfName: latestUser.fullName,
        selfAvatarPath: latestUser.avatarPath,
      });
      const bat = await locationTrackerService.readBatteryStatus();
      void circleService.publishLocation({
        userId: latestUser.userId,
        name: latestUser.fullName,
        groupId: latestUser.activeCircleId,
        phoneNumber: latestUser.phoneNumber,
        roleLabel: 'Saya · Lokasi Aktif',
        areaLabel: 'Lokasi GPS Terkini',
        avatarPath: latestUser.avatarPath,
        avatarColorHex: '#0F172A',
        latitude: pos.latitude,
        longitude: pos.longitude,
        accuracy: pos.accuracy,
        speedMps: pos.speed,
        batteryLevel: bat.level,
        isCharging: bat.isCharging,
        isSharingEnabled: latestUser.preferences.shareLocation24x7,
        isEmergency: isIncidentActive(circleService.currentIncident),
        updatedAt: new Date().toISOString(),
      });
      moveMap(pos.latitude, pos.longitude, 15.5);
    }

    await bindLocationStream();
  }, [bindLocationStream, moveMap]);

  useEffect(() => {
    fallDetectionService.configure({
      enabled: userProfile.preferences.fallDetectionEnabled,
      sensitivityG: userProfile.preferences.fallSensitivityG,
    });

    // Sinkronkan ke layanan native agar benturan tetap terdeteksi saat
    // aplikasi ditutup (bukan hanya ketika WebView aktif).
    void nativeBridge
      .setFallDetection({
        enabled: userProfile.preferences.fallDetectionEnabled,
        sensitivityG: userProfile.preferences.fallSensitivityG,
      })
      .catch((error) => {
        console.warn(
          '[BantuWarga] Gagal menyinkronkan deteksi benturan native:',
          error,
        );
      });
  }, [
    userProfile.preferences.fallDetectionEnabled,
    userProfile.preferences.fallSensitivityG,
  ]);

  // Benturan yang terdeteksi saat aplikasi tertutup / di latar belakang.
  // Android: event dari Foreground Service. iOS memakai jalur yang sama lewat
  // `fallDetectionService` (CMMotionManager + consumePendingImpact).
  useEffect(() => {
    if (!nativeBridge.isAndroidNative()) return;

    let cancelled = false;
    let removeListener: (() => void) | null = null;

    const handleImpact = () => {
      if (cancelled) return;
      vibrate('impact');
      triggerSosCountdown(SosTriggerSource.fallDetector);
    };

    const consumePending = async () => {
      try {
        const pending = await nativeBridge.consumePendingImpact();
        if (pending.detected && pending.ageMs >= 0 && pending.ageMs < 120_000) {
          handleImpact();
        }
      } catch (error) {
        console.warn('[BantuWarga] Gagal memeriksa benturan tertunda:', error);
      }
    };

    void consumePending();
    void nativeBridge
      .addImpactListener(() => handleImpact())
      .then((remove) => {
        if (cancelled) {
          remove?.();
        } else {
          removeListener = remove;
        }
      })
      .catch((error) => {
        console.warn('[BantuWarga] Gagal mendengarkan benturan native:', error);
      });

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') void consumePending();
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      cancelled = true;
      removeListener?.();
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [triggerSosCountdown]);

  useEffect(() => {
    const unsubBattery = batteryStatusService.subscribe((battery) => {
      circleService.updateSelfBattery({
        level: battery.level,
        isCharging: battery.isCharging,
      });
    });

    fallDetectionService.startListening(
      () => {
        setMediumImpactBanner(false);
        triggerSosCountdown(SosTriggerSource.fallDetector);
      },
      (level) => {
        if (level === 'sedang') {
          setMediumImpactBanner(true);
        }
      },
    );

    void requestAndStartGps();

    return () => {
      unsubBattery();
      // Jika pengguna mengaktifkan berbagi lokasi 24/7, biarkan Foreground
      // Service tetap hidup agar posisi terus terkirim walau aplikasi ditutup.
      locationTrackerService.stopTracking({
        keepNativeRunning:
          userProfileRef.current.preferences.shareLocation24x7 === true,
      });
      fallDetectionService.dispose();
    };
  }, [requestAndStartGps, triggerSosCountdown]);

  const openInlineMemberHistory = async (member: MemberLocation) => {
    const pts = await circleService.getLocationHistory({
      userId: member.userId,
      withinMs: historyRangeMs,
    });
    setHistoryMember(member);
    setHistoryPoints(pts);
    moveMap(member.latitude, member.longitude, 15.5);
  };

  const changeHistoryRange = async (nextRangeMs: number) => {
    if (!historyMember) return;
    const pts = await circleService.getLocationHistory({
      userId: historyMember.userId,
      withinMs: nextRangeMs,
    });
    setHistoryRangeMs(nextRangeMs);
    setHistoryPoints(pts);
  };

  const lowBatteryMembers = useMemo(
    () => getLowBatteryMembers(members, userProfile.userId),
    [members, userProfile.userId],
  );

  const facilitiesWithDistance = useMemo(
    () =>
      computeFacilityDistances(EMERGENCY_FACILITIES, currentLat, currentLng),
    [currentLat, currentLng],
  );

  const beaconsWithDistance = useMemo(
    () => computeBeaconsWithDistance(activeSosBeacons, currentLat, currentLng),
    [activeSosBeacons, currentLat, currentLng],
  );

  const nearbySosBeacons = useMemo(
    () =>
      findNearbyActiveSosBeacons({
        beacons: activeSosBeacons,
        originLat: currentLat,
        originLng: currentLng,
        selfUserId: userProfile.userId,
      }),
    [activeSosBeacons, currentLat, currentLng, userProfile.userId],
  );

  const isAlertSoundMutedRef = useRef(isAlertSoundMuted);
  isAlertSoundMutedRef.current = isAlertSoundMuted;

  useEffect(() => {
    let newestUnalerted: (typeof nearbySosBeacons)[number] | null = null;
    for (const beacon of nearbySosBeacons) {
      if (!alertedSosIdsRef.current.has(beacon.sosId)) {
        alertedSosIdsRef.current.add(beacon.sosId);
        if (!newestUnalerted) {
          newestUnalerted = beacon;
        }
      }
    }
    if (
      newestUnalerted &&
      userProfile.preferences.optInCommunity300mAlert
    ) {
      triggerEmergencyAlertFeedback({
        muted: isAlertSoundMutedRef.current,
        victimName: newestUnalerted.medicalCard?.fullName,
        distanceMeters: newestUnalerted.distanceMeters,
      });

      const distanceText = `${Math.max(
        1,
        Math.round(newestUnalerted.distanceMeters),
      )} m`;
      const victimLabel =
        newestUnalerted.medicalCard?.fullName?.trim() || 'Warga BantuWarga';
      void notificationService.notify({
        kind: 'community-300m',
        title: `Warga Butuh Bantuan (${distanceText})`,
        body: `${victimLabel} memicu SOS di radius ${distanceText}. Ketuk untuk melihat lokasi & Medical ID.`,
        dedupeKey: `community-300m:${newestUnalerted.sosId}`,
        dedupeWindowMs: 5 * 60_000,
        extra: { sosId: newestUnalerted.sosId },
      });
    }
  }, [nearbySosBeacons, userProfile.preferences.optInCommunity300mAlert]);

  const handleToggleAlertMute = useCallback(() => {
    setIsAlertSoundMuted((prev) => {
      const next = !prev;
      saveAlertSoundMuted(next);
      return next;
    });
  }, []);

  const handleRequestNotifPermission = useCallback(async () => {
    const state = await notificationService.requestPermission();
    setNotifPermission(toUiPermissionState(state));
  }, []);

  useEffect(() => {
    let cancelled = false;
    void notificationService.getPermissionState().then((state) => {
      if (cancelled) return;
      setNotifPermission(toUiPermissionState(state));

      // Di Android 13+, minta izin sekali saat aplikasi mulai agar peringatan
      // darurat bisa tampil walau layar sedang mati.
      if (state === 'prompt' && Capacitor.isNativePlatform()) {
        void notificationService.ensurePermission().then((next) => {
          if (cancelled) return;
          setNotifPermission(toUiPermissionState(next));
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useCircleNotifications({
    selfUserId: userProfile.userId,
    members,
    activeIncident,
    enabled:
      notifPermission !== 'denied' && notifPermission !== 'unsupported',
  });

  const selectedActiveSos = useMemo(
    () =>
      selectedActiveSosId
        ? beaconsWithDistance.find((b) => b.sosId === selectedActiveSosId) ?? null
        : null,
    [beaconsWithDistance, selectedActiveSosId],
  );

  const nearestNearbySos = nearbySosBeacons[0] ?? null;

  const hasActiveCircle =
    userProfile.circles.length > 0 && Boolean(userProfile.activeCircleId);

  /** Saat alur SOS aktif, semua lapisan panduan disembunyikan. */
  const isSosOverlayOpen =
    countdownSource !== null ||
    (activeIncident !== null && isIncidentActive(activeIncident));

  const activeCircle =
    userProfile.circles.find(
      (c) => c.circleId === userProfile.activeCircleId,
    ) ?? userProfile.circles[0] ?? null;

  const showCommunityAlert =
    communityAlert !== null &&
    userProfile.preferences.optInCommunity300mAlert &&
    nearestNearbySos === null;

  return (
    <div className="h-screen w-full flex flex-col bg-slate-50 dark:bg-slate-950 overflow-hidden transition-colors">
      <main ref={mainRef} className="flex-1 min-h-0 relative">
        {selectedTabIndex === 0 && !hasActiveCircle && (
          <div className="w-full h-full flex flex-col">
            {nearestNearbySos && (
              <div className="px-3 pt-3 max-w-2xl w-full mx-auto shrink-0">
                <div
                  role="alert"
                  aria-live="assertive"
                  className="p-3.5 rounded-2xl bg-red-600 text-white shadow-xl border border-red-400/70 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <AlertTriangle className="w-5 h-5 text-white shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-black tracking-tight leading-snug tabular-nums">
                          Warga Butuh Bantuan di Sekitar Anda •{' '}
                          {Math.max(
                            1,
                            Math.round(nearestNearbySos.distanceMeters),
                          )}{' '}
                          m
                        </p>
                        <p className="text-xs text-red-100 truncate mt-0.5">
                          {nearestNearbySos.medicalCard?.fullName ||
                            'Warga BantuWarga'}
                          {nearestNearbySos.medicalCard?.bloodType
                            ? ` · Gol. Darah ${nearestNearbySos.medicalCard.bloodType}`
                            : ''}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={handleToggleAlertMute}
                      aria-label={
                        isAlertSoundMuted
                          ? 'Bunyikan suara alert SOS'
                          : 'Bisukan suara alert SOS'
                      }
                      className="min-h-[36px] min-w-[36px] rounded-xl bg-red-700/80 hover:bg-red-800 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      {isAlertSoundMuted ? (
                        <VolumeX className="w-4 h-4" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedActiveSosId(nearestNearbySos.sosId)
                      }
                      className="min-h-[44px] px-3 rounded-xl bg-white text-red-700 hover:bg-red-50 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <AlertOctagon className="w-4 h-4 shrink-0" />
                      Buka Medical ID
                    </button>

                    <a
                      href={buildFacilityDirectionsUrl(
                        nearestNearbySos.latitude,
                        nearestNearbySos.longitude,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-xs"
                    >
                      <Navigation className="w-4 h-4 shrink-0" />
                      Direct Me There
                    </a>
                  </div>

                  <SosViewerQuickCalls
                    originLat={nearestNearbySos.latitude}
                    originLng={nearestNearbySos.longitude}
                    hasGpsFix={hasRealGpsFix}
                    compact
                  />
                </div>
              </div>
            )}

            <div className="flex-1 min-h-0">
              <CircleSetupView onCircleReady={() => setSelectedTabIndex(0)} />
            </div>
          </div>
        )}

        {selectedTabIndex === 0 && hasActiveCircle && (
          <div className="w-full h-full relative">
            <CircleLeafletMap
              centerLat={currentLat}
              centerLng={currentLng}
              isDark={isDark}
              currentUserId={userProfile.userId}
              flyToTarget={flyToTarget}
              members={members}
              historyMember={historyMember}
              historyPoints={historyPoints}
              onSelectMember={handleSelectMember}
              facilities={facilitiesWithDistance}
              showFacilities={showFacilitiesLayer}
              activeSosBeacons={beaconsWithDistance}
              onSelectActiveSos={(beacon) => {
                setSelectedActiveSosId(beacon.sosId);
                moveMap(beacon.latitude, beacon.longitude, 16);
              }}
              onSelectMemberCluster={(cluster) => setClusterMembers(cluster)}
              communityRadiusMeters={COMMUNITY_ALERT_RADIUS_METERS}
            />

            {/* Top Floating Bar */}
            <div className="absolute top-3 left-3 right-3 z-20 pointer-events-none flex flex-col gap-2 max-w-2xl mx-auto">
              <div className="flex items-center gap-2 pointer-events-auto">
                <button
                  type="button"
                  onPointerDown={handleCirclePointerDown}
                  onPointerMove={handleCirclePointerMove}
                  onPointerUp={handleCirclePointerEnd}
                  onPointerCancel={handleCirclePointerEnd}
                  onClick={(event) => {
                    if (suppressCircleClickRef.current) {
                      suppressCircleClickRef.current = false;
                      event.preventDefault();
                      return;
                    }
                    setShowCircleSwitcherSheet(true);
                  }}
                  title="Geser kiri/kanan untuk ganti Circle · geser ke bawah untuk daftar"
                  aria-label={`Circle aktif ${userProfile.activeCircleName}. Geser kiri atau kanan untuk berganti Circle, geser ke bawah untuk membuka daftar.`}
                  className={`flex-1 min-w-0 bg-white dark:bg-slate-900 rounded-xl shadow-md px-3.5 py-2.5 flex items-center gap-2 cursor-pointer border touch-none select-none ${
                    isCircleSwiping
                      ? 'bg-slate-50 dark:bg-slate-800 border-red-300 dark:border-red-800'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800 border-slate-200/80 dark:border-slate-700'
                  }`}
                >
                  <Users className="w-5 h-5 text-slate-900 dark:text-slate-100 shrink-0" />
                  <span className="flex-1 text-left text-sm font-bold text-slate-900 dark:text-white truncate">
                    {userProfile.activeCircleName}
                  </span>
                  <ChevronDown className="w-4 h-4 text-slate-600 dark:text-slate-300 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => setShowFacilitiesLayer((v) => !v)}
                  title={
                    showFacilitiesLayer
                      ? 'Sembunyikan pin IGD & Damkar'
                      : 'Tampilkan pin IGD & Damkar'
                  }
                  aria-label={
                    showFacilitiesLayer
                      ? 'Sembunyikan pin IGD dan Damkar di peta'
                      : 'Tampilkan pin IGD dan Damkar di peta'
                  }
                  aria-pressed={showFacilitiesLayer}
                  className={`w-10 h-10 rounded-xl shadow-md flex items-center justify-center cursor-pointer border shrink-0 transition ${
                    showFacilitiesLayer
                      ? 'bg-red-600 hover:bg-red-700 text-white border-red-600'
                      : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 border-slate-200/80 dark:border-slate-700'
                  }`}
                >
                  <Cross className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => setShowFacilitiesDrawer(true)}
                  title="Fasilitas Darurat Terdekat"
                  aria-label="Buka daftar fasilitas darurat terdekat"
                  className="h-10 px-2.5 sm:px-3 bg-white dark:bg-slate-900 rounded-xl shadow-md flex items-center justify-center gap-1.5 text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer border border-slate-200/80 dark:border-slate-700 shrink-0 text-xs font-bold"
                >
                  <ListFilter className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">IGD &amp; Damkar</span>
                </button>

                <button
                  type="button"
                  onClick={() => void centerOnUserLocation()}
                  title="Pusatkan ke Lokasi Saya"
                  aria-label="Pusatkan ke Lokasi Saya"
                  className="w-10 h-10 bg-white dark:bg-slate-900 rounded-xl shadow-md flex items-center justify-center text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer border border-slate-200/80 dark:border-slate-700 shrink-0"
                >
                  <Crosshair className="w-5 h-5" />
                </button>

                <button
                  type="button"
                  onClick={() => setQuickHelpPage('circle-map')}
                  title="Cara pakai halaman ini"
                  aria-label="Buka bantuan cara pakai halaman ini"
                  className="w-10 h-10 bg-white dark:bg-slate-900 rounded-xl shadow-md flex items-center justify-center text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer border border-slate-200/80 dark:border-slate-700 shrink-0"
                >
                  <HelpCircle className="w-5 h-5" />
                </button>
              </div>

              {nearestNearbySos && (
                <div
                  role="alert"
                  aria-live="assertive"
                  className="pointer-events-auto p-3.5 rounded-2xl bg-red-600 text-white shadow-xl border border-red-400/70 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <AlertTriangle className="w-5 h-5 text-white shrink-0 mt-0.5" />
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-black tracking-tight leading-snug tabular-nums">
                          Warga Butuh Bantuan di Sekitar Anda •{' '}
                          {Math.max(1, Math.round(nearestNearbySos.distanceMeters))}{' '}
                          m
                        </p>
                        <p className="text-xs text-red-100 truncate mt-0.5">
                          {nearestNearbySos.medicalCard?.fullName ||
                            'Warga BantuWarga'}
                          {nearestNearbySos.medicalCard?.bloodType
                            ? ` · Gol. Darah ${nearestNearbySos.medicalCard.bloodType}`
                            : ''}
                          {nearbySosBeacons.length > 1
                            ? ` · +${nearbySosBeacons.length - 1} titik SOS lainnya`
                            : ''}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {notifPermission === 'default' && (
                        <button
                          type="button"
                          onClick={() => void handleRequestNotifPermission()}
                          title="Aktifkan notifikasi sistem"
                          aria-label="Aktifkan notifikasi sistem"
                          className="min-h-[36px] px-2.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Bell className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Notif</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleToggleAlertMute}
                        title={
                          isAlertSoundMuted
                            ? 'Bunyikan suara alert SOS'
                            : 'Bisukan suara alert SOS'
                        }
                        aria-label={
                          isAlertSoundMuted
                            ? 'Bunyikan suara alert SOS'
                            : 'Bisukan suara alert SOS'
                        }
                        className="min-h-[36px] min-w-[36px] rounded-xl bg-red-700/80 hover:bg-red-800 flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        {isAlertSoundMuted ? (
                          <VolumeX className="w-4 h-4" />
                        ) : (
                          <Volume2 className="w-4 h-4" />
                        )}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedActiveSosId(nearestNearbySos.sosId);
                        moveMap(
                          nearestNearbySos.latitude,
                          nearestNearbySos.longitude,
                          16,
                        );
                      }}
                      className="min-h-[44px] px-3 rounded-xl bg-white text-red-700 hover:bg-red-50 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      <AlertOctagon className="w-4 h-4 shrink-0" />
                      Buka Medical ID
                    </button>

                    <a
                      href={buildFacilityDirectionsUrl(
                        nearestNearbySos.latitude,
                        nearestNearbySos.longitude,
                      )}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[44px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-xs"
                    >
                      <Navigation className="w-4 h-4 shrink-0" />
                      Direct Me There
                    </a>
                  </div>

                  <SosViewerQuickCalls
                    originLat={nearestNearbySos.latitude}
                    originLng={nearestNearbySos.longitude}
                    hasGpsFix={hasRealGpsFix}
                    compact
                  />
                </div>
              )}

              {mediumImpactBanner && (
                <div
                  role="status"
                  aria-live="polite"
                  className="pointer-events-auto p-3 rounded-xl bg-amber-50 dark:bg-amber-950/95 border border-amber-400 dark:border-amber-700 shadow-md flex items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-amber-900 dark:text-amber-200">
                      Benturan Sedang Terdeteksi
                    </p>
                    <p className="text-[11px] text-amber-800 dark:text-amber-300 mt-0.5">
                      Hentakan kuat terdeteksi pada perangkat. Pastikan kondisi Anda aman.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setMediumImpactBanner(false);
                        triggerSosCountdown(SosTriggerSource.fallDetector);
                      }}
                      className="min-h-[36px] px-3 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                    >
                      Butuh SOS
                    </button>
                    <button
                      type="button"
                      onClick={() => setMediumImpactBanner(false)}
                      className="min-h-[36px] px-3 rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-slate-900 text-amber-900 dark:text-amber-200 text-xs font-semibold cursor-pointer"
                    >
                      Saya Aman
                    </button>
                  </div>
                </div>
              )}

              {quotaBanner && (
                <div className="pointer-events-auto p-2.5 rounded-xl bg-red-50 dark:bg-red-950/80 border border-red-200 dark:border-red-800 text-xs font-semibold text-red-800 dark:text-red-200 shadow-xs">
                  {quotaBanner}
                </div>
              )}

              {gpsError && (
                <div
                  role="alert"
                  className="pointer-events-auto p-3 rounded-xl bg-amber-50 dark:bg-amber-950/95 border border-amber-300 dark:border-amber-700 text-xs text-amber-950 dark:text-amber-100 shadow-md flex items-start justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <p className="font-extrabold">{gpsError.title}</p>
                    <p className="mt-0.5 leading-snug opacity-90">
                      {gpsError.message}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void requestAndStartGps()}
                    className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold shrink-0 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    Aktifkan GPS
                  </button>
                </div>
              )}

              {lowBatteryMembers.length > 0 && (
                <div
                  role="status"
                  aria-live="polite"
                  className="pointer-events-auto w-full px-3 py-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/95 border border-amber-500/90 dark:border-amber-600 shadow-md flex items-center gap-2.5"
                >
                  <BatteryWarning className="w-5 h-5 text-amber-700 dark:text-amber-400 shrink-0" />
                  <button
                    type="button"
                    onClick={() => {
                      const target = lowBatteryMembers[0];
                      moveMap(target.latitude, target.longitude, 16);
                      setDetailMember(target);
                    }}
                    className="flex-1 min-w-0 text-left cursor-pointer group"
                  >
                    <p className="text-xs font-extrabold text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                      <span>Battery Low (&lt;15%)</span>
                      {lowBatteryMembers.length > 1 && (
                        <span className="px-1.5 py-0.5 rounded bg-amber-200/80 dark:bg-amber-900 text-[10px] font-bold">
                          {lowBatteryMembers.length} anggota
                        </span>
                      )}
                    </p>
                    <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 truncate mt-0.5">
                      {lowBatteryMembers
                        .map(
                          (m) =>
                            `${formatMemberDisplayName(m, userProfile.userId)} (${formatBatteryBadgeText(m.batteryLevel, m.isCharging)})`,
                        )
                        .join(', ')}
                    </p>
                  </button>
                  <ChevronRight className="w-4 h-4 text-amber-700 dark:text-amber-400 shrink-0" />
                </div>
              )}

              {historyMember && (
                <div className="pointer-events-auto p-2.5 rounded-xl bg-white dark:bg-slate-900 shadow-md border border-slate-200 dark:border-slate-700 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-bold text-slate-900 dark:text-white truncate">
                      Histori{' '}
                      {formatMemberDisplayName(
                        historyMember,
                        userProfile.userId,
                      )}{' '}
                      ({historyPoints.length} titik)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setHistoryMember(null);
                        setHistoryPoints([]);
                      }}
                      className="text-xs font-semibold text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white px-2 py-1 cursor-pointer"
                    >
                      Tutup Histori
                    </button>
                  </div>
                  <div className="grid grid-cols-3 rounded-full border border-slate-300 dark:border-slate-700 overflow-hidden text-xs font-semibold">
                    {[
                      { label: '1 Jam', ms: 1 * HOUR_MS },
                      { label: '6 Jam', ms: 6 * HOUR_MS },
                      { label: '24 Jam', ms: 24 * HOUR_MS },
                    ].map((seg) => {
                      const active = historyRangeMs === seg.ms;
                      return (
                        <button
                          key={seg.label}
                          type="button"
                          onClick={() => void changeHistoryRange(seg.ms)}
                          className={`py-1.5 cursor-pointer transition ${
                            active
                              ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                          }`}
                        >
                          {seg.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Community 300m Alert Card (fallback) */}
            {showCommunityAlert && communityAlert && (
              <div
                className="absolute left-3 right-3 z-20 max-w-2xl mx-auto"
                style={{
                  bottom: `${sheetHeight + 16}px`,
                  transition: isSheetDragging
                    ? 'none'
                    : 'bottom 220ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                <div className="p-3.5 bg-red-600 text-white rounded-[14px] shadow-xl border border-red-400/70 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <AlertTriangle className="w-5 h-5 text-white shrink-0" />
                      <h4 className="text-sm font-extrabold truncate tabular-nums">
                        Warga Butuh Bantuan di Sekitar Anda •{' '}
                        {Math.max(1, Math.round(communityAlert.distanceMeters))}{' '}
                        m
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={handleToggleAlertMute}
                      aria-label={
                        isAlertSoundMuted
                          ? 'Bunyikan suara alert SOS'
                          : 'Bisukan suara alert SOS'
                      }
                      className="min-h-[36px] min-w-[36px] rounded-xl bg-red-700/80 hover:bg-red-800 flex items-center justify-center shrink-0 cursor-pointer"
                    >
                      {isAlertSoundMuted ? (
                        <VolumeX className="w-4 h-4" />
                      ) : (
                        <Volume2 className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  <p className="text-xs text-red-100">
                    {communityAlert.victimName} · {communityAlert.areaHint}
                  </p>

                  <div className="p-2.5 rounded-lg bg-red-700/70 border border-red-400/40 text-xs text-red-50 leading-relaxed">
                    {COMMUNITY_SAFETY_CAUTION_NOTE}
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      void circleService.respondToCommunityAlert(
                        CommunityAlertResponse.directedViaMaps,
                      );
                      ExternalActionService.launchGoogleMapsDirectMe(
                        communityAlert.latitude,
                        communityAlert.longitude,
                      );
                    }}
                    className="w-full min-h-[44px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Navigation className="w-4 h-4" />
                    Direct Me There
                  </button>

                  <SosViewerQuickCalls
                    originLat={communityAlert.latitude}
                    originLng={communityAlert.longitude}
                    hasGpsFix={hasRealGpsFix}
                    compact
                  />
                </div>
              </div>
            )}

            {/* Floating Add Member FAB */}
            <button
              type="button"
              title="Tambah Anggota ke Circle"
              aria-label="Tambah Anggota ke Circle"
              onClick={() => setShowAddPersonSheet(true)}
              className="absolute right-4 z-20 w-13 h-13 rounded-2xl bg-slate-900 dark:bg-slate-900 hover:bg-slate-800 dark:hover:bg-slate-800 text-white dark:text-slate-100 border border-transparent dark:border-slate-700 shadow-lg flex items-center justify-center cursor-pointer"
              style={{
                bottom: `${sheetHeight + 16}px`,
                transition: isSheetDragging
                  ? 'none'
                  : 'bottom 220ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <Plus className="w-6 h-6" />
            </button>

            {/* Bottom Member Sheet */}
            <div
              className="absolute bottom-0 left-0 right-0 z-20 bg-white dark:bg-slate-900 border-t border-slate-200/70 dark:border-slate-800 rounded-t-[22px] shadow-[0_-4px_20px_rgba(15,23,42,0.12)] flex flex-col"
              style={{
                height: `${sheetHeight}px`,
                transition: isSheetDragging
                  ? 'none'
                  : 'height 220ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <button
                type="button"
                onPointerDown={handleSheetDragStart}
                onPointerMove={handleSheetDragMove}
                onPointerUp={handleSheetDragEnd}
                onPointerCancel={handleSheetDragEnd}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    toggleSheetSize();
                  }
                }}
                className="w-full pt-3 pb-2 flex flex-col items-center cursor-grab active:cursor-grabbing touch-none shrink-0"
                aria-label={
                  isSheetExpanded
                    ? 'Tarik ke bawah untuk memperkecil daftar anggota, atau tekan untuk melipat'
                    : 'Tarik ke atas untuk memperbesar daftar anggota, atau tekan untuk membuka'
                }
              >
                <span
                  className={`w-10 rounded-full transition-colors ${
                    isSheetDragging
                      ? 'h-1.5 bg-slate-500 dark:bg-slate-400'
                      : 'h-1 bg-slate-300 dark:bg-slate-700'
                  }`}
                />
              </button>

              <div className="px-4 pb-2 flex items-center justify-between gap-2 shrink-0 max-w-2xl w-full mx-auto">
                <div className="flex items-center gap-1.5 min-w-0">
                  <h3 className="text-[17px] font-extrabold text-slate-900 dark:text-white truncate">
                    {userProfile.activeCircleName}
                  </h3>
                  <button
                    type="button"
                    onClick={toggleSheetSize}
                    className="p-1 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-white cursor-pointer"
                    aria-label="Toggle ukuran panel"
                  >
                    {isSheetExpanded ? (
                      <ChevronDown className="w-4 h-4" />
                    ) : (
                      <ChevronUp className="w-4 h-4" />
                    )}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setShowAddPersonSheet(true)}
                  className="px-3.5 py-1.5 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  Add a person
                </button>
              </div>

              <div className="bw-member-sheet-scroll flex-1 overflow-y-auto px-4 pb-4 max-w-2xl w-full mx-auto divide-y divide-slate-100 dark:divide-slate-800">
                {members.map((m) => {
                  const lowBat = isMemberLowBattery(m);
                  const displayName = formatMemberDisplayName(
                    m,
                    userProfile.userId,
                  );
                  return (
                    <button
                      key={m.userId}
                      type="button"
                      onClick={() => {
                        moveMap(m.latitude, m.longitude, 16);
                        setDetailMember(m);
                      }}
                      className="w-full py-2.5 flex items-center gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 rounded-xl px-1 cursor-pointer transition"
                    >
                      <div className="flex flex-col items-center shrink-0">
                        <MemberAvatar member={m} sizePx={44} />
                        <span
                          className={`mt-1 text-[11px] font-extrabold ${
                            lowBat
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          {formatBatteryBadgeText(m.batteryLevel, m.isCharging)}
                        </span>
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                            {displayName}
                          </p>
                        </div>
                        <p
                          className={`text-xs truncate mt-0.5 ${
                            lowBat
                              ? 'text-amber-700 dark:text-amber-400'
                              : 'text-slate-500 dark:text-slate-400'
                          }`}
                        >
                          {m.areaLabel} · Diperbarui{' '}
                          {formatClockHHMM(m.updatedAt)}
                        </p>
                      </div>

                      <ChevronRight className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
                    </button>
                  );
                })}
                {members.length <= 1 && (
                  <div className="py-3 px-1 text-xs text-slate-500 dark:text-slate-400">
                    Bagikan kode undangan{' '}
                    <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                      {activeCircle?.inviteCode}
                    </span>{' '}
                    ke keluarga/kerabat agar posisi mereka ikut tampil real-time di Circle ini.
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {selectedTabIndex === 1 && (
          <EmergencyDirectoryScreen
            userProfile={userProfile}
            activeIncident={activeIncident}
            currentLatitude={currentLat}
            currentLongitude={currentLng}
            onTriggerOneTapSos={() =>
              triggerSosCountdown(SosTriggerSource.inAppButton)
            }
            onHoldActivateSos={() =>
              void activateSosImmediately(SosTriggerSource.inAppButton)
            }
            onStopSos={() => void stopActiveSos()}
            onOpenWhatsappSettings={openWhatsappSettings}
            onOpenQuickHelp={() => setQuickHelpPage('sos')}
          />
        )}

        {selectedTabIndex === 2 && (
          <ProfileMedicalIdScreen
            userProfile={userProfile}
            activeIncident={activeIncident}
            currentLatitude={currentLat}
            currentLongitude={currentLng}
            focusWhatsappSectionNonce={waSettingsScrollNonce}
            onLeftLastCircle={() => setSelectedTabIndex(0)}
            onOpenQuickHelp={() => setQuickHelpPage('profile')}
            onOpenGuide={() => setIsGuideOpen(true)}
            onEnableAllPermissions={() => permissionWizard.start()}
            onReplayTour={() => {
              setIsGuideOpen(false);
              tour.start();
            }}
          />
        )}
      </main>

      {/* Bottom Navigation Bar */}
      <nav className="h-16 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 flex items-center justify-around px-2 shrink-0 z-30">
        <button
          type="button"
          onClick={() => setSelectedTabIndex(0)}
          className={`flex flex-col items-center justify-center gap-0.5 px-6 py-1.5 rounded-xl cursor-pointer transition ${
            selectedTabIndex === 0
              ? 'text-slate-900 dark:text-white font-bold'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <Users className="w-5 h-5" />
          <span className="text-xs">Circle</span>
        </button>

        <button
          type="button"
          onClick={() => setSelectedTabIndex(1)}
          className={`flex flex-col items-center justify-center gap-0.5 px-6 py-1.5 rounded-xl cursor-pointer transition text-red-600 dark:text-red-400 ${
            selectedTabIndex === 1
              ? 'font-bold bg-red-50 dark:bg-red-950/60'
              : 'hover:bg-red-50/50 dark:hover:bg-red-950/30'
          }`}
        >
          <AlertOctagon className="w-5 h-5 text-red-600 dark:text-red-400" />
          <span className="text-xs text-red-600 dark:text-red-400">SOS</span>
        </button>

        <button
          type="button"
          onClick={() => setSelectedTabIndex(2)}
          className={`flex flex-col items-center justify-center gap-0.5 px-6 py-1.5 rounded-xl cursor-pointer transition ${
            selectedTabIndex === 2
              ? 'text-slate-900 dark:text-white font-bold'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200'
          }`}
        >
          <Settings className="w-5 h-5" />
          <span className="text-xs">Setting</span>
        </button>
      </nav>

      {/* Modal: Invite Real Member */}
      {showAddPersonSheet && (
        <div
          className="fixed inset-0 z-40 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowAddPersonSheet(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-person-title"
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 max-h-[85vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3
                id="add-person-title"
                className="text-lg font-extrabold text-slate-900 dark:text-white"
              >
                Undang ke {activeCircle?.name ?? userProfile.activeCircleName}
              </h3>
              <button
                type="button"
                aria-label="Tutup tambah anggota"
                onClick={() => setShowAddPersonSheet(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-2.5">
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Kirimkan kode undangan di bawah kepada keluarga atau teman agar
                mereka masuk ke Circle ini melalui menu{' '}
                <strong>Gabung via Kode Undangan</strong>:
              </p>
              <div className="flex items-center justify-between gap-2 bg-white dark:bg-slate-900 px-3 py-2.5 rounded-lg border border-slate-200 dark:border-slate-700">
                <span className="font-mono text-base font-extrabold tracking-wider text-slate-900 dark:text-white">
                  {activeCircle?.inviteCode ?? '-'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const code = activeCircle?.inviteCode ?? '';
                    void navigator.clipboard?.writeText(code);
                    setCopiedInviteNotice(true);
                    window.setTimeout(() => setCopiedInviteNotice(false), 2000);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-xs font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedInviteNotice ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      Tersalin
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Salin Kode
                    </>
                  )}
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  const code = activeCircle?.inviteCode ?? '';
                  const circleName =
                    activeCircle?.name ?? userProfile.activeCircleName;
                  const text = `Gabung ke Circle "${circleName}" di BantuWarga pakai kode undangan: ${code} — ${window.location.origin}`;
                  if (navigator.share) {
                    void navigator.share({
                      title: 'Undangan Circle BantuWarga',
                      text,
                    }).catch(() => {});
                  } else {
                    void navigator.clipboard?.writeText(text);
                    setCopiedInviteNotice(true);
                    window.setTimeout(() => setCopiedInviteNotice(false), 2000);
                  }
                }}
                className="w-full h-11 rounded-full bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Share2 className="w-4 h-4" />
                Bagikan Undangan Circle
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dropdown Circle dari atas (bukan bottom sheet): muncul di bawah tombol
          Circle kiri-atas, tidak menutupi seluruh layar, dan langsung tertutup
          saat area di luar dropdown diketuk (click-outside). */}
      {showCircleSwitcherSheet && (
        <>
          <div
            aria-hidden="true"
            className="fixed inset-0 z-30 bw-fade-in"
            onClick={() => {
              setCircleActionError(null);
              setConfirmLeaveCircleId(null);
              setShowCircleSwitcherSheet(false);
            }}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="circle-switcher-title"
            className="bw-popup-top fixed left-3 top-[60px] z-40 w-[calc(100vw-24px)] max-w-md max-h-[72vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3
                id="circle-switcher-title"
                className="text-lg font-extrabold text-slate-900 dark:text-white"
              >
                Pilih atau Kelola Circle
              </h3>
              <button
                type="button"
                aria-label="Tutup pengelola Circle"
                onClick={() => {
                  setCircleActionError(null);
                  setConfirmLeaveCircleId(null);
                  setShowCircleSwitcherSheet(false);
                }}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {circleActionError && (
              <p
                role="alert"
                className="text-xs font-semibold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-xl px-3 py-2"
              >
                {circleActionError}
              </p>
            )}

            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto">
              {userProfile.circles.map((circle) => {
                const selected = circle.circleId === userProfile.activeCircleId;
                return (
                  <button
                    key={circle.circleId}
                    type="button"
                    disabled={isCircleBusy}
                    onClick={() => {
                      void (async () => {
                        setCircleActionError(null);
                        setIsCircleBusy(true);
                        try {
                          await authService.switchActiveCircle(circle.circleId);
                          circleService.setActiveGroupId(circle.circleId);
                          setShowCircleSwitcherSheet(false);
                        } catch (err) {
                          setCircleActionError(
                            err instanceof Error ? err.message : String(err),
                          );
                        } finally {
                          setIsCircleBusy(false);
                        }
                      })();
                    }}
                    className="w-full py-2.5 flex items-center gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg px-1 cursor-pointer"
                  >
                    <span
                      className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        selected
                          ? 'border-slate-900 dark:border-slate-100'
                          : 'border-slate-400 dark:border-slate-600'
                      }`}
                    >
                      {selected && (
                        <span className="w-2 h-2 rounded-full bg-slate-900 dark:bg-slate-100" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white">
                        {circle.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Kode Undangan: {circle.inviteCode}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            {activeCircle && (
              <div className="pt-1">
                {confirmLeaveCircleId === activeCircle.circleId ? (
                  <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 space-y-2">
                    <p className="text-xs font-semibold text-red-900 dark:text-red-200 leading-relaxed">
                      Konfirmasi keluar dari Circle{' '}
                      <strong>{activeCircle.name}</strong>? Data keanggotaan
                      Anda di Circle ini akan dihapus.
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={isCircleBusy}
                        onClick={() => {
                          void (async () => {
                            const leavingId = activeCircle.circleId;
                            setCircleActionError(null);
                            setIsCircleBusy(true);
                            circleService.prepareLeaveCircle(leavingId);
                            try {
                              const updated =
                                await authService.leaveCircle(leavingId);
                              circleService.leaveCircleCleanup(
                                leavingId,
                                updated?.activeCircleId ?? '',
                              );
                              setConfirmLeaveCircleId(null);
                              setShowCircleSwitcherSheet(false);
                            } catch (err) {
                              circleService.syncCurrentUser(userProfile);
                              setCircleActionError(
                                err instanceof Error ? err.message : String(err),
                              );
                            } finally {
                              setIsCircleBusy(false);
                            }
                          })();
                        }}
                        className="flex-1 min-h-[40px] px-3 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer"
                      >
                        {isCircleBusy ? 'Memproses...' : 'Ya, Keluar Circle'}
                      </button>
                      <button
                        type="button"
                        disabled={isCircleBusy}
                        onClick={() => setConfirmLeaveCircleId(null)}
                        className="min-h-[40px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                      >
                        Batal
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={isCircleBusy}
                    onClick={() => {
                      setCircleActionError(null);
                      setConfirmLeaveCircleId(activeCircle.circleId);
                    }}
                    className="w-full min-h-[40px] px-3 rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-950/60 text-red-700 dark:text-red-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Keluar dari Circle {activeCircle.name}
                  </button>
                )}
              </div>
            )}

            <hr className="border-slate-200 dark:border-slate-800" />

            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Buat Circle Baru
                </label>
                <input
                  type="text"
                  placeholder="Contoh: Keluarga"
                  value={newCircleName}
                  onChange={(e) => setNewCircleName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm"
                />
              </div>
              <button
                type="button"
                disabled={isCircleBusy}
                onClick={() => {
                  if (newCircleName.trim() === '') return;
                  void (async () => {
                    setCircleActionError(null);
                    setIsCircleBusy(true);
                    try {
                      const created =
                        await authService.createCircle(newCircleName);
                      circleService.setActiveGroupId(created.circleId);
                      setNewCircleName('');
                      setShowCircleSwitcherSheet(false);
                    } catch (err) {
                      setCircleActionError(
                        err instanceof Error ? err.message : String(err),
                      );
                    } finally {
                      setIsCircleBusy(false);
                    }
                  })();
                }}
                className="px-4 h-[38px] rounded-full bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-60"
              >
                Buat
              </button>
            </div>

            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Gabung via Kode Undangan
                </label>
                <input
                  type="text"
                  placeholder="BW-1234KW"
                  value={joinInviteCode}
                  onChange={(e) => setJoinInviteCode(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm"
                />
              </div>
              <button
                type="button"
                disabled={isCircleBusy}
                onClick={() => {
                  if (joinInviteCode.trim() === '') return;
                  void (async () => {
                    setCircleActionError(null);
                    setIsCircleBusy(true);
                    try {
                      const joined =
                        await authService.joinCircleByCode(joinInviteCode);
                      circleService.setActiveGroupId(joined.circleId);
                      setJoinInviteCode('');
                      setShowCircleSwitcherSheet(false);
                    } catch (err) {
                      setCircleActionError(
                        err instanceof Error ? err.message : String(err),
                      );
                    } finally {
                      setIsCircleBusy(false);
                    }
                  })();
                }}
                className="px-4 h-[38px] rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-60"
              >
                Gabung
              </button>
            </div>
          </div>
        </>
      )}

      {/* Modal: Member Detail Sheet */}
      {/* Modal: daftar anggota pada satu titik yang berdekatan */}
      {clusterMembers && (
        <div
          className="fixed inset-0 z-40 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setClusterMembers(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="cluster-members-title"
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-3 max-h-[80vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3
                  id="cluster-members-title"
                  className="text-[16px] font-extrabold text-slate-900 dark:text-white"
                >
                  {clusterMembers.length} anggota di titik ini
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Pilih nama untuk melihat detail lokasinya.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setClusterMembers(null)}
                aria-label="Tutup daftar anggota"
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {clusterMembers.map((member) => (
                <button
                  key={member.userId}
                  type="button"
                  onClick={() => {
                    setDetailMember(member);
                    setClusterMembers(null);
                  }}
                  className="w-full py-2.5 flex items-center gap-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/60 rounded-xl px-1 cursor-pointer"
                >
                  <MemberAvatar member={member} sizePx={40} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-bold text-slate-900 dark:text-white truncate">
                      {formatMemberDisplayName(member, userProfile.userId)}
                    </span>
                    <span className="block text-xs text-slate-500 dark:text-slate-400 truncate">
                      {member.areaLabel} ·{' '}
                      {formatBatteryBadgeText(
                        member.batteryLevel,
                        member.isCharging,
                      )}
                    </span>
                  </span>
                  <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {detailMember && (
        <div
          className="fixed inset-0 z-40 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setDetailMember(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="member-detail-title"
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-t-2xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <MemberAvatar member={detailMember} sizePx={48} />
                <div className="min-w-0">
                  <h3
                    id="member-detail-title"
                    className="text-lg font-extrabold text-slate-900 dark:text-white truncate"
                  >
                    {formatMemberDisplayName(detailMember, userProfile.userId)}
                  </h3>
                  <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                    {detailMember.areaLabel} ·{' '}
                    {formatClockHHMMSS(detailMember.updatedAt)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Tutup detail anggota"
                onClick={() => setDetailMember(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Baterai Perangkat
                </p>
                <p
                  className={`mt-1 text-[13px] font-bold ${
                    isMemberLowBattery(detailMember)
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {detailMember.batteryLevel === null
                    ? 'Tidak tersedia (Browser tidak mendukung Battery API)'
                    : `${detailMember.batteryLevel}%${
                        detailMember.isCharging
                          ? ' (Mengisi)'
                          : isMemberLowBattery(detailMember)
                            ? ' (Kritis <15%)'
                            : ''
                      }`}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Koordinat
                </p>
                <p className="mt-1 text-[13px] font-bold text-slate-900 dark:text-white">
                  {detailMember.latitude.toFixed(4)},{' '}
                  {detailMember.longitude.toFixed(4)}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const target = detailMember;
                  setDetailMember(null);
                  void openInlineMemberHistory(target);
                }}
                className="h-12 rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-900 dark:text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <History className="w-4 h-4" />
                Lihat Histori
              </button>

              <button
                type="button"
                onClick={() => {
                  const target = detailMember;
                  setDetailMember(null);
                  ExternalActionService.launchGoogleMapsDirectMe(
                    target.latitude,
                    target.longitude,
                  );
                }}
                className="h-12 rounded-full bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Navigation className="w-4 h-4" />
                Direct Me
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Fasilitas Darurat Terdekat (IGD & Damkar) */}
      {showFacilitiesDrawer && (
        <div
          className="fixed inset-0 z-40 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowFacilitiesDrawer(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="facilities-drawer-title"
            className="w-full max-w-lg bg-slate-50 dark:bg-slate-950 rounded-t-3xl sm:rounded-2xl border border-slate-200 dark:border-slate-800 flex flex-col max-h-[86vh] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 pt-4 pb-3 border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-t-2xl flex items-center justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <h3
                  id="facilities-drawer-title"
                  className="text-base font-extrabold text-slate-900 dark:text-white truncate"
                >
                  Fasilitas Darurat Terdekat
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
                  Bandung Raya · IGD &amp; Damkar · Tersedia offline
                </p>
              </div>
              <button
                type="button"
                aria-label="Tutup daftar fasilitas darurat"
                onClick={() => setShowFacilitiesDrawer(false)}
                className="min-h-[44px] min-w-[44px] rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bw-member-sheet-scroll flex-1 overflow-y-auto p-4">
              <EmergencyFacilitiesPanel
                originLatitude={currentLat}
                originLongitude={currentLng}
                compactHeader
                onFocusFacility={(facility) => {
                  setShowFacilitiesLayer(true);
                  setShowFacilitiesDrawer(false);
                  moveMap(facility.koordinat.lat, facility.koordinat.lng, 16);
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Modal: Medical ID & Info Kejadian Beacon SOS Aktif */}
      {selectedActiveSos && (
        <ActiveSosMedicalModal
          beacon={selectedActiveSos}
          currentUserId={userProfile.userId}
          onClose={() => setSelectedActiveSosId(null)}
          onResolveOwnSos={async (sosId) => {
            await circleService.resolveSosBeaconById(sosId);
            setSelectedActiveSosId(null);
          }}
        />
      )}

      {/* Full-screen SOS Countdown / Active SOS Modal */}
      {countdownSource !== null && (
        <SosCountdownScreen
          source={countdownSource}
          userProfile={userProfile}
          initialLatitude={currentLat}
          initialLongitude={currentLng}
          hasGpsFix={hasRealGpsFix}
          onClose={() => {
            setCountdownSource(null);
            void bindLocationStream();
          }}
          onOpenDirectory={() => setSelectedTabIndex(2)}
          onOpenFacilitiesDirectory={() => setSelectedTabIndex(1)}
          onOpenWhatsappSettings={openWhatsappSettings}
        />
      )}

      {/* Wizard izin awal (lokasi → latar belakang → notifikasi → baterai) */}
      <PermissionWizard wizard={permissionWizard} />

      {/* Tur panduan singkat (sekali saat pertama masuk, bisa diputar ulang) */}
      <OnboardingTour
        isOpen={tour.isOpen && !permissionWizard.isOpen && !isSosOverlayOpen}
        stepIndex={tour.stepIndex}
        stepCount={tour.stepCount}
        onNext={tour.next}
        onBack={tour.back}
        onSkip={tour.skip}
      />

      {/* Bantuan kontekstual "Cara Pakai Halaman Ini" */}
      <QuickHelpSheet
        page={quickHelpPage}
        onClose={() => setQuickHelpPage(null)}
        onOpenGuide={() => {
          setQuickHelpPage(null);
          setIsGuideOpen(true);
        }}
      />

      {/* Pusat panduan lengkap & FAQ */}
      <GuideCenter
        isOpen={isGuideOpen && !isSosOverlayOpen}
        onClose={() => setIsGuideOpen(false)}
        onReplayTour={() => {
          setIsGuideOpen(false);
          tour.start();
        }}
      />
    </div>
  );
}
