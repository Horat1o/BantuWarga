import assert from 'node:assert/strict';
import test from 'node:test';
import { SosTriggerSource } from '../models/emergencyIncident';
import type { MemberLocation } from '../models/memberLocation';
import {
  buildFirestoreSettings,
  calculateHaversineMeters,
  classifyGeolocationError,
  generateCircleInviteCode,
  resolveFirebaseConfig,
  sanitizeAvatarPathForFirestore,
  sanitizeIncidentPayload,
  sanitizeMemberLocationPayload,
  sanitizeWhatsappContactsForFirestore,
} from './firebaseHelpers';

test('resolveFirebaseConfig prioritizes VITE_FIREBASE_* env over bundled config', () => {
  const res = resolveFirebaseConfig({
    env: {
      VITE_FIREBASE_API_KEY: 'env-key',
      VITE_FIREBASE_AUTH_DOMAIN: 'env.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'env-project',
      VITE_FIREBASE_APP_ID: 'env-app',
      VITE_FIREBASE_DATABASE_ID: 'env-db',
    },
    bundledConfig: {
      apiKey: 'bundle-key',
      authDomain: 'bundle.firebaseapp.com',
      projectId: 'bundle-project',
      appId: 'bundle-app',
      firestoreDatabaseId: 'bundle-db',
    },
  });

  assert.equal(res.isConfigured, true);
  assert.equal(res.source, 'env');
  assert.equal(res.config?.projectId, 'env-project');
  assert.equal(res.config?.firestoreDatabaseId, 'env-db');
});

test('resolveFirebaseConfig does not leak bundled firestoreDatabaseId when env targets a different projectId', () => {
  const res = resolveFirebaseConfig({
    env: {
      VITE_FIREBASE_API_KEY: 'custom-key',
      VITE_FIREBASE_AUTH_DOMAIN: 'custom.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'custom-project',
      VITE_FIREBASE_APP_ID: 'custom-app',
      VITE_FIREBASE_MEASUREMENT_ID: 'G-CUSTOM',
    },
    bundledConfig: {
      apiKey: 'bundle-key',
      authDomain: 'bundle.firebaseapp.com',
      projectId: 'bundle-project',
      appId: 'bundle-app',
      firestoreDatabaseId: 'bundle-custom-db',
    },
  });

  assert.equal(res.isConfigured, true);
  assert.equal(res.source, 'env');
  assert.equal(res.config?.projectId, 'custom-project');
  assert.equal(res.config?.firestoreDatabaseId, undefined);
  assert.equal(res.config?.measurementId, 'G-CUSTOM');
});

test('resolveFirebaseConfig falls back cleanly when no env or bundled config is provided', () => {
  const res = resolveFirebaseConfig({
    env: {},
    bundledConfig: null,
  });
  assert.equal(res.isConfigured, false);
  assert.equal(res.source, 'none');
  assert.equal(res.config, null);
});

test('resolveFirebaseConfig uses bundled firebase-applet-config when env vars are empty', () => {
  const res = resolveFirebaseConfig({
    env: {},
    bundledConfig: {
      apiKey: 'AIzaTest123',
      authDomain: 'bantuwarga.firebaseapp.com',
      projectId: 'bantuwarga-prod',
      appId: '1:123:web:abc',
      firestoreDatabaseId: 'ai-studio-db',
    },
  });

  assert.equal(res.isConfigured, true);
  assert.equal(res.source, 'bundled');
  assert.equal(res.config?.firestoreDatabaseId, 'ai-studio-db');
});

test('sanitizeWhatsappContactsForFirestore enforces max 7 limit and field bounds', () => {
  const oversized = Array.from({ length: 10 }, (_, idx) => ({
    id: `wa-${idx + 1}`,
    name: `Kontak ${idx + 1} ` + 'A'.repeat(200),
    relation: 'Keluarga',
    phoneNumber: `62812345678${idx}`,
    createdAt: '2026-11-27T00:00:00.000Z',
  }));

  const cleaned = sanitizeWhatsappContactsForFirestore(oversized);
  assert.equal(cleaned.length, 7);
  assert.ok(cleaned[0].name.length <= 120);
});

test('sanitizeAvatarPathForFirestore drops oversized strings above 64KB', () => {
  assert.equal(sanitizeAvatarPathForFirestore('https://example.com/a.png'), 'https://example.com/a.png');
  assert.equal(sanitizeAvatarPathForFirestore('x'.repeat(70000)), null);
});

test('sanitizeMemberLocationPayload clamps coordinates, accuracy, battery, and circleMemberIds', () => {
  const fakeMember: MemberLocation = {
    userId: 'uid-1',
    name: 'Raka Pratama',
    groupId: 'circle-1',
    phoneNumber: '+62812',
    roleLabel: 'Saya',
    areaLabel: 'Bandung',
    avatarColorHex: '#0F172A',
    latitude: 145,
    longitude: -220,
    accuracy: -5,
    speedMps: 900,
    batteryLevel: 120,
    isCharging: false,
    isSharingEnabled: true,
    isEmergency: true,
    updatedAt: '2026-11-27T00:00:00.000Z',
  };

  const payload = sanitizeMemberLocationPayload({
    location: fakeMember,
    circleMemberIds: Array.from({ length: 30 }, (_, i) => `u-${i}`),
  });

  assert.equal(payload.latitude, 90);
  assert.equal(payload.longitude, -180);
  assert.equal(payload.accuracy, 0);
  assert.equal(payload.speedMps, 500);
  assert.equal(payload.batteryLevel, 100);
  assert.equal(payload.circleMemberIds.length, 25);
});

