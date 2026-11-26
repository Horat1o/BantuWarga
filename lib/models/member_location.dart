class MemberLocation {
  final String userId;
  final String name;
  final String groupId;
  final String phoneNumber;
  final String roleLabel;
  final String areaLabel;
  final String? avatarPath;
  final int avatarColorHex;
  final double latitude;
  final double longitude;
  final double accuracy;
  final double speedMps;
  final int batteryLevel;
  final bool isCharging;
  final bool isSharingEnabled;
  final bool isEmergency;
  final DateTime updatedAt;

  const MemberLocation({
    required this.userId,
    required this.name,
    required this.groupId,
    this.phoneNumber = '',
    this.roleLabel = 'Anggota Circle',
    this.areaLabel = 'Lokasi Terkini',
    this.avatarPath,
    this.avatarColorHex = 0xFF0F172A,
    required this.latitude,
    required this.longitude,
    required this.accuracy,
    required this.speedMps,
    this.batteryLevel = 100,
    this.isCharging = false,
    this.isSharingEnabled = true,
    required this.isEmergency,
    required this.updatedAt,
  });

  static const int criticalBatteryThreshold = 15;

  bool get isLowBattery => batteryLevel < criticalBatteryThreshold && !isCharging;

  MemberLocation copyWith({
    String? userId,
    String? name,
    String? groupId,
    String? phoneNumber,
    String? roleLabel,
    String? areaLabel,
    String? avatarPath,
    int? avatarColorHex,
    double? latitude,
    double? longitude,
    double? accuracy,
    double? speedMps,
    int? batteryLevel,
    bool? isCharging,
    bool? isSharingEnabled,
    bool? isEmergency,
    DateTime? updatedAt,
  }) {
    return MemberLocation(
      userId: userId ?? this.userId,
      name: name ?? this.name,
      groupId: groupId ?? this.groupId,
      phoneNumber: phoneNumber ?? this.phoneNumber,
      roleLabel: roleLabel ?? this.roleLabel,
      areaLabel: areaLabel ?? this.areaLabel,
      avatarPath: avatarPath ?? this.avatarPath,
      avatarColorHex: avatarColorHex ?? this.avatarColorHex,
      latitude: latitude ?? this.latitude,
      longitude: longitude ?? this.longitude,
      accuracy: accuracy ?? this.accuracy,
      speedMps: speedMps ?? this.speedMps,
      batteryLevel: batteryLevel ?? this.batteryLevel,
      isCharging: isCharging ?? this.isCharging,
      isSharingEnabled: isSharingEnabled ?? this.isSharingEnabled,
      isEmergency: isEmergency ?? this.isEmergency,
      updatedAt: updatedAt ?? this.updatedAt,
    );
  }

  Map<String, dynamic> toMap() {
    return {
      'userId': userId,
      'name': name,
      'groupId': groupId,
      'phoneNumber': phoneNumber,
      'roleLabel': roleLabel,
      'areaLabel': areaLabel,
      'avatarPath': avatarPath,
      'avatarColorHex': avatarColorHex,
      'latitude': latitude,
      'longitude': longitude,
      'accuracy': accuracy,
      'speedMps': speedMps,
      'batteryLevel': batteryLevel,
      'isCharging': isCharging,
      'isSharingEnabled': isSharingEnabled,
      'isEmergency': isEmergency,
      'updatedAt': updatedAt.toIso8601String(),
    };
  }

  factory MemberLocation.fromMap(Map<String, dynamic> map) {
    return MemberLocation(
      userId: map['userId'] as String,
      name: map['name'] as String,
      groupId: map['groupId'] as String,
      phoneNumber: map['phoneNumber'] as String? ?? '',
      roleLabel: map['roleLabel'] as String? ?? 'Anggota Circle',
      areaLabel: map['areaLabel'] as String? ?? 'Lokasi Terkini',
      avatarPath: map['avatarPath'] as String?,
      avatarColorHex: (map['avatarColorHex'] as num?)?.toInt() ?? 0xFF0F172A,
      latitude: (map['latitude'] as num).toDouble(),
      longitude: (map['longitude'] as num).toDouble(),
      accuracy: (map['accuracy'] as num).toDouble(),
      speedMps: (map['speedMps'] as num).toDouble(),
      batteryLevel: (map['batteryLevel'] as num?)?.toInt() ?? 100,
      isCharging: map['isCharging'] as bool? ?? false,
      isSharingEnabled: map['isSharingEnabled'] as bool? ?? true,
      isEmergency: map['isEmergency'] as bool? ?? false,
      updatedAt: DateTime.parse(map['updatedAt'] as String),
    );
  }
}
