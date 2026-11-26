class LocationHistoryPoint {
  final String id;
  final String userId;
  final double latitude;
  final double longitude;
  final double accuracy;
  final int batteryLevel;
  final String areaLabel;
  final bool wasEmergency;
  final DateTime recordedAt;

  const LocationHistoryPoint({
    required this.id,
    required this.userId,
    required this.latitude,
    required this.longitude,
    required this.accuracy,
    required this.batteryLevel,
    required this.areaLabel,
    this.wasEmergency = false,
    required this.recordedAt,
  });

  Map<String, dynamic> toMap() {
    return {
      'id': id,
      'userId': userId,
      'latitude': latitude,
      'longitude': longitude,
      'accuracy': accuracy,
      'batteryLevel': batteryLevel,
      'areaLabel': areaLabel,
      'wasEmergency': wasEmergency,
      'recordedAt': recordedAt.toIso8601String(),
    };
  }

  factory LocationHistoryPoint.fromMap(Map<String, dynamic> map) {
    return LocationHistoryPoint(
      id: map['id'] as String,
      userId: map['userId'] as String,
      latitude: (map['latitude'] as num).toDouble(),
      longitude: (map['longitude'] as num).toDouble(),
      accuracy: (map['accuracy'] as num).toDouble(),
      batteryLevel: (map['batteryLevel'] as num).toInt(),
      areaLabel: map['areaLabel'] as String? ?? 'Lokasi Terkini',
      wasEmergency: map['wasEmergency'] as bool? ?? false,
      recordedAt: DateTime.parse(map['recordedAt'] as String),
    );
  }
}
