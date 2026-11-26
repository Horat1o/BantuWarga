import 'dart:async';
import 'dart:math' as math;
import 'package:cloud_firestore/cloud_firestore.dart';
import '../models/emergency_incident.dart';
import '../models/location_history_point.dart';
import '../models/medical_id.dart';
import '../models/member_location.dart';

abstract class CircleRealtimeRepository {
  Stream<List<MemberLocation>> watchGroupLocations(String groupId);
  Stream<EmergencyIncident?> watchActiveIncident();
  Stream<CommunityAlert?> watchCommunityAlert();

  List<MemberLocation> get currentMembers;
  EmergencyIncident? get currentIncident;
  CommunityAlert? get currentCommunityAlert;
  double get anchorLatitude;
  double get anchorLongitude;

  void anchorCircleToCurrentLocation({
    required double latitude,
    required double longitude,
    String? selfName,
    String? selfAvatarPath,
  });

  Future<void> publishLocation(MemberLocation location);

  Future<MemberLocation> addSimulatedMember({
    required String groupId,
    required String name,
    required String relation,
    required String phoneNumber,
  });

  Future<List<LocationHistoryPoint>> getLocationHistory({
    required String userId,
    required Duration within,
  });

  Future<EmergencyIncident> activateSos({
    required String victimUserId,
    required String victimName,
    required String circleId,
    required double latitude,
    required double longitude,
    required SosTriggerSource source,
  });

  Future<void> resolveActiveSos();

  Future<void> triggerSimulatedNeighborAlert({
    required double victimLat,
    required double victimLng,
    String victimName = 'Pengguna Sekitar',
    String areaHint = 'Radius 300 m dari posisi Anda saat ini',
  });

  Future<void> respondToCommunityAlert(CommunityAlertResponse response);

  MedicalId? getAuthorizedMedicalId({
    required MedicalId ownerMedicalId,
    bool allowResponderAccess = true,
  });

  void dispose();
}

class FirestoreCircleService implements CircleRealtimeRepository {
  final FirebaseFirestore _firestore;

  final StreamController<List<MemberLocation>> _membersController =
      StreamController<List<MemberLocation>>.broadcast();
  final StreamController<EmergencyIncident?> _incidentController =
      StreamController<EmergencyIncident?>.broadcast();
  final StreamController<CommunityAlert?> _communityAlertController =
      StreamController<CommunityAlert?>.broadcast();

  final Map<String, MemberLocation> _latestMembers = <String, MemberLocation>{};
  final Map<String, List<LocationHistoryPoint>> _historyByUser =
      <String, List<LocationHistoryPoint>>{};

  String _currentGroupId = 'circle-keluarga';
  double _anchorLat = -6.9147;
  double _anchorLng = 107.6098;

  EmergencyIncident? _activeIncident;
  CommunityAlert? _activeCommunityAlert;

  StreamSubscription? _membersSub;
  StreamSubscription? _incidentsSub;
  Timer? _sosExpiryTimer;
  Timer? _communityRepeatTimer;

  FirestoreCircleService({FirebaseFirestore? firestore})
      : _firestore = firestore ?? FirebaseFirestore.instance {
    _subscribeToCircle(_currentGroupId);
  }

  CollectionReference _membersCol(String groupId) =>
      _firestore.collection('circles').doc(groupId).collection('members');

  CollectionReference _incidentsCol(String groupId) =>
      _firestore.collection('circles').doc(groupId).collection('incidents');

