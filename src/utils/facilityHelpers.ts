import type {
  BandungRayaWilayah,
  EmergencyFacility,
  EmergencyFacilityCategory,
} from '../data/emergencyFacilities';
import { calculateHaversineMeters } from './firebaseHelpers';

export interface EmergencyFacilityWithDistance extends EmergencyFacility {
  distanceMeters: number;
}

export function computeFacilityDistances(
  facilities: ReadonlyArray<EmergencyFacility>,
  originLat: number,
  originLng: number,
): EmergencyFacilityWithDistance[] {
  return facilities
    .map((facility) => ({
      ...facility,
      distanceMeters: calculateHaversineMeters(
        originLat,
        originLng,
        facility.koordinat.lat,
        facility.koordinat.lng,
      ),
    }))
    .sort((a, b) => {
      if (a.distanceMeters !== b.distanceMeters) {
        return a.distanceMeters - b.distanceMeters;
      }
      return a.nama.localeCompare(b.nama, 'id');
    });
}

export function filterAndSortFacilities(params: {
  facilities: ReadonlyArray<EmergencyFacility>;
  originLat: number;
  originLng: number;
  kategori?: 'ALL' | EmergencyFacilityCategory;
  wilayah?: 'ALL' | BandungRayaWilayah;
  searchQuery?: string;
}): EmergencyFacilityWithDistance[] {
  const {
    facilities,
    originLat,
    originLng,
    kategori = 'ALL',
    wilayah = 'ALL',
    searchQuery = '',
  } = params;

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filtered = facilities.filter((facility) => {
    if (kategori !== 'ALL' && facility.kategori !== kategori) {
      return false;
    }
    if (wilayah !== 'ALL' && facility.wilayah !== wilayah) {
      return false;
    }
    if (normalizedQuery !== '') {
      const haystack =
        `${facility.nama} ${facility.alamat} ${facility.wilayah} ${facility.kategori}`.toLowerCase();
      if (!haystack.includes(normalizedQuery)) {
        return false;
      }
    }
    return true;
  });

  return computeFacilityDistances(filtered, originLat, originLng);
}

export function formatFacilityDistance(distanceMeters: number): string {
  if (!Number.isFinite(distanceMeters) || distanceMeters < 0) {
    return '-';
  }
  if (distanceMeters < 1000) {
    return `${Math.round(distanceMeters)} m`;
  }
  return `${(distanceMeters / 1000).toFixed(1)} km`;
}

export function buildFacilityTelHref(telepon: string): string {
  const cleaned = telepon.replace(/[^0-9+]/g, '');
  return `tel:${cleaned}`;
}

export function buildFacilityDirectionsUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}

export const BANDUNG_DEFAULT_COORDINATES = {
  lat: -6.9175,
  lng: 107.6191,
} as const;

export interface EmergencyQuickCallTargets {
  nearestIgd: EmergencyFacilityWithDistance | null;
  nearestDamkar: EmergencyFacilityWithDistance | null;
  usingDefaultLocation: boolean;
}

export function getNearestFacilityByCategory(params: {
  facilities: ReadonlyArray<EmergencyFacility>;
  kategori: EmergencyFacilityCategory;
  originLat: number;
  originLng: number;
}): EmergencyFacilityWithDistance | null {
  const matches = params.facilities.filter(
    (facility) => facility.kategori === params.kategori,
  );
  if (matches.length === 0) return null;
  const sorted = computeFacilityDistances(
    matches,
    params.originLat,
    params.originLng,
  );
  return sorted[0] ?? null;
}

export function resolveEmergencyQuickCallTargets(params: {
  facilities: ReadonlyArray<EmergencyFacility>;
  originLat: number;
  originLng: number;
  hasGpsFix: boolean;
}): EmergencyQuickCallTargets {
  const hasValidCoords =
    params.hasGpsFix &&
    Number.isFinite(params.originLat) &&
    Number.isFinite(params.originLng);

  const effectiveLat = hasValidCoords
    ? params.originLat
    : BANDUNG_DEFAULT_COORDINATES.lat;
  const effectiveLng = hasValidCoords
    ? params.originLng
    : BANDUNG_DEFAULT_COORDINATES.lng;

  return {
    nearestIgd: getNearestFacilityByCategory({
      facilities: params.facilities,
      kategori: 'IGD',
      originLat: effectiveLat,
      originLng: effectiveLng,
    }),
    nearestDamkar: getNearestFacilityByCategory({
      facilities: params.facilities,
      kategori: 'DAMKAR',
      originLat: effectiveLat,
      originLng: effectiveLng,
    }),
    usingDefaultLocation: !hasValidCoords,
  };
}
