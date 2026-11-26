import 'dart:async';
import 'dart:math' as math;
import 'package:sensors_plus/sensors_plus.dart';

class FallDetectionService {
  StreamSubscription<AccelerometerEvent>? _sub;
  DateTime? _lastTriggerAt;
  double _sensitivityG = 2.8;
  bool _enabled = true;

  void configure({
    required bool enabled,
    required double sensitivityG,
  }) {
    _enabled = enabled;
    _sensitivityG = sensitivityG.clamp(1.8, 4.5);
  }

  void startListening({
    required void Function(double measuredG) onImpactDetected,
  }) {
    _sub?.cancel();
    _sub = accelerometerEventStream().listen(
      (AccelerometerEvent event) {
        if (!_enabled) return;

        final totalAcceleration = math.sqrt(
          event.x * event.x + event.y * event.y + event.z * event.z,
        );
        final gForce = totalAcceleration / 9.80665;

        if (gForce >= _sensitivityG) {
          final now = DateTime.now();
          final inCooldown = _lastTriggerAt != null &&
              now.difference(_lastTriggerAt!) < const Duration(seconds: 15);
          if (!inCooldown) {
            _lastTriggerAt = now;
            onImpactDetected(gForce);
          }
        }
      },
      onError: (_) {
        // Abaikan error sensor pada emulator tanpa akselerometer fisik.
      },
    );
  }

  void simulateImpactForTest({
    required void Function(double measuredG) onImpactDetected,
  }) {
    onImpactDetected(_sensitivityG + 0.6);
  }

  void dispose() {
    _sub?.cancel();
    _sub = null;
  }
}
