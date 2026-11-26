import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  BatteryWarning,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Crosshair,
  FlaskConical,
  History,
  Navigation,
  Phone,
  Plus,
  Settings,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { CircleLeafletMap } from '../components/CircleLeafletMap';
import { MemberAvatar } from '../components/MemberAvatar';
import {
  COMMUNITY_SAFETY_CAUTION_NOTE,
  CommunityAlertResponse,
  SosTriggerSource,
  isIncidentActive,
  type CommunityAlert,
  type EmergencyIncident,
} from '../models/emergencyIncident';
import type { LocationHistoryPoint } from '../models/locationHistoryPoint';
import { isMemberLowBattery, type MemberLocation } from '../models/memberLocation';
import { canTriggerSosToday, type UserProfile } from '../models/userProfile';
import { authService } from '../services/authService';
import { ExternalActionService } from '../services/externalActionService';
import { fallDetectionService } from '../services/fallDetectionService';
import { circleService } from '../services/groupRealtimeService';
import { locationTrackerService } from '../services/locationTrackerService';
import { EmergencyDirectoryScreen } from './EmergencyDirectoryScreen';
import { ProfileMedicalIdScreen } from './ProfileMedicalIdScreen';
import { SosCountdownScreen } from './SosCountdownScreen';

interface GroupMapScreenProps {
  userProfile: UserProfile;
  initialDeepLinkSource?: SosTriggerSource | null;
  onConsumeDeepLink?: () => void;
}

