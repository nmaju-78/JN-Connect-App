import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Edit3,
  ExternalLink,
  Flag,
  Globe,
  MapPin,
  MessageCircle,
  Plus,
  Search,
  Trash2,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { useViewportVideoController } from '../hooks/useViewportVideoController';
import { formatRelativeTime } from '../lib/validation';
import type { MediaType, Page, PageCategory, Post, PostReaction, PublicProfile } from '../types';
import { Avatar } from './Avatar';
import { MediaVideo } from './MediaVideo';
import { MusicAudioBar } from './MusicAudioBar';
import { PageEditorModal } from './PageEditorModal';
import { PageMessagesModal } from './PageMessagesModal';
import { ReactionControl, ReactionSummary } from './ReactionControl';

interface PagesViewProps {
  currentUser: PublicProfile;
  pages: Page[];
  posts: Post[];
  profiles: PublicProfile[];
  followingPageIds: Set<string>;
  postReactions?: Map<string, PostReaction>;
  likedPostIds: Set<string>;
  selectedPageId: string | null;
  onCreatePageInProfile?: () => void;
  onSelectPage: (pageId: string | null) => void;
  onCheckPageHandle: (handle: string, currentPageId?: string) => Promise<boolean>;
  onUpdatePage: (
    page: Page,
    input: {
      name: string;
      handle: string;
      category: PageCategory;
      bio: string;
      location: string;
      website: string;
      avatarUrl: string;
      coverUrl: string;
    }
  ) => Promise<void>;
  onDeletePage: (page: Page) => Promise<void>;
  onToggleFollowPage: (page: Page) => Promise<void>;
  onOpenComposeForPage: (page: Page, defaultType?: MediaType) => void;
  onToggleLike: (postId: string) => Promise<void>;
  onToggleReaction?: (postId: string, emoji: PostReaction) => Promise<void>;
  onOpenComments: (postId: string, authorName: string) => void;
  onDeletePost: (postId: string) => Promise<void>;
  onViewProfile: (target: PublicProfile) => void;
}

type PagesFilterTab = 'discover' | 'mine' | 'following';

