import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import type {
  AppNotificationType,
  AppTab,
  CallLogEntry,
  CallLogStatus,
  GroupChat,
  GroupMessage,
  PostCategory,
  PublicProfile,
  SavedPost,
} from '../types';

function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function useExtraFeatures(user: User | null, profile: PublicProfile | null) {
  const [notifications, setNotifications] = useState<import('../types').AppNotification[]>([]);
  const [savedPosts, setSavedPosts] = useState<SavedPost[]>([]);
  const [callLogs, setCallLogs] = useState<CallLogEntry[]>([]);
  const [groupChats, setGroupChats] = useState<GroupChat[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [groupMessages, setGroupMessages] = useState<GroupMessage[]>([]);

  const uid = user?.uid || '';

  useEffect(() => {
    if (!uid) {
      setNotifications([]);
      setSavedPosts([]);
      setCallLogs([]);
      setGroupChats([]);
      setGroupMessages([]);
      return;
    }

    const unsubNotifs = onSnapshot(
      query(
        collection(db, 'notifications'),
        where('targetUid', '==', uid),
        orderBy('createdAt', 'desc'),
        limit(60)
      ),
      (snap) => {
        setNotifications(snap.docs.map((d) => d.data() as import('../types').AppNotification));
      },
      () => undefined
    );

    const unsubSaved = onSnapshot(
      query(collection(db, 'savedPosts'), where('uid', '==', uid), limit(100)),
      (snap) => {
        setSavedPosts(snap.docs.map((d) => d.data() as SavedPost));
      },
      () => undefined
    );

    const unsubCalls = onSnapshot(
      query(
        collection(db, 'callLogs'),
        where('participantUids', 'array-contains', uid),
        orderBy('createdAt', 'desc'),
        limit(50)
      ),
      (snap) => {
        setCallLogs(snap.docs.map((d) => d.data() as CallLogEntry));
      },
      () => undefined
    );

    const unsubGroups = onSnapshot(
      query(
        collection(db, 'groupChats'),
        where('memberUids', 'array-contains', uid),
        orderBy('updatedAt', 'desc'),
        limit(30)
      ),
      (snap) => {
        setGroupChats(snap.docs.map((d) => d.data() as GroupChat));
      },
      () => undefined
    );

    return () => {
      unsubNotifs();
      unsubSaved();
      unsubCalls();
      unsubGroups();
    };
  }, [uid]);

  useEffect(() => {
    if (!uid || !activeGroupId) {
      setGroupMessages([]);
      return;
    }
    const unsub = onSnapshot(
      query(
        collection(db, 'groupChats', activeGroupId, 'messages'),
        where('memberUids', 'array-contains', uid),
        orderBy('createdAt', 'asc'),
        limit(120)
      ),
      (snap) => {
        setGroupMessages(snap.docs.map((d) => d.data() as GroupMessage));
      },
      () => undefined
    );
    return unsub;
  }, [uid, activeGroupId]);

  const savedPostIds = useMemo(() => new Set(savedPosts.map((s) => s.postId)), [savedPosts]);
  const unreadNotifCount = useMemo(
    () => notifications.filter((n) => !n.isRead).length,
    [notifications]
  );
  const missedCallsCount = useMemo(
    () => callLogs.filter((c) => c.calleeUid === uid && (c.status === 'missed' || c.status === 'unavailable')).length,
    [callLogs, uid]
  );

  const createNotification = useCallback(
    async (input: {
      targetUid: string;
      type: AppNotificationType;
      title: string;
      body: string;
      targetTab: AppTab;
      targetRefId?: string;
    }) => {
      if (!profile || !input.targetUid || input.targetUid === profile.uid) return;
      const id = makeId('ntf');
      try {
        await setDoc(doc(db, 'notifications', id), {
          id,
          targetUid: input.targetUid,
          actorUid: profile.uid,
          actorName: profile.displayName.slice(0, 60),
          actorHandle: profile.handle.slice(0, 24),
          actorAvatar: profile.avatarUrl && !profile.avatarUrl.startsWith('data:') ? profile.avatarUrl : '',
          type: input.type,
          title: input.title.slice(0, 100),
          body: input.body.slice(0, 240),
          targetTab: input.targetTab,
          ...(input.targetRefId ? { targetRefId: input.targetRefId.slice(0, 128) } : {}),
          isRead: false,
          createdAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking notification write
      }
    },
    [profile]
  );

  const markNotificationRead = useCallback(async (notifId: string) => {
    try {
      await updateDoc(doc(db, 'notifications', notifId), { isRead: true });
    } catch {
      // ignore
    }
  }, []);

  const markAllNotificationsRead = useCallback(async () => {
    const unread = notifications.filter((n) => !n.isRead);
    await Promise.allSettled(
      unread.map((n) => updateDoc(doc(db, 'notifications', n.id), { isRead: true }))
    );
  }, [notifications]);

  const deleteNotification = useCallback(async (notifId: string) => {
    try {
      await deleteDoc(doc(db, 'notifications', notifId));
    } catch {
      // ignore
    }
  }, []);

  const toggleSavePost = useCallback(
    async (postId: string, category: PostCategory = 'Moment') => {
      if (!uid) return false;
      const saveId = `${uid}_${postId}`;
      const ref = doc(db, 'savedPosts', saveId);
      if (savedPostIds.has(postId)) {
        await deleteDoc(ref);
        return false;
      }
      await setDoc(ref, {
        id: saveId,
        uid,
        postId,
        category,
        createdAt: serverTimestamp(),
      });
      return true;
    },
    [uid, savedPostIds]
  );

  const recordCallLog = useCallback(
    async (input: {
      callId: string;
      caller: PublicProfile;
      callee: PublicProfile;
      mode: 'audio' | 'video';
      status: CallLogStatus;
      durationSec: number;
    }) => {
      if (!uid || !input.callId || input.caller.uid === input.callee.uid) return;
      const safeId = input.callId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 100);
      try {
        await setDoc(doc(db, 'callLogs', safeId), {
          id: safeId,
          participantUids: [input.caller.uid, input.callee.uid],
          callerUid: input.caller.uid,
          calleeUid: input.callee.uid,
          callerName: input.caller.displayName.slice(0, 60),
          callerHandle: input.caller.handle.slice(0, 24),
          callerAvatar:
            input.caller.avatarUrl && !input.caller.avatarUrl.startsWith('data:')
              ? input.caller.avatarUrl
              : '',
          calleeName: input.callee.displayName.slice(0, 60),
          calleeHandle: input.callee.handle.slice(0, 24),
          calleeAvatar:
            input.callee.avatarUrl && !input.callee.avatarUrl.startsWith('data:')
              ? input.callee.avatarUrl
              : '',
          mode: input.mode,
          status: input.status,
          durationSec: Math.max(0, Math.min(86400, Math.round(input.durationSec))),
          createdAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking call log write
      }
    },
    [uid]
  );

  const deleteCallLog = useCallback(async (callId: string) => {
    try {
      await deleteDoc(doc(db, 'callLogs', callId));
    } catch {
      // ignore
    }
  }, []);

  const createGroupChat = useCallback(
    async (input: { name: string; description: string; memberUids: string[] }) => {
      if (!profile) throw new Error('Sign in first.');
      const groupId = makeId('grp');
      const uniqueMembers = Array.from(new Set([profile.uid, ...input.memberUids])).slice(0, 50);
      if (uniqueMembers.length < 2) {
        throw new Error('Add at least one friend to create a group.');
      }
      await setDoc(doc(db, 'groupChats', groupId), {
        id: groupId,
        name: input.name.trim().slice(0, 60),
        description: input.description.trim().slice(0, 200),
        avatarUrl: '',
        creatorUid: profile.uid,
        memberUids: uniqueMembers,
        lastMessage: `${profile.displayName} created this group`,
        lastSenderUid: profile.uid,
        lastSenderName: profile.displayName.slice(0, 60),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await Promise.allSettled(
        uniqueMembers
          .filter((m) => m !== profile.uid)
          .map((m) =>
            createNotification({
              targetUid: m,
              type: 'group',
              title: `Added to ${input.name.trim()}`,
              body: `${profile.displayName} added you to a group chat.`,
              targetTab: 'messages',
              targetRefId: groupId,
            })
          )
      );
      setActiveGroupId(groupId);
      return groupId;
    },
    [profile, createNotification]
  );

  const sendGroupMessage = useCallback(
    async (group: GroupChat, text: string) => {
      if (!profile || !text.trim()) return;
      const msgId = makeId('gmsg');
      await setDoc(doc(db, 'groupChats', group.id, 'messages', msgId), {
        id: msgId,
        groupId: group.id,
        memberUids: group.memberUids,
        senderUid: profile.uid,
        senderName: profile.displayName.slice(0, 60),
        senderHandle: profile.handle.slice(0, 24),
        senderAvatar: profile.avatarUrl && !profile.avatarUrl.startsWith('data:') ? profile.avatarUrl : '',
        messageType: 'text',
        text: text.trim().slice(0, 1000),
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'groupChats', group.id), {
        lastMessage: text.trim().slice(0, 400),
        lastSenderUid: profile.uid,
        lastSenderName: profile.displayName.slice(0, 60),
        updatedAt: serverTimestamp(),
      });
    },
    [profile]
  );

  const createGroupPoll = useCallback(
    async (group: GroupChat, question: string, options: string[]) => {
      if (!profile) return;
      const cleanOpts = options.map((o) => o.trim()).filter(Boolean).slice(0, 6);
      if (!question.trim() || cleanOpts.length < 2) {
        throw new Error('Enter a poll question and at least 2 options.');
      }
      const msgId = makeId('gpoll');
      await setDoc(doc(db, 'groupChats', group.id, 'messages', msgId), {
        id: msgId,
        groupId: group.id,
        memberUids: group.memberUids,
        senderUid: profile.uid,
        senderName: profile.displayName.slice(0, 60),
        senderHandle: profile.handle.slice(0, 24),
        senderAvatar: profile.avatarUrl && !profile.avatarUrl.startsWith('data:') ? profile.avatarUrl : '',
        messageType: 'poll',
        text: `Poll: ${question.trim().slice(0, 160)}`,
        pollQuestion: question.trim().slice(0, 180),
        pollOptions: cleanOpts,
        pollVotes: {},
        createdAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'groupChats', group.id), {
        lastMessage: `Poll: ${question.trim().slice(0, 120)}`,
        lastSenderUid: profile.uid,
        lastSenderName: profile.displayName.slice(0, 60),
        updatedAt: serverTimestamp(),
      });
    },
    [profile]
  );

  const voteOnGroupPoll = useCallback(
    async (groupId: string, message: GroupMessage, optionIndex: number) => {
      if (!uid) return;
      const nextVotes = { ...(message.pollVotes || {}), [uid]: optionIndex };
      await updateDoc(doc(db, 'groupChats', groupId, 'messages', message.id), {
        pollVotes: nextVotes,
      });
    },
    [uid]
  );

  const addGroupMember = useCallback(
    async (group: GroupChat, memberUid: string) => {
      if (!profile || group.creatorUid !== profile.uid) return;
      const next = Array.from(new Set([...group.memberUids, memberUid])).slice(0, 50);
      await updateDoc(doc(db, 'groupChats', group.id), {
        memberUids: next,
        updatedAt: serverTimestamp(),
      });
      await addDoc(collection(db, 'notifications'), {
        id: makeId('ntf'),
        targetUid: memberUid,
        actorUid: profile.uid,
        actorName: profile.displayName.slice(0, 60),
        actorHandle: profile.handle.slice(0, 24),
        actorAvatar: profile.avatarUrl && !profile.avatarUrl.startsWith('data:') ? profile.avatarUrl : '',
        type: 'group',
        title: `Added to ${group.name}`,
        body: `${profile.displayName} added you to the group.`,
        targetTab: 'messages',
        targetRefId: group.id,
        isRead: false,
        createdAt: serverTimestamp(),
      }).catch(() => undefined);
    },
    [profile]
  );

  return {
    notifications,
    unreadNotifCount,
    savedPosts,
    savedPostIds,
    callLogs,
    missedCallsCount,
    groupChats,
    activeGroupId,
    setActiveGroupId,
    groupMessages,
    createNotification,
    markNotificationRead,
    markAllNotificationsRead,
    deleteNotification,
    toggleSavePost,
    recordCallLog,
    deleteCallLog,
    createGroupChat,
    sendGroupMessage,
    createGroupPoll,
    voteOnGroupPoll,
    addGroupMember,
  };
}
