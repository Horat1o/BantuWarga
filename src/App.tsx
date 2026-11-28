import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { OfflineIndicator } from './components/OfflineIndicator';
import { useTheme } from './hooks/useTheme';
import type { SosTriggerSource } from './models/emergencyIncident';
import type { UserProfile } from './models/userProfile';
import { AuthVerificationScreen } from './screens/AuthVerificationScreen';
import { GroupMapScreen } from './screens/GroupMapScreen';
import { authService } from './services/authService';
import { lockscreenWidgetService } from './services/lockscreenWidgetService';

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
