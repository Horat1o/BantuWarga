import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SosTriggerSource,
  type ActiveSosBeacon,
} from '../models/emergencyIncident';
import {
  buildActiveSosMedicalCard,
  computeBeaconsWithDistance,
  extractAndCleanSosDeepLink,
  findNearbyActiveSosBeacons,
  formatRelativeElapsedTime,
  isSosBeaconActive,
  sanitizeActiveSosPayload,
} from './sosBeaconHelpers';

function makeBeacon(overrides: Partial<ActiveSosBeacon> = {}): ActiveSosBeacon {
  const now = 1_700_000_000_000;
  return {
    sosId: 'sos-100',
    victimUserId: 'user-victim-1',
    status: 'active',
    latitude: -6.8981,
    longitude: 107.5997,
    source: SosTriggerSource.inAppButton,
    startedAtMs: now - 120_000,
    expiresAtMs: now + 1_680_000,
    medicalCard: {
      fullName: 'Siti Aminah',
      bloodType: 'O+',
      allergies: 'Penisilin',
      medicalConditions: 'Asma',
      medications: 'Inhaler Salbutamol',
      emergencyContactName: 'Budi Santoso',
      emergencyContactPhone: '+628123456789',
      notes: 'Bawa ke IGD terdekat',
    },
    ...overrides,
  };
}

test('buildActiveSosMedicalCard strips (Saya) suffix and clamps fields safely', () => {
  const card = buildActiveSosMedicalCard({
    fullName: 'Raka Pratama (Saya)',
    medicalId: {
      bloodType: 'AB+',
      allergies: 'Kacang',
      medicalConditions: 'Diabetes Tipe 1',
      medications: 'Insulin',
      emergencyContactName: 'Ibu Rina',
      emergencyContactPhone: '+628112233445',
      notes: 'Cek gula darah',
    },
  });

  assert.equal(card.fullName, 'Raka Pratama');
  assert.equal(card.bloodType, 'AB+');
  assert.equal(card.notes, 'Cek gula darah');
});

test('sanitizeActiveSosPayload normalizes ids, coordinates, and active status', () => {
  const card = buildActiveSosMedicalCard({
    fullName: 'Andi',
    medicalId: {
      bloodType: 'A+',
      allergies: '',
      medicalConditions: '',
      medications: '',
      emergencyContactName: '',
      emergencyContactPhone: '',
      notes: '',
    },
  });

  const payload = sanitizeActiveSosPayload({
    sosId: 'sos 123/abc',
    victimUserId: 'uid@99',
    latitude: 200,
    longitude: 107.6,
    source: SosTriggerSource.inAppButton,
    startedAtMs: 1000,
    expiresAtMs: 500,
    medicalCard: card,
  });

  assert.equal(payload.sosId, 'sos-123-abc');
  assert.equal(payload.victimUserId, 'uid-99');
  assert.equal(payload.status, 'active');
  assert.equal(payload.latitude, 90);
  assert.equal(payload.expiresAtMs, 1000);
});

test('isSosBeaconActive rejects resolved or expired beacons', () => {
  const now = 1_700_000_000_000;
  assert.equal(isSosBeaconActive(makeBeacon(), now), true);
  assert.equal(
    isSosBeaconActive(makeBeacon({ status: 'resolved' }), now),
    false,
  );
  assert.equal(
    isSosBeaconActive(makeBeacon({ expiresAtMs: now - 1 }), now),
    false,
  );
});

test('findNearbyActiveSosBeacons excludes self and >300m beacons without ignore dismissal', () => {
  const now = 1_700_000_000_000;
  // Titik penolong: -6.8981, 107.5997
  const beacons: ActiveSosBeacon[] = [
    makeBeacon({
      sosId: 'sos-self',
      victimUserId: 'helper-self',
      latitude: -6.8981,
      longitude: 107.5997,
    }),
    makeBeacon({
      sosId: 'sos-near-111m',
      victimUserId: 'other-1',
      latitude: -6.8971,
      longitude: 107.5997,
    }),
    makeBeacon({
      sosId: 'sos-near-222m',
      victimUserId: 'other-2',
      latitude: -6.8961,
      longitude: 107.5997,
    }),
    makeBeacon({
      sosId: 'sos-far',
      victimUserId: 'other-3',
      latitude: -6.8881,
      longitude: 107.5997,
    }),
  ];

  const allSorted = computeBeaconsWithDistance(beacons, -6.8981, 107.5997, now);
  assert.equal(allSorted.length, 4);
  assert.equal(allSorted[0].sosId, 'sos-self');
  assert.equal(allSorted[3].sosId, 'sos-far');

  const nearby = findNearbyActiveSosBeacons({
    beacons,
    originLat: -6.8981,
    originLng: 107.5997,
    selfUserId: 'helper-self',
    radiusMeters: 300,
    nowMs: now,
  });

  assert.equal(nearby.length, 2);
  assert.equal(nearby[0].sosId, 'sos-near-111m');
  assert.equal(nearby[1].sosId, 'sos-near-222m');
  assert.ok(nearby[0].distanceMeters > 90 && nearby[0].distanceMeters <= 130);
});

test('extractAndCleanSosDeepLink strips sos=1 and #sos from address bar URL cleanly', () => {
  assert.deepEqual(
    extractAndCleanSosDeepLink({
      pathname: '/',
      search: '?sos=1',
      hash: '#sos',
    }),
    {
      triggered: true,
      needsUrlCleanup: true,
      cleanedUrl: '/',
    },
  );

  assert.deepEqual(
    extractAndCleanSosDeepLink({
      pathname: '/app',
      search: '?foo=bar&sos=1',
      hash: '#sos',
    }),
    {
      triggered: true,
      needsUrlCleanup: true,
      cleanedUrl: '/app?foo=bar',
    },
  );

  assert.deepEqual(
    extractAndCleanSosDeepLink({
      pathname: '/',
      search: '',
      hash: '',
    }),
    {
      triggered: false,
      needsUrlCleanup: false,
      cleanedUrl: '/',
    },
  );
});

test('formatRelativeElapsedTime formats seconds, minutes, and hours cleanly', () => {
  const now = 1_700_000_000_000;
  assert.equal(formatRelativeElapsedTime(now - 20_000, now), 'Baru saja');
  assert.equal(formatRelativeElapsedTime(now - 180_000, now), '3 mnt lalu');
  assert.equal(formatRelativeElapsedTime(now - 7_200_000, now), '2 jam lalu');
});
