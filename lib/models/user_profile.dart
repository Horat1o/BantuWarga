import 'medical_id.dart';

class TrustedCircleGroup {
  final String circleId;
  final String name;
  final String inviteCode;

  const TrustedCircleGroup({
    required this.circleId,
    required this.name,
    required this.inviteCode,
  });

  Map<String, dynamic> toMap() {
    return {
      'circleId': circleId,
      'name': name,
      'inviteCode': inviteCode,
    };
  }

  factory TrustedCircleGroup.fromMap(Map<dynamic, dynamic> map) {
    return TrustedCircleGroup(
      circleId: (map['circleId'] ?? '') as String,
      name: (map['name'] ?? 'Circle') as String,
      inviteCode: (map['inviteCode'] ?? 'BW-0000') as String,
    );
  }
}

class TrustedCircleMember {
  final String userId;
  final String name;
  final String relation;
  final String phoneNumber;
  final bool canViewLocation24x7;

  const TrustedCircleMember({
    required this.userId,
    required this.name,
    required this.relation,
    required this.phoneNumber,
    this.canViewLocation24x7 = true,
  });

  Map<String, dynamic> toMap() {
    return {
      'userId': userId,
      'name': name,
      'relation': relation,
      'phoneNumber': phoneNumber,
      'canViewLocation24x7': canViewLocation24x7,
    };
  }

  factory TrustedCircleMember.fromMap(Map<dynamic, dynamic> map) {
    return TrustedCircleMember(
      userId: (map['userId'] ?? '') as String,
      name: (map['name'] ?? '') as String,
      relation: (map['relation'] ?? '') as String,
      phoneNumber: (map['phoneNumber'] ?? '') as String,
      canViewLocation24x7: (map['canViewLocation24x7'] ?? true) as bool,
    );
  }
}

class SafetyPreferences {
  final bool shareLocation24x7;
  final bool optInCommunity300mAlert;
  final bool shareMedicalIdWithResponders;
  final bool fallDetectionEnabled;

  /// Ambang benturan dalam satuan G-force (default 2.8G).
  final double fallSensitivityG;

  /// Kebijakan kuota SOS harian belum dikunci (default nonaktif / unlimited).
  final bool enforceDailySosQuota;
  final int dailySosQuotaLimit;
  final int sosTriggeredToday;

  const SafetyPreferences({
    this.shareLocation24x7 = true,
    this.optInCommunity300mAlert = true,
    this.shareMedicalIdWithResponders = true,
    this.fallDetectionEnabled = true,
    this.fallSensitivityG = 2.8,
    this.enforceDailySosQuota = false,
    this.dailySosQuotaLimit = 3,
    this.sosTriggeredToday = 0,
  });

  bool get canTriggerSosToday {
    if (!enforceDailySosQuota) return true;
    return sosTriggeredToday < dailySosQuotaLimit;
  }

  Map<String, dynamic> toMap() {
    return {
      'shareLocation24x7': shareLocation24x7,
      'optInCommunity300mAlert': optInCommunity300mAlert,
      'shareMedicalIdWithResponders': shareMedicalIdWithResponders,
      'fallDetectionEnabled': fallDetectionEnabled,
      'fallSensitivityG': fallSensitivityG,
      'enforceDailySosQuota': enforceDailySosQuota,
      'dailySosQuotaLimit': dailySosQuotaLimit,
      'sosTriggeredToday': sosTriggeredToday,
    };
  }

  factory SafetyPreferences.fromMap(Map<dynamic, dynamic> map) {
    return SafetyPreferences(
      shareLocation24x7: (map['shareLocation24x7'] ?? true) as bool,
      optInCommunity300mAlert:
          (map['optInCommunity300mAlert'] ?? true) as bool,
      shareMedicalIdWithResponders:
          (map['shareMedicalIdWithResponders'] ?? true) as bool,
      fallDetectionEnabled: (map['fallDetectionEnabled'] ?? true) as bool,
      fallSensitivityG: ((map['fallSensitivityG'] ?? 2.8) as num).toDouble(),
      enforceDailySosQuota: (map['enforceDailySosQuota'] ?? false) as bool,
      dailySosQuotaLimit: ((map['dailySosQuotaLimit'] ?? 3) as num).toInt(),
      sosTriggeredToday: ((map['sosTriggeredToday'] ?? 0) as num).toInt(),
    );
  }

  SafetyPreferences copyWith({
    bool? shareLocation24x7,
    bool? optInCommunity300mAlert,
    bool? shareMedicalIdWithResponders,
    bool? fallDetectionEnabled,
    double? fallSensitivityG,
    bool? enforceDailySosQuota,
    int? dailySosQuotaLimit,
    int? sosTriggeredToday,
  }) {
    return SafetyPreferences(
      shareLocation24x7: shareLocation24x7 ?? this.shareLocation24x7,
      optInCommunity300mAlert:
          optInCommunity300mAlert ?? this.optInCommunity300mAlert,
      shareMedicalIdWithResponders:
          shareMedicalIdWithResponders ?? this.shareMedicalIdWithResponders,
      fallDetectionEnabled: fallDetectionEnabled ?? this.fallDetectionEnabled,
      fallSensitivityG: fallSensitivityG ?? this.fallSensitivityG,
      enforceDailySosQuota: enforceDailySosQuota ?? this.enforceDailySosQuota,
      dailySosQuotaLimit: dailySosQuotaLimit ?? this.dailySosQuotaLimit,
      sosTriggeredToday: sosTriggeredToday ?? this.sosTriggeredToday,
    );
  }
}