  void _subscribeToCircle(String groupId) {
    _currentGroupId = groupId;
    _membersSub?.cancel();
    _incidentsSub?.cancel();

    _membersSub = _membersCol(groupId).snapshots().listen((snapshot) {
      final now = DateTime.now();
      _latestMembers.clear();

      for (final doc in snapshot.docs) {
        final raw = doc.data();
        if (raw is! Map) continue;
        final rawUpdated = raw['updatedAt'];
        DateTime updatedAt = now;
        if (rawUpdated is Timestamp) {
          updatedAt = rawUpdated.toDate();
        } else if (rawUpdated is String) {
          updatedAt = DateTime.tryParse(rawUpdated) ?? now;
        }

        final member = MemberLocation(
          userId: (raw['userId'] ?? doc.id) as String,
          name: (raw['name'] ?? 'Anggota Circle') as String,
          groupId: (raw['groupId'] ?? groupId) as String,
          phoneNumber: (raw['phoneNumber'] ?? '') as String,
          roleLabel: (raw['roleLabel'] ?? 'Anggota Circle') as String,
          areaLabel: (raw['areaLabel'] ?? 'Lokasi Terkini') as String,
          avatarPath: raw['avatarPath'] as String?,
          avatarColorHex: (raw['avatarColorHex'] as num?)?.toInt() ?? 0xFF0F172A,
          latitude: ((raw['latitude'] ?? _anchorLat) as num).toDouble(),
          longitude: ((raw['longitude'] ?? _anchorLng) as num).toDouble(),
          accuracy: ((raw['accuracy'] ?? 10.0) as num).toDouble(),
          speedMps: ((raw['speedMps'] ?? 0.0) as num).toDouble(),
          batteryLevel: ((raw['batteryLevel'] ?? 100) as num).toInt(),
          isCharging: (raw['isCharging'] ?? false) as bool,
          isSharingEnabled: (raw['isSharingEnabled'] ?? true) as bool,
          isEmergency: (raw['isEmergency'] ?? false) as bool,
          updatedAt: updatedAt,
        );

        _latestMembers[member.userId] = member;
        _recordHistory(member);
      }

      if (!_membersController.isClosed) {
        _membersController.add(_latestMembers.values.toList());
      }
    });

    _incidentsSub = _incidentsCol(groupId)
        .where('isResolved', isEqualTo: false)
        .snapshots()
        .listen((snapshot) {
      if (snapshot.docs.isEmpty) {
        _activeIncident = null;
        if (!_incidentController.isClosed) {
          _incidentController.add(null);
        }
        return;
      }

      final doc = snapshot.docs.first;
      final raw = doc.data();
      if (raw is! Map) return;
      final now = DateTime.now();

      DateTime parseDt(dynamic val, DateTime fallback) {
        if (val is Timestamp) return val.toDate();
        if (val is String) return DateTime.tryParse(val) ?? fallback;
        return fallback;
      }

      SosTriggerSource parseSource(String? rawSource) {
        for (final item in SosTriggerSource.values) {
          if (item.name == rawSource) return item;
        }
        return SosTriggerSource.inAppButton;
      }

      final rawResolvedAt = raw['resolvedAt'];
      final incident = EmergencyIncident(
        incidentId: (raw['incidentId'] ?? doc.id) as String,
        victimUserId: (raw['victimUserId'] ?? '') as String,
        victimName: (raw['victimName'] ?? 'Anggota Circle') as String,
        circleId: (raw['circleId'] ?? groupId) as String,
        latitude: ((raw['latitude'] ?? _anchorLat) as num).toDouble(),
        longitude: ((raw['longitude'] ?? _anchorLng) as num).toDouble(),
        source: parseSource(raw['source'] as String?),
        startedAt: parseDt(raw['startedAt'], now),
        expiresAt: parseDt(
          raw['expiresAt'],
          now.add(EmergencyIncident.autoTimeoutDuration),
        ),
        isResolved: (raw['isResolved'] ?? false) as bool,
        resolvedAt: rawResolvedAt != null ? parseDt(rawResolvedAt, now) : null,
      );

      _activeIncident = incident.isActive ? incident : null;
      if (!_incidentController.isClosed) {
        _incidentController.add(_activeIncident);
      }
    });
  }

  void _recordHistory(MemberLocation location) {
    final list = _historyByUser.putIfAbsent(
      location.userId,
      () => <LocationHistoryPoint>[],
    );
    list.add(
      LocationHistoryPoint(
        id: '${location.userId}-${location.updatedAt.millisecondsSinceEpoch}',
        userId: location.userId,
        latitude: location.latitude,
        longitude: location.longitude,
        accuracy: location.accuracy,
        batteryLevel: location.batteryLevel,
        areaLabel: location.areaLabel,
        wasEmergency: location.isEmergency,
        recordedAt: location.updatedAt,
      ),
    );
    if (list.length > 100) {
      list.removeAt(0);
    }
  }

  @override
  double get anchorLatitude => _anchorLat;

  @override
  double get anchorLongitude => _anchorLng;

