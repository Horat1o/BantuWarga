import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  FastForward,
  MessageCircle,
  RotateCcw,
  Settings,
  Users,
} from 'lucide-react';
import { useEmergencyWhatsappContacts } from '../hooks/useEmergencyWhatsappContacts';
import type { EmergencyIncident } from '../models/emergencyIncident';
import type { UserProfile } from '../models/userProfile';
import { ExternalActionService } from '../services/externalActionService';
import {
  MAX_EMERGENCY_WHATSAPP_CONTACTS,
  formatWhatsappDisplayNumber,
  pickNextUnsentContact,
  type EmergencyWhatsappContact,
} from '../utils/whatsappContacts';

interface WhatsappSosSenderPanelProps {
  userProfile: UserProfile;
  activeIncident: EmergencyIncident | null;
  latitude: number;
  longitude: number;
  onOpenWhatsappSettings: () => void;
  title?: string;
}

const SESSION_SENT_KEY_PREFIX = 'bantuwarga_wa_sent_';

function loadSentSet(sessionKey: string): string[] {
  try {
    const raw = sessionStorage.getItem(sessionKey);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === 'string')
      : [];
  } catch {
    return [];
  }
}

function saveSentSet(sessionKey: string, ids: string[]): void {
  try {
    sessionStorage.setItem(sessionKey, JSON.stringify(ids));
  } catch {
    // Abaikan jika sessionStorage tidak tersedia.
  }
}

