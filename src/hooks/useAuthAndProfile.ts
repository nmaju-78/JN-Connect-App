import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  linkWithCredential,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  RecaptchaVerifier,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signInWithPopup,
  signOut,
  updatePassword,
  updateProfile as updateFirebaseAuthProfile,
  type ConfirmationResult,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  getDocFromCache,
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
  isFirestoreQuotaError,
  OperationType,
} from '../firebase';
import {
  deriveAccountNumber,
  hashPhoneLookupKey,
  mapFirebaseAuthError,
  sanitizeHandle,
  validateDisplayName,
  validateEmail,
  validateHandle,
  validatePasswordDistinctFromPin,
  validatePinDistinctFromPassword,
  VALIDATION,
} from '../lib/validation';
import {
  enrollWebAuthnBiometric,
  verifyWebAuthnBiometric,
} from '../lib/biometrics';
import type {
  PrivacyLevel,
  PublicProfile,
  RelationshipStatus,
  RememberedAccount,
  UserAccount,
  UserSettings,
  Wallet,
} from '../types';

export const REMEMBERED_ACCOUNTS_STORAGE_KEY = 'jn_remembered_accounts_v1';

export function loadRememberedAccounts(): RememberedAccount[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(REMEMBERED_ACCOUNTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (item): item is RememberedAccount =>
          Boolean(item && typeof item === 'object' && typeof (item as RememberedAccount).uid === 'string')
      )
      .slice(0, 5);
  } catch {
    return [];
  }
}

