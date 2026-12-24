import { useCallback, useEffect, useMemo, useState } from 'react';
import type { User } from 'firebase/auth';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDocs,
  getDocsFromCache,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { db, isFirestoreQuotaError } from '../firebase';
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

    let cancelled = false;

    const notifsQ = query(
      collection(db, 'notifications'),
      where('targetUid', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(25)
    );
    const unsubNotifs = onSnapshot(
      notifsQ,
      (snap) => {
        setNotifications(snap.docs.map((d) => d.data() as import('../types').AppNotification));
      },
      (err) => {
        if (isFirestoreQuotaError(err)) {
          void getDocsFromCache(notifsQ)
            .then((cached) => {
              if (!cancelled && !cached.empty) {
                setNotifications(cached.docs.map((d) => d.data() as import('../types').AppNotification));
              }
            })
            .catch(() => undefined);
        }
      }
    );

    const groupsQ = query(
      collection(db, 'groupChats'),
      where('memberUids', 'array-contains', uid),
      limit(100)
    );
    const sortGroups = (docs: GroupChat[]) =>
      docs.sort((a, b) => {
        const am = a.updatedAt?.toMillis?.() ?? 0;
        const bm = b.updatedAt?.toMillis?.() ?? 0;
        return bm - am;
      });
    const unsubGroups = onSnapshot(
      groupsQ,
      (snap) => {
        setGroupChats(sortGroups(snap.docs.map((d) => d.data() as GroupChat)));
      },
      (err) => {
        if (isFirestoreQuotaError(err)) {
          void getDocsFromCache(groupsQ)
            .then((cached) => {
              if (!cancelled && !cached.empty) {
                setGroupChats(sortGroups(cached.docs.map((d) => d.data() as GroupChat)));
              }
            })
            .catch(() => undefined);
        }
      }
    );

    const savedQ = query(collection(db, 'savedPosts'), where('uid', '==', uid), limit(40));
    void getDocs(savedQ)
      .then((snap) => {
        if (!cancelled) setSavedPosts(snap.docs.map((d) => d.data() as SavedPost));
      })
      .catch((err) => {
        if (isFirestoreQuotaError(err)) {
          void getDocsFromCache(savedQ)
            .then((cached) => {
              if (!cancelled && !cached.empty) setSavedPosts(cached.docs.map((d) => d.data() as SavedPost));
            })
            .catch(() => undefined);
        }
      });

    const callsQ = query(
      collection(db, 'callLogs'),
      where('participantUids', 'array-contains', uid),
      orderBy('createdAt', 'desc'),
      limit(25)
    );
    void getDocs(callsQ)
      .then((snap) => {
        if (!cancelled) setCallLogs(snap.docs.map((d) => d.data() as CallLogEntry));
      })
      .catch((err) => {
        if (isFirestoreQuotaError(err)) {
          void getDocsFromCache(callsQ)
            .then((cached) => {
              if (!cancelled && !cached.empty) setCallLogs(cached.docs.map((d) => d.data() as CallLogEntry));
            })
            .catch(() => undefined);
        }
      });

    return () => {
      cancelled = true;
      unsubNotifs();
      unsubGroups();
    };
  }, [uid]);

  useEffect(() => {
    if (!uid || !activeGroupId) {
      setGroupMessages([]);
      return;
    }
    let cancelled = false;
    const gMsgQ = query(
      collection(db, 'groupChats', activeGroupId, 'messages'),
      where('memberUids', 'array-contains', uid),
      limit(100)
    );
    const sortMsgs = (docs: GroupMessage[]) =>
      docs.sort((a, b) => {
        const am = a.createdAt?.toMillis?.() ?? 0;
        const bm = b.createdAt?.toMillis?.() ?? 0;
        return am - bm;
      });
    const unsub = onSnapshot(
      gMsgQ,
      (snap) => {
        setGroupMessages(sortMsgs(snap.docs.map((d) => d.data() as GroupMessage)));
      },
      (err) => {
        if (isFirestoreQuotaError(err)) {
          void getDocsFromCache(gMsgQ)
            .then((cached) => {
              if (!cancelled && !cached.empty) {
                setGroupMessages(sortMsgs(cached.docs.map((d) => d.data() as GroupMessage)));
              }
            })
            .catch(() => undefined);
        }
      }
    );
    return () => {
      cancelled = true;
      unsub();
    };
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
        setSavedPosts((prev) => prev.filter((s) => s.postId !== postId));
        return false;
      }
      await setDoc(ref, {
        id: saveId,
        uid,
        postId,
        category,
        createdAt: serverTimestamp(),
      });
      setSavedPosts((prev) => [
        { id: saveId, uid, postId, category, createdAt: Timestamp.now() } as SavedPost,
        ...prev.filter((s) => s.postId !== postId),
      ]);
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
      const entryFields = {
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
      };
      try {
        await setDoc(doc(db, 'callLogs', safeId), {
          ...entryFields,
          createdAt: serverTimestamp(),
        });
        setCallLogs((prev) => [
          { ...entryFields, createdAt: Timestamp.now() } as CallLogEntry,
          ...prev.filter((c) => c.id !== safeId),
        ]);
      } catch {
        // Non-blocking call log write
      }
    },
    [uid]
  );

  const deleteCallLog = useCallback(async (callId: string) => {
    try {
      await deleteDoc(doc(db, 'callLogs', callId));
      setCallLogs((prev) => prev.filter((c) => c.id !== callId));
    } catch {
      // ignore
    }
  }, []);

  const createGroupChat = useCallback(
    async (input: { name: string; description: string; memberUids: string[] }) => {
      if (!profile) throw new Error('Sign in first.');
      const cleanName = input.name.trim().slice(0, 60);
      if (cleanName.length < 2) {
        throw new Error('Enter a group name (at least 2 characters).');
      }
      const groupId = makeId('grp');
      const uniqueMembers = Array.from(
        new Set([profile.uid, ...input.memberUids.filter((u) => typeof u === 'string' && u.trim())])
      );
      const createdMsg = `${profile.displayName} created this group`;
      const payload = {
        id: groupId,
        name: cleanName,
        description: input.description.trim().slice(0, 200),
        avatarUrl: '',
        creatorUid: profile.uid,
        memberUids: uniqueMembers,
        lastMessage: createdMsg,
        lastSenderUid: profile.uid,
        lastSenderName: profile.displayName.slice(0, 60),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      try {
        await setDoc(doc(db, 'groupChats', groupId), payload);
      } catch (err) {
        if (isFirestoreQuotaError(err)) {
          throw new Error('Database daily limit reached. Please try again after quota resets.');
        }
        throw new Error(err instanceof Error ? err.message : 'Could not create group.');
      }

      const nowTs = Timestamp.now();
      setGroupChats((prev) => [
        {
          id: groupId,
          name: cleanName,
          description: input.description.trim().slice(0, 200),
          avatarUrl: '',
          creatorUid: profile.uid,
          memberUids: uniqueMembers,
          lastMessage: createdMsg,
          lastSenderUid: profile.uid,
          lastSenderName: profile.displayName.slice(0, 60),
          createdAt: nowTs,
          updatedAt: nowTs,
        },
        ...prev.filter((g) => g.id !== groupId),
      ]);

      await Promise.allSettled(
        uniqueMembers
          .filter((m) => m !== profile.uid)
          .map((m) =>
            createNotification({
              targetUid: m,
              type: 'group',
              title: `Added to ${cleanName}`,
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
      const cleanText = text.trim().slice(0, 1000);
      const msgId = makeId('gmsg');
      const safeAvatar =
        profile.avatarUrl && !profile.avatarUrl.startsWith('data:') ? profile.avatarUrl : '';
      const nowTs = Timestamp.now();

      try {
        await setDoc(doc(db, 'groupChats', group.id, 'messages', msgId), {
          id: msgId,
          groupId: group.id,
          memberUids: group.memberUids,
          senderUid: profile.uid,
          senderName: profile.displayName.slice(0, 60),
          senderHandle: profile.handle.slice(0, 24),
          senderAvatar: safeAvatar,
          messageType: 'text',
          text: cleanText,
          createdAt: serverTimestamp(),
        });
      } catch (err) {
        if (isFirestoreQuotaError(err)) {
          throw new Error('Database daily limit reached. Try again after quota resets.');
        }
        throw new Error(err instanceof Error ? err.message : 'Could not send group message.');
      }

      setGroupMessages((prev) => [
        ...prev.filter((m) => m.id !== msgId),
        {
          id: msgId,
          groupId: group.id,
          memberUids: group.memberUids,
          senderUid: profile.uid,
          senderName: profile.displayName.slice(0, 60),
          senderHandle: profile.handle.slice(0, 24),
          senderAvatar: safeAvatar,
          messageType: 'text',
          text: cleanText,
          createdAt: nowTs,
        },
      ]);

      setGroupChats((prev) =>
        prev
          .map((g) =>
            g.id === group.id
              ? {
                  ...g,
                  lastMessage: cleanText.slice(0, 400),
                  lastSenderUid: profile.uid,
                  lastSenderName: profile.displayName.slice(0, 60),
                  updatedAt: nowTs,
                }
              : g
          )
          .sort((a, b) => (b.updatedAt?.toMillis?.() ?? 0) - (a.updatedAt?.toMillis?.() ?? 0))
      );

      await updateDoc(doc(db, 'groupChats', group.id), {
        lastMessage: cleanText.slice(0, 400),
        lastSenderUid: profile.uid,
        lastSenderName: profile.displayName.slice(0, 60),
        updatedAt: serverTimestamp(),
      }).catch(() => undefined);

      void Promise.allSettled(
        group.memberUids
          .filter((m) => m !== profile.uid)
          .slice(0, 25)
          .map((m) =>
            createNotification({
              targetUid: m,
              type: 'group',
              title: `${profile.displayName} in ${group.name}`,
              body: cleanText.slice(0, 120),
              targetTab: 'messages',
              targetRefId: group.id,
            })
          )
      );
    },
    [profile, createNotification]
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
      if (!profile || !group.memberUids.includes(profile.uid)) return;
      const next = Array.from(new Set([...group.memberUids, memberUid]));
      try {
        await updateDoc(doc(db, 'groupChats', group.id), {
          memberUids: next,
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        if (isFirestoreQuotaError(err)) {
          throw new Error('Database daily limit reached. Try again after quota resets.');
        }
        throw new Error(err instanceof Error ? err.message : 'Could not add member.');
      }
      setGroupChats((prev) =>
        prev.map((g) => (g.id === group.id ? { ...g, memberUids: next } : g))
      );
      void createNotification({
        targetUid: memberUid,
        type: 'group',
        title: `Added to ${group.name}`,
        body: `${profile.displayName} added you to the group.`,
        targetTab: 'messages',
        targetRefId: group.id,
      });
    },
    [profile, createNotification]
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
