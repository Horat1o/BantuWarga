import 'dart:async';
import 'dart:math';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:firebase_auth/firebase_auth.dart';
import '../models/medical_id.dart';
import '../models/user_profile.dart';

abstract class AuthService {
  UserProfile? get currentUser;
  Stream<UserProfile?> watchCurrentUser();
  Future<void> requestOtp({
    required String phoneNumber,
    required String email,
  });
  Future<UserProfile> verifyOtpAndSignIn({
    required String fullName,
    required String phoneNumber,
    required String email,
    required String otpCode,
    String? avatarPath,
  });
  Future<void> updateAvatarPath(String? avatarPath);
  Future<void> updateMedicalId(MedicalId medicalId);
  Future<void> updatePreferences(SafetyPreferences preferences);
  Future<void> switchActiveCircle(String circleId);
  Future<TrustedCircleGroup> createCircle(String name);
  Future<TrustedCircleGroup> joinCircleByCode(String inviteCode);
  Future<void> addTrustedMember(TrustedCircleMember member);
  Future<void> signOut();
}

class FirebaseAuthService implements AuthService {
  final FirebaseAuth _auth;
  final FirebaseFirestore _firestore;
  final StreamController<UserProfile?> _userController =
      StreamController<UserProfile?>.broadcast();

  UserProfile? _currentUser;
  StreamSubscription? _userDocSub;

  FirebaseAuthService({
    FirebaseAuth? auth,
    FirebaseFirestore? firestore,
  })  : _auth = auth ?? FirebaseAuth.instance,
        _firestore = firestore ?? FirebaseFirestore.instance {
    _initExistingSession();
  }

  CollectionReference get _usersCollection => _firestore.collection('users');

  void _initExistingSession() {
    final firebaseUser = _auth.currentUser;
    if (firebaseUser != null) {
      _subscribeToUserDoc(firebaseUser.uid);
    }
  }

  void _subscribeToUserDoc(String uid) {
    _userDocSub?.cancel();
    _userDocSub = _usersCollection.doc(uid).snapshots().listen((snapshot) {
      final raw = snapshot.data();
      if (raw is! Map) return;
      _currentUser = UserProfile.fromFirestoreMap(raw, fallbackId: uid);
      if (!_userController.isClosed) {
        _userController.add(_currentUser);
      }
    });
  }

  UserProfile _buildInitialProfile({
    required String uid,
    required String fullName,
    required String phoneNumber,
    required String email,
    String? avatarPath,
  }) {
    const defaultCircles = <TrustedCircleGroup>[
      TrustedCircleGroup(
        circleId: 'circle-keluarga',
        name: 'Keluarga Inti',
        inviteCode: 'BW-9104',
      ),
    ];

    return UserProfile(
      userId: uid,
      fullName: fullName.trim().isEmpty ? 'Pengguna BantuWarga' : fullName.trim(),
      phoneNumber: phoneNumber.trim(),
      email: email.trim(),
      avatarPath: avatarPath,
      isPhoneVerified: true,
      isEmailVerified: true,
      activeCircleId: defaultCircles.first.circleId,
      activeCircleName: defaultCircles.first.name,
      circles: defaultCircles,
      medicalId: const MedicalId(
        bloodType: 'O+',
        allergies: '',
        medicalConditions: '',
        medications: '',
        emergencyContactName: '',
        emergencyContactPhone: '',
        notes: '',
      ),
      trustedCircle: const <TrustedCircleMember>[],
      preferences: const SafetyPreferences(
        shareLocation24x7: true,
        optInCommunity300mAlert: true,
        shareMedicalIdWithResponders: true,
        fallDetectionEnabled: true,
        fallSensitivityG: 2.8,
        enforceDailySosQuota: false,
      ),
    );
  }

  Future<void> _saveUserProfile(UserProfile profile) async {
    _currentUser = profile;
    if (!_userController.isClosed) {
      _userController.add(_currentUser);
    }
    await _usersCollection.doc(profile.userId).set(
          profile.toFirestoreMap(),
          SetOptions(merge: true),
        );
  }

  @override
  UserProfile? get currentUser => _currentUser;

