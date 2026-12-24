import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Fingerprint,
  Loader2,
  Plus,
  ReceiptText,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import type { AjoCircle, GroupBillSplit, PublicProfile } from '../types';
import { Avatar } from './Avatar';

interface MemberOption {
  uid: string;
  name: string;
  handle: string;
  avatarUrl?: string;
}

interface AjoAndSplitPanelProps {
  currentUser: PublicProfile;
  profiles: PublicProfile[];
  groupId?: string;
  groupName?: string;
  groupMembers?: MemberOption[];
  ajoCircles: AjoCircle[];
  billSplits: GroupBillSplit[];
  pinSet: boolean;
  hasBiometric: boolean;
  onVerifyBiometric?: () => Promise<string | null>;
  onCreateBillSplit: (input: {
    groupId?: string;
    groupName?: string;
    title: string;
    totalNgn: number;
    members: Array<{ uid: string; name: string; handle: string }>;
  }) => Promise<GroupBillSplit>;
  onPayBillSplitShare: (input: {
    split: GroupBillSplit;
    shareNgn: number;
    creatorProfile: PublicProfile;
    pin?: string;
    biometricToken?: string;
  }) => Promise<void>;
  onCreateAjoCircle: (input: {
    groupId?: string;
    groupName?: string;
    name: string;
    contributionNgn: number;
    frequency: 'Daily' | 'Weekly' | 'Monthly';
    members: MemberOption[];
  }) => Promise<AjoCircle>;
  onContributeAjoRound: (input: {
    circle: AjoCircle;
    recipientProfile: PublicProfile;
    pin?: string;
    biometricToken?: string;
  }) => Promise<void>;
  defaultMode?: 'ajo' | 'split';
  compact?: boolean;
  onClose?: () => void;
}

