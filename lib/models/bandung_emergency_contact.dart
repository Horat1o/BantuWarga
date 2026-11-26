enum EmergencyCategory {
  police('Kepolisian'),
  ambulance('Ambulans & Medis'),
  fire('Pemadam Kebakaran'),
  rescue('SAR & Kedaruratan');

  final String label;
  const EmergencyCategory(this.label);
}

class BandungEmergencyContact {
  final String id;
  final String name;
  final String phoneNumber;
  final EmergencyCategory category;
  final String coverageArea;
  final String address;

  const BandungEmergencyContact({
    required this.id,
    required this.name,
    required this.phoneNumber,
    required this.category,
    required this.coverageArea,
    required this.address,
  });
}

class BandungEmergencyDirectory {
  static const List<BandungEmergencyContact> contacts = [
    BandungEmergencyContact(
      id: 'polri-110',
      name: 'Call Center Polri 110',
      phoneNumber: '110',
      category: EmergencyCategory.police,
      coverageArea: 'Nasional (Seluruh Indonesia)',
      address: 'Layanan Darurat Kepolisian 24 Jam',
    ),
    BandungEmergencyContact(
      id: 'nasional-112',
      name: 'Layanan Darurat Terpadu 112',
      phoneNumber: '112',
      category: EmergencyCategory.rescue,
      coverageArea: 'Nasional / Kota Terintegrasi',
      address: 'Nomor Tunggal Panggilan Darurat Bebas Pulsa',
    ),
    BandungEmergencyContact(
      id: 'psc-119',
      name: 'PSC 119 (Ambulans Gawat Darurat)',
      phoneNumber: '119',
      category: EmergencyCategory.ambulance,
      coverageArea: 'Nasional / Dinas Kesehatan',
      address: 'Layanan Medis & Ambulans 24 Jam',
    ),
    BandungEmergencyContact(
      id: 'damkar-113',
      name: 'Pemadam Kebakaran & Penyelamatan 113',
      phoneNumber: '113',
      category: EmergencyCategory.fire,
      coverageArea: 'Nasional / Wilayah Setempat',
      address: 'Pos Pemadam Kebakaran & Evakuasi',
    ),
    BandungEmergencyContact(
      id: 'basarnas-115',
      name: 'BASARNAS (Pencarian & Pertolongan)',
      phoneNumber: '115',
      category: EmergencyCategory.rescue,
      coverageArea: 'Nasional',
      address: 'Layanan SAR Darurat 24 Jam',
    ),
    BandungEmergencyContact(
      id: 'pmi-pusat',
      name: 'Palang Merah Indonesia (PMI)',
      phoneNumber: '0217992325',
      category: EmergencyCategory.ambulance,
      coverageArea: 'Nasional / Cabang Setempat',
      address: 'Layanan Darah & Bantuan Kemanusiaan',
    ),
  ];
}
