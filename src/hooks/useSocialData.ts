import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, isFirestoreQuotaError, OperationType } from '../firebase';
import { deleteUploadedMedia } from '../lib/media';
import { sendBackgroundPush } from '../lib/pushNotifications';
import {
  POST_REACTIONS,
  deriveAccountNumber,
  formatCurrency,
  getLiveEligibility,
  hashPhoneLookupKey,
  sanitizeHandle,
  validateAmount,
  validateAudioUrl,
  validateCaption,
  validateHandle,
  validatePageName,
  validateWebsite,
  VALIDATION,
} from '../lib/validation';
import type {
  BlockedUser,
  Conversation,
  DirectMessage,
  DirectMessageType,
  FollowRelation,
  LiveBroadcastSource,
  LiveComment,
  LiveLayoutMode,
  LiveStream,
  LiveTopic,
  MediaType,
  MusicSource,
  Page,
  PageCategory,
  PageFollow,
  PaymentDirectoryEntry,
  Post,
  PostCategory,
  PostComment,
  PostReaction,
  PublicProfile,
  Story,
  StoryGradient,
  StoryMediaType,
  StoryReaction,
  StoryView,
  SupportCategory,
  TransactionType,
  UserSettings,
  Wallet,
  WalletTransaction,
} from '../types';

function sortByTimestampDesc<T extends { createdAt?: { toMillis?: () => number }; updatedAt?: { toMillis?: () => number } }>(
  items: T[],
  field: 'createdAt' | 'updatedAt' = 'createdAt'
): T[] {
  return [...items].sort((a, b) => {
    const aMs = a[field]?.toMillis?.() ?? Date.now();
    const bMs = b[field]?.toMillis?.() ?? Date.now();
    return bMs - aMs;
  });
}

function sortByTimestampAsc<T extends { createdAt?: { toMillis?: () => number } }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const aMs = a.createdAt?.toMillis?.() ?? Date.now();
    const bMs = b.createdAt?.toMillis?.() ?? Date.now();
    return aMs - bMs;
  });
}

export function getConversationId(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('_');
}

export interface WalletProcessInput {
  idempotencyKey: string;
  type: Exclude<TransactionType, 'bill_pay' | 'topup'>;
  amount: number;
  pin?: string;
  biometricToken?: string;
  note?: string;
  recipient?: PublicProfile;
  notifyInChat?: boolean;
  bankName?: string;
  bankCode?: string;
  accountNumber?: string;
  accountHolderName?: string;
  network?: string;
  phoneNumber?: string;
  planId?: string;
  disco?: string;
  meterNumber?: string;
  meterType?: 'prepaid' | 'postpaid';
  cableProvider?: string;
  smartcardNumber?: string;
  packageId?: string;
}

export interface NigerianBankItem {
  name: string;
  code: string;
}

export interface BankResolveResult {
  accountName: string;
  accountNumber: string;
  bankCode: string;
  bankName: string;
}

export interface BankReceiveAccountResult {
  virtualAccountAvailable: boolean;
  mode: 'dedicated_virtual_account' | 'bank_transfer_checkout';
  customerCode?: string;
  bankName?: string;
  accountNumber?: string;
  accountName?: string;
  message?: string;
}

export interface BankTransferCheckRef {
  reference: string;
  amount: number;
  channel: string;
  paidAt: string;
}

export interface WalletReceiptResult {
  id: string;
  type: TransactionType;
  status: 'completed' | 'pending' | 'failed' | 'cancelled';
  amount: number;
  title: string;
  counterpartyName: string;
  counterpartyHandle: string;
  reference: string;
  provider: string;
  targetIdentifier: string;
  packageName: string;
  tokenCode: string;
  note: string;
  sandboxMode: boolean;
}

export interface PaystackInitResult {
  reference: string;
  authorizationUrl: string;
  accessCode: string;
  amount: number;
}

export interface PaystackVerifyResult {
  verified: boolean;
  gatewayStatus: 'success' | 'pending' | 'failed' | 'cancelled' | 'duplicate';
  reference: string;
  amount: number;
  message?: string;
  receipt?: WalletReceiptResult;
}

function sanitizeTxId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 110);
}

function normalizeProfileFields(p: { displayName?: string; handle?: string; avatarUrl?: string }) {
  const trimmedName = (p.displayName || '').trim();
  const safeName = trimmedName.length >= 2 ? trimmedName.slice(0, 60) : 'JN Member';
  const cleanedHandle = sanitizeHandle(p.handle || 'member');
  const safeHandle = cleanedHandle.length >= 3 ? cleanedHandle.slice(0, 24) : 'jn_member';
  const safeAvatar = (p.avatarUrl || '').slice(0, 400000);
  return { safeName, safeHandle, safeAvatar };
}

/**
 * Returns true ONLY if the user has at least one completed, non-sandbox incoming
 * Paystack deposit or confirmed incoming P2P transfer in their ledger.
 */
export function hasVerifiedWalletCredit(uid: string, transactions: WalletTransaction[]): boolean {
  return transactions.some(
    (tx) =>
      tx.status === 'completed' &&
      tx.sandboxMode === false &&
      ((tx.type === 'topup' && Boolean(tx.paystackReference && tx.paystackReference.trim().length >= 6)) ||
        (tx.type === 'transfer' && tx.recipientUid === uid))
  );
}

