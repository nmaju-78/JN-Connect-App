import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  Ban,
  Bookmark,
  Briefcase,
  Camera,
  Check,
  Edit3,
  Flag,
  GraduationCap,
  HeartHandshake,
  ImagePlus,
  Loader2,
  Lock,
  LogOut,
  MapPin,
  MessageCircle,
  Plus,
  Send,
  Settings,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import type { ProfileUpdatePayload } from '../hooks/useAuthAndProfile';
import { useViewportVideoController } from '../hooks/useViewportVideoController';
import { compressImageToDataUrl } from '../lib/media';
import {
  RELATIONSHIP_OPTIONS,
  formatRelativeTime,
  sanitizeHandle,
  validateHandle,
} from '../lib/validation';
import type {
  MediaType,
  Page,
  Post,
  PostCategory,
  PostReaction,
  PrivacyLevel,
  PublicProfile,
  RelationshipStatus,
} from '../types';
import { Avatar } from './Avatar';
import { MediaVideo } from './MediaVideo';
import { MusicAudioBar } from './MusicAudioBar';
import { PageEditorModal, type PageFormValues } from './PageEditorModal';
import { ProBadge } from './ProBadge';
import { ReactionControl, ReactionSummary } from './ReactionControl';

interface ProfileViewProps {
  currentUser: PublicProfile;
  targetProfile: PublicProfile;
  posts: Post[];
  pages?: Page[];
  postReactions?: Map<string, PostReaction>;
  likedPostIds?: Set<string>;
  savedPostIds?: Set<string>;
  proUids?: Set<string>;
  isFollowing: boolean;
  openEditorOnMount?: boolean;
  onConsumeOpenEditor?: () => void;
  openCreatePageOnMount?: boolean;
  onConsumeOpenCreatePage?: () => void;
  onBack?: () => void;
  onOpenCompose?: (defaultType: MediaType) => void;
  onOpenSettings: () => void;
  onOpenPage?: (pageId: string) => void;
  onCheckPageHandle?: (handle: string, currentPageId?: string) => Promise<boolean>;
  onCreatePage?: (values: PageFormValues) => Promise<Page>;
  onCheckHandle: (handle: string) => Promise<boolean>;
  onUpdateProfile: (payload: ProfileUpdatePayload) => Promise<void>;
  onToggleFollow: (target: PublicProfile) => Promise<void>;
  onBlockUser: (target: PublicProfile) => Promise<void>;
  onOpenChat: (target: PublicProfile) => void;
  onOpenSendMoney: (target: PublicProfile) => void;
  onToggleLike?: (postId: string) => Promise<void>;
  onToggleReaction?: (postId: string, emoji: PostReaction) => Promise<void>;
  onToggleSavePost?: (postId: string, category?: PostCategory) => Promise<boolean>;
  onOpenComments: (postId: string, authorName: string) => void;
  onDeletePost?: (postId: string) => Promise<void>;
  onSignOut: () => Promise<void>;
}

type ProfileSectionTab = 'posts' | 'photos' | 'videos' | 'saved' | 'pages' | 'about';

const PRIVACY_LABELS: Record<PrivacyLevel, string> = {
  public: 'Public',
  followers: 'Followers',
  only_me: 'Only Me',
};

function canViewField(
  privacy: PrivacyLevel | undefined,
  isMe: boolean,
  isFollowing: boolean
): boolean {
  if (isMe) return true;
  const level = privacy || 'public';
  if (level === 'public') return true;
  if (level === 'followers') return isFollowing;
  return false;
}

