import React, { useMemo, useState } from 'react';
import {
  MapPin,
  MessageCircle,
  Search,
  Send,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import type { PublicProfile } from '../types';
import { Avatar, formatPresenceStatus } from './Avatar';
import { ProBadge } from './ProBadge';

interface FindFriendsViewProps {
  currentUser: PublicProfile;
  profiles: PublicProfile[];
  followingIds: Set<string>;
  onlineUids?: Set<string>;
  lastSeenByUid?: Record<string, number>;
  proUids?: Set<string>;
  onToggleFollow: (target: PublicProfile) => Promise<void>;
  onOpenChat: (target: PublicProfile) => void;
  onOpenSendMoney: (target: PublicProfile) => void;
  onViewProfile: (target: PublicProfile) => void;
}

type FriendFilter = 'all' | 'suggested' | 'following' | 'pro';

export function FindFriendsView({
  currentUser,
  profiles,
  followingIds,
  onlineUids,
  lastSeenByUid,
  proUids,
  onToggleFollow,
  onOpenChat,
  onOpenSendMoney,
  onViewProfile,
}: FindFriendsViewProps) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FriendFilter>('all');
  const [pendingUid, setPendingUid] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const otherProfiles = useMemo(
    () => profiles.filter((p) => p.uid !== currentUser.uid),
    [profiles, currentUser.uid]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return otherProfiles
      .filter((p) => {
        if (filter === 'following' && !followingIds.has(p.uid)) return false;
        if (filter === 'suggested' && followingIds.has(p.uid)) return false;
        if (filter === 'pro' && !proUids?.has(p.uid)) return false;
        if (!q) return true;
        return (
          p.displayName.toLowerCase().includes(q) ||
          p.handle.toLowerCase().includes(q) ||
          (p.location || '').toLowerCase().includes(q) ||
          (p.bio || '').toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const aOnline = onlineUids?.has(a.uid) ? 1 : 0;
        const bOnline = onlineUids?.has(b.uid) ? 1 : 0;
        if (aOnline !== bOnline) return bOnline - aOnline;
        return (b.followersCount || 0) - (a.followersCount || 0);
      });
  }, [otherProfiles, query, filter, followingIds, proUids, onlineUids]);

  const handleFollowClick = async (target: PublicProfile) => {
    setActionError(null);
    setPendingUid(target.uid);
    try {
      await onToggleFollow(target);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Unable to update follow status. Please try again.'
      );
    } finally {
      setPendingUid(null);
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-3 sm:px-4 py-4 pb-24">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-100">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                <UserPlus className="w-5 h-5" />
              </div>
              <div>
                <h1 className="font-display text-lg font-extrabold text-slate-900">Add Friends</h1>
                <p className="text-xs text-slate-500">
                  Follow or unfollow people on JN CONNECT · Following {followingIds.size}
                </p>
              </div>
            </div>
          </div>

          {actionError && (
            <div className="mt-3 p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
              {actionError}
            </div>
          )}

          <div className="relative mt-4">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search by name, @handle, or city..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-100 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white transition-all"
            />
          </div>

          <div className="mt-3 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {([
              ['all', `All (${otherProfiles.length})`],
              ['suggested', `Add Friends (${otherProfiles.filter((p) => !followingIds.has(p.uid)).length})`],
              ['following', `Following (${followingIds.size})`],
              ['pro', 'Verified Pro'],
            ] as Array<[FriendFilter, string]>).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  filter === key
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
              <Users className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-slate-700">No people match your search</p>
            <p className="text-xs text-slate-500 mt-1">Try searching a different name or switch filters.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4">
            {filtered.map((person) => {
              const isFollowing = followingIds.has(person.uid);
              const presenceInfo = formatPresenceStatus(person.uid, onlineUids, lastSeenByUid);
              const isOnline = presenceInfo.isOnline;
              const busy = pendingUid === person.uid;

              return (
                <div
                  key={person.uid}
                  className="border border-slate-200 rounded-2xl p-4 flex flex-col gap-3 hover:border-emerald-200 hover:shadow-sm transition-all bg-white"
                >
                  <button
                    type="button"
                    onClick={() => onViewProfile(person)}
                    className="flex items-start gap-3 text-left cursor-pointer"
                  >
                    <Avatar
                      src={person.avatarUrl}
                      name={person.displayName}
                      size="lg"
                      presence={isOnline ? 'online' : 'offline'}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="font-display font-bold text-sm text-slate-900 truncate">
                          {person.displayName}
                        </p>
                        <ProBadge uid={person.uid} proUids={proUids} size="xs" />
                      </div>
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-slate-500">
                        <span className="truncate">@{person.handle}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-semibold ${
                            isOnline ? 'text-emerald-600' : 'text-slate-400'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              isOnline ? 'bg-emerald-500' : 'bg-slate-300'
                            }`}
                          />
                          <span>{presenceInfo.shortLabel}</span>
                        </span>
                      </div>
                      {person.location && (
                        <p className="text-[11px] text-slate-400 flex items-center gap-1 mt-0.5 truncate">
                          <MapPin className="w-3 h-3 shrink-0" />
                          <span>{person.location}</span>
                        </p>
                      )}
                    </div>
                  </button>

                  {person.bio && (
                    <p className="text-xs text-slate-600 line-clamp-2 min-h-[2rem]">{person.bio}</p>
                  )}

                  <div className="flex items-center gap-3 text-[11px] text-slate-500 font-mono-num">
                    <span>
                      <strong className="text-slate-800">{person.followersCount || 0}</strong> followers
                    </span>
                    <span>
                      <strong className="text-slate-800">{person.postsCount || 0}</strong> posts
                    </span>
                  </div>

                  <div className="flex items-center gap-2 mt-auto pt-1">
                    {isFollowing ? (
                      <div className="flex-1 flex items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 px-1.5">
                          <UserCheck className="w-3.5 h-3.5 shrink-0" />
                          <span>Following</span>
                        </span>
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleFollowClick(person)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-xl text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-rose-50 hover:text-rose-700 transition-all cursor-pointer disabled:opacity-60"
                        >
                          <UserMinus className="w-3.5 h-3.5 shrink-0" />
                          <span>{busy ? 'Updating...' : 'Unfollow'}</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleFollowClick(person)}
                        className="flex-1 inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3 rounded-xl text-xs font-semibold bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm transition-all cursor-pointer disabled:opacity-60"
                      >
                        <UserPlus className="w-3.5 h-3.5 shrink-0" />
                        <span>{busy ? 'Following...' : 'Follow'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenChat(person)}
                      aria-label={`Message ${person.displayName}`}
                      title="Message"
                      className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-100 text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <MessageCircle className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenSendMoney(person)}
                      aria-label={`Send money to ${person.displayName}`}
                      title="Send Naira"
                      className="min-h-[38px] min-w-[38px] rounded-xl bg-slate-100 text-slate-700 hover:bg-amber-50 hover:text-amber-700 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
