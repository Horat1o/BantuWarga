import { useState, type CSSProperties, type ReactNode } from 'react';
import {
  Ambulance,
  Flame,
  HelpCircle,
  LayoutGrid,
  LifeBuoy,
  Phone,
  Shield,
  ShieldCheck,
  Siren,
} from 'lucide-react';
import { EmergencyFacilitiesPanel } from '../components/EmergencyFacilitiesPanel';
import { SosTriCall } from '../components/SosTriCall';
import { WhatsappSosSenderPanel } from '../components/WhatsappSosSenderPanel';
import {
  BANDUNG_EMERGENCY_CONTACTS,
  EMERGENCY_CATEGORY_LABELS,
  EmergencyCategory,
} from '../models/bandungEmergencyContact';
import { isIncidentActive, type EmergencyIncident } from '../models/emergencyIncident';
import type { UserProfile } from '../models/userProfile';
import { usePressAndHold } from '../hooks/usePressAndHold';
import {
  startHoldVibration,
  stopHoldVibration,
  vibrate,
} from '../utils/sosFeedback';
import {
  SOS_COUNTDOWN_SECONDS,
  SOS_HOLD_MS,
  SOS_HOLD_SECONDS,
} from '../utils/sosTiming';
import { ExternalActionService } from '../services/externalActionService';

interface EmergencyDirectoryScreenProps {
  userProfile: UserProfile;
  activeIncident: EmergencyIncident | null;
  currentLatitude: number;
  currentLongitude: number;
  onTriggerOneTapSos: () => void;
  /** Dipanggil saat tombol SOS ditahan penuh: aktifkan SOS tanpa hitung mundur. */
  onHoldActivateSos?: () => void;
  /** Hentikan SOS yang sedang aktif langsung dari menu SOS. */
  onStopSos?: () => void;
  onOpenWhatsappSettings: () => void;
  /** Membuka bantuan singkat "cara pakai halaman ini". */
  onOpenQuickHelp?: () => void;
}

interface CategoryTileMeta {
  key: EmergencyCategory | null;
  label: string;
  icon: ReactNode;
  accentClasses: string;
}

const CATEGORY_TILES: CategoryTileMeta[] = [
  {
    key: null,
    label: 'Semua',
    icon: <LayoutGrid className="w-7 h-7" />,
    accentClasses: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100',
  },
  {
    key: EmergencyCategory.ambulance,
    label: EMERGENCY_CATEGORY_LABELS[EmergencyCategory.ambulance],
    icon: <Ambulance className="w-7 h-7" />,
    accentClasses: 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300',
  },
  {
    key: EmergencyCategory.police,
    label: EMERGENCY_CATEGORY_LABELS[EmergencyCategory.police],
    icon: <Shield className="w-7 h-7" />,
    accentClasses: 'bg-blue-100 text-blue-700 dark:bg-blue-950/70 dark:text-blue-300',
  },
  {
    key: EmergencyCategory.fire,
    label: EMERGENCY_CATEGORY_LABELS[EmergencyCategory.fire],
    icon: <Flame className="w-7 h-7" />,
    accentClasses: 'bg-orange-100 text-orange-700 dark:bg-orange-950/70 dark:text-orange-300',
  },
  {
    key: EmergencyCategory.sar,
    label: EMERGENCY_CATEGORY_LABELS[EmergencyCategory.sar],
    icon: <LifeBuoy className="w-7 h-7" />,
    accentClasses: 'bg-amber-100 text-amber-700 dark:bg-amber-950/70 dark:text-amber-300',
  },
  {
    key: EmergencyCategory.emergency,
    label: EMERGENCY_CATEGORY_LABELS[EmergencyCategory.emergency],
    icon: <Siren className="w-7 h-7" />,
    accentClasses: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/70 dark:text-emerald-300',
  },
];

/** Radius cincin progres di dalam SVG 176x176 (lihat viewBox pada tombol SOS). */
const HOLD_RING_RADIUS = 82;
const HOLD_RING_LENGTH = 2 * Math.PI * HOLD_RING_RADIUS;
const HOLD_RING_STYLE = {
  '--bw-hold-ring-length': `${HOLD_RING_LENGTH}px`,
  '--bw-hold-duration': `${SOS_HOLD_MS}ms`,
} as CSSProperties;