  @override
  void anchorCircleToCurrentLocation({
    required double latitude,
    required double longitude,
    String? selfName,
    String? selfAvatarPath,
  }) {
    _anchorLat = latitude;
    _anchorLng = longitude;
  }

  @override
  List<MemberLocation> get currentMembers => _latestMembers.values.toList();

  @override
  EmergencyIncident? get currentIncident => _activeIncident;

  @override
  CommunityAlert? get currentCommunityAlert => _activeCommunityAlert;

  @override
  Stream<List<MemberLocation>> watchGroupLocations(String groupId) {
    if (groupId.isNotEmpty && groupId != _currentGroupId) {
      _subscribeToCircle(groupId);
    }
    Future.microtask(() {
      if (!_membersController.isClosed) {
        _membersController.add(_latestMembers.values.toList());
      }
    });
    return _membersController.stream;
  }

  @override
  Stream<EmergencyIncident?> watchActiveIncident() {
    Future.microtask(() {
      if (!_incidentController.isClosed) {
        _incidentController.add(_activeIncident);
      }
    });
    return _incidentController.stream;
  }

  @override
  Stream<CommunityAlert?> watchCommunityAlert() {
    Future.microtask(() {
      if (!_communityAlertController.isClosed) {
        _communityAlertController.add(_activeCommunityAlert);
      }
    });
    return _communityAlertController.stream;
  }

  @override
  Future<void> publishLocation(MemberLocation location) async {
    _anchorLat = location.latitude;
    _anchorLng = location.longitude;
    final targetGroup =
        location.groupId.isNotEmpty ? location.groupId : _currentGroupId;
    if (targetGroup != _currentGroupId) {
      _subscribeToCircle(targetGroup);
    }

    _latestMembers[location.userId] = location;
    _recordHistory(location);

    final payload = location.toMap()
      ..['groupId'] = targetGroup
      ..['updatedAt'] = Timestamp.fromDate(location.updatedAt);

    await _membersCol(targetGroup)
        .doc(location.userId)
        .set(payload, SetOptions(merge: true));

    if (_activeIncident != null &&
        _activeIncident!.victimUserId == location.userId &&
        _activeIncident!.isActive) {
      await _incidentsCol(targetGroup).doc(_activeIncident!.incidentId).set({
        'latitude': location.latitude,
        'longitude': location.longitude,
      }, SetOptions(merge: true));
    }
  }

  @override
  Future<MemberLocation> addSimulatedMember({
    required String groupId,
    required String name,
    required String relation,
    required String phoneNumber,
  }) async {
    final now = DateTime.now();
    final idx = _latestMembers.length + 1;
    final angle = idx * 1.3;
    final targetGroup = groupId.isNotEmpty ? groupId : _currentGroupId;

    final member = MemberLocation(
      userId: 'sim-$idx-${now.millisecondsSinceEpoch}',
      name: name.trim().isEmpty ? 'Anggota Baru $idx' : name.trim(),
      groupId: targetGroup,
      phoneNumber: phoneNumber.trim(),
      roleLabel: relation.trim().isEmpty ? 'Anggota Circle' : relation.trim(),
      areaLabel: 'Sekitar 280 m dari Lokasi Anda',
      avatarColorHex: 0xFF0284C7,
      latitude: _anchorLat + math.sin(angle) * 0.0022,
      longitude: _anchorLng + math.cos(angle) * 0.0022,
      accuracy: 9.0,
      speedMps: 0.5,
      batteryLevel: 88,
      isCharging: false,
      isEmergency: false,
      updatedAt: now,
    );

    await publishLocation(member);
    return member;
  }

  @override
  Future<List<LocationHistoryPoint>> getLocationHistory({
    required String userId,
    required Duration within,
  }) async {
    final cutoff = DateTime.now().subtract(within);
    final points = _historyByUser[userId] ?? const <LocationHistoryPoint>[];
    return points
        .where((p) => p.recordedAt.isAfter(cutoff))
        .toList()
        .reversed
        .toList();
  }

