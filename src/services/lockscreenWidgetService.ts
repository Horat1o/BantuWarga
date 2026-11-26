import { SosTriggerSource } from '../models/emergencyIncident';

const WIDGET_STATE_KEY = 'bantuwarga_widget_sos_state_v1';

export class LockscreenWidgetService {
  private hashListener: (() => void) | null = null;
  private isSosActive = false;

  initialize(onSosTriggerRequested: (source: SosTriggerSource) => void): void {
    this.dispose();

    const checkDeepLink = () => {
      const hash = window.location.hash.toLowerCase();
      const params = new URLSearchParams(window.location.search);
      if (hash === '#sos' || params.get('sos') === '1') {
        onSosTriggerRequested(SosTriggerSource.homescreenWidget);
        if (hash === '#sos') {
          window.history.replaceState(null, '', window.location.pathname + window.location.search);
        }
      }
    };

    checkDeepLink();
    this.hashListener = () => checkDeepLink();
    window.addEventListener('hashchange', this.hashListener);
  }

  syncHomescreenWidgetState(isSosActive: boolean): void {
    this.isSosActive = isSosActive;
    try {
      localStorage.setItem(
        WIDGET_STATE_KEY,
        JSON.stringify({
          is_sos_active: isSosActive,
          widget_status_text: isSosActive ? 'SOS AKTIF • BUKA' : 'SOS DARURAT',
          updated_at: new Date().toISOString(),
        }),
      );
    } catch {
      // Abaikan jika penyimpanan lokal tidak tersedia.
    }
  }

  getWidgetStatusText(): string {
    return this.isSosActive ? 'SOS AKTIF • BUKA' : 'SOS DARURAT';
  }

  dispose(): void {
    if (this.hashListener) {
      window.removeEventListener('hashchange', this.hashListener);
      this.hashListener = null;
    }
  }
}

export const lockscreenWidgetService = new LockscreenWidgetService();
