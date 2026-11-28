export type ImpactLevel = 'ringan' | 'sedang' | 'keras';

export interface ImpactCategoryInfo {
  level: ImpactLevel;
  label: string;
  shortLabel: string;
  description: string;
  triggersSos: boolean;
}

export const IMPACT_CATEGORIES: ReadonlyArray<ImpactCategoryInfo> = [
  {
    level: 'ringan',
    label: 'Benturan Ringan',
    shortLabel: 'Ringan',
    description: 'Guncangan jalan atau pengereman mendadak',
    triggersSos: false,
  },
  {
    level: 'sedang',
    label: 'Benturan Sedang',
    shortLabel: 'Sedang',
    description: 'Hentakan kuat yang perlu dicek',
    triggersSos: false,
  },
  {
    level: 'keras',
    label: 'Benturan Keras',
    shortLabel: 'Keras',
    description: 'Indikasi tabrakan/benturan berat yang memicu peringatan darurat/SOS',
    triggersSos: true,
  },
];

export type ImpactSensitivityPresetId = 'peka' | 'seimbang' | 'ekstrem';

export interface ImpactSensitivityPreset {
  id: ImpactSensitivityPresetId;
  label: string;
  subtitle: string;
  thresholdG: number;
}

export const IMPACT_SENSITIVITY_PRESETS: ReadonlyArray<ImpactSensitivityPreset> = [
  {
    id: 'peka',
    label: 'Benturan Ringan',
    subtitle:
      'Peka — memicu peringatan mulai dari guncangan/benturan ringan hingga keras',
    thresholdG: 2.2,
  },
  {
    id: 'seimbang',
    label: 'Benturan Sedang',
    subtitle:
      'Direkomendasikan — memicu SOS saat terjadi hentakan sedang hingga berat',
    thresholdG: 2.8,
  },
  {
    id: 'ekstrem',
    label: 'Benturan Keras',
    subtitle:
      'Hanya memicu SOS otomatis saat terdeteksi tabrakan atau benturan keras',
    thresholdG: 3.6,
  },
];

export function classifyImpactLevel(
  gForce: number,
  sosThresholdG = 2.8,
): ImpactLevel {
  const safeG = Number.isFinite(gForce) ? Math.max(0, gForce) : 0;
  const safeThreshold = Number.isFinite(sosThresholdG)
    ? Math.max(2.0, sosThresholdG)
    : 2.8;
  const mediumThreshold = Math.max(1.5, safeThreshold * 0.72);

  if (safeG >= safeThreshold) {
    return 'keras';
  }
  if (safeG >= mediumThreshold) {
    return 'sedang';
  }
  return 'ringan';
}

export function getImpactCategoryInfo(level: ImpactLevel): ImpactCategoryInfo {
  return (
    IMPACT_CATEGORIES.find((item) => item.level === level) ??
    IMPACT_CATEGORIES[2]
  );
}

export function getImpactPresetFromThreshold(
  thresholdG: number,
): ImpactSensitivityPreset {
  if (!Number.isFinite(thresholdG)) {
    return IMPACT_SENSITIVITY_PRESETS[1];
  }
  let closest = IMPACT_SENSITIVITY_PRESETS[0];
  let bestDiff = Math.abs(thresholdG - closest.thresholdG);
  for (const preset of IMPACT_SENSITIVITY_PRESETS) {
    const diff = Math.abs(thresholdG - preset.thresholdG);
    if (diff < bestDiff) {
      bestDiff = diff;
      closest = preset;
    }
  }
  return closest;
}