const HOUR_MS = 60 * 60 * 1000;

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

  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [quotaBanner, setQuotaBanner] = useState<string | null>(null);

  const [countdownSource, setCountdownSource] =
    useState<SosTriggerSource | null>(null);

  const [historyMember, setHistoryMember] = useState<MemberLocation | null>(
    null,
  );
  const [historyRangeMs, setHistoryRangeMs] = useState<number>(6 * HOUR_MS);
  const [historyPoints, setHistoryPoints] = useState<LocationHistoryPoint[]>(
    [],
  );

  const [isSimMenuOpen, setIsSimMenuOpen] = useState(false);
  const [isSheetExpanded, setIsSheetExpanded] = useState(false);
  const [showAddPersonSheet, setShowAddPersonSheet] = useState(false);
  const [showCircleSwitcherSheet, setShowCircleSwitcherSheet] = useState(false);
  const [detailMember, setDetailMember] = useState<MemberLocation | null>(null);

  // Add person form
  const [addName, setAddName] = useState('');
  const [addRelation, setAddRelation] = useState('Keluarga / Teman');
  const [addPhone, setAddPhone] = useState('+62812');

  // Circle switcher form
  const [newCircleName, setNewCircleName] = useState('');
  const [joinInviteCode, setJoinInviteCode] = useState('');

  const moveMap = useCallback((lat: number, lng: number, zoom = 15.5) => {
    setFlyToTarget({ lat, lng, zoom, nonce: Date.now() + Math.random() });
  }, []);

  const triggerSosCountdown = useCallback(
    (source: SosTriggerSource) => {
      if (countdownSource !== null) return;
      const latestUser = authService.currentUser ?? userProfile;
      if (!canTriggerSosToday(latestUser.preferences)) {
        setQuotaBanner('Batas kuota SOS harian telah tercapai.');
        window.setTimeout(() => setQuotaBanner(null), 3500);
        return;
      }
      setCountdownSource(source);
    },
    [countdownSource, userProfile],
  );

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

    return () => {
      unsubMembers();
      unsubIncident();
      unsubAlert();
    };
  }, [userProfile.activeCircleId]);

  const bindLocationStream = useCallback(async () => {
    if (!permissionGrantedRef.current) return;
    const latestUser = authService.currentUser ?? userProfile;
    const emergencyNow = isIncidentActive(circleService.currentIncident);

    await locationTrackerService.startTracking({
      isEmergency: emergencyNow,
      onTelemetryChanged: (snapshot) => {
        const pos = snapshot.position;
        setCurrentLat(pos.latitude);
        setCurrentLng(pos.longitude);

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
          name: `${latestUser.fullName} (Saya)`,
          groupId: latestUser.activeCircleId,
          phoneNumber: latestUser.phoneNumber,
          roleLabel: 'Saya · Lokasi Aktif',
          areaLabel: 'Lokasi Anda Saat Ini',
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
      onError: (errMsg) => {
        setStatusNote(`GPS tidak tersedia sementara (${errMsg})`);
      },
    });
  }, [moveMap, userProfile]);

  const centerOnUserLocation = useCallback(async () => {
    const pos = await locationTrackerService.getCurrentPositionSafe();
    if (!pos) {
      moveMap(currentLat, currentLng, 15.5);
      return;
    }
    const latestUser = authService.currentUser ?? userProfile;
    setCurrentLat(pos.latitude);
    setCurrentLng(pos.longitude);
    setStatusNote(null);
    hasCenteredOnUserRef.current = true;

    circleService.anchorCircleToCurrentLocation({
      latitude: pos.latitude,
      longitude: pos.longitude,
      selfName: latestUser.fullName,
      selfAvatarPath: latestUser.avatarPath,
    });
    moveMap(pos.latitude, pos.longitude, 15.5);
  }, [currentLat, currentLng, moveMap, userProfile]);

  useEffect(() => {
    fallDetectionService.configure({
      enabled: userProfile.preferences.fallDetectionEnabled,
      sensitivityG: userProfile.preferences.fallSensitivityG,
    });
    fallDetectionService.startListening(() => {
      triggerSosCountdown(SosTriggerSource.fallDetector);
    });

    let cancelled = false;
    void (async () => {
      const granted = await locationTrackerService.ensurePermission();
      if (cancelled) return;

      if (!granted) {
        permissionGrantedRef.current = false;
        setStatusNote(
          'Izin lokasi belum aktif — aktifkan GPS agar peta langsung mengikuti posisi Anda.',
        );
        return;
      }

      permissionGrantedRef.current = true;
      setStatusNote(null);
      await centerOnUserLocation();
      await bindLocationStream();
    })();

    return () => {
      cancelled = true;
      locationTrackerService.stopTracking();
      fallDetectionService.dispose();
    };
  }, [
    bindLocationStream,
    centerOnUserLocation,
    triggerSosCountdown,
    userProfile.preferences.fallDetectionEnabled,
    userProfile.preferences.fallSensitivityG,
  ]);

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

  const lowBatteryMembers = members.filter(
    (m) => m.userId !== userProfile.userId && isMemberLowBattery(m),
  );

  const activeCircle =
    userProfile.circles.find(
      (c) => c.circleId === userProfile.activeCircleId,
    ) ?? userProfile.circles[0];

  const showCommunityAlert =
    communityAlert !== null &&
    userProfile.preferences.optInCommunity300mAlert;

  return (
    <div className="h-screen w-full flex flex-col bg-slate-50 overflow-hidden">
      <main className="flex-1 min-h-0 relative">
        {selectedTabIndex === 0 && (
          <div className="w-full h-full relative">
            <CircleLeafletMap
              centerLat={currentLat}
              centerLng={currentLng}
              flyToTarget={flyToTarget}
              members={members}
              historyMember={historyMember}
              historyPoints={historyPoints}
              onSelectMember={(m) => setDetailMember(m)}
            />

            {/* Top Floating Bar */}
            <div className="absolute top-3 left-3 right-3 z-20 pointer-events-none flex flex-col gap-2 max-w-2xl mx-auto">
              <div className="flex items-center gap-2 pointer-events-auto">
                <button
                  type="button"
                  onClick={() => setShowCircleSwitcherSheet(true)}
                  className="flex-1 min-w-0 bg-white rounded-xl shadow-md px-3.5 py-2.5 flex items-center gap-2 hover:bg-slate-50 cursor-pointer border border-slate-200/80"
                >
                  <Users className="w-5 h-5 text-slate-900 shrink-0" />
                  <span className="flex-1 text-left text-sm font-bold text-slate-900 truncate">
                    {userProfile.activeCircleName}
                  </span>
                  <ChevronDown className="w-4 h-4 text-slate-600 shrink-0" />
                </button>

                <button
                  type="button"
                  onClick={() => void centerOnUserLocation()}
                  title="Pusatkan ke Lokasi Saya"
                  className="w-10 h-10 bg-white rounded-xl shadow-md flex items-center justify-center text-slate-900 hover:bg-slate-50 cursor-pointer border border-slate-200/80 shrink-0"
                >
                  <Crosshair className="w-5 h-5" />
                </button>

                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsSimMenuOpen((v) => !v)}
                    title="Uji Emulator"
                    className="w-10 h-10 bg-white rounded-xl shadow-md flex items-center justify-center text-slate-900 hover:bg-slate-50 cursor-pointer border border-slate-200/80"
                  >
                    <FlaskConical className="w-5 h-5" />
                  </button>

                  {isSimMenuOpen && (
                    <div className="absolute right-0 mt-1.5 w-60 bg-white rounded-xl shadow-lg border border-slate-200 py-1.5 z-30">
                      <button
                        type="button"
                        onClick={() => {
                          setIsSimMenuOpen(false);
                          void circleService.triggerSimulatedNeighborAlert({
                            victimLat: currentLat + 0.0011,
                            victimLng: currentLng - 0.0005,
                          });
                        }}
                        className="w-full text-left px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                      >
                        Simulasi Alert Warga 300 m
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsSimMenuOpen(false);
                          triggerSosCountdown(SosTriggerSource.fallDetector);
                        }}
                        className="w-full text-left px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                      >
                        Simulasi Deteksi Benturan
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setIsSimMenuOpen(false);
                          triggerSosCountdown(
                            SosTriggerSource.homescreenWidget,
                          );
                        }}
                        className="w-full text-left px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
                      >
                        Simulasi Tap Homescreen Widget
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {quotaBanner && (
                <div className="pointer-events-auto p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-800 shadow-xs">
                  {quotaBanner}
                </div>
              )}

              {statusNote && (
                <div className="pointer-events-auto p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 shadow-xs">
                  {statusNote}
                </div>
              )}

              {lowBatteryMembers.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const target = lowBatteryMembers[0];
                    moveMap(target.latitude, target.longitude, 16);
                    setDetailMember(target);
                  }}
                  className="pointer-events-auto w-full px-3 py-2.5 rounded-xl bg-amber-50 border border-amber-500 shadow-md flex items-center gap-2 text-left cursor-pointer hover:bg-amber-100/70 transition"
                >
                  <BatteryWarning className="w-5 h-5 text-amber-700 shrink-0" />
                  <span className="flex-1 text-xs font-bold text-amber-900">
                    Peringatan Baterai &lt;15%: {lowBatteryMembers[0].name} (
                    {lowBatteryMembers[0].batteryLevel}%)
                  </span>
                  <ChevronRight className="w-4 h-4 text-amber-700 shrink-0" />
                </button>
              )}

              {historyMember && (
                <div className="pointer-events-auto p-2.5 rounded-xl bg-white shadow-md border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-bold text-slate-900 truncate">
                      Histori {historyMember.name} ({historyPoints.length}{' '}
                      titik)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setHistoryMember(null);
                        setHistoryPoints([]);
                      }}
                      className="text-xs font-semibold text-slate-700 hover:text-slate-900 px-2 py-1 cursor-pointer"
                    >
                      Tutup Histori
                    </button>
                  </div>
                  <div className="grid grid-cols-3 rounded-full border border-slate-300 overflow-hidden text-xs font-semibold">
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
                              ? 'bg-slate-900 text-white'
                              : 'bg-white text-slate-700 hover:bg-slate-50'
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

            {/* Community 300m Alert Card */}
            {showCommunityAlert && communityAlert && (
              <div
                className={`absolute left-3 right-3 z-20 max-w-2xl mx-auto transition-all ${
                  isSheetExpanded ? 'bottom-[56%]' : 'bottom-[216px]'
                }`}
              >
                <div className="p-3.5 bg-white rounded-[14px] shadow-xl border border-slate-200 space-y-2.5">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
                    <h4 className="text-sm font-extrabold text-slate-900">
                      SOS Warga Sekitar (
                      {Math.round(communityAlert.distanceMeters)} m · Ping #
                      {communityAlert.pingCount})
                    </h4>
                  </div>

                  <p className="text-[13px] text-slate-700">
                    {communityAlert.victimName} · {communityAlert.areaHint}
                  </p>

                  <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
                    {COMMUNITY_SAFETY_CAUTION_NOTE}
                  </div>

                  <div className="flex items-center gap-2">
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
                      className="flex-1 h-10 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Navigation className="w-4 h-4" />
                      Direct Me
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        void circleService.respondToCommunityAlert(
                          CommunityAlertResponse.ignored,
                        )
                      }
                      className="h-10 px-4 rounded-full border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 cursor-pointer"
                    >
                      Ignore
                    </button>

                    <button
                      type="button"
                      title="Panggil 110"
                      onClick={() => ExternalActionService.callNumber('110')}
                      className="w-10 h-10 rounded-full bg-red-50 hover:bg-red-100 flex items-center justify-center text-red-600 cursor-pointer shrink-0"
                    >
                      <Phone className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Floating Add Member FAB */}
            <button
              type="button"
              title="Tambah Anggota ke Circle"
              onClick={() => setShowAddPersonSheet(true)}
              className={`absolute right-4 z-20 w-13 h-13 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white shadow-lg flex items-center justify-center cursor-pointer transition-all ${
                isSheetExpanded ? 'bottom-[56%]' : 'bottom-[212px]'
              }`}
            >
              <Plus className="w-6 h-6" />
            </button>

            {/* Bottom Member Sheet */}
            <div
              className={`absolute bottom-0 left-0 right-0 z-20 bg-white rounded-t-[22px] shadow-[0_-4px_20px_rgba(15,23,42,0.12)] flex flex-col transition-all duration-200 ${
                isSheetExpanded ? 'h-[54%]' : 'h-[196px]'
              }`}
            >
              <button
                type="button"
                onClick={() => setIsSheetExpanded((v) => !v)}
                className="w-full pt-2.5 pb-1.5 flex flex-col items-center cursor-pointer shrink-0"
                title={isSheetExpanded ? 'Perkecil daftar' : 'Perluas daftar'}
              >
                <span className="w-10 h-1 rounded-full bg-slate-300" />
              </button>

              <div className="px-4 pb-2 flex items-center justify-between gap-2 shrink-0 max-w-2xl w-full mx-auto">
                <div className="flex items-center gap-1.5 min-w-0">
                  <h3 className="text-[17px] font-extrabold text-slate-900 truncate">
                    {userProfile.activeCircleName}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setIsSheetExpanded((v) => !v)}
                    className="p-1 text-slate-500 hover:text-slate-800 cursor-pointer"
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
                  className="px-3.5 py-1.5 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <UserPlus className="w-4 h-4" />
                  Add a person
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-4 pb-4 max-w-2xl w-full mx-auto divide-y divide-slate-100">
                {members.map((m) => {
                  const lowBat = isMemberLowBattery(m);
                  return (
                    <button
                      key={m.userId}
                      type="button"
                      onClick={() => {
                        moveMap(m.latitude, m.longitude, 16);
                        setDetailMember(m);
                      }}
                      className="w-full py-2.5 flex items-center gap-3 text-left hover:bg-slate-50 rounded-xl px-1 cursor-pointer transition"
                    >
                      <div className="flex flex-col items-center shrink-0">
                        <MemberAvatar member={m} sizePx={44} />
                        <span
                          className={`mt-1 text-[11px] font-extrabold ${
                            lowBat ? 'text-amber-700' : 'text-slate-700'
                          }`}
                        >
                          {m.batteryLevel}%
                        </span>
                      </div>

                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">
                          {m.name}
                        </p>
                        <p
                          className={`text-xs truncate mt-0.5 ${
                            lowBat ? 'text-amber-700' : 'text-slate-500'
                          }`}
                        >
                          {m.areaLabel} · Diperbarui{' '}
                          {formatClockHHMM(m.updatedAt)}
                        </p>
                      </div>

                      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
                    </button>
                  );
                })}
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
          />
        )}

        {selectedTabIndex === 2 && (
          <ProfileMedicalIdScreen
            userProfile={userProfile}
            activeIncident={activeIncident}
            onSimulateFallSos={() =>
              fallDetectionService.simulateImpactForTest(() =>
                triggerSosCountdown(SosTriggerSource.fallDetector),
              )
            }
          />
        )}
      </main>

      {/* Bottom Navigation Bar */}
      <nav className="h-16 bg-white border-t border-slate-200 flex items-center justify-around px-2 shrink-0 z-30">
        <button
          type="button"
          onClick={() => setSelectedTabIndex(0)}
          className={`flex flex-col items-center justify-center gap-0.5 px-6 py-1.5 rounded-xl cursor-pointer transition ${
            selectedTabIndex === 0
              ? 'text-slate-900 font-bold'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <Users className="w-5 h-5" />
          <span className="text-xs">Circle</span>
        </button>

        <button
          type="button"
          onClick={() => setSelectedTabIndex(1)}
          className={`flex flex-col items-center justify-center gap-0.5 px-6 py-1.5 rounded-xl cursor-pointer transition text-red-600 ${
            selectedTabIndex === 1 ? 'font-bold bg-red-50' : 'hover:bg-red-50/50'
          }`}
        >
          <AlertOctagon className="w-5 h-5 text-red-600" />
          <span className="text-xs text-red-600">SOS</span>
        </button>

        <button
          type="button"
          onClick={() => setSelectedTabIndex(2)}
          className={`flex flex-col items-center justify-center gap-0.5 px-6 py-1.5 rounded-xl cursor-pointer transition ${
            selectedTabIndex === 2
              ? 'text-slate-900 font-bold'
              : 'text-slate-500 hover:text-slate-800'
          }`}
        >
          <Settings className="w-5 h-5" />
          <span className="text-xs">Setting</span>
        </button>
      </nav>

      {/* Modal: Add Person to Circle */}
      {showAddPersonSheet && (
        <div
          className="fixed inset-0 z-40 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowAddPersonSheet(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-t-2xl sm:rounded-2xl p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">
                Tambah Anggota ke {activeCircle?.name ?? userProfile.activeCircleName}
              </h3>
              <button
                type="button"
                onClick={() => setShowAddPersonSheet(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 font-mono text-xs font-bold text-slate-800">
              Kode Undangan Circle: {activeCircle?.inviteCode ?? 'BW-4821'}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Nama Anggota Baru (Simulasi Uji)
              </label>
              <input
                type="text"
                value={addName}
                onChange={(e) => setAddName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Hubungan (misal: Adik, Teman Kos)
              </label>
              <input
                type="text"
                value={addRelation}
                onChange={(e) => setAddRelation(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Nomor Telepon
              </label>
              <input
                type="tel"
                value={addPhone}
                onChange={(e) => setAddPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                void (async () => {
                  await circleService.addSimulatedMember({
                    groupId: userProfile.activeCircleId,
                    name: addName,
                    relation: addRelation,
                    phoneNumber: addPhone,
                  });
                  setAddName('');
                  setShowAddPersonSheet(false);
                })();
              }}
              className="w-full h-12 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer"
            >
              Tambahkan ke Circle
            </button>
          </div>
        </div>
      )}

      {/* Modal: Circle Switcher */}
      {showCircleSwitcherSheet && (
        <div
          className="fixed inset-0 z-40 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setShowCircleSwitcherSheet(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-t-2xl sm:rounded-2xl p-5 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-extrabold text-slate-900">
                Pilih atau Kelola Circle
              </h3>
              <button
                type="button"
                onClick={() => setShowCircleSwitcherSheet(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
              {userProfile.circles.map((circle) => {
                const selected = circle.circleId === userProfile.activeCircleId;
                return (
                  <button
                    key={circle.circleId}
                    type="button"
                    onClick={() => {
                      void (async () => {
                        await authService.switchActiveCircle(circle.circleId);
                        circleService.setActiveGroupId(circle.circleId);
                        setShowCircleSwitcherSheet(false);
                      })();
                    }}
                    className="w-full py-2.5 flex items-center gap-3 text-left hover:bg-slate-50 rounded-lg px-1 cursor-pointer"
                  >
                    <span
                      className={`w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 ${
                        selected ? 'border-slate-900' : 'border-slate-400'
                      }`}
                    >
                      {selected && (
                        <span className="w-2 h-2 rounded-full bg-slate-900" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900">
                        {circle.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        Kode Undangan: {circle.inviteCode}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>

            <hr className="border-slate-200" />

            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Buat Circle Baru
                </label>
                <input
                  type="text"
                  placeholder="Contoh: Keluarga"
                  value={newCircleName}
                  onChange={(e) => setNewCircleName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  if (newCircleName.trim() === '') return;
                  void (async () => {
                    const created =
                      await authService.createCircle(newCircleName);
                    circleService.setActiveGroupId(created.circleId);
                    setNewCircleName('');
                    setShowCircleSwitcherSheet(false);
                  })();
                }}
                className="px-4 h-[38px] rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer shrink-0"
              >
                Buat
              </button>
            </div>

            <div className="flex items-end gap-2">
              <div className="flex-1">
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Gabung via Kode Undangan
                </label>
                <input
                  type="text"
                  placeholder="BW-1234"
                  value={joinInviteCode}
                  onChange={(e) => setJoinInviteCode(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  if (joinInviteCode.trim() === '') return;
                  void (async () => {
                    const joined =
                      await authService.joinCircleByCode(joinInviteCode);
                    circleService.setActiveGroupId(joined.circleId);
                    setJoinInviteCode('');
                    setShowCircleSwitcherSheet(false);
                  })();
                }}
                className="px-4 h-[38px] rounded-full border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold cursor-pointer shrink-0"
              >
                Gabung
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Member Detail Sheet */}
      {detailMember && (
        <div
          className="fixed inset-0 z-40 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={() => setDetailMember(null)}
        >
          <div
            className="w-full max-w-md bg-white rounded-t-2xl sm:rounded-2xl p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <MemberAvatar member={detailMember} sizePx={48} />
                <div className="min-w-0">
                  <h3 className="text-lg font-extrabold text-slate-900 truncate">
                    {detailMember.name}
                  </h3>
                  <p className="text-xs text-slate-600 truncate">
                    {detailMember.areaLabel} ·{' '}
                    {formatClockHHMMSS(detailMember.updatedAt)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDetailMember(null)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-[11px] text-slate-500">Baterai Perangkat</p>
                <p
                  className={`mt-1 text-[13px] font-bold ${
                    isMemberLowBattery(detailMember)
                      ? 'text-amber-600'
                      : 'text-slate-900'
                  }`}
                >
                  {detailMember.batteryLevel}%
                  {detailMember.isCharging
                    ? ' (Mengisi)'
                    : isMemberLowBattery(detailMember)
                      ? ' (Kritis <15%)'
                      : ''}
                </p>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                <p className="text-[11px] text-slate-500">Koordinat</p>
                <p className="mt-1 text-[13px] font-bold text-slate-900">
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
                className="h-12 rounded-full border border-slate-300 bg-white hover:bg-slate-50 text-slate-900 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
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
                className="h-12 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Navigation className="w-4 h-4" />
                Direct Me
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Full-screen SOS Countdown / Active SOS Modal */}
      {countdownSource !== null && (
        <SosCountdownScreen
          source={countdownSource}
          userProfile={userProfile}
          initialLatitude={currentLat}
          initialLongitude={currentLng}
          onClose={() => {
            setCountdownSource(null);
            void bindLocationStream();
          }}
          onOpenDirectory={() => setSelectedTabIndex(1)}
        />
      )}
    </div>
  );
}
