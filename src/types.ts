import type { Timestamp } from 'firebase/firestore';

export type AppTab =
  | 'feed'
  | 'friends'
  | 'live'
  | 'pages'
  | 'reels'
  | 'wallet'
  | 'messages'
  | 'notifications'
  | 'pro'
  | 'profile'
  | 'settings';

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

export type AppNotificationType =
  | 'like'
  | 'comment'
  | 'follow'
  | 'message'
  | 'call'
  | 'wallet'
  | 'group'
  | 'pro'
  | 'system';

export interface AppNotification {
  id: string;
  targetUid: string;
  actorUid: string;
  actorName: string;
  actorHandle: string;
  actorAvatar: string;
  type: AppNotificationType;
  title: string;
  body: string;
  targetTab: AppTab;
  targetRefId?: string;
  isRead: boolean;
  createdAt: Timestamp;
}

export interface SavedPost {
  id: string;
  uid: string;
  postId: string;
  category: PostCategory;
  createdAt: Timestamp;
}

export type CallLogStatus = 'completed' | 'missed' | 'declined' | 'unavailable';

export interface CallLogEntry {
  id: string;
  participantUids: string[];
  callerUid: string;
  calleeUid: string;
  callerName: string;
  callerHandle: string;
  callerAvatar: string;
  calleeName: string;
  calleeHandle: string;
  calleeAvatar: string;
  mode: 'audio' | 'video';
  status: CallLogStatus;
  durationSec: number;
  createdAt: Timestamp;
}

