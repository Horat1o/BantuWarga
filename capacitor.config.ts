import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'id.bantuwarga.app',
  appName: 'BantuWarga',
  webDir: 'dist',
  plugins: {
    FirebaseAuthentication: {
      skipNativeAuth: false,
      providers: ['google.com'],
      google: {
        serverClientId: '1039253302523-3krje6846t8kv65n2upq8qs7e27jfq9o.apps.googleusercontent.com',
        useCredentialManager: false,
      },
    },
  },
};

export default config;