  @override
  Stream<UserProfile?> watchCurrentUser() {
    if (_currentUser != null) {
      Future.microtask(() {
        if (!_userController.isClosed) {
          _userController.add(_currentUser);
        }
      });
    }
    return _userController.stream;
  }

  @override
  Future<void> requestOtp({
    required String phoneNumber,
    required String email,
  }) async {
    await Future<void>.delayed(const Duration(milliseconds: 250));
  }

  @override
  Future<UserProfile> verifyOtpAndSignIn({
    required String fullName,
    required String phoneNumber,
    required String email,
    required String otpCode,
    String? avatarPath,
  }) async {
    if (otpCode.trim().length < 4) {
      throw ArgumentError('Kode OTP minimal 4 digit (contoh uji: 123456).');
    }

    User? activeFirebaseUser = _auth.currentUser;
    if (activeFirebaseUser == null) {
      final credential = await _auth.signInAnonymously();
      activeFirebaseUser = credential.user;
    }

    final uid = activeFirebaseUser!.uid;
    _subscribeToUserDoc(uid);

    final existingSnap = await _usersCollection.doc(uid).get();
    UserProfile profile;

    final rawExisting = existingSnap.data();
    if (existingSnap.exists && rawExisting is Map) {
      final existing =
          UserProfile.fromFirestoreMap(rawExisting, fallbackId: uid);
      profile = existing.copyWith(
        fullName:
            fullName.trim().isEmpty ? existing.fullName : fullName.trim(),
        phoneNumber: phoneNumber.trim().isEmpty
            ? existing.phoneNumber
            : phoneNumber.trim(),
        email: email.trim().isEmpty ? existing.email : email.trim(),
        avatarPath: avatarPath ?? existing.avatarPath,
        isPhoneVerified: true,
        isEmailVerified: true,
      );
    } else {
      profile = _buildInitialProfile(
        uid: uid,
        fullName: fullName,
        phoneNumber: phoneNumber,
        email: email,
        avatarPath: avatarPath,
      );
    }

    await _saveUserProfile(profile);
    return profile;
  }

  @override
  Future<void> updateAvatarPath(String? avatarPath) async {
    final current = _currentUser;
    if (current == null) return;
    await _saveUserProfile(current.copyWith(avatarPath: avatarPath));
  }

  @override
  Future<void> updateMedicalId(MedicalId medicalId) async {
    final current = _currentUser;
    if (current == null) return;
    await _saveUserProfile(current.copyWith(medicalId: medicalId));
  }

  @override
  Future<void> updatePreferences(SafetyPreferences preferences) async {
    final current = _currentUser;
    if (current == null) return;
    await _saveUserProfile(current.copyWith(preferences: preferences));
  }

  @override
  Future<void> switchActiveCircle(String circleId) async {
    final current = _currentUser;
    if (current == null) return;
    final found = current.circles.firstWhere(
      (c) => c.circleId == circleId,
      orElse: () => current.circles.first,
    );
    await _saveUserProfile(
      current.copyWith(
        activeCircleId: found.circleId,
        activeCircleName: found.name,
      ),
    );
  }

  @override
  Future<TrustedCircleGroup> createCircle(String name) async {
    final code = 'BW-${1000 + Random().nextInt(8999)}';
    final created = TrustedCircleGroup(
      circleId: 'circle-${code.toLowerCase()}',
      name: name.trim().isEmpty ? 'Circle Baru' : name.trim(),
      inviteCode: code,
    );

    final current = _currentUser;
    if (current != null) {
      final nextCircles = <TrustedCircleGroup>[...current.circles, created];
      await _saveUserProfile(
        current.copyWith(
          circles: nextCircles,
          activeCircleId: created.circleId,
          activeCircleName: created.name,
        ),
      );
    }
    return created;
  }

