import React, { useEffect, useState } from 'react';
import { sendEmailVerification, type User } from 'firebase/auth';
import {
  ArrowLeft,
  Bell,
  BellOff,
  BellRing,
  Check,
  ChevronRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  Fingerprint,
  HelpCircle,
  Info,
  KeyRound,
  Loader2,
  Lock,
  LogOut,
  Mail,
  Send,
  Shield,
  ShieldAlert,
  User as UserIcon,
  UserX,
} from 'lucide-react';
import type { ProfileUpdatePayload, SettingsUpdatePayload } from '../hooks/useAuthAndProfile';
import {
  disableWebPushNotifications,
  enableWebPushNotifications,
  getActiveWebPushEndpoint,
  getNotificationPermission,
  isIosSafariWithoutPwa,
  isWebPushSupported,
  sendPushPreferenceUpdate,
  sendTestPushNotification,
} from '../lib/pushNotifications';
import { deriveAccountNumber } from '../lib/validation';
import type {
  BlockedUser,
  PrivacyLevel,
  PublicProfile,
  SupportCategory,
  UserAccount,
  UserSettings,
} from '../types';
import { Avatar } from './Avatar';
import { PWAInstallButton } from './PWAInstallButton';

type SettingsSection =
  | 'menu'
  | 'account'
  | 'password'
  | 'privacy'
  | 'notifications'
  | 'security'
  | 'wallet_pin'
  | 'blocked'
  | 'help'
  | 'about';

interface SettingsViewProps {
  firebaseUser: User;
  profile: PublicProfile;
  account: UserAccount | null;
  settings: UserSettings;
  blockedUsers: BlockedUser[];
  initialSection?: SettingsSection;
  autoPrepareZip?: boolean;
  onConsumeAutoPrepareZip?: () => void;
  onBackToProfile: () => void;
  onEditProfile: () => void;
  onUpdateProfile: (payload: ProfileUpdatePayload) => Promise<void>;
  onSaveSettings: (partial: SettingsUpdatePayload) => Promise<void>;
  onUpdatePhone: (phone: string) => Promise<void>;
  onSetOrChangePin: (
    newPin: string,
    currentPin?: string,
    loginPassword?: string
  ) => Promise<void>;
  onRecoverPin: (newPin: string, reauthPassword?: string) => Promise<void>;
  onSendPasswordReset?: (email: string) => Promise<void>;
  onChangePassword: (
    currentPassword: string,
    newPassword: string,
    currentPinCheck?: string
  ) => Promise<string>;
  onEnrollBiometric?: (pin?: string) => Promise<void>;
  onRemoveBiometric?: () => Promise<void>;
  onVerifyBiometric?: () => Promise<string>;
  onUnblockUser: (blockedUid: string) => Promise<void>;
  onSubmitSupport: (input: {
    category: SupportCategory;
    subject: string;
    message: string;
  }) => Promise<void>;
  onSignOut: () => Promise<void>;
}

