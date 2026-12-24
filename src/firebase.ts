import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import {
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

function createFirestoreInstance() {
  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      firebaseConfig.firestoreDatabaseId
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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

export const FIRESTORE_QUOTA_UPGRADE_URL = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;
export const FIRESTORE_PRICING_URL = 'https://firebase.google.com/pricing#cloud-firestore';

export function isFirestoreQuotaError(error: unknown): boolean {
  const code = (error as { code?: string } | null)?.code || '';
  if (code === 'resource-exhausted') return true;
  const msg = (error instanceof Error ? error.message : String(error || '')).toLowerCase();
  return (
    msg.includes('quota exceeded') ||
    msg.includes('quota limit exceeded') ||
    msg.includes('free daily read units') ||
    msg.includes('free daily write units') ||
    msg.includes('resource-exhausted')
  );
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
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

const CONNECTION_TEST_COOLDOWN_KEY = 'jn_firestore_conn_cooldown_until';
const CONNECTION_TEST_COOLDOWN_MS = 15 * 60 * 1000;

async function testConnection() {
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return;
  }
  try {
    const rawUntil =
      typeof sessionStorage !== 'undefined'
        ? sessionStorage.getItem(CONNECTION_TEST_COOLDOWN_KEY)
        : null;
    if (rawUntil && Number(rawUntil) > Date.now()) {
      return;
    }
  } catch {
    // Ignore storage access errors in restricted iframes
  }

  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (isFirestoreQuotaError(error)) {
      try {
        sessionStorage.setItem(
          CONNECTION_TEST_COOLDOWN_KEY,
          String(Date.now() + CONNECTION_TEST_COOLDOWN_MS)
        );
      } catch {
        // Ignore storage access errors
      }
      console.warn(
        'Cloud Firestore daily free-tier read quota is temporarily reached. Live sync resumes automatically when the quota resets at 12:00 AM PST (9:00 AM WAT).'
      );
      return;
    }

    const message = error instanceof Error ? error.message : String(error || '');
    if (message.includes('the client is offline')) {
      try {
        sessionStorage.setItem(
          CONNECTION_TEST_COOLDOWN_KEY,
          String(Date.now() + CONNECTION_TEST_COOLDOWN_MS)
        );
      } catch {
        // Ignore storage access errors
      }
      const missingConfig =
        !firebaseConfig.projectId ||
        !firebaseConfig.apiKey ||
        !firebaseConfig.firestoreDatabaseId;
      if (missingConfig) {
        console.error('Please check your Firebase configuration.');
      } else {
        console.warn(
          'Cloud Firestore did not respond within 10 seconds (temporary network issue or daily free-tier quota limit). The app will continue in offline cache mode until Firestore responds.'
        );
      }
    }
  }
}

void testConnection();