  @override
  Future<TrustedCircleGroup> joinCircleByCode(String inviteCode) async {
    final normalized = inviteCode.trim().toUpperCase();
    final code = normalized.isEmpty ? 'BW-0000' : normalized;
    final joined = TrustedCircleGroup(
      circleId: 'circle-${code.toLowerCase()}',
      name: 'Circle $code',
      inviteCode: code,
    );

    final current = _currentUser;
    if (current != null) {
      final exists = current.circles.any(
        (c) => c.inviteCode.toUpperCase() == joined.inviteCode,
      );
      final target = exists
          ? current.circles.firstWhere(
              (c) => c.inviteCode.toUpperCase() == joined.inviteCode,
            )
          : joined;
      final nextCircles = exists
          ? current.circles
          : <TrustedCircleGroup>[...current.circles, joined];
      await _saveUserProfile(
        current.copyWith(
          circles: nextCircles,
          activeCircleId: target.circleId,
          activeCircleName: target.name,
        ),
      );
      return target;
    }
    return joined;
  }

  @override
  Future<void> addTrustedMember(TrustedCircleMember member) async {
    final current = _currentUser;
    if (current == null) return;
    final updated = <TrustedCircleMember>[...current.trustedCircle, member];
    await _saveUserProfile(current.copyWith(trustedCircle: updated));
  }

  @override
  Future<void> signOut() async {
    await _auth.signOut();
    _currentUser = null;
    if (!_userController.isClosed) {
      _userController.add(null);
    }
  }

  void dispose() {
    _userDocSub?.cancel();
    _userController.close();
  }
}

class MockBandungAuthService implements AuthService {
  final StreamController<UserProfile?> _userController =
      StreamController<UserProfile?>.broadcast();
  UserProfile? _currentUser;

  MockBandungAuthService({bool autoSeedSignedIn = false}) {
    if (autoSeedSignedIn) {
      _currentUser = _createDefaultProfile(
        fullName: 'Raka Pratama',
        phoneNumber: '+6281223456789',
        email: 'raka.pratama@bantuwarga.id',
      );
    }
  }

  UserProfile _createDefaultProfile({
    required String fullName,
    required String phoneNumber,
    required String email,
    String? avatarPath,
  }) {
    const defaultCircles = <TrustedCircleGroup>[
      TrustedCircleGroup(
        circleId: 'circle-utama',
        name: 'Circle Utama',
        inviteCode: 'BW-4821',
      ),
      TrustedCircleGroup(
        circleId: 'circle-keluarga',
        name: 'Keluarga Inti',
        inviteCode: 'BW-9104',
      ),
    ];

    return UserProfile(
      userId: 'user-01',
      fullName: fullName,
      phoneNumber: phoneNumber,
      email: email,
      avatarPath: avatarPath,
      isPhoneVerified: true,
      isEmailVerified: true,
      activeCircleId: defaultCircles.first.circleId,
      activeCircleName: defaultCircles.first.name,
      circles: defaultCircles,
      medicalId: const MedicalId(
        bloodType: 'O+',
        allergies: 'Alergi Penisilin',
        medicalConditions: 'Asma ringan',
        medications: 'Inhaler Salbutamol (darurat)',
        emergencyContactName: 'Ibu Sari (Keluarga)',
        emergencyContactPhone: '+6281122334455',
        notes: 'Kontak keluarga aktif 24 jam',
      ),
      trustedCircle: const <TrustedCircleMember>[
        TrustedCircleMember(
          userId: 'user-02',
          name: 'Nadia Kusuma',
          relation: 'Teman Dekat',
          phoneNumber: '+6281398765432',
        ),
        TrustedCircleMember(
          userId: 'user-03',
          name: 'Bagas Wijaya',
          relation: 'Keluarga / Kakak',
          phoneNumber: '+6281577889900',
        ),
        TrustedCircleMember(
          userId: 'user-04',
          name: 'Tania Putri',
          relation: 'Sahabat',
          phoneNumber: '+6281766554433',
        ),
      ],
      preferences: const SafetyPreferences(
        shareLocation24x7: true,
        optInCommunity300mAlert: true,
        shareMedicalIdWithResponders: true,
        fallDetectionEnabled: true,
        fallSensitivityG: 2.8,
        enforceDailySosQuota: false,
      ),
    );
  }

  @override
  UserProfile? get currentUser => _currentUser;

  @override
  Stream<UserProfile?> watchCurrentUser() => _userController.stream;

  @override
  Future<void> requestOtp({
    required String phoneNumber,
    required String email,
  }) async {
    await Future<void>.delayed(const Duration(milliseconds: 300));
  }

