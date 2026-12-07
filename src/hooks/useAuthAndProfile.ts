import { useCallback, useEffect, useRef, useState } from 'react';
import {
  EmailAuthProvider,
  linkWithCredential,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
  updatePassword,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  onSnapshot,
  serverTimestamp,
  setDoc,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import {
  deriveAccountNumber,
  hashPhoneLookupKey,
  sanitizeHandle,
  validateDisplayName,
  validateHandle,
  VALIDATION,
} from '../lib/validation';
import type {
  PrivacyLevel,
  PublicProfile,
  RelationshipStatus,
  UserAccount,
  UserSettings,
  Wallet,
} from '../types';

export interface RegistrationPayload {
  handle: string;
  displayName: string;
  bio: string;
  location: string;
  avatarUrl: string;
  phone: string;
}

export interface ProfileUpdatePayload {
  displayName: string;
  handle: string;
  bio: string;
  work: string;
  school: string;
  relationshipStatus: RelationshipStatus;
  location: string;
  avatarUrl: string;
  coverUrl: string;
  privacyBio: PrivacyLevel;
  privacyWork: PrivacyLevel;
  privacySchool: PrivacyLevel;
  privacyRelationship: PrivacyLevel;
  privacyLocation: PrivacyLevel;
}

export type SettingsUpdatePayload = Partial<
  Pick<
    UserSettings,
    | 'notifyLikes'
    | 'notifyComments'
    | 'notifyMessages'
    | 'notifyPayments'
    | 'twoFactorPrompt'
    | 'loginAlerts'
    | 'biometricLock'
    | 'profileDiscoverable'
    | 'allowDmsFrom'
    | 'privacyPhoneLookup'
  >
>;

export function buildDefaultUserSettings(uid: string): Omit<UserSettings, 'createdAt' | 'updatedAt'> {
  return {
    uid,
    notifyLikes: true,
    notifyComments: true,
    notifyMessages: true,
    notifyPayments: true,
    twoFactorPrompt: false,
    loginAlerts: true,
    biometricLock: false,
    profileDiscoverable: true,
    allowDmsFrom: 'everyone',
    privacyPhoneLookup: true,
    pinHash: '',
    pinSet: false,
    pinUpdatedAt: '',
  };
}

export function useAuthAndProfile() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileLoading, setProfileLoading] = useState(true);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [account, setAccount] = useState<UserAccount | null>(null);
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const syncedLegacyRef = useRef<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setProfile(null);
        setAccount(null);
        setWallet(null);
        setSettings(null);
        syncedLegacyRef.current = null;
        setProfileLoading(false);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !user) return;

    setProfileLoading(true);
    let profileLoaded = false;
    let walletLoaded = false;
    const markDone = () => {
      if (profileLoaded && walletLoaded) {
        setProfileLoading(false);
      }
    };

    const profilePath = `publicProfiles/${user.uid}`;
    const unsubProfile = onSnapshot(
      doc(db, 'publicProfiles', user.uid),
      (snap) => {
        setProfile(snap.exists() ? (snap.data() as PublicProfile) : null);
        profileLoaded = true;
        markDone();
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, profilePath);
      }
    );

    const accountPath = `users/${user.uid}`;
    const unsubAccount = onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => {
        setAccount(snap.exists() ? (snap.data() as UserAccount) : null);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, accountPath);
      }
    );

    const walletPath = `wallets/${user.uid}`;
    const unsubWallet = onSnapshot(
      doc(db, 'wallets', user.uid),
      (snap) => {
        setWallet(snap.exists() ? (snap.data() as Wallet) : null);
        walletLoaded = true;
        markDone();
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, walletPath);
      }
    );

    const settingsPath = `userSettings/${user.uid}`;
    const unsubSettings = onSnapshot(
      doc(db, 'userSettings', user.uid),
      (snap) => {
        setSettings(snap.exists() ? (snap.data() as UserSettings) : null);
      },
      (error) => {
        handleFirestoreError(error, OperationType.GET, settingsPath);
      }
    );

    return () => {
      unsubProfile();
      unsubAccount();
      unsubWallet();
      unsubSettings();
    };
  }, [authReady, user]);

  // Reset legacy USD or untouched init-bonus wallets to ₦0.00 in Firestore
  useEffect(() => {
    if (!user || !wallet) return;
    const needsUsdMigration = wallet.currency === 'USD';
    const needsInitBonusReset =
      wallet.currency === 'NGN' && wallet.lastTxId === 'init' && wallet.balance > 0;
    if (!needsUsdMigration && !needsInitBonusReset) return;

    const resetLegacyWallet = async () => {
      try {
        await updateDoc(doc(db, 'wallets', user.uid), {
          currency: 'NGN',
          balance: 0,
          totalSent: 0,
          totalReceived: 0,
          lastTxId: 'init',
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.error('Unable to reset unverified demo wallet balance:', err);
      }
    };

    void resetLegacyWallet();
  }, [user, wallet]);

  // Populate paymentDirectory/accountNumber for existing profiles
  useEffect(() => {
    if (!user || !profile || !wallet) return;
    if (syncedLegacyRef.current === user.uid) return;
    syncedLegacyRef.current = user.uid;

    const syncLegacyAccount = async () => {
      try {
        const acctNum = profile.accountNumber || deriveAccountNumber(user.uid);
        if (!profile.accountNumber) {
          await updateDoc(doc(db, 'publicProfiles', user.uid), {
            accountNumber: acctNum,
            updatedAt: serverTimestamp(),
          });
        }

        const now = serverTimestamp();
        const dirPayload = {
          uid: user.uid,
          handle: profile.handle,
          displayName: profile.displayName,
          avatarUrl: profile.avatarUrl,
          accountNumber: acctNum,
          updatedAt: now,
        };

        await setDoc(
          doc(db, 'paymentDirectory', `h_${profile.handle}`),
          { ...dirPayload, lookupKey: `h_${profile.handle}` },
          { merge: true }
        );
        await setDoc(
          doc(db, 'paymentDirectory', `a_${acctNum}`),
          { ...dirPayload, lookupKey: `a_${acctNum}` },
          { merge: true }
        );
      } catch {
        // Non-fatal background upgrade
      }
    };

    void syncLegacyAccount();
  }, [user, profile, wallet]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to sign in with Google.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    }
  }, []);

  const logout = useCallback(async () => {
    setAuthError(null);
    await signOut(auth);
  }, []);

  const checkHandleAvailable = useCallback(async (rawHandle: string): Promise<boolean> => {
    const clean = sanitizeHandle(rawHandle);
    if (validateHandle(clean)) return false;
    if (profile && profile.handle === clean) return true;
    const path = `handles/${clean}`;
    try {
      const snap = await getDoc(doc(db, 'handles', clean));
      return !snap.exists();
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  }, [profile]);

  const registerProfile = useCallback(
    async (payload: RegistrationPayload) => {
      if (!user) throw new Error('Sign in required.');
      const cleanHandle = sanitizeHandle(payload.handle);
      const handleErr = validateHandle(cleanHandle);
      if (handleErr) throw new Error(handleErr);

      const nameErr = validateDisplayName(payload.displayName);
      if (nameErr) throw new Error(nameErr);

      const cleanName = payload.displayName.trim().slice(0, VALIDATION.DISPLAY_NAME_MAX);
      const bio = payload.bio.trim().slice(0, VALIDATION.BIO_MAX);
      const location = payload.location.trim().slice(0, VALIDATION.LOCATION_MAX);
      const phone = payload.phone.trim().slice(0, VALIDATION.PHONE_MAX);
      const avatarUrl = payload.avatarUrl.slice(0, VALIDATION.AVATAR_URL_MAX);
      const accountNumber = deriveAccountNumber(user.uid);

      const handleRef = doc(db, 'handles', cleanHandle);
      try {
        const existingHandle = await getDoc(handleRef);
        if (existingHandle.exists()) {
          throw new Error(`@${cleanHandle} is already taken. Try another username.`);
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('already taken')) {
          throw err;
        }
        handleFirestoreError(err, OperationType.GET, `handles/${cleanHandle}`);
      }

      const phoneKey = phone ? await hashPhoneLookupKey(phone) : null;
      const batch = writeBatch(db);
      const now = serverTimestamp();

      batch.set(handleRef, {
        handle: cleanHandle,
        uid: user.uid,
        createdAt: now,
      });

      batch.set(doc(db, 'users', user.uid), {
        uid: user.uid,
        email: (user.email || `${user.uid}@jnconnect.app`).slice(0, 160),
        phone,
        handle: cleanHandle,
        displayName: cleanName,
        createdAt: now,
        updatedAt: now,
      });

      batch.set(doc(db, 'publicProfiles', user.uid), {
        uid: user.uid,
        handle: cleanHandle,
        displayName: cleanName,
        bio,
        work: '',
        school: '',
        relationshipStatus: '',
        avatarUrl,
        coverUrl: '',
        location,
        accountNumber,
        privacyBio: 'public',
        privacyWork: 'public',
        privacySchool: 'public',
        privacyRelationship: 'followers',
        privacyLocation: 'public',
        isPublic: true,
        followersCount: 0,
        followingCount: 0,
        postsCount: 0,
        createdAt: now,
        updatedAt: now,
      });

      batch.set(doc(db, 'userSettings', user.uid), {
        ...buildDefaultUserSettings(user.uid),
        createdAt: now,
        updatedAt: now,
      });

      batch.set(doc(db, 'wallets', user.uid), {
        uid: user.uid,
        balance: 0,
        currency: 'NGN',
        totalSent: 0,
        totalReceived: 0,
        lastTxId: 'init',
        createdAt: now,
        updatedAt: now,
      });

      const directoryData = {
        uid: user.uid,
        handle: cleanHandle,
        displayName: cleanName,
        avatarUrl,
        accountNumber,
        updatedAt: now,
      };
      batch.set(doc(db, 'paymentDirectory', `h_${cleanHandle}`), {
        ...directoryData,
        lookupKey: `h_${cleanHandle}`,
      });
      batch.set(doc(db, 'paymentDirectory', `a_${accountNumber}`), {
        ...directoryData,
        lookupKey: `a_${accountNumber}`,
      });
      if (phoneKey) {
        batch.set(doc(db, 'paymentDirectory', phoneKey), {
          ...directoryData,
          lookupKey: phoneKey,
        });
      }

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `publicProfiles/${user.uid}`);
      }
    },
    [user]
  );

  const updateProfile = useCallback(
    async (payload: ProfileUpdatePayload) => {
      if (!user || !profile) throw new Error('Profile not ready.');
      const nameErr = validateDisplayName(payload.displayName);
      if (nameErr) throw new Error(nameErr);

      const cleanHandle = sanitizeHandle(payload.handle);
      const handleErr = validateHandle(cleanHandle);
      if (handleErr) throw new Error(handleErr);

      const handleChanged = cleanHandle !== profile.handle;
      if (handleChanged) {
        const snap = await getDoc(doc(db, 'handles', cleanHandle));
        if (snap.exists() && snap.data()?.uid !== user.uid) {
          throw new Error(`@${cleanHandle} is already taken. Choose another username.`);
        }
      }

      const cleanName = payload.displayName.trim().slice(0, VALIDATION.DISPLAY_NAME_MAX);
      const cleanBio = payload.bio.trim().slice(0, VALIDATION.BIO_MAX);
      const cleanWork = payload.work.trim().slice(0, VALIDATION.WORK_MAX);
      const cleanSchool = payload.school.trim().slice(0, VALIDATION.SCHOOL_MAX);
      const cleanLocation = payload.location.trim().slice(0, VALIDATION.LOCATION_MAX);
      const cleanAvatar = payload.avatarUrl.slice(0, VALIDATION.AVATAR_URL_MAX);
      const cleanCover = payload.coverUrl.slice(0, VALIDATION.COVER_URL_MAX);
      const accountNumber = profile.accountNumber || deriveAccountNumber(user.uid);
      const now = serverTimestamp();

      const batch = writeBatch(db);

      if (handleChanged) {
        batch.set(doc(db, 'handles', cleanHandle), {
          handle: cleanHandle,
          uid: user.uid,
          createdAt: now,
        });
        batch.delete(doc(db, 'handles', profile.handle));
        batch.delete(doc(db, 'paymentDirectory', `h_${profile.handle}`));
      }

      batch.update(doc(db, 'publicProfiles', user.uid), {
        displayName: cleanName,
        handle: cleanHandle,
        bio: cleanBio,
        work: cleanWork,
        school: cleanSchool,
        relationshipStatus: payload.relationshipStatus,
        location: cleanLocation,
        avatarUrl: cleanAvatar,
        coverUrl: cleanCover,
        accountNumber,
        privacyBio: payload.privacyBio,
        privacyWork: payload.privacyWork,
        privacySchool: payload.privacySchool,
        privacyRelationship: payload.privacyRelationship,
        privacyLocation: payload.privacyLocation,
        updatedAt: now,
      });

      if (account) {
        batch.update(doc(db, 'users', user.uid), {
          displayName: cleanName,
          handle: cleanHandle,
          updatedAt: now,
        });
      }

      const dirData = {
        uid: user.uid,
        handle: cleanHandle,
        displayName: cleanName,
        avatarUrl: cleanAvatar,
        accountNumber,
        updatedAt: now,
      };
      batch.set(doc(db, 'paymentDirectory', `h_${cleanHandle}`), {
        ...dirData,
        lookupKey: `h_${cleanHandle}`,
      });
      batch.set(doc(db, 'paymentDirectory', `a_${accountNumber}`), {
        ...dirData,
        lookupKey: `a_${accountNumber}`,
      });

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `publicProfiles/${user.uid}`);
      }
    },
    [user, profile, account]
  );

  const saveSettings = useCallback(
    async (partial: SettingsUpdatePayload) => {
      if (!user) throw new Error('Sign in required.');
      const base = settings
        ? {
            uid: settings.uid,
            notifyLikes: settings.notifyLikes,
            notifyComments: settings.notifyComments,
            notifyMessages: settings.notifyMessages,
            notifyPayments: settings.notifyPayments,
            twoFactorPrompt: settings.twoFactorPrompt,
            loginAlerts: settings.loginAlerts,
            biometricLock: settings.biometricLock,
            profileDiscoverable: settings.profileDiscoverable,
            allowDmsFrom: settings.allowDmsFrom,
            privacyPhoneLookup: settings.privacyPhoneLookup,
            pinHash: settings.pinHash,
            pinSet: settings.pinSet,
            pinUpdatedAt: settings.pinUpdatedAt,
          }
        : buildDefaultUserSettings(user.uid);

      const nextData = {
        ...base,
        ...partial,
      };

      const settingsRef = doc(db, 'userSettings', user.uid);
      const now = serverTimestamp();

      try {
        if (settings) {
          await updateDoc(settingsRef, {
            ...partial,
            updatedAt: now,
          });
        } else {
          await setDoc(settingsRef, {
            ...nextData,
            createdAt: now,
            updatedAt: now,
          });
        }

        if (partial.privacyPhoneLookup !== undefined && account?.phone && profile) {
          const phoneKey = await hashPhoneLookupKey(account.phone);
          if (phoneKey) {
            const dirRef = doc(db, 'paymentDirectory', phoneKey);
            if (partial.privacyPhoneLookup) {
              await setDoc(dirRef, {
                lookupKey: phoneKey,
                uid: user.uid,
                handle: profile.handle,
                displayName: profile.displayName,
                avatarUrl: profile.avatarUrl,
                accountNumber: profile.accountNumber || deriveAccountNumber(user.uid),
                updatedAt: now,
              });
            } else {
              const snap = await getDoc(dirRef);
              if (snap.exists()) {
                const b = writeBatch(db);
                b.delete(dirRef);
                await b.commit();
              }
            }
          }
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `userSettings/${user.uid}`);
      }
    },
    [user, settings, account, profile]
  );

  const updateAccountPhone = useCallback(
    async (rawPhone: string) => {
      if (!user || !profile) throw new Error('Account not ready.');
      const cleanPhone = rawPhone.trim().slice(0, VALIDATION.PHONE_MAX);
      const oldPhone = account?.phone || '';
      const now = serverTimestamp();

      try {
        await updateDoc(doc(db, 'users', user.uid), {
          phone: cleanPhone,
          updatedAt: now,
        });

        const oldKey = oldPhone ? await hashPhoneLookupKey(oldPhone) : null;
        const newKey = cleanPhone ? await hashPhoneLookupKey(cleanPhone) : null;
        const batch = writeBatch(db);

        if (oldKey && oldKey !== newKey) {
          batch.delete(doc(db, 'paymentDirectory', oldKey));
        }

        const allowPhoneLookup = settings ? settings.privacyPhoneLookup : true;
        if (newKey && allowPhoneLookup) {
          batch.set(doc(db, 'paymentDirectory', newKey), {
            lookupKey: newKey,
            uid: user.uid,
            handle: profile.handle,
            displayName: profile.displayName,
            avatarUrl: profile.avatarUrl,
            accountNumber: profile.accountNumber || deriveAccountNumber(user.uid),
            updatedAt: now,
          });
        }

        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
      }
    },
    [user, profile, account, settings]
  );

  const setOrChangeWalletPin = useCallback(
    async (newPin: string, currentPin?: string) => {
      if (!user) throw new Error('Sign in required.');
      const idToken = await user.getIdToken();
      const resp = await fetch('/api/wallet/pin/set', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          newPin,
          currentPin,
          existingPinHash: settings?.pinHash || '',
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        pinHash?: string;
        pinUpdatedAt?: string;
        error?: string;
      };
      if (!resp.ok || !data.pinHash) {
        throw new Error(data.error || 'Unable to update Wallet PIN.');
      }

      const settingsRef = doc(db, 'userSettings', user.uid);
      const now = serverTimestamp();
      try {
        if (settings) {
          await updateDoc(settingsRef, {
            pinHash: data.pinHash,
            pinSet: true,
            pinUpdatedAt: data.pinUpdatedAt || new Date().toISOString(),
            updatedAt: now,
          });
        } else {
          await setDoc(settingsRef, {
            ...buildDefaultUserSettings(user.uid),
            pinHash: data.pinHash,
            pinSet: true,
            pinUpdatedAt: data.pinUpdatedAt || new Date().toISOString(),
            createdAt: now,
            updatedAt: now,
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `userSettings/${user.uid}`);
      }
    },
    [user, settings]
  );

  const changeAccountPassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<string> => {
      if (!user || !user.email) throw new Error('Signed-in email account is required.');
      if (newPassword.length < 8) {
        throw new Error('New password must be at least 8 characters long.');
      }

      const hasPasswordProvider = user.providerData.some((p) => p.providerId === 'password');
      try {
        if (hasPasswordProvider) {
          if (!currentPassword) {
            throw new Error('Enter your current password to verify your identity.');
          }
          const cred = EmailAuthProvider.credential(user.email, currentPassword);
          await reauthenticateWithCredential(user, cred);
          await updatePassword(user, newPassword);
          return 'Account password updated successfully.';
        }

        // Google-linked user: reauthenticate with Google and attach an email+password credential
        await reauthenticateWithPopup(user, googleProvider);
        const cred = EmailAuthProvider.credential(user.email, newPassword);
        await linkWithCredential(user, cred);
        return 'Password created and linked to your JN CONNECT account.';
      } catch (error) {
        const msg = error instanceof Error ? error.message : 'Unable to update password.';
        if (msg.includes('operation-not-allowed')) {
          throw new Error(
            'Email/Password sign-in must be enabled in Firebase Authentication Console to manage passwords alongside Google Sign-In.'
          );
        }
        if (msg.includes('wrong-password') || msg.includes('invalid-credential')) {
          throw new Error('Current password is incorrect.');
        }
        if (msg.includes('requires-recent-login')) {
          throw new Error('Please sign out and sign back in, then try updating your password again.');
        }
        throw new Error(msg);
      }
    },
    [user]
  );

  const effectiveSettings: UserSettings | null = user
    ? settings || {
        ...buildDefaultUserSettings(user.uid),
        createdAt: profile?.createdAt as UserSettings['createdAt'],
        updatedAt: profile?.updatedAt as UserSettings['updatedAt'],
      }
    : null;

  return {
    user,
    authReady,
    profileLoading,
    profile,
    account,
    wallet,
    settings: effectiveSettings,
    authError,
    signInWithGoogle,
    logout,
    checkHandleAvailable,
    registerProfile,
    updateProfile,
    saveSettings,
    updateAccountPhone,
    setOrChangeWalletPin,
    changeAccountPassword,
  };
}