export function SettingsView({
  firebaseUser,
  profile,
  account,
  settings,
  blockedUsers,
  initialSection = 'menu',
  autoPrepareZip = false,
  onConsumeAutoPrepareZip,
  onBackToProfile,
  onEditProfile,
  onUpdateProfile,
  onSaveSettings,
  onUpdatePhone,
  onSetOrChangePin,
  onRecoverPin,
  onSendPasswordReset,
  onChangePassword,
  onEnrollBiometric,
  onRemoveBiometric,
  onVerifyBiometric,
  onUnblockUser,
  onSubmitSupport,
  onSignOut,
}: SettingsViewProps) {
  const [section, setSection] = useState<SettingsSection>(initialSection);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Account info
  const [phoneInput, setPhoneInput] = useState(account?.phone || '');
  const [copiedAcct, setCopiedAcct] = useState(false);
  const [sendingVerification, setSendingVerification] = useState(false);

  // Change password
  const hasPasswordProvider = firebaseUser.providerData.some((p) => p.providerId === 'password');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordVerifyPin, setPasswordVerifyPin] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);

  // Wallet PIN
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinVerifyPassword, setPinVerifyPassword] = useState('');
  const [forgotPinMode, setForgotPinMode] = useState(false);
  const [sendingReset, setSendingReset] = useState(false);
  const [biometricPinInput, setBiometricPinInput] = useState('');
  const [biometricBusy, setBiometricBusy] = useState(false);

  // Help & Support
  const [supportCategory, setSupportCategory] = useState<SupportCategory>('Wallet & Payments');
  const [supportSubject, setSupportSubject] = useState('');
  const [supportMessage, setSupportMessage] = useState('');

  // Project source ZIP export (owner only)
  const isProjectOwner = firebaseUser.email?.toLowerCase() === 'nmaju78@gmail.com';
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [zipBlob, setZipBlob] = useState<Blob | null>(null);
  const [zipBlobUrl, setZipBlobUrl] = useState<string | null>(null);
  const [directDownloadUrl, setDirectDownloadUrl] = useState<string | null>(null);
  const [copiedZipLink, setCopiedZipLink] = useState(false);

  // Background push notifications
  const pushSupported = isWebPushSupported();
  const iosNeedsPwa = isIosSafariWithoutPwa();
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushPermission, setPushPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    getNotificationPermission()
  );
  const [pushBusy, setPushBusy] = useState(false);
  const [pushTestBusy, setPushTestBusy] = useState(false);

  useEffect(() => {
    return () => {
      if (zipBlobUrl) {
        URL.revokeObjectURL(zipBlobUrl);
      }
    };
  }, [zipBlobUrl]);

  useEffect(() => {
    if (!autoPrepareZip) return;
    onConsumeAutoPrepareZip?.();
    if (isProjectOwner && !zipBlob && !downloadingZip) {
      void handleDownloadProjectZip();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPrepareZip, isProjectOwner]);

  const accountNumber = profile.accountNumber || deriveAccountNumber(profile.uid);

  const openSection = (next: SettingsSection) => {
    setStatusMessage(null);
    setErrorMessage(null);
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setPasswordVerifyPin('');
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setPinVerifyPassword('');
    setForgotPinMode(false);
    setSendingReset(false);
    setSection(next);
  };

  useEffect(() => {
    if (section !== 'notifications') return;
    let active = true;
    setPushPermission(getNotificationPermission());
    void getActiveWebPushEndpoint().then((endpoint) => {
      if (active) setPushEnabled(Boolean(endpoint));
    });
    return () => {
      active = false;
    };
  }, [section]);

  const handleToggleSetting = async (key: keyof SettingsUpdatePayload, value: boolean) => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await onSaveSettings({ [key]: value });
      if (
        key === 'notifyLikes' ||
        key === 'notifyComments' ||
        key === 'notifyMessages' ||
        key === 'notifyPayments'
      ) {
        const nextPrefs = {
          notifyLikes: key === 'notifyLikes' ? value : settings.notifyLikes,
          notifyComments: key === 'notifyComments' ? value : settings.notifyComments,
          notifyMessages: key === 'notifyMessages' ? value : settings.notifyMessages,
          notifyPayments: key === 'notifyPayments' ? value : settings.notifyPayments,
        };
        void sendPushPreferenceUpdate(firebaseUser, nextPrefs);
      }
      setStatusMessage('Preference updated.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save preference.');
    }
  };

  const handleToggleBackgroundPush = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setPushBusy(true);
    try {
      if (pushEnabled) {
        await disableWebPushNotifications(firebaseUser);
        setPushEnabled(false);
        setStatusMessage('Background notifications turned off for this device.');
      } else {
        await enableWebPushNotifications(firebaseUser, settings);
        setPushEnabled(true);
        setPushPermission(getNotificationPermission());
        setStatusMessage(
          'Background notifications are now active. You will get alerts even when the app is closed.'
        );
      }
    } catch (err) {
      setPushPermission(getNotificationPermission());
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not update background notifications.'
      );
    } finally {
      setPushBusy(false);
    }
  };

  const handleSendTestPush = async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    setPushTestBusy(true);
    try {
      const result = await sendTestPushNotification(firebaseUser);
      if (result.webDelivered > 0) {
        setStatusMessage('Test notification sent! Check your device notification tray.');
      } else if (result.androidQueued) {
        setStatusMessage('Test alert queued for your Android app.');
      } else {
        setStatusMessage('Enable background notifications on this device first to receive alerts.');
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Could not send test notification.');
    } finally {
      setPushTestBusy(false);
    }
  };

  const handleEnrollBiometric = async () => {
    if (!onEnrollBiometric) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setBiometricBusy(true);
    try {
      await onEnrollBiometric(biometricPinInput || undefined);
      setBiometricPinInput('');
      setStatusMessage('Fingerprint / Face ID enrolled and linked to your JN Wallet.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to enable Fingerprint / Face ID.');
    } finally {
      setBiometricBusy(false);
    }
  };

  const handleTestBiometric = async () => {
    if (!onVerifyBiometric) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setBiometricBusy(true);
    try {
      await onVerifyBiometric();
      setStatusMessage('Fingerprint / Face ID verified cleanly.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Biometric test failed.');
    } finally {
      setBiometricBusy(false);
    }
  };

  const handleRemoveBiometric = async () => {
    if (!onRemoveBiometric) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setBiometricBusy(true);
    try {
      await onRemoveBiometric();
      setStatusMessage('Fingerprint / Face ID removed from this wallet.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to remove biometrics.');
    } finally {
      setBiometricBusy(false);
    }
  };

  const handleSavePhone = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await onUpdatePhone(phoneInput);
      setStatusMessage('Phone number saved and synced.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to update phone number.');
    } finally {
      setSaving(false);
    }
  };

  const handleSendVerificationEmail = async () => {
    if (!firebaseUser.email || firebaseUser.emailVerified || sendingVerification) return;
    setSendingVerification(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await sendEmailVerification(firebaseUser);
      setStatusMessage(
        `Verification link sent to ${firebaseUser.email}. Check your inbox or spam folder.`
      );
    } catch (err) {
      const code = typeof err === 'object' && err && 'code' in err ? String((err as { code?: unknown }).code) : '';
      if (code === 'auth/too-many-requests') {
        setErrorMessage('Too many verification emails requested recently. Please wait a few minutes before retrying.');
      } else {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to send verification email.');
      }
    } finally {
      setSendingVerification(false);
    }
  };

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    if (newPassword !== confirmPassword) {
      setErrorMessage('New password and confirmation do not match.');
      return;
    }
    setSaving(true);
    try {
      const msg = await onChangePassword(
        currentPassword,
        newPassword,
        settings.pinSet ? passwordVerifyPin : undefined
      );
      setStatusMessage(msg);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordVerifyPin('');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Password update failed.');
    } finally {
      setSaving(false);
    }
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    if (!/^\d{4}$/.test(newPin)) {
      setErrorMessage('New Wallet PIN must be exactly 4 numeric digits.');
      return;
    }
    if (newPin !== confirmPin) {
      setErrorMessage('New PIN and confirmation do not match.');
      return;
    }
    if (settings.pinSet && forgotPinMode) {
      if (hasPasswordProvider && !pinVerifyPassword.trim()) {
        setErrorMessage('Enter your Account Login Password to verify your identity.');
        return;
      }
      setSaving(true);
      try {
        await onRecoverPin(newPin, hasPasswordProvider ? pinVerifyPassword : undefined);
        setStatusMessage('Wallet PIN recovered and updated with salted scrypt hash.');
        setCurrentPin('');
        setNewPin('');
        setConfirmPin('');
        setPinVerifyPassword('');
        setForgotPinMode(false);
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Unable to recover Wallet PIN.');
      } finally {
        setSaving(false);
      }
      return;
    }

    setSaving(true);
    try {
      await onSetOrChangePin(
        newPin,
        settings.pinSet ? currentPin : undefined,
        hasPasswordProvider ? pinVerifyPassword : undefined
      );
      setStatusMessage(
        settings.pinSet
          ? 'Wallet PIN changed and secured with salted scrypt hash.'
          : '4-digit Wallet PIN created and secured.'
      );
      setCurrentPin('');
      setNewPin('');
      setConfirmPin('');
      setPinVerifyPassword('');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to update Wallet PIN.');
    } finally {
      setSaving(false);
    }
  };

  const handlePrivacyFieldChange = async (
    field:
      | 'privacyBio'
      | 'privacyWork'
      | 'privacySchool'
      | 'privacyRelationship'
      | 'privacyLocation',
    value: PrivacyLevel
  ) => {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await onUpdateProfile({
        displayName: profile.displayName,
        handle: profile.handle,
        bio: profile.bio || '',
        work: profile.work || '',
        school: profile.school || '',
        relationshipStatus: profile.relationshipStatus || '',
        location: profile.location || '',
        avatarUrl: profile.avatarUrl || '',
        coverUrl: profile.coverUrl || '',
        privacyBio: profile.privacyBio || 'public',
        privacyWork: profile.privacyWork || 'public',
        privacySchool: profile.privacySchool || 'public',
        privacyRelationship: profile.privacyRelationship || 'followers',
        privacyLocation: profile.privacyLocation || 'public',
        [field]: value,
      });
      setStatusMessage('Profile privacy updated.');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to update privacy setting.');
    }
  };

  const handleSupportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    setStatusMessage(null);
    setSaving(true);
    try {
      await onSubmitSupport({
        category: supportCategory,
        subject: supportSubject,
        message: supportMessage,
      });
      setStatusMessage('Support request submitted. Our team will review it shortly.');
      setSupportSubject('');
      setSupportMessage('');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to submit support request.');
    } finally {
      setSaving(false);
    }
  };

  const handleCopyDirectZipLink = async () => {
    if (!directDownloadUrl) return;
    try {
      await navigator.clipboard.writeText(directDownloadUrl);
      setCopiedZipLink(true);
      setStatusMessage(
        'Direct download link copied (valid for 10 minutes). Paste it into a normal Chrome tab if your PWA intercepts links.'
      );
      setTimeout(() => setCopiedZipLink(false), 2500);
    } catch {
      setErrorMessage('Could not copy link automatically. Use "Save / Share ZIP to Phone Files" instead.');
    }
  };

  const handleShareOrSaveZip = async () => {
    if (!zipBlob) return;
    setErrorMessage(null);
    try {
      const zipFile = new File([zipBlob], 'jn-connect-project.zip', { type: 'application/zip' });
      if (typeof navigator.share === 'function' && navigator.canShare?.({ files: [zipFile] })) {
        await navigator.share({
          title: 'jn-connect-project.zip',
          files: [zipFile],
        });
        setStatusMessage('ZIP shared/saved successfully.');
        return;
      }
      if (zipBlobUrl) {
        const link = document.createElement('a');
        link.href = zipBlobUrl;
        link.download = 'jn-connect-project.zip';
        document.body.appendChild(link);
        link.click();
        link.remove();
        setStatusMessage('Triggered download of jn-connect-project.zip.');
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setErrorMessage(err instanceof Error ? err.message : 'Unable to save ZIP file.');
    }
  };

  const handleDownloadProjectZip = async () => {
    if (!isProjectOwner || downloadingZip) return;
    setDownloadingZip(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      let idToken = await firebaseUser.getIdToken();

      // Step 1: Request a 10-minute ticket via JSON body (zero Bearer headers that proxies could intercept)
      let ticketPath: string | null = null;
      let ticketResp = await fetch('/api/export/project-zip-ticket', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });
      if (ticketResp.status === 401) {
        idToken = await firebaseUser.getIdToken(true);
        ticketResp = await fetch('/api/export/project-zip-ticket', {
          method: 'POST',
          cache: 'no-store',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        });
      }

      if (ticketResp.ok) {
        const ticketData = (await ticketResp.json().catch(() => null)) as { downloadPath?: string } | null;
        if (ticketData?.downloadPath) {
          ticketPath = ticketData.downloadPath;
          const ticketUrl = new URL(ticketData.downloadPath, window.location.origin).toString();
          setDirectDownloadUrl(ticketUrl);
        }
      } else if (ticketResp.status !== 403 && ticketResp.status !== 405) {
        const rawErr = await ticketResp.text().catch(() => '');
        let parsedMsg: string | undefined;
        try {
          parsedMsg = (JSON.parse(rawErr) as { error?: string })?.error;
        } catch {
          parsedMsg = undefined;
        }
        if (parsedMsg) {
          throw new Error(parsedMsg);
        }
      }

      // Step 2: Fetch ZIP via ticket (or GET with raw X-Jn-Token header if POST ticket was blocked by proxy)
      const zipResp = await fetch(ticketPath || '/api/export/project-zip', {
        cache: 'no-store',
        headers: ticketPath ? { Accept: 'application/zip' } : { 'X-Jn-Token': idToken },
      });

      if (!zipResp.ok) {
        const rawErr = await zipResp.text().catch(() => '');
        let parsedMsg: string | undefined;
        try {
          parsedMsg = (JSON.parse(rawErr) as { error?: string })?.error;
        } catch {
          parsedMsg = undefined;
        }
        const snippet = rawErr.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
        throw new Error(
          parsedMsg ||
            `Could not download ZIP (HTTP ${zipResp.status}${snippet ? `: ${snippet}` : ''}).`
        );
      }

      const contentType = zipResp.headers.get('content-type') || '';
      if (!contentType.includes('zip') && !contentType.includes('octet-stream')) {
        throw new Error(
          `Unexpected response (${contentType || 'unknown'}). Use Copy Direct Link below and open it in a normal Chrome tab.`
        );
      }

      const blob = await zipResp.blob();
      if (zipBlobUrl) {
        URL.revokeObjectURL(zipBlobUrl);
      }
      const nextBlobUrl = URL.createObjectURL(blob);
      setZipBlob(blob);
      setZipBlobUrl(nextBlobUrl);

      // Same-document anchor download (never target=_blank so Android PWA won't reopen the app)
      const link = document.createElement('a');
      link.href = nextBlobUrl;
      link.download = 'jn-connect-project.zip';
      document.body.appendChild(link);
      link.click();
      link.remove();

      const sizeMb = (blob.size / (1024 * 1024)).toFixed(2);
      setStatusMessage(
        `jn-connect-project.zip ready (${sizeMb} MB). Check your Downloads folder, or tap "Save / Share ZIP to Phone Files" below.`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to download project ZIP.');
    } finally {
      setDownloadingZip(false);
    }
  };

  const sectionTitleMap: Record<SettingsSection, string> = {
    menu: 'Settings',
    account: 'Account Information',
    password: hasPasswordProvider ? 'Change Password' : 'Create Account Password',
    privacy: 'Privacy Settings',
    notifications: 'Notification Settings',
    security: 'Security Settings',
    wallet_pin: 'Wallet PIN Settings',
    blocked: 'Blocked Users',
    help: 'Help & Support',
    about: 'About JN CONNECT',
  };

  const renderFeedback = () => (
    <>
      {statusMessage && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium">
          {statusMessage}
        </div>
      )}
      {errorMessage && (
        <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 font-medium">
          {errorMessage}
        </div>
      )}
    </>
  );

  return (
    <div className="space-y-4 pb-24 lg:pb-10">
      <div className="bg-white rounded-3xl border border-slate-200/85 overflow-hidden shadow-xs">
        <div className="px-5 py-4 border-b border-slate-100 flex items-center gap-3">
          <button
            type="button"
            onClick={() => (section === 'menu' ? onBackToProfile() : openSection('menu'))}
            aria-label="Back"
            className="min-h-[44px] min-w-[44px] -ml-2 rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="font-display text-lg font-bold text-slate-900 truncate">
            {sectionTitleMap[section]}
          </h1>
        </div>

        {/* Main Settings Directory */}
        {section === 'menu' && (
          <>
            <PWAInstallButton variant="card" className="mx-4 mt-4 mb-1" />
            {isProjectOwner && (
              <div className="mx-4 mt-3 mb-2 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2.5">
                {renderFeedback()}
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-emerald-950">
                      Download Complete Project (.zip)
                    </p>
                    <p className="text-xs text-emerald-800 mt-0.5 leading-relaxed">
                      Includes the full web app, server.ts, Firebase rules, GitHub Actions workflow, and native /android Kotlin project (without secret keys).
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDownloadProjectZip()}
                  disabled={downloadingZip}
                  className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {downloadingZip ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>{downloadingZip ? 'Preparing ZIP…' : 'Download jn-connect-project.zip'}</span>
                </button>
                {zipBlob && (
                  <button
                    type="button"
                    onClick={() => void handleShareOrSaveZip()}
                    className="w-full min-h-[44px] rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100/60 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Save / Share ZIP to Phone Files</span>
                  </button>
                )}
                {directDownloadUrl && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <a
                      href={directDownloadUrl}
                      download="jn-connect-project.zip"
                      target="_top"
                      className="w-full min-h-[40px] rounded-xl bg-emerald-100/80 text-emerald-900 hover:bg-emerald-200/70 text-xs font-semibold flex items-center justify-center gap-2"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Direct Download Link</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopyDirectZipLink()}
                      className="w-full min-h-[40px] rounded-xl bg-white border border-emerald-200 text-emerald-900 hover:bg-emerald-100/60 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {copiedZipLink ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedZipLink ? 'Link Copied!' : 'Copy Direct Link'}</span>
                    </button>
                  </div>
                )}
                <p className="text-[11px] text-emerald-800/85 leading-relaxed">
                  On Android, if a download link re-opens the installed app, tap <strong>Save / Share ZIP to Phone Files</strong> above or tap <strong>Copy Direct Link</strong> and paste it into Chrome.
                </p>
              </div>
            )}
            <div className="divide-y divide-slate-100">
              <SettingsRow
                icon={UserIcon}
                title="Edit Profile"
                subtitle="Name, username, bio, work, school, photos"
                onClick={onEditProfile}
              />
              <SettingsRow
                icon={Info}
                title="Account Information"
                subtitle={`@${profile.handle} · Wallet Acct ${accountNumber}`}
                onClick={() => openSection('account')}
              />
              <SettingsRow
                icon={KeyRound}
                title="Change Password"
                subtitle={
                  !firebaseUser.email
                    ? 'Phone OTP sign-in active (no password needed)'
                    : hasPasswordProvider
                    ? 'Update your sign-in password'
                    : 'Set a password alongside Google Sign-In'
                }
                onClick={() => openSection('password')}
              />
              <SettingsRow
                icon={Lock}
                title="Privacy Settings"
                subtitle="Profile field visibility, DMs & phone lookup"
                onClick={() => openSection('privacy')}
              />
              <SettingsRow
                icon={Bell}
                title="Notification Settings"
                subtitle="Likes, comments, chat & payment alerts"
                onClick={() => openSection('notifications')}
              />
              <SettingsRow
                icon={Shield}
                title="Security Settings"
                subtitle={
                  settings.biometricCredentialId
                    ? `Fingerprint/Face ID & PIN protected`
                    : 'Verification, biometrics & login alerts'
                }
                onClick={() => openSection('security')}
              />
              <SettingsRow
                icon={ShieldAlert}
                title="Wallet PIN & Biometrics"
                subtitle={
                  settings.biometricCredentialId
                    ? `4-digit PIN & ${settings.biometricLabel || 'Biometrics'} active`
                    : settings.pinSet
                    ? '4-digit PIN active (hashed)'
                    : 'Required before transfers & bill payments'
                }
                onClick={() => openSection('wallet_pin')}
              />
              <SettingsRow
                icon={UserX}
                title="Blocked Users"
                subtitle={`${blockedUsers.length} blocked account(s)`}
                onClick={() => openSection('blocked')}
              />
              <SettingsRow
                icon={HelpCircle}
                title="Help and Support"
                subtitle="FAQs, payment verification & support tickets"
                onClick={() => openSection('help')}
              />
              <SettingsRow
                icon={Info}
                title="About JN CONNECT"
                subtitle="Platform overview & payment architecture"
                onClick={() => openSection('about')}
              />
              <button
                type="button"
                onClick={() => void onSignOut()}
                className="w-full px-5 py-4 flex items-center justify-between gap-3 hover:bg-rose-50 text-left cursor-pointer min-h-[60px]"
              >
                <div className="flex items-center gap-3.5 text-rose-600">
                  <div className="w-10 h-10 rounded-xl bg-rose-50 flex items-center justify-center shrink-0">
                    <LogOut className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold">Logout</p>
                    <p className="text-xs text-rose-500">Sign out of this device</p>
                  </div>
                </div>
              </button>
            </div>
          </>
        )}

        {/* 1. Account Information */}
        {section === 'account' && (
          <div className="p-5 sm:p-6 space-y-4">
            {renderFeedback()}
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between py-2 border-b border-slate-100 gap-4">
                <span className="text-xs text-slate-500">Email</span>
                <span className="font-medium text-slate-900 truncate">
                  {account?.email || firebaseUser.email || 'Not linked (Phone Sign-In)'}
                </span>
              </div>
              {firebaseUser.email && (
                <div className="flex items-center justify-between py-2 border-b border-slate-100 gap-4">
                  <span className="text-xs text-slate-500">Email Status</span>
                  {firebaseUser.emailVerified ? (
                    <span className="text-xs font-semibold text-emerald-700">Verified</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void handleSendVerificationEmail()}
                      disabled={sendingVerification}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {sendingVerification ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Mail className="w-3.5 h-3.5" />
                      )}
                      <span>{sendingVerification ? 'Sending...' : 'Send Verification Email'}</span>
                    </button>
                  )}
                </div>
              )}
              {firebaseUser.phoneNumber && (
                <div className="flex items-center justify-between py-2 border-b border-slate-100 gap-4">
                  <span className="text-xs text-slate-500">Verified Phone</span>
                  <span className="font-mono-num font-medium text-emerald-700 truncate">
                    {firebaseUser.phoneNumber}
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between py-2 border-b border-slate-100 gap-4">
                <span className="text-xs text-slate-500">Username</span>
                <span className="font-mono text-slate-900">@{profile.handle}</span>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-slate-100 gap-4">
                <span className="text-xs text-slate-500">JN Wallet Account No.</span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(accountNumber);
                    setCopiedAcct(true);
                    setTimeout(() => setCopiedAcct(false), 1600);
                  }}
                  className="inline-flex items-center gap-1.5 font-mono-num font-bold text-emerald-700 cursor-pointer"
                >
                  <span>{accountNumber}</span>
                  {copiedAcct ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                </button>
              </div>
              <div className="flex items-center justify-between py-2 border-b border-slate-100 gap-4">
                <span className="text-xs text-slate-500">User ID</span>
                <span className="font-mono text-xs text-slate-600 truncate max-w-[200px]">
                  {profile.uid}
                </span>
              </div>
            </div>

            <form onSubmit={handleSavePhone} className="space-y-3 pt-2">
              <label className="block text-xs font-semibold text-slate-700">
                Phone Number (Private · Optional for Naira Transfers)
              </label>
              <input
                type="tel"
                value={phoneInput}
                onChange={(e) => setPhoneInput(e.target.value)}
                placeholder="e.g. 0803 123 4567"
                maxLength={32}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900"
              />
              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[44px] rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Save Phone Number</span>
              </button>
            </form>
          </div>
        )}

        {/* 2. Change Password */}
        {section === 'password' && (
          <form onSubmit={handlePasswordSubmit} className="p-5 sm:p-6 space-y-4">
            {renderFeedback()}
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 leading-relaxed">
              <strong>Security Rule:</strong> Your Account Login Password and your 4-Digit Wallet
              Transfer PIN must always remain different.
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {!firebaseUser.email
                ? 'You signed in with Phone Number SMS verification, so your account uses 6-digit OTP verification instead of a password.'
                : hasPasswordProvider
                ? 'Verify your current password before setting a new password (minimum 8 characters with letters and numbers).'
                : 'Your account currently signs in via Google. Creating a password links an email/password credential to your existing account.'}
            </p>

            {hasPasswordProvider && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Current Password
                </label>
                <div className="relative">
                  <input
                    type={showPasswords ? 'text' : 'password'}
                    required
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 pr-11 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPasswords((v) => !v)}
                    aria-label="Toggle password visibility"
                    className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 cursor-pointer"
                  >
                    {showPasswords ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                New Login Password
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters (letters + numbers)"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Confirm New Password
              </label>
              <input
                type={showPasswords ? 'text' : 'password'}
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
              />
            </div>

            {settings.pinSet && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Current 4-Digit Wallet PIN (confirms Password ≠ PIN)
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  required
                  value={passwordVerifyPin}
                  onChange={(e) =>
                    setPasswordVerifyPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                  }
                  placeholder="••••"
                  className="w-full min-h-[48px] px-4 rounded-xl border border-slate-200 bg-slate-50 font-mono-num text-lg tracking-widest"
                />
              </div>
            )}

            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[48px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{hasPasswordProvider ? 'Update Password' : 'Create & Link Password'}</span>
            </button>
          </form>
        )}

        {/* 3. Privacy Settings */}
        {section === 'privacy' && (
          <div className="p-5 sm:p-6 space-y-5">
            {renderFeedback()}
            <div>
              <h2 className="text-xs font-semibold text-slate-500 mb-3">
                Profile Field Visibility
              </h2>
              <div className="space-y-3">
                {(
                  [
                    { key: 'privacyBio', label: 'Bio / About Me', value: profile.privacyBio || 'public' },
                    { key: 'privacyWork', label: 'Work / Occupation', value: profile.privacyWork || 'public' },
                    { key: 'privacySchool', label: 'College / School', value: profile.privacySchool || 'public' },
                    {
                      key: 'privacyRelationship',
                      label: 'Relationship Status',
                      value: profile.privacyRelationship || 'followers',
                    },
                    { key: 'privacyLocation', label: 'City / Location', value: profile.privacyLocation || 'public' },
                  ] as const
                ).map((item) => (
                  <div
                    key={item.key}
                    className="flex items-center justify-between gap-3 py-2 border-b border-slate-100"
                  >
                    <span className="text-sm font-medium text-slate-800">{item.label}</span>
                    <select
                      value={item.value}
                      onChange={(e) =>
                        void handlePrivacyFieldChange(item.key, e.target.value as PrivacyLevel)
                      }
                      className="min-h-[38px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800"
                    >
                      <option value="public">Public</option>
                      <option value="followers">Followers</option>
                      <option value="only_me">Only Me</option>
                    </select>
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-3 pt-2">
              <h2 className="text-xs font-semibold text-slate-500">Messaging & Discovery</h2>
              <div className="flex items-center justify-between gap-3 py-2 border-b border-slate-100">
                <div>
                  <p className="text-sm font-medium text-slate-800">Allow Direct Messages From</p>
                  <p className="text-xs text-slate-500">Choose who can initiate private chats</p>
                </div>
                <select
                  value={settings.allowDmsFrom}
                  onChange={(e) =>
                    void onSaveSettings({
                      allowDmsFrom: e.target.value as 'everyone' | 'followers',
                    })
                  }
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-semibold text-slate-800"
                >
                  <option value="everyone">Everyone</option>
                  <option value="followers">Followers Only</option>
                </select>
              </div>

              <ToggleRow
                label="Allow Payment Lookup by Phone Number"
                description="Lets friends find your wallet via hashed phone match without exposing your number"
                checked={settings.privacyPhoneLookup}
                onChange={(v) => void handleToggleSetting('privacyPhoneLookup', v)}
              />
              <ToggleRow
                label="Show Profile in Friend Discovery"
                description="Include your profile card in suggested members"
                checked={settings.profileDiscoverable}
                onChange={(v) => void handleToggleSetting('profileDiscoverable', v)}
              />
            </div>
          </div>
        )}

        {/* 4. Notification Settings */}
        {section === 'notifications' && (
          <div className="p-5 sm:p-6 space-y-4">
            {renderFeedback()}
            <div className="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-200/80 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                    {pushEnabled ? <BellRing className="w-5 h-5" /> : <Bell className="w-5 h-5" />}
                  </div>
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      Background Alerts (When App Is Closed)
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed mt-0.5">
                      Receive instant alerts for messages, calls, payments, likes, and comments even when you are not using JN CONNECT.
                    </p>
                  </div>
                </div>
              </div>

              {iosNeedsPwa && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                  On iPhone or iPad, tap <strong>Share → Add to Home Screen</strong> first, then open JN CONNECT from your home screen to turn on background alerts.
                </p>
              )}

              {!iosNeedsPwa && !pushSupported && (
                <p className="text-xs text-slate-600 bg-white/80 border border-slate-200 rounded-xl px-3 py-2">
                  This browser does not support background web push. Install the JN CONNECT Android app or use Chrome/Edge/Safari on your home screen.
                </p>
              )}

              {pushSupported && !iosNeedsPwa && pushPermission === 'denied' && (
                <p className="text-xs text-rose-800 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                  Notifications are blocked in your browser settings. Enable notification permission for this site to receive alerts.
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <button
                  type="button"
                  disabled={pushBusy || (!pushSupported && !iosNeedsPwa)}
                  onClick={() => void handleToggleBackgroundPush()}
                  className={`min-h-[40px] px-4 rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors disabled:opacity-60 ${
                    pushEnabled
                      ? 'bg-white border border-slate-300 text-slate-800 hover:bg-slate-100'
                      : 'bg-emerald-600 text-white hover:bg-emerald-700'
                  }`}
                >
                  {pushBusy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : pushEnabled ? (
                    <BellOff className="w-4 h-4" />
                  ) : (
                    <BellRing className="w-4 h-4" />
                  )}
                  <span>{pushEnabled ? 'Turn Off Alerts' : 'Enable Background Alerts'}</span>
                </button>

                <button
                  type="button"
                  disabled={pushTestBusy || !pushEnabled}
                  onClick={() => void handleSendTestPush()}
                  className="min-h-[40px] px-3.5 rounded-xl bg-white border border-emerald-200 text-emerald-800 hover:bg-emerald-100/70 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-50"
                >
                  {pushTestBusy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>Send Test Notification</span>
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              <ToggleRow
                label="Post Likes"
                description="Notify when friends like your photos or reels"
                checked={settings.notifyLikes}
                onChange={(v) => void handleToggleSetting('notifyLikes', v)}
              />
              <ToggleRow
                label="Comments & Replies"
                description="Notify when someone comments on your posts"
                checked={settings.notifyComments}
                onChange={(v) => void handleToggleSetting('notifyComments', v)}
              />
              <ToggleRow
                label="Private Messages"
                description="Alert on new direct messages and chat payment cards"
                checked={settings.notifyMessages}
                onChange={(v) => void handleToggleSetting('notifyMessages', v)}
              />
              <ToggleRow
                label="Wallet & Bill Receipts"
                description="Alert on Naira transfers, airtime, data, and utility payments"
                checked={settings.notifyPayments}
                onChange={(v) => void handleToggleSetting('notifyPayments', v)}
              />
            </div>
          </div>
        )}

        {/* 5. Security Settings */}
        {section === 'security' && (
          <div className="p-5 sm:p-6 space-y-4">
            {renderFeedback()}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Email Verification</span>
                <span className="font-semibold text-emerald-700">
                  {firebaseUser.emailVerified ? 'Verified' : 'Pending'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Wallet PIN Protection</span>
                <span className="font-semibold text-slate-900">
                  {settings.pinSet ? 'Enabled (scrypt salted hash)' : 'Not Set'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Fingerprint / Face ID</span>
                <span className={`font-semibold ${settings.biometricCredentialId ? 'text-emerald-700' : 'text-slate-600'}`}>
                  {settings.biometricCredentialId ? settings.biometricLabel || 'Active Passkey' : 'Not Enrolled'}
                </span>
              </div>
            </div>

            {/* Fingerprint / Face ID Card */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 space-y-3">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <Fingerprint className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-bold text-slate-900">Fingerprint & Face ID Wallet Lock</p>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Unlock your Wallet and approve Naira transfers with Face ID, Touch ID, Windows Hello, or Android Biometrics.
                  </p>
                </div>
              </div>

              {!settings.biometricCredentialId ? (
                <div className="space-y-2.5">
                  {settings.pinSet && (
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Enter Current 4-Digit Wallet PIN to Enroll Biometrics
                      </label>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        value={biometricPinInput}
                        onChange={(e) => setBiometricPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
                        placeholder="••••"
                        className="w-full min-h-[42px] px-3.5 rounded-xl border border-slate-200 bg-white font-mono-num text-base tracking-[0.35em] text-center"
                      />
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={biometricBusy}
                    onClick={() => void handleEnrollBiometric()}
                    className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                  >
                    {biometricBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Fingerprint className="w-4 h-4" />}
                    <span>Enable Fingerprint / Face ID</span>
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={biometricBusy}
                    onClick={() => void handleTestBiometric()}
                    className="min-h-[42px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-60"
                  >
                    {biometricBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Fingerprint className="w-4 h-4" />}
                    <span>Test Fingerprint / Face ID</span>
                  </button>
                  <button
                    type="button"
                    disabled={biometricBusy}
                    onClick={() => void handleRemoveBiometric()}
                    className="min-h-[42px] rounded-xl bg-white border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    Remove Biometrics
                  </button>
                </div>
              )}
            </div>

            <ToggleRow
              label="Two-Step Confirmation Prompt"
              description="Require explicit review summary before finalizing transfers or bills"
              checked={settings.twoFactorPrompt}
              onChange={(v) => void handleToggleSetting('twoFactorPrompt', v)}
            />
            <ToggleRow
              label="Sign-In Security Alerts"
              description="Track authentication changes on your account"
              checked={settings.loginAlerts}
              onChange={(v) => void handleToggleSetting('loginAlerts', v)}
            />
            <ToggleRow
              label="Device Quick-Lock Preference"
              description="Prompt PIN or Biometric verification when switching into sensitive wallet actions"
              checked={settings.biometricLock}
              onChange={(v) => void handleToggleSetting('biometricLock', v)}
            />

            <button
              type="button"
              onClick={() => openSection('wallet_pin')}
              className="w-full min-h-[44px] rounded-2xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
            >
              Manage 4-Digit Wallet PIN
            </button>
          </div>
        )}

        {/* 6. Wallet PIN Settings */}
        {section === 'wallet_pin' && (
          <form onSubmit={handlePinSubmit} className="p-5 sm:p-6 space-y-4">
            {renderFeedback()}
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 leading-relaxed">
              <strong>Security Rule:</strong> Your 4-digit Wallet Transfer PIN must be completely
              different from your Account Login Password.
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Your 4-digit Wallet PIN authorizes transfers, bank payouts, airtime, data, electricity, and cable TV payments. PINs are hashed on the backend using salted <span className="font-mono">scrypt</span> and are never stored as plain text.
            </p>

            {settings.pinSet && (
              <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5">
                <span className="text-xs text-slate-700 font-medium">
                  {forgotPinMode
                    ? 'Resetting forgotten Wallet PIN via account verification'
                    : 'Forgot your current 4-digit Wallet PIN?'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setForgotPinMode((v) => !v);
                    setErrorMessage(null);
                    setStatusMessage(null);
                    setCurrentPin('');
                  }}
                  className="text-xs font-bold text-emerald-700 hover:underline shrink-0 cursor-pointer"
                >
                  {forgotPinMode
                    ? 'I remember my current PIN'
                    : 'Forgot Current PIN? Reset Without Old PIN'}
                </button>
              </div>
            )}

            {hasPasswordProvider && (
              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700">
                  {forgotPinMode
                    ? 'Account Login Password (verifies identity & PIN ≠ Password)'
                    : 'Current Login Password (verifies PIN ≠ Password)'}
                </label>
                <input
                  type="password"
                  required
                  value={pinVerifyPassword}
                  onChange={(e) => setPinVerifyPassword(e.target.value)}
                  placeholder="Enter your Login Password"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                />
                {firebaseUser.email && onSendPasswordReset && (
                  <button
                    type="button"
                    disabled={sendingReset || saving}
                    onClick={async () => {
                      if (!firebaseUser.email) return;
                      setErrorMessage(null);
                      setStatusMessage(null);
                      setSendingReset(true);
                      try {
                        await onSendPasswordReset(firebaseUser.email);
                        setStatusMessage(`Password reset email sent to ${firebaseUser.email}.`);
                      } catch (err) {
                        setErrorMessage(
                          err instanceof Error ? err.message : 'Unable to send reset email.'
                        );
                      } finally {
                        setSendingReset(false);
                      }
                    }}
                    className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer disabled:opacity-60"
                  >
                    {sendingReset
                      ? 'Sending password reset email...'
                      : 'Forgot Login Password? Send Reset Email'}
                  </button>
                )}
              </div>
            )}

            {forgotPinMode && !hasPasswordProvider && (
              <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-3 leading-relaxed">
                Tap below to verify your Google or Phone session and save a new 4-digit Wallet PIN without your old PIN.
              </p>
            )}

            {settings.pinSet && !forgotPinMode && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Current 4-Digit PIN
                </label>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4}"
                  maxLength={4}
                  required
                  value={currentPin}
                  onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="••••"
                  className="w-full min-h-[48px] px-4 rounded-xl border border-slate-200 bg-slate-50 font-mono-num text-lg tracking-widest"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                {settings.pinSet ? 'New 4-Digit PIN' : 'Create 4-Digit PIN'}
              </label>
              <input
                type="password"
                inputMode="numeric"
                pattern="\d{4}"
                maxLength={4}
                required
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                className="w-full min-h-[48px] px-4 rounded-xl border border-slate-200 bg-slate-50 font-mono-num text-lg tracking-widest"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Confirm 4-Digit PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                pattern="\d{4}"
                maxLength={4}
                required
                value={confirmPin}
                onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                placeholder="••••"
                className="w-full min-h-[48px] px-4 rounded-xl border border-slate-200 bg-slate-50 font-mono-num text-lg tracking-widest"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[48px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {saving && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {forgotPinMode
                  ? 'Recover & Save New Wallet PIN'
                  : settings.pinSet
                  ? 'Update Wallet PIN'
                  : 'Create Wallet PIN'}
              </span>
            </button>
          </form>
        )}

        {/* 7. Blocked Users */}
        {section === 'blocked' && (
          <div className="p-5 sm:p-6 space-y-4">
            {renderFeedback()}
            {blockedUsers.length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-sm font-semibold text-slate-800">No blocked users</p>
                <p className="text-xs text-slate-500 mt-1">
                  You can block any member from their profile page to hide their posts and messages.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {blockedUsers.map((entry) => (
                  <div
                    key={entry.id}
                    className="py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar src={entry.blockedAvatar} name={entry.blockedName} size="sm" />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">
                          {entry.blockedName}
                        </p>
                        <p className="text-xs text-slate-500 truncate">@{entry.blockedHandle}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => void onUnblockUser(entry.blockedUid)}
                      className="min-h-[38px] px-3.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 cursor-pointer shrink-0"
                    >
                      Unblock
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 8. Help & Support */}
        {section === 'help' && (
          <div className="p-5 sm:p-6 space-y-5">
            {renderFeedback()}
            <div className="space-y-3 text-xs text-slate-600 leading-relaxed bg-slate-50 rounded-2xl p-4 border border-slate-200/80">
              <p className="font-semibold text-slate-900">Frequently Asked Questions</p>
              <p>
                <span className="font-semibold text-slate-800">Verified Naira Wallet:</span> Every new wallet starts at ₦0.00. Wallet balances increase only after server-verified Paystack deposits or confirmed incoming JN transfers. Failed, pending, or cancelled transactions never alter your balance.
              </p>
              <p>
                <span className="font-semibold text-slate-800">Video Uploads:</span> Select videos up to 100 MB directly from your iPhone or Android gallery using the + Create button.
              </p>
            </div>

            <form onSubmit={handleSupportSubmit} className="space-y-3">
              <p className="text-xs font-semibold text-slate-800">Send a Support Request</p>
              <select
                value={supportCategory}
                onChange={(e) => setSupportCategory(e.target.value as SupportCategory)}
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
              >
                <option value="Wallet & Payments">Wallet & Payments</option>
                <option value="Account & Security">Account & Security</option>
                <option value="Feed & Video">Feed & Video</option>
                <option value="Other">Other</option>
              </select>
              <input
                type="text"
                required
                minLength={3}
                maxLength={100}
                value={supportSubject}
                onChange={(e) => setSupportSubject(e.target.value)}
                placeholder="Subject"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
              />
              <textarea
                rows={3}
                required
                minLength={5}
                maxLength={1000}
                value={supportMessage}
                onChange={(e) => setSupportMessage(e.target.value)}
                placeholder="Describe what happened..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm resize-none"
              />
              <button
                type="submit"
                disabled={saving}
                className="w-full min-h-[44px] rounded-2xl bg-slate-900 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Submit Support Request</span>
              </button>
            </form>
          </div>
        )}

        {/* 9. About JN CONNECT */}
        {section === 'about' && (
          <div className="p-5 sm:p-6 space-y-4 text-sm text-slate-700 leading-relaxed">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">JN CONNECT</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Social Networking, Short Video Reels & Nigerian Naira Mobile Wallet
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-mono-num font-bold text-emerald-700 shrink-0">
                v2.3.0
              </span>
            </div>
            <p className="text-xs leading-relaxed">
              JN CONNECT unifies community social posts, vertical mobile video reels, private direct messaging, and OPay-inspired Nigerian Naira (₦) peer transfers and bill payments on Android, iPhone, and desktop browsers.
            </p>
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200/80 text-xs space-y-1.5">
              <p className="font-semibold text-slate-900">Payment Security & Provider Architecture</p>
              <p className="text-slate-600">
                JN CONNECT wallets start at ₦0.00 with zero simulated balances. Deposits require server-side Paystack verification, outgoing payments require Wallet PIN verification and sufficient available balance, and live bank payouts/bills use server-configured Paystack and VTpass credentials.
              </p>
            </div>
            {isProjectOwner && (
              <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2.5">
                {renderFeedback()}
                <p className="text-xs font-bold text-emerald-950">Project Source Export</p>
                <button
                  type="button"
                  onClick={() => void handleDownloadProjectZip()}
                  disabled={downloadingZip}
                  className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {downloadingZip ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Download className="w-4 h-4" />
                  )}
                  <span>{downloadingZip ? 'Preparing ZIP…' : 'Download Complete Project ZIP'}</span>
                </button>
                {zipBlob && (
                  <button
                    type="button"
                    onClick={() => void handleShareOrSaveZip()}
                    className="w-full min-h-[44px] rounded-xl bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-100/60 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Save / Share ZIP to Phone Files</span>
                  </button>
                )}
                {directDownloadUrl && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <a
                      href={directDownloadUrl}
                      download="jn-connect-project.zip"
                      target="_top"
                      className="w-full min-h-[40px] rounded-xl bg-emerald-100/80 text-emerald-900 hover:bg-emerald-200/70 text-xs font-semibold flex items-center justify-center gap-2"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Direct Download Link</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => void handleCopyDirectZipLink()}
                      className="w-full min-h-[40px] rounded-xl bg-white border border-emerald-200 text-emerald-900 hover:bg-emerald-100/60 text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer"
                    >
                      {copiedZipLink ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedZipLink ? 'Link Copied!' : 'Copy Direct Link'}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function SettingsRow({
  icon: Icon,
  title,
  subtitle,
  onClick,
}: {
  icon: typeof UserIcon;
  title: string;
  subtitle: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors text-left cursor-pointer min-h-[64px]"
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
          <Icon className="w-5 h-5" />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-slate-900 truncate">{title}</p>
          <p className="text-xs text-slate-500 truncate">{subtitle}</p>
        </div>
      </div>
      <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
    </button>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-2 border-b border-slate-100 last:border-0">
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-900">{label}</p>
        <p className="text-xs text-slate-500 mt-0.5">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`relative w-12 h-7 rounded-full transition-colors shrink-0 cursor-pointer ${
          checked ? 'bg-emerald-600' : 'bg-slate-300'
        }`}
      >
        <span
          className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full bg-white shadow-xs transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );
}
