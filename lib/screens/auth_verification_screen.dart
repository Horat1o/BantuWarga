import 'dart:io';
import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';
import '../services/auth_service.dart';

class AuthVerificationScreen extends StatefulWidget {
  final AuthService authService;
  final VoidCallback onAuthenticated;

  const AuthVerificationScreen({
    super.key,
    required this.authService,
    required this.onAuthenticated,
  });

  @override
  State<AuthVerificationScreen> createState() => _AuthVerificationScreenState();
}

class _AuthVerificationScreenState extends State<AuthVerificationScreen> {
  final _nameController = TextEditingController(text: 'Raka Pratama');
  final _phoneController = TextEditingController(text: '+6281223456789');
  final _emailController =
      TextEditingController(text: 'raka.pratama@bantuwarga.id');
  final _otpController = TextEditingController(text: '123456');
  final _imagePicker = ImagePicker();

  String? _avatarPath;
  bool _otpRequested = false;
  bool _isLoading = false;
  String? _errorText;

  @override
  void dispose() {
    _nameController.dispose();
    _phoneController.dispose();
    _emailController.dispose();
    _otpController.dispose();
    super.dispose();
  }

  Future<void> _pickProfilePhoto(ImageSource source) async {
    try {
      final picked = await _imagePicker.pickImage(
        source: source,
        maxWidth: 512,
        maxHeight: 512,
        imageQuality: 85,
      );
      if (picked != null && mounted) {
        setState(() {
          _avatarPath = picked.path;
        });
      }
    } catch (_) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(
          content: Text('Tidak dapat membuka galeri/kamera pada perangkat ini.'),
        ),
      );
    }
  }

  Future<void> _requestOtp() async {
    setState(() {
      _isLoading = true;
      _errorText = null;
    });

    try {
      await widget.authService.requestOtp(
        phoneNumber: _phoneController.text,
        email: _emailController.text,
      );
      if (!mounted) return;
      setState(() {
        _otpRequested = true;
        _isLoading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _errorText = 'Gagal mengirim OTP simulasi: $e';
        _isLoading = false;
      });
    }
  }

  Future<void> _verifyAndSignIn() async {
    setState(() {
      _isLoading = true;
      _errorText = null;
    });

    try {
      await widget.authService.verifyOtpAndSignIn(
        fullName: _nameController.text,
        phoneNumber: _phoneController.text,
        email: _emailController.text,
        otpCode: _otpController.text,
        avatarPath: _avatarPath,
      );
      if (!mounted) return;
      widget.onAuthenticated();
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _errorText = e.toString();
        _isLoading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final initials = _nameController.text.trim().isNotEmpty
        ? _nameController.text.trim().substring(0, 1).toUpperCase()
        : 'B';

    return Scaffold(
      backgroundColor: const Color(0xFFF8FAFC),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 440),
              child: Container(
                padding: const EdgeInsets.all(24),
                decoration: BoxDecoration(
                  color: Colors.white,
                  borderRadius: BorderRadius.circular(16),
                  border: Border.all(color: const Color(0xFFE2E8F0)),
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Row(
                      children: [
                        Icon(
                          Icons.shield_outlined,
                          color: Color(0xFFDC2626),
                          size: 28,
                        ),
                        SizedBox(width: 10),
                        Text(
                          'BantuWarga',
                          style: TextStyle(
                            fontSize: 22,
                            fontWeight: FontWeight.w700,
                            color: Color(0xFF0F172A),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    const Text(
                      'Unggah foto profil serta verifikasi nomor telepon dan email untuk terhubung dengan Circle Anda.',
                      style: TextStyle(
                        fontSize: 14,
                        color: Color(0xFF475569),
                        height: 1.5,
                      ),
                    ),
                    const SizedBox(height: 18),
                    Center(
                      child: Column(
                        children: [
                          GestureDetector(
                            onTap: () => _pickProfilePhoto(ImageSource.gallery),
                            child: CircleAvatar(
                              radius: 44,
                              backgroundColor: const Color(0xFFE2E8F0),
                              backgroundImage: _avatarPath != null
                                  ? FileImage(File(_avatarPath!))
                                  : null,
                              child: _avatarPath == null
                                  ? Text(
                                      initials,
                                      style: const TextStyle(
                                        fontSize: 28,
                                        fontWeight: FontWeight.w800,
                                        color: Color(0xFF0F172A),
                                      ),
                                    )
                                  : null,
                            ),
                          ),
                          const SizedBox(height: 10),
                          Wrap(
                            spacing: 8,
                            alignment: WrapAlignment.center,
                            children: [
                              OutlinedButton.icon(
                                onPressed: () =>
                                    _pickProfilePhoto(ImageSource.gallery),
                                icon: const Icon(Icons.photo_library_outlined,
                                    size: 16),
                                label: const Text('Upload Foto'),
                              ),
                              OutlinedButton.icon(
                                onPressed: () =>
                                    _pickProfilePhoto(ImageSource.camera),
                                icon: const Icon(Icons.camera_alt_outlined,
                                    size: 16),
                                label: const Text('Kamera'),
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: 16),
                    TextField(
                      controller: _nameController,
                      onChanged: (_) => setState(() {}),
                      decoration: const InputDecoration(
                        labelText: 'Nama Lengkap',
                        border: OutlineInputBorder(),
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _phoneController,
                      keyboardType: TextInputType.phone,
                      decoration: const InputDecoration(
                        labelText: 'Nomor Telepon Aktif',
                        hintText: '+62812...',
                        border: OutlineInputBorder(),
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextField(
                      controller: _emailController,
                      keyboardType: TextInputType.emailAddress,
                      decoration: const InputDecoration(
                        labelText: 'Alamat Email',
                        border: OutlineInputBorder(),
                      ),
                    ),
                    if (_otpRequested) ...[
                      const SizedBox(height: 12),
                      TextField(
                        controller: _otpController,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(
                          labelText: 'Kode OTP Simulasi (Telepon & Email)',
                          helperText: 'Gunakan kode uji: 123456',
                          border: OutlineInputBorder(),
                        ),
                      ),
                    ],
                    if (_errorText != null) ...[
                      const SizedBox(height: 12),
                      Text(
                        _errorText!,
                        style: const TextStyle(
                          color: Color(0xFFDC2626),
                          fontSize: 13,
                        ),
                      ),
                    ],
                    const SizedBox(height: 18),
                    SizedBox(
                      height: 48,
                      child: FilledButton(
                        onPressed: _isLoading
                            ? null
                            : (_otpRequested ? _verifyAndSignIn : _requestOtp),
                        style: FilledButton.styleFrom(
                          backgroundColor: const Color(0xFF0F172A),
                        ),
                        child: _isLoading
                            ? const SizedBox(
                                width: 20,
                                height: 20,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                  color: Colors.white,
                                ),
                              )
                            : Text(
                                _otpRequested
                                    ? 'Verifikasi & Masuk ke Circle'
                                    : 'Kirim Kode OTP Simulasi',
                              ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