export function useSocialData(
  uid: string | undefined,
  profile: PublicProfile | null,
  wallet: Wallet | null,
  settings: UserSettings | null
) {
  const [rawPosts, setRawPosts] = useState<Post[]>([]);
  const [rawProfiles, setRawProfiles] = useState<PublicProfile[]>([]);
  const [followingIds, setFollowingIds] = useState<Set<string>>(new Set());
  const [postReactions, setPostReactions] = useState<Map<string, PostReaction>>(new Map());
  const likedPostIds = useMemo(() => new Set(postReactions.keys()), [postReactions]);
  const [rawConversations, setRawConversations] = useState<Conversation[]>([]);
  const [rawLiveStreams, setRawLiveStreams] = useState<LiveStream[]>([]);
  const [rawPages, setRawPages] = useState<Page[]>([]);
  const [followingPageIds, setFollowingPageIds] = useState<Set<string>>(new Set());
  const [rawStories, setRawStories] = useState<Story[]>([]);
  const [viewedStoryIds, setViewedStoryIds] = useState<Set<string>>(new Set());
  const [pendingStoryIds, setPendingStoryIds] = useState<Set<string>>(new Set());
  const [storyNowMs, setStoryNowMs] = useState(() => Date.now());
  const [transactions, setTransactions] = useState<WalletTransaction[]>([]);
  const [transactionsLoaded, setTransactionsLoaded] = useState(false);
  const [blockedUsers, setBlockedUsers] = useState<BlockedUser[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [socialQuotaExceeded, setSocialQuotaExceeded] = useState(false);
  const [pendingPostIds, setPendingPostIds] = useState<Set<string>>(new Set());
  const demoResetLastTxRef = useRef<string | null>(null);
  const checkedStoryViewsRef = useRef<Set<string>>(new Set());
  const checkedLikesRef = useRef<Set<string>>(new Set());
  const hasProfile = Boolean(profile);

  useEffect(() => {
    const timer = window.setInterval(() => setStoryNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    checkedStoryViewsRef.current.clear();
    checkedLikesRef.current.clear();

    if (!uid || !hasProfile) {
      setRawPosts([]);
      setPendingPostIds(new Set());
      setRawProfiles([]);
      setFollowingIds(new Set());
      setPostReactions(new Map());
      setRawConversations([]);
      setRawLiveStreams([]);
      setRawPages([]);
      setFollowingPageIds(new Set());
      setRawStories([]);
      setViewedStoryIds(new Set());
      setPendingStoryIds(new Set());
      setTransactions([]);
      setTransactionsLoaded(false);
      setBlockedUsers([]);
      setLoadingFeed(false);
      setSocialQuotaExceeded(false);
      demoResetLastTxRef.current = null;
      return;
    }

    setLoadingFeed(true);
    setTransactionsLoaded(false);
    setSocialQuotaExceeded(false);

    const reportSocialListenerError = (error: unknown, path: string) => {
      setLoadingFeed(false);
      if (isFirestoreQuotaError(error)) {
        setSocialQuotaExceeded(true);
        console.warn(`Firestore quota reached on ${path}:`, error);
        return;
      }
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (err) {
        console.error(`Firestore listener error (${path}):`, err);
      }
    };

    const unsubPosts = onSnapshot(
      query(collection(db, 'posts'), where('visibility', '==', 'public'), limit(30)),
      (snap) => {
        const rows = snap.docs.map((d) => ({ ...(d.data() as Post), id: d.id }));
        const pending = new Set(
          snap.docs.filter((d) => d.metadata.hasPendingWrites).map((d) => d.id)
        );
        setPendingPostIds(pending);
        setRawPosts(sortByTimestampDesc(rows, 'createdAt'));
        setLoadingFeed(false);
      },
      (error) => {
        reportSocialListenerError(error, 'posts');
      }
    );

    const unsubProfiles = onSnapshot(
      query(collection(db, 'publicProfiles'), where('isPublic', '==', true), limit(30)),
      (snap) => {
        setRawProfiles(snap.docs.map((d) => d.data() as PublicProfile));
      },
      (error) => {
        reportSocialListenerError(error, 'publicProfiles');
      }
    );

    const unsubFollows = onSnapshot(
      query(collection(db, 'follows'), where('followerUid', '==', uid), limit(100)),
      (snap) => {
        const set = new Set<string>();
        snap.docs.forEach((d) => {
          const rel = d.data() as FollowRelation;
          set.add(rel.followingUid);
        });
        setFollowingIds(set);
      },
      (error) => {
        reportSocialListenerError(error, 'follows');
      }
    );

    const unsubConversations = onSnapshot(
      query(collection(db, 'conversations'), where('participantUids', 'array-contains', uid), limit(30)),
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as Conversation);
        setRawConversations(sortByTimestampDesc(rows, 'updatedAt'));
      },
      (error) => {
        reportSocialListenerError(error, 'conversations');
      }
    );

    const unsubTransactions = onSnapshot(
      query(collection(db, 'walletTransactions'), where('participantUids', 'array-contains', uid), limit(40)),
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as WalletTransaction);
        setTransactions(sortByTimestampDesc(rows, 'createdAt'));
        setTransactionsLoaded(true);
      },
      (error) => {
        reportSocialListenerError(error, 'walletTransactions');
      }
    );

    const unsubBlocks = onSnapshot(
      query(collection(db, 'blocks'), where('blockerUid', '==', uid), limit(50)),
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as BlockedUser);
        setBlockedUsers(sortByTimestampDesc(rows, 'createdAt'));
      },
      (error) => {
        reportSocialListenerError(error, 'blocks');
      }
    );

    const unsubLiveStreams = onSnapshot(
      query(collection(db, 'liveStreams'), where('status', 'in', ['live', 'ended']), limit(25)),
      (snap) => {
        const rows = snap.docs
          .map((d) => ({ ...(d.data() as LiveStream), id: d.id }))
          .sort((a, b) => {
            if (a.status !== b.status) return a.status === 'live' ? -1 : 1;
            const aMs = a.startedAt?.toMillis?.() ?? Date.now();
            const bMs = b.startedAt?.toMillis?.() ?? Date.now();
            return bMs - aMs;
          });
        setRawLiveStreams(rows);
      },
      (error) => {
        reportSocialListenerError(error, 'liveStreams');
      }
    );

    const unsubPages = onSnapshot(
      query(collection(db, 'pages'), where('isPublic', '==', true), limit(30)),
      (snap) => {
        const rows = snap.docs.map((d) => ({ ...(d.data() as Page), id: d.id }));
        setRawPages(sortByTimestampDesc(rows, 'createdAt'));
      },
      (error) => {
        reportSocialListenerError(error, 'pages');
      }
    );

    const unsubPageFollows = onSnapshot(
      query(collection(db, 'pageFollows'), where('followerUid', '==', uid), limit(100)),
      (snap) => {
        const set = new Set<string>();
        snap.docs.forEach((d) => {
          const rel = d.data() as PageFollow;
          if (rel.pageId) set.add(rel.pageId);
        });
        setFollowingPageIds(set);
      },
      (error) => {
        reportSocialListenerError(error, 'pageFollows');
      }
    );

    const unsubStories = onSnapshot(
      query(collection(db, 'stories'), where('visibility', '==', 'public'), limit(40)),
      (snap) => {
        const rows = snap.docs.map((d) => ({ ...(d.data() as Story), id: d.id }));
        const pending = new Set(
          snap.docs.filter((d) => d.metadata.hasPendingWrites).map((d) => d.id)
        );
        setPendingStoryIds(pending);
        setRawStories(sortByTimestampDesc(rows, 'createdAt'));
      },
      (error) => {
        reportSocialListenerError(error, 'stories');
      }
    );

    return () => {
      unsubPosts();
      unsubProfiles();
      unsubFollows();
      unsubConversations();
      unsubTransactions();
      unsubBlocks();
      unsubLiveStreams();
      unsubPages();
      unsubPageFollows();
      unsubStories();
    };
  }, [uid, hasProfile]);

  // Clear leftover demo/sandbox balances when the account has zero verified incoming deposits/transfers
  useEffect(() => {
    if (!uid || !wallet || !transactionsLoaded) return;
    if (wallet.balance <= 0 && wallet.currency === 'NGN') return;
    if (hasVerifiedWalletCredit(uid, transactions)) return;

    const resetKey = `${uid}:${wallet.lastTxId}:${wallet.balance}`;
    if (demoResetLastTxRef.current === resetKey) return;
    demoResetLastTxRef.current = resetKey;

    const clearUnverifiedDemoBalance = async () => {
      try {
        await updateDoc(doc(db, 'wallets', uid), {
          currency: 'NGN',
          balance: 0,
          totalSent: 0,
          totalReceived: 0,
          lastTxId: 'init',
          updatedAt: serverTimestamp(),
        });
      } catch (err) {
        console.error('Unable to clear unverified demo wallet balance:', err);
      }
    };

    void clearUnverifiedDemoBalance();
  }, [uid, wallet, transactions, transactionsLoaded]);

  const blockedUidSet = useMemo(
    () => new Set(blockedUsers.map((b) => b.blockedUid)),
    [blockedUsers]
  );

  const posts = useMemo(
    () => rawPosts.filter((p) => !blockedUidSet.has(p.authorUid)),
    [rawPosts, blockedUidSet]
  );

  const profiles = useMemo(
    () => rawProfiles.filter((p) => !blockedUidSet.has(p.uid)),
    [rawProfiles, blockedUidSet]
  );

  const conversations = useMemo(
    () =>
      rawConversations.filter(
        (c) => !blockedUidSet.has(c.participantA) && !blockedUidSet.has(c.participantB)
      ),
    [rawConversations, blockedUidSet]
  );

  const liveStreams = useMemo(
    () => rawLiveStreams.filter((s) => !blockedUidSet.has(s.hostUid)),
    [rawLiveStreams, blockedUidSet]
  );

  const pages = useMemo(
    () => rawPages.filter((pg) => !blockedUidSet.has(pg.ownerUid)),
    [rawPages, blockedUidSet]
  );

  const stories = useMemo(
    () =>
      rawStories.filter((s) => {
        if (blockedUidSet.has(s.authorUid)) return false;
        const expMs = s.expiresAt?.toMillis?.();
        if (typeof expMs === 'number' && expMs <= storyNowMs) return false;
        return true;
      }),
    [rawStories, blockedUidSet, storyNowMs]
  );

  const storySyncIds = useMemo(
    () =>
      stories
        .slice(0, 30)
        .filter(
          (s) =>
            !pendingStoryIds.has(s.id) &&
            !checkedStoryViewsRef.current.has(s.id) &&
            VALIDATION.ID_PATTERN.test(s.id)
        )
        .slice(0, 20)
        .map((s) => s.id),
    [stories, pendingStoryIds]
  );
  const storySyncKey = storySyncIds.join(',');

  useEffect(() => {
    if (!uid || !hasProfile) {
      setViewedStoryIds(new Set());
      return;
    }
    if (storySyncIds.length === 0 || socialQuotaExceeded) {
      return;
    }

    let cancelled = false;
    const syncStoryViews = async () => {
      try {
        const results = await Promise.all(
          storySyncIds.map(async (storyId) => {
            try {
              const snap = await getDoc(doc(db, 'stories', storyId, 'views', uid));
              checkedStoryViewsRef.current.add(storyId);
              return snap.exists() ? storyId : null;
            } catch (err) {
              if (isFirestoreQuotaError(err)) {
                setSocialQuotaExceeded(true);
              }
              return null;
            }
          })
        );
        if (!cancelled) {
          const found = results.filter((id): id is string => Boolean(id));
          if (found.length > 0) {
            setViewedStoryIds((prev) => {
              const next = new Set(prev);
              found.forEach((id) => next.add(id));
              return next;
            });
          }
        }
      } catch {
        // Non-blocking
      }
    };

    void syncStoryViews();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, hasProfile, storySyncKey, socialQuotaExceeded]);

  const likeSyncIds = useMemo(
    () =>
      posts
        .slice(0, 30)
        .filter(
          (p) =>
            p.likesCount > 0 &&
            !pendingPostIds.has(p.id) &&
            !checkedLikesRef.current.has(p.id) &&
            VALIDATION.ID_PATTERN.test(p.id)
        )
        .slice(0, 20)
        .map((p) => p.id),
    [posts, pendingPostIds]
  );
  const likeSyncKey = likeSyncIds.join(',');

  // Hydrate per-post reaction status once per discovered post for current user
  useEffect(() => {
    if (!uid || !hasProfile) {
      setPostReactions(new Map());
      return;
    }
    if (likeSyncIds.length === 0 || socialQuotaExceeded) {
      return;
    }

    let cancelled = false;
    const syncLikes = async () => {
      try {
        const results = await Promise.all(
          likeSyncIds.map(async (postId) => {
            try {
              const snap = await getDoc(doc(db, 'posts', postId, 'likes', uid));
              checkedLikesRef.current.add(postId);
              if (!snap.exists()) return null;
              const rawReaction = (snap.data() as { reaction?: string } | undefined)?.reaction;
              const reaction: PostReaction = POST_REACTIONS.includes(rawReaction as PostReaction)
                ? (rawReaction as PostReaction)
                : '❤️';
              return { postId, reaction };
            } catch (err) {
              if (isFirestoreQuotaError(err)) {
                setSocialQuotaExceeded(true);
                return null;
              }
              const code = (err as { code?: string } | null)?.code || '';
              if (
                code === 'permission-denied' ||
                code === 'not-found' ||
                code === 'unavailable'
              ) {
                checkedLikesRef.current.add(postId);
                return null;
              }
              throw err;
            }
          })
        );
        if (!cancelled) {
          const found = results.filter(
            (item): item is { postId: string; reaction: PostReaction } => Boolean(item)
          );
          if (found.length > 0) {
            setPostReactions((prev) => {
              const next = new Map(prev);
              found.forEach(({ postId, reaction }) => next.set(postId, reaction));
              return next;
            });
          }
        }
      } catch (error) {
        if (!cancelled) {
          if (isFirestoreQuotaError(error)) {
            setSocialQuotaExceeded(true);
            return;
          }
          console.warn('Unable to sync post likes:', error);
        }
      }
    };
    void syncLikes();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, hasProfile, likeSyncKey, socialQuotaExceeded]);

  const publishPost = useCallback(
    async (input: {
      caption: string;
      mediaType: MediaType;
      mediaUrl: string;
      category: PostCategory;
      page?: Page | null;
      musicTitle?: string;
      musicArtist?: string;
      musicUrl?: string;
      musicSource?: MusicSource;
    }) => {
      if (!uid || !profile) throw new Error('Complete your profile first.');
      const capErr = validateCaption(input.caption, input.mediaType);
      if (capErr) throw new Error(capErr);
      if (input.page && input.page.ownerUid !== uid) {
        throw new Error('Only the owner of this Page can publish posts on it.');
      }

      const cleanMusicUrl = (input.musicUrl || '').trim();
      if (input.mediaType === 'photo' && cleanMusicUrl) {
        const audioErr = validateAudioUrl(cleanMusicUrl);
        if (audioErr) throw new Error(audioErr);
      }

      const postRef = doc(collection(db, 'posts'));
      const now = serverTimestamp();
      const batch = writeBatch(db);
      const { safeName, safeHandle, safeAvatar } = normalizeProfileFields(profile);

      const postPayload: Record<string, unknown> = {
        id: postRef.id,
        authorUid: uid,
        authorName: safeName,
        authorHandle: safeHandle,
        authorAvatar: safeAvatar,
        visibility: 'public',
        mediaType: input.mediaType,
        mediaUrl: input.mediaUrl.slice(0, VALIDATION.MEDIA_URL_MAX),
        caption: input.caption.trim().slice(0, VALIDATION.CAPTION_MAX),
        category: input.category,
        likesCount: 0,
        reactionCounts: {},
        commentsCount: 0,
        createdAt: now,
        updatedAt: now,
      };

      if (input.mediaType === 'photo' && cleanMusicUrl) {
        postPayload.musicTitle = (input.musicTitle || 'Attached Music')
          .trim()
          .slice(0, VALIDATION.MUSIC_TITLE_MAX);
        postPayload.musicArtist = (input.musicArtist || '')
          .trim()
          .slice(0, VALIDATION.MUSIC_ARTIST_MAX);
        postPayload.musicUrl = cleanMusicUrl.slice(0, VALIDATION.MEDIA_URL_MAX);
        postPayload.musicSource = input.musicSource || 'online';
      }

      if (input.page) {
        const pageMeta = normalizeProfileFields({
          displayName: input.page.name,
          handle: input.page.handle,
          avatarUrl: input.page.avatarUrl,
        });
        postPayload.pageId = input.page.id;
        postPayload.pageName = pageMeta.safeName;
        postPayload.pageHandle = pageMeta.safeHandle;
        postPayload.pageAvatar = pageMeta.safeAvatar;

        batch.update(doc(db, 'pages', input.page.id), {
          postsCount: increment(1),
          updatedAt: now,
        });
      }

      batch.set(postRef, postPayload);

      batch.update(doc(db, 'publicProfiles', uid), {
        postsCount: increment(1),
        updatedAt: now,
      });

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `posts/${postRef.id}`);
      }
    },
    [uid, profile]
  );

  const deletePost = useCallback(
    async (postId: string) => {
      if (!uid) return;
      try {
        const localPost = posts.find((p) => p.id === postId);
        let mediaUrl = localPost?.mediaUrl || '';
        let musicUrl = localPost?.musicUrl || '';
        let authorUid = localPost?.authorUid || '';
        let pageId = localPost?.pageId || '';
        if (!localPost) {
          const snap = await getDoc(doc(db, 'posts', postId));
          if (snap.exists()) {
            const data = snap.data() as Partial<Post>;
            mediaUrl = data.mediaUrl || '';
            musicUrl = data.musicUrl || '';
            authorUid = data.authorUid || '';
            pageId = data.pageId || '';
          }
        }
        if (authorUid && authorUid !== uid) return;

        if (mediaUrl.startsWith('/api/media/')) {
          await deleteUploadedMedia(mediaUrl, postId, 'post');
        }
        if (musicUrl.startsWith('/api/media/')) {
          await deleteUploadedMedia(musicUrl, postId, 'post');
        }

        const batch = writeBatch(db);
        batch.delete(doc(db, 'posts', postId));
        if (profile && profile.postsCount > 0) {
          batch.update(doc(db, 'publicProfiles', uid), {
            postsCount: increment(-1),
            updatedAt: serverTimestamp(),
          });
        }
        if (pageId && VALIDATION.ID_PATTERN.test(pageId)) {
          const pageSnap = await getDoc(doc(db, 'pages', pageId)).catch(() => null);
          if (pageSnap?.exists()) {
            const pageData = pageSnap.data() as Partial<Page>;
            if (pageData.ownerUid === uid && (pageData.postsCount ?? 0) > 0) {
              batch.update(doc(db, 'pages', pageId), {
                postsCount: increment(-1),
                updatedAt: serverTimestamp(),
              });
            }
          }
        }
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `posts/${postId}`);
      }
    },
    [uid, posts, profile]
  );

  const toggleReaction = useCallback(
    async (postId: string, emoji: PostReaction = '❤️') => {
      if (!uid) return;
      const targetEmoji: PostReaction = POST_REACTIONS.includes(emoji) ? emoji : '❤️';
      const prevReaction = postReactions.get(postId);
      const removingOptimistic = prevReaction === targetEmoji;

      const prevPostsSnapshot = rawPosts;
      setPostReactions((prev) => {
        const next = new Map(prev);
        if (removingOptimistic) next.delete(postId);
        else next.set(postId, targetEmoji);
        return next;
      });
      setRawPosts((prev) =>
        prev.map((p) => {
          if (p.id !== postId) return p;
          const counts: Partial<Record<PostReaction, number>> = { ...(p.reactionCounts || {}) };
          let nextLikes = p.likesCount;
          if (removingOptimistic) {
            nextLikes = Math.max(0, nextLikes - 1);
            const cur = counts[targetEmoji] || 0;
            if (cur <= 1) delete counts[targetEmoji];
            else counts[targetEmoji] = cur - 1;
          } else if (prevReaction) {
            const oldCount = counts[prevReaction] || 0;
            if (oldCount <= 1) delete counts[prevReaction];
            else counts[prevReaction] = oldCount - 1;
            counts[targetEmoji] = (counts[targetEmoji] || 0) + 1;
          } else {
            nextLikes += 1;
            counts[targetEmoji] = (counts[targetEmoji] || 0) + 1;
          }
          return { ...p, likesCount: nextLikes, reactionCounts: counts };
        })
      );

      const likeRef = doc(db, 'posts', postId, 'likes', uid);
      const postRef = doc(db, 'posts', postId);

      try {
        const [likeSnap, postSnap] = await Promise.all([getDoc(likeRef), getDoc(postRef)]);
        if (!postSnap.exists()) {
          throw new Error('Post no longer exists.');
        }
        const postData = postSnap.data() as Partial<Post>;
        const existingLikes = Math.max(0, Math.floor(postData.likesCount || 0));
        const counts: Partial<Record<PostReaction, number>> = {};
        if (postData.reactionCounts) {
          for (const key of POST_REACTIONS) {
            const val = postData.reactionCounts[key];
            if (typeof val === 'number' && val > 0) {
              counts[key] = Math.floor(val);
            }
          }
        }

        const existingReactionRaw = likeSnap.exists()
          ? (likeSnap.data() as { reaction?: string } | undefined)?.reaction
          : undefined;
        const existingReaction: PostReaction | undefined = likeSnap.exists()
          ? POST_REACTIONS.includes(existingReactionRaw as PostReaction)
            ? (existingReactionRaw as PostReaction)
            : '❤️'
          : undefined;

        const batch = writeBatch(db);
        let nextLikes = existingLikes;

        if (existingReaction === targetEmoji) {
          batch.delete(likeRef);
          nextLikes = Math.max(0, existingLikes - 1);
          const cur = counts[targetEmoji] || 0;
          if (cur <= 1) delete counts[targetEmoji];
          else counts[targetEmoji] = cur - 1;
        } else if (existingReaction) {
          batch.update(likeRef, { reaction: targetEmoji });
          const oldCount = counts[existingReaction] || 0;
          if (oldCount <= 1) delete counts[existingReaction];
          else counts[existingReaction] = oldCount - 1;
          counts[targetEmoji] = (counts[targetEmoji] || 0) + 1;
        } else {
          batch.set(likeRef, {
            uid,
            postId,
            reaction: targetEmoji,
            createdAt: serverTimestamp(),
          });
          nextLikes = existingLikes + 1;
          counts[targetEmoji] = (counts[targetEmoji] || 0) + 1;
        }

        batch.update(postRef, {
          likesCount: nextLikes,
          reactionCounts: counts,
          updatedAt: serverTimestamp(),
        });

        await batch.commit();
        checkedLikesRef.current.add(postId);
        if (
          existingReaction !== targetEmoji &&
          postData.authorUid &&
          postData.authorUid !== uid &&
          profile
        ) {
          sendBackgroundPush(postData.authorUid, {
            type: 'like',
            title: profile.displayName || 'JN CONNECT',
            body: `Reacted ${targetEmoji} to your post`,
            url: '/?tab=feed',
            tag: `jn-like-${postId}`,
          });
        }
      } catch (error) {
        setPostReactions((prev) => {
          const next = new Map(prev);
          if (prevReaction) next.set(postId, prevReaction);
          else next.delete(postId);
          return next;
        });
        setRawPosts(prevPostsSnapshot);
        handleFirestoreError(error, OperationType.WRITE, `posts/${postId}/likes/${uid}`);
      }
    },
    [uid, profile, postReactions, rawPosts]
  );

  const toggleLike = useCallback(
    async (postId: string) => {
      await toggleReaction(postId, postReactions.get(postId) || '❤️');
    },
    [toggleReaction, postReactions]
  );

  const addComment = useCallback(
    async (postId: string, rawText: string) => {
      if (!uid || !profile) throw new Error('Sign in required.');
      const text = rawText.trim().slice(0, VALIDATION.COMMENT_MAX);
      if (!text) throw new Error('Enter a comment.');

      const safeName =
        profile.displayName.trim().length >= 2
          ? profile.displayName.trim().slice(0, 60)
          : 'JN Member';
      const cleanedHandle = sanitizeHandle(profile.handle || 'member');
      const safeHandle = cleanedHandle.length >= 3 ? cleanedHandle.slice(0, 24) : 'jn_member';
      const safeAvatar = (profile.avatarUrl || '').slice(0, 400000);

      const commentRef = doc(collection(db, 'posts', postId, 'comments'));
      const batch = writeBatch(db);

      batch.set(commentRef, {
        id: commentRef.id,
        postId,
        authorUid: uid,
        authorName: safeName,
        authorHandle: safeHandle,
        authorAvatar: safeAvatar,
        text,
        createdAt: serverTimestamp(),
      });

      batch.update(doc(db, 'posts', postId), {
        commentsCount: increment(1),
        updatedAt: serverTimestamp(),
      });

      try {
        await batch.commit();
        const targetPost = rawPosts.find((p) => p.id === postId);
        if (targetPost && targetPost.authorUid && targetPost.authorUid !== uid) {
          sendBackgroundPush(targetPost.authorUid, {
            type: 'comment',
            title: safeName,
            body: `Commented: ${text.slice(0, 120)}`,
            url: '/?tab=feed',
            tag: `jn-comment-${postId}`,
          });
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `posts/${postId}/comments/${commentRef.id}`);
      }
    },
    [uid, profile, rawPosts]
  );

  const toggleFollow = useCallback(
    async (target: PublicProfile) => {
      if (!uid || target.uid === uid) return;
      const isFollowing = followingIds.has(target.uid);
      const followId = `${uid}_${target.uid}`;
      const followRef = doc(db, 'follows', followId);
      const myProfileRef = doc(db, 'publicProfiles', uid);
      const targetProfileRef = doc(db, 'publicProfiles', target.uid);
      const now = serverTimestamp();

      const batch = writeBatch(db);
      if (isFollowing) {
        batch.delete(followRef);
        batch.update(myProfileRef, { followingCount: increment(-1), updatedAt: now });
        batch.update(targetProfileRef, { followersCount: increment(-1), updatedAt: now });
      } else {
        batch.set(followRef, {
          id: followId,
          followerUid: uid,
          followingUid: target.uid,
          createdAt: now,
        });
        batch.update(myProfileRef, { followingCount: increment(1), updatedAt: now });
        batch.update(targetProfileRef, { followersCount: increment(1), updatedAt: now });
      }

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `follows/${followId}`);
      }
    },
    [uid, followingIds]
  );

  const blockUser = useCallback(
    async (target: PublicProfile) => {
      if (!uid || target.uid === uid) return;
      const blockId = `${uid}_${target.uid}`;
      const now = serverTimestamp();
      const batch = writeBatch(db);

      const blockedMeta = normalizeProfileFields(target);
      batch.set(doc(db, 'blocks', blockId), {
        id: blockId,
        blockerUid: uid,
        blockedUid: target.uid,
        blockedName: blockedMeta.safeName,
        blockedHandle: blockedMeta.safeHandle,
        blockedAvatar: blockedMeta.safeAvatar,
        createdAt: now,
      });

      if (followingIds.has(target.uid)) {
        batch.delete(doc(db, 'follows', `${uid}_${target.uid}`));
        batch.update(doc(db, 'publicProfiles', uid), { followingCount: increment(-1), updatedAt: now });
        batch.update(doc(db, 'publicProfiles', target.uid), { followersCount: increment(-1), updatedAt: now });
      }

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `blocks/${blockId}`);
      }
    },
    [uid, followingIds]
  );

  const unblockUser = useCallback(
    async (blockedUid: string) => {
      if (!uid) return;
      const blockId = `${uid}_${blockedUid}`;
      try {
        await deleteDoc(doc(db, 'blocks', blockId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `blocks/${blockId}`);
      }
    },
    [uid]
  );

  const submitSupportTicket = useCallback(
    async (input: { category: SupportCategory; subject: string; message: string }) => {
      if (!uid) throw new Error('Sign in required.');
      const subject = input.subject.trim().slice(0, 100);
      const message = input.message.trim().slice(0, 1000);
      if (subject.length < 3) throw new Error('Enter a short subject (at least 3 characters).');
      if (message.length < 5) throw new Error('Describe your issue (at least 5 characters).');

      const ticketRef = doc(collection(db, 'supportTickets'));
      const batch = writeBatch(db);
      batch.set(ticketRef, {
        id: ticketRef.id,
        uid,
        category: input.category,
        subject,
        message,
        status: 'submitted',
        createdAt: serverTimestamp(),
      });

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `supportTickets/${ticketRef.id}`);
      }
    },
    [uid]
  );

  const sendDirectMessage = useCallback(
    async (
      target: PublicProfile,
      rawText: string,
      messageType: DirectMessageType = 'text',
      paymentAmount = 0,
      options?: {
        mediaUrl?: string;
        mediaDurationSec?: number;
        replyTo?: { id: string; senderUid: string; text: string };
      }
    ) => {
      if (!uid || !profile || target.uid === uid) return;
      const text = rawText.trim().slice(0, VALIDATION.MESSAGE_MAX);
      const mediaUrl = (options?.mediaUrl || '').trim().slice(0, VALIDATION.MEDIA_URL_MAX);
      if (!text && !mediaUrl) return;

      const normalizeParticipant = (p: PublicProfile) => {
        const cleanName = (p.displayName || '').trim();
        const safeName = cleanName.length >= 2 ? cleanName.slice(0, 60) : 'JN Member';
        const cleanHandle = sanitizeHandle(p.handle || 'member');
        const safeHandle = cleanHandle.length >= 3 ? cleanHandle.slice(0, 24) : 'jn_member';
        return {
          uid: p.uid,
          displayName: safeName,
          handle: safeHandle,
          avatarUrl: (p.avatarUrl || '').slice(0, 400000),
        };
      };

      const convId = getConversationId(uid, target.uid);
      const convRef = doc(db, 'conversations', convId);
      const msgRef = doc(collection(db, 'conversations', convId, 'messages'));
      const sorted = [uid, target.uid].sort();
      const firstIsMe = sorted[0] === uid;
      const pA = normalizeParticipant(firstIsMe ? profile : target);
      const pB = normalizeParticipant(firstIsMe ? target : profile);
      const now = serverTimestamp();

      const summaryText = text
        ? text.slice(0, 500)
        : messageType === 'image'
        ? '📷 Photo'
        : messageType === 'video'
        ? '🎥 Video'
        : messageType === 'audio'
        ? '🎤 Voice note'
        : messageType === 'gif'
        ? '🎞️ GIF'
        : messageType === 'sticker'
        ? '✨ Sticker'
        : messageType === 'call'
        ? '📞 Call'
        : 'Message';

      let existingConvData: Partial<Conversation> | null = null;
      try {
        const snap = await getDoc(convRef);
        if (snap.exists()) {
          existingConvData = snap.data() as Partial<Conversation>;
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `conversations/${convId}`);
      }

      const prevUnreadA = Math.max(0, Number(existingConvData?.unreadCountA || 0));
      const prevUnreadB = Math.max(0, Number(existingConvData?.unreadCountB || 0));
      const readAndUnreadFields = firstIsMe
        ? {
            lastReadAtA: now,
            unreadCountA: 0,
            unreadCountB: Math.min(9999, prevUnreadB + 1),
          }
        : {
            lastReadAtB: now,
            unreadCountB: 0,
            unreadCountA: Math.min(9999, prevUnreadA + 1),
          };

      const batch = writeBatch(db);
      if (!existingConvData) {
        batch.set(convRef, {
          id: convId,
          participantUids: sorted,
          participantA: pA.uid,
          participantB: pB.uid,
          participantAName: pA.displayName,
          participantBName: pB.displayName,
          participantAHandle: pA.handle,
          participantBHandle: pB.handle,
          participantAAvatar: pA.avatarUrl,
          participantBAvatar: pB.avatarUrl,
          lastMessage: summaryText,
          lastMessageType: messageType,
          lastSenderUid: uid,
          ...readAndUnreadFields,
          createdAt: now,
          updatedAt: now,
        });
      } else {
        batch.update(convRef, {
          lastMessage: summaryText,
          lastMessageType: messageType,
          lastSenderUid: uid,
          ...readAndUnreadFields,
          updatedAt: now,
        });
      }

      const msgPayload: Record<string, unknown> = {
        id: msgRef.id,
        conversationId: convId,
        participantUids: sorted,
        senderUid: uid,
        text,
        messageType,
        paymentAmount,
        createdAt: now,
      };
      if (mediaUrl) {
        msgPayload.mediaUrl = mediaUrl;
      }
      if (typeof options?.mediaDurationSec === 'number' && options.mediaDurationSec > 0) {
        msgPayload.mediaDurationSec = Math.min(3600, Math.round(options.mediaDurationSec));
      }
      if (options?.replyTo?.id) {
        msgPayload.replyToId = options.replyTo.id.slice(0, 128);
        msgPayload.replyToSenderUid = options.replyTo.senderUid.slice(0, 128);
        msgPayload.replyToText = options.replyTo.text.trim().slice(0, 200);
      }

      batch.set(msgRef, msgPayload);

      try {
        await batch.commit();
        const senderMeta = firstIsMe ? pA : pB;
        sendBackgroundPush(target.uid, {
          type: messageType === 'call' ? 'call' : 'message',
          title: senderMeta.displayName,
          body: summaryText.slice(0, 160),
          url: '/?tab=messages',
          tag: `jn-msg-${convId}`,
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `conversations/${convId}/messages/${msgRef.id}`);
      }
    },
    [uid, profile]
  );

  const markConversationRead = useCallback(
    async (conv: Conversation) => {
      if (!uid) return;
      const isA = conv.participantA === uid;
      if (!isA && conv.participantB !== uid) return;
      const myUnread = isA ? Number(conv.unreadCountA || 0) : Number(conv.unreadCountB || 0);
      const myLastReadMs = (isA ? conv.lastReadAtA?.toMillis?.() : conv.lastReadAtB?.toMillis?.()) ?? 0;
      const updatedMs = conv.updatedAt?.toMillis?.() ?? 0;
      if (myUnread === 0 && (conv.lastSenderUid === uid || myLastReadMs >= updatedMs)) {
        return;
      }
      try {
        await updateDoc(
          doc(db, 'conversations', conv.id),
          isA
            ? { lastReadAtA: serverTimestamp(), unreadCountA: 0 }
            : { lastReadAtB: serverTimestamp(), unreadCountB: 0 }
        );
      } catch {
        // Non-blocking read-receipt sync
      }
    },
    [uid]
  );

  const toggleMessageReaction = useCallback(
    async (
      conversationId: string,
      messageId: string,
      emoji: string,
      currentReactions?: Record<string, string>
    ) => {
      if (!uid) return;
      const nextReactions: Record<string, string> = {};
      if (currentReactions) {
        Object.entries(currentReactions).forEach(([k, v]) => {
          if (k && typeof v === 'string' && v) nextReactions[k] = v;
        });
      }
      if (nextReactions[uid] === emoji) {
        delete nextReactions[uid];
      } else {
        nextReactions[uid] = emoji;
      }
      try {
        await updateDoc(doc(db, 'conversations', conversationId, 'messages', messageId), {
          reactions: nextReactions,
        });
      } catch (error) {
        handleFirestoreError(
          error,
          OperationType.UPDATE,
          `conversations/${conversationId}/messages/${messageId}`
        );
      }
    },
    [uid]
  );

  const editDirectMessage = useCallback(
    async (conversationId: string, messageId: string, rawText: string, isLastMessage: boolean) => {
      if (!uid) return;
      const text = rawText.trim().slice(0, VALIDATION.MESSAGE_MAX);
      if (!text) return;
      const now = serverTimestamp();
      const batch = writeBatch(db);
      batch.update(doc(db, 'conversations', conversationId, 'messages', messageId), {
        text,
        edited: true,
        editedAt: now,
      });
      if (isLastMessage) {
        batch.update(doc(db, 'conversations', conversationId), {
          lastMessage: text.slice(0, 500),
          lastSenderUid: uid,
          updatedAt: now,
        });
      }
      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(
          error,
          OperationType.UPDATE,
          `conversations/${conversationId}/messages/${messageId}`
        );
      }
    },
    [uid]
  );

  const unsendDirectMessage = useCallback(
    async (conversationId: string, msg: DirectMessage, isLastMessage: boolean) => {
      if (!uid || msg.senderUid !== uid || msg.messageType === 'payment') return;
      const now = serverTimestamp();
      const batch = writeBatch(db);
      batch.update(doc(db, 'conversations', conversationId, 'messages', msg.id), {
        text: 'This message was unsent',
        mediaUrl: '',
        deleted: true,
        editedAt: now,
      });
      if (isLastMessage) {
        batch.update(doc(db, 'conversations', conversationId), {
          lastMessage: 'Message unsent',
          lastMessageType: 'text',
          lastSenderUid: uid,
          updatedAt: now,
        });
      }
      try {
        await batch.commit();
        if (msg.mediaUrl && msg.mediaUrl.startsWith('/api/media/')) {
          const filename = msg.mediaUrl.slice('/api/media/'.length).split('?')[0];
          const fileId = filename.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
          if (fileId) {
            void deleteDoc(doc(db, 'mediaFiles', fileId)).catch(() => undefined);
          }
        }
      } catch (error) {
        handleFirestoreError(
          error,
          OperationType.UPDATE,
          `conversations/${conversationId}/messages/${msg.id}`
        );
      }
    },
    [uid]
  );

  const lookupPaymentRecipient = useCallback(
    async (rawIdentifier: string): Promise<PublicProfile | null> => {
      if (!uid) return null;
      const clean = rawIdentifier.trim();
      if (!clean) return null;

      let lookupKey: string | null = null;
      const digitsOnly = clean.replace(/\D/g, '');

      if (clean.startsWith('@') || (!/^\+?\d+$/.test(clean.replace(/[\s-]/g, '')) && clean.length >= 3)) {
        const cleanHandle = sanitizeHandle(clean.replace(/^@/, ''));
        if (cleanHandle.length >= 3) {
          lookupKey = `h_${cleanHandle}`;
        }
      } else if (/^\d{10}$/.test(digitsOnly) && digitsOnly.startsWith('81')) {
        lookupKey = `a_${digitsOnly}`;
      } else {
        lookupKey = await hashPhoneLookupKey(clean);
      }

      let foundEntry: PaymentDirectoryEntry | null = null;
      if (lookupKey) {
        try {
          const snap = await getDoc(doc(db, 'paymentDirectory', lookupKey));
          if (snap.exists()) {
            foundEntry = snap.data() as PaymentDirectoryEntry;
          }
        } catch {
          foundEntry = null;
        }
      }

      if (!foundEntry && /^\d{10}$/.test(digitsOnly)) {
        try {
          const acctSnap = await getDoc(doc(db, 'paymentDirectory', `a_${digitsOnly}`));
          if (acctSnap.exists()) {
            foundEntry = acctSnap.data() as PaymentDirectoryEntry;
          }
        } catch {
          foundEntry = null;
        }
      }

      if (foundEntry) {
        if (foundEntry.uid === uid) {
          throw new Error('You cannot transfer to your own JN CONNECT wallet.');
        }
        try {
          const profSnap = await getDoc(doc(db, 'publicProfiles', foundEntry.uid));
          if (profSnap.exists()) {
            return profSnap.data() as PublicProfile;
          }
        } catch {
          // Fall back to cached directory info
        }
        return {
          uid: foundEntry.uid,
          handle: foundEntry.handle,
          displayName: foundEntry.displayName,
          avatarUrl: foundEntry.avatarUrl,
          accountNumber: foundEntry.accountNumber,
          bio: '',
          location: '',
          isPublic: true,
          followersCount: 0,
          followingCount: 0,
          postsCount: 0,
          createdAt: foundEntry.updatedAt,
          updatedAt: foundEntry.updatedAt,
        };
      }

      const lowerClean = clean.replace(/^@/, '').toLowerCase();
      const match = profiles.find(
        (p) =>
          p.uid !== uid &&
          (p.handle.toLowerCase() === lowerClean ||
            p.uid.toLowerCase() === lowerClean ||
            (p.accountNumber || deriveAccountNumber(p.uid)) === digitsOnly)
      );
      return match || null;
    },
    [uid, profiles]
  );

  // Records pending / failed / cancelled attempts in transaction history WITHOUT changing any wallet balance
  const logNonCompletedTransaction = useCallback(
    async (input: {
      docId: string;
      type: TransactionType;
      amount: number;
      status: 'pending' | 'failed' | 'cancelled';
      title: string;
      note: string;
      counterpartyName: string;
      counterpartyHandle: string;
      reference?: string;
      paystackReference?: string;
      gatewayStatus?: string;
      provider?: string;
      targetIdentifier?: string;
      packageName?: string;
    }) => {
      if (!uid) return;
      const safeId = sanitizeTxId(input.docId);
      if (!safeId) return;
      const txRef = doc(db, 'walletTransactions', safeId);
      const safeAmount = Math.max(1, Number((Number.isFinite(input.amount) ? input.amount : 1).toFixed(2)));
      try {
        const existing = await getDoc(txRef);
        if (existing.exists()) return;
        const batch = writeBatch(db);
        batch.set(txRef, {
          id: safeId,
          senderUid: uid,
          recipientUid: '',
          participantUids: [uid],
          type: input.type,
          amount: Math.min(safeAmount, VALIDATION.TX_AMOUNT_MAX),
          currency: 'NGN',
          title: input.title.slice(0, VALIDATION.TX_TITLE_MAX) || input.type,
          note: input.note.slice(0, VALIDATION.TX_NOTE_MAX),
          counterpartyName: input.counterpartyName.slice(0, 80),
          counterpartyHandle: input.counterpartyHandle.slice(0, 30),
          status: input.status,
          reference: (input.reference || '').slice(0, 64),
          paystackReference: (input.paystackReference || '').slice(0, 100),
          gatewayStatus: (input.gatewayStatus || input.status).slice(0, 40),
          provider: (input.provider || 'JN Wallet').slice(0, 80),
          targetIdentifier: (input.targetIdentifier || '').slice(0, 80),
          packageName: (input.packageName || '').slice(0, 100),
          tokenCode: '',
          sandboxMode: false,
          idempotencyKey: safeId,
          createdAt: serverTimestamp(),
        });
        await batch.commit();
      } catch {
        // Non-blocking audit log
      }
    },
    [uid]
  );

  // Paystack Deposit Step 1: Initialize checkout (balance stays untouched)
  const initializePaystackDeposit = useCallback(
    async (
      rawAmount: number,
      idempotencyKey: string,
      channels?: string[]
    ): Promise<PaystackInitResult> => {
      if (!uid || !wallet) throw new Error('Wallet is not ready.');
      const currentUser = auth.currentUser;
      if (!currentUser) throw new Error('Please sign in again.');

      const rounded = Number(rawAmount.toFixed(2));
      if (!Number.isFinite(rounded) || rounded < 100 || rounded > VALIDATION.TX_AMOUNT_MAX) {
        throw new Error('Paystack deposit amount must be between ₦100.00 and ₦1,000,000.00.');
      }
      if (wallet.balance + rounded > VALIDATION.WALLET_BALANCE_MAX) {
        throw new Error(`Wallet balance cannot exceed ${formatCurrency(VALIDATION.WALLET_BALANCE_MAX)}.`);
      }

      const idToken = await currentUser.getIdToken();
      const resp = await fetch('/api/wallet/paystack/initialize', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Firebase-Auth': idToken,
        },
        body: JSON.stringify({
          amount: rounded,
          idempotencyKey,
          callbackUrl: `${window.location.origin}${window.location.pathname}`,
          ...(channels && channels.length > 0 ? { channels } : {}),
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        reference?: string;
        authorizationUrl?: string;
        accessCode?: string;
        amount?: number;
        error?: string;
      };

      if (!resp.ok || !data.ok || !data.reference || !data.authorizationUrl) {
        const msg = data.error || 'Unable to start Paystack checkout. Wallet balance remains unchanged.';
        await logNonCompletedTransaction({
          docId: `fail_${idempotencyKey}`,
          type: 'topup',
          amount: rounded,
          status: 'failed',
          title: 'Paystack Deposit (Not Started)',
          note: msg,
          counterpartyName: 'Paystack Checkout',
          counterpartyHandle: 'paystack_ng',
          provider: 'Paystack',
          gatewayStatus: 'failed',
        });
        throw new Error(msg);
      }

      // Log pending attempt in history without changing wallet balance
      await logNonCompletedTransaction({
        docId: `pend_${data.reference}`,
        type: 'topup',
        amount: data.amount ?? rounded,
        status: 'pending',
        title: `Paystack Deposit · Pending`,
        note: 'Awaiting Paystack confirmation. Balance does not change until verified.',
        counterpartyName: 'Paystack Checkout',
        counterpartyHandle: 'paystack_ng',
        reference: data.reference,
        paystackReference: data.reference,
        gatewayStatus: 'pending',
        provider: 'Paystack Checkout',
        targetIdentifier: data.reference,
        packageName: 'NGN Wallet Deposit',
      });

      return {
        reference: data.reference,
        authorizationUrl: data.authorizationUrl,
        accessCode: data.accessCode || '',
        amount: data.amount ?? rounded,
      };
    },
    [uid, wallet, logNonCompletedTransaction]
  );

  // Paystack Deposit Step 2: Verify server-side before crediting wallet balance
  const verifyPaystackDeposit = useCallback(
    async (rawReference: string): Promise<PaystackVerifyResult> => {
      if (!uid || !wallet) throw new Error('Wallet is not ready.');
      const currentUser = auth.currentUser;
      if (!currentUser) throw new Error('Please sign in again.');

      const reference = rawReference.trim();
      if (!reference) throw new Error('Missing Paystack payment reference.');

      const verifiedTxId = `ps_${sanitizeTxId(reference)}`;
      const existingSnap = await getDoc(doc(db, 'walletTransactions', verifiedTxId));
      if (existingSnap.exists()) {
        throw new Error('Duplicate deposit blocked: this Paystack reference has already been credited.');
      }

      const idToken = await currentUser.getIdToken();
      const resp = await fetch('/api/wallet/paystack/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Firebase-Auth': idToken,
        },
        body: JSON.stringify({ reference }),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        verified?: boolean;
        gatewayStatus?: 'success' | 'pending' | 'failed' | 'cancelled' | 'duplicate';
        reference?: string;
        amount?: number;
        channel?: string;
        error?: string;
      };

      if (!resp.ok || !data.verified || data.gatewayStatus !== 'success') {
        const gwStatus = data.gatewayStatus || 'failed';
        if (gwStatus === 'duplicate') {
          throw new Error(data.error || 'This Paystack payment has already been credited.');
        }

        const logStatus: 'pending' | 'failed' | 'cancelled' =
          gwStatus === 'cancelled' ? 'cancelled' : gwStatus === 'pending' ? 'pending' : 'failed';

        if (logStatus !== 'pending') {
          await logNonCompletedTransaction({
            docId: `${logStatus}_${reference}_${Date.now().toString(36)}`,
            type: 'topup',
            amount: data.amount && data.amount > 0 ? data.amount : 100,
            status: logStatus,
            title: `Paystack Deposit · ${logStatus === 'cancelled' ? 'Cancelled' : 'Failed'}`,
            note: data.error || `Paystack status: ${logStatus}`,
            counterpartyName: 'Paystack Checkout',
            counterpartyHandle: 'paystack_ng',
            reference,
            paystackReference: reference,
            gatewayStatus: logStatus,
            provider: 'Paystack Checkout',
            targetIdentifier: reference,
          });
        }

        return {
          verified: false,
          gatewayStatus: gwStatus,
          reference,
          amount: data.amount || 0,
          message: data.error || 'Payment has not succeeded on Paystack. Wallet balance was not changed.',
        };
      }

      const verifiedAmount = Number((data.amount || 0).toFixed(2));
      if (!Number.isFinite(verifiedAmount) || verifiedAmount <= 0) {
        throw new Error('Invalid verified amount returned by Paystack.');
      }
      if (wallet.balance + verifiedAmount > VALIDATION.WALLET_BALANCE_MAX) {
        throw new Error(`Deposit exceeds maximum wallet limit of ${formatCurrency(VALIDATION.WALLET_BALANCE_MAX)}.`);
      }

      const channelLabel = data.channel || 'Paystack';
      const title = `Paystack Deposit · ${channelLabel}`.slice(0, VALIDATION.TX_TITLE_MAX);
      const note = `Verified Paystack deposit (${data.reference || reference})`.slice(0, VALIDATION.TX_NOTE_MAX);
      const now = serverTimestamp();
      const batch = writeBatch(db);

      batch.set(doc(db, 'walletTransactions', verifiedTxId), {
        id: verifiedTxId,
        senderUid: uid,
        recipientUid: uid,
        participantUids: [uid],
        type: 'topup',
        amount: verifiedAmount,
        currency: 'NGN',
        title,
        note,
        counterpartyName: 'Paystack Checkout',
        counterpartyHandle: 'paystack_ng',
        status: 'completed',
        reference: (data.reference || reference).slice(0, 64),
        paystackReference: (data.reference || reference).slice(0, 100),
        gatewayStatus: 'success',
        provider: `Paystack (${channelLabel})`,
        targetIdentifier: (data.reference || reference).slice(0, 80),
        packageName: 'Verified NGN Funding',
        tokenCode: '',
        sandboxMode: false,
        idempotencyKey: verifiedTxId,
        createdAt: now,
      });

      batch.update(doc(db, 'wallets', uid), {
        balance: increment(verifiedAmount),
        totalReceived: increment(verifiedAmount),
        lastTxId: verifiedTxId,
        updatedAt: now,
      });

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `walletTransactions/${verifiedTxId}`);
      }

      return {
        verified: true,
        gatewayStatus: 'success',
        reference: data.reference || reference,
        amount: verifiedAmount,
        receipt: {
          id: verifiedTxId,
          type: 'topup',
          status: 'completed',
          amount: verifiedAmount,
          title,
          counterpartyName: 'Paystack Checkout',
          counterpartyHandle: 'paystack_ng',
          reference: data.reference || reference,
          provider: `Paystack (${channelLabel})`,
          targetIdentifier: data.reference || reference,
          packageName: 'Verified NGN Funding',
          tokenCode: '',
          note,
          sandboxMode: false,
        },
      };
    },
    [uid, wallet, logNonCompletedTransaction]
  );

  const cancelPaystackDeposit = useCallback(
    async (reference: string, amount: number) => {
      await logNonCompletedTransaction({
        docId: `can_${reference}_${Date.now().toString(36)}`,
        type: 'topup',
        amount,
        status: 'cancelled',
        title: 'Paystack Deposit · Cancelled',
        note: 'Cancelled by user before Paystack verification. Balance unchanged.',
        counterpartyName: 'Paystack Checkout',
        counterpartyHandle: 'paystack_ng',
        reference,
        paystackReference: reference,
        gatewayStatus: 'cancelled',
        provider: 'Paystack Checkout',
        targetIdentifier: reference,
      });
    },
    [logNonCompletedTransaction]
  );

  const getNigerianBanks = useCallback(async (): Promise<NigerianBankItem[]> => {
    const resp = await fetch('/api/wallet/banks', { cache: 'no-store' });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      banks?: NigerianBankItem[];
      error?: string;
    };
    if (!resp.ok || !data.ok || !Array.isArray(data.banks)) {
      throw new Error(data.error || 'Unable to load Nigerian bank directory.');
    }
    return data.banks;
  }, []);

  const resolveBankAccount = useCallback(
    async (
      accountNumber: string,
      bankCode: string,
      bankName?: string
    ): Promise<BankResolveResult> => {
      const currentUser = auth.currentUser;
      if (!currentUser) throw new Error('Please sign in again.');
      const idToken = await currentUser.getIdToken();
      const resp = await fetch('/api/wallet/bank/resolve', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Firebase-Auth': idToken,
        },
        body: JSON.stringify({
          accountNumber: accountNumber.replace(/\D/g, '').slice(0, 10),
          bankCode: bankCode.trim(),
          bankName: bankName?.trim(),
        }),
      });
      const data = (await resp.json().catch(() => ({}))) as Partial<BankResolveResult> & {
        ok?: boolean;
        error?: string;
      };
      if (!resp.ok || !data.ok || !data.accountName) {
        throw new Error(data.error || 'Could not verify bank account holder name.');
      }
      return {
        accountName: data.accountName,
        accountNumber: data.accountNumber || accountNumber,
        bankCode: data.bankCode || bankCode,
        bankName: data.bankName || bankName || '',
      };
    },
    []
  );

  const getBankReceiveAccount = useCallback(async (): Promise<BankReceiveAccountResult> => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Please sign in again.');
    const idToken = await currentUser.getIdToken();
    const resp = await fetch('/api/wallet/bank-receive/account', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Firebase-Auth': idToken,
      },
      body: JSON.stringify({}),
    });
    const data = (await resp.json().catch(() => ({}))) as Partial<BankReceiveAccountResult> & {
      ok?: boolean;
      error?: string;
    };
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'Unable to load bank receiving details.');
    }
    return {
      virtualAccountAvailable: Boolean(data.virtualAccountAvailable),
      mode: data.mode || 'bank_transfer_checkout',
      customerCode: data.customerCode,
      bankName: data.bankName,
      accountNumber: data.accountNumber,
      accountName: data.accountName,
      message: data.message,
    };
  }, []);

  const checkBankReceiveDeposits = useCallback(async (): Promise<BankTransferCheckRef[]> => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error('Please sign in again.');
    const idToken = await currentUser.getIdToken();
    const resp = await fetch('/api/wallet/bank-receive/check', {
      method: 'GET',
      cache: 'no-store',
      headers: {
        'X-Firebase-Auth': idToken,
      },
    });
    const data = (await resp.json().catch(() => ({}))) as {
      ok?: boolean;
      references?: BankTransferCheckRef[];
      error?: string;
    };
    if (!resp.ok || !data.ok) {
      throw new Error(data.error || 'Unable to check incoming bank transfers.');
    }
    return Array.isArray(data.references) ? data.references : [];
  }, []);

  const executeWalletTransaction = useCallback(
    async (input: WalletProcessInput): Promise<WalletReceiptResult> => {
      if (!uid || !profile || !wallet) throw new Error('Wallet is not ready.');
      const currentUser = auth.currentUser;
      if (!currentUser) throw new Error('Please sign in again.');

      const rounded = Number(input.amount.toFixed(2));
      const amtErr = validateAmount(rounded, wallet.balance);
      if (amtErr) {
        await logNonCompletedTransaction({
          docId: `fail_${input.idempotencyKey}`,
          type: input.type,
          amount: rounded > 0 ? rounded : 1,
          status: 'failed',
          title: `${input.type.replace('_', ' ')} · Failed`,
          note: amtErr,
          counterpartyName: input.recipient?.displayName || input.bankName || input.network || input.disco || input.cableProvider || 'JN Wallet',
          counterpartyHandle: input.recipient?.handle || input.type,
          gatewayStatus: 'failed',
        });
        throw new Error(amtErr);
      }

      if (!settings?.pinSet && !input.biometricToken) {
        throw new Error('Set up a 4-digit Wallet PIN or Fingerprint / Face ID in Settings before making payments.');
      }

      const txDocRef = doc(db, 'walletTransactions', input.idempotencyKey);
      const existingTxSnap = await getDoc(txDocRef);
      if (existingTxSnap.exists()) {
        throw new Error('Duplicate transaction prevented. Please start a fresh payment.');
      }

      const idToken = await currentUser.getIdToken();
      const resp = await fetch('/api/wallet/process', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Firebase-Auth': idToken,
        },
        body: JSON.stringify({
          idempotencyKey: input.idempotencyKey,
          type: input.type,
          amount: rounded,
          availableBalance: wallet.balance,
          pin: input.pin,
          biometricToken: input.biometricToken,
          pinHash: settings?.pinHash || '',
          note: input.note,
          accountHolderName: input.accountHolderName || profile.displayName,
          recipientUid: input.recipient?.uid,
          recipientName: input.recipient?.displayName,
          recipientHandle: input.recipient?.handle,
          bankName: input.bankName,
          bankCode: input.bankCode,
          accountNumber: input.accountNumber,
          network: input.network,
          phoneNumber: input.phoneNumber,
          planId: input.planId,
          disco: input.disco,
          meterNumber: input.meterNumber,
          meterType: input.meterType,
          cableProvider: input.cableProvider,
          smartcardNumber: input.smartcardNumber,
          packageId: input.packageId,
        }),
      });

      const serverData = (await resp.json().catch(() => ({}))) as {
        error?: string;
        ok?: boolean;
        gatewayStatus?: 'success' | 'pending' | 'failed';
        sandboxMode?: boolean;
        reference?: string;
        provider?: string;
        title?: string;
        counterpartyName?: string;
        counterpartyHandle?: string;
        targetIdentifier?: string;
        packageName?: string;
        tokenCode?: string;
        note?: string;
        amount?: number;
      };

      if (!resp.ok || !serverData.ok) {
        const msg = serverData.error || 'Transaction could not be processed. Wallet balance unchanged.';
        if (resp.status !== 409) {
          const logStatus = serverData.gatewayStatus === 'pending' ? 'pending' : 'failed';
          await logNonCompletedTransaction({
            docId: `fail_${input.idempotencyKey}`,
            type: input.type,
            amount: rounded,
            status: logStatus,
            title: `${input.recipient ? `Transfer to ${input.recipient.displayName}` : input.type.replace('_', ' ')} · ${logStatus === 'pending' ? 'Pending' : 'Failed'}`.slice(0, 120),
            note: msg,
            counterpartyName: input.recipient?.displayName || input.bankName || input.network || input.disco || input.cableProvider || 'JN Wallet',
            counterpartyHandle: input.recipient?.handle || input.type,
            gatewayStatus: logStatus,
            targetIdentifier: input.phoneNumber || input.meterNumber || input.smartcardNumber || input.accountNumber || '',
          });
        }
        throw new Error(msg);
      }

      const finalAmount = Number((serverData.amount ?? rounded).toFixed(2));
      if (finalAmount > wallet.balance) {
        throw new Error('Insufficient wallet balance for this transaction.');
      }

      const now = serverTimestamp();
      const batch = writeBatch(db);
      const isTransfer = input.type === 'transfer' && input.recipient;

      batch.set(txDocRef, {
        id: input.idempotencyKey,
        senderUid: uid,
        recipientUid: isTransfer && input.recipient ? input.recipient.uid : '',
        participantUids: isTransfer && input.recipient ? [uid, input.recipient.uid] : [uid],
        type: input.type,
        amount: finalAmount,
        currency: 'NGN',
        title: (serverData.title || input.type).slice(0, VALIDATION.TX_TITLE_MAX),
        note: (serverData.note || '').slice(0, VALIDATION.TX_NOTE_MAX),
        counterpartyName: (serverData.counterpartyName || '').slice(0, 80),
        counterpartyHandle: (serverData.counterpartyHandle || '').slice(0, 30),
        status: 'completed',
        reference: (serverData.reference || '').slice(0, 64),
        gatewayStatus: serverData.gatewayStatus === 'pending' ? 'pending' : 'success',
        provider: (serverData.provider || '').slice(0, 80),
        targetIdentifier: (serverData.targetIdentifier || '').slice(0, 80),
        packageName: (serverData.packageName || '').slice(0, 100),
        tokenCode: (serverData.tokenCode || '').slice(0, 64),
        sandboxMode: false,
        idempotencyKey: input.idempotencyKey,
        createdAt: now,
      });

      batch.update(doc(db, 'wallets', uid), {
        balance: increment(-finalAmount),
        totalSent: increment(finalAmount),
        lastTxId: input.idempotencyKey,
        updatedAt: now,
      });

      if (isTransfer && input.recipient) {
        batch.update(doc(db, 'wallets', input.recipient.uid), {
          balance: increment(finalAmount),
          totalReceived: increment(finalAmount),
          lastTxId: input.idempotencyKey,
          updatedAt: now,
        });
      }

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `walletTransactions/${input.idempotencyKey}`);
      }

      if (isTransfer && input.recipient) {
        sendBackgroundPush(input.recipient.uid, {
          type: 'payment',
          title: 'Payment Received',
          body: `${profile?.displayName || 'A friend'} sent you ${formatCurrency(finalAmount)}`,
          url: '/?tab=wallet',
          tag: `jn-pay-${input.idempotencyKey.slice(0, 32)}`,
        });
      }

      if (isTransfer && input.recipient && input.notifyInChat) {
        await sendDirectMessage(
          input.recipient,
          `Sent ${formatCurrency(finalAmount)} via JN Wallet${serverData.note ? ` — ${serverData.note}` : ''}`,
          'payment',
          finalAmount
        );
      }

      return {
        id: input.idempotencyKey,
        type: input.type,
        status: 'completed',
        amount: finalAmount,
        title: serverData.title || '',
        counterpartyName: serverData.counterpartyName || '',
        counterpartyHandle: serverData.counterpartyHandle || '',
        reference: serverData.reference || '',
        provider: serverData.provider || '',
        targetIdentifier: serverData.targetIdentifier || '',
        packageName: serverData.packageName || '',
        tokenCode: serverData.tokenCode || '',
        note: serverData.note || '',
        sandboxMode: false,
      };
    },
    [uid, profile, wallet, settings, sendDirectMessage, logNonCompletedTransaction]
  );

  const startLiveStream = useCallback(
    async (input: {
      title: string;
      topic: LiveTopic;
      layoutMode?: LiveLayoutMode;
      broadcastSource?: LiveBroadcastSource;
      gameTitle?: string;
    }): Promise<string> => {
      if (!uid || !profile) throw new Error('Complete your profile first.');
      const eligibility = getLiveEligibility(
        profile.followersCount,
        profile.createdAt,
        auth.currentUser?.email,
        auth.currentUser?.emailVerified
      );
      if (!eligibility.isEligible) {
        throw new Error(
          `Going Live requires at least ${VALIDATION.LIVE_MIN_FOLLOWERS.toLocaleString()} followers/friends or an account at least ${VALIDATION.LIVE_MIN_ACCOUNT_MONTHS} months (${VALIDATION.LIVE_MIN_ACCOUNT_DAYS} days) old.`
        );
      }
      const cleanTitle = input.title.trim().slice(0, VALIDATION.LIVE_TITLE_MAX);
      if (cleanTitle.length < VALIDATION.LIVE_TITLE_MIN) {
        throw new Error(`Enter a live title (${VALIDATION.LIVE_TITLE_MIN}–${VALIDATION.LIVE_TITLE_MAX} characters).`);
      }

      const layoutMode: LiveLayoutMode = input.layoutMode || 'solo';
      const broadcastSource: LiveBroadcastSource = input.broadcastSource || 'camera';
      const gameTitle = (input.gameTitle || '').trim().slice(0, VALIDATION.LIVE_GAME_TITLE_MAX);

      const streamRef = doc(collection(db, 'liveStreams'));
      const now = serverTimestamp();
      const { safeName, safeHandle, safeAvatar } = normalizeProfileFields(profile);
      const batch = writeBatch(db);
      batch.set(streamRef, {
        id: streamRef.id,
        hostUid: uid,
        hostName: safeName,
        hostHandle: safeHandle,
        hostAvatar: safeAvatar,
        hostFollowersCount: profile.followersCount,
        title: cleanTitle,
        topic: input.topic,
        status: 'live',
        viewerCount: 0,
        likesCount: 0,
        layoutMode,
        broadcastSource,
        gameTitle,
        startedAt: now,
        updatedAt: now,
      });

      try {
        await batch.commit();
        return streamRef.id;
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `liveStreams/${streamRef.id}`);
      }
    },
    [uid, profile]
  );

  const updateLiveLayout = useCallback(
    async (
      streamId: string,
      patch: {
        layoutMode: LiveLayoutMode;
        broadcastSource: LiveBroadcastSource;
        gameTitle?: string;
      }
    ) => {
      if (!uid) return;
      try {
        await updateDoc(doc(db, 'liveStreams', streamId), {
          layoutMode: patch.layoutMode,
          broadcastSource: patch.broadcastSource,
          gameTitle: (patch.gameTitle || '').trim().slice(0, VALIDATION.LIVE_GAME_TITLE_MAX),
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        console.warn('Unable to update live layout:', error);
      }
    },
    [uid]
  );

  const endLiveStream = useCallback(
    async (streamId: string) => {
      if (!uid) return;
      try {
        await updateDoc(doc(db, 'liveStreams', streamId), {
          status: 'ended',
          viewerCount: 0,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `liveStreams/${streamId}`);
      }
    },
    [uid]
  );

  const joinLiveViewer = useCallback(
    async (streamId: string) => {
      if (!uid || !profile) return;
      const viewerRef = doc(db, 'liveStreams', streamId, 'viewers', uid);
      const streamRef = doc(db, 'liveStreams', streamId);
      try {
        const existingViewer = await getDoc(viewerRef);
        if (existingViewer.exists()) return;
        const now = serverTimestamp();
        const { safeName, safeHandle, safeAvatar } = normalizeProfileFields(profile);
        const batch = writeBatch(db);
        batch.set(viewerRef, {
          uid,
          streamId,
          displayName: safeName,
          handle: safeHandle,
          avatarUrl: safeAvatar,
          joinedAt: now,
        });
        batch.update(streamRef, {
          viewerCount: increment(1),
          updatedAt: now,
        });
        await batch.commit();
      } catch {
        // Non-blocking if stream just ended
      }
    },
    [uid, profile]
  );

  const leaveLiveViewer = useCallback(
    async (streamId: string) => {
      if (!uid) return;
      const viewerRef = doc(db, 'liveStreams', streamId, 'viewers', uid);
      const streamRef = doc(db, 'liveStreams', streamId);
      try {
        const existingViewer = await getDoc(viewerRef);
        if (!existingViewer.exists()) return;
        const streamSnap = await getDoc(streamRef);
        const batch = writeBatch(db);
        batch.delete(viewerRef);
        if (streamSnap.exists()) {
          const data = streamSnap.data() as Partial<LiveStream>;
          if (data.status === 'live' && (data.viewerCount ?? 0) > 0) {
            batch.update(streamRef, {
              viewerCount: increment(-1),
              updatedAt: serverTimestamp(),
            });
          }
        }
        await batch.commit();
      } catch {
        // Non-blocking if stream already ended
      }
    },
    [uid]
  );

  const likeLiveStream = useCallback(
    async (streamId: string) => {
      if (!uid) return;
      try {
        await updateDoc(doc(db, 'liveStreams', streamId), {
          likesCount: increment(1),
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Stream may have ended
      }
    },
    [uid]
  );

  const sendLiveComment = useCallback(
    async (streamId: string, rawText: string, kind: 'chat' | 'tip' = 'chat', tipAmount = 0) => {
      if (!uid || !profile) throw new Error('Sign in required.');
      const text = rawText.trim().slice(0, VALIDATION.LIVE_COMMENT_MAX);
      if (!text) return;
      const commentRef = doc(collection(db, 'liveStreams', streamId, 'comments'));
      const { safeName, safeHandle, safeAvatar } = normalizeProfileFields(profile);
      const batch = writeBatch(db);
      batch.set(commentRef, {
        id: commentRef.id,
        streamId,
        authorUid: uid,
        authorName: safeName,
        authorHandle: safeHandle,
        authorAvatar: safeAvatar,
        text,
        kind,
        tipAmount,
        createdAt: serverTimestamp(),
      });
      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `liveStreams/${streamId}/comments/${commentRef.id}`);
      }
    },
    [uid, profile]
  );

  const checkPageHandleAvailable = useCallback(
    async (rawHandle: string, currentPageId?: string): Promise<boolean> => {
      const clean = sanitizeHandle(rawHandle);
      if (validateHandle(clean)) return false;
      try {
        const snap = await getDoc(doc(db, 'pageHandles', clean));
        if (!snap.exists()) return true;
        if (currentPageId) {
          const data = snap.data() as { pageId?: string } | undefined;
          return data?.pageId === currentPageId;
        }
        return false;
      } catch {
        return false;
      }
    },
    []
  );

  const createPage = useCallback(
    async (input: {
      name: string;
      handle: string;
      category: PageCategory;
      bio: string;
      location: string;
      website: string;
      avatarUrl: string;
      coverUrl: string;
    }): Promise<Page> => {
      if (!uid || !profile) throw new Error('Complete your profile first.');
      const name = input.name.trim();
      const nameErr = validatePageName(name);
      if (nameErr) throw new Error(nameErr);

      const handle = sanitizeHandle(input.handle);
      const handleErr = validateHandle(handle);
      if (handleErr) throw new Error(handleErr);

      const webErr = validateWebsite(input.website);
      if (webErr) throw new Error(webErr);

      const existingHandle = await getDoc(doc(db, 'pageHandles', handle));
      if (existingHandle.exists()) {
        throw new Error('This Page @handle is already taken. Choose another one.');
      }

      const pageRef = doc(collection(db, 'pages'));
      const now = serverTimestamp();
      const pageDoc = {
        id: pageRef.id,
        ownerUid: uid,
        name: name.slice(0, VALIDATION.PAGE_NAME_MAX),
        handle,
        category: input.category,
        bio: input.bio.trim().slice(0, VALIDATION.BIO_MAX),
        avatarUrl: input.avatarUrl.slice(0, VALIDATION.AVATAR_URL_MAX),
        coverUrl: input.coverUrl.slice(0, VALIDATION.COVER_URL_MAX),
        location: input.location.trim().slice(0, VALIDATION.LOCATION_MAX),
        website: input.website.trim().slice(0, VALIDATION.PAGE_WEBSITE_MAX),
        isPublic: true,
        followersCount: 0,
        postsCount: 0,
        createdAt: now,
        updatedAt: now,
      };

      const batch = writeBatch(db);
      batch.set(doc(db, 'pageHandles', handle), {
        handle,
        pageId: pageRef.id,
        ownerUid: uid,
        createdAt: now,
      });
      batch.set(pageRef, pageDoc);

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `pages/${pageRef.id}`);
      }

      const createdSnap = await getDoc(pageRef);
      return createdSnap.exists()
        ? ({ ...(createdSnap.data() as Page), id: createdSnap.id })
        : (pageDoc as unknown as Page);
    },
    [uid, profile]
  );

  const updatePage = useCallback(
    async (
      existingPage: Page,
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
    ): Promise<void> => {
      if (!uid || existingPage.ownerUid !== uid) {
        throw new Error('Only the Page owner can edit this Page.');
      }

      const name = input.name.trim();
      const nameErr = validatePageName(name);
      if (nameErr) throw new Error(nameErr);

      const newHandle = sanitizeHandle(input.handle);
      const handleErr = validateHandle(newHandle);
      if (handleErr) throw new Error(handleErr);

      const webErr = validateWebsite(input.website);
      if (webErr) throw new Error(webErr);

      const handleChanged = newHandle !== existingPage.handle;
      if (handleChanged) {
        const snap = await getDoc(doc(db, 'pageHandles', newHandle));
        if (snap.exists() && (snap.data() as { pageId?: string })?.pageId !== existingPage.id) {
          throw new Error('This Page @handle is already in use.');
        }
      }

      const now = serverTimestamp();
      const batch = writeBatch(db);
      if (handleChanged) {
        batch.set(doc(db, 'pageHandles', newHandle), {
          handle: newHandle,
          pageId: existingPage.id,
          ownerUid: uid,
          createdAt: now,
        });
        batch.delete(doc(db, 'pageHandles', existingPage.handle));
      }

      batch.update(doc(db, 'pages', existingPage.id), {
        name: name.slice(0, VALIDATION.PAGE_NAME_MAX),
        handle: newHandle,
        category: input.category,
        bio: input.bio.trim().slice(0, VALIDATION.BIO_MAX),
        avatarUrl: input.avatarUrl.slice(0, VALIDATION.AVATAR_URL_MAX),
        coverUrl: input.coverUrl.slice(0, VALIDATION.COVER_URL_MAX),
        location: input.location.trim().slice(0, VALIDATION.LOCATION_MAX),
        website: input.website.trim().slice(0, VALIDATION.PAGE_WEBSITE_MAX),
        updatedAt: now,
      });

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, `pages/${existingPage.id}`);
      }
    },
    [uid]
  );

  const deletePage = useCallback(
    async (page: Page) => {
      if (!uid || page.ownerUid !== uid) return;
      const batch = writeBatch(db);
      batch.delete(doc(db, 'pages', page.id));
      batch.delete(doc(db, 'pageHandles', page.handle));
      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `pages/${page.id}`);
      }
    },
    [uid]
  );

  const toggleFollowPage = useCallback(
    async (page: Page) => {
      if (!uid) return;
      const isFollowing = followingPageIds.has(page.id);
      const followId = `${uid}_${page.id}`;
      const followRef = doc(db, 'pageFollows', followId);
      const pageRef = doc(db, 'pages', page.id);
      const now = serverTimestamp();

      const batch = writeBatch(db);
      if (isFollowing) {
        batch.delete(followRef);
        batch.update(pageRef, { followersCount: increment(-1), updatedAt: now });
      } else {
        batch.set(followRef, {
          id: followId,
          followerUid: uid,
          pageId: page.id,
          createdAt: now,
        });
        batch.update(pageRef, { followersCount: increment(1), updatedAt: now });
      }

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `pageFollows/${followId}`);
      }
    },
    [uid, followingPageIds]
  );

  const createStory = useCallback(
    async (input: {
      mediaType: StoryMediaType;
      mediaUrl: string;
      text: string;
      bgGradient: StoryGradient;
      musicTitle?: string;
      musicArtist?: string;
      musicUrl?: string;
      musicSource?: MusicSource;
    }): Promise<void> => {
      if (!uid || !profile) throw new Error('Complete your profile first.');
      const cleanText = input.text.trim().slice(0, VALIDATION.STORY_TEXT_MAX);
      const cleanMediaUrl = input.mediaUrl.trim().slice(0, VALIDATION.MEDIA_URL_MAX);
      const cleanMusicUrl = (input.musicUrl || '').trim();

      if (input.mediaType === 'text' && !cleanText) {
        throw new Error('Write a message for your text story.');
      }
      if ((input.mediaType === 'photo' || input.mediaType === 'video') && !cleanMediaUrl) {
        throw new Error('Select a photo or video to share to your story.');
      }
      if (cleanMusicUrl) {
        const audioErr = validateAudioUrl(cleanMusicUrl);
        if (audioErr) throw new Error(audioErr);
      }

      const storyRef = doc(collection(db, 'stories'));
      const now = serverTimestamp();
      const expiresAt = Timestamp.fromMillis(Date.now() + VALIDATION.STORY_DURATION_MS);
      const { safeName, safeHandle, safeAvatar } = normalizeProfileFields(profile);

      const storyPayload: Record<string, unknown> = {
        id: storyRef.id,
        authorUid: uid,
        authorName: safeName,
        authorHandle: safeHandle,
        authorAvatar: safeAvatar,
        visibility: 'public',
        mediaType: input.mediaType,
        mediaUrl: input.mediaType === 'text' ? '' : cleanMediaUrl,
        text: cleanText,
        bgGradient: input.bgGradient,
        viewsCount: 0,
        expiresAt,
        createdAt: now,
      };

      if (cleanMusicUrl) {
        storyPayload.musicTitle = (input.musicTitle || 'Attached Music')
          .trim()
          .slice(0, VALIDATION.MUSIC_TITLE_MAX);
        storyPayload.musicArtist = (input.musicArtist || '')
          .trim()
          .slice(0, VALIDATION.MUSIC_ARTIST_MAX);
        storyPayload.musicUrl = cleanMusicUrl.slice(0, VALIDATION.MEDIA_URL_MAX);
        storyPayload.musicSource = input.musicSource || 'online';
      }

      const batch = writeBatch(db);
      batch.set(storyRef, storyPayload);

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `stories/${storyRef.id}`);
      }
    },
    [uid, profile]
  );

  const deleteStory = useCallback(
    async (storyId: string) => {
      if (!uid) return;
      try {
        const localStory = rawStories.find((s) => s.id === storyId);
        let mediaUrl = localStory?.mediaUrl || '';
        let musicUrl = localStory?.musicUrl || '';
        let authorUid = localStory?.authorUid || '';
        if (!localStory) {
          const snap = await getDoc(doc(db, 'stories', storyId));
          if (snap.exists()) {
            const data = snap.data() as Partial<Story>;
            mediaUrl = data.mediaUrl || '';
            musicUrl = data.musicUrl || '';
            authorUid = data.authorUid || '';
          }
        }
        if (authorUid && authorUid !== uid) return;

        if (mediaUrl.startsWith('/api/media/')) {
          await deleteUploadedMedia(mediaUrl, storyId, 'story');
        }
        if (musicUrl.startsWith('/api/media/')) {
          await deleteUploadedMedia(musicUrl, storyId, 'story');
        }

        await deleteDoc(doc(db, 'stories', storyId));
      } catch (error) {
        handleFirestoreError(error, OperationType.DELETE, `stories/${storyId}`);
      }
    },
    [uid, rawStories]
  );

  const markStoryViewed = useCallback(
    async (storyId: string, reaction?: StoryReaction) => {
      if (!uid || !profile || !VALIDATION.ID_PATTERN.test(storyId)) return;
      const viewRef = doc(db, 'stories', storyId, 'views', uid);
      const storyRef = doc(db, 'stories', storyId);

      setViewedStoryIds((prev) => {
        if (prev.has(storyId)) return prev;
        const next = new Set(prev);
        next.add(storyId);
        return next;
      });

      try {
        const existingSnap = await getDoc(viewRef);
        if (!existingSnap.exists()) {
          const { safeName, safeHandle, safeAvatar } = normalizeProfileFields(profile);
          const batch = writeBatch(db);
          batch.set(viewRef, {
            uid,
            storyId,
            viewerName: safeName,
            viewerHandle: safeHandle,
            viewerAvatar: safeAvatar,
            reaction: reaction ?? '',
            viewedAt: serverTimestamp(),
          });
          batch.update(storyRef, {
            viewsCount: increment(1),
          });
          await batch.commit();
        } else if (reaction !== undefined) {
          await updateDoc(viewRef, { reaction });
        }
      } catch {
        // Ignore if story expired/deleted mid-view
      }
    },
    [uid, profile]
  );

  const getStoryViewers = useCallback(
    async (storyId: string): Promise<StoryView[]> => {
      if (!uid || !VALIDATION.ID_PATTERN.test(storyId)) return [];
      try {
        const snap = await getDocs(
          query(
            collection(db, 'stories', storyId, 'views'),
            where('storyId', '==', storyId),
            limit(100)
          )
        );
        const rows = snap.docs.map((d) => d.data() as StoryView);
        return rows.sort((a, b) => {
          const aMs = a.viewedAt?.toMillis?.() ?? 0;
          const bMs = b.viewedAt?.toMillis?.() ?? 0;
          return bMs - aMs;
        });
      } catch {
        return [];
      }
    },
    [uid]
  );

  const verifyWalletPin = useCallback(
    async (pin: string): Promise<boolean> => {
      const currentUser = auth.currentUser;
      if (!currentUser) throw new Error('Please sign in again.');
      const cleanPin = pin.trim();
      if (!VALIDATION.PIN_PATTERN.test(cleanPin)) {
        throw new Error('Enter your 4-digit Wallet PIN.');
      }

      const idToken = await currentUser.getIdToken();
      const resp = await fetch('/api/wallet/pin/verify', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Firebase-Auth': idToken,
        },
        body: JSON.stringify({
          pin: cleanPin,
          pinHash: settings?.pinHash || '',
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        valid?: boolean;
        error?: string;
      };

      if (!resp.ok || !data.valid) {
        throw new Error(data.error || 'Incorrect 4-digit Wallet PIN.');
      }
      return true;
    },
    [settings?.pinHash]
  );

  return {
    posts,
    profiles,
    followingIds,
    postReactions,
    likedPostIds,
    conversations,
    liveStreams,
    pages,
    followingPageIds,
    stories,
    viewedStoryIds,
    transactions,
    blockedUsers,
    loadingFeed,
    socialQuotaExceeded,
    publishPost,
    deletePost,
    toggleReaction,
    toggleLike,
    addComment,
    toggleFollow,
    blockUser,
    unblockUser,
    submitSupportTicket,
    sendDirectMessage,
    markConversationRead,
    toggleMessageReaction,
    editDirectMessage,
    unsendDirectMessage,
    lookupPaymentRecipient,
    initializePaystackDeposit,
    verifyPaystackDeposit,
    cancelPaystackDeposit,
    getNigerianBanks,
    resolveBankAccount,
    getBankReceiveAccount,
    checkBankReceiveDeposits,
    executeWalletTransaction,
    verifyWalletPin,
    startLiveStream,
    updateLiveLayout,
    endLiveStream,
    joinLiveViewer,
    leaveLiveViewer,
    likeLiveStream,
    sendLiveComment,
    checkPageHandleAvailable,
    createPage,
    updatePage,
    deletePage,
    toggleFollowPage,
    createStory,
    deleteStory,
    markStoryViewed,
    getStoryViewers,
  };
}

