import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUpRight,
  Check,
  CheckCheck,
  Copy,
  CornerUpLeft,
  Film,
  Image as ImageIcon,
  ImagePlus,
  Loader2,
  MessageSquare,
  Mic,
  Pause,
  Pencil,
  Phone,
  PhoneCall,
  PhoneIncoming,
  PhoneMissed,
  PhoneOutgoing,
  Play,
  Search,
  Send,
  Smile,
  SmilePlus,
  Sparkles,
  Trash2,
  Users,
  Video,
  Volume2,
  X,
} from 'lucide-react';
import { getConversationId, useConversationMessages } from '../hooks/useSocialData';
import {
  hydrateMediaFromFirestoreToBlobUrl,
  preparePhotoForPost,
  uploadAudioFile,
  uploadVideoFile,
} from '../lib/media';
import {
  CHAT_QUICK_EMOJIS,
  CHAT_REACTIONS,
  formatCurrency,
  formatRelativeTime,
  type ChatMediaItem,
} from '../lib/validation';
import type {
  AjoCircle,
  CallLogEntry,
  Conversation,
  DirectMessage,
  DirectMessageType,
  GroupBillSplit,
  GroupChat,
  GroupMessage,
  PublicProfile,
} from '../types';
import { FIRESTORE_QUOTA_UPGRADE_URL } from '../firebase';
import { Avatar, formatPresenceStatus } from './Avatar';
import { GroupChatPanel } from './GroupChatPanel';
import { JnAiAssistant } from './JnAiAssistant';
import { ProBadge } from './ProBadge';

