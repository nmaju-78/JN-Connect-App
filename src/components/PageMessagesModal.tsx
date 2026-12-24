import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Flag,
  Loader2,
  MessageCircle,
  RefreshCw,
  Send,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import type { Page, PageMessageThread, PublicProfile } from '../types';
import { Avatar } from './Avatar';

interface PageMessagesModalProps {
  open: boolean;
  page: Page | null;
  currentUser: PublicProfile;
  onClose: () => void;
}

function formatMsTime(ms: number): string {
  if (!ms) return '';
  const diff = Math.max(0, Date.now() - ms);
  if (diff < 60_000) return 'now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h`;
  return new Date(ms).toLocaleDateString();
}

export function PageMessagesModal({
  open,
  page,
  currentUser,
  onClose,
}: PageMessagesModalProps) {
  const [threads, setThreads] = useState<PageMessageThread[]>([]);
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const isOwner = Boolean(page && page.ownerUid === currentUser.uid);

  const fetchThreads = useCallback(async (silent = false) => {
    if (!page) return;
    if (!silent) setLoading(true);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) {
        setErrorMsg('Please sign in to send Page messages.');
        return;
      }
      const res = await fetch(`/api/community/pages/${encodeURIComponent(page.id)}/threads`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        threads?: PageMessageThread[];
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'Could not load Page messages.');
      }
      const list = Array.isArray(data.threads) ? data.threads : [];
      setThreads(list);
      setErrorMsg(null);
      if (!isOwner && list.length > 0) {
        setSelectedThreadId(list[0].id);
      }
    } catch (err) {
      if (!silent) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not load Page messages.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [page, isOwner]);

  useEffect(() => {
    if (!open || !page) return;
    setSelectedThreadId(null);
    setDraft('');
    setErrorMsg(null);
    void fetchThreads(false);
    const interval = setInterval(() => void fetchThreads(true), 8000);
    return () => clearInterval(interval);
  }, [open, page, fetchThreads]);

  const activeThread = threads.find((t) => t.id === selectedThreadId) || null;

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [activeThread?.messages.length]);

  useEffect(() => {
    if (!open || !page || !activeThread) return;
    const unread = isOwner ? activeThread.ownerUnread : activeThread.visitorUnread;
    if (!unread) return;
    void (async () => {
      try {
        const token = await auth.currentUser?.getIdToken();
        if (!token) return;
        await fetch(
          `/api/community/pages/${encodeURIComponent(page.id)}/threads/${encodeURIComponent(activeThread.id)}/read`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ role: isOwner ? 'page' : 'user' }),
          }
        );
      } catch {
        // ignore
      }
    })();
  }, [open, page, activeThread, isOwner]);

  if (!open || !page) return null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setErrorMsg(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      if (!token) throw new Error('Please sign in first.');

      const res = await fetch(`/api/community/pages/${encodeURIComponent(page.id)}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          text,
          senderRole: isOwner ? 'page' : 'user',
          threadId: activeThread?.id,
          pageName: page.name,
          pageHandle: page.handle,
          pageAvatar: page.avatarUrl || '',
          pageOwnerUid: page.ownerUid,
          senderName: currentUser.displayName,
          senderHandle: currentUser.handle,
          senderAvatar:
            currentUser.avatarUrl && !currentUser.avatarUrl.startsWith('data:')
              ? currentUser.avatarUrl
              : '',
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        thread?: PageMessageThread;
        error?: string;
      };
      if (!res.ok || !data.ok || !data.thread) {
        throw new Error(data.error || 'Could not send message.');
      }
      setDraft('');
      setThreads((prev) => [
        data.thread!,
        ...prev.filter((t) => t.id !== data.thread!.id),
      ]);
      setSelectedThreadId(data.thread.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not send message.');
    } finally {
      setSending(false);
    }
  };

  const showThreadList = isOwner && !activeThread;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-lg h-[82dvh] sm:h-[640px] bg-white rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden flex flex-col border border-slate-200"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            {isOwner && activeThread && (
              <button
                type="button"
                onClick={() => setSelectedThreadId(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <Avatar
              src={isOwner && activeThread ? activeThread.visitorAvatar : page.avatarUrl}
              name={isOwner && activeThread ? activeThread.visitorName : page.name}
              size="sm"
            />
            <div className="min-w-0">
              <p className="font-display font-bold text-sm text-slate-900 truncate">
                {isOwner
                  ? activeThread
                    ? activeThread.visitorName
                    : `${page.name} Inbox`
                  : page.name}
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                {isOwner
                  ? activeThread
                    ? `Replying as ${page.name}`
                    : `${threads.length} conversation${threads.length === 1 ? '' : 's'}`
                  : `@${page.handle} · Direct Page Message`}
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => void fetchThreads(false)}
              aria-label="Refresh messages"
              className="min-h-[36px] min-w-[36px] rounded-xl hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Page messages"
              className="min-h-[36px] min-w-[36px] rounded-xl hover:bg-slate-100 text-slate-500 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 bg-slate-50/70 space-y-3">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {errorMsg}
            </div>
          )}

          {loading && threads.length === 0 ? (
            <div className="py-16 flex flex-col items-center justify-center gap-2 text-slate-500">
              <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
              <span className="text-xs font-medium">Loading messages...</span>
            </div>
          ) : showThreadList ? (
            threads.length === 0 ? (
              <div className="py-14 text-center space-y-2">
                <MessageCircle className="w-9 h-9 text-slate-300 mx-auto" />
                <p className="text-sm font-bold text-slate-700">No Page messages yet</p>
                <p className="text-xs text-slate-500 max-w-xs mx-auto">
                  When followers or visitors message {page.name}, their chats will appear here so you can reply as your Page.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white overflow-hidden">
                {threads.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setSelectedThreadId(t.id)}
                    className="w-full p-3.5 flex items-center gap-3 hover:bg-slate-50 text-left cursor-pointer"
                  >
                    <Avatar src={t.visitorAvatar} name={t.visitorName} size="md" />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-display font-bold text-sm text-slate-900 truncate">
                          {t.visitorName}
                        </p>
                        <span className="text-[11px] text-slate-400 shrink-0">
                          {formatMsTime(t.updatedAtMs)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 truncate mt-0.5">{t.lastMessage}</p>
                    </div>
                    {t.ownerUnread > 0 && (
                      <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                        {t.ownerUnread}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )
          ) : !activeThread || activeThread.messages.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <div className="w-12 h-12 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center mx-auto">
                <Flag className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-slate-800">
                Message {page.name}
              </p>
              <p className="text-xs text-slate-500 max-w-xs mx-auto">
                Ask about products, bookings, collaborations, or general inquiries.
              </p>
            </div>
          ) : (
            <>
              {activeThread.messages.map((m) => {
                const mine = isOwner ? m.senderRole === 'page' : m.senderUid === currentUser.uid && m.senderRole === 'user';
                return (
                  <div key={m.id} className={`flex items-end gap-2 ${mine ? 'flex-row-reverse' : ''}`}>
                    {!mine && (
                      <Avatar
                        src={m.senderRole === 'page' ? page.avatarUrl : m.senderAvatar}
                        name={m.senderRole === 'page' ? page.name : m.senderName}
                        size="sm"
                      />
                    )}
                    <div
                      className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm shadow-2xs ${
                        mine
                          ? 'bg-emerald-600 text-white'
                          : 'bg-white text-slate-800 border border-slate-200/85'
                      }`}
                    >
                      {!mine && (
                        <p className="text-[11px] font-bold text-emerald-700 mb-0.5">
                          {m.senderRole === 'page' ? `${page.name} · Page` : m.senderName}
                        </p>
                      )}
                      <p className="whitespace-pre-wrap break-words">{m.text}</p>
                      <p className={`text-[10px] mt-1 ${mine ? 'text-emerald-100' : 'text-slate-400'}`}>
                        {formatMsTime(m.createdAtMs)}
                      </p>
                    </div>
                  </div>
                );
              })}
              <div ref={scrollEndRef} />
            </>
          )}
        </div>

        {/* Composer */}
        {!showThreadList && (
          <form onSubmit={handleSend} className="p-3 bg-white border-t border-slate-100 flex items-center gap-2 shrink-0 pb-safe">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={isOwner ? `Reply as ${page.name}...` : `Write a message to ${page.name}...`}
              className="flex-1 min-h-[44px] px-4 rounded-2xl bg-slate-100 focus:bg-white border border-transparent focus:border-emerald-600 focus:outline-none text-sm text-slate-900"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              aria-label="Send message"
              className="min-h-[44px] min-w-[44px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center disabled:opacity-50 cursor-pointer"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
