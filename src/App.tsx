import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { App as CapacitorApp } from '@capacitor/app';
import { OfflineIndicator } from './components/OfflineIndicator';
import { useTheme } from './hooks/useTheme';
import { SosTriggerSource } from './models/emergencyIncident';
import type { UserProfile } from './models/userProfile';
import { AuthVerificationScreen } from './screens/AuthVerificationScreen';
import { GroupMapScreen } from './screens/GroupMapScreen';
import { authService } from './services/authService';
import { lockscreenWidgetService } from './services/lockscreenWidgetService';
import { extractAndCleanSosDeepLink } from './utils/sosBeaconHelpers';

export function App() {
  useTheme();
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(
    () => authService.currentUser,
  );
  const [authReady, setAuthReady] = useState<boolean>(
    () => authService.isAuthReady,
  );
  const [pendingSosSource, setPendingSosSource] =
    useState<SosTriggerSource | null>(null);

  useEffect(() => {
    const unsub = authService.subscribeAuthState(({ user, authReady: ready }) => {
      setCurrentUser(user);
      setAuthReady(ready);
    });

    lockscreenWidgetService.initialize((source) => {
      setPendingSosSource(source);
    });

    return () => {
      unsub();
      lockscreenWidgetService.dispose();
    };
  }, []);

  // Deep link dari widget SOS Android (bantuwarga://open/?sos=1).
  // Ditangani di sini supaya alur hitung mundur tetap memakai satu sumber
  // konstanta (SOS_COUNTDOWN_SECONDS) melalui GroupMapScreen.
  useEffect(() => {
    let disposed = false;
    let removeListener: (() => void) | null = null;

    const handleUrl = (rawUrl: string) => {
      try {
        const parsed = new URL(rawUrl);
        const result = extractAndCleanSosDeepLink({
          pathname: parsed.pathname,
          search: parsed.search,
          hash: parsed.hash,
        });
        if (result.triggered) {
          // `source=fall` dikirim oleh layanan deteksi benturan native.
          const sourceParam = parsed.searchParams.get('source');
          setPendingSosSource(
            sourceParam === 'fall'
              ? SosTriggerSource.fallDetector
              : SosTriggerSource.homescreenWidget,
          );
        }
      } catch {
        // URL tidak valid: abaikan tanpa mengganggu aplikasi.
      }
    };

    void CapacitorApp.getLaunchUrl()
      .then((launch) => {
        if (!disposed && launch?.url) handleUrl(launch.url);
      })
      .catch(() => {});

    void CapacitorApp.addListener('appUrlOpen', (event) => {
      if (!disposed) handleUrl(event.url);
    })
      .then((handle) => {
        removeListener = () => {
          void handle.remove();
        };
      })
      .catch(() => {});

    return () => {
      disposed = true;
      removeListener?.();
    };
  }, []);

  if (!authReady) {
    return (
      <>
        <OfflineIndicator />
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center p-6 gap-3">
          <div className="w-12 h-12 rounded-2xl bg-red-600/10 text-red-600 flex items-center justify-center">
            <ShieldCheck className="w-7 h-7" />
          </div>
          <div className="w-6 h-6 border-2 border-slate-900 dark:border-slate-100 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">
            Menghubungkan sesi BantuWarga...
          </p>
        </div>
      </>
    );
  }

  return (
    <>
      <OfflineIndicator />
      {!currentUser ? (
        <AuthVerificationScreen
          onAuthenticated={() => {
            setCurrentUser(authService.currentUser);
          }}
        />
      ) : (
        <GroupMapScreen
          userProfile={currentUser}
          initialDeepLinkSource={pendingSosSource}
          onConsumeDeepLink={() => setPendingSosSource(null)}
        />
      )}
    </>
  );
}

export default App;
