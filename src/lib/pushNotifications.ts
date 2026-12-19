import type { User } from 'firebase/auth';
import { deleteDoc, doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import type { UserSettings } from '../types';

export type PushAlertType = 'message' | 'call' | 'payment' | 'like' | 'comment' | 'live';

export interface PushPrefs {
  notifyLikes: boolean;
  notifyComments: boolean;
  notifyMessages: boolean;
  notifyPayments: boolean;
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export function isIosSafariWithoutPwa(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isIos = /iPad|iPhone|iPod/.test(ua);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return isIos && !isStandalone;
}

export function getNotificationPermission(): NotificationPermission | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

function detectPlatform(): 'web' | 'android_pwa' | 'ios_pwa' {
  if (typeof window === 'undefined') return 'web';
  const ua = navigator.userAgent || '';
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (isStandalone && /iPad|iPhone|iPod/.test(ua)) return 'ios_pwa';
  if (isStandalone && /Android/i.test(ua)) return 'android_pwa';
  return 'web';
}

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function extractPrefs(settings?: UserSettings | null): PushPrefs {
  return {
    notifyLikes: settings?.notifyLikes !== false,
    notifyComments: settings?.notifyComments !== false,
    notifyMessages: settings?.notifyMessages !== false,
    notifyPayments: settings?.notifyPayments !== false,
  };
}

async function getIdTokenOrThrow(user?: User | null): Promise<string> {
  const target = user || auth.currentUser;
  if (!target) {
    throw new Error('Sign in required.');
  }
  return target.getIdToken();
}

async function getReadyRegistration(): Promise<ServiceWorkerRegistration> {
  if (!('serviceWorker' in navigator)) {
    throw new Error('Background notifications are not supported on this browser.');
  }
  const existing = await navigator.serviceWorker.getRegistration();
  if (existing && (existing.active || existing.waiting || existing.installing)) {
    return navigator.serviceWorker.ready;
  }
  if (!import.meta.env.PROD) {
    throw new Error(
      'Background web push activates in the published/installed app (HTTPS). Preview dev mode disables the service worker.'
    );
  }
  await navigator.serviceWorker.register('/sw.js', { scope: '/' });
  return navigator.serviceWorker.ready;
}

async function fetchVapidPublicKey(): Promise<{ publicKey: string; persistent: boolean }> {
  const res = await fetch('/api/push/public-key');
  const data = (await res.json().catch(() => ({}))) as {
    publicKey?: string;
    persistent?: boolean;
    error?: string;
  };
  if (!res.ok || !data.publicKey) {
    throw new Error(data.error || 'Could not load push notification configuration.');
  }
  return {
    publicKey: data.publicKey,
    persistent: Boolean(data.persistent),
  };
}

async function persistSubscriptionToFirestore(
  uid: string,
  subId: string,
  endpoint: string,
  p256dh: string,
  authKey: string,
  platform: 'web' | 'android_pwa' | 'ios_pwa',
  prefs: PushPrefs
): Promise<void> {
  const ref = doc(db, 'pushSubscriptions', subId);
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await setDoc(
        ref,
        {
          endpoint,
          p256dh,
          auth: authKey,
          platform,
          ...prefs,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } else {
      await setDoc(ref, {
        id: subId,
        uid,
        endpoint,
        p256dh,
        auth: authKey,
        platform,
        ...prefs,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `pushSubscriptions/${subId}`);
  }
}

export async function getActiveWebPushEndpoint(): Promise<string | null> {
  if (!isWebPushSupported()) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return null;
    const sub = await reg.pushManager.getSubscription();
    return sub ? sub.endpoint : null;
  } catch {
    return null;
  }
}

export async function enableWebPushNotifications(
  user: User,
  settings?: UserSettings | null
): Promise<{ subId: string; persistent: boolean }> {
  if (isIosSafariWithoutPwa()) {
    throw new Error('On iPhone/iPad, tap Share → "Add to Home Screen" first, then open JN CONNECT to enable alerts.');
  }
  if (!isWebPushSupported()) {
    throw new Error('This browser does not support background push notifications.');
  }
  if (Notification.permission === 'denied') {
    throw new Error('Notifications are blocked in your browser settings. Please allow them for JN CONNECT and try again.');
  }
  const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permission !== 'granted') {
    throw new Error('Notification permission was not granted.');
  }

  const registration = await getReadyRegistration();
  const { publicKey, persistent } = await fetchVapidPublicKey();
  const applicationServerKey = urlBase64ToUint8Array(publicKey);

  let subscription = await registration.pushManager.getSubscription();
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey,
    });
  }

  const json = subscription.toJSON();
  const endpoint = json.endpoint || '';
  const p256dh = json.keys?.p256dh || '';
  const authKey = json.keys?.auth || '';
  if (!endpoint || !p256dh || !authKey) {
    throw new Error('Browser did not return valid push subscription keys.');
  }

  const platform = detectPlatform();
  const prefs = extractPrefs(settings);
  const idToken = await getIdTokenOrThrow(user);

  const res = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      subscription: { endpoint, keys: { p256dh, auth: authKey } },
      platform,
      prefs,
    }),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; id?: string; error?: string };
  if (!res.ok || !data.id) {
    throw new Error(data.error || 'Could not register this device for background alerts.');
  }

  // Persist to Firestore so device registration stays backed up per user
  await persistSubscriptionToFirestore(user.uid, data.id, endpoint, p256dh, authKey, platform, prefs);
  try {
    localStorage.setItem('jn_push_sub_id', data.id);
  } catch {
    // ignore storage errors
  }

  return { subId: data.id, persistent };
}

