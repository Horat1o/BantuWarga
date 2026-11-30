import { Ambulance, Cross, Flame, Navigation, Phone, Shield } from 'lucide-react';
import type { ReactNode } from 'react';
import { EMERGENCY_FACILITIES } from '../data/emergencyFacilities';
import {
  buildFacilityDirectionsUrl,
  buildFacilityTelHref,
  formatFacilityDistance,
  resolveEmergencyQuickCallTargets,
} from '../utils/facilityHelpers';

interface TriCallItem {
  id: string;
  label: string;
  subtitle: string;
  phoneNumber: string;
  icon: ReactNode;
  rowClasses: string;
}

const TRI_CALLS: TriCallItem[] = [
  {
    id: 'polisi',
    label: 'Polisi',
    subtitle: 'Kepolisian 24 jam',
    phoneNumber: '110',
    icon: <Shield className="w-6 h-6" />,
    rowClasses:
      'bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white',
  },
  {
    id: 'ambulans',
    label: 'Ambulans',
    subtitle: 'Gawat darurat medis & IGD',
    phoneNumber: '119',
    icon: <Ambulance className="w-6 h-6" />,
    rowClasses: 'bg-rose-600 hover:bg-rose-700 text-white',
  },
  {
    id: 'damkar',
    label: 'Damkar',
    subtitle: 'Pemadam kebakaran',
    phoneNumber: '113',
    icon: <Flame className="w-6 h-6" />,
    rowClasses: 'bg-orange-600 hover:bg-orange-700 text-white',
  },
];

interface SosTriCallProps {
  /** Lintang posisi pengguna saat ini, untuk mencari fasilitas terdekat. */
  originLatitude: number;
  /** Bujur posisi pengguna saat ini. */
  originLongitude: number;
  /** Apakah koordinat berasal dari perbaikan GPS nyata. */
  hasGpsFix?: boolean;
}

interface NearestFacilityRowProps {
  label: string;
  phoneNumber: string;
  href: string;
  subtitle: string;
  directionsUrl: string | null;
  icon: ReactNode;
  rowClasses: string;
}

