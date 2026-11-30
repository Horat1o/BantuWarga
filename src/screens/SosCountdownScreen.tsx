import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { MessageSquare, PhoneCall, X } from 'lucide-react';
import {
  SOS_TRIGGER_SOURCE_LABELS,
  SosTriggerSource,
  getIncidentRemainingMs,
  isIncidentActive,
  type EmergencyIncident,
} from '../models/emergencyIncident';
import { formatMedicalEmergencySummary } from '../models/medicalId';
import type { UserProfile } from '../models/userProfile';
import { SosQuickCallCard } from '../components/SosQuickCallCard';
import { WhatsappSosSenderPanel } from '../components/WhatsappSosSenderPanel';
import { authService } from '../services/authService';
import { ExternalActionService } from '../services/externalActionService';
import { circleService } from '../services/groupRealtimeService';
import { lockscreenWidgetService } from '../services/lockscreenWidgetService';
import { vibrate } from '../utils/sosFeedback';
import { SOS_COUNTDOWN_SECONDS } from '../utils/sosTiming';

interface SosCountdownScreenProps {
  source: SosTriggerSource;
  userProfile: UserProfile;
  initialLatitude: number;
  initialLongitude: number;
  hasGpsFix?: boolean;
  onClose: (resolved: boolean) => void;
  onOpenDirectory: () => void;
  onOpenFacilitiesDirectory?: () => void;
  onOpenWhatsappSettings: () => void;
}

const INITIAL_SECONDS = SOS_COUNTDOWN_SECONDS;

/** Ukuran tombol bulat (thumb) kontrol "Geser untuk Membatalkan" (w-14 h-14). */
const SLIDE_THUMB_SIZE_PX = 56;
/** Jarak thumb dari tepi trek (top/left 4px). */
const SLIDE_TRACK_PADDING_PX = 4;
/** Proporsi lebar trek yang harus digeser agar dianggap sengaja membatalkan. */
const SLIDE_CANCEL_THRESHOLD = 0.55;

function maxSlideTravelPx(trackWidthPx: number): number {
  return Math.max(
    0,
    trackWidthPx - SLIDE_THUMB_SIZE_PX - SLIDE_TRACK_PADDING_PX * 2,
  );
}

function formatDurationMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor((totalSec % 3600) / 60)
    .toString()
    .padStart(2, '0');
  const seconds = (totalSec % 60).toString().padStart(2, '0');
  return `${minutes}:${seconds}`;
}

