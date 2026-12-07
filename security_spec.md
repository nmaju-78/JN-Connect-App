# JN CONNECT Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **PII Isolation**: `users/{userId}` holds `email` and `phone` and is strictly readable/writable only by `userId == request.auth.uid`. Public discovery reads `publicProfiles/{userId}` which contains zero PII.
2. **Handle Uniqueness & Identity Integrity**: `handles/{handle}` can only be created if unused and `uid == request.auth.uid`. Every author/sender/follower field in `posts`, `comments`, `likes`, `follows`, `conversations`, `messages`, and `walletTransactions` must match `request.auth.uid`.
3. **Atomic Counters**: `posts/{postId}.likesCount` and `commentsCount`, and `publicProfiles/{userId}.followersCount`, `followingCount`, and `postsCount` can only increment/decrement by `1` when accompanied atomically in the same batch by creating/deleting the corresponding `likes`, `comments`, `follows`, or `posts` document (`existsAfter` / `getAfter`).
4. **Financial Conservation & Privacy**:
   - `wallets/{userId}` cannot be listed (`allow list: if false`) and can only be read (`get`) by the owner.
   - Initial wallet creation is locked to `balance == 500`, `totalSent == 0`, `totalReceived == 0`.
   - Every wallet balance mutation must match an atomic `walletTransactions/{txId}` document created in the same batch (`existsAfter` / `getAfter`) with positive bounded `amount` (`0 < amount <= 50000`), preventing arbitrary balance inflation or negative balances (`balance >= 0`).
   - P2P transfers strictly debit sender by `tx.amount` and credit recipient by `tx.amount` in one atomic batch.
5. **Private Messaging Master Gate**: `conversations/{conversationId}` and its `messages/{messageId}` subcollection are readable/writable exclusively by the two participants listed in `participantUids` (`size == 2`).
6. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must equal `request.time`.

## 2. The "Dirty Dozen" Attack Payloads
1. **PII Read Leak**: User B attempts `getDoc(doc(db, 'users', userA_uid))` -> `PERMISSION_DENIED`.
2. **Wallet Balance Spoofing**: User A attempts `updateDoc(doc(db, 'wallets', userA_uid), { balance: 999999, updatedAt: serverTimestamp() })` without an atomic `walletTransactions` document -> `PERMISSION_DENIED`.
3. **Shadow Field Injection on Profile**: User A creates `publicProfiles/{uid}` with extra field `{ isVerifiedAdmin: true }` -> `PERMISSION_DENIED` (`hasOnly` check).
4. **Author Spoofing on Post**: User A creates `posts/{postId}` with `authorUid: userB_uid` -> `PERMISSION_DENIED`.
5. **Fake Likes Inflation**: User A updates `posts/{postId}` to `likesCount: existing.likesCount + 500` -> `PERMISSION_DENIED`.
6. **Unauthorized Post Edit**: User B updates User A's post `caption` -> `PERMISSION_DENIED`.
7. **Unauthorized DM Eavesdrop**: User C calls `getDocs(collection(db, 'conversations', convAB_id, 'messages'))` -> `PERMISSION_DENIED` (Master Gate parent `get()`).
8. **Blanket Conversation Scraping**: User C queries `collection(db, 'conversations')` without filtering by `participantUids` -> `PERMISSION_DENIED`.
9. **Self-Follow Counter Manipulation**: User A creates `follows/{A_A}` (`followerUid == followingUid`) -> `PERMISSION_DENIED`.
10. **Transaction History Tampering**: User A updates or deletes a completed `walletTransactions/{txId}` -> `PERMISSION_DENIED` (terminal status & immutability).
11. **Oversized ID Poisoning**: User A writes `posts/{200-char-invalid-id}` -> `PERMISSION_DENIED` (`isValidId`).
12. **Unverified Email Write**: Auth token with `email_verified: false` attempts to create a post -> `PERMISSION_DENIED`.
