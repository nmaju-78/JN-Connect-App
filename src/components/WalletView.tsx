import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Crown,
  ExternalLink,
  Eye,
  EyeOff,
  Fingerprint,
  Loader2,
  Lock,
  Plus,
  QrCode,
  Receipt,
  RefreshCw,
  ScanLine,
  Search,
  ShieldCheck,
  Smartphone,
  Tv,
  Wifi,
  X,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  CABLE_PACKAGES,
  CABLE_PROVIDERS,
  DATA_PLANS,
  ELECTRICITY_DISCOS,
  NIGERIAN_BANK_OPTIONS,
  TELECOM_NETWORKS,
  type CableProvider,
  type NigerianBankOption,
  type TelecomNetwork,
} from '../data/nigeriaBills';
import type {
  BankReceiveAccountResult,
  BankResolveResult,
  BankTransferCheckRef,
  NigerianBankItem,
  PaystackInitResult,
  PaystackVerifyResult,
  WalletProcessInput,
  WalletReceiptResult,
} from '../hooks/useSocialData';
import { auth } from '../firebase';
import {
  deriveAccountNumber,
  formatCurrency,
  formatRelativeTime,
  normalizeNigerianPhone,
} from '../lib/validation';
import type {
  AjoCircle,
  GroupBillSplit,
  PublicProfile,
  TransactionStatus,
  TransactionType,
  UserSettings,
  Wallet,
  WalletTransaction,
} from '../types';
import { AjoAndSplitPanel } from './AjoAndSplitPanel';
import { Avatar, formatPresenceStatus } from './Avatar';
import { QrPaymentModal, type ParsedQrPayPayload } from './QrPaymentModal';

interface PaystackPopupInstance {
  resumeTransaction: (
    accessCode: string,
    callbacks?: {
      onSuccess?: (trx: { reference?: string }) => void;
      onCancel?: () => void;
    }
  ) => void;
}

declare global {
  interface Window {
    PaystackPop?: new () => PaystackPopupInstance;
  }
}

export type WalletActionMode =
  | 'topup'
  | 'transfer'
  | 'receive'
  | 'airtime'
  | 'data'
  | 'electricity'
  | 'cable_tv'
  | 'withdrawal'
  | null;

type HistoryFilter =
  | 'all'
  | 'transfer'
  | 'topup'
  | 'withdrawal'
  | 'airtime'
  | 'data'
  | 'electricity'
  | 'cable_tv';

interface ProviderStatus {
  paystackConfigured: boolean;
  paystackMode?: 'live' | 'test' | 'unconfigured';
  billsConfigured: boolean;
  transferProvider: string;
  billsProvider: string;
}

interface WalletViewProps {
  currentUser: PublicProfile;
  wallet: Wallet;
  settings: UserSettings;
  hasPasswordProvider: boolean;
  profiles: PublicProfile[];
  transactions: WalletTransaction[];
  initialMode?: WalletActionMode;
  initialRecipient?: PublicProfile | null;
  userEmail?: string;
  returnPaystackRef?: string | null;
  onConsumeReturnPaystackRef?: () => void;
  onClearInitialIntent?: () => void;
  onOpenPinSettings: () => void;
  onVerifyPin: (pin: string) => Promise<boolean>;
  onSetOrChangePin: (
    newPin: string,
    currentPin?: string,
    loginPassword?: string
  ) => Promise<void>;
  onRecoverPin: (newPin: string, reauthPassword?: string) => Promise<void>;
  onSendPasswordReset?: (email: string) => Promise<void>;
  onLookupRecipient: (identifier: string) => Promise<PublicProfile | null>;
  onInitializePaystackDeposit: (
    amount: number,
    idempotencyKey: string,
    channels?: string[]
  ) => Promise<PaystackInitResult>;
  onVerifyPaystackDeposit: (reference: string) => Promise<PaystackVerifyResult>;
  onCancelPaystackDeposit: (reference: string, amount: number) => Promise<void>;
  onGetNigerianBanks: () => Promise<NigerianBankItem[]>;
  onResolveBankAccount: (
    accountNumber: string,
    bankCode: string,
    bankName?: string
  ) => Promise<BankResolveResult>;
  onGetBankReceiveAccount: () => Promise<BankReceiveAccountResult>;
  onCheckBankReceiveDeposits: () => Promise<BankTransferCheckRef[]>;
  onExecuteTransaction: (input: WalletProcessInput) => Promise<WalletReceiptResult>;
  onVerifyBiometric?: () => Promise<string>;
  isPro?: boolean;
  dailyBankTransferLimit?: number;
  onlineUids?: Set<string>;
  lastSeenByUid?: Record<string, number>;
  onOpenPro?: () => void;
  ajoCircles?: AjoCircle[];
  billSplits?: GroupBillSplit[];
  hasBiometric?: boolean;
  onCreateBillSplit?: (input: {
    groupId?: string;
    groupName?: string;
    title: string;
    totalNgn: number;
    members: Array<{ uid: string; name: string; handle: string }>;
  }) => Promise<GroupBillSplit>;
  onPayBillSplitShare?: (input: {
    split: GroupBillSplit;
    shareNgn: number;
    creatorProfile: PublicProfile;
    pin?: string;
    biometricToken?: string;
  }) => Promise<void>;
  onCreateAjoCircle?: (input: {
    groupId?: string;
    groupName?: string;
    name: string;
    contributionNgn: number;
    frequency: 'Daily' | 'Weekly' | 'Monthly';
    members: Array<{ uid: string; name: string; handle: string; avatarUrl?: string }>;
  }) => Promise<AjoCircle>;
  onContributeAjoRound?: (input: {
    circle: AjoCircle;
    recipientProfile: PublicProfile;
    pin?: string;
    biometricToken?: string;
  }) => Promise<void>;
}

interface RecentBankRecipient {
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  lastUsedMs: number;
}

