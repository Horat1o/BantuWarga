import { Ambulance, Flame, Phone, Shield } from 'lucide-react';
import type { ReactNode } from 'react';

interface TriCallItem {
  id: string;
  label: string;
  subtitle: string;
  phoneNumber: string;
  icon: ReactNode;
  rowClasses: string;
}

const TRI_CALLS: TriCallItem[] = [
  {
    id: 'polisi',
    label: 'Polisi',
    subtitle: 'Kepolisian 24 jam',
    phoneNumber: '110',
    icon: <Shield className="w-6 h-6" />,
    rowClasses:
      'bg-slate-900 hover:bg-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 text-white',
  },
  {
    id: 'ambulans',
    label: 'Ambulans',
    subtitle: 'Gawat darurat medis & IGD',
    phoneNumber: '119',
    icon: <Ambulance className="w-6 h-6" />,
    rowClasses: 'bg-rose-600 hover:bg-rose-700 text-white',
  },
  {
    id: 'damkar',
    label: 'Damkar',
    subtitle: 'Pemadam kebakaran',
    phoneNumber: '113',
    icon: <Flame className="w-6 h-6" />,
    rowClasses: 'bg-orange-600 hover:bg-orange-700 text-white',
  },
];

/**
 * Tiga panggilan darurat nasional yang wajib tampil tepat di bawah kartu
 * "Pusat Darurat SOS": Polisi 110, Ambulans 119, dan Damkar 113.
 */
export function SosTriCall() {
  return (
    <section
      aria-label="Panggilan darurat Polisi, Ambulans, dan Damkar"
      className="p-4 bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-2.5"
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-[15px] font-extrabold text-slate-900 dark:text-white">
          Panggilan Darurat Langsung
        </h3>
        <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
          24 Jam
        </span>
      </div>

      <div className="space-y-2.5">
        {TRI_CALLS.map((item) => (
          <a
            key={item.id}
            href={`tel:${item.phoneNumber}`}
            aria-label={`Telepon ${item.label} di nomor ${item.phoneNumber}`}
            className={`w-full min-h-[64px] px-4 py-3 rounded-2xl shadow-sm flex items-center gap-3.5 active:scale-[0.99] transition ${item.rowClasses}`}
          >
            <span
              aria-hidden="true"
              className="w-11 h-11 rounded-xl bg-white/20 dark:bg-slate-900/30 flex items-center justify-center shrink-0"
            >
              {item.icon}
            </span>
            <span className="flex-1 min-w-0 text-left">
              <span className="block text-[15px] font-black leading-tight">
                {item.label}
              </span>
              <span className="block text-xs font-semibold opacity-85 truncate mt-0.5">
                {item.subtitle}
              </span>
            </span>
            <span className="flex items-center gap-1.5 shrink-0">
              <Phone className="w-4 h-4 opacity-90" aria-hidden="true" />
              <span className="text-base font-black tabular-nums leading-none">
                {item.phoneNumber}
              </span>
            </span>
          </a>
        ))}
      </div>
    </section>
  );
}
