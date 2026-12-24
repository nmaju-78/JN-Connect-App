import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Award,
  Ban,
  Bookmark,
  Check,
  Compass,
  Crown,
  Download,
  Edit3,
  EyeOff,
  Film,
  Flag,
  Flame,
  Globe,
  Hash,
  Heart,
  ImagePlus,
  Link2,
  Megaphone,
  MessageCircle,
  MoreHorizontal,
  Pin,
  PinOff,
  Radio,
  Repeat2,
  RotateCcw,
  Scissors,
  Search,
  Send,
  Share2,
  ShoppingBag,
  Sparkles,
  Trash2,
  TrendingUp,
  Type,
  X,
} from 'lucide-react';
import { SHOWCASE_POSTS, type ShowcasePost } from '../data/showcaseContent';
import type { SprayBurstState } from '../hooks/useCommunityFeatures';
import { useViewportVideoController } from '../hooks/useViewportVideoController';
import { downloadMediaFile } from '../lib/download';
import { formatRelativeTime } from '../lib/validation';
import type {
  AppTab,
  BoostPostDraft,
  FeedAdItem,
  LiveStream,
  MediaType,
  MusicSource,
  Page,
  Post,
  PostCategory,
  PostReaction,
  PostReportReason,
  PostSpraySummary,
  PublicProfile,
  Story,
  StoryGradient,
  StoryMediaType,
  StoryReaction,
  StoryView,
} from '../types';
import { Avatar, formatPresenceStatus } from './Avatar';
import { MediaVideo } from './MediaVideo';
import { MusicAudioBar } from './MusicAudioBar';
import {
  EditPostModal,
  PostPollCard,
  ReportPostModal,
  RepostModal,
  RepostPreviewCard,
} from './PostExtras';
import { ProBadge } from './ProBadge';
import { ReactionControl, ReactionSummary } from './ReactionControl';
import { RichCaption, extractHashtags } from './RichCaption';
import { AdSenseBannerSlot, SponsoredAdCard } from './SponsoredAdCard';
import { StoriesBar } from './StoriesBar';

interface FeedViewProps {
  currentUser: PublicProfile;
  posts: Post[];
  profiles: PublicProfile[];
  pages?: Page[];
  liveStreams?: LiveStream[];
  followingIds: Set<string>;
  postReactions?: Map<string, PostReaction>;
  likedPostIds: Set<string>;
  savedPostIds?: Set<string>;
  postPollVotes?: Map<string, number>;
  onlineUids?: Set<string>;
  lastSeenByUid?: Record<string, number>;
  proUids?: Set<string>;
  isPro?: boolean;
  feedAds?: FeedAdItem[];
  adsFrequency?: number;
  adsenseClientId?: string;
  adsenseSlotId?: string;
  stories?: Story[];
  viewedStoryIds?: Set<string>;
  loading: boolean;
  searchQuery?: string;
  highlightedPostId?: string | null;
  activeLiveCount?: number;
  onClearSearch?: () => void;
  onClearHighlight?: () => void;
  onOpenCompose: (defaultType: MediaType) => void;
  onOpenLive?: () => void;
  onOpenPages?: (pageId?: string) => void;
  onOpenFriends?: () => void;
  onOpenPro?: () => void;
  onOpenAdsStudio?: (draft?: BoostPostDraft) => void;
  onAdImpression?: (adId: string) => void;
  onAdClick?: (ad: FeedAdItem) => Promise<void>;
  onCreateStory?: (input: {
    mediaType: StoryMediaType;
    mediaUrl: string;
    text: string;
    bgGradient: StoryGradient;
    musicTitle?: string;
    musicArtist?: string;
    musicUrl?: string;
    musicSource?: MusicSource;
  }) => Promise<void>;
  onDeleteStory?: (storyId: string) => Promise<void>;
  onMarkStoryViewed?: (storyId: string, reaction?: StoryReaction) => Promise<void>;
  onGetStoryViewers?: (storyId: string) => Promise<StoryView[]>;
  onSendStoryReply?: (target: PublicProfile, text: string) => Promise<void>;
  onToggleLike: (postId: string) => Promise<void>;
  onToggleReaction?: (postId: string, emoji: PostReaction) => Promise<void>;
  onToggleSavePost?: (postId: string, category?: PostCategory) => Promise<boolean>;
  onVotePoll?: (postId: string, optionIndex: number) => Promise<void>;
  onEditPost?: (postId: string, caption: string) => Promise<void>;
  onRepostPost?: (sourcePost: Post, quoteText: string) => Promise<string | void>;
  onPinPost?: (postId: string | null) => Promise<void>;
  onReportPost?: (post: Post, reason: PostReportReason, details: string) => Promise<void>;
  onBlockUser?: (target: PublicProfile) => Promise<void>;
  onResolveMention?: (handle: string) => Promise<PublicProfile | null>;
  onOpenComments: (postId: string, authorName: string) => void;
  onDeletePost: (postId: string) => Promise<void>;
  onToggleFollow: (target: PublicProfile) => Promise<void>;
  onOpenChat: (target: PublicProfile) => void;
  onOpenSendMoney: (target: PublicProfile) => void;
  onViewProfile: (target: PublicProfile) => void;
  sprayByPost?: Record<string, PostSpraySummary>;
  activeSprayBurst?: SprayBurstState | null;
  onOpenSpray?: (post: Post, creator: PublicProfile) => void;
  onStartDuet?: (post: Post, mode: 'duet' | 'stitch') => void;
  onOpenTab?: (tab: AppTab) => void;
}

type FeedFilter = 'all' | 'trending' | 'following' | 'photos' | 'videos';

const TEXT_CARD_STYLES = [
  'bg-gradient-to-br from-emerald-700 via-teal-700 to-slate-900 text-white',
  'bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-900 text-white',
  'bg-gradient-to-br from-amber-600 via-orange-600 to-rose-700 text-white',
  'bg-gradient-to-br from-indigo-800 via-slate-900 to-teal-900 text-white',
  'bg-gradient-to-br from-rose-700 via-red-700 to-slate-900 text-white',
];

function getTextCardClass(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) {
    hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  }
  return TEXT_CARD_STYLES[hash % TEXT_CARD_STYLES.length];
}

function computeTrendingScore(post: Post): number {
  const createdMs = post.createdAt?.toMillis?.() ?? Date.now() - 3_600_000;
  const hoursAgo = Math.max(0, (Date.now() - createdMs) / 3_600_000);
  const engagement = post.likesCount * 1.5 + post.commentsCount * 2.5 + 1;
  return engagement / Math.pow(hoursAgo + 2, 0.85);
}

