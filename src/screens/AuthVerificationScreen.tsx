import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, Image as ImageIcon, Lock, ShieldCheck } from 'lucide-react';
import {
  authService,
  hasFirebaseGoogleConfig,
} from '../services/authService';
import { readResizedAvatarDataUrl } from '../utils/imageFile';

interface AuthVerificationScreenProps {
  onAuthenticated: () => void;
}

function GoogleLogo() {
  return (
    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

function formatGoogleAuthError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('auth/popup-blocked')) {
    return 'Popup login Google diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.';
  }
  if (msg.includes('auth/popup-closed-by-user') || msg.includes('auth/cancelled-popup-request')) {
    return 'Login Google dibatalkan sebelum selesai. Silakan coba lagi.';
  }
  if (msg.includes('auth/unauthorized-domain')) {
    return 'Domain pratinjau ini belum masuk Authorized Domains di Firebase Auth.';
  }
  return `Gagal masuk dengan Google: ${msg}`;
}

export function AuthVerificationScreen({
  onAuthenticated,
}: AuthVerificationScreenProps) {
  const firebaseReady = hasFirebaseGoogleConfig();
  const [fullName, setFullName] = useState('');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [email, setEmail] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [avatarPath, setAvatarPath] = useState<string | undefined>(undefined);
  const [otpRequested, setOtpRequested] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const initials =
    fullName.trim().length > 0 ? fullName.trim()[0].toUpperCase() : 'B';

  const handlePhotoSelected = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await readResizedAvatarDataUrl(file);
      setAvatarPath(dataUrl);
      setErrorText(null);
    } catch {
      setErrorText('Tidak dapat memuat foto profil yang dipilih.');
    }
  };

  const handleGoogleSignInClick = async () => {
    setErrorText(null);
    setIsLoading(true);
    try {
      await authService.signInWithFirebaseGoogle();
      onAuthenticated();
    } catch (err) {
      setErrorText(formatGoogleAuthError(err));
      setIsLoading(false);
    }
  };

  const handleRequestOtp = async (e: FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorText(null);
    try {
      await authService.requestOtp({ phoneNumber, email });
      setOtpRequested(true);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : String(err));
    } finally {
      setIsLoading(false);
    }
  };

  const handleVerifyAndSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorText(null);
    try {
      await authService.verifyOtpAndSignIn({
        fullName,
        phoneNumber,
        email,
        otpCode,
        avatarPath,
      });
      onAuthenticated();
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : String(err));
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6 transition-colors">
      <div className="w-full max-w-[440px] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-xs space-y-5">
        <div>
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-7 h-7 text-red-600 shrink-0" />
            <h1 className="text-[22px] font-bold text-slate-900 dark:text-white tracking-tight">
              BantuWarga
            </h1>
          </div>

          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            Aplikasi keselamatan pribadi, Circle 24/7, dan respons SOS darurat
            secara real-time.
          </p>
        </div>

        {firebaseReady ? (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-slate-200 dark:border-slate-700 flex items-start gap-2.5">
              <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                Masuk menggunakan akun Google Anda untuk menyinkronkan profil,
                Digital Medical ID, daftar kontak WhatsApp darurat, dan Circle
                secara real-time melalui Cloud Firestore.
              </p>
            </div>

            {errorText && (
              <p
                role="alert"
                className="text-[13px] text-red-600 dark:text-red-400 font-medium bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 rounded-xl px-3 py-2.5"
              >
                {errorText}
              </p>
            )}

            <button
              type="button"
              disabled={isLoading}
              onClick={() => void handleGoogleSignInClick()}
              className="w-full h-12 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700/80 text-slate-800 dark:text-slate-100 text-sm font-bold inline-flex items-center justify-center gap-2.5 cursor-pointer transition disabled:opacity-60 shadow-xs"
            >
              {isLoading ? (
                <span className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
              ) : (
                <>
                  <GoogleLogo />
                  Masuk dengan Google
                </>
              )}
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
              Mode pengembangan lokal: variabel environment{' '}
              <code>VITE_FIREBASE_*</code> belum diisi, sehingga aplikasi
              berjalan lokal menggunakan penyimpanan browser tanpa crash.
            </div>

            <div className="flex flex-col items-center">
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="w-[84px] h-[84px] rounded-full bg-slate-200 dark:bg-slate-800 flex items-center justify-center overflow-hidden cursor-pointer hover:ring-2 hover:ring-slate-400 dark:hover:ring-slate-600 transition"
                title="Pilih Foto Profil"
              >
                {avatarPath ? (
                  <img
                    src={avatarPath}
                    alt="Avatar"
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <span className="text-[26px] font-extrabold text-slate-900 dark:text-white">
                    {initials}
                  </span>
                )}
              </button>

              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                onChange={handlePhotoSelected}
                className="hidden"
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="user"
                onChange={handlePhotoSelected}
                className="hidden"
              />

              <div className="mt-2.5 flex items-center justify-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => galleryInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <ImageIcon className="w-4 h-4" />
                  Upload Foto
                </button>
                <button
                  type="button"
                  onClick={() => cameraInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  Kamera
                </button>
              </div>
            </div>

            <form
              onSubmit={otpRequested ? handleVerifyAndSignIn : handleRequestOtp}
              className="space-y-3"
            >
              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Nama Lengkap
                </label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Raka Pratama"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Nomor Telepon Aktif
                </label>
                <input
                  type="tel"
                  placeholder="+62812..."
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Alamat Email
                </label>
                <input
                  type="email"
                  required
                  placeholder="nama@email.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm"
                />
              </div>

              {otpRequested && (
                <div>
                  <label className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                    Kode Verifikasi Lokal (min. 4 digit)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm"
                  />
                </div>
              )}

              {errorText && (
                <p className="text-[13px] text-red-600 dark:text-red-400 font-medium">
                  {errorText}
                </p>
              )}

              <button
                type="submit"
                disabled={isLoading}
                className="w-full h-12 mt-2 rounded-xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 text-sm font-semibold hover:bg-slate-800 dark:hover:bg-white disabled:opacity-60 flex items-center justify-center cursor-pointer transition"
              >
                {isLoading ? (
                  <span className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                ) : otpRequested ? (
                  'Masuk ke Mode Lokal'
                ) : (
                  'Lanjutkan Mode Lokal'
                )}
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