export function ProfileView({
  currentUser,
  targetProfile,
  posts,
  pages = [],
  postReactions,
  likedPostIds,
  savedPostIds,
  proUids,
  isFollowing,
  openEditorOnMount = false,
  onConsumeOpenEditor,
  openCreatePageOnMount = false,
  onConsumeOpenCreatePage,
  onBack,
  onOpenCompose,
  onOpenSettings,
  onOpenPage,
  onCheckPageHandle,
  onCreatePage,
  onCheckHandle,
  onUpdateProfile,
  onToggleFollow,
  onBlockUser,
  onOpenChat,
  onOpenSendMoney,
  onToggleLike,
  onToggleReaction,
  onToggleSavePost,
  onOpenComments,
  onDeletePost,
  onSignOut,
}: ProfileViewProps) {
  const isMe = currentUser.uid === targetProfile.uid;

  const [sectionTab, setSectionTab] = useState<ProfileSectionTab>('posts');
  const [editing, setEditing] = useState(openEditorOnMount && isMe);
  const [createPageOpen, setCreatePageOpen] = useState(openCreatePageOnMount && isMe);
  const [displayName, setDisplayName] = useState(targetProfile.displayName);
  const [handle, setHandle] = useState(targetProfile.handle);
  const [handleAvailable, setHandleAvailable] = useState<boolean | null>(true);
  const [checkingHandle, setCheckingHandle] = useState(false);

  const [bio, setBio] = useState(targetProfile.bio || '');
  const [work, setWork] = useState(targetProfile.work || '');
  const [school, setSchool] = useState(targetProfile.school || '');
  const [relationshipStatus, setRelationshipStatus] = useState<RelationshipStatus>(
    targetProfile.relationshipStatus || ''
  );
  const [location, setLocation] = useState(targetProfile.location || '');
  const [avatarUrl, setAvatarUrl] = useState(targetProfile.avatarUrl || '');
  const [coverUrl, setCoverUrl] = useState(targetProfile.coverUrl || '');

  const [privacyBio, setPrivacyBio] = useState<PrivacyLevel>(targetProfile.privacyBio || 'public');
  const [privacyWork, setPrivacyWork] = useState<PrivacyLevel>(targetProfile.privacyWork || 'public');
  const [privacySchool, setPrivacySchool] = useState<PrivacyLevel>(targetProfile.privacySchool || 'public');
  const [privacyRelationship, setPrivacyRelationship] = useState<PrivacyLevel>(
    targetProfile.privacyRelationship || 'followers'
  );
  const [privacyLocation, setPrivacyLocation] = useState<PrivacyLevel>(
    targetProfile.privacyLocation || 'public'
  );

  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [saving, setSaving] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [coverFailed, setCoverFailed] = useState(false);
  const [mediaErrorIds, setMediaErrorIds] = useState<Record<string, boolean>>({});
  const [lightboxPhoto, setLightboxPhoto] = useState<{
    url: string;
    caption: string;
  } | null>(null);

  React.useEffect(() => {
    setCoverFailed(false);
  }, [targetProfile.coverUrl]);

  React.useEffect(() => {
    if (openEditorOnMount && isMe) {
      openEditor();
      onConsumeOpenEditor?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openEditorOnMount]);

  React.useEffect(() => {
    if (openCreatePageOnMount && isMe) {
      setSectionTab('pages');
      setCreatePageOpen(true);
      onConsumeOpenCreatePage?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openCreatePageOnMount]);

  const profilePages = useMemo(
    () => pages.filter((pg) => pg.ownerUid === targetProfile.uid),
    [pages, targetProfile.uid]
  );

  const userPosts = useMemo(
    () => posts.filter((p) => p.authorUid === targetProfile.uid),
    [posts, targetProfile.uid]
  );

  const photoPosts = useMemo(
    () => userPosts.filter((p) => p.mediaType === 'photo' && Boolean(p.mediaUrl)),
    [userPosts]
  );

  const videoPosts = useMemo(
    () => userPosts.filter((p) => p.mediaType === 'video' && Boolean(p.mediaUrl)),
    [userPosts]
  );

  const savedPosts = useMemo(
    () => (savedPostIds ? posts.filter((p) => savedPostIds.has(p.id)) : []),
    [posts, savedPostIds]
  );

  const userVideoIdsKey = useMemo(
    () => [...videoPosts, ...(sectionTab === 'saved' ? savedPosts.filter((p) => p.mediaType === 'video') : [])]
      .map((p) => p.id)
      .join(','),
    [videoPosts, savedPosts, sectionTab]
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
    itemIdsKey: userVideoIdsKey,
    initialMuted: true,
    activationThreshold: 0.55,
    deactivateThreshold: 0.4,
  });

  function openEditor() {
    setDisplayName(targetProfile.displayName);
    setHandle(targetProfile.handle);
    setHandleAvailable(true);
    setBio(targetProfile.bio || '');
    setWork(targetProfile.work || '');
    setSchool(targetProfile.school || '');
    setRelationshipStatus(targetProfile.relationshipStatus || '');
    setLocation(targetProfile.location || '');
    setAvatarUrl(targetProfile.avatarUrl || '');
    setCoverUrl(targetProfile.coverUrl || '');
    setPrivacyBio(targetProfile.privacyBio || 'public');
    setPrivacyWork(targetProfile.privacyWork || 'public');
    setPrivacySchool(targetProfile.privacySchool || 'public');
    setPrivacyRelationship(targetProfile.privacyRelationship || 'followers');
    setPrivacyLocation(targetProfile.privacyLocation || 'public');
    setError(null);
    setEditing(true);
  }

  const handleUsernameChange = async (raw: string) => {
    const clean = sanitizeHandle(raw);
    setHandle(clean);
    if (clean === targetProfile.handle) {
      setHandleAvailable(true);
      return;
    }
    if (validateHandle(clean)) {
      setHandleAvailable(null);
      return;
    }
    setCheckingHandle(true);
    try {
      const ok = await onCheckHandle(clean);
      setHandleAvailable(ok);
    } finally {
      setCheckingHandle(false);
    }
  };

  const handleAvatarFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingAvatar(true);
    setError(null);
    try {
      const compressed = await compressImageToDataUrl(file, 512, 220000);
      setAvatarUrl(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process profile photo.');
    } finally {
      setUploadingAvatar(false);
    }
  };

  const handleCoverFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingCover(true);
    setError(null);
    try {
      const compressed = await compressImageToDataUrl(file, 1280, 340000);
      setCoverUrl(compressed);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process cover photo.');
    } finally {
      setUploadingCover(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onUpdateProfile({
        displayName,
        handle,
        bio,
        work,
        school,
        relationshipStatus,
        location,
        avatarUrl,
        coverUrl,
        privacyBio,
        privacyWork,
        privacySchool,
        privacyRelationship,
        privacyLocation,
      });
      setEditing(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleBlockClick = async () => {
    if (isMe || blocking) return;
    setBlocking(true);
    try {
      await onBlockUser(targetProfile);
      onBack?.();
    } finally {
      setBlocking(false);
    }
  };

  const showBio = Boolean(targetProfile.bio) && canViewField(targetProfile.privacyBio, isMe, isFollowing);
  const showWork = Boolean(targetProfile.work) && canViewField(targetProfile.privacyWork, isMe, isFollowing);
  const showSchool = Boolean(targetProfile.school) && canViewField(targetProfile.privacySchool, isMe, isFollowing);
  const showRel =
    Boolean(targetProfile.relationshipStatus) &&
    canViewField(targetProfile.privacyRelationship, isMe, isFollowing);
  const showLoc = Boolean(targetProfile.location) && canViewField(targetProfile.privacyLocation, isMe, isFollowing);

  const visibleFeedList =
    sectionTab === 'photos'
      ? photoPosts
      : sectionTab === 'videos'
      ? videoPosts
      : sectionTab === 'saved'
      ? savedPosts
      : userPosts;

  return (
    <div className="space-y-4 pb-24 lg:pb-10">
      {/* FB-Style Profile Hero Card */}
      <div className="bg-white rounded-2xl border border-slate-200/85 overflow-hidden shadow-2xs">
        <div className="relative h-40 sm:h-52 bg-gradient-to-br from-emerald-700 via-emerald-800 to-slate-900">
          {targetProfile.coverUrl && !coverFailed ? (
            <img
              src={targetProfile.coverUrl}
              alt={`${targetProfile.displayName} cover`}
              referrerPolicy="no-referrer"
              onError={() => setCoverFailed(true)}
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-emerald-700 via-slate-800 to-slate-900" />
          )}

          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="absolute top-3 left-3 min-h-[38px] px-3 rounded-xl bg-black/55 hover:bg-black/75 text-white text-xs font-semibold inline-flex items-center gap-1.5 backdrop-blur-sm cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back</span>
            </button>
          )}

          {isMe && (
            <div className="absolute top-3 right-3 flex items-center gap-2">
              <button
                type="button"
                onClick={openEditor}
                className="min-h-[38px] px-3 rounded-xl bg-black/55 hover:bg-black/75 text-white text-xs font-semibold inline-flex items-center gap-1.5 backdrop-blur-sm cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5" />
                <span>{targetProfile.coverUrl ? 'Edit Cover' : 'Add Cover'}</span>
              </button>
              <button
                type="button"
                onClick={onOpenSettings}
                aria-label="Open Settings"
                className="min-h-[38px] min-w-[38px] rounded-xl bg-black/55 hover:bg-black/75 text-white flex items-center justify-center backdrop-blur-sm cursor-pointer"
              >
                <Settings className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onSignOut}
                aria-label="Sign out"
                className="min-h-[38px] min-w-[38px] rounded-xl bg-black/55 hover:bg-rose-600 text-white flex items-center justify-center backdrop-blur-sm cursor-pointer"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        <div className="px-4 sm:px-6 pb-5">
          <div className="flex items-end justify-between gap-3 -mt-12 relative z-10">
            <div className="relative">
              <Avatar
                src={targetProfile.avatarUrl}
                name={targetProfile.displayName}
                size="xl"
                className="ring-4 ring-white shadow-md"
              />
              {isMe && (
                <button
                  type="button"
                  onClick={openEditor}
                  aria-label="Change profile photo"
                  className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 border-2 border-white text-slate-800 flex items-center justify-center shadow-xs cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {!isMe && (
              <button
                type="button"
                onClick={() => void handleBlockClick()}
                disabled={blocking}
                className="min-h-[38px] px-3 rounded-xl border border-slate-200 hover:bg-rose-50 hover:text-rose-700 hover:border-rose-200 text-slate-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Ban className="w-3.5 h-3.5" />
                <span>{blocking ? 'Blocking...' : 'Block'}</span>
              </button>
            )}
          </div>

          <div className="mt-3">
            <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 flex items-center gap-1.5 flex-wrap">
              <span className="truncate">{targetProfile.displayName}</span>
              <ProBadge uid={targetProfile.uid} proUids={proUids} size="md" showLabel />
            </h1>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 mt-0.5">
              <span className="font-mono text-slate-600">@{targetProfile.handle}</span>
              {targetProfile.accountNumber && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono-num">Acct {targetProfile.accountNumber}</span>
                </>
              )}
            </div>
          </div>

          {showBio && (
            <p className="text-sm text-slate-700 leading-relaxed mt-2.5">{targetProfile.bio}</p>
          )}

          {/* FB-Style Action Buttons */}
          {isMe ? (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {onOpenCompose && (
                <button
                  type="button"
                  onClick={() => onOpenCompose('photo')}
                  className="flex-1 min-w-[130px] min-h-[42px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Post / Reel</span>
                </button>
              )}
              {onCreatePage && (
                <button
                  type="button"
                  onClick={() => setCreatePageOpen(true)}
                  className="flex-1 min-w-[125px] min-h-[42px] px-4 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
                >
                  <Flag className="w-4 h-4" />
                  <span>Create Page</span>
                </button>
              )}
              <button
                type="button"
                onClick={openEditor}
                className="flex-1 min-w-[120px] min-h-[42px] px-4 rounded-xl bg-[#F0F2F5] hover:bg-slate-200 text-slate-900 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
              >
                <Edit3 className="w-4 h-4" />
                <span>Edit Profile</span>
              </button>
            </div>
          ) : (
            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => void onToggleFollow(targetProfile)}
                className={`flex-1 min-h-[42px] rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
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
                <span>{isFollowing ? 'Following' : 'Follow'}</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenChat(targetProfile)}
                className="min-h-[42px] px-4 rounded-xl bg-[#F0F2F5] hover:bg-slate-200 text-slate-900 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Send className="w-4 h-4" />
                <span>Message</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenSendMoney(targetProfile)}
                className="min-h-[42px] px-4 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold flex items-center justify-center gap-1 cursor-pointer"
              >
                <ArrowUpRight className="w-4 h-4" />
                <span>Pay</span>
              </button>
            </div>
          )}

          <div className="grid grid-cols-3 gap-3 mt-4 py-3 border-t border-b border-slate-100 text-center">
            <div>
              <p className="font-mono-num text-base sm:text-lg font-bold text-slate-900">
                {targetProfile.postsCount}
              </p>
              <p className="text-xs text-slate-500">Posts</p>
            </div>
            <div>
              <p className="font-mono-num text-base sm:text-lg font-bold text-slate-900">
                {targetProfile.followersCount}
              </p>
              <p className="text-xs text-slate-500">Followers</p>
            </div>
            <div>
              <p className="font-mono-num text-base sm:text-lg font-bold text-slate-900">
                {targetProfile.followingCount}
              </p>
              <p className="text-xs text-slate-500">Following</p>
            </div>
          </div>
        </div>

        {/* FB-Style Profile Sub-Tabs */}
        <div className="px-4 sm:px-6 border-t border-slate-100 flex items-center gap-1 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'posts', label: 'Posts' },
              { id: 'photos', label: `Photos (${photoPosts.length})` },
              { id: 'videos', label: `Reels (${videoPosts.length})` },
              ...(isMe ? [{ id: 'saved' as ProfileSectionTab, label: `Saved (${savedPosts.length})` }] : []),
              { id: 'pages', label: `Pages (${profilePages.length})` },
              { id: 'about', label: 'About' },
            ] as Array<{ id: ProfileSectionTab; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSectionTab(tab.id)}
              className={`min-h-[44px] px-3.5 border-b-2 text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                sectionTab === tab.id
                  ? 'border-emerald-600 text-emerald-700'
                  : 'border-transparent text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Pages Tab */}
      {sectionTab === 'pages' && (
        <div className="bg-white rounded-2xl border border-slate-200/85 p-4 sm:p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                {isMe ? 'Your Pages' : `Pages by ${targetProfile.displayName}`}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {isMe
                  ? 'Public Pages you manage for your brand, shop, or community.'
                  : `Public Pages managed by @${targetProfile.handle}.`}
              </p>
            </div>
            {isMe && onCreatePage && (
              <button
                type="button"
                onClick={() => setCreatePageOpen(true)}
                className="min-h-[40px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Create Page</span>
              </button>
            )}
          </div>

          {profilePages.length === 0 ? (
            <div className="py-6 text-center space-y-2.5">
              <Flag className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-slate-800">
                {isMe ? 'No Pages created yet' : 'No public Pages yet'}
              </p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                {isMe
                  ? 'Create a dedicated Page from your Profile with its own @handle, cover photo, followers, and posts.'
                  : `${targetProfile.displayName} has not launched a Page yet.`}
              </p>
              {isMe && onCreatePage && (
                <button
                  type="button"
                  onClick={() => setCreatePageOpen(true)}
                  className="mt-2 min-h-[42px] px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create a Page</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {profilePages.map((pg) => (
                <div
                  key={pg.id}
                  className="rounded-2xl border border-slate-200/85 overflow-hidden bg-slate-50/40 flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => onOpenPage?.(pg.id)}
                    className="text-left block w-full cursor-pointer group"
                  >
                    <div className="h-20 bg-gradient-to-br from-emerald-700 via-teal-800 to-slate-900 overflow-hidden">
                      {pg.coverUrl && (
                        <img
                          src={pg.coverUrl}
                          alt={`${pg.name} cover`}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                      )}
                    </div>
                    <div className="px-3.5 pb-2.5">
                      <div className="-mt-6 mb-1.5 inline-block">
                        <Avatar
                          src={pg.avatarUrl}
                          name={pg.name}
                          size="md"
                          className="ring-4 ring-white shadow-sm"
                        />
                      </div>
                      <h3 className="font-display text-sm font-bold text-slate-900 truncate group-hover:text-emerald-700">
                        {pg.name}
                      </h3>
                      <p className="text-[11px] text-slate-500 truncate mt-0.5">
                        @{pg.handle} · {pg.category}
                      </p>
                      {pg.bio && (
                        <p className="text-xs text-slate-600 line-clamp-2 mt-1.5 leading-relaxed">
                          {pg.bio}
                        </p>
                      )}
                    </div>
                  </button>
                  <div className="mt-auto px-3.5 py-2.5 border-t border-slate-200/70 flex items-center justify-between gap-2 bg-white">
                    <span className="text-[11px] text-slate-500 font-mono-num">
                      {pg.followersCount} followers · {pg.postsCount} posts
                    </span>
                    {onOpenPage && (
                      <button
                        type="button"
                        onClick={() => onOpenPage(pg.id)}
                        className="min-h-[34px] px-3 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-xs font-semibold cursor-pointer"
                      >
                        {isMe ? 'Manage' : 'Open'}
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* About / Intro Tab */}
      {sectionTab === 'about' && (
        <div className="bg-white rounded-2xl border border-slate-200/85 p-5 shadow-2xs space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-base font-bold text-slate-900">About</h2>
            {isMe && (
              <button
                type="button"
                onClick={openEditor}
                className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
              >
                Edit Details
              </button>
            )}
          </div>

          {!(showBio || showWork || showSchool || showRel || showLoc) ? (
            <p className="text-sm text-slate-500 py-4 text-center">
              {isMe
                ? 'Add your bio, work, school, and city using Edit Profile.'
                : 'No public bio details shared yet.'}
            </p>
          ) : (
            <div className="space-y-2.5 text-xs text-slate-700">
              {showBio && (
                <div className="p-3 rounded-xl bg-slate-50">
                  <p className="text-sm text-slate-800">{targetProfile.bio}</p>
                </div>
              )}
              {showWork && (
                <div className="flex items-center justify-between gap-3 py-1">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Briefcase className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="truncate">{targetProfile.work}</span>
                  </div>
                  {isMe && (
                    <span className="text-[11px] text-slate-400 shrink-0">
                      {PRIVACY_LABELS[targetProfile.privacyWork || 'public']}
                    </span>
                  )}
                </div>
              )}
              {showSchool && (
                <div className="flex items-center justify-between gap-3 py-1">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <GraduationCap className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="truncate">{targetProfile.school}</span>
                  </div>
                  {isMe && (
                    <span className="text-[11px] text-slate-400 shrink-0">
                      {PRIVACY_LABELS[targetProfile.privacySchool || 'public']}
                    </span>
                  )}
                </div>
              )}
              {showRel && (
                <div className="flex items-center justify-between gap-3 py-1">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <HeartHandshake className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="truncate">{targetProfile.relationshipStatus}</span>
                  </div>
                  {isMe && (
                    <span className="text-[11px] text-slate-400 shrink-0">
                      {PRIVACY_LABELS[targetProfile.privacyRelationship || 'followers']}
                    </span>
                  )}
                </div>
              )}
              {showLoc && (
                <div className="flex items-center justify-between gap-3 py-1">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <MapPin className="w-4 h-4 text-slate-400 shrink-0" />
                    <span className="truncate">{targetProfile.location}</span>
                  </div>
                  {isMe && (
                    <span className="text-[11px] text-slate-400 shrink-0">
                      {PRIVACY_LABELS[targetProfile.privacyLocation || 'public']}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Photos Grid */}
      {sectionTab === 'photos' && (
        <div className="bg-white rounded-2xl border border-slate-200/85 p-4 sm:p-5 shadow-2xs">
          <h2 className="font-display text-base font-bold text-slate-900 mb-3">Photos</h2>
          {photoPosts.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">No photos uploaded yet.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {photoPosts.map((post) => (
                <div
                  key={post.id}
                  className="aspect-square rounded-xl overflow-hidden bg-slate-100 border border-slate-100"
                >
                  {mediaErrorIds[post.id] ? (
                    <div className="w-full h-full flex items-center justify-center text-[11px] text-slate-400 p-2 text-center">
                      Photo unavailable
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        setLightboxPhoto({
                          url: post.mediaUrl,
                          caption: post.caption,
                        })
                      }
                      className="block w-full h-full cursor-pointer"
                    >
                      <img
                        src={post.mediaUrl}
                        alt={post.caption || 'Profile photo'}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setMediaErrorIds((prev) => ({ ...prev, [post.id]: true }))
                        }
                        className="w-full h-full object-cover"
                      />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Posts / Videos / Saved Feed */}
      {(sectionTab === 'posts' || sectionTab === 'videos' || sectionTab === 'saved') && (
        <div className="bg-white rounded-2xl border border-slate-200/85 p-4 sm:p-5 shadow-2xs">
          <h2 className="font-display text-base font-bold text-slate-900 mb-4">
            {sectionTab === 'saved'
              ? 'Saved Posts & Reels'
              : sectionTab === 'videos'
              ? isMe
                ? 'Your Video Reels'
                : `Reels by ${targetProfile.displayName}`
              : isMe
              ? 'Your Posts'
              : `Posts by ${targetProfile.displayName}`}
          </h2>
          {visibleFeedList.length === 0 ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              {sectionTab === 'saved'
                ? 'No saved posts or reels yet. Tap the bookmark icon on any post in your feed to save it here.'
                : sectionTab === 'videos'
                ? 'No video reels uploaded yet.'
                : 'No posts published yet.'}
            </p>
          ) : (
            <div className="space-y-4">
              {visibleFeedList.map((post) => {
                const userReaction = postReactions?.get(post.id) ?? (likedPostIds?.has(post.id) ? '❤️' : undefined);
                return (
                <div
                  key={post.id}
                  className="rounded-2xl border border-slate-200/75 overflow-hidden bg-slate-50/40"
                >
                  {post.mediaType === 'photo' && post.mediaUrl && (
                    mediaErrorIds[post.id] ? (
                      <div className="py-10 px-4 text-center text-xs text-slate-400">
                        Photo could not be displayed.
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxPhoto({
                            url: post.mediaUrl,
                            caption: post.caption,
                          })
                        }
                        className="block w-full bg-slate-100 cursor-pointer"
                      >
                        <img
                          src={post.mediaUrl}
                          alt={post.caption || `Photo by ${targetProfile.displayName}`}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setMediaErrorIds((prev) => ({ ...prev, [post.id]: true }))
                          }
                          className="w-full max-h-[420px] object-contain mx-auto"
                        />
                      </button>
                    )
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
                        variant="profile"
                        isMine={isMe}
                        onDeletePost={isMe && onDeletePost ? () => onDeletePost(post.id) : undefined}
                        onToggleMute={toggleMute}
                        onPlay={() => handleVideoPlay(post.id)}
                        onPause={() => handleVideoPause(post.id)}
                        onVolumeChange={() => handleVideoVolumeChange(post.id)}
                      />
                    </div>
                  )}
                  <div className="p-4">
                    {post.caption && (
                      <p className="text-sm text-slate-800 leading-relaxed mb-2.5">
                        {post.caption}
                      </p>
                    )}
                    <div className="flex items-center justify-between text-xs text-slate-500">
                      <div className="flex items-center gap-4">
                        <ReactionSummary
                          likesCount={post.likesCount}
                          reactionCounts={post.reactionCounts}
                          userReaction={userReaction}
                        />
                        <button
                          type="button"
                          onClick={() => onOpenComments(post.id, post.authorName)}
                          className="flex items-center gap-1 font-mono-num hover:text-slate-900 cursor-pointer"
                        >
                          <MessageCircle className="w-3.5 h-3.5" /> {post.commentsCount}
                        </button>
                      </div>
                      <span>{formatRelativeTime(post.createdAt)}</span>
                    </div>
                    {(onToggleReaction || onToggleLike || onToggleSavePost) && (
                      <div className="mt-2.5 pt-2 flex items-center gap-1 border-t border-slate-200/70">
                        {(onToggleReaction || onToggleLike) && (
                          <div className="flex-1 min-w-0">
                            <ReactionControl
                              userReaction={userReaction}
                              likesCount={post.likesCount}
                              onReact={(emoji) =>
                                onToggleReaction
                                  ? onToggleReaction(post.id, emoji)
                                  : onToggleLike?.(post.id)
                              }
                            />
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenComments(post.id, post.authorName)}
                          className="flex-1 min-w-0 min-h-[42px] rounded-xl flex items-center justify-center gap-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                          <MessageCircle className="w-4 h-4" />
                          <span>Comment</span>
                        </button>
                        {onToggleSavePost && (
                          <button
                            type="button"
                            onClick={() => void onToggleSavePost(post.id, post.category)}
                            aria-label={savedPostIds?.has(post.id) ? 'Remove bookmark' : 'Save post'}
                            className={`min-h-[42px] min-w-[42px] rounded-xl flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                              savedPostIds?.has(post.id)
                                ? 'text-emerald-700 bg-emerald-50 hover:bg-emerald-100'
                                : 'text-slate-500 hover:bg-slate-100'
                            }`}
                          >
                            <Bookmark
                              className={`w-4 h-4 ${savedPostIds?.has(post.id) ? 'fill-current' : ''}`}
                            />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Complete Edit Profile Modal */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center">
          <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl shadow-xl pb-safe max-h-[92dvh] flex flex-col">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between shrink-0">
              <h3 className="font-display text-lg font-bold text-slate-900">Edit Full Profile</h3>
              <button
                type="button"
                onClick={() => setEditing(false)}
                aria-label="Close editor"
                className="min-h-[44px] min-w-[44px] rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 space-y-4 overflow-y-auto">
              {/* Cover Photo */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Cover Photo
                </label>
                <div className="relative h-28 rounded-2xl overflow-hidden bg-slate-100 border border-slate-200">
                  {coverUrl ? (
                    <img
                      src={coverUrl}
                      alt="Cover preview"
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                      No cover photo selected
                    </div>
                  )}
                  <div className="absolute bottom-2 right-2 flex items-center gap-2">
                    {coverUrl && (
                      <button
                        type="button"
                        onClick={() => setCoverUrl('')}
                        className="min-h-[36px] px-3 rounded-xl bg-black/60 text-white text-xs font-semibold cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                    <label className="min-h-[36px] px-3 rounded-xl bg-white/90 hover:bg-white text-slate-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shadow-xs">
                      {uploadingCover ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <ImagePlus className="w-3.5 h-3.5" />
                      )}
                      <span>{uploadingCover ? 'Uploading...' : 'Change Cover'}</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleCoverFile}
                        className="sr-only"
                      />
                    </label>
                  </div>
                </div>
              </div>

              {/* Profile Photo */}
              <div className="flex items-center gap-4">
                <Avatar src={avatarUrl} name={displayName || 'JN'} size="lg" />
                <label className="min-h-[44px] px-4 rounded-xl bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 inline-flex items-center gap-2 cursor-pointer">
                  {uploadingAvatar ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Camera className="w-4 h-4" />
                  )}
                  <span>{uploadingAvatar ? 'Updating...' : 'Change Profile Picture'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarFile}
                    className="sr-only"
                  />
                </label>
              </div>

              {/* Full Name & Username */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={60}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Username (@handle)
                  </label>
                  <div className="relative">
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-sm">
                      @
                    </span>
                    <input
                      type="text"
                      required
                      maxLength={24}
                      value={handle}
                      onChange={(e) => void handleUsernameChange(e.target.value)}
                      className="w-full min-h-[44px] pl-7 pr-9 rounded-xl border border-slate-200 bg-slate-50 text-sm font-mono text-slate-900"
                    />
                    {checkingHandle && (
                      <Loader2 className="w-4 h-4 animate-spin text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                    )}
                    {!checkingHandle && handleAvailable === true && (
                      <Check className="w-4 h-4 text-emerald-600 absolute right-3 top-1/2 -translate-y-1/2" />
                    )}
                  </div>
                  {handleAvailable === false && (
                    <p className="text-[11px] text-rose-600 mt-1">Username already taken.</p>
                  )}
                </div>
              </div>

              {/* Bio with Privacy */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700">Bio / About Me</label>
                  <PrivacySelect value={privacyBio} onChange={setPrivacyBio} />
                </div>
                <textarea
                  rows={2}
                  maxLength={240}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Tell people about yourself..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900 resize-none"
                />
              </div>

              {/* Work / Occupation with Privacy */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    Work / Occupation (Optional)
                  </label>
                  <PrivacySelect value={privacyWork} onChange={setPrivacyWork} />
                </div>
                <input
                  type="text"
                  maxLength={80}
                  value={work}
                  onChange={(e) => setWork(e.target.value)}
                  placeholder="e.g. Product Designer at PayFlow"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900"
                />
              </div>

              {/* College / School with Privacy */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    College / School (Optional)
                  </label>
                  <PrivacySelect value={privacySchool} onChange={setPrivacySchool} />
                </div>
                <input
                  type="text"
                  maxLength={80}
                  value={school}
                  onChange={(e) => setSchool(e.target.value)}
                  placeholder="e.g. University of Lagos"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900"
                />
              </div>

              {/* Relationship Status with Privacy */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700">
                    Relationship Status (Sensitive · Optional)
                  </label>
                  <PrivacySelect value={privacyRelationship} onChange={setPrivacyRelationship} />
                </div>
                <select
                  value={relationshipStatus}
                  onChange={(e) => setRelationshipStatus(e.target.value as RelationshipStatus)}
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900"
                >
                  <option value="">Prefer to leave blank</option>
                  {RELATIONSHIP_OPTIONS.filter(Boolean).map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              {/* Location with Privacy */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-slate-700">Location</label>
                  <PrivacySelect value={privacyLocation} onChange={setPrivacyLocation} />
                </div>
                <input
                  type="text"
                  maxLength={60}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="e.g. Lagos, Nigeria"
                  className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-900"
                />
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={saving || uploadingAvatar || uploadingCover || handleAvailable === false}
                className="w-full min-h-[48px] rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{saving ? 'Saving Profile...' : 'Save Profile'}</span>
              </button>
            </form>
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
            <p className="text-sm font-bold truncate">{targetProfile.displayName}</p>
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
              alt={lightboxPhoto.caption || targetProfile.displayName}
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

      {isMe && onCheckPageHandle && onCreatePage && (
        <PageEditorModal
          open={createPageOpen}
          currentUser={currentUser}
          onClose={() => setCreatePageOpen(false)}
          onCheckPageHandle={onCheckPageHandle}
          onSubmit={async (values) => {
            await onCreatePage(values);
            setSectionTab('pages');
          }}
        />
      )}
    </div>
  );
}

function PrivacySelect({
  value,
  onChange,
}: {
  value: PrivacyLevel;
  onChange: (next: PrivacyLevel) => void;
}) {
  return (
    <label className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-500">
      <Lock className="w-3 h-3" />
      <select
        value={value}
        onChange={(e) => onChange(e.target.value as PrivacyLevel)}
        className="bg-transparent text-slate-700 font-semibold focus:outline-none cursor-pointer"
      >
        <option value="public">Public</option>
        <option value="followers">Followers</option>
        <option value="only_me">Only Me</option>
      </select>
    </label>
  );
}
