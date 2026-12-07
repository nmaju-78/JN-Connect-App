import type { Timestamp } from 'firebase/firestore';

export type AppTab = 'feed' | 'reels' | 'wallet' | 'messages' | 'profile' | 'settings';

export type PrivacyLevel = 'public' | 'followers' | 'only_me';

export type RelationshipStatus =
  | ''
  | 'Single'
  | 'In a relationship'
  | 'Engaged'
  | 'Married'
  | 'Complicated'
  | 'Prefer not to say';

export interface UserAccount {
  uid: string;
  email: string;
  phone?: string;
  handle: string;
  displayName: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PublicProfile {
  uid: string;
  handle: string;
  displayName: string;
  bio: string;
  work?: string;
  school?: string;
  relationshipStatus?: RelationshipStatus;
  avatarUrl: string;
  coverUrl?: string;
  location: string;
  accountNumber?: string;
  privacyBio?: PrivacyLevel;
  privacyWork?: PrivacyLevel;
  privacySchool?: PrivacyLevel;
  privacyRelationship?: PrivacyLevel;
  privacyLocation?: PrivacyLevel;
  isPublic: boolean;
  followersCount: number;
  followingCount: number;
  postsCount: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface UserSettings {
  uid: string;
  notifyLikes: boolean;
  notifyComments: boolean;
  notifyMessages: boolean;
  notifyPayments: boolean;
  twoFactorPrompt: boolean;
  loginAlerts: boolean;
  biometricLock: boolean;
  profileDiscoverable: boolean;
  allowDmsFrom: 'everyone' | 'followers';
  privacyPhoneLookup: boolean;
  pinHash: string;
  pinSet: boolean;
  pinUpdatedAt: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PaymentDirectoryEntry {
  lookupKey: string;
  uid: string;
  handle: string;
  displayName: string;
  avatarUrl: string;
  accountNumber: string;
  updatedAt: Timestamp;
}

export interface BlockedUser {
  id: string;
  blockerUid: string;
  blockedUid: string;
  blockedName: string;
  blockedHandle: string;
  blockedAvatar: string;
  createdAt: Timestamp;
}

export type SupportCategory = 'Wallet & Payments' | 'Account & Security' | 'Feed & Video' | 'Other';

export interface SupportTicket {
  id: string;
  uid: string;
  category: SupportCategory;
  subject: string;
  message: string;
  status: 'submitted';
  createdAt: Timestamp;
}

export type MediaType = 'text' | 'photo' | 'video';
export type PostCategory = 'Moment' | 'Reel' | 'Update';

export interface Post {
  id: string;
  authorUid: string;
  authorName: string;
  authorHandle: string;
  authorAvatar: string;
  visibility: 'public';
  mediaType: MediaType;
  mediaUrl: string;
  caption: string;
  category: PostCategory;
  likesCount: number;
  commentsCount: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PostComment {
  id: string;
  postId: string;
  authorUid: string;
  authorName: string;
  authorHandle: string;
  authorAvatar: string;
  text: string;
  createdAt: Timestamp;
}

export interface FollowRelation {
  id: string;
  followerUid: string;
  followingUid: string;
  createdAt: Timestamp;
}

export interface Conversation {
  id: string;
  participantUids: string[];
  participantA: string;
  participantB: string;
  participantAName: string;
  participantBName: string;
  participantAHandle: string;
  participantBHandle: string;
  participantAAvatar: string;
  participantBAvatar: string;
  lastMessage: string;
  lastSenderUid: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface DirectMessage {
  id: string;
  conversationId: string;
  participantUids: string[];
  senderUid: string;
  text: string;
  messageType: 'text' | 'payment';
  paymentAmount: number;
  createdAt: Timestamp;
}

export interface Wallet {
  uid: string;
  balance: number;
  currency: 'NGN' | 'USD';
  totalSent: number;
  totalReceived: number;
  lastTxId: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type TransactionType =
  | 'transfer'
  | 'topup'
  | 'bill_pay'
  | 'withdrawal'
  | 'airtime'
  | 'data'
  | 'electricity'
  | 'cable_tv';

export type TransactionStatus = 'completed' | 'pending' | 'failed' | 'cancelled';

export interface WalletTransaction {
  id: string;
  senderUid: string;
  recipientUid: string;
  participantUids: string[];
  type: TransactionType;
  amount: number;
  currency: 'NGN' | 'USD';
  title: string;
  note: string;
  counterpartyName: string;
  counterpartyHandle: string;
  status: TransactionStatus;
  reference?: string;
  paystackReference?: string;
  gatewayStatus?: string;
  provider?: string;
  targetIdentifier?: string;
  packageName?: string;
  tokenCode?: string;
  sandboxMode?: boolean;
  idempotencyKey?: string;
  createdAt: Timestamp;
}