export async function disableWebPushNotifications(user: User): Promise<void> {
  let endpoint = '';
  if (isWebPushSupported()) {
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        endpoint = sub.endpoint;
        await sub.unsubscribe();
      }
    } catch {
      // continue cleaning up server/firestore state
    }
  }

  try {
    const idToken = await getIdTokenOrThrow(user);
    await fetch('/api/push/subscribe', {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ endpoint }),
    });
  } catch {
    // non-fatal during unsubscribe
  }

  let savedSubId = '';
  try {
    savedSubId = localStorage.getItem('jn_push_sub_id') || '';
    localStorage.removeItem('jn_push_sub_id');
  } catch {
    // ignore
  }

  if (savedSubId && /^[a-zA-Z0-9_-]{4,64}$/.test(savedSubId)) {
    try {
      await deleteDoc(doc(db, 'pushSubscriptions', savedSubId));
    } catch {
      // ignore if already deleted
    }
  }
}

export async function syncWebPushIfSubscribed(
  user: User,
  settings?: UserSettings | null
): Promise<boolean> {
  if (!isWebPushSupported() || Notification.permission !== 'granted') return false;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    if (!reg) return false;
    const subscription = await reg.pushManager.getSubscription();
    if (!subscription) return false;

    const json = subscription.toJSON();
    const endpoint = json.endpoint || '';
    const p256dh = json.keys?.p256dh || '';
    const authKey = json.keys?.auth || '';
    if (!endpoint || !p256dh || !authKey) return false;

    const prefs = extractPrefs(settings);
    const idToken = await getIdTokenOrThrow(user);
    const res = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        subscription: { endpoint, keys: { p256dh, auth: authKey } },
        platform: detectPlatform(),
        prefs,
      }),
    });
    if (!res.ok) return false;
    const data = (await res.json().catch(() => ({}))) as { id?: string };
    if (data.id) {
      try {
        localStorage.setItem('jn_push_sub_id', data.id);
      } catch {
        // ignore
      }
    }
    return true;
  } catch {
    return false;
  }
}

export async function sendPushPreferenceUpdate(
  user: User,
  prefs: PushPrefs
): Promise<void> {
  try {
    const idToken = await getIdTokenOrThrow(user);
    await fetch('/api/push/preferences', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify(prefs),
    });
    let savedSubId = '';
    try {
      savedSubId = localStorage.getItem('jn_push_sub_id') || '';
    } catch {
      savedSubId = '';
    }
    if (savedSubId && /^[a-zA-Z0-9_-]{4,64}$/.test(savedSubId)) {
      const ref = doc(db, 'pushSubscriptions', savedSubId);
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await setDoc(
          ref,
          {
            notifyLikes: prefs.notifyLikes,
            notifyComments: prefs.notifyComments,
            notifyMessages: prefs.notifyMessages,
            notifyPayments: prefs.notifyPayments,
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }
    }
  } catch {
    // non-fatal preference sync
  }
}

export async function sendTestPushNotification(
  user: User
): Promise<{ webDelivered: number; androidQueued: boolean }> {
  const idToken = await getIdTokenOrThrow(user);
  const res = await fetch('/api/push/test', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
  });
  const data = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    webDelivered?: number;
    androidQueued?: boolean;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(data.error || 'Could not send test notification.');
  }
  return {
    webDelivered: Number(data.webDelivered || 0),
    androidQueued: Boolean(data.androidQueued),
  };
}

export function sendBackgroundPush(
  targetUid: string,
  payload: {
    type: PushAlertType;
    title: string;
    body: string;
    url: string;
    tag?: string;
  }
): void {
  const currentUser = auth.currentUser;
  if (!currentUser || !targetUid || targetUid === currentUser.uid) return;
  void (async () => {
    try {
      const idToken = await currentUser.getIdToken();
      await fetch('/api/push/send', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          targetUid,
          type: payload.type,
          title: payload.title.slice(0, 80),
          body: payload.body.slice(0, 200),
          url: payload.url,
          tag: payload.tag,
        }),
      });
    } catch {
      // Never block primary social/wallet writes if push delivery fails
    }
  })();
}
