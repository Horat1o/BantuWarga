import 'dart:async';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_core/firebase_core.dart';
import 'package:flutter/material.dart';
import 'models/emergency_incident.dart';
import 'models/user_profile.dart';
import 'screens/auth_verification_screen.dart';
import 'screens/group_map_screen.dart';
import 'services/auth_service.dart';
import 'services/fall_detection_service.dart';
import 'services/group_realtime_service.dart';
import 'services/location_tracker_service.dart';
import 'services/lockscreen_widget_service.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await Firebase.initializeApp();

  final authService = FirebaseAuthService();
  final circleService = FirestoreCircleService();
  final trackerService = LocationTrackerService();
  final fallService = FallDetectionService();
  final lockscreenService = LockscreenWidgetService();

  SosTriggerSource? pendingSource;

  await lockscreenService.initialize(
    onSosTriggerRequested: (source) {
      pendingSource = source;
      _BantuWargaAppState.activeKey.currentState?.handleExternalSosTrigger(
        source,
      );
    },
  );

  runApp(
    BantuWargaApp(
      key: _BantuWargaAppState.activeKey,
      authService: authService,
      circleService: circleService,
      trackerService: trackerService,
      fallService: fallService,
      lockscreenService: lockscreenService,
      initialDeepLinkSource: pendingSource,
    ),
  );
}

class BantuWargaApp extends StatefulWidget {
  final AuthService authService;
  final CircleRealtimeRepository circleService;
  final LocationTrackerService trackerService;
  final FallDetectionService fallService;
  final LockscreenWidgetService lockscreenService;
  final SosTriggerSource? initialDeepLinkSource;

  const BantuWargaApp({
    super.key,
    required this.authService,
    required this.circleService,
    required this.trackerService,
    required this.fallService,
    required this.lockscreenService,
    this.initialDeepLinkSource,
  });

  @override
  State<BantuWargaApp> createState() => _BantuWargaAppState();
}

class _BantuWargaAppState extends State<BantuWargaApp> {
  static final GlobalKey<_BantuWargaAppState> activeKey =
      GlobalKey<_BantuWargaAppState>();

  SosTriggerSource? _pendingSosSource;
  bool _isSignedIn = false;
  StreamSubscription<UserProfile?>? _authSub;

  @override
  void initState() {
    super.initState();
    _pendingSosSource = widget.initialDeepLinkSource;
    _isSignedIn = widget.authService.currentUser != null ||
        FirebaseAuth.instance.currentUser != null;

    _authSub = widget.authService.watchCurrentUser().listen((user) {
      if (!mounted) return;
      final signedIn =
          user != null || FirebaseAuth.instance.currentUser != null;
      if (signedIn != _isSignedIn) {
        setState(() => _isSignedIn = signedIn);
      }
    });
  }

  void handleExternalSosTrigger(SosTriggerSource source) {
    setState(() {
      _pendingSosSource = source;
    });
  }

  @override
  void dispose() {
    _authSub?.cancel();
    widget.lockscreenService.dispose();
    widget.fallService.dispose();
    widget.circleService.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'BantuWarga',
      debugShowCheckedModeBanner: false,
      theme: ThemeData(
        colorScheme: ColorScheme.fromSeed(
          seedColor: const Color(0xFF0F172A),
          brightness: Brightness.light,
        ),
        useMaterial3: true,
      ),
      home: _isSignedIn
          ? GroupMapScreen(
              authService: widget.authService,
              circleService: widget.circleService,
              trackerService: widget.trackerService,
              fallService: widget.fallService,
              lockscreenService: widget.lockscreenService,
              initialDeepLinkSource: _pendingSosSource,
            )
          : AuthVerificationScreen(
              authService: widget.authService,
              onAuthenticated: () {
                setState(() => _isSignedIn = true);
              },
            ),
    );
  }
}