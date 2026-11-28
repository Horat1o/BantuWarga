import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  OSM_TILE_URL,
  computeGForce,
  formatMemberDisplayName,
  generateUniqueMemberId,
  getMapTileContainerClass,
  getMapTileUrl,
  shouldTriggerFallImpact,
  stripSelfSuffix,
} from './circleHelpers';

describe('circleHelpers', () => {
  it('returns standard OpenStreetMap tile URL and dark-mode CSS filter class', () => {
    assert.equal(
      getMapTileUrl(),
      'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    );
    assert.equal(getMapTileUrl(), OSM_TILE_URL);
    assert.equal(getMapTileContainerClass(false), '');
    assert.equal(getMapTileContainerClass(true), 'bw-map-dark');
  });

  it('prevents duplicate (Saya) badges and appends (Saya) only for currentUserId', () => {
    assert.equal(stripSelfSuffix('Raka Pratama (Saya)'), 'Raka Pratama');
    assert.equal(stripSelfSuffix('Raka Pratama (saya)  '), 'Raka Pratama');
    assert.equal(stripSelfSuffix('Budi Santoso'), 'Budi Santoso');

    assert.equal(
      formatMemberDisplayName(
        { userId: 'user-raka', name: 'Raka Pratama (Saya)' },
        'user-raka',
      ),
      'Raka Pratama (Saya)',
    );
    assert.equal(
      formatMemberDisplayName(
        { userId: 'google-123', name: 'Raka Pratama' },
        'google-123',
      ),
      'Raka Pratama (Saya)',
    );
    assert.equal(
      formatMemberDisplayName(
        { userId: 'member-2', name: 'Budi Santoso (Saya)' },
        'user-raka',
      ),
      'Budi Santoso',
    );
    assert.equal(
      formatMemberDisplayName(
        { userId: 'member-3', name: '   ' },
        'user-raka',
      ),
      'Anggota Circle',
    );
  });

  it('generates guaranteed unique member IDs that never collide with existing IDs', () => {
    const existing = ['user-raka', 'member-1', 'member-2'];
    const generated = new Set<string>();
    for (let i = 0; i < 25; i += 1) {
      const id = generateUniqueMemberId([...existing, ...generated]);
      assert.ok(id.startsWith('member-'));
      assert.equal(existing.includes(id), false);
      assert.equal(generated.has(id), false);
      generated.add(id);
    }
  });

  it('computes G-force and enforces impact threshold + 15s cooldown', () => {
    const restingG = computeGForce(0, 0, 9.80665);
    assert.ok(Math.abs(restingG - 1.0) < 0.001);

    const impactG = computeGForce(20, 20, 20); // ~3.53 G
    assert.ok(impactG > 3.0);

    assert.equal(
      shouldTriggerFallImpact({
        gForce: 2.2,
        sensitivityG: 2.8,
        lastTriggerAtMs: null,
        nowMs: 10_000,
      }),
      false,
    );

    assert.equal(
      shouldTriggerFallImpact({
        gForce: 3.5,
        sensitivityG: 2.8,
        lastTriggerAtMs: null,
        nowMs: 10_000,
      }),
      true,
    );

    assert.equal(
      shouldTriggerFallImpact({
        gForce: 3.5,
        sensitivityG: 2.8,
        lastTriggerAtMs: 10_000,
        nowMs: 20_000,
      }),
      false,
    );

    assert.equal(
      shouldTriggerFallImpact({
        gForce: 3.5,
        sensitivityG: 2.8,
        lastTriggerAtMs: 10_000,
        nowMs: 26_000,
      }),
      true,
    );
  });
});
