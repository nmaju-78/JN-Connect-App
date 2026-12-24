import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  Download,
  Edit3,
  Heart,
  Loader2,
  MessageCircle,
  MoreHorizontal,
  Music2,
  Pause,
  Play,
  Plus,
  Radio,
  Scissors,
  Send,
  Share2,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { SHOWCASE_REELS } from '../data/showcaseContent';
import type { SprayBurstState } from '../hooks/useCommunityFeatures';
import { useViewportVideoController } from '../hooks/useViewportVideoController';
import { downloadMediaFile } from '../lib/download';
import type { Post, PostCategory, PostReaction, PostSpraySummary, PublicProfile } from '../types';
import { Avatar } from './Avatar';
import { MediaVideo } from './MediaVideo';
import { EditPostModal } from './PostExtras';
import { ReactionControl } from './ReactionControl';

type ReelFilter = 'all' | 'following' | 'trending' | 'duets';

function DuetCompanionVideo({
  src,
  shouldPlay,
  authorHandle,
}: {
  src: string;
  shouldPlay: boolean;
  authorHandle?: string;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const vid = ref.current;
    if (!vid) return;
    if (shouldPlay) {
      if (vid.paused) {
        void vid.play().catch(() => undefined);
      }
    } else if (!vid.paused) {
      vid.pause();
    }
  }, [shouldPlay]);

  return (
    <div className="relative w-full h-full overflow-hidden bg-zinc-950">
      <video
        ref={ref}
        src={src}
        data-duet-companion="true"
        muted
        playsInline
        loop
        preload="metadata"
        className="w-full h-full object-cover"
      />
      <span className="absolute top-24 right-3 px-2.5 py-0.5 rounded-lg bg-black/65 border border-white/15 text-white text-[10px] font-semibold backdrop-blur-sm">
        @{authorHandle || 'creator'}
      </span>
    </div>
  );
}

interface ReelsViewProps {
  currentUser: PublicProfile;
  posts: Post[];
  profiles: PublicProfile[];
  followingIds: Set<string>;
  postReactions?: Map<string, PostReaction>;
  likedPostIds: Set<string>;
  savedPostIds?: Set<string>;
  activeLiveCount?: number;
  onOpenComposeVideo: () => void;
  onOpenLive?: () => void;
  onToggleLike: (postId: string) => Promise<void>;
  onToggleReaction?: (postId: string, emoji: PostReaction) => Promise<void>;
  onToggleSavePost?: (postId: string, category?: PostCategory) => Promise<boolean>;
  onEditPost?: (postId: string, caption: string) => Promise<void>;
  onOpenComments: (postId: string, authorName: string) => void;
  onToggleFollow: (target: PublicProfile) => Promise<void>;
  onOpenChat: (target: PublicProfile) => void;
  onOpenSendMoney: (target: PublicProfile) => void;
  onDeletePost?: (postId: string) => Promise<void>;
  sprayByPost?: Record<string, PostSpraySummary>;
  activeSprayBurst?: SprayBurstState | null;
  onOpenSpray?: (post: Post, creator: PublicProfile) => void;
  onStartDuet?: (post: Post, mode: 'duet' | 'stitch') => void;
}

