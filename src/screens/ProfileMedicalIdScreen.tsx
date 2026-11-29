import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  Camera,
  Copy,
  Download,
  HelpCircle,
  Lock,
  LockOpen,
  LogOut,
  MessageCircle,
  MessageSquare,
  Monitor,
  Moon,
  Pencil,
  PlayCircle,
  Plus,
  Smartphone,
  Sun,
  Trash2,
  Users,
  Vibrate,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEmergencyWhatsappContacts } from '../hooks/useEmergencyWhatsappContacts';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useTheme } from '../hooks/useTheme';
import { isIncidentActive, type EmergencyIncident } from '../models/emergencyIncident';
import { canExternalResponderAccess } from '../models/medicalId';
import type { UserProfile } from '../models/userProfile';
import {
  authService,
  saveEmergencyTemplate,
} from '../services/authService';
import { ExternalActionService } from '../services/externalActionService';
import { fallDetectionService } from '../services/fallDetectionService';
import { circleService } from '../services/groupRealtimeService';
import { locationTrackerService } from '../services/locationTrackerService';
import { nativeBridge } from '../services/nativeBridge';
import {
  notificationService,
  type NotificationPermissionState,
} from '../services/notificationService';
import type { ThemeMode } from '../services/themeService';
import { whatsappContactsService } from '../services/whatsappContactsService';
import { readResizedAvatarDataUrl } from '../utils/imageFile';
import { WIDGET_INSTALL_STEPS } from '../utils/onboardingGuide';
import { vibrate } from '../utils/sosFeedback';
import {
  IMPACT_CATEGORIES,
  IMPACT_SENSITIVITY_PRESETS,
  getImpactPresetFromThreshold,
} from '../utils/impactHelpers';
import {
  loadAlertSoundMuted,
  saveAlertSoundMuted,
} from '../utils/sosBeaconHelpers';
import {
  MAX_EMERGENCY_WHATSAPP_CONTACTS,
  canAddWhatsappContact,
  formatWhatsappDisplayNumber,
  normalizeIndonesianWhatsappNumber,
  type EmergencyWhatsappContact,
} from '../utils/whatsappContacts';

interface ProfileMedicalIdScreenProps {
  userProfile: UserProfile;
  activeIncident: EmergencyIncident | null;
  currentLatitude: number;
  currentLongitude: number;
  focusWhatsappSectionNonce?: number;
  onLeftLastCircle?: () => void;
  /** Buka bantuan singkat untuk halaman ini. */
  onOpenQuickHelp?: () => void;
  /** Buka pusat panduan lengkap & FAQ. */
  onOpenGuide?: () => void;
  /** Putar ulang tur panduan dari langkah pertama. */
  onReplayTour?: () => void;
  /** Menjalankan ulang wizard izin (lokasi, latar belakang, notifikasi, baterai). */
  onEnableAllPermissions?: () => void;
}

