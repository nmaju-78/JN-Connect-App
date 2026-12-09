import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Film,
  Globe,
  Heart,
  ImagePlus,
  MessageCircle,
  Plus,
  RotateCcw,
  Search,
  Send,
  Trash2,
  Type,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { SHOWCASE_POSTS, type ShowcasePost } from '../data/showcaseContent';
import { useViewportVideoController } from '../hooks/useViewportVideoController';
import { formatRelativeTime } from '../lib/validation';
import type { MediaType, Post, PublicProfile } from '../types';
import { Avatar } from './Avatar';

interface FeedViewProps {
  currentUser: PublicProfile;
  posts: Post[];
  profiles: PublicProfile[];
  followingIds: Set<string>;
  likedPostIds: Set<string>;
  loading: boolean;
  searchQuery?: string;
  onClearSearch?: () => void;
  onOpenCompose: (defaultType: MediaType) => void;
  onToggleLike: (postId: string) => Promise<void>;
  onOpenComments: (postId: string, authorName: string) => void;
  onDeletePost: (postId: string) => Promise<void>;
  onToggleFollow: (target: PublicProfile) => Promise<void>;
  onOpenChat: (target: PublicProfile) => void;
  onOpenSendMoney: (target: PublicProfile) => void;
  onViewProfile: (target: PublicProfile) => void;
}

type FeedFilter = 'all' | 'following' | 'photos' | 'videos';

