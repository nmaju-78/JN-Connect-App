import { useEffect, useRef, useState } from 'react';
import {
  Award,
  Bell,
  Clapperboard,
  Compass,
  Crown,
  Flag,
  Home,
  Loader2,
  Megaphone,
  MessageSquare,
  Plus,
  Radio,
  Search,
  Settings,
  ShoppingBag,
  Sparkles,
  User,
  UserPlus,
  Wallet as WalletIcon,
  X,
} from 'lucide-react';
import { AdsStudioModal } from './components/AdsStudioModal';
import { AuthGate } from './components/AuthGate';
import { Avatar } from './components/Avatar';
import { CallOverlay, type ActiveCallSession } from './components/CallOverlay';
import { CommentsSheet } from './components/CommentsSheet';
import { ComposeModal, type ComposeDuetTarget } from './components/ComposeModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExploreView } from './components/ExploreView';
import { FeedView } from './components/FeedView';
import { FindFriendsView } from './components/FindFriendsView';
import { JnAiAssistant } from './components/JnAiAssistant';
import { LiveView } from './components/LiveView';
import { MarketView } from './components/MarketView';
import { MessagesView } from './components/MessagesView';
import { NairaSprayModal } from './components/NairaSprayModal';
import { NotificationsView } from './components/NotificationsView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PagesView } from './components/PagesView';
import { ProBadge } from './components/ProBadge';
import { ProfileView } from './components/ProfileView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReelsView } from './components/ReelsView';
import { RewardsView } from './components/RewardsView';
import { extractMentionHandles } from './components/RichCaption';
import { SettingsView } from './components/SettingsView';
import { SubscriptionView, type MonetizeHubTab } from './components/SubscriptionView';
import { WalletView, type WalletActionMode } from './components/WalletView';
import { FIRESTORE_QUOTA_UPGRADE_URL } from './firebase';
import { useAuthAndProfile } from './hooks/useAuthAndProfile';
import { useChatRealtime, type ChatCallEvent, type ChatCallMode } from './hooks/useChatRealtime';
import { useCommunityFeatures } from './hooks/useCommunityFeatures';
import { useExtraFeatures } from './hooks/useExtraFeatures';
import { useLiveGifts } from './hooks/useLiveGifts';
import { useMonetization } from './hooks/useMonetization';
import { useSocialData } from './hooks/useSocialData';
import { useSubscription } from './hooks/useSubscription';
import { syncWebPushIfSubscribed } from './lib/pushNotifications';
import type { AppTab, BoostPostDraft, FeedAdItem, MediaType, Page, Post, PublicProfile } from './types';

