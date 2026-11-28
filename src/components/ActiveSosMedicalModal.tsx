import {
  AlertTriangle,
  Clock,
  Droplets,
  HeartPulse,
  MapPin,
  Navigation,
  Phone,
  Pill,
  ShieldAlert,
  ShieldCheck,
  User,
  X,
} from 'lucide-react';
import { COMMUNITY_SAFETY_CAUTION_NOTE } from '../models/emergencyIncident';
import {
  buildFacilityDirectionsUrl,
  buildFacilityTelHref,
  formatFacilityDistance,
} from '../utils/facilityHelpers';
import {
  formatRelativeElapsedTime,
  type ActiveSosBeaconWithDistance,
} from '../utils/sosBeaconHelpers';
import { SosViewerQuickCalls } from './SosViewerQuickCalls';

interface ActiveSosMedicalModalProps {
  beacon: ActiveSosBeaconWithDistance;
  currentUserId: string;
  onClose: () => void;
  onResolveOwnSos?: (sosId: string) => Promise<void> | void;
}

export function ActiveSosMedicalModal({
  beacon,
  currentUserId,
  onClose,
  onResolveOwnSos,
}: ActiveSosMedicalModalProps) {
  const card = beacon.medicalCard;
  const isOwnBeacon = beacon.victimUserId === currentUserId;
  const victimName = card?.fullName?.trim() || 'Warga BantuWarga';
  const bloodType = card?.bloodType?.trim();
  const allergies = card?.allergies?.trim();
  const conditions = card?.medicalConditions?.trim();
  const medications = card?.medications?.trim();
  const notes = card?.notes?.trim();
  const contactName = card?.emergencyContactName?.trim() || 'Kontak Darurat';
  const contactPhone = card?.emergencyContactPhone?.trim() || '';

  const elapsedText = formatRelativeElapsedTime(beacon.startedAtMs);
  const distanceText = formatFacilityDistance(beacon.distanceMeters);
  const directionsHref = buildFacilityDirectionsUrl(
    beacon.latitude,
    beacon.longitude,
  );

  return (
    <div
      className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="active-sos-modal-title"
        className="w-full max-w-md bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-2xl border border-red-200 dark:border-red-900/70 shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Darurat */}
        <div className="px-5 py-4 bg-red-600 text-white flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-800/90 text-[11px] font-black uppercase tracking-wider">
                <AlertTriangle className="w-3.5 h-3.5" />
                SOS AKTIF
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-red-100 tabular-nums">
                <Clock className="w-3.5 h-3.5" />
                {elapsedText}
              </span>
              <span className="inline-flex items-center gap-1 text-xs font-bold text-red-100 tabular-nums">
                <MapPin className="w-3.5 h-3.5" />
                {distanceText}
              </span>
            </div>
            <h3
              id="active-sos-modal-title"
              className="mt-1.5 text-lg font-extrabold tracking-tight leading-snug"
            >
              Medical ID &amp; Info Kejadian
            </h3>
          </div>

          <button
            type="button"
            aria-label="Tutup kartu Medical ID"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] rounded-xl bg-red-700/80 hover:bg-red-800 text-white flex items-center justify-center cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Konten Medical ID */}
        <div className="bw-member-sheet-scroll flex-1 overflow-y-auto p-5 space-y-4">
          {/* Identitas Korban + Badge Golongan Darah Kontras Tinggi */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1">
                <User className="w-3.5 h-3.5" />
                Nama Warga
              </p>
              <p className="mt-0.5 text-base font-extrabold text-slate-900 dark:text-white truncate">
                {victimName}
              </p>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                Koordinat: {beacon.latitude.toFixed(5)},{' '}
                {beacon.longitude.toFixed(5)}
              </p>
            </div>

            <div
              className={`px-3.5 py-2 rounded-xl shrink-0 text-center min-w-[82px] border ${
                bloodType
                  ? 'bg-red-600 text-white border-red-700 shadow-sm'
                  : 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600'
              }`}
            >
              <p
                className={`text-[10px] font-bold uppercase tracking-wider flex items-center justify-center gap-1 ${
                  bloodType
                    ? 'text-red-100'
                    : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                <Droplets className="w-3 h-3" />
                Gol. Darah
              </p>
              <p className="text-xl font-black leading-tight mt-0.5">
                {bloodType || '—'}
              </p>
            </div>
          </div>

          {card ? (
            <div className="space-y-2.5">
              <div className="p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/80">
                <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                  Alergi Obat / Makanan
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {allergies || 'Tidak ada catatan alergi'}
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-white dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                  <HeartPulse className="w-3.5 h-3.5 shrink-0 text-red-600 dark:text-red-400" />
                  Kondisi Medis Kritis
                </p>
                <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  {conditions || 'Tidak ada catatan kondisi medis'}
                </p>
              </div>

              {medications && (
                <div className="p-3.5 rounded-xl bg-white dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <Pill className="w-3.5 h-3.5 shrink-0 text-blue-600 dark:text-blue-400" />
                    Obat Darurat / Rutin
                  </p>
                  <p className="mt-1 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {medications}
                  </p>
                </div>
              )}

              {notes && (
                <div className="p-3.5 rounded-xl bg-white dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Catatan Tambahan
                  </p>
                  <p className="mt-1 text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
                    {notes}
                  </p>
                </div>
              )}

              {/* Tombol Panggil Kontak Darurat Korban */}
              <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Kontak Darurat Korban
                  </p>
                  <p className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white truncate">
                    {contactName}
                  </p>
                  <p className="text-xs font-mono text-slate-600 dark:text-slate-300 tabular-nums">
                    {contactPhone || 'Nomor belum diisi'}
                  </p>
                </div>

                {contactPhone && (
                  <a
                    href={buildFacilityTelHref(contactPhone)}
                    className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold inline-flex items-center gap-1.5 shrink-0 shadow-xs"
                  >
                    <Phone className="w-4 h-4" />
                    Hubungi
                  </a>
                )}
              </div>
            </div>
          ) : (
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300">
              Pemilik akun memilih untuk tidak menyertakan rincian Medical ID
              pada beacon SOS ini. Gunakan navigasi dan koordinasikan dengan
              layanan darurat setempat.
            </div>
          )}

          {/* Peringatan Keselamatan Penolong */}
          <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
            {COMMUNITY_SAFETY_CAUTION_NOTE}
          </div>

          {/* Aksi Navigasi & Panggilan Darurat Lengkap untuk Penolong */}
          <div className="space-y-3 pt-1">
            <a
              href={directionsHref}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full min-h-[54px] px-4 rounded-2xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-sm font-extrabold flex items-center justify-center gap-2 shadow-md transition"
            >
              <Navigation className="w-5 h-5" />
              Direct Me There
            </a>

            <SosViewerQuickCalls
              originLat={beacon.latitude}
              originLng={beacon.longitude}
            />

            {isOwnBeacon && onResolveOwnSos && (
              <button
                type="button"
                onClick={() => void onResolveOwnSos(beacon.sosId)}
                className="w-full min-h-[50px] px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <ShieldCheck className="w-5 h-5" />
                Saya Sudah Aman (Hentikan SOS)
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
