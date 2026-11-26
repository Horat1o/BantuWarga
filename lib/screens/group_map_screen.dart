import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter_map/flutter_map.dart';
import 'package:intl/intl.dart';
import 'package:latlong2/latlong.dart';
import '../models/emergency_incident.dart';
import '../models/location_history_point.dart';
import '../models/member_location.dart';
import '../models/user_profile.dart';
import '../services/auth_service.dart';
import '../services/external_action_service.dart';
import '../services/fall_detection_service.dart';
import '../services/group_realtime_service.dart';
import '../services/location_tracker_service.dart';
import '../services/lockscreen_widget_service.dart';
import 'emergency_directory_screen.dart';
import 'profile_medical_id_screen.dart';
import 'sos_countdown_screen.dart';

class GroupMapScreen extends StatefulWidget {
  final AuthService authService;
  final CircleRealtimeRepository circleService;
  final LocationTrackerService trackerService;
  final FallDetectionService fallService;
  final LockscreenWidgetService lockscreenService;
  final SosTriggerSource? initialDeepLinkSource;

  const GroupMapScreen({
    super.key,
    required this.authService,
    required this.circleService,
    required this.trackerService,
    required this.fallService,
    required this.lockscreenService,
    this.initialDeepLinkSource,
  });

  @override
  State<GroupMapScreen> createState() => _GroupMapScreenState();
}

class _GroupMapScreenState extends State<GroupMapScreen> {
  final _mapController = MapController();

  int _selectedTabIndex = 0; // 0: Circle, 1: SOS, 2: Setting
  bool _permissionGranted = false;
  bool _hasCenteredOnUser = false;
  bool _isCountdownOpen = false;
  double _currentLat = -6.2000;
  double _currentLng = 106.8166;
  String? _statusNote;

  MemberLocation? _historyMember;
  Duration _historyRange = const Duration(hours: 6);
  List<LocationHistoryPoint> _historyPoints = [];

