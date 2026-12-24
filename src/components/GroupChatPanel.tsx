import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Crown,
  Loader2,
  Plus,
  ReceiptText,
  Send,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import type { AjoCircle, GroupBillSplit, GroupChat, GroupMessage, PublicProfile } from '../types';
import { formatRelativeTime } from '../lib/validation';
import { AjoAndSplitPanel } from './AjoAndSplitPanel';
import { Avatar } from './Avatar';
import { ProBadge } from './ProBadge';

interface GroupChatPanelProps {
  currentUser: PublicProfile;
  profiles: PublicProfile[];
  groups: GroupChat[];
  activeGroupId: string | null;
  messages: GroupMessage[];
  proUids?: Set<string>;
  isPro: boolean;
  maxGroupMembers: number;
  maxGroupsCreated: number;
  onSelectGroup: (groupId: string | null) => void;
  onCreateGroup: (input: { name: string; description: string; memberUids: string[] }) => Promise<string>;
  onSendMessage: (group: GroupChat, text: string) => Promise<void>;
  onCreatePoll: (group: GroupChat, question: string, options: string[]) => Promise<void>;
  onVotePoll: (groupId: string, msg: GroupMessage, optionIndex: number) => Promise<void>;
  onAddMember: (group: GroupChat, memberUid: string) => Promise<void>;
  onOpenPro: () => void;
  ajoCircles?: AjoCircle[];
  billSplits?: GroupBillSplit[];
  pinSet?: boolean;
  hasBiometric?: boolean;
  onVerifyBiometric?: () => Promise<string | null>;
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

export function GroupChatPanel({
  currentUser,
  profiles,
  groups,
  activeGroupId,
  messages,
  proUids,
  isPro,
  maxGroupMembers,
  maxGroupsCreated,
  onSelectGroup,
  onCreateGroup,
  onSendMessage,
  onCreatePoll,
  onVotePoll,
  onAddMember,
  onOpenPro,
  ajoCircles = [],
  billSplits = [],
  pinSet = false,
  hasBiometric = false,
  onVerifyBiometric,
  onCreateBillSplit,
  onPayBillSplitShare,
  onCreateAjoCircle,
  onContributeAjoRound,
}: GroupChatPanelProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [groupName, setGroupName] = useState('');
  const [groupDesc, setGroupDesc] = useState('');
  const [selectedMembers, setSelectedMembers] = useState<string[]>([]);
  const [createErr, setCreateErr] = useState<string | null>(null);
  const [draftText, setDraftText] = useState('');
  const [showPollComposer, setShowPollComposer] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState<string[]>(['', '']);
  const [showAddMember, setShowAddMember] = useState(false);
  const [ajoMode, setAjoMode] = useState<'ajo' | 'split' | null>(null);

  const activeGroup = useMemo(
    () => groups.find((g) => g.id === activeGroupId) || null,
    [groups, activeGroupId]
  );

  const otherProfiles = useMemo(
    () => profiles.filter((p) => p.uid !== currentUser.uid),
    [profiles, currentUser.uid]
  );

  const createdCount = useMemo(
    () => groups.filter((g) => g.creatorUid === currentUser.uid).length,
    [groups, currentUser.uid]
  );

  const [creating, setCreating] = useState(false);
  const [sendingMsg, setSendingMsg] = useState(false);
  const [chatErr, setChatErr] = useState<string | null>(null);
  const [addingMemberUid, setAddingMemberUid] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeGroupId, messages.length]);

  const handleOpenCreate = () => {
    setCreateErr(null);
    setShowCreate(true);
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (groupName.trim().length < 2) {
      setCreateErr('Enter a group name (at least 2 characters).');
      return;
    }
    setCreateErr(null);
    setCreating(true);
    try {
      await onCreateGroup({
        name: groupName.trim(),
        description: groupDesc.trim(),
        memberUids: selectedMembers,
      });
      setGroupName('');
      setGroupDesc('');
      setSelectedMembers([]);
      setShowCreate(false);
    } catch (err) {
      setCreateErr(err instanceof Error ? err.message : 'Could not create group.');
    } finally {
      setCreating(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup || !draftText.trim() || sendingMsg) return;
    const text = draftText;
    setDraftText('');
    setChatErr(null);
    setSendingMsg(true);
    try {
      await onSendMessage(activeGroup, text);
    } catch (err) {
      setDraftText(text);
      setChatErr(err instanceof Error ? err.message : 'Could not send message.');
    } finally {
      setSendingMsg(false);
    }
  };

  const handleCreatePollSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeGroup) return;
    setChatErr(null);
    try {
      await onCreatePoll(activeGroup, pollQuestion, pollOptions);
      setPollQuestion('');
      setPollOptions(['', '']);
      setShowPollComposer(false);
    } catch (err) {
      setChatErr(err instanceof Error ? err.message : 'Could not create poll.');
    }
  };

  if (activeGroup) {
    const nonMembers = otherProfiles.filter((p) => !activeGroup.memberUids.includes(p.uid));

    return (
      <div className="flex flex-col h-[560px]">
        <div className="p-3 border-b border-slate-100 flex items-center justify-between gap-2 bg-white">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => onSelectGroup(null)}
              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0 font-bold text-sm">
              {activeGroup.name.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <p className="font-display font-bold text-sm text-slate-900 truncate">
                {activeGroup.name}
              </p>
              <p className="text-[11px] text-slate-500">
                {activeGroup.memberUids.length} members
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            {onCreateBillSplit && onPayBillSplitShare && onCreateAjoCircle && onContributeAjoRound && (
              <>
                <button
                  type="button"
                  onClick={() => setAjoMode((curr) => (curr === 'split' ? null : 'split'))}
                  title="Split Bill"
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    ajoMode === 'split'
                      ? 'bg-slate-900 text-white'
                      : 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                  }`}
                >
                  <ReceiptText className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Split</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAjoMode((curr) => (curr === 'ajo' ? null : 'ajo'))}
                  title="Ajo Savings Circle"
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    ajoMode === 'ajo'
                      ? 'bg-emerald-600 text-white'
                      : 'bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Ajo</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                if (!isPro) {
                  onOpenPro();
                  return;
                }
                setShowPollComposer((v) => !v);
              }}
              title={isPro ? 'Create Poll' : 'JN Pro: Create Poll'}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-xs font-semibold cursor-pointer"
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Poll</span>
              {!isPro && <Crown className="w-3 h-3 text-amber-500" />}
            </button>
            {nonMembers.length > 0 && (
              <button
                type="button"
                onClick={() => setShowAddMember((v) => !v)}
                className="p-1.5 rounded-lg bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                title="Add member"
              >
                <UserPlus className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {ajoMode && onCreateBillSplit && onPayBillSplitShare && onCreateAjoCircle && onContributeAjoRound && (
          <div className="p-3 bg-slate-50 border-b border-slate-200 max-h-[340px] overflow-y-auto">
            <AjoAndSplitPanel
              currentUser={currentUser}
              profiles={profiles}
              groupId={activeGroup.id}
              groupName={activeGroup.name}
              groupMembers={activeGroup.memberUids.map((uid) => {
                const p = profiles.find((pr) => pr.uid === uid);
                return {
                  uid,
                  name: p?.displayName || (uid === currentUser.uid ? currentUser.displayName : 'Member'),
                  handle: p?.handle || (uid === currentUser.uid ? currentUser.handle : 'member'),
                  avatarUrl: p?.avatarUrl || '',
                };
              })}
              ajoCircles={ajoCircles}
              billSplits={billSplits}
              pinSet={pinSet}
              hasBiometric={hasBiometric}
              onVerifyBiometric={onVerifyBiometric}
              onCreateBillSplit={onCreateBillSplit}
              onPayBillSplitShare={onPayBillSplitShare}
              onCreateAjoCircle={onCreateAjoCircle}
              onContributeAjoRound={onContributeAjoRound}
              defaultMode={ajoMode}
              compact
              onClose={() => setAjoMode(null)}
            />
          </div>
        )}

        {showAddMember && (
          <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2 overflow-x-auto no-scrollbar">
            {nonMembers.map((p) => (
              <button
                key={p.uid}
                type="button"
                disabled={addingMemberUid === p.uid}
                onClick={async () => {
                  setChatErr(null);
                  setAddingMemberUid(p.uid);
                  try {
                    await onAddMember(activeGroup, p.uid);
                  } catch (err) {
                    setChatErr(err instanceof Error ? err.message : 'Could not add member.');
                  } finally {
                    setAddingMemberUid(null);
                  }
                }}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:border-emerald-400 shrink-0 cursor-pointer disabled:opacity-60"
              >
                {addingMemberUid === p.uid ? (
                  <Loader2 className="w-3 h-3 animate-spin text-emerald-600" />
                ) : (
                  <Plus className="w-3 h-3 text-emerald-600" />
                )}
                <span>{p.displayName}</span>
              </button>
            ))}
          </div>
        )}

        {showPollComposer && (
          <form onSubmit={handleCreatePollSubmit} className="p-3 bg-indigo-50/70 border-b border-indigo-100 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-indigo-900">New Group Poll</p>
              <button type="button" onClick={() => setShowPollComposer(false)} className="text-indigo-500 cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              placeholder="Ask the group a question..."
              className="w-full px-3 py-2 rounded-lg bg-white text-xs border border-indigo-200 focus:outline-none focus:ring-2 focus:ring-indigo-400"
            />
            {pollOptions.map((opt, idx) => (
              <input
                key={idx}
                type="text"
                value={opt}
                onChange={(e) => {
                  const next = [...pollOptions];
                  next[idx] = e.target.value;
                  setPollOptions(next);
                }}
                placeholder={`Option ${idx + 1}`}
                className="w-full px-3 py-1.5 rounded-lg bg-white text-xs border border-indigo-200 focus:outline-none focus:ring-2 focus:ring-indigo-400"
              />
            ))}
            <div className="flex items-center justify-between gap-2">
              {pollOptions.length < 5 ? (
                <button
                  type="button"
                  onClick={() => setPollOptions((o) => [...o, ''])}
                  className="text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
                >
                  + Add option
                </button>
              ) : <span />}
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 cursor-pointer"
              >
                Post Poll
              </button>
            </div>
          </form>
        )}

        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/70">
          {messages.length === 0 ? (
            <p className="text-center text-xs text-slate-400 py-10">
              Start chatting or post a live poll!
            </p>
          ) : (
            messages.map((m) => {
              const mine = m.senderUid === currentUser.uid;
              if (m.messageType === 'poll' && m.pollOptions && m.pollOptions.length > 0) {
                const votesMap = m.pollVotes || {};
                const voteValues = Object.values(votesMap);
                const totalVotes = voteValues.length;
                const myChoice = votesMap[currentUser.uid];
                return (
                  <div key={m.id} className="bg-white rounded-2xl border border-indigo-100 shadow-sm p-3.5 max-w-sm mx-auto w-full">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mb-1.5">
                      <BarChart3 className="w-3.5 h-3.5 text-indigo-600" />
                      <span className="font-semibold text-slate-700">{m.senderName}</span>
                      <span>· Poll · {totalVotes} vote{totalVotes === 1 ? '' : 's'}</span>
                    </div>
                    <p className="font-display font-bold text-sm text-slate-900 mb-2.5">
                      {m.pollQuestion || m.text}
                    </p>
                    <div className="space-y-1.5">
                      {m.pollOptions.map((opt, idx) => {
                        const count = voteValues.filter((v) => v === idx).length;
                        const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                        const picked = myChoice === idx;
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => void onVotePoll(activeGroup.id, m, idx)}
                            className={`relative w-full text-left px-3 py-2 rounded-xl overflow-hidden border text-xs font-semibold transition-all cursor-pointer ${
                              picked ? 'border-indigo-500 text-indigo-900' : 'border-slate-200 text-slate-800 hover:border-indigo-300'
                            }`}
                          >
                            <div
                              className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                                picked ? 'bg-indigo-100' : 'bg-slate-100'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                            <div className="relative flex items-center justify-between gap-2">
                              <span>{opt}</span>
                              <span className="font-mono-num text-[11px] opacity-80">{pct}%</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              }

              return (
                <div key={m.id} className={`flex items-end gap-2 ${mine ? 'flex-row-reverse' : ''}`}>
                  {!mine && <Avatar src={m.senderAvatar} name={m.senderName} size="sm" />}
                  <div
                    className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-sm shadow-sm ${
                      mine ? 'bg-emerald-600 text-white' : 'bg-white text-slate-800 border border-slate-100'
                    }`}
                  >
                    {!mine && (
                      <div className="flex items-center gap-1 mb-0.5">
                        <span className="text-[11px] font-bold text-slate-600">{m.senderName}</span>
                        <ProBadge uid={m.senderUid} proUids={proUids} size="xs" />
                      </div>
                    )}
                    <p className="whitespace-pre-wrap break-words">{m.text}</p>
                    <p className={`text-[10px] mt-1 ${mine ? 'text-emerald-100' : 'text-slate-400'}`}>
                      {formatRelativeTime(m.createdAt)}
                    </p>
                  </div>
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {chatErr && (
          <div className="px-3 py-2 bg-rose-50 border-t border-rose-200 text-xs text-rose-700 flex items-center justify-between gap-2">
            <span>{chatErr}</span>
            <button type="button" onClick={() => setChatErr(null)} className="text-rose-500 cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        <form onSubmit={handleSend} className="p-3 bg-white border-t border-slate-100 flex items-center gap-2">
          <input
            type="text"
            value={draftText}
            onChange={(e) => setDraftText(e.target.value)}
            placeholder={`Message ${activeGroup.name}...`}
            className="flex-1 px-4 py-2.5 rounded-xl bg-slate-100 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white"
          />
          <button
            type="submit"
            disabled={sendingMsg || !draftText.trim()}
            className="p-2.5 rounded-xl bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 cursor-pointer"
          >
            {sendingMsg ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h3 className="font-display font-bold text-sm text-slate-900">Group Chats</h3>
          <p className="text-[11px] text-slate-500">
            1 to unlimited members · Create as many groups as you need
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenCreate}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>New Group</span>
        </button>
      </div>

      {showCreate && (
        <form onSubmit={handleCreateSubmit} className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold text-slate-900">Create Group Chat</h4>
            <button type="button" onClick={() => setShowCreate(false)} className="text-slate-400 cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>
          <input
            type="text"
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder="Group name (e.g. Lagos Founders)"
            className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <input
            type="text"
            value={groupDesc}
            onChange={(e) => setGroupDesc(e.target.value)}
            placeholder="Short description (optional)"
            className="w-full px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />
          <div>
            <p className="text-[11px] font-semibold text-slate-600 mb-1.5">
              Add friends (optional — {selectedMembers.length + 1} member{selectedMembers.length === 0 ? '' : 's'} including you)
            </p>
            <div className="max-h-40 overflow-y-auto flex flex-wrap gap-1.5">
              {otherProfiles.map((p) => {
                const picked = selectedMembers.includes(p.uid);
                return (
                  <button
                    key={p.uid}
                    type="button"
                    onClick={() =>
                      setSelectedMembers((curr) =>
                        curr.includes(p.uid) ? curr.filter((u) => u !== p.uid) : [...curr, p.uid]
                      )
                    }
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-semibold border cursor-pointer ${
                      picked
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    <span>{p.displayName}</span>
                  </button>
                );
              })}
              {otherProfiles.length === 0 && (
                <p className="text-xs text-slate-500">You can create the group now and invite friends anytime.</p>
              )}
            </div>
          </div>
          {createErr && (
            <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              {createErr}
            </p>
          )}
          <button
            type="submit"
            disabled={creating}
            className="w-full py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer flex items-center justify-center gap-2 disabled:opacity-60"
          >
            {creating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{creating ? 'Creating Group...' : 'Create Group'}</span>
          </button>
        </form>
      )}

      {groups.length === 0 ? (
        <div className="py-10 text-center">
          <Users className="w-8 h-8 text-slate-300 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-600">No group chats yet</p>
          <p className="text-xs text-slate-400 mt-0.5">
            Create a group with friends to chat and run interactive polls.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 overflow-hidden bg-white">
          {groups.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => onSelectGroup(g.id)}
              className="w-full flex items-center gap-3 p-3.5 text-left hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <div className="w-11 h-11 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-display font-bold text-sm shrink-0">
                {g.name.slice(0, 2).toUpperCase()}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-display font-bold text-sm text-slate-900 truncate">{g.name}</p>
                  <span className="text-[11px] text-slate-400 shrink-0">
                    {formatRelativeTime(g.updatedAt)}
                  </span>
                </div>
                <p className="text-xs text-slate-500 truncate mt-0.5">
                  {g.lastSenderName}: {g.lastMessage}
                </p>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