function ToggleRow({
  title,
  subtitle,
  checked,
  onChange,
}: {
  title: string;
  subtitle?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="py-2.5 flex items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
          {title}
        </p>
        {subtitle && (
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
            {subtitle}
          </p>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={title}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer ${
          checked
            ? 'bg-slate-900 dark:bg-slate-100'
            : 'bg-slate-300 dark:bg-slate-700'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white dark:bg-slate-900 shadow-xs transform transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}

export function ProfileMedicalIdScreen({
  userProfile,
  activeIncident,
  currentLatitude,
  currentLongitude,
  focusWhatsappSectionNonce,
  onLeftLastCircle,
  onOpenQuickHelp,
  onOpenGuide,
  onReplayTour,
  onEnableAllPermissions,
}: ProfileMedicalIdScreenProps) {
  const med = userProfile.medicalId;
  const [medicalFullName, setMedicalFullName] = useState(userProfile.fullName);
  const [bloodType, setBloodType] = useState(med.bloodType);
  const [allergies, setAllergies] = useState(med.allergies);
  const [medicalConditions, setMedicalConditions] = useState(
    med.medicalConditions,
  );
  const [medications, setMedications] = useState(med.medications);
  const [emergencyContactName, setEmergencyContactName] = useState(
    med.emergencyContactName,
  );
  const [emergencyContactPhone, setEmergencyContactPhone] = useState(
    med.emergencyContactPhone,
  );
  const [medicalNotes, setMedicalNotes] = useState(med.notes);
  const [customEmergencyMessage, setCustomEmergencyMessage] = useState(
    userProfile.preferences.customEmergencyMessage,
  );
  const [savedNotice, setSavedNotice] = useState(false);
  const [templateSavedNotice, setTemplateSavedNotice] = useState(false);
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [showHomescreenGuide, setShowHomescreenGuide] = useState(false);
  const [confirmLeaveCircleId, setConfirmLeaveCircleId] = useState<string | null>(
    null,
  );
  const [isLeavingCircle, setIsLeavingCircle] = useState(false);
  const [leaveCircleError, setLeaveCircleError] = useState<string | null>(null);
  const [isAlertMuted, setIsAlertMuted] = useState<boolean>(() =>
    loadAlertSoundMuted(),
  );
  const [notifPermission, setNotifPermission] = useState<
    NotificationPermission | 'unsupported'
  >(() =>
    typeof Notification !== 'undefined'
      ? Notification.permission
      : 'unsupported',
  );
  const [motionGrantedNotice, setMotionGrantedNotice] = useState<string | null>(
    null,
  );

  useEffect(() => {
    setMedicalFullName(userProfile.fullName);
  }, [userProfile.fullName]);

  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [profileNameInput, setProfileNameInput] = useState(userProfile.fullName);
  const [profilePhoneInput, setProfilePhoneInput] = useState(
    userProfile.phoneNumber,
  );
  const [profileSavedNotice, setProfileSavedNotice] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  // State CRUD Kontak WhatsApp Darurat (Maks. 7 Kontak)
  const waContacts = useEmergencyWhatsappContacts();
  const [waName, setWaName] = useState('');
  const [waRelation, setWaRelation] = useState('Keluarga');
  const [waPhone, setWaPhone] = useState('');
  const [editingWaId, setEditingWaId] = useState<string | null>(null);
  const [waError, setWaError] = useState<string | null>(null);
  const [waSuccess, setWaSuccess] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const waSectionRef = useRef<HTMLDivElement | null>(null);
  const { mode: themeMode, setThemeMode } = useTheme();
  const { isInstallable, isInstalled, isIOS, isNative, install } =
    usePWAInstall();

  const [notifState, setNotifState] =
    useState<NotificationPermissionState>('prompt');
  const [isBackgroundTracking, setIsBackgroundTracking] = useState(false);
  const [hasBackgroundPermission, setHasBackgroundPermission] = useState(false);
  const [vibrationTestedAt, setVibrationTestedAt] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    void notificationService.getPermissionState().then((state) => {
      if (!cancelled) setNotifState(state);
    });

    if (isNative) {
      void nativeBridge
        .isBackgroundLocationRunning()
        .then((running) => {
          if (!cancelled) setIsBackgroundTracking(running);
        })
        .catch(() => {
          // Abaikan: layanan mungkin belum pernah dimulai.
        });
      setHasBackgroundPermission(locationTrackerService.hasBackgroundPermission);
    }

    return () => {
      cancelled = true;
    };
  }, [isNative]);

  const handleEnableNotifications = async () => {
    const next = await notificationService.requestPermission();
    setNotifState(next);
  };

  const handleOpenBatterySettings = async () => {
    try {
      await nativeBridge.openBatteryOptimizationSettings();
    } catch (error) {
      console.warn('[BantuWarga] Gagal membuka pengaturan baterai:', error);
    }
  };

  const handleTestVibration = () => {
    vibrate('confirm');
    setVibrationTestedAt(Date.now());
  };

  const notificationStatusLabel =
    notifState === 'granted'
      ? 'Aktif'
      : notifState === 'denied'
        ? 'Ditolak — aktifkan lewat pengaturan aplikasi'
        : notifState === 'unsupported'
          ? 'Tidak didukung perangkat ini'
          : 'Belum diizinkan';

  useEffect(() => {
    if (!focusWhatsappSectionNonce) return;
    waSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, [focusWhatsappSectionNonce]);

  const isSosActive = isIncidentActive(activeIncident);
  const isExternalUnlocked =
    canExternalResponderAccess(isSosActive) &&
    userProfile.preferences.shareMedicalIdWithResponders;

  const activeCircle =
    userProfile.circles.find(
      (c) => c.circleId === userProfile.activeCircleId,
    ) ?? userProfile.circles[0] ?? null;

  const selectedImpactPreset = getImpactPresetFromThreshold(
    userProfile.preferences.fallSensitivityG,
  );

  const hasDeviceMotionRequestPermission =
    typeof window !== 'undefined' &&
    'DeviceMotionEvent' in window &&
    typeof (
      window.DeviceMotionEvent as unknown as { requestPermission?: unknown }
    ).requestPermission === 'function';

  const handleRequestNotificationPermission = async () => {
    if (typeof Notification === 'undefined') {
      setNotifPermission('unsupported');
      return;
    }
    try {
      const result = await Notification.requestPermission();
      setNotifPermission(result);
    } catch {
      setNotifPermission(Notification.permission);
    }
  };

  const handleConfirmLeaveCircle = async (circleId: string) => {
    setLeaveCircleError(null);
    setIsLeavingCircle(true);
    circleService.prepareLeaveCircle(circleId);
    try {
      const updated = await authService.leaveCircle(circleId);
      const nextCircleId = updated?.activeCircleId ?? '';
      circleService.leaveCircleCleanup(circleId, nextCircleId);
      setConfirmLeaveCircleId(null);
      if (!nextCircleId) {
        onLeftLastCircle?.();
      }
    } catch (err) {
      circleService.syncCurrentUser(userProfile);
      setLeaveCircleError(err instanceof Error ? err.message : String(err));
    } finally {
      setIsLeavingCircle(false);
    }
  };

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await readResizedAvatarDataUrl(file);
      await authService.updateAvatarPath(dataUrl);
      circleService.anchorCircleToCurrentLocation({
        latitude: circleService.anchorLatitude,
        longitude: circleService.anchorLongitude,
        selfAvatarPath: dataUrl,
      });
    } catch {
      // Abaikan jika browser gagal membaca gambar.
    }
  };

  const handleSaveProfileInfo = async (e: FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    try {
      await authService.updateProfileInfo({
        fullName: profileNameInput,
        phoneNumber: profilePhoneInput,
      });
      setIsEditingProfile(false);
      setProfileSavedNotice(true);
      window.setTimeout(() => setProfileSavedNotice(false), 2500);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleSaveMedicalId = async () => {
    const cleanFullName = medicalFullName.trim() || userProfile.fullName;
    if (cleanFullName !== userProfile.fullName) {
      await authService.updateProfileInfo({
        fullName: cleanFullName,
        phoneNumber: userProfile.phoneNumber,
      });
    }
    const nextMedicalId = {
      ...userProfile.medicalId,
      bloodType: bloodType.trim(),
      allergies: allergies.trim(),
      medicalConditions: medicalConditions.trim(),
      medications: medications.trim(),
      emergencyContactName: emergencyContactName.trim(),
      emergencyContactPhone: emergencyContactPhone.trim(),
      notes: medicalNotes.trim(),
    };
    await authService.updateMedicalId(nextMedicalId);
    await circleService.syncActiveSosMedicalCard({
      fullName: cleanFullName,
      medicalId: nextMedicalId,
      shareMedicalIdWithResponders:
        userProfile.preferences.shareMedicalIdWithResponders,
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  const handleSaveTemplate = async () => {
    const cleaned = customEmergencyMessage.trim();
    saveEmergencyTemplate(cleaned);
    await authService.updatePreferences({
      ...userProfile.preferences,
      customEmergencyMessage: cleaned,
    });
    setTemplateSavedNotice(true);
    window.setTimeout(() => setTemplateSavedNotice(false), 2500);
  };

  const messagePreview = ExternalActionService.buildEmergencyMessageTemplate({
    senderName: userProfile.fullName,
    latitude: currentLatitude,
    longitude: currentLongitude,
    activeIncident,
    medicalId: userProfile.medicalId,
    allowResponderAccess: userProfile.preferences.shareMedicalIdWithResponders,
    customNote: customEmergencyMessage,
  });

  const handleCopyTemplate = async () => {
    try {
      await navigator.clipboard.writeText(messagePreview);
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 2000);
    } catch {
      // Abaikan jika clipboard tidak diizinkan.
    }
  };

  const resetWaForm = () => {
    setWaName('');
    setWaRelation('Keluarga');
    setWaPhone('');
    setEditingWaId(null);
    setWaError(null);
  };

  const handleWaContactSubmit = (e: FormEvent) => {
    e.preventDefault();
    setWaError(null);
    setWaSuccess(null);
    try {
      if (editingWaId) {
        whatsappContactsService.updateContact(editingWaId, {
          name: waName,
          relation: waRelation,
          phoneNumber: waPhone,
        });
        setWaSuccess('Kontak WhatsApp darurat berhasil diperbarui.');
      } else {
        whatsappContactsService.addContact({
          name: waName,
          relation: waRelation,
          phoneNumber: waPhone,
        });
        setWaSuccess('Kontak WhatsApp darurat berhasil ditambahkan.');
      }
      resetWaForm();
      window.setTimeout(() => setWaSuccess(null), 2500);
    } catch (err) {
      setWaError(err instanceof Error ? err.message : String(err));
    }
  };

  const handleStartEditWaContact = (contact: EmergencyWhatsappContact) => {
    setEditingWaId(contact.id);
    setWaName(contact.name);
    setWaRelation(contact.relation);
    setWaPhone(contact.phoneNumber);
    setWaError(null);
    setWaSuccess(null);
  };

  const handleDeleteWaContact = (id: string) => {
    whatsappContactsService.deleteContact(id);
    if (editingWaId === id) {
      resetWaForm();
    }
    setWaError(null);
  };

  const normalizedPhonePreview = normalizeIndonesianWhatsappNumber(waPhone);
  const isWaQuotaFull = !canAddWhatsappContact(waContacts);

  const initial =
    userProfile.fullName.trim().length > 0
      ? userProfile.fullName.trim()[0].toUpperCase()
      : 'B';

  const themeOptions: Array<{
    id: ThemeMode;
    label: string;
    icon: typeof Sun;
  }> = [
    { id: 'system', label: 'Sistem', icon: Monitor },
    { id: 'light', label: 'Terang', icon: Sun },
    { id: 'dark', label: 'Gelap', icon: Moon },
  ];

  return (
    <div className="h-full overflow-y-auto bg-slate-50 dark:bg-slate-950 px-4 pt-4 pb-8 transition-colors">
      <div className="max-w-2xl mx-auto space-y-4">
        {/* Kartu Profil Pengguna */}
        <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-center gap-3.5">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-[60px] h-[60px] rounded-full bg-slate-900 dark:bg-slate-700 text-white flex items-center justify-center overflow-hidden shrink-0 cursor-pointer"
              title="Ubah Foto Profil"
            >
              {userProfile.avatarPath ? (
                <img
                  src={userProfile.avatarPath}
                  alt={userProfile.fullName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <span className="text-xl font-extrabold">{initial}</span>
              )}
            </button>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleAvatarUpload}
              className="hidden"
            />

            <div className="flex-1 min-w-0">
              <h2 className="text-[17px] font-bold text-slate-900 dark:text-white truncate">
                {userProfile.fullName}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-300 truncate mt-0.5">
                {userProfile.phoneNumber.trim() !== ''
                  ? `${userProfile.phoneNumber} · ${userProfile.email}`
                  : `${userProfile.email} · No. HP belum diisi`}
              </p>
              {activeCircle && (
                <p className="text-xs font-semibold text-slate-900 dark:text-slate-200 mt-1">
                  Circle: {activeCircle.name} · Kode {activeCircle.inviteCode}
                </p>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setProfileNameInput(userProfile.fullName);
                  setProfilePhoneInput(userProfile.phoneNumber);
                  setProfileError(null);
                  setIsEditingProfile((v) => !v);
                }}
                title="Ubah Nama & Nomor HP"
                aria-label="Ubah Nama & Nomor HP"
                className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Pencil className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Ubah Foto Profil"
                aria-label="Ubah Foto Profil"
                className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Camera className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => void authService.signOut()}
                title="Keluar Akun"
                aria-label="Keluar Akun"
                className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-red-50 dark:hover:bg-red-950/50 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
              >
                <LogOut className="w-5 h-5" />
              </button>
            </div>
          </div>

          {isEditingProfile && (
            <form
              onSubmit={(e) => void handleSaveProfileInfo(e)}
              className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Nama Lengkap
                  </label>
                  <input
                    type="text"
                    required
                    value={profileNameInput}
                    onChange={(e) => setProfileNameInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Nomor Telepon Aktif
                  </label>
                  <input
                    type="tel"
                    placeholder="+62812..."
                    value={profilePhoneInput}
                    onChange={(e) => setProfilePhoneInput(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm"
                  />
                </div>
              </div>
              {profileError && (
                <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                  {profileError}
                </p>
              )}
              <div className="flex gap-2">
                <button
                  type="submit"
                  className="px-4 h-9 rounded-full bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold cursor-pointer"
                >
                  Simpan Profil
                </button>
                <button
                  type="button"
                  onClick={() => setIsEditingProfile(false)}
                  className="px-4 h-9 rounded-full border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
                >
                  Batal
                </button>
              </div>
            </form>
          )}

          {profileSavedNotice && (
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              Profil & nomor telepon berhasil diperbarui ke akun Anda.
            </p>
          )}
        </div>

        {/* Bantuan & Panduan Pengguna */}
        {(onOpenGuide ||
          onReplayTour ||
          onOpenQuickHelp ||
          onEnableAllPermissions) && (
          <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
                <HelpCircle className="w-5 h-5" />
              </span>
              <div className="flex-1 min-w-0">
                <h3 className="text-[15px] font-bold text-slate-900 dark:text-white">
                  Bantuan &amp; Panduan
                </h3>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Baru pertama kali memakai BantuWarga? Mulai dari sini — ada
                  tur singkat, panduan lengkap, dan pertanyaan umum.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {onReplayTour && (
                <button
                  type="button"
                  onClick={onReplayTour}
                  className="min-h-[46px] px-3 rounded-xl bg-red-600 hover:bg-red-700 text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <PlayCircle className="w-4 h-4 shrink-0" />
                  Putar Ulang Tur
                </button>
              )}
              {onOpenGuide && (
                <button
                  type="button"
                  onClick={onOpenGuide}
                  className="min-h-[46px] px-3 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <BookOpen className="w-4 h-4 shrink-0" />
                  Panduan Lengkap
                </button>
              )}
              {onOpenQuickHelp && (
                <button
                  type="button"
                  onClick={onOpenQuickHelp}
                  className="min-h-[46px] px-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <HelpCircle className="w-4 h-4 shrink-0" />
                  Cara Pakai Halaman Ini
                </button>
              )}
              {onEnableAllPermissions && (
                <button
                  type="button"
                  onClick={onEnableAllPermissions}
                  className="min-h-[46px] px-3 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Bell className="w-4 h-4 shrink-0" />
                  Aktifkan Semua Izin
                </button>
              )}
            </div>
          </div>
        )}

        {/* Pemilih Tema Tampilan (Sistem / Terang / Gelap) */}
        <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
          <h3 className="text-[15px] font-bold text-slate-900 dark:text-white">
            Tema Tampilan
          </h3>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Mode gelap otomatis menyesuaikan peta Circle menjadi gelap.
          </p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            {themeOptions.map((opt) => {
              const Icon = opt.icon;
              const selected = themeMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setThemeMode(opt.id)}
                  aria-pressed={selected}
                  className={`h-10 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition ${
                    selected
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Banner Widget SOS / Shortcut Layar Utama */}
        <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-red-200 dark:border-red-900/60">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-red-100 dark:bg-red-950/70 text-red-600 dark:text-red-400 flex items-center justify-center shrink-0">
              <Smartphone className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="text-[15px] font-bold text-slate-900 dark:text-white">
                {isNative ? 'Widget SOS di Layar Utama' : 'Pasang ke Layar Utama (Shortcut SOS)'}
              </h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {isNative
                  ? 'Widget BantuWarga membuat tombol SOS bisa diakses satu ketukan dari layar utama HP Android, tanpa membuka aplikasi lebih dulu.'
                  : isInstalled
                    ? 'Aplikasi terpasang! Tekan lama ikon BantuWarga di layar utama HP Anda dan pilih shortcut "Darurat SOS" untuk langsung memicu hitung mundur 5 detik.'
                    : 'Tambahkan ikon BantuWarga ke layar utama HP Android/iOS untuk akses cepat shortcut "Darurat SOS" kapan saja.'}
              </p>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {isNative ? (
              <button
                type="button"
                onClick={() => setShowHomescreenGuide(true)}
                className="min-h-[44px] px-4 py-2 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Smartphone className="w-4 h-4" />
                Panduan Pasang Widget
              </button>
            ) : isInstallable ? (
              <button
                type="button"
                onClick={() => void install()}
                className="min-h-[44px] px-4 py-2 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Pasang ke Layar Utama
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setShowHomescreenGuide(true)}
                className="min-h-[44px] px-4 py-2 rounded-full bg-red-600 hover:bg-red-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Cara Pasang ke Layar Utama
              </button>
            )}
          </div>
        </div>

        {/* Notifikasi & Lokasi Latar Belakang (khusus Android) */}
        {isNative && (
          <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-start gap-3">
              <span className="w-10 h-10 rounded-xl bg-amber-100 dark:bg-amber-950/70 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                <Bell className="w-5 h-5" />
              </span>
              <div className="flex-1 min-w-0">
                <h3 className="text-[15px] font-bold text-slate-900 dark:text-white">
                  Notifikasi &amp; Lokasi Latar Belakang
                </h3>
                <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Supaya peringatan darurat tetap muncul dan posisi Anda tetap
                  terkirim saat layar mati atau aplikasi ditutup, izinkan
                  notifikasi dan kecualikan BantuWarga dari pembatasan baterai.
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[13px] font-bold text-slate-900 dark:text-white">
                  Izin notifikasi
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Status: {notificationStatusLabel}
                </p>
              </div>
              {notifState !== 'granted' && notifState !== 'unsupported' && (
                <button
                  type="button"
                  onClick={() => void handleEnableNotifications()}
                  className="min-h-[40px] px-3 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold shrink-0 cursor-pointer"
                >
                  Aktifkan
                </button>
              )}
            </div>

            <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 space-y-2">
              <div>
                <p className="text-[13px] font-bold text-slate-900 dark:text-white">
                  Optimasi baterai
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
                  Android bisa menghentikan pembaruan lokasi dan notifikasi saat
                  aplikasi tidak dipakai. Di layar pengaturan baterai, pilih
                  “Tanpa batasan” untuk BantuWarga.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleOpenBatterySettings()}
                className="min-h-[40px] px-3 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-xs font-bold cursor-pointer"
              >
                Buka Pengaturan Baterai
              </button>
            </div>

            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
              Layanan lokasi latar belakang:{' '}
              <strong>{isBackgroundTracking ? 'aktif' : 'belum aktif'}</strong> ·
              Izin lokasi sepanjang waktu:{' '}
              <strong>
                {hasBackgroundPermission ? 'diberikan' : 'belum diberikan'}
              </strong>
              . Aktifkan “Bagikan lokasi 24/7” di bawah agar layanan berjalan.
            </p>
          </div>
        )}

        {/* Getaran */}
        <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 flex items-center justify-center shrink-0">
              <Vibrate className="w-5 h-5" />
            </span>
            <div className="flex-1 min-w-0">
              <h3 className="text-[15px] font-bold text-slate-900 dark:text-white">
                Getaran
              </h3>
              <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Getaran menjadi tanda saat Anda menahan tombol SOS dan saat HP
                mendeteksi benturan. Uji sekarang untuk memastikan HP Anda
                benar-benar bergetar.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleTestVibration}
              className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 dark:bg-slate-100 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Vibrate className="w-4 h-4" />
              Uji Getaran
            </button>
            {vibrationTestedAt !== null && (
              <p
                role="status"
                className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug"
              >
                Getaran dikirim. Bila tidak terasa, periksa setelan
                “Getar saat disentuh” dan pastikan mode senyap tidak mematikan
                getaran.
              </p>
            )}
          </div>
        </div>

        {/* Kontak WhatsApp Darurat (Maks. 7 Kontak) */}
        <div
          id="wa-emergency-contacts-section"
          ref={waSectionRef}
          className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-[15px] font-bold text-slate-900 dark:text-white">
                Kontak WhatsApp Darurat (Maks. 7 Kontak)
              </h3>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Digunakan untuk menu kirim cepat SOS ke WhatsApp saat kondisi
                darurat.
              </p>
            </div>
            <span
              className={`px-2.5 py-1 rounded-lg text-xs font-extrabold shrink-0 ${
                isWaQuotaFull
                  ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200'
              }`}
            >
              {waContacts.length}/{MAX_EMERGENCY_WHATSAPP_CONTACTS} Kontak Terdaftar
            </span>
          </div>

          <form onSubmit={handleWaContactSubmit} className="space-y-2.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="wa-contact-name"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Nama Kontak
                </label>
                <input
                  id="wa-contact-name"
                  type="text"
                  placeholder="Contoh: Ibu Sari"
                  value={waName}
                  onChange={(e) => setWaName(e.target.value)}
                  disabled={isWaQuotaFull && !editingWaId}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm disabled:opacity-60"
                />
              </div>

              <div>
                <label
                  htmlFor="wa-contact-relation"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Hubungan / Label
                </label>
                <input
                  id="wa-contact-relation"
                  type="text"
                  placeholder="Keluarga / Tetangga / Ketua RT"
                  value={waRelation}
                  onChange={(e) => setWaRelation(e.target.value)}
                  disabled={isWaQuotaFull && !editingWaId}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm disabled:opacity-60"
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Label cepat:
              </span>
              {['Keluarga', 'Tetangga', 'Ketua RT', 'Sahabat'].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  disabled={isWaQuotaFull && !editingWaId}
                  onClick={() => setWaRelation(preset)}
                  className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold cursor-pointer transition disabled:opacity-50 ${
                    waRelation === preset
                      ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100'
                      : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                  }`}
                >
                  {preset}
                </button>
              ))}
            </div>

            <div>
              <label
                htmlFor="wa-contact-phone"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Nomor WhatsApp (Indonesia)
              </label>
              <input
                id="wa-contact-phone"
                type="tel"
                placeholder="081234567890 atau +6281234567890"
                value={waPhone}
                onChange={(e) => setWaPhone(e.target.value)}
                disabled={isWaQuotaFull && !editingWaId}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm disabled:opacity-60"
              />
              {waPhone.trim() !== '' && (
                <p
                  className={`mt-1 text-[11px] font-medium ${
                    normalizedPhonePreview
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {normalizedPhonePreview
                    ? `Format wa.me otomatis: https://wa.me/${normalizedPhonePreview}`
                    : 'Masukkan nomor HP Indonesia yang valid (awal 08... atau +628...).'}
                </p>
              )}
            </div>

            {waError && (
              <p className="text-xs font-semibold text-red-600 dark:text-red-400">
                {waError}
              </p>
            )}

            {waSuccess && (
              <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                {waSuccess}
              </p>
            )}

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={isWaQuotaFull && !editingWaId}
                className="flex-1 min-w-[180px] h-10 px-4 rounded-xl bg-green-600 hover:bg-green-700 disabled:bg-slate-300 dark:disabled:bg-slate-800 disabled:text-slate-500 dark:disabled:text-slate-500 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:cursor-not-allowed transition"
              >
                <Plus className="w-4 h-4" />
                {editingWaId
                  ? 'Simpan Perubahan Kontak'
                  : isWaQuotaFull
                    ? 'Batas Maksimal 7 Kontak Tercapai'
                    : 'Tambah Kontak WA'}
              </button>

              {editingWaId && (
                <button
                  type="button"
                  onClick={resetWaForm}
                  className="h-10 px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Batal
                </button>
              )}
            </div>
          </form>

          {waContacts.length > 0 ? (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 pt-1">
              {waContacts.map((contact, idx) => (
                <div
                  key={contact.id}
                  className="py-2.5 flex items-center justify-between gap-2.5"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-bold text-slate-400 dark:text-slate-500">
                        #{idx + 1}
                      </span>
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {contact.name}
                      </p>
                      <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                        {contact.relation}
                      </span>
                    </div>
                    <p className="text-xs font-mono text-slate-600 dark:text-slate-300 mt-0.5">
                      {formatWhatsappDisplayNumber(contact.phoneNumber)} · wa.me/
                      {contact.phoneNumber}
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleStartEditWaContact(contact)}
                      aria-label={`Edit ${contact.name}`}
                      title={`Edit ${contact.name}`}
                      className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteWaContact(contact.id)}
                      aria-label={`Hapus ${contact.name}`}
                      title={`Hapus ${contact.name}`}
                      className="p-2 rounded-lg text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800/60 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl p-3 text-center">
              Belum ada kontak WhatsApp darurat. Tambahkan hingga 7 kontak agar
              bisa mengirim pesan SOS cepat ke WhatsApp.
            </p>
          )}
        </div>

        {/* Template Pesan Siap Kirim (WhatsApp / SMS) — Dipindah dari Tab SOS */}
        <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[15px] font-bold text-slate-900 dark:text-white">
              Template Pesan Siap Kirim (WhatsApp / SMS)
            </h3>
            <button
              type="button"
              onClick={handleCopyTemplate}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              {copiedNotice ? 'Tersalin' : 'Salin'}
            </button>
          </div>

          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Catatan darurat di bawah disimpan otomatis dan disisipkan ke pesan
            WhatsApp/SMS saat SOS aktif.
          </p>

          <div className="mt-2.5">
            <label
              htmlFor="custom-emergency-template-input"
              className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
            >
              Pesan Darurat Kustom
            </label>
            <textarea
              id="custom-emergency-template-input"
              rows={2}
              value={customEmergencyMessage}
              onChange={(e) => setCustomEmergencyMessage(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm"
            />
          </div>

          <pre className="mt-2.5 p-3 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs leading-relaxed font-mono text-slate-800 dark:text-slate-200 whitespace-pre-wrap break-words">
            {messagePreview}
          </pre>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleSaveTemplate()}
              className="px-4 h-10 rounded-full bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-semibold cursor-pointer"
            >
              Simpan Template
            </button>
            <button
              type="button"
              onClick={() =>
                ExternalActionService.sendWhatsAppMessage(
                  emergencyContactPhone,
                  messagePreview,
                )
              }
              className="flex-1 min-w-[110px] h-10 rounded-full bg-green-600 hover:bg-green-700 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <MessageCircle className="w-4 h-4" />
              WhatsApp
            </button>
            <button
              type="button"
              onClick={() =>
                ExternalActionService.sendSmsMessage(
                  emergencyContactPhone,
                  messagePreview,
                )
              }
              className="flex-1 min-w-[90px] h-10 rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <MessageSquare className="w-4 h-4" />
              SMS
            </button>
          </div>

          {templateSavedNotice && (
            <p className="mt-2 text-xs font-semibold text-green-700 dark:text-green-400">
              Template pesan darurat berhasil disimpan.
            </p>
          )}
        </div>

        {/* Digital Medical ID */}
        <div
          className={`p-4 rounded-xl border ${
            isExternalUnlocked
              ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900'
              : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {isExternalUnlocked ? (
              <LockOpen className="w-5 h-5 text-red-600 shrink-0" />
            ) : (
              <Lock className="w-5 h-5 text-green-600 shrink-0" />
            )}
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              {isExternalUnlocked
                ? 'Digital Medical ID TERBUKA (SOS Aktif)'
                : 'Digital Medical ID TERKUNCI (Kondisi Normal)'}
            </h3>
          </div>

          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Dalam kondisi normal, Medical ID bersifat{' '}
            <strong>privat (hanya Anda yang dapat melihat)</strong>. Saat tombol
            SOS ditekan, salinan kartu Medical ID otomatis disematkan pada
            beacon peta darurat dan langsung hilang dari tampilan publik ketika
            Anda menekan &ldquo;Saya Sudah Aman&rdquo;.
          </p>

          <div className="mt-1">
            <ToggleRow
              title="Sertakan Kartu Medical ID di Beacon SOS Aktif"
              checked={userProfile.preferences.shareMedicalIdWithResponders}
              onChange={(v) => {
                void authService.updatePreferences({
                  ...userProfile.preferences,
                  shareMedicalIdWithResponders: v,
                });
                void circleService.syncActiveSosMedicalCard({
                  fullName: medicalFullName.trim() || userProfile.fullName,
                  medicalId: {
                    ...userProfile.medicalId,
                    bloodType: bloodType.trim(),
                    allergies: allergies.trim(),
                    medicalConditions: medicalConditions.trim(),
                    medications: medications.trim(),
                    emergencyContactName: emergencyContactName.trim(),
                    emergencyContactPhone: emergencyContactPhone.trim(),
                    notes: medicalNotes.trim(),
                  },
                  shareMedicalIdWithResponders: v,
                });
              }}
            />
          </div>

          <div className="mt-2 space-y-2.5">
            <div>
              <label
                htmlFor="medical-full-name"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Nama Lengkap (Tampil di Kartu SOS)
              </label>
              <input
                id="medical-full-name"
                type="text"
                placeholder="Nama lengkap Anda"
                value={medicalFullName}
                onChange={(e) => setMedicalFullName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="medical-blood-type"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Golongan Darah
              </label>
              <input
                id="medical-blood-type"
                type="text"
                placeholder="Contoh: O+, A-, AB+"
                value={bloodType}
                onChange={(e) => setBloodType(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm"
              />
              <div className="mt-1.5 flex flex-wrap gap-1.5">
                {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((bt) => (
                  <button
                    key={bt}
                    type="button"
                    onClick={() => setBloodType(bt)}
                    className={`px-2.5 py-1 rounded-md border text-[11px] font-bold cursor-pointer transition ${
                      bloodType.trim().toUpperCase() === bt
                        ? 'bg-red-600 text-white border-red-600'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    {bt}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label
                htmlFor="medical-allergies"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Alergi Obat / Makanan
              </label>
              <input
                id="medical-allergies"
                type="text"
                placeholder="Contoh: Penisilin, Kacang, Udang"
                value={allergies}
                onChange={(e) => setAllergies(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="medical-conditions"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Kondisi Medis Kritis / Riwayat Penyakit
              </label>
              <input
                id="medical-conditions"
                type="text"
                placeholder="Contoh: Asma, Diabetes Tipe 1, Hipertensi"
                value={medicalConditions}
                onChange={(e) => setMedicalConditions(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="medical-medications"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Obat Darurat / Rutin
              </label>
              <input
                id="medical-medications"
                type="text"
                placeholder="Contoh: Inhaler Salbutamol, Insulin"
                value={medications}
                onChange={(e) => setMedications(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label
                  htmlFor="medical-contact-name"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Nama Kontak Darurat
                </label>
                <input
                  id="medical-contact-name"
                  type="text"
                  placeholder="Contoh: Ibu Sari (Keluarga)"
                  value={emergencyContactName}
                  onChange={(e) => setEmergencyContactName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="medical-contact-phone"
                  className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
                >
                  Nomor Kontak Darurat
                </label>
                <input
                  id="medical-contact-phone"
                  type="tel"
                  placeholder="+62812..."
                  value={emergencyContactPhone}
                  onChange={(e) => setEmergencyContactPhone(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="medical-notes"
                className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1"
              >
                Catatan Tambahan untuk Penolong
              </label>
              <textarea
                id="medical-notes"
                rows={2}
                placeholder="Contoh: Simpan obat darurat di saku kanan tas/jaket"
                value={medicalNotes}
                onChange={(e) => setMedicalNotes(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm"
              />
            </div>

            <button
              type="button"
              onClick={() => void handleSaveMedicalId()}
              className="w-full h-11 mt-1 rounded-full bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-sm font-semibold cursor-pointer transition"
            >
              Simpan Digital Medical ID
            </button>

            {savedNotice && (
              <p className="text-xs font-semibold text-green-700 dark:text-green-400 text-center">
                Digital Medical ID berhasil diperbarui.
              </p>
            )}
          </div>
        </div>

        {/* Keanggotaan Circle Aktif & Keluar Circle */}
        <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 flex items-center justify-center shrink-0">
                <Users className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-[15px] font-bold text-slate-900 dark:text-white truncate">
                  Keanggotaan Circle
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                  {activeCircle
                    ? `${activeCircle.name} · Kode ${activeCircle.inviteCode}`
                    : 'Belum tergabung ke Circle mana pun'}
                </p>
              </div>
            </div>
          </div>

          {leaveCircleError && (
            <p
              role="alert"
              className="text-xs font-semibold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-xl px-3 py-2"
            >
              {leaveCircleError}
            </p>
          )}

          {activeCircle ? (
            confirmLeaveCircleId === activeCircle.circleId ? (
              <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 space-y-2.5">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
                  <p className="text-xs font-semibold text-red-900 dark:text-red-200 leading-relaxed">
                    Keluar dari Circle{' '}
                    <strong>{activeCircle.name}</strong>? Lokasi Anda tidak
                    lagi dibagikan ke anggota Circle ini.
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isLeavingCircle}
                    onClick={() =>
                      void handleConfirmLeaveCircle(activeCircle.circleId)
                    }
                    className="flex-1 min-h-[44px] px-4 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-bold cursor-pointer transition"
                  >
                    {isLeavingCircle
                      ? 'Memproses keluar...'
                      : 'Ya, Keluar dari Circle'}
                  </button>
                  <button
                    type="button"
                    disabled={isLeavingCircle}
                    onClick={() => setConfirmLeaveCircleId(null)}
                    className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 text-xs font-semibold cursor-pointer"
                  >
                    Batal
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setLeaveCircleError(null);
                  setConfirmLeaveCircleId(activeCircle.circleId);
                }}
                className="w-full min-h-[44px] px-4 rounded-xl border border-red-200 dark:border-red-900/70 bg-red-50/70 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-950/60 text-red-700 dark:text-red-300 text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition"
              >
                <LogOut className="w-4 h-4" />
                Keluar dari Circle {activeCircle.name}
              </button>
            )
          ) : (
            <div className="space-y-2.5">
              <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/70 border border-dashed border-slate-200 dark:border-slate-700 rounded-xl p-3">
                Anda belum tergabung ke Circle mana pun. Buat Circle baru atau
                gabung menggunakan kode undangan.
              </p>
              {onLeftLastCircle && (
                <button
                  type="button"
                  onClick={onLeftLastCircle}
                  className="w-full min-h-[44px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold cursor-pointer"
                >
                  Buat atau Gabung Circle
                </button>
              )}
            </div>
          )}
        </div>

        {/* Pengaturan Circle, Sensor & Kebijakan */}
        <div className="p-4 bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800">
          <h3 className="text-[15px] font-bold text-slate-900 dark:text-white mb-1">
            Pengaturan Circle, Sensor &amp; Kebijakan
          </h3>

          <ToggleRow
            title="Bagikan Lokasi 24/7 ke Circle"
            checked={userProfile.preferences.shareLocation24x7}
            onChange={(v) =>
              void authService.updatePreferences({
                ...userProfile.preferences,
                shareLocation24x7: v,
              })
            }
          />

          <ToggleRow
            title="Notifikasi SOS Warga Sekitar (Radius 300 m)"
            subtitle="Diulang tiap 2 menit hingga direspons (Buka Medical ID / Direct Me) atau SOS diselesaikan."
            checked={userProfile.preferences.optInCommunity300mAlert}
            onChange={(v) =>
              void authService.updatePreferences({
                ...userProfile.preferences,
                optInCommunity300mAlert: v,
              })
            }
          />

          <ToggleRow
            title="Suara Alert Darurat (300 m)"
            subtitle={
              isAlertMuted
                ? 'Suara alert sedang dibisukan (hanya getar & banner).'
                : 'Bunyikan nada peringatan saat ada warga sekitar butuh bantuan.'
            }
            checked={!isAlertMuted}
            onChange={(enabled) => {
              const nextMuted = !enabled;
              setIsAlertMuted(nextMuted);
              saveAlertSoundMuted(nextMuted);
            }}
          />

          <div className="py-2.5 flex items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 min-w-0">
              {isAlertMuted ? (
                <VolumeX className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
              ) : (
                <Volume2 className="w-4 h-4 text-slate-700 dark:text-slate-300 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <p className="text-sm font-medium text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <Bell className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                  <span>Izin Notifikasi Sistem (300 m)</span>
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 leading-snug">
                  {notifPermission === 'granted'
                    ? 'Aktif — notifikasi SOS sekitar muncul otomatis.'
                    : notifPermission === 'denied'
                      ? 'Diblokir browser — aktifkan melalui pengaturan situs browser Anda.'
                      : notifPermission === 'unsupported'
                        ? 'Browser ini belum mendukung Notification API; alert tetap tampil di peta.'
                        : 'Izinkan agar peringatan SOS 300 m tetap muncul saat aplikasi tidak fokus.'}
                </p>
              </div>
            </div>
            {notifPermission === 'default' && (
              <button
                type="button"
                onClick={() => void handleRequestNotificationPermission()}
                className="min-h-[38px] px-3.5 rounded-full bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-bold shrink-0 cursor-pointer"
              >
                Izinkan
              </button>
            )}
          </div>

          <hr className="border-slate-200 dark:border-slate-800 my-1" />

          <ToggleRow
            title="Deteksi Benturan / Kecelakaan"
            subtitle="Memantau sensor perangkat untuk mengenali benturan berat dan memicu SOS otomatis."
            checked={userProfile.preferences.fallDetectionEnabled}
            onChange={(v) => {
              const next = {
                ...userProfile.preferences,
                fallDetectionEnabled: v,
              };
              void authService.updatePreferences(next);
              fallDetectionService.configure({
                enabled: next.fallDetectionEnabled,
                sensitivityG: next.fallSensitivityG,
              });
              if (v) {
                void fallDetectionService
                  .requestMotionPermissionIfNeeded()
                  .then((ok) => {
                    if (hasDeviceMotionRequestPermission) {
                      setMotionGrantedNotice(
                        ok
                          ? 'Sensor gerak perangkat diaktifkan.'
                          : 'Izin sensor gerak ditolak.',
                      );
                    }
                  });
              }
            }}
          />

          <div className="pt-2 pb-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-slate-800 dark:text-slate-200">
                Tingkat Sensitivitas Benturan
              </span>
              <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-xs font-bold text-slate-900 dark:text-white">
                {selectedImpactPreset.label}
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {IMPACT_SENSITIVITY_PRESETS.map((preset) => {
                const selected = selectedImpactPreset.id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => {
                      const next = {
                        ...userProfile.preferences,
                        fallSensitivityG: preset.thresholdG,
                      };
                      void authService.updatePreferences(next);
                      fallDetectionService.configure({
                        enabled: next.fallDetectionEnabled,
                        sensitivityG: preset.thresholdG,
                      });
                    }}
                    className={`min-h-[44px] px-2.5 py-2 rounded-xl border text-center cursor-pointer transition ${
                      selected
                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 border-slate-900 dark:border-slate-100 shadow-xs'
                        : 'bg-slate-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-700'
                    }`}
                  >
                    <span className="block text-xs font-bold">
                      {preset.label}
                    </span>
                  </button>
                );
              })}
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              {selectedImpactPreset.subtitle}
            </p>

            {/* Indikator Tingkat Benturan 3-Level yang Mudah Dimengerti */}
            <div className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 p-3 space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Indikator Tingkat Benturan
              </p>
              <div className="space-y-1.5">
                {IMPACT_CATEGORIES.map((cat) => (
                  <div
                    key={cat.level}
                    className="flex items-start justify-between gap-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white">
                        {cat.label}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                        {cat.description}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold shrink-0 mt-0.5 ${
                        cat.level === 'keras'
                          ? 'bg-red-100 dark:bg-red-950/70 text-red-700 dark:text-red-300'
                          : cat.level === 'sedang'
                            ? 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                            : 'bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300'
                      }`}
                    >
                      {cat.level === 'keras'
                        ? 'Picu SOS'
                        : cat.level === 'sedang'
                          ? 'Perlu Dicek'
                          : 'Aman'}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {hasDeviceMotionRequestPermission && (
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    void fallDetectionService
                      .requestMotionPermissionIfNeeded()
                      .then((ok) =>
                        setMotionGrantedNotice(
                          ok
                            ? 'Sensor gerak perangkat diaktifkan.'
                            : 'Izin sensor gerak ditolak.',
                        ),
                      );
                  }}
                  className="min-h-[40px] px-4 py-1.5 rounded-full border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                >
                  Izinkan Sensor Gerak Perangkat
                </button>
                {motionGrantedNotice && (
                  <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                    {motionGrantedNotice}
                  </span>
                )}
              </div>
            )}
          </div>

          <hr className="border-slate-200 dark:border-slate-800 my-1" />

          <ToggleRow
            title="Aktifkan Batas Kuota SOS Harian"
            subtitle="Batasi pemicu SOS per hari agar tombol darurat tidak terpicu berulang secara tidak sengaja."
            checked={userProfile.preferences.enforceDailySosQuota}
            onChange={(v) =>
              void authService.updatePreferences({
                ...userProfile.preferences,
                enforceDailySosQuota: v,
              })
            }
          />
        </div>
      </div>

      {/* Modal Panduan Pasang ke Layar Utama (Android/iOS) */}
      {showHomescreenGuide && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setShowHomescreenGuide(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-guide-title"
            className="w-full max-w-sm rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3
                id="pwa-guide-title"
                className="text-base font-bold text-slate-900 dark:text-white"
              >
                {isNative
                  ? 'Pasang Widget SOS di Layar Utama'
                  : 'Pasang Shortcut SOS ke Layar Utama'}
              </h3>
              <button
                type="button"
                aria-label="Tutup panduan"
                onClick={() => setShowHomescreenGuide(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isNative ? (
              <>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Widget dipasang langsung dari layar utama HP Android — tidak
                  perlu membuka browser.
                </p>
                <ol className="text-xs text-slate-700 dark:text-slate-300 space-y-2 list-decimal pl-4 leading-relaxed">
                  {WIDGET_INSTALL_STEPS.map((stepLine) => (
                    <li key={stepLine}>{stepLine}</li>
                  ))}
                </ol>
              </>
            ) : isIOS ? (
              <ol className="text-xs text-slate-700 dark:text-slate-300 space-y-2 list-decimal pl-4 leading-relaxed">
                <li>
                  Ketuk tombol <strong>Bagikan (Share)</strong> di bilah Safari
                  di bagian bawah layar.
                </li>
                <li>
                  Gulir ke bawah lalu pilih{' '}
                  <strong>Tambahkan ke Layar Utama (Add to Home Screen)</strong>
                  .
                </li>
                <li>
                  Setelah terpasang, ketuk ikon <strong>BantuWarga</strong> di
                  layar utama untuk akses cepat tombol <strong>Darurat SOS</strong>.
                </li>
              </ol>
            ) : (
              <ol className="text-xs text-slate-700 dark:text-slate-300 space-y-2 list-decimal pl-4 leading-relaxed">
                <li>
                  Buka menu browser (ikon titik tiga di kanan atas Chrome/Edge).
                </li>
                <li>
                  Pilih <strong>Tambahkan ke Layar Utama / Install App</strong>.
                </li>
                <li>
                  Setelah terpasang, tekan lama ikon <strong>BantuWarga</strong>{' '}
                  di homescreen untuk mengakses shortcut cepat{' '}
                  <strong>Darurat SOS</strong>.
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowHomescreenGuide(false)}
              className="w-full h-10 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-xs font-semibold cursor-pointer"
            >
              Mengerti
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