export function PagesView({
  currentUser,
  pages,
  posts,
  profiles,
  followingPageIds,
  postReactions,
  likedPostIds,
  selectedPageId,
  onCreatePageInProfile,
  onSelectPage,
  onCheckPageHandle,
  onUpdatePage,
  onDeletePage,
  onToggleFollowPage,
  onOpenComposeForPage,
  onToggleLike,
  onToggleReaction,
  onOpenComments,
  onDeletePost,
  onViewProfile,
}: PagesViewProps) {
  const [filterTab, setFilterTab] = useState<PagesFilterTab>('discover');
  const [searchText, setSearchText] = useState('');
  const [editingPage, setEditingPage] = useState<Page | null>(null);
  const [messagingPage, setMessagingPage] = useState<Page | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [followBusyId, setFollowBusyId] = useState<string | null>(null);
  const [lightboxPhoto, setLightboxPhoto] = useState<{ url: string; caption: string; title: string } | null>(null);

  const selectedPage = useMemo(
    () => (selectedPageId ? pages.find((p) => p.id === selectedPageId) || null : null),
    [pages, selectedPageId]
  );

  const myPages = useMemo(
    () => pages.filter((p) => p.ownerUid === currentUser.uid),
    [pages, currentUser.uid]
  );

  const filteredPages = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return pages.filter((pg) => {
      if (filterTab === 'mine' && pg.ownerUid !== currentUser.uid) return false;
      if (filterTab === 'following' && !followingPageIds.has(pg.id)) return false;
      if (q) {
        const hay = `${pg.name} ${pg.handle} ${pg.category} ${pg.location} ${pg.bio}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [pages, filterTab, currentUser.uid, followingPageIds, searchText]);

  const pagePosts = useMemo(() => {
    if (!selectedPage) return [];
    return posts.filter((p) => p.pageId === selectedPage.id);
  }, [posts, selectedPage]);

  const pageVideoIdsKey = useMemo(
    () =>
      pagePosts
        .filter((p) => p.mediaType === 'video' && Boolean(p.mediaUrl))
        .map((p) => p.id)
        .join(','),
    [pagePosts]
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
    itemIdsKey: pageVideoIdsKey,
    initialMuted: true,
    activationThreshold: 0.55,
    deactivateThreshold: 0.4,
  });

  const openEditModal = (page: Page) => {
    setEditingPage(page);
  };

  const handleToggleFollow = async (page: Page) => {
    if (followBusyId) return;
    setFollowBusyId(page.id);
    try {
      await onToggleFollowPage(page);
    } finally {
      setFollowBusyId(null);
    }
  };

  const handleConfirmDelete = async (page: Page) => {
    if (deleting) return;
    setDeleting(true);
    try {
      await onDeletePage(page);
      setConfirmDeleteId(null);
      if (selectedPageId === page.id) {
        onSelectPage(null);
      }
    } finally {
      setDeleting(false);
    }
  };

  const renderPageDetail = (page: Page) => {
    const isOwner = page.ownerUid === currentUser.uid;
    const isFollowing = followingPageIds.has(page.id);
    const ownerProfile =
      profiles.find((p) => p.uid === page.ownerUid) || (isOwner ? currentUser : undefined);

    return (
      <div className="space-y-4 pb-24 lg:pb-10">
        {/* Page Hero Card */}
        <div className="bg-white rounded-2xl border border-slate-200/85 overflow-hidden shadow-2xs">
          <div className="relative h-40 sm:h-52 bg-gradient-to-br from-emerald-700 via-teal-800 to-slate-900">
            {page.coverUrl ? (
              <img
                src={page.coverUrl}
                alt={`${page.name} cover`}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full bg-gradient-to-br from-emerald-700 via-teal-800 to-slate-900" />
            )}

            <button
              type="button"
              onClick={() => {
                setConfirmDeleteId(null);
                onSelectPage(null);
              }}
              className="absolute top-3 left-3 min-h-[38px] px-3 rounded-xl bg-black/55 hover:bg-black/75 text-white text-xs font-semibold inline-flex items-center gap-1.5 backdrop-blur-sm cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>All Pages</span>
            </button>

            {isOwner && (
              <div className="absolute top-3 right-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openEditModal(page)}
                  className="min-h-[38px] px-3 rounded-xl bg-black/55 hover:bg-black/75 text-white text-xs font-semibold inline-flex items-center gap-1.5 backdrop-blur-sm cursor-pointer"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                  <span>Edit Page</span>
                </button>
              </div>
            )}
          </div>

          <div className="px-4 sm:px-6 pb-5">
            <div className="flex items-end justify-between gap-3 -mt-11 relative z-10">
              <Avatar
                src={page.avatarUrl}
                name={page.name}
                size="xl"
                className="ring-4 ring-white shadow-md"
              />
              {isOwner && (
                <button
                  type="button"
                  onClick={() =>
                    setConfirmDeleteId((prev) => (prev === page.id ? null : page.id))
                  }
                  className="min-h-[38px] px-3 rounded-xl border border-slate-200 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-slate-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Page</span>
                </button>
              )}
            </div>

            {confirmDeleteId === page.id && isOwner && (
              <div className="mt-3 p-3.5 rounded-xl bg-rose-50 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <p className="text-xs text-rose-800 leading-relaxed">
                  Delete <strong>{page.name}</strong> permanently? This releases @{page.handle} immediately.
                </p>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="min-h-[36px] px-3 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={deleting}
                    onClick={() => void handleConfirmDelete(page)}
                    className="min-h-[36px] px-3 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {deleting ? 'Deleting...' : 'Confirm Delete'}
                  </button>
                </div>
              </div>
            )}

            <div className="mt-3">
              <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 truncate">
                {page.name}
              </h1>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-0.5">
                <span className="font-mono text-slate-600">@{page.handle}</span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-emerald-700">{page.category}</span>
                {page.location && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3" />
                      {page.location}
                    </span>
                  </>
                )}
              </div>
            </div>

            {page.bio && (
              <p className="text-sm text-slate-700 leading-relaxed mt-2.5">{page.bio}</p>
            )}

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 mt-3">
              <span>
                <strong className="font-mono-num text-slate-900">{page.followersCount}</strong>{' '}
                {page.followersCount === 1 ? 'follower' : 'followers'}
              </span>
              <span>
                <strong className="font-mono-num text-slate-900">{page.postsCount}</strong>{' '}
                {page.postsCount === 1 ? 'post' : 'posts'}
              </span>
              {page.website && /^https?:\/\//i.test(page.website.trim()) && (
                <a
                  href={page.website.trim()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-emerald-700 font-semibold hover:underline"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span className="truncate max-w-[200px]">
                    {page.website.trim().replace(/^https?:\/\//i, '')}
                  </span>
                </a>
              )}
              {ownerProfile && !isOwner && (
                <button
                  type="button"
                  onClick={() => onViewProfile(ownerProfile)}
                  className="text-slate-500 hover:text-slate-900 hover:underline cursor-pointer"
                >
                  Managed by @{ownerProfile.handle}
                </button>
              )}
            </div>

            {/* Action Buttons */}
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {isOwner ? (
                <>
                  <button
                    type="button"
                    onClick={() => onOpenComposeForPage(page, 'photo')}
                    className="flex-1 min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Plus className="w-4 h-4" />
                    <span>Post on Page</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMessagingPage(page)}
                    className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Page Inbox</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(page)}
                    className="min-h-[44px] px-4 rounded-xl bg-[#F0F2F5] hover:bg-slate-200 text-slate-900 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <Edit3 className="w-4 h-4" />
                    <span>Edit Details</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={followBusyId === page.id}
                    onClick={() => void handleToggleFollow(page)}
                    className={`flex-1 min-h-[44px] px-4 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                      isFollowing
                        ? 'bg-[#F0F2F5] text-slate-800 hover:bg-slate-200'
                        : 'bg-emerald-600 text-white hover:bg-emerald-700'
                    }`}
                  >
                    {isFollowing ? (
                      <UserCheck className="w-4 h-4" />
                    ) : (
                      <UserPlus className="w-4 h-4" />
                    )}
                    <span>{isFollowing ? 'Following Page' : 'Follow Page'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMessagingPage(page)}
                    className="min-h-[44px] px-4 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                  >
                    <MessageCircle className="w-4 h-4" />
                    <span>Message Page</span>
                  </button>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Page Posts Feed */}
        <div className="space-y-3">
          {pagePosts.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/85 p-8 text-center">
              <Flag className="w-8 h-8 text-slate-300 mx-auto mb-2" />
              <p className="font-display text-base font-bold text-slate-900">No Page Posts Yet</p>
              <p className="text-xs text-slate-500 mt-1 mb-4">
                {isOwner
                  ? `Publish updates, photos, or video reels as ${page.name}.`
                  : `${page.name} hasn't shared any posts yet.`}
              </p>
              {isOwner && (
                <button
                  type="button"
                  onClick={() => onOpenComposeForPage(page, 'photo')}
                  className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer"
                >
                  Create First Page Post
                </button>
              )}
            </div>
          ) : (
            pagePosts.map((post) => {
              const isMine = post.authorUid === currentUser.uid;
              const userReaction = postReactions?.get(post.id) ?? (likedPostIds.has(post.id) ? '❤️' : undefined);
              return (
                <article
                  key={post.id}
                  className="bg-white rounded-2xl border border-slate-200/85 overflow-hidden shadow-2xs"
                >
                  <div className="p-4 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Avatar src={page.avatarUrl} name={page.name} size="md" />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 truncate">{page.name}</p>
                        <div className="flex items-center gap-1.5 text-xs text-slate-500 truncate">
                          <span>@{page.handle}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatRelativeTime(post.createdAt)}</span>
                          <span aria-hidden="true">·</span>
                          <Globe className="w-3 h-3 shrink-0" />
                        </div>
                      </div>
                    </div>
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

                  {post.caption && (
                    <p className="px-4 pb-3 text-sm sm:text-[15px] text-slate-800 leading-relaxed whitespace-pre-wrap break-words">
                      {post.caption}
                    </p>
                  )}

                  {post.mediaType === 'photo' && post.mediaUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxPhoto({
                          url: post.mediaUrl,
                          caption: post.caption,
                          title: page.name,
                        })
                      }
                      className="block w-full bg-slate-100 max-h-[520px] overflow-hidden cursor-pointer"
                    >
                      <img
                        src={post.mediaUrl}
                        alt={post.caption || page.name}
                        referrerPolicy="no-referrer"
                        className="w-full max-h-[520px] object-contain mx-auto"
                      />
                    </button>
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
                    <div ref={registerContainer(post.id)} className="w-full overflow-hidden">
                      <MediaVideo
                        postId={post.id}
                        src={post.mediaUrl}
                        videoRefCallback={registerVideo(post.id)}
                        muted={activeVideoId === post.id ? videoMuted : true}
                        controls
                        variant="feed"
                        isMine={isMine}
                        onToggleMute={toggleMute}
                        onPlay={() => handleVideoPlay(post.id)}
                        onPause={() => handleVideoPause(post.id)}
                        onVolumeChange={() => handleVideoVolumeChange(post.id)}
                        onDeletePost={isMine ? () => onDeletePost(post.id) : undefined}
                      />
                    </div>
                  )}

                  <div className="px-4 py-2 flex items-center justify-between text-xs text-slate-500">
                    <ReactionSummary
                      likesCount={post.likesCount}
                      reactionCounts={post.reactionCounts}
                      userReaction={userReaction}
                    />
                    <button
                      type="button"
                      onClick={() => onOpenComments(post.id, page.name)}
                      className="font-mono-num hover:underline cursor-pointer"
                    >
                      {post.commentsCount} comments
                    </button>
                  </div>

                  <div className="px-2 py-1 grid grid-cols-2 border-t border-slate-100">
                    <ReactionControl
                      userReaction={userReaction}
                      likesCount={post.likesCount}
                      onReact={(emoji) =>
                        onToggleReaction ? onToggleReaction(post.id, emoji) : onToggleLike(post.id)
                      }
                    />
                    <button
                      type="button"
                      onClick={() => onOpenComments(post.id, page.name)}
                      className="min-h-[42px] rounded-xl flex items-center justify-center gap-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      <MessageCircle className="w-4 h-4" />
                      <span>Comment</span>
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </div>
    );
  };

  return (
    <>
      {selectedPage ? (
        renderPageDetail(selectedPage)
      ) : (
        <div className="space-y-3.5 pb-24 lg:pb-10">
          {/* Pages Header Card */}
          <div className="bg-white rounded-2xl border border-slate-200/85 p-4 sm:p-5 shadow-2xs space-y-3.5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-lg sm:text-xl font-extrabold text-slate-900">
                  Pages
                </h1>
                <p className="text-xs text-slate-500 mt-0.5">
                  Explore public Pages for brands, businesses, creator channels, and communities.
                </p>
              </div>
              {onCreatePageInProfile && (
                <button
                  type="button"
                  onClick={onCreatePageInProfile}
                  className="min-h-[44px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors shadow-2xs"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create in Profile</span>
                </button>
              )}
            </div>

            {/* Search Pages */}
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search pages by name, @handle, category, or city..."
                className="w-full min-h-[42px] pl-10 pr-9 rounded-xl bg-[#F0F2F5] focus:bg-white border border-transparent focus:border-emerald-600 focus:outline-none text-sm text-slate-900"
              />
              {searchText && (
                <button
                  type="button"
                  onClick={() => setSearchText('')}
                  aria-label="Clear pages search"
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Segmented Filter Tabs */}
            <div className="flex items-center gap-1 p-1 bg-[#F0F2F5] rounded-xl">
              {(
                [
                  { id: 'discover', label: `Discover (${pages.length})` },
                  { id: 'mine', label: `Your Pages (${myPages.length})` },
                  { id: 'following', label: `Following (${followingPageIds.size})` },
                ] as Array<{ id: PagesFilterTab; label: string }>
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterTab(tab.id)}
                  className={`flex-1 min-h-[38px] px-2.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                    filterTab === tab.id
                      ? 'bg-white text-emerald-700 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Pages Directory List */}
          {filteredPages.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200/85 p-8 text-center">
              <Flag className="w-9 h-9 text-slate-300 mx-auto mb-2.5" />
              <p className="font-display text-base font-bold text-slate-900">
                {searchText.trim()
                  ? 'No matching Pages found'
                  : filterTab === 'mine'
                  ? 'You have not created a Page yet'
                  : filterTab === 'following'
                  ? 'Not following any Pages yet'
                  : 'Be the first to launch a Page'}
              </p>
              <p className="text-xs text-slate-500 mt-1 mb-4 max-w-sm mx-auto">
                {searchText.trim()
                  ? 'Try another search term or clear your filter.'
                  : 'Launch a dedicated Page with its own cover photo, @handle, followers, and posts.'}
              </p>
              {!searchText.trim() && onCreatePageInProfile && (
                <button
                  type="button"
                  onClick={onCreatePageInProfile}
                  className="min-h-[44px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create Page in Profile</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {filteredPages.map((pg) => {
                const isOwner = pg.ownerUid === currentUser.uid;
                const isFollowing = followingPageIds.has(pg.id);
                return (
                  <article
                    key={pg.id}
                    className="bg-white rounded-2xl border border-slate-200/85 overflow-hidden shadow-2xs flex flex-col"
                  >
                    <button
                      type="button"
                      onClick={() => onSelectPage(pg.id)}
                      className="text-left block w-full cursor-pointer group"
                    >
                      <div className="h-24 bg-gradient-to-br from-emerald-700 via-teal-800 to-slate-900 overflow-hidden">
                        {pg.coverUrl && (
                          <img
                            src={pg.coverUrl}
                            alt={`${pg.name} cover`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                        )}
                      </div>
                      <div className="px-4 pb-2">
                        <div className="-mt-7 mb-2 inline-block">
                          <Avatar
                            src={pg.avatarUrl}
                            name={pg.name}
                            size="lg"
                            className="ring-4 ring-white shadow-sm"
                          />
                        </div>
                        <h2 className="font-display text-base font-bold text-slate-900 truncate group-hover:text-emerald-700 transition-colors">
                          {pg.name}
                        </h2>
                        <p className="text-xs text-slate-500 truncate mt-0.5">
                          @{pg.handle} · {pg.category}
                        </p>
                        {pg.bio && (
                          <p className="text-xs text-slate-600 line-clamp-2 mt-2 leading-relaxed">
                            {pg.bio}
                          </p>
                        )}
                      </div>
                    </button>

                    <div className="mt-auto px-4 pb-4 pt-2 flex items-center justify-between gap-2 border-t border-slate-100">
                      <span className="text-[11px] text-slate-500 font-mono-num">
                        {pg.followersCount} {pg.followersCount === 1 ? 'follower' : 'followers'} · {pg.postsCount} posts
                      </span>
                      {isOwner ? (
                        <button
                          type="button"
                          onClick={() => onSelectPage(pg.id)}
                          className="min-h-[36px] px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold cursor-pointer"
                        >
                          Manage
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={followBusyId === pg.id}
                          onClick={() => void handleToggleFollow(pg)}
                          className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer transition-colors ${
                            isFollowing
                              ? 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                              : 'bg-emerald-600 text-white hover:bg-emerald-700'
                          }`}
                        >
                          {isFollowing ? 'Following' : 'Follow'}
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Edit Existing Page Modal */}
      <PageEditorModal
        open={Boolean(editingPage)}
        currentUser={currentUser}
        editingPage={editingPage}
        onClose={() => setEditingPage(null)}
        onCheckPageHandle={onCheckPageHandle}
        onSubmit={async (values, target) => {
          if (target) {
            await onUpdatePage(target, values);
          }
        }}
      />

      <PageMessagesModal
        open={Boolean(messagingPage)}
        page={messagingPage}
        currentUser={currentUser}
        onClose={() => setMessagingPage(null)}
      />

      {/* Fullscreen Photo Lightbox */}
      {lightboxPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/92 backdrop-blur-xs flex flex-col justify-between p-4 pb-safe"
          onClick={() => setLightboxPhoto(null)}
        >
          <div className="flex items-center justify-between gap-3 text-white">
            <p className="text-sm font-bold truncate">{lightboxPhoto.title}</p>
            <button
              type="button"
              onClick={() => setLightboxPhoto(null)}
              aria-label="Close photo"
              className="min-h-[42px] min-w-[42px] rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div
            className="flex-1 flex items-center justify-center min-h-0 py-3"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={lightboxPhoto.url}
              alt={lightboxPhoto.caption || lightboxPhoto.title}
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
    </>
  );
}
