import { useEffect, useState } from 'react';
import {
  Clapperboard,
  Home,
  Loader2,
  MessageSquare,
  Plus,
  Settings,
  User,
  Wallet as WalletIcon,
} from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { Avatar } from './components/Avatar';
import { CommentsSheet } from './components/CommentsSheet';
import { ComposeModal } from './components/ComposeModal';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FeedView } from './components/FeedView';
import { MessagesView } from './components/MessagesView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { ProfileView } from './components/ProfileView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ReelsView } from './components/ReelsView';
import { SettingsView } from './components/SettingsView';
import { WalletView, type WalletActionMode } from './components/WalletView';
import { useAuthAndProfile } from './hooks/useAuthAndProfile';
import { useSocialData } from './hooks/useSocialData';
import { formatCurrency } from './lib/validation';
import type { AppTab, MediaType, PublicProfile } from './types';

function JnConnectShell() {
  const {
    user,
    authReady,
    profileLoading,
    profile,
    account,
    wallet,
    settings,
    authError,
    signInWithGoogle,
    logout,
    checkHandleAvailable,
    registerProfile,
    updateProfile,
    saveSettings,
    updateAccountPhone,
    setOrChangeWalletPin,
    changeAccountPassword,
  } = useAuthAndProfile();

  const {
    posts,
    profiles,
    followingIds,
    likedPostIds,
    conversations,
    transactions,
    blockedUsers,
    loadingFeed,
    publishPost,
    deletePost,
    toggleLike,
    addComment,
    toggleFollow,
    blockUser,
    unblockUser,
    submitSupportTicket,
    sendDirectMessage,
    lookupPaymentRecipient,
    initializePaystackDeposit,
    verifyPaystackDeposit,
    cancelPaystackDeposit,
    executeWalletTransaction,
  } = useSocialData(user?.uid, profile, wallet, settings);

  const [activeTab, setActiveTab] = useState<AppTab>('feed');
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeDefaultType, setComposeDefaultType] = useState<MediaType>('photo');
  const [commentsTarget, setCommentsTarget] = useState<{ postId: string; authorName: string } | null>(
    null
  );
  const [chatTarget, setChatTarget] = useState<PublicProfile | null>(null);
  const [viewedProfile, setViewedProfile] = useState<PublicProfile | null>(null);
  const [openProfileEditor, setOpenProfileEditor] = useState(false);
  const [settingsInitialSection, setSettingsInitialSection] = useState<'menu' | 'wallet_pin'>('menu');
  const [walletIntent, setWalletIntent] = useState<{
    mode: WalletActionMode;
    recipient: PublicProfile | null;
  } | null>(null);
  const [returnPaystackRef, setReturnPaystackRef] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const psRef = params.get('reference') || params.get('trxref');
    if (psRef && /^[a-zA-Z0-9_-]{6,100}$/.test(psRef)) {
      setReturnPaystackRef(psRef);
      setActiveTab('wallet');
      params.delete('reference');
      params.delete('trxref');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
  }, []);

  if (!authReady || (user && profileLoading)) {
    return (
      <div className="min-h-screen bg-[#F7F8FA] flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-7 h-7 animate-spin text-emerald-600" />
          <p className="font-display text-sm font-semibold text-slate-600">Loading JN CONNECT...</p>
        </div>
      </div>
    );
  }

  if (!user || !profile || !wallet || !settings) {
    return (
      <AuthGate
        user={user}
        authError={authError}
        onSignIn={signInWithGoogle}
        onSignOut={logout}
        onCheckHandle={checkHandleAvailable}
        onRegister={registerProfile}
      />
    );
  }

  const openCompose = (type: MediaType = 'photo') => {
    document.querySelectorAll('video').forEach((video) => {
      video.muted = true;
      if (!video.paused) video.pause();
    });
    setComposeDefaultType(type);
    setComposeOpen(true);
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
    setViewedProfile(target);
    setActiveTab('profile');
  };

  const openSettings = (section: 'menu' | 'wallet_pin' = 'menu') => {
    setSettingsInitialSection(section);
    setActiveTab('settings');
  };

  const isReels = activeTab === 'reels';
  const discoverRightRail = profiles.filter((p) => p.uid !== profile.uid).slice(0, 5);
  const activeProfileTarget =
    viewedProfile && viewedProfile.uid !== profile.uid
      ? profiles.find((p) => p.uid === viewedProfile.uid) || viewedProfile
      : profile;

  return (
    <div className={`min-h-screen ${isReels ? 'bg-zinc-950 lg:bg-[#F7F8FA]' : 'bg-[#F7F8FA]'}`}>
      {/* Mobile Top Bar (Compact 52px, hidden on Reels where overlay bar is used) */}
      {!isReels && (
        <header className="lg:hidden sticky top-0 z-30 h-[52px] px-4 bg-white/90 backdrop-blur-md border-b border-slate-200/80 flex items-center justify-between pt-safe">
          <button
            type="button"
            onClick={() => {
              setViewedProfile(null);
              setActiveTab('feed');
            }}
            className="font-display text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            JN CONNECT
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <PWAInstallButton variant="compact" />

            <button
              type="button"
              onClick={() => setActiveTab('wallet')}
              className="min-h-[36px] px-2.5 rounded-xl bg-emerald-50 text-emerald-800 font-mono-num text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <WalletIcon className="w-3.5 h-3.5" />
              <span>{formatCurrency(wallet.balance)}</span>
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

      {/* Main Responsive Shell: Mobile single column -> Desktop 3-column workspace */}
      <div className="max-w-7xl mx-auto lg:px-6 lg:py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Desktop Left Navigation Rail */}
        <aside className="hidden lg:flex lg:col-span-3 flex-col justify-between sticky top-6 h-[calc(100dvh-48px)]">
          <div className="space-y-6">
            <div className="px-3">
              <button
                type="button"
                onClick={() => {
                  setViewedProfile(null);
                  setActiveTab('feed');
                }}
                className="font-display text-2xl font-extrabold tracking-tight text-slate-900 cursor-pointer"
              >
                JN CONNECT
              </button>
            </div>

            <nav className="space-y-1">
              {(
                [
                  { id: 'feed', label: 'Home Feed', icon: Home },
                  { id: 'reels', label: 'Video Reels', icon: Clapperboard },
                  { id: 'wallet', label: 'JN Wallet', icon: WalletIcon },
                  { id: 'messages', label: 'Messages', icon: MessageSquare },
                  { id: 'profile', label: 'Profile', icon: User },
                  { id: 'settings', label: 'Settings', icon: Settings },
                ] as Array<{ id: AppTab; label: string; icon: typeof Home }>
              ).map((item) => {
                const Icon = item.icon;
                const active = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (item.id === 'profile') setViewedProfile(null);
                      if (item.id !== 'messages') setChatTarget(null);
                      if (item.id === 'settings') setSettingsInitialSection('menu');
                      setActiveTab(item.id);
                    }}
                    className={`w-full min-h-[48px] px-4 rounded-2xl flex items-center gap-3.5 text-sm font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-white hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-5 h-5" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>

            <button
              type="button"
              onClick={() => openCompose('photo')}
              className="w-full min-h-[48px] px-4 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-2 shadow-xs transition-colors cursor-pointer"
            >
              <Plus className="w-5 h-5" />
              <span>Create Post or Reel</span>
            </button>

            <PWAInstallButton variant="button" />
          </div>

          <button
            type="button"
            onClick={() => openProfileView(profile)}
            className="bg-white rounded-3xl border border-slate-200/85 p-3.5 flex items-center gap-3 hover:border-slate-300 transition-colors text-left cursor-pointer"
          >
            <Avatar src={profile.avatarUrl} name={profile.displayName} size="md" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-slate-900 truncate">{profile.displayName}</p>
              <p className="text-xs text-slate-500 truncate font-mono">@{profile.handle}</p>
            </div>
          </button>
        </aside>

        {/* Center Main Stage */}
        <main
          className={`${
            isReels ? 'lg:col-span-6 p-0' : 'lg:col-span-6 px-3 sm:px-4 lg:px-0 pt-3 lg:pt-0'
          }`}
        >
          {activeTab === 'feed' && (
            <FeedView
              currentUser={profile}
              posts={posts}
              profiles={profiles}
              followingIds={followingIds}
              likedPostIds={likedPostIds}
              loading={loadingFeed}
              onOpenCompose={openCompose}
              onToggleLike={toggleLike}
              onOpenComments={(postId, authorName) => setCommentsTarget({ postId, authorName })}
              onDeletePost={deletePost}
              onToggleFollow={toggleFollow}
              onOpenChat={openChatWith}
              onOpenSendMoney={openSendMoneyTo}
              onViewProfile={openProfileView}
            />
          )}

          {activeTab === 'reels' && (
            <ReelsView
              currentUser={profile}
              posts={posts}
              profiles={profiles}
              followingIds={followingIds}
              likedPostIds={likedPostIds}
              onOpenComposeVideo={() => openCompose('video')}
              onToggleLike={toggleLike}
              onOpenComments={(postId, authorName) => setCommentsTarget({ postId, authorName })}
              onToggleFollow={toggleFollow}
              onOpenChat={openChatWith}
              onOpenSendMoney={openSendMoneyTo}
            />
          )}

          {activeTab === 'wallet' && (
            <WalletView
              key={`${walletIntent?.mode || 'default'}_${walletIntent?.recipient?.uid || ''}`}
              currentUser={profile}
              wallet={wallet}
              settings={settings}
              profiles={profiles}
              transactions={transactions}
              initialMode={walletIntent?.mode || null}
              initialRecipient={walletIntent?.recipient || null}
              returnPaystackRef={returnPaystackRef}
              onConsumeReturnPaystackRef={() => setReturnPaystackRef(null)}
              onClearInitialIntent={() => setWalletIntent(null)}
              onOpenPinSettings={() => openSettings('wallet_pin')}
              onLookupRecipient={lookupPaymentRecipient}
              onInitializePaystackDeposit={initializePaystackDeposit}
              onVerifyPaystackDeposit={verifyPaystackDeposit}
              onCancelPaystackDeposit={cancelPaystackDeposit}
              onExecuteTransaction={executeWalletTransaction}
            />
          )}

          {activeTab === 'messages' && (
            <MessagesView
              currentUser={profile}
              profiles={profiles}
              conversations={conversations}
              selectedTarget={chatTarget}
              onSelectTarget={setChatTarget}
              onSendMessage={(target, text) => sendDirectMessage(target, text, 'text', 0)}
              onSendPaymentInChat={openSendMoneyTo}
            />
          )}

          {activeTab === 'profile' && (
            <ProfileView
              key={activeProfileTarget.uid}
              currentUser={profile}
              targetProfile={activeProfileTarget}
              posts={posts}
              isFollowing={followingIds.has(activeProfileTarget.uid)}
              walletBalance={wallet.balance}
              openEditorOnMount={openProfileEditor}
              onConsumeOpenEditor={() => setOpenProfileEditor(false)}
              onBack={
                activeProfileTarget.uid !== profile.uid
                  ? () => {
                      setViewedProfile(null);
                      setActiveTab('feed');
                    }
                  : undefined
              }
              onOpenSettings={() => openSettings('menu')}
              onOpenWallet={() => setActiveTab('wallet')}
              onCheckHandle={checkHandleAvailable}
              onUpdateProfile={updateProfile}
              onToggleFollow={toggleFollow}
              onBlockUser={blockUser}
              onOpenChat={openChatWith}
              onOpenSendMoney={openSendMoneyTo}
              onOpenComments={(postId, authorName) => setCommentsTarget({ postId, authorName })}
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
              onChangePassword={changeAccountPassword}
              onUnblockUser={unblockUser}
              onSubmitSupport={submitSupportTicket}
              onSignOut={logout}
            />
          )}
        </main>

        {/* Desktop Right Utility Rail (Wallet Quick Card + Friend Discovery) */}
        <aside className="hidden lg:flex lg:col-span-3 flex-col gap-4 sticky top-6 h-fit">
          <div className="bg-white rounded-3xl border border-slate-200/85 p-5 shadow-xs">
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-500">JN Naira Wallet</span>
              <button
                type="button"
                onClick={() => setActiveTab('wallet')}
                className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
              >
                Open Wallet
              </button>
            </div>
            <p className="font-mono-num text-2xl font-bold text-slate-900">
              {formatCurrency(wallet.balance)}
            </p>
            <div className="grid grid-cols-2 gap-2 mt-4">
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
                className="min-h-[40px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer transition-colors"
              >
                Send Money
              </button>
            </div>
          </div>

          <div className="bg-white rounded-3xl border border-slate-200/85 p-5 shadow-xs">
            <h2 className="font-display text-sm font-bold text-slate-900 mb-3">
              People to Follow
            </h2>
            {discoverRightRail.length === 0 ? (
              <p className="text-xs text-slate-500 leading-relaxed">
                You are the first member here! Share your JN CONNECT link to connect with friends.
              </p>
            ) : (
              <div className="space-y-3">
                {discoverRightRail.map((person) => {
                  const isFollowing = followingIds.has(person.uid);
                  return (
                    <div key={person.uid} className="flex items-center justify-between gap-2.5">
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
                            : 'bg-emerald-600 text-white hover:bg-emerald-700'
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

      {/* Mobile Bottom Navigation Bar (5 thumb-zone items, <= 64px height) */}
      <nav
        aria-label="Primary navigation"
        className={`lg:hidden fixed bottom-0 left-0 right-0 z-40 border-t pb-safe backdrop-blur-md ${
          isReels
            ? 'bg-zinc-950/90 border-zinc-800 text-zinc-400'
            : 'bg-white/95 border-slate-200 text-slate-500'
        }`}
      >
        <div className="grid grid-cols-5 items-center h-16">
          <button
            type="button"
            onClick={() => {
              setViewedProfile(null);
              setActiveTab('feed');
            }}
            className={`min-h-[48px] flex flex-col items-center justify-center cursor-pointer ${
              activeTab === 'feed'
                ? isReels
                  ? 'text-white'
                  : 'text-emerald-600'
                : ''
            }`}
          >
            <Home className="w-5 h-5" />
            <span className="text-[10px] font-semibold mt-1">Feed</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('reels')}
            className={`min-h-[48px] flex flex-col items-center justify-center cursor-pointer ${
              activeTab === 'reels' ? 'text-white' : ''
            }`}
          >
            <Clapperboard className="w-5 h-5" />
            <span className="text-[10px] font-semibold mt-1">Reels</span>
          </button>

          <button
            type="button"
            onClick={() => openCompose(isReels ? 'video' : 'photo')}
            aria-label="Create post or reel"
            className="min-h-[48px] flex items-center justify-center cursor-pointer"
          >
            <span className="w-11 h-9 rounded-2xl bg-emerald-600 text-white flex items-center justify-center shadow-sm active:scale-95 transition-transform">
              <Plus className="w-5 h-5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('wallet')}
            className={`min-h-[48px] flex flex-col items-center justify-center cursor-pointer ${
              activeTab === 'wallet' ? 'text-emerald-600' : ''
            }`}
          >
            <WalletIcon className="w-5 h-5" />
            <span className="text-[10px] font-semibold mt-1">Wallet</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('messages')}
            className={`min-h-[48px] flex flex-col items-center justify-center cursor-pointer ${
              activeTab === 'messages' ? 'text-emerald-600' : ''
            }`}
          >
            <MessageSquare className="w-5 h-5" />
            <span className="text-[10px] font-semibold mt-1">Chat</span>
          </button>
        </div>
      </nav>

      {/* Modals & Bottom Sheets */}
      {composeOpen && (
        <ComposeModal
          open={composeOpen}
          defaultMediaType={composeDefaultType}
          onClose={() => setComposeOpen(false)}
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
