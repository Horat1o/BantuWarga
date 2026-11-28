export enum EmergencyCategory {
  ambulance = 'ambulance',
  police = 'police',
  fire = 'fire',
  sar = 'sar',
  emergency = 'emergency',
}

export const EMERGENCY_CATEGORY_LABELS: Record<EmergencyCategory, string> = {
  [EmergencyCategory.ambulance]: 'Ambulans',
  [EmergencyCategory.police]: 'Kepolisian',
  [EmergencyCategory.fire]: 'Pemadam Kebakaran',
  [EmergencyCategory.sar]: 'SAR',
  [EmergencyCategory.emergency]: 'Kedaruratan',
};

export interface BandungEmergencyContact {
  id: string;
  name: string;
  phoneNumber: string;
  category: EmergencyCategory;
  coverageArea: string;
  address: string;
}

export const BANDUNG_EMERGENCY_CONTACTS: BandungEmergencyContact[] = [
  {
    id: 'polri-110',
    name: 'Call Center Polri 110',
    phoneNumber: '110',
    category: EmergencyCategory.police,
    coverageArea: 'Nasional (Seluruh Indonesia)',
    address: 'Layanan Darurat Kepolisian 24 Jam',
  },
  {
    id: 'nasional-112',
    name: 'Layanan Darurat Terpadu 112',
    phoneNumber: '112',
    category: EmergencyCategory.emergency,
    coverageArea: 'Nasional / Kota Terintegrasi',
    address: 'Nomor Tunggal Panggilan Darurat Bebas Pulsa',
  },
  {
    id: 'psc-119',
    name: 'PSC 119 (Ambulans Gawat Darurat)',
    phoneNumber: '119',
    category: EmergencyCategory.ambulance,
    coverageArea: 'Nasional / Dinas Kesehatan',
    address: 'Layanan Medis & Ambulans 24 Jam',
  },
  {
    id: 'damkar-113',
    name: 'Pemadam Kebakaran & Penyelamatan 113',
    phoneNumber: '113',
    category: EmergencyCategory.fire,
    coverageArea: 'Nasional / Wilayah Setempat',
    address: 'Pos Pemadam Kebakaran & Evakuasi',
  },
  {
    id: 'basarnas-115',
    name: 'BASARNAS (Pencarian & Pertolongan)',
    phoneNumber: '115',
    category: EmergencyCategory.sar,
    coverageArea: 'Nasional',
    address: 'Layanan SAR Darurat 24 Jam',
  },
  {
    id: 'pmi-pusat',
    name: 'Palang Merah Indonesia (PMI)',
    phoneNumber: '0217992325',
    category: EmergencyCategory.ambulance,
    coverageArea: 'Nasional / Cabang Setempat',
    address: 'Layanan Darah & Bantuan Kemanusiaan',
  },
];