export function usePostComments(postId: string | null) {
  const [comments, setComments] = useState<PostComment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!postId) {
      setComments([]);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    const path = `posts/${postId}/comments`;
    const unsub = onSnapshot(
      query(collection(db, 'posts', postId, 'comments'), where('postId', '==', postId), limit(40)),
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as PostComment);
        setComments(sortByTimestampAsc(rows));
        setError(null);
        setLoading(false);
      },
      (err) => {
        console.error('Failed to load post comments:', path, err);
        setError(
          isFirestoreQuotaError(err)
            ? 'Database daily read limit reached. Try again after quota resets.'
            : 'Unable to load comments right now.'
        );
        setLoading(false);
      }
    );
    return unsub;
  }, [postId]);

  return { comments, loading, error };
}

export function useConversationMessages(conversationId: string | null, currentUid: string | null) {
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!conversationId || !currentUid) {
      setMessages([]);
      setError(null);
      return;
    }
    setLoading(true);
    setError(null);
    const path = `conversations/${conversationId}/messages`;
    const unsub = onSnapshot(
      query(
        collection(db, 'conversations', conversationId, 'messages'),
        where('participantUids', 'array-contains', currentUid),
        limit(100)
      ),
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as DirectMessage);
        setMessages(sortByTimestampAsc(rows));
        setError(null);
        setLoading(false);
      },
      (err) => {
        console.error('Failed to load conversation messages:', path, err);
        setError(
          isFirestoreQuotaError(err)
            ? 'Database daily read limit reached. Try again after quota resets.'
            : 'Unable to load messages for this chat right now.'
        );
        setLoading(false);
      }
    );
    return unsub;
  }, [conversationId, currentUid]);

  return { messages, loading, error };
}

export function useLiveComments(streamId: string | null) {
  const [comments, setComments] = useState<LiveComment[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!streamId) {
      setComments([]);
      return;
    }
    setLoading(true);
    const path = `liveStreams/${streamId}/comments`;
    const unsub = onSnapshot(
      query(
        collection(db, 'liveStreams', streamId, 'comments'),
        where('streamId', '==', streamId),
        limit(40)
      ),
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as LiveComment);
        setComments(sortByTimestampAsc(rows));
        setLoading(false);
      },
      (error) => {
        setLoading(false);
        console.warn('Unable to load live comments:', path, error);
      }
    );
    return unsub;
  }, [streamId]);

  return { comments, loading };
}
