import { SosTriggerSource } from '../models/emergencyIncident';
import { extractAndCleanSosDeepLink } from '../utils/sosBeaconHelpers';

const WIDGET_STATE_KEY = 'bantuwarga_widget_sos_state_v1';

export class LockscreenWidgetService {
  private hashListener: (() => void) | null = null;
  private isSosActive = false;

  initialize(onSosTriggerRequested: (source: SosTriggerSource) => void): void {
    this.dispose();

    const checkDeepLink = () => {
      const result = extractAndCleanSosDeepLink({
        pathname: window.location.pathname,
        search: window.location.search,
        hash: window.location.hash,
      });

      if (result.needsUrlCleanup) {
        window.history.replaceState(null, '', result.cleanedUrl);
      }

      if (result.triggered) {
        onSosTriggerRequested(SosTriggerSource.homescreenWidget);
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
