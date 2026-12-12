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
import { auth, db, handleFirestoreError, OperationType } from '../firebase';
import { deleteUploadedMedia } from '../lib/media';
import {
  deriveAccountNumber,
  formatCurrency,
  getLiveEligibility,
  hashPhoneLookupKey,
  sanitizeHandle,
  validateAmount,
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
  FollowRelation,
  LiveComment,
  LiveStream,
  LiveTopic,
  MediaType,
  Page,
  PageCategory,
  PageFollow,
  PaymentDirectoryEntry,
  Post,
  PostCategory,
  PostComment,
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
  const [likedPostIds, setLikedPostIds] = useState<Set<string>>(new Set());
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
  const [pendingPostIds, setPendingPostIds] = useState<Set<string>>(new Set());
  const demoResetLastTxRef = useRef<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setStoryNowMs(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!uid || !profile) {
      setRawPosts([]);
      setPendingPostIds(new Set());
      setRawProfiles([]);
      setFollowingIds(new Set());
      setLikedPostIds(new Set());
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
      demoResetLastTxRef.current = null;
      return;
    }

    setLoadingFeed(true);
    setTransactionsLoaded(false);

    const unsubPosts = onSnapshot(
      query(collection(db, 'posts'), where('visibility', '==', 'public'), limit(60)),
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
        handleFirestoreError(error, OperationType.LIST, 'posts');
      }
    );

    const unsubProfiles = onSnapshot(
      query(collection(db, 'publicProfiles'), where('isPublic', '==', true), limit(50)),
      (snap) => {
        setRawProfiles(snap.docs.map((d) => d.data() as PublicProfile));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'publicProfiles');
      }
    );

    const unsubFollows = onSnapshot(
      query(collection(db, 'follows'), where('followerUid', '==', uid), limit(200)),
      (snap) => {
        const set = new Set<string>();
        snap.docs.forEach((d) => {
          const rel = d.data() as FollowRelation;
          set.add(rel.followingUid);
        });
        setFollowingIds(set);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'follows');
      }
    );

    const unsubConversations = onSnapshot(
      query(collection(db, 'conversations'), where('participantUids', 'array-contains', uid), limit(50)),
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as Conversation);
        setRawConversations(sortByTimestampDesc(rows, 'updatedAt'));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'conversations');
      }
    );

    const unsubTransactions = onSnapshot(
      query(collection(db, 'walletTransactions'), where('participantUids', 'array-contains', uid), limit(100)),
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as WalletTransaction);
        setTransactions(sortByTimestampDesc(rows, 'createdAt'));
        setTransactionsLoaded(true);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'walletTransactions');
      }
    );

    const unsubBlocks = onSnapshot(
      query(collection(db, 'blocks'), where('blockerUid', '==', uid), limit(100)),
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as BlockedUser);
        setBlockedUsers(sortByTimestampDesc(rows, 'createdAt'));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'blocks');
      }
    );

    const unsubLiveStreams = onSnapshot(
      query(collection(db, 'liveStreams'), where('status', 'in', ['live', 'ended']), limit(40)),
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
        handleFirestoreError(error, OperationType.LIST, 'liveStreams');
      }
    );

    const unsubPages = onSnapshot(
      query(collection(db, 'pages'), where('isPublic', '==', true), limit(60)),
      (snap) => {
        const rows = snap.docs.map((d) => ({ ...(d.data() as Page), id: d.id }));
        setRawPages(sortByTimestampDesc(rows, 'createdAt'));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'pages');
      }
    );

    const unsubPageFollows = onSnapshot(
      query(collection(db, 'pageFollows'), where('followerUid', '==', uid), limit(200)),
      (snap) => {
        const set = new Set<string>();
        snap.docs.forEach((d) => {
          const rel = d.data() as PageFollow;
          if (rel.pageId) set.add(rel.pageId);
        });
        setFollowingPageIds(set);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'pageFollows');
      }
    );

    const unsubStories = onSnapshot(
      query(collection(db, 'stories'), where('visibility', '==', 'public'), limit(100)),
      (snap) => {
        const rows = snap.docs.map((d) => ({ ...(d.data() as Story), id: d.id }));
        const pending = new Set(
          snap.docs.filter((d) => d.metadata.hasPendingWrites).map((d) => d.id)
        );
        setPendingStoryIds(pending);
        setRawStories(sortByTimestampDesc(rows, 'createdAt'));
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, 'stories');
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
  }, [uid, profile]);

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
        .slice(0, 60)
        .filter((s) => !pendingStoryIds.has(s.id) && VALIDATION.ID_PATTERN.test(s.id))
        .map((s) => s.id),
    [stories, pendingStoryIds]
  );
  const storySyncKey = storySyncIds.join(',');

  useEffect(() => {
    if (!uid || !profile || storySyncIds.length === 0) {
      if (!uid || !profile) setViewedStoryIds(new Set());
      return;
    }

    let cancelled = false;
    const syncStoryViews = async () => {
      try {
        const results = await Promise.all(
          storySyncIds.map(async (storyId) => {
            try {
              const snap = await getDoc(doc(db, 'stories', storyId, 'views', uid));
              return snap.exists() ? storyId : null;
            } catch {
              return null;
            }
          })
        );
        if (!cancelled) {
          setViewedStoryIds((prev) => {
            const next = new Set(results.filter((id): id is string => Boolean(id)));
            prev.forEach((id) => {
              if (pendingStoryIds.has(id)) next.add(id);
            });
            return next;
          });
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
  }, [uid, Boolean(profile), storySyncKey]);

  const likeSyncIds = useMemo(
    () =>
      posts
        .slice(0, 40)
        .filter(
          (p) =>
            p.likesCount > 0 &&
            !pendingPostIds.has(p.id) &&
            VALIDATION.ID_PATTERN.test(p.id)
        )
        .map((p) => p.id),
    [posts, pendingPostIds]
  );
  const likeSyncKey = likeSyncIds.join(',');

  // Hydrate per-post like status for current user
  useEffect(() => {
    if (!uid || !profile) {
      setLikedPostIds(new Set());
      return;
    }

    if (likeSyncIds.length === 0) {
      setLikedPostIds((prev) => {
        const preserved = new Set<string>();
        prev.forEach((id) => {
          if (pendingPostIds.has(id)) preserved.add(id);
        });
        return preserved;
      });
      return;
    }

    let cancelled = false;
    const syncLikes = async () => {
      try {
        const results = await Promise.all(
          likeSyncIds.map(async (postId) => {
            try {
              const snap = await getDoc(doc(db, 'posts', postId, 'likes', uid));
              return snap.exists() ? postId : null;
            } catch (err) {
              const code = (err as { code?: string } | null)?.code || '';
              if (
                code === 'permission-denied' ||
                code === 'not-found' ||
                code === 'unavailable'
              ) {
                return null;
              }
              throw err;
            }
          })
        );
        if (!cancelled) {
          const next = new Set(results.filter((id): id is string => Boolean(id)));
          setLikedPostIds((prev) => {
            prev.forEach((id) => {
              if (pendingPostIds.has(id)) next.add(id);
            });
            return next;
          });
        }
      } catch (error) {
        if (!cancelled) {
          handleFirestoreError(error, OperationType.GET, 'posts/likes');
        }
      }
    };
    void syncLikes();

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uid, Boolean(profile), likeSyncKey]);

  const publishPost = useCallback(
    async (input: {
      caption: string;
      mediaType: MediaType;
      mediaUrl: string;
      category: PostCategory;
      page?: Page | null;
    }) => {
      if (!uid || !profile) throw new Error('Complete your profile first.');
      const capErr = validateCaption(input.caption, input.mediaType);
      if (capErr) throw new Error(capErr);
      if (input.page && input.page.ownerUid !== uid) {
        throw new Error('Only the owner of this Page can publish posts on it.');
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
        commentsCount: 0,
        createdAt: now,
        updatedAt: now,
      };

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
        let authorUid = localPost?.authorUid || '';
        let pageId = localPost?.pageId || '';
        if (!localPost) {
          const snap = await getDoc(doc(db, 'posts', postId));
          if (snap.exists()) {
            const data = snap.data() as Partial<Post>;
            mediaUrl = data.mediaUrl || '';
            authorUid = data.authorUid || '';
            pageId = data.pageId || '';
          }
        }
        if (authorUid && authorUid !== uid) return;

        if (mediaUrl.startsWith('/api/media/')) {
          await deleteUploadedMedia(mediaUrl, postId);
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

  const toggleLike = useCallback(
    async (postId: string) => {
      if (!uid) return;
      const alreadyLiked = likedPostIds.has(postId);
      const likeRef = doc(db, 'posts', postId, 'likes', uid);
      const postRef = doc(db, 'posts', postId);
      const batch = writeBatch(db);

      if (alreadyLiked) {
        batch.delete(likeRef);
        batch.update(postRef, {
          likesCount: increment(-1),
          updatedAt: serverTimestamp(),
        });
      } else {
        batch.set(likeRef, {
          uid,
          postId,
          createdAt: serverTimestamp(),
        });
        batch.update(postRef, {
          likesCount: increment(1),
          updatedAt: serverTimestamp(),
        });
      }

      setLikedPostIds((prev) => {
        const next = new Set(prev);
        if (alreadyLiked) next.delete(postId);
        else next.add(postId);
        return next;
      });

      try {
        await batch.commit();
      } catch (error) {
        setLikedPostIds((prev) => {
          const next = new Set(prev);
          if (alreadyLiked) next.add(postId);
          else next.delete(postId);
          return next;
        });
        handleFirestoreError(error, OperationType.WRITE, `posts/${postId}/likes/${uid}`);
      }
    },
    [uid, likedPostIds]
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
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, `posts/${postId}/comments/${commentRef.id}`);
      }
    },
    [uid, profile]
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
      messageType: 'text' | 'payment' = 'text',
      paymentAmount = 0
    ) => {
      if (!uid || !profile || target.uid === uid) return;
      const text = rawText.trim().slice(0, VALIDATION.MESSAGE_MAX);
      if (!text) return;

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

      let convExists = false;
      try {
        const snap = await getDoc(convRef);
        convExists = snap.exists();
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, `conversations/${convId}`);
      }

      const batch = writeBatch(db);
      if (!convExists) {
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
          lastMessage: text.slice(0, 500),
          lastSenderUid: uid,
          createdAt: now,
          updatedAt: now,
        });
      } else {
        batch.update(convRef, {
          lastMessage: text.slice(0, 500),
          lastSenderUid: uid,
          updatedAt: now,
        });
      }

      batch.set(msgRef, {
        id: msgRef.id,
        conversationId: convId,
        participantUids: sorted,
        senderUid: uid,
        text,
        messageType,
        paymentAmount,
        createdAt: now,
      });

      try {
        await batch.commit();
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, `conversations/${convId}/messages/${msgRef.id}`);
      }
    },
    [uid, profile]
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

      if (!settings?.pinSet) {
        throw new Error('Set up a 4-digit Wallet PIN in Security / Wallet PIN Settings before making payments.');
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
    async (input: { title: string; topic: LiveTopic }): Promise<string> => {
      if (!uid || !profile) throw new Error('Complete your profile first.');
      const eligibility = getLiveEligibility(profile.followersCount, profile.createdAt);
      if (!eligibility.isEligible) {
        throw new Error(
          `Going Live requires at least ${VALIDATION.LIVE_MIN_FOLLOWERS.toLocaleString()} followers/friends or an account at least ${VALIDATION.LIVE_MIN_ACCOUNT_MONTHS} months (${VALIDATION.LIVE_MIN_ACCOUNT_DAYS} days) old.`
        );
      }
      const cleanTitle = input.title.trim().slice(0, VALIDATION.LIVE_TITLE_MAX);
      if (cleanTitle.length < VALIDATION.LIVE_TITLE_MIN) {
        throw new Error(`Enter a live title (${VALIDATION.LIVE_TITLE_MIN}–${VALIDATION.LIVE_TITLE_MAX} characters).`);
      }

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
    }): Promise<void> => {
      if (!uid || !profile) throw new Error('Complete your profile first.');
      const cleanText = input.text.trim().slice(0, VALIDATION.STORY_TEXT_MAX);
      const cleanMediaUrl = input.mediaUrl.trim().slice(0, VALIDATION.MEDIA_URL_MAX);

      if (input.mediaType === 'text' && !cleanText) {
        throw new Error('Write a message for your text story.');
      }
      if ((input.mediaType === 'photo' || input.mediaType === 'video') && !cleanMediaUrl) {
        throw new Error('Select a photo or video to share to your story.');
      }

      const storyRef = doc(collection(db, 'stories'));
      const now = serverTimestamp();
      const expiresAt = Timestamp.fromMillis(Date.now() + VALIDATION.STORY_DURATION_MS);
      const { safeName, safeHandle, safeAvatar } = normalizeProfileFields(profile);

      const batch = writeBatch(db);
      batch.set(storyRef, {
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
      });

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
        let authorUid = localStory?.authorUid || '';
        if (!localStory) {
          const snap = await getDoc(doc(db, 'stories', storyId));
          if (snap.exists()) {
            const data = snap.data() as Partial<Story>;
            mediaUrl = data.mediaUrl || '';
            authorUid = data.authorUid || '';
          }
        }
        if (authorUid && authorUid !== uid) return;

        if (mediaUrl.startsWith('/api/media/')) {
          await deleteUploadedMedia(mediaUrl, storyId, 'story');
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
    publishPost,
    deletePost,
    toggleLike,
    addComment,
    toggleFollow,
    blockUser,
    unblockUser,
    submitSupportTicket,
    sendDirectMessage,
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
      query(collection(db, 'posts', postId, 'comments'), where('postId', '==', postId), limit(60)),
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as PostComment);
        setComments(sortByTimestampAsc(rows));
        setError(null);
        setLoading(false);
      },
      (err) => {
        console.error('Failed to load post comments:', path, err);
        setError('Unable to load comments right now.');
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
        setError('Unable to load messages for this chat right now.');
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
        limit(100)
      ),
      (snap) => {
        const rows = snap.docs.map((d) => d.data() as LiveComment);
        setComments(sortByTimestampAsc(rows));
        setLoading(false);
      },
      (error) => {
        handleFirestoreError(error, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [streamId]);

  return { comments, loading };
}
