import { getAnalytics, isSupported as isAnalyticsSupported } from 'firebase/analytics';
import { getApp, getApps, initializeApp, type FirebaseApp } from 'firebase/app';
import { getAuth, type Auth } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';
import {
  buildFirestoreSettings,
  inspectFirebaseEnvKeys,
  resolveFirebaseConfig,
} from '../utils/firebaseHelpers';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

const rawEnv = import.meta.env as Record<string, string | boolean | undefined>;
const envCheck = inspectFirebaseEnvKeys(rawEnv);
const resolved = resolveFirebaseConfig({ env: rawEnv });

if (envCheck.missingRequired.length > 0) {
  console.error(
    '[Firebase Debug] Required VITE_FIREBASE_* keys empty/undefined:',
    envCheck.missingRequired,
  );
} else if (envCheck.emptyOptional.length > 0) {
  console.info(
    '[Firebase Debug] Optional VITE_FIREBASE_* keys empty/undefined (using defaults):',
    envCheck.emptyOptional,
  );
}

function createFirestoreInstance(
  app: FirebaseApp,
  databaseId?: string,
): Firestore {
  const settings = buildFirestoreSettings(typeof window !== 'undefined');
  const customDatabaseId =
    databaseId &&
    databaseId.trim() !== '' &&
    databaseId.trim().toLowerCase() !== '(default)'
      ? databaseId.trim()
      : undefined;

  try {
    return customDatabaseId
      ? initializeFirestore(app, settings, customDatabaseId)
      : initializeFirestore(app, settings);
  } catch {
    return customDatabaseId
      ? getFirestore(app, customDatabaseId)
      : getFirestore(app);
  }
}

let firebaseApp: FirebaseApp | null = null;
let firebaseAuth: Auth | null = null;
let firebaseDb: Firestore | null = null;

if (resolved.isConfigured && resolved.config) {
  console.info('[Firebase Debug] Active Firebase configuration:', {
    projectId: resolved.config.projectId,
    authDomain: resolved.config.authDomain,
    databaseId: resolved.config.firestoreDatabaseId ?? '(default)',
    source: resolved.source,
  });

  firebaseApp = getApps().length ? getApp() : initializeApp(resolved.config);
  firebaseAuth = getAuth(firebaseApp);
  firebaseDb = createFirestoreInstance(
    firebaseApp,
    resolved.config.firestoreDatabaseId,
  );

  if (resolved.config.measurementId && typeof window !== 'undefined') {
    const activeApp = firebaseApp;
    void isAnalyticsSupported()
      .then((supported) => {
        if (supported) {
          getAnalytics(activeApp);
        }
      })
      .catch(() => {
        // Abaikan jika Analytics diblokir browser/adblocker.
      });
  }
} else {
  console.error(
    '[Firebase Debug] Firebase not initialized because required VITE_FIREBASE_* variables are missing:',
    envCheck.missingRequired,
  );
}

export async function testConnection(): Promise<void> {
  if (!firebaseDb) return;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  try {
    await getDocFromServer(doc(firebaseDb, 'test', 'connection'));
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.includes('the client is offline')
    ) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (firebaseDb) {
  void testConnection();
}

export function isFirebaseConfigured(): boolean {
  return Boolean(resolved.isConfigured && firebaseApp && firebaseAuth && firebaseDb);
}

export function getFirebaseConfigSource(): 'env' | 'bundled' | 'none' {
  return resolved.source;
}

export function getFirebaseServices(): {
  app: FirebaseApp | null;
  auth: Auth | null;
  db: Firestore | null;
  isConfigured: boolean;
} {
  return {
    app: firebaseApp,
    auth: firebaseAuth,
    db: firebaseDb,
    isConfigured: isFirebaseConfigured(),
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const user = firebaseAuth?.currentUser;
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: user?.uid,
      email: user?.email,
      emailVerified: user?.emailVerified,
      isAnonymous: user?.isAnonymous,
      tenantId: user?.tenantId,
      providerInfo:
        user?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}