function JnConnectShell() {
  const {
    user,
    authReady,
    profileLoading,
    profile,
    account,
    wallet,
    settings,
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
  } = useAuthAndProfile();

  const {
    posts,
    profiles,
    followingIds,
    followerIds,
    likedPostIds,
    postReactions,
    postPollVotes,
    conversations,
    liveStreams,
    pages,
    followingPageIds,
    stories,
    viewedStoryIds,
    transactions,
    blockedUsers,
    loadingFeed,
    socialQuotaExceeded,
    publishPost,
    editPost,
    repostPost,
    voteOnPostPoll,
    pinProfilePost,
    reportPost,
    fetchProfilesByUids,
    fetchProfileByHandleOrUid,
    deletePost,
    toggleLike,
    toggleReaction,
    addComment,
    deleteComment,
    toggleCommentLike,
    toggleFollow,
    blockUser,
    unblockUser,
    submitSupportTicket,
    sendDirectMessage,
    markConversationRead,
    toggleMessageReaction,
    editDirectMessage,
    unsendDirectMessage,
    lookupPaymentRecipient,
    initializePaystackDeposit,
    verifyPaystackDeposit,
    cancelPaystackDeposit,
    getNigerianBanks,
    resolveBankAccount,
    getBankReceiveAccount,
    checkBankReceiveDeposits,
    executeWalletTransaction,
    verifyWalletPin,
    startLiveStream,
    updateLiveLayout,
    endLiveStream,
    joinLiveViewer,
    leaveLiveViewer,
    likeLiveStream,
    sendLiveComment,
    checkPageHandleAvailable,
    createPage,
    updatePage,
    deletePage,
    toggleFollowPage,
    createStory,
    deleteStory,
    markStoryViewed,
    getStoryViewers,
  } = useSocialData(user?.uid, profile, wallet, settings);

  const {
    onlineUids,
    lastSeenByUid,
    typingByConv,
    liveReadByConv,
    sendTyping: sendChatTyping,
    sendReadPing: sendChatReadPing,
    sendCallSignal,
    subscribeCallEvents,
  } = useChatRealtime(user?.uid || null);

  const extra = useExtraFeatures(user, profile);
  const subscription = useSubscription(user);
  const monetization = useMonetization(user, subscription.status.isOwner, subscription.status.isPro);
  const liveGifts = useLiveGifts(user);
  const community = useCommunityFeatures(
    user,
    profile,
    executeWalletTransaction,
    liveGifts.refreshBalance
  );

  const unreadMessagesCount = conversations.reduce((sum, conv) => {
    if (!profile) return sum;
    const isA = conv.participantA === profile.uid;
    const explicit = isA ? Number(conv.unreadCountA || 0) : Number(conv.unreadCountB || 0);
    if (explicit > 0) return sum + explicit;
    if (conv.lastSenderUid !== profile.uid) {
      const readMs = (isA ? conv.lastReadAtA?.toMillis?.() : conv.lastReadAtB?.toMillis?.()) ?? 0;
      const updatedMs = conv.updatedAt?.toMillis?.() ?? 0;
      if (updatedMs > 0 && readMs === 0) return sum + 1;
    }
    return sum;
  }, 0);

  const [quotaBannerDismissed, setQuotaBannerDismissed] = useState(false);

  const [activeTab, setActiveTab] = useState<AppTab>('feed');
  const [feedSearch, setFeedSearch] = useState('');
  const [highlightedPostId, setHighlightedPostId] = useState<string | null>(null);
  const [pendingProfileLookup, setPendingProfileLookup] = useState<string | null>(null);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeDefaultType, setComposeDefaultType] = useState<MediaType>('photo');
  const [composeDefaultPageId, setComposeDefaultPageId] = useState<string | null>(null);
  const [composeInitialCaption, setComposeInitialCaption] = useState('');
  const [composeDuetTarget, setComposeDuetTarget] = useState<ComposeDuetTarget | null>(null);
  const [sprayTarget, setSprayTarget] = useState<{ post: Post; creator: PublicProfile } | null>(null);
  const [commentsTarget, setCommentsTarget] = useState<{ postId: string; authorName: string } | null>(
    null
  );
  const [chatTarget, setChatTarget] = useState<PublicProfile | null>(null);
  const [viewedProfile, setViewedProfile] = useState<PublicProfile | null>(null);
  const [selectedPageId, setSelectedPageId] = useState<string | null>(null);
  const [openCreatePageInProfile, setOpenCreatePageInProfile] = useState(false);
  const [openProfileEditor, setOpenProfileEditor] = useState(false);
  const [settingsInitialSection, setSettingsInitialSection] = useState<'menu' | 'wallet_pin'>('menu');
  const [walletIntent, setWalletIntent] = useState<{
    mode: WalletActionMode;
    recipient: PublicProfile | null;
  } | null>(null);
  const [returnPaystackRef, setReturnPaystackRef] = useState<string | null>(null);
  const [autoPrepareZip, setAutoPrepareZip] = useState(false);
  const [monetizeTab, setMonetizeTab] = useState<MonetizeHubTab>('pro');
  const [adsStudioOpen, setAdsStudioOpen] = useState(false);
  const [aiDrawerOpen, setAiDrawerOpen] = useState(false);
  const [adsStudioDraft, setAdsStudioDraft] = useState<BoostPostDraft | null>(null);
  const [activeCall, setActiveCall] = useState<ActiveCallSession | null>(null);
  const [incomingCall, setIncomingCall] = useState<ActiveCallSession | null>(null);
  const activeCallRef = useRef<ActiveCallSession | null>(null);
  const incomingCallRef = useRef<ActiveCallSession | null>(null);
  const loggedCallIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  useEffect(() => {
    incomingCallRef.current = incomingCall;
  }, [incomingCall]);

  useEffect(() => {
    const unsub = subscribeCallEvents((ev: ChatCallEvent) => {
      if (!profile) return;
      const fromUid = ev.fromUid;
      const callId = ev.callId;
      if (!fromUid || !callId) return;
      if (ev.type === 'call-invite') {
        if (fromUid === profile.uid) return;
        if (activeCallRef.current || incomingCallRef.current) {
          sendCallSignal({
            type: 'call-busy',
            targetUid: fromUid,
            callId,
          });
          return;
        }
        const knownPeer = profiles.find((p) => p.uid === fromUid);
        const peerProfile: PublicProfile = knownPeer || {
          uid: fromUid,
          handle: ev.callerHandle || 'member',
          displayName: ev.callerName || 'JN Member',
          bio: '',
          work: '',
          school: '',
          relationshipStatus: '',
          avatarUrl: ev.callerAvatar || '',
          coverUrl: '',
          location: '',
          privacyBio: 'public',
          privacyWork: 'public',
          privacySchool: 'public',
          privacyRelationship: 'followers',
          privacyLocation: 'public',
          isPublic: true,
          followersCount: 0,
          followingCount: 0,
          postsCount: 0,
          createdAt: profile.createdAt,
          updatedAt: profile.updatedAt,
        };
        setIncomingCall({
          callId,
          peer: peerProfile,
          mode: ev.callMode === 'video' || ev.mode === 'video' ? 'video' : 'audio',
          direction: 'incoming',
          status: 'ringing',
        });
      } else if (ev.type === 'call-end' || ev.type === 'call-decline') {
        setIncomingCall((curr) => (curr && curr.callId === callId ? null : curr));
      }
    });
    return unsub;
  }, [subscribeCallEvents, profile, profiles, sendCallSignal]);

  useEffect(() => {
    const validTabs = new Set<AppTab>([
      'feed',
      'explore',
      'market',
      'rewards',
      'friends',
      'live',
      'pages',
      'reels',
      'wallet',
      'messages',
      'notifications',
      'pro',
      'profile',
      'settings',
    ]);
    const params = new URLSearchParams(window.location.search);
    const coinRef = params.get('coinRef');
    const marketRef = params.get('marketRef');
    const subRef = params.get('subRef');
    const adRef = params.get('adRef');
    const psRef = params.get('reference') || params.get('trxref');
    const wantsExportZip = params.get('export') === 'zip' || params.get('downloadZip') === '1';
    const postParam = params.get('post');
    const profileParam = params.get('profile');
    const tabParam = params.get('tab') as AppTab | null;
    let urlChanged = false;

    if (marketRef && /^[a-zA-Z0-9_-]{6,100}$/.test(marketRef)) {
      setActiveTab('market');
      void community.verifyPaystackEscrowOrder(marketRef);
      params.delete('marketRef');
      params.delete('reference');
      params.delete('trxref');
      urlChanged = true;
    } else if (coinRef && /^[a-zA-Z0-9_-]{6,100}$/.test(coinRef)) {
      setActiveTab('live');
      void liveGifts.verifyCoinRechargeRef(coinRef);
      params.delete('coinRef');
      params.delete('reference');
      params.delete('trxref');
      urlChanged = true;
    } else if (adRef && /^[a-zA-Z0-9_-]{6,100}$/.test(adRef)) {
      setMonetizeTab('advertise');
      setActiveTab('pro');
      void monetization.verifyAdRef(adRef);
      params.delete('adRef');
      params.delete('reference');
      params.delete('trxref');
      urlChanged = true;
    } else if (subRef && /^[a-zA-Z0-9_-]{6,100}$/.test(subRef)) {
      setMonetizeTab('pro');
      setActiveTab('pro');
      void subscription.verifySubscriptionRef(subRef);
      params.delete('subRef');
      params.delete('reference');
      params.delete('trxref');
      urlChanged = true;
    } else if (psRef && /^[a-zA-Z0-9_-]{6,100}$/.test(psRef)) {
      setReturnPaystackRef(psRef);
      setActiveTab('wallet');
      params.delete('reference');
      params.delete('trxref');
      urlChanged = true;
    } else if (wantsExportZip) {
      setSettingsInitialSection('menu');
      setActiveTab('settings');
      setAutoPrepareZip(true);
      params.delete('export');
      params.delete('downloadZip');
      urlChanged = true;
    } else if (profileParam && /^@?[a-zA-Z0-9_-]{2,60}$/.test(profileParam)) {
      setPendingProfileLookup(profileParam);
      params.delete('profile');
      params.delete('tab');
      urlChanged = true;
    } else if (postParam && /^[a-zA-Z0-9_-]{3,80}$/.test(postParam)) {
      setHighlightedPostId(postParam);
      setActiveTab('feed');
      params.delete('post');
      params.delete('tab');
      urlChanged = true;
    } else if (tabParam && validTabs.has(tabParam)) {
      setActiveTab(tabParam);
      params.delete('tab');
      urlChanged = true;
    }

    if (urlChanged) {
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, [user?.uid]);

  useEffect(() => {
    if (!pendingProfileLookup || !user || !profile) return;
    let cancelled = false;
    void fetchProfileByHandleOrUid(pendingProfileLookup).then((found) => {
      if (cancelled) return;
      setPendingProfileLookup(null);
      if (found) {
        setViewedProfile(found);
        setActiveTab('profile');
      }
    });
    return () => {
      cancelled = true;
    };
  }, [pendingProfileLookup, user, profile, fetchProfileByHandleOrUid]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const validTabs = new Set<AppTab>([
      'feed',
      'explore',
      'market',
      'rewards',
      'friends',
      'live',
      'pages',
      'reels',
      'wallet',
      'messages',
      'notifications',
      'pro',
      'profile',
      'settings',
    ]);
    const onSwMessage = (event: MessageEvent) => {
      const payload = event.data as { type?: string; url?: string } | null;
      if (!payload || payload.type !== 'jn-notification-click') return;
      try {
        const parsed = new URL(payload.url || '/', window.location.origin);
        const tabParam = parsed.searchParams.get('tab') as AppTab | null;
        if (tabParam && validTabs.has(tabParam)) {
          setActiveTab(tabParam);
        }
      } catch {
        // ignore malformed URL
      }
    };
    navigator.serviceWorker.addEventListener('message', onSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', onSwMessage);
    };
  }, []);

  useEffect(() => {
    if (!user || !settings) return;
    void syncWebPushIfSubscribed(user, settings);
  }, [user?.uid, settings?.uid]);

  if (!authReady || (user && profileLoading)) {
    return (
      <div className="min-h-screen bg-[#F0F2F5] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <img src="/icon.svg" alt="JN CONNECT" className="w-16 h-16 rounded-2xl shadow-sm" />
          <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
          <p className="font-display text-sm font-bold text-slate-700">JN CONNECT</p>
        </div>
      </div>
    );
  }

  if (user && !profileLoading && firestoreError && (!profile || !wallet)) {
    let readableErr = firestoreError;
    try {
      const parsed = JSON.parse(firestoreError) as { error?: string };
      if (parsed.error) readableErr = parsed.error;
    } catch {
      // Keep original message
    }
    return (
      <div className="min-h-screen bg-[#F0F2F5] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="space-y-1.5">
            <h2 className="font-display text-lg font-bold text-slate-900">
              {quotaExceeded ? 'Daily Database Limit Reached' : 'Could Not Load Your Account'}
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed break-words">
              {quotaExceeded
                ? 'This Firebase free-tier database reached its daily read quota. Retry shortly or switch accounts.'
                : readableErr}
            </p>
          </div>
          {quotaExceeded && (
            <a
              href={FIRESTORE_QUOTA_UPGRADE_URL}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center justify-center w-full min-h-[40px] px-3 rounded-xl bg-emerald-50 text-emerald-800 font-semibold text-xs hover:bg-emerald-100 transition-colors"
            >
              Manage Database in Firebase Console
            </a>
          )}
          <div className="flex flex-col sm:flex-row gap-2">
            <button
              type="button"
              onClick={retryProfileSync}
              className="flex-1 min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer"
            >
              Retry Connection
            </button>
            <button
              type="button"
              onClick={() => void logout()}
              className="flex-1 min-h-[44px] rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!user || !profile || !wallet || !settings) {
    return (
      <AuthGate
        user={user}
        authBusy={authBusy}
        authError={authError}
        authInfo={authInfo}
        phoneE164Pending={phoneE164Pending}
        phoneOtpSent={phoneOtpSent}
        phoneCooldownSeconds={phoneCooldownSeconds}
        onSetAuthError={setAuthError}
        onClearAuthFeedback={clearAuthFeedback}
        onGoogleSignIn={signInWithGoogle}
        onSignUpWithEmail={signUpWithEmail}
        onSignInWithEmail={signInWithEmail}
        onSendPasswordReset={sendPasswordReset}
        onStartPhoneOtp={startPhoneOtp}
        onConfirmPhoneOtp={confirmPhoneOtp}
        onResetPhoneAuth={resetPhoneAuth}
        onSignOut={logout}
        onCheckHandle={checkHandleAvailable}
        onRegister={registerProfile}
      />
    );
  }

  const openCompose = (type: MediaType = 'photo', pageId: string | null = null) => {
    document.querySelectorAll('video').forEach((video) => {
      video.muted = true;
      if (!video.paused) video.pause();
    });
    setComposeDefaultType(type);
    setComposeDefaultPageId(pageId);
    setComposeOpen(true);
  };

  const openPagesView = (pageId?: string) => {
    setSelectedPageId(pageId ?? null);
    setActiveTab('pages');
  };

  const openCreatePageFromProfile = () => {
    setViewedProfile(null);
    setOpenCreatePageInProfile(true);
    setActiveTab('profile');
  };

  const openChatWith = (target: PublicProfile) => {
    setChatTarget(target);
    setActiveTab('messages');
  };

  const openSendMoneyTo = (target: PublicProfile) => {
    setWalletIntent({ mode: 'transfer', recipient: target });
    setActiveTab('wallet');
  };

  const openProfileView = (target: PublicProfile) => {
    setOpenCreatePageInProfile(false);
    setViewedProfile(target);
    setActiveTab('profile');
  };

  const notifyMentionedHandles = async (text: string, refId?: string) => {
    const handles = extractMentionHandles(text).slice(0, 5);
    if (handles.length === 0) return;
    await Promise.all(
      handles.map(async (h) => {
        const target = await fetchProfileByHandleOrUid(h);
        if (!target || target.uid === profile.uid) return;
        await extra.createNotification({
          targetUid: target.uid,
          type: 'comment',
          title: `${profile.displayName} mentioned you`,
          body: text.slice(0, 120) || `@${profile.handle} mentioned you.`,
          targetTab: 'feed',
          targetRefId: refId || '',
        });
      })
    );
  };

  const handlePublishPost = async (input: Parameters<typeof publishPost>[0]) => {
    const postId = await publishPost(input);
    if (input.caption) {
      void notifyMentionedHandles(input.caption, postId);
    }
    return postId;
  };

  const handleRepostPost = async (sourcePost: (typeof posts)[number], quoteText: string) => {
    const newId = await repostPost(sourcePost, quoteText);
    if (sourcePost.authorUid !== profile.uid) {
      void extra.createNotification({
        targetUid: sourcePost.authorUid,
        type: 'like',
        title: `${profile.displayName} reposted your post`,
        body: quoteText
          ? quoteText.slice(0, 100)
          : sourcePost.caption
          ? sourcePost.caption.slice(0, 100)
          : 'Shared your post to their followers.',
        targetTab: 'feed',
        targetRefId: newId,
      });
    }
    if (quoteText) {
      void notifyMentionedHandles(quoteText, newId);
    }
    return newId;
  };

  const handleAddComment = async (
    postId: string,
    text: string,
    replyTo?: { id: string; authorName: string }
  ) => {
    const commentId = await addComment(postId, text, replyTo);
    const post = posts.find((p) => p.id === postId);
    if (post && post.authorUid !== profile.uid) {
      void extra.createNotification({
        targetUid: post.authorUid,
        type: 'comment',
        title: `${profile.displayName} commented on your post`,
        body: text.slice(0, 120),
        targetTab: 'feed',
        targetRefId: postId,
      });
    }
    void notifyMentionedHandles(text, postId);
    return commentId;
  };

  const handleClickHashtag = (tag: string) => {
    setFeedSearch(tag);
    setViewedProfile(null);
    setActiveTab('feed');
  };

  const openSettings = (section: 'menu' | 'wallet_pin' = 'menu') => {
    setSettingsInitialSection(section);
    setActiveTab('settings');
  };

  const openMonetizeHub = (initial: MonetizeHubTab = 'pro') => {
    setMonetizeTab(initial === 'owner' && !subscription.status.isOwner ? 'pro' : initial);
    setActiveTab('pro');
  };

  const openAdsStudio = (draft?: BoostPostDraft) => {
    monetization.clearFeedback();
    setAdsStudioDraft(draft || null);
    setAdsStudioOpen(true);
  };

  const handleAdClick = async (ad: FeedAdItem) => {
    const resolved = (await monetization.recordClick(ad.id)) || ad.targetUrl;
    if (!resolved) return;
    if (resolved === 'app:pro') {
      openMonetizeHub('pro');
      return;
    }
    if (resolved === 'app:ads') {
      openAdsStudio();
      return;
    }
    if (resolved.startsWith('app:profile:')) {
      const targetUid = resolved.slice('app:profile:'.length);
      const found = profiles.find((p) => p.uid === targetUid);
      if (found) openProfileView(found);
      return;
    }
    if (resolved.startsWith('app:')) {
      const mapped = resolved.slice(4) as AppTab;
      if (['feed', 'friends', 'live', 'pages', 'reels', 'wallet', 'messages'].includes(mapped)) {
        switchMainTab(mapped);
      }
      return;
    }
    try {
      const parsed = new URL(resolved);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        const link = document.createElement('a');
        link.href = parsed.toString();
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        document.body.appendChild(link);
        link.click();
        link.remove();
      }
    } catch {
      // Ignore invalid URL
    }
  };

  const handleStartCall = (target: PublicProfile, mode: ChatCallMode) => {
    if (!profile || activeCall || target.uid === profile.uid) return;
    const callId = `call_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const sent = sendCallSignal({
      type: 'call-invite',
      targetUid: target.uid,
      callId,
      callMode: mode,
      mode,
      callerName: profile.displayName,
      fromName: profile.displayName,
      callerHandle: profile.handle,
      fromHandle: profile.handle,
      callerAvatar: profile.avatarUrl && !profile.avatarUrl.startsWith('data:') ? profile.avatarUrl : '',
      fromAvatar: profile.avatarUrl && !profile.avatarUrl.startsWith('data:') ? profile.avatarUrl : '',
    });
    if (!sent) return;
    setActiveCall({
      callId,
      peer: target,
      mode,
      direction: 'outgoing',
      status: 'ringing',
    });
  };

  const handleAcceptIncomingCall = () => {
    if (!incomingCall) return;
    sendCallSignal({
      type: 'call-accept',
      targetUid: incomingCall.peer.uid,
      callId: incomingCall.callId,
      callMode: incomingCall.mode,
      mode: incomingCall.mode,
    });
    setActiveCall({
      ...incomingCall,
      status: 'connected',
    });
    setIncomingCall(null);
  };

  const handleDeclineIncomingCall = () => {
    if (!incomingCall) return;
    sendCallSignal({
      type: 'call-decline',
      targetUid: incomingCall.peer.uid,
      callId: incomingCall.callId,
    });
    if (profile) {
      void extra.recordCallLog({
        callId: incomingCall.callId,
        caller: incomingCall.peer,
        callee: profile,
        mode: incomingCall.mode,
        status: 'declined',
        durationSec: 0,
      });
    }
    setIncomingCall(null);
  };

  const handleEndActiveCall = (
    outcome: 'completed' | 'missed' | 'declined' | 'unavailable',
    durationSec: number
  ) => {
    const ended = activeCallRef.current;
    setActiveCall(null);
    if (!ended || loggedCallIdsRef.current.has(ended.callId)) return;
    loggedCallIdsRef.current.add(ended.callId);
    if (profile) {
      void extra.recordCallLog({
        callId: ended.callId,
        caller: ended.direction === 'outgoing' ? profile : ended.peer,
        callee: ended.direction === 'outgoing' ? ended.peer : profile,
        mode: ended.mode,
        status: outcome,
        durationSec,
      });
    }
    if (ended.direction === 'outgoing') {
      const m = Math.floor(Math.max(0, durationSec) / 60);
      const s = Math.max(0, durationSec) % 60;
      const durationStr = `${m}:${s.toString().padStart(2, '0')}`;
      const callLabel = ended.mode === 'video' ? 'Video call' : 'Voice call';
      const summary =
        outcome === 'completed'
          ? `${callLabel} · ${durationStr}`
          : outcome === 'declined'
          ? `Declined ${callLabel.toLowerCase()}`
          : outcome === 'unavailable'
          ? `Unanswered ${callLabel.toLowerCase()} (offline)`
          : `Missed ${callLabel.toLowerCase()}`;
      void sendDirectMessage(ended.peer, summary, 'call', 0).catch(() => undefined);
      if (outcome === 'missed' || outcome === 'unavailable') {
        void extra.createNotification({
          targetUid: ended.peer.uid,
          type: 'call',
          title: `Missed ${callLabel.toLowerCase()}`,
          body: `${profile?.displayName || 'Someone'} tried calling you.`,
          targetTab: 'messages',
        });
      }
    }
  };

  const switchMainTab = (tabId: AppTab) => {
    if (tabId === 'profile') {
      setViewedProfile(null);
      setOpenCreatePageInProfile(false);
    }
    if (tabId === 'pages') {
      setSelectedPageId(null);
    }
    if (tabId !== 'messages') setChatTarget(null);
    if (tabId === 'settings') setSettingsInitialSection('menu');
    setActiveTab(tabId);
  };

  const isReels = activeTab === 'reels';
  const isFeed = activeTab === 'feed';
  const discoverRightRail = profiles.filter((p) => p.uid !== profile.uid).slice(0, 6);
  const ownedPages = pages.filter((pg) => pg.ownerUid === profile.uid);
  const activeProfileTarget =
    viewedProfile && viewedProfile.uid !== profile.uid
      ? profiles.find((p) => p.uid === viewedProfile.uid) || viewedProfile
      : profile;

  const activeLiveCount = liveStreams.filter((stream) => stream.status === 'live').length;

  const topTabs: Array<{ id: AppTab; label: string; icon: typeof Home }> = [
    { id: 'feed', label: 'Home', icon: Home },
    { id: 'friends', label: 'Add Friends', icon: UserPlus },
    { id: 'pages', label: 'Pages', icon: Flag },
    { id: 'live', label: 'Live', icon: Radio },
    { id: 'reels', label: 'Reels', icon: Clapperboard },
    { id: 'messages', label: 'Messages', icon: MessageSquare },
    { id: 'wallet', label: 'Wallet', icon: WalletIcon },
  ];

  return (
    <div className={`min-h-screen ${isReels ? 'bg-zinc-950 lg:bg-[#F0F2F5]' : 'bg-[#F0F2F5]'}`}>
      {/* Desktop FB-Style Top Navigation Bar */}
      <header className="hidden lg:flex sticky top-0 z-30 h-14 bg-white border-b border-slate-200 px-5 items-center justify-between gap-4 shadow-2xs">
        {/* Left: Official Logo + Search */}
        <div className="flex items-center gap-2.5 w-[290px] shrink-0">
          <button
            type="button"
            onClick={() => switchMainTab('feed')}
            className="flex items-center gap-2 cursor-pointer shrink-0"
            aria-label="JN CONNECT Home"
          >
            <img src="/icon.svg" alt="JN CONNECT" className="w-9 h-9 rounded-xl" />
          </button>
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={feedSearch}
              onChange={(e) => {
                setFeedSearch(e.target.value);
                if (activeTab !== 'feed') setActiveTab('feed');
              }}
              placeholder="Search JN CONNECT..."
              className="w-full h-9 pl-9 pr-8 rounded-xl bg-[#F0F2F5] focus:bg-white border border-transparent focus:border-emerald-600 focus:outline-none text-xs text-slate-900"
            />
            {feedSearch && (
              <button
                type="button"
                onClick={() => setFeedSearch('')}
                aria-label="Clear search"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Center: FB-style Icon Tabs with Emerald Underline */}
        <nav aria-label="Main navigation" className="flex items-center h-full max-w-2xl flex-1 justify-center gap-1">
          {topTabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            const showLiveDot = tab.id === 'live' && activeLiveCount > 0;
            const showUnreadBadge = tab.id === 'messages' && unreadMessagesCount > 0;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => switchMainTab(tab.id)}
                title={tab.label}
                aria-label={tab.label}
                className={`relative h-full flex-1 max-w-[104px] flex items-center justify-center border-b-[3px] transition-colors cursor-pointer ${
                  active
                    ? 'border-emerald-600 text-emerald-600'
                    : 'border-transparent text-slate-500 hover:bg-slate-100 rounded-lg my-1 h-[calc(100%-8px)]'
                }`}
              >
                <Icon className="w-5 h-5" />
                {showLiveDot && (
                  <span
                    aria-hidden="true"
                    className="absolute top-3 right-[calc(50%-14px)] w-2 h-2 rounded-full bg-rose-600 ring-2 ring-white"
                  />
                )}
                {showUnreadBadge && (
                  <span className="absolute top-2.5 right-[calc(50%-20px)] min-w-[16px] h-4 px-1 rounded-full bg-emerald-600 text-white text-[9px] font-bold flex items-center justify-center ring-2 ring-white">
                    {unreadMessagesCount > 9 ? '9+' : unreadMessagesCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right: Create, JN AI, Notifications, Pro, Settings, Profile */}
        <div className="flex items-center justify-end gap-1.5 w-[350px] shrink-0">
          <button
            type="button"
            onClick={() => setAiDrawerOpen(true)}
            aria-label="JN AI Assistant"
            title="JN AI Assistant"
            className="h-9 px-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
            <span>JN AI</span>
          </button>

          <button
            type="button"
            onClick={() => openCompose('photo')}
            className="h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Create</span>
          </button>

          <button
            type="button"
            onClick={() => switchMainTab('notifications')}
            aria-label="Notifications"
            title="Notifications"
            className={`relative h-9 w-9 rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
              activeTab === 'notifications'
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-[#F0F2F5] hover:bg-slate-200 text-slate-700'
            }`}
          >
            <Bell className="w-4 h-4" />
            {extra.unreadNotifCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center ring-2 ring-white">
                {extra.unreadNotifCount > 9 ? '9+' : extra.unreadNotifCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => switchMainTab('pro')}
            aria-label="JN Pro"
            title={subscription.status.isOwner ? 'JN Pro (Owner)' : subscription.status.isPro ? 'JN Pro Active' : 'Upgrade to JN Pro'}
            className={`h-9 px-2.5 rounded-xl flex items-center gap-1 text-xs font-bold cursor-pointer transition-colors ${
              activeTab === 'pro' || subscription.status.isPro
                ? 'bg-amber-100 text-amber-800 hover:bg-amber-200'
                : 'bg-[#F0F2F5] hover:bg-amber-50 text-slate-700'
            }`}
          >
            <Crown className="w-3.5 h-3.5" />
            <span>Pro</span>
          </button>

          <button
            type="button"
            onClick={() => openSettings('menu')}
            aria-label="Settings"
            className={`h-9 w-9 rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
              activeTab === 'settings'
                ? 'bg-emerald-50 text-emerald-700'
                : 'bg-[#F0F2F5] hover:bg-slate-200 text-slate-700'
            }`}
          >
            <Settings className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => openProfileView(profile)}
            aria-label="Your profile"
            className="cursor-pointer rounded-full"
          >
            <Avatar src={profile.avatarUrl} name={profile.displayName} size="xs" />
          </button>
        </div>
      </header>

      {/* Mobile Top Bar (Compact 52px, hidden on Reels) */}
      {!isReels && (
        <header className="lg:hidden sticky top-0 z-30 h-[52px] px-3 bg-white/95 backdrop-blur-md border-b border-slate-200 flex items-center justify-between gap-2 pt-safe">
          <button
            type="button"
            onClick={() => switchMainTab('feed')}
            className="flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <img src="/icon.svg" alt="JN CONNECT" className="w-7 h-7 rounded-lg" />
            <span className="font-display text-[15px] font-extrabold tracking-tight text-emerald-700">
              JN CONNECT
            </span>
          </button>

          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => setAiDrawerOpen(true)}
              aria-label="JN AI Assistant"
              title="JN AI Assistant"
              className="min-h-[36px] min-w-[36px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => switchMainTab('friends')}
              aria-label="Add Friends"
              title="Add Friends"
              className={`min-h-[36px] min-w-[36px] sm:px-2.5 rounded-xl flex items-center justify-center gap-1 text-[11px] font-bold cursor-pointer transition-colors ${
                activeTab === 'friends'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
              }`}
            >
              <UserPlus className="w-4 h-4 sm:w-3.5 sm:h-3.5 shrink-0" />
              <span className="hidden sm:inline whitespace-nowrap">Add Friends</span>
            </button>

            <button
              type="button"
              onClick={() => switchMainTab('notifications')}
              aria-label="Notifications"
              className={`relative min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                activeTab === 'notifications'
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Bell className="w-4 h-4" />
              {extra.unreadNotifCount > 0 && (
                <span className="absolute top-1 right-1 min-w-[14px] h-3.5 px-1 rounded-full bg-rose-600 text-white text-[8px] font-bold flex items-center justify-center">
                  {extra.unreadNotifCount > 9 ? '9+' : extra.unreadNotifCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => switchMainTab('pro')}
              aria-label="JN Pro"
              className={`min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                activeTab === 'pro' || subscription.status.isPro
                  ? 'bg-amber-100 text-amber-800'
                  : 'text-amber-600 hover:bg-amber-50'
              }`}
            >
              <Crown className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => openProfileView(profile)}
              aria-label="Open profile"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center cursor-pointer"
            >
              <Avatar src={profile.avatarUrl} name={profile.displayName} size="xs" />
            </button>
          </div>
        </header>
      )}

      {(quotaExceeded || socialQuotaExceeded) && !quotaBannerDismissed && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 text-xs text-amber-950">
          <div className="w-full max-w-[1680px] mx-auto flex flex-wrap items-center justify-between gap-2">
            <p className="font-medium">
              Firebase free-tier daily read limit reached (resets at midnight Pacific). Showing
              cached data where available.
            </p>
            <div className="flex items-center gap-3">
              <a
                href={FIRESTORE_QUOTA_UPGRADE_URL}
                target="_blank"
                rel="noreferrer"
                className="font-semibold underline text-amber-900 hover:text-amber-950"
              >
                Check Quota in Firebase Console
              </a>
              <button
                type="button"
                onClick={() => setQuotaBannerDismissed(true)}
                aria-label="Dismiss quota notice"
                className="p-1 rounded-lg hover:bg-amber-100 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Responsive Shell: Full-bleed edge-to-edge Feed/Reels like Facebook */}
      <div
        className={
          isReels
            ? 'w-full p-0'
            : isFeed
            ? 'w-full max-w-[1680px] mx-auto lg:px-4 lg:py-4 grid grid-cols-1 lg:grid-cols-[248px_minmax(0,680px)_268px] xl:grid-cols-[280px_minmax(0,740px)_300px] lg:justify-between gap-0 lg:gap-5'
            : 'max-w-[1320px] mx-auto lg:px-5 lg:py-5 grid grid-cols-1 lg:grid-cols-12 gap-5'
        }
      >
        {/* Desktop Left Shortcut Rail */}
        <aside
          className={
            isReels
              ? 'hidden'
              : `hidden lg:flex ${isFeed ? '' : 'lg:col-span-3'} flex-col justify-between sticky top-[72px] h-[calc(100dvh-88px)] overflow-y-auto no-scrollbar`
          }
        >
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => openProfileView(profile)}
              className="w-full px-3 py-2.5 rounded-2xl hover:bg-white flex items-center gap-3 transition-colors text-left cursor-pointer"
            >
              <Avatar
                src={profile.avatarUrl}
                name={profile.displayName}
                size="sm"
                presence={onlineUids.has(profile.uid) ? 'online' : 'offline'}
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-slate-900 truncate">{profile.displayName}</p>
                <p className="text-[11px] text-slate-500 truncate font-mono">@{profile.handle}</p>
              </div>
            </button>

            <nav className="space-y-1 pt-1">
              {(
                [
                  { id: 'feed', label: 'News Feed', icon: Home },
                  { id: 'explore', label: 'Explore & Trends', icon: Compass },
                  { id: 'market', label: 'JN Market', icon: ShoppingBag },
                  { id: 'rewards', label: 'Streaks & Rewards', icon: Award },
                  { id: 'friends', label: 'Add Friends', icon: UserPlus },
                  { id: 'notifications', label: 'Notifications', icon: Bell },
                  { id: 'pages', label: 'Pages', icon: Flag },
                  { id: 'live', label: 'Live Broadcasts', icon: Radio },
                  { id: 'reels', label: 'Video & Reels', icon: Clapperboard },
                  { id: 'messages', label: 'Messenger', icon: MessageSquare },
                  { id: 'wallet', label: 'JN Naira Wallet', icon: WalletIcon },
                  { id: 'pro', label: subscription.status.isOwner ? 'Pro & Revenue' : 'Pro & Ads', icon: Crown },
                  { id: 'profile', label: 'Profile', icon: User },
                  { id: 'settings', label: 'Settings & Privacy', icon: Settings },
                ] as Array<{ id: AppTab; label: string; icon: typeof Home }>
              ).map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => switchMainTab(item.id)}
                    className={`w-full min-h-[42px] px-3.5 rounded-2xl flex items-center justify-between gap-3 text-sm font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-600 text-white shadow-2xs'
                        : 'text-slate-700 hover:bg-white hover:text-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="w-5 h-5 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.id === 'notifications' && extra.unreadNotifCount > 0 && (
                      <span
                        className={`text-[11px] font-mono-num px-2 py-0.5 rounded-md font-bold ${
                          active ? 'bg-white/20 text-white' : 'bg-rose-600 text-white'
                        }`}
                      >
                        {extra.unreadNotifCount > 99 ? '99+' : extra.unreadNotifCount}
                      </span>
                    )}
                    {item.id === 'live' && activeLiveCount > 0 && (
                      <span
                        className={`text-[11px] font-mono-num px-2 py-0.5 rounded-md ${
                          active ? 'bg-white/20 text-white' : 'bg-rose-50 text-rose-700'
                        }`}
                      >
                        {activeLiveCount} Live
                      </span>
                    )}
                    {item.id === 'messages' && unreadMessagesCount > 0 && (
                      <span
                        className={`text-[11px] font-mono-num px-2 py-0.5 rounded-md font-bold ${
                          active ? 'bg-white/20 text-white' : 'bg-emerald-600 text-white'
                        }`}
                      >
                        {unreadMessagesCount > 99 ? '99+' : unreadMessagesCount}
                      </span>
                    )}
                    {item.id === 'pro' && (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${
                          active
                            ? 'bg-white/20 text-white'
                            : subscription.status.isOwner
                            ? 'bg-amber-100 text-amber-800'
                            : subscription.status.isPro
                            ? 'bg-emerald-100 text-emerald-800'
                            : 'bg-amber-50 text-amber-700'
                        }`}
                      >
                        {subscription.status.isOwner ? 'OWNER' : subscription.status.isPro ? 'ACTIVE' : 'UPGRADE'}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>

            <div className="pt-2">
              <button
                type="button"
                onClick={() => openCompose('photo')}
                className="w-full min-h-[46px] px-4 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Create Post or Reel</span>
              </button>
            </div>
          </div>

          <div className="pt-3">
            <PWAInstallButton variant="button" />
          </div>
        </aside>

        {/* Center Main Stage */}
        <main
          className={
            isReels
              ? 'w-full p-0'
              : isFeed
              ? 'w-full min-w-0 px-0 pt-0'
              : 'lg:col-span-6 px-2.5 sm:px-4 lg:px-0 pt-3 lg:pt-0'
          }
        >
          {activeTab === 'feed' && (
            <FeedView
              currentUser={profile}
              posts={posts}
              profiles={profiles}
              pages={pages}
              liveStreams={liveStreams}
              followingIds={followingIds}
              onlineUids={onlineUids}
              lastSeenByUid={lastSeenByUid}
              likedPostIds={likedPostIds}
              postReactions={postReactions}
              postPollVotes={postPollVotes}
              stories={stories}
              viewedStoryIds={viewedStoryIds}
              loading={loadingFeed}
              searchQuery={feedSearch}
              highlightedPostId={highlightedPostId}
              activeLiveCount={activeLiveCount}
              isPro={subscription.status.isPro}
              feedAds={monetization.feedAds}
              adsFrequency={monetization.adConfig.adsFrequency}
              adsenseClientId={monetization.adConfig.adsenseClientId}
              adsenseSlotId={monetization.adConfig.adsenseSlotId}
              onClearSearch={() => setFeedSearch('')}
              onClearHighlight={() => setHighlightedPostId(null)}
              onOpenCompose={(type) => openCompose(type, null)}
              onOpenLive={() => switchMainTab('live')}
              onOpenPages={openPagesView}
              onCreateStory={createStory}
              onDeleteStory={deleteStory}
              onMarkStoryViewed={markStoryViewed}
              onGetStoryViewers={getStoryViewers}
              onSendStoryReply={(target, text) => sendDirectMessage(target, text, 'text', 0)}
              onToggleLike={toggleLike}
              onToggleReaction={async (postId, emoji) => {
                await toggleReaction(postId, emoji);
                const post = posts.find((p) => p.id === postId);
                if (post && post.authorUid !== profile.uid) {
                  void extra.createNotification({
                    targetUid: post.authorUid,
                    type: 'like',
                    title: `${profile.displayName} reacted ${emoji}`,
                    body: post.caption ? post.caption.slice(0, 80) : 'Reacted to your post.',
                    targetTab: 'feed',
                    targetRefId: postId,
                  });
                }
              }}
              onOpenComments={(postId, authorName) => setCommentsTarget({ postId, authorName })}
              onDeletePost={deletePost}
              onVotePoll={voteOnPostPoll}
              onEditPost={editPost}
              onRepostPost={handleRepostPost}
              onPinPost={pinProfilePost}
              onReportPost={reportPost}
              onBlockUser={blockUser}
              onResolveMention={fetchProfileByHandleOrUid}
              onToggleFollow={async (target) => {
                const wasFollowing = followingIds.has(target.uid);
                await toggleFollow(target);
                if (!wasFollowing && target.uid !== profile.uid) {
                  void extra.createNotification({
                    targetUid: target.uid,
                    type: 'follow',
                    title: `${profile.displayName} followed you`,
                    body: `@${profile.handle} is now following you.`,
                    targetTab: 'friends',
                  });
                }
              }}
              onOpenChat={openChatWith}
              onOpenSendMoney={openSendMoneyTo}
              onViewProfile={openProfileView}
              onOpenFriends={() => switchMainTab('friends')}
              onOpenPro={() => openMonetizeHub('pro')}
              onOpenAdsStudio={openAdsStudio}
              onAdImpression={(adId) => void monetization.recordImpression(adId)}
              onAdClick={handleAdClick}
              savedPostIds={extra.savedPostIds}
              proUids={subscription.proUids}
              onToggleSavePost={extra.toggleSavePost}
              sprayByPost={community.sprayByPost}
              activeSprayBurst={community.activeSprayBurst}
              onOpenSpray={(post, creator) => setSprayTarget({ post, creator })}
              onStartDuet={(post, mode) => {
                setComposeDuetTarget({
                  postId: post.id,
                  mode,
                  authorName: post.authorName,
                  authorHandle: post.authorHandle,
                  mediaUrl: post.mediaUrl,
                });
                setComposeDefaultType('video');
                setComposeInitialCaption('');
                setComposeOpen(true);
              }}
              onOpenTab={switchMainTab}
            />
          )}

          {activeTab === 'explore' && (
            <ExploreView
              currentUser={profile}
              posts={posts}
              profiles={profiles}
              pages={pages}
              challenges={community.challenges}
              sprayByPost={community.sprayByPost}
              busy={community.busy}
              onJoinChallenge={community.joinChallenge}
              onCreateChallenge={community.createChallenge}
              onPostToChallenge={(tag) => {
                setComposeDuetTarget(null);
                setComposeInitialCaption(`${tag} `);
                setComposeDefaultType('photo');
                setComposeOpen(true);
              }}
              onStartDuet={(post, mode) => {
                setComposeDuetTarget({
                  postId: post.id,
                  mode,
                  authorName: post.authorName,
                  authorHandle: post.authorHandle,
                  mediaUrl: post.mediaUrl,
                });
                setComposeDefaultType('video');
                setComposeInitialCaption('');
                setComposeOpen(true);
              }}
              onViewProfile={openProfileView}
              onOpenPages={(pageId) => openPagesView(pageId)}
            />
          )}

          {activeTab === 'market' && (
            <MarketView
              currentUser={profile}
              ownedPages={ownedPages}
              listings={community.listings}
              orders={community.myOrders}
              sellerBalance={community.sellerBalance}
              payouts={community.marketPayouts}
              paymentMode={community.marketPaymentMode}
              pinSet={settings.pinSet}
              hasBiometric={Boolean(settings.biometricLock)}
              busy={community.busy}
              error={community.error}
              info={community.info}
              onVerifyBiometric={async () => (await verifyWalletBiometric()) || null}
              onCreateListing={community.createListing}
              onDeleteListing={community.deleteListing}
              onPlaceWalletOrder={community.placeWalletEscrowOrder}
              onStartPaystackOrder={community.startPaystackEscrowOrder}
              onShipOrder={community.shipOrder}
              onConfirmOrder={community.confirmOrderDelivery}
              onDisputeOrder={community.disputeOrder}
              onRefundOrder={community.refundOrder}
              onWithdrawBalance={community.withdrawMarketBalance}
              onGetBanks={getNigerianBanks}
              onResolveBankAccount={async (acct, bankCode) => {
                const res = await resolveBankAccount(acct, bankCode);
                return { accountName: res.accountName };
              }}
              onRefreshOrders={community.refreshMarketOrders}
            />
          )}

          {activeTab === 'rewards' && (
            <RewardsView
              rewards={community.rewards}
              checkedInToday={community.checkedInToday}
              busy={community.busy}
              error={community.error}
              info={community.info}
              onCheckIn={community.dailyCheckIn}
              onRedeemReferral={community.redeemReferralCode}
            />
          )}

          {activeTab === 'friends' && (
            <FindFriendsView
              currentUser={profile}
              profiles={profiles}
              followingIds={followingIds}
              onlineUids={onlineUids}
              lastSeenByUid={lastSeenByUid}
              proUids={subscription.proUids}
              onToggleFollow={async (target) => {
                const wasFollowing = followingIds.has(target.uid);
                await toggleFollow(target);
                if (!wasFollowing && target.uid !== profile.uid) {
                  void extra.createNotification({
                    targetUid: target.uid,
                    type: 'follow',
                    title: `${profile.displayName} followed you`,
                    body: `@${profile.handle} is now following you.`,
                    targetTab: 'friends',
                  });
                }
              }}
              onOpenChat={openChatWith}
              onOpenSendMoney={openSendMoneyTo}
              onViewProfile={openProfileView}
            />
          )}

          {activeTab === 'notifications' && (
            <NotificationsView
              notifications={extra.notifications}
              unreadCount={extra.unreadNotifCount}
              onMarkRead={extra.markNotificationRead}
              onMarkAllRead={extra.markAllNotificationsRead}
              onDeleteNotification={extra.deleteNotification}
              onNavigateTab={(tab) => switchMainTab(tab)}
            />
          )}

          {activeTab === 'pro' && (
            <SubscriptionView
              initialTab={monetizeTab}
              status={subscription.status}
              plans={subscription.plans}
              featureList={subscription.featureList}
              adPackages={monetization.packages}
              myCampaigns={monetization.myCampaigns}
              ownerDashboard={monetization.ownerDashboard}
              previewAdsAsOwner={monetization.previewAdsAsOwner}
              onTogglePreviewAdsAsOwner={monetization.setPreviewAdsAsOwner}
              busy={subscription.busy}
              adBusy={monetization.busy}
              error={subscription.error}
              adError={monetization.error}
              info={subscription.info}
              adInfo={monetization.info}
              onStartCheckout={subscription.startCheckout}
              onVerifyRef={subscription.verifySubscriptionRef}
              onVerifyAdRef={monetization.verifyAdRef}
              onOpenAdsStudio={() => openAdsStudio()}
              onCreateOwnerAd={monetization.createOwnerAd}
              onUpdateOwnerAdStatus={monetization.updateOwnerAdStatus}
              onDeleteOwnerAd={monetization.deleteOwnerAd}
              onSaveMonetizationSettings={monetization.saveMonetizationSettings}
              onRefreshOwnerDashboard={monetization.refreshOwnerDashboard}
              onClearFeedback={() => {
                subscription.clearFeedback();
                monetization.clearFeedback();
              }}
            />
          )}

          {activeTab === 'pages' && (
            <PagesView
              currentUser={profile}
              pages={pages}
              posts={posts}
              profiles={profiles}
              followingPageIds={followingPageIds}
              likedPostIds={likedPostIds}
              postReactions={postReactions}
              selectedPageId={selectedPageId}
              onCreatePageInProfile={openCreatePageFromProfile}
              onSelectPage={setSelectedPageId}
              onCheckPageHandle={checkPageHandleAvailable}
              onUpdatePage={updatePage}
              onDeletePage={deletePage}
              onToggleFollowPage={toggleFollowPage}
              onOpenComposeForPage={(page: Page, type: MediaType = 'photo') =>
                openCompose(type, page.id)
              }
              onToggleLike={toggleLike}
              onToggleReaction={toggleReaction}
              onOpenComments={(postId, authorName) => setCommentsTarget({ postId, authorName })}
              onDeletePost={deletePost}
              onViewProfile={openProfileView}
            />
          )}

          {activeTab === 'live' && (
            <LiveView
              currentUser={profile}
              profiles={profiles}
              liveStreams={liveStreams}
              followingIds={followingIds}
              onStartLive={startLiveStream}
              onUpdateLiveLayout={updateLiveLayout}
              onEndLive={endLiveStream}
              onJoinViewer={joinLiveViewer}
              onLeaveViewer={leaveLiveViewer}
              onLikeLive={likeLiveStream}
              onSendLiveComment={sendLiveComment}
              onToggleFollow={toggleFollow}
              onOpenSendMoney={openSendMoneyTo}
              onOpenWallet={() => switchMainTab('wallet')}
              onViewProfile={openProfileView}
              onOpenCompose={openCompose}
              liveGifts={liveGifts}
            />
          )}

          {activeTab === 'reels' && (
            <ReelsView
              currentUser={profile}
              posts={posts}
              profiles={profiles}
              followingIds={followingIds}
              likedPostIds={likedPostIds}
              postReactions={postReactions}
              savedPostIds={extra.savedPostIds}
              activeLiveCount={activeLiveCount}
              onOpenComposeVideo={() => openCompose('video')}
              onOpenLive={() => switchMainTab('live')}
              onToggleLike={toggleLike}
              onToggleReaction={toggleReaction}
              onToggleSavePost={extra.toggleSavePost}
              onEditPost={editPost}
              onOpenComments={(postId, authorName) => setCommentsTarget({ postId, authorName })}
              onToggleFollow={toggleFollow}
              onOpenChat={openChatWith}
              onOpenSendMoney={openSendMoneyTo}
              onDeletePost={deletePost}
              sprayByPost={community.sprayByPost}
              activeSprayBurst={community.activeSprayBurst}
              onOpenSpray={(post, creator) => setSprayTarget({ post, creator })}
              onStartDuet={(post, mode) => {
                setComposeDuetTarget({
                  postId: post.id,
                  mode,
                  authorName: post.authorName,
                  authorHandle: post.authorHandle,
                  mediaUrl: post.mediaUrl,
                });
                setComposeDefaultType('video');
                setComposeInitialCaption('');
                setComposeOpen(true);
              }}
            />
          )}

          {activeTab === 'wallet' && (
            <WalletView
              key={`${walletIntent?.mode || 'default'}_${walletIntent?.recipient?.uid || ''}`}
              currentUser={profile}
              wallet={wallet}
              settings={settings}
              hasPasswordProvider={user.providerData.some((p) => p.providerId === 'password')}
              profiles={profiles}
              transactions={transactions}
              initialMode={walletIntent?.mode || null}
              initialRecipient={walletIntent?.recipient || null}
              userEmail={user.email || undefined}
              returnPaystackRef={returnPaystackRef}
              onConsumeReturnPaystackRef={() => setReturnPaystackRef(null)}
              onClearInitialIntent={() => setWalletIntent(null)}
              onOpenPinSettings={() => openSettings('wallet_pin')}
              onVerifyPin={verifyWalletPin}
              onSetOrChangePin={setOrChangeWalletPin}
              onRecoverPin={recoverWalletPin}
              onSendPasswordReset={sendPasswordReset}
              onLookupRecipient={lookupPaymentRecipient}
              onInitializePaystackDeposit={initializePaystackDeposit}
              onVerifyPaystackDeposit={verifyPaystackDeposit}
              onCancelPaystackDeposit={cancelPaystackDeposit}
              onGetNigerianBanks={getNigerianBanks}
              onResolveBankAccount={resolveBankAccount}
              onGetBankReceiveAccount={getBankReceiveAccount}
              onCheckBankReceiveDeposits={checkBankReceiveDeposits}
              onExecuteTransaction={executeWalletTransaction}
              onVerifyBiometric={verifyWalletBiometric}
              isPro={subscription.status.isPro}
              dailyBankTransferLimit={subscription.status.limits.dailyBankTransferNgn}
              onOpenPro={() => switchMainTab('pro')}
              onlineUids={onlineUids}
              lastSeenByUid={lastSeenByUid}
              ajoCircles={community.ajoCircles}
              billSplits={community.billSplits}
              hasBiometric={Boolean(settings.biometricLock)}
              onCreateBillSplit={community.createBillSplit}
              onPayBillSplitShare={community.payBillSplitShare}
              onCreateAjoCircle={community.createAjoCircle}
              onContributeAjoRound={community.contributeAjoRound}
            />
          )}

          {activeTab === 'messages' && (
            <MessagesView
              currentUser={profile}
              profiles={profiles}
              conversations={conversations}
              selectedTarget={chatTarget}
              onlineUids={onlineUids}
              lastSeenByUid={lastSeenByUid}
              typingByConv={typingByConv}
              liveReadByConv={liveReadByConv}
              callLogs={extra.callLogs}
              missedCallsCount={extra.missedCallsCount}
              groupChats={extra.groupChats}
              activeGroupId={extra.activeGroupId}
              groupMessages={extra.groupMessages}
              proUids={subscription.proUids}
              isPro={subscription.status.isPro}
              maxGroupMembers={subscription.status.limits.maxGroupMembers}
              maxGroupsCreated={subscription.status.limits.maxGroupsCreated}
              onSelectTarget={setChatTarget}
              onSendMessage={async (target, text, type, amount, options) => {
                await sendDirectMessage(target, text, type, amount, options);
                if (target.uid !== profile.uid && type !== 'call') {
                  void extra.createNotification({
                    targetUid: target.uid,
                    type: 'message',
                    title: profile.displayName,
                    body: text.slice(0, 120) || 'Sent you a message.',
                    targetTab: 'messages',
                  });
                }
              }}
              onMarkConversationRead={markConversationRead}
              onToggleReaction={toggleMessageReaction}
              onEditMessage={editDirectMessage}
              onUnsendMessage={unsendDirectMessage}
              onSendTyping={sendChatTyping}
              onSendReadPing={sendChatReadPing}
              onSendPaymentInChat={openSendMoneyTo}
              onStartCall={handleStartCall}
              onDeleteCallLog={extra.deleteCallLog}
              onSelectGroup={extra.setActiveGroupId}
              onCreateGroup={extra.createGroupChat}
              onSendGroupMessage={extra.sendGroupMessage}
              onCreateGroupPoll={extra.createGroupPoll}
              onVoteGroupPoll={extra.voteOnGroupPoll}
              onAddGroupMember={extra.addGroupMember}
              onOpenPro={() => switchMainTab('pro')}
              ajoCircles={community.ajoCircles}
              billSplits={community.billSplits}
              pinSet={settings.pinSet}
              hasBiometric={Boolean(settings.biometricLock)}
              onVerifyBiometric={async () => (await verifyWalletBiometric()) || null}
              onCreateBillSplit={community.createBillSplit}
              onPayBillSplitShare={community.payBillSplitShare}
              onCreateAjoCircle={community.createAjoCircle}
              onContributeAjoRound={community.contributeAjoRound}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileView
              key={activeProfileTarget.uid}
              currentUser={profile}
              targetProfile={activeProfileTarget}
              posts={posts}
              pages={pages}
              profiles={profiles}
              followingIds={followingIds}
              followerIds={followerIds}
              postReactions={postReactions}
              likedPostIds={likedPostIds}
              savedPostIds={extra.savedPostIds}
              postPollVotes={postPollVotes}
              onlineUids={onlineUids}
              lastSeenByUid={lastSeenByUid}
              proUids={subscription.proUids}
              isFollowing={followingIds.has(activeProfileTarget.uid)}
              openEditorOnMount={openProfileEditor}
              onConsumeOpenEditor={() => setOpenProfileEditor(false)}
              openCreatePageOnMount={openCreatePageInProfile}
              onConsumeOpenCreatePage={() => setOpenCreatePageInProfile(false)}
              onBack={
                activeProfileTarget.uid !== profile.uid
                  ? () => {
                      setViewedProfile(null);
                      setActiveTab('feed');
                    }
                  : undefined
              }
              onOpenCompose={openCompose}
              onOpenSettings={() => openSettings('menu')}
              onOpenPage={(pageId) => openPagesView(pageId)}
              onCheckPageHandle={checkPageHandleAvailable}
              onCreatePage={createPage}
              onCheckHandle={checkHandleAvailable}
              onUpdateProfile={updateProfile}
              onToggleFollow={toggleFollow}
              onBlockUser={blockUser}
              onOpenChat={openChatWith}
              onOpenSendMoney={openSendMoneyTo}
              onFetchProfilesByUids={fetchProfilesByUids}
              onViewProfile={openProfileView}
              onResolveMention={fetchProfileByHandleOrUid}
              onClickHashtag={handleClickHashtag}
              onVotePoll={voteOnPostPoll}
              onEditPost={editPost}
              onPinPost={pinProfilePost}
              onRepostPost={handleRepostPost}
              onToggleLike={toggleLike}
              onToggleReaction={toggleReaction}
              onToggleSavePost={extra.toggleSavePost}
              onOpenComments={(postId, authorName) => setCommentsTarget({ postId, authorName })}
              onDeletePost={deletePost}
              onSignOut={logout}
              badges={
                community.publicBadgesByUid[activeProfileTarget.uid] ||
                (activeProfileTarget.uid === profile.uid ? community.rewards?.badges : []) ||
                []
              }
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              key={settingsInitialSection}
              firebaseUser={user}
              profile={profile}
              account={account}
              settings={settings}
              blockedUsers={blockedUsers}
              initialSection={settingsInitialSection}
              autoPrepareZip={autoPrepareZip}
              onConsumeAutoPrepareZip={() => setAutoPrepareZip(false)}
              onBackToProfile={() => openProfileView(profile)}
              onEditProfile={() => {
                setViewedProfile(null);
                setOpenProfileEditor(true);
                setActiveTab('profile');
              }}
              onUpdateProfile={updateProfile}
              onSaveSettings={saveSettings}
              onUpdatePhone={updateAccountPhone}
              onSetOrChangePin={setOrChangeWalletPin}
              onRecoverPin={recoverWalletPin}
              onSendPasswordReset={sendPasswordReset}
              onChangePassword={changeAccountPassword}
              onEnrollBiometric={enrollWalletBiometric}
              onRemoveBiometric={removeWalletBiometric}
              onVerifyBiometric={verifyWalletBiometric}
              onUnblockUser={unblockUser}
              onSubmitSupport={submitSupportTicket}
              onSignOut={logout}
            />
          )}
        </main>

        {/* Desktop Right Utility Rail (Wallet + Contacts / People You May Know) */}
        <aside
          className={
            isReels
              ? 'hidden'
              : `hidden lg:flex ${isFeed ? '' : 'lg:col-span-3'} flex-col gap-4 sticky top-[72px] h-fit`
          }
        >
          <div className="bg-white rounded-2xl border border-slate-200/85 p-4 shadow-2xs">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-semibold text-slate-500">JN Naira Wallet</span>
              <button
                type="button"
                onClick={() => switchMainTab('wallet')}
                className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
              >
                Open Wallet
              </button>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Enter your Wallet PIN in the Wallet tab to view your balance, fund your account, or send Naira.
            </p>
            <div className="grid grid-cols-2 gap-2 mt-3.5">
              <button
                type="button"
                onClick={() => {
                  setWalletIntent({ mode: 'topup', recipient: null });
                  setActiveTab('wallet');
                }}
                className="min-h-[40px] rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold cursor-pointer transition-colors"
              >
                Add Money
              </button>
              <button
                type="button"
                onClick={() => {
                  setWalletIntent({ mode: 'transfer', recipient: null });
                  setActiveTab('wallet');
                }}
                className="min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                Send Money
              </button>
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/85 p-4 shadow-2xs">
            <div className="flex items-center justify-between gap-2 mb-3">
              <h2 className="font-display text-sm font-bold text-slate-900">
                Add Friends
              </h2>
              <button
                type="button"
                onClick={() => switchMainTab('friends')}
                className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
              >
                See All
              </button>
            </div>
            {discoverRightRail.length === 0 ? (
              <p className="text-xs text-slate-500 leading-relaxed">
                Share JN CONNECT with friends to message, follow, and transfer Naira instantly.
              </p>
            ) : (
              <div className="space-y-3">
                {discoverRightRail.map((person) => {
                  const isFollowing = followingIds.has(person.uid);
                  return (
                    <div key={person.uid} className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openProfileView(person)}
                        className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer"
                      >
                        <Avatar
                          src={person.avatarUrl}
                          name={person.displayName}
                          size="sm"
                          presence={onlineUids.has(person.uid) ? 'online' : 'offline'}
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1">
                            <p className="text-xs font-bold text-slate-900 truncate">
                              {person.displayName}
                            </p>
                            <ProBadge uid={person.uid} proUids={subscription.proUids} size="xs" />
                          </div>
                          <p className="text-[11px] text-slate-500 truncate">@{person.handle}</p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleFollow(person)}
                        className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold shrink-0 cursor-pointer transition-colors ${
                          isFollowing
                            ? 'bg-slate-100 text-slate-700 hover:bg-rose-50 hover:text-rose-700'
                            : 'bg-emerald-600 text-white hover:bg-emerald-700'
                        }`}
                      >
                        {isFollowing ? 'Unfollow' : 'Follow'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl border border-slate-200/85 p-4 shadow-2xs space-y-2.5">
            <div className="flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-emerald-700 shrink-0" />
              <h2 className="font-display text-sm font-bold text-slate-900">
                {subscription.status.isOwner ? 'Monetize JN CONNECT' : 'Advertise & JN Pro'}
              </h2>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {subscription.status.isOwner
                ? 'Manage sponsors, AdSense settings, subscriptions, and total revenue.'
                : 'Promote your business in the feed from ₦1,500 or upgrade to JN Pro for an ad-free experience.'}
            </p>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => openAdsStudio()}
                className="min-h-[38px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                Create Ad
              </button>
              <button
                type="button"
                onClick={() =>
                  openMonetizeHub(subscription.status.isOwner ? 'owner' : 'pro')
                }
                className="min-h-[38px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                {subscription.status.isOwner ? 'Revenue' : 'Go Pro'}
              </button>
            </div>
          </div>
        </aside>
      </div>

      {/* Mobile Bottom Navigation Bar (5 thumb-zone items, <= 60px height) */}
      <nav
        aria-label="Primary navigation"
        className={`lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t pb-safe backdrop-blur-md ${
          isReels
            ? 'bg-zinc-950/90 border-zinc-800 text-zinc-400'
            : 'bg-white/95 border-slate-200 text-slate-500'
        }`}
      >
        <div className="grid grid-cols-5 items-center h-[60px]">
          <button
            type="button"
            onClick={() => switchMainTab('feed')}
            className={`min-h-[46px] flex flex-col items-center justify-center cursor-pointer ${
              activeTab === 'feed'
                ? isReels
                  ? 'text-white'
                  : 'text-emerald-600'
                : ''
            }`}
          >
            <Home className="w-5 h-5" />
            <span className="text-[10px] font-semibold mt-0.5">Home</span>
          </button>

          <button
            type="button"
            onClick={() => switchMainTab('reels')}
            className={`min-h-[46px] flex flex-col items-center justify-center cursor-pointer ${
              activeTab === 'reels' ? 'text-white' : ''
            }`}
          >
            <Clapperboard className="w-5 h-5" />
            <span className="text-[10px] font-semibold mt-0.5">Reels</span>
          </button>

          <button
            type="button"
            onClick={() => openCompose(isReels ? 'video' : 'photo')}
            aria-label="Create post or reel"
            className="min-h-[46px] flex items-center justify-center cursor-pointer"
          >
            <span className="w-11 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-sm active:scale-95 transition-transform">
              <Plus className="w-5 h-5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => switchMainTab('wallet')}
            className={`min-h-[46px] flex flex-col items-center justify-center cursor-pointer ${
              activeTab === 'wallet' ? 'text-emerald-600' : ''
            }`}
          >
            <WalletIcon className="w-5 h-5" />
            <span className="text-[10px] font-semibold mt-0.5">Wallet</span>
          </button>

          <button
            type="button"
            onClick={() => switchMainTab('messages')}
            className={`relative min-h-[46px] flex flex-col items-center justify-center cursor-pointer ${
              activeTab === 'messages' ? 'text-emerald-600' : ''
            }`}
          >
            <div className="relative">
              <MessageSquare className="w-5 h-5" />
              {(unreadMessagesCount + extra.missedCallsCount) > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-bold flex items-center justify-center">
                  {(unreadMessagesCount + extra.missedCallsCount) > 9 ? '9+' : (unreadMessagesCount + extra.missedCallsCount)}
                </span>
              )}
            </div>
            <span className="text-[10px] font-semibold mt-0.5">Chat</span>
          </button>
        </div>
      </nav>

      {/* Modals & Bottom Sheets */}
      {composeOpen && (
        <ComposeModal
          open={composeOpen}
          defaultMediaType={composeDefaultType}
          currentUser={profile}
          ownedPages={ownedPages}
          defaultPageId={composeDefaultPageId}
          initialCaption={composeInitialCaption}
          duetTarget={composeDuetTarget}
          onClose={() => {
            setComposeOpen(false);
            setComposeDefaultPageId(null);
            setComposeInitialCaption('');
            setComposeDuetTarget(null);
          }}
          onPublish={handlePublishPost}
        />
      )}

      {sprayTarget && (
        <NairaSprayModal
          open={Boolean(sprayTarget)}
          post={sprayTarget.post}
          creatorProfile={sprayTarget.creator}
          coinBalance={liveGifts.wallet.coins}
          coinValueNgn={liveGifts.coinValueNgn}
          pinSet={settings.pinSet}
          hasBiometric={Boolean(settings.biometricLock)}
          onVerifyBiometric={async () => (await verifyWalletBiometric()) || null}
          onClose={() => setSprayTarget(null)}
          onSpray={community.sendPostSpray}
        />
      )}

      {commentsTarget && (
        <CommentsSheet
          postId={commentsTarget.postId}
          postAuthorName={commentsTarget.authorName}
          postAuthorUid={posts.find((p) => p.id === commentsTarget.postId)?.authorUid}
          currentUid={profile.uid}
          onClose={() => setCommentsTarget(null)}
          onAddComment={handleAddComment}
          onToggleCommentLike={toggleCommentLike}
          onDeleteComment={deleteComment}
          onClickHashtag={handleClickHashtag}
          onClickMention={async (handle) => {
            const found = await fetchProfileByHandleOrUid(handle);
            if (found) openProfileView(found);
          }}
        />
      )}

      {adsStudioOpen && (
        <AdsStudioModal
          open={adsStudioOpen}
          currentUser={profile}
          isOwner={subscription.status.isOwner}
          packages={monetization.packages}
          initialDraft={adsStudioDraft}
          busy={monetization.busy}
          error={monetization.error}
          onClose={() => {
            setAdsStudioOpen(false);
            setAdsStudioDraft(null);
          }}
          onSubmit={monetization.startAdCheckout}
        />
      )}

      {aiDrawerOpen && (
        <JnAiAssistant
          currentUser={profile}
          mode="modal"
          open={aiDrawerOpen}
          onClose={() => setAiDrawerOpen(false)}
        />
      )}

      {(activeCall || incomingCall) && (
        <CallOverlay
          currentUser={profile}
          call={activeCall}
          incomingCall={incomingCall}
          onAcceptIncoming={handleAcceptIncomingCall}
          onDeclineIncoming={handleDeclineIncomingCall}
          onUpdateStatus={(status) =>
            setActiveCall((curr) => (curr ? { ...curr, status } : curr))
          }
          onEndCall={handleEndActiveCall}
          sendCallSignal={sendCallSignal}
          subscribeCallEvents={subscribeCallEvents}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <JnConnectShell />
      <OfflineIndicator />
    </ErrorBoundary>
  );
}