function makeIdempotencyKey(): string {
  return `tx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}

const STATUS_META: Record<
  TransactionStatus,
  { label: string; colorClass: string; icon: typeof CheckCircle2 }
> = {
  completed: { label: 'Completed', colorClass: 'text-emerald-700', icon: CheckCircle2 },
  pending: { label: 'Pending', colorClass: 'text-amber-700', icon: Clock },
  failed: { label: 'Failed', colorClass: 'text-rose-700', icon: AlertCircle },
  cancelled: { label: 'Cancelled', colorClass: 'text-slate-500', icon: XCircle },
};

export function WalletView({
  currentUser,
  wallet,
  settings,
  hasPasswordProvider,
  profiles,
  transactions,
  initialMode = null,
  initialRecipient = null,
  userEmail,
  returnPaystackRef = null,
  onConsumeReturnPaystackRef,
  onClearInitialIntent,
  onOpenPinSettings,
  onVerifyPin,
  onSetOrChangePin,
  onRecoverPin,
  onSendPasswordReset,
  onLookupRecipient,
  onInitializePaystackDeposit,
  onVerifyPaystackDeposit,
  onCancelPaystackDeposit,
  onGetNigerianBanks,
  onResolveBankAccount,
  onGetBankReceiveAccount,
  onCheckBankReceiveDeposits,
  onExecuteTransaction,
  onVerifyBiometric,
  isPro = false,
  dailyBankTransferLimit,
  onlineUids,
  lastSeenByUid,
  onOpenPro,
  ajoCircles = [],
  billSplits = [],
  hasBiometric = false,
  onCreateBillSplit,
  onPayBillSplitShare,
  onCreateAjoCircle,
  onContributeAjoRound,
}: WalletViewProps) {
  const [walletUnlocked, setWalletUnlocked] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [qrModalMode, setQrModalMode] = useState<'show' | 'scan'>('show');
  const [bankModeInfo, setBankModeInfo] = useState<{
    mode: 'live' | 'test' | 'unconfigured';
    dailyLimitNgn: number;
    dailyUsedNgn: number;
    isPro: boolean;
    isOwner: boolean;
    payoutReady: boolean;
    payoutIssue: string;
    payoutStatusMessage: string;
    paystackBalanceNgn?: number;
  } | null>(null);
  const [refreshingBankMode, setRefreshingBankMode] = useState(false);
  const [checkingTransferRef, setCheckingTransferRef] = useState<string | null>(null);
  const [gatePin, setGatePin] = useState('');
  const [gateConfirmPin, setGateConfirmPin] = useState('');
  const [gateLoginPassword, setGateLoginPassword] = useState('');
  const [gateForgotMode, setGateForgotMode] = useState(false);
  const [gateRecoverStatus, setGateRecoverStatus] = useState<string | null>(null);
  const [sendingReset, setSendingReset] = useState(false);
  const [gateSubmitting, setGateSubmitting] = useState(false);
  const [gateError, setGateError] = useState<string | null>(null);
  const [biometricBusy, setBiometricBusy] = useState(false);

  const [hideBalance, setHideBalance] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>('all');
  const [activeModal, setActiveModal] = useState<WalletActionMode>(initialMode);
  const [selectedTx, setSelectedTx] = useState<WalletTransaction | null>(null);
  const [completedReceipt, setCompletedReceipt] = useState<WalletReceiptResult | null>(null);
  const [providerStatus, setProviderStatus] = useState<ProviderStatus | null>(null);

  // Per-attempt idempotency key preventing duplicate payments
  const [idempotencyKey, setIdempotencyKey] = useState<string>(() => makeIdempotencyKey());
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [bannerStatus, setBannerStatus] = useState<{ tone: 'success' | 'warning' | 'error'; text: string } | null>(
    null
  );

  // Paystack pending deposit state
  const [pendingPaystack, setPendingPaystack] = useState<PaystackInitResult | null>(null);
  const [manualVerifyRef, setManualVerifyRef] = useState('');
  const [verifyingPaystack, setVerifyingPaystack] = useState(false);
  const handledReturnRef = useRef<string | null>(null);

  // Shared PIN & Note & Amount
  const [pinInput, setPinInput] = useState('');
  const [amountInput, setAmountInput] = useState('1000');
  const [noteInput, setNoteInput] = useState('');

  // Send Money state
  const [recipientQuery, setRecipientQuery] = useState('');
  const [searchingRecipient, setSearchingRecipient] = useState(false);
  const [confirmedRecipient, setConfirmedRecipient] = useState<PublicProfile | null>(
    initialRecipient && initialRecipient.uid !== currentUser.uid ? initialRecipient : null
  );
  const [notifyInChat, setNotifyInChat] = useState(true);

  // Any-Bank Transfer (Withdrawal) state
  const [bankOptions, setBankOptions] = useState<NigerianBankOption[]>(NIGERIAN_BANK_OPTIONS);
  const [bankSearchQuery, setBankSearchQuery] = useState('');
  const [withdrawBankCode, setWithdrawBankCode] = useState<string>(NIGERIAN_BANK_OPTIONS[0].code);
  const [withdrawBank, setWithdrawBank] = useState<string>(NIGERIAN_BANK_OPTIONS[0].name);
  const [withdrawAccount, setWithdrawAccount] = useState('');
  const [resolvingBankAccount, setResolvingBankAccount] = useState(false);
  const [verifiedBankHolder, setVerifiedBankHolder] = useState<BankResolveResult | null>(null);
  const lastAutoResolveKeyRef = useRef<string>('');
  const [recentBankRecipients, setRecentBankRecipients] = useState<RecentBankRecipient[]>(() => {
    try {
      const raw = localStorage.getItem(`jn_recent_banks_${currentUser.uid}`);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as RecentBankRecipient[];
      return Array.isArray(parsed) ? parsed.slice(0, 5) : [];
    } catch {
      return [];
    }
  });

  // Receive from Other Banks state
  const [loadingBankReceive, setLoadingBankReceive] = useState(false);
  const [bankReceiveInfo, setBankReceiveInfo] = useState<BankReceiveAccountResult | null>(null);
  const [checkingBankDeposits, setCheckingBankDeposits] = useState(false);
  const [uncreditedBankRefs, setUncreditedBankRefs] = useState<BankTransferCheckRef[]>([]);
  const [bankReceiveStatus, setBankReceiveStatus] = useState<string | null>(null);
  const [bankReceiveAmount, setBankReceiveAmount] = useState('5000');

  // Airtime & Data
  const [network, setNetwork] = useState<TelecomNetwork>('MTN');
  const [phoneTarget, setPhoneTarget] = useState('');
  const [airtimeConfirmStep, setAirtimeConfirmStep] = useState(false);
  const [selectedPlanId, setSelectedPlanId] = useState<string>('mtn_6gb_7d');

  // Electricity
  const [disco, setDisco] = useState<string>(ELECTRICITY_DISCOS[0].code);
  const [meterType, setMeterType] = useState<'prepaid' | 'postpaid'>('prepaid');
  const [meterNumber, setMeterNumber] = useState('');

  // Cable TV
  const [cableProvider, setCableProvider] = useState<CableProvider>('DStv');
  const [smartcardNumber, setSmartcardNumber] = useState('');
  const [selectedCableId, setSelectedCableId] = useState<string>('dstv_compact');

  const accountNumber = currentUser.accountNumber || deriveAccountNumber(currentUser.uid);

  // Fetch real server payment provider configuration & Nigerian bank list
  useEffect(() => {
    let active = true;
    fetch('/api/wallet/provider-status')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: ProviderStatus | null) => {
        if (active && data) setProviderStatus(data);
      })
      .catch(() => undefined);

    void onGetNigerianBanks()
      .then((banks) => {
        if (!active || !banks.length) return;
        const seenCodes = new Set<string>();
        const merged: NigerianBankOption[] = [];
        for (const b of [...banks, ...NIGERIAN_BANK_OPTIONS]) {
          if (!seenCodes.has(b.code)) {
            seenCodes.add(b.code);
            merged.push(b);
          }
        }
        setBankOptions(merged);
      })
      .catch(() => undefined);

    return () => {
      active = false;
    };
  }, [onGetNigerianBanks]);

  const loadBankMode = async (forceRefresh = false) => {
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) return;
      if (forceRefresh) setRefreshingBankMode(true);
      const res = await fetch(`/api/wallet/bank/mode${forceRefresh ? '?refresh=1' : ''}`, {
        headers: {
          Authorization: `Bearer ${token}`,
          'X-Firebase-Auth': token,
        },
        cache: 'no-store',
      });
      if (res.ok) {
        const data = (await res.json()) as {
          mode?: 'live' | 'test' | 'unconfigured';
          dailyBankTransferLimit?: number;
          dailyBankTransferUsed?: number;
          dailyLimitNgn?: number;
          dailyUsedNgn?: number;
          isPro?: boolean;
          isOwner?: boolean;
          payoutReady?: boolean;
          payoutIssue?: string;
          payoutStatusMessage?: string;
          paystackBalanceNgn?: number;
        };
        setBankModeInfo({
          mode: data.mode || 'unconfigured',
          dailyLimitNgn: Number(data.dailyBankTransferLimit ?? data.dailyLimitNgn ?? 100_000),
          dailyUsedNgn: Number(data.dailyBankTransferUsed ?? data.dailyUsedNgn ?? 0),
          isPro: Boolean(data.isPro),
          isOwner: Boolean(data.isOwner),
          payoutReady: data.payoutReady !== false,
          payoutIssue: data.payoutIssue || 'none',
          payoutStatusMessage: data.payoutStatusMessage || '',
          paystackBalanceNgn:
            typeof data.paystackBalanceNgn === 'number' ? data.paystackBalanceNgn : undefined,
        });
      }
    } catch {
      // Non-fatal
    } finally {
      if (forceRefresh) setRefreshingBankMode(false);
    }
  };

  // Load live bank transfer mode, Paystack readiness & daily limit once unlocked
  useEffect(() => {
    if (!walletUnlocked) return;
    void loadBankMode(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [walletUnlocked, completedReceipt]);

  // Load Dedicated Virtual Account details whenever Receive modal opens
  useEffect(() => {
    if (!walletUnlocked || activeModal !== 'receive') return;
    let active = true;
    setLoadingBankReceive(true);
    setBankReceiveStatus(null);
    void onGetBankReceiveAccount()
      .then((info) => {
        if (active) setBankReceiveInfo(info);
      })
      .catch((err) => {
        if (active) {
          setBankReceiveInfo({
            virtualAccountAvailable: false,
            mode: 'bank_transfer_checkout',
            message: err instanceof Error ? err.message : 'Use Instant Bank Transfer below to receive from other Nigerian banks.',
          });
        }
      })
      .finally(() => {
        if (active) setLoadingBankReceive(false);
      });
    return () => {
      active = false;
    };
  }, [walletUnlocked, activeModal, onGetBankReceiveAccount]);

  // Auto-verify Paystack redirect callback (?reference=... / ?trxref=...)
  useEffect(() => {
    if (!walletUnlocked || !returnPaystackRef || handledReturnRef.current === returnPaystackRef) return;
    handledReturnRef.current = returnPaystackRef;

    const verifyReturn = async () => {
      setVerifyingPaystack(true);
      setBannerStatus({
        tone: 'warning',
        text: `Verifying Paystack deposit reference ${returnPaystackRef}...`,
      });
      try {
        const res = await onVerifyPaystackDeposit(returnPaystackRef);
        if (res.verified && res.receipt) {
          setPendingPaystack(null);
          setBannerStatus({
            tone: 'success',
            text: `Deposit verified: ${formatCurrency(res.amount)} added to your wallet.`,
          });
          setCompletedReceipt(res.receipt);
        } else {
          setBannerStatus({
            tone: res.gatewayStatus === 'pending' ? 'warning' : 'error',
            text: res.message || 'Paystack did not confirm success. Wallet balance unchanged.',
          });
        }
      } catch (err) {
        setBannerStatus({
          tone: 'error',
          text: err instanceof Error ? err.message : 'Unable to verify Paystack payment.',
        });
      } finally {
        setVerifyingPaystack(false);
        onConsumeReturnPaystackRef?.();
      }
    };

    void verifyReturn();
  }, [walletUnlocked, returnPaystackRef, onVerifyPaystackDeposit, onConsumeReturnPaystackRef]);

  const friends = useMemo(
    () => profiles.filter((p) => p.uid !== currentUser.uid),
    [profiles, currentUser.uid]
  );

  const networkPlans = useMemo(
    () => DATA_PLANS.filter((p) => p.network === network),
    [network]
  );

  const cablePackages = useMemo(
    () => CABLE_PACKAGES.filter((p) => p.provider === cableProvider),
    [cableProvider]
  );

  const completedPaystackRefs = useMemo(() => {
    const set = new Set<string>();
    transactions.forEach((tx) => {
      if (tx.type === 'topup' && tx.status === 'completed' && tx.paystackReference) {
        set.add(tx.paystackReference);
      }
    });
    return set;
  }, [transactions]);

  const resolvedPaystackRefs = useMemo(() => {
    const set = new Set<string>(completedPaystackRefs);
    transactions.forEach((tx) => {
      if (
        tx.type === 'topup' &&
        (tx.status === 'failed' || tx.status === 'cancelled') &&
        tx.paystackReference
      ) {
        set.add(tx.paystackReference);
      }
    });
    return set;
  }, [transactions, completedPaystackRefs]);

  const incomingTransactions = useMemo(
    () =>
      transactions.filter(
        (tx) =>
          tx.status === 'completed' &&
          (tx.type === 'topup' || (tx.type === 'transfer' && tx.recipientUid === currentUser.uid))
      ),
    [transactions, currentUser.uid]
  );

  const filteredTransactions = useMemo(() => {
    if (historyFilter === 'all') return transactions;
    return transactions.filter((tx) => tx.type === historyFilter);
  }, [transactions, historyFilter]);

  const copyText = async (label: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(label);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard error
    }
  };

  const filteredBanks = useMemo(() => {
    const q = bankSearchQuery.trim().toLowerCase();
    if (!q) return bankOptions;
    return bankOptions.filter(
      (b) => b.name.toLowerCase().includes(q) || b.code.toLowerCase().includes(q)
    );
  }, [bankOptions, bankSearchQuery]);

  // Keep withdrawBankCode synchronized with the visible filtered list so search never submits a hidden default bank code
  useEffect(() => {
    if (activeModal !== 'withdrawal' || filteredBanks.length === 0) return;
    const stillVisible = filteredBanks.some((b) => b.code === withdrawBankCode);
    if (!stillVisible) {
      const firstMatch = filteredBanks[0];
      setWithdrawBankCode(firstMatch.code);
      setWithdrawBank(firstMatch.name);
      setVerifiedBankHolder(null);
      setActionError(null);
    }
  }, [activeModal, filteredBanks, withdrawBankCode]);

  // Auto-resolve Nigerian NUBAN account holder name when 10 digits + bank are ready
  useEffect(() => {
    if (activeModal !== 'withdrawal') return;
    const cleanAcct = withdrawAccount.replace(/\D/g, '');
    if (cleanAcct.length !== 10 || !withdrawBankCode) return;
    const resolveKey = `${withdrawBankCode}:${cleanAcct}`;
    if (lastAutoResolveKeyRef.current === resolveKey) return;
    const timer = window.setTimeout(() => {
      lastAutoResolveKeyRef.current = resolveKey;
      void handleResolveBankAccount(cleanAcct, withdrawBankCode, withdrawBank);
    }, 350);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeModal, withdrawAccount, withdrawBankCode, withdrawBank]);

  const openModal = (mode: WalletActionMode, presetRecipient?: PublicProfile | null) => {
    setActionError(null);
    setPinInput('');
    setNoteInput('');
    setAirtimeConfirmStep(false);
    setPendingPaystack(null);
    setManualVerifyRef('');
    setVerifiedBankHolder(null);
    setBankSearchQuery('');
    lastAutoResolveKeyRef.current = '';
    setBankReceiveStatus(null);
    setUncreditedBankRefs([]);
    setIdempotencyKey(makeIdempotencyKey());
    if (presetRecipient && presetRecipient.uid !== currentUser.uid) {
      setConfirmedRecipient(presetRecipient);
      setRecipientQuery(`@${presetRecipient.handle}`);
    } else if (mode === 'transfer' && !confirmedRecipient) {
      setRecipientQuery('');
    }
    if (mode === 'topup') setAmountInput('5000');
    else if (mode === 'airtime') setAmountInput('500');
    else if (mode === 'electricity') setAmountInput('5000');
    else setAmountInput('1000');
    setActiveModal(mode);
  };

  const closeModal = () => {
    setActiveModal(null);
    setActionError(null);
    setPinInput('');
    setPendingPaystack(null);
    setVerifiedBankHolder(null);
    onClearInitialIntent?.();
  };

  const handleResolveBankAccount = async (acctOverride?: string, codeOverride?: string, nameOverride?: string) => {
    const acct = (acctOverride ?? withdrawAccount).replace(/\D/g, '').slice(0, 10);
    const code = (codeOverride ?? withdrawBankCode).trim();
    const bName = (nameOverride ?? withdrawBank).trim();
    if (acct.length !== 10) {
      setActionError('Enter a valid 10-digit Nigerian NUBAN account number first.');
      return;
    }
    if (!code) {
      setActionError('Select a destination bank first.');
      return;
    }
    setResolvingBankAccount(true);
    setActionError(null);
    try {
      const resolved = await onResolveBankAccount(acct, code, bName);
      setVerifiedBankHolder(resolved);
    } catch (err) {
      setVerifiedBankHolder(null);
      setActionError(err instanceof Error ? err.message : 'Unable to verify Nigerian bank account.');
    } finally {
      setResolvingBankAccount(false);
    }
  };

  const handleCheckBankTransferStatus = async (reference: string) => {
    const cleanRef = reference.trim();
    if (!cleanRef) return;
    setCheckingTransferRef(cleanRef);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Sign in required.');
      const res = await fetch(`/api/wallet/transfer/status/${encodeURIComponent(cleanRef)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not verify transfer status.');
      setBannerStatus({
        tone: data.status === 'success' ? 'success' : data.status === 'failed' || data.status === 'reversed' ? 'error' : 'warning',
        text: `Bank transfer ${cleanRef}: ${String(data.status || 'pending').toUpperCase()}${data.message ? ` — ${data.message}` : ''}`,
      });
    } catch (err) {
      setBannerStatus({
        tone: 'error',
        text: err instanceof Error ? err.message : 'Unable to check bank transfer status.',
      });
    } finally {
      setCheckingTransferRef(null);
    }
  };

  const handleQrScanResult = (payload: ParsedQrPayPayload) => {
    setQrModalOpen(false);
    const byUid = payload.uid ? profiles.find((p) => p.uid === payload.uid) : undefined;
    const byHandle = payload.handle
      ? profiles.find((p) => p.handle.toLowerCase() === payload.handle!.toLowerCase())
      : undefined;
    const matched = byUid || byHandle || null;
    if (matched && matched.uid === currentUser.uid) {
      setBannerStatus({ tone: 'warning', text: 'That is your own JN CONNECT QR payment card.' });
      return;
    }
    openModal('transfer', matched);
    if (!matched) {
      const query = payload.handle ? `@${payload.handle}` : payload.accountNumber || '';
      setRecipientQuery(query);
      if (query) {
        void onLookupRecipient(query)
          .then((found) => {
            if (found) setConfirmedRecipient(found);
          })
          .catch(() => undefined);
      }
    }
  };

  const handleCheckIncomingBankTransfers = async () => {
    setCheckingBankDeposits(true);
    setBankReceiveStatus(null);
    try {
      const refs = await onCheckBankReceiveDeposits();
      setUncreditedBankRefs(refs);
      if (refs.length === 0) {
        setBankReceiveStatus('No new settled bank transfers found yet. Once your bank sends the transfer, tap Check again.');
      } else {
        setBankReceiveStatus(`Found ${refs.length} settled transfer(s). Tap Verify & Credit below.`);
      }
    } catch (err) {
      setBankReceiveStatus(err instanceof Error ? err.message : 'Unable to check incoming transfers.');
    } finally {
      setCheckingBankDeposits(false);
    }
  };

  const handleStartBankTransferReceive = async () => {
    const amt = Number(bankReceiveAmount);
    if (!Number.isFinite(amt) || amt < 100 || amt > 1000000) {
      setBankReceiveStatus('Enter an amount between ₦100.00 and ₦1,000,000.00.');
      return;
    }
    setSubmitting(true);
    setBankReceiveStatus(null);
    try {
      const key = makeIdempotencyKey();
      const init = await onInitializePaystackDeposit(amt, key, ['bank_transfer', 'bank', 'ussd']);
      setAmountInput(String(amt));
      setIdempotencyKey(key);
      setPendingPaystack(init);
      setManualVerifyRef(init.reference);
      setActiveModal('topup');
    } catch (err) {
      setBankReceiveStatus(err instanceof Error ? err.message : 'Unable to generate bank transfer account.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFindRecipient = async () => {
    setActionError(null);
    if (!recipientQuery.trim()) {
      setActionError('Enter a phone number, @username, or 10-digit account number.');
      return;
    }
    setSearchingRecipient(true);
    try {
      const found = await onLookupRecipient(recipientQuery);
      if (!found) {
        setConfirmedRecipient(null);
        setActionError('No JN CONNECT wallet found for that phone number, @username, or account ID.');
      } else {
        setConfirmedRecipient(found);
      }
    } catch (err) {
      setConfirmedRecipient(null);
      setActionError(err instanceof Error ? err.message : 'Unable to verify recipient.');
    } finally {
      setSearchingRecipient(false);
    }
  };

  const handleVerifyPaystackRef = async (refToVerify: string) => {
    const cleanRef = refToVerify.trim();
    if (!cleanRef) {
      setActionError('Enter a Paystack reference to verify.');
      return;
    }
    setVerifyingPaystack(true);
    setActionError(null);
    try {
      const res = await onVerifyPaystackDeposit(cleanRef);
      if (res.verified && res.receipt) {
        setPendingPaystack(null);
        closeModal();
        setCompletedReceipt(res.receipt);
        setBannerStatus({
          tone: 'success',
          text: `Paystack verified: ${formatCurrency(res.amount)} credited to your wallet.`,
        });
      } else {
        setActionError(
          res.message || 'Payment has not completed on Paystack. Your wallet balance was not changed.'
        );
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Verification failed.');
    } finally {
      setVerifyingPaystack(false);
    }
  };

  const handleCancelPaystack = async () => {
    if (!pendingPaystack) return;
    setVerifyingPaystack(true);
    try {
      await onCancelPaystackDeposit(pendingPaystack.reference, pendingPaystack.amount);
      setPendingPaystack(null);
      closeModal();
      setBannerStatus({
        tone: 'warning',
        text: 'Deposit cancelled. Wallet balance remains unchanged.',
      });
    } finally {
      setVerifyingPaystack(false);
    }
  };

  const hasBiometricEnrolled = Boolean(settings.biometricCredentialId && onVerifyBiometric);

  const validateOutgoingBeforeAuth = (): number | null => {
    const expectedAmount =
      activeModal === 'data'
        ? DATA_PLANS.find((p) => p.id === selectedPlanId)?.price || 0
        : activeModal === 'cable_tv'
        ? CABLE_PACKAGES.find((p) => p.id === selectedCableId)?.price || 0
        : Number(amountInput);

    if (!Number.isFinite(expectedAmount) || expectedAmount <= 0) {
      setActionError('Enter a valid amount.');
      return null;
    }

    if (expectedAmount > wallet.balance) {
      setActionError(
        `Insufficient wallet balance (${formatCurrency(wallet.balance)} available). Fund your wallet via Paystack first.`
      );
      return null;
    }

    if (activeModal === 'airtime' && !airtimeConfirmStep) {
      const normalized = normalizeNigerianPhone(phoneTarget);
      if (!normalized) {
        setActionError('Enter a valid 11-digit Nigerian mobile number (e.g. 08031234567).');
        return null;
      }
      if (expectedAmount < 50 || expectedAmount > 50000) {
        setActionError('Airtime amount must be between ₦50 and ₦50,000.');
        return null;
      }
      setPhoneTarget(normalized);
      setAirtimeConfirmStep(true);
      return null;
    }

    return expectedAmount;
  };

  const executeAuthorizedTransaction = async (
    expectedAmount: number,
    auth: { pin?: string; biometricToken?: string }
  ) => {
    setSubmitting(true);
    try {
      let receipt: WalletReceiptResult;

      if (activeModal === 'transfer') {
        if (!confirmedRecipient) {
          throw new Error('Find and confirm a recipient before sending money.');
        }
        receipt = await onExecuteTransaction({
          idempotencyKey,
          type: 'transfer',
          amount: expectedAmount,
          pin: auth.pin,
          biometricToken: auth.biometricToken,
          recipient: confirmedRecipient,
          note: noteInput,
          notifyInChat,
        });
      } else if (activeModal === 'withdrawal') {
        if (!verifiedBankHolder && providerStatus?.paystackMode === 'live') {
          throw new Error('Verify the 10-digit bank account holder name first.');
        }
        const holderName = verifiedBankHolder?.accountName || currentUser.displayName;
        receipt = await onExecuteTransaction({
          idempotencyKey,
          type: 'withdrawal',
          amount: expectedAmount,
          pin: auth.pin,
          biometricToken: auth.biometricToken,
          bankName: withdrawBank,
          bankCode: withdrawBankCode,
          accountNumber: withdrawAccount,
          accountHolderName: holderName,
          note: noteInput,
        });
        const savedEntry: RecentBankRecipient = {
          bankCode: withdrawBankCode,
          bankName: withdrawBank,
          accountNumber: withdrawAccount,
          accountName: holderName,
          lastUsedMs: Date.now(),
        };
        setRecentBankRecipients((prev) => {
          const next = [
            savedEntry,
            ...prev.filter(
              (r) => !(r.bankCode === savedEntry.bankCode && r.accountNumber === savedEntry.accountNumber)
            ),
          ].slice(0, 5);
          try {
            localStorage.setItem(`jn_recent_banks_${currentUser.uid}`, JSON.stringify(next));
          } catch {
            // ignore storage errors
          }
          return next;
        });
      } else if (activeModal === 'airtime') {
        receipt = await onExecuteTransaction({
          idempotencyKey,
          type: 'airtime',
          amount: expectedAmount,
          pin: auth.pin,
          biometricToken: auth.biometricToken,
          network,
          phoneNumber: phoneTarget,
          note: noteInput,
        });
      } else if (activeModal === 'data') {
        const plan = DATA_PLANS.find((p) => p.id === selectedPlanId);
        if (!plan) throw new Error('Select a data plan.');
        receipt = await onExecuteTransaction({
          idempotencyKey,
          type: 'data',
          amount: plan.price,
          pin: auth.pin,
          biometricToken: auth.biometricToken,
          network,
          phoneNumber: phoneTarget,
          planId: plan.id,
          note: noteInput,
        });
      } else if (activeModal === 'electricity') {
        receipt = await onExecuteTransaction({
          idempotencyKey,
          type: 'electricity',
          amount: expectedAmount,
          pin: auth.pin,
          biometricToken: auth.biometricToken,
          disco,
          meterNumber,
          meterType,
          note: noteInput,
        });
      } else if (activeModal === 'cable_tv') {
        const pkg = CABLE_PACKAGES.find((p) => p.id === selectedCableId);
        if (!pkg) throw new Error('Select a Cable TV package.');
        receipt = await onExecuteTransaction({
          idempotencyKey,
          type: 'cable_tv',
          amount: pkg.price,
          pin: auth.pin,
          biometricToken: auth.biometricToken,
          cableProvider,
          smartcardNumber,
          packageId: pkg.id,
          note: noteInput,
        });
      } else {
        return;
      }

      closeModal();
      setCompletedReceipt(receipt);
    } catch (err) {
      setIdempotencyKey(makeIdempotencyKey());
      setActionError(err instanceof Error ? err.message : 'Transaction failed. Balance unchanged.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleBiometricActionConfirm = async () => {
    setActionError(null);
    if (!hasBiometricEnrolled || !onVerifyBiometric) {
      setActionError('Fingerprint / Face ID is not enabled on this wallet.');
      return;
    }
    const expectedAmount = validateOutgoingBeforeAuth();
    if (expectedAmount === null) return;
    setBiometricBusy(true);
    try {
      const biometricToken = await onVerifyBiometric();
      await executeAuthorizedTransaction(expectedAmount, { biometricToken });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Fingerprint / Face ID verification failed.');
    } finally {
      setBiometricBusy(false);
    }
  };

  const handleActionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);

    if (activeModal === 'topup') {
      const amt = Number(amountInput);
      if (!Number.isFinite(amt) || amt < 100 || amt > 1000000) {
        setActionError('Deposit amount must be between ₦100.00 and ₦1,000,000.00.');
        return;
      }
      setSubmitting(true);
      try {
        const init = await onInitializePaystackDeposit(amt, idempotencyKey);
        setPendingPaystack(init);
        setManualVerifyRef(init.reference);
      } catch (err) {
        setActionError(err instanceof Error ? err.message : 'Unable to start Paystack checkout.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!settings.pinSet && !hasBiometricEnrolled) {
      setActionError('Please set up your 4-digit Wallet PIN or Fingerprint / Face ID before making payments.');
      return;
    }

    const expectedAmount = validateOutgoingBeforeAuth();
    if (expectedAmount === null) return;

    if (!/^\d{4}$/.test(pinInput)) {
      setActionError(
        hasBiometricEnrolled
          ? 'Enter your 4-digit Wallet PIN or tap Confirm with Fingerprint / Face ID.'
          : 'Enter your 4-digit Wallet PIN.'
      );
      return;
    }

    await executeAuthorizedTransaction(expectedAmount, { pin: pinInput });
  };

  const handleBiometricGateUnlock = async () => {
    if (!onVerifyBiometric || !settings.biometricCredentialId) return;
    setGateError(null);
    setBiometricBusy(true);
    try {
      await onVerifyBiometric();
      setGatePin('');
      setWalletUnlocked(true);
    } catch (err) {
      setGateError(err instanceof Error ? err.message : 'Fingerprint / Face ID unlock failed.');
    } finally {
      setBiometricBusy(false);
    }
  };

  const handleGateUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setGateError(null);
    setGateRecoverStatus(null);

    if (settings.pinSet && gateForgotMode) {
      if (!/^\d{4}$/.test(gatePin)) {
        setGateError('New Wallet PIN must be exactly 4 numeric digits.');
        return;
      }
      if (gatePin !== gateConfirmPin) {
        setGateError('New PIN and confirmation PIN do not match.');
        return;
      }
      if (hasPasswordProvider && !gateLoginPassword.trim()) {
        setGateError('Enter your account Login Password to verify your identity.');
        return;
      }
      setGateSubmitting(true);
      try {
        await onRecoverPin(gatePin, hasPasswordProvider ? gateLoginPassword : undefined);
        setGatePin('');
        setGateConfirmPin('');
        setGateLoginPassword('');
        setGateForgotMode(false);
        setWalletUnlocked(true);
        setBannerStatus({
          tone: 'success',
          text: 'Wallet PIN recovered and updated. Your Naira Wallet is now unlocked.',
        });
      } catch (err) {
        setGateError(err instanceof Error ? err.message : 'Unable to recover Wallet PIN.');
      } finally {
        setGateSubmitting(false);
      }
      return;
    }

    if (settings.pinSet) {
      if (!/^\d{4}$/.test(gatePin)) {
        setGateError('Enter your 4-digit Wallet PIN.');
        return;
      }
      setGateSubmitting(true);
      try {
        await onVerifyPin(gatePin);
        setGatePin('');
        setWalletUnlocked(true);
      } catch (err) {
        setGatePin('');
        setGateError(err instanceof Error ? err.message : 'Incorrect 4-digit Wallet PIN.');
      } finally {
        setGateSubmitting(false);
      }
      return;
    }

    if (!/^\d{4}$/.test(gatePin)) {
      setGateError('Wallet PIN must be exactly 4 numeric digits.');
      return;
    }
    if (gatePin !== gateConfirmPin) {
      setGateError('New PIN and confirmation PIN do not match.');
      return;
    }

    setGateSubmitting(true);
    try {
      await onSetOrChangePin(gatePin, undefined, gateLoginPassword || undefined);
      setGatePin('');
      setGateConfirmPin('');
      setGateLoginPassword('');
      setWalletUnlocked(true);
    } catch (err) {
      setGateError(err instanceof Error ? err.message : 'Could not create your Wallet PIN.');
    } finally {
      setGateSubmitting(false);
    }
  };

  if (!walletUnlocked) {
    return (
      <div className="space-y-4 pb-24 lg:pb-10">
        <div className="bg-white rounded-3xl border border-slate-200/85 p-6 sm:p-7 shadow-xs max-w-md mx-auto">
          <div className="flex flex-col items-center text-center">
            <div className="w-14 h-14 rounded-2xl bg-emerald-50 text-emerald-700 flex items-center justify-center mb-3">
              <Lock className="w-6 h-6" />
            </div>
            <h2 className="font-display text-lg font-bold text-slate-900">
              {settings.pinSet
                ? gateForgotMode
                  ? 'Recover & Reset Wallet PIN'
                  : 'Enter Wallet PIN'
                : 'Create Wallet PIN to Continue'}
            </h2>
            <p className="text-xs text-slate-500 mt-1 leading-relaxed max-w-xs">
              {settings.pinSet
                ? gateForgotMode
                  ? hasPasswordProvider
                    ? 'Verify your Account Login Password to set a new 4-digit Wallet PIN (must remain different from your password).'
                    : 'Re-verify your Google or Phone session to set a new 4-digit Wallet PIN.'
                  : `Enter your 4-digit Wallet PIN to open @${currentUser.handle}'s Naira Wallet, transfers, and bills.`
                : 'For your security, set a 4-digit Wallet PIN (different from your Login Password) before accessing your Wallet.'}
            </p>
          </div>

          <form onSubmit={handleGateUnlockSubmit} className="mt-5 space-y-4">
            {settings.pinSet && !gateForgotMode ? (
              <>
                <div className="flex justify-center gap-3">
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className={`w-12 h-12 rounded-2xl border-2 flex items-center justify-center font-mono-num text-xl font-bold transition-colors ${
                        gatePin.length > idx
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                          : 'border-slate-200 bg-slate-50 text-slate-300'
                      }`}
                    >
                      {gatePin.length > idx ? '•' : ''}
                    </div>
                  ))}
                </div>

                <div>
                  <label className="sr-only" htmlFor="wallet-gate-pin">
                    4-Digit Wallet PIN
                  </label>
                  <input
                    id="wallet-gate-pin"
                    type="password"
                    inputMode="numeric"
                    pattern="\d{4}"
                    maxLength={4}
                    autoComplete="off"
                    value={gatePin}
                    onChange={(e) => {
                      setGateError(null);
                      setGatePin(e.target.value.replace(/\D/g, '').slice(0, 4));
                    }}
                    placeholder="Type 4-digit PIN"
                    className="w-full min-h-[46px] px-4 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none font-mono-num text-base text-center tracking-[0.35em]"
                  />
                </div>

                {/* Compact Numeric Keypad */}
                <div className="grid grid-cols-3 gap-2 max-w-[260px] mx-auto">
                  {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                    <button
                      key={digit}
                      type="button"
                      disabled={gateSubmitting}
                      onClick={() => {
                        setGateError(null);
                        setGatePin((prev) => (prev.length < 4 ? prev + digit : prev));
                      }}
                      className="min-h-[46px] rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-95 font-mono-num text-lg font-bold text-slate-900 cursor-pointer transition-all"
                    >
                      {digit}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={gateSubmitting}
                    onClick={() => {
                      setGateError(null);
                      setGatePin('');
                    }}
                    className="min-h-[46px] rounded-2xl bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-500 cursor-pointer"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    disabled={gateSubmitting}
                    onClick={() => {
                      setGateError(null);
                      setGatePin((prev) => (prev.length < 4 ? prev + '0' : prev));
                    }}
                    className="min-h-[46px] rounded-2xl bg-slate-100 hover:bg-slate-200 active:scale-95 font-mono-num text-lg font-bold text-slate-900 cursor-pointer transition-all"
                  >
                    0
                  </button>
                  <button
                    type="button"
                    disabled={gateSubmitting}
                    onClick={() => setGatePin((prev) => prev.slice(0, -1))}
                    className="min-h-[46px] rounded-2xl bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-600 cursor-pointer"
                  >
                    Back
                  </button>
                </div>
              </>
            ) : (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    New 4-Digit Wallet PIN
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    pattern="\d{4}"
                    maxLength={4}
                    required
                    value={gatePin}
                    onChange={(e) => {
                      setGateError(null);
                      setGatePin(e.target.value.replace(/\D/g, '').slice(0, 4));
                    }}
                    placeholder="••••"
                    className="w-full min-h-[46px] px-4 rounded-xl border border-slate-200 bg-slate-50 font-mono-num text-xl tracking-[0.4em] text-center"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Confirm 4-Digit Wallet PIN
                  </label>
                  <input
                    type="password"
                    inputMode="numeric"
                    pattern="\d{4}"
                    maxLength={4}
                    required
                    value={gateConfirmPin}
                    onChange={(e) => {
                      setGateError(null);
                      setGateConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 4));
                    }}
                    placeholder="••••"
                    className="w-full min-h-[46px] px-4 rounded-xl border border-slate-200 bg-slate-50 font-mono-num text-xl tracking-[0.4em] text-center"
                  />
                </div>
                {hasPasswordProvider && (
                  <div className="space-y-1.5">
                    <label className="block text-xs font-semibold text-slate-700">
                      {gateForgotMode
                        ? 'Account Login Password (required to verify identity)'
                        : 'Login Password (required to confirm PIN is different)'}
                    </label>
                    <input
                      type="password"
                      required={gateForgotMode}
                      value={gateLoginPassword}
                      onChange={(e) => {
                        setGateError(null);
                        setGateLoginPassword(e.target.value);
                      }}
                      placeholder="Enter your Login Password"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                    />
                    {gateForgotMode && userEmail && onSendPasswordReset && (
                      <button
                        type="button"
                        disabled={sendingReset || gateSubmitting}
                        onClick={async () => {
                          setGateError(null);
                          setGateRecoverStatus(null);
                          setSendingReset(true);
                          try {
                            await onSendPasswordReset(userEmail);
                            setGateRecoverStatus(`Login password reset link sent to ${userEmail}.`);
                          } catch (err) {
                            setGateError(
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
                {gateForgotMode && !hasPasswordProvider && (
                  <p className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-center leading-relaxed">
                    When you tap Save New PIN, you will be asked to confirm your Google or Phone sign-in before resetting your PIN.
                  </p>
                )}
              </div>
            )}

            {gateRecoverStatus && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 text-center">
                {gateRecoverStatus}
              </div>
            )}

            {gateError && (
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 text-center">
                {gateError}
              </div>
            )}

            <button
              type="submit"
              disabled={
                gateSubmitting ||
                biometricBusy ||
                gatePin.length !== 4 ||
                ((!settings.pinSet || gateForgotMode) && gateConfirmPin.length !== 4)
              }
              className="w-full min-h-[48px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
            >
              {gateSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>
                {gateSubmitting
                  ? gateForgotMode
                    ? 'Resetting PIN...'
                    : settings.pinSet
                    ? 'Verifying PIN...'
                    : 'Saving PIN...'
                  : gateForgotMode
                  ? 'Save New PIN & Unlock'
                  : settings.pinSet
                  ? 'Unlock Wallet'
                  : 'Save PIN & Open Wallet'}
              </span>
            </button>

            {hasBiometricEnrolled && !gateForgotMode && (
              <button
                type="button"
                disabled={gateSubmitting || biometricBusy}
                onClick={() => void handleBiometricGateUnlock()}
                className="w-full min-h-[48px] rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
              >
                {biometricBusy ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Fingerprint className="w-5 h-5 text-emerald-400" />
                )}
                <span>
                  {biometricBusy ? 'Checking Biometrics...' : 'Unlock with Fingerprint / Face ID'}
                </span>
              </button>
            )}

            {settings.pinSet && (
              <div className="flex flex-col items-center gap-1 pt-1">
                {!gateForgotMode ? (
                  <button
                    type="button"
                    disabled={gateSubmitting}
                    onClick={() => {
                      setGateForgotMode(true);
                      setGatePin('');
                      setGateConfirmPin('');
                      setGateLoginPassword('');
                      setGateError(null);
                      setGateRecoverStatus(null);
                    }}
                    className="w-full py-2 text-xs font-bold text-emerald-700 hover:underline cursor-pointer"
                  >
                    Forgot Wallet PIN? Reset It Now
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={gateSubmitting}
                    onClick={() => {
                      setGateForgotMode(false);
                      setGatePin('');
                      setGateConfirmPin('');
                      setGateLoginPassword('');
                      setGateError(null);
                      setGateRecoverStatus(null);
                    }}
                    className="w-full py-2 text-xs font-semibold text-slate-600 hover:underline cursor-pointer"
                  >
                    Back to Unlock with PIN
                  </button>
                )}
                <button
                  type="button"
                  onClick={onOpenPinSettings}
                  className="w-full py-1.5 text-xs font-medium text-slate-500 hover:text-emerald-700 hover:underline cursor-pointer"
                >
                  Manage or change Wallet PIN in Settings
                </button>
              </div>
            )}
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-24 lg:pb-10">
      {bannerStatus && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-center justify-between gap-3 ${
            bannerStatus.tone === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : bannerStatus.tone === 'warning'
              ? 'bg-amber-50 border-amber-200 text-amber-900'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <span className="font-medium">{bannerStatus.text}</span>
          <button
            type="button"
            onClick={() => setBannerStatus(null)}
            aria-label="Dismiss notification"
            className="p-1 rounded-lg hover:bg-black/5 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Nigerian Naira Balance Card (₦0.00 Default · Verified Only) */}
      <div className="rounded-3xl bg-gradient-to-br from-emerald-700 via-emerald-800 to-slate-900 text-white p-5 sm:p-6 shadow-sm">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" />
            <span className="text-xs font-medium text-emerald-100">
              JN Naira Wallet · NGN
            </span>
            <button
              type="button"
              onClick={() => setHideBalance((h) => !h)}
              aria-label={hideBalance ? 'Show balance' : 'Hide balance'}
              className="min-h-[36px] min-w-[36px] rounded-full hover:bg-white/10 flex items-center justify-center text-emerald-100 cursor-pointer"
            >
              {hideBalance ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setWalletUnlocked(false);
                setGateForgotMode(false);
                setGatePin('');
                setGateConfirmPin('');
                setGateLoginPassword('');
                setGateError(null);
                setGateRecoverStatus(null);
              }}
              aria-label="Lock Wallet"
              title="Lock Wallet"
              className="min-h-[36px] min-w-[36px] rounded-xl bg-white/10 hover:bg-white/15 text-emerald-50 flex items-center justify-center cursor-pointer transition-colors"
            >
              <Lock className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => void copyText('acct', accountNumber)}
              className="min-h-[36px] px-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-mono-num flex items-center gap-1.5 text-emerald-50 cursor-pointer transition-colors"
            >
              {copiedId === 'acct' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>Acct {accountNumber}</span>
            </button>
          </div>
        </div>

        <div className="mt-3 mb-4">
          <p className="font-mono-num text-3xl sm:text-4xl font-bold tracking-tight">
            {hideBalance ? '₦••••••' : formatCurrency(wallet.balance)}
          </p>
          <p className="text-[11px] text-emerald-200 mt-1">
            @{currentUser.handle} ·{' '}
            {providerStatus?.paystackMode === 'test'
              ? 'Paystack Test Mode active'
              : 'Verified Paystack deposits & confirmed Naira transfers'}
          </p>
        </div>

        {!settings.pinSet && (
          <button
            type="button"
            onClick={onOpenPinSettings}
            className="w-full mb-4 min-h-[42px] px-3.5 rounded-2xl bg-amber-400/95 hover:bg-amber-400 text-slate-950 text-xs font-bold flex items-center justify-between gap-2 cursor-pointer"
          >
            <span className="flex items-center gap-2">
              <Lock className="w-4 h-4" />
              <span>Set your 4-digit Wallet PIN to authorize transfers & bills</span>
            </span>
            <span>Set PIN</span>
          </button>
        )}

        <div className="grid grid-cols-2 gap-3 pt-4 border-t border-white/15">
          <div>
            <p className="text-[11px] text-emerald-200">Total Received</p>
            <p className="font-mono-num text-sm font-semibold mt-0.5">
              {hideBalance ? '••••' : formatCurrency(wallet.totalReceived)}
            </p>
          </div>
          <div>
            <p className="text-[11px] text-emerald-200">Total Sent & Bills</p>
            <p className="font-mono-num text-sm font-semibold mt-0.5">
              {hideBalance ? '••••' : formatCurrency(wallet.totalSent)}
            </p>
          </div>
        </div>
      </div>

      {/* Primary Money Actions (Add via Paystack, Send, Receive, To Any Bank, QR Card, Scan QR) */}
      <div className="bg-white rounded-3xl border border-slate-200/85 p-3 sm:p-4 shadow-xs space-y-3">
        <div className="grid grid-cols-4 gap-2">
          <WalletGridButton
            icon={Plus}
            label="Add Money"
            iconClass="bg-emerald-50 text-emerald-700"
            onClick={() => openModal('topup')}
          />
          <WalletGridButton
            icon={ArrowUpRight}
            label="Send Money"
            iconClass="bg-slate-900 text-white"
            onClick={() => openModal('transfer')}
          />
          <WalletGridButton
            icon={QrCode}
            label="Receive"
            iconClass="bg-emerald-50 text-emerald-700"
            onClick={() => openModal('receive')}
          />
          <WalletGridButton
            icon={Building2}
            label="To Any Bank"
            iconClass="bg-slate-100 text-slate-700"
            onClick={() => openModal('withdrawal')}
          />
        </div>

        {/* QR Payment Card & Live Bank Transfer Status Strip */}
        <div className="grid grid-cols-2 gap-2 pt-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => {
              setQrModalMode('show');
              setQrModalOpen(true);
            }}
            className="min-h-[42px] px-3 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <QrCode className="w-4 h-4 text-emerald-400" />
            <span>My QR Card</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setQrModalMode('scan');
              setQrModalOpen(true);
            }}
            className="min-h-[42px] px-3 rounded-2xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <ScanLine className="w-4 h-4" />
            <span>Scan to Pay</span>
          </button>
        </div>

        {(() => {
          const mode = bankModeInfo?.mode || providerStatus?.paystackMode || 'unconfigured';
          const limitNgn = bankModeInfo?.dailyLimitNgn || dailyBankTransferLimit || (isPro ? 1_000_000 : 100_000);
          const usedNgn = bankModeInfo?.dailyUsedNgn || 0;
          const pct = Math.min(100, Math.round((usedNgn / Math.max(1, limitNgn)) * 100));
          const payoutBlocked = bankModeInfo && !bankModeInfo.payoutReady;
          return (
            <div className="rounded-2xl bg-slate-50 border border-slate-200/80 px-3.5 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-slate-700 flex items-center gap-1.5">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      mode === 'live' && !payoutBlocked
                        ? 'bg-emerald-500'
                        : mode === 'live' && payoutBlocked
                        ? 'bg-amber-500'
                        : mode === 'test'
                        ? 'bg-amber-500'
                        : 'bg-slate-400'
                    }`}
                  />
                  <span>
                    {mode === 'live'
                      ? payoutBlocked
                        ? 'External Bank Payouts Paused'
                        : 'Live Bank Transfers Active'
                      : mode === 'test'
                      ? 'Bank Transfer Test Mode'
                      : 'Bank Transfers Not Configured'}
                  </span>
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={refreshingBankMode}
                    onClick={() => void loadBankMode(true)}
                    title="Refresh live bank transfer status"
                    className="text-slate-500 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 ${refreshingBankMode ? 'animate-spin' : ''}`} />
                  </button>
                  {!isPro && onOpenPro && (
                    <button
                      type="button"
                      onClick={onOpenPro}
                      className="font-bold text-amber-700 hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                    >
                      <Crown className="w-3 h-3" />
                      <span>Upgrade Limit</span>
                    </button>
                  )}
                </div>
              </div>
              {bankModeInfo?.payoutStatusMessage && (payoutBlocked || bankModeInfo.isOwner) && (
                <p
                  className={`text-[11px] leading-relaxed ${
                    payoutBlocked ? 'text-amber-800 font-medium' : 'text-emerald-700'
                  }`}
                >
                  {bankModeInfo.payoutStatusMessage}
                </p>
              )}
              <div className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className="h-full bg-emerald-600 rounded-full transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono-num">
                <span>Used today: {formatCurrency(usedNgn)}</span>
                <span>Limit: {formatCurrency(limitNgn)}/day</span>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Nigerian Bills & Utilities Grid */}
      <div className="bg-white rounded-3xl border border-slate-200/85 p-4 shadow-xs">
        <div className="flex items-center justify-between mb-3">
          <h2 className="font-display text-sm font-bold text-slate-900">
            Nigeria Bills & Recharge
          </h2>
          <span className="text-[11px] text-slate-500">MTN · Airtel · IKEDC · DStv</span>
        </div>
        <div className="grid grid-cols-4 gap-2">
          <WalletGridButton
            icon={Smartphone}
            label="Buy Airtime"
            iconClass="bg-amber-50 text-amber-700"
            onClick={() => openModal('airtime')}
          />
          <WalletGridButton
            icon={Wifi}
            label="Buy Data"
            iconClass="bg-sky-50 text-sky-700"
            onClick={() => openModal('data')}
          />
          <WalletGridButton
            icon={Zap}
            label="Electricity"
            iconClass="bg-amber-50 text-amber-700"
            onClick={() => openModal('electricity')}
          />
          <WalletGridButton
            icon={Tv}
            label="Cable TV"
            iconClass="bg-purple-50 text-purple-700"
            onClick={() => openModal('cable_tv')}
          />
        </div>
      </div>

      {/* Quick Send Friends Strip */}
      {friends.length > 0 && (
        <div className="bg-white rounded-3xl border border-slate-200/85 p-4 shadow-xs">
          <h2 className="font-display text-sm font-bold text-slate-900 mb-3">
            Quick Transfer to Friends
          </h2>
          <div className="flex gap-3 overflow-x-auto no-scrollbar">
            {friends.map((person) => {
              const presenceInfo = formatPresenceStatus(person.uid, onlineUids, lastSeenByUid);
              return (
                <button
                  key={person.uid}
                  type="button"
                  onClick={() => openModal('transfer', person)}
                  title={presenceInfo.label}
                  className="flex flex-col items-center gap-1.5 min-w-[68px] cursor-pointer group"
                >
                  <Avatar
                    src={person.avatarUrl}
                    name={person.displayName}
                    size="md"
                    presence={presenceInfo.isOnline ? 'online' : 'offline'}
                    className="group-hover:ring-2 group-hover:ring-emerald-500 transition-all"
                  />
                  <span className="text-xs font-medium text-slate-700 truncate max-w-[68px]">
                    {person.displayName.split(' ')[0]}
                  </span>
                  <span
                    className={`text-[10px] leading-none ${
                      presenceInfo.isOnline ? 'text-emerald-600 font-semibold' : 'text-slate-400'
                    }`}
                  >
                    {presenceInfo.shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Ajo Savings Circles & Bill Splitting Quick Access */}
      {onCreateAjoCircle && onContributeAjoRound && onCreateBillSplit && onPayBillSplitShare && (
        <AjoAndSplitPanel
          currentUser={currentUser}
          profiles={profiles}
          ajoCircles={ajoCircles}
          billSplits={billSplits}
          pinSet={settings.pinSet}
          hasBiometric={hasBiometric}
          onVerifyBiometric={
            onVerifyBiometric ? async () => (await onVerifyBiometric()) || null : undefined
          }
          onCreateBillSplit={onCreateBillSplit}
          onPayBillSplitShare={onPayBillSplitShare}
          onCreateAjoCircle={onCreateAjoCircle}
          onContributeAjoRound={onContributeAjoRound}
        />
      )}

      {/* G. Complete Transaction History (Completed, Pending, Failed, Cancelled) */}
      <div className="bg-white rounded-3xl border border-slate-200/85 overflow-hidden shadow-xs">
        <div className="px-5 py-4 border-b border-slate-100 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-base font-bold text-slate-900">
              Transaction History
            </h2>
            <span className="text-xs text-slate-500 font-mono-num">
              {filteredTransactions.length} item(s)
            </span>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto no-scrollbar">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'transfer', label: 'Transfers' },
                { id: 'topup', label: 'Deposits' },
                { id: 'withdrawal', label: 'Bank Transfers' },
                { id: 'airtime', label: 'Airtime' },
                { id: 'data', label: 'Data' },
                { id: 'electricity', label: 'Electricity' },
                { id: 'cable_tv', label: 'Cable TV' },
              ] as Array<{ id: HistoryFilter; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setHistoryFilter(tab.id)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                  historyFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredTransactions.length === 0 ? (
          <div className="p-8 text-center">
            <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
              <Receipt className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-slate-800">No matching transactions</p>
            <p className="text-xs text-slate-500 mt-1">
              Verified Paystack deposits, transfers, bill payments, and any pending or failed attempts appear here.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredTransactions.map((tx) => {
              const isIncoming =
                tx.type === 'topup' ||
                (tx.type === 'transfer' && tx.recipientUid === currentUser.uid);
              const txStatus: TransactionStatus = tx.status || 'completed';
              const meta = STATUS_META[txStatus] || STATUS_META.completed;
              const isCompleted = txStatus === 'completed';
              const canVerifyPending =
                tx.type === 'topup' &&
                txStatus === 'pending' &&
                Boolean(tx.paystackReference) &&
                !resolvedPaystackRefs.has(tx.paystackReference || '');

              return (
                <div key={tx.id} className="px-5 py-3.5 hover:bg-slate-50 transition-colors">
                  <div className="flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedTx(tx)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer min-h-[48px]"
                    >
                      <div
                        className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 ${
                          !isCompleted
                            ? 'bg-slate-100 text-slate-500'
                            : isIncoming
                            ? 'bg-emerald-50 text-emerald-700'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {isIncoming ? (
                          <ArrowDownLeft className="w-4 h-4" />
                        ) : (
                          <ArrowUpRight className="w-4 h-4" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">{tx.title}</p>
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 truncate">
                          <span className="font-mono">{tx.reference || tx.id.slice(0, 14)}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatRelativeTime(tx.createdAt)}</span>
                        </div>
                      </div>
                    </button>

                    <div className="text-right shrink-0">
                      <p
                        className={`font-mono-num text-sm font-bold ${
                          !isCompleted
                            ? 'text-slate-500'
                            : isIncoming
                            ? 'text-emerald-700'
                            : 'text-slate-900'
                        }`}
                      >
                        {isCompleted ? (isIncoming ? '+' : '-') : ''}
                        {formatCurrency(tx.amount)}
                      </p>
                      <p className={`text-[11px] font-medium ${meta.colorClass}`}>
                        {meta.label}
                      </p>
                    </div>
                  </div>

                  {canVerifyPending && tx.paystackReference && (
                    <div className="mt-2 pl-13 flex items-center gap-2">
                      <button
                        type="button"
                        disabled={verifyingPaystack}
                        onClick={() => void handleVerifyPaystackRef(tx.paystackReference || '')}
                        className="min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        {verifyingPaystack ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        <span>Verify Paystack Status</span>
                      </button>
                    </div>
                  )}

                  {tx.type === 'withdrawal' && txStatus === 'pending' && tx.reference && (
                    <div className="mt-2 pl-13 flex items-center gap-2">
                      <button
                        type="button"
                        disabled={checkingTransferRef === tx.reference}
                        onClick={() => void handleCheckBankTransferStatus(tx.reference || '')}
                        className="min-h-[34px] px-3 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                      >
                        {checkingTransferRef === tx.reference ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="w-3.5 h-3.5" />
                        )}
                        <span>Check Bank Transfer Status</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Receive Money Modal (From JN CONNECT Users & From Other Nigerian Banks) */}
      {activeModal === 'receive' && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center">
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-xl pb-safe max-h-[90vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-slate-900">Receive Money</h3>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close"
                className="min-h-[44px] min-w-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-2xl bg-emerald-50/70 border border-emerald-200 p-4 space-y-3">
              <p className="text-xs font-semibold text-emerald-800">
                From JN CONNECT Users (Instant Internal NGN Transfer)
              </p>
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between bg-white rounded-xl p-3 border border-emerald-100">
                  <div>
                    <p className="text-slate-500">10-Digit Wallet Account</p>
                    <p className="font-mono-num text-base font-bold text-slate-900">
                      {accountNumber}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText('recv_acct', accountNumber)}
                    className="min-h-[36px] px-3 rounded-lg bg-slate-900 text-white font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedId === 'recv_acct' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedId === 'recv_acct' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                <div className="flex items-center justify-between bg-white rounded-xl p-3 border border-emerald-100">
                  <div>
                    <p className="text-slate-500">Username Handle</p>
                    <p className="font-mono text-sm font-bold text-slate-900">
                      @{currentUser.handle}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void copyText('recv_handle', `@${currentUser.handle}`)}
                    className="min-h-[36px] px-3 rounded-lg bg-slate-100 text-slate-800 font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    {copiedId === 'recv_handle' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedId === 'recv_handle' ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>

                <div className="flex items-center justify-between px-1 pt-1 text-slate-600">
                  <span>Account Name</span>
                  <span className="font-semibold text-slate-900">{currentUser.displayName}</span>
                </div>
              </div>
            </div>

            {/* Receive From Other Nigerian Banks */}
            <div className="rounded-2xl bg-slate-50 border border-slate-200/90 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Building2 className="w-4 h-4 text-emerald-700" />
                  <span>Receive from Other Nigerian Banks</span>
                </p>
                <button
                  type="button"
                  disabled={checkingBankDeposits}
                  onClick={() => void handleCheckIncomingBankTransfers()}
                  className="text-[11px] font-semibold text-emerald-700 hover:underline inline-flex items-center gap-1 cursor-pointer disabled:opacity-60"
                >
                  {checkingBankDeposits ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3 h-3" />
                  )}
                  <span>Check Incoming</span>
                </button>
              </div>

              {loadingBankReceive ? (
                <div className="flex items-center gap-2 text-xs text-slate-500 py-2">
                  <Loader2 className="w-4 h-4 animate-spin text-emerald-600" />
                  <span>Loading Nigerian bank receiving account...</span>
                </div>
              ) : bankReceiveInfo?.virtualAccountAvailable && bankReceiveInfo.accountNumber ? (
                <div className="space-y-2 text-xs">
                  <div className="bg-white rounded-xl p-3 border border-slate-200 flex items-center justify-between gap-2">
                    <div>
                      <p className="text-slate-500">{bankReceiveInfo.bankName || 'Dedicated Virtual Bank'}</p>
                      <p className="font-mono-num text-base font-bold text-slate-900">
                        {bankReceiveInfo.accountNumber}
                      </p>
                      <p className="text-[11px] text-slate-600">{bankReceiveInfo.accountName}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void copyText('recv_dva', bankReceiveInfo.accountNumber || '')}
                      className="min-h-[36px] px-3 rounded-lg bg-emerald-600 text-white font-semibold flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      {copiedId === 'recv_dva' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedId === 'recv_dva' ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    Transfer from GTBank, Access, Zenith, First Bank, UBA, OPay, PalmPay, or Moniepoint to this account, then tap <strong>Check Incoming</strong> to verify and credit.
                  </p>
                </div>
              ) : (
                <p className="text-[11px] text-slate-600 leading-relaxed">
                  {bankReceiveInfo?.message ||
                    'Generate an instant Nigerian bank transfer account number via Paystack so any bank (GTBank, Access, OPay, Zenith, UBA, First Bank) can send money straight to your JN wallet.'}
                </p>
              )}

              {uncreditedBankRefs.length > 0 && (
                <div className="space-y-2 pt-1">
                  {uncreditedBankRefs.map((item) => (
                    <div
                      key={item.reference}
                      className="p-2.5 rounded-xl bg-white border border-emerald-200 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-mono-num font-bold text-slate-900">
                          {formatCurrency(item.amount)}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate font-mono">
                          {item.reference} · {item.channel}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={verifyingPaystack}
                        onClick={() => void handleVerifyPaystackRef(item.reference)}
                        className="min-h-[34px] px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-60"
                      >
                        {verifyingPaystack ? 'Crediting...' : 'Verify & Credit'}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {bankReceiveStatus && (
                <p className="text-[11px] text-slate-700 font-medium">{bankReceiveStatus}</p>
              )}

              <div className="pt-2 border-t border-slate-200 space-y-2">
                <label className="block text-[11px] font-semibold text-slate-700">
                  Instant Bank Transfer Checkout (Any Nigerian Bank)
                </label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={100}
                    max={1000000}
                    value={bankReceiveAmount}
                    onChange={(e) => setBankReceiveAmount(e.target.value)}
                    placeholder="Amount (₦)"
                    className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 bg-white font-mono-num text-sm"
                  />
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void handleStartBankTransferReceive()}
                    className="min-h-[40px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-60"
                  >
                    {submitting ? 'Starting...' : 'Get Transfer Account'}
                  </button>
                </div>
              </div>
            </div>

            <div>
              <h4 className="text-xs font-semibold text-slate-500 mb-2">
                Verified Incoming Transactions ({incomingTransactions.length})
              </h4>
              {incomingTransactions.length === 0 ? (
                <p className="text-xs text-slate-500 py-3 text-center">
                  No verified incoming transfers or Paystack deposits yet.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 max-h-48 overflow-y-auto">
                  {incomingTransactions.slice(0, 8).map((tx) => (
                    <div key={tx.id} className="py-2.5 flex items-center justify-between text-xs">
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{tx.title}</p>
                        <p className="text-slate-500">{formatRelativeTime(tx.createdAt)}</p>
                      </div>
                      <span className="font-mono-num font-bold text-emerald-700 shrink-0">
                        +{formatCurrency(tx.amount)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Action Modal (Paystack Add Money / Send / Withdraw / Airtime / Data / Electricity / Cable TV) */}
      {activeModal && activeModal !== 'receive' && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center">
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 shadow-xl pb-safe max-h-[92dvh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900">
                  {activeModal === 'topup' && 'Add Money via Paystack'}
                  {activeModal === 'transfer' && 'Send Money'}
                  {activeModal === 'withdrawal' && 'Transfer to Any Nigerian Bank'}
                  {activeModal === 'airtime' && 'Buy Airtime'}
                  {activeModal === 'data' && 'Buy Mobile Data'}
                  {activeModal === 'electricity' && 'Pay Electricity Bill'}
                  {activeModal === 'cable_tv' && 'Pay Cable TV'}
                </h3>
                <p className="text-[11px] text-slate-500">
                  {activeModal === 'topup'
                    ? 'Balance increases only after Paystack server verification'
                    : 'Protected by Wallet PIN, available balance check & duplicate guard'}
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close"
                className="min-h-[44px] min-w-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {activeModal === 'topup' && providerStatus && !providerStatus.paystackConfigured && (
              <div className="mb-4 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                <p className="font-semibold">Paystack Server Key Required</p>
                <p>
                  Configure <span className="font-mono">PAYSTACK_SECRET_KEY</span> on the backend to process real Paystack deposits. Your wallet balance stays at {formatCurrency(wallet.balance)} until verified.
                </p>
              </div>
            )}

            {activeModal === 'withdrawal' && providerStatus && !providerStatus.paystackConfigured && (
              <div className="mb-4 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                <p className="font-semibold">Paystack Payout Key Required</p>
                <p>
                  Bank withdrawals require <span className="font-mono">PAYSTACK_SECRET_KEY</span> on the server. Unverified withdrawals never alter your balance.
                </p>
              </div>
            )}

            {activeModal === 'withdrawal' && providerStatus?.paystackMode === 'test' && (
              <div className="mb-4 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-2">
                <p className="font-semibold">Paystack Test Mode Active (3 Live Bank Lookups/Day Limit)</p>
                <p className="leading-relaxed">
                  Your server is using a Paystack Test key (<span className="font-mono">sk_test_...</span>). Test mode limits real Nigerian bank verifications to 3 per day. For real bank transfers, update <span className="font-mono">PAYSTACK_SECRET_KEY</span> in Secrets to your Live Secret Key (<span className="font-mono">sk_live_...</span>), or tap below to test with Paystack Test Bank.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const testAcct = withdrawAccount.length === 10 ? withdrawAccount : '0000000000';
                    setBankOptions((prev) =>
                      prev.some((b) => b.code === '001')
                        ? prev
                        : [{ name: 'Paystack Test Bank (001)', code: '001' }, ...prev]
                    );
                    setBankSearchQuery('');
                    setWithdrawBankCode('001');
                    setWithdrawBank('Paystack Test Bank (001)');
                    setWithdrawAccount(testAcct);
                    setVerifiedBankHolder(null);
                    setActionError(null);
                  }}
                  className="min-h-[36px] px-3 rounded-xl bg-amber-900 hover:bg-slate-900 text-white font-semibold text-xs cursor-pointer transition-colors"
                >
                  Use Paystack Test Bank (001)
                </button>
              </div>
            )}

            {(activeModal === 'airtime' ||
              activeModal === 'data' ||
              activeModal === 'electricity' ||
              activeModal === 'cable_tv') &&
              providerStatus &&
              !providerStatus.billsConfigured && (
                <div className="mb-4 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-1">
                  <p className="font-semibold">VTpass Bill Credentials Required</p>
                  <p>
                    Live bill vending requires <span className="font-mono">VTPASS_API_KEY</span> and <span className="font-mono">VTPASS_SECRET_KEY</span> configured on the server.
                  </p>
                </div>
              )}

            {!settings.pinSet && activeModal !== 'topup' && (
              <div className="mb-4 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-900 space-y-2">
                <p className="font-semibold">Wallet PIN Required</p>
                <p>You must create a 4-digit Wallet PIN before sending money or paying bills.</p>
                <button
                  type="button"
                  onClick={() => {
                    closeModal();
                    onOpenPinSettings();
                  }}
                  className="min-h-[36px] px-3 rounded-xl bg-slate-900 text-white font-semibold cursor-pointer"
                >
                  Create Wallet PIN Now
                </button>
              </div>
            )}

            {/* Paystack Step 2: Pending Checkout & Verification Controls */}
            {activeModal === 'topup' && pendingPaystack ? (
              <div className="space-y-3">
                <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-2 text-xs">
                  <p className="font-bold text-emerald-900">
                    Paystack Checkout Ready · {formatCurrency(pendingPaystack.amount)}
                  </p>
                  <p className="text-emerald-800">
                    Reference: <span className="font-mono font-semibold">{pendingPaystack.reference}</span>
                  </p>
                  <p className="text-emerald-800 leading-relaxed">
                    Complete your card, bank transfer, or USSD payment on Paystack, then verify below. Your wallet balance will not change until Paystack confirms success.
                  </p>
                </div>

                {typeof window !== 'undefined' &&
                window.PaystackPop &&
                pendingPaystack.accessCode ? (
                  <>
                    <button
                      type="button"
                      disabled={verifyingPaystack}
                      onClick={() => {
                        setActionError(null);
                        try {
                          const popup = new window.PaystackPop!();
                          popup.resumeTransaction(pendingPaystack.accessCode, {
                            onSuccess: (trx) => {
                              void handleVerifyPaystackRef(
                                trx?.reference || pendingPaystack.reference
                              );
                            },
                            onCancel: () => {
                              setActionError(
                                'Payment popup closed before completion. Wallet balance was not changed.'
                              );
                            },
                          });
                        } catch {
                          setActionError(
                            'Unable to launch Paystack popup. Use the hosted checkout link below instead.'
                          );
                        }
                      }}
                      className="w-full min-h-[48px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-60"
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>Pay Now with Paystack</span>
                    </button>

                    {pendingPaystack.authorizationUrl.startsWith('https://') && (
                      <a
                        href={pendingPaystack.authorizationUrl}
                        target="_top"
                        rel="noopener noreferrer"
                        className="w-full min-h-[44px] rounded-2xl border border-emerald-200 bg-white hover:bg-emerald-50 text-emerald-800 font-semibold text-xs flex items-center justify-center gap-2 transition-colors"
                      >
                        <span>Open Hosted Paystack Checkout Instead</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </>
                ) : (
                  pendingPaystack.authorizationUrl.startsWith('https://') && (
                    <a
                      href={pendingPaystack.authorizationUrl}
                      target="_top"
                      rel="noopener noreferrer"
                      className="w-full min-h-[48px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
                    >
                      <span>Open Paystack Checkout</span>
                      <ExternalLink className="w-4 h-4" />
                    </a>
                  )
                )}

                <button
                  type="button"
                  disabled={verifyingPaystack}
                  onClick={() => void handleVerifyPaystackRef(pendingPaystack.reference)}
                  className="w-full min-h-[48px] rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {verifyingPaystack && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>I've Paid — Verify with Paystack</span>
                </button>

                {actionError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                    {actionError}
                  </div>
                )}

                <button
                  type="button"
                  disabled={verifyingPaystack}
                  onClick={() => void handleCancelPaystack()}
                  className="w-full min-h-[44px] rounded-2xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs cursor-pointer disabled:opacity-60"
                >
                  Cancel Deposit
                </button>
              </div>
            ) : (
              <form onSubmit={handleActionSubmit} className="space-y-4">
                {/* A. Send Money Lookup & Confirm */}
                {activeModal === 'transfer' && (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Recipient Phone, @Username, or 10-Digit Account No.
                      </label>
                      <div className="flex gap-2">
                        <div className="relative flex-1">
                          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="text"
                            value={recipientQuery}
                            onChange={(e) => {
                              setRecipientQuery(e.target.value);
                              setConfirmedRecipient(null);
                            }}
                            placeholder="0803..., @username, or 81..."
                            className="w-full min-h-[44px] pl-10 pr-3 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleFindRecipient()}
                          disabled={searchingRecipient}
                          className="min-h-[44px] px-4 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer disabled:opacity-60 shrink-0"
                        >
                          {searchingRecipient ? 'Finding...' : 'Find'}
                        </button>
                      </div>
                    </div>

                    {confirmedRecipient && (
                      <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center gap-3">
                        <Avatar
                          src={confirmedRecipient.avatarUrl}
                          name={confirmedRecipient.displayName}
                          size="sm"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {confirmedRecipient.displayName}
                          </p>
                          <p className="text-[11px] text-emerald-800 font-mono truncate">
                            @{confirmedRecipient.handle} · Acct{' '}
                            {confirmedRecipient.accountNumber ||
                              deriveAccountNumber(confirmedRecipient.uid)}
                          </p>
                        </div>
                        <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                      </div>
                    )}
                  </div>
                )}

                {/* Transfer to Any Nigerian Bank */}
                {activeModal === 'withdrawal' && (
                  <div className="space-y-3">
                    {bankModeInfo && !bankModeInfo.payoutReady && bankModeInfo.mode === 'live' && (
                      <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-bold">External Bank Payout Notice</p>
                          <button
                            type="button"
                            disabled={refreshingBankMode}
                            onClick={() => void loadBankMode(true)}
                            className="text-[11px] font-semibold text-amber-900 underline inline-flex items-center gap-1 cursor-pointer"
                          >
                            <RefreshCw className={`w-3 h-3 ${refreshingBankMode ? 'animate-spin' : ''}`} />
                            <span>Recheck</span>
                          </button>
                        </div>
                        <p className="leading-relaxed">{bankModeInfo.payoutStatusMessage}</p>
                      </div>
                    )}

                    {wallet.balance <= 0 && (
                      <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 text-xs">
                        <div>
                          <p className="font-bold text-slate-900">Your JN Wallet is ₦0.00</p>
                          <p className="text-slate-600">Add money to your wallet before transferring to a bank.</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => openModal('topup')}
                          className="min-h-[36px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold shrink-0 cursor-pointer"
                        >
                          Add Money
                        </button>
                      </div>
                    )}

                    {recentBankRecipients.length > 0 && (
                      <div>
                        <p className="text-[11px] font-semibold text-slate-500 mb-1.5">
                          Recent Bank Recipients
                        </p>
                        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                          {recentBankRecipients.map((rec) => (
                            <button
                              key={`${rec.bankCode}_${rec.accountNumber}`}
                              type="button"
                              onClick={() => {
                                setBankSearchQuery('');
                                setWithdrawBankCode(rec.bankCode);
                                setWithdrawBank(rec.bankName);
                                setWithdrawAccount(rec.accountNumber);
                                lastAutoResolveKeyRef.current = `${rec.bankCode}:${rec.accountNumber}`;
                                setVerifiedBankHolder({
                                  accountName: rec.accountName,
                                  accountNumber: rec.accountNumber,
                                  bankCode: rec.bankCode,
                                  bankName: rec.bankName,
                                });
                                setActionError(null);
                              }}
                              className="px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 hover:border-emerald-500 hover:bg-emerald-50/60 text-left shrink-0 cursor-pointer transition-colors"
                            >
                              <p className="text-[11px] font-bold text-slate-900 truncate max-w-[140px]">
                                {rec.accountName}
                              </p>
                              <p className="text-[10px] text-slate-500 font-mono truncate max-w-[140px]">
                                {rec.bankName} · {rec.accountNumber}
                              </p>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div>
                      <p className="text-[11px] font-semibold text-slate-500 mb-1.5">Popular Banks</p>
                      <div className="flex flex-wrap gap-1.5 mb-2.5">
                        {[
                          { label: 'OPay', code: '999992' },
                          { label: 'PalmPay', code: '999991' },
                          { label: 'Moniepoint', code: '50515' },
                          { label: 'Kuda', code: '50211' },
                          { label: 'Access', code: '044' },
                          { label: 'GTBank', code: '058' },
                          { label: 'Zenith', code: '057' },
                          { label: 'First Bank', code: '011' },
                          { label: 'UBA', code: '033' },
                        ].map((chip) => {
                          const selected = withdrawBankCode === chip.code;
                          const matchedBank = bankOptions.find((b) => b.code === chip.code);
                          return (
                            <button
                              key={chip.code}
                              type="button"
                              onClick={() => {
                                setBankSearchQuery('');
                                setWithdrawBankCode(chip.code);
                                setWithdrawBank(matchedBank?.name || chip.label);
                                setVerifiedBankHolder(null);
                                lastAutoResolveKeyRef.current = '';
                                setActionError(null);
                              }}
                              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold border cursor-pointer transition-colors ${
                                selected
                                  ? 'bg-emerald-600 text-white border-emerald-600'
                                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                              }`}
                            >
                              {chip.label}
                            </button>
                          );
                        })}
                      </div>

                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        All Nigerian Banks ({bankOptions.length} supported)
                      </label>
                      <div className="relative mb-2">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={bankSearchQuery}
                          onChange={(e) => setBankSearchQuery(e.target.value)}
                          placeholder="Search bank name (e.g. OPay, Zenith, Sterling, Jaiz)"
                          className="w-full min-h-[40px] pl-8 pr-8 rounded-xl border border-slate-200 bg-white text-xs"
                        />
                        {bankSearchQuery && (
                          <button
                            type="button"
                            onClick={() => setBankSearchQuery('')}
                            aria-label="Clear bank filter"
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      {filteredBanks.length === 0 ? (
                        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between text-xs text-slate-600">
                          <span>No bank matched &ldquo;{bankSearchQuery}&rdquo;.</span>
                          <button
                            type="button"
                            onClick={() => setBankSearchQuery('')}
                            className="font-semibold text-emerald-700 hover:underline cursor-pointer"
                          >
                            Show all
                          </button>
                        </div>
                      ) : (
                        <select
                          value={withdrawBankCode}
                          onChange={(e) => {
                            const code = e.target.value;
                            const matched = bankOptions.find((b) => b.code === code);
                            setWithdrawBankCode(code);
                            setWithdrawBank(matched?.name || 'Nigerian Bank');
                            setVerifiedBankHolder(null);
                            lastAutoResolveKeyRef.current = '';
                            setActionError(null);
                          }}
                          className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm font-medium text-slate-900"
                        >
                          {filteredBanks.map((bank) => (
                            <option key={bank.code} value={bank.code}>
                              {bank.name}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        10-Digit NUBAN Account Number
                      </label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={10}
                          required
                          value={withdrawAccount}
                          onChange={(e) => {
                            const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                            setWithdrawAccount(digits);
                            setVerifiedBankHolder(null);
                            lastAutoResolveKeyRef.current = '';
                            setActionError(null);
                          }}
                          placeholder="0123456789"
                          className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 font-mono-num text-sm"
                        />
                        <button
                          type="button"
                          disabled={resolvingBankAccount || withdrawAccount.length !== 10}
                          onClick={() => {
                            lastAutoResolveKeyRef.current = `${withdrawBankCode}:${withdrawAccount}`;
                            void handleResolveBankAccount();
                          }}
                          className="min-h-[44px] px-3.5 rounded-xl bg-slate-900 text-white text-xs font-semibold shrink-0 cursor-pointer disabled:opacity-60 inline-flex items-center gap-1.5"
                        >
                          {resolvingBankAccount && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          <span>{resolvingBankAccount ? 'Verifying...' : 'Verify Name'}</span>
                        </button>
                      </div>
                      {withdrawAccount.length > 0 && withdrawAccount.length < 10 && (
                        <p className="text-[11px] text-slate-500 mt-1">
                          Enter {10 - withdrawAccount.length} more digit(s) to auto-verify recipient name.
                        </p>
                      )}
                    </div>

                    {verifiedBankHolder && (
                      <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold text-emerald-700">
                            Verified Account Holder
                          </p>
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {verifiedBankHolder.accountName}
                          </p>
                          <p className="text-[11px] text-slate-600 font-mono">
                            {verifiedBankHolder.bankName || withdrawBank} · {verifiedBankHolder.accountNumber}
                          </p>
                        </div>
                        <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0" />
                      </div>
                    )}
                  </div>
                )}

                {/* C. Airtime & D. Data */}
                {(activeModal === 'airtime' || activeModal === 'data') && (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Select Mobile Network
                      </label>
                      <div className="grid grid-cols-4 gap-2">
                        {TELECOM_NETWORKS.map((net) => (
                          <button
                            key={net.id}
                            type="button"
                            onClick={() => {
                              setNetwork(net.id);
                              setAirtimeConfirmStep(false);
                              const firstPlan = DATA_PLANS.find((p) => p.network === net.id);
                              if (firstPlan) setSelectedPlanId(firstPlan.id);
                            }}
                            className={`min-h-[44px] rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                              network === net.id
                                ? `${net.accent} border-slate-900 shadow-xs`
                                : 'bg-slate-50 text-slate-700 border-slate-200'
                            }`}
                          >
                            {net.id}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Recipient Mobile Number
                      </label>
                      <input
                        type="tel"
                        required
                        value={phoneTarget}
                        onChange={(e) => {
                          setPhoneTarget(e.target.value);
                          setAirtimeConfirmStep(false);
                        }}
                        placeholder="e.g. 0803 123 4567"
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 font-mono-num text-sm"
                      />
                    </div>

                    {activeModal === 'data' && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          Select Data Bundle ({network})
                        </label>
                        <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                          {networkPlans.map((plan) => (
                            <button
                              key={plan.id}
                              type="button"
                              onClick={() => setSelectedPlanId(plan.id)}
                              className={`w-full px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between cursor-pointer ${
                                selectedPlanId === plan.id
                                  ? 'border-emerald-600 bg-emerald-50/70'
                                  : 'border-slate-200 bg-white'
                              }`}
                            >
                              <div>
                                <p className="text-xs font-bold text-slate-900">{plan.name}</p>
                                <p className="text-[11px] text-slate-500">
                                  {plan.dataAllowance} · {plan.validity}
                                </p>
                              </div>
                              <span className="font-mono-num text-xs font-bold text-emerald-700">
                                {formatCurrency(plan.price)}
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {activeModal === 'airtime' && airtimeConfirmStep && (
                      <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs space-y-1">
                        <p className="font-bold text-emerald-900">Confirm Airtime Number</p>
                        <p className="text-emerald-800">
                          Recharge <span className="font-mono-num font-bold">{formatCurrency(Number(amountInput))}</span> {network} airtime to{' '}
                          <span className="font-mono-num font-bold">{phoneTarget}</span>.
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {/* E. Electricity */}
                {activeModal === 'electricity' && (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Electricity Distribution Company (DisCo)
                      </label>
                      <select
                        value={disco}
                        onChange={(e) => setDisco(e.target.value)}
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                      >
                        {ELECTRICITY_DISCOS.map((d) => (
                          <option key={d.code} value={d.code}>
                            {d.name} — {d.region}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {(['prepaid', 'postpaid'] as const).map((mt) => (
                        <button
                          key={mt}
                          type="button"
                          onClick={() => setMeterType(mt)}
                          className={`min-h-[42px] rounded-xl text-xs font-semibold capitalize border cursor-pointer ${
                            meterType === mt
                              ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
                              : 'border-slate-200 bg-slate-50 text-slate-700'
                          }`}
                        >
                          {mt} Meter
                        </button>
                      ))}
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Meter Number (10–13 digits)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={13}
                        required
                        value={meterNumber}
                        onChange={(e) =>
                          setMeterNumber(e.target.value.replace(/\D/g, '').slice(0, 13))
                        }
                        placeholder="e.g. 45012345678"
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 font-mono-num text-sm"
                      />
                    </div>
                  </div>
                )}

                {/* F. Cable TV */}
                {activeModal === 'cable_tv' && (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Cable TV Provider
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {CABLE_PROVIDERS.map((prov) => (
                          <button
                            key={prov}
                            type="button"
                            onClick={() => {
                              setCableProvider(prov);
                              const firstPkg = CABLE_PACKAGES.find((p) => p.provider === prov);
                              if (firstPkg) setSelectedCableId(firstPkg.id);
                            }}
                            className={`min-h-[42px] rounded-xl text-xs font-bold border cursor-pointer ${
                              cableProvider === prov
                                ? 'border-slate-900 bg-slate-900 text-white'
                                : 'border-slate-200 bg-slate-50 text-slate-700'
                            }`}
                          >
                            {prov}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Smartcard / IUC Number (10–12 digits)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        maxLength={12}
                        required
                        value={smartcardNumber}
                        onChange={(e) =>
                          setSmartcardNumber(e.target.value.replace(/\D/g, '').slice(0, 12))
                        }
                        placeholder="e.g. 7012345678"
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 font-mono-num text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Subscription Package
                      </label>
                      <select
                        value={selectedCableId}
                        onChange={(e) => setSelectedCableId(e.target.value)}
                        className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                      >
                        {cablePackages.map((pkg) => (
                          <option key={pkg.id} value={pkg.id}>
                            {pkg.name} — {formatCurrency(pkg.price)}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}

                {/* Variable Amount Input (except fixed-price Data & Cable packages) */}
                {activeModal !== 'data' && activeModal !== 'cable_tv' && (
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-semibold text-slate-700">Amount (NGN)</label>
                      <span className="text-xs text-slate-500 font-mono-num">
                        Balance: {formatCurrency(wallet.balance)}
                      </span>
                    </div>
                    <div className="relative">
                      <span className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 font-mono-num text-lg font-bold">
                        ₦
                      </span>
                      <input
                        type="number"
                        step="1"
                        min={activeModal === 'topup' ? 100 : 1}
                        max="1000000"
                        required
                        value={amountInput}
                        onChange={(e) => setAmountInput(e.target.value)}
                        className="w-full min-h-[52px] pl-9 pr-4 rounded-2xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-emerald-600 focus:outline-none font-mono-num text-2xl font-bold text-slate-900"
                      />
                    </div>
                    <div className="grid grid-cols-4 gap-2 mt-2">
                      {(activeModal === 'airtime'
                        ? ['200', '500', '1000', '2000']
                        : ['1000', '2500', '5000', '10000']
                      ).map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => setAmountInput(preset)}
                          className="min-h-[36px] rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-mono-num font-semibold text-slate-800 cursor-pointer"
                        >
                          ₦{Number(preset).toLocaleString()}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Optional description */}
                {(activeModal === 'transfer' || activeModal === 'withdrawal') && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Transaction Description (Optional)
                    </label>
                    <input
                      type="text"
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      maxLength={200}
                      placeholder="e.g. Lunch split, house upkeep"
                      className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm"
                    />
                  </div>
                )}

                {activeModal === 'transfer' && (
                  <label className="flex items-center gap-2.5 text-xs text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={notifyInChat}
                      onChange={(e) => setNotifyInChat(e.target.checked)}
                      className="w-4 h-4 accent-emerald-600 rounded"
                    />
                    <span>Also drop payment receipt card in private chat</span>
                  </label>
                )}

                {/* Wallet PIN or Biometric confirmation for all outgoing transactions */}
                {activeModal !== 'topup' &&
                  (activeModal !== 'airtime' || airtimeConfirmStep) && (
                    <div className="space-y-3">
                      {hasBiometricEnrolled && (
                        <button
                          type="button"
                          disabled={
                            submitting ||
                            biometricBusy ||
                            (activeModal === 'transfer' && !confirmedRecipient)
                          }
                          onClick={() => void handleBiometricActionConfirm()}
                          className="w-full min-h-[48px] rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
                        >
                          {biometricBusy ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Fingerprint className="w-5 h-5 text-emerald-400" />
                          )}
                          <span>
                            {biometricBusy
                              ? 'Confirming Fingerprint / Face ID...'
                              : 'Confirm with Fingerprint / Face ID'}
                          </span>
                        </button>
                      )}

                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                          {hasBiometricEnrolled
                            ? 'Or Enter 4-Digit Wallet PIN'
                            : 'Confirm with 4-Digit Wallet PIN (different from Login Password)'}
                        </label>
                        <input
                          type="password"
                          inputMode="numeric"
                          pattern="\d{4}"
                          maxLength={4}
                          required={!hasBiometricEnrolled}
                          value={pinInput}
                          onChange={(e) =>
                            setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))
                          }
                          placeholder="••••"
                          className="w-full min-h-[48px] px-4 rounded-xl border border-slate-200 bg-slate-50 font-mono-num text-xl tracking-[0.4em] text-center"
                        />
                      </div>
                    </div>
                  )}

                {actionError && (
                  <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 space-y-2">
                    <p>{actionError}</p>
                    {activeModal === 'withdrawal' &&
                      providerStatus?.paystackMode === 'test' &&
                      /001|test mode|daily limit/i.test(actionError) && (
                        <button
                          type="button"
                          onClick={() => {
                            const testBank = bankOptions.find((b) => b.code === '001');
                            setWithdrawBankCode('001');
                            setWithdrawBank(testBank?.name || 'Paystack Test Bank (001)');
                            setVerifiedBankHolder(null);
                            setActionError(null);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-slate-900 text-white font-semibold text-[11px] cursor-pointer hover:bg-slate-800"
                        >
                          Switch to Paystack Test Bank (001)
                        </button>
                      )}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={
                    submitting ||
                    biometricBusy ||
                    (activeModal !== 'topup' && !settings.pinSet && !hasBiometricEnrolled) ||
                    (activeModal === 'transfer' && !confirmedRecipient) ||
                    (activeModal === 'withdrawal' &&
                      (withdrawAccount.length !== 10 ||
                        resolvingBankAccount ||
                        (providerStatus?.paystackMode === 'live' && !verifiedBankHolder)))
                  }
                  className="w-full min-h-[48px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60 transition-colors"
                >
                  {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
                  <span>
                    {submitting
                      ? activeModal === 'topup'
                        ? 'Initializing Paystack...'
                        : 'Verifying & Processing...'
                      : activeModal === 'topup'
                      ? `Continue with Paystack (${formatCurrency(Number(amountInput) || 0)})`
                      : activeModal === 'airtime' && !airtimeConfirmStep
                      ? 'Review Number & Continue'
                      : activeModal === 'data'
                      ? `Pay with PIN · ${formatCurrency(
                          DATA_PLANS.find((p) => p.id === selectedPlanId)?.price || 0
                        )}`
                      : activeModal === 'cable_tv'
                      ? `Pay with PIN · ${formatCurrency(
                          CABLE_PACKAGES.find((p) => p.id === selectedCableId)?.price || 0
                        )}`
                      : `Confirm with PIN · ${formatCurrency(Number(amountInput) || 0)}`}
                  </span>
                </button>

                {/* Manual reference verification option in Add Money modal */}
                {activeModal === 'topup' && (
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <p className="text-[11px] font-semibold text-slate-600">
                      Already paid on Paystack? Verify a reference:
                    </p>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={manualVerifyRef}
                        onChange={(e) => setManualVerifyRef(e.target.value)}
                        placeholder="JNPS_..."
                        className="flex-1 min-h-[40px] px-3 rounded-xl border border-slate-200 bg-slate-50 font-mono text-xs"
                      />
                      <button
                        type="button"
                        disabled={verifyingPaystack || !manualVerifyRef.trim()}
                        onClick={() => void handleVerifyPaystackRef(manualVerifyRef)}
                        className="min-h-[40px] px-3.5 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer disabled:opacity-60 shrink-0"
                      >
                        {verifyingPaystack ? 'Checking...' : 'Verify'}
                      </button>
                    </div>
                  </div>
                )}
              </form>
            )}
          </div>
        </div>
      )}

      {/* Full Transaction Receipt Sheet */}
      {(selectedTx || completedReceipt) && (
        <ReceiptModal
          tx={selectedTx}
          receipt={completedReceipt}
          copiedId={copiedId}
          onCopy={copyText}
          onClose={() => {
            setSelectedTx(null);
            setCompletedReceipt(null);
          }}
        />
      )}

      {/* QR Code Payment Card & Scanner */}
      <QrPaymentModal
        open={qrModalOpen}
        initialMode={qrModalMode}
        profile={currentUser}
        isPro={isPro}
        onClose={() => setQrModalOpen(false)}
        onScanResult={handleQrScanResult}
        onOpenPro={onOpenPro}
      />
    </div>
  );
}

function WalletGridButton({
  icon: Icon,
  label,
  iconClass,
  onClick,
}: {
  icon: typeof Plus;
  label: string;
  iconClass: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="min-h-[76px] rounded-2xl hover:bg-slate-50 active:scale-[0.98] flex flex-col items-center justify-center gap-2 p-2 transition-all cursor-pointer"
    >
      <div className={`w-11 h-11 rounded-2xl flex items-center justify-center ${iconClass}`}>
        <Icon className="w-5 h-5" />
      </div>
      <span className="text-xs font-semibold text-slate-800 whitespace-nowrap">{label}</span>
    </button>
  );
}

function ReceiptModal({
  tx,
  receipt,
  copiedId,
  onCopy,
  onClose,
}: {
  tx: WalletTransaction | null;
  receipt: WalletReceiptResult | null;
  copiedId: string | null;
  onCopy: (label: string, text: string) => Promise<void>;
  onClose: () => void;
}) {
  const amount = tx ? tx.amount : receipt?.amount || 0;
  const title = tx ? tx.title : receipt?.title || '';
  const typeLabel: TransactionType = tx ? tx.type : receipt?.type || 'transfer';
  const status: TransactionStatus = tx ? tx.status || 'completed' : receipt?.status || 'completed';
  const meta = STATUS_META[status] || STATUS_META.completed;
  const provider = tx?.provider || receipt?.provider || 'JN Wallet';
  const reference = tx?.reference || receipt?.reference || tx?.id || receipt?.id || '';
  const targetIdentifier = tx?.targetIdentifier || receipt?.targetIdentifier || '';
  const packageName = tx?.packageName || receipt?.packageName || '';
  const tokenCode = tx?.tokenCode || receipt?.tokenCode || '';
  const note = tx?.note || receipt?.note || '';
  const counterpartyName = tx?.counterpartyName || receipt?.counterpartyName || '';

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center">
      <div className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-3xl p-6 shadow-xl pb-safe max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <span className="text-xs font-semibold text-slate-600">Transaction Receipt</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close receipt"
            className="min-h-[44px] min-w-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="text-center py-4 border-b border-slate-100">
          <p className="font-mono-num text-3xl font-bold text-slate-900">
            {formatCurrency(amount)}
          </p>
          <p className="text-sm font-semibold text-slate-800 mt-1">{title}</p>
          <p className={`text-xs font-medium mt-1 ${meta.colorClass}`}>
            {meta.label}
            {status !== 'completed' ? ' · Wallet Balance Unchanged' : ' · Verified'}
          </p>
        </div>

        {tokenCode && (
          <div className="mt-4 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-center">
            <p className="text-[11px] font-semibold text-amber-800">
              Prepaid Electricity Meter Token
            </p>
            <button
              type="button"
              onClick={() => void onCopy('meter_token', tokenCode)}
              className="mt-1 inline-flex items-center gap-2 font-mono-num text-base font-bold text-slate-900 cursor-pointer"
            >
              <span>{tokenCode}</span>
              {copiedId === 'meter_token' ? (
                <Check className="w-4 h-4 text-emerald-700" />
              ) : (
                <Copy className="w-4 h-4 text-slate-500" />
              )}
            </button>
          </div>
        )}

        <div className="py-4 space-y-2.5 text-xs">
          <div className="flex justify-between gap-4">
            <span className="text-slate-500">Provider</span>
            <span className="font-semibold text-slate-900 text-right">{provider}</span>
          </div>
          {counterpartyName && (
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Counterparty</span>
              <span className="font-semibold text-slate-900 text-right">{counterpartyName}</span>
            </div>
          )}
          <div className="flex justify-between gap-4">
            <span className="text-slate-500">Category</span>
            <span className="font-semibold text-slate-900 capitalize">
              {typeLabel.replace('_', ' ')}
            </span>
          </div>
          {targetIdentifier && (
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Target</span>
              <span className="font-mono-num text-slate-900 text-right">{targetIdentifier}</span>
            </div>
          )}
          {packageName && (
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Package</span>
              <span className="font-medium text-slate-800 text-right">{packageName}</span>
            </div>
          )}
          {note && (
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Details</span>
              <span className="font-medium text-slate-800 text-right">{note}</span>
            </div>
          )}
          <div className="flex justify-between gap-4">
            <span className="text-slate-500">Reference</span>
            <button
              type="button"
              onClick={() => void onCopy('tx_ref', reference)}
              className="font-mono text-slate-700 truncate max-w-[190px] inline-flex items-center gap-1 cursor-pointer"
            >
              <span className="truncate">{reference}</span>
              <Copy className="w-3 h-3 shrink-0" />
            </button>
          </div>
          {tx?.createdAt && (
            <div className="flex justify-between gap-4">
              <span className="text-slate-500">Date</span>
              <span className="text-slate-700">
                {tx.createdAt.toDate?.().toLocaleString('en-NG') || 'Just now'}
              </span>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full min-h-[44px] rounded-2xl bg-slate-900 text-white text-sm font-semibold cursor-pointer"
        >
          Done
        </button>
      </div>
    </div>
  );
}