  @override
  Future<UserProfile> verifyOtpAndSignIn({
    required String fullName,
    required String phoneNumber,
    required String email,
    required String otpCode,
    String? avatarPath,
  }) async {
    await Future<void>.delayed(const Duration(milliseconds: 250));
    if (otpCode.trim().length < 4) {
      throw ArgumentError('Kode OTP minimal 4 digit (contoh uji: 123456).');
    }

    _currentUser = _createDefaultProfile(
      fullName: fullName.trim().isEmpty ? 'Pengguna BantuWarga' : fullName.trim(),
      phoneNumber: phoneNumber.trim(),
      email: email.trim(),
      avatarPath: avatarPath,
    );
    _userController.add(_currentUser);
    return _currentUser!;
  }

  @override
  Future<void> updateAvatarPath(String? avatarPath) async {
    if (_currentUser == null) return;
    _currentUser = _currentUser!.copyWith(avatarPath: avatarPath);
    _userController.add(_currentUser);
  }

  @override
  Future<void> updateMedicalId(MedicalId medicalId) async {
    if (_currentUser == null) return;
    _currentUser = _currentUser!.copyWith(medicalId: medicalId);
    _userController.add(_currentUser);
  }

  @override
  Future<void> updatePreferences(SafetyPreferences preferences) async {
    if (_currentUser == null) return;
    _currentUser = _currentUser!.copyWith(preferences: preferences);
    _userController.add(_currentUser);
  }

  @override
  Future<void> switchActiveCircle(String circleId) async {
    if (_currentUser == null) return;
    final found = _currentUser!.circles.firstWhere(
      (c) => c.circleId == circleId,
      orElse: () => _currentUser!.circles.first,
    );
    _currentUser = _currentUser!.copyWith(
      activeCircleId: found.circleId,
      activeCircleName: found.name,
    );
    _userController.add(_currentUser);
  }

  @override
  Future<TrustedCircleGroup> createCircle(String name) async {
    final code = 'BW-${1000 + Random().nextInt(8999)}';
    final created = TrustedCircleGroup(
      circleId: 'circle-${DateTime.now().millisecondsSinceEpoch}',
      name: name.trim().isEmpty ? 'Circle Baru' : name.trim(),
      inviteCode: code,
    );
    if (_currentUser != null) {
      final nextCircles = <TrustedCircleGroup>[..._currentUser!.circles, created];
      _currentUser = _currentUser!.copyWith(
        circles: nextCircles,
        activeCircleId: created.circleId,
        activeCircleName: created.name,
      );
      _userController.add(_currentUser);
    }
    return created;
  }

  @override
  Future<TrustedCircleGroup> joinCircleByCode(String inviteCode) async {
    final normalized = inviteCode.trim().toUpperCase();
    final joined = TrustedCircleGroup(
      circleId: 'circle-join-${normalized.hashCode.abs()}',
      name: 'Circle $normalized',
      inviteCode: normalized.isEmpty ? 'BW-0000' : normalized,
    );
    if (_currentUser != null) {
      final exists = _currentUser!.circles.any(
        (c) => c.inviteCode.toUpperCase() == joined.inviteCode,
      );
      final nextCircles = exists
          ? _currentUser!.circles
          : <TrustedCircleGroup>[..._currentUser!.circles, joined];
      final target = exists
          ? _currentUser!.circles.firstWhere(
              (c) => c.inviteCode.toUpperCase() == joined.inviteCode,
            )
          : joined;
      _currentUser = _currentUser!.copyWith(
        circles: nextCircles,
        activeCircleId: target.circleId,
        activeCircleName: target.name,
      );
      _userController.add(_currentUser);
      return target;
    }
    return joined;
  }

  @override
  Future<void> addTrustedMember(TrustedCircleMember member) async {
    if (_currentUser == null) return;
    final updated = <TrustedCircleMember>[..._currentUser!.trustedCircle, member];
    _currentUser = _currentUser!.copyWith(trustedCircle: updated);
    _userController.add(_currentUser);
  }

  @override
  Future<void> signOut() async {
    _currentUser = null;
    _userController.add(null);
  }

  void dispose() {
    _userController.close();
  }
}