  @override
  Future<EmergencyIncident> activateSos({
    required String victimUserId,
    required String victimName,
    required String circleId,
    required double latitude,
    required double longitude,
    required SosTriggerSource source,
  }) async {
    _sosExpiryTimer?.cancel();
    final targetGroup = circleId.isNotEmpty ? circleId : _currentGroupId;
    if (targetGroup != _currentGroupId) {
      _subscribeToCircle(targetGroup);
    }

    final now = DateTime.now();
    final incidentId = 'sos-${now.millisecondsSinceEpoch}';
    final expiresAt = now.add(EmergencyIncident.autoTimeoutDuration);

    final incident = EmergencyIncident(
      incidentId: incidentId,
      victimUserId: victimUserId,
      victimName: victimName,
      circleId: targetGroup,
      latitude: latitude,
      longitude: longitude,
      source: source,
      startedAt: now,
      expiresAt: expiresAt,
      isResolved: false,
    );

    await _incidentsCol(targetGroup).doc(incidentId).set({
      'incidentId': incidentId,
      'victimUserId': victimUserId,
      'victimName': victimName,
      'circleId': targetGroup,
      'latitude': latitude,
      'longitude': longitude,
      'source': source.name,
      'startedAt': Timestamp.fromDate(now),
      'expiresAt': Timestamp.fromDate(expiresAt),
      'isResolved': false,
    });

    await _membersCol(targetGroup).doc(victimUserId).set({
      'latitude': latitude,
      'longitude': longitude,
      'isEmergency': true,
      'updatedAt': Timestamp.fromDate(now),
    }, SetOptions(merge: true));

    _activeIncident = incident;
    if (!_incidentController.isClosed) {
      _incidentController.add(incident);
    }

    _sosExpiryTimer = Timer(EmergencyIncident.autoTimeoutDuration, () {
      resolveActiveSos();
    });

    return incident;
  }

  @override
  Future<void> resolveActiveSos() async {
    _sosExpiryTimer?.cancel();
    _sosExpiryTimer = null;

    final current = _activeIncident;
    if (current != null) {
      final targetGroup =
          current.circleId.isNotEmpty ? current.circleId : _currentGroupId;
      await _incidentsCol(targetGroup).doc(current.incidentId).set({
        'isResolved': true,
        'resolvedAt': Timestamp.fromDate(DateTime.now()),
      }, SetOptions(merge: true));

      await _membersCol(targetGroup).doc(current.victimUserId).set({
        'isEmergency': false,
        'updatedAt': Timestamp.fromDate(DateTime.now()),
      }, SetOptions(merge: true));

      _activeIncident = null;
      if (!_incidentController.isClosed) {
        _incidentController.add(null);
      }
    }

    _stopCommunityRepeat();
    if (_activeCommunityAlert != null) {
      _activeCommunityAlert = null;
      if (!_communityAlertController.isClosed) {
        _communityAlertController.add(null);
      }
    }
  }

  @override
  Future<void> triggerSimulatedNeighborAlert({
    required double victimLat,
    required double victimLng,
    String victimName = 'Pengguna Sekitar',
    String areaHint = 'Radius 300 m dari posisi Anda saat ini',
  }) async {
    _stopCommunityRepeat();
    final now = DateTime.now();
    final alert = CommunityAlert(
      alertId: 'alert-${now.millisecondsSinceEpoch}',
      incidentId: 'sos-neighbor-${now.millisecondsSinceEpoch}',
      victimName: victimName,
      areaHint: areaHint,
      latitude: victimLat,
      longitude: victimLng,
      distanceMeters: 215,
      triggeredAt: now,
      lastNotifiedAt: now,
      pingCount: 1,
    );

    _activeCommunityAlert = alert;
    if (!_communityAlertController.isClosed) {
      _communityAlertController.add(alert);
    }

    _communityRepeatTimer = Timer.periodic(CommunityAlert.repeatInterval, (_) {
      final current = _activeCommunityAlert;
      if (current == null || !current.shouldRepeat) {
        _stopCommunityRepeat();
        return;
      }
      final expired = DateTime.now().difference(current.triggeredAt) >=
          EmergencyIncident.autoTimeoutDuration;
      if (expired) {
        _activeCommunityAlert = null;
        if (!_communityAlertController.isClosed) {
          _communityAlertController.add(null);
        }
        _stopCommunityRepeat();
        return;
      }

      _activeCommunityAlert = current.copyWith(
        lastNotifiedAt: DateTime.now(),
        pingCount: current.pingCount + 1,
      );
      if (!_communityAlertController.isClosed) {
        _communityAlertController.add(_activeCommunityAlert);
      }
    });
  }

