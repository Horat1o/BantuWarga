export type EmergencyFacilityCategory = 'IGD' | 'DAMKAR';

export type BandungRayaWilayah =
  | 'Kota Bandung'
  | 'Kabupaten Bandung'
  | 'Kota Cimahi'
  | 'Jatinangor / Sumedang';

export interface EmergencyFacility {
  id: string;
  nama: string;
  kategori: EmergencyFacilityCategory;
  wilayah: BandungRayaWilayah;
  alamat: string;
  telepon: string;
  koordinat: {
    lat: number;
    lng: number;
  };
}

export const FACILITY_CATEGORIES: ReadonlyArray<{
  value: 'ALL' | EmergencyFacilityCategory;
  label: string;
}> = [
  { value: 'ALL', label: 'Semua' },
  { value: 'IGD', label: 'IGD' },
  { value: 'DAMKAR', label: 'DAMKAR' },
];

export const FACILITY_WILAYAH_OPTIONS: ReadonlyArray<{
  value: 'ALL' | BandungRayaWilayah;
  label: string;
}> = [
  { value: 'ALL', label: 'Semua Wilayah' },
  { value: 'Kota Bandung', label: 'Kota Bandung' },
  { value: 'Kabupaten Bandung', label: 'Kabupaten Bandung' },
  { value: 'Kota Cimahi', label: 'Kota Cimahi' },
  { value: 'Jatinangor / Sumedang', label: 'Jatinangor / Sumedang' },
];

/**
 * Dataset statis fasilitas IGD Rumah Sakit & Pos Damkar wilayah Bandung Raya
 * yang dibundel langsung di aplikasi untuk akses cepat offline saat darurat.
 */
