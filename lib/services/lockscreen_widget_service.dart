import 'dart:async';
import 'package:flutter/services.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:home_widget/home_widget.dart';
import '../models/emergency_incident.dart';

class LockscreenWidgetService {
  static const MethodChannel _lockscreenChannel =
      MethodChannel('com.bantuwarga.app/lockscreen');

  static const String _sosChannelId = 'bantuwarga_lockscreen_sos';
  static const int _persistentNotificationId = 11001;
  static const String _sosActionId = 'trigger_sos_countdown';

  final FlutterLocalNotificationsPlugin _notifications =
      FlutterLocalNotificationsPlugin();
  StreamSubscription<Uri?>? _widgetClickSub;

  Future<void> initialize({
    required void Function(SosTriggerSource source) onSosTriggerRequested,
  }) async {
    const androidInit = AndroidInitializationSettings('@mipmap/ic_launcher');
    const initSettings = InitializationSettings(android: androidInit);

    await _notifications.initialize(
      initSettings,
      onDidReceiveNotificationResponse: (NotificationResponse response) {
        if (response.actionId == _sosActionId ||
            response.payload == 'sos_countdown') {
          onSosTriggerRequested(SosTriggerSource.lockscreenAction);
        }
      },
    );

    // Tangani peluncuran awal dari Android Homescreen Widget.
    final initialUri = await HomeWidget.initiallyLaunchedFromHomeWidget();
    if (_isSosDeepLink(initialUri)) {
      onSosTriggerRequested(SosTriggerSource.homescreenWidget);
    }

    _widgetClickSub = HomeWidget.widgetClicked.listen((Uri? uri) {
      if (_isSosDeepLink(uri)) {
        onSosTriggerRequested(SosTriggerSource.homescreenWidget);
      }
    });

    // Tangani cold-start dari action notifikasi Lockscreen.
    final launchDetails =
        await _notifications.getNotificationAppLaunchDetails();
    final response = launchDetails?.notificationResponse;
    if (launchDetails?.didNotificationLaunchApp == true &&
        (response?.actionId == _sosActionId ||
            response?.payload == 'sos_countdown')) {
      onSosTriggerRequested(SosTriggerSource.lockscreenAction);
    }
  }

  bool _isSosDeepLink(Uri? uri) {
    if (uri == null) return false;
    return uri.scheme == 'bantuwarga' && uri.host == 'sos';
  }

  Future<void> showPersistentLockscreenSosNotification() async {
    const androidDetails = AndroidNotificationDetails(
      _sosChannelId,
      'Akses Cepat SOS Lockscreen',
      channelDescription:
          'Menampilkan tombol aksi darurat SOS di layar kunci Android.',
      importance: Importance.high,
      priority: Priority.high,
      ongoing: true,
      autoCancel: false,
      visibility: NotificationVisibility.public,
      actions: <AndroidNotificationAction>[
        AndroidNotificationAction(
          _sosActionId,
          'DARURAT SOS (10 DETIK)',
          showsUserInterface: true,
          cancelNotification: false,
        ),
      ],
    );

    await _notifications.show(
      _persistentNotificationId,
      'BantuWarga Siaga 24/7',
      'Ketuk aksi di bawah untuk membuka hitung mundur SOS 10 detik.',
      const NotificationDetails(android: androidDetails),
      payload: 'sos_countdown',
    );
  }

  Future<void> syncHomescreenWidgetState({required bool isSosActive}) async {
    try {
      await HomeWidget.saveWidgetData<bool>('is_sos_active', isSosActive);
      await HomeWidget.saveWidgetData<String>(
        'widget_status_text',
        isSosActive ? 'SOS AKTIF • BUKA' : 'SOS DARURAT',
      );
      await HomeWidget.updateWidget(androidName: 'SosWidgetProvider');
    } catch (_) {
      // Abaikan jika widget belum terpasang di homescreen.
    }
  }

  Future<void> setLockscreenPresentation(bool enabled) async {
    try {
      await _lockscreenChannel.invokeMethod<void>('setLockscreenMode', {
        'enabled': enabled,
      });
    } catch (_) {
      // Aman diabaikan pada non-Android / unit test.
    }
  }

  void dispose() {
    _widgetClickSub?.cancel();
  }
}