export function EmergencyDirectoryScreen({
  userProfile,
  activeIncident,
  currentLatitude,
  currentLongitude,
  onTriggerOneTapSos,
  onHoldActivateSos,
  onStopSos,
  onOpenWhatsappSettings,
  onOpenQuickHelp,
}: EmergencyDirectoryScreenProps) {
  const [selectedCategory, setSelectedCategory] = useState<EmergencyCategory | null>(
    null,
  );

  const isSosActive = isIncidentActive(activeIncident);

  // Dipakai oleh dua jalur: gestur tahan 3 detik dan tap singkat.
  const triggerSos = () => {
    vibrate('confirm');
    // Saat SOS sudah aktif, ketukan hanya memberi konfirmasi getar: panel
    // hitung mundur / panel SOS aktif tidak boleh dibuka lagi dari sini.
    if (isSosActive) {
      return;
    }
    onTriggerOneTapSos();
  };

  const sosHold = usePressAndHold({
    holdMs: SOS_HOLD_MS,
    onPressStart: () => {
      vibrate('tap');
      startHoldVibration();
    },
    onRelease: stopHoldVibration,
    // Tahan penuh 3 detik = konfirmasi fisik: langsung aktifkan SOS.
    onHoldComplete: () => {
      stopHoldVibration();
      if (isSosActive) {
        vibrate('confirm');
        return;
      }
      if (onHoldActivateSos) {
        onHoldActivateSos();
      } else {
        triggerSos();
      }
    },
    onTap: triggerSos,
  });

  const contacts = BANDUNG_EMERGENCY_CONTACTS.filter((c) => {
    if (selectedCategory === null) return true;
    return c.category === selectedCategory;
  });

  return (
    <div className="bw-lock-x h-full overflow-y-auto overflow-x-hidden bg-slate-50 dark:bg-slate-950 px-4 pt-4 pb-8 transition-colors">
      <div className="max-w-2xl mx-auto space-y-4">
        {/* Pusat Darurat SOS — Tombol Bulat Besar */}
        <div className="relative p-6 bg-white dark:bg-slate-900 rounded-2xl border border-red-200 dark:border-red-900/60 flex flex-col items-center text-center">
          {onOpenQuickHelp && (
            <button
              type="button"
              onClick={onOpenQuickHelp}
              title="Cara pakai halaman ini"
              aria-label="Buka bantuan cara pakai halaman SOS"
              className="absolute top-3 right-3 min-h-[36px] px-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <HelpCircle className="w-4 h-4" />
              <span className="hidden sm:inline">Panduan</span>
            </button>
          )}
          <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Pusat Darurat SOS
          </h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Posisi Anda: {currentLatitude.toFixed(5)},{' '}
            {currentLongitude.toFixed(5)}
          </p>

          <div className="relative my-5 flex items-center justify-center">
            <span
              aria-hidden="true"
              className="absolute w-48 h-48 rounded-full bg-red-500/20 dark:bg-red-500/25 animate-ping"
              style={{ animationDuration: '2.4s' }}
            />
            <span
              aria-hidden="true"
              className="absolute w-48 h-48 rounded-full border-4 border-red-200 dark:border-red-900/70"
            />

            <div className="relative w-44 h-44">
              {/* Cincin progres gestur tahan (digerakkan animasi CSS) */}
              <svg
                aria-hidden="true"
                viewBox="0 0 176 176"
                className="absolute inset-0 -rotate-90 pointer-events-none"
                style={HOLD_RING_STYLE}
              >
                <circle
                  cx="88"
                  cy="88"
                  r={HOLD_RING_RADIUS}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="5"
                  className="text-red-300/60 dark:text-red-900/70"
                />
                <circle
                  cx="88"
                  cy="88"
                  r={HOLD_RING_RADIUS}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="5"
                  strokeLinecap="round"
                  className={`text-white bw-hold-ring ${
                    sosHold.isHolding ? 'bw-hold-ring-active' : ''
                  }`}
                />
              </svg>

              <button
                type="button"
                onPointerDown={sosHold.onPointerDown}
                onPointerMove={sosHold.onPointerMove}
                onPointerUp={sosHold.onPointerUp}
                onPointerCancel={sosHold.onPointerCancel}
                onPointerLeave={sosHold.onPointerLeave}
                onClick={sosHold.onClick}
                onContextMenu={(event) => event.preventDefault()}
                aria-label={
                  isSosActive
                    ? 'SOS sedang aktif. Gunakan tombol Matikan SOS di bawah.'
                    : `Tahan ${SOS_HOLD_SECONDS} detik untuk langsung mengaktifkan SOS, atau ketuk sekali untuk hitung mundur`
                }
                className="relative w-44 h-44 rounded-full bg-red-600 hover:bg-red-700 active:scale-95 text-white shadow-xl shadow-red-600/30 flex flex-col items-center justify-center cursor-pointer transition-all select-none touch-none"
              >
                <span className="text-5xl font-black tracking-wider leading-none">
                  SOS
                </span>
                <span className="mt-2 text-[11px] font-bold uppercase tracking-widest text-red-100">
                  {isSosActive
                    ? 'SOS SEDANG AKTIF'
                    : `TAHAN ${SOS_HOLD_SECONDS} DTK · LANGSUNG`}
                </span>
              </button>
            </div>
          </div>

          <p className="text-xs text-slate-500 dark:text-slate-400">
            {isSosActive
              ? 'SOS sedang aktif — lokasi dan Medical ID Anda sudah dibagikan ke Circle. Hentikan lewat tombol di bawah bila keadaan sudah aman.'
              : `Tahan tombol SOS ${SOS_HOLD_SECONDS} detik untuk langsung mengaktifkan SOS. Ketuk sekali bila ingin lewat hitung mundur ${SOS_COUNTDOWN_SECONDS} detik dulu.`}
          </p>

          {isSosActive && onStopSos && (
            <button
              type="button"
              onClick={onStopSos}
              className="mt-3 w-full min-h-[52px] rounded-xl bg-green-600 hover:bg-green-700 text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
            >
              <ShieldCheck className="w-5 h-5" />
              Matikan SOS
            </button>
          )}
        </div>

        {/* Panggilan Darurat Langsung: Polisi 110, Ambulans 119, Damkar 113 */}
        <SosTriCall originLatitude={currentLatitude} originLongitude={currentLongitude} hasGpsFix={true} />

        {/* Menu Cepat Kirim SOS ke WhatsApp Darurat (Maks. 7 Kontak) */}
        <WhatsappSosSenderPanel
          userProfile={userProfile}
          activeIncident={activeIncident}
          latitude={currentLatitude}
          longitude={currentLongitude}
          onOpenWhatsappSettings={onOpenWhatsappSettings}
        />

        {/* Fasilitas Darurat Terdekat (IGD RS & Pos Damkar Bandung Raya) */}
        <EmergencyFacilitiesPanel
          originLatitude={currentLatitude}
          originLongitude={currentLongitude}
        />

        {/* Grid 2 Kolom Pilihan Unit Darurat Besar (~88px tinggi) */}
        <div>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-2.5">
            Pilih Unit Layanan Darurat
          </h3>
          <div className="grid grid-cols-2 gap-3">
            {CATEGORY_TILES.map((tile) => {
              const isSelected = selectedCategory === tile.key;
              return (
                <button
                  key={tile.label}
                  type="button"
                  onClick={() => setSelectedCategory(tile.key)}
                  aria-pressed={isSelected}
                  className={`min-h-[88px] p-3.5 rounded-2xl border flex items-center gap-3 text-left cursor-pointer transition ${
                    isSelected
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100 shadow-md'
                      : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/80'
                  }`}
                >
                  <span
                    className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 ${
                      isSelected
                        ? 'bg-white/15 dark:bg-slate-900/15 text-current'
                        : tile.accentClasses
                    }`}
                  >
                    {tile.icon}
                  </span>
                  <span className="text-[15px] font-extrabold leading-tight">
                    {tile.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Daftar Kontak Layanan Darurat */}
        <div className="space-y-2.5">
          {contacts.map((contact) => (
            <div
              key={contact.id}
              className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                  {contact.name}
                </h4>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                  {contact.coverageArea}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {contact.address}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  ExternalActionService.callNumber(contact.phoneNumber)
                }
                className="px-3.5 py-2 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Phone className="w-4 h-4" />
                {contact.phoneNumber}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