export function FeedView({
  currentUser,
  posts,
  profiles,
  followingIds,
  likedPostIds,
  loading,
  searchQuery = '',
  onClearSearch,
  onOpenCompose,
  onToggleLike,
  onOpenComments,
  onDeletePost,
  onToggleFollow,
  onOpenChat,
  onOpenSendMoney,
  onViewProfile,
}: FeedViewProps) {
  const [filter, setFilter] = useState<FeedFilter>('all');
  const [mobileSearch, setMobileSearch] = useState('');
  const [showcaseLikes, setShowcaseLikes] = useState<Record<string, boolean>>({});
  const [showcaseComments, setShowcaseComments] = useState<Record<string, string[]>>({});
  const [activeShowcaseInput, setActiveShowcaseInput] = useState<string | null>(null);
  const [showcaseDraft, setShowcaseDraft] = useState('');
  const [mediaErrorIds, setMediaErrorIds] = useState<Record<string, boolean>>({});
  const [retryVersions, setRetryVersions] = useState<Record<string, number>>({});

  const effectiveQuery = (searchQuery || mobileSearch).trim().toLowerCase();

  const profileMap = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    profiles.forEach((p) => map.set(p.uid, p));
    return map;
  }, [profiles]);

  const discoverPeople = useMemo(
    () => profiles.filter((p) => p.uid !== currentUser.uid),
    [profiles, currentUser.uid]
  );

  const filteredPosts = useMemo(() => {
    return posts.filter((post) => {
      if (filter === 'following') {
        if (!followingIds.has(post.authorUid) && post.authorUid !== currentUser.uid) {
          return false;
        }
      } else if (filter === 'photos' && post.mediaType !== 'photo') {
        return false;
      } else if (filter === 'videos' && post.mediaType !== 'video') {
        return false;
      }

      if (effectiveQuery) {
        const hay = `${post.authorName} ${post.authorHandle} ${post.caption} ${post.category}`.toLowerCase();
        if (!hay.includes(effectiveQuery)) return false;
      }
      return true;
    });
  }, [posts, filter, followingIds, currentUser.uid, effectiveQuery]);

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
    handleVideoPlay,
    handleVideoPause,
    handleVideoVolumeChange,
  } = useViewportVideoController({
    itemIdsKey: videoIdsKey,
    initialMuted: true,
    activationThreshold: 0.55,
    deactivateThreshold: 0.4,
  });

  const showShowcase = !effectiveQuery && (filter === 'all' || filter === 'photos');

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

  const firstName = currentUser.displayName.split(' ')[0] || 'friend';

  const renderShowcaseCard = (item: ShowcasePost) => {
    const liked = Boolean(showcaseLikes[item.id]);
    const extraComments = showcaseComments[item.id] || [];
    const totalLikes = item.likesCount + (liked ? 1 : 0);
    const totalComments = item.commentsCount + extraComments.length;

    return (
      <article
        key={item.id}
        className="bg-white rounded-2xl border border-slate-200/85 overflow-hidden shadow-2xs"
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

        <div className="bg-slate-100 aspect-[4/3] w-full overflow-hidden">
          <img
            src={item.mediaUrl}
            alt={item.caption}
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>

        <div className="px-4 py-2 flex items-center justify-between text-xs text-slate-500">
          <span className="font-mono-num">{totalLikes} likes</span>
          <div className="flex items-center gap-3">
            <span className="font-mono-num">{totalComments} comments</span>
            <span>{item.authorLocation}</span>
          </div>
        </div>

        <div className="px-2 py-1 grid grid-cols-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => toggleShowcaseLike(item.id)}
            className={`min-h-[42px] rounded-xl flex items-center justify-center gap-2 text-xs font-semibold transition-colors cursor-pointer ${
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
            className="min-h-[42px] rounded-xl flex items-center justify-center gap-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            <MessageCircle className="w-4 h-4" />
            <span>Comment</span>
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

  return (
    <div className="space-y-3.5 pb-24 lg:pb-10">
      {/* Mobile Feed Search Bar */}
      <div className="lg:hidden relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={mobileSearch}
          onChange={(e) => setMobileSearch(e.target.value)}
          placeholder="Search posts, reels, or friends..."
          className="w-full h-10 pl-10 pr-9 rounded-2xl bg-white border border-slate-200/85 text-sm text-slate-900 focus:outline-none focus:border-emerald-600 shadow-2xs"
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

      {/* FB-Style "What's on your mind?" Composer Card */}
      <div className="bg-white rounded-2xl border border-slate-200/85 p-3.5 sm:p-4 shadow-2xs">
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
            className="flex-1 min-h-[42px] px-4 rounded-2xl bg-[#F0F2F5] hover:bg-slate-200/75 text-left text-sm text-slate-500 transition-colors cursor-pointer truncate"
          >
            What&apos;s on your mind, {firstName}?
          </button>
        </div>

        <div className="grid grid-cols-3 gap-1 mt-3 pt-2.5 border-t border-slate-100">
          <button
            type="button"
            onClick={() => onOpenCompose('video')}
            className="min-h-[42px] rounded-xl hover:bg-slate-100 flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
          >
            <Film className="w-4 h-4 text-rose-600" />
            <span>Video Reel</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenCompose('photo')}
            className="min-h-[42px] rounded-xl hover:bg-slate-100 flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
          >
            <ImagePlus className="w-4 h-4 text-emerald-600" />
            <span>Photo</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenCompose('text')}
            className="min-h-[42px] rounded-xl hover:bg-slate-100 flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
          >
            <Type className="w-4 h-4 text-slate-700" />
            <span>Write Post</span>
          </button>
        </div>
      </div>

      {/* FB-Style Stories & Moments Strip */}
      <div className="bg-white rounded-2xl border border-slate-200/85 p-3 shadow-2xs">
        <div className="flex gap-2.5 overflow-x-auto no-scrollbar">
          {/* Create Story / Moment Tile */}
          <button
            type="button"
            onClick={() => onOpenCompose('photo')}
            className="w-24 h-36 shrink-0 rounded-2xl border border-slate-200 overflow-hidden bg-slate-50 flex flex-col justify-between text-center group cursor-pointer"
          >
            <div className="h-24 w-full bg-slate-200 overflow-hidden relative">
              {currentUser.avatarUrl ? (
                <img
                  src={currentUser.avatarUrl}
                  alt={currentUser.displayName}
                  className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                />
              ) : (
                <div className="w-full h-full bg-emerald-700 flex items-center justify-center text-white font-display font-bold text-lg">
                  {firstName.slice(0, 1).toUpperCase()}
                </div>
              )}
            </div>
            <div className="relative flex-1 flex flex-col items-center justify-end pb-2 px-1 bg-white">
              <span className="w-7 h-7 rounded-xl bg-emerald-600 text-white border-2 border-white flex items-center justify-center -mt-4 shadow-xs">
                <Plus className="w-4 h-4" />
              </span>
              <span className="text-[11px] font-bold text-slate-900 mt-1 leading-tight">
                Create Moment
              </span>
            </div>
          </button>

          {/* Featured Moments */}
          {SHOWCASE_POSTS.map((item) => (
            <button
              key={`story_${item.id}`}
              type="button"
              onClick={() => onOpenCompose('photo')}
              className="w-24 h-36 shrink-0 rounded-2xl overflow-hidden relative bg-slate-900 text-left group cursor-pointer"
            >
              <img
                src={item.mediaUrl}
                alt={item.authorName}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover group-hover:scale-105 transition-transform"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
              <div className="absolute top-2 left-2 ring-2 ring-emerald-500 rounded-full">
                <Avatar src={item.authorAvatar} name={item.authorName} size="xs" />
              </div>
              <p className="absolute bottom-2 left-2 right-2 text-[11px] font-semibold text-white leading-tight line-clamp-2">
                {item.authorName}
              </p>
            </button>
          ))}
        </div>
      </div>

      {/* Feed Filter Tabs */}
      <div className="flex items-center gap-1 p-1 bg-white border border-slate-200/85 rounded-2xl overflow-x-auto no-scrollbar shadow-2xs">
        {(
          [
            { id: 'all', label: 'For You' },
            { id: 'following', label: 'Following' },
            { id: 'photos', label: 'Photos' },
            { id: 'videos', label: 'Reels & Video' },
          ] as Array<{ id: FeedFilter; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`flex-1 min-h-[38px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              filter === tab.id
                ? 'bg-emerald-600 text-white shadow-2xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Mobile People You May Know Strip */}
      {discoverPeople.length > 0 && !effectiveQuery && (
        <div className="lg:hidden bg-white rounded-2xl border border-slate-200/85 p-3.5 shadow-2xs">
          <div className="flex items-center justify-between mb-2.5">
            <h2 className="font-display text-sm font-bold text-slate-900">People You May Know</h2>
            <span className="text-xs text-slate-400 font-mono-num">{discoverPeople.length}</span>
          </div>
          <div className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1">
            {discoverPeople.map((person) => {
              const isFollowing = followingIds.has(person.uid);
              return (
                <div
                  key={person.uid}
                  className="w-36 shrink-0 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-3 flex flex-col items-center text-center"
                >
                  <button
                    type="button"
                    onClick={() => onViewProfile(person)}
                    className="cursor-pointer flex flex-col items-center"
                  >
                    <Avatar src={person.avatarUrl} name={person.displayName} size="lg" />
                    <p className="text-xs font-bold text-slate-900 mt-2 truncate max-w-[116px]">
                      {person.displayName}
                    </p>
                    <p className="text-[11px] text-slate-500 truncate max-w-[116px]">
                      @{person.handle}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onToggleFollow(person)}
                    className={`mt-2.5 w-full min-h-[36px] rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                      isFollowing
                        ? 'bg-slate-200 text-slate-800'
                        : 'bg-emerald-600 text-white'
                    }`}
                  >
                    {isFollowing ? 'Following' : 'Follow'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Live Firestore Posts */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200/85 p-8 text-center">
          <p className="text-sm text-slate-500">Loading your feed...</p>
        </div>
      ) : filteredPosts.length === 0 && !showShowcase ? (
        <div className="bg-white rounded-2xl border border-slate-200/85 p-8 text-center">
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
        filteredPosts.map((post) => {
          const isMine = post.authorUid === currentUser.uid;
          const isLiked = likedPostIds.has(post.id);
          const authorProfile =
            profileMap.get(post.authorUid) || (isMine ? currentUser : undefined);
          const displayAuthorName = authorProfile?.displayName || post.authorName;
          const displayAuthorHandle = authorProfile?.handle || post.authorHandle;
          const displayAuthorAvatar = authorProfile ? authorProfile.avatarUrl : post.authorAvatar;
          const isFollowing = followingIds.has(post.authorUid);
          const hasMediaError = Boolean(mediaErrorIds[post.id]);
          const retryVersion = retryVersions[post.id] || 0;

          return (
            <article
              key={post.id}
              className="bg-white rounded-2xl border border-slate-200/85 overflow-hidden shadow-2xs"
            >
              <div className="p-4 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => authorProfile && onViewProfile(authorProfile)}
                    className="shrink-0 cursor-pointer"
                  >
                    <Avatar src={displayAuthorAvatar} name={displayAuthorName} size="md" />
                  </button>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={() => authorProfile && onViewProfile(authorProfile)}
                        className="text-sm font-bold text-slate-900 hover:underline truncate cursor-pointer text-left"
                      >
                        {displayAuthorName}
                      </button>
                      {!isMine && authorProfile && (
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
                      <span aria-hidden="true">·</span>
                      <Globe className="w-3 h-3 shrink-0" />
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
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
                  {isMine && (
                    <button
                      type="button"
                      onClick={() => void onDeletePost(post.id)}
                      aria-label="Delete post"
                      className="min-h-[38px] min-w-[38px] rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {post.caption && (
                <p className="px-4 pb-3 text-sm sm:text-[15px] text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
                  {post.caption}
                </p>
              )}

              {post.mediaType === 'photo' && post.mediaUrl && (
                <div className="bg-slate-100 w-full max-h-[540px] overflow-hidden">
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
                    <img
                      key={`${post.id}_img_${retryVersion}`}
                      src={post.mediaUrl}
                      alt={post.caption || `Photo by ${displayAuthorName}`}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setMediaErrorIds((prev) => ({ ...prev, [post.id]: true }))
                      }
                      className="w-full h-full max-h-[540px] object-cover"
                    />
                  )}
                </div>
              )}

              {post.mediaType === 'video' && post.mediaUrl && (
                <div
                  ref={registerContainer(post.id)}
                  className="relative bg-black w-full max-h-[540px] overflow-hidden"
                >
                  {hasMediaError ? (
                    <div className="py-12 px-4 text-center space-y-2">
                      <p className="text-xs text-slate-300">
                        Video could not load or uses a codec unsupported by this browser.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setMediaErrorIds((prev) => ({ ...prev, [post.id]: false }));
                          setRetryVersions((prev) => ({
                            ...prev,
                            [post.id]: (prev[post.id] || 0) + 1,
                          }));
                        }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-400 hover:underline cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Retry video
                      </button>
                    </div>
                  ) : (
                    <>
                      <video
                        key={`${post.id}_vid_${retryVersion}`}
                        ref={registerVideo(post.id)}
                        src={post.mediaUrl}
                        controls
                        playsInline
                        loop
                        preload="metadata"
                        muted={activeVideoId === post.id ? videoMuted : true}
                        onPlay={() => handleVideoPlay(post.id)}
                        onPause={() => handleVideoPause(post.id)}
                        onVolumeChange={() => handleVideoVolumeChange(post.id)}
                        onError={() =>
                          setMediaErrorIds((prev) => ({ ...prev, [post.id]: true }))
                        }
                        className="w-full max-h-[540px] object-contain mx-auto"
                      />
                      <button
                        type="button"
                        onClick={toggleMute}
                        aria-label={videoMuted ? 'Unmute video' : 'Mute video'}
                        className="absolute top-3 right-3 z-10 min-h-[38px] min-w-[38px] rounded-xl bg-black/60 hover:bg-black/80 backdrop-blur-sm text-white flex items-center justify-center cursor-pointer"
                      >
                        {videoMuted ? (
                          <VolumeX className="w-4 h-4" />
                        ) : (
                          <Volume2 className="w-4 h-4" />
                        )}
                      </button>
                    </>
                  )}
                </div>
              )}

              {/* FB-Style Counts Row */}
              <div className="px-4 py-2 flex items-center justify-between text-xs text-slate-500">
                <span className="font-mono-num">{post.likesCount} likes</span>
                <button
                  type="button"
                  onClick={() => onOpenComments(post.id, displayAuthorName)}
                  className="font-mono-num hover:underline cursor-pointer"
                >
                  {post.commentsCount} comments
                </button>
              </div>

              {/* FB-Style Action Bar */}
              <div
                className={`px-2 py-1 grid border-t border-slate-100 ${
                  !isMine && authorProfile ? 'grid-cols-3' : 'grid-cols-2'
                }`}
              >
                <button
                  type="button"
                  onClick={() => void onToggleLike(post.id)}
                  className={`min-h-[42px] rounded-xl flex items-center justify-center gap-2 text-xs font-semibold transition-colors cursor-pointer ${
                    isLiked
                      ? 'text-rose-600 bg-rose-50/70'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
                  <span>{isLiked ? 'Liked' : 'Like'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenComments(post.id, displayAuthorName)}
                  className="min-h-[42px] rounded-xl flex items-center justify-center gap-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Comment</span>
                </button>

                {!isMine && authorProfile && (
                  <button
                    type="button"
                    onClick={() => onOpenChat(authorProfile)}
                    className="min-h-[42px] rounded-xl flex items-center justify-center gap-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>Message</span>
                  </button>
                )}
              </div>
            </article>
          );
        })
      )}

      {/* Curated Community Showcase */}
      {showShowcase && SHOWCASE_POSTS.map(renderShowcaseCard)}
    </div>
  );
}