  @override
  Future<void> respondToCommunityAlert(CommunityAlertResponse response) async {
    final current = _activeCommunityAlert;
    if (current == null) return;
    _activeCommunityAlert = current.copyWith(response: response);
    _stopCommunityRepeat();
    if (!_communityAlertController.isClosed) {
      _communityAlertController.add(
        response == CommunityAlertResponse.ignored ? null : _activeCommunityAlert,
      );
    }
    if (response == CommunityAlertResponse.ignored) {
      _activeCommunityAlert = null;
    }
  }

  void _stopCommunityRepeat() {
    _communityRepeatTimer?.cancel();
    _communityRepeatTimer = null;
  }

  @override
  MedicalId? getAuthorizedMedicalId({
    required MedicalId ownerMedicalId,
    bool allowResponderAccess = true,
  }) {
    final active = _activeIncident?.isActive ?? false;
    if (!MedicalId.canExternalResponderAccess(isSosActive: active) ||
        !allowResponderAccess) {
      return null;
    }
    return ownerMedicalId;
  }

  @override
  void dispose() {
    _membersSub?.cancel();
    _incidentsSub?.cancel();
    _sosExpiryTimer?.cancel();
    _communityRepeatTimer?.cancel();
    _membersController.close();
    _incidentController.close();
    _communityAlertController.close();
  }
}

class MockBandungCircleService implements CircleRealtimeRepository {
  final StreamController<List<MemberLocation>> _membersController =
      StreamController<List<MemberLocation>>.broadcast();
  final StreamController<EmergencyIncident?> _incidentController =
      StreamController<EmergencyIncident?>.broadcast();
  final StreamController<CommunityAlert?> _communityAlertController =
      StreamController<CommunityAlert?>.broadcast();

  final Map<String, MemberLocation> _latestMembers = <String, MemberLocation>{};
  final Map<String, List<LocationHistoryPoint>> _historyByUser =
      <String, List<LocationHistoryPoint>>{};

  double _anchorLat = -6.2000;
  double _anchorLng = 106.8166;
  bool _hasAnchoredToRealLocation = false;

  EmergencyIncident? _activeIncident;
  CommunityAlert? _activeCommunityAlert;

  Timer? _simulationTimer;
  Timer? _sosExpiryTimer;
  Timer? _communityRepeatTimer;

  MockBandungCircleService() {
    _seedMembersAround(_anchorLat, _anchorLng);
    _startAmbientSimulation();
  }

  @override
  double get anchorLatitude => _anchorLat;

  @override
  double get anchorLongitude => _anchorLng;

  @override
  void anchorCircleToCurrentLocation({
    required double latitude,
    required double longitude,
    String? selfName,
    String? selfAvatarPath,
  }) {
    final movedSignificantly =
        (_anchorLat - latitude).abs() > 0.01 ||
            (_anchorLng - longitude).abs() > 0.01;

    _anchorLat = latitude;
    _anchorLng = longitude;

    if (!_hasAnchoredToRealLocation || movedSignificantly) {
      _hasAnchoredToRealLocation = true;
      _seedMembersAround(
        latitude,
        longitude,
        selfName: selfName,
        selfAvatarPath: selfAvatarPath,
      );
      _emitMembers();
    } else if (selfAvatarPath != null || selfName != null) {
      final existingSelf = _latestMembers['user-01'];
      if (existingSelf != null) {
        _latestMembers['user-01'] = existingSelf.copyWith(
          name: selfName != null ? '$selfName (Saya)' : existingSelf.name,
          avatarPath: selfAvatarPath ?? existingSelf.avatarPath,
          latitude: latitude,
          longitude: longitude,
        );
        _emitMembers();
      }
    }
  }

