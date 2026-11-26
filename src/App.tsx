import { useEffect, useState } from 'react';
import type { SosTriggerSource } from './models/emergencyIncident';
import type { UserProfile } from './models/userProfile';
import { AuthVerificationScreen } from './screens/AuthVerificationScreen';
import { GroupMapScreen } from './screens/GroupMapScreen';
import { authService } from './services/authService';
import { lockscreenWidgetService } from './services/lockscreenWidgetService';

export function App() {
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(
    () => authService.currentUser,
  );
  const [pendingSosSource, setPendingSosSource] =
    useState<SosTriggerSource | null>(null);

  useEffect(() => {
    const unsub = authService.subscribe((user) => {
      setCurrentUser(user);
    });

    lockscreenWidgetService.initialize((source) => {
      setPendingSosSource(source);
    });

    return () => {
      unsub();
      lockscreenWidgetService.dispose();
    };
  }, []);

  if (!currentUser) {
    return (
      <AuthVerificationScreen
        onAuthenticated={() => {
          setCurrentUser(authService.currentUser);
        }}
      />
    );
  }

  return (
    <GroupMapScreen
      userProfile={currentUser}
      initialDeepLinkSource={pendingSosSource}
      onConsumeDeepLink={() => setPendingSosSource(null)}
    />
  );
}

export default App;
