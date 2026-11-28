import { useMemo } from 'react';
import { Cross, Flame, ListFilter, PhoneCall, ShieldAlert } from 'lucide-react';
import { EMERGENCY_FACILITIES } from '../data/emergencyFacilities';
import {
  buildFacilityTelHref,
  formatFacilityDistance,
  resolveEmergencyQuickCallTargets,
} from '../utils/facilityHelpers';

interface SosQuickCallCardProps {
  originLatitude: number;
  originLongitude: number;
  hasGpsFix: boolean;
  onOpenFacilitiesDirectory?: () => void;
}

export function SosQuickCallCard({
  originLatitude,
  originLongitude,
  hasGpsFix,
  onOpenFacilitiesDirectory,
}: SosQuickCallCardProps) {
  const { nearestIgd, nearestDamkar, usingDefaultLocation } = useMemo(
    () =>
      resolveEmergencyQuickCallTargets({
        facilities: EMERGENCY_FACILITIES,
        originLat: originLatitude,
        originLng: originLongitude,
        hasGpsFix,
      }),
    [originLatitude, originLongitude, hasGpsFix],
  );

  const igdSubtitle = nearestIgd
    ? `${nearestIgd.nama} · ${
        usingDefaultLocation
          ? 'Default Bandung'
          : formatFacilityDistance(nearestIgd.distanceMeters)
      }`
    : 'Layanan Ambulans & IGD 24 Jam · 119';

  const damkarSubtitle = nearestDamkar
    ? `${nearestDamkar.nama} · ${
        usingDefaultLocation
          ? 'Default Bandung'
          : formatFacilityDistance(nearestDamkar.distanceMeters)
      }`
    : 'Panggilan Damkar Nasional 24 Jam · 113';

  return (
    <section
      aria-label="Panggilan Darurat Cepat"
      className="w-full rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-4 shadow-xl space-y-3"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-extrabold text-slate-900 dark:text-white tracking-tight">
            Panggilan Darurat Cepat
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
            {usingDefaultLocation
              ? 'GPS belum aktif · Memakai rujukan default Bandung Raya'
              : 'Otomatis diarahkan ke layanan terdekat dari posisi GPS Anda'}
          </p>
        </div>

        {onOpenFacilitiesDirectory && (
          <button
            type="button"
            onClick={onOpenFacilitiesDirectory}
            aria-label="Lihat semua daftar IGD dan Damkar"
            className="min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition"
          >
            <ListFilter className="w-3.5 h-3.5 shrink-0" />
            Daftar IGD
          </button>
        )}
      </div>

      <div className="space-y-3">
        {/* Tombol 1: IGD Rumah Sakit Terdekat */}
        <a
          href={nearestIgd ? buildFacilityTelHref(nearestIgd.telepon) : 'tel:119'}
          className="w-full min-h-[62px] px-4 py-3 rounded-2xl bg-rose-600 hover:bg-rose-700 active:scale-[0.99] text-white shadow-sm flex items-center gap-3.5 transition"
        >
          <span
            aria-hidden="true"
            className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center shrink-0"
          >
            <Cross className="w-6 h-6" />
          </span>
          <span className="flex-1 min-w-0 text-left">
            <span className="block text-[15px] font-black leading-tight">
              IGD Rumah Sakit Terdekat
            </span>
            <span className="block text-xs font-semibold text-rose-100 truncate mt-0.5 tabular-nums">
              {igdSubtitle}
            </span>
          </span>
          <PhoneCall className="w-5 h-5 shrink-0 text-white/90" aria-hidden="true" />
        </a>

        {/* Tombol 2: Polisi Darurat 110 */}
        <a
          href="tel:110"
          className="w-full min-h-[62px] px-4 py-3 rounded-2xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white active:scale-[0.99] text-white dark:text-slate-900 shadow-sm flex items-center gap-3.5 transition"
        >
          <span
            aria-hidden="true"
            className="w-11 h-11 rounded-xl bg-white/15 dark:bg-slate-900/15 flex items-center justify-center shrink-0"
          >
            <ShieldAlert className="w-6 h-6" />
          </span>
          <span className="flex-1 min-w-0 text-left">
            <span className="block text-[15px] font-black leading-tight tabular-nums">
              Hubungi Polisi · 110
            </span>
            <span className="block text-xs font-semibold text-slate-300 dark:text-slate-600 truncate mt-0.5">
              Panggilan Darurat Kepolisian 24 Jam
            </span>
          </span>
          <PhoneCall className="w-5 h-5 shrink-0 opacity-90" aria-hidden="true" />
        </a>

        {/* Tombol 3: Pemadam Kebakaran Terdekat (+ Cadangan 113) */}
        <div className="flex items-stretch gap-2">
          <a
            href={
              nearestDamkar
                ? buildFacilityTelHref(nearestDamkar.telepon)
                : 'tel:113'
            }
            className="flex-1 min-w-0 min-h-[62px] px-4 py-3 rounded-2xl bg-orange-600 hover:bg-orange-700 active:scale-[0.99] text-white shadow-sm flex items-center gap-3.5 transition"
          >
            <span
              aria-hidden="true"
              className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center shrink-0"
            >
              <Flame className="w-6 h-6" />
            </span>
            <span className="flex-1 min-w-0 text-left">
              <span className="block text-[15px] font-black leading-tight">
                {nearestDamkar
                  ? 'Pemadam Kebakaran Terdekat'
                  : 'Pemadam Kebakaran · 113'}
              </span>
              <span className="block text-xs font-semibold text-orange-100 truncate mt-0.5 tabular-nums">
                {damkarSubtitle}
              </span>
            </span>
            <PhoneCall className="w-5 h-5 shrink-0 text-white/90" aria-hidden="true" />
          </a>

          {nearestDamkar && (
            <a
              href="tel:113"
              aria-label="Cadangan panggilan Damkar Nasional 113"
              className="min-h-[62px] px-3.5 rounded-2xl border-2 border-orange-600 dark:border-orange-500 bg-orange-50 dark:bg-orange-950/60 hover:bg-orange-100 dark:hover:bg-orange-900/60 text-orange-800 dark:text-orange-200 flex flex-col items-center justify-center shrink-0 transition"
            >
              <span className="text-[10px] font-bold uppercase tracking-wider leading-none">
                Darurat
              </span>
              <span className="text-base font-black tabular-nums leading-tight mt-0.5">
                113
              </span>
            </a>
          )}
        </div>
      </div>
    </section>
  );
}
