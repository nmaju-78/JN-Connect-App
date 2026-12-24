import React, { useMemo, useState } from 'react';
import {
  Compass,
  Flame,
  Hash,
  Loader2,
  MapPin,
  Plus,
  Scissors,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import type { CommunityChallenge, Page, Post, PostSpraySummary, PublicProfile } from '../types';
import { Avatar } from './Avatar';
import { extractHashtags } from './RichCaption';

interface ExploreViewProps {
  currentUser: PublicProfile;
  posts: Post[];
  profiles: PublicProfile[];
  pages: Page[];
  challenges: CommunityChallenge[];
  sprayByPost: Record<string, PostSpraySummary>;
  busy: boolean;
  onJoinChallenge: (challengeId: string) => Promise<void>;
  onCreateChallenge: (input: {
    tag: string;
    title: string;
    description: string;
    rewardLabel: string;
  }) => Promise<CommunityChallenge>;
  onPostToChallenge: (tag: string) => void;
  onStartDuet: (post: Post, mode: 'duet' | 'stitch') => void;
  onViewProfile: (target: PublicProfile) => void;
  onOpenPages: (pageId?: string) => void;
}

export function ExploreView({
  currentUser,
  posts,
  profiles,
  pages,
  challenges,
  sprayByPost,
  busy,
  onJoinChallenge,
  onCreateChallenge,
  onPostToChallenge,
  onStartDuet,
  onViewProfile,
  onOpenPages,
}: ExploreViewProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [tag, setTag] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [rewardLabel, setRewardLabel] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const trendingTags = useMemo(() => {
    const counts = new Map<string, number>();
    posts.forEach((p) => {
      extractHashtags(`${p.caption || ''} ${p.repostCaption || ''}`).forEach((t) => {
        counts.set(t, (counts.get(t) || 0) + 1);
      });
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 12)
      .map(([name, count]) => ({ name, count }));
  }, [posts]);

  const topSprayedPosts = useMemo(() => {
    return posts
      .map((p) => ({ post: p, summary: sprayByPost[p.id] }))
      .filter((item) => item.summary && item.summary.totalNgn > 0)
      .sort((a, b) => (b.summary?.totalNgn || 0) - (a.summary?.totalNgn || 0))
      .slice(0, 5);
  }, [posts, sprayByPost]);

  const duetReels = useMemo(
    () => posts.filter((p) => p.mediaType === 'video' && Boolean(p.mediaUrl)).slice(0, 6),
    [posts]
  );

  const nearYouProfiles = useMemo(() => {
    const myLoc = (currentUser.location || '').trim().toLowerCase();
    const cityToken = myLoc.split(',')[0]?.trim();
    const others = profiles.filter((p) => p.uid !== currentUser.uid);
    if (!cityToken) return others.slice(0, 6);
    const matched = others.filter((p) => (p.location || '').toLowerCase().includes(cityToken));
    return matched.length > 0 ? matched.slice(0, 6) : others.slice(0, 6);
  }, [profiles, currentUser]);

  const handleLaunchChallenge = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    const cleanTag = tag.trim().replace(/^#/, '');
    if (cleanTag.length < 2 || title.trim().length < 3) {
      setLocalError('Provide a hashtag and challenge title.');
      return;
    }
    try {
      await onCreateChallenge({
        tag: `#${cleanTag}`,
        title: title.trim(),
        description: description.trim() || `Post your best entry using #${cleanTag}!`,
        rewardLabel: rewardLabel.trim() || 'Featured badge & XP',
      });
      setTag('');
      setTitle('');
      setDescription('');
      setRewardLabel('');
      setShowCreate(false);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not launch challenge.');
    }
  };

  return (
    <div className="space-y-4 pb-24 lg:pb-10">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200/85 p-4 sm:p-5 flex items-center justify-between gap-3 shadow-2xs">
        <div className="min-w-0">
          <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
            <Compass className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>Explore &amp; Challenges</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Trending tags, remixable reels, top sprayed creators, and nearby voices
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((prev) => !prev)}
          className="min-h-[42px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
        >
          {showCreate ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
          <span>{showCreate ? 'Close' : 'New Challenge'}</span>
        </button>
      </div>

      {/* Create Challenge Form */}
      {showCreate && (
        <form
          onSubmit={handleLaunchChallenge}
          className="bg-white rounded-2xl border border-emerald-200 p-4 space-y-3 shadow-2xs"
        >
          <p className="font-display text-sm font-bold text-slate-900">Launch a Community Challenge</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="text"
              maxLength={28}
              value={tag}
              onChange={(e) => setTag(e.target.value)}
              placeholder="#NaijaStreetFood"
              className="min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-emerald-600"
            />
            <input
              type="text"
              maxLength={60}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Challenge Title"
              className="min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-emerald-600"
            />
          </div>
          <input
            type="text"
            maxLength={140}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe how to enter..."
            className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-emerald-600"
          />
          <input
            type="text"
            maxLength={50}
            value={rewardLabel}
            onChange={(e) => setRewardLabel(e.target.value)}
            placeholder="Reward (e.g. Top entry gets sprayed!)"
            className="w-full min-h-[42px] px-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-emerald-600"
          />
          {localError && <p className="text-xs text-rose-600">{localError}</p>}
          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[44px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
          >
            {busy && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>Publish Challenge</span>
          </button>
        </form>
      )}

      {/* Active Challenges */}
      <div className="bg-white rounded-2xl border border-slate-200/85 p-4 sm:p-5 space-y-3 shadow-2xs">
        <h2 className="font-display text-sm font-bold text-slate-900 flex items-center gap-1.5">
          <Flame className="w-4 h-4 text-rose-500" />
          <span>Community Challenges</span>
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {challenges.map((chg) => {
            const joined = chg.participantUids.includes(currentUser.uid);
            return (
              <div
                key={chg.id}
                className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-emerald-700">{chg.tag}</span>
                    <span className="text-[11px] font-mono-num text-slate-500 inline-flex items-center gap-1">
                      <Users className="w-3 h-3" />
                      {chg.participantUids.length}
                    </span>
                  </div>
                  <p className="font-display text-sm font-bold text-slate-900">{chg.title}</p>
                  <p className="text-xs text-slate-600 leading-relaxed">{chg.description}</p>
                  <p className="text-[11px] font-semibold text-amber-700 pt-0.5">
                    {chg.rewardLabel}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy || joined}
                    onClick={() => void onJoinChallenge(chg.id)}
                    className={`flex-1 min-h-[38px] rounded-xl text-xs font-bold cursor-pointer transition-colors ${
                      joined
                        ? 'bg-emerald-100 text-emerald-800 cursor-default'
                        : 'bg-slate-900 hover:bg-slate-800 text-white'
                    }`}
                  >
                    {joined ? 'Joined' : 'Join'}
                  </button>
                  <button
                    type="button"
                    onClick={() => onPostToChallenge(chg.tag)}
                    className="flex-1 min-h-[38px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold cursor-pointer whitespace-nowrap"
                  >
                    Post Entry
                  </button>
                </div>
              </div>
            );
          })}
          {challenges.length === 0 && (
            <p className="text-xs text-slate-500 col-span-full py-4 text-center">
              No challenges yet — launch the first one!
            </p>
          )}
        </div>
      </div>

      {/* Trending Hashtags */}
      <div className="bg-white rounded-2xl border border-slate-200/85 p-4 sm:p-5 space-y-3 shadow-2xs">
        <h2 className="font-display text-sm font-bold text-slate-900 flex items-center gap-1.5">
          <Hash className="w-4 h-4 text-emerald-600" />
          <span>Trending Tags</span>
        </h2>
        <div className="flex flex-wrap gap-2">
          {trendingTags.length > 0 ? (
            trendingTags.map((t) => (
              <button
                key={t.name}
                type="button"
                onClick={() => onPostToChallenge(t.name)}
                className="min-h-[36px] px-3.5 rounded-xl bg-slate-100 hover:bg-emerald-50 hover:text-emerald-800 text-xs font-semibold text-slate-800 cursor-pointer transition-colors"
              >
                {t.name} <span className="font-mono-num opacity-65">({t.count})</span>
              </button>
            ))
          ) : (
            <p className="text-xs text-slate-500">Use #hashtags in posts to start trending topics.</p>
          )}
        </div>
      </div>

      {/* Remixable Reels (Duet / Stitch) */}
      {duetReels.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/85 p-4 sm:p-5 space-y-3 shadow-2xs">
          <h2 className="font-display text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <Scissors className="w-4 h-4 text-emerald-600" />
            <span>Duet &amp; Stitch Reels</span>
          </h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {duetReels.map((reel) => (
              <div
                key={reel.id}
                className="rounded-2xl overflow-hidden bg-slate-950 relative aspect-[9/14] group"
              >
                <video
                  src={reel.mediaUrl}
                  muted
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover opacity-90"
                />
                <div className="absolute inset-x-0 bottom-0 p-2.5 bg-gradient-to-t from-black/90 via-black/45 to-transparent text-white space-y-1.5">
                  <p className="text-[11px] font-bold truncate">@{reel.authorHandle}</p>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => onStartDuet(reel, 'duet')}
                      className="min-h-[30px] rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold cursor-pointer"
                    >
                      Duet
                    </button>
                    <button
                      type="button"
                      onClick={() => onStartDuet(reel, 'stitch')}
                      className="min-h-[30px] rounded-lg bg-white/20 hover:bg-white/30 text-white text-[10px] font-bold cursor-pointer"
                    >
                      Stitch
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Top Sprayed Posts */}
      {topSprayedPosts.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200/85 p-4 sm:p-5 space-y-2.5 shadow-2xs">
          <h2 className="font-display text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-amber-500" />
            <span>Most Sprayed Creators</span>
          </h2>
          {topSprayedPosts.map(({ post, summary }) => (
            <div
              key={post.id}
              className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-amber-50/70 border border-amber-200/70"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar src={post.authorAvatar} name={post.authorName} size="sm" />
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 truncate">{post.authorName}</p>
                  <p className="text-[11px] text-slate-600 truncate">{post.caption || post.category}</p>
                </div>
              </div>
              <span className="font-mono-num text-xs font-bold text-amber-800 shrink-0">
                ₦{(summary?.totalNgn || 0).toLocaleString()}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Near You Creators & Pages */}
      <div className="bg-white rounded-2xl border border-slate-200/85 p-4 sm:p-5 space-y-3 shadow-2xs">
        <h2 className="font-display text-sm font-bold text-slate-900 flex items-center gap-1.5">
          <MapPin className="w-4 h-4 text-emerald-600" />
          <span>Near You</span>
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {nearYouProfiles.map((p) => (
            <button
              key={p.uid}
              type="button"
              onClick={() => onViewProfile(p)}
              className="p-3 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-200/80 flex items-center gap-3 text-left cursor-pointer"
            >
              <Avatar src={p.avatarUrl} name={p.displayName} size="md" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-slate-900 truncate">{p.displayName}</p>
                <p className="text-[11px] text-slate-500 truncate">
                  @{p.handle}{p.location ? ` · ${p.location}` : ''}
                </p>
              </div>
            </button>
          ))}
          {pages.slice(0, 2).map((pg) => (
            <button
              key={pg.id}
              type="button"
              onClick={() => onOpenPages(pg.id)}
              className="p-3 rounded-xl bg-emerald-50/60 hover:bg-emerald-50 border border-emerald-200/80 flex items-center gap-3 text-left cursor-pointer"
            >
              <Avatar src={pg.avatarUrl} name={pg.name} size="md" />
              <div className="min-w-0">
                <p className="text-xs font-bold text-emerald-950 truncate">{pg.name}</p>
                <p className="text-[11px] text-emerald-700 truncate">Page · {pg.category}</p>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
