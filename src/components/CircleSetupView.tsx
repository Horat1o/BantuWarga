import { useState, type FormEvent } from 'react';
import { Plus, UserPlus, Users } from 'lucide-react';
import type { TrustedCircleGroup } from '../models/userProfile';
import { authService } from '../services/authService';
import { circleService } from '../services/groupRealtimeService';

interface CircleSetupViewProps {
  onCircleReady: (circle: TrustedCircleGroup) => void;
}

export function CircleSetupView({ onCircleReady }: CircleSetupViewProps) {
  const [inviteCode, setInviteCode] = useState('');
  const [circleName, setCircleName] = useState('');
  const [busyMode, setBusyMode] = useState<'join' | 'create' | null>(null);
  const [errorText, setErrorText] = useState<string | null>(null);

  const handleJoin = async (e: FormEvent) => {
    e.preventDefault();
    if (inviteCode.trim() === '') return;
    setErrorText(null);
    setBusyMode('join');
    try {
      const joined = await authService.joinCircleByCode(inviteCode);
      circleService.setActiveGroupId(joined.circleId);
      setInviteCode('');
      onCircleReady(joined);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyMode(null);
    }
  };

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (circleName.trim() === '') return;
    setErrorText(null);
    setBusyMode('create');
    try {
      const created = await authService.createCircle(circleName);
      circleService.setActiveGroupId(created.circleId);
      setCircleName('');
      onCircleReady(created);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyMode(null);
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-slate-50 dark:bg-slate-950 px-4 pt-6 pb-8 flex items-center justify-center">
      <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-6 shadow-sm space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-2xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 flex items-center justify-center shrink-0">
            <Users className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900 dark:text-white tracking-tight">
              Gabung atau Buat Circle
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Anda saat ini belum tergabung di Circle mana pun. Masuk dengan kode
              undangan keluarga/kerabat atau buat Circle baru.
            </p>
          </div>
        </div>

        {errorText && (
          <p
            role="alert"
            className="text-xs font-semibold text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900 rounded-xl px-3 py-2.5"
          >
            {errorText}
          </p>
        )}

        <form onSubmit={(e) => void handleJoin(e)} className="space-y-2.5">
          <label
            htmlFor="setup-join-code"
            className="block text-xs font-bold text-slate-700 dark:text-slate-200"
          >
            Gabung via Kode Undangan
          </label>
          <div className="flex gap-2">
            <input
              id="setup-join-code"
              type="text"
              placeholder="Contoh: BW-4821KW"
              value={inviteCode}
              onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
              className="flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm font-mono uppercase"
            />
            <button
              type="submit"
              disabled={busyMode !== null || inviteCode.trim().length < 4}
              className="min-h-[44px] px-4 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white disabled:opacity-50 text-white dark:text-slate-900 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition"
            >
              <UserPlus className="w-4 h-4" />
              {busyMode === 'join' ? 'Memproses...' : 'Gabung'}
            </button>
          </div>
        </form>

        <div className="relative flex items-center">
          <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
          <span className="mx-3 text-[11px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
            atau
          </span>
          <div className="flex-grow border-t border-slate-200 dark:border-slate-800" />
        </div>

        <form onSubmit={(e) => void handleCreate(e)} className="space-y-2.5">
          <label
            htmlFor="setup-create-circle"
            className="block text-xs font-bold text-slate-700 dark:text-slate-200"
          >
            Buat Circle Baru
          </label>
          <div className="flex gap-2">
            <input
              id="setup-create-circle"
              type="text"
              placeholder="Contoh: Keluarga Bandung"
              value={circleName}
              onChange={(e) => setCircleName(e.target.value)}
              className="flex-1 min-w-0 px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 text-sm"
            />
            <button
              type="submit"
              disabled={busyMode !== null || circleName.trim() === ''}
              className="min-h-[44px] px-4 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 disabled:opacity-50 text-slate-900 dark:text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition"
            >
              <Plus className="w-4 h-4" />
              {busyMode === 'create' ? 'Membuat...' : 'Buat Circle'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
