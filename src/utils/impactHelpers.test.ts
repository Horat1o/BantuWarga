import assert from 'node:assert/strict';
import test from 'node:test';
import {
  IMPACT_CATEGORIES,
  IMPACT_SENSITIVITY_PRESETS,
  classifyImpactLevel,
  getImpactCategoryInfo,
  getImpactPresetFromThreshold,
} from './impactHelpers';

test('IMPACT_CATEGORIES defines Ringan, Sedang, and Keras without raw G numbers', () => {
  assert.equal(IMPACT_CATEGORIES.length, 3);
  assert.deepEqual(
    IMPACT_CATEGORIES.map((c) => c.label),
    ['Benturan Ringan', 'Benturan Sedang', 'Benturan Keras'],
  );
  assert.equal(IMPACT_CATEGORIES[0].triggersSos, false);
  assert.equal(IMPACT_CATEGORIES[1].triggersSos, false);
  assert.equal(IMPACT_CATEGORIES[2].triggersSos, true);
  for (const cat of IMPACT_CATEGORIES) {
    assert.doesNotMatch(cat.label, /\d+(\.\d+)?\s*G/i);
    assert.doesNotMatch(cat.description, /\d+(\.\d+)?\s*G/i);
  }
});

test('classifyImpactLevel maps acceleration values into ringan, sedang, and keras', () => {
  assert.equal(classifyImpactLevel(1.2, 2.8), 'ringan');
  assert.equal(classifyImpactLevel(2.3, 2.8), 'sedang');
  assert.equal(classifyImpactLevel(2.9, 2.8), 'keras');
  assert.equal(classifyImpactLevel(Number.NaN, 2.8), 'ringan');

  assert.equal(getImpactCategoryInfo('keras').label, 'Benturan Keras');
});

test('getImpactPresetFromThreshold picks nearest named preset cleanly', () => {
  assert.equal(getImpactPresetFromThreshold(2.1).id, 'peka');
  assert.equal(getImpactPresetFromThreshold(2.8).id, 'seimbang');
  assert.equal(getImpactPresetFromThreshold(3.9).id, 'ekstrem');
  assert.equal(getImpactPresetFromThreshold(Number.NaN).id, 'seimbang');
  assert.equal(IMPACT_SENSITIVITY_PRESETS.length, 3);
  assert.deepEqual(
    IMPACT_SENSITIVITY_PRESETS.map((p) => p.label),
    ['Benturan Ringan', 'Benturan Sedang', 'Benturan Keras'],
  );
  for (const preset of IMPACT_SENSITIVITY_PRESETS) {
    assert.doesNotMatch(preset.label, /\d+(\.\d+)?\s*G/i);
    assert.doesNotMatch(preset.subtitle, /\d+(\.\d+)?\s*G/i);
  }
});
