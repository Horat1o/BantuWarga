import 'dart:async';
import 'package:battery_plus/battery_plus.dart';
import 'package:geolocator/geolocator.dart';

class DeviceTelemetrySnapshot {
  final Position position;
  final int batteryLevel;
  final bool isCharging;

  const DeviceTelemetrySnapshot({
    required this.position,
    required this.batteryLevel,
    required this.isCharging,
  });
}

class LocationTrackerService {
  final Battery _battery = Battery();
  StreamSubscription<Position>? _positionSub;
  bool _isRunning = false;
  bool? _lastEmergency;

  Future<bool> ensurePermission() async {
    final serviceEnabled = await Geolocator.isLocationServiceEnabled();
    if (!serviceEnabled) return false;

    var permission = await Geolocator.checkPermission();
    if (permission == LocationPermission.denied) {
      permission = await Geolocator.requestPermission();
    }

    return permission == LocationPermission.always ||
        permission == LocationPermission.whileInUse;
  }

  Future<(int level, bool isCharging)> readBatteryStatus() async {
    try {
      final level = await _battery.batteryLevel;
      final state = await _battery.batteryState;
      final charging =
          state == BatteryState.charging || state == BatteryState.full;
      return (level, charging);
    } catch (_) {
      return (85, false);
    }
  }

  Future<Position?> getCurrentPositionSafe() async {
    try {
      return await Geolocator.getCurrentPosition(
        locationSettings: const LocationSettings(
          accuracy: LocationAccuracy.high,
          timeLimit: Duration(seconds: 6),
        ),
      );
    } catch (_) {
      try {
        return await Geolocator.getLastKnownPosition();
      } catch (_) {
        return null;
      }
    }
  }

  Future<void> startTracking({
    required bool isEmergency,
    required void Function(DeviceTelemetrySnapshot snapshot) onTelemetryChanged,
    void Function(Object error)? onError,
  }) async {
    if (_isRunning && _lastEmergency == isEmergency) {
      return;
    }

    await _positionSub?.cancel();
    _positionSub = null;
    _isRunning = false;

    final settings = LocationSettings(
      accuracy: isEmergency
          ? LocationAccuracy.bestForNavigation
          : LocationAccuracy.high,
      distanceFilter: isEmergency ? 3 : 15,
    );

    _lastEmergency = isEmergency;
    _isRunning = true;

    _positionSub = Geolocator.getPositionStream(
      locationSettings: settings,
    ).listen(
      (Position position) async {
        final (batteryLevel, isCharging) = await readBatteryStatus();
        onTelemetryChanged(
          DeviceTelemetrySnapshot(
            position: position,
            batteryLevel: batteryLevel,
            isCharging: isCharging,
          ),
        );
      },
      onError: (Object error, StackTrace stackTrace) {
        _isRunning = false;
        onError?.call(error);
      },
      onDone: () {
        _isRunning = false;
      },
    );
  }

  Future<void> stopTracking() async {
    _isRunning = false;
    _lastEmergency = null;
    await _positionSub?.cancel();
    _positionSub = null;
  }
}