export function AjoAndSplitPanel({
  currentUser,
  profiles,
  groupId,
  groupName,
  groupMembers,
  ajoCircles,
  billSplits,
  pinSet,
  hasBiometric,
  onVerifyBiometric,
  onCreateBillSplit,
  onPayBillSplitShare,
  onCreateAjoCircle,
  onContributeAjoRound,
  defaultMode = 'ajo',
  compact = false,
  onClose,
}: AjoAndSplitPanelProps) {
  const [mode, setMode] = useState<'ajo' | 'split'>(defaultMode);
  const [showCreate, setShowCreate] = useState(false);

  // Split form state
  const [splitTitle, setSplitTitle] = useState('');
  const [splitTotal, setSplitTotal] = useState('');
  const [selectedSplitUids, setSelectedSplitUids] = useState<string[]>([]);

  // Ajo form state
  const [ajoName, setAjoName] = useState('');
  const [ajoAmount, setAjoAmount] = useState('');
  const [ajoFreq, setAjoFreq] = useState<'Daily' | 'Weekly' | 'Monthly'>('Weekly');
  const [selectedAjoUids, setSelectedAjoUids] = useState<string[]>([]);

  // Payment prompt state
  const [payModal, setPayModal] = useState<
    | { kind: 'split'; split: GroupBillSplit; amountNgn: number; recipient: PublicProfile }
    | { kind: 'ajo'; circle: AjoCircle; amountNgn: number; recipient: PublicProfile }
    | null
  >(null);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [localSuccess, setLocalSuccess] = useState<string | null>(null);

  const memberPool: MemberOption[] = useMemo(() => {
    if (groupMembers && groupMembers.length > 0) {
      return groupMembers.filter((m) => m.uid !== currentUser.uid);
    }
    return profiles
      .filter((p) => p.uid !== currentUser.uid)
      .slice(0, 30)
      .map((p) => ({
        uid: p.uid,
        name: p.displayName,
        handle: p.handle,
        avatarUrl: p.avatarUrl,
      }));
  }, [groupMembers, profiles, currentUser.uid]);

  const scopedSplits = useMemo(
    () => (groupId ? billSplits.filter((s) => s.groupId === groupId) : billSplits),
    [billSplits, groupId]
  );

  const scopedCircles = useMemo(
    () => (groupId ? ajoCircles.filter((c) => c.groupId === groupId) : ajoCircles),
    [ajoCircles, groupId]
  );

  const resolveProfile = (uid: string, fallbackName: string, fallbackHandle: string, fallbackAvatar?: string): PublicProfile => {
    const found = profiles.find((p) => p.uid === uid);
    if (found) return found;
    return {
      uid,
      displayName: fallbackName || 'JN Member',
      handle: fallbackHandle || 'member',
      bio: '',
      avatarUrl: fallbackAvatar || '',
      location: '',
      isPublic: true,
      postsCount: 0,
      followersCount: 0,
      followingCount: 0,
      createdAt: currentUser.createdAt,
      updatedAt: currentUser.updatedAt,
    };
  };

  const toggleUid = (list: string[], setList: React.Dispatch<React.SetStateAction<string[]>>, uid: string) => {
    setList((prev) => (prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]));
  };

  const handleCreateSplit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setLocalSuccess(null);
    const totalNgn = Math.floor(Number(splitTotal.replace(/[^0-9]/g, '')));
    if (splitTitle.trim().length < 2) {
      setLocalError('Enter a bill title (e.g. Friday Dinner).');
      return;
    }
    if (!Number.isFinite(totalNgn) || totalNgn < 200) {
      setLocalError('Total bill must be at least ₦200.');
      return;
    }
    const chosen = memberPool.filter((m) => selectedSplitUids.includes(m.uid));
    if (chosen.length === 0) {
      setLocalError('Select at least 1 friend to split with.');
      return;
    }
    setBusy(true);
    try {
      const members = [
        { uid: currentUser.uid, name: currentUser.displayName, handle: currentUser.handle },
        ...chosen.map((m) => ({ uid: m.uid, name: m.name, handle: m.handle })),
      ];
      await onCreateBillSplit({
        groupId,
        groupName,
        title: splitTitle.trim(),
        totalNgn,
        members,
      });
      setSplitTitle('');
      setSplitTotal('');
      setSelectedSplitUids([]);
      setShowCreate(false);
      setLocalSuccess('Split bill created!');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to create split bill.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateAjo = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setLocalSuccess(null);
    const contributionNgn = Math.floor(Number(ajoAmount.replace(/[^0-9]/g, '')));
    if (ajoName.trim().length < 2) {
      setLocalError('Give your Ajo savings circle a name.');
      return;
    }
    if (!Number.isFinite(contributionNgn) || contributionNgn < 500) {
      setLocalError('Contribution must be at least ₦500 per round.');
      return;
    }
    const chosen = memberPool.filter((m) => selectedAjoUids.includes(m.uid));
    if (chosen.length === 0) {
      setLocalError('Add at least 1 member to your Ajo circle.');
      return;
    }
    setBusy(true);
    try {
      const members: MemberOption[] = [
        {
          uid: currentUser.uid,
          name: currentUser.displayName,
          handle: currentUser.handle,
          avatarUrl: currentUser.avatarUrl,
        },
        ...chosen,
      ];
      await onCreateAjoCircle({
        groupId,
        groupName,
        name: ajoName.trim(),
        contributionNgn,
        frequency: ajoFreq,
        members,
      });
      setAjoName('');
      setAjoAmount('');
      setSelectedAjoUids([]);
      setShowCreate(false);
      setLocalSuccess('Ajo savings circle launched!');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to create Ajo circle.');
    } finally {
      setBusy(false);
    }
  };

  const executePayment = async (biometricToken?: string) => {
    if (!payModal) return;
    if (!biometricToken && pinSet && pin.trim().length !== 4) {
      setLocalError('Enter your 4-digit Wallet PIN or use Biometric.');
      return;
    }
    setLocalError(null);
    setBusy(true);
    try {
      if (payModal.kind === 'split') {
        await onPayBillSplitShare({
          split: payModal.split,
          shareNgn: payModal.amountNgn,
          creatorProfile: payModal.recipient,
          pin: !biometricToken ? pin.trim() : undefined,
          biometricToken,
        });
        setLocalSuccess('Your split bill share is marked paid!');
      } else {
        await onContributeAjoRound({
          circle: payModal.circle,
          recipientProfile: payModal.recipient,
          pin: !biometricToken ? pin.trim() : undefined,
          biometricToken,
        });
        setLocalSuccess(`Contributed ₦${payModal.amountNgn.toLocaleString()} to ${payModal.circle.name}!`);
      }
      setPayModal(null);
      setPin('');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Wallet payment failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={`bg-white rounded-2xl border border-slate-200/85 overflow-hidden ${compact ? 'shadow-xs' : 'shadow-2xs'}`}>
      {/* Header */}
      <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-slate-50/70">
        <div className="min-w-0">
          <h3 className="font-display text-sm font-bold text-slate-900 truncate">
            {groupName ? `${groupName} · Ajo & Split` : 'Ajo Circles & Bill Splitting'}
          </h3>
          <p className="text-[11px] text-slate-500">
            Save together in rotating payouts or split expenses instantly
          </p>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => {
              setShowCreate((prev) => !prev);
              setLocalError(null);
            }}
            className="min-h-[36px] px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{showCreate ? 'Close' : mode === 'ajo' ? 'New Ajo' : 'Split Bill'}</span>
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close panel"
              className="min-h-[36px] min-w-[36px] rounded-xl bg-slate-200/70 hover:bg-slate-200 text-slate-700 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="p-4 space-y-3.5">
        {/* Tabs */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl">
          <button
            type="button"
            onClick={() => {
              setMode('ajo');
              setShowCreate(false);
              setLocalError(null);
            }}
            className={`min-h-[38px] rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              mode === 'ajo' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5 text-emerald-600" />
            <span>Ajo ({scopedCircles.length})</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('split');
              setShowCreate(false);
              setLocalError(null);
            }}
            className={`min-h-[38px] rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap ${
              mode === 'split' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ReceiptText className="w-3.5 h-3.5 text-amber-600" />
            <span>Bills ({scopedSplits.length})</span>
          </button>
        </div>

        {localError && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {localError}
          </div>
        )}
        {localSuccess && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{localSuccess}</span>
          </div>
        )}

        {/* Create Ajo Form */}
        {showCreate && mode === 'ajo' && (
          <form onSubmit={handleCreateAjo} className="p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/40 space-y-3">
            <input
              type="text"
              maxLength={60}
              value={ajoName}
              onChange={(e) => setAjoName(e.target.value)}
              placeholder="Circle name (e.g. Squad Rent Goal)"
              className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:border-emerald-600"
            />
            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                inputMode="numeric"
                value={ajoAmount}
                onChange={(e) => setAjoAmount(e.target.value.replace(/[^0-9]/g, '').slice(0, 7))}
                placeholder="₦ per round (min 500)"
                className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-emerald-600"
              />
              <select
                value={ajoFreq}
                onChange={(e) => setAjoFreq(e.target.value as 'Daily' | 'Weekly' | 'Monthly')}
                className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-slate-200 text-sm font-semibold text-slate-800 focus:outline-none focus:border-emerald-600"
              >
                <option value="Daily">Daily</option>
                <option value="Weekly">Weekly</option>
                <option value="Monthly">Monthly</option>
              </select>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-slate-600 mb-1.5">
                Select circle members ({selectedAjoUids.length} selected + you)
              </p>
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                {memberPool.map((m) => {
                  const active = selectedAjoUids.includes(m.uid);
                  return (
                    <button
                      key={m.uid}
                      type="button"
                      onClick={() => toggleUid(selectedAjoUids, setSelectedAjoUids, m.uid)}
                      className={`min-h-[34px] px-2.5 rounded-xl text-xs font-semibold border cursor-pointer flex items-center gap-1.5 ${
                        active
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-300'
                      }`}
                    >
                      <Avatar src={m.avatarUrl} name={m.name} size="xs" />
                      <span className="truncate max-w-[110px]">{m.name}</span>
                    </button>
                  );
                })}
                {memberPool.length === 0 && (
                  <p className="text-xs text-slate-500">No other members available yet.</p>
                )}
              </div>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Launch Ajo Circle</span>
            </button>
          </form>
        )}

        {/* Create Bill Split Form */}
        {showCreate && mode === 'split' && (
          <form onSubmit={handleCreateSplit} className="p-3.5 rounded-2xl border border-amber-200 bg-amber-50/40 space-y-3">
            <input
              type="text"
              maxLength={60}
              value={splitTitle}
              onChange={(e) => setSplitTitle(e.target.value)}
              placeholder="Expense (e.g. Fuel, Dinner, Concert)"
              className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:border-emerald-600"
            />
            <input
              type="text"
              inputMode="numeric"
              value={splitTotal}
              onChange={(e) => setSplitTotal(e.target.value.replace(/[^0-9]/g, '').slice(0, 8))}
              placeholder="Total bill in ₦ (auto-divided equally)"
              className="w-full min-h-[42px] px-3 rounded-xl bg-white border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-emerald-600"
            />
            <div>
              <p className="text-[11px] font-semibold text-slate-600 mb-1.5">
                Split with ({selectedSplitUids.length + 1} total)
                {Number(splitTotal) >= 200 && selectedSplitUids.length > 0 && (
                  <span className="text-emerald-700 font-mono-num ml-1">
                    · ₦{Math.ceil(Number(splitTotal) / (selectedSplitUids.length + 1)).toLocaleString()} each
                  </span>
                )}
              </p>
              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                {memberPool.map((m) => {
                  const active = selectedSplitUids.includes(m.uid);
                  return (
                    <button
                      key={m.uid}
                      type="button"
                      onClick={() => toggleUid(selectedSplitUids, setSelectedSplitUids, m.uid)}
                      className={`min-h-[34px] px-2.5 rounded-xl text-xs font-semibold border cursor-pointer flex items-center gap-1.5 ${
                        active
                          ? 'bg-slate-900 border-slate-900 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:border-slate-400'
                      }`}
                    >
                      <Avatar src={m.avatarUrl} name={m.name} size="xs" />
                      <span className="truncate max-w-[110px]">{m.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Create Split Bill</span>
            </button>
          </form>
        )}

        {/* Active Ajo Circles */}
        {mode === 'ajo' && (
          <div className="space-y-3">
            {scopedCircles.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-6">
                No Ajo savings circles yet. Start one with friends to rotate payouts!
              </p>
            ) : (
              scopedCircles.map((circle) => {
                const roundIdx = Math.max(0, (circle.currentRound - 1) % Math.max(1, circle.members.length));
                const recipientMember = circle.members[roundIdx] || circle.members[0];
                const isRecipientMe = recipientMember?.uid === currentUser.uid;
                const iPaid = circle.roundPaidUids.includes(currentUser.uid);
                const poolSize = circle.contributionNgn * Math.max(1, circle.members.length - 1);

                return (
                  <div
                    key={circle.id}
                    className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-display text-sm font-bold text-slate-900 truncate">
                          {circle.name}
                        </p>
                        <p className="text-[11px] text-slate-500 font-mono-num">
                          ₦{circle.contributionNgn.toLocaleString()} · {circle.frequency} · Round {circle.currentRound}/{circle.members.length}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-bold font-mono-num shrink-0">
                        Pool ₦{poolSize.toLocaleString()}
                      </span>
                    </div>

                    {recipientMember && (
                      <div className="p-2.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <Avatar src={recipientMember.avatarUrl} name={recipientMember.name} size="xs" />
                          <span className="truncate text-slate-700">
                            Round payout: <strong className="text-slate-900">{isRecipientMe ? 'You!' : recipientMember.name}</strong>
                          </span>
                        </div>
                        <span className="text-[11px] font-mono-num text-emerald-700 font-semibold shrink-0">
                          {circle.roundPaidUids.length}/{Math.max(1, circle.members.length - 1)} paid
                        </span>
                      </div>
                    )}

                    <div className="flex flex-wrap gap-1.5">
                      {circle.members.map((m) => {
                        const paid = circle.roundPaidUids.includes(m.uid);
                        const isCollector = m.uid === recipientMember?.uid;
                        return (
                          <span
                            key={m.uid}
                            className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                              isCollector
                                ? 'bg-amber-100 text-amber-900'
                                : paid
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-200/70 text-slate-600'
                            }`}
                          >
                            {isCollector ? '★ ' : paid ? '✓ ' : ''}
                            {m.name.split(' ')[0]}
                          </span>
                        );
                      })}
                    </div>

                    {!isRecipientMe && !iPaid && recipientMember && (
                      <button
                        type="button"
                        onClick={() => {
                          setLocalError(null);
                          setPin('');
                          setPayModal({
                            kind: 'ajo',
                            circle,
                            amountNgn: circle.contributionNgn,
                            recipient: resolveProfile(
                              recipientMember.uid,
                              recipientMember.name,
                              recipientMember.handle,
                              recipientMember.avatarUrl
                            ),
                          });
                        }}
                        className="w-full min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        <span className="font-mono-num">
                          Contribute ₦{circle.contributionNgn.toLocaleString()}
                        </span>
                      </button>
                    )}
                    {isRecipientMe && (
                      <p className="text-[11px] font-semibold text-amber-800 bg-amber-50 border border-amber-200/80 rounded-xl px-3 py-1.5 text-center">
                        It&apos;s your turn to receive this round&apos;s contributions!
                      </p>
                    )}
                    {!isRecipientMe && iPaid && (
                      <p className="text-[11px] font-semibold text-emerald-700 text-center py-1">
                        ✓ You&apos;ve contributed for Round {circle.currentRound}
                      </p>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* Active Split Bills */}
        {mode === 'split' && (
          <div className="space-y-3">
            {scopedSplits.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-6">
                No bill splits yet. Tap Split Bill to divide an expense automatically.
              </p>
            ) : (
              scopedSplits.map((split) => {
                const myShare = split.participants.find((p) => p.uid === currentUser.uid);
                const paidCount = split.participants.filter((p) => p.paid).length;
                return (
                  <div
                    key={split.id}
                    className="p-3.5 rounded-2xl border border-slate-200 bg-slate-50/60 space-y-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-display text-sm font-bold text-slate-900 truncate">
                          {split.title}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Created by {split.creatorUid === currentUser.uid ? 'you' : split.creatorName}
                        </p>
                      </div>
                      <div className="text-right shrink-0">
                        <p className="text-sm font-bold font-mono-num text-slate-900">
                          ₦{split.totalNgn.toLocaleString()}
                        </p>
                        <p className="text-[10px] text-emerald-700 font-semibold font-mono-num">
                          {paidCount}/{split.participants.length} settled
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1">
                      {split.participants.map((p) => (
                        <div
                          key={p.uid}
                          className="flex items-center justify-between text-xs px-2.5 py-1.5 rounded-lg bg-white border border-slate-100"
                        >
                          <span className="truncate font-medium text-slate-700">
                            {p.uid === currentUser.uid ? 'You' : p.name}
                          </span>
                          <span
                            className={`font-mono-num font-bold ${
                              p.paid ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            ₦{p.shareNgn.toLocaleString()} {p.paid ? '✓' : ''}
                          </span>
                        </div>
                      ))}
                    </div>

                    {myShare && !myShare.paid && split.creatorUid !== currentUser.uid && (
                      <button
                        type="button"
                        onClick={() => {
                          setLocalError(null);
                          setPin('');
                          setPayModal({
                            kind: 'split',
                            split,
                            amountNgn: myShare.shareNgn,
                            recipient: resolveProfile(split.creatorUid, split.creatorName, ''),
                          });
                        }}
                        className="w-full min-h-[40px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Wallet className="w-3.5 h-3.5" />
                        <span className="font-mono-num">
                          Pay My Share (₦{myShare.shareNgn.toLocaleString()})
                        </span>
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* PIN / Biometric Modal */}
      {payModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center"
          onClick={() => setPayModal(null)}
        >
          <div
            className="w-full sm:max-w-sm bg-white rounded-t-3xl sm:rounded-3xl p-5 space-y-4 shadow-2xl pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h4 className="font-display text-base font-bold text-slate-900">
                  {payModal.kind === 'ajo' ? 'Confirm Ajo Contribution' : 'Pay Split Bill Share'}
                </h4>
                <p className="text-xs text-slate-500">
                  Sending <strong className="font-mono-num text-slate-900">₦{payModal.amountNgn.toLocaleString()}</strong> to {payModal.recipient.displayName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPayModal(null)}
                className="min-h-[38px] min-w-[38px] rounded-full bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {pinSet && (
              <div className="flex gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="4-digit PIN"
                  className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-200 text-center tracking-[0.35em] font-mono-num focus:outline-none focus:border-emerald-600"
                />
                {hasBiometric && onVerifyBiometric && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      const token = await onVerifyBiometric();
                      if (token) await executePayment(token);
                    }}
                    className="min-h-[44px] px-3.5 rounded-xl bg-slate-900 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Fingerprint className="w-4 h-4" />
                    <span>Unlock</span>
                  </button>
                )}
              </div>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() => void executePayment()}
              className="w-full min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span className="font-mono-num">Send ₦{payModal.amountNgn.toLocaleString()}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