export const EMERGENCY_FACILITIES: EmergencyFacility[] = [
  // --- IGD Rumah Sakit Bandung Raya ---
  {
    id: 'igd_bdg_01',
    nama: 'RSUP Dr. Hasan Sadikin (RSHS)',
    kategori: 'IGD',
    wilayah: 'Kota Bandung',
    alamat: 'Jl. Pasteur No. 38, Pasteur, Kec. Sukajadi, Kota Bandung',
    telepon: '+62222034953',
    koordinat: { lat: -6.8981, lng: 107.5997 },
  },
  {
    id: 'igd_bdg_02',
    nama: 'RS Santo Borromeus',
    kategori: 'IGD',
    wilayah: 'Kota Bandung',
    alamat: 'Jl. Ir. H. Juanda No. 100, Lebakgede, Kec. Coblong, Kota Bandung',
    telepon: '+62222552000',
    koordinat: { lat: -6.8936, lng: 107.6137 },
  },
  {
    id: 'igd_bdg_03',
    nama: 'RS Advent Bandung',
    kategori: 'IGD',
    wilayah: 'Kota Bandung',
    alamat: 'Jl. Cihampelas No. 161, Cipaganti, Kec. Coblong, Kota Bandung',
    telepon: '+62222034386',
    koordinat: { lat: -6.8926, lng: 107.6033 },
  },
  {
    id: 'igd_bdg_04',
    nama: 'RS Santo Yusup',
    kategori: 'IGD',
    wilayah: 'Kota Bandung',
    alamat: 'Jl. Cikutra No. 7, Cikutra, Kec. Cibeunying Kidul, Kota Bandung',
    telepon: '+62227208172',
    koordinat: { lat: -6.9061, lng: 107.6433 },
  },
  {
    id: 'igd_bdg_05',
    nama: 'RS Hermina Pasteur',
    kategori: 'IGD',
    wilayah: 'Kota Bandung',
    alamat: 'Jl. Dr. Djunjunan No. 107, Pajajaran, Kec. Cicendo, Kota Bandung',
    telepon: '+62226072525',
    koordinat: { lat: -6.8931, lng: 107.5861 },
  },
  {
    id: 'igd_bdg_06',
    nama: 'RS Melinda 2',
    kategori: 'IGD',
    wilayah: 'Kota Bandung',
    alamat: 'Jl. Dr. Cipto No. 1, Pasir Kaliki, Kec. Cicendo, Kota Bandung',
    telepon: '+62224233777',
    koordinat: { lat: -6.9073, lng: 107.6001 },
  },
  {
    id: 'igd_bdg_07',
    nama: 'RSUD Bandung Kiwari',
    kategori: 'IGD',
    wilayah: 'Kota Bandung',
    alamat: 'Jl. K.H. Wahid Hasyim No. 311, Situsaeur, Bojongloa Kidul, Kota Bandung',
    telepon: '+622286037777',
    koordinat: { lat: -6.9396, lng: 107.5931 },
  },
  {
    id: 'igd_bdg_08',
    nama: 'RS Edelweiss Bandung',
    kategori: 'IGD',
    wilayah: 'Kota Bandung',
    alamat: 'Jl. Soekarno-Hatta No. 548-550, Sekejati, Kec. Buahbatu, Kota Bandung',
    telepon: '+622286023000',
    koordinat: { lat: -6.9478, lng: 107.6531 },
  },
  {
    id: 'igd_cmh_01',
    nama: 'RSUD Cibabat',
    kategori: 'IGD',
    wilayah: 'Kota Cimahi',
    alamat: 'Jl. Jend. H. Amir Machmud No. 140, Cibabat, Kec. Cimahi Utara, Kota Cimahi',
    telepon: '+62226652025',
    koordinat: { lat: -6.8781, lng: 107.5499 },
  },
  {
    id: 'igd_kab_01',
    nama: 'RSUD Al Ihsan (Welas Asih)',
    kategori: 'IGD',
    wilayah: 'Kabupaten Bandung',
    alamat: 'Jl. Kiastramanggala, Baleendah, Kec. Baleendah, Kab. Bandung',
    telepon: '+62225940875',
    koordinat: { lat: -7.0029, lng: 107.6247 },
  },
  {
    id: 'igd_kab_02',
    nama: 'RSUD Oto Iskandar Di Nata (Soreang)',
    kategori: 'IGD',
    wilayah: 'Kabupaten Bandung',
    alamat: 'Jl. Gading Tutuka, Cingcin, Kec. Soreang, Kab. Bandung',
    telepon: '+62225891355',
    koordinat: { lat: -7.0182, lng: 107.5305 },
  },
  {
    id: 'igd_kab_03',
    nama: 'RS AMC Cileunyi',
    kategori: 'IGD',
    wilayah: 'Kabupaten Bandung',
    alamat: 'Jl. Raya Cileunyi No. 1, Cileunyi Wetan, Kab. Bandung',
    telepon: '+622287835076',
    koordinat: { lat: -6.9389, lng: 107.7438 },
  },
  {
    id: 'igd_jtn_01',
    nama: 'RSUD Kesehatan Kerja / RS Harapan Keluarga Jatinangor',
    kategori: 'IGD',
    wilayah: 'Jatinangor / Sumedang',
    alamat: 'Jl. Raya Rancaekek-Jatinangor KM 20, Cipacing, Kec. Jatinangor, Sumedang',
    telepon: '+62227798845',
    koordinat: { lat: -6.9482, lng: 107.7724 },
  },

  // --- Pos Pemadam Kebakaran (DAMKAR) Bandung Raya ---
  {
    id: 'damkar_bdg_01',
    nama: 'Diskar PB Kota Bandung (Mako Pusat)',
    kategori: 'DAMKAR',
    wilayah: 'Kota Bandung',
    alamat: 'Jl. Sukabumi No. 17, Kacapiring, Kec. Batununggal, Kota Bandung',
    telepon: '+62227207113',
    koordinat: { lat: -6.9158, lng: 107.6303 },
  },
  {
    id: 'damkar_bdg_02',
    nama: 'UPT Damkar Wilayah Selatan (Caringin)',
    kategori: 'DAMKAR',
    wilayah: 'Kota Bandung',
    alamat: 'Jl. Caringin No. 103, Babakan Ciparay, Kota Bandung',
    telepon: '+622254419888',
    koordinat: { lat: -6.9438, lng: 107.5758 },
  },
  {
    id: 'damkar_bdg_03',
    nama: 'UPT Damkar Wilayah Timur (Rancasari)',
    kategori: 'DAMKAR',
    wilayah: 'Kota Bandung',
    alamat: 'Jl. Aria Utama No. 2, Cipamokolan, Kec. Rancasari, Kota Bandung',
    telepon: '+62227531847',
    koordinat: { lat: -6.9442, lng: 107.6742 },
  },
  {
    id: 'damkar_bdg_04',
    nama: 'UPT Damkar Wilayah Utara (Sukajadi)',
    kategori: 'DAMKAR',
    wilayah: 'Kota Bandung',
    alamat: 'Jl. Sindang Sirna No. 40, Gegerkalong, Kec. Sukajadi, Kota Bandung',
    telepon: '+622282068213',
    koordinat: { lat: -6.8758, lng: 107.5882 },
  },
  {
    id: 'damkar_bdg_05',
    nama: 'UPT Damkar Wilayah Barat (Andir)',
    kategori: 'DAMKAR',
    wilayah: 'Kota Bandung',
    alamat: 'Jl. Srigunting Raya No. 25, Maleber, Kec. Andir, Kota Bandung',
    telepon: '+622220572925',
    koordinat: { lat: -6.9102, lng: 107.5762 },
  },
  {
    id: 'damkar_cmh_01',
    nama: 'Damkar Kota Cimahi',
    kategori: 'DAMKAR',
    wilayah: 'Kota Cimahi',
    alamat: 'Jl. Raden Demang Hardjakusumah No. 2B, Cibabat, Kec. Cimahi Utara, Kota Cimahi',
    telepon: '+62226658113',
    koordinat: { lat: -6.8669, lng: 107.5546 },
  },
  {
    id: 'damkar_kab_01',
    nama: 'Disdamkar Kabupaten Bandung (Soreang)',
    kategori: 'DAMKAR',
    wilayah: 'Kabupaten Bandung',
    alamat: 'Komplek Pemkab Bandung, Jl. Raya Soreang-Banjaran, Pamekaran, Soreang',
    telepon: '+62225891113',
    koordinat: { lat: -7.0229, lng: 107.5194 },
  },
  {
    id: 'damkar_jtn_01',
    nama: 'Pos Damkar Tanjungsari / Jatinangor',
    kategori: 'DAMKAR',
    wilayah: 'Jatinangor / Sumedang',
    alamat: 'Jl. Raya Tanjungsari - Jatinangor, Kec. Tanjungsari, Kab. Sumedang',
    telepon: '+62227911113',
    koordinat: { lat: -6.9122, lng: 107.7931 },
  },
];
