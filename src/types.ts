import type { Timestamp } from 'firebase/firestore';

export type AppTab = 'feed' | 'live' | 'pages' | 'reels' | 'wallet' | 'messages' | 'profile' | 'settings';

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
  biometricCredentialId?: string;
  biometricPublicKey?: string;
  biometricType?: '' | 'webauthn' | 'android_ecdsa';
  biometricLabel?: string;
  biometricEnrolledAt?: string;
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
export type PostReaction = '❤️' | '👍' | '😂' | '😮' | '😢' | '🔥';
export type MusicSource = '' | 'file' | 'online' | 'library';

export interface MusicCatalogTrack {
  id: string;
  title: string;
  artist: string;
  genre: string;
  bpm: number;
  durationSec: number;
  url: string;
}

export interface RememberedAccount {
  uid: string;
  displayName: string;
  handle: string;
  avatarUrl: string;
  email: string;
  phone: string;
  providerId: 'google.com' | 'password' | 'phone';
  lastSignedInAt: number;
}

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
  pageId?: string;
  pageName?: string;
  pageHandle?: string;
  pageAvatar?: string;
  likesCount: number;
  reactionCounts?: Partial<Record<PostReaction, number>>;
  commentsCount: number;
  musicTitle?: string;
  musicArtist?: string;
  musicUrl?: string;
  musicSource?: MusicSource;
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

export type DirectMessageType = 'text' | 'image' | 'video' | 'audio' | 'payment' | 'gif' | 'sticker' | 'call';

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
  lastMessageType?: DirectMessageType;
  lastSenderUid: string;
  lastReadAtA?: Timestamp;
  lastReadAtB?: Timestamp;
  unreadCountA?: number;
  unreadCountB?: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface DirectMessage {
  id: string;
  conversationId: string;
  participantUids: string[];
  senderUid: string;
  text: string;
  messageType: DirectMessageType;
  paymentAmount: number;
  mediaUrl?: string;
  mediaDurationSec?: number;
  replyToId?: string;
  replyToSenderUid?: string;
  replyToText?: string;
  reactions?: Record<string, string>;
  edited?: boolean;
  editedAt?: Timestamp;
  deleted?: boolean;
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

export type LiveTopic =
  | 'General'
  | 'Music & Culture'
  | 'Business & Tech'
  | 'Faith & Community'
  | 'Sports & Gaming'
  | 'Q&A';

export type LiveStatus = 'live' | 'ended';
export type LiveLayoutMode = 'solo' | 'split' | 'game_pip' | 'multi_grid';
export type LiveBroadcastSource = 'camera' | 'game_screen' | 'camera_plus_game';

export interface LiveStream {
  id: string;
  hostUid: string;
  hostName: string;
  hostHandle: string;
  hostAvatar: string;
  hostFollowersCount: number;
  title: string;
  topic: LiveTopic;
  status: LiveStatus;
  viewerCount: number;
  likesCount: number;
  layoutMode?: LiveLayoutMode;
  broadcastSource?: LiveBroadcastSource;
  gameTitle?: string;
  startedAt: Timestamp;
  updatedAt: Timestamp;
}

export interface LiveComment {
  id: string;
  streamId: string;
  authorUid: string;
  authorName: string;
  authorHandle: string;
  authorAvatar: string;
  text: string;
  kind: 'chat' | 'tip';
  tipAmount: number;
  createdAt: Timestamp;
}

export interface LiveViewer {
  uid: string;
  streamId: string;
  displayName: string;
  handle: string;
  avatarUrl: string;
  joinedAt: Timestamp;
}

export type PageCategory =
  | 'Business & Brand'
  | 'Creator & Public Figure'
  | 'Community'
  | 'Media & Entertainment'
  | 'Local Shop'
  | 'Nonprofit';

export interface Page {
  id: string;
  ownerUid: string;
  name: string;
  handle: string;
  category: PageCategory;
  bio: string;
  avatarUrl: string;
  coverUrl: string;
  location: string;
  website: string;
  isPublic: boolean;
  followersCount: number;
  postsCount: number;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PageFollow {
  id: string;
  followerUid: string;
  pageId: string;
  createdAt: Timestamp;
}

export type StoryMediaType = 'photo' | 'video' | 'text';
export type StoryGradient = 'emerald' | 'slate' | 'sunset' | 'indigo' | 'rose';
export type StoryReaction = '' | '❤️' | '🔥' | '👏' | '😂' | '😮';

export interface Story {
  id: string;
  authorUid: string;
  authorName: string;
  authorHandle: string;
  authorAvatar: string;
  visibility: 'public';
  mediaType: StoryMediaType;
  mediaUrl: string;
  text: string;
  bgGradient: StoryGradient;
  musicTitle?: string;
  musicArtist?: string;
  musicUrl?: string;
  musicSource?: MusicSource;
  viewsCount: number;
  expiresAt: Timestamp;
  createdAt: Timestamp;
}

export interface StoryView {
  uid: string;
  storyId: string;
  viewerName: string;
  viewerHandle: string;
  viewerAvatar: string;
  reaction: StoryReaction;
  viewedAt: Timestamp;
}
