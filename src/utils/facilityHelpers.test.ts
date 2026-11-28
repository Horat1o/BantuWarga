import test from 'node:test';
import assert from 'node:assert/strict';
import {
  EMERGENCY_FACILITIES,
  type EmergencyFacility,
} from '../data/emergencyFacilities';
import {
  buildFacilityDirectionsUrl,
  buildFacilityTelHref,
  computeFacilityDistances,
  filterAndSortFacilities,
  formatFacilityDistance,
  getNearestFacilityByCategory,
  resolveEmergencyQuickCallTargets,
} from './facilityHelpers';

const SAMPLE_FACILITIES: EmergencyFacility[] = [
  {
    id: 'igd_a',
    nama: 'RS Hasan Sadikin',
    kategori: 'IGD',
    wilayah: 'Kota Bandung',
    alamat: 'Jl. Pasteur No. 38',
    telepon: '+62222034953',
    koordinat: { lat: -6.8981, lng: 107.5997 },
  },
  {
    id: 'damkar_a',
    nama: 'Diskar PB Kota Bandung Mako Pusat',
    kategori: 'DAMKAR',
    wilayah: 'Kota Bandung',
    alamat: 'Jl. Sukabumi No. 17',
    telepon: '+62227207113',
    koordinat: { lat: -6.9154, lng: 107.6305 },
  },
  {
    id: 'igd_cmh',
    nama: 'RSUD Cibabat',
    kategori: 'IGD',
    wilayah: 'Kota Cimahi',
    alamat: 'Jl. Jend. H. Amir Machmud No. 140',
    telepon: '+62226652025',
    koordinat: { lat: -6.8768, lng: 107.5499 },
  },
];

test('EMERGENCY_FACILITIES records have valid schema, unique IDs, and cover IGD + DAMKAR', () => {
  assert.ok(EMERGENCY_FACILITIES.length >= 20);
  const ids = new Set<string>();
  let igdCount = 0;
  let damkarCount = 0;
  for (const facility of EMERGENCY_FACILITIES) {
    assert.ok(facility.id.trim().length > 0);
    assert.ok(!ids.has(facility.id), `Duplicate id: ${facility.id}`);
    ids.add(facility.id);
    assert.ok(facility.kategori === 'IGD' || facility.kategori === 'DAMKAR');
    if (facility.kategori === 'IGD') igdCount += 1;
    if (facility.kategori === 'DAMKAR') damkarCount += 1;
    assert.match(facility.telepon, /^\+62\d{7,}$/);
    assert.ok(Number.isFinite(facility.koordinat.lat));
    assert.ok(Number.isFinite(facility.koordinat.lng));
  }
  assert.ok(igdCount >= 10);
  assert.ok(damkarCount >= 8);
});

test('computeFacilityDistances sorts ascending from user GPS coordinates', () => {
  // User berada dekat Jl. Pasteur / RSHS
  const sorted = computeFacilityDistances(SAMPLE_FACILITIES, -6.898, 107.6);
  assert.equal(sorted[0].id, 'igd_a');
  assert.ok(sorted[0].distanceMeters < 100);
  assert.ok(sorted[0].distanceMeters <= sorted[1].distanceMeters);
  assert.ok(sorted[1].distanceMeters <= sorted[2].distanceMeters);
});

test('filterAndSortFacilities filters by category, wilayah, and search query', () => {
  const onlyDamkar = filterAndSortFacilities({
    facilities: SAMPLE_FACILITIES,
    originLat: -6.9,
    originLng: 107.61,
    kategori: 'DAMKAR',
  });
  assert.equal(onlyDamkar.length, 1);
  assert.equal(onlyDamkar[0].id, 'damkar_a');

  const onlyCimahi = filterAndSortFacilities({
    facilities: SAMPLE_FACILITIES,
    originLat: -6.9,
    originLng: 107.61,
    wilayah: 'Kota Cimahi',
  });
  assert.equal(onlyCimahi.length, 1);
  assert.equal(onlyCimahi[0].id, 'igd_cmh');

  const searchPasteur = filterAndSortFacilities({
    facilities: SAMPLE_FACILITIES,
    originLat: -6.9,
    originLng: 107.61,
    searchQuery: 'pasteur',
  });
  assert.equal(searchPasteur.length, 1);
  assert.equal(searchPasteur[0].id, 'igd_a');
});

test('formatFacilityDistance formats meters under 1 km and km otherwise', () => {
  assert.equal(formatFacilityDistance(428.4), '428 m');
  assert.equal(formatFacilityDistance(1460), '1.5 km');
  assert.equal(formatFacilityDistance(Number.NaN), '-');
});

test('buildFacilityTelHref and buildFacilityDirectionsUrl format valid links', () => {
  assert.equal(buildFacilityTelHref('+6222-203-4953'), 'tel:+62222034953');
  assert.equal(
    buildFacilityDirectionsUrl(-6.8981, 107.5997),
    'https://www.google.com/maps/dir/?api=1&destination=-6.8981,107.5997',
  );
});

test('getNearestFacilityByCategory returns nearest matching category or null when missing', () => {
  const nearestIgd = getNearestFacilityByCategory({
    facilities: SAMPLE_FACILITIES,
    kategori: 'IGD',
    originLat: -6.877,
    originLng: 107.55,
  });
  assert.equal(nearestIgd?.id, 'igd_cmh');

  const missingDamkar = getNearestFacilityByCategory({
    facilities: SAMPLE_FACILITIES.filter((f) => f.kategori !== 'DAMKAR'),
    kategori: 'DAMKAR',
    originLat: -6.9,
    originLng: 107.61,
  });
  assert.equal(missingDamkar, null);
});

test('resolveEmergencyQuickCallTargets uses live GPS when fixed and falls back to Bandung defaults when GPS is inactive', () => {
  const liveTargets = resolveEmergencyQuickCallTargets({
    facilities: SAMPLE_FACILITIES,
    originLat: -6.877,
    originLng: 107.55,
    hasGpsFix: true,
  });
  assert.equal(liveTargets.usingDefaultLocation, false);
  assert.equal(liveTargets.nearestIgd?.id, 'igd_cmh');
  assert.equal(liveTargets.nearestDamkar?.id, 'damkar_a');

  const fallbackTargets = resolveEmergencyQuickCallTargets({
    facilities: SAMPLE_FACILITIES,
    originLat: -6.2,
    originLng: 106.8166,
    hasGpsFix: false,
  });
  assert.equal(fallbackTargets.usingDefaultLocation, true);
  assert.equal(fallbackTargets.nearestIgd?.id, 'igd_a');
  assert.equal(fallbackTargets.nearestDamkar?.id, 'damkar_a');
});