export function SosCountdownScreen({
  source,
  userProfile,
  initialLatitude,
  initialLongitude,
  hasGpsFix = true,
  onClose,
  onOpenDirectory,
  onOpenFacilitiesDirectory,
  onOpenWhatsappSettings,
}: SosCountdownScreenProps) {
  const existing = circleService.currentIncident;
  const initialActive = existing && isIncidentActive(existing) ? existing : null;

  const [secondsLeft, setSecondsLeft] = useState(
    initialActive ? 0 : INITIAL_SECONDS,
  );
  const [isRedStrobePhase, setIsRedStrobePhase] = useState(true);
  const [activeIncident, setActiveIncident] = useState<EmergencyIncident | null>(
    initialActive,
  );
  const [remainingMs, setRemainingMs] = useState(() =>
    getIncidentRemainingMs(initialActive),
  );
  const [autoCalled110, setAutoCalled110] = useState(false);

  // Kontrol "Geser untuk Membatalkan SOS".
  const [slideProgress, setSlideProgress] = useState(0);
  const [isSliding, setIsSliding] = useState(false);
  const [slideArmed, setSlideArmed] = useState(false);
  const slideStartXRef = useRef(0);
  const slideDxRef = useRef(0);
  const slideTrackWidthRef = useRef(0);

  const hasEscalatedRef = useRef(Boolean(initialActive));

  useEffect(() => {
    if (activeIncident) return;

    vibrate('confirm');

    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const strobeId = window.setInterval(() => {
      if (reduceMotion) {
        setIsRedStrobePhase(false);
        return;
      }
      setIsRedStrobePhase((prev) => !prev);
    }, 500);

    const countdownId = window.setInterval(() => {
      vibrate('tick');
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(countdownId);
          window.clearInterval(strobeId);
          if (!hasEscalatedRef.current) {
            hasEscalatedRef.current = true;
            void (async () => {
              const incident = await circleService.activateSos({
                victimUserId: userProfile.userId,
                victimName: userProfile.fullName,
                circleId: userProfile.activeCircleId,
                latitude: initialLatitude,
                longitude: initialLongitude,
                source,
                medicalId: userProfile.medicalId,
                shareMedicalIdWithResponders:
                  userProfile.preferences.shareMedicalIdWithResponders,
                optInCommunityAlert:
                  userProfile.preferences.optInCommunity300mAlert,
              });
              await authService.incrementSosCountToday();
              lockscreenWidgetService.syncHomescreenWidgetState(true);
              setSecondsLeft(0);
              setActiveIncident(incident);
              setRemainingMs(getIncidentRemainingMs(incident));

              if (source === SosTriggerSource.fallDetector) {
                setAutoCalled110(true);
                ExternalActionService.callNumber('110');
              }
            })();
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      window.clearInterval(strobeId);
      window.clearInterval(countdownId);
    };
  }, [
    activeIncident,
    initialLatitude,
    initialLongitude,
    source,
    userProfile.activeCircleId,
    userProfile.fullName,
    userProfile.userId,
  ]);

  useEffect(() => {
    if (!activeIncident) return;

    const unsub = circleService.watchActiveIncident((latest) => {
      if (!latest || !isIncidentActive(latest)) {
        onClose(false);
        return;
      }
      setActiveIncident(latest);
      setRemainingMs(getIncidentRemainingMs(latest));
    });

    const clockId = window.setInterval(() => {
      const current = circleService.currentIncident;
      if (!current || !isIncidentActive(current)) {
        window.clearInterval(clockId);
        onClose(false);
        return;
      }
      setActiveIncident(current);
      setRemainingMs(getIncidentRemainingMs(current));
    }, 1000);

    return () => {
      unsub();
      window.clearInterval(clockId);
    };
  }, [activeIncident, onClose]);

  const handleCancelCountdown = () => {
    lockscreenWidgetService.syncHomescreenWidgetState(false);
    onClose(false);
  };

  const handleSlidePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.preventDefault();
    slideStartXRef.current = event.clientX;
    slideDxRef.current = 0;
    slideTrackWidthRef.current = event.currentTarget.clientWidth;
    setIsSliding(true);
    setSlideArmed(false);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture tidak didukung; gerakan hanya terbaca di dalam trek.
    }
  };

  const handleSlidePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!isSliding) return;
    const trackWidth =
      slideTrackWidthRef.current || event.currentTarget.clientWidth;
    const dx = event.clientX - slideStartXRef.current;
    slideDxRef.current = dx;
    setSlideProgress(
      Math.min(maxSlideTravelPx(trackWidth), Math.max(0, dx)),
    );
  };

  const handleSlidePointerEnd = () => {
    if (!isSliding) return;
    setIsSliding(false);
    const trackWidth = slideTrackWidthRef.current;
    if (trackWidth > 0 && slideDxRef.current >= trackWidth * SLIDE_CANCEL_THRESHOLD) {
      handleCancelCountdown();
      return;
    }
    setSlideProgress(0);
  };

  const handleSlideKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      setSlideProgress(maxSlideTravelPx(event.currentTarget.clientWidth));
      setSlideArmed(true);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (slideArmed) {
        handleCancelCountdown();
      }
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      setSlideProgress(0);
      setSlideArmed(false);
    }
  };

  const handleResolveActiveSos = async () => {
    await circleService.resolveActiveSos();
    lockscreenWidgetService.syncHomescreenWidgetState(false);
    onClose(true);
  };

  if (!activeIncident) {
    const redBg = isRedStrobePhase;
    return (
      <div
        className={`bw-fade-in bw-lock-x fixed inset-0 z-50 overflow-y-auto overflow-x-hidden px-4 py-5 transition-colors duration-150 ${
          redBg ? 'bg-red-600' : 'bg-white dark:bg-slate-950'
        }`}
      >
        <div className="max-w-md w-full mx-auto min-h-full flex flex-col justify-between gap-4">
          <div className="text-center pt-1">
            <p
              className={`text-[12px] font-extrabold tracking-wider uppercase ${
                redBg ? 'text-white' : 'text-red-600 dark:text-red-400'
              }`}
            >
              PEMICU: {SOS_TRIGGER_SOURCE_LABELS[source].toUpperCase()}
            </p>
            <h2
              className={`mt-1.5 text-[22px] sm:text-[26px] font-black leading-tight ${
                redBg ? 'text-white' : 'text-slate-900 dark:text-white'
              }`}
            >
              SOS akan aktif otomatis
            </h2>
            <p
              className={`mt-1 text-xs sm:text-sm font-medium ${
                redBg ? 'text-red-100' : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {source === SosTriggerSource.fallDetector
                ? 'Benturan keras terdeteksi. Panggilan otomatis ke 110 akan dipicu saat hitung mundur selesai.'
                : 'Butuh bantuan segera? Ketuk layanan darurat di bawah atau batalkan jika tidak sengaja.'}
            </p>
          </div>

          <div className="flex items-center justify-center py-1">
            <div
              className={`w-[132px] h-[132px] sm:w-[164px] sm:h-[164px] rounded-full flex items-center justify-center border-[8px] ${
                redBg
                  ? 'bg-red-700 border-white text-white'
                  : 'bg-white dark:bg-slate-900 border-red-600 text-red-600'
              }`}
            >
              <span className="text-[56px] sm:text-[72px] font-black tabular-nums leading-none">
                {secondsLeft}
              </span>
            </div>
          </div>

          <SosQuickCallCard
            originLatitude={initialLatitude}
            originLongitude={initialLongitude}
            hasGpsFix={hasGpsFix}
            onOpenFacilitiesDirectory={
              onOpenFacilitiesDirectory
                ? () => {
                    onClose(false);
                    onOpenFacilitiesDirectory();
                  }
                : undefined
            }
          />

          <div className="pb-1">
            <div
              role="slider"
              tabIndex={0}
              aria-label="Geser untuk Membatalkan SOS"
              onPointerDown={handleSlidePointerDown}
              onPointerMove={handleSlidePointerMove}
              onPointerUp={handleSlidePointerEnd}
              onPointerCancel={handleSlidePointerEnd}
              onPointerLeave={handleSlidePointerEnd}
              onKeyDown={handleSlideKeyDown}
              onContextMenu={(event) => event.preventDefault()}
              className={`relative h-[64px] rounded-full border-[2.5px] select-none touch-none cursor-grab overflow-hidden focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-red-400/70 ${
                redBg ? 'bg-white border-red-800' : 'bg-red-600 border-red-900'
              }`}
            >
              <span
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 flex items-center justify-center text-[17px] sm:text-[18px] font-black tracking-wide transition-opacity duration-150 ${
                  redBg ? 'text-red-600' : 'text-white'
                } ${isSliding || slideArmed ? 'opacity-100' : 'opacity-60'}`}
              >
                Geser untuk Membatalkan SOS
              </span>
              <span
                aria-hidden="true"
                className="absolute top-[4px] left-[4px] w-14 h-14 rounded-full bg-red-600 text-white border-2 border-white shadow-md flex items-center justify-center"
                style={{
                  transform: `translateX(${slideProgress}px)`,
                  transition: isSliding
                    ? 'none'
                    : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
                }}
              >
                <X className="w-6 h-6" />
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const unlockedMedicalId = circleService.getAuthorizedMedicalId({
    ownerMedicalId: userProfile.medicalId,
    allowResponderAccess: userProfile.preferences.shareMedicalIdWithResponders,
  });

  return (
    <div className="bw-fade-in bw-lock-x fixed inset-0 z-50 bg-white dark:bg-slate-950 flex flex-col">
      <header className="bg-red-600 text-white px-5 py-4 flex items-center justify-between shadow-xs">
        <h2 className="text-lg font-bold tracking-tight">SOS DARURAT AKTIF</h2>
        <button
          type="button"
          onClick={() => onClose(false)}
          className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-red-700 hover:bg-red-800 cursor-pointer"
        >
          Tutup Panel
        </button>
      </header>

      <div className="flex-1 overflow-y-auto overflow-x-hidden p-5">
        <div className="max-w-lg mx-auto space-y-4">
          {autoCalled110 && (
            <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 flex items-center gap-2.5 text-amber-900 dark:text-amber-200">
              <PhoneCall className="w-5 h-5 shrink-0 text-amber-700 dark:text-amber-400" />
              <p className="text-xs font-bold">
                Panggilan otomatis ke 110 telah dipicu setelah hitung mundur
                deteksi benturan selesai.
              </p>
            </div>
          )}

          <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900">
            <p className="text-xs font-bold text-red-800 dark:text-red-300 uppercase tracking-wide">
              PELACAKAN PRESISI & ALERT KOMUNITAS AKTIF
            </p>
            <p className="mt-2 text-xl font-extrabold text-slate-900 dark:text-white tabular-nums">
              Auto-timeout 30 menit tersisa: {formatDurationMs(remainingMs)}
            </p>
            <p className="mt-1.5 text-[13px] text-slate-600 dark:text-slate-300 tabular-nums">
              Koordinat terkini: {activeIncident.latitude.toFixed(5)},{' '}
              {activeIncident.longitude.toFixed(5)}
            </p>
          </div>

          {/* Menu Aksi Panggilan Darurat Cepat (IGD Terdekat, Polisi 110, Damkar Terdekat / 113) */}
          <SosQuickCallCard
            originLatitude={activeIncident.latitude}
            originLongitude={activeIncident.longitude}
            hasGpsFix={hasGpsFix}
            onOpenFacilitiesDirectory={
              onOpenFacilitiesDirectory
                ? () => {
                    onClose(false);
                    onOpenFacilitiesDirectory();
                  }
                : undefined
            }
          />

          {/* Aksi utama: hentikan SOS. Ditaruh tepat di bawah panggilan darurat
              langsung agar terjangkau tanpa perlu menggulir ke bawah. */}
          <button
            type="button"
            onClick={handleResolveActiveSos}
            className="w-full min-h-[56px] rounded-xl bg-green-600 hover:bg-green-700 text-white text-[15px] font-extrabold cursor-pointer transition shadow-sm"
          >
            Saya Sudah Aman (Hentikan SOS)
          </button>

          {unlockedMedicalId && (
            <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <h3 className="text-[15px] font-bold text-slate-900 dark:text-white">
                Digital Medical ID (Terbuka Selama SOS Aktif)
              </h3>
              <pre className="mt-2 text-[13px] leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-wrap font-sans">
                {formatMedicalEmergencySummary(unlockedMedicalId)}
              </pre>
            </div>
          )}

          {/* Menu Kirim SOS ke WhatsApp Darurat (Maks. 7 Kontak) */}
          <WhatsappSosSenderPanel
            userProfile={userProfile}
            activeIncident={activeIncident}
            latitude={activeIncident.latitude}
            longitude={activeIncident.longitude}
            onOpenWhatsappSettings={() => {
              onClose(false);
              onOpenWhatsappSettings();
            }}
            title="Kirim SOS ke Kontak WhatsApp Darurat"
          />

          <button
            type="button"
            onClick={() => {
              onClose(false);
              onOpenDirectory();
            }}
            className="w-full h-12 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100 cursor-pointer"
          >
            <MessageSquare className="w-4 h-4 text-slate-700 dark:text-slate-300" />
            Atur Template Pesan Darurat
          </button>
        </div>
      </div>
    </div>
  );
}