  void _seedMembersAround(
    double baseLat,
    double baseLng, {
    String? selfName,
    String? selfAvatarPath,
  }) {
    final now = DateTime.now();

    final seeded = <MemberLocation>[
      MemberLocation(
        userId: 'user-01',
        name: '${selfName ?? "Raka Pratama"} (Saya)',
        groupId: 'circle-utama',
        phoneNumber: '+6281223456789',
        roleLabel: 'Saya · Posisi Aktif',
        areaLabel: 'Lokasi Anda Saat Ini',
        avatarPath: selfAvatarPath,
        avatarColorHex: 0xFF0F172A,
        latitude: baseLat,
        longitude: baseLng,
        accuracy: 7.5,
        speedMps: 0.6,
        batteryLevel: 76,
        isCharging: false,
        isEmergency: false,
        updatedAt: now,
      ),
      MemberLocation(
        userId: 'user-02',
        name: 'Nadia Kusuma',
        groupId: 'circle-utama',
        phoneNumber: '+6281398765432',
        roleLabel: 'Teman Dekat',
        areaLabel: 'Sekitar 350 m di Utara Lokasi Anda',
        avatarColorHex: 0xFF2563EB,
        latitude: baseLat + 0.0028,
        longitude: baseLng + 0.0014,
        accuracy: 9.8,
        speedMps: 1.2,
        batteryLevel: 14,
        isCharging: false,
        isEmergency: false,
        updatedAt: now.subtract(const Duration(minutes: 1)),
      ),
      MemberLocation(
        userId: 'user-03',
        name: 'Bagas Wijaya',
        groupId: 'circle-utama',
        phoneNumber: '+6281577889900',
        roleLabel: 'Keluarga / Kakak',
        areaLabel: 'Sekitar 480 m di Timur Lokasi Anda',
        avatarColorHex: 0xFF059669,
        latitude: baseLat - 0.0019,
        longitude: baseLng + 0.0036,
        accuracy: 8.1,
        speedMps: 3.4,
        batteryLevel: 64,
        isCharging: true,
        isEmergency: false,
        updatedAt: now.subtract(const Duration(seconds: 25)),
      ),
      MemberLocation(
        userId: 'user-04',
        name: 'Tania Putri',
        groupId: 'circle-utama',
        phoneNumber: '+6281766554433',
        roleLabel: 'Sahabat',
        areaLabel: 'Sekitar 410 m di Barat Daya',
        avatarColorHex: 0xFF7C3AED,
        latitude: baseLat - 0.0026,
        longitude: baseLng - 0.0022,
        accuracy: 10.5,
        speedMps: 0.4,
        batteryLevel: 49,
        isCharging: false,
        isEmergency: false,
        updatedAt: now.subtract(const Duration(minutes: 2)),
      ),
    ];

    _latestMembers.clear();
    _historyByUser.clear();
    for (final member in seeded) {
      _latestMembers[member.userId] = member;
      _historyByUser[member.userId] = _buildInitialTrail(member, now);
    }
  }

  List<LocationHistoryPoint> _buildInitialTrail(
    MemberLocation member,
    DateTime now,
  ) {
    final labels = <String>[
      'Titik Awal Perjalanan',
      'Jalur Utama Sekitar',
      'Persimpangan Terdekat',
      member.areaLabel,
    ];
    return List.generate(5, (index) {
      final offset = (4 - index) * 0.0009;
      return LocationHistoryPoint(
        id: '${member.userId}-hist-$index',
        userId: member.userId,
        latitude: member.latitude - offset,
        longitude: member.longitude - (offset * 0.65),
        accuracy: 8.5 + index,
        batteryLevel: math.min(100, member.batteryLevel + (4 - index) * 2),
        areaLabel: labels[index % labels.length],
        recordedAt: now.subtract(Duration(minutes: (4 - index) * 22)),
      );
    });
  }

  void _startAmbientSimulation() {
    _simulationTimer = Timer.periodic(const Duration(seconds: 8), (timer) {
      final now = DateTime.now();
      for (final entry in _latestMembers.entries.toList()) {
        if (entry.key == 'user-01') continue;
        final current = entry.value;
        final deltaLat = math.sin(timer.tick + entry.key.hashCode) * 0.00016;
        final deltaLng = math.cos(timer.tick + entry.key.hashCode) * 0.00016;

        final nextBattery = current.isCharging
            ? math.min(100, current.batteryLevel + 1)
            : math.max(5, current.batteryLevel - (timer.tick % 4 == 0 ? 1 : 0));

        _latestMembers[entry.key] = current.copyWith(
          latitude: current.latitude + deltaLat,
          longitude: current.longitude + deltaLng,
          batteryLevel: nextBattery,
          updatedAt: now,
        );
      }
      _emitMembers();
    });
  }

