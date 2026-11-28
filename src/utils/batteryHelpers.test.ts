import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatBatteryBadgeText,
  getLowBatteryMembers,
  isBatteryLevelLow,
  normalizeBatteryRatioToPercent,
} from './batteryHelpers';

describe('batteryHelpers', () => {
  it('converts Web Battery API ratio (0..1) into clamped percentage integers', () => {
    assert.equal(normalizeBatteryRatioToPercent(0.734), 73);
    assert.equal(normalizeBatteryRatioToPercent(1), 100);
    assert.equal(normalizeBatteryRatioToPercent(0), 0);
    assert.equal(normalizeBatteryRatioToPercent(1.2), 100);
    assert.equal(normalizeBatteryRatioToPercent(-0.1), 0);
    assert.equal(normalizeBatteryRatioToPercent(Number.NaN), null);
  });

  it('formats marker battery badges with charging indicator or N/A fallback', () => {
    assert.equal(formatBatteryBadgeText(82, false), '82%');
    assert.equal(formatBatteryBadgeText(82, true), '82% ⚡');
    assert.equal(formatBatteryBadgeText(null, false), 'N/A');
    assert.equal(formatBatteryBadgeText(undefined, true), 'N/A');
  });

  it('detects critical low battery (<15%) only when not charging and level is known', () => {
    assert.equal(isBatteryLevelLow(14, false), true);
    assert.equal(isBatteryLevelLow(14, true), false);
    assert.equal(isBatteryLevelLow(15, false), false);
    assert.equal(isBatteryLevelLow(null, false), false);
  });

  it('collects low battery members including self and prioritizes currentUserId first', () => {
    const sample = [
      { userId: 'u2', batteryLevel: 11, isCharging: false },
      { userId: 'u3', batteryLevel: 8, isCharging: true },
      { userId: 'u4', batteryLevel: null, isCharging: false },
      { userId: 'self', batteryLevel: 13, isCharging: false },
      { userId: 'u5', batteryLevel: 40, isCharging: false },
    ];
    const result = getLowBatteryMembers(sample, 'self');
    assert.deepEqual(
      result.map((m) => m.userId),
      ['self', 'u2'],
    );
  });
});