export function FeedView({
  currentUser,
  posts,
  profiles,
  pages = [],
  liveStreams = [],
  followingIds,
  postReactions,
  likedPostIds,
  savedPostIds,
  postPollVotes,
  onlineUids,
  lastSeenByUid,
  proUids,
  isPro = false,
  feedAds = [],
  adsFrequency = 3,
  adsenseClientId = '',
  adsenseSlotId = '',
  stories = [],
  viewedStoryIds = new Set<string>(),
  loading,
  searchQuery = '',
  highlightedPostId = null,
  activeLiveCount = 0,
  onClearSearch,
  onClearHighlight,
  onOpenCompose,
  onOpenLive,
  onOpenPages,
  onOpenFriends,
  onOpenPro,
  onOpenAdsStudio,
  onAdImpression,
  onAdClick,
  onCreateStory,
  onDeleteStory,
  onMarkStoryViewed,
  onGetStoryViewers,
  onSendStoryReply,
  onToggleLike,
  onToggleReaction,
  onToggleSavePost,
  onVotePoll,
  onEditPost,
  onRepostPost,
  onPinPost,
  onReportPost,
  onBlockUser,
  onResolveMention,
  onOpenComments,
  onDeletePost,
  onToggleFollow,
  onOpenChat,
  onOpenSendMoney,
  onViewProfile,
  sprayByPost = {},
  activeSprayBurst = null,
  onOpenSpray,
  onStartDuet,
  onOpenTab,
}: FeedViewProps) {
  const [filter, setFilter] = useState<FeedFilter>('all');
  const [mobileSearch, setMobileSearch] = useState('');
  const [activeHashtag, setActiveHashtag] = useState<string | null>(null);
  const [showcaseLikes, setShowcaseLikes] = useState<Record<string, boolean>>({});
  const [showcaseComments, setShowcaseComments] = useState<Record<string, string[]>>({});
  const [activeShowcaseInput, setActiveShowcaseInput] = useState<string | null>(null);
  const [showcaseDraft, setShowcaseDraft] = useState('');
  const [mediaErrorIds, setMediaErrorIds] = useState<Record<string, boolean>>({});
  const [retryVersions, setRetryVersions] = useState<Record<string, number>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [heartBurstId, setHeartBurstId] = useState<string | null>(null);
  const lastTapRef = useRef<{ id: string; time: number }>({ id: '', time: 0 });
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    url: string;
    caption: string;
    authorName: string;
  } | null>(null);
  const [downloadToast, setDownloadToast] = useState<{ text: string; isError?: boolean } | null>(null);
  const downloadToastTimerRef = useRef<number | null>(null);

  const showDownloadToast = (text: string, isError = false) => {
    setDownloadToast({ text, isError });
    if (downloadToastTimerRef.current) {
      window.clearTimeout(downloadToastTimerRef.current);
    }
    downloadToastTimerRef.current = window.setTimeout(() => {
      setDownloadToast(null);
    }, isError ? 4200 : 2600);
  };

  const handleDownloadMedia = async (url: string, filenameBase: string, mediaType: 'photo' | 'video') => {
    showDownloadToast(`Preparing ${mediaType === 'video' ? 'video' : 'image'} download…`);
    const res = await downloadMediaFile(url, filenameBase, mediaType);
    if (res.ok) {
      showDownloadToast(`${mediaType === 'video' ? 'Video' : 'Image'} downloaded!`);
    } else {
      showDownloadToast(res.error || 'Download failed. Please try again.', true);
    }
  };

  const [menuPostId, setMenuPostId] = useState<string | null>(null);
  const [confirmDeletePostId, setConfirmDeletePostId] = useState<string | null>(null);
  const [confirmBlockUid, setConfirmBlockUid] = useState<string | null>(null);
  const [editingPost, setEditingPost] = useState<Post | null>(null);
  const [repostingPost, setRepostingPost] = useState<Post | null>(null);
  const [reportingPost, setReportingPost] = useState<Post | null>(null);
  const [pinningPostId, setPinningPostId] = useState<string | null>(null);
  const [hiddenPostIds, setHiddenPostIds] = useState<Set<string>>(() => {
    try {
      const raw = window.localStorage.getItem(`jn_hidden_posts_${currentUser.uid}`);
      if (!raw) return new Set();
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === 'string')) : new Set();
    } catch {
      return new Set();
    }
  });
  const [hiddenToast, setHiddenToast] = useState<{ id: string; authorName: string } | null>(null);

  useEffect(() => {
    if (!menuPostId) {
      setConfirmDeletePostId(null);
      setConfirmBlockUid(null);
      return;
    }
    const onDocClick = () => setMenuPostId(null);
    window.addEventListener('click', onDocClick);
    return () => window.removeEventListener('click', onDocClick);
  }, [menuPostId]);

  const effectiveQuery = (searchQuery || mobileSearch).trim().toLowerCase();

  const profileMap = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    profiles.forEach((p) => map.set(p.uid, p));
    return map;
  }, [profiles]);

  const pageMap = useMemo(() => {
    const map = new Map<string, Page>();
    pages.forEach((pg) => map.set(pg.id, pg));
    return map;
  }, [pages]);

  const discoverPeople = useMemo(
    () => profiles.filter((p) => p.uid !== currentUser.uid),
    [profiles, currentUser.uid]
  );

  const liveNowList = useMemo(
    () => liveStreams.filter((s) => s.status === 'live').slice(0, 6),
    [liveStreams]
  );

  const trendingHashtags = useMemo(() => {
    const counts = new Map<string, number>();
    posts.forEach((p) => {
      if (hiddenPostIds.has(p.id)) return;
      extractHashtags(`${p.caption || ''} ${p.repostCaption || ''}`).forEach((tag) => {
        counts.set(tag, (counts.get(tag) || 0) + 1);
      });
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 8)
      .map(([tag, count]) => ({ tag, count }));
  }, [posts, hiddenPostIds]);

  const filteredPosts = useMemo(() => {
    const base = posts.filter((post) => {
      if (hiddenPostIds.has(post.id)) return false;

      if (filter === 'following') {
        if (!followingIds.has(post.authorUid) && post.authorUid !== currentUser.uid) {
          return false;
        }
      } else if (filter === 'photos' && post.mediaType !== 'photo') {
        return false;
      } else if (filter === 'videos' && post.mediaType !== 'video') {
        return false;
      }

      if (activeHashtag) {
        const postTags = extractHashtags(`${post.caption || ''} ${post.repostCaption || ''}`);
        if (!postTags.includes(activeHashtag)) return false;
      }

      if (effectiveQuery) {
        const hay = `${post.pageName || ''} ${post.pageHandle || ''} ${post.authorName} ${post.authorHandle} ${post.caption} ${post.pollQuestion || ''} ${post.repostCaption || ''} ${post.category}`.toLowerCase();
        if (!hay.includes(effectiveQuery)) return false;
      }
      return true;
    });

    const ordered =
      filter === 'trending'
        ? [...base].sort((a, b) => computeTrendingScore(b) - computeTrendingScore(a))
        : base;

    if (highlightedPostId) {
      const idx = ordered.findIndex((p) => p.id === highlightedPostId);
      if (idx > 0) {
        const copy = [...ordered];
        const [picked] = copy.splice(idx, 1);
        copy.unshift(picked);
        return copy;
      }
    }
    return ordered;
  }, [posts, hiddenPostIds, filter, followingIds, currentUser.uid, activeHashtag, effectiveQuery, highlightedPostId]);

  const videoIdsKey = useMemo(
    () =>
      filteredPosts
        .filter((p) => p.mediaType === 'video' && Boolean(p.mediaUrl))
        .map((p) => p.id)
        .join(','),
    [filteredPosts]
  );

  const {
    activeId: activeVideoId,
    muted: videoMuted,
    registerContainer,
    registerVideo,
    toggleMute,
    togglePlay,
    handleVideoPlay,
    handleVideoPause,
    handleVideoVolumeChange,
  } = useViewportVideoController({
    itemIdsKey: videoIdsKey,
    initialMuted: true,
    activationThreshold: 0.55,
    deactivateThreshold: 0.4,
  });

  const showShowcase =
    !effectiveQuery &&
    !activeHashtag &&
    !highlightedPostId &&
    (filter === 'all' || filter === 'trending' || filter === 'photos');

  const safeAdFreq = Math.min(8, Math.max(2, adsFrequency));

  const persistHiddenPosts = (next: Set<string>) => {
    try {
      window.localStorage.setItem(
        `jn_hidden_posts_${currentUser.uid}`,
        JSON.stringify(Array.from(next).slice(-100))
      );
    } catch {
      // Ignore storage quota errors
    }
  };

  const hidePostFromFeed = (post: Post, authorName: string) => {
    setHiddenPostIds((prev) => {
      const next = new Set(prev);
      next.add(post.id);
      persistHiddenPosts(next);
      return next;
    });
    setMenuPostId(null);
    setHiddenToast({ id: post.id, authorName });
  };

  const unhidePostFromFeed = (postId: string) => {
    setHiddenPostIds((prev) => {
      const next = new Set(prev);
      next.delete(postId);
      persistHiddenPosts(next);
      return next;
    });
    setHiddenToast((curr) => (curr?.id === postId ? null : curr));
  };

  const handleOpenMention = async (handle: string) => {
    const clean = handle.trim().toLowerCase();
    const localMatch = profiles.find((p) => p.handle.toLowerCase() === clean);
    if (localMatch) {
      onViewProfile(localMatch);
      return;
    }
    if (currentUser.handle.toLowerCase() === clean) {
      onViewProfile(currentUser);
      return;
    }
    if (onResolveMention) {
      const resolved = await onResolveMention(clean);
      if (resolved) {
        onViewProfile(resolved);
      }
    }
  };

  const handleHashtagClick = (tag: string) => {
    setActiveHashtag((prev) => (prev === tag ? null : tag));
    setFilter('all');
  };

  const triggerHeartBurst = (id: string) => {
    setHeartBurstId(null);
    requestAnimationFrame(() => setHeartBurstId(id));
    window.setTimeout(() => {
      setHeartBurstId((curr) => (curr === id ? null : curr));
    }, 780);
  };

  const handlePhotoTap = (
    id: string,
    url: string,
    caption: string,
    authorName: string,
    onDoubleLike: () => void
  ) => {
    const now = Date.now();
    if (lastTapRef.current.id === id && now - lastTapRef.current.time < 290) {
      lastTapRef.current = { id: '', time: 0 };
      triggerHeartBurst(id);
      onDoubleLike();
      return;
    }
    lastTapRef.current = { id, time: now };
    window.setTimeout(() => {
      if (lastTapRef.current.id === id && lastTapRef.current.time === now) {
        setLightboxPhoto({ url, caption, authorName });
      }
    }, 295);
  };

  const handleCopyPostLink = async (id: string) => {
    const directUrl = `${window.location.origin}/?tab=feed&post=${encodeURIComponent(id)}`;
    try {
      await navigator.clipboard.writeText(directUrl);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const handleShare = async (id: string, authorName: string, caption: string) => {
    const shareUrl = `${window.location.origin}/?tab=feed&post=${encodeURIComponent(id)}`;
    const shareText = caption
      ? `${authorName} on JN CONNECT: "${caption.slice(0, 110)}"`
      : `Check out ${authorName} on JN CONNECT`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'JN CONNECT', text: shareText, url: shareUrl });
        return;
      }
      await navigator.clipboard.writeText(`${shareText} — ${shareUrl}`);
      setCopiedId(id);
      window.setTimeout(() => setCopiedId((c) => (c === id ? null : c)), 1800);
    } catch {
      // Cancelled or clipboard blocked
    }
  };

  const toggleShowcaseLike = (id: string) => {
    setShowcaseLikes((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const submitShowcaseComment = (id: string) => {
    const clean = showcaseDraft.trim();
    if (!clean) return;
    setShowcaseComments((prev) => ({
      ...prev,
      [id]: [...(prev[id] || []), clean],
    }));
    setShowcaseDraft('');
    setActiveShowcaseInput(null);
  };

  const renderAdSlot = (adIndex: number, keySuffix: string) => {
    if (feedAds.length === 0 || !onAdImpression || !onAdClick) return null;
    const ad = feedAds[adIndex % feedAds.length];
    if (!ad) return null;
    return (
      <SponsoredAdCard
        key={`ad_${ad.id}_${keySuffix}`}
        ad={ad}
        onImpression={onAdImpression}
        onClickAd={onAdClick}
        onOpenPro={() => onOpenPro?.()}
        onOpenAdsStudio={() => onOpenAdsStudio?.()}
      />
    );
  };

  const firstName = currentUser.displayName.split(' ')[0] || 'friend';

  const renderShowcaseCard = (item: ShowcasePost) => {
    const liked = Boolean(showcaseLikes[item.id]);
    const extraComments = showcaseComments[item.id] || [];
    const totalLikes = item.likesCount + (liked ? 1 : 0);
    const totalComments = item.commentsCount + extraComments.length;

    return (
      <article
        key={item.id}
        className="bg-white rounded-none sm:rounded-2xl border-y sm:border border-slate-200/85 overflow-hidden shadow-2xs"
      >
        <div className="p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar src={item.authorAvatar} name={item.authorName} size="md" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">{item.authorName}</p>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 truncate">
                <span>@{item.authorHandle}</span>
                <span aria-hidden="true">·</span>
                <span>{item.timeLabel}</span>
                <span aria-hidden="true">·</span>
                <Globe className="w-3 h-3 shrink-0" />
              </div>
            </div>
          </div>
          <span className="text-xs font-semibold text-emerald-700 shrink-0">Featured</span>
        </div>

        <p className="px-4 pb-3 text-sm sm:text-[15px] text-slate-800 leading-relaxed">
          {item.caption}
        </p>

        <button
          type="button"
          onClick={() =>
            handlePhotoTap(item.id, item.mediaUrl, item.caption, item.authorName, () => {
              if (!liked) toggleShowcaseLike(item.id);
            })
          }
          className="relative block bg-slate-100 aspect-[4/3] w-full overflow-hidden cursor-pointer"
        >
          <img
            src={item.mediaUrl}
            alt={item.caption}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
          {heartBurstId === item.id && (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-1/2 top-1/2 animate-jn-heart-burst text-white drop-shadow-lg"
            >
              <Heart className="w-20 h-20 fill-rose-500 text-rose-500" />
            </span>
          )}
        </button>

        <div className="px-4 py-2 flex items-center justify-between text-xs text-slate-500">
          <span className="font-mono-num">{totalLikes} likes</span>
          <div className="flex items-center gap-3">
            <span className="font-mono-num">{totalComments} comments</span>
            <span>{item.authorLocation}</span>
          </div>
        </div>

        <div className="px-2 py-1 grid grid-cols-3 border-t border-slate-100 gap-0.5">
          <button
            type="button"
            onClick={() => toggleShowcaseLike(item.id)}
            className={`min-h-[42px] rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              liked ? 'text-rose-600 bg-rose-50/70' : 'text-slate-600 hover:bg-slate-100'
            }`}
          >
            <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
            <span>{liked ? 'Liked' : 'Like'}</span>
          </button>
          <button
            type="button"
            onClick={() =>
              setActiveShowcaseInput((prev) => (prev === item.id ? null : item.id))
            }
            className="min-h-[42px] rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Comment</span>
          </button>
          <button
            type="button"
            onClick={() => void handleShare(item.id, item.authorName, item.caption)}
            className="min-h-[42px] rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            {copiedId === item.id ? (
              <>
                <Check className="w-4 h-4 text-emerald-600" />
                <span className="text-emerald-700">Copied</span>
              </>
            ) : (
              <>
                <Share2 className="w-4 h-4" />
                <span>Share</span>
              </>
            )}
          </button>
        </div>

        {extraComments.length > 0 && (
          <div className="px-4 py-2.5 border-t border-slate-100 space-y-1.5 bg-slate-50/60">
            {extraComments.map((comment, idx) => (
              <p key={idx} className="text-xs text-slate-700">
                <span className="font-semibold text-slate-900 mr-1.5">
                  @{currentUser.handle}
                </span>
                {comment}
              </p>
            ))}
          </div>
        )}

        {activeShowcaseInput === item.id && (
          <div className="px-4 py-3 border-t border-slate-100 flex items-center gap-2">
            <input
              type="text"
              value={showcaseDraft}
              onChange={(e) => setShowcaseDraft(e.target.value)}
              placeholder="Write a comment..."
              className="flex-1 min-h-[40px] px-3.5 rounded-xl bg-slate-100 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
            <button
              type="button"
              onClick={() => submitShowcaseComment(item.id)}
              className="min-h-[40px] px-4 rounded-xl bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
            >
              Reply
            </button>
          </div>
        )}
      </article>
    );
  };

  let renderedCardsSinceAd = 0;
  let adsInserted = 0;
  const feedElements: React.ReactNode[] = [];

  filteredPosts.forEach((post) => {
    const isMine = post.authorUid === currentUser.uid;
    const userReaction = postReactions?.get(post.id) ?? (likedPostIds.has(post.id) ? '❤️' : undefined);
    const authorProfile =
      profileMap.get(post.authorUid) || (isMine ? currentUser : undefined);
    const linkedPage = post.pageId ? pageMap.get(post.pageId) : undefined;
    const isPagePost = Boolean(post.pageId && (linkedPage || post.pageName));
    const displayAuthorName = isPagePost
      ? linkedPage?.name || post.pageName || post.authorName
      : authorProfile?.displayName || post.authorName;
    const displayAuthorHandle = isPagePost
      ? linkedPage?.handle || post.pageHandle || post.authorHandle
      : authorProfile?.handle || post.authorHandle;
    const displayAuthorAvatar = isPagePost
      ? linkedPage
        ? linkedPage.avatarUrl
        : post.pageAvatar || post.authorAvatar
      : authorProfile
      ? authorProfile.avatarUrl
      : post.authorAvatar;
    const isFollowing = followingIds.has(post.authorUid);
    const hasMediaError = Boolean(mediaErrorIds[post.id]);
    const retryVersion = retryVersions[post.id] || 0;
    const isPinnedToMyProfile = isMine && currentUser.pinnedPostId === post.id;
    const isHighlighted = highlightedPostId === post.id;
    const isShortTextCard =
      post.mediaType === 'text' &&
      !post.repostOfId &&
      !post.pollQuestion &&
      post.caption.trim().length > 0 &&
      post.caption.trim().length <= 160;
    const isMenuOpen = menuPostId === post.id;
    const isSaved = Boolean(savedPostIds?.has(post.id));

    const handleHeaderClick = () => {
      if (isPagePost && post.pageId && onOpenPages) {
        onOpenPages(post.pageId);
      } else if (authorProfile) {
        onViewProfile(authorProfile);
      }
    };

    feedElements.push(
      <article
        key={post.id}
        className={`bg-white rounded-none sm:rounded-2xl border-y sm:border overflow-visible shadow-2xs transition-all ${
          isHighlighted
            ? 'border-emerald-500 ring-2 ring-emerald-500/25'
            : 'border-slate-200/85'
        }`}
      >
        {isHighlighted && (
          <div className="px-4 py-2 bg-emerald-50 border-b border-emerald-100 rounded-none sm:rounded-t-2xl flex items-center justify-between text-xs text-emerald-800">
            <span className="font-semibold">Shared post</span>
            {onClearHighlight && (
              <button
                type="button"
                onClick={onClearHighlight}
                className="font-semibold hover:underline cursor-pointer"
              >
                Dismiss
              </button>
            )}
          </div>
        )}

        <div className="p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={handleHeaderClick}
              className="shrink-0 cursor-pointer"
            >
              <Avatar
                src={displayAuthorAvatar}
                name={displayAuthorName}
                size="md"
                presence={
                  !isPagePost && authorProfile
                    ? onlineUids?.has(authorProfile.uid)
                      ? 'online'
                      : 'offline'
                    : null
                }
              />
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={handleHeaderClick}
                  className="text-sm font-bold text-slate-900 hover:underline truncate cursor-pointer text-left"
                >
                  {displayAuthorName}
                </button>
                {!isPagePost && (
                  <ProBadge uid={post.authorUid} proUids={proUids} size="xs" />
                )}
                {isPagePost && (
                  <span className="text-[11px] font-semibold text-emerald-700">Page</span>
                )}
                {!isPagePost && !isMine && authorProfile && (
                  <>
                    <span aria-hidden="true" className="text-slate-400">
                      ·
                    </span>
                    <button
                      type="button"
                      onClick={() => void onToggleFollow(authorProfile)}
                      className={`text-xs font-bold cursor-pointer ${
                        isFollowing
                          ? 'text-slate-500 hover:text-slate-700'
                          : 'text-emerald-700 hover:underline'
                      }`}
                    >
                      {isFollowing ? 'Following' : 'Follow'}
                    </button>
                  </>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 truncate">
                <span>@{displayAuthorHandle}</span>
                <span aria-hidden="true">·</span>
                <span>{formatRelativeTime(post.createdAt)}</span>
                {post.repostOfId && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-0.5 text-emerald-700 font-medium">
                      <Repeat2 className="w-3 h-3" />
                      Reposted
                    </span>
                  </>
                )}
                {post.edited && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="text-slate-400">Edited</span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <Globe className="w-3 h-3 shrink-0" />
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1 shrink-0 relative">
            {isMine && onOpenAdsStudio && (
              <button
                type="button"
                onClick={() =>
                  onOpenAdsStudio({
                    sourcePostId: post.id,
                    headline: (post.caption || `${displayAuthorName} on JN CONNECT`).slice(0, 80),
                    body: (post.caption || 'Check out my latest post and connect with me on JN CONNECT.').slice(0, 220),
                    imageUrl: post.mediaType === 'photo' ? post.mediaUrl : '',
                    targetUrl: `app:profile:${currentUser.uid}`,
                    ctaLabel: 'Visit Profile',
                  })
                }
                title="Boost this post as a sponsored ad"
                className="min-h-[36px] px-2.5 rounded-xl bg-amber-50 hover:bg-amber-100 text-amber-800 text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors"
              >
                <TrendingUp className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Boost</span>
              </button>
            )}
            {!isMine && authorProfile && (
              <button
                type="button"
                onClick={() => onOpenSendMoney(authorProfile)}
                aria-label={`Send money to ${displayAuthorName}`}
                className="min-h-[38px] px-2.5 rounded-xl text-emerald-700 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                title="Send Wallet Payment"
              >
                <ArrowUpRight className="w-3.5 h-3.5" />
                <span>Pay</span>
              </button>
            )}

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setConfirmDeletePostId(null);
                setConfirmBlockUid(null);
                setMenuPostId((curr) => (curr === post.id ? null : post.id));
              }}
              aria-label="Post actions"
              className="min-h-[38px] min-w-[38px] rounded-xl text-slate-400 hover:text-slate-800 hover:bg-slate-100 flex items-center justify-center cursor-pointer transition-colors"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {isMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="absolute right-0 top-10 z-30 w-56 rounded-2xl bg-white border border-slate-200 shadow-xl py-1.5 text-xs"
              >
                {onToggleSavePost && (
                  <button
                    type="button"
                    onClick={() => {
                      void onToggleSavePost(post.id, post.category);
                      setMenuPostId(null);
                    }}
                    className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer"
                  >
                    <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-emerald-600 text-emerald-600' : ''}`} />
                    <span>{isSaved ? 'Unsave Post' : 'Save Post'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    void handleCopyPostLink(post.id);
                    setMenuPostId(null);
                  }}
                  className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer"
                >
                  <Link2 className="w-4 h-4" />
                  <span>Copy Direct Link</span>
                </button>

                {post.mediaUrl && (post.mediaType === 'photo' || post.mediaType === 'video') && (
                  <button
                    type="button"
                    onClick={() => {
                      void handleDownloadMedia(
                        post.mediaUrl,
                        `jn-${post.mediaType}-${displayAuthorHandle}-${post.id.slice(0, 6)}`,
                        post.mediaType === 'video' ? 'video' : 'photo'
                      );
                      setMenuPostId(null);
                    }}
                    className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer"
                  >
                    <Download className="w-4 h-4 text-emerald-700" />
                    <span>Download {post.mediaType === 'video' ? 'Video' : 'Photo'}</span>
                  </button>
                )}

                {isMine && onEditPost && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPost(post);
                      setMenuPostId(null);
                    }}
                    className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" />
                    <span>Edit Caption</span>
                  </button>
                )}

                {isMine && onPinPost && (
                  <button
                    type="button"
                    disabled={pinningPostId === post.id}
                    onClick={async () => {
                      setPinningPostId(post.id);
                      try {
                        await onPinPost(isPinnedToMyProfile ? null : post.id);
                      } finally {
                        setPinningPostId(null);
                        setMenuPostId(null);
                      }
                    }}
                    className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer"
                  >
                    {isPinnedToMyProfile ? (
                      <PinOff className="w-4 h-4 text-amber-600" />
                    ) : (
                      <Pin className="w-4 h-4 text-emerald-700" />
                    )}
                    <span>{isPinnedToMyProfile ? 'Unpin from Profile' : 'Pin to Profile'}</span>
                  </button>
                )}

                {isMine && (
                  confirmDeletePostId === post.id ? (
                    <div className="px-3.5 py-2 bg-rose-50 border-t border-rose-100 flex items-center justify-between gap-2">
                      <span className="text-[11px] font-semibold text-rose-700">Delete post?</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePostId(null)}
                          className="px-2 py-1 rounded bg-white border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                        >
                          No
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMenuPostId(null);
                            setConfirmDeletePostId(null);
                            void onDeletePost(post.id);
                          }}
                          className="px-2 py-1 rounded bg-rose-600 text-white font-semibold cursor-pointer"
                        >
                          Yes
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeletePostId(post.id)}
                      className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-rose-600 hover:bg-rose-50 font-semibold cursor-pointer border-t border-slate-100"
                    >
                      <Trash2 className="w-4 h-4" />
                      <span>Delete Post</span>
                    </button>
                  )
                )}

                {!isMine && (
                  <>
                    <button
                      type="button"
                      onClick={() => hidePostFromFeed(post, displayAuthorName)}
                      className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer border-t border-slate-100"
                    >
                      <EyeOff className="w-4 h-4" />
                      <span>Not Interested / Hide</span>
                    </button>
                    {onReportPost && (
                      <button
                        type="button"
                        onClick={() => {
                          setReportingPost(post);
                          setMenuPostId(null);
                        }}
                        className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-amber-700 hover:bg-amber-50 font-semibold cursor-pointer"
                      >
                        <Flag className="w-4 h-4" />
                        <span>Report Post</span>
                      </button>
                    )}
                    {onBlockUser && authorProfile && (
                      confirmBlockUid === authorProfile.uid ? (
                        <div className="px-3.5 py-2 bg-rose-50 border-t border-rose-100 flex items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-rose-700">
                            Block @{authorProfile.handle}?
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmBlockUid(null)}
                              className="px-2 py-1 rounded bg-white border border-slate-200 text-slate-600 font-semibold cursor-pointer"
                            >
                              No
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setMenuPostId(null);
                                setConfirmBlockUid(null);
                                void onBlockUser(authorProfile);
                              }}
                              className="px-2 py-1 rounded bg-rose-600 text-white font-semibold cursor-pointer"
                            >
                              Block
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmBlockUid(authorProfile.uid)}
                          className="w-full px-3.5 py-2.5 text-left flex items-center gap-2.5 text-rose-600 hover:bg-rose-50 font-semibold cursor-pointer"
                        >
                          <Ban className="w-4 h-4" />
                          <span>Block @{authorProfile.handle}</span>
                        </button>
                      )
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>

        {isShortTextCard ? (
          <div className={`px-6 py-12 flex items-center justify-center text-center ${getTextCardClass(post.id)}`}>
            <p className="font-display text-xl sm:text-2xl font-bold leading-snug max-w-md text-balance whitespace-pre-wrap break-words">
              <RichCaption
                text={post.caption}
                linkClassName="underline decoration-white/60 hover:text-emerald-200 font-bold"
                onClickHashtag={handleHashtagClick}
                onClickMention={(h) => void handleOpenMention(h)}
              />
            </p>
          </div>
        ) : post.caption ? (
          <p className="px-4 pb-3 text-sm sm:text-[15px] text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
            <RichCaption
              text={post.caption}
              onClickHashtag={handleHashtagClick}
              onClickMention={(h) => void handleOpenMention(h)}
            />
          </p>
        ) : null}

        <PostPollCard
          post={post}
          votedOptionIndex={postPollVotes?.get(post.id)}
          onVote={onVotePoll}
        />

        <RepostPreviewCard
          post={post}
          onClickAuthor={(authorUid, handle) => {
            const match =
              profiles.find((p) => p.uid === authorUid || p.handle === handle) ||
              (currentUser.uid === authorUid ? currentUser : undefined);
            if (match) {
              onViewProfile(match);
            } else if (handle) {
              void handleOpenMention(handle);
            }
          }}
          onClickHashtag={handleHashtagClick}
          onClickMention={(h) => void handleOpenMention(h)}
          onOpenPhoto={(url, caption, authorName) =>
            setLightboxPhoto({ url, caption, authorName })
          }
        />

        {post.mediaType === 'photo' && post.mediaUrl && (
          <div className="bg-slate-100 w-full max-h-[680px] sm:max-h-[720px] overflow-hidden">
            {hasMediaError ? (
              <div className="py-12 px-4 text-center space-y-2">
                <p className="text-xs text-slate-500">Photo could not be displayed.</p>
                <button
                  type="button"
                  onClick={() => {
                    setMediaErrorIds((prev) => ({ ...prev, [post.id]: false }));
                    setRetryVersions((prev) => ({
                      ...prev,
                      [post.id]: (prev[post.id] || 0) + 1,
                    }));
                  }}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Retry loading photo
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() =>
                  handlePhotoTap(
                    post.id,
                    post.mediaUrl,
                    post.caption,
                    displayAuthorName,
                    () => {
                      if (!userReaction) {
                        void (onToggleReaction
                          ? onToggleReaction(post.id, '❤️')
                          : onToggleLike(post.id));
                      }
                    }
                  )
                }
                className="relative block w-full bg-slate-100 cursor-pointer"
              >
                <img
                  key={`${post.id}_img_${retryVersion}`}
                  src={post.mediaUrl}
                  alt={post.caption || `Photo by ${displayAuthorName}`}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setMediaErrorIds((prev) => ({ ...prev, [post.id]: true }))
                  }
                  className="w-full max-h-[680px] sm:max-h-[720px] object-cover mx-auto block"
                />
                {heartBurstId === post.id && (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute left-1/2 top-1/2 animate-jn-heart-burst text-white drop-shadow-lg"
                  >
                    <Heart className="w-20 h-20 fill-rose-500 text-rose-500" />
                  </span>
                )}
              </button>
            )}
          </div>
        )}

        {post.mediaType === 'photo' && post.musicUrl && (
          <div className="pt-2.5">
            <MusicAudioBar
              musicTitle={post.musicTitle}
              musicArtist={post.musicArtist}
              musicUrl={post.musicUrl}
            />
          </div>
        )}

        {post.mediaType === 'video' && post.mediaUrl && (
          <div ref={registerContainer(post.id)} className="w-full overflow-hidden relative">
            {post.duetOfId && post.duetMediaUrl && post.duetMode === 'duet' ? (
              <div className="grid grid-cols-2 bg-black gap-0.5">
                <div className="relative aspect-[3/4] overflow-hidden bg-black">
                  <MediaVideo
                    postId={post.id}
                    src={post.mediaUrl}
                    videoRefCallback={registerVideo(post.id)}
                    muted={activeVideoId === post.id ? videoMuted : true}
                    controls={false}
                    variant="feed"
                    isMine={isMine}
                    onTogglePlay={() => togglePlay(post.id)}
                    onToggleMute={toggleMute}
                    onPlay={() => handleVideoPlay(post.id)}
                    onPause={() => handleVideoPause(post.id)}
                    onVolumeChange={() => handleVideoVolumeChange(post.id)}
                    onDeletePost={isMine ? () => onDeletePost(post.id) : undefined}
                  />
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-emerald-600/90 text-white text-[10px] font-bold">
                    Duet
                  </span>
                </div>
                <div className="relative aspect-[3/4] overflow-hidden bg-zinc-950">
                  <video
                    src={post.duetMediaUrl}
                    data-duet-companion="true"
                    muted
                    playsInline
                    loop
                    autoPlay={activeVideoId === post.id}
                    preload="metadata"
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-md bg-black/70 text-white text-[10px] font-semibold">
                    @{post.duetAuthorHandle || 'creator'}
                  </span>
                </div>
              </div>
            ) : (
              <>
                {post.duetOfId && post.duetMode === 'stitch' && (
                  <div className="px-4 py-1.5 bg-emerald-50 border-y border-emerald-100 text-[11px] font-semibold text-emerald-800 flex items-center gap-1.5">
                    <Scissors className="w-3.5 h-3.5" />
                    <span>Stitched from @{post.duetAuthorHandle || 'creator'}</span>
                  </div>
                )}
                <MediaVideo
                  postId={post.id}
                  src={post.mediaUrl}
                  videoRefCallback={registerVideo(post.id)}
                  muted={activeVideoId === post.id ? videoMuted : true}
                  controls={false}
                  variant="feed"
                  isMine={isMine}
                  onTogglePlay={() => togglePlay(post.id)}
                  onToggleMute={toggleMute}
                  onPlay={() => handleVideoPlay(post.id)}
                  onPause={() => handleVideoPause(post.id)}
                  onVolumeChange={() => handleVideoVolumeChange(post.id)}
                  onDeletePost={isMine ? () => onDeletePost(post.id) : undefined}
                />
              </>
            )}

            {activeSprayBurst?.postId === post.id && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20 animate-fade-in">
                <div className="px-4 py-2 rounded-2xl bg-emerald-600/95 text-white shadow-xl flex items-center gap-2">
                  <Sparkles className="w-5 h-5 text-amber-300" />
                  <span className="font-display font-bold text-sm font-mono-num">
                    +₦{activeSprayBurst.amountNgn.toLocaleString()} sprayed!
                  </span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Spray Celebration Overlay for photo/text posts */}
        {post.mediaType !== 'video' && activeSprayBurst?.postId === post.id && (
          <div className="mx-4 mt-2 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center justify-center gap-2 shadow-sm">
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span className="font-mono-num">
              {activeSprayBurst.senderName} sprayed ₦{activeSprayBurst.amountNgn.toLocaleString()}!
            </span>
          </div>
        )}

        {/* Live Spray Summary Strip */}
        {sprayByPost[post.id]?.totalNgn > 0 && (
          <div className="mx-4 mt-2 px-3 py-1.5 rounded-xl bg-amber-50 border border-amber-200/80 flex items-center justify-between gap-2 text-[11px] text-amber-900">
            <span className="inline-flex items-center gap-1.5 font-bold font-mono-num">
              <Sparkles className="w-3.5 h-3.5 text-amber-600 shrink-0" />
              ₦{sprayByPost[post.id].totalNgn.toLocaleString()} sprayed
            </span>
            {sprayByPost[post.id].topSprayerName && (
              <span className="truncate text-amber-800">
                Top: {sprayByPost[post.id].topSprayerName}
              </span>
            )}
          </div>
        )}

        {/* FB-Style Counts Row */}
        <div className="px-4 py-2 flex items-center justify-between text-xs text-slate-500">
          <ReactionSummary
            likesCount={post.likesCount}
            reactionCounts={post.reactionCounts}
            userReaction={userReaction}
          />
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onOpenComments(post.id, displayAuthorName)}
              className="font-mono-num hover:underline cursor-pointer"
            >
              {post.commentsCount} comments
            </button>
            {(post.repostsCount || 0) > 0 && (
              <span className="font-mono-num">{post.repostsCount} reposts</span>
            )}
          </div>
        </div>

        {/* FB-Style Action Bar */}
        <div className="px-2 py-1 flex items-center border-t border-slate-100 gap-0.5">
          <div className="flex-1 min-w-0">
            <ReactionControl
              userReaction={userReaction}
              likesCount={post.likesCount}
              onReact={(emoji) =>
                onToggleReaction ? onToggleReaction(post.id, emoji) : onToggleLike(post.id)
              }
            />
          </div>

          <button
            type="button"
            onClick={() => onOpenComments(post.id, displayAuthorName)}
            className="flex-1 min-w-0 min-h-[42px] rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <MessageCircle className="w-4 h-4 shrink-0" />
            <span>Comment</span>
          </button>

          {onRepostPost && (
            <button
              type="button"
              onClick={() => setRepostingPost(post)}
              className="flex-1 min-w-0 min-h-[42px] rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-emerald-700 transition-colors cursor-pointer"
            >
              <Repeat2 className="w-4 h-4 shrink-0" />
              <span>Repost</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => void handleShare(post.id, displayAuthorName, post.caption)}
            className="flex-1 min-w-0 min-h-[42px] rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            {copiedId === post.id ? (
              <>
                <Check className="w-4 h-4 shrink-0 text-emerald-600" />
                <span className="text-emerald-700">Copied</span>
              </>
            ) : (
              <>
                <Share2 className="w-4 h-4 shrink-0" />
                <span>Share</span>
              </>
            )}
          </button>

          {!isMine && authorProfile && onOpenSpray && (
            <button
              type="button"
              onClick={() => onOpenSpray(post, authorProfile)}
              title={`Spray Naira to ${displayAuthorName}`}
              className="min-h-[42px] px-2.5 rounded-xl flex items-center justify-center gap-1 text-xs font-bold text-amber-700 bg-amber-50 hover:bg-amber-100 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" />
              <span>₦</span>
            </button>
          )}

          {post.mediaType === 'video' && post.mediaUrl && onStartDuet && (
            <button
              type="button"
              onClick={() => onStartDuet(post, 'duet')}
              title="Duet this reel"
              className="min-h-[42px] px-2 rounded-xl flex items-center justify-center gap-1 text-xs font-semibold text-slate-600 hover:bg-slate-100 hover:text-emerald-700 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Scissors className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Duet</span>
            </button>
          )}

          {!isMine && authorProfile && (
            <button
              type="button"
              onClick={() => onOpenChat(authorProfile)}
              aria-label={`Message ${displayAuthorName}`}
              title={`Message ${displayAuthorName}`}
              className="min-h-[42px] min-w-[42px] rounded-xl flex items-center justify-center text-slate-500 hover:bg-slate-100 hover:text-slate-800 transition-colors cursor-pointer shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          )}

          {onToggleSavePost && (
            <button
              type="button"
              onClick={() => void onToggleSavePost(post.id, post.category)}
              aria-label={savedPostIds?.has(post.id) ? 'Remove bookmark' : 'Save post'}
              title={savedPostIds?.has(post.id) ? 'Saved' : 'Save post'}
              className={`min-h-[42px] min-w-[42px] rounded-xl flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                savedPostIds?.has(post.id)
                  ? 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                  : 'text-slate-500 hover:bg-slate-100 hover:text-slate-800'
              }`}
            >
              <Bookmark
                className={`w-4 h-4 ${savedPostIds?.has(post.id) ? 'fill-current' : ''}`}
              />
            </button>
          )}
        </div>
      </article>
    );

    renderedCardsSinceAd += 1;
    if (feedAds.length > 0 && renderedCardsSinceAd >= safeAdFreq) {
      const adNode = renderAdSlot(adsInserted, `after_${post.id}`);
      if (adNode) {
        feedElements.push(adNode);
        adsInserted += 1;
      }
      renderedCardsSinceAd = 0;
    }
  });

  if (showShowcase) {
    SHOWCASE_POSTS.forEach((item, idx) => {
      feedElements.push(renderShowcaseCard(item));
      renderedCardsSinceAd += 1;
      if (feedAds.length > 0 && renderedCardsSinceAd >= safeAdFreq) {
        const adNode = renderAdSlot(adsInserted, `showcase_${idx}`);
        if (adNode) {
          feedElements.push(adNode);
          adsInserted += 1;
        }
        renderedCardsSinceAd = 0;
      } else if (idx === 0 && adsInserted === 0 && feedAds.length > 0) {
        const adNode = renderAdSlot(0, `showcase_lead`);
        if (adNode) {
          feedElements.push(adNode);
          adsInserted += 1;
        }
        renderedCardsSinceAd = 0;
      }
    });
  }

  return (
    <div className="space-y-2 sm:space-y-3.5 pb-24 lg:pb-10">
      {/* Mobile Feed Search & Quick Shortcuts Strip (Flush like Facebook) */}
      <div className="lg:hidden bg-white border-b border-slate-200/85 px-3 py-2.5 space-y-2">
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={mobileSearch}
            onChange={(e) => setMobileSearch(e.target.value)}
            placeholder="Search posts, reels, or friends..."
            className="w-full h-10 pl-10 pr-9 rounded-full bg-[#F0F2F5] border border-transparent text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-emerald-600"
          />
          {(mobileSearch || searchQuery) && (
            <button
              type="button"
              onClick={() => {
                setMobileSearch('');
                onClearSearch?.();
              }}
              aria-label="Clear search"
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {onOpenTab && (
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => onOpenTab('explore')}
              className="min-h-[40px] px-2.5 rounded-xl bg-[#F0F2F5] hover:bg-slate-200/80 flex items-center justify-center gap-1.5 text-xs font-bold text-slate-800 cursor-pointer whitespace-nowrap"
            >
              <Compass className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Explore</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenTab('market')}
              className="min-h-[40px] px-2.5 rounded-xl bg-[#F0F2F5] hover:bg-slate-200/80 flex items-center justify-center gap-1.5 text-xs font-bold text-slate-800 cursor-pointer whitespace-nowrap"
            >
              <ShoppingBag className="w-4 h-4 text-slate-800 shrink-0" />
              <span>Market</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenTab('rewards')}
              className="min-h-[40px] px-2.5 rounded-xl bg-[#F0F2F5] hover:bg-slate-200/80 flex items-center justify-center gap-1.5 text-xs font-bold text-slate-800 cursor-pointer whitespace-nowrap"
            >
              <Award className="w-4 h-4 text-amber-500 shrink-0" />
              <span>Rewards</span>
            </button>
          </div>
        )}
      </div>

      {/* Composer Card */}
      <div className="bg-white rounded-none sm:rounded-2xl border-y sm:border border-slate-200/85 p-3.5 sm:p-4 shadow-2xs">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onViewProfile(currentUser)}
            className="shrink-0 cursor-pointer"
          >
            <Avatar src={currentUser.avatarUrl} name={currentUser.displayName} size="md" />
          </button>
          <button
            type="button"
            onClick={() => onOpenCompose('text')}
            className="flex-1 min-h-[44px] px-4 rounded-full bg-[#F0F2F5] hover:bg-slate-200/80 text-left text-sm sm:text-[15px] text-slate-500 transition-colors cursor-pointer truncate"
          >
            What&apos;s on your mind, {firstName}?
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1 mt-3 pt-2.5 border-t border-slate-100">
          <button
            type="button"
            onClick={() => onOpenLive?.()}
            className="min-h-[42px] px-1 rounded-xl hover:bg-rose-50/70 flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Radio className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{activeLiveCount > 0 ? `Live (${activeLiveCount})` : 'Live'}</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenCompose('photo')}
            className="min-h-[42px] px-1 rounded-xl hover:bg-slate-100 flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            <ImagePlus className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Photo</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenCompose('video')}
            className="min-h-[42px] px-1 rounded-xl hover:bg-slate-100 flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Film className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>Reel</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenCompose('text')}
            className="min-h-[42px] px-1 rounded-xl hover:bg-slate-100 flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-700 transition-colors cursor-pointer whitespace-nowrap"
          >
            <Type className="w-4 h-4 text-slate-700 shrink-0" />
            <span>Write</span>
          </button>
        </div>
      </div>

      {/* Live Now Strip (when broadcasts are active) */}
      {liveNowList.length > 0 && !effectiveQuery && (
        <div className="bg-white rounded-none sm:rounded-2xl border-y sm:border border-slate-200/85 p-3.5 shadow-2xs">
          <div className="flex items-center justify-between mb-2.5">
            <h2 className="font-display text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Radio className="w-4 h-4 text-rose-600" />
              <span>Live Now</span>
            </h2>
            <button
              type="button"
              onClick={() => onOpenLive?.()}
              className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
            >
              Watch All
            </button>
          </div>
          <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-0.5">
            {liveNowList.map((stream) => (
              <button
                key={stream.id}
                type="button"
                onClick={() => onOpenLive?.()}
                className="flex items-center gap-2.5 pr-3 pl-1.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200/70 shrink-0 text-left cursor-pointer transition-colors"
              >
                <Avatar src={stream.hostAvatar} name={stream.hostName} size="sm" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate max-w-[120px]">
                    {stream.hostName}
                  </p>
                  <p className="text-[11px] text-rose-700 font-mono-num">
                    {stream.viewerCount} watching
                  </p>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* 24-Hour Stories Strip */}
      {onCreateStory && (
        <StoriesBar
          currentUser={currentUser}
          profiles={profiles}
          stories={stories}
          viewedStoryIds={viewedStoryIds}
          onCreateStory={onCreateStory}
          onDeleteStory={onDeleteStory || (async () => undefined)}
          onMarkStoryViewed={onMarkStoryViewed || (async () => undefined)}
          onGetStoryViewers={onGetStoryViewers || (async () => [])}
          onSendStoryReply={onSendStoryReply || (async () => undefined)}
          onViewProfile={onViewProfile}
        />
      )}

      {/* Feed Filter Tabs */}
      <div className="flex items-center gap-1 px-2 py-1.5 sm:p-1 bg-white border-y sm:border border-slate-200/85 rounded-none sm:rounded-2xl overflow-x-auto no-scrollbar shadow-2xs">
        {(
          [
            { id: 'all', label: 'For You' },
            { id: 'trending', label: 'Trending', icon: Flame },
            { id: 'following', label: 'Following' },
            { id: 'photos', label: 'Photos' },
            { id: 'videos', label: 'Reels' },
          ] as Array<{ id: FeedFilter; label: string; icon?: typeof Flame }>
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`flex-1 min-h-[38px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 flex items-center justify-center gap-1 transition-colors cursor-pointer ${
                filter === tab.id
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              {Icon && <Icon className="w-3.5 h-3.5 shrink-0" />}
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Trending Hashtags Strip */}
      {trendingHashtags.length > 0 && !effectiveQuery && (
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar px-3 sm:px-0.5 py-0.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-500 shrink-0 pl-1">
            <Hash className="w-3.5 h-3.5 text-emerald-700" />
            Trending
          </span>
          {trendingHashtags.map(({ tag, count }) => {
            const isSelected = activeHashtag === tag;
            return (
              <button
                key={tag}
                type="button"
                onClick={() => handleHashtagClick(tag)}
                className={`min-h-[32px] px-3 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                  isSelected
                    ? 'bg-emerald-600 border-emerald-600 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-300 hover:text-emerald-700'
                }`}
              >
                {tag} <span className="opacity-70 font-mono-num">({count})</span>
              </button>
            );
          })}
          {activeHashtag && (
            <button
              type="button"
              onClick={() => setActiveHashtag(null)}
              className="min-h-[32px] px-2.5 rounded-full bg-slate-200 text-slate-700 text-xs font-semibold shrink-0 cursor-pointer hover:bg-slate-300"
            >
              Clear
            </button>
          )}
        </div>
      )}

      {hiddenToast && (
        <div className="bg-slate-900 text-white rounded-xl sm:rounded-2xl mx-2 sm:mx-0 px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
          <span>
            Hidden post from <strong>{hiddenToast.authorName}</strong>.
          </span>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => unhidePostFromFeed(hiddenToast.id)}
              className="font-bold text-emerald-400 hover:underline cursor-pointer"
            >
              Undo
            </button>
            <button
              type="button"
              onClick={() => setHiddenToast(null)}
              aria-label="Dismiss"
              className="text-slate-400 hover:text-white cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Mobile Add Friends Strip */}
      {discoverPeople.length > 0 && !effectiveQuery && (
        <div className="lg:hidden bg-white rounded-none sm:rounded-2xl border-y sm:border border-slate-200/85 p-3.5 shadow-2xs">
          <div className="flex items-center justify-between mb-2.5">
            <h2 className="font-display text-sm font-bold text-slate-900">Add Friends</h2>
            {onOpenFriends ? (
              <button
                type="button"
                onClick={onOpenFriends}
                className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
              >
                See All ({discoverPeople.length})
              </button>
            ) : (
              <span className="text-xs text-slate-400 font-mono-num">{discoverPeople.length}</span>
            )}
          </div>
          <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
            {discoverPeople.map((person) => {
              const isFollowing = followingIds.has(person.uid);
              const presenceInfo = formatPresenceStatus(person.uid, onlineUids, lastSeenByUid);
              return (
                <div
                  key={person.uid}
                  className="w-36 shrink-0 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 flex flex-col items-center text-center"
                >
                  <button
                    type="button"
                    onClick={() => onViewProfile(person)}
                    title={presenceInfo.label}
                    className="cursor-pointer flex flex-col items-center"
                  >
                    <Avatar
                      src={person.avatarUrl}
                      name={person.displayName}
                      size="lg"
                      presence={presenceInfo.isOnline ? 'online' : 'offline'}
                    />
                    <p className="text-xs font-bold text-slate-900 mt-2 truncate max-w-[116px]">
                      {person.displayName}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate max-w-[116px]">
                      @{person.handle}
                    </p>
                    <span
                      className={`text-[10px] font-semibold mt-0.5 ${
                        presenceInfo.isOnline ? 'text-emerald-600' : 'text-slate-400'
                      }`}
                    >
                      {presenceInfo.isOnline ? 'Active now' : 'Offline'}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onToggleFollow(person)}
                    className={`mt-2.5 w-full min-h-[36px] rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                      isFollowing
                        ? 'bg-slate-200 text-slate-800 hover:bg-rose-100 hover:text-rose-700'
                        : 'bg-emerald-600 text-white hover:bg-emerald-700'
                    }`}
                  >
                    {isFollowing ? 'Unfollow' : 'Follow'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Feed Stream */}
      {loading ? (
        <div className="bg-white rounded-none sm:rounded-2xl border-y sm:border border-slate-200/85 p-8 text-center">
          <p className="text-sm text-slate-500">Loading your feed...</p>
        </div>
      ) : feedElements.length === 0 ? (
        <div className="bg-white rounded-none sm:rounded-2xl border-y sm:border border-slate-200/85 p-8 text-center">
          <p className="font-display text-base font-bold text-slate-900">
            {effectiveQuery ? 'No matching posts found' : 'Nothing here yet'}
          </p>
          <p className="text-xs text-slate-500 mt-1 mb-4">
            {effectiveQuery
              ? `No posts match "${effectiveQuery}".`
              : filter === 'following'
              ? 'Follow friends to see their posts here.'
              : 'Share a photo or video reel to get started.'}
          </p>
          {effectiveQuery ? (
            <button
              type="button"
              onClick={() => {
                setMobileSearch('');
                onClearSearch?.();
              }}
              className="min-h-[42px] px-5 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
            >
              Clear Search
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenCompose(filter === 'videos' ? 'video' : 'photo')}
              className="min-h-[42px] px-5 rounded-xl bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
            >
              Create Post
            </button>
          )}
        </div>
      ) : (
        feedElements
      )}

      {/* Optional Google AdSense Slot (only renders when owner adds real Publisher & Slot IDs) */}
      {!isPro && adsenseClientId && adsenseSlotId && (
        <AdSenseBannerSlot clientId={adsenseClientId} slotId={adsenseSlotId} />
      )}

      {/* Clean Monetization Footer CTA inside Feed */}
      {(onOpenAdsStudio || (onOpenPro && !isPro)) && !effectiveQuery && (
        <div className="bg-white rounded-none sm:rounded-2xl border-y sm:border border-slate-200/85 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-display text-sm font-bold text-slate-900">
              {isPro ? 'Promote your post or business' : 'Grow your reach or browse ad-free'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {isPro
                ? 'Launch sponsored ads in the feed starting from ₦1,500.'
                : 'Advertise from ₦1,500 or upgrade to JN Pro to remove sponsored posts.'}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenAdsStudio && (
              <button
                type="button"
                onClick={() => onOpenAdsStudio()}
                className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Megaphone className="w-3.5 h-3.5" />
                <span>Advertise</span>
              </button>
            )}
            {onOpenPro && !isPro && (
              <button
                type="button"
                onClick={onOpenPro}
                className="min-h-[40px] px-3.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Crown className="w-3.5 h-3.5 text-amber-400" />
                <span>Go Pro</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Full-Screen Photo Lightbox */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/92 backdrop-blur-xs flex flex-col justify-between p-4 pb-safe"
          onClick={() => setLightboxPhoto(null)}
        >
          <div className="flex items-center justify-between gap-3 text-white">
            <p className="text-sm font-bold truncate">{lightboxPhoto.authorName}</p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  void handleDownloadMedia(
                    lightboxPhoto.url,
                    `jn-photo-${lightboxPhoto.authorName}`,
                    'photo'
                  );
                }}
                aria-label="Download photo"
                className="min-h-[42px] px-3.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download</span>
              </button>
              <button
                type="button"
                onClick={() => setLightboxPhoto(null)}
                aria-label="Close photo"
                className="min-h-[42px] min-w-[42px] rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
          <div
            className="flex-1 flex items-center justify-center min-h-0 py-3"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={lightboxPhoto.url}
              alt={lightboxPhoto.caption || lightboxPhoto.authorName}
              referrerPolicy="no-referrer"
              className="max-w-full max-h-full object-contain rounded-lg"
            />
          </div>
          {lightboxPhoto.caption && (
            <p className="text-sm text-white/90 text-center max-w-xl mx-auto line-clamp-3 pb-2">
              {lightboxPhoto.caption}
            </p>
          )}
        </div>
      )}

      {onEditPost && (
        <EditPostModal
          post={editingPost}
          onClose={() => setEditingPost(null)}
          onSave={onEditPost}
        />
      )}

      {onRepostPost && (
        <RepostModal
          post={repostingPost}
          onClose={() => setRepostingPost(null)}
          onRepost={async (sourcePost, quoteText) => {
            await onRepostPost(sourcePost, quoteText);
          }}
        />
      )}

      {onReportPost && (
        <ReportPostModal
          post={reportingPost}
          onClose={() => setReportingPost(null)}
          onSubmit={onReportPost}
        />
      )}

      {downloadToast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-24 lg:bottom-6 left-1/2 -translate-x-1/2 z-[70] px-4 py-2.5 rounded-full text-xs font-semibold shadow-lg border backdrop-blur-md max-w-[90vw] text-center ${
            downloadToast.isError
              ? 'bg-rose-950/92 text-rose-100 border-rose-500/40'
              : 'bg-slate-900/92 text-white border-white/15'
          }`}
        >
          {downloadToast.text}
        </div>
      )}
    </div>
  );
}