  void _emitMembers() {
    if (!_membersController.isClosed) {
      _membersController.add(_latestMembers.values.toList());
    }
  }

  @override
  List<MemberLocation> get currentMembers => _latestMembers.values.toList();

  @override
  EmergencyIncident? get currentIncident => _activeIncident;

  @override
  CommunityAlert? get currentCommunityAlert => _activeCommunityAlert;

  @override
  Stream<List<MemberLocation>> watchGroupLocations(String groupId) {
    Future.microtask(_emitMembers);
    return _membersController.stream;
  }

  @override
  Stream<EmergencyIncident?> watchActiveIncident() =>
      _incidentController.stream;

  @override
  Stream<CommunityAlert?> watchCommunityAlert() =>
      _communityAlertController.stream;

  @override
  Future<void> publishLocation(MemberLocation location) async {
    _anchorLat = location.latitude;
    _anchorLng = location.longitude;
    _latestMembers[location.userId] = location;

    final list = _historyByUser.putIfAbsent(
      location.userId,
      () => <LocationHistoryPoint>[],
    );
    list.add(
      LocationHistoryPoint(
        id: '${location.userId}-${DateTime.now().millisecondsSinceEpoch}',
        userId: location.userId,
        latitude: location.latitude,
        longitude: location.longitude,
        accuracy: location.accuracy,
        batteryLevel: location.batteryLevel,
        areaLabel: location.areaLabel,
        wasEmergency: location.isEmergency,
        recordedAt: location.updatedAt,
      ),
    );
    if (list.length > 100) {
      list.removeAt(0);
    }

    if (_activeIncident != null &&
        _activeIncident!.victimUserId == location.userId &&
        _activeIncident!.isActive) {
      _activeIncident = _activeIncident!.copyWith(
        latitude: location.latitude,
        longitude: location.longitude,
      );
      _incidentController.add(_activeIncident);
    }

    _emitMembers();
  }

  @override
  Future<MemberLocation> addSimulatedMember({
    required String groupId,
    required String name,
    required String relation,
    required String phoneNumber,
  }) async {
    final now = DateTime.now();
    final idx = _latestMembers.length + 1;
    final angle = idx * 1.3;
    final newMember = MemberLocation(
      userId: 'user-0$idx-${now.millisecondsSinceEpoch}',
      name: name.trim().isEmpty ? 'Anggota Baru $idx' : name.trim(),
      groupId: groupId,
      phoneNumber: phoneNumber.trim(),
      roleLabel: relation.trim().isEmpty ? 'Anggota Circle' : relation.trim(),
      areaLabel: 'Sekitar 280 m dari Lokasi Anda',
      avatarColorHex: 0xFF0284C7,
      latitude: _anchorLat + math.sin(angle) * 0.0022,
      longitude: _anchorLng + math.cos(angle) * 0.0022,
      accuracy: 9.0,
      speedMps: 0.5,
      batteryLevel: 88,
      isCharging: false,
      isEmergency: false,
      updatedAt: now,
    );
    _latestMembers[newMember.userId] = newMember;
    _historyByUser[newMember.userId] = _buildInitialTrail(newMember, now);
    _emitMembers();
    return newMember;
  }

  @override
  Future<List<LocationHistoryPoint>> getLocationHistory({
    required String userId,
    required Duration within,
  }) async {
    final cutoff = DateTime.now().subtract(within);
    final points = _historyByUser[userId] ?? const <LocationHistoryPoint>[];
    return points
        .where((p) => p.recordedAt.isAfter(cutoff))
        .toList()
        .reversed
        .toList();
  }