  @override
  void initState() {
    super.initState();
    _initServices();

    if (widget.initialDeepLinkSource != null) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        triggerSosCountdown(widget.initialDeepLinkSource!);
      });
    }
  }

  @override
  void didUpdateWidget(covariant GroupMapScreen oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (widget.initialDeepLinkSource != null &&
        widget.initialDeepLinkSource != oldWidget.initialDeepLinkSource) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        triggerSosCountdown(widget.initialDeepLinkSource!);
      });
    }
  }

  Future<void> _initServices() async {
    await widget.lockscreenService.showPersistentLockscreenSosNotification();

    final user = widget.authService.currentUser!;
    widget.fallService.configure(
      enabled: user.preferences.fallDetectionEnabled,
      sensitivityG: user.preferences.fallSensitivityG,
    );
    widget.fallService.startListening(
      onImpactDetected: (_) =>
          triggerSosCountdown(SosTriggerSource.fallDetector),
    );

    final granted = await widget.trackerService.ensurePermission();
    if (!mounted) return;

    if (!granted) {
      setState(() {
        _permissionGranted = false;
        _statusNote =
            'Izin lokasi belum aktif — aktifkan GPS agar peta langsung mengikuti posisi Anda.';
      });
      return;
    }

    setState(() {
      _permissionGranted = true;
      _statusNote = null;
    });

    await _centerOnUserLocation();
    await _bindLocationStream();
  }

  Future<void> _centerOnUserLocation() async {
    final pos = await widget.trackerService.getCurrentPositionSafe();
    if (pos == null || !mounted) return;
    final user = widget.authService.currentUser;
    _currentLat = pos.latitude;
    _currentLng = pos.longitude;
    _hasCenteredOnUser = true;

    widget.circleService.anchorCircleToCurrentLocation(
      latitude: pos.latitude,
      longitude: pos.longitude,
      selfName: user?.fullName,
      selfAvatarPath: user?.avatarPath,
    );
    _mapController.move(LatLng(pos.latitude, pos.longitude), 15.5);
  }

  Future<void> _bindLocationStream() async {
    if (!_permissionGranted) return;
    final user = widget.authService.currentUser!;
    final isEmergency = widget.circleService.currentIncident?.isActive ?? false;

    await widget.trackerService.startTracking(
      isEmergency: isEmergency,
      onTelemetryChanged: (snapshot) {
        final pos = snapshot.position;
        _currentLat = pos.latitude;
        _currentLng = pos.longitude;

        widget.circleService.anchorCircleToCurrentLocation(
          latitude: pos.latitude,
          longitude: pos.longitude,
          selfName: user.fullName,
          selfAvatarPath: user.avatarPath,
        );

        final point = LatLng(pos.latitude, pos.longitude);
        if (!_hasCenteredOnUser) {
          _hasCenteredOnUser = true;
          _mapController.move(point, 15.5);
        }

        final data = MemberLocation(
          userId: user.userId,
          name: '${user.fullName} (Saya)',
          groupId: user.activeCircleId,
          phoneNumber: user.phoneNumber,
          roleLabel: 'Saya · Lokasi Aktif',
          areaLabel: 'Lokasi Anda Saat Ini',
          avatarPath: user.avatarPath,
          latitude: pos.latitude,
          longitude: pos.longitude,
          accuracy: pos.accuracy,
          speedMps: pos.speed,
          batteryLevel: snapshot.batteryLevel,
          isCharging: snapshot.isCharging,
          isSharingEnabled: user.preferences.shareLocation24x7,
          isEmergency: widget.circleService.currentIncident?.isActive ?? false,
          updatedAt: DateTime.now(),
        );
        widget.circleService.publishLocation(data);
      },
      onError: (error) {
        if (!mounted) return;
        setState(() {
          _statusNote = 'GPS tidak tersedia sementara ($error)';
        });
      },
    );
  }

  Future<void> triggerSosCountdown(SosTriggerSource source) async {
    if (_isCountdownOpen || !mounted) return;
    final user = widget.authService.currentUser;
    if (user == null) return;

    if (!user.preferences.canTriggerSosToday) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Batas kuota SOS harian telah tercapai.'),
        ),
      );
      return;
    }

    _isCountdownOpen = true;
    await Navigator.of(context).push<bool>(
      MaterialPageRoute(
        fullscreenDialog: true,
        builder: (_) => SosCountdownScreen(
          source: source,
          userProfile: user,
          circleService: widget.circleService,
          lockscreenService: widget.lockscreenService,
          initialLatitude: _currentLat,
          initialLongitude: _currentLng,
          onOpenDirectory: () {
            if (mounted) setState(() => _selectedTabIndex = 1);
          },
        ),
      ),
    );
    _isCountdownOpen = false;
    await _bindLocationStream();
  }

  Future<void> _openInlineMemberHistory(MemberLocation member) async {
    final points = await widget.circleService.getLocationHistory(
      userId: member.userId,
      within: _historyRange,
    );
    if (!mounted) return;
    setState(() {
      _historyMember = member;
      _historyPoints = points;
    });
    _mapController.move(LatLng(member.latitude, member.longitude), 15.5);
  }

  Future<void> _changeHistoryRange(Duration nextRange) async {
    if (_historyMember == null) return;
    final points = await widget.circleService.getLocationHistory(
      userId: _historyMember!.userId,
      within: nextRange,
    );
    if (!mounted) return;
    setState(() {
      _historyRange = nextRange;
      _historyPoints = points;
    });
  }

  void _showAddPersonSheet(UserProfile user) {
    final nameCtrl = TextEditingController();
    final relationCtrl = TextEditingController(text: 'Keluarga / Teman');
    final phoneCtrl = TextEditingController(text: '+62812');

    final activeCircle = user.circles.firstWhere(
      (c) => c.circleId == user.activeCircleId,
      orElse: () => user.circles.first,
    );

    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (context) {
        return Padding(
          padding: EdgeInsets.fromLTRB(
            20,
            4,
            20,
            MediaQuery.of(context).viewInsets.bottom + 24,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text(
                'Tambah Anggota ke ${activeCircle.name}',
                style: const TextStyle(
                  fontSize: 18,
                  fontWeight: FontWeight.w800,
                ),
              ),
              const SizedBox(height: 6),
              Container(
                padding: const EdgeInsets.all(12),
                decoration: BoxDecoration(
                  color: const Color(0xFFF8FAFC),
                  borderRadius: BorderRadius.circular(10),
                  border: Border.all(color: const Color(0xFFE2E8F0)),
                ),
                child: Text(
                  'Kode Undangan Circle: ${activeCircle.inviteCode}',
                  style: const TextStyle(
                    fontWeight: FontWeight.w700,
                    fontFamily: 'monospace',
                  ),
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: nameCtrl,
                decoration: const InputDecoration(
                  labelText: 'Nama Anggota Baru (Simulasi Uji)',
                  border: OutlineInputBorder(),
                  isDense: true,
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: relationCtrl,
                decoration: const InputDecoration(
                  labelText: 'Hubungan (misal: Adik, Teman Kos)',
                  border: OutlineInputBorder(),
                  isDense: true,
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: phoneCtrl,
                keyboardType: TextInputType.phone,
                decoration: const InputDecoration(
                  labelText: 'Nomor Telepon',
                  border: OutlineInputBorder(),
                  isDense: true,
                ),
              ),
              const SizedBox(height: 14),
              FilledButton(
                onPressed: () async {
                  await widget.circleService.addSimulatedMember(
                    groupId: user.activeCircleId,
                    name: nameCtrl.text,
                    relation: relationCtrl.text,
                    phoneNumber: phoneCtrl.text,
                  );
                  if (context.mounted) Navigator.of(context).pop();
                },
                style: FilledButton.styleFrom(
                  minimumSize: const Size.fromHeight(48),
                  backgroundColor: const Color(0xFF0F172A),
                ),
                child: const Text('Tambahkan ke Circle'),
              ),
            ],
          ),
        );
      },
    );
  }

  void _showCircleSwitcherSheet(UserProfile user) {
    final newCircleCtrl = TextEditingController();
    final joinCodeCtrl = TextEditingController();

    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (context) {
        return Padding(
          padding: EdgeInsets.fromLTRB(
            20,
            4,
            20,
            MediaQuery.of(context).viewInsets.bottom + 24,
          ),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Text(
                'Pilih atau Kelola Circle',
                style: TextStyle(fontSize: 18, fontWeight: FontWeight.w800),
              ),
              const SizedBox(height: 12),
              ...user.circles.map(
                (circle) => ListTile(
                  contentPadding: EdgeInsets.zero,
                  leading: Icon(
                    circle.circleId == user.activeCircleId
                        ? Icons.radio_button_checked
                        : Icons.radio_button_off,
                    color: const Color(0xFF0F172A),
                  ),
                  title: Text(
                    circle.name,
                    style: const TextStyle(fontWeight: FontWeight.w700),
                  ),
                  subtitle: Text('Kode Undangan: ${circle.inviteCode}'),
                  onTap: () async {
                    await widget.authService.switchActiveCircle(circle.circleId);
                    if (context.mounted) Navigator.of(context).pop();
                  },
                ),
              ),
              const Divider(height: 20),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: newCircleCtrl,
                      decoration: const InputDecoration(
                        labelText: 'Buat Circle Baru',
                        hintText: 'Contoh: Keluarga',
                        border: OutlineInputBorder(),
                        isDense: true,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  FilledButton(
                    onPressed: () async {
                      if (newCircleCtrl.text.trim().isEmpty) return;
                      await widget.authService.createCircle(newCircleCtrl.text);
                      if (context.mounted) Navigator.of(context).pop();
                    },
                    child: const Text('Buat'),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: joinCodeCtrl,
                      decoration: const InputDecoration(
                        labelText: 'Gabung via Kode Undangan',
                        hintText: 'BW-1234',
                        border: OutlineInputBorder(),
                        isDense: true,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  OutlinedButton(
                    onPressed: () async {
                      if (joinCodeCtrl.text.trim().isEmpty) return;
                      await widget.authService
                          .joinCircleByCode(joinCodeCtrl.text);
                      if (context.mounted) Navigator.of(context).pop();
                    },
                    child: const Text('Gabung'),
                  ),
                ],
              ),
            ],
          ),
        );
      },
    );
  }

  void _showMemberDetailSheet(MemberLocation member) {
    final timeLabel = DateFormat('HH:mm:ss').format(member.updatedAt);

    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (context) {
        return Padding(
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  _MemberAvatar(member: member, radius: 24),
                  const SizedBox(width: 12),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          member.name,
                          style: const TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          '${member.areaLabel} · $timeLabel',
                          style: const TextStyle(
                            fontSize: 12,
                            color: Color(0xFF475569),
                          ),
                        ),
                      ],
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 14),
              Row(
                children: [
                  Expanded(
                    child: _InfoTile(
                      label: 'Baterai Perangkat',
                      value:
                          '${member.batteryLevel}%${member.isCharging ? " (Mengisi)" : member.isLowBattery ? " (Kritis <15%)" : ""}',
                      highlightWarning: member.isLowBattery,
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: _InfoTile(
                      label: 'Koordinat',
                      value:
                          '${member.latitude.toStringAsFixed(4)}, ${member.longitude.toStringAsFixed(4)}',
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 16),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton.icon(
                      onPressed: () {
                        Navigator.of(context).pop();
                        _openInlineMemberHistory(member);
                      },
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size.fromHeight(48),
                      ),
                      icon: const Icon(Icons.history),
                      label: const Text('Lihat Histori'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: FilledButton.icon(
                      onPressed: () {
                        Navigator.of(context).pop();
                        ExternalActionService.launchGoogleMapsDirectMe(
                          latitude: member.latitude,
                          longitude: member.longitude,
                        );
                      },
                      style: FilledButton.styleFrom(
                        minimumSize: const Size.fromHeight(48),
                        backgroundColor: const Color(0xFF0F172A),
                      ),
                      icon: const Icon(Icons.directions),
                      label: const Text('Direct Me'),
                    ),
                  ),
                ],
              ),
            ],
          ),
        );
      },
    );
  }

  @override
  void dispose() {
    widget.trackerService.stopTracking();
    _mapController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return StreamBuilder<UserProfile?>(
      stream: widget.authService.watchCurrentUser(),
      initialData: widget.authService.currentUser,
      builder: (context, userSnap) {
        final user = userSnap.data ?? widget.authService.currentUser!;

        return Scaffold(
          body: IndexedStack(
            index: _selectedTabIndex,
            children: [
              _buildCircleMapTab(user),
              SafeArea(
                child: EmergencyDirectoryScreen(
                  userProfile: user,
                  circleService: widget.circleService,
                  currentLatitude: _currentLat,
                  currentLongitude: _currentLng,
                  onTriggerOneTapSos: () =>
                      triggerSosCountdown(SosTriggerSource.inAppButton),
                ),
              ),
              SafeArea(
                child: ProfileMedicalIdScreen(
                  authService: widget.authService,
                  circleService: widget.circleService,
                  fallService: widget.fallService,
                  onSimulateFallSos: () {
                    widget.fallService.simulateImpactForTest(
                      onImpactDetected: (_) =>
                          triggerSosCountdown(SosTriggerSource.fallDetector),
                    );
                  },
                ),
              ),
            ],
          ),
          bottomNavigationBar: NavigationBar(
            selectedIndex: _selectedTabIndex,
            onDestinationSelected: (index) {
              setState(() => _selectedTabIndex = index);
            },
            destinations: const [
              NavigationDestination(
                icon: Icon(Icons.groups_outlined),
                selectedIcon: Icon(Icons.groups),
                label: 'Circle',
              ),
              NavigationDestination(
                icon: Icon(Icons.sos_outlined, color: Color(0xFFDC2626)),
                selectedIcon: Icon(Icons.sos, color: Color(0xFFDC2626)),
                label: 'SOS',
              ),
              NavigationDestination(
                icon: Icon(Icons.settings_outlined),
                selectedIcon: Icon(Icons.settings),
                label: 'Setting',
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildCircleMapTab(UserProfile user) {
    final historyLatLngs = _historyPoints
        .map((p) => LatLng(p.latitude, p.longitude))
        .toList()
        .reversed
        .toList();

    return StreamBuilder<List<MemberLocation>>(
      stream: widget.circleService.watchGroupLocations(user.activeCircleId),
      initialData: widget.circleService.currentMembers,
      builder: (context, snapshot) {
        final members = snapshot.data ?? widget.circleService.currentMembers;
        final lowBatteryMembers = members
            .where((m) => m.userId != user.userId && m.isLowBattery)
            .toList();

        return Stack(
          children: [
            FlutterMap(
              mapController: _mapController,
              options: MapOptions(
                initialCenter: LatLng(_currentLat, _currentLng),
                initialZoom: 15.5,
              ),
              children: [
                TileLayer(
                  urlTemplate: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
                  userAgentPackageName: 'com.bantuwarga.app',
                ),
                if (_historyMember != null && historyLatLngs.length >= 2)
                  PolylineLayer(
                    polylines: [
                      Polyline(
                        points: historyLatLngs,
                        strokeWidth: 4,
                        color: const Color(0xFF2563EB),
                      ),
                    ],
                  ),
                if (_historyMember != null)
                  MarkerLayer(
                    markers: historyLatLngs
                        .map(
                          (pt) => Marker(
                            point: pt,
                            width: 18,
                            height: 18,
                            child: const Icon(
                              Icons.circle,
                              size: 12,
                              color: Color(0xFF2563EB),
                            ),
                          ),
                        )
                        .toList(),
                  ),
                MarkerLayer(
                  markers: members.map((m) {
                    return Marker(
                      point: LatLng(m.latitude, m.longitude),
                      width: 110,
                      height: 84,
                      child: GestureDetector(
                        onTap: () => _showMemberDetailSheet(m),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Container(
                              padding: const EdgeInsets.all(2),
                              decoration: BoxDecoration(
                                shape: BoxShape.circle,
                                color: m.isEmergency
                                    ? const Color(0xFFDC2626)
                                    : m.isLowBattery
                                        ? const Color(0xFFD97706)
                                        : Colors.white,
                                border: Border.all(
                                  color: m.isEmergency
                                      ? const Color(0xFFDC2626)
                                      : m.isLowBattery
                                          ? const Color(0xFFD97706)
                                          : const Color(0xFF0F172A),
                                  width: 2,
                                ),
                              ),
                              child: _MemberAvatar(member: m, radius: 18),
                            ),
                            const SizedBox(height: 2),
                            Container(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 6,
                                vertical: 2,
                              ),
                              decoration: BoxDecoration(
                                color: Colors.white,
                                borderRadius: BorderRadius.circular(6),
                                border: Border.all(
                                  color: m.isLowBattery
                                      ? const Color(0xFFD97706)
                                      : const Color(0xFFE2E8F0),
                                ),
                              ),
                              child: Text(
                                '${m.name.split(" ").first} · ${m.batteryLevel}%',
                                overflow: TextOverflow.ellipsis,
                                style: TextStyle(
                                  fontSize: 10,
                                  fontWeight: FontWeight.w700,
                                  color: m.isLowBattery
                                      ? const Color(0xFFB45309)
                                      : const Color(0xFF0F172A),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    );
                  }).toList(),
                ),
              ],
            ),

            Positioned(
              top: MediaQuery.of(context).padding.top + 10,
              left: 12,
              right: 12,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Material(
                          elevation: 2,
                          borderRadius: BorderRadius.circular(12),
                          color: Colors.white,
                          child: InkWell(
                            borderRadius: BorderRadius.circular(12),
                            onTap: () => _showCircleSwitcherSheet(user),
                            child: Padding(
                              padding: const EdgeInsets.symmetric(
                                horizontal: 14,
                                vertical: 11,
                              ),
                              child: Row(
                                children: [
                                  const Icon(
                                    Icons.groups_rounded,
                                    size: 20,
                                    color: Color(0xFF0F172A),
                                  ),
                                  const SizedBox(width: 8),
                                  Expanded(
                                    child: Text(
                                      user.activeCircleName,
                                      overflow: TextOverflow.ellipsis,
                                      style: const TextStyle(
                                        fontWeight: FontWeight.w700,
                                        fontSize: 14,
                                      ),
                                    ),
                                  ),
                                  const Icon(Icons.keyboard_arrow_down),
                                ],
                              ),
                            ),
                          ),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Material(
                        elevation: 2,
                        borderRadius: BorderRadius.circular(12),
                        color: Colors.white,
                        child: IconButton(
                          tooltip: 'Pusatkan ke Lokasi Saya',
                          onPressed: _centerOnUserLocation,
                          icon: const Icon(Icons.my_location),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Material(
                        elevation: 2,
                        borderRadius: BorderRadius.circular(12),
                        color: Colors.white,
                        child: PopupMenuButton<String>(
                          tooltip: 'Uji Emulator',
                          icon: const Icon(Icons.science_outlined),
                          onSelected: (value) {
                            if (value == 'neighbor_alert') {
                              widget.circleService.triggerSimulatedNeighborAlert(
                                victimLat: _currentLat + 0.0011,
                                victimLng: _currentLng - 0.0005,
                              );
                            } else if (value == 'fall') {
                              triggerSosCountdown(SosTriggerSource.fallDetector);
                            } else if (value == 'widget') {
                              triggerSosCountdown(
                                SosTriggerSource.homescreenWidget,
                              );
                            }
                          },
                          itemBuilder: (_) => const [
                            PopupMenuItem(
                              value: 'neighbor_alert',
                              child: Text('Simulasi Alert Warga 300 m'),
                            ),
                            PopupMenuItem(
                              value: 'fall',
                              child: Text('Simulasi Deteksi Benturan'),
                            ),
                            PopupMenuItem(
                              value: 'widget',
                              child: Text('Simulasi Tap Homescreen Widget'),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  if (_statusNote != null) ...[
                    const SizedBox(height: 8),
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: const Color(0xFFFFFBEB),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: const Color(0xFFFDE68A)),
                      ),
                      child: Text(
                        _statusNote!,
                        style: const TextStyle(
                          fontSize: 12,
                          color: Color(0xFF92400E),
                        ),
                      ),
                    ),
                  ],
                  if (lowBatteryMembers.isNotEmpty) ...[
                    const SizedBox(height: 8),
                    Material(
                      elevation: 2,
                      borderRadius: BorderRadius.circular(10),
                      color: const Color(0xFFFFFBEB),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(10),
                        onTap: () {
                          final target = lowBatteryMembers.first;
                          _mapController.move(
                            LatLng(target.latitude, target.longitude),
                            16,
                          );
                          _showMemberDetailSheet(target);
                        },
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                            horizontal: 12,
                            vertical: 10,
                          ),
                          decoration: BoxDecoration(
                            borderRadius: BorderRadius.circular(10),
                            border: Border.all(color: const Color(0xFFF59E0B)),
                          ),
                          child: Row(
                            children: [
                              const Icon(
                                Icons.battery_alert,
                                color: Color(0xFFB45309),
                                size: 20,
                              ),
                              const SizedBox(width: 8),
                              Expanded(
                                child: Text(
                                  'Peringatan Baterai <15%: ${lowBatteryMembers.first.name} (${lowBatteryMembers.first.batteryLevel}%)',
                                  style: const TextStyle(
                                    fontSize: 12,
                                    fontWeight: FontWeight.w700,
                                    color: Color(0xFF92400E),
                                  ),
                                ),
                              ),
                              const Icon(
                                Icons.chevron_right,
                                color: Color(0xFFB45309),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ),
                  ],
                  if (_historyMember != null) ...[
                    const SizedBox(height: 8),
                    Material(
                      elevation: 2,
                      borderRadius: BorderRadius.circular(12),
                      color: Colors.white,
                      child: Padding(
                        padding: const EdgeInsets.all(10),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Row(
                              children: [
                                Expanded(
                                  child: Text(
                                    'Histori ${_historyMember!.name} (${_historyPoints.length} titik)',
                                    style: const TextStyle(
                                      fontSize: 13,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                ),
                                TextButton(
                                  onPressed: () {
                                    setState(() {
                                      _historyMember = null;
                                      _historyPoints = [];
                                    });
                                  },
                                  child: const Text('Tutup Histori'),
                                ),
                              ],
                            ),
                            SegmentedButton<Duration>(
                              segments: const [
                                ButtonSegment(
                                  value: Duration(hours: 1),
                                  label: Text('1 Jam'),
                                ),
                                ButtonSegment(
                                  value: Duration(hours: 6),
                                  label: Text('6 Jam'),
                                ),
                                ButtonSegment(
                                  value: Duration(hours: 24),
                                  label: Text('24 Jam'),
                                ),
                              ],
                              selected: {_historyRange},
                              onSelectionChanged: (s) =>
                                  _changeHistoryRange(s.first),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ],
              ),
            ),

            StreamBuilder<CommunityAlert?>(
              stream: widget.circleService.watchCommunityAlert(),
              initialData: widget.circleService.currentCommunityAlert,
              builder: (context, alertSnap) {
                final alert = alertSnap.data;
                if (alert == null) return const SizedBox.shrink();

                return Positioned(
                  left: 12,
                  right: 12,
                  bottom: 220,
                  child: _CommunityAlertCard(
                    alert: alert,
                    onDirectMe: () async {
                      await widget.circleService.respondToCommunityAlert(
                        CommunityAlertResponse.directedViaMaps,
                      );
                      await ExternalActionService.launchGoogleMapsDirectMe(
                        latitude: alert.latitude,
                        longitude: alert.longitude,
                      );
                    },
                    onIgnore: () {
                      widget.circleService.respondToCommunityAlert(
                        CommunityAlertResponse.ignored,
                      );
                    },
                    onCall110: () => ExternalActionService.callNumber('110'),
                  ),
                );
              },
            ),

            Positioned(
              right: 16,
              bottom: MediaQuery.of(context).size.height * 0.30,
              child: FloatingActionButton(
                heroTag: 'add_circle_person',
                onPressed: () => _showAddPersonSheet(user),
                backgroundColor: const Color(0xFF0F172A),
                foregroundColor: Colors.white,
                tooltip: 'Tambah Anggota ke Circle',
                child: const Icon(Icons.add),
              ),
            ),

            DraggableScrollableSheet(
              initialChildSize: 0.28,
              minChildSize: 0.22,
              maxChildSize: 0.72,
              builder: (context, scrollController) {
                return Container(
                  decoration: const BoxDecoration(
                    color: Colors.white,
                    borderRadius: BorderRadius.vertical(
                      top: Radius.circular(22),
                    ),
                    boxShadow: [
                      BoxShadow(
                        blurRadius: 14,
                        color: Colors.black12,
                      ),
                    ],
                  ),
                  child: ListView(
                    controller: scrollController,
                    padding: const EdgeInsets.fromLTRB(16, 10, 16, 24),
                    children: [
                      Center(
                        child: Container(
                          width: 40,
                          height: 4,
                          margin: const EdgeInsets.only(bottom: 12),
                          decoration: BoxDecoration(
                            color: const Color(0xFFCBD5E1),
                            borderRadius: BorderRadius.circular(2),
                          ),
                        ),
                      ),
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              user.activeCircleName,
                              style: const TextStyle(
                                fontSize: 17,
                                fontWeight: FontWeight.w800,
                              ),
                            ),
                          ),
                          FilledButton.tonalIcon(
                            onPressed: () => _showAddPersonSheet(user),
                            icon: const Icon(Icons.person_add_alt_1, size: 18),
                            label: const Text('Add a person'),
                          ),
                        ],
                      ),
                      const SizedBox(height: 10),
                      ...members.map((m) {
                        final updatedText =
                            DateFormat('HH:mm').format(m.updatedAt);
                        return InkWell(
                          onTap: () {
                            _mapController.move(
                              LatLng(m.latitude, m.longitude),
                              16,
                            );
                            _showMemberDetailSheet(m);
                          },
                          borderRadius: BorderRadius.circular(12),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(vertical: 10),
                            child: Row(
                              children: [
                                Column(
                                  children: [
                                    _MemberAvatar(member: m, radius: 22),
                                    const SizedBox(height: 4),
                                    Text(
                                      '${m.batteryLevel}%',
                                      style: TextStyle(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w800,
                                        color: m.isLowBattery
                                            ? const Color(0xFFB45309)
                                            : const Color(0xFF334155),
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        m.name,
                                        style: const TextStyle(
                                          fontWeight: FontWeight.w700,
                                          fontSize: 14,
                                        ),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        '${m.areaLabel} · Diperbarui $updatedText',
                                        style: TextStyle(
                                          fontSize: 12,
                                          color: m.isLowBattery
                                              ? const Color(0xFFB45309)
                                              : const Color(0xFF64748B),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                const Icon(
                                  Icons.chevron_right,
                                  color: Color(0xFF94A3B8),
                                ),
                              ],
                            ),
                          ),
                        );
                      }),
                    ],
                  ),
                );
              },
            ),
          ],
        );
      },
    );
  }
}

class _MemberAvatar extends StatelessWidget {
  final MemberLocation member;
  final double radius;

  const _MemberAvatar({
    required this.member,
    required this.radius,
  });

  @override
  Widget build(BuildContext context) {
    final initial = member.name.trim().isNotEmpty
        ? member.name.trim().substring(0, 1).toUpperCase()
        : '?';

    return CircleAvatar(
      radius: radius,
      backgroundColor: Color(member.avatarColorHex),
      backgroundImage: member.avatarPath != null
          ? FileImage(File(member.avatarPath!))
          : null,
      child: member.avatarPath == null
          ? Text(
              initial,
              style: TextStyle(
                color: Colors.white,
                fontWeight: FontWeight.w800,
                fontSize: radius * 0.72,
              ),
            )
          : null,
    );
  }
}

class _CommunityAlertCard extends StatelessWidget {
  final CommunityAlert alert;
  final VoidCallback onDirectMe;
  final VoidCallback onIgnore;
  final VoidCallback onCall110;

  const _CommunityAlertCard({
    required this.alert,
    required this.onDirectMe,
    required this.onIgnore,
    required this.onCall110,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      elevation: 4,
      borderRadius: BorderRadius.circular(14),
      color: Colors.white,
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              children: [
                const Icon(
                  Icons.warning_amber_rounded,
                  color: Color(0xFFDC2626),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    'SOS Warga Sekitar (${alert.distanceMeters.round()} m · Ping #${alert.pingCount})',
                    style: const TextStyle(
                      fontWeight: FontWeight.w800,
                      fontSize: 14,
                      color: Color(0xFF0F172A),
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 4),
            Text(
              '${alert.victimName} · ${alert.areaHint}',
              style: const TextStyle(fontSize: 13, color: Color(0xFF334155)),
            ),
            const SizedBox(height: 8),
            Container(
              padding: const EdgeInsets.all(10),
              decoration: BoxDecoration(
                color: const Color(0xFFFFFBEB),
                borderRadius: BorderRadius.circular(8),
                border: Border.all(color: const Color(0xFFFDE68A)),
              ),
              child: const Text(
                CommunityAlert.safetyCautionNote,
                style: TextStyle(
                  fontSize: 12,
                  color: Color(0xFF92400E),
                  height: 1.4,
                ),
              ),
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: FilledButton.icon(
                    onPressed: onDirectMe,
                    style: FilledButton.styleFrom(
                      backgroundColor: const Color(0xFF0F172A),
                    ),
                    icon: const Icon(Icons.directions, size: 18),
                    label: const Text('Direct Me'),
                  ),
                ),
                const SizedBox(width: 8),
                OutlinedButton(
                  onPressed: onIgnore,
                  child: const Text('Ignore'),
                ),
                const SizedBox(width: 8),
                IconButton.filledTonal(
                  tooltip: 'Panggil 110',
                  onPressed: onCall110,
                  icon: const Icon(Icons.call, color: Color(0xFFDC2626)),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _InfoTile extends StatelessWidget {
  final String label;
  final String value;
  final bool highlightWarning;

  const _InfoTile({
    required this.label,
    required this.value,
    this.highlightWarning = false,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: const Color(0xFFF8FAFC),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: const Color(0xFFE2E8F0)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: const TextStyle(fontSize: 11, color: Color(0xFF64748B)),
          ),
          const SizedBox(height: 4),
          Text(
            value,
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w700,
              color: highlightWarning
                  ? const Color(0xFFD97706)
                  : const Color(0xFF0F172A),
            ),
          ),
        ],
      ),
    );
  }
}