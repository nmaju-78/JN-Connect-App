import React, { useMemo, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Loader2, MessageSquare, Search, Send } from 'lucide-react';
import { getConversationId, useConversationMessages } from '../hooks/useSocialData';
import { formatCurrency, formatRelativeTime } from '../lib/validation';
import type { Conversation, PublicProfile } from '../types';
import { Avatar } from './Avatar';

interface MessagesViewProps {
  currentUser: PublicProfile;
  profiles: PublicProfile[];
  conversations: Conversation[];
  selectedTarget: PublicProfile | null;
  onSelectTarget: (target: PublicProfile | null) => void;
  onSendMessage: (target: PublicProfile, text: string) => Promise<void>;
  onSendPaymentInChat: (target: PublicProfile) => void;
}

export function MessagesView({
  currentUser,
  profiles,
  conversations,
  selectedTarget,
  onSelectTarget,
  onSendMessage,
  onSendPaymentInChat,
}: MessagesViewProps) {
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const profileMap = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    profiles.forEach((p) => map.set(p.uid, p));
    return map;
  }, [profiles]);

  const activeConversationId = selectedTarget
    ? getConversationId(currentUser.uid, selectedTarget.uid)
    : null;

  const { messages, loading, error: loadError } = useConversationMessages(
    activeConversationId,
    currentUser.uid
  );

  const otherUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return profiles
      .filter((p) => p.uid !== currentUser.uid)
      .filter(
        (p) =>
          !q ||
          p.displayName.toLowerCase().includes(q) ||
          p.handle.toLowerCase().includes(q)
      );
  }, [profiles, currentUser.uid, search]);

  const getCounterparty = (conv: Conversation): PublicProfile => {
    const isA = conv.participantA === currentUser.uid;
    const targetUid = isA ? conv.participantB : conv.participantA;
    const found = profileMap.get(targetUid);
    if (found) return found;
    return {
      uid: targetUid,
      displayName: isA ? conv.participantBName : conv.participantAName,
      handle: isA ? conv.participantBHandle : conv.participantAHandle,
      avatarUrl: isA ? conv.participantBAvatar : conv.participantAAvatar,
      bio: '',
      location: '',
      isPublic: true,
      followersCount: 0,
      followingCount: 0,
      postsCount: 0,
      createdAt: conv.createdAt,
      updatedAt: conv.updatedAt,
    };
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTarget || !draft.trim() || sending) return;
    setSending(true);
    setSendError(null);
    try {
      await onSendMessage(selectedTarget, draft);
      setDraft('');
    } catch (err) {
      let msg = err instanceof Error ? err.message : 'Unable to send message.';
      if (msg.startsWith('{')) {
        try {
          const parsed = JSON.parse(msg) as { error?: string };
          if (parsed.error) msg = 'Could not send message right now. Please try again.';
        } catch {
          // keep fallback
        }
      }
      setSendError(msg);
    } finally {
      setSending(false);
    }
  };

  // Active Chat Thread View
  if (selectedTarget) {
    return (
      <div className="bg-white rounded-3xl border border-slate-200/85 overflow-hidden flex flex-col h-[calc(100dvh-132px)] lg:h-[calc(100dvh-48px)] shadow-xs">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => onSelectTarget(null)}
              aria-label="Back to inbox"
              className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <Avatar src={selectedTarget.avatarUrl} name={selectedTarget.displayName} size="sm" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">
                {selectedTarget.displayName}
              </p>
              <p className="text-xs text-slate-500 truncate">@{selectedTarget.handle}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onSendPaymentInChat(selectedTarget)}
            className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
          >
            <ArrowUpRight className="w-3.5 h-3.5" />
            <span>Send Money</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#F7F8FA]">
          {loading ? (
            <div className="h-full flex items-center justify-center text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
          ) : messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6">
              <Avatar src={selectedTarget.avatarUrl} name={selectedTarget.displayName} size="lg" />
              <p className="font-display text-base font-bold text-slate-900 mt-3">
                Say hello to {selectedTarget.displayName}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Private messages and instant wallet transfers appear here.
              </p>
            </div>
          ) : (
            messages.map((msg) => {
              const isMine = msg.senderUid === currentUser.uid;
              if (msg.messageType === 'payment') {
                return (
                  <div
                    key={msg.id}
                    className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                  >
                    <div
                      className={`max-w-[82%] rounded-2xl p-3.5 border ${
                        isMine
                          ? 'bg-emerald-700 text-white border-emerald-600'
                          : 'bg-white text-slate-900 border-emerald-200'
                      }`}
                    >
                      <p
                        className={`text-[11px] font-semibold ${
                          isMine ? 'text-emerald-200' : 'text-emerald-700'
                        }`}
                      >
                        JN Wallet Transfer
                      </p>
                      <p className="font-mono-num text-xl font-bold mt-0.5">
                        {formatCurrency(msg.paymentAmount)}
                      </p>
                      <p
                        className={`text-xs mt-1 ${
                          isMine ? 'text-emerald-100' : 'text-slate-600'
                        }`}
                      >
                        {msg.text}
                      </p>
                      <p
                        className={`text-[10px] mt-1.5 ${
                          isMine ? 'text-emerald-200' : 'text-slate-400'
                        }`}
                      >
                        {formatRelativeTime(msg.createdAt)}
                      </p>
                    </div>
                  </div>
                );
              }

              return (
                <div
                  key={msg.id}
                  className={`flex ${isMine ? 'justify-end' : 'justify-start'}`}
                >
                  <div
                    className={`max-w-[80%] rounded-2xl px-4 py-2.5 text-sm ${
                      isMine
                        ? 'bg-slate-900 text-white rounded-br-md'
                        : 'bg-white text-slate-900 border border-slate-200/80 rounded-bl-md'
                    }`}
                  >
                    <p className="break-words leading-relaxed">{msg.text}</p>
                    <p
                      className={`text-[10px] mt-1 ${
                        isMine ? 'text-slate-400' : 'text-slate-400'
                      }`}
                    >
                      {formatRelativeTime(msg.createdAt)}
                    </p>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {(loadError || sendError) && (
          <div className="mx-3 mt-2 px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
            {sendError || loadError}
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="p-3 bg-white border-t border-slate-100 flex items-center gap-2 pb-safe"
        >
          <input
            type="text"
            value={draft}
            onChange={(e) => {
              setSendError(null);
              setDraft(e.target.value);
            }}
            maxLength={1000}
            placeholder={`Message @${selectedTarget.handle}...`}
            className="flex-1 min-h-[44px] px-4 rounded-2xl bg-slate-100 focus:bg-white border border-transparent focus:border-emerald-600 focus:outline-none text-sm text-slate-900"
          />
          <button
            type="submit"
            disabled={!draft.trim() || sending}
            aria-label="Send message"
            className="min-h-[44px] min-w-[44px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center disabled:opacity-50 cursor-pointer transition-colors"
          >
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </form>
      </div>
    );
  }

  // Inbox List View
  return (
    <div className="space-y-4 pb-24 lg:pb-10">
      <div className="bg-white rounded-3xl border border-slate-200/85 p-4 sm:p-5 shadow-xs">
        <h1 className="font-display text-lg font-bold text-slate-900 mb-3">Messages</h1>
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search friends by name or @handle..."
            className="w-full min-h-[44px] pl-10 pr-4 rounded-2xl bg-slate-100 focus:bg-white border border-transparent focus:border-emerald-600 focus:outline-none text-sm text-slate-900"
          />
        </div>
      </div>

      {/* Active Conversations */}
      {conversations.length > 0 && !search.trim() && (
        <div className="bg-white rounded-3xl border border-slate-200/85 overflow-hidden shadow-xs">
          <div className="px-5 py-3 border-b border-slate-100">
            <h2 className="text-xs font-semibold text-slate-500">Recent Conversations</h2>
          </div>
          <div className="divide-y divide-slate-100">
            {conversations.map((conv) => {
              const target = getCounterparty(conv);
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => onSelectTarget(target)}
                  className="w-full px-5 py-3.5 flex items-center gap-3.5 hover:bg-slate-50 transition-colors text-left cursor-pointer min-h-[68px]"
                >
                  <Avatar src={target.avatarUrl} name={target.displayName} size="md" />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-sm font-bold text-slate-900 truncate">
                        {target.displayName}
                      </p>
                      <span className="text-xs text-slate-400 shrink-0">
                        {formatRelativeTime(conv.updatedAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 truncate mt-0.5">
                      {conv.lastSenderUid === currentUser.uid ? 'You: ' : ''}
                      {conv.lastMessage}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Start a Chat Directory */}
      <div className="bg-white rounded-3xl border border-slate-200/85 overflow-hidden shadow-xs">
        <div className="px-5 py-3 border-b border-slate-100">
          <h2 className="text-xs font-semibold text-slate-500">Start New Chat</h2>
        </div>
        {otherUsers.length === 0 ? (
          <div className="p-8 text-center">
            <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
              <MessageSquare className="w-5 h-5" />
            </div>
            <p className="text-sm font-semibold text-slate-800">No other members found</p>
            <p className="text-xs text-slate-500 mt-1">
              Invite a friend to sign in on JN CONNECT to exchange private messages and payments.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {otherUsers.map((person) => (
              <button
                key={person.uid}
                type="button"
                onClick={() => onSelectTarget(person)}
                className="w-full px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors text-left cursor-pointer min-h-[64px]"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Avatar src={person.avatarUrl} name={person.displayName} size="md" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 truncate">
                      {person.displayName}
                    </p>
                    <p className="text-xs text-slate-500 truncate">@{person.handle}</p>
                  </div>
                </div>
                <span className="text-xs font-semibold text-emerald-700 shrink-0">Message</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
