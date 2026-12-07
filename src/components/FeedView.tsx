import { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Film,
  Heart,
  ImagePlus,
  MessageCircle,
  Send,
  Trash2,
  UserCheck,
  UserPlus,
  Volume2,
  VolumeX,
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
  const [showcaseLikes, setShowcaseLikes] = useState<Record<string, boolean>>({});
  const [showcaseComments, setShowcaseComments] = useState<Record<string, string[]>>({});
  const [activeShowcaseInput, setActiveShowcaseInput] = useState<string | null>(null);
  const [showcaseDraft, setShowcaseDraft] = useState('');
  const [mediaErrorIds, setMediaErrorIds] = useState<Record<string, boolean>>({});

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
        return followingIds.has(post.authorUid) || post.authorUid === currentUser.uid;
      }
      if (filter === 'photos') return post.mediaType === 'photo';
      if (filter === 'videos') return post.mediaType === 'video';
      return true;
    });
  }, [posts, filter, followingIds, currentUser.uid]);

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

  const showShowcase = filter === 'all' || filter === 'photos';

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

  const renderShowcaseCard = (item: ShowcasePost) => {
    const liked = Boolean(showcaseLikes[item.id]);
    const extraComments = showcaseComments[item.id] || [];
    return (
      <article
        key={item.id}
        className="bg-white rounded-3xl border border-slate-200/85 overflow-hidden shadow-xs"
      >
        <div className="p-4 sm:p-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <Avatar src={item.authorAvatar} name={item.authorName} size="md" />
            <div className="min-w-0">
              <p className="text-sm font-bold text-slate-900 truncate">{item.authorName}</p>
              <div className="flex items-center gap-1.5 text-xs text-slate-500 truncate">
                <span>@{item.authorHandle}</span>
                <span aria-hidden="true">·</span>
                <span>{item.timeLabel}</span>
                <span aria-hidden="true">·</span>
                <span>{item.category}</span>
              </div>
            </div>
          </div>
          <span className="text-xs font-medium text-emerald-700 shrink-0">Featured</span>
        </div>

        <p className="px-4 sm:px-5 pb-3.5 text-sm sm:text-[15px] text-slate-800 leading-relaxed">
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

        <div className="px-4 sm:px-5 py-3 flex items-center justify-between border-t border-slate-100">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => toggleShowcaseLike(item.id)}
              className={`min-h-[44px] px-3 rounded-xl flex items-center gap-2 text-xs font-semibold transition-colors cursor-pointer ${
                liked ? 'text-rose-600 bg-rose-50' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
              <span className="font-mono-num">{item.likesCount + (liked ? 1 : 0)}</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setActiveShowcaseInput((prev) => (prev === item.id ? null : item.id))
              }
              className="min-h-[44px] px-3 rounded-xl flex items-center gap-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
            >
              <MessageCircle className="w-4 h-4" />
              <span className="font-mono-num">{item.commentsCount + extraComments.length}</span>
            </button>
          </div>
          <span className="text-xs text-slate-400">{item.authorLocation}</span>
        </div>

        {extraComments.length > 0 && (
          <div className="px-4 sm:px-5 pb-3 space-y-1.5">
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
          <div className="px-4 sm:px-5 pb-4 flex items-center gap-2">
            <input
              type="text"
              value={showcaseDraft}
              onChange={(e) => setShowcaseDraft(e.target.value)}
              placeholder="Write a comment..."
              className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-slate-100 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
            <button
              type="button"
              onClick={() => submitShowcaseComment(item.id)}
              className="min-h-[44px] px-4 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
            >
              Reply
            </button>
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="space-y-4 pb-24 lg:pb-10">
      {/* Quick Composer Card */}
      <div className="bg-white rounded-3xl border border-slate-200/85 p-4 shadow-xs">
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
            onClick={() => onOpenCompose('photo')}
            className="flex-1 min-h-[44px] px-4 rounded-2xl bg-slate-100 hover:bg-slate-200/70 text-left text-sm text-slate-500 transition-colors cursor-pointer truncate"
          >
            Share a photo, video reel, or update, {currentUser.displayName.split(' ')[0]}...
          </button>
        </div>

        <div className="grid grid-cols-2 gap-2 mt-3 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={() => onOpenCompose('photo')}
            className="min-h-[44px] rounded-xl hover:bg-slate-50 flex items-center justify-center gap-2 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
          >
            <ImagePlus className="w-4 h-4 text-emerald-600" />
            <span>Upload Photo</span>
          </button>
          <button
            type="button"
            onClick={() => onOpenCompose('video')}
            className="min-h-[44px] rounded-xl hover:bg-slate-50 flex items-center justify-center gap-2 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
          >
            <Film className="w-4 h-4 text-slate-800" />
            <span>Upload Video Reel</span>
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/60 rounded-2xl overflow-x-auto no-scrollbar">
        {(
          [
            { id: 'all', label: 'All Feed' },
            { id: 'following', label: 'Following' },
            { id: 'photos', label: 'Photos' },
            { id: 'videos', label: 'Videos' },
          ] as Array<{ id: FeedFilter; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFilter(tab.id)}
            className={`flex-1 min-h-[40px] px-3 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              filter === tab.id
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Mobile Friend Discovery Strip */}
      {discoverPeople.length > 0 && (
        <div className="lg:hidden bg-white rounded-3xl border border-slate-200/85 p-4 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-display text-sm font-bold text-slate-900">People on JN CONNECT</h2>
            <span className="text-xs text-slate-400 font-mono-num">{discoverPeople.length}</span>
          </div>
          <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1">
            {discoverPeople.map((person) => {
              const isFollowing = followingIds.has(person.uid);
              return (
                <div
                  key={person.uid}
                  className="w-36 shrink-0 rounded-2xl border border-slate-100 bg-slate-50/70 p-3 flex flex-col items-center text-center"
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
        <div className="bg-white rounded-3xl border border-slate-200/85 p-8 text-center">
          <p className="text-sm text-slate-500">Loading social feed...</p>
        </div>
      ) : filteredPosts.length === 0 && !showShowcase ? (
        <div className="bg-white rounded-3xl border border-slate-200/85 p-8 text-center">
          <p className="font-display text-base font-bold text-slate-900">Nothing here yet</p>
          <p className="text-xs text-slate-500 mt-1 mb-4">
            {filter === 'following'
              ? 'Follow friends to see their updates here.'
              : 'Upload a photo or video reel to get started.'}
          </p>
          <button
            type="button"
            onClick={() => onOpenCompose(filter === 'videos' ? 'video' : 'photo')}
            className="min-h-[44px] px-5 rounded-xl bg-emerald-600 text-white text-xs font-semibold cursor-pointer"
          >
            Create Post
          </button>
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

          return (
            <article
              key={post.id}
              className="bg-white rounded-3xl border border-slate-200/85 overflow-hidden shadow-xs"
            >
              <div className="p-4 sm:p-5 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => authorProfile && onViewProfile(authorProfile)}
                  className="flex items-center gap-3 min-w-0 text-left cursor-pointer"
                >
                  <Avatar src={displayAuthorAvatar} name={displayAuthorName} size="md" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-slate-900 truncate">{displayAuthorName}</p>
                    <div className="flex items-center gap-1.5 text-xs text-slate-500 truncate">
                      <span>@{displayAuthorHandle}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatRelativeTime(post.createdAt)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{post.category}</span>
                    </div>
                  </div>
                </button>

                <div className="flex items-center gap-1 shrink-0">
                  {!isMine && authorProfile && (
                    <>
                      <button
                        type="button"
                        onClick={() => void onToggleFollow(authorProfile)}
                        className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                          isFollowing
                            ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                            : 'bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        {isFollowing ? (
                          <UserCheck className="w-3.5 h-3.5" />
                        ) : (
                          <UserPlus className="w-3.5 h-3.5" />
                        )}
                        <span>{isFollowing ? 'Following' : 'Follow'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenSendMoney(authorProfile)}
                        aria-label={`Send money to ${post.authorName}`}
                        className="min-h-[40px] min-w-[40px] rounded-xl text-emerald-700 hover:bg-emerald-50 flex items-center justify-center cursor-pointer"
                        title="Send Wallet Payment"
                      >
                        <ArrowUpRight className="w-4 h-4" />
                      </button>
                    </>
                  )}
                  {isMine && (
                    <button
                      type="button"
                      onClick={() => void onDeletePost(post.id)}
                      aria-label="Delete post"
                      className="min-h-[40px] min-w-[40px] rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 flex items-center justify-center cursor-pointer transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              <p className="px-4 sm:px-5 pb-3.5 text-sm sm:text-[15px] text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
                {post.caption}
              </p>

              {post.mediaType === 'photo' && post.mediaUrl && (
                <div className="bg-slate-100 w-full max-h-[520px] overflow-hidden">
                  {hasMediaError ? (
                    <div className="py-12 px-4 text-center text-xs text-slate-500">
                      Photo could not be displayed.
                    </div>
                  ) : (
                    <img
                      src={post.mediaUrl}
                      alt={post.caption}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setMediaErrorIds((prev) => ({ ...prev, [post.id]: true }))
                      }
                      className="w-full h-full max-h-[520px] object-cover"
                    />
                  )}
                </div>
              )}

              {post.mediaType === 'video' && post.mediaUrl && (
                <div
                  ref={registerContainer(post.id)}
                  className="relative bg-black w-full max-h-[520px] overflow-hidden"
                >
                  {hasMediaError ? (
                    <div className="py-12 px-4 text-center text-xs text-slate-300">
                      Video is unavailable or uses an unsupported codec on this browser.
                    </div>
                  ) : (
                    <>
                      <video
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
                        className="w-full max-h-[520px] object-contain mx-auto"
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

              <div className="px-4 sm:px-5 py-2.5 flex items-center justify-between border-t border-slate-100">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void onToggleLike(post.id)}
                    className={`min-h-[44px] px-3 rounded-xl flex items-center gap-2 text-xs font-semibold transition-colors cursor-pointer ${
                      isLiked
                        ? 'text-rose-600 bg-rose-50'
                        : 'text-slate-600 hover:bg-slate-100'
                    }`}
                  >
                    <Heart className={`w-4 h-4 ${isLiked ? 'fill-current' : ''}`} />
                    <span className="font-mono-num">{post.likesCount}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onOpenComments(post.id, displayAuthorName)}
                    className="min-h-[44px] px-3 rounded-xl flex items-center gap-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span className="font-mono-num">{post.commentsCount}</span>
                  </button>
                </div>

                {!isMine && authorProfile && (
                  <button
                    type="button"
                    onClick={() => onOpenChat(authorProfile)}
                    className="min-h-[44px] px-3 rounded-xl flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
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

      {/* Curated Community Showcase (only on All / Photos to keep feed lively for new members) */}
      {showShowcase && SHOWCASE_POSTS.map(renderShowcaseCard)}
    </div>
  );
}