class UserProfile {
  final String userId;
  final String fullName;
  final String phoneNumber;
  final String email;
  final String? avatarPath;
  final bool isPhoneVerified;
  final bool isEmailVerified;
  final String activeCircleId;
  final String activeCircleName;
  final List<TrustedCircleGroup> circles;
  final MedicalId medicalId;
  final List<TrustedCircleMember> trustedCircle;
  final SafetyPreferences preferences;

  const UserProfile({
    required this.userId,
    required this.fullName,
    required this.phoneNumber,
    required this.email,
    this.avatarPath,
    required this.isPhoneVerified,
    required this.isEmailVerified,
    required this.activeCircleId,
    required this.activeCircleName,
    required this.circles,
    required this.medicalId,
    required this.trustedCircle,
    required this.preferences,
  });

  bool get isFullyVerified => isPhoneVerified && isEmailVerified;

  Map<String, dynamic> toFirestoreMap() {
    return {
      'userId': userId,
      'fullName': fullName,
      'phoneNumber': phoneNumber,
      'email': email,
      'avatarPath': avatarPath,
      'isPhoneVerified': isPhoneVerified,
      'isEmailVerified': isEmailVerified,
      'activeCircleId': activeCircleId,
      'activeCircleName': activeCircleName,
      'circles': circles.map((c) => c.toMap()).toList(),
      'medicalId': medicalId.toMap(),
      'trustedCircle': trustedCircle.map((m) => m.toMap()).toList(),
      'preferences': preferences.toMap(),
    };
  }

  factory UserProfile.fromFirestoreMap(
    Map<dynamic, dynamic> map, {
    required String fallbackId,
  }) {
    final parsedCircles = <TrustedCircleGroup>[];
    final rawCircles = map['circles'];
    if (rawCircles is Iterable) {
      for (final item in rawCircles) {
        if (item is Map) {
          parsedCircles.add(TrustedCircleGroup.fromMap(item));
        }
      }
    }

    final parsedMembers = <TrustedCircleMember>[];
    final rawMembers = map['trustedCircle'];
    if (rawMembers is Iterable) {
      for (final item in rawMembers) {
        if (item is Map) {
          parsedMembers.add(TrustedCircleMember.fromMap(item));
        }
      }
    }

    final fallbackCircleId = parsedCircles.isNotEmpty
        ? parsedCircles.first.circleId
        : 'circle-keluarga';
    final fallbackCircleName = parsedCircles.isNotEmpty
        ? parsedCircles.first.name
        : 'Keluarga Inti';

    final rawMed = map['medicalId'];
    final medicalId = rawMed is Map
        ? MedicalId.fromMap(rawMed)
        : const MedicalId(
            bloodType: 'O+',
            allergies: '',
            medicalConditions: '',
            medications: '',
            emergencyContactName: '',
            emergencyContactPhone: '',
          );

    final rawPrefs = map['preferences'];
    final preferences = rawPrefs is Map
        ? SafetyPreferences.fromMap(rawPrefs)
        : const SafetyPreferences();

    return UserProfile(
      userId: (map['userId'] ?? fallbackId) as String,
      fullName: (map['fullName'] ?? 'Pengguna BantuWarga') as String,
      phoneNumber: (map['phoneNumber'] ?? '') as String,
      email: (map['email'] ?? '') as String,
      avatarPath: map['avatarPath'] as String?,
      isPhoneVerified: (map['isPhoneVerified'] ?? true) as bool,
      isEmailVerified: (map['isEmailVerified'] ?? true) as bool,
      activeCircleId: (map['activeCircleId'] ?? fallbackCircleId) as String,
      activeCircleName:
          (map['activeCircleName'] ?? fallbackCircleName) as String,
      circles: parsedCircles.isNotEmpty
          ? parsedCircles
          : const <TrustedCircleGroup>[
              TrustedCircleGroup(
                circleId: 'circle-keluarga',
                name: 'Keluarga Inti',
                inviteCode: 'BW-9104',
              ),
            ],
      medicalId: medicalId,
      trustedCircle: parsedMembers,
      preferences: preferences,
    );
  }

  UserProfile copyWith({
    String? userId,
    String? fullName,
    String? phoneNumber,
    String? email,
    String? avatarPath,
    bool? isPhoneVerified,
    bool? isEmailVerified,
    String? activeCircleId,
    String? activeCircleName,
    List<TrustedCircleGroup>? circles,
    MedicalId? medicalId,
    List<TrustedCircleMember>? trustedCircle,
    SafetyPreferences? preferences,
  }) {
    return UserProfile(
      userId: userId ?? this.userId,
      fullName: fullName ?? this.fullName,
      phoneNumber: phoneNumber ?? this.phoneNumber,
      email: email ?? this.email,
      avatarPath: avatarPath ?? this.avatarPath,
      isPhoneVerified: isPhoneVerified ?? this.isPhoneVerified,
      isEmailVerified: isEmailVerified ?? this.isEmailVerified,
      activeCircleId: activeCircleId ?? this.activeCircleId,
      activeCircleName: activeCircleName ?? this.activeCircleName,
      circles: circles ?? this.circles,
      medicalId: medicalId ?? this.medicalId,
      trustedCircle: trustedCircle ?? this.trustedCircle,
      preferences: preferences ?? this.preferences,
    );
  }
}