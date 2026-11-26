import { useRef, useState, type ChangeEvent } from 'react';
import {
  Activity,
  Camera,
  Lock,
  LockOpen,
  LogOut,
} from 'lucide-react';
import { isIncidentActive, type EmergencyIncident } from '../models/emergencyIncident';
import { canExternalResponderAccess } from '../models/medicalId';
import type { UserProfile } from '../models/userProfile';
import { authService } from '../services/authService';
import { fallDetectionService } from '../services/fallDetectionService';
import { circleService } from '../services/groupRealtimeService';
import { readResizedAvatarDataUrl } from '../utils/imageFile';

interface ProfileMedicalIdScreenProps {
  userProfile: UserProfile;
  activeIncident: EmergencyIncident | null;
  onSimulateFallSos: () => void;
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
        <p className="text-sm font-medium text-slate-900">{title}</p>
        {subtitle && (
          <p className="text-xs text-slate-500 mt-0.5 leading-snug">
            {subtitle}
          </p>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors cursor-pointer ${
          checked ? 'bg-slate-900' : 'bg-slate-300'
        }`}
      >
        <span
          className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-xs transform transition-transform ${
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
  onSimulateFallSos,
}: ProfileMedicalIdScreenProps) {
  const med = userProfile.medicalId;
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
  const [savedNotice, setSavedNotice] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const isSosActive = isIncidentActive(activeIncident);
  const isExternalUnlocked =
    canExternalResponderAccess(isSosActive) &&
    userProfile.preferences.shareMedicalIdWithResponders;

  const activeCircle =
    userProfile.circles.find(
      (c) => c.circleId === userProfile.activeCircleId,
    ) ?? userProfile.circles[0];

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

  const handleSaveMedicalId = async () => {
    await authService.updateMedicalId({
      ...userProfile.medicalId,
      bloodType: bloodType.trim(),
      allergies: allergies.trim(),
      medicalConditions: medicalConditions.trim(),
      medications: medications.trim(),
      emergencyContactName: emergencyContactName.trim(),
      emergencyContactPhone: emergencyContactPhone.trim(),
    });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  const initial =
    userProfile.fullName.trim().length > 0
      ? userProfile.fullName.trim()[0].toUpperCase()
      : 'B';

  return (
    <div className="h-full overflow-y-auto bg-slate-50 px-4 pt-4 pb-8">
      <div className="max-w-2xl mx-auto space-y-4">
        <div className="p-4 bg-white rounded-xl border border-slate-200 flex items-center gap-3.5">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="w-[60px] h-[60px] rounded-full bg-slate-900 text-white flex items-center justify-center overflow-hidden shrink-0 cursor-pointer"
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
            <h2 className="text-[17px] font-bold text-slate-900 truncate">
              {userProfile.fullName}
            </h2>
            <p className="text-xs text-slate-600 truncate mt-0.5">
              {userProfile.phoneNumber} · {userProfile.email}
            </p>
            {activeCircle && (
              <p className="text-xs font-semibold text-slate-900 mt-1">
                Circle: {activeCircle.name} · Kode {activeCircle.inviteCode}
              </p>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="Ubah Foto Profil"
              className="p-2 rounded-lg text-slate-600 hover:bg-slate-100 cursor-pointer"
            >
              <Camera className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => void authService.signOut()}
              title="Keluar Akun"
              className="p-2 rounded-lg text-slate-600 hover:bg-red-50 hover:text-red-600 cursor-pointer"
            >
              <LogOut className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div
          className={`p-4 rounded-xl border ${
            isExternalUnlocked
              ? 'bg-red-50 border-red-200'
              : 'bg-white border-slate-200'
          }`}
        >
          <div className="flex items-center gap-2">
            {isExternalUnlocked ? (
              <LockOpen className="w-5 h-5 text-red-600 shrink-0" />
            ) : (
              <Lock className="w-5 h-5 text-green-600 shrink-0" />
            )}
            <h3 className="text-sm font-bold text-slate-900">
              {isExternalUnlocked
                ? 'Digital Medical ID TERBUKA (SOS Aktif)'
                : 'Digital Medical ID TERKUNCI (Kondisi Normal)'}
            </h3>
          </div>

          <p className="mt-1.5 text-xs text-slate-600">
            Data medis hanya terbuka bagi responder darurat saat SOS aktif dan
            izin tampil aktif.
          </p>

          <div className="mt-1">
            <ToggleRow
              title="Tampilkan ke Responder Saat SOS Aktif"
              checked={userProfile.preferences.shareMedicalIdWithResponders}
              onChange={(v) =>
                void authService.updatePreferences({
                  ...userProfile.preferences,
                  shareMedicalIdWithResponders: v,
                })
              }
            />
          </div>

          <div className="mt-2 space-y-2.5">
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Golongan Darah
              </label>
              <input
                type="text"
                value={bloodType}
                onChange={(e) => setBloodType(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Alergi
              </label>
              <input
                type="text"
                value={allergies}
                onChange={(e) => setAllergies(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Riwayat Penyakit
              </label>
              <input
                type="text"
                value={medicalConditions}
                onChange={(e) => setMedicalConditions(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Obat Darurat / Rutin
              </label>
              <input
                type="text"
                value={medications}
                onChange={(e) => setMedications(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Nama Kontak Darurat
              </label>
              <input
                type="text"
                value={emergencyContactName}
                onChange={(e) => setEmergencyContactName(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Telepon Kontak Darurat
              </label>
              <input
                type="text"
                value={emergencyContactPhone}
                onChange={(e) => setEmergencyContactPhone(e.target.value)}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
              />
            </div>

            <button
              type="button"
              onClick={() => void handleSaveMedicalId()}
              className="w-full h-11 mt-1 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer transition"
            >
              Simpan Digital Medical ID
            </button>

            {savedNotice && (
              <p className="text-xs font-semibold text-green-700 text-center">
                Digital Medical ID berhasil diperbarui.
              </p>
            )}
          </div>
        </div>

        <div className="p-4 bg-white rounded-xl border border-slate-200">
          <h3 className="text-[15px] font-bold text-slate-900 mb-1">
            Pengaturan Circle, Sensor & Kebijakan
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
            title="Opt-In Notifikasi Warga Sekitar (300 m)"
            subtitle="Diulang tiap 2 menit hingga Ignore/Direct Me/Resolve"
            checked={userProfile.preferences.optInCommunity300mAlert}
            onChange={(v) =>
              void authService.updatePreferences({
                ...userProfile.preferences,
                optInCommunity300mAlert: v,
              })
            }
          />

          <ToggleRow
            title="Deteksi Benturan / Jatuh Keras"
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
            }}
          />

          <div className="pt-2 pb-3">
            <div className="flex items-center justify-between text-[13px] text-slate-800 mb-1.5">
              <span>
                Sensitivitas Akselerometer:{' '}
                <strong>
                  {userProfile.preferences.fallSensitivityG.toFixed(1)} G
                </strong>
              </span>
            </div>
            <input
              type="range"
              min={1.8}
              max={4.5}
              step={0.3}
              value={userProfile.preferences.fallSensitivityG}
              onChange={(e) => {
                const value = parseFloat(e.target.value);
                const next = {
                  ...userProfile.preferences,
                  fallSensitivityG: value,
                };
                void authService.updatePreferences(next);
                fallDetectionService.configure({
                  enabled: next.fallDetectionEnabled,
                  sensitivityG: value,
                });
              }}
              className="w-full accent-slate-900 cursor-pointer"
            />
            <button
              type="button"
              onClick={onSimulateFallSos}
              className="mt-2.5 px-4 py-2 rounded-full border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-800 inline-flex items-center gap-2 cursor-pointer"
            >
              <Activity className="w-4 h-4" />
              Uji Pemicu Benturan (Emulator Test)
            </button>
          </div>

          <hr className="border-slate-200 my-1" />

          <ToggleRow
            title="Aktifkan Batas Kuota SOS Harian"
            subtitle="Kebijakan belum dikunci (default nonaktif untuk pengujian & diskusi juri)."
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
    </div>
  );
}
