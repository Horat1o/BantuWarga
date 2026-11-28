import { useMemo } from 'react';
import { Cross, Flame, PhoneCall, ShieldAlert } from 'lucide-react';
import { EMERGENCY_FACILITIES } from '../data/emergencyFacilities';
import {
  buildFacilityTelHref,
  formatFacilityDistance,
  resolveEmergencyQuickCallTargets,
} from '../utils/facilityHelpers';

interface SosViewerQuickCallsProps {
  originLat: number;
  originLng: number;
  hasGpsFix?: boolean;
  compact?: boolean;
}

export function SosViewerQuickCalls({
  originLat,
  originLng,
  hasGpsFix = true,
  compact = false,
}: SosViewerQuickCallsProps) {
  const { nearestIgd, nearestDamkar } = useMemo(
    () =>
      resolveEmergencyQuickCallTargets({
        facilities: EMERGENCY_FACILITIES,
        originLat,
        originLng,
        hasGpsFix,
      }),
    [originLat, originLng, hasGpsFix],
  );

  if (compact) {
    return (
      <div className="space-y-1.5 pt-0.5">
        <p className="text-[11px] font-bold text-red-100 uppercase tracking-wide">
          Panggil Layanan Darurat Terdekat
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
          <a
            href={
              nearestIgd ? buildFacilityTelHref(nearestIgd.telepon) : 'tel:119'
            }
            className="min-h-[44px] px-2.5 py-1.5 rounded-xl bg-rose-900/85 hover:bg-rose-950 text-white border border-rose-300/30 flex items-center gap-2 transition"
          >
            <Cross className="w-4 h-4 shrink-0 text-rose-200" />
            <span className="min-w-0 flex-1 text-left">
              <span className="block text-[11px] font-extrabold leading-tight truncate">
                Ambulans / IGD
              </span>
              <span className="block text-[10px] text-rose-100 truncate tabular-nums">
                {nearestIgd
                  ? `${nearestIgd.nama} · ${formatFacilityDistance(nearestIgd.distanceMeters)}`
                  : 'IGD Nasional · 119'}
              </span>
            </span>
          </a>

          <a
            href={
              nearestDamkar
                ? buildFacilityTelHref(nearestDamkar.telepon)
                : 'tel:113'
            }
            className="min-h-[44px] px-2.5 py-1.5 rounded-xl bg-orange-700 hover:bg-orange-800 text-white border border-orange-300/30 flex items-center gap-2 transition"
          >
            <Flame className="w-4 h-4 shrink-0 text-orange-200" />
            <span className="min-w-0 flex-1 text-left">
              <span className="block text-[11px] font-extrabold leading-tight truncate">
                Damkar Terdekat
              </span>
              <span className="block text-[10px] text-orange-100 truncate tabular-nums">
                {nearestDamkar
                  ? `${nearestDamkar.nama} · ${formatFacilityDistance(nearestDamkar.distanceMeters)}`
                  : 'Damkar Nasional · 113'}
              </span>
            </span>
          </a>

          <a
            href="tel:110"
            className="min-h-[44px] px-2.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white border border-white/15 flex items-center gap-2 transition"
          >
            <ShieldAlert className="w-4 h-4 shrink-0 text-slate-200" />
            <span className="min-w-0 flex-1 text-left">
              <span className="block text-[11px] font-extrabold leading-tight truncate tabular-nums">
                Polisi / Kedaruratan
              </span>
              <span className="block text-[10px] text-slate-300 truncate tabular-nums">
                Hubungi 110 (24 Jam)
              </span>
            </span>
          </a>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
        Panggil Layanan Darurat Dekat Lokasi Kejadian
      </p>

      {/* Ambulans / IGD Terdekat + Cadangan 119 */}
      <div className="flex items-stretch gap-2">
        <a
          href={nearestIgd ? buildFacilityTelHref(nearestIgd.telepon) : 'tel:119'}
          className="flex-1 min-w-0 min-h-[54px] px-3.5 py-2.5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white flex items-center gap-3 shadow-xs transition"
        >
          <span
            aria-hidden="true"
            className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0"
          >
            <Cross className="w-5 h-5" />
          </span>
          <span className="flex-1 min-w-0 text-left">
            <span className="block text-xs font-black leading-tight">
              Ambulans / IGD Terdekat
            </span>
            <span className="block text-[11px] text-rose-100 truncate mt-0.5 tabular-nums">
              {nearestIgd
                ? `${nearestIgd.nama} · ${formatFacilityDistance(nearestIgd.distanceMeters)}`
                : 'Layanan IGD & Ambulans · 119'}
            </span>
          </span>
          <PhoneCall className="w-4 h-4 shrink-0 opacity-90" aria-hidden="true" />
        </a>

        <a
          href="tel:119"
          aria-label="Cadangan Ambulans Darurat 119"
          className="min-h-[54px] px-3 rounded-2xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/60 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-rose-800 dark:text-rose-200 flex flex-col items-center justify-center shrink-0 transition"
        >
          <span className="text-[9px] font-bold uppercase tracking-wider">
            Ambulans
          </span>
          <span className="text-sm font-black tabular-nums leading-tight">
            119
          </span>
        </a>
      </div>

      {/* Pemadam Kebakaran Terdekat + Cadangan 113 */}
      <div className="flex items-stretch gap-2">
        <a
          href={
            nearestDamkar
              ? buildFacilityTelHref(nearestDamkar.telepon)
              : 'tel:113'
          }
          className="flex-1 min-w-0 min-h-[54px] px-3.5 py-2.5 rounded-2xl bg-orange-600 hover:bg-orange-700 text-white flex items-center gap-3 shadow-xs transition"
        >
          <span
            aria-hidden="true"
            className="w-9 h-9 rounded-xl bg-white/20 flex items-center justify-center shrink-0"
          >
            <Flame className="w-5 h-5" />
          </span>
          <span className="flex-1 min-w-0 text-left">
            <span className="block text-xs font-black leading-tight">
              Pemadam Kebakaran Terdekat
            </span>
            <span className="block text-[11px] text-orange-100 truncate mt-0.5 tabular-nums">
              {nearestDamkar
                ? `${nearestDamkar.nama} · ${formatFacilityDistance(nearestDamkar.distanceMeters)}`
                : 'Pemadam Kebakaran · 113'}
            </span>
          </span>
          <PhoneCall className="w-4 h-4 shrink-0 opacity-90" aria-hidden="true" />
        </a>

        <a
          href="tel:113"
          aria-label="Cadangan Damkar Nasional 113"
          className="min-h-[54px] px-3 rounded-2xl border border-orange-300 dark:border-orange-800 bg-orange-50 dark:bg-orange-950/60 hover:bg-orange-100 dark:hover:bg-orange-900/60 text-orange-800 dark:text-orange-200 flex flex-col items-center justify-center shrink-0 transition"
        >
          <span className="text-[9px] font-bold uppercase tracking-wider">
            Damkar
          </span>
          <span className="text-sm font-black tabular-nums leading-tight">
            113
          </span>
        </a>
      </div>

      {/* Polisi / Kedaruratan 110 */}
      <a
        href="tel:110"
        className="w-full min-h-[52px] px-3.5 py-2.5 rounded-2xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-white flex items-center gap-3 transition"
      >
        <span
          aria-hidden="true"
          className="w-9 h-9 rounded-xl bg-slate-900/10 dark:bg-white/10 flex items-center justify-center shrink-0"
        >
          <ShieldAlert className="w-5 h-5" />
        </span>
        <span className="flex-1 min-w-0 text-left">
          <span className="block text-xs font-black leading-tight tabular-nums">
            Polisi / Kedaruratan · 110
          </span>
          <span className="block text-[11px] text-slate-600 dark:text-slate-300 truncate mt-0.5">
            Panggilan Darurat Kepolisian 24 Jam
          </span>
        </span>
        <PhoneCall className="w-4 h-4 shrink-0 opacity-80" aria-hidden="true" />
      </a>
    </div>
  );
}