export function ReelsView({
  currentUser,
  posts,
  profiles,
  followingIds,
  postReactions,
  likedPostIds,
  savedPostIds,
  activeLiveCount = 0,
  onOpenComposeVideo,
  onOpenLive,
  onToggleLike,
  onToggleReaction,
  onToggleSavePost,
  onEditPost,
  onOpenComments,
  onToggleFollow,
  onOpenChat,
  onOpenSendMoney,
  onDeletePost,
  sprayByPost = {},
  activeSprayBurst = null,
  onOpenSpray,
  onStartDuet,
}: ReelsViewProps) {
  const [filter, setFilter] = useState<ReelFilter>('all');
  const [showcaseLikes, setShowcaseLikes] = useState<Record<string, boolean>>({});
  const [expandedCaptions, setExpandedCaptions] = useState<Record<string, boolean>>({});
  const [editingReel, setEditingReel] = useState<Post | null>(null);
  const [menuReelId, setMenuReelId] = useState<string | null>(null);
  const [duetPickerReel, setDuetPickerReel] = useState<Post | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [heartBurstId, setHeartBurstId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const lastTapRef = useRef<{ id: string; time: number }>({ id: '', time: 0 });

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 2400);
  }, []);

  const profileMap = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    profiles.forEach((p) => map.set(p.uid, p));
    return map;
  }, [profiles]);

  const rawVideoPosts = useMemo(
    () => posts.filter((p) => p.mediaType === 'video' && Boolean(p.mediaUrl)),
    [posts]
  );

  const videoPosts = useMemo(() => {
    const base = [...rawVideoPosts];
    if (filter === 'following') {
      return base.filter((p) => followingIds.has(p.authorUid) || p.authorUid === currentUser.uid);
    }
    if (filter === 'duets') {
      return base.filter((p) => Boolean(p.duetOfId));
    }
    if (filter === 'trending') {
      return base.sort((a, b) => {
        const aScore = a.likesCount * 2 + a.commentsCount * 3 + (sprayByPost[a.id]?.totalNgn || 0) / 100;
        const bScore = b.likesCount * 2 + b.commentsCount * 3 + (sprayByPost[b.id]?.totalNgn || 0) / 100;
        return bScore - aScore;
      });
    }
    return base;
  }, [rawVideoPosts, filter, followingIds, currentUser.uid, sprayByPost]);

  const videoIdsKey = useMemo(() => videoPosts.map((p) => p.id).join(','), [videoPosts]);

  const {
    activeId,
    muted,
    pausedByUserMap,
    registerContainer,
    registerVideo,
    toggleMute,
    togglePlay,
    handleVideoPlay,
    handleVideoPause,
    handleVideoVolumeChange,
  } = useViewportVideoController({
    rootRef: scrollContainerRef,
    itemIdsKey: videoIdsKey,
    initialMuted: true,
    activationThreshold: 0.6,
    deactivateThreshold: 0.35,
  });

  const handleReelTap = (post: Post) => {
    const now = Date.now();
    if (lastTapRef.current.id === post.id && now - lastTapRef.current.time < 280) {
      lastTapRef.current = { id: '', time: 0 };
      setHeartBurstId(post.id);
      window.setTimeout(() => setHeartBurstId((c) => (c === post.id ? null : c)), 750);
      if (!likedPostIds.has(post.id) && !postReactions?.get(post.id)) {
        if (onToggleReaction) {
          void onToggleReaction(post.id, '❤️');
        } else {
          void onToggleLike(post.id);
        }
      }
      return;
    }
    lastTapRef.current = { id: post.id, time: now };
  };

  const handleDownload = async (id: string, url: string, authorHandle: string, mediaType: 'video' | 'photo') => {
    setDownloadingId(id);
    showToast(`Preparing ${mediaType === 'video' ? 'video' : 'image'} download…`);
    const res = await downloadMediaFile(url, `jn-reel-${authorHandle}-${id.slice(0, 6)}`, mediaType);
    setDownloadingId(null);
    if (res.ok) {
      showToast(`${mediaType === 'video' ? 'Reel' : 'Image'} downloaded!`);
    } else {
      showToast(res.error || 'Download failed. Please try again.');
    }
  };

  const handleShare = async (post: Post, authorName: string) => {
    const shareUrl = `${window.location.origin}/?post=${encodeURIComponent(post.id)}`;
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${authorName} on JN CONNECT Reels`,
          text: post.caption || `Watch this reel by ${authorName}`,
          url: shareUrl,
        });
        return;
      } catch {
        // User cancelled or unsupported
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedId(post.id);
      showToast('Reel link copied');
      window.setTimeout(() => setCopiedId((c) => (c === post.id ? null : c)), 1800);
    } catch {
      showToast('Could not copy link');
    }
  };

  const scrollByReel = (direction: -1 | 1) => {
    const el = scrollContainerRef.current;
    if (!el) return;
    el.scrollBy({ top: direction * el.clientHeight, behavior: 'smooth' });
  };

  const showShowcase = filter === 'all' || (videoPosts.length === 0 && filter !== 'following' && filter !== 'duets');

  return (
    <div className="bg-[#050608] rounded-none overflow-hidden border-0 h-[100dvh] lg:h-[calc(100dvh-56px)] w-full relative select-none">
      {/* Subtle Top Cinema Gradient */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/80 via-black/35 to-transparent z-10" />

      {/* Desktop Previous / Next Reel Controls (Facebook Reels Theater) */}
      <div className="hidden lg:flex flex-col gap-3 fixed right-6 top-1/2 -translate-y-1/2 z-30">
        <button
          type="button"
          onClick={() => scrollByReel(-1)}
          aria-label="Previous reel"
          title="Previous reel"
          className="w-11 h-11 rounded-full bg-white/12 hover:bg-white/24 border border-white/15 backdrop-blur-md text-white flex items-center justify-center cursor-pointer transition-colors shadow-lg"
        >
          <ChevronUp className="w-5 h-5" />
        </button>
        <button
          type="button"
          onClick={() => scrollByReel(1)}
          aria-label="Next reel"
          title="Next reel"
          className="w-11 h-11 rounded-full bg-white/12 hover:bg-white/24 border border-white/15 backdrop-blur-md text-white flex items-center justify-center cursor-pointer transition-colors shadow-lg"
        >
          <ChevronDown className="w-5 h-5" />
        </button>
      </div>

      {/* Top Navigation & Filter Bar */}
      <div className="absolute top-[max(12px,env(safe-area-inset-top))] left-3 right-3 sm:left-5 sm:right-5 z-20 space-y-2.5 pointer-events-none">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 pointer-events-auto">
            <span className="font-display text-base font-bold tracking-tight text-white drop-shadow">
              Reels
            </span>
          </div>

          <div className="flex items-center gap-1.5 pointer-events-auto">
            {onOpenLive && (
              <button
                type="button"
                onClick={onOpenLive}
                className="min-h-[38px] px-3 rounded-xl bg-rose-600/90 hover:bg-rose-600 border border-rose-400/30 backdrop-blur-md text-white text-xs font-semibold flex items-center gap-1.5 shadow cursor-pointer whitespace-nowrap"
              >
                <Radio className="w-3.5 h-3.5" />
                <span>{activeLiveCount > 0 ? `Live (${activeLiveCount})` : 'Live'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute reels' : 'Mute reels'}
              className="min-h-[38px] min-w-[38px] rounded-xl bg-white/12 hover:bg-white/20 border border-white/15 backdrop-blur-md text-white flex items-center justify-center cursor-pointer transition-colors"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onOpenComposeVideo}
              className="min-h-[38px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5 shadow cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              <span>Reel</span>
            </button>
          </div>
        </div>

        {/* Mature Hairline Filter Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pointer-events-auto">
          {(
            [
              { id: 'all', label: 'For You' },
              { id: 'trending', label: 'Trending' },
              { id: 'following', label: 'Following' },
              { id: 'duets', label: 'Duets' },
            ] as Array<{ id: ReelFilter; label: string }>
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setFilter(item.id);
                scrollContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`min-h-[30px] px-3 rounded-lg text-[11px] font-semibold backdrop-blur-md border transition-all cursor-pointer whitespace-nowrap ${
                filter === item.id
                  ? 'bg-white text-slate-950 border-white shadow-sm'
                  : 'bg-black/35 text-white/80 border-white/15 hover:bg-white/15 hover:text-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Floating Feedback Toast */}
      {toast && (
        <div className="absolute top-24 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-xl bg-slate-900/95 border border-white/15 text-white text-xs font-semibold shadow-xl backdrop-blur-md whitespace-nowrap">
          {toast}
        </div>
      )}

      {/* Vertical Snap Scroll Stream */}
      <div
        ref={scrollContainerRef}
        className="h-full overflow-y-scroll snap-y snap-mandatory no-scrollbar"
      >
        {videoPosts.length === 0 && !showShowcase && (
          <div className="h-full w-full flex flex-col items-center justify-center text-center px-6 text-white/85 space-y-3">
            <p className="font-display text-lg font-bold">
              {filter === 'duets' ? 'No duet reels yet' : 'No reels from people you follow yet'}
            </p>
            <p className="text-xs text-white/60 max-w-xs">
              {filter === 'duets'
                ? 'Tap Duet on any reel in For You to record a side-by-side remix.'
                : 'Follow creators or switch to For You to explore the latest reels.'}
            </p>
            <button
              type="button"
              onClick={() => setFilter('all')}
              className="min-h-[40px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer"
            >
              Browse For You
            </button>
          </div>
        )}

        {videoPosts.map((post) => {
          const userReaction = postReactions?.get(post.id) ?? (likedPostIds.has(post.id) ? '❤️' : undefined);
          const isMine = post.authorUid === currentUser.uid;
          const authorProfile =
            profileMap.get(post.authorUid) || (isMine ? currentUser : undefined);
          const displayAuthorName = authorProfile?.displayName || post.authorName;
          const displayAuthorHandle = authorProfile?.handle || post.authorHandle;
          const displayAuthorAvatar = authorProfile ? authorProfile.avatarUrl : post.authorAvatar;
          const isFollowing = followingIds.has(post.authorUid);
          const isPaused = Boolean(pausedByUserMap[post.id]);
          const isSaved = Boolean(savedPostIds?.has(post.id));
          const isExpanded = Boolean(expandedCaptions[post.id]);
          const sprayTotal = sprayByPost[post.id]?.totalNgn || 0;

          return (
            <section
              key={post.id}
              ref={registerContainer(post.id)}
              onClick={() => handleReelTap(post)}
              className="h-full w-full snap-start snap-always relative flex items-center justify-center bg-[#050608] overflow-hidden"
            >
              <div className="relative w-full h-full lg:w-[min(calc(100vw-180px),calc((100dvh-56px)*9/16))] lg:min-w-[390px] lg:max-w-[540px] lg:h-full bg-black overflow-hidden lg:shadow-2xl">
              {post.duetOfId && post.duetMediaUrl && post.duetMode === 'duet' ? (
                <div className="w-full h-full grid grid-cols-2 gap-0.5 bg-zinc-950">
                  <div className="relative w-full h-full overflow-hidden">
                    <MediaVideo
                      postId={post.id}
                      src={post.mediaUrl}
                      videoRefCallback={registerVideo(post.id)}
                      muted={activeId === post.id ? muted : true}
                      controls={false}
                      variant="reels"
                      isPaused={isPaused}
                      isMine={isMine}
                      onDeletePost={isMine && onDeletePost ? () => onDeletePost(post.id) : undefined}
                      onTogglePlay={() => togglePlay(post.id)}
                      onToggleMute={toggleMute}
                      onPlay={() => handleVideoPlay(post.id)}
                      onPause={() => handleVideoPause(post.id)}
                      onVolumeChange={() => handleVideoVolumeChange(post.id)}
                    />
                  </div>
                  <DuetCompanionVideo
                    src={post.duetMediaUrl}
                    shouldPlay={activeId === post.id && !isPaused}
                    authorHandle={post.duetAuthorHandle}
                  />
                </div>
              ) : (
                <MediaVideo
                  postId={post.id}
                  src={post.mediaUrl}
                  videoRefCallback={registerVideo(post.id)}
                  muted={activeId === post.id ? muted : true}
                  controls={false}
                  variant="reels"
                  isPaused={isPaused}
                  isMine={isMine}
                  onDeletePost={isMine && onDeletePost ? () => onDeletePost(post.id) : undefined}
                  onTogglePlay={() => togglePlay(post.id)}
                  onToggleMute={toggleMute}
                  onPlay={() => handleVideoPlay(post.id)}
                  onPause={() => handleVideoPause(post.id)}
                  onVolumeChange={() => handleVideoVolumeChange(post.id)}
                />
              )}

              {/* Stitch / Duet Origin Tag */}
              {post.duetOfId && (
                <div className="absolute top-24 left-4 z-20 px-2.5 py-1 rounded-lg bg-emerald-600/90 border border-emerald-400/30 backdrop-blur-sm text-white text-[11px] font-semibold flex items-center gap-1.5 shadow">
                  <Scissors className="w-3 h-3" />
                  <span>
                    {post.duetMode === 'stitch' ? 'Stitched' : 'Duet'} · @{post.duetAuthorHandle || 'creator'}
                  </span>
                </div>
              )}

              {/* Double-Tap Heart Burst */}
              {heartBurstId === post.id && (
                <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
                  <Heart className="w-24 h-24 text-rose-500 fill-rose-500 drop-shadow-2xl animate-ping" />
                </div>
              )}

              {/* Live Spray Celebration */}
              {activeSprayBurst?.postId === post.id && (
                <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center">
                  <div className="px-5 py-3 rounded-2xl bg-emerald-600/95 border border-emerald-400/40 text-white shadow-2xl flex items-center gap-2">
                    <Sparkles className="w-5 h-5 text-amber-300" />
                    <span className="font-display font-bold text-base font-mono-num">
                      ₦{activeSprayBurst.amountNgn.toLocaleString()} sprayed!
                    </span>
                  </div>
                </div>
              )}

              {/* Subtle Bottom Cinema Scrim */}
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-80 bg-gradient-to-t from-black/95 via-black/50 to-transparent" />

              {/* Bottom Left Creator & Caption Panel */}
              <div
                className="absolute bottom-[152px] lg:bottom-[88px] left-4 right-20 z-20 text-white space-y-2.5"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center gap-2.5">
                  <Avatar
                    src={displayAuthorAvatar}
                    name={displayAuthorName}
                    size="sm"
                    className="ring-2 ring-white/25"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-display text-sm font-bold tracking-tight truncate">
                        {displayAuthorName}
                      </span>
                      {post.edited && (
                        <span className="text-[10px] text-white/55 font-medium">Edited</span>
                      )}
                    </div>
                    <p className="text-[11px] text-white/65 truncate">@{displayAuthorHandle}</p>
                  </div>
                  {!isMine && authorProfile && (
                    <button
                      type="button"
                      onClick={() => void onToggleFollow(authorProfile)}
                      className={`min-h-[30px] px-3 rounded-lg text-[11px] font-bold cursor-pointer transition-colors shrink-0 ${
                        isFollowing
                          ? 'bg-white/15 border border-white/20 text-white hover:bg-white/25'
                          : 'bg-emerald-500 text-slate-950 hover:bg-emerald-400'
                      }`}
                    >
                      {isFollowing ? 'Following' : 'Follow'}
                    </button>
                  )}
                  {isMine && onEditPost && (
                    <button
                      type="button"
                      onClick={() => setEditingReel(post)}
                      className="min-h-[30px] px-2.5 rounded-lg bg-white/15 hover:bg-white/25 border border-white/20 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                  )}
                </div>

                {post.caption && (
                  <div>
                    <p
                      className={`text-[13.5px] text-white/95 leading-relaxed whitespace-pre-wrap break-words ${
                        isExpanded ? 'max-h-40 overflow-y-auto pr-1' : 'line-clamp-2'
                      }`}
                    >
                      {post.caption}
                    </p>
                    {post.caption.length > 90 && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedCaptions((prev) => ({ ...prev, [post.id]: !isExpanded }))
                        }
                        className="text-[11px] font-bold text-white/70 hover:text-white mt-0.5 cursor-pointer"
                      >
                        {isExpanded ? 'Show less' : 'Read more'}
                      </button>
                    )}
                  </div>
                )}

                <div className="flex items-center gap-2 flex-wrap">
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/45 border border-white/10 backdrop-blur-md text-[11px] text-white/85 max-w-full">
                    <Music2 className="w-3 h-3 shrink-0 text-emerald-400" />
                    <span className="truncate">
                      {post.musicTitle
                        ? `${post.musicTitle}${post.musicArtist ? ` · ${post.musicArtist}` : ''}`
                        : `Original audio · ${displayAuthorName}`}
                    </span>
                  </div>

                  {sprayTotal > 0 && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-400/35 text-amber-200 text-[11px] font-bold font-mono-num">
                      <Sparkles className="w-3 h-3" />
                      ₦{sprayTotal.toLocaleString()} sprayed
                    </span>
                  )}
                </div>
              </div>

              {/* Right Vertical Action Rail (Refined Glass Hierarchy) */}
              <div
                className="absolute bottom-[152px] lg:bottom-[88px] right-2.5 sm:right-3 z-20 flex flex-col items-center gap-3"
                onClick={(e) => e.stopPropagation()}
              >
                <ReactionControl
                  variant="dark"
                  userReaction={userReaction}
                  likesCount={post.likesCount}
                  onReact={(emoji) =>
                    onToggleReaction ? onToggleReaction(post.id, emoji) : onToggleLike(post.id)
                  }
                />

                <button
                  type="button"
                  onClick={() => onOpenComments(post.id, displayAuthorName)}
                  className="flex flex-col items-center gap-1 text-white cursor-pointer min-w-[44px]"
                >
                  <div className="w-10 h-10 rounded-xl bg-black/45 hover:bg-black/65 border border-white/12 backdrop-blur-md flex items-center justify-center transition-colors">
                    <MessageCircle className="w-4.5 h-4.5" />
                  </div>
                  <span className="text-[10.5px] font-semibold font-mono-num text-white/90">
                    {post.commentsCount}
                  </span>
                </button>

                {!isMine && authorProfile && onOpenSpray && (
                  <button
                    type="button"
                    onClick={() => onOpenSpray(post, authorProfile)}
                    className="flex flex-col items-center gap-1 text-white cursor-pointer min-w-[44px]"
                  >
                    <div className="w-10 h-10 rounded-xl bg-amber-500/90 hover:bg-amber-500 border border-amber-300/40 backdrop-blur-md flex items-center justify-center shadow-lg transition-colors">
                      <Sparkles className="w-4.5 h-4.5 text-slate-950" />
                    </div>
                    <span className="text-[10.5px] font-bold font-mono-num text-amber-200">
                      {sprayTotal > 0
                        ? `₦${sprayTotal >= 1000 ? `${(sprayTotal / 1000).toFixed(1)}k` : sprayTotal}`
                        : 'Spray'}
                    </span>
                  </button>
                )}

                {onToggleSavePost && (
                  <button
                    type="button"
                    onClick={async () => {
                      const saved = await onToggleSavePost(post.id, post.category);
                      showToast(saved ? 'Saved to profile' : 'Removed from saved');
                    }}
                    className="flex flex-col items-center gap-1 text-white cursor-pointer min-w-[44px]"
                  >
                    <div
                      className={`w-10 h-10 rounded-xl border backdrop-blur-md flex items-center justify-center transition-colors ${
                        isSaved
                          ? 'bg-emerald-600/90 border-emerald-400/40 text-white'
                          : 'bg-black/45 hover:bg-black/65 border-white/12 text-white'
                      }`}
                    >
                      <Bookmark className={`w-4.5 h-4.5 ${isSaved ? 'fill-current' : ''}`} />
                    </div>
                    <span className="text-[10.5px] font-semibold text-white/85">
                      {isSaved ? 'Saved' : 'Save'}
                    </span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={downloadingId === post.id}
                  onClick={() => void handleDownload(post.id, post.mediaUrl, displayAuthorHandle, 'video')}
                  className="flex flex-col items-center gap-1 text-white cursor-pointer min-w-[44px] disabled:opacity-60"
                >
                  <div className="w-10 h-10 rounded-xl bg-black/45 hover:bg-black/65 border border-white/12 backdrop-blur-md flex items-center justify-center transition-colors">
                    {downloadingId === post.id ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Download className="w-4.5 h-4.5" />
                    )}
                  </div>
                  <span className="text-[10.5px] font-semibold text-white/85">Download</span>
                </button>

                <button
                  type="button"
                  onClick={() => void handleShare(post, displayAuthorName)}
                  className="flex flex-col items-center gap-1 text-white cursor-pointer min-w-[44px]"
                >
                  <div className="w-10 h-10 rounded-xl bg-black/45 hover:bg-black/65 border border-white/12 backdrop-blur-md flex items-center justify-center transition-colors">
                    {copiedId === post.id ? (
                      <Check className="w-4 h-4 text-emerald-400" />
                    ) : (
                      <Share2 className="w-4 h-4" />
                    )}
                  </div>
                  <span className="text-[10.5px] font-semibold text-white/85">Share</span>
                </button>

                {/* More Menu: Duet/Stitch, Edit, Pay, Chat, Delete */}
                <button
                  type="button"
                  onClick={() => setMenuReelId((curr) => (curr === post.id ? null : post.id))}
                  aria-label="More reel options"
                  className="w-10 h-10 rounded-xl bg-black/45 hover:bg-black/65 border border-white/12 backdrop-blur-md flex items-center justify-center text-white cursor-pointer transition-colors"
                >
                  <MoreHorizontal className="w-4.5 h-4.5" />
                </button>
              </div>

              {/* Slide-Up Reel Options Sheet */}
              {menuReelId === post.id && (
                <div
                  className="absolute inset-0 z-40 bg-black/55 backdrop-blur-xs flex items-end justify-center"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuReelId(null);
                    setConfirmDeleteId(null);
                  }}
                >
                  <div
                    className="w-full sm:max-w-sm bg-zinc-950 border border-white/15 rounded-t-3xl sm:rounded-3xl sm:mb-6 p-4 space-y-2 text-white shadow-2xl"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-between pb-1.5 border-b border-white/10">
                      <span className="font-display text-sm font-bold">Reel Options</span>
                      <button
                        type="button"
                        onClick={() => setMenuReelId(null)}
                        className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        togglePlay(post.id);
                        setMenuReelId(null);
                      }}
                      className="w-full min-h-[44px] px-3.5 rounded-xl hover:bg-white/10 flex items-center gap-3 text-sm font-medium cursor-pointer"
                    >
                      {isPaused ? <Play className="w-4 h-4 text-emerald-400" /> : <Pause className="w-4 h-4 text-emerald-400" />}
                      <span>{isPaused ? 'Resume Playback' : 'Pause Video'}</span>
                    </button>

                    {onStartDuet && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuReelId(null);
                          setDuetPickerReel(post);
                        }}
                        className="w-full min-h-[44px] px-3.5 rounded-xl hover:bg-white/10 flex items-center gap-3 text-sm font-medium cursor-pointer"
                      >
                        <Scissors className="w-4 h-4 text-emerald-400" />
                        <span>Duet or Stitch This Reel</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setMenuReelId(null);
                        void handleDownload(post.id, post.mediaUrl, displayAuthorHandle, 'video');
                      }}
                      className="w-full min-h-[44px] px-3.5 rounded-xl hover:bg-white/10 flex items-center gap-3 text-sm font-medium cursor-pointer"
                    >
                      <Download className="w-4 h-4 text-sky-400" />
                      <span>Download Video</span>
                    </button>

                    {!isMine && authorProfile && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuReelId(null);
                            onOpenChat(authorProfile);
                          }}
                          className="w-full min-h-[44px] px-3.5 rounded-xl hover:bg-white/10 flex items-center gap-3 text-sm font-medium cursor-pointer"
                        >
                          <Send className="w-4 h-4 text-slate-300" />
                          <span>Message @{displayAuthorHandle}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuReelId(null);
                            onOpenSendMoney(authorProfile);
                          }}
                          className="w-full min-h-[44px] px-3.5 rounded-xl hover:bg-white/10 flex items-center gap-3 text-sm font-medium cursor-pointer"
                        >
                          <ArrowUpRight className="w-4 h-4 text-emerald-400" />
                          <span>Send Naira to @{displayAuthorHandle}</span>
                        </button>
                      </>
                    )}

                    {isMine && onEditPost && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuReelId(null);
                          setEditingReel(post);
                        }}
                        className="w-full min-h-[44px] px-3.5 rounded-xl hover:bg-white/10 flex items-center gap-3 text-sm font-medium cursor-pointer"
                      >
                        <Edit3 className="w-4 h-4 text-amber-300" />
                        <span>Edit Reel Caption</span>
                      </button>
                    )}

                    {isMine && onDeletePost && (
                      confirmDeleteId === post.id ? (
                        <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-500/40 flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-rose-200">Delete this reel?</span>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-3 py-1.5 rounded-lg bg-white/10 text-xs font-semibold cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setConfirmDeleteId(null);
                                setMenuReelId(null);
                                void onDeletePost(post.id);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-rose-600 text-xs font-bold cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(post.id)}
                          className="w-full min-h-[44px] px-3.5 rounded-xl hover:bg-rose-500/20 text-rose-400 flex items-center gap-3 text-sm font-semibold cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                          <span>Delete Reel</span>
                        </button>
                      )
                    )}
                  </div>
                </div>
              )}
              </div>
            </section>
          );
        })}

        {/* Showcase Reels */}
        {showShowcase &&
          SHOWCASE_REELS.map((reel) => {
            const liked = Boolean(showcaseLikes[reel.id]);
            return (
              <section
                key={reel.id}
                className="h-full w-full snap-start snap-always relative flex items-center justify-center bg-[#050608] overflow-hidden"
              >
                {/* Ambient blurred theater backdrop on desktop */}
                <img
                  src={reel.mediaUrl}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="hidden lg:block absolute inset-0 w-full h-full object-cover scale-110 blur-2xl opacity-30 pointer-events-none"
                />
                <div className="relative w-full h-full lg:w-[min(calc(100vw-180px),calc((100dvh-56px)*9/16))] lg:min-w-[390px] lg:max-w-[540px] lg:h-full bg-zinc-950 overflow-hidden lg:shadow-2xl">
                <img
                  src={reel.mediaUrl}
                  alt={reel.caption}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="pointer-events-none absolute inset-x-0 bottom-0 h-72 bg-gradient-to-t from-black/90 via-black/45 to-transparent" />

                <div className="absolute bottom-[82px] lg:bottom-7 left-4 right-20 z-10 text-white space-y-2">
                  <div className="flex items-center gap-2.5">
                    <Avatar src={reel.authorAvatar} name={reel.authorName} size="sm" />
                    <div>
                      <span className="font-display text-sm font-bold block leading-tight">
                        {reel.authorName}
                      </span>
                      <span className="text-[11px] text-emerald-300 font-medium">
                        @{reel.authorHandle} · Featured
                      </span>
                    </div>
                  </div>
                  <p className="text-sm text-white/95 line-clamp-3 leading-snug">
                    {reel.caption}
                  </p>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/45 border border-white/10 text-[11px] text-white/80">
                    <Music2 className="w-3 h-3 shrink-0 text-emerald-400" />
                    <span className="truncate">{reel.audioLabel}</span>
                  </div>
                </div>

                <div className="absolute bottom-[82px] lg:bottom-7 right-3 z-10 flex flex-col items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setShowcaseLikes((prev) => ({ ...prev, [reel.id]: !prev[reel.id] }))
                    }
                    className="flex flex-col items-center gap-1 text-white cursor-pointer min-w-[44px]"
                  >
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center backdrop-blur-md border ${
                        liked
                          ? 'bg-rose-500 border-rose-400/50 text-white'
                          : 'bg-black/45 border-white/12 text-white'
                      }`}
                    >
                      <Heart className={`w-4.5 h-4.5 ${liked ? 'fill-current' : ''}`} />
                    </div>
                    <span className="text-[10.5px] font-semibold font-mono-num">
                      {reel.likesCount + (liked ? 1 : 0)}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={downloadingId === reel.id}
                    onClick={() => void handleDownload(reel.id, reel.mediaUrl, reel.authorHandle, 'photo')}
                    className="flex flex-col items-center gap-1 text-white cursor-pointer min-w-[44px]"
                  >
                    <div className="w-10 h-10 rounded-xl bg-black/45 border border-white/12 backdrop-blur-md flex items-center justify-center">
                      {downloadingId === reel.id ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Download className="w-4.5 h-4.5" />
                      )}
                    </div>
                    <span className="text-[10.5px] font-semibold">Save</span>
                  </button>

                  <button
                    type="button"
                    onClick={onOpenComposeVideo}
                    className="flex flex-col items-center gap-1 text-white cursor-pointer min-w-[44px]"
                  >
                    <div className="w-10 h-10 rounded-xl bg-emerald-600/90 border border-emerald-400/35 backdrop-blur-md flex items-center justify-center">
                      <Plus className="w-5 h-5" />
                    </div>
                    <span className="text-[10.5px] font-semibold">Create</span>
                  </button>
                </div>
                </div>
              </section>
            );
          })}
      </div>

      {/* Duet / Stitch Choice Modal */}
      {duetPickerReel && onStartDuet && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-xs flex items-end sm:items-center justify-center"
          onClick={() => setDuetPickerReel(null)}
        >
          <div
            className="w-full sm:max-w-sm bg-zinc-950 border border-white/15 text-white rounded-t-3xl sm:rounded-3xl p-5 space-y-3 shadow-2xl pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold">Remix @{duetPickerReel.authorHandle}</h3>
              <button
                type="button"
                onClick={() => setDuetPickerReel(null)}
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => {
                const target = duetPickerReel;
                setDuetPickerReel(null);
                onStartDuet(target, 'duet');
              }}
              className="w-full min-h-[48px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-bold text-left flex items-center justify-between cursor-pointer"
            >
              <span>Duet (Side-by-Side)</span>
              <Scissors className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                const target = duetPickerReel;
                setDuetPickerReel(null);
                onStartDuet(target, 'stitch');
              }}
              className="w-full min-h-[48px] px-4 rounded-xl bg-white/12 hover:bg-white/20 text-white text-sm font-bold text-left flex items-center justify-between cursor-pointer"
            >
              <span>Stitch (React / Reply)</span>
              <Scissors className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Edit Own Reel Modal */}
      {onEditPost && (
        <EditPostModal
          post={editingReel}
          onClose={() => setEditingReel(null)}
          onSave={async (postId, newCaption) => {
            await onEditPost(postId, newCaption);
            showToast('Reel caption updated');
          }}
        />
      )}
    </div>
  );
}