export interface GroupChat {
  id: string;
  name: string;
  description: string;
  avatarUrl: string;
  creatorUid: string;
  memberUids: string[];
  lastMessage: string;
  lastSenderUid: string;
  lastSenderName: string;
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export type GroupMessageType = 'text' | 'image' | 'poll' | 'system';

export interface GroupMessage {
  id: string;
  groupId: string;
  memberUids: string[];
  senderUid: string;
  senderName: string;
  senderHandle: string;
  senderAvatar: string;
  messageType: GroupMessageType;
  text: string;
  mediaUrl?: string;
  pollQuestion?: string;
  pollOptions?: string[];
  pollVotes?: Record<string, number>;
  createdAt: Timestamp;
}

export type ProPlanId = 'free' | 'monthly' | 'yearly' | 'owner';

export interface ProPlanItem {
  id: 'monthly' | 'yearly';
  name: string;
  priceNgn: number;
  durationDays: number;
  savingsLabel: string;
  badge: string;
}

export interface ProFeatureFlags {
  verifiedBadge: boolean;
  instantLive: boolean;
  multiLayoutLive: boolean;
  brandedQrCard: boolean;
  unlimitedGroupsAndPolls: boolean;
  highTransferLimit: boolean;
  adFreeFeed?: boolean;
}

export interface SubscriptionStatus {
  isPro: boolean;
  isOwner: boolean;
  plan: ProPlanId;
  expiresAtMs: number | null;
  paystackRef: string;
  paymentMode: 'live' | 'test' | 'unconfigured';
  dailyBankTransferUsed: number;
  features: ProFeatureFlags;
  limits: {
    dailyBankTransferNgn: number;
    maxGroupMembers: number;
    maxGroupsCreated: number;
  };
}

export type AdPackageId = 'starter' | 'growth' | 'business';
export type AdCtaLabel =
  | 'Learn More'
  | 'Shop Now'
  | 'Message Us'
  | 'Visit Profile'
  | 'Upgrade to Pro'
  | 'Start an Ad';
export type AdStatus = 'active' | 'paused' | 'pending_review' | 'pending_payment' | 'ended';

export interface AdPackageItem {
  id: AdPackageId;
  name: string;
  priceNgn: number;
  durationDays: number;
  maxImpressions: number;
  description: string;
  badge: string;
}

export interface FeedAdItem {
  id: string;
  sponsorName: string;
  sponsorHandle: string;
  sponsorAvatar: string;
  headline: string;
  body: string;
  imageUrl: string;
  ctaLabel: AdCtaLabel;
  targetUrl: string;
  isHouseAd: boolean;
  sourcePostId?: string;
}

export interface AdCampaignRecord extends FeedAdItem {
  ownerUid: string;
  packageId: AdPackageId | 'house';
  amountPaidNgn: number;
  paystackRef: string;
  maxImpressions: number;
  impressions: number;
  clicks: number;
  ctr: number;
  status: AdStatus;
  createdAtMs: number;
  expiresAtMs: number;
}

export interface MonetizationSettings {
  adsEnabled: boolean;
  adsFrequency: number;
  adsenseClientId: string;
  adsenseSlotId: string;
  allowSelfServeAds: boolean;
}

export interface OwnerRevenueTransaction {
  id: string;
  kind: 'subscription' | 'advertising' | 'live_gift';
  label: string;
  amountNgn: number;
  reference: string;
  createdAtMs: number;
}

export interface OwnerRevenueDashboard {
  paymentMode: 'live' | 'test' | 'unconfigured';
  summary: {
    totalRevenueNgn: number;
    subscriptionRevenueNgn: number;
    adRevenueNgn: number;
    liveGiftFeeRevenueNgn?: number;
    totalGiftsCoins?: number;
    activeSubscribers: number;
    monthlySubscribers: number;
    yearlySubscribers: number;
    mrrEstimateNgn: number;
    activeAdsCount: number;
    totalImpressions: number;
    totalClicks: number;
    avgCtr: number;
  };
  settings: MonetizationSettings;
  campaigns: AdCampaignRecord[];
  recentTransactions: OwnerRevenueTransaction[];
}

export interface BoostPostDraft {
  sourcePostId?: string;
  headline: string;
  body: string;
  imageUrl: string;
  targetUrl: string;
  ctaLabel?: AdCtaLabel;
}

export interface LiveGiftItem {
  id: string;
  name: string;
  emoji: string;
  coins: number;
  priceNgn: number;
  tier: 'classic' | 'premium' | 'luxury';
  accent: string;
}

export interface CoinRechargePack {
  id: string;
  coins: number;
  bonusCoins: number;
  totalCoins: number;
  priceNgn: number;
  badge: string;
}

export interface LiveCoinWallet {
  uid: string;
  coins: number;
  earnedCoins: number;
  earnedNgn: number;
  totalSentCoins: number;
  totalRechargedCoins: number;
  totalRechargedNgn: number;
  updatedAtMs: number;
}

export interface LiveCoinRechargeRecord {
  id: string;
  uid: string;
  packId: string;
  coins: number;
  amountNgn: number;
  reference: string;
  createdAtMs: number;
}

export interface SentLiveGiftEvent {
  id: string;
  streamId: string;
  hostUid: string;
  hostName: string;
  senderUid: string;
  senderName: string;
  senderHandle: string;
  senderAvatar: string;
  giftId: string;
  giftName: string;
  giftEmoji: string;
  giftTier: 'classic' | 'premium' | 'luxury';
  quantity: number;
  coinsTotal: number;
  grossNgn: number;
  creatorNgn: number;
  platformFeeNgn: number;
  createdAtMs: number;
}

export interface LiveTopGifter {
  uid: string;
  name: string;
  handle: string;
  avatar: string;
  coins: number;
  giftsCount: number;
}

export interface LiveStreamGiftSummary {
  totalCoins: number;
  totalNgn: number;
  giftsCount: number;
  topGifters: LiveTopGifter[];
  recentGifts: SentLiveGiftEvent[];
}

export interface LiveGiftPayoutRecord {
  id: string;
  uid: string;
  kind: 'bank_transfer' | 'coin_swap';
  amountNgn: number;
  coinsDebited: number;
  coinsCredited: number;
  bankCode: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  reference: string;
  status: 'completed' | 'pending' | 'failed';
  error: string;
  createdAtMs: number;
}

export interface LiveLeaderboardEntry {
  uid: string;
  name: string;
  handle: string;
  avatar: string;
  coins: number;
  amountNgn: number;
  giftsCount: number;
}

export interface LiveGiftLeaderboard {
  range: 'week' | 'all';
  topCreators: LiveLeaderboardEntry[];
  topGifters: LiveLeaderboardEntry[];
}

