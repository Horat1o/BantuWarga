enum SosTriggerSource {
  inAppButton('Tombol SOS Aplikasi'),
  lockscreenAction('Aksi Layar Kunci'),
  homescreenWidget('Widget Homescreen'),
  fallDetector('Deteksi Benturan / Jatuh');

  final String label;
  const SosTriggerSource(this.label);
}

enum CommunityAlertResponse {
  pending,
  ignored,
  directedViaMaps,
}

class EmergencyIncident {
  static const Duration autoTimeoutDuration = Duration(minutes: 30);

  final String incidentId;
  final String victimUserId;
  final String victimName;
  final String circleId;
  final double latitude;
  final double longitude;
  final SosTriggerSource source;
  final DateTime startedAt;
  final DateTime expiresAt;
  final bool isResolved;
  final DateTime? resolvedAt;

  const EmergencyIncident({
    required this.incidentId,
    required this.victimUserId,
    required this.victimName,
    required this.circleId,
    required this.latitude,
    required this.longitude,
    required this.source,
    required this.startedAt,
    required this.expiresAt,
    this.isResolved = false,
    this.resolvedAt,
  });

  bool get isActive {
    if (isResolved) return false;
    return DateTime.now().isBefore(expiresAt);
  }

  Duration get remainingTime {
    if (!isActive) return Duration.zero;
    final diff = expiresAt.difference(DateTime.now());
    return diff.isNegative ? Duration.zero : diff;
  }

  EmergencyIncident copyWith({
    double? latitude,
    double? longitude,
    bool? isResolved,
    DateTime? resolvedAt,
  }) {
    return EmergencyIncident(
      incidentId: incidentId,
      victimUserId: victimUserId,
      victimName: victimName,
      circleId: circleId,
      latitude: latitude ?? this.latitude,
      longitude: longitude ?? this.longitude,
      source: source,
      startedAt: startedAt,
      expiresAt: expiresAt,
      isResolved: isResolved ?? this.isResolved,
      resolvedAt: resolvedAt ?? this.resolvedAt,
    );
  }
}

class CommunityAlert {
  static const int alertRadiusMeters = 300;
  static const Duration repeatInterval = Duration(minutes: 2);
  static const String safetyCautionNote =
      'Peringatan Keselamatan: Kondisi korban belum diketahui. Jangan memindahkan tubuh korban secara sembarangan jika diduga mengalami patah tulang atau cedera serius.';

  final String alertId;
  final String incidentId;
  final String victimName;
  final String areaHint;
  final double latitude;
  final double longitude;
  final double distanceMeters;
  final DateTime triggeredAt;
  final DateTime lastNotifiedAt;
  final int pingCount;
  final CommunityAlertResponse response;

  const CommunityAlert({
    required this.alertId,
    required this.incidentId,
    required this.victimName,
    required this.areaHint,
    required this.latitude,
    required this.longitude,
    required this.distanceMeters,
    required this.triggeredAt,
    required this.lastNotifiedAt,
    this.pingCount = 1,
    this.response = CommunityAlertResponse.pending,
  });

  bool get shouldRepeat => response == CommunityAlertResponse.pending;

  CommunityAlert copyWith({
    DateTime? lastNotifiedAt,
    int? pingCount,
    CommunityAlertResponse? response,
  }) {
    return CommunityAlert(
      alertId: alertId,
      incidentId: incidentId,
      victimName: victimName,
      areaHint: areaHint,
      latitude: latitude,
      longitude: longitude,
      distanceMeters: distanceMeters,
      triggeredAt: triggeredAt,
      lastNotifiedAt: lastNotifiedAt ?? this.lastNotifiedAt,
      pingCount: pingCount ?? this.pingCount,
      response: response ?? this.response,
    );
  }
}
