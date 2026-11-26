import 'package:flutter_test/flutter_test.dart';
import 'package:bantu_warga/main.dart';
import 'package:bantu_warga/services/auth_service.dart';
import 'package:bantu_warga/services/fall_detection_service.dart';
import 'package:bantu_warga/services/group_realtime_service.dart';
import 'package:bantu_warga/services/location_tracker_service.dart';
import 'package:bantu_warga/services/lockscreen_widget_service.dart';

void main() {
  testWidgets('BantuWarga smoke test', (WidgetTester tester) async {
    final authService = MockBandungAuthService(autoSeedSignedIn: false);
    final circleService = MockBandungCircleService();
    final trackerService = LocationTrackerService();
    final fallService = FallDetectionService();
    final lockscreenService = LockscreenWidgetService();

    await tester.pumpWidget(
      BantuWargaApp(
        authService: authService,
        circleService: circleService,
        trackerService: trackerService,
        fallService: fallService,
        lockscreenService: lockscreenService,
      ),
    );

    expect(find.textContaining('BantuWarga'), findsOneWidget);

    lockscreenService.dispose();
    fallService.dispose();
    circleService.dispose();
    authService.dispose();
  });
}