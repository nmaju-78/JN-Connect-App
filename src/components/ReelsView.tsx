import { useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Heart,
  MessageCircle,
  Music2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { SHOWCASE_REELS } from '../data/showcaseContent';
import { useViewportVideoController } from '../hooks/useViewportVideoController';
import type { Post, PublicProfile } from '../types';
import { Avatar } from './Avatar';

interface ReelsViewProps {
  currentUser: PublicProfile;
  posts: Post[];
  profiles: PublicProfile[];
  followingIds: Set<string>;
  likedPostIds: Set<string>;
  onOpenComposeVideo: () => void;
  onToggleLike: (postId: string) => Promise<void>;
  onOpenComments: (postId: string, authorName: string) => void;
  onToggleFollow: (target: PublicProfile) => Promise<void>;
  onOpenChat: (target: PublicProfile) => void;
  onOpenSendMoney: (target: PublicProfile) => void;
}

export function ReelsView({
  currentUser,
  posts,
  profiles,
  followingIds,
  likedPostIds,
  onOpenComposeVideo,
  onToggleLike,
  onOpenComments,
  onToggleFollow,
  onOpenChat,
  onOpenSendMoney,
}: ReelsViewProps) {
  const [showcaseLikes, setShowcaseLikes] = useState<Record<string, boolean>>({});
  const [mediaErrorIds, setMediaErrorIds] = useState<Record<string, boolean>>({});
  const [retryVersions, setRetryVersions] = useState<Record<string, number>>({});
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);

  const profileMap = useMemo(() => {
    const map = new Map<string, PublicProfile>();
    profiles.forEach((p) => map.set(p.uid, p));
    return map;
  }, [profiles]);

  const videoPosts = useMemo(
    () => posts.filter((p) => p.mediaType === 'video' && Boolean(p.mediaUrl)),
    [posts]
  );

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

  return (
    <div className="bg-zinc-950 rounded-none sm:rounded-3xl overflow-hidden border-0 sm:border sm:border-zinc-800 h-[calc(100dvh-116px)] lg:h-[calc(100dvh-48px)] relative">
      {/* Top floating bar inside Reels */}
      <div className="absolute top-3 left-4 right-4 z-20 flex items-center justify-between pointer-events-none">
        <span className="font-display text-sm font-bold text-white drop-shadow">Reels</span>
        <div className="flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={toggleMute}
            aria-label={muted ? 'Unmute reels' : 'Mute reels'}
            className="min-h-[44px] min-w-[44px] rounded-full bg-black/50 backdrop-blur-md text-white flex items-center justify-center cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onOpenComposeVideo}
            className="min-h-[44px] px-4 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 shadow cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Upload Reel</span>
          </button>
        </div>
      </div>

      {/* Vertical Snap Scroll Stream */}
      <div
        ref={scrollContainerRef}
        className="h-full overflow-y-scroll snap-y snap-mandatory no-scrollbar"
      >
        {videoPosts.map((post) => {
          const isLiked = likedPostIds.has(post.id);
          const isMine = post.authorUid === currentUser.uid;
          const authorProfile =
            profileMap.get(post.authorUid) || (isMine ? currentUser : undefined);
          const displayAuthorName = authorProfile?.displayName || post.authorName;
          const displayAuthorHandle = authorProfile?.handle || post.authorHandle;
          const displayAuthorAvatar = authorProfile ? authorProfile.avatarUrl : post.authorAvatar;
          const isFollowing = followingIds.has(post.authorUid);
          const isPaused = Boolean(pausedByUserMap[post.id]);

          return (
            <section
              key={post.id}
              ref={registerContainer(post.id)}
              className="h-full w-full snap-start snap-always relative flex items-center justify-center bg-black"
            >
              {mediaErrorIds[post.id] ? (
                <div className="px-6 text-center max-w-xs space-y-3">
                  <p className="text-sm font-semibold text-white">Video unavailable</p>
                  <p className="text-xs text-zinc-400 leading-relaxed">
                    This video could not load or uses a codec unsupported by this browser.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setMediaErrorIds((prev) => ({ ...prev, [post.id]: false }));
                      setRetryVersions((prev) => ({ ...prev, [post.id]: (prev[post.id] || 0) + 1 }));
                    }}
                    className="min-h-[40px] px-4 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Retry</span>
                  </button>
                </div>
              ) : (
                <>
                  <video
                    key={`${post.id}_${retryVersions[post.id] || 0}`}
                    ref={registerVideo(post.id)}
                    src={post.mediaUrl}
                    playsInline
                    loop
                    preload="metadata"
                    muted={activeId === post.id ? muted : true}
                    onPlay={() => handleVideoPlay(post.id)}
                    onPause={() => handleVideoPause(post.id)}
                    onVolumeChange={() => handleVideoVolumeChange(post.id)}
                    onError={() => setMediaErrorIds((prev) => ({ ...prev, [post.id]: true }))}
                    onClick={() => togglePlay(post.id)}
                    className="w-full h-full object-cover cursor-pointer"
                  />

                  {isPaused && (
                    <button
                      type="button"
                      onClick={() => togglePlay(post.id)}
                      aria-label="Play video"
                      className="absolute inset-0 flex items-center justify-center bg-black/25 cursor-pointer"
                    >
                      <div className="w-16 h-16 rounded-full bg-black/60 backdrop-blur-md text-white flex items-center justify-center">
                        <Play className="w-7 h-7 ml-0.5 fill-current" />
                      </div>
                    </button>
                  )}
                </>
              )}

              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-60 bg-gradient-to-t from-black/85 via-black/45 to-transparent" />

              {/* Bottom Left Author & Caption */}
              <div className="absolute bottom-5 left-4 right-20 z-10 text-white">
                <div className="flex items-center gap-2.5 mb-2">
                  <Avatar src={displayAuthorAvatar} name={displayAuthorName} size="sm" />
                  <span className="font-display text-sm font-bold truncate">
                    @{displayAuthorHandle}
                  </span>
                  {!isMine && authorProfile && (
                    <button
                      type="button"
                      onClick={() => void onToggleFollow(authorProfile)}
                      className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold cursor-pointer ${
                        isFollowing
                          ? 'bg-white/20 text-white'
                          : 'bg-emerald-500 text-white'
                      }`}
                    >
                      {isFollowing ? 'Following' : 'Follow'}
                    </button>
                  )}
                </div>
                <p className="text-sm text-white/95 line-clamp-3 leading-snug mb-2">
                  {post.caption}
                </p>
                <div className="flex items-center gap-1.5 text-xs text-white/75">
                  <Music2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Original Audio · {displayAuthorName}</span>
                </div>
              </div>

              {/* Right Action Rail */}
              <div className="absolute bottom-5 right-3 z-10 flex flex-col items-center gap-3.5">
                <button
                  type="button"
                  onClick={() => void onToggleLike(post.id)}
                  className="flex flex-col items-center gap-1 text-white cursor-pointer min-w-[44px]"
                >
                  <div
                    className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-md ${
                      isLiked ? 'bg-rose-500 text-white' : 'bg-black/45 text-white'
                    }`}
                  >
                    <Heart className={`w-5 h-5 ${isLiked ? 'fill-current' : ''}`} />
                  </div>
                  <span className="text-[11px] font-semibold font-mono-num">
                    {post.likesCount}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onOpenComments(post.id, displayAuthorName)}
                  className="flex flex-col items-center gap-1 text-white cursor-pointer min-w-[44px]"
                >
                  <div className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center">
                    <MessageCircle className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] font-semibold font-mono-num">
                    {post.commentsCount}
                  </span>
                </button>

                {!isMine && authorProfile && (
                  <>
                    <button
                      type="button"
                      onClick={() => onOpenChat(authorProfile)}
                      className="flex flex-col items-center gap-1 text-white cursor-pointer min-w-[44px]"
                    >
                      <div className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center">
                        <Send className="w-4 h-4" />
                      </div>
                      <span className="text-[11px] font-semibold">Chat</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenSendMoney(authorProfile)}
                      className="flex flex-col items-center gap-1 text-white cursor-pointer min-w-[44px]"
                    >
                      <div className="w-11 h-11 rounded-full bg-emerald-600/90 backdrop-blur-md flex items-center justify-center">
                        <ArrowUpRight className="w-5 h-5" />
                      </div>
                      <span className="text-[11px] font-semibold">Pay</span>
                    </button>
                  </>
                )}

                <button
                  type="button"
                  onClick={() => togglePlay(post.id)}
                  aria-label={isPaused ? 'Play' : 'Pause'}
                  className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-md text-white flex items-center justify-center cursor-pointer"
                >
                  {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                </button>
              </div>
            </section>
          );
        })}

        {/* Showcase Reels */}
        {SHOWCASE_REELS.map((reel) => {
          const liked = Boolean(showcaseLikes[reel.id]);
          return (
            <section
              key={reel.id}
              className="h-full w-full snap-start snap-always relative flex items-center justify-center bg-zinc-950"
            >
              <img
                src={reel.mediaUrl}
                alt={reel.caption}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-60 bg-gradient-to-t from-black/85 via-black/45 to-transparent" />

              <div className="absolute bottom-5 left-4 right-20 z-10 text-white">
                <div className="flex items-center gap-2.5 mb-2">
                  <Avatar src={reel.authorAvatar} name={reel.authorName} size="sm" />
                  <span className="font-display text-sm font-bold">@{reel.authorHandle}</span>
                  <span className="text-xs text-emerald-300 font-medium">Featured Reel</span>
                </div>
                <p className="text-sm text-white/95 line-clamp-3 leading-snug mb-2">
                  {reel.caption}
                </p>
                <div className="flex items-center gap-1.5 text-xs text-white/75">
                  <Music2 className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{reel.audioLabel}</span>
                </div>
              </div>

              <div className="absolute bottom-5 right-3 z-10 flex flex-col items-center gap-3.5">
                <button
                  type="button"
                  onClick={() =>
                    setShowcaseLikes((prev) => ({ ...prev, [reel.id]: !prev[reel.id] }))
                  }
                  className="flex flex-col items-center gap-1 text-white cursor-pointer min-w-[44px]"
                >
                  <div
                    className={`w-11 h-11 rounded-full flex items-center justify-center backdrop-blur-md ${
                      liked ? 'bg-rose-500 text-white' : 'bg-black/45 text-white'
                    }`}
                  >
                    <Heart className={`w-5 h-5 ${liked ? 'fill-current' : ''}`} />
                  </div>
                  <span className="text-[11px] font-semibold font-mono-num">
                    {reel.likesCount + (liked ? 1 : 0)}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onOpenComposeVideo}
                  className="flex flex-col items-center gap-1 text-white cursor-pointer min-w-[44px]"
                >
                  <div className="w-11 h-11 rounded-full bg-emerald-600/90 backdrop-blur-md flex items-center justify-center">
                    <Plus className="w-5 h-5" />
                  </div>
                  <span className="text-[11px] font-semibold">Create</span>
                </button>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