interface MessagesViewProps {
  currentUser: PublicProfile;
  profiles: PublicProfile[];
  conversations: Conversation[];
  selectedTarget: PublicProfile | null;
  onlineUids: Set<string>;
  lastSeenByUid?: Record<string, number>;
  typingByConv: Record<string, boolean>;
  liveReadByConv: Record<string, number>;
  callLogs?: CallLogEntry[];
  missedCallsCount?: number;
  groupChats?: GroupChat[];
  activeGroupId?: string | null;
  groupMessages?: GroupMessage[];
  proUids?: Set<string>;
  isPro?: boolean;
  maxGroupMembers?: number;
  maxGroupsCreated?: number;
  onSelectTarget: (target: PublicProfile | null) => void;
  onSendMessage: (
    target: PublicProfile,
    text: string,
    messageType?: DirectMessageType,
    paymentAmount?: number,
    options?: {
      mediaUrl?: string;
      mediaDurationSec?: number;
      replyTo?: { id: string; senderUid: string; text: string };
    }
  ) => Promise<void>;
  onMarkConversationRead: (conv: Conversation) => Promise<void>;
  onToggleReaction: (
    conversationId: string,
    messageId: string,
    emoji: string,
    currentReactions?: Record<string, string>
  ) => Promise<void>;
  onEditMessage: (
    conversationId: string,
    messageId: string,
    newText: string,
    isLastMessage: boolean
  ) => Promise<void>;
  onUnsendMessage: (
    conversationId: string,
    msg: DirectMessage,
    isLastMessage: boolean
  ) => Promise<void>;
  onSendTyping: (targetUid: string, conversationId: string, isTyping: boolean) => void;
  onSendReadPing: (targetUid: string, conversationId: string) => void;
  onSendPaymentInChat: (target: PublicProfile) => void;
  onStartCall?: (target: PublicProfile, mode: 'audio' | 'video') => void;
  onDeleteCallLog?: (callId: string) => Promise<void>;
  onSelectGroup?: (groupId: string | null) => void;
  onCreateGroup?: (input: { name: string; description: string; memberUids: string[] }) => Promise<string>;
  onSendGroupMessage?: (group: GroupChat, text: string) => Promise<void>;
  onCreateGroupPoll?: (group: GroupChat, question: string, options: string[]) => Promise<void>;
  onVoteGroupPoll?: (groupId: string, msg: GroupMessage, optionIndex: number) => Promise<void>;
  onAddGroupMember?: (group: GroupChat, memberUid: string) => Promise<void>;
  onOpenPro?: () => void;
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

function toMillis(ts?: { toMillis?: () => number; seconds?: number } | null): number {
  if (!ts) return 0;
  if (typeof ts.toMillis === 'function') return ts.toMillis();
  if (typeof ts.seconds === 'number') return ts.seconds * 1000;
  return 0;
}

function formatClockTime(ts?: { toDate?: () => Date; seconds?: number } | null): string {
  if (!ts) return 'Now';
  const date =
    typeof ts.toDate === 'function'
      ? ts.toDate()
      : typeof ts.seconds === 'number'
      ? new Date(ts.seconds * 1000)
      : null;
  if (!date) return 'Now';
  return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function formatDateDivider(ts?: { toDate?: () => Date; seconds?: number } | null): string {
  if (!ts) return 'Today';
  const date =
    typeof ts.toDate === 'function'
      ? ts.toDate()
      : typeof ts.seconds === 'number'
      ? new Date(ts.seconds * 1000)
      : new Date();
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const msgDay = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((today - msgDay) / 86_400_000);
  if (diffDays === 0) return 'Today';
  if (diffDays === 1) return 'Yesterday';
  return date.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const mins = Math.floor(safe / 60);
  const rem = safe % 60;
  return `${mins}:${rem.toString().padStart(2, '0')}`;
}

function VoiceNoteBubble({
  src,
  durationHint = 0,
  isMine,
}: {
  src: string;
  durationHint?: number;
  isMine: boolean;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [resolvedSrc, setResolvedSrc] = useState(src);
  const [playing, setPlaying] = useState(false);
  const [currentSec, setCurrentSec] = useState(0);
  const [totalSec, setTotalSec] = useState(durationHint);

  useEffect(() => {
    setResolvedSrc(src);
    setPlaying(false);
    setCurrentSec(0);
    setTotalSec(durationHint);
  }, [src, durationHint]);

  const handleAudioError = () => {
    if (resolvedSrc !== src || !src.startsWith('/api/media/')) return;
    void hydrateMediaFromFirestoreToBlobUrl(src).then((blobUrl) => {
      if (blobUrl) setResolvedSrc(blobUrl);
    });
  };

  const togglePlay = () => {
    const el = audioRef.current;
    if (!el) return;
    if (playing) {
      el.pause();
    } else {
      void el.play().catch(() => setPlaying(false));
    }
  };

  const progressPct = totalSec > 0 ? Math.min(100, (currentSec / totalSec) * 100) : 0;

  return (
    <div className="flex items-center gap-2.5 min-w-[205px] max-w-[260px]">
      <audio
        ref={audioRef}
        src={resolvedSrc}
        preload="metadata"
        onError={handleAudioError}
        onLoadedMetadata={(e) => {
          const d = e.currentTarget.duration;
          if (Number.isFinite(d) && d > 0) setTotalSec(Math.round(d));
        }}
        onTimeUpdate={(e) => setCurrentSec(Math.floor(e.currentTarget.currentTime || 0))}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false);
          setCurrentSec(0);
        }}
      />
      <button
        type="button"
        onClick={togglePlay}
        aria-label={playing ? 'Pause voice note' : 'Play voice note'}
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
          isMine
            ? 'bg-emerald-500 text-white hover:bg-emerald-400'
            : 'bg-emerald-600 text-white hover:bg-emerald-700'
        }`}
      >
        {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
      </button>
      <div className="flex-1 min-w-0">
        <div
          className={`h-1.5 rounded-full overflow-hidden ${
            isMine ? 'bg-white/25' : 'bg-slate-200'
          }`}
        >
          <div
            className={`h-full transition-all ${isMine ? 'bg-emerald-400' : 'bg-emerald-600'}`}
            style={{ width: `${progressPct}%` }}
          />
        </div>
        <div className="flex items-center justify-between mt-1">
          <span className={`text-[10px] font-medium flex items-center gap-1 ${isMine ? 'text-slate-300' : 'text-slate-500'}`}>
            <Volume2 className="w-3 h-3" />
            Voice note
          </span>
          <span className={`text-[10px] font-mono-num ${isMine ? 'text-slate-300' : 'text-slate-500'}`}>
            {formatDuration(playing ? currentSec : totalSec)}
          </span>
        </div>
      </div>
    </div>
  );
}

function ChatVideoBubble({ src }: { src: string }) {
  const [resolvedSrc, setResolvedSrc] = useState(src);
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    setResolvedSrc(src);
    setUnavailable(false);
  }, [src]);

  const handleError = () => {
    if (resolvedSrc !== src || !src.startsWith('/api/media/')) {
      setUnavailable(true);
      return;
    }
    void hydrateMediaFromFirestoreToBlobUrl(src).then((blobUrl) => {
      if (blobUrl) {
        setResolvedSrc(blobUrl);
      } else {
        setUnavailable(true);
      }
    });
  };

  if (unavailable) {
    return (
      <div className="w-[240px] sm:w-[270px] h-36 rounded-xl bg-slate-800 text-slate-300 flex flex-col items-center justify-center text-xs p-3 text-center">
        <Film className="w-5 h-5 mb-1.5 opacity-70" />
        <span>Video unavailable</span>
      </div>
    );
  }

  return (
    <video
      src={resolvedSrc}
      controls
      playsInline
      preload="metadata"
      onError={handleError}
      className="w-full max-h-64 rounded-xl bg-black object-contain"
    />
  );
}

export function MessagesView({
  currentUser,
  profiles,
  conversations,
  selectedTarget,
  onlineUids,
  lastSeenByUid,
  typingByConv,
  liveReadByConv,
  callLogs = [],
  missedCallsCount = 0,
  groupChats = [],
  activeGroupId = null,
  groupMessages = [],
  proUids,
  isPro = false,
  maxGroupMembers = 10_000,
  maxGroupsCreated = 10_000,
  onSelectTarget,
  onSendMessage,
  onMarkConversationRead,
  onToggleReaction,
  onEditMessage,
  onUnsendMessage,
  onSendTyping,
  onSendReadPing,
  onSendPaymentInChat,
  onStartCall,
  onDeleteCallLog,
  onSelectGroup,
  onCreateGroup,
  onSendGroupMessage,
  onCreateGroupPoll,
  onVoteGroupPoll,
  onAddGroupMember,
  onOpenPro,
  ajoCircles,
  billSplits,
  pinSet,
  hasBiometric,
  onVerifyBiometric,
  onCreateBillSplit,
  onPayBillSplitShare,
  onCreateAjoCircle,
  onContributeAjoRound,
}: MessagesViewProps) {
  const [section, setSection] = useState<'chats' | 'groups' | 'calls' | 'ai'>('chats');
  const [search, setSearch] = useState('');
  const [inboxFilter, setInboxFilter] = useState<'all' | 'unread' | 'people'>('all');
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [uploadLabel, setUploadLabel] = useState<string | null>(null);

  const [replyTarget, setReplyTarget] = useState<DirectMessage | null>(null);
  const [editingMsg, setEditingMsg] = useState<DirectMessage | null>(null);
  const [activeActionMsgId, setActiveActionMsgId] = useState<string | null>(null);
  const [reactionPickerMsgId, setReactionPickerMsgId] = useState<string | null>(null);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  const [threadSearchOpen, setThreadSearchOpen] = useState(false);
  const [threadSearch, setThreadSearch] = useState('');
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  // Emoji / GIF / Sticker Drawer
  const [mediaDrawerOpen, setMediaDrawerOpen] = useState(false);
  const [mediaDrawerTab, setMediaDrawerTab] = useState<'gif' | 'sticker' | 'emoji'>('gif');
  const [mediaDrawerSearch, setMediaDrawerSearch] = useState('');
  const [gifCatalog, setGifCatalog] = useState<ChatMediaItem[]>([]);
  const [stickerCatalog, setStickerCatalog] = useState<ChatMediaItem[]>([]);
  const [loadingMediaCatalog, setLoadingMediaCatalog] = useState(false);

  // Voice Note Recorder
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [voiceSeconds, setVoiceSeconds] = useState(0);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const voiceChunksRef = useRef<BlobPart[]>([]);
  const voiceTimerRef = useRef<number | null>(null);
  const voiceCancelledRef = useRef(false);

  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const messagesScrollRef = useRef<HTMLDivElement | null>(null);
  const messageRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const lastTypingSentAtRef = useRef(0);
  const typingStopTimerRef = useRef<number | null>(null);

  const profileMap = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    profiles.forEach((p) => map.set(p.uid, p));
    return map;
  }, [profiles]);

  const activeConversationId = selectedTarget
    ? getConversationId(currentUser.uid, selectedTarget.uid)
    : null;

  const activeConv = useMemo(
    () =>
      activeConversationId
        ? conversations.find((c) => c.id === activeConversationId) || null
        : null,
    [conversations, activeConversationId]
  );

  const { messages, loading, error: loadError } = useConversationMessages(
    activeConversationId,
    currentUser.uid
  );

  const getCounterparty = useCallback(
    (conv: Conversation): PublicProfile => {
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
    },
    [currentUser.uid, profileMap]
  );

  const getUnreadForMe = useCallback(
    (conv: Conversation): number => {
      const isA = conv.participantA === currentUser.uid;
      const count = isA ? Number(conv.unreadCountA || 0) : Number(conv.unreadCountB || 0);
      if (count > 0) return count;
      if (conv.lastSenderUid !== currentUser.uid) {
        const myLastRead = toMillis(isA ? conv.lastReadAtA : conv.lastReadAtB);
        const updatedMs = toMillis(conv.updatedAt);
        if (updatedMs > 0 && myLastRead === 0) {
          return 1;
        }
      }
      return 0;
    },
    [currentUser.uid]
  );

  const totalUnreadConvs = useMemo(
    () => conversations.filter((c) => getUnreadForMe(c) > 0).length,
    [conversations, getUnreadForMe]
  );

  const filteredConvs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (inboxFilter === 'unread' && getUnreadForMe(conv) === 0) return false;
      if (!q) return true;
      const target = getCounterparty(conv);
      return (
        target.displayName.toLowerCase().includes(q) ||
        target.handle.toLowerCase().includes(q) ||
        conv.lastMessage.toLowerCase().includes(q)
      );
    });
  }, [conversations, inboxFilter, search, getUnreadForMe, getCounterparty]);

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

  // Reset per-thread transient UI when switching conversations
  useEffect(() => {
    setReplyTarget(null);
    setEditingMsg(null);
    setDraft('');
    setSendError(null);
    setActiveActionMsgId(null);
    setReactionPickerMsgId(null);
    setThreadSearchOpen(false);
    setThreadSearch('');
    setShowScrollBottom(false);
    setMediaDrawerOpen(false);
  }, [activeConversationId]);

  useEffect(() => {
    if (!mediaDrawerOpen || (gifCatalog.length > 0 && stickerCatalog.length > 0)) return;
    let active = true;
    setLoadingMediaCatalog(true);
    Promise.all([
      fetch('/api/chat/gifs').then((r) => (r.ok ? r.json() : { items: [] })),
      fetch('/api/chat/stickers').then((r) => (r.ok ? r.json() : { items: [] })),
    ])
      .then(([gRes, sRes]) => {
        if (!active) return;
        if (Array.isArray(gRes?.items)) setGifCatalog(gRes.items as ChatMediaItem[]);
        if (Array.isArray(sRes?.items)) setStickerCatalog(sRes.items as ChatMediaItem[]);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setLoadingMediaCatalog(false);
      });
    return () => {
      active = false;
    };
  }, [mediaDrawerOpen, gifCatalog.length, stickerCatalog.length]);

  // Mark conversation as read whenever active thread is opened or new incoming messages arrive
  useEffect(() => {
    if (!activeConv || !selectedTarget) return;
    const isUnread = getUnreadForMe(activeConv) > 0;
    const isA = activeConv.participantA === currentUser.uid;
    const myLastReadMs = toMillis(isA ? activeConv.lastReadAtA : activeConv.lastReadAtB);
    const updatedMs = toMillis(activeConv.updatedAt);
    if (isUnread || (activeConv.lastSenderUid !== currentUser.uid && myLastReadMs < updatedMs)) {
      void onMarkConversationRead(activeConv);
      onSendReadPing(selectedTarget.uid, activeConv.id);
    }
  }, [
    activeConv,
    selectedTarget,
    messages.length,
    currentUser.uid,
    getUnreadForMe,
    onMarkConversationRead,
    onSendReadPing,
  ]);

  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const el = messagesScrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
  }, []);

  useEffect(() => {
    if (!loading && messages.length > 0 && !showScrollBottom) {
      scrollToBottom('auto');
    }
  }, [loading, messages.length, activeConversationId, showScrollBottom, scrollToBottom]);

  // Clean up MediaRecorder on unmount or chat switch
  useEffect(() => {
    return () => {
      if (voiceTimerRef.current) window.clearInterval(voiceTimerRef.current);
      if (typingStopTimerRef.current) window.clearTimeout(typingStopTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        voiceCancelledRef.current = true;
        mediaRecorderRef.current.stop();
      }
    };
  }, [activeConversationId]);

  const notifyTyping = (nextText: string) => {
    if (!selectedTarget || !activeConversationId || editingMsg) return;
    const hasText = nextText.trim().length > 0;
    const now = Date.now();
    if (hasText && now - lastTypingSentAtRef.current > 2000) {
      lastTypingSentAtRef.current = now;
      onSendTyping(selectedTarget.uid, activeConversationId, true);
    }
    if (typingStopTimerRef.current) {
      window.clearTimeout(typingStopTimerRef.current);
    }
    if (hasText) {
      typingStopTimerRef.current = window.setTimeout(() => {
        onSendTyping(selectedTarget.uid, activeConversationId, false);
      }, 2800);
    } else {
      onSendTyping(selectedTarget.uid, activeConversationId, false);
    }
  };

  const formatFriendlyError = (err: unknown, fallback: string): string => {
    let msg = err instanceof Error ? err.message : fallback;
    if (msg.startsWith('{')) {
      try {
        const parsed = JSON.parse(msg) as { error?: string };
        if (parsed.error) msg = fallback;
      } catch {
        // Keep fallback
      }
    }
    return msg;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTarget || !draft.trim() || sending) return;
    setSending(true);
    setSendError(null);
    if (activeConversationId) {
      onSendTyping(selectedTarget.uid, activeConversationId, false);
    }
    try {
      if (editingMsg && activeConversationId) {
        const isLast = messages[messages.length - 1]?.id === editingMsg.id;
        await onEditMessage(activeConversationId, editingMsg.id, draft, isLast);
        setEditingMsg(null);
      } else {
        await onSendMessage(selectedTarget, draft, 'text', 0, {
          replyTo: replyTarget
            ? {
                id: replyTarget.id,
                senderUid: replyTarget.senderUid,
                text:
                  replyTarget.text ||
                  (replyTarget.messageType === 'image'
                    ? 'Photo'
                    : replyTarget.messageType === 'video'
                    ? 'Video'
                    : replyTarget.messageType === 'audio'
                    ? 'Voice note'
                    : replyTarget.messageType === 'gif'
                    ? 'GIF'
                    : replyTarget.messageType === 'sticker'
                    ? 'Sticker'
                    : replyTarget.messageType === 'call'
                    ? 'Call'
                    : 'Payment'),
              }
            : undefined,
        });
        setReplyTarget(null);
      }
      setDraft('');
      setTimeout(() => scrollToBottom('smooth'), 60);
    } catch (err) {
      setSendError(formatFriendlyError(err, 'Unable to send message right now. Please try again.'));
    } finally {
      setSending(false);
    }
  };

  const handlePickPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedTarget || sending) return;
    setSending(true);
    setSendError(null);
    setUploadLabel('Uploading photo...');
    setUploadProgress(5);
    try {
      const mediaUrl = await preparePhotoForPost(file, (pct) => setUploadProgress(pct));
      await onSendMessage(selectedTarget, draft, 'image', 0, {
        mediaUrl,
        replyTo: replyTarget
          ? {
              id: replyTarget.id,
              senderUid: replyTarget.senderUid,
              text: replyTarget.text || 'Message',
            }
          : undefined,
      });
      setDraft('');
      setReplyTarget(null);
      setTimeout(() => scrollToBottom('smooth'), 60);
    } catch (err) {
      setSendError(formatFriendlyError(err, 'Unable to send photo. Please try a smaller image.'));
    } finally {
      setSending(false);
      setUploadProgress(null);
      setUploadLabel(null);
    }
  };

  const handlePickVideo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedTarget || sending) return;
    setSending(true);
    setSendError(null);
    setUploadLabel('Uploading video...');
    setUploadProgress(3);
    try {
      const mediaUrl = await uploadVideoFile(file, (pct) => setUploadProgress(pct));
      await onSendMessage(selectedTarget, draft, 'video', 0, {
        mediaUrl,
        replyTo: replyTarget
          ? {
              id: replyTarget.id,
              senderUid: replyTarget.senderUid,
              text: replyTarget.text || 'Message',
            }
          : undefined,
      });
      setDraft('');
      setReplyTarget(null);
      setTimeout(() => scrollToBottom('smooth'), 60);
    } catch (err) {
      setSendError(formatFriendlyError(err, 'Unable to send video clip.'));
    } finally {
      setSending(false);
      setUploadProgress(null);
      setUploadLabel(null);
    }
  };

  const startVoiceRecording = async () => {
    if (!selectedTarget || recordingVoice || sending) return;
    setSendError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setSendError('Voice note recording is not supported on this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const preferredMime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      voiceChunksRef.current = [];
      voiceCancelledRef.current = false;
      const startedAt = Date.now();

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) voiceChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        if (voiceTimerRef.current) {
          window.clearInterval(voiceTimerRef.current);
          voiceTimerRef.current = null;
        }
        setRecordingVoice(false);
        const durationSec = Math.max(1, Math.round((Date.now() - startedAt) / 1000));
        setVoiceSeconds(0);
        if (voiceCancelledRef.current || voiceChunksRef.current.length === 0) return;

        const mime = recorder.mimeType || 'audio/webm';
        const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(voiceChunksRef.current, { type: mime });
        const voiceFile = new File([blob], `voice_${Date.now()}.${ext}`, { type: mime });

        setSending(true);
        setUploadLabel('Sending voice note...');
        setUploadProgress(10);
        try {
          const mediaUrl = await uploadAudioFile(voiceFile, (pct) => setUploadProgress(pct));
          await onSendMessage(selectedTarget, '', 'audio', 0, {
            mediaUrl,
            mediaDurationSec: durationSec,
            replyTo: replyTarget
              ? {
                  id: replyTarget.id,
                  senderUid: replyTarget.senderUid,
                  text: replyTarget.text || 'Message',
                }
              : undefined,
          });
          setReplyTarget(null);
          setTimeout(() => scrollToBottom('smooth'), 60);
        } catch (err) {
          setSendError(formatFriendlyError(err, 'Unable to upload voice note.'));
        } finally {
          setSending(false);
          setUploadProgress(null);
          setUploadLabel(null);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setRecordingVoice(true);
      setVoiceSeconds(0);
      voiceTimerRef.current = window.setInterval(() => {
        setVoiceSeconds((s) => {
          if (s + 1 >= 120) {
            recorder.stop();
            return 120;
          }
          return s + 1;
        });
      }, 1000);
    } catch {
      setSendError('Microphone permission denied. Allow mic access to record voice notes.');
    }
  };

  const stopVoiceRecording = (cancel: boolean) => {
    voiceCancelledRef.current = cancel;
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    } else {
      setRecordingVoice(false);
      setVoiceSeconds(0);
    }
  };

  const handleSendChatMediaItem = async (item: ChatMediaItem) => {
    if (!selectedTarget || sending) return;
    setSending(true);
    setSendError(null);
    setMediaDrawerOpen(false);
    try {
      await onSendMessage(selectedTarget, '', item.kind, 0, {
        mediaUrl: item.url,
        replyTo: replyTarget
          ? {
              id: replyTarget.id,
              senderUid: replyTarget.senderUid,
              text: replyTarget.text || 'Message',
            }
          : undefined,
      });
      setReplyTarget(null);
      setTimeout(() => scrollToBottom('smooth'), 60);
    } catch (err) {
      setSendError(formatFriendlyError(err, `Unable to send ${item.kind}.`));
    } finally {
      setSending(false);
    }
  };

  const jumpToMessage = (messageId: string) => {
    const el = messageRefs.current[messageId];
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgId(messageId);
    window.setTimeout(() => setHighlightedMsgId((cur) => (cur === messageId ? null : cur)), 1800);
  };

  // Active Chat Thread View
  if (selectedTarget && activeConversationId) {
    const peerPresence = formatPresenceStatus(selectedTarget.uid, onlineUids, lastSeenByUid);
    const isPeerOnline = peerPresence.isOnline;
    const isPeerTyping = Boolean(typingByConv[activeConversationId]);
    const isA = activeConv ? activeConv.participantA === currentUser.uid : false;
    const firestorePeerReadMs = activeConv
      ? toMillis(isA ? activeConv.lastReadAtB : activeConv.lastReadAtA)
      : 0;
    const wsPeerReadMs = liveReadByConv[activeConversationId] || 0;
    const peerLastReadMs = Math.max(firestorePeerReadMs, wsPeerReadMs);

    const visibleMessages = threadSearch.trim()
      ? messages.filter((m) =>
          (m.text || '').toLowerCase().includes(threadSearch.trim().toLowerCase())
        )
      : messages;

    return (
      <div className="bg-white rounded-3xl border border-slate-200/85 overflow-hidden flex flex-col h-[calc(100dvh-132px)] lg:h-[calc(100dvh-48px)] shadow-xs relative">
        {/* Chat Header */}
        <div className="px-3 sm:px-4 py-2.5 border-b border-slate-100 flex items-center justify-between gap-2 bg-white">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => onSelectTarget(null)}
              aria-label="Back to inbox"
              className="min-h-[44px] min-w-[44px] rounded-xl hover:bg-slate-100 flex items-center justify-center text-slate-700 cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <Avatar
              src={selectedTarget.avatarUrl}
              name={selectedTarget.displayName}
              size="sm"
              presence={isPeerOnline ? 'online' : 'offline'}
            />
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate flex items-center gap-1">
                <span className="truncate">{selectedTarget.displayName}</span>
                <ProBadge uid={selectedTarget.uid} proUids={proUids} size="xs" />
              </p>
              <p
                className={`text-xs truncate font-medium flex items-center gap-1 ${
                  isPeerTyping || isPeerOnline ? 'text-emerald-600' : 'text-slate-500'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                    isPeerTyping || isPeerOnline ? 'bg-emerald-500' : 'bg-slate-300'
                  }`}
                />
                <span className="truncate">
                  {isPeerTyping
                    ? 'Typing...'
                    : isPeerOnline
                    ? 'Active now'
                    : `${peerPresence.label} · @${selectedTarget.handle}`}
                </span>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {onStartCall && (
              <>
                <button
                  type="button"
                  onClick={() => onStartCall(selectedTarget, 'audio')}
                  aria-label={`Voice call ${selectedTarget.displayName}`}
                  title="Voice call"
                  className="min-h-[40px] min-w-[40px] rounded-xl text-emerald-700 hover:bg-emerald-50 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <Phone className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => onStartCall(selectedTarget, 'video')}
                  aria-label={`Video call ${selectedTarget.displayName}`}
                  title="Video call"
                  className="min-h-[40px] min-w-[40px] rounded-xl text-emerald-700 hover:bg-emerald-50 flex items-center justify-center cursor-pointer transition-colors"
                >
                  <Video className="w-4 h-4" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                setThreadSearchOpen((v) => !v);
                setThreadSearch('');
              }}
              aria-label="Search in chat"
              className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                threadSearchOpen
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onSendPaymentInChat(selectedTarget)}
              className="min-h-[40px] px-2.5 sm:px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors"
            >
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>Send ₦</span>
            </button>
          </div>
        </div>

        {/* In-Thread Search Strip */}
        {threadSearchOpen && (
          <div className="px-3 py-2 border-b border-slate-100 bg-slate-50 flex items-center gap-2">
            <Search className="w-4 h-4 text-slate-400 shrink-0" />
            <input
              type="text"
              value={threadSearch}
              onChange={(e) => setThreadSearch(e.target.value)}
              placeholder="Search messages in this chat..."
              autoFocus
              className="flex-1 bg-transparent text-xs text-slate-900 focus:outline-none py-1.5"
            />
            {threadSearch && (
              <span className="text-[11px] font-mono-num text-slate-500">
                {visibleMessages.length} found
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setThreadSearch('');
                setThreadSearchOpen(false);
              }}
              className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
              aria-label="Close search"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Messages Feed */}
        <div
          ref={messagesScrollRef}
          onScroll={(e) => {
            const el = e.currentTarget;
            const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
            setShowScrollBottom(distFromBottom > 180);
          }}
          onClick={() => {
            if (activeActionMsgId) setActiveActionMsgId(null);
            if (reactionPickerMsgId) setReactionPickerMsgId(null);
          }}
          className="flex-1 overflow-y-auto px-3 sm:px-4 py-4 space-y-2.5 bg-[#F4F6F8] relative"
        >
          {loading ? (
            <div className="h-full flex items-center justify-center text-slate-400">
              <Loader2 className="w-5 h-5 animate-spin" />
            </div>
          ) : visibleMessages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center px-6">
              <Avatar src={selectedTarget.avatarUrl} name={selectedTarget.displayName} size="lg" />
              <p className="font-display text-base font-bold text-slate-900 mt-3">
                {threadSearch ? 'No matching messages' : `Say hello to ${selectedTarget.displayName}`}
              </p>
              <p className="text-xs text-slate-500 mt-1 max-w-xs">
                {threadSearch
                  ? 'Try another word or clear your search filter.'
                  : 'Send text, photos, videos, voice notes, emoji reactions, and instant Naira transfers.'}
              </p>
            </div>
          ) : (
            visibleMessages.map((msg, idx) => {
              const isMine = msg.senderUid === currentUser.uid;
              const isLastMessage = messages[messages.length - 1]?.id === msg.id;
              const prevMsg = idx > 0 ? visibleMessages[idx - 1] : null;
              const currentDay = formatDateDivider(msg.createdAt);
              const showDayDivider = !prevMsg || formatDateDivider(prevMsg.createdAt) !== currentDay;

              const msgMs = toMillis(msg.createdAt);
              const isReadByPeer = isMine && (peerLastReadMs >= msgMs || msgMs === 0 && isPeerOnline);
              const reactionEntries = msg.reactions
                ? Object.entries(msg.reactions).filter(([, em]) => Boolean(em))
                : [];
              const groupedReactions = reactionEntries.reduce<Record<string, number>>((acc, [, em]) => {
                acc[em] = (acc[em] || 0) + 1;
                return acc;
              }, {});
              const myReaction = msg.reactions?.[currentUser.uid] || null;
              const showActions = activeActionMsgId === msg.id;
              const showReactPicker = reactionPickerMsgId === msg.id;

              return (
                <React.Fragment key={msg.id}>
                  {showDayDivider && (
                    <div className="flex justify-center my-2">
                      <span className="px-3 py-1 rounded-full bg-white/90 border border-slate-200/80 text-[11px] font-semibold text-slate-500 shadow-2xs">
                        {currentDay}
                      </span>
                    </div>
                  )}

                  <div
                    ref={(el) => {
                      messageRefs.current[msg.id] = el;
                    }}
                    className={`flex flex-col ${isMine ? 'items-end' : 'items-start'} group transition-colors duration-300 ${
                      highlightedMsgId === msg.id ? 'bg-emerald-100/60 rounded-2xl p-1 -m-1' : ''
                    }`}
                  >
                    {msg.deleted ? (
                      <div className="max-w-[78%] rounded-2xl px-3.5 py-2 border border-slate-200 bg-white/70 text-slate-500 italic text-xs">
                        This message was unsent
                      </div>
                    ) : (
                      <div
                        className={`flex items-end gap-1.5 max-w-[85%] sm:max-w-[76%] ${
                          isMine ? 'flex-row-reverse' : 'flex-row'
                        }`}
                      >
                        {/* Bubble */}
                        <div
                          onClick={(e) => {
                            e.stopPropagation();
                            setReactionPickerMsgId(null);
                            setActiveActionMsgId((cur) => (cur === msg.id ? null : msg.id));
                          }}
                          className={`rounded-2xl overflow-hidden shadow-2xs cursor-pointer transition-all ${
                            msg.messageType === 'sticker'
                              ? 'bg-transparent shadow-none p-1'
                              : msg.messageType === 'payment'
                              ? isMine
                                ? 'bg-emerald-700 text-white border border-emerald-600 p-3.5'
                                : 'bg-white text-slate-900 border border-emerald-200 p-3.5'
                              : msg.messageType === 'call'
                              ? isMine
                                ? 'bg-slate-800 text-white border border-slate-700 px-3.5 py-2.5'
                                : 'bg-white text-slate-900 border border-slate-200 px-3.5 py-2.5'
                              : isMine
                              ? 'bg-slate-900 text-white rounded-br-md px-3.5 py-2.5'
                              : 'bg-white text-slate-900 border border-slate-200/85 rounded-bl-md px-3.5 py-2.5'
                          }`}
                        >
                          {/* Reply quote block */}
                          {msg.replyToId && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (msg.replyToId) jumpToMessage(msg.replyToId);
                              }}
                              className={`w-full text-left mb-2 pl-2.5 pr-2 py-1.5 rounded-xl border-l-2 text-xs cursor-pointer ${
                                isMine
                                  ? 'bg-white/10 border-emerald-400 text-slate-200'
                                  : 'bg-slate-100 border-emerald-600 text-slate-700'
                              }`}
                            >
                              <p className="font-semibold text-[11px] truncate">
                                {msg.replyToSenderUid === currentUser.uid
                                  ? 'You'
                                  : selectedTarget.displayName}
                              </p>
                              <p className="truncate opacity-85">{msg.replyToText || 'Message'}</p>
                            </button>
                          )}

                          {/* Payment card */}
                          {msg.messageType === 'payment' && (
                            <div>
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
                            </div>
                          )}

                          {/* Photo attachment */}
                          {msg.messageType === 'image' && msg.mediaUrl && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setLightboxImage(msg.mediaUrl || null);
                              }}
                              className="block rounded-xl overflow-hidden mb-1.5 cursor-pointer"
                            >
                              <img
                                src={msg.mediaUrl}
                                alt="Chat attachment"
                                className="max-h-64 w-auto max-w-full object-cover rounded-xl"
                              />
                            </button>
                          )}

                          {/* Video attachment */}
                          {msg.messageType === 'video' && msg.mediaUrl && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="rounded-xl overflow-hidden mb-1.5 w-[240px] sm:w-[270px] bg-black"
                            >
                              <ChatVideoBubble src={msg.mediaUrl} />
                            </div>
                          )}

                          {/* Audio / Voice Note attachment */}
                          {msg.messageType === 'audio' && msg.mediaUrl && (
                            <div onClick={(e) => e.stopPropagation()} className="mb-1">
                              <VoiceNoteBubble
                                src={msg.mediaUrl}
                                durationHint={msg.mediaDurationSec || 0}
                                isMine={isMine}
                              />
                            </div>
                          )}

                          {/* Animated GIF attachment */}
                          {msg.messageType === 'gif' && msg.mediaUrl && (
                            <div className="relative rounded-xl overflow-hidden mb-1 bg-slate-900">
                              <img
                                src={msg.mediaUrl}
                                alt="Animated GIF"
                                className="w-44 h-44 sm:w-48 sm:h-48 object-cover"
                              />
                              <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md bg-black/65 text-[10px] font-bold text-white tracking-wide">
                                GIF
                              </span>
                            </div>
                          )}

                          {/* Sticker attachment */}
                          {msg.messageType === 'sticker' && msg.mediaUrl && (
                            <div className="mb-1">
                              <img
                                src={msg.mediaUrl}
                                alt="Sticker"
                                className="w-32 h-32 sm:w-36 sm:h-36 object-contain drop-shadow-sm"
                              />
                            </div>
                          )}

                          {/* Call Summary Card */}
                          {msg.messageType === 'call' && (
                            <div className="flex items-center gap-2.5 mb-0.5">
                              <div
                                className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
                                  isMine ? 'bg-emerald-500/20 text-emerald-300' : 'bg-emerald-50 text-emerald-700'
                                }`}
                              >
                                <PhoneCall className="w-4 h-4" />
                              </div>
                              <div className="min-w-0">
                                <p className="text-xs font-bold truncate">
                                  {msg.text || 'Messenger Call'}
                                </p>
                              </div>
                            </div>
                          )}

                          {/* Message text */}
                          {msg.text && msg.messageType !== 'call' && (
                            <p
                              className={`text-sm break-words whitespace-pre-wrap leading-relaxed ${
                                msg.messageType === 'payment' ? 'text-xs mt-1' : ''
                              }`}
                            >
                              {msg.text}
                            </p>
                          )}

                          {/* Timestamp + Edited + Checkmarks */}
                          <div
                            className={`flex items-center justify-end gap-1 mt-1 text-[10px] ${
                              msg.messageType === 'payment' && isMine
                                ? 'text-emerald-200'
                                : isMine
                                ? 'text-slate-400'
                                : 'text-slate-400'
                            }`}
                          >
                            {msg.edited && <span>Edited ·</span>}
                            <span>{formatClockTime(msg.createdAt)}</span>
                            {isMine && (
                              <span
                                title={isReadByPeer ? 'Seen' : 'Sent'}
                                className={isReadByPeer ? 'text-emerald-400' : 'text-slate-400'}
                              >
                                {isReadByPeer || isPeerOnline ? (
                                  <CheckCheck className="w-3.5 h-3.5 inline" />
                                ) : (
                                  <Check className="w-3.5 h-3.5 inline" />
                                )}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Quick Hover/Tap Action Buttons */}
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className={`flex items-center gap-0.5 bg-white border border-slate-200 rounded-xl px-1 py-0.5 shadow-xs transition-opacity ${
                            showActions
                              ? 'opacity-100'
                              : 'opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setReactionPickerMsgId((cur) => (cur === msg.id ? null : msg.id))
                            }
                            title="React"
                            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                          >
                            <SmilePlus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingMsg(null);
                              setReplyTarget(msg);
                              setActiveActionMsgId(null);
                            }}
                            title="Reply"
                            className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                          >
                            <CornerUpLeft className="w-3.5 h-3.5" />
                          </button>
                          {msg.text && (
                            <button
                              type="button"
                              onClick={() => {
                                void navigator.clipboard?.writeText(msg.text).catch(() => undefined);
                                setActiveActionMsgId(null);
                              }}
                              title="Copy"
                              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                            >
                              <Copy className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isMine && msg.messageType === 'text' && (
                            <button
                              type="button"
                              onClick={() => {
                                setReplyTarget(null);
                                setEditingMsg(msg);
                                setDraft(msg.text);
                                setActiveActionMsgId(null);
                              }}
                              title="Edit"
                              className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          {isMine && msg.messageType !== 'payment' && (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveActionMsgId(null);
                                void onUnsendMessage(activeConversationId, msg, isLastMessage);
                              }}
                              title="Unsend"
                              className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Floating Reaction Picker */}
                    {showReactPicker && !msg.deleted && (
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="mt-1 bg-white border border-slate-200 rounded-2xl px-2 py-1 shadow-md flex items-center gap-1"
                      >
                        {CHAT_REACTIONS.map((emoji) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() => {
                              setReactionPickerMsgId(null);
                              setActiveActionMsgId(null);
                              void onToggleReaction(
                                activeConversationId,
                                msg.id,
                                emoji,
                                msg.reactions
                              );
                            }}
                            className={`w-8 h-8 rounded-xl text-base flex items-center justify-center hover:bg-slate-100 cursor-pointer ${
                              myReaction === emoji ? 'bg-emerald-50 ring-1 ring-emerald-500' : ''
                            }`}
                          >
                            {emoji}
                          </button>
                        ))}
                      </div>
                    )}

                    {/* Reaction Badges */}
                    {Object.keys(groupedReactions).length > 0 && !msg.deleted && (
                      <div className="flex items-center gap-1 mt-1 px-1">
                        {Object.entries(groupedReactions).map(([emoji, count]) => (
                          <button
                            key={emoji}
                            type="button"
                            onClick={() =>
                              void onToggleReaction(
                                activeConversationId,
                                msg.id,
                                emoji,
                                msg.reactions
                              )
                            }
                            className={`px-2 py-0.5 rounded-full text-xs border shadow-2xs flex items-center gap-1 cursor-pointer ${
                              myReaction === emoji
                                ? 'bg-emerald-50 border-emerald-400 text-emerald-800'
                                : 'bg-white border-slate-200 text-slate-700'
                            }`}
                          >
                            <span>{emoji}</span>
                            {count > 1 && <span className="text-[10px] font-bold">{count}</span>}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </React.Fragment>
              );
            })
          )}

          {/* Live Peer Typing Bubble */}
          {isPeerTyping && (
            <div className="flex justify-start">
              <div className="bg-white border border-slate-200/85 rounded-2xl rounded-bl-md px-4 py-2.5 flex items-center gap-1.5 shadow-2xs">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce" />
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce [animation-delay:150ms]" />
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-bounce [animation-delay:300ms]" />
              </div>
            </div>
          )}
        </div>

        {/* Scroll to Bottom Button */}
        {showScrollBottom && (
          <button
            type="button"
            onClick={() => scrollToBottom('smooth')}
            aria-label="Jump to latest message"
            className="absolute right-4 bottom-20 w-10 h-10 rounded-full bg-white border border-slate-200 shadow-md flex items-center justify-center text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            <ArrowDown className="w-4 h-4" />
          </button>
        )}

        {/* Error & Upload Progress Banners */}
        {(loadError || sendError) && (
          <div className="mx-3 mt-2 px-3.5 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span>{sendError || loadError}</span>
              {!sendError && loadError?.toLowerCase().includes('quota') && (
                <a
                  href={FIRESTORE_QUOTA_UPGRADE_URL}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold underline text-rose-800 hover:text-rose-950"
                >
                  Check Firebase Quota
                </a>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSendError(null)}
              className="text-rose-500 hover:text-rose-700 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {uploadProgress !== null && (
          <div className="mx-3 mt-2 px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200">
            <div className="flex items-center justify-between text-xs font-semibold text-emerald-800 mb-1">
              <span>{uploadLabel || 'Uploading media...'}</span>
              <span className="font-mono-num">{uploadProgress}%</span>
            </div>
            <div className="h-1.5 bg-emerald-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 transition-all"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* Active Reply or Edit Banner */}
        {(replyTarget || editingMsg) && (
          <div className="px-4 py-2 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
            <div className="min-w-0 border-l-2 border-emerald-600 pl-2.5">
              <p className="text-[11px] font-bold text-emerald-700">
                {editingMsg
                  ? 'Editing message'
                  : `Replying to ${
                      replyTarget?.senderUid === currentUser.uid
                        ? 'yourself'
                        : selectedTarget.displayName
                    }`}
              </p>
              <p className="text-xs text-slate-600 truncate">
                {editingMsg
                  ? editingMsg.text
                  : replyTarget?.text ||
                    (replyTarget?.messageType === 'image'
                      ? 'Photo'
                      : replyTarget?.messageType === 'video'
                      ? 'Video'
                      : replyTarget?.messageType === 'audio'
                      ? 'Voice note'
                      : replyTarget?.messageType === 'gif'
                      ? 'GIF'
                      : replyTarget?.messageType === 'sticker'
                      ? 'Sticker'
                      : replyTarget?.messageType === 'call'
                      ? 'Call'
                      : 'Wallet transfer')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setReplyTarget(null);
                setEditingMsg(null);
                if (editingMsg) setDraft('');
              }}
              aria-label="Cancel"
              className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Hidden File Pickers */}
        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          onChange={handlePickPhoto}
          className="hidden"
        />
        <input
          ref={videoInputRef}
          type="file"
          accept="video/*"
          onChange={handlePickVideo}
          className="hidden"
        />

        {/* Tabbed GIF / Sticker / Emoji Drawer */}
        {mediaDrawerOpen && !editingMsg && !recordingVoice && (
          <div className="border-t border-slate-200 bg-slate-50 px-3 py-2.5 space-y-2.5 max-h-64 flex flex-col">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 bg-white p-1 rounded-xl border border-slate-200">
                {(
                  [
                    { id: 'gif', label: 'GIFs' },
                    { id: 'sticker', label: 'Stickers' },
                    { id: 'emoji', label: 'Emojis' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setMediaDrawerTab(t.id)}
                    className={`px-3 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                      mediaDrawerTab === t.id
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              {mediaDrawerTab !== 'emoji' && (
                <input
                  type="text"
                  value={mediaDrawerSearch}
                  onChange={(e) => setMediaDrawerSearch(e.target.value)}
                  placeholder={`Search ${mediaDrawerTab}s...`}
                  className="flex-1 min-w-0 h-8 px-2.5 rounded-xl border border-slate-200 bg-white text-xs text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              )}
              <button
                type="button"
                onClick={() => setMediaDrawerOpen(false)}
                aria-label="Close picker"
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto">
              {mediaDrawerTab === 'emoji' ? (
                <div className="grid grid-cols-8 gap-1.5 py-1">
                  {CHAT_QUICK_EMOJIS.map((em) => (
                    <button
                      key={em}
                      type="button"
                      onClick={() => {
                        setDraft((prev) => prev + em);
                        notifyTyping(draft + em);
                      }}
                      className="h-9 rounded-xl bg-white hover:bg-emerald-50 border border-slate-200/70 text-lg flex items-center justify-center cursor-pointer"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              ) : loadingMediaCatalog ? (
                <div className="h-28 flex items-center justify-center text-slate-400">
                  <Loader2 className="w-5 h-5 animate-spin" />
                </div>
              ) : (
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 py-0.5">
                  {(mediaDrawerTab === 'gif' ? gifCatalog : stickerCatalog)
                    .filter((item) => {
                      const q = mediaDrawerSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        item.label.toLowerCase().includes(q) ||
                        item.category.toLowerCase().includes(q) ||
                        item.tags.some((tag) => tag.includes(q))
                      );
                    })
                    .map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        disabled={sending}
                        onClick={() => void handleSendChatMediaItem(item)}
                        className="group rounded-2xl bg-white border border-slate-200 hover:border-emerald-500 p-1.5 flex flex-col items-center gap-1 cursor-pointer transition-all disabled:opacity-50"
                      >
                        <img
                          src={item.url}
                          alt={item.label}
                          className="w-16 h-16 rounded-xl object-contain"
                        />
                        <span className="text-[10px] font-semibold text-slate-700 truncate w-full text-center">
                          {item.label}
                        </span>
                      </button>
                    ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Composer */}
        {recordingVoice ? (
          <div className="p-3 bg-white border-t border-slate-100 flex items-center justify-between gap-3 pb-safe">
            <button
              type="button"
              onClick={() => stopVoiceRecording(true)}
              aria-label="Cancel voice recording"
              className="min-h-[44px] min-w-[44px] rounded-2xl bg-rose-50 text-rose-600 hover:bg-rose-100 flex items-center justify-center cursor-pointer"
            >
              <Trash2 className="w-4 h-4" />
            </button>
            <div className="flex-1 flex items-center gap-2.5 px-4 py-2.5 rounded-2xl bg-rose-50/70 border border-rose-200">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-pulse" />
              <span className="text-xs font-semibold text-rose-800">Recording voice note</span>
              <span className="ml-auto font-mono-num text-xs font-bold text-rose-700">
                {formatDuration(voiceSeconds)}
              </span>
            </div>
            <button
              type="button"
              onClick={() => stopVoiceRecording(false)}
              aria-label="Send voice note"
              className="min-h-[44px] px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Send className="w-4 h-4" />
              <span>Send</span>
            </button>
          </div>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="p-2.5 sm:p-3 bg-white border-t border-slate-100 flex items-center gap-1 sm:gap-1.5 pb-safe"
          >
            {!editingMsg && (
              <>
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => setMediaDrawerOpen((v) => !v)}
                  aria-label="GIFs, Stickers, and Emojis"
                  title="GIFs, Stickers & Emojis"
                  className={`min-h-[44px] min-w-[40px] rounded-2xl flex items-center justify-center cursor-pointer disabled:opacity-40 transition-colors ${
                    mediaDrawerOpen
                      ? 'bg-emerald-50 text-emerald-700'
                      : 'hover:bg-slate-100 text-slate-600'
                  }`}
                >
                  <Smile className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => imageInputRef.current?.click()}
                  aria-label="Send photo"
                  className="min-h-[44px] min-w-[40px] rounded-2xl hover:bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer disabled:opacity-40"
                >
                  <ImagePlus className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => videoInputRef.current?.click()}
                  aria-label="Send video"
                  className="min-h-[44px] min-w-[40px] rounded-2xl hover:bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer disabled:opacity-40"
                >
                  <Video className="w-5 h-5" />
                </button>
              </>
            )}

            <input
              type="text"
              value={draft}
              onChange={(e) => {
                setSendError(null);
                setDraft(e.target.value);
                notifyTyping(e.target.value);
              }}
              maxLength={1000}
              placeholder={
                editingMsg ? 'Update your message...' : `Message @${selectedTarget.handle}...`
              }
              className="flex-1 min-w-0 min-h-[44px] px-3.5 sm:px-4 rounded-2xl bg-slate-100 focus:bg-white border border-transparent focus:border-emerald-600 focus:outline-none text-sm text-slate-900"
            />

            {draft.trim() || editingMsg ? (
              <button
                type="submit"
                disabled={!draft.trim() || sending}
                aria-label={editingMsg ? 'Save edit' : 'Send message'}
                className="min-h-[44px] min-w-[44px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center disabled:opacity-50 cursor-pointer transition-colors"
              >
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </button>
            ) : (
              <button
                type="button"
                disabled={sending}
                onClick={() => void startVoiceRecording()}
                aria-label="Record voice note"
                className="min-h-[44px] min-w-[44px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center disabled:opacity-50 cursor-pointer transition-colors"
              >
                <Mic className="w-4 h-4" />
              </button>
            )}
          </form>
        )}

        {/* Image Lightbox */}
        {lightboxImage && (
          <div
            onClick={() => setLightboxImage(null)}
            className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          >
            <button
              type="button"
              onClick={() => setLightboxImage(null)}
              aria-label="Close photo"
              className="absolute top-4 right-4 w-11 h-11 rounded-full bg-white/15 text-white flex items-center justify-center hover:bg-white/25 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={lightboxImage}
              alt="Full view"
              className="max-w-full max-h-[88dvh] rounded-2xl object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        )}
      </div>
    );
  }

  // Inbox List View
  return (
    <div className="space-y-4 pb-24 lg:pb-10">
      <div className="bg-white rounded-3xl border border-slate-200/85 p-4 sm:p-5 shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-lg font-bold text-slate-900">Messenger</h1>
            <p className="text-xs text-slate-500">
              {onlineUids.size > 1
                ? `${Math.max(0, onlineUids.size - 1)} active now`
                : 'Real-time chat, voice notes, media & Naira transfers'}
            </p>
          </div>
          {totalUnreadConvs > 0 && (
            <span className="px-2.5 py-1 rounded-xl bg-emerald-600 text-white text-xs font-bold font-mono-num">
              {totalUnreadConvs} unread
            </span>
          )}
        </div>

        {/* Top Section Switcher: Chats | Groups | Calls | JN AI */}
        <div className="grid grid-cols-4 gap-1 bg-slate-100 p-1 rounded-2xl">
          <button
            type="button"
            onClick={() => setSection('chats')}
            className={`min-h-[38px] rounded-xl text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              section === 'chats'
                ? 'bg-emerald-600 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 shrink-0" />
            <span>Chats</span>
            {totalUnreadConvs > 0 && (
              <span
                className={`min-w-[16px] h-4 px-1 rounded-full text-[9px] font-bold font-mono-num flex items-center justify-center ${
                  section === 'chats' ? 'bg-white text-emerald-700' : 'bg-emerald-600 text-white'
                }`}
              >
                {totalUnreadConvs}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSection('groups')}
            className={`min-h-[38px] rounded-xl text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              section === 'groups'
                ? 'bg-emerald-600 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span>Groups</span>
            {groupChats.length > 0 && (
              <span className="text-[10px] font-mono-num opacity-80">{groupChats.length}</span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSection('calls')}
            className={`min-h-[38px] rounded-xl text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              section === 'calls'
                ? 'bg-emerald-600 text-white shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Phone className="w-3.5 h-3.5 shrink-0" />
            <span>Calls</span>
            {missedCallsCount > 0 && (
              <span
                className={`min-w-[16px] h-4 px-1 rounded-full text-[9px] font-bold font-mono-num flex items-center justify-center ${
                  section === 'calls' ? 'bg-white text-rose-600' : 'bg-rose-600 text-white'
                }`}
              >
                {missedCallsCount}
              </span>
            )}
          </button>
          <button
            type="button"
            onClick={() => setSection('ai')}
            className={`min-h-[38px] rounded-xl text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1 transition-colors cursor-pointer ${
              section === 'ai'
                ? 'bg-slate-900 text-white shadow-2xs'
                : 'text-emerald-700 hover:bg-emerald-50'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>JN AI</span>
          </button>
        </div>

        {section === 'chats' && (
          <>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search conversations or @handle..."
                className="w-full min-h-[44px] pl-10 pr-4 rounded-2xl bg-slate-100 focus:bg-white border border-transparent focus:border-emerald-600 focus:outline-none text-sm text-slate-900"
              />
            </div>

            <div className="grid grid-cols-3 gap-1.5 bg-slate-100 p-1 rounded-2xl">
              {(
                [
                  { id: 'all', label: 'All Chats' },
                  { id: 'unread', label: totalUnreadConvs > 0 ? `Unread (${totalUnreadConvs})` : 'Unread' },
                  { id: 'people', label: 'People' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setInboxFilter(tab.id)}
                  className={`min-h-[36px] rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    inboxFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {/* Group Chats & Live Polls */}
      {section === 'groups' && (
        <GroupChatPanel
          currentUser={currentUser}
          profiles={profiles}
          groups={groupChats}
          activeGroupId={activeGroupId}
          messages={groupMessages}
          proUids={proUids}
          isPro={isPro}
          maxGroupMembers={maxGroupMembers}
          maxGroupsCreated={maxGroupsCreated}
          onSelectGroup={onSelectGroup || (() => undefined)}
          onCreateGroup={onCreateGroup || (async () => '')}
          onSendMessage={onSendGroupMessage || (async () => undefined)}
          onCreatePoll={onCreateGroupPoll || (async () => undefined)}
          onVotePoll={onVoteGroupPoll || (async () => undefined)}
          onAddMember={onAddGroupMember || (async () => undefined)}
          onOpenPro={onOpenPro || (() => undefined)}
          ajoCircles={ajoCircles}
          billSplits={billSplits}
          pinSet={pinSet}
          hasBiometric={hasBiometric}
          onVerifyBiometric={onVerifyBiometric}
          onCreateBillSplit={onCreateBillSplit}
          onPayBillSplitShare={onPayBillSplitShare}
          onCreateAjoCircle={onCreateAjoCircle}
          onContributeAjoRound={onContributeAjoRound}
        />
      )}

      {/* JN AI Assistant */}
      {section === 'ai' && (
        <JnAiAssistant currentUser={currentUser} mode="embedded" />
      )}

      {/* Voice & Video Call History */}
      {section === 'calls' && (
        <div className="bg-white rounded-3xl border border-slate-200/85 overflow-hidden shadow-xs">
          <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-500">Recent Calls</h2>
            <span className="text-xs font-mono-num text-slate-400">{callLogs.length}</span>
          </div>
          {callLogs.length === 0 ? (
            <div className="p-8 text-center">
              <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
                <PhoneCall className="w-5 h-5" />
              </div>
              <p className="text-sm font-semibold text-slate-800">No calls yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Start an audio or video call from any chat thread to see your call history here.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {callLogs.map((log) => {
                const isIncoming = log.calleeUid === currentUser.uid;
                const direction: 'incoming' | 'outgoing' = isIncoming ? 'incoming' : 'outgoing';
                const peerUid = isIncoming ? log.callerUid : log.calleeUid;
                const peerName = isIncoming ? log.callerName : log.calleeName;
                const peerHandle = isIncoming ? log.callerHandle : log.calleeHandle;
                const peerAvatar = isIncoming ? log.callerAvatar : log.calleeAvatar;
                const isMissed =
                  log.status === 'missed' ||
                  (direction === 'incoming' && log.status === 'declined');
                const matchedProfile: PublicProfile = profileMap.get(peerUid) || {
                  uid: peerUid,
                  displayName: peerName,
                  handle: peerHandle,
                  avatarUrl: peerAvatar || '',
                  bio: '',
                  location: '',
                  isPublic: true,
                  followersCount: 0,
                  followingCount: 0,
                  postsCount: 0,
                  createdAt: log.createdAt,
                  updatedAt: log.createdAt,
                };
                return (
                  <div
                    key={log.id}
                    className="px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar src={matchedProfile.avatarUrl} name={matchedProfile.displayName} size="md" />
                      <div className="min-w-0">
                        <p className={`text-sm font-bold truncate flex items-center gap-1 ${isMissed ? 'text-rose-600' : 'text-slate-900'}`}>
                          <span className="truncate">{matchedProfile.displayName}</span>
                          <ProBadge uid={matchedProfile.uid} proUids={proUids} size="xs" />
                        </p>
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5">
                          {isMissed ? (
                            <PhoneMissed className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                          ) : direction === 'incoming' ? (
                            <PhoneIncoming className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          ) : (
                            <PhoneOutgoing className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                          )}
                          <span className="capitalize">
                            {isMissed ? 'Missed' : log.status === 'declined' ? 'Declined' : direction} {log.mode}
                          </span>
                          {log.durationSec > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-num">{formatDuration(log.durationSec)}</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span>{formatRelativeTime(log.createdAt)}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {onStartCall && (
                        <>
                          <button
                            type="button"
                            onClick={() => onStartCall(matchedProfile, 'audio')}
                            aria-label={`Audio call ${matchedProfile.displayName}`}
                            className="w-9 h-9 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 flex items-center justify-center cursor-pointer"
                          >
                            <Phone className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onStartCall(matchedProfile, 'video')}
                            aria-label={`Video call ${matchedProfile.displayName}`}
                            className="w-9 h-9 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 flex items-center justify-center cursor-pointer"
                          >
                            <Video className="w-4 h-4" />
                          </button>
                        </>
                      )}
                      {onDeleteCallLog && (
                        <button
                          type="button"
                          onClick={() => void onDeleteCallLog(log.id)}
                          aria-label="Delete call log"
                          className="w-9 h-9 rounded-xl hover:bg-rose-50 text-slate-400 hover:text-rose-600 flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Active Conversations */}
      {section === 'chats' && inboxFilter !== 'people' && (
        <div className="bg-white rounded-3xl border border-slate-200/85 overflow-hidden shadow-xs">
          <div className="px-5 py-3 border-b border-slate-100 flex items-center justify-between">
            <h2 className="text-xs font-semibold text-slate-500">
              {inboxFilter === 'unread' ? 'Unread Conversations' : 'Recent Conversations'}
            </h2>
          </div>
          {filteredConvs.length === 0 ? (
            <div className="p-8 text-center">
              <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-3">
                <MessageSquare className="w-5 h-5" />
              </div>
              <p className="text-sm font-semibold text-slate-800">
                {inboxFilter === 'unread' ? 'All caught up!' : 'No conversations yet'}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {inboxFilter === 'unread'
                  ? 'You have read all your messages.'
                  : 'Tap any friend below to start chatting or send Naira.'}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {filteredConvs.map((conv) => {
                const target = getCounterparty(conv);
                const unread = getUnreadForMe(conv);
                const isOnline = onlineUids.has(target.uid);
                const isTyping = Boolean(typingByConv[conv.id]);
                const isA = conv.participantA === currentUser.uid;
                const peerReadMs = Math.max(
                  toMillis(isA ? conv.lastReadAtB : conv.lastReadAtA),
                  liveReadByConv[conv.id] || 0
                );
                const updatedMs = toMillis(conv.updatedAt);
                const myMsgSeen = conv.lastSenderUid === currentUser.uid && peerReadMs >= updatedMs;

                return (
                  <button
                    key={conv.id}
                    type="button"
                    onClick={() => onSelectTarget(target)}
                    className="w-full px-5 py-3.5 flex items-center gap-3.5 hover:bg-slate-50 transition-colors text-left cursor-pointer min-h-[72px]"
                  >
                    <Avatar
                      src={target.avatarUrl}
                      name={target.displayName}
                      size="md"
                      presence={isOnline ? 'online' : 'offline'}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-bold text-slate-900 truncate flex items-center gap-1">
                          <span className="truncate">{target.displayName}</span>
                          <ProBadge uid={target.uid} proUids={proUids} size="xs" />
                        </p>
                        <span
                          className={`text-xs shrink-0 ${
                            unread > 0 ? 'font-bold text-emerald-600' : 'text-slate-400'
                          }`}
                        >
                          {formatRelativeTime(conv.updatedAt)}
                        </span>
                      </div>

                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <p
                          className={`text-xs truncate flex items-center gap-1 ${
                            isTyping
                              ? 'text-emerald-600 font-semibold'
                              : unread > 0
                              ? 'text-slate-900 font-semibold'
                              : 'text-slate-500'
                          }`}
                        >
                          {isTyping ? (
                            'Typing...'
                          ) : (
                            <>
                              {conv.lastSenderUid === currentUser.uid && (
                                <span className={myMsgSeen ? 'text-emerald-600' : 'text-slate-400'}>
                                  {myMsgSeen ? (
                                    <CheckCheck className="w-3.5 h-3.5 inline mr-0.5" />
                                  ) : (
                                    <Check className="w-3.5 h-3.5 inline mr-0.5" />
                                  )}
                                </span>
                              )}
                              {conv.lastMessageType === 'image' && (
                                <ImageIcon className="w-3.5 h-3.5 inline shrink-0" />
                              )}
                              {conv.lastMessageType === 'video' && (
                                <Film className="w-3.5 h-3.5 inline shrink-0" />
                              )}
                              {conv.lastMessageType === 'audio' && (
                                <Mic className="w-3.5 h-3.5 inline shrink-0" />
                              )}
                              {(conv.lastMessageType === 'gif' || conv.lastMessageType === 'sticker') && (
                                <Sparkles className="w-3.5 h-3.5 inline shrink-0" />
                              )}
                              {conv.lastMessageType === 'call' && (
                                <PhoneCall className="w-3.5 h-3.5 inline shrink-0" />
                              )}
                              <span className="truncate">{conv.lastMessage}</span>
                            </>
                          )}
                        </p>

                        {unread > 0 && (
                          <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold font-mono-num flex items-center justify-center shrink-0">
                            {unread > 99 ? '99+' : unread}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* People Directory */}
      {section === 'chats' && (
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
            {otherUsers.map((person) => {
              const personPresence = formatPresenceStatus(person.uid, onlineUids, lastSeenByUid);
              const isOnline = personPresence.isOnline;
              return (
                <button
                  key={person.uid}
                  type="button"
                  onClick={() => onSelectTarget(person)}
                  className="w-full px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-slate-50 transition-colors text-left cursor-pointer min-h-[64px]"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Avatar
                      src={person.avatarUrl}
                      name={person.displayName}
                      size="md"
                      presence={isOnline ? 'online' : 'offline'}
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 truncate flex items-center gap-1">
                        <span className="truncate">{person.displayName}</span>
                        <ProBadge uid={person.uid} proUids={proUids} size="xs" />
                      </p>
                      <p className={`text-xs truncate ${isOnline ? 'text-emerald-600 font-medium' : 'text-slate-500'}`}>
                        {isOnline ? 'Active now' : `${personPresence.label} · @${person.handle}`}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-emerald-700 shrink-0">Message</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
      )}
    </div>
  );
}