export function WhatsappSosSenderPanel({
  userProfile,
  activeIncident,
  latitude,
  longitude,
  onOpenWhatsappSettings,
  title = 'Kirim SOS ke WhatsApp Darurat',
}: WhatsappSosSenderPanelProps) {
  const contacts = useEmergencyWhatsappContacts();
  const sessionKey = `${SESSION_SENT_KEY_PREFIX}${activeIncident?.incidentId ?? 'manual'}`;

  const [sentIds, setSentIds] = useState<string[]>(() => loadSentSet(sessionKey));

  const sentSet = useMemo(() => new Set(sentIds), [sentIds]);

  const emergencyMessage = useMemo(
    () =>
      ExternalActionService.buildEmergencyMessageTemplate({
        senderName: userProfile.fullName,
        latitude,
        longitude,
        activeIncident,
        medicalId: userProfile.medicalId,
        allowResponderAccess:
          userProfile.preferences.shareMedicalIdWithResponders,
        customNote: userProfile.preferences.customEmergencyMessage,
      }),
    [
      activeIncident,
      latitude,
      longitude,
      userProfile.fullName,
      userProfile.medicalId,
      userProfile.preferences.customEmergencyMessage,
      userProfile.preferences.shareMedicalIdWithResponders,
    ],
  );

  const nextUnsent = useMemo(
    () => pickNextUnsentContact(contacts, sentSet),
    [contacts, sentSet],
  );

  const sentCount = useMemo(
    () => contacts.filter((c) => sentSet.has(c.id)).length,
    [contacts, sentSet],
  );

  const markSentAndLaunch = (contact: EmergencyWhatsappContact) => {
    ExternalActionService.sendWhatsAppMessage(
      contact.phoneNumber,
      emergencyMessage,
    );
    setSentIds((prev) => {
      if (prev.includes(contact.id)) return prev;
      const updated = [...prev, contact.id];
      saveSentSet(sessionKey, updated);
      return updated;
    });
  };

  const handleSendNext = () => {
    if (nextUnsent) {
      markSentAndLaunch(nextUnsent);
      return;
    }
    if (contacts.length > 0) {
      // Jika semua sudah terkirim, ulangi dari kontak pertama
      const first = contacts[0];
      ExternalActionService.sendWhatsAppMessage(
        first.phoneNumber,
        emergencyMessage,
      );
      const resetIds = [first.id];
      setSentIds(resetIds);
      saveSentSet(sessionKey, resetIds);
    }
  };

  const handleResetSentStatus = () => {
    setSentIds([]);
    saveSentSet(sessionKey, []);
  };

  return (
    <div className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="w-9 h-9 rounded-xl bg-green-100 dark:bg-green-950/70 text-green-700 dark:text-green-400 flex items-center justify-center shrink-0">
            <MessageCircle className="w-5 h-5" />
          </span>
          <div className="min-w-0">
            <h3 className="text-[15px] font-extrabold text-slate-900 dark:text-white leading-tight">
              {title}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {contacts.length > 0
                ? `${sentCount}/${contacts.length} kontak terkirim (maks. ${MAX_EMERGENCY_WHATSAPP_CONTACTS})`
                : 'Kirim pesan SOS lengkap dengan koordinat GPS & info medis'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onOpenWhatsappSettings}
          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 inline-flex items-center gap-1 shrink-0 cursor-pointer"
        >
          <Settings className="w-3.5 h-3.5" />
          Kelola
        </button>
      </div>

      {contacts.length === 0 ? (
        <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/70 border border-dashed border-slate-300 dark:border-slate-700 text-center space-y-2.5">
          <div className="flex justify-center text-slate-400 dark:text-slate-500">
            <Users className="w-6 h-6" />
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
            Belum ada kontak WhatsApp darurat yang disimpan. Tambahkan hingga 7
            kontak terpercaya (keluarga, tetangga, atau Ketua RT) untuk kirim
            cepat saat darurat.
          </p>
          <button
            type="button"
            onClick={onOpenWhatsappSettings}
            className="w-full h-10 rounded-xl bg-slate-900 dark:bg-slate-100 hover:bg-slate-800 dark:hover:bg-white text-white dark:text-slate-900 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition"
          >
            <Settings className="w-4 h-4" />
            Atur Kontak WA Darurat di Setting
          </button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleSendNext}
              className="flex-1 min-w-[200px] h-11 px-4 rounded-xl bg-green-600 hover:bg-green-700 active:scale-[0.99] text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer transition"
            >
              <FastForward className="w-4 h-4 shrink-0" />
              {nextUnsent
                ? `Kirim Beruntun / Berikutnya (${nextUnsent.name})`
                : 'Semua Terkirim · Kirim Ulang Berikutnya'}
            </button>

            {sentCount > 0 && (
              <button
                type="button"
                onClick={handleResetSentStatus}
                title="Reset status terkirim"
                aria-label="Reset status terkirim"
                className="h-11 px-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            )}
          </div>

          <div className="space-y-2.5">
            {contacts.map((contact) => {
              const isSent = sentSet.has(contact.id);
              return (
                <div
                  key={contact.id}
                  className={`p-3 rounded-xl border transition ${
                    isSent
                      ? 'bg-emerald-50/70 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900'
                      : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {contact.name}
                        </p>
                        <span className="px-2 py-0.5 rounded-md bg-slate-200/80 dark:bg-slate-700 text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                          {contact.relation}
                        </span>
                      </div>
                      <p className="text-xs font-mono text-slate-600 dark:text-slate-300 mt-0.5">
                        {formatWhatsappDisplayNumber(contact.phoneNumber)}
                      </p>
                    </div>

                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-bold inline-flex items-center gap-1 shrink-0 ${
                        isSent
                          ? 'bg-emerald-100 dark:bg-emerald-900/70 text-emerald-800 dark:text-emerald-200'
                          : 'bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300'
                      }`}
                    >
                      {isSent && <CheckCircle2 className="w-3 h-3" />}
                      {isSent ? 'Terkirim' : 'Belum Dikirim'}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => markSentAndLaunch(contact)}
                    className={`mt-2.5 w-full h-11 rounded-xl text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer transition ${
                      isSent
                        ? 'bg-emerald-700 hover:bg-emerald-800 text-white'
                        : 'bg-green-600 hover:bg-green-700 text-white'
                    }`}
                  >
                    <MessageCircle className="w-4 h-4" />
                    Kirim SOS ke WA
                  </button>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