export function forgetRememberedAccount(uid: string): RememberedAccount[] {
  const next = loadRememberedAccounts().filter((a) => a.uid !== uid);
  try {
    window.localStorage.setItem(REMEMBERED_ACCOUNTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

function saveRememberedAccountHint(hint: RememberedAccount): void {
  if (typeof window === 'undefined' || !hint.uid) return;
  try {
    const existing = loadRememberedAccounts().filter((a) => a.uid !== hint.uid);
    const next = [hint, ...existing].slice(0, 5);
    window.localStorage.setItem(REMEMBERED_ACCOUNTS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
}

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
    | 'biometricCredentialId'
    | 'biometricPublicKey'
    | 'biometricType'
    | 'biometricLabel'
    | 'biometricEnrolledAt'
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
    biometricCredentialId: '',
    biometricPublicKey: '',
    biometricType: '',
    biometricLabel: '',
    biometricEnrolledAt: '',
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

  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authInfo, setAuthInfo] = useState<string | null>(null);
  const [firestoreError, setFirestoreError] = useState<string | null>(null);
  const [quotaExceeded, setQuotaExceeded] = useState(false);
  const [profileSyncNonce, setProfileSyncNonce] = useState(0);
  const [phoneE164Pending, setPhoneE164Pending] = useState('');
  const [phoneOtpSent, setPhoneOtpSent] = useState(false);
  const [phoneCooldownSeconds, setPhoneCooldownSeconds] = useState(0);

  const syncedLegacyRef = useRef<string | null>(null);
  const settingsResolvedRef = useRef<boolean>(false);
  const recaptchaRef = useRef<RecaptchaVerifier | null>(null);
  const recaptchaContainerIdRef = useRef<string | null>(null);
  const confirmationRef = useRef<ConfirmationResult | null>(null);
  const cooldownTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Ephemeral in-memory refs cleared on logout/user switch; never stored in localStorage/Firestore
  const sessionLoginPasswordRef = useRef<string>('');
  const sessionWalletPinRef = useRef<string>('');

  const clearCooldownTimer = useCallback(() => {
    if (cooldownTimerRef.current) {
      clearInterval(cooldownTimerRef.current);
      cooldownTimerRef.current = null;
    }
  }, []);

  const clearRecaptcha = useCallback(() => {
    if (recaptchaRef.current) {
      try {
        recaptchaRef.current.clear();
      } catch {
        // Ignore already-cleared verifier
      }
      recaptchaRef.current = null;
    }
    if (recaptchaContainerIdRef.current && typeof document !== 'undefined') {
      const el = document.getElementById(recaptchaContainerIdRef.current);
      if (el) {
        el.innerHTML = '';
      }
      recaptchaContainerIdRef.current = null;
    }
  }, []);

  const resetPhoneAuth = useCallback(() => {
    clearCooldownTimer();
    clearRecaptcha();
    confirmationRef.current = null;
    setPhoneOtpSent(false);
    setPhoneE164Pending('');
    setPhoneCooldownSeconds(0);
  }, [clearCooldownTimer, clearRecaptcha]);

  const clearAuthFeedback = useCallback(() => {
    setAuthError(null);
    setAuthInfo(null);
  }, []);

  useEffect(() => {
    return () => {
      clearCooldownTimer();
      clearRecaptcha();
    };
  }, [clearCooldownTimer, clearRecaptcha]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (!nextUser) {
        setProfile(null);
        setAccount(null);
        setWallet(null);
        setSettings(null);
        setFirestoreError(null);
        setQuotaExceeded(false);
        syncedLegacyRef.current = null;
        settingsResolvedRef.current = false;
        sessionLoginPasswordRef.current = '';
        sessionWalletPinRef.current = '';
        setProfileLoading(false);
      } else {
        resetPhoneAuth();
        setAuthBusy(false);
      }
    });
    return unsub;
  }, [resetPhoneAuth]);

  useEffect(() => {
    if (!authReady || !user) return;

    setProfileLoading(true);
    setFirestoreError(null);
    setQuotaExceeded(false);
    settingsResolvedRef.current = false;
    let profileLoaded = false;
    let walletLoaded = false;
    let settingsLoaded = false;
    const markDone = () => {
      if (profileLoaded && walletLoaded && settingsLoaded) {
        setProfileLoading(false);
      }
    };

    let cancelled = false;
    const reportListenerError = (error: unknown, path: string) => {
      if (isFirestoreQuotaError(error)) {
        setQuotaExceeded(true);
        void Promise.all([
          getDocFromCache(doc(db, 'publicProfiles', user.uid)).catch(() => null),
          getDocFromCache(doc(db, 'users', user.uid)).catch(() => null),
          getDocFromCache(doc(db, 'wallets', user.uid)).catch(() => null),
          getDocFromCache(doc(db, 'userSettings', user.uid)).catch(() => null),
        ])
          .then(([pSnap, aSnap, wSnap, sSnap]) => {
            if (cancelled) return;
            if (pSnap?.exists()) setProfile(pSnap.data() as PublicProfile);
            if (aSnap?.exists()) setAccount(aSnap.data() as UserAccount);
            if (wSnap?.exists()) setWallet(wSnap.data() as Wallet);
            if (sSnap?.exists()) {
              setSettings(sSnap.data() as UserSettings);
              settingsResolvedRef.current = true;
            }
            if (!(pSnap?.exists() && wSnap?.exists())) {
              try {
                handleFirestoreError(error, OperationType.GET, path);
              } catch (formatted) {
                setFirestoreError((prev) =>
                  prev || (formatted instanceof Error ? formatted.message : String(formatted))
                );
              }
            }
          })
          .finally(() => {
            if (!cancelled) setProfileLoading(false);
          });
        return;
      }
      setProfileLoading(false);
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (formatted) {
        setFirestoreError((prev) =>
          prev || (formatted instanceof Error ? formatted.message : String(formatted))
        );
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
        reportListenerError(error, profilePath);
      }
    );

    const accountPath = `users/${user.uid}`;
    const unsubAccount = onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => {
        setAccount(snap.exists() ? (snap.data() as UserAccount) : null);
      },
      (error) => {
        reportListenerError(error, accountPath);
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
        reportListenerError(error, walletPath);
      }
    );

    const settingsPath = `userSettings/${user.uid}`;
    const unsubSettings = onSnapshot(
      doc(db, 'userSettings', user.uid),
      (snap) => {
        setSettings(snap.exists() ? (snap.data() as UserSettings) : null);
        settingsResolvedRef.current = true;
        settingsLoaded = true;
        markDone();
      },
      (error) => {
        reportListenerError(error, settingsPath);
      }
    );

    return () => {
      cancelled = true;
      unsubProfile();
      unsubAccount();
      unsubWallet();
      unsubSettings();
    };
  }, [authReady, user, profileSyncNonce]);

  const retryProfileSync = useCallback(() => {
    setFirestoreError(null);
    setQuotaExceeded(false);
    setProfileSyncNonce((n) => n + 1);
  }, []);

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

  // Populate paymentDirectory/accountNumber only for legacy profiles missing them
  useEffect(() => {
    if (!user || !profile || !wallet || !settingsResolvedRef.current) return;
    if (profile.accountNumber && settings) {
      syncedLegacyRef.current = user.uid;
      return;
    }
    if (syncedLegacyRef.current === user.uid) return;
    syncedLegacyRef.current = user.uid;

    const syncLegacyAccount = async () => {
      try {
        const acctNum = profile.accountNumber || deriveAccountNumber(user.uid);
        const now = serverTimestamp();
        if (!profile.accountNumber) {
          await updateDoc(doc(db, 'publicProfiles', user.uid), {
            accountNumber: acctNum,
            updatedAt: now,
          });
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
        }

        if (!settings) {
          await setDoc(doc(db, 'userSettings', user.uid), {
            ...buildDefaultUserSettings(user.uid),
            createdAt: now,
            updatedAt: now,
          });
        }
      } catch {
        // Non-fatal background upgrade
      }
    };

    void syncLegacyAccount();
  }, [user, profile, wallet, settings]);

  // Persist non-sensitive account hint ONLY (uid, displayName, handle, avatarUrl, email/phone, providerId)
  useEffect(() => {
    if (!user || !profile) return;
    const providerIds = user.providerData.map((p) => p.providerId);
    const providerId: RememberedAccount['providerId'] = providerIds.includes('google.com')
      ? 'google.com'
      : providerIds.includes('phone') || Boolean(user.phoneNumber && !user.email)
      ? 'phone'
      : 'password';
    saveRememberedAccountHint({
      uid: user.uid,
      displayName: profile.displayName || user.displayName || 'JN Member',
      handle: profile.handle || '',
      avatarUrl: profile.avatarUrl && profile.avatarUrl.length < 200000 ? profile.avatarUrl : '',
      email: user.email || '',
      phone: user.phoneNumber || account?.phone || '',
      providerId,
      lastSignedInAt: Date.now(),
    });
  }, [user, profile, account?.phone]);

  const startOtpCountdown = useCallback(
    (seconds = 60) => {
      clearCooldownTimer();
      setPhoneCooldownSeconds(seconds);
      cooldownTimerRef.current = setInterval(() => {
        setPhoneCooldownSeconds((prev) => {
          if (prev <= 1) {
            clearCooldownTimer();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    },
    [clearCooldownTimer]
  );

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setAuthInfo(null);
    setAuthBusy(true);
    let isEmbedded = false;
    try {
      isEmbedded = typeof window !== 'undefined' && window.self !== window.top;
    } catch {
      isEmbedded = true;
    }
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const mapped = mapFirebaseAuthError(error, 'Unable to sign in with Google.', { isEmbedded });
      if (mapped) {
        setAuthError(mapped);
      }
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const signUpWithEmail = useCallback(
    async (emailRaw: string, password: string, confirmPassword: string) => {
      setAuthError(null);
      setAuthInfo(null);
      const email = emailRaw.trim();
      const emailErr = validateEmail(email);
      if (emailErr) {
        setAuthError(emailErr);
        return;
      }
      const passErr = validatePasswordDistinctFromPin(password, sessionWalletPinRef.current);
      if (passErr) {
        setAuthError(passErr);
        return;
      }
      if (password !== confirmPassword) {
        setAuthError('Password and confirmation password do not match.');
        return;
      }

      setAuthBusy(true);
      try {
        const cred = await createUserWithEmailAndPassword(auth, email, password);
        sessionLoginPasswordRef.current = password;
        await sendEmailVerification(cred.user).catch(() => undefined);
      } catch (error) {
        setAuthError(mapFirebaseAuthError(error, 'Could not create email account.'));
      } finally {
        setAuthBusy(false);
      }
    },
    []
  );

  const signInWithEmail = useCallback(async (emailRaw: string, password: string) => {
    setAuthError(null);
    setAuthInfo(null);
    const email = emailRaw.trim();
    const emailErr = validateEmail(email);
    if (emailErr) {
      setAuthError(emailErr);
      return;
    }
    if (!password) {
      setAuthError('Enter your password.');
      return;
    }

    setAuthBusy(true);
    try {
      await signInWithEmailAndPassword(auth, email, password);
      sessionLoginPasswordRef.current = password;
    } catch (error) {
      setAuthError(mapFirebaseAuthError(error, 'Unable to log in with email.'));
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const sendPasswordReset = useCallback(async (emailRaw: string) => {
    setAuthError(null);
    setAuthInfo(null);
    const email = emailRaw.trim();
    const emailErr = validateEmail(email);
    if (emailErr) {
      setAuthError(emailErr);
      return;
    }

    setAuthBusy(true);
    try {
      await sendPasswordResetEmail(auth, email);
      setAuthInfo(
        `Password reset email sent to ${email}. Check your Gmail inbox or spam folder.`
      );
    } catch (error) {
      setAuthError(mapFirebaseAuthError(error, 'Unable to send password reset email.'));
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const startPhoneOtp = useCallback(
    async (e164Phone: string, containerId: string, isResend = false) => {
      if (authBusy) return;
      if (isResend && phoneCooldownSeconds > 0) return;

      setAuthError(null);
      setAuthInfo(null);
      setAuthBusy(true);

      try {
        clearRecaptcha();
        recaptchaContainerIdRef.current = containerId;
        const containerEl = typeof document !== 'undefined' ? document.getElementById(containerId) : null;
        if (containerEl) {
          containerEl.innerHTML = '';
        }
        const verifier = new RecaptchaVerifier(auth, containerId, {
          size: 'invisible',
        });
        recaptchaRef.current = verifier;
        const result = await signInWithPhoneNumber(auth, e164Phone, verifier);
        confirmationRef.current = result;
        setPhoneE164Pending(e164Phone);
        setPhoneOtpSent(true);
        setAuthInfo(`6-digit SMS verification code sent to ${e164Phone}.`);
        startOtpCountdown(60);
      } catch (error) {
        clearRecaptcha();
        let isEmbedded = false;
        try {
          isEmbedded = typeof window !== 'undefined' && window.self !== window.top;
        } catch {
          isEmbedded = true;
        }
        setAuthError(mapFirebaseAuthError(error, 'Could not send SMS verification code.', { isEmbedded }));
      } finally {
        setAuthBusy(false);
      }
    },
    [authBusy, phoneCooldownSeconds, clearRecaptcha, startOtpCountdown]
  );

  const confirmPhoneOtp = useCallback(async (rawOtp: string) => {
    const confirmation = confirmationRef.current;
    if (!confirmation) {
      setAuthError('Request a new OTP code first.');
      return;
    }
    const cleanOtp = rawOtp.replace(/\D/g, '').slice(0, 6);
    if (cleanOtp.length !== 6) {
      setAuthError('Enter the 6-digit OTP code sent via SMS.');
      return;
    }

    setAuthError(null);
    setAuthInfo(null);
    setAuthBusy(true);
    try {
      await confirmation.confirm(cleanOtp);
    } catch (error) {
      setAuthError(mapFirebaseAuthError(error, 'Could not verify OTP code.'));
    } finally {
      setAuthBusy(false);
    }
  }, []);

  const logout = useCallback(async () => {
    setAuthError(null);
    setAuthInfo(null);
    sessionLoginPasswordRef.current = '';
    sessionWalletPinRef.current = '';
    resetPhoneAuth();
    await signOut(auth);
  }, [resetPhoneAuth]);

  const checkHandleAvailable = useCallback(
    async (rawHandle: string): Promise<boolean> => {
      const clean = sanitizeHandle(rawHandle);
      if (validateHandle(clean)) return false;
      if (profile && profile.handle === clean) return true;
      const path = `handles/${clean}`;
      try {
        const snap = await getDoc(doc(db, 'handles', clean));
        if (!snap.exists()) return true;
        return Boolean(user && snap.data()?.uid === user.uid);
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, path);
      }
    },
    [profile, user]
  );

  const registerProfile = useCallback(
    async (payload: RegistrationPayload) => {
      if (!user) throw new Error('Sign in required.');

      // Never overwrite an existing user's profile or wallet
      const [existingProfileSnap, existingWalletSnap, existingUserSnap, existingSettingsSnap] =
        await Promise.all([
          getDoc(doc(db, 'publicProfiles', user.uid)),
          getDoc(doc(db, 'wallets', user.uid)),
          getDoc(doc(db, 'users', user.uid)),
          getDoc(doc(db, 'userSettings', user.uid)),
        ]);

      if (existingProfileSnap.exists() && existingWalletSnap.exists()) {
        return;
      }

      const cleanHandle = sanitizeHandle(payload.handle);
      const handleErr = validateHandle(cleanHandle);
      if (handleErr) throw new Error(handleErr);

      const nameErr = validateDisplayName(payload.displayName);
      if (nameErr) throw new Error(nameErr);

      const cleanName = payload.displayName.trim().slice(0, VALIDATION.DISPLAY_NAME_MAX);
      const bio = payload.bio.trim().slice(0, VALIDATION.BIO_MAX);
      const location = payload.location.trim().slice(0, VALIDATION.LOCATION_MAX);
      const verifiedPhone = user.phoneNumber?.trim() || '';
      const phone = (verifiedPhone || payload.phone).trim().slice(0, VALIDATION.PHONE_MAX);
      const cleanEmail = (user.email || '').trim().slice(0, 160);
      const avatarUrl = payload.avatarUrl.slice(0, VALIDATION.AVATAR_URL_MAX);
      const accountNumber = deriveAccountNumber(user.uid);

      const handleRef = doc(db, 'handles', cleanHandle);
      let handleAlreadyOwned = false;
      try {
        const existingHandle = await getDoc(handleRef);
        if (existingHandle.exists()) {
          if (existingHandle.data()?.uid !== user.uid) {
            throw new Error(`@${cleanHandle} is already taken. Try another username.`);
          }
          handleAlreadyOwned = true;
        }
      } catch (err) {
        if (err instanceof Error && err.message.includes('already taken')) {
          throw err;
        }
        handleFirestoreError(err, OperationType.GET, `handles/${cleanHandle}`);
      }

      if (!user.displayName) {
        await updateFirebaseAuthProfile(user, { displayName: cleanName }).catch(() => undefined);
      }

      const phoneKey = phone ? await hashPhoneLookupKey(phone) : null;
      const batch = writeBatch(db);
      const now = serverTimestamp();

      if (!handleAlreadyOwned) {
        batch.set(handleRef, {
          handle: cleanHandle,
          uid: user.uid,
          createdAt: now,
        });
      }

      if (!existingUserSnap.exists()) {
        batch.set(doc(db, 'users', user.uid), {
          uid: user.uid,
          email: cleanEmail,
          phone,
          handle: cleanHandle,
          displayName: cleanName,
          createdAt: now,
          updatedAt: now,
        });
      }

      if (!existingProfileSnap.exists()) {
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
      }

      if (!existingSettingsSnap.exists()) {
        batch.set(doc(db, 'userSettings', user.uid), {
          ...buildDefaultUserSettings(user.uid),
          createdAt: now,
          updatedAt: now,
        });
      }

      // New user wallets ALWAYS start at ₦0.00; existing wallets are never overwritten
      if (!existingWalletSnap.exists()) {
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
      }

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
            biometricCredentialId: settings.biometricCredentialId || '',
            biometricPublicKey: settings.biometricPublicKey || '',
            biometricType: settings.biometricType || '',
            biometricLabel: settings.biometricLabel || '',
            biometricEnrolledAt: settings.biometricEnrolledAt || '',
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
    async (newPin: string, currentPin?: string, loginPassword?: string) => {
      if (!user) throw new Error('Sign in required.');

      const hasPasswordProvider = user.providerData.some((p) => p.providerId === 'password');
      const passwordToCheck = (loginPassword || sessionLoginPasswordRef.current).trim();
      const pinDistinctErr = validatePinDistinctFromPassword(newPin, passwordToCheck);
      if (pinDistinctErr) {
        throw new Error(pinDistinctErr);
      }

      if (hasPasswordProvider && user.email) {
        if (loginPassword && loginPassword.trim()) {
          try {
            const cred = EmailAuthProvider.credential(user.email, loginPassword);
            await reauthenticateWithCredential(user, cred);
            sessionLoginPasswordRef.current = loginPassword;
          } catch {
            throw new Error('Current Login Password is incorrect.');
          }
        } else if (!sessionLoginPasswordRef.current) {
          throw new Error(
            'Enter your Login Password to confirm your Wallet Transfer PIN is different from your Login Password.'
          );
        }
      }

      const idToken = await user.getIdToken();
      const resp = await fetch('/api/wallet/pin/set', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Firebase-Auth': idToken,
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
        sessionWalletPinRef.current = newPin;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `userSettings/${user.uid}`);
      }
    },
    [user, settings]
  );

  const recoverWalletPin = useCallback(
    async (newPin: string, reauthPassword?: string) => {
      if (!user) throw new Error('Sign in required.');

      const cleanPin = newPin.trim();
      const passwordToCheck = (reauthPassword || sessionLoginPasswordRef.current).trim();
      const pinDistinctErr = validatePinDistinctFromPassword(cleanPin, passwordToCheck);
      if (pinDistinctErr) {
        throw new Error(pinDistinctErr);
      }

      const providerIds = user.providerData.map((p) => p.providerId);
      const hasPasswordProvider = providerIds.includes('password');
      const hasGoogleProvider = providerIds.includes('google.com');

      const tokenResult = await user.getIdTokenResult();
      const authTimeMs = Date.parse(tokenResult.authTime || '');
      const isAuthFresh = Number.isFinite(authTimeMs) && Date.now() - authTimeMs <= 240_000;

      if (hasPasswordProvider && user.email) {
        if (reauthPassword && reauthPassword.trim()) {
          try {
            const cred = EmailAuthProvider.credential(user.email, reauthPassword);
            await reauthenticateWithCredential(user, cred);
            sessionLoginPasswordRef.current = reauthPassword;
          } catch (err) {
            const mapped = mapFirebaseAuthError(err, 'Login Password is incorrect.');
            throw new Error(mapped || 'Login Password is incorrect.');
          }
        } else if (!isAuthFresh) {
          throw new Error('Enter your Login Password to verify your identity before resetting your Wallet PIN.');
        }
      } else if (hasGoogleProvider && !isAuthFresh) {
        try {
          await reauthenticateWithPopup(user, googleProvider);
        } catch (err) {
          const mapped = mapFirebaseAuthError(err, 'Please confirm your Google account to reset your Wallet PIN.');
          throw new Error(mapped || 'Google verification was cancelled.');
        }
      } else if (!isAuthFresh) {
        throw new Error(
          'Your sign-in session is older than 5 minutes. Sign out and sign back in with SMS OTP, then reset your Wallet PIN.'
        );
      }

      let idToken = await user.getIdToken(true);
      const sendRecoverRequest = async (token: string) =>
        fetch('/api/wallet/pin/recover', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-Firebase-Auth': token,
          },
          body: JSON.stringify({ newPin: cleanPin }),
        });

      let resp = await sendRecoverRequest(idToken);
      let data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        requiresReauth?: boolean;
        pinHash?: string;
        pinUpdatedAt?: string;
        error?: string;
      };

      if (resp.status === 403 && data.requiresReauth && hasGoogleProvider && !hasPasswordProvider) {
        await reauthenticateWithPopup(user, googleProvider);
        idToken = await user.getIdToken(true);
        resp = await sendRecoverRequest(idToken);
        data = (await resp.json().catch(() => ({}))) as typeof data;
      }

      if (!resp.ok || !data.pinHash) {
        throw new Error(data.error || 'Unable to reset Wallet PIN.');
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
        sessionWalletPinRef.current = cleanPin;
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `userSettings/${user.uid}`);
      }
    },
    [user, settings]
  );

  const changeAccountPassword = useCallback(
    async (
      currentPassword: string,
      newPassword: string,
      currentPinCheck?: string
    ): Promise<string> => {
      if (!user || !user.email) {
        throw new Error(
          'Password login requires an email address on your Firebase account (accounts created with Phone Number sign in via SMS OTP).'
        );
      }

      const hasPasswordProvider = user.providerData.some((p) => p.providerId === 'password');
      if (hasPasswordProvider && currentPassword && newPassword === currentPassword) {
        throw new Error('New password must be different from your current password.');
      }

      const cleanPinCheck = (currentPinCheck || sessionWalletPinRef.current).trim();
      const passDistinctErr = validatePasswordDistinctFromPin(newPassword, cleanPinCheck);
      if (passDistinctErr) {
        throw new Error(passDistinctErr);
      }

      if (settings?.pinSet) {
        if (currentPinCheck && currentPinCheck.trim()) {
          const idToken = await user.getIdToken();
          const verifyResp = await fetch('/api/wallet/pin/verify', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'X-Firebase-Auth': idToken,
            },
            body: JSON.stringify({
              pin: currentPinCheck.trim(),
              pinHash: settings.pinHash || '',
            }),
          });
          const verifyJson = (await verifyResp.json().catch(() => ({}))) as {
            valid?: boolean;
            error?: string;
          };
          if (!verifyResp.ok || !verifyJson.valid) {
            throw new Error(verifyJson.error || 'Current 4-digit Wallet PIN is incorrect.');
          }
          sessionWalletPinRef.current = currentPinCheck.trim();
        } else if (!sessionWalletPinRef.current) {
          throw new Error(
            'Enter your current 4-digit Wallet PIN to verify your Login Password stays different from your Wallet PIN.'
          );
        }
      }

      try {
        if (hasPasswordProvider) {
          if (!currentPassword) {
            throw new Error('Enter your current password to verify your identity.');
          }
          const cred = EmailAuthProvider.credential(user.email, currentPassword);
          await reauthenticateWithCredential(user, cred);
          await updatePassword(user, newPassword);
          sessionLoginPasswordRef.current = newPassword;
          return 'Account password updated successfully.';
        }

        await reauthenticateWithPopup(user, googleProvider);
        const cred = EmailAuthProvider.credential(user.email, newPassword);
        await linkWithCredential(user, cred);
        sessionLoginPasswordRef.current = newPassword;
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
    [user, settings]
  );

  const enrollWalletBiometric = useCallback(
    async (pin?: string) => {
      if (!user || !profile) throw new Error('Sign in required to enroll Fingerprint / Face ID.');
      const idToken = await user.getIdToken();
      const enrolled = await enrollWebAuthnBiometric(
        user.uid,
        profile.handle,
        profile.displayName,
        idToken,
        pin?.trim() || undefined
      );

      const settingsRef = doc(db, 'userSettings', user.uid);
      const now = serverTimestamp();
      try {
        if (settings) {
          await updateDoc(settingsRef, {
            biometricCredentialId: enrolled.biometricCredentialId,
            biometricPublicKey: enrolled.biometricPublicKey,
            biometricType: enrolled.biometricType,
            biometricLabel: enrolled.biometricLabel,
            biometricEnrolledAt: enrolled.biometricEnrolledAt,
            biometricLock: true,
            updatedAt: now,
          });
        } else {
          await setDoc(settingsRef, {
            ...buildDefaultUserSettings(user.uid),
            biometricCredentialId: enrolled.biometricCredentialId,
            biometricPublicKey: enrolled.biometricPublicKey,
            biometricType: enrolled.biometricType,
            biometricLabel: enrolled.biometricLabel,
            biometricEnrolledAt: enrolled.biometricEnrolledAt,
            biometricLock: true,
            createdAt: now,
            updatedAt: now,
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `userSettings/${user.uid}`);
      }
    },
    [user, profile, settings]
  );

  const verifyWalletBiometric = useCallback(async (): Promise<string> => {
    if (!user) throw new Error('Sign in required.');
    const credId = settings?.biometricCredentialId || '';
    if (!credId) {
      throw new Error('Fingerprint / Face ID is not enabled on this wallet yet. Enable it in Wallet Security Settings.');
    }
    if (settings?.biometricType === 'android_ecdsa') {
      throw new Error(
        'This wallet was enrolled using Android native Fingerprint / Face ID. Unlock with your Android app biometric or enter your 4-digit Wallet PIN here.'
      );
    }
    const idToken = await user.getIdToken();
    return verifyWebAuthnBiometric(credId, idToken);
  }, [user, settings]);

  const removeWalletBiometric = useCallback(async () => {
    if (!user || !settings) return;
    const settingsRef = doc(db, 'userSettings', user.uid);
    try {
      await updateDoc(settingsRef, {
        biometricCredentialId: '',
        biometricPublicKey: '',
        biometricType: '',
        biometricLabel: '',
        biometricEnrolledAt: '',
        biometricLock: false,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `userSettings/${user.uid}`);
    }
  }, [user, settings]);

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
    authBusy,
    authError,
    authInfo,
    firestoreError,
    quotaExceeded,
    retryProfileSync,
    phoneE164Pending,
    phoneOtpSent,
    phoneCooldownSeconds,
    setAuthError,
    clearAuthFeedback,
    signInWithGoogle,
    signUpWithEmail,
    signInWithEmail,
    sendPasswordReset,
    startPhoneOtp,
    confirmPhoneOtp,
    resetPhoneAuth,
    logout,
    checkHandleAvailable,
    registerProfile,
    updateProfile,
    saveSettings,
    updateAccountPhone,
    setOrChangeWalletPin,
    recoverWalletPin,
    changeAccountPassword,
    enrollWalletBiometric,
    verifyWalletBiometric,
    removeWalletBiometric,
  };
}
