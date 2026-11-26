import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import '../models/emergency_incident.dart';
import '../models/user_profile.dart';
import '../services/external_action_service.dart';
import '../services/group_realtime_service.dart';
import '../services/lockscreen_widget_service.dart';

class SosCountdownScreen extends StatefulWidget {
  final SosTriggerSource source;
  final UserProfile userProfile;
  final CircleRealtimeRepository circleService;
  final LockscreenWidgetService lockscreenService;
  final double initialLatitude;
  final double initialLongitude;
  final VoidCallback onOpenDirectory;

  const SosCountdownScreen({
    super.key,
    required this.source,
    required this.userProfile,
    required this.circleService,
    required this.lockscreenService,
    required this.initialLatitude,
    required this.initialLongitude,
    required this.onOpenDirectory,
  });

  @override
  State<SosCountdownScreen> createState() => _SosCountdownScreenState();
}

class _SosCountdownScreenState extends State<SosCountdownScreen> {
  static const int _initialSeconds = 10;

  Timer? _countdownTimer;
  Timer? _strobeTimer;
  Timer? _activeClockTimer;
  int _secondsLeft = _initialSeconds;
  bool _isRedStrobePhase = true;
  EmergencyIncident? _activeIncident;

  @override
  void initState() {
    super.initState();
    widget.lockscreenService.setLockscreenPresentation(true);

    final existing = widget.circleService.currentIncident;
    if (existing != null && existing.isActive) {
      _activeIncident = existing;
      _secondsLeft = 0;
      _startActiveClock();
    } else {
      _startCountdown();
    }
  }

  void _startCountdown() {
    HapticFeedback.heavyImpact();
    _strobeTimer?.cancel();
    _strobeTimer = Timer.periodic(const Duration(milliseconds: 500), (timer) {
      if (!mounted || _activeIncident != null) {
        timer.cancel();
        return;
      }
      if (MediaQuery.disableAnimationsOf(context)) {
        if (_isRedStrobePhase) {
          setState(() => _isRedStrobePhase = false);
        }
        return;
      }
      setState(() {
        _isRedStrobePhase = !_isRedStrobePhase;
      });
    });

    _countdownTimer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) {
        timer.cancel();
        return;
      }

