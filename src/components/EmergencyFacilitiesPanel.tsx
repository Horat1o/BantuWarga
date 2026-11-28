import { useMemo, useState } from 'react';
import {
  Cross,
  Flame,
  MapPin,
  Navigation,
  Phone,
  Search,
} from 'lucide-react';
import {
  EMERGENCY_FACILITIES,
  FACILITY_CATEGORIES,
  FACILITY_WILAYAH_OPTIONS,
  type BandungRayaWilayah,
  type EmergencyFacilityCategory,
} from '../data/emergencyFacilities';
import {
  buildFacilityDirectionsUrl,
  buildFacilityTelHref,
  filterAndSortFacilities,
  formatFacilityDistance,
  type EmergencyFacilityWithDistance,
} from '../utils/facilityHelpers';

interface EmergencyFacilitiesPanelProps {
  originLatitude: number;
  originLongitude: number;
  onFocusFacility?: (facility: EmergencyFacilityWithDistance) => void;
  compactHeader?: boolean;
}

export function EmergencyFacilitiesPanel({
  originLatitude,
  originLongitude,
  onFocusFacility,
  compactHeader = false,
}: EmergencyFacilitiesPanelProps) {
  const [selectedCategory, setSelectedCategory] = useState<
    'ALL' | EmergencyFacilityCategory
  >('ALL');
  const [selectedWilayah, setSelectedWilayah] = useState<
    'ALL' | BandungRayaWilayah
  >('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredFacilities = useMemo(
    () =>
      filterAndSortFacilities({
        facilities: EMERGENCY_FACILITIES,
        originLat: originLatitude,
        originLng: originLongitude,
        kategori: selectedCategory,
        wilayah: selectedWilayah,
        searchQuery,
      }),
    [
      originLatitude,
      originLongitude,
      selectedCategory,
      selectedWilayah,
      searchQuery,
    ],
  );

  const hasActiveFilter =
    selectedCategory !== 'ALL' ||
    selectedWilayah !== 'ALL' ||
    searchQuery.trim() !== '';

  return (
    <section
      aria-label="Fasilitas Darurat Terdekat Bandung Raya"
      className="space-y-3"
    >
      {!compactHeader && (
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Fasilitas Darurat Terdekat (Bandung Raya)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 tabular-nums">
              IGD Rumah Sakit &amp; Pos Damkar · Tersedia offline ·{' '}
              {filteredFacilities.length} lokasi
            </p>
          </div>
        </div>
      )}

      {/* Search Bar */}
      <div className="relative">
        <label htmlFor="bw-facility-search" className="sr-only">
          Cari rumah sakit IGD atau pos damkar
        </label>
        <Search className="w-4 h-4 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          id="bw-facility-search"
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Cari nama RS, pos damkar, atau jalan..."
          className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-slate-900 dark:focus:ring-slate-200"
        />
      </div>

      {/* Category Filter */}
      <div
        role="group"
        aria-label="Filter kategori fasilitas"
        className="grid grid-cols-3 gap-2"
      >
        {FACILITY_CATEGORIES.map((cat) => {
          const isSelected = selectedCategory === cat.value;
          return (
            <button
              key={cat.value}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setSelectedCategory(cat.value)}
              className={`min-h-[44px] px-3 py-2 rounded-xl text-xs font-bold border cursor-pointer transition ${
                isSelected
                  ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                  : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {cat.label}
            </button>
          );
        })}
      </div>

      {/* Wilayah Filter */}
      <div
        role="group"
        aria-label="Filter wilayah Bandung Raya"
        className="flex flex-wrap gap-1.5"
      >
        {FACILITY_WILAYAH_OPTIONS.map((opt) => {
          const isSelected = selectedWilayah === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              aria-pressed={isSelected}
              onClick={() => setSelectedWilayah(opt.value)}
              className={`min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                isSelected
                  ? 'bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 border-slate-800 dark:border-slate-200'
                  : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Facility List */}
      {filteredFacilities.length === 0 ? (
        <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-center space-y-2.5">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            Tidak ada fasilitas yang sesuai filter.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Coba ubah kata kunci, kategori, atau pilihan wilayah Bandung Raya.
          </p>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setSelectedCategory('ALL');
                setSelectedWilayah('ALL');
                setSearchQuery('');
              }}
              className="min-h-[44px] px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold cursor-pointer"
            >
              Reset Filter
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-2.5">
          {filteredFacilities.map((facility) => {
            const isIgd = facility.kategori === 'IGD';
            return (
              <article
                key={facility.id}
                className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3"
              >
                <div className="flex items-start gap-3">
                  <span
                    aria-hidden="true"
                    className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                      isIgd
                        ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/70 dark:text-rose-300'
                        : 'bg-orange-100 text-orange-700 dark:bg-orange-950/70 dark:text-orange-300'
                    }`}
                  >
                    {isIgd ? (
                      <Cross className="w-5 h-5" />
                    ) : (
                      <Flame className="w-5 h-5" />
                    )}
                  </span>

                  <div className="flex-1 min-w-0">
                    <h4 className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                      {facility.nama}
                    </h4>
                    <p className="mt-0.5 text-xs font-semibold tabular-nums text-slate-600 dark:text-slate-300">
                      <span
                        className={
                          isIgd
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-orange-700 dark:text-orange-400'
                        }
                      >
                        {isIgd ? 'IGD Rumah Sakit' : 'Pos Damkar'}
                      </span>
                      {' · '}
                      {facility.wilayah}
                      {' · '}
                      <span className="text-slate-900 dark:text-white font-bold">
                        {formatFacilityDistance(facility.distanceMeters)}
                      </span>
                    </p>
                    <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                      {facility.alamat}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={buildFacilityTelHref(facility.telepon)}
                    aria-label={`Telepon ${facility.nama} (${facility.telepon})`}
                    className="flex-1 min-w-[130px] min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 text-xs font-bold tabular-nums inline-flex items-center justify-center gap-1.5 transition"
                  >
                    <Phone className="w-4 h-4 shrink-0" />
                    {facility.telepon}
                  </a>

                  <a
                    href={buildFacilityDirectionsUrl(
                      facility.koordinat.lat,
                      facility.koordinat.lng,
                    )}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Rute Google Maps ke ${facility.nama}`}
                    className="flex-1 min-w-[120px] min-h-[44px] px-3.5 py-2 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
                  >
                    <Navigation className="w-4 h-4 shrink-0" />
                    Rute Maps
                  </a>

                  {onFocusFacility && (
                    <button
                      type="button"
                      onClick={() => onFocusFacility(facility)}
                      aria-label={`Lihat ${facility.nama} di peta`}
                      className="min-h-[44px] px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition shrink-0"
                    >
                      <MapPin className="w-4 h-4 shrink-0" />
                      Peta
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