test('sanitizeIncidentPayload preserves valid trigger source and caps medical summary', () => {
  const payload = sanitizeIncidentPayload({
    incident: {
      incidentId: 'sos-123',
      victimUserId: 'uid-1',
      victimName: 'Raka',
      circleId: 'circle-1',
      latitude: -6.2,
      longitude: 106.8,
      source: SosTriggerSource.fallDetector,
      startedAt: '2026-11-27T01:00:00.000Z',
      expiresAt: '2026-11-27T01:30:00.000Z',
      isResolved: false,
    },
    circleMemberIds: ['uid-1', 'uid-2'],
    medicalSummary: 'M'.repeat(1500),
  });

  assert.equal(payload.source, SosTriggerSource.fallDetector);
  assert.equal(payload.status, 'active');
  assert.equal(payload.medicalSummary?.length, 1200);
});

test('classifyGeolocationError explains denied and timeout clearly', () => {
  const denied = classifyGeolocationError({ code: 1, message: 'User denied Geolocation' });
  assert.equal(denied.kind, 'denied');
  assert.match(denied.title, /ditolak/i);

  const timeout = classifyGeolocationError({ code: 3, message: 'Timeout' });
  assert.equal(timeout.kind, 'timeout');
});

test('generateCircleInviteCode matches strict uppercase regex and Haversine computes realistic meter distance', () => {
  const code = generateCircleInviteCode(() => 0.5);
  assert.match(code, /^BW-[0-9]{4}[A-Z]{2}$/);

  const meters = calculateHaversineMeters(-6.2, 106.8166, -6.2018, 106.8166);
  assert.ok(meters > 180 && meters < 220);
});

test('buildFirestoreSettings enables experimentalForceLongPolling only in browser runtime', () => {
  assert.deepEqual(buildFirestoreSettings(true), {
    experimentalForceLongPolling: true,
    ignoreUndefinedProperties: true,
  });
  assert.deepEqual(buildFirestoreSettings(false), {
    ignoreUndefinedProperties: true,
  });
});

test('resolveFirebaseConfig omits firestoreDatabaseId when set to (default) or empty', () => {
  const res = resolveFirebaseConfig({
    env: {
      VITE_FIREBASE_API_KEY: 'test-key',
      VITE_FIREBASE_AUTH_DOMAIN: 'bantu-warga-73529.firebaseapp.com',
      VITE_FIREBASE_PROJECT_ID: 'bantu-warga-73529',
      VITE_FIREBASE_APP_ID: '1:1039253302523:web:e6ed2a1722997f762e145e',
      VITE_FIREBASE_DATABASE_ID: '(default)',
    },
  });

  assert.equal(res.isConfigured, true);
  assert.equal(res.source, 'env');
  assert.equal(res.config?.projectId, 'bantu-warga-73529');
  assert.equal(res.config?.firestoreDatabaseId, undefined);
});

test('isFirestoreOfflineError distinguishes offline errors from permission denials', async () => {
  const { isFirestoreOfflineError } = await import('./firebaseHelpers');
  assert.equal(
    isFirestoreOfflineError(new Error('Failed to get document because the client is offline.')),
    true,
  );
  assert.equal(
    isFirestoreOfflineError({ code: 'unavailable', message: 'Backend unreachable' }),
    true,
  );
  assert.equal(
    isFirestoreOfflineError({
      code: 'permission-denied',
      message: 'Missing or insufficient permissions.',
    }),
    false,
  );
  assert.equal(isFirestoreOfflineError(null), false);
});

test('resolveFirebaseConfig strips accidental quotes/whitespace and inspectFirebaseEnvKeys lists empty keys', async () => {
  const { inspectFirebaseEnvKeys } = await import('./firebaseHelpers');
  const res = resolveFirebaseConfig({
    env: {
      VITE_FIREBASE_API_KEY: ' "AIzaQuotedKey" ',
      VITE_FIREBASE_AUTH_DOMAIN: "'bantu-warga-73529.firebaseapp.com'",
      VITE_FIREBASE_PROJECT_ID: ' "bantu-warga-73529" ',
      VITE_FIREBASE_APP_ID: ' 1:1039253302523:web:e6ed2a1722997f762e145e ',
      VITE_FIREBASE_DATABASE_ID: ' "(default)" ',
    },
  });

  assert.equal(res.isConfigured, true);
  assert.equal(res.config?.apiKey, 'AIzaQuotedKey');
  assert.equal(res.config?.authDomain, 'bantu-warga-73529.firebaseapp.com');
  assert.equal(res.config?.projectId, 'bantu-warga-73529');
  assert.equal(res.config?.firestoreDatabaseId, undefined);

  const missingCheck = inspectFirebaseEnvKeys({
    VITE_FIREBASE_PROJECT_ID: 'bantu-warga-73529',
    VITE_FIREBASE_API_KEY: '   ',
  });
  assert.deepEqual(missingCheck.missingRequired, [
    'VITE_FIREBASE_API_KEY',
    'VITE_FIREBASE_AUTH_DOMAIN',
    'VITE_FIREBASE_APP_ID',
  ]);
  assert.ok(missingCheck.emptyOptional.includes('VITE_FIREBASE_DATABASE_ID'));
});