/** Satu baris layanan terdekat: aksi telepon utama plus tautan kecil "Rute". */
function NearestFacilityRow({
  label,
  phoneNumber,
  href,
  subtitle,
  directionsUrl,
  icon,
  rowClasses,
}: NearestFacilityRowProps) {
  return (
    <div
      className={`w-full min-h-[64px] rounded-2xl shadow-sm flex items-center transition-colors ${rowClasses}`}
    >
      <a
        href={href}
        aria-label={`Telepon ${label}`}
        className="flex-1 min-w-0 self-stretch px-4 py-3 flex items-center gap-3.5 active:scale-[0.99] transition"
      >
        <span
          aria-hidden="true"
          className="w-11 h-11 rounded-xl bg-white/20 dark:bg-slate-900/30 flex items-center justify-center shrink-0"
        >
          {icon}
        </span>
        <span className="flex-1 min-w-0 text-left">
          <span className="block text-[15px] font-black leading-tight">
            {label}
          </span>
          <span className="block text-xs font-semibold opacity-85 truncate mt-0.5 tabular-nums">
            {subtitle}
          </span>
        </span>
        <span className="flex items-center gap-1.5 shrink-0">
          <Phone className="w-4 h-4 opacity-90" aria-hidden="true" />
          <span className="text-sm font-black tabular-nums leading-none">
            {phoneNumber}
          </span>
        </span>
      </a>
      {directionsUrl && (
        <a
          href={directionsUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Buka rute ke ${label}`}
          className="mx-3 min-w-[72px] min-h-[40px] px-3 rounded-xl bg-white/20 dark:bg-slate-900/30 hover:bg-white/30 dark:hover:bg-slate-900/50 flex items-center justify-center gap-1.5 text-xs font-bold shrink-0 transition"
        >
          <Navigation className="w-4 h-4" aria-hidden="true" />
          Rute
        </a>
      )}
    </div>
  );
}

/**
 * Panggilan darurat langsung: tiga nomor nasional (Polisi 110, Ambulans 119,
 * Damkar 113) diikuti aksi "IGD Terdekat" dan "Damkar Terdekat" yang dihitung
 * dari posisi GPS pengguna terhadap dataset fasilitas Bandung Raya.
 */
export function SosTriCall({
  originLatitude,
  originLongitude,
  hasGpsFix = true,
}: SosTriCallProps) {
  const { nearestIgd, nearestDamkar, usingDefaultLocation } =
    resolveEmergencyQuickCallTargets({
      facilities: EMERGENCY_FACILITIES,
      originLat: originLatitude,
      originLng: originLongitude,
      hasGpsFix,
    });

  const igdSubtitle =
    nearestIgd && !usingDefaultLocation
      ? `${nearestIgd.nama} · ${formatFacilityDistance(nearestIgd.distanceMeters)}`
      : 'Default Bandung';
  const damkarSubtitle =
    nearestDamkar && !usingDefaultLocation
      ? `${nearestDamkar.nama} · ${formatFacilityDistance(nearestDamkar.distanceMeters)}`
      : 'Default Bandung';

  const igdDirectionsUrl =
    nearestIgd && !usingDefaultLocation
      ? buildFacilityDirectionsUrl(
          nearestIgd.koordinat.lat,
          nearestIgd.koordinat.lng,
        )
      : null;
  const damkarDirectionsUrl =
    nearestDamkar && !usingDefaultLocation
      ? buildFacilityDirectionsUrl(
          nearestDamkar.koordinat.lat,
          nearestDamkar.koordinat.lng,
        )
      : null;

  return (
    <section
      aria-label="Panggilan darurat Polisi, Ambulans, Damkar, dan layanan terdekat"
      className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2.5"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[15px] font-extrabold text-slate-900 dark:text-white">
          Panggilan Darurat Langsung
        </h3>
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          24 Jam
        </span>
      </div>

      <div className="space-y-2.5">
        {TRI_CALLS.map((item) => (
          <a
            key={item.id}
            href={`tel:${item.phoneNumber}`}
            aria-label={`Telepon ${item.label} di nomor ${item.phoneNumber}`}
            className={`w-full min-h-[64px] px-4 py-3 rounded-2xl shadow-sm flex items-center gap-3.5 active:scale-[0.99] transition ${item.rowClasses}`}
          >
            <span
              aria-hidden="true"
              className="w-11 h-11 rounded-xl bg-white/20 dark:bg-slate-900/30 flex items-center justify-center shrink-0"
            >
              {item.icon}
            </span>
            <span className="flex-1 min-w-0 text-left">
              <span className="block text-[15px] font-black leading-tight">
                {item.label}
              </span>
              <span className="block text-xs font-semibold opacity-85 truncate mt-0.5">
                {item.subtitle}
              </span>
            </span>
            <span className="flex items-center gap-1.5 shrink-0">
              <Phone className="w-4 h-4 opacity-90" aria-hidden="true" />
              <span className="text-base font-black tabular-nums leading-none">
                {item.phoneNumber}
              </span>
            </span>
          </a>
        ))}

        <NearestFacilityRow
          label="IGD Terdekat"
          phoneNumber={nearestIgd ? nearestIgd.telepon : '119'}
          href={nearestIgd ? buildFacilityTelHref(nearestIgd.telepon) : 'tel:119'}
          subtitle={igdSubtitle}
          directionsUrl={igdDirectionsUrl}
          icon={<Cross className="w-6 h-6" />}
          rowClasses="bg-rose-600 hover:bg-rose-700 text-white"
        />

        <NearestFacilityRow
          label="Damkar Terdekat"
          phoneNumber={nearestDamkar ? nearestDamkar.telepon : '113'}
          href={
            nearestDamkar
              ? buildFacilityTelHref(nearestDamkar.telepon)
              : 'tel:113'
          }
          subtitle={damkarSubtitle}
          directionsUrl={damkarDirectionsUrl}
          icon={<Flame className="w-6 h-6" />}
          rowClasses="bg-orange-600 hover:bg-orange-700 text-white"
        />
      </div>
    </section>
  );
}