      HapticFeedback.heavyImpact();
      if (_secondsLeft <= 1) {
        timer.cancel();
        _strobeTimer?.cancel();
        _escalateToActiveSos();
      } else {
        setState(() {
          _secondsLeft -= 1;
        });
      }
    });
  }

  Future<void> _escalateToActiveSos() async {
    _strobeTimer?.cancel();
    final incident = await widget.circleService.activateSos(
      victimUserId: widget.userProfile.userId,
      victimName: widget.userProfile.fullName,
      circleId: widget.userProfile.activeCircleId,
      latitude: widget.initialLatitude,
      longitude: widget.initialLongitude,
      source: widget.source,
    );

    await widget.lockscreenService.syncHomescreenWidgetState(isSosActive: true);

    if (!mounted) return;
    setState(() {
      _secondsLeft = 0;
      _activeIncident = incident;
    });
    _startActiveClock();
  }

  void _startActiveClock() {
    _activeClockTimer?.cancel();
    _activeClockTimer = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      final current = widget.circleService.currentIncident;
      if (current == null || !current.isActive) {
        _activeClockTimer?.cancel();
        Navigator.of(context).pop(false);
        return;
      }
      setState(() {
        _activeIncident = current;
      });
    });
  }

  Future<void> _cancelCountdown() async {
    _countdownTimer?.cancel();
    _strobeTimer?.cancel();
    await widget.lockscreenService.setLockscreenPresentation(false);
    await widget.lockscreenService.syncHomescreenWidgetState(isSosActive: false);
    if (!mounted) return;
    Navigator.of(context).pop(false);
  }

  Future<void> _resolveActiveSos() async {
    _activeClockTimer?.cancel();
    _strobeTimer?.cancel();
    await widget.circleService.resolveActiveSos();
    await widget.lockscreenService.setLockscreenPresentation(false);
    await widget.lockscreenService.syncHomescreenWidgetState(isSosActive: false);
    if (!mounted) return;
    Navigator.of(context).pop(true);
  }

  String _formatDuration(Duration d) {
    final minutes = d.inMinutes.remainder(60).toString().padLeft(2, '0');
    final seconds = d.inSeconds.remainder(60).toString().padLeft(2, '0');
    return '$minutes:$seconds';
  }

  @override
  void dispose() {
    _countdownTimer?.cancel();
    _strobeTimer?.cancel();
    _activeClockTimer?.cancel();
    if (_activeIncident == null) {
      widget.lockscreenService.setLockscreenPresentation(false);
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final isCountingDown = _activeIncident == null;

    if (isCountingDown) {
      final redBg = _isRedStrobePhase;
      final bgColor = redBg ? const Color(0xFFDC2626) : Colors.white;
      final primaryTextColor = redBg ? Colors.white : const Color(0xFF0F172A);
      final secondaryTextColor =
          redBg ? const Color(0xFFFEE2E2) : const Color(0xFF475569);
      final accentColor = redBg ? Colors.white : const Color(0xFFDC2626);

      return Scaffold(
        backgroundColor: bgColor,
        body: SafeArea(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 24, vertical: 28),
            child: Column(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Column(
                  children: [
                    Text(
                      'PEMICU: ${widget.source.label.toUpperCase()}',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: FontWeight.w800,
                        letterSpacing: 0.9,
                        color: accentColor,
                      ),
                    ),
                    const SizedBox(height: 12),
                    Text(
                      'SOS akan aktif otomatis',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 26,
                        fontWeight: FontWeight.w900,
                        color: primaryTextColor,
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'Tekan tombol Batal di bawah jika tertekan tanpa sengaja.',
                      textAlign: TextAlign.center,
                      style: TextStyle(
                        fontSize: 15,
                        fontWeight: FontWeight.w500,
                        color: secondaryTextColor,
                      ),
                    ),
                  ],
                ),
                Center(
                  child: Container(
                    width: 216,
                    height: 216,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: redBg ? const Color(0xFFB91C1C) : Colors.white,
                      border: Border.all(
                        color: accentColor,
                        width: 10,
                      ),
                    ),
                    alignment: Alignment.center,
                    child: Text(
                      '$_secondsLeft',
                      style: TextStyle(
                        fontSize: 88,
                        fontWeight: FontWeight.w900,
                        color: accentColor,
                        fontFeatures: const [FontFeature.tabularFigures()],
                      ),
                    ),
                  ),
                ),
                SizedBox(
                  height: 76,
                  child: FilledButton.icon(
                    onPressed: _cancelCountdown,
                    style: FilledButton.styleFrom(
                      backgroundColor:
                          redBg ? Colors.white : const Color(0xFFDC2626),
                      foregroundColor:
                          redBg ? const Color(0xFFDC2626) : Colors.white,
                      elevation: 4,
                      side: BorderSide(
                        color: redBg
                            ? const Color(0xFF991B1B)
                            : const Color(0xFF7F1D1D),
                        width: 2.5,
                      ),
                      shape: RoundedRectangleBorder(
                        borderRadius: BorderRadius.circular(18),
                      ),
                    ),
                    icon: const Icon(Icons.close_rounded, size: 28),
                    label: const Text(
                      'CANCEL · BATALKAN SOS',
                      style: TextStyle(
                        fontSize: 19,
                        fontWeight: FontWeight.w900,
                        letterSpacing: 0.5,
                      ),
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    }

    final incident = _activeIncident!;
    final remaining = incident.remainingTime;
    final unlockedMedicalId = widget.circleService.getAuthorizedMedicalId(
      ownerMedicalId: widget.userProfile.medicalId,
    );

    return Scaffold(
      backgroundColor: Colors.white,
      appBar: AppBar(
        backgroundColor: const Color(0xFFDC2626),
        foregroundColor: Colors.white,
        title: const Text('SOS DARURAT AKTIF'),
        automaticallyImplyLeading: false,
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Container(
                padding: const EdgeInsets.all(16),
                decoration: BoxDecoration(
                  color: const Color(0xFFFEF2F2),
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFFFECACA)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Text(
                      'PELACAKAN PRESISI & ALERT KOMUNITAS AKTIF',
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w700,
                        color: Color(0xFF991B1B),
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'Auto-timeout 30 menit tersisa: ${_formatDuration(remaining)}',
                      style: const TextStyle(
                        fontSize: 20,
                        fontWeight: FontWeight.w800,
                        color: Color(0xFF0F172A),
                        fontFeatures: [FontFeature.tabularFigures()],
                      ),
                    ),
                    const SizedBox(height: 6),
                    Text(
                      'Koordinat terkini: ${incident.latitude.toStringAsFixed(5)}, ${incident.longitude.toStringAsFixed(5)}',
                      style: const TextStyle(
                        fontSize: 13,
                        color: Color(0xFF475569),
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              if (unlockedMedicalId != null)
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.circular(12),
                    border: Border.all(color: const Color(0xFFE2E8F0)),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      const Text(
                        'Digital Medical ID (Terbuka Selama SOS Aktif)',
                        style: TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w700,
                          color: Color(0xFF0F172A),
                        ),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        unlockedMedicalId.toEmergencySummary(),
                        style: const TextStyle(
                          fontSize: 13,
                          height: 1.5,
                          color: Color(0xFF334155),
                        ),
                      ),
                    ],
                  ),
                ),
              const SizedBox(height: 16),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () => ExternalActionService.callNumber('110'),
                      icon: const Icon(Icons.call, color: Color(0xFFDC2626)),
                      label: const Text('Panggil 110'),
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size.fromHeight(48),
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () {
                        Navigator.of(context).pop(false);
                        widget.onOpenDirectory();
                      },
                      icon: const Icon(Icons.message_outlined),
                      label: const Text('Kirim WA / SMS'),
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size.fromHeight(48),
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 20),
              SizedBox(
                height: 54,
                child: FilledButton(
                  onPressed: _resolveActiveSos,
                  style: FilledButton.styleFrom(
                    backgroundColor: const Color(0xFF16A34A),
                    foregroundColor: Colors.white,
                  ),
                  child: const Text(
                    'Resolve / Kondisi Aman (Hentikan SOS)',
                    style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
