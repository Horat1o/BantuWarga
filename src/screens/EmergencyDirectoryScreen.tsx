import { useState } from 'react';
import {
  AlertOctagon,
  Copy,
  MessageCircle,
  MessageSquare,
  Phone,
} from 'lucide-react';
import {
  BANDUNG_EMERGENCY_CONTACTS,
  EMERGENCY_CATEGORY_LABELS,
  EmergencyCategory,
} from '../models/bandungEmergencyContact';
import { isIncidentActive, type EmergencyIncident } from '../models/emergencyIncident';
import type { UserProfile } from '../models/userProfile';
import { ExternalActionService } from '../services/externalActionService';

interface EmergencyDirectoryScreenProps {
  userProfile: UserProfile;
  activeIncident: EmergencyIncident | null;
  currentLatitude: number;
  currentLongitude: number;
  onTriggerOneTapSos: () => void;
}

export function EmergencyDirectoryScreen({
  userProfile,
  activeIncident,
  currentLatitude,
  currentLongitude,
  onTriggerOneTapSos,
}: EmergencyDirectoryScreenProps) {
  const [selectedCategory, setSelectedCategory] = useState<EmergencyCategory | null>(
    null,
  );
  const [copiedNotice, setCopiedNotice] = useState(false);

  const contacts = BANDUNG_EMERGENCY_CONTACTS.filter((c) => {
    if (selectedCategory === null) return true;
    return c.category === selectedCategory;
  });

  const isSosActive = isIncidentActive(activeIncident);

  const template = ExternalActionService.buildEmergencyMessageTemplate({
    senderName: userProfile.fullName,
    latitude: currentLatitude,
    longitude: currentLongitude,
    activeIncident,
    medicalId: userProfile.medicalId,
    allowResponderAccess: userProfile.preferences.shareMedicalIdWithResponders,
  });

  const emergencyPhone = userProfile.medicalId.emergencyContactPhone;

  const handleCopyTemplate = async () => {
    try {
      await navigator.clipboard.writeText(template);
      setCopiedNotice(true);
      window.setTimeout(() => setCopiedNotice(false), 2000);
    } catch {
      // Abaikan jika clipboard tidak diizinkan.
    }
  };

  return (
    <div className="h-full overflow-y-auto bg-slate-50 px-4 pt-4 pb-8">
      <div className="max-w-2xl mx-auto space-y-3.5">
        <div className="p-5 bg-white rounded-2xl border border-red-200">
          <h2 className="text-lg font-extrabold text-slate-900">
            Pusat Darurat SOS
          </h2>
          <p className="mt-1.5 text-xs text-slate-600">
            Posisi Anda: {currentLatitude.toFixed(5)},{' '}
            {currentLongitude.toFixed(5)}
          </p>
          <button
            type="button"
            onClick={onTriggerOneTapSos}
            className="mt-3.5 w-full h-[60px] rounded-[14px] bg-red-600 hover:bg-red-700 text-white font-extrabold text-[15px] flex items-center justify-center gap-2.5 cursor-pointer transition"
          >
            <AlertOctagon className="w-6 h-6" />
            {isSosActive
              ? 'BUKA PANEL SOS AKTIF'
              : 'ONE-TAP SOS (COUNTDOWN 10 DETIK)'}
          </button>
        </div>

        <div className="p-4 rounded-[14px] bg-slate-900 text-white flex items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-extrabold">
              Panggilan Polisi Darurat 110
            </h3>
            <p className="mt-1 text-xs text-white/70">
              Tersambung ke layanan darurat 24 jam terdekat.
            </p>
          </div>
          <button
            type="button"
            onClick={() => ExternalActionService.callNumber('110')}
            className="px-4 py-2.5 rounded-full bg-red-600 hover:bg-red-700 text-white text-sm font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <Phone className="w-4 h-4" />
            110
          </button>
        </div>

        <div className="p-4 bg-white rounded-xl border border-slate-200">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-[15px] font-bold text-slate-900">
              Template Pesan Siap Kirim (WhatsApp / SMS)
            </h3>
            <button
              type="button"
              onClick={handleCopyTemplate}
              className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              {copiedNotice ? 'Tersalin' : 'Salin'}
            </button>
          </div>

          <pre className="mt-2 p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs leading-relaxed font-mono text-slate-800 whitespace-pre-wrap break-words">
            {template}
          </pre>

          <div className="mt-3 grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() =>
                ExternalActionService.sendWhatsAppMessage(
                  emergencyPhone,
                  template,
                )
              }
              className="h-10 rounded-full bg-green-600 hover:bg-green-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <MessageCircle className="w-4 h-4" />
              WhatsApp
            </button>
            <button
              type="button"
              onClick={() =>
                ExternalActionService.sendSmsMessage(emergencyPhone, template)
              }
              className="h-10 rounded-full border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <MessageSquare className="w-4 h-4" />
              SMS
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => setSelectedCategory(null)}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border cursor-pointer transition ${
              selectedCategory === null
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
          >
            Semua
          </button>
          {Object.values(EmergencyCategory).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap border cursor-pointer transition ${
                selectedCategory === cat
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
              }`}
            >
              {EMERGENCY_CATEGORY_LABELS[cat]}
            </button>
          ))}
        </div>

        <div className="space-y-2.5">
          {contacts.map((contact) => (
            <div
              key={contact.id}
              className="p-4 bg-white rounded-xl border border-slate-200 flex items-center justify-between gap-3"
            >
              <div className="min-w-0">
                <h4 className="font-bold text-sm text-slate-900">
                  {contact.name}
                </h4>
                <p className="mt-0.5 text-xs text-slate-600">
                  {contact.coverageArea}
                </p>
                <p className="text-xs text-slate-500">{contact.address}</p>
              </div>
              <button
                type="button"
                onClick={() =>
                  ExternalActionService.callNumber(contact.phoneNumber)
                }
                className="px-3.5 py-2 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-900 text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Phone className="w-4 h-4" />
                {contact.phoneNumber}
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