  @override
  Future<EmergencyIncident> activateSos({
    required String victimUserId,
    required String victimName,
    required String circleId,
    required double latitude,
    required double longitude,
    required SosTriggerSource source,
  }) async {
    _sosExpiryTimer?.cancel();

    final now = DateTime.now();
    final incident = EmergencyIncident(
      incidentId: 'sos-${now.millisecondsSinceEpoch}',
      victimUserId: victimUserId,
      victimName: victimName,
      circleId: circleId,
      latitude: latitude,
      longitude: longitude,
      source: source,
      startedAt: now,
      expiresAt: now.add(EmergencyIncident.autoTimeoutDuration),
    );

    _activeIncident = incident;
    final existingMember = _latestMembers[victimUserId];
    if (existingMember != null) {
      _latestMembers[victimUserId] = existingMember.copyWith(
        latitude: latitude,
        longitude: longitude,
        isEmergency: true,
        updatedAt: now,
      );
      _emitMembers();
    }

    _incidentController.add(incident);
    _sosExpiryTimer = Timer(EmergencyIncident.autoTimeoutDuration, () {
      resolveActiveSos();
    });

    return incident;
  }

  @override
  Future<void> resolveActiveSos() async {
    _sosExpiryTimer?.cancel();
    _sosExpiryTimer = null;

    if (_activeIncident != null) {
      final victimId = _activeIncident!.victimUserId;
      final existing = _latestMembers[victimId];
      if (existing != null) {
        _latestMembers[victimId] = existing.copyWith(
          isEmergency: false,
          updatedAt: DateTime.now(),
        );
        _emitMembers();
      }
      _activeIncident = null;
      _incidentController.add(null);
    }

    _stopCommunityRepeat();
    if (_activeCommunityAlert != null) {
      _activeCommunityAlert = null;
      _communityAlertController.add(null);
    }
  }

  @override
  Future<void> triggerSimulatedNeighborAlert({
    required double victimLat,
    required double victimLng,
    String victimName = 'Pengguna Sekitar',
    String areaHint = 'Radius 300 m dari posisi Anda saat ini',
  }) async {
    _stopCommunityRepeat();
    final now = DateTime.now();
    final alert = CommunityAlert(
      alertId: 'alert-${now.millisecondsSinceEpoch}',
      incidentId: 'sos-neighbor-${now.millisecondsSinceEpoch}',
      victimName: victimName,
      areaHint: areaHint,
      latitude: victimLat,
      longitude: victimLng,
      distanceMeters: 215,
      triggeredAt: now,
      lastNotifiedAt: now,
      pingCount: 1,
    );

    _activeCommunityAlert = alert;
    _communityAlertController.add(alert);

    _communityRepeatTimer = Timer.periodic(CommunityAlert.repeatInterval, (_) {
      final current = _activeCommunityAlert;
      if (current == null || !current.shouldRepeat) {
        _stopCommunityRepeat();
        return;
      }
      final expired = DateTime.now().difference(current.triggeredAt) >=
          EmergencyIncident.autoTimeoutDuration;
      if (expired) {
        _activeCommunityAlert = null;
        _communityAlertController.add(null);
        _stopCommunityRepeat();
        return;
      }

      _activeCommunityAlert = current.copyWith(
        lastNotifiedAt: DateTime.now(),
        pingCount: current.pingCount + 1,
      );
      _communityAlertController.add(_activeCommunityAlert);
    });
  }

  @override
  Future<void> respondToCommunityAlert(CommunityAlertResponse response) async {
    final current = _activeCommunityAlert;
    if (current == null) return;
    _activeCommunityAlert = current.copyWith(response: response);
    _stopCommunityRepeat();
    _communityAlertController.add(
      response == CommunityAlertResponse.ignored ? null : _activeCommunityAlert,
    );
    if (response == CommunityAlertResponse.ignored) {
      _activeCommunityAlert = null;
    }
  }

  void _stopCommunityRepeat() {
    _communityRepeatTimer?.cancel();
    _communityRepeatTimer = null;
  }

  @override
  MedicalId? getAuthorizedMedicalId({
    required MedicalId ownerMedicalId,
    bool allowResponderAccess = true,
  }) {
    final active = _activeIncident?.isActive ?? false;
    if (!MedicalId.canExternalResponderAccess(isSosActive: active) ||
        !allowResponderAccess) {
      return null;
    }
    return ownerMedicalId;
  }

  @override
  void dispose() {
    _simulationTimer?.cancel();
    _sosExpiryTimer?.cancel();
    _communityRepeatTimer?.cancel();
    _membersController.close();
    _incidentController.close();
    _communityAlertController.close();
  }
}