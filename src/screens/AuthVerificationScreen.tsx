import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { Camera, Image as ImageIcon, ShieldCheck } from 'lucide-react';
import { authService } from '../services/authService';
import { readResizedAvatarDataUrl } from '../utils/imageFile';

interface AuthVerificationScreenProps {
  onAuthenticated: () => void;
}

export function AuthVerificationScreen({
  onAuthenticated,
}: AuthVerificationScreenProps) {
  const [fullName, setFullName] = useState('Raka Pratama');
  const [phoneNumber, setPhoneNumber] = useState('+6281223456789');
  const [email, setEmail] = useState('raka.pratama@bantuwarga.id');
  const [otpCode, setOtpCode] = useState('123456');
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

  const handleRequestOtp = async (e: FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setErrorText(null);
    try {
      await authService.requestOtp({ phoneNumber, email });
      setOtpRequested(true);
    } catch (err) {
      setErrorText(
        `Gagal mengirim OTP simulasi: ${err instanceof Error ? err.message : String(err)}`,
      );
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
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
      <div className="w-full max-w-[440px] bg-white rounded-2xl border border-slate-200 p-6 shadow-xs">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-7 h-7 text-red-600 shrink-0" />
          <h1 className="text-[22px] font-bold text-slate-900 tracking-tight">
            BantuWarga
          </h1>
        </div>

        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          Unggah foto profil serta verifikasi nomor telepon dan email untuk
          terhubung dengan Circle Anda.
        </p>

        <div className="mt-5 flex flex-col items-center">
          <button
            type="button"
            onClick={() => galleryInputRef.current?.click()}
            className="w-[88px] h-[88px] rounded-full bg-slate-200 flex items-center justify-center overflow-hidden cursor-pointer hover:ring-2 hover:ring-slate-400 transition"
            title="Pilih Foto Profil"
          >
            {avatarPath ? (
              <img
                src={avatarPath}
                alt="Avatar"
                className="w-full h-full object-cover"
              />
            ) : (
              <span className="text-[28px] font-extrabold text-slate-900">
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
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              <ImageIcon className="w-4 h-4" />
              Upload Foto
            </button>
            <button
              type="button"
              onClick={() => cameraInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer"
            >
              <Camera className="w-4 h-4" />
              Kamera
            </button>
          </div>
        </div>

        <form
          onSubmit={otpRequested ? handleVerifyAndSignIn : handleRequestOtp}
          className="mt-5 space-y-3"
        >
          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Nama Lengkap
            </label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Nomor Telepon Aktif
            </label>
            <input
              type="tel"
              value={phoneNumber}
              placeholder="+62812..."
              onChange={(e) => setPhoneNumber(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600 mb-1">
              Alamat Email
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          {otpRequested && (
            <div>
              <label className="block text-xs font-medium text-slate-600 mb-1">
                Kode OTP Simulasi (Telepon & Email)
              </label>
              <input
                type="text"
                inputMode="numeric"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900"
              />
              <p className="mt-1 text-xs text-slate-500">
                Gunakan kode uji: 123456
              </p>
            </div>
          )}

          {errorText && (
            <p className="text-[13px] text-red-600 font-medium">{errorText}</p>
          )}

          <button
            type="submit"
            disabled={isLoading}
            className="w-full h-12 mt-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60 flex items-center justify-center cursor-pointer transition"
          >
            {isLoading ? (
              <span className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : otpRequested ? (
              'Verifikasi & Masuk ke Circle'
            ) : (
              'Kirim Kode OTP Simulasi'
            )}
          </button>
        </form>
      </div>
    </div>
  );
}
