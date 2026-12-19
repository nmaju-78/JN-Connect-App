import { useEffect, useRef, useState } from 'react';
import {
  Clapperboard,
  Flag,
  Home,
  Loader2,
  MessageSquare,
  Plus,
  Radio,
  Search,
  Settings,
  User,
  Wallet as WalletIcon,
  X,
} from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { Avatar } from './components/Avatar';
import { CallOverlay, type ActiveCallSession } from './components/CallOverlay';
import { CommentsSheet } from './components/CommentsSheet';
import { ComposeModal } from './components/ComposeModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FeedView } from './components/FeedView';
import { LiveView } from './components/LiveView';
import { MessagesView } from './components/MessagesView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PagesView } from './components/PagesView';
import { ProfileView } from './components/ProfileView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReelsView } from './components/ReelsView';
import { SettingsView } from './components/SettingsView';
import { WalletView, type WalletActionMode } from './components/WalletView';
import { FIRESTORE_QUOTA_UPGRADE_URL } from './firebase';
import { useAuthAndProfile } from './hooks/useAuthAndProfile';
import { useChatRealtime, type ChatCallEvent, type ChatCallMode } from './hooks/useChatRealtime';
import { useSocialData } from './hooks/useSocialData';
import { syncWebPushIfSubscribed } from './lib/pushNotifications';
import type { AppTab, MediaType, Page, PublicProfile } from './types';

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
    likedPostIds,
    postReactions,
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
    deletePost,
    toggleLike,
    toggleReaction,
    addComment,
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
    typingByConv,
    liveReadByConv,
    sendTyping: sendChatTyping,
    sendReadPing: sendChatReadPing,
    sendCallSignal,
    subscribeCallEvents,
  } = useChatRealtime(user?.uid || null);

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
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeDefaultType, setComposeDefaultType] = useState<MediaType>('photo');
  const [composeDefaultPageId, setComposeDefaultPageId] = useState<string | null>(null);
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
          mode: ev.callMode === 'video' ? 'video' : 'audio',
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
      'live',
      'pages',
      'reels',
      'wallet',
      'messages',
      'profile',
      'settings',
    ]);
    const params = new URLSearchParams(window.location.search);
    const psRef = params.get('reference') || params.get('trxref');
    const wantsExportZip = params.get('export') === 'zip' || params.get('downloadZip') === '1';
    const tabParam = params.get('tab') as AppTab | null;
    let urlChanged = false;

    if (psRef && /^[a-zA-Z0-9_-]{6,100}$/.test(psRef)) {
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
  }, []);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const validTabs = new Set<AppTab>([
      'feed',
      'live',
      'pages',
      'reels',
      'wallet',
      'messages',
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
    throw new Error(firestoreError);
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

  const openSettings = (section: 'menu' | 'wallet_pin' = 'menu') => {
    setSettingsInitialSection(section);
    setActiveTab('settings');
  };

  const handleStartCall = (target: PublicProfile, mode: ChatCallMode) => {
    if (!profile || activeCall || target.uid === profile.uid) return;
    const callId = `call_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    const sent = sendCallSignal({
      type: 'call-invite',
      targetUid: target.uid,
      callId,
      mode,
      callerName: profile.displayName,
      callerHandle: profile.handle,
      callerAvatar: profile.avatarUrl && !profile.avatarUrl.startsWith('data:') ? profile.avatarUrl : '',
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
  const discoverRightRail = profiles.filter((p) => p.uid !== profile.uid).slice(0, 6);
  const ownedPages = pages.filter((pg) => pg.ownerUid === profile.uid);
  const activeProfileTarget =
    viewedProfile && viewedProfile.uid !== profile.uid
      ? profiles.find((p) => p.uid === viewedProfile.uid) || viewedProfile
      : profile;

  const activeLiveCount = liveStreams.filter((stream) => stream.status === 'live').length;

  const topTabs: Array<{ id: AppTab; label: string; icon: typeof Home }> = [
    { id: 'feed', label: 'Home', icon: Home },
    { id: 'pages', label: 'Pages', icon: Flag },
    { id: 'live', label: 'Live', icon: Radio },
    { id: 'reels', label: 'Reels', icon: Clapperboard },
    { id: 'messages', label: 'Messages', icon: MessageSquare },
    { id: 'wallet', label: 'Wallet', icon: WalletIcon },
    { id: 'profile', label: 'Profile', icon: User },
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

        {/* Right: Create, Wallet, Settings, Profile */}
        <div className="flex items-center justify-end gap-2 w-[290px] shrink-0">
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
            onClick={() => switchMainTab('wallet')}
            className="h-9 px-3 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <WalletIcon className="w-3.5 h-3.5" />
            <span>Wallet</span>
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
        <header className="lg:hidden sticky top-0 z-30 h-[52px] px-3.5 bg-white/95 backdrop-blur-md border-b border-slate-200 flex items-center justify-between pt-safe">
          <button
            type="button"
            onClick={() => switchMainTab('feed')}
            className="flex items-center gap-2 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <img src="/icon.svg" alt="JN CONNECT" className="w-7 h-7 rounded-lg" />
            <span className="font-display text-base font-extrabold tracking-tight text-emerald-700">
              JN CONNECT
            </span>
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <PWAInstallButton variant="compact" />

            <button
              type="button"
              onClick={() => switchMainTab('pages')}
              aria-label="Pages"
              className={`min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                activeTab === 'pages'
                  ? 'bg-emerald-50 text-emerald-700'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Flag className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => switchMainTab('wallet')}
              className="min-h-[36px] px-2.5 rounded-xl bg-emerald-50 text-emerald-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <WalletIcon className="w-3.5 h-3.5" />
              <span>Wallet</span>
            </button>

            <button
              type="button"
              onClick={() => openSettings('menu')}
              aria-label="Settings"
              className="min-h-[40px] min-w-[40px] rounded-xl text-slate-600 hover:bg-slate-100 flex items-center justify-center cursor-pointer"
            >
              <Settings className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => openProfileView(profile)}
              aria-label="Open profile"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center cursor-pointer"
            >
              <Avatar src={profile.avatarUrl} name={profile.displayName} size="xs" />
            </button>
          </div>
        </header>
      )}

      {(quotaExceeded || socialQuotaExceeded) && !quotaBannerDismissed && (
        <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 text-xs text-amber-950">
          <div className="max-w-[1320px] mx-auto flex flex-wrap items-center justify-between gap-2">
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

      {/* Main Responsive Shell: Mobile single column -> Desktop 3-column Facebook-style workspace */}
      <div className="max-w-[1320px] mx-auto lg:px-5 lg:py-5 grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Desktop Left Shortcut Rail */}
        <aside className="hidden lg:flex lg:col-span-3 flex-col justify-between sticky top-[76px] h-[calc(100dvh-96px)]">
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => openProfileView(profile)}
              className="w-full px-3 py-2.5 rounded-2xl hover:bg-white flex items-center gap-3 transition-colors text-left cursor-pointer"
            >
              <Avatar src={profile.avatarUrl} name={profile.displayName} size="sm" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-slate-900 truncate">{profile.displayName}</p>
                <p className="text-[11px] text-slate-500 truncate font-mono">@{profile.handle}</p>
              </div>
            </button>

            <nav className="space-y-1 pt-1">
              {(
                [
                  { id: 'feed', label: 'News Feed', icon: Home },
                  { id: 'pages', label: 'Pages', icon: Flag },
                  { id: 'live', label: 'Live Broadcasts', icon: Radio },
                  { id: 'reels', label: 'Video & Reels', icon: Clapperboard },
                  { id: 'messages', label: 'Messenger', icon: MessageSquare },
                  { id: 'wallet', label: 'JN Naira Wallet', icon: WalletIcon },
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
                    className={`w-full min-h-[46px] px-3.5 rounded-2xl flex items-center justify-between gap-3 text-sm font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-600 text-white shadow-2xs'
                        : 'text-slate-700 hover:bg-white hover:text-slate-900'
                    }`}
                  >
                    <span className="flex items-center gap-3 min-w-0">
                      <Icon className="w-5 h-5 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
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
          className={`${
            isReels ? 'lg:col-span-6 p-0' : 'lg:col-span-6 px-2.5 sm:px-4 lg:px-0 pt-3 lg:pt-0'
          }`}
        >
          {activeTab === 'feed' && (
            <FeedView
              currentUser={profile}
              posts={posts}
              profiles={profiles}
              pages={pages}
              followingIds={followingIds}
              likedPostIds={likedPostIds}
              postReactions={postReactions}
              stories={stories}
              viewedStoryIds={viewedStoryIds}
              loading={loadingFeed}
              searchQuery={feedSearch}
              activeLiveCount={activeLiveCount}
              onClearSearch={() => setFeedSearch('')}
              onOpenCompose={(type) => openCompose(type, null)}
              onOpenLive={() => switchMainTab('live')}
              onOpenPages={openPagesView}
              onCreateStory={createStory}
              onDeleteStory={deleteStory}
              onMarkStoryViewed={markStoryViewed}
              onGetStoryViewers={getStoryViewers}
              onSendStoryReply={(target, text) => sendDirectMessage(target, text, 'text', 0)}
              onToggleLike={toggleLike}
              onToggleReaction={toggleReaction}
              onOpenComments={(postId, authorName) => setCommentsTarget({ postId, authorName })}
              onDeletePost={deletePost}
              onToggleFollow={toggleFollow}
              onOpenChat={openChatWith}
              onOpenSendMoney={openSendMoneyTo}
              onViewProfile={openProfileView}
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
              onViewProfile={openProfileView}
              onOpenCompose={openCompose}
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
              activeLiveCount={activeLiveCount}
              onOpenComposeVideo={() => openCompose('video')}
              onOpenLive={() => switchMainTab('live')}
              onToggleLike={toggleLike}
              onToggleReaction={toggleReaction}
              onOpenComments={(postId, authorName) => setCommentsTarget({ postId, authorName })}
              onToggleFollow={toggleFollow}
              onOpenChat={openChatWith}
              onOpenSendMoney={openSendMoneyTo}
              onDeletePost={deletePost}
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
            />
          )}

          {activeTab === 'messages' && (
            <MessagesView
              currentUser={profile}
              profiles={profiles}
              conversations={conversations}
              selectedTarget={chatTarget}
              onlineUids={onlineUids}
              typingByConv={typingByConv}
              liveReadByConv={liveReadByConv}
              onSelectTarget={setChatTarget}
              onSendMessage={sendDirectMessage}
              onMarkConversationRead={markConversationRead}
              onToggleReaction={toggleMessageReaction}
              onEditMessage={editDirectMessage}
              onUnsendMessage={unsendDirectMessage}
              onSendTyping={sendChatTyping}
              onSendReadPing={sendChatReadPing}
              onSendPaymentInChat={openSendMoneyTo}
              onStartCall={handleStartCall}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileView
              key={activeProfileTarget.uid}
              currentUser={profile}
              targetProfile={activeProfileTarget}
              posts={posts}
              pages={pages}
              postReactions={postReactions}
              likedPostIds={likedPostIds}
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
              onToggleLike={toggleLike}
              onToggleReaction={toggleReaction}
              onOpenComments={(postId, authorName) => setCommentsTarget({ postId, authorName })}
              onDeletePost={deletePost}
              onSignOut={logout}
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
        <aside className="hidden lg:flex lg:col-span-3 flex-col gap-4 sticky top-[76px] h-fit">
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
            <h2 className="font-display text-sm font-bold text-slate-900 mb-3">
              People You May Know
            </h2>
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
                        <Avatar src={person.avatarUrl} name={person.displayName} size="sm" />
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 truncate">
                            {person.displayName}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">@{person.handle}</p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleFollow(person)}
                        className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold shrink-0 cursor-pointer transition-colors ${
                          isFollowing
                            ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        {isFollowing ? 'Following' : 'Follow'}
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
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
              {unreadMessagesCount > 0 && (
                <span className="absolute -top-1.5 -right-2 min-w-[16px] h-4 px-1 rounded-full bg-emerald-600 text-white text-[9px] font-bold flex items-center justify-center">
                  {unreadMessagesCount > 9 ? '9+' : unreadMessagesCount}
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
          onClose={() => {
            setComposeOpen(false);
            setComposeDefaultPageId(null);
          }}
          onPublish={publishPost}
        />
      )}

      {commentsTarget && (
        <CommentsSheet
          postId={commentsTarget.postId}
          postAuthorName={commentsTarget.authorName}
          onClose={() => setCommentsTarget(null)}
          onAddComment={addComment}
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
