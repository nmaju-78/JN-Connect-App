import React, { useMemo, useState } from 'react';
import {
  Bell,
  CheckCheck,
  Crown,
  Heart,
  MessageCircle,
  PhoneMissed,
  Trash2,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import type { AppNotification, AppNotificationType, AppTab } from '../types';
import { formatRelativeTime } from '../lib/validation';
import { Avatar } from './Avatar';

interface NotificationsViewProps {
  notifications: AppNotification[];
  unreadCount: number;
  onMarkRead: (notifId: string) => Promise<void>;
  onMarkAllRead: () => Promise<void>;
  onDeleteNotification: (notifId: string) => Promise<void>;
  onNavigateTab: (tab: AppTab, refId?: string) => void;
}

type FilterKey = 'all' | 'unread' | 'social' | 'messages' | 'wallet';

function getNotificationIcon(type: AppNotificationType) {
  switch (type) {
    case 'like':
      return <Heart className="w-3.5 h-3.5 text-rose-500" />;
    case 'comment':
      return <MessageCircle className="w-3.5 h-3.5 text-sky-600" />;
    case 'follow':
      return <UserPlus className="w-3.5 h-3.5 text-emerald-600" />;
    case 'message':
      return <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />;
    case 'call':
      return <PhoneMissed className="w-3.5 h-3.5 text-rose-600" />;
    case 'wallet':
      return <Wallet className="w-3.5 h-3.5 text-amber-600" />;
    case 'group':
      return <Users className="w-3.5 h-3.5 text-indigo-600" />;
    case 'pro':
      return <Crown className="w-3.5 h-3.5 text-amber-500" />;
    default:
      return <Bell className="w-3.5 h-3.5 text-slate-600" />;
  }
}

export function NotificationsView({
  notifications,
  unreadCount,
  onMarkRead,
  onMarkAllRead,
  onDeleteNotification,
  onNavigateTab,
}: NotificationsViewProps) {
  const [filter, setFilter] = useState<FilterKey>('all');
  const [busyAll, setBusyAll] = useState(false);

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      if (filter === 'unread') return !n.isRead;
      if (filter === 'social') return n.type === 'like' || n.type === 'comment' || n.type === 'follow';
      if (filter === 'messages') return n.type === 'message' || n.type === 'call' || n.type === 'group';
      if (filter === 'wallet') return n.type === 'wallet' || n.type === 'pro';
      return true;
    });
  }, [notifications, filter]);

  const handleMarkAll = async () => {
    if (unreadCount === 0) return;
    setBusyAll(true);
    try {
      await onMarkAllRead();
    } finally {
      setBusyAll(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto px-3 sm:px-4 py-4 pb-24">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <Bell className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h1 className="font-display text-lg font-extrabold text-slate-900 truncate">
                Notifications
              </h1>
              <p className="text-xs text-slate-500">
                {unreadCount > 0 ? `${unreadCount} unread alert${unreadCount === 1 ? '' : 's'}` : 'You are all caught up'}
              </p>
            </div>
          </div>

          {unreadCount > 0 && (
            <button
              type="button"
              onClick={handleMarkAll}
              disabled={busyAll}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-emerald-50 text-emerald-700 hover:bg-emerald-100 transition-colors cursor-pointer shrink-0 disabled:opacity-60"
            >
              <CheckCheck className="w-4 h-4" />
              <span>Mark all read</span>
            </button>
          )}
        </div>

        <div className="px-4 py-2.5 border-b border-slate-100 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {([
            ['all', 'All'],
            ['unread', `Unread (${unreadCount})`],
            ['social', 'Likes & Follows'],
            ['messages', 'Chats & Calls'],
            ['wallet', 'Wallet & Pro'],
          ] as Array<[FilterKey, string]>).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                filter === key
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {filtered.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
              <Bell className="w-6 h-6" />
            </div>
            <p className="text-sm font-semibold text-slate-700">No notifications here yet</p>
            <p className="text-xs text-slate-500 mt-1">
              Likes, comments, new followers, messages, calls, and wallet alerts will appear here.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filtered.map((notif) => (
              <li
                key={notif.id}
                className={`flex items-start gap-3 p-4 transition-colors ${
                  notif.isRead ? 'bg-white hover:bg-slate-50' : 'bg-emerald-50/45 hover:bg-emerald-50/75'
                }`}
              >
                <button
                  type="button"
                  onClick={() => {
                    if (!notif.isRead) void onMarkRead(notif.id);
                    onNavigateTab(notif.targetTab, notif.targetRefId);
                  }}
                  className="flex-1 flex items-start gap-3 text-left min-w-0 cursor-pointer"
                >
                  <div className="relative shrink-0">
                    <Avatar src={notif.actorAvatar} name={notif.actorName} size="md" />
                    <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-white shadow-sm ring-1 ring-slate-200 flex items-center justify-center">
                      {getNotificationIcon(notif.type)}
                    </span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900 truncate">{notif.title}</p>
                      {!notif.isRead && <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0" />}
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5 line-clamp-2">{notif.body}</p>
                    <p className="text-[11px] text-slate-400 mt-1">
                      {formatRelativeTime(notif.createdAt)}
                    </p>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => void onDeleteNotification(notif.id)}
                  aria-label="Delete notification"
                  className="p-2 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
