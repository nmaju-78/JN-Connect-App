import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type {
  AjoCircle,
  CommunityChallenge,
  GroupBillSplit,
  MarketCategory,
  MarketCondition,
  MarketListing,
  MarketOrder,
  MarketSellerBalance,
  PageDirectMessage,
  PageMessageThread,
  PostSprayEvent,
  PostSpraySummary,
  UserRewardsProfile,
} from './src/types.ts';

export interface CommunityServerDeps {
  uploadDir: string;
  extractFirebaseAuthHeader: (req: Request) => string | undefined;
  verifyFirebaseAuth: (authHeader: string | undefined) => Promise<{
    uid: string;
    email: string;
    emailVerified: boolean;
    idToken: string;
  } | null>;
  stripPrototypePollution: (req: Request, res: Response, next: NextFunction) => void;
  getPaystackConfig: () => {
    secretKey: string;
    isTestMode: boolean;
    mode: 'live' | 'test' | 'unconfigured';
  };
  getFirestoreDoc: (
    docPath: string,
    idToken: string
  ) => Promise<{
    status: 'found' | 'not_found' | 'forbidden' | 'quota_exceeded' | 'error';
    fields: Record<string, unknown> | null;
  }>;
  readFirestoreString: (fields: Record<string, unknown> | null, key: string) => string;
  readFirestoreNumber: (fields: Record<string, unknown> | null, key: string) => number | null;
  readFirestoreBoolean: (fields: Record<string, unknown> | null, key: string) => boolean | null;
  getOrCreateCoinWallet: (uid: string) => {
    uid: string;
    coins: number;
    earnedCoins: number;
    earnedNgn: number;
    totalSentCoins: number;
    totalRechargedCoins: number;
    totalRechargedNgn: number;
    updatedAtMs: number;
  };
  saveLiveGiftsStore: () => void;
  coinValueNgn: number;
  creatorGiftShareRate: number;
  dispatchBackgroundAlert: (
    targetUid: string,
    payload: { type: 'message' | 'call' | 'payment' | 'like' | 'comment' | 'live'; title: string; body: string; url?: string; tag?: string }
  ) => Promise<{ sent: number; failed: number; removed: number; total: number }>;
}

interface CommunityStoreData {
  listings: MarketListing[];
  orders: MarketOrder[];
  sellerBalances: Record<string, MarketSellerBalance>;
  marketPayouts: Array<{
    id: string;
    uid: string;
    amountNgn: number;
    bankCode: string;
    bankName: string;
    accountNumber: string;
    accountName: string;
    reference: string;
    status: 'completed' | 'pending' | 'failed';
    error: string;
    createdAtMs: number;
  }>;
  sprayEvents: PostSprayEvent[];
  billSplits: GroupBillSplit[];
  ajoCircles: AjoCircle[];
  challenges: CommunityChallenge[];
  rewards: Record<string, UserRewardsProfile>;
  redeemedWalletTxIds: string[];
  redeemedPaystackRefs: string[];
    pendingMarketPaystackOrders: Record<
      string,
      {
        reference: string;
        buyerUid: string;
        buyerName: string;
        buyerHandle: string;
        listingId: string;
        amountNgn: number;
        deliveryNote: string;
        createdAtMs: number;
      }
    >;
    pageThreads: PageMessageThread[];
  }

const VALID_MARKET_CATEGORIES = new Set<MarketCategory>([
  'Electronics',
  'Phones & Gadgets',
  'Fashion',
  'Food & Drinks',
  'Home & Beauty',
  'Services',
]);

const VALID_MARKET_CONDITIONS = new Set<MarketCondition>([
  'New',
  'UK Used',
  'Pre-owned',
  'Service',
]);

const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]{3,128}$/;
const SAFE_IMAGE_URL_REGEX = /^(https:\/\/[^\s<>"']+|\/api\/media\/[A-Za-z0-9_.-]+|data:image\/(jpeg|jpg|png|webp|gif|avif);base64,[A-Za-z0-9+/=]+)$/;

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, maxLen);
}

function getNigeriaDateKey(nowMs = Date.now()): string {
  // Africa/Lagos is UTC+1 year-round
  const watDate = new Date(nowMs + 60 * 60 * 1000);
  return watDate.toISOString().slice(0, 10);
}

function getYesterdayDateKey(todayKey: string): string {
  const ms = Date.parse(`${todayKey}T00:00:00Z`) - 24 * 60 * 60 * 1000;
  return new Date(ms).toISOString().slice(0, 10);
}

export function registerCommunityRoutes(app: Express, deps: CommunityServerDeps) {
  const storePath = path.join(deps.uploadDir, '.jn-community-features.json');
  const inFlightWalletTx = new Set<string>();
  const inFlightMarketWithdraw = new Set<string>();
  const inFlightPaystackOrderRefs = new Set<string>();

  const defaultStore = (): CommunityStoreData => ({
    listings: [],
    orders: [],
    sellerBalances: {},
    marketPayouts: [],
    sprayEvents: [],
    billSplits: [],
    ajoCircles: [],
    challenges: [
      {
        id: 'chg_naija_vibes',
        tag: '#NaijaVibes',
        title: 'Naija Vibes Sound Challenge',
        description: 'Share your best Lagos, Abuja, or hometown energy reel with music and #NaijaVibes.',
        creatorUid: 'jn_official',
        creatorName: 'JN CONNECT',
        rewardLabel: 'Featured on Explore',
        participantsCount: 0,
        participantUids: [],
        createdAtMs: Date.now() - 86_400_000,
      },
      {
        id: 'chg_hustle_showcase',
        tag: '#SideHustleNG',
        title: 'Small Business Spotlight',
        description: 'Show off your craft, shop, tech project, or food brand using #SideHustleNG.',
        creatorUid: 'jn_official',
        creatorName: 'JN CONNECT',
        rewardLabel: 'Creator Badge Boost',
        participantsCount: 0,
        participantUids: [],
        createdAtMs: Date.now() - 43_200_000,
      },
      {
        id: 'chg_duet_check',
        tag: '#JNDuetChallenge',
        title: 'Duet & Stitch Remix',
        description: 'Tap Duet / Stitch on any Reel to react, harmonize, or reply side-by-side.',
        creatorUid: 'jn_official',
        creatorName: 'JN CONNECT',
        rewardLabel: '+50 Streak XP',
        participantsCount: 0,
        participantUids: [],
        createdAtMs: Date.now() - 21_600_000,
      },
    ],
    rewards: {},
    redeemedWalletTxIds: [],
    redeemedPaystackRefs: [],
    pendingMarketPaystackOrders: {},
    pageThreads: [],
  });

  let store: CommunityStoreData = defaultStore();

  const loadStore = () => {
    try {
      if (!fs.existsSync(storePath)) return;
      const raw = fs.readFileSync(storePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<CommunityStoreData>;
      store = {
        ...defaultStore(),
        ...parsed,
        listings: Array.isArray(parsed.listings) ? parsed.listings : [],
        orders: Array.isArray(parsed.orders) ? parsed.orders : [],
        sellerBalances: parsed.sellerBalances && typeof parsed.sellerBalances === 'object' ? parsed.sellerBalances : {},
        marketPayouts: Array.isArray(parsed.marketPayouts) ? parsed.marketPayouts : [],
        sprayEvents: Array.isArray(parsed.sprayEvents) ? parsed.sprayEvents : [],
        billSplits: Array.isArray(parsed.billSplits) ? parsed.billSplits : [],
        ajoCircles: Array.isArray(parsed.ajoCircles) ? parsed.ajoCircles : [],
        challenges:
          Array.isArray(parsed.challenges) && parsed.challenges.length > 0
            ? parsed.challenges
            : defaultStore().challenges,
        rewards: parsed.rewards && typeof parsed.rewards === 'object' ? parsed.rewards : {},
        redeemedWalletTxIds: Array.isArray(parsed.redeemedWalletTxIds) ? parsed.redeemedWalletTxIds : [],
        redeemedPaystackRefs: Array.isArray(parsed.redeemedPaystackRefs) ? parsed.redeemedPaystackRefs : [],
        pendingMarketPaystackOrders:
          parsed.pendingMarketPaystackOrders && typeof parsed.pendingMarketPaystackOrders === 'object'
            ? parsed.pendingMarketPaystackOrders
            : {},
        pageThreads: Array.isArray(parsed.pageThreads) ? parsed.pageThreads : [],
      };
    } catch {
      store = defaultStore();
    }
  };

  let savePending = false;
  const saveStore = () => {
    if (savePending) return;
    savePending = true;
    setTimeout(() => {
      savePending = false;
      try {
        const tmp = `${storePath}.tmp`;
        fs.writeFileSync(tmp, JSON.stringify(store), { mode: 0o600 });
        fs.renameSync(tmp, storePath);
      } catch {
        // Ignore transient write errors
      }
    }, 60);
  };

  const saveStoreSync = () => {
    try {
      const tmp = `${storePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(store), { mode: 0o600 });
      fs.renameSync(tmp, storePath);
    } catch {
      // Ignore
    }
  };

  loadStore();

  const redeemedTxSet = new Set<string>(store.redeemedWalletTxIds);
  const redeemedPsRefSet = new Set<string>(store.redeemedPaystackRefs);

  const markWalletTxRedeemed = (txId: string) => {
    redeemedTxSet.add(txId);
    store.redeemedWalletTxIds = Array.from(redeemedTxSet).slice(-5000);
  };

  const markPaystackRefRedeemed = (ref: string) => {
    redeemedPsRefSet.add(ref);
    store.redeemedPaystackRefs = Array.from(redeemedPsRefSet).slice(-5000);
  };

  const getOrCreateSellerBalance = (uid: string): MarketSellerBalance => {
    if (!store.sellerBalances[uid]) {
      store.sellerBalances[uid] = {
        uid,
        escrowPendingNgn: 0,
        availableNgn: 0,
        totalSalesNgn: 0,
        totalWithdrawnNgn: 0,
        completedOrders: 0,
      };
    }
    return store.sellerBalances[uid];
  };

  const getOrCreateRewards = (uid: string, hintHandle = ''): UserRewardsProfile => {
    if (!store.rewards[uid]) {
      const cleanSuffix = (hintHandle || uid).replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6) || 'USER';
      const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
      store.rewards[uid] = {
        uid,
        currentStreak: 0,
        longestStreak: 0,
        lastCheckInDate: '',
        totalCheckIns: 0,
        points: 0,
        weeklyDays: [],
        badges: [],
        referralCode: `JN-${cleanSuffix}${rand}`,
        referralCount: 0,
        referralBonusCoins: 0,
      };
      saveStore();
    }
    return store.rewards[uid];
  };

  const grantBadge = (profile: UserRewardsProfile, id: string, title: string, subtitle: string) => {
    if (profile.badges.some((b) => b.id === id)) return;
    profile.badges.push({ id, title, subtitle, unlockedAtMs: Date.now() });
  };

  const verifyAuthoritativeWalletTx = async (opts: {
    txId: string;
    idToken: string;
    expectedSenderUid: string;
    expectedRecipientUid?: string;
    minAmountNgn: number;
  }): Promise<{ ok: true; amountNgn: number } | { ok: false; status: number; error: string }> => {
    if (!SAFE_ID_REGEX.test(opts.txId)) {
      return { ok: false, status: 400, error: 'Invalid wallet transaction reference.' };
    }
    if (redeemedTxSet.has(opts.txId) || inFlightWalletTx.has(opts.txId)) {
      return { ok: false, status: 409, error: 'This payment reference has already been used.' };
    }
    const txDoc = await deps.getFirestoreDoc(`walletTransactions/${opts.txId}`, opts.idToken);
    if (txDoc.status === 'quota_exceeded') {
      return {
        ok: false,
        status: 503,
        error: 'Database daily read limit reached. Verification requires active Firestore quota.',
      };
    }
    if (txDoc.status !== 'found' || !txDoc.fields) {
      return {
        ok: false,
        status: 400,
        error: 'Could not verify wallet transaction on Firestore ledger.',
      };
    }
    const senderUid = deps.readFirestoreString(txDoc.fields, 'senderUid');
    const recipientUid = deps.readFirestoreString(txDoc.fields, 'recipientUid');
    const status = deps.readFirestoreString(txDoc.fields, 'status');
    const sandbox = deps.readFirestoreBoolean(txDoc.fields, 'sandboxMode');
    const currency = deps.readFirestoreString(txDoc.fields, 'currency');
    const amount = deps.readFirestoreNumber(txDoc.fields, 'amount') ?? 0;

    if (senderUid !== opts.expectedSenderUid) {
      return { ok: false, status: 403, error: 'Transaction does not belong to your account.' };
    }
    if (opts.expectedRecipientUid && recipientUid !== opts.expectedRecipientUid) {
      return { ok: false, status: 400, error: 'Transaction recipient mismatch.' };
    }
    if (status !== 'completed' || sandbox !== false || currency !== 'NGN') {
      return { ok: false, status: 400, error: 'Only completed NGN wallet transactions are accepted.' };
    }
    if (amount + 0.01 < opts.minAmountNgn) {
      return {
        ok: false,
        status: 400,
        error: `Transaction amount ₦${amount.toLocaleString('en-NG')} is less than required ₦${opts.minAmountNgn.toLocaleString('en-NG')}.`,
      };
    }
    return { ok: true, amountNgn: amount };
  };

  // =========================================================================
  // 1. JN MARKET WITH WALLET ESCROW
  // =========================================================================

  app.get('/api/community/market/listings', (_req: Request, res: Response) => {
    const sorted = [...store.listings].sort((a, b) => b.createdAtMs - a.createdAtMs);
    res.json({ ok: true, listings: sorted.slice(0, 120) });
  });

  app.post(
    '/api/community/market/listings',
    express.json({ limit: '600kb' }),
    deps.stripPrototypePollution,
    async (req: Request, res: Response) => {
      const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Sign in required.' });
        return;
      }
      const body = (req.body || {}) as {
        sellerName?: string;
        sellerHandle?: string;
        sellerAvatar?: string;
        pageId?: string;
        pageName?: string;
        title?: string;
        description?: string;
        priceNgn?: number;
        category?: MarketCategory;
        condition?: MarketCondition;
        location?: string;
        imageUrl?: string;
      };
      const title = cleanText(body.title, 80);
      const description = cleanText(body.description, 500);
      const priceNgn = Math.round(Number(body.priceNgn));
      const category: MarketCategory = VALID_MARKET_CATEGORIES.has(body.category as MarketCategory)
        ? (body.category as MarketCategory)
        : 'Electronics';
      const condition: MarketCondition = VALID_MARKET_CONDITIONS.has(body.condition as MarketCondition)
        ? (body.condition as MarketCondition)
        : 'New';
      const location = cleanText(body.location, 60) || 'Lagos, Nigeria';
      const imageUrl = typeof body.imageUrl === 'string' ? body.imageUrl.trim() : '';

      if (title.length < 3) {
        res.status(400).json({ ok: false, error: 'Item title must be at least 3 characters.' });
        return;
      }
      if (description.length < 5) {
        res.status(400).json({ ok: false, error: 'Add a short description for buyers.' });
        return;
      }
      if (!Number.isFinite(priceNgn) || priceNgn < 100 || priceNgn > 1_000_000) {
        res.status(400).json({ ok: false, error: 'Price must be between ₦100 and ₦1,000,000.' });
        return;
      }
      if (imageUrl && (imageUrl.length > 480_000 || !SAFE_IMAGE_URL_REGEX.test(imageUrl))) {
        res.status(400).json({ ok: false, error: 'Invalid listing image format or size.' });
        return;
      }

      const now = Date.now();
      const listing: MarketListing = {
        id: `mkt_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
        sellerUid: authUser.uid,
        sellerName: cleanText(body.sellerName, 60) || 'JN Seller',
        sellerHandle: cleanText(body.sellerHandle, 24).toLowerCase() || 'seller',
        sellerAvatar: typeof body.sellerAvatar === 'string' && body.sellerAvatar.length <= 400_000 ? body.sellerAvatar : '',
        pageId: body.pageId && SAFE_ID_REGEX.test(body.pageId) ? body.pageId : undefined,
        pageName: cleanText(body.pageName, 60) || undefined,
        title,
        description,
        priceNgn,
        category,
        condition,
        location,
        imageUrl,
        status: 'available',
        ordersCount: 0,
        createdAtMs: now,
        updatedAtMs: now,
      };
      store.listings.unshift(listing);
      store.listings = store.listings.slice(0, 250);

      const rewards = getOrCreateRewards(authUser.uid, listing.sellerHandle);
      rewards.points += 25;
      grantBadge(rewards, 'badge_merchant', 'Verified Merchant', 'Listed an item on JN Market');
      saveStoreSync();

      res.status(201).json({ ok: true, listing });
    }
  );

  app.delete('/api/community/market/listings/:id', async (req: Request, res: Response) => {
    const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Sign in required.' });
      return;
    }
    const id = String(req.params.id || '').trim();
    const idx = store.listings.findIndex((l) => l.id === id);
    if (idx === -1) {
      res.status(404).json({ ok: false, error: 'Listing not found.' });
      return;
    }
    if (store.listings[idx].sellerUid !== authUser.uid) {
      res.status(403).json({ ok: false, error: 'You can only remove your own listings.' });
      return;
    }
    const hasLockedOrders = store.orders.some(
      (o) => o.listingId === id && (o.status === 'in_escrow' || o.status === 'shipped')
    );
    if (hasLockedOrders) {
      res.status(409).json({ ok: false, error: 'Complete or refund active escrow orders before removing this listing.' });
      return;
    }
    store.listings.splice(idx, 1);
    saveStoreSync();
    res.json({ ok: true });
  });

  app.get('/api/community/market/orders', async (req: Request, res: Response) => {
    const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Sign in required.' });
      return;
    }
    const myOrders = store.orders
      .filter((o) => o.buyerUid === authUser.uid || o.sellerUid === authUser.uid)
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 80);
    const balance = getOrCreateSellerBalance(authUser.uid);
    const payouts = store.marketPayouts
      .filter((p) => p.uid === authUser.uid)
      .sort((a, b) => b.createdAtMs - a.createdAtMs)
      .slice(0, 20);
    res.json({
      ok: true,
      orders: myOrders,
      balance,
      payouts,
      paymentMode: deps.getPaystackConfig().mode,
    });
  });

  // Escrow Order via Verified JN Wallet Transaction (bill_pay -> JN Market Escrow)
  app.post(
    '/api/community/market/orders/wallet',
    express.json({ limit: '16kb' }),
    deps.stripPrototypePollution,
    async (req: Request, res: Response) => {
      const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Sign in required.' });
        return;
      }
      const body = (req.body || {}) as {
        listingId?: string;
        walletTxId?: string;
        buyerName?: string;
        buyerHandle?: string;
        deliveryNote?: string;
      };
      const listingId = String(body.listingId || '').trim();
      const walletTxId = String(body.walletTxId || '').trim();
      const listing = store.listings.find((l) => l.id === listingId);
      if (!listing) {
        res.status(404).json({ ok: false, error: 'Listing not found.' });
        return;
      }
      if (listing.sellerUid === authUser.uid) {
        res.status(400).json({ ok: false, error: 'You cannot purchase your own listing.' });
        return;
      }
      if (listing.status === 'sold') {
        res.status(409).json({ ok: false, error: 'This item has already been sold.' });
        return;
      }

      inFlightWalletTx.add(walletTxId);
      try {
        const check = await verifyAuthoritativeWalletTx({
          txId: walletTxId,
          idToken: authUser.idToken,
          expectedSenderUid: authUser.uid,
          minAmountNgn: listing.priceNgn,
        });
        if (!check.ok) {
          res.status(check.status).json({ ok: false, error: check.error });
          return;
        }

        const now = Date.now();
        const order: MarketOrder = {
          id: `ord_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
          listingId: listing.id,
          listingTitle: listing.title,
          listingImageUrl: listing.imageUrl,
          buyerUid: authUser.uid,
          buyerName: cleanText(body.buyerName, 60) || 'Buyer',
          buyerHandle: cleanText(body.buyerHandle, 24).toLowerCase() || 'buyer',
          sellerUid: listing.sellerUid,
          sellerName: listing.sellerName,
          sellerHandle: listing.sellerHandle,
          amountNgn: listing.priceNgn,
          paymentMethod: 'wallet_escrow',
          walletTxId,
          deliveryNote: cleanText(body.deliveryNote, 240) || 'Standard delivery / meetup',
          status: 'in_escrow',
          createdAtMs: now,
          updatedAtMs: now,
        };

        markWalletTxRedeemed(walletTxId);
        store.orders.unshift(order);
        listing.ordersCount += 1;
        listing.updatedAtMs = now;
        const sellerBal = getOrCreateSellerBalance(listing.sellerUid);
        sellerBal.escrowPendingNgn = Number((sellerBal.escrowPendingNgn + listing.priceNgn).toFixed(2));
        saveStoreSync();

        void deps.dispatchBackgroundAlert(listing.sellerUid, {
          type: 'payment',
          title: `New Escrow Order: ₦${listing.priceNgn.toLocaleString('en-NG')}`,
          body: `${order.buyerName} placed an escrow order for ${listing.title}. Ship & confirm delivery to unlock funds.`,
          url: '/?tab=market',
        });

        res.status(201).json({ ok: true, order });
      } finally {
        inFlightWalletTx.delete(walletTxId);
      }
    }
  );

  // Escrow Order via Paystack Checkout
  app.post(
    '/api/community/market/orders/paystack/initialize',
    express.json({ limit: '16kb' }),
    deps.stripPrototypePollution,
    async (req: Request, res: Response) => {
      const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Sign in required.' });
        return;
      }
      const ps = deps.getPaystackConfig();
      if (!ps.secretKey) {
        res.status(503).json({ ok: false, error: 'Paystack checkout is not configured on the server.' });
        return;
      }
      const body = (req.body || {}) as {
        listingId?: string;
        buyerName?: string;
        buyerHandle?: string;
        deliveryNote?: string;
        callbackUrl?: string;
      };
      const listing = store.listings.find((l) => l.id === String(body.listingId || '').trim());
      if (!listing) {
        res.status(404).json({ ok: false, error: 'Listing not found.' });
        return;
      }
      if (listing.sellerUid === authUser.uid) {
        res.status(400).json({ ok: false, error: 'You cannot buy your own listing.' });
        return;
      }

      const now = Date.now();
      const reference = `JNMKT_${now.toString(36).toUpperCase()}_${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      const callbackBase =
        typeof body.callbackUrl === 'string' && body.callbackUrl.startsWith('http')
          ? body.callbackUrl
          : 'https://jnconnect.app';

      try {
        const psResp = await fetch('https://api.paystack.co/transaction/initialize', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${ps.secretKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            email: authUser.email || `${authUser.uid}@users.jnconnect.app`,
            amount: Math.round(listing.priceNgn * 100),
            currency: 'NGN',
            reference,
            callback_url: `${callbackBase}?tab=market&marketRef=${encodeURIComponent(reference)}`,
            metadata: {
              kind: 'market_escrow',
              buyerUid: authUser.uid,
              listingId: listing.id,
              sellerUid: listing.sellerUid,
            },
          }),
        });
        const psJson = (await psResp.json().catch(() => ({}))) as {
          status?: boolean;
          message?: string;
          data?: { authorization_url?: string; reference?: string };
        };
        if (!psResp.ok || !psJson.status || !psJson.data?.authorization_url) {
          res.status(400).json({ ok: false, error: psJson.message || 'Unable to start Paystack escrow checkout.' });
          return;
        }
        store.pendingMarketPaystackOrders[reference] = {
          reference,
          buyerUid: authUser.uid,
          buyerName: cleanText(body.buyerName, 60) || 'Buyer',
          buyerHandle: cleanText(body.buyerHandle, 24).toLowerCase() || 'buyer',
          listingId: listing.id,
          amountNgn: listing.priceNgn,
          deliveryNote: cleanText(body.deliveryNote, 240) || 'Standard delivery / meetup',
          createdAtMs: now,
        };
        saveStoreSync();
        res.json({ ok: true, authorizationUrl: psJson.data.authorization_url, reference });
      } catch {
        res.status(502).json({ ok: false, error: 'Unable to connect to Paystack right now.' });
      }
    }
  );

  app.post(
    '/api/community/market/orders/paystack/verify',
    express.json({ limit: '8kb' }),
    deps.stripPrototypePollution,
    async (req: Request, res: Response) => {
      const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Sign in required.' });
        return;
      }
      const reference = cleanText((req.body as { reference?: string })?.reference, 100);
      if (!reference || !/^[a-zA-Z0-9_-]{6,100}$/.test(reference)) {
        res.status(400).json({ ok: false, error: 'Invalid Paystack reference.' });
        return;
      }
      if (redeemedPsRefSet.has(reference)) {
        const existing = store.orders.find((o) => o.paystackRef === reference);
        if (existing) {
          res.json({ ok: true, alreadyVerified: true, order: existing });
          return;
        }
        res.status(409).json({ ok: false, error: 'Reference already redeemed.' });
        return;
      }
      if (inFlightPaystackOrderRefs.has(reference)) {
        res.status(409).json({ ok: false, error: 'Verification already in progress.' });
        return;
      }
      const pending = store.pendingMarketPaystackOrders[reference];
      if (!pending || pending.buyerUid !== authUser.uid) {
        res.status(404).json({ ok: false, error: 'Pending escrow order not found for this account.' });
        return;
      }
      const ps = deps.getPaystackConfig();
      if (!ps.secretKey) {
        res.status(503).json({ ok: false, error: 'Paystack not configured.' });
        return;
      }

      inFlightPaystackOrderRefs.add(reference);
      try {
        const psResp = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
          headers: { Authorization: `Bearer ${ps.secretKey}` },
        });
        const psJson = (await psResp.json().catch(() => ({}))) as {
          status?: boolean;
          message?: string;
          data?: { status?: string; amount?: number; currency?: string };
        };
        if (
          !psResp.ok ||
          !psJson.status ||
          psJson.data?.status !== 'success' ||
          psJson.data?.currency !== 'NGN' ||
          (psJson.data?.amount ?? 0) < Math.round(pending.amountNgn * 100)
        ) {
          res.status(400).json({ ok: false, error: psJson.message || 'Paystack payment is not confirmed yet.' });
          return;
        }
        const listing = store.listings.find((l) => l.id === pending.listingId);
        const now = Date.now();
        const order: MarketOrder = {
          id: `ord_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
          listingId: pending.listingId,
          listingTitle: listing?.title || 'Market Item',
          listingImageUrl: listing?.imageUrl || '',
          buyerUid: authUser.uid,
          buyerName: pending.buyerName,
          buyerHandle: pending.buyerHandle,
          sellerUid: listing?.sellerUid || '',
          sellerName: listing?.sellerName || 'Seller',
          sellerHandle: listing?.sellerHandle || 'seller',
          amountNgn: pending.amountNgn,
          paymentMethod: 'paystack_escrow',
          paystackRef: reference,
          deliveryNote: pending.deliveryNote,
          status: 'in_escrow',
          createdAtMs: now,
          updatedAtMs: now,
        };
        markPaystackRefRedeemed(reference);
        delete store.pendingMarketPaystackOrders[reference];
        store.orders.unshift(order);
        if (listing) {
          listing.ordersCount += 1;
          listing.updatedAtMs = now;
        }
        if (order.sellerUid) {
          const sellerBal = getOrCreateSellerBalance(order.sellerUid);
          sellerBal.escrowPendingNgn = Number((sellerBal.escrowPendingNgn + order.amountNgn).toFixed(2));
        }
        saveStoreSync();
        res.json({ ok: true, order });
      } catch {
        res.status(502).json({ ok: false, error: 'Unable to verify Paystack transaction.' });
      } finally {
        inFlightPaystackOrderRefs.delete(reference);
      }
    }
  );

  // Seller marks Shipped
  app.post('/api/community/market/orders/:orderId/ship', async (req: Request, res: Response) => {
    const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Sign in required.' });
      return;
    }
    const order = store.orders.find((o) => o.id === String(req.params.orderId || '').trim());
    if (!order) {
      res.status(404).json({ ok: false, error: 'Order not found.' });
      return;
    }
    if (order.sellerUid !== authUser.uid) {
      res.status(403).json({ ok: false, error: 'Only the seller can mark this order as shipped.' });
      return;
    }
    if (order.status !== 'in_escrow') {
      res.status(409).json({ ok: false, error: `Order cannot be shipped from "${order.status}" state.` });
      return;
    }
    order.status = 'shipped';
    order.updatedAtMs = Date.now();
    saveStoreSync();
    void deps.dispatchBackgroundAlert(order.buyerUid, {
      type: 'payment',
      title: 'Order Shipped',
      body: `${order.sellerName} marked "${order.listingTitle}" as shipped. Confirm delivery when you receive it.`,
      url: '/?tab=market',
    });
    res.json({ ok: true, order });
  });

  // Buyer Confirms Delivery -> Atomically Releases Escrow to Seller Available Payout Balance
  app.post('/api/community/market/orders/:orderId/confirm', async (req: Request, res: Response) => {
    const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Sign in required.' });
      return;
    }
    const order = store.orders.find((o) => o.id === String(req.params.orderId || '').trim());
    if (!order) {
      res.status(404).json({ ok: false, error: 'Order not found.' });
      return;
    }
    if (order.buyerUid !== authUser.uid) {
      res.status(403).json({ ok: false, error: 'Only the buyer can release escrow funds.' });
      return;
    }
    if (order.status !== 'in_escrow' && order.status !== 'shipped' && order.status !== 'disputed') {
      res.status(409).json({ ok: false, error: `Order is already ${order.status}.` });
      return;
    }

    order.status = 'completed';
    order.updatedAtMs = Date.now();
    const sellerBal = getOrCreateSellerBalance(order.sellerUid);
    sellerBal.escrowPendingNgn = Number(Math.max(0, sellerBal.escrowPendingNgn - order.amountNgn).toFixed(2));
    sellerBal.availableNgn = Number((sellerBal.availableNgn + order.amountNgn).toFixed(2));
    sellerBal.totalSalesNgn = Number((sellerBal.totalSalesNgn + order.amountNgn).toFixed(2));
    sellerBal.completedOrders += 1;

    const buyerRewards = getOrCreateRewards(authUser.uid, order.buyerHandle);
    buyerRewards.points += 35;
    saveStoreSync();

    void deps.dispatchBackgroundAlert(order.sellerUid, {
      type: 'payment',
      title: `Escrow Released: +₦${order.amountNgn.toLocaleString('en-NG')}`,
      body: `${order.buyerName} confirmed delivery for "${order.listingTitle}". Withdraw to your Nigerian bank anytime.`,
      url: '/?tab=market',
    });

    res.json({ ok: true, order });
  });

  // Buyer Disputes Order (holds escrow)
  app.post(
    '/api/community/market/orders/:orderId/dispute',
    express.json({ limit: '8kb' }),
    deps.stripPrototypePollution,
    async (req: Request, res: Response) => {
      const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Sign in required.' });
        return;
      }
      const order = store.orders.find((o) => o.id === String(req.params.orderId || '').trim());
      if (!order) {
        res.status(404).json({ ok: false, error: 'Order not found.' });
        return;
      }
      if (order.buyerUid !== authUser.uid) {
        res.status(403).json({ ok: false, error: 'Only the buyer can open a dispute.' });
        return;
      }
      if (order.status !== 'in_escrow' && order.status !== 'shipped') {
        res.status(409).json({ ok: false, error: `Cannot dispute an order in "${order.status}" state.` });
        return;
      }
      const reason = cleanText((req.body as { reason?: string })?.reason, 200) || 'Item not received as described';
      order.status = 'disputed';
      order.disputeReason = reason;
      order.updatedAtMs = Date.now();
      saveStoreSync();
      res.json({ ok: true, order });
    }
  );

  // Seller Refunds Locked Escrow to Buyer's Withdrawable Balance
  app.post('/api/community/market/orders/:orderId/refund', async (req: Request, res: Response) => {
    const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Sign in required.' });
      return;
    }
    const order = store.orders.find((o) => o.id === String(req.params.orderId || '').trim());
    if (!order) {
      res.status(404).json({ ok: false, error: 'Order not found.' });
      return;
    }
    if (order.sellerUid !== authUser.uid) {
      res.status(403).json({ ok: false, error: 'Only the seller can issue an escrow refund.' });
      return;
    }
    if (order.status !== 'in_escrow' && order.status !== 'shipped' && order.status !== 'disputed') {
      res.status(409).json({ ok: false, error: `Order is already ${order.status}.` });
      return;
    }
    order.status = 'refunded';
    order.updatedAtMs = Date.now();

    const sellerBal = getOrCreateSellerBalance(order.sellerUid);
    sellerBal.escrowPendingNgn = Number(Math.max(0, sellerBal.escrowPendingNgn - order.amountNgn).toFixed(2));

    const buyerBal = getOrCreateSellerBalance(order.buyerUid);
    buyerBal.availableNgn = Number((buyerBal.availableNgn + order.amountNgn).toFixed(2));
    saveStoreSync();

    void deps.dispatchBackgroundAlert(order.buyerUid, {
      type: 'payment',
      title: `Escrow Refunded: +₦${order.amountNgn.toLocaleString('en-NG')}`,
      body: `${order.sellerName} refunded your escrow order "${order.listingTitle}". Withdraw to your bank in JN Market.`,
      url: '/?tab=market',
    });

    res.json({ ok: true, order });
  });

  // Withdraw Available Escrow / Refund Balance to Any Nigerian Bank via Paystack
  app.post(
    '/api/community/market/withdraw',
    express.json({ limit: '8kb' }),
    deps.stripPrototypePollution,
    async (req: Request, res: Response) => {
      const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Sign in required.' });
        return;
      }
      if (inFlightMarketWithdraw.has(authUser.uid)) {
        res.status(409).json({ ok: false, error: 'Withdrawal already processing.' });
        return;
      }
      const body = (req.body || {}) as {
        amountNgn?: number;
        bankCode?: string;
        bankName?: string;
        accountNumber?: string;
        accountName?: string;
      };
      const amountNgn = Math.floor(Number(body.amountNgn));
      const bankCode = cleanText(body.bankCode, 16);
      const bankName = cleanText(body.bankName, 60) || 'Nigerian Bank';
      const accountNumber = String(body.accountNumber || '').replace(/\D/g, '');
      const accountName = cleanText(body.accountName, 80);

      if (!Number.isFinite(amountNgn) || amountNgn < 100 || amountNgn > 1_000_000) {
        res.status(400).json({ ok: false, error: 'Withdrawal amount must be between ₦100 and ₦1,000,000.' });
        return;
      }
      if (!/^[a-zA-Z0-9_-]{2,16}$/.test(bankCode) || !/^\d{10}$/.test(accountNumber) || accountName.length < 2) {
        res.status(400).json({ ok: false, error: 'Verify your bank and 10-digit account number first.' });
        return;
      }
      const ps = deps.getPaystackConfig();
      if (!ps.secretKey) {
        res.status(503).json({ ok: false, error: 'Paystack bank payouts are not configured on the server.' });
        return;
      }

      const bal = getOrCreateSellerBalance(authUser.uid);
      if (bal.availableNgn < amountNgn) {
        res.status(400).json({
          ok: false,
          error: `Insufficient available balance (₦${Math.floor(bal.availableNgn).toLocaleString('en-NG')}).`,
        });
        return;
      }

      inFlightMarketWithdraw.add(authUser.uid);
      const now = Date.now();
      const reference = `JNMPO_${now.toString(36).toUpperCase()}_${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      bal.availableNgn = Number((bal.availableNgn - amountNgn).toFixed(2));
      const payoutRec = {
        id: `mpo_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
        uid: authUser.uid,
        amountNgn,
        bankCode,
        bankName,
        accountNumber,
        accountName,
        reference,
        status: 'pending' as 'completed' | 'pending' | 'failed',
        error: '',
        createdAtMs: now,
      };
      store.marketPayouts.unshift(payoutRec);
      saveStoreSync();

      const refundBal = (msg: string) => {
        bal.availableNgn = Number((bal.availableNgn + amountNgn).toFixed(2));
        payoutRec.status = 'failed';
        payoutRec.error = msg.slice(0, 200);
        saveStoreSync();
      };

      try {
        const recResp = await fetch('https://api.paystack.co/transferrecipient', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${ps.secretKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            type: 'nuban',
            name: accountName,
            account_number: accountNumber,
            bank_code: bankCode,
            currency: 'NGN',
          }),
        });
        const recJson = (await recResp.json().catch(() => ({}))) as {
          status?: boolean;
          message?: string;
          data?: { recipient_code?: string };
        };
        if (!recResp.ok || !recJson.status || !recJson.data?.recipient_code) {
          const msg = recJson.message || 'Could not create Paystack transfer recipient.';
          refundBal(msg);
          res.status(400).json({ ok: false, error: msg, balance: bal });
          return;
        }
        const trfResp = await fetch('https://api.paystack.co/transfer', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${ps.secretKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            source: 'balance',
            amount: Math.round(amountNgn * 100),
            recipient: recJson.data.recipient_code,
            reason: `JN Market payout (${reference})`,
            reference,
          }),
        });
        const trfJson = (await trfResp.json().catch(() => ({}))) as {
          status?: boolean;
          message?: string;
          data?: { status?: string; reference?: string };
        };
        const st = String(trfJson.data?.status || '').toLowerCase();
        if (!trfResp.ok || !trfJson.status || !new Set(['success', 'pending', 'received']).has(st)) {
          const msg = trfJson.message || `Transfer could not be completed (${st || 'failed'}). Balance restored.`;
          refundBal(msg);
          res.status(402).json({ ok: false, error: msg, balance: bal });
          return;
        }
        payoutRec.reference = trfJson.data?.reference || reference;
        payoutRec.status = st === 'success' ? 'completed' : 'pending';
        bal.totalWithdrawnNgn = Number((bal.totalWithdrawnNgn + amountNgn).toFixed(2));
        saveStoreSync();
        res.json({ ok: true, payout: payoutRec, balance: bal });
      } catch {
        const msg = 'Network error reaching Paystack payout service. Balance restored.';
        refundBal(msg);
        res.status(502).json({ ok: false, error: msg, balance: bal });
      } finally {
        inFlightMarketWithdraw.delete(authUser.uid);
      }
    }
  );

  // =========================================================================
  // 2. POST & REEL "NAIRA SPRAY" TIPPING
  // =========================================================================

  app.get('/api/community/spray/summary', (_req: Request, res: Response) => {
    const byPost: Record<string, PostSpraySummary> = {};
    for (const ev of store.sprayEvents) {
      if (!byPost[ev.postId]) {
        byPost[ev.postId] = {
          totalNgn: 0,
          count: 0,
          recentEvents: [],
        };
      }
      const bucket = byPost[ev.postId];
      bucket.totalNgn += ev.amountNgn;
      bucket.count += 1;
      bucket.recentEvents.push(ev);
    }
    for (const postId of Object.keys(byPost)) {
      const b = byPost[postId];
      const bySender = new Map<string, { name: string; total: number }>();
      for (const e of b.recentEvents) {
        const curr = bySender.get(e.senderUid) || { name: e.senderName, total: 0 };
        curr.total += e.amountNgn;
        bySender.set(e.senderUid, curr);
      }
      let topName = '';
      let topAmt = 0;
      for (const v of bySender.values()) {
        if (v.total > topAmt) {
          topAmt = v.total;
          topName = v.name;
        }
      }
      b.topSprayerName = topName || undefined;
      b.recentEvents = b.recentEvents.slice(-5).reverse();
    }
    res.json({ ok: true, byPost });
  });

  app.post(
    '/api/community/spray',
    express.json({ limit: '16kb' }),
    deps.stripPrototypePollution,
    async (req: Request, res: Response) => {
      const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Sign in required.' });
        return;
      }
      const body = (req.body || {}) as {
        postId?: string;
        creatorUid?: string;
        amountNgn?: number;
        source?: 'wallet' | 'coins';
        walletTxId?: string;
        senderName?: string;
        senderHandle?: string;
        senderAvatar?: string;
        note?: string;
      };
      const postId = cleanText(body.postId, 128);
      const creatorUid = cleanText(body.creatorUid, 128);
      const source = body.source === 'coins' ? 'coins' : 'wallet';
      const amountNgn = Math.round(Number(body.amountNgn));

      if (!SAFE_ID_REGEX.test(postId) || !SAFE_ID_REGEX.test(creatorUid)) {
        res.status(400).json({ ok: false, error: 'Invalid post or creator ID.' });
        return;
      }
      if (creatorUid === authUser.uid) {
        res.status(400).json({ ok: false, error: 'You cannot spray Naira on your own post.' });
        return;
      }
      if (!Number.isFinite(amountNgn) || amountNgn < 50 || amountNgn > 500_000) {
        res.status(400).json({ ok: false, error: 'Spray amount must be between ₦50 and ₦500,000.' });
        return;
      }

      if (source === 'coins') {
        const coinsNeeded = Math.max(1, Math.ceil(amountNgn / deps.coinValueNgn));
        const senderWallet = deps.getOrCreateCoinWallet(authUser.uid);
        if (senderWallet.coins < coinsNeeded) {
          res.status(400).json({
            ok: false,
            insufficientCoins: true,
            error: `Need ${coinsNeeded} Live Coins (₦${(coinsNeeded * deps.coinValueNgn).toLocaleString('en-NG')}) to spray.`,
          });
          return;
        }
        const hostWallet = deps.getOrCreateCoinWallet(creatorUid);
        const now = Date.now();
        senderWallet.coins -= coinsNeeded;
        senderWallet.totalSentCoins += coinsNeeded;
        senderWallet.updatedAtMs = now;

        const grossNgn = coinsNeeded * deps.coinValueNgn;
        const creatorNgn = Number((grossNgn * deps.creatorGiftShareRate).toFixed(2));
        hostWallet.earnedCoins += coinsNeeded;
        hostWallet.earnedNgn = Number((hostWallet.earnedNgn + creatorNgn).toFixed(2));
        hostWallet.updatedAtMs = now;
        deps.saveLiveGiftsStore();

        const event: PostSprayEvent = {
          id: `spr_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
          postId,
          creatorUid,
          senderUid: authUser.uid,
          senderName: cleanText(body.senderName, 60) || 'Supporter',
          senderHandle: cleanText(body.senderHandle, 24).toLowerCase() || 'fan',
          senderAvatar: typeof body.senderAvatar === 'string' && body.senderAvatar.length <= 400_000 ? body.senderAvatar : '',
          amountNgn: grossNgn,
          source: 'coins',
          note: cleanText(body.note, 120) || `Sprayed ${coinsNeeded} Live Coins`,
          createdAtMs: now,
        };
        store.sprayEvents.push(event);
        store.sprayEvents = store.sprayEvents.slice(-2000);

        const rewards = getOrCreateRewards(authUser.uid, event.senderHandle);
        rewards.points += 15;
        grantBadge(rewards, 'badge_sprayer', 'Big Spender', 'Sprayed Naira on a post or reel');
        saveStoreSync();

        void deps.dispatchBackgroundAlert(creatorUid, {
          type: 'payment',
          title: `Naira Spray: +₦${grossNgn.toLocaleString('en-NG')}`,
          body: `${event.senderName} sprayed your post with ${coinsNeeded} coins!`,
          url: '/?tab=feed',
        });

        res.status(201).json({ ok: true, event, coinWallet: senderWallet });
        return;
      }

      const walletTxId = String(body.walletTxId || '').trim();
      inFlightWalletTx.add(walletTxId);
      try {
        const check = await verifyAuthoritativeWalletTx({
          txId: walletTxId,
          idToken: authUser.idToken,
          expectedSenderUid: authUser.uid,
          expectedRecipientUid: creatorUid,
          minAmountNgn: amountNgn,
        });
        if (!check.ok) {
          res.status(check.status).json({ ok: false, error: check.error });
          return;
        }
        const now = Date.now();
        markWalletTxRedeemed(walletTxId);
        const event: PostSprayEvent = {
          id: `spr_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
          postId,
          creatorUid,
          senderUid: authUser.uid,
          senderName: cleanText(body.senderName, 60) || 'Supporter',
          senderHandle: cleanText(body.senderHandle, 24).toLowerCase() || 'fan',
          senderAvatar: typeof body.senderAvatar === 'string' && body.senderAvatar.length <= 400_000 ? body.senderAvatar : '',
          amountNgn: check.amountNgn,
          source: 'wallet',
          walletTxId,
          note: cleanText(body.note, 120) || 'Wallet Naira Spray',
          createdAtMs: now,
        };
        store.sprayEvents.push(event);
        store.sprayEvents = store.sprayEvents.slice(-2000);

        const rewards = getOrCreateRewards(authUser.uid, event.senderHandle);
        rewards.points += 20;
        grantBadge(rewards, 'badge_sprayer', 'Big Spender', 'Sprayed Naira on a post or reel');
        saveStoreSync();

        void deps.dispatchBackgroundAlert(creatorUid, {
          type: 'payment',
          title: `Naira Spray: +₦${check.amountNgn.toLocaleString('en-NG')}`,
          body: `${event.senderName} sprayed your post from JN Wallet!`,
          url: '/?tab=feed',
        });

        res.status(201).json({ ok: true, event });
      } finally {
        inFlightWalletTx.delete(walletTxId);
      }
    }
  );

  // =========================================================================
  // 3. GROUP AJO (SAVINGS CIRCLES) & BILL SPLITTING
  // =========================================================================

  app.get('/api/community/ajo', async (req: Request, res: Response) => {
    const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Sign in required.' });
      return;
    }
    const circles = store.ajoCircles
      .filter((c) => c.memberUids.includes(authUser.uid))
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
    const splits = store.billSplits
      .filter(
        (s) =>
          s.creatorUid === authUser.uid ||
          s.participants.some((p) => p.uid === authUser.uid)
      )
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
    res.json({ ok: true, circles, splits });
  });

  app.post(
    '/api/community/ajo/splits',
    express.json({ limit: '16kb' }),
    deps.stripPrototypePollution,
    async (req: Request, res: Response) => {
      const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Sign in required.' });
        return;
      }
      const body = (req.body || {}) as {
        groupId?: string;
        groupName?: string;
        title?: string;
        totalNgn?: number;
        creatorName?: string;
        creatorHandle?: string;
        members?: Array<{ uid: string; name: string; handle: string }>;
      };
      const title = cleanText(body.title, 80);
      const totalNgn = Math.round(Number(body.totalNgn));
      const groupId = cleanText(body.groupId, 128) || 'direct_split';
      const groupName = cleanText(body.groupName, 60) || 'Friends Split';
      const rawMembers = Array.isArray(body.members) ? body.members : [];
      const uniqueOthers = rawMembers.filter((m) => m && SAFE_ID_REGEX.test(m.uid) && m.uid !== authUser.uid).slice(0, 20);

      if (title.length < 2) {
        res.status(400).json({ ok: false, error: 'Enter a split bill title.' });
        return;
      }
      if (!Number.isFinite(totalNgn) || totalNgn < 200 || totalNgn > 2_000_000) {
        res.status(400).json({ ok: false, error: 'Total bill must be between ₦200 and ₦2,000,000.' });
        return;
      }
      if (uniqueOthers.length === 0) {
        res.status(400).json({ ok: false, error: 'Select at least 1 friend to split with.' });
        return;
      }

      const headcount = uniqueOthers.length + 1; // creator + friends
      const shareNgn = Math.ceil(totalNgn / headcount);
      const now = Date.now();
      const split: GroupBillSplit = {
        id: `spl_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
        groupId,
        groupName,
        title,
        creatorUid: authUser.uid,
        creatorName: cleanText(body.creatorName, 60) || 'Creator',
        creatorHandle: cleanText(body.creatorHandle, 24).toLowerCase() || 'creator',
        totalNgn,
        participants: [
          {
            uid: authUser.uid,
            name: cleanText(body.creatorName, 60) || 'You',
            handle: cleanText(body.creatorHandle, 24).toLowerCase() || 'you',
            shareNgn,
            paid: true,
            paidAtMs: now,
          },
          ...uniqueOthers.map((m) => ({
            uid: m.uid,
            name: cleanText(m.name, 60) || 'Member',
            handle: cleanText(m.handle, 24).toLowerCase() || 'member',
            shareNgn,
            paid: false,
          })),
        ],
        status: 'open',
        createdAtMs: now,
      };
      store.billSplits.unshift(split);
      saveStoreSync();
      res.status(201).json({ ok: true, split });
    }
  );

  app.post(
    '/api/community/ajo/splits/:splitId/pay',
    express.json({ limit: '8kb' }),
    deps.stripPrototypePollution,
    async (req: Request, res: Response) => {
      const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Sign in required.' });
        return;
      }
      const split = store.billSplits.find((s) => s.id === String(req.params.splitId || '').trim());
      if (!split) {
        res.status(404).json({ ok: false, error: 'Split bill not found.' });
        return;
      }
      const participant = split.participants.find((p) => p.uid === authUser.uid);
      if (!participant) {
        res.status(403).json({ ok: false, error: 'You are not part of this split bill.' });
        return;
      }
      if (participant.paid) {
        res.status(409).json({ ok: false, error: 'Your share is already marked as paid.' });
        return;
      }
      const walletTxId = String((req.body as { walletTxId?: string })?.walletTxId || '').trim();
      inFlightWalletTx.add(walletTxId);
      try {
        const check = await verifyAuthoritativeWalletTx({
          txId: walletTxId,
          idToken: authUser.idToken,
          expectedSenderUid: authUser.uid,
          expectedRecipientUid: split.creatorUid,
          minAmountNgn: participant.shareNgn,
        });
        if (!check.ok) {
          res.status(check.status).json({ ok: false, error: check.error });
          return;
        }
        markWalletTxRedeemed(walletTxId);
        participant.paid = true;
        participant.paidAtMs = Date.now();
        participant.walletTxId = walletTxId;
        if (split.participants.every((p) => p.paid)) {
          split.status = 'settled';
        }
        saveStoreSync();
        res.json({ ok: true, split });
      } finally {
        inFlightWalletTx.delete(walletTxId);
      }
    }
  );

  app.post(
    '/api/community/ajo/circles',
    express.json({ limit: '16kb' }),
    deps.stripPrototypePollution,
    async (req: Request, res: Response) => {
      const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Sign in required.' });
        return;
      }
      const body = (req.body || {}) as {
        groupId?: string;
        groupName?: string;
        name?: string;
        contributionNgn?: number;
        frequency?: 'Daily' | 'Weekly' | 'Monthly';
        members?: Array<{ uid: string; name: string; handle: string; avatarUrl?: string }>;
      };
      const name = cleanText(body.name, 60);
      const contributionNgn = Math.round(Number(body.contributionNgn));
      const frequency =
        body.frequency === 'Daily' || body.frequency === 'Weekly' || body.frequency === 'Monthly'
          ? body.frequency
          : 'Weekly';
      const rawMembers = Array.isArray(body.members) ? body.members : [];
      const seenUids = new Set<string>();
      const orderedMembers: Array<{ uid: string; name: string; handle: string; avatarUrl: string }> = [];
      for (const m of rawMembers) {
        if (!m || !SAFE_ID_REGEX.test(m.uid) || seenUids.has(m.uid)) continue;
        seenUids.add(m.uid);
        orderedMembers.push({
          uid: m.uid,
          name: cleanText(m.name, 60) || 'Member',
          handle: cleanText(m.handle, 24).toLowerCase() || 'member',
          avatarUrl: typeof m.avatarUrl === 'string' && m.avatarUrl.length <= 400_000 ? m.avatarUrl : '',
        });
      }
      if (!seenUids.has(authUser.uid)) {
        res.status(400).json({ ok: false, error: 'Creator must be included in the Ajo circle members.' });
        return;
      }
      if (orderedMembers.length < 2 || orderedMembers.length > 20) {
        res.status(400).json({ ok: false, error: 'An Ajo circle needs between 2 and 20 members.' });
        return;
      }
      if (name.length < 3) {
        res.status(400).json({ ok: false, error: 'Enter an Ajo circle name (at least 3 characters).' });
        return;
      }
      if (!Number.isFinite(contributionNgn) || contributionNgn < 500 || contributionNgn > 500_000) {
        res.status(400).json({ ok: false, error: 'Contribution per round must be between ₦500 and ₦500,000.' });
        return;
      }

      const now = Date.now();
      const circle: AjoCircle = {
        id: `ajo_${now.toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
        groupId: body.groupId ? cleanText(body.groupId, 128) : undefined,
        groupName: body.groupName ? cleanText(body.groupName, 60) : undefined,
        name,
        creatorUid: authUser.uid,
        memberUids: orderedMembers.map((m) => m.uid),
        members: orderedMembers,
        contributionNgn,
        frequency,
        currentRound: 1,
        totalRounds: orderedMembers.length,
        // Round 1 payout recipient automatically sits out paying themselves
        roundPaidUids: [orderedMembers[0].uid],
        payoutHistory: [],
        status: 'active',
        createdAtMs: now,
        updatedAtMs: now,
      };
      store.ajoCircles.unshift(circle);
      saveStoreSync();
      res.status(201).json({ ok: true, circle });
    }
  );

  app.post(
    '/api/community/ajo/circles/:circleId/contribute',
    express.json({ limit: '8kb' }),
    deps.stripPrototypePollution,
    async (req: Request, res: Response) => {
      const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Sign in required.' });
        return;
      }
      const circle = store.ajoCircles.find((c) => c.id === String(req.params.circleId || '').trim());
      if (!circle) {
        res.status(404).json({ ok: false, error: 'Ajo circle not found.' });
        return;
      }
      if (circle.status !== 'active') {
        res.status(409).json({ ok: false, error: 'This Ajo circle has completed all rounds.' });
        return;
      }
      if (!circle.memberUids.includes(authUser.uid)) {
        res.status(403).json({ ok: false, error: 'You are not a member of this Ajo circle.' });
        return;
      }
      const recipient = circle.members[circle.currentRound - 1];
      if (!recipient) {
        res.status(409).json({ ok: false, error: 'Invalid round recipient.' });
        return;
      }
      if (recipient.uid === authUser.uid) {
        res.status(400).json({ ok: false, error: "You are this round's payout collector — other members contribute to you!" });
        return;
      }
      if (circle.roundPaidUids.includes(authUser.uid)) {
        res.status(409).json({ ok: false, error: 'You have already contributed for this round.' });
        return;
      }

      const walletTxId = String((req.body as { walletTxId?: string })?.walletTxId || '').trim();
      inFlightWalletTx.add(walletTxId);
      try {
        const check = await verifyAuthoritativeWalletTx({
          txId: walletTxId,
          idToken: authUser.idToken,
          expectedSenderUid: authUser.uid,
          expectedRecipientUid: recipient.uid,
          minAmountNgn: circle.contributionNgn,
        });
        if (!check.ok) {
          res.status(check.status).json({ ok: false, error: check.error });
          return;
        }
        markWalletTxRedeemed(walletTxId);
        circle.roundPaidUids.push(authUser.uid);
        const now = Date.now();
        circle.updatedAtMs = now;

        const rewards = getOrCreateRewards(authUser.uid);
        rewards.points += 30;
        grantBadge(rewards, 'badge_ajo', 'Ajo Champion', 'Contributed to a group Ajo savings circle');

        // Advance round when all non-recipient members have paid
        if (circle.roundPaidUids.length >= circle.members.length) {
          const totalPotNgn = circle.contributionNgn * (circle.members.length - 1);
          circle.payoutHistory.push({
            round: circle.currentRound,
            recipientUid: recipient.uid,
            recipientName: recipient.name,
            totalPotNgn,
            completedAtMs: now,
          });
          if (circle.currentRound >= circle.totalRounds) {
            circle.status = 'completed';
          } else {
            circle.currentRound += 1;
            const nextRecipient = circle.members[circle.currentRound - 1];
            circle.roundPaidUids = nextRecipient ? [nextRecipient.uid] : [];
          }
        }
        saveStoreSync();
        res.json({ ok: true, circle });
      } finally {
        inFlightWalletTx.delete(walletTxId);
      }
    }
  );

  // =========================================================================
  // 4. EXPLORE CHALLENGES
  // =========================================================================

  app.get('/api/community/challenges', (_req: Request, res: Response) => {
    const sorted = [...store.challenges].sort((a, b) => b.participantsCount - a.participantsCount || b.createdAtMs - a.createdAtMs);
    res.json({ ok: true, challenges: sorted.slice(0, 40) });
  });

  app.post(
    '/api/community/challenges',
    express.json({ limit: '8kb' }),
    deps.stripPrototypePollution,
    async (req: Request, res: Response) => {
      const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Sign in required.' });
        return;
      }
      const body = (req.body || {}) as {
        tag?: string;
        title?: string;
        description?: string;
        rewardLabel?: string;
        creatorName?: string;
      };
      const rawTag = cleanText(body.tag, 32).replace(/^#/, '').replace(/[^a-zA-Z0-9_]/g, '');
      const title = cleanText(body.title, 70);
      const description = cleanText(body.description, 220);
      if (rawTag.length < 2 || title.length < 3 || description.length < 5) {
        res.status(400).json({ ok: false, error: 'Provide a valid hashtag, title, and challenge description.' });
        return;
      }
      const now = Date.now();
      const challenge: CommunityChallenge = {
        id: `chg_${now.toString(36)}_${crypto.randomBytes(2).toString('hex')}`,
        tag: `#${rawTag}`,
        title,
        description,
        creatorUid: authUser.uid,
        creatorName: cleanText(body.creatorName, 60) || 'Creator',
        rewardLabel: cleanText(body.rewardLabel, 40) || 'Community Spotlight',
        participantsCount: 1,
        participantUids: [authUser.uid],
        createdAtMs: now,
      };
      store.challenges.unshift(challenge);
      saveStoreSync();
      res.status(201).json({ ok: true, challenge });
    }
  );

  app.post('/api/community/challenges/:id/join', async (req: Request, res: Response) => {
    const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Sign in required.' });
      return;
    }
    const chg = store.challenges.find((c) => c.id === String(req.params.id || '').trim());
    if (!chg) {
      res.status(404).json({ ok: false, error: 'Challenge not found.' });
      return;
    }
    if (!chg.participantUids.includes(authUser.uid)) {
      chg.participantUids.push(authUser.uid);
      chg.participantsCount = chg.participantUids.length;
      const rewards = getOrCreateRewards(authUser.uid);
      rewards.points += 15;
      saveStoreSync();
    }
    res.json({ ok: true, challenge: chg });
  });

  // =========================================================================
  // 5. DAILY STREAKS, PROFILE BADGES & INVITE REFERRAL REWARDS
  // =========================================================================

  app.get('/api/community/rewards', async (req: Request, res: Response) => {
    const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Sign in required.' });
      return;
    }
    const hintHandle = typeof req.query.handle === 'string' ? req.query.handle : '';
    const profile = getOrCreateRewards(authUser.uid, hintHandle);
    const todayKey = getNigeriaDateKey();
    res.json({
      ok: true,
      rewards: profile,
      checkedInToday: profile.lastCheckInDate === todayKey,
      todayKey,
    });
  });

  app.get('/api/community/badges/public', (_req: Request, res: Response) => {
    const byUid: Record<string, Array<{ id: string; title: string; subtitle: string; unlockedAtMs: number }>> = {};
    for (const [uid, r] of Object.entries(store.rewards)) {
      if (r.badges.length > 0) {
        byUid[uid] = r.badges;
      }
    }
    res.json({ ok: true, byUid });
  });

  app.post('/api/community/rewards/checkin', async (req: Request, res: Response) => {
    const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Sign in required.' });
      return;
    }
    const profile = getOrCreateRewards(authUser.uid);
    const todayKey = getNigeriaDateKey();
    if (profile.lastCheckInDate === todayKey) {
      res.json({ ok: true, alreadyCheckedIn: true, rewards: profile, todayKey });
      return;
    }
    const yesterdayKey = getYesterdayDateKey(todayKey);
    profile.currentStreak = profile.lastCheckInDate === yesterdayKey ? profile.currentStreak + 1 : 1;
    profile.longestStreak = Math.max(profile.longestStreak, profile.currentStreak);
    profile.lastCheckInDate = todayKey;
    profile.totalCheckIns += 1;
    profile.points += 20 + Math.min(30, profile.currentStreak * 5);
    profile.weeklyDays = Array.from(new Set([...profile.weeklyDays, todayKey])).slice(-7);

    if (profile.currentStreak >= 3) {
      grantBadge(profile, 'badge_streak_3', '3-Day Streak', 'Checked in 3 days in a row');
    }
    if (profile.currentStreak >= 7) {
      grantBadge(profile, 'badge_streak_7', '7-Day Flame', 'Checked in a full 7-day week');
      const coinWallet = deps.getOrCreateCoinWallet(authUser.uid);
      coinWallet.coins += 5;
      deps.saveLiveGiftsStore();
    }
    saveStoreSync();
    res.json({ ok: true, alreadyCheckedIn: false, rewards: profile, todayKey });
  });

  app.post(
    '/api/community/rewards/redeem-referral',
    express.json({ limit: '4kb' }),
    deps.stripPrototypePollution,
    async (req: Request, res: Response) => {
      const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Sign in required.' });
        return;
      }
      const code = cleanText((req.body as { code?: string })?.code, 32).toUpperCase();
      if (!code || code.length < 4) {
        res.status(400).json({ ok: false, error: 'Enter a valid invite referral code.' });
        return;
      }
      const mine = getOrCreateRewards(authUser.uid);
      if (mine.referredByCode) {
        res.status(409).json({ ok: false, error: `You already redeemed invite code ${mine.referredByCode}.` });
        return;
      }
      if (mine.referralCode === code) {
        res.status(400).json({ ok: false, error: 'You cannot redeem your own invite code.' });
        return;
      }
      const referrerEntry = Object.values(store.rewards).find((r) => r.referralCode === code);
      if (!referrerEntry) {
        res.status(404).json({ ok: false, error: 'Invite code not found. Ask your friend to open their Rewards tab first.' });
        return;
      }

      const bonusCoins = 10;
      mine.referredByCode = code;
      mine.points += 100;
      mine.referralBonusCoins += bonusCoins;

      referrerEntry.referralCount += 1;
      referrerEntry.points += 150;
      referrerEntry.referralBonusCoins += bonusCoins;
      grantBadge(referrerEntry, 'badge_builder', 'Community Builder', 'Invited a friend to JN CONNECT');

      const myCoins = deps.getOrCreateCoinWallet(authUser.uid);
      myCoins.coins += bonusCoins;
      const refCoins = deps.getOrCreateCoinWallet(referrerEntry.uid);
      refCoins.coins += bonusCoins;
      deps.saveLiveGiftsStore();
      saveStoreSync();

      void deps.dispatchBackgroundAlert(referrerEntry.uid, {
        type: 'like',
        title: 'Invite Reward Unlocked!',
        body: `A friend joined with ${code}! You both received +${bonusCoins} Live Coins & +150 XP.`,
        url: '/?tab=rewards',
      });

      res.json({ ok: true, rewards: mine, bonusCoins });
    }
  );

  // ==================== PAGE DIRECT MESSAGING ====================

  app.get('/api/community/pages/my-inbox', async (req: Request, res: Response) => {
    const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Sign in required.' });
      return;
    }
    const mine = store.pageThreads
      .filter((t) => t.visitorUid === authUser.uid || t.pageOwnerUid === authUser.uid)
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs)
      .slice(0, 100);
    res.json({ ok: true, threads: mine });
  });

  app.get('/api/community/pages/:pageId/threads', async (req: Request, res: Response) => {
    const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
    if (!authUser) {
      res.status(401).json({ ok: false, error: 'Sign in required.' });
      return;
    }
    const pageId = String(req.params.pageId || '').trim();
    if (!SAFE_ID_REGEX.test(pageId)) {
      res.status(400).json({ ok: false, error: 'Invalid Page ID.' });
      return;
    }

    let ownerUid = '';
    const pageDoc = await deps.getFirestoreDoc(`pages/${pageId}`, authUser.idToken);
    if (pageDoc.status === 'found') {
      ownerUid = deps.readFirestoreString(pageDoc.fields, 'ownerUid');
    } else {
      const existing = store.pageThreads.find((t) => t.pageId === pageId && t.pageOwnerUid);
      if (existing) ownerUid = existing.pageOwnerUid;
    }

    const isOwner = Boolean(ownerUid && ownerUid === authUser.uid);
    const matching = store.pageThreads
      .filter((t) => t.pageId === pageId && (isOwner || t.visitorUid === authUser.uid || t.pageOwnerUid === authUser.uid))
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);

    res.json({ ok: true, threads: matching });
  });

  app.post(
    '/api/community/pages/:pageId/messages',
    express.json({ limit: '16kb' }),
    deps.stripPrototypePollution,
    async (req: Request, res: Response) => {
      const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Sign in required.' });
        return;
      }
      const pageId = String(req.params.pageId || '').trim();
      if (!SAFE_ID_REGEX.test(pageId)) {
        res.status(400).json({ ok: false, error: 'Invalid Page ID.' });
        return;
      }

      const body = (req.body || {}) as {
        text?: string;
        senderRole?: string;
        threadId?: string;
        pageName?: string;
        pageHandle?: string;
        pageAvatar?: string;
        pageOwnerUid?: string;
        senderName?: string;
        senderHandle?: string;
        senderAvatar?: string;
      };

      const text = cleanText(body.text, 1000);
      if (!text) {
        res.status(400).json({ ok: false, error: 'Enter a message first.' });
        return;
      }

      const requestedRole = body.senderRole === 'page' ? 'page' : 'user';
      const pageDoc = await deps.getFirestoreDoc(`pages/${pageId}`, authUser.idToken);

      let verifiedOwnerUid = '';
      let verifiedPageName = cleanText(body.pageName, 60) || 'Page';
      let verifiedPageHandle = cleanText(body.pageHandle, 24).toLowerCase().replace(/[^a-z0-9_]/g, '') || 'page';
      const safePageAvatar =
        typeof body.pageAvatar === 'string' && SAFE_IMAGE_URL_REGEX.test(body.pageAvatar)
          ? body.pageAvatar.slice(0, 400000)
          : '';

      if (pageDoc.status === 'found') {
        verifiedOwnerUid = deps.readFirestoreString(pageDoc.fields, 'ownerUid');
        verifiedPageName = deps.readFirestoreString(pageDoc.fields, 'name') || verifiedPageName;
        verifiedPageHandle = deps.readFirestoreString(pageDoc.fields, 'handle') || verifiedPageHandle;
      } else {
        const knownThread = store.pageThreads.find((t) => t.pageId === pageId);
        verifiedOwnerUid =
          knownThread?.pageOwnerUid ||
          (typeof body.pageOwnerUid === 'string' && SAFE_ID_REGEX.test(body.pageOwnerUid) ? body.pageOwnerUid : '');
      }

      if (requestedRole === 'page' && (!verifiedOwnerUid || verifiedOwnerUid !== authUser.uid)) {
        res.status(403).json({ ok: false, error: 'Only the Page owner can reply as this Page.' });
        return;
      }

      const senderName = cleanText(body.senderName, 60) || 'Member';
      const senderHandle = cleanText(body.senderHandle, 24).toLowerCase().replace(/[^a-z0-9_]/g, '') || 'member';
      const senderAvatar =
        typeof body.senderAvatar === 'string' && SAFE_IMAGE_URL_REGEX.test(body.senderAvatar)
          ? body.senderAvatar.slice(0, 400000)
          : '';

      let thread: PageMessageThread | undefined;
      if (requestedRole === 'page') {
        const targetThreadId = cleanText(body.threadId, 140);
        thread = store.pageThreads.find(
          (t) => t.id === targetThreadId && t.pageId === pageId && t.pageOwnerUid === authUser.uid
        );
        if (!thread) {
          res.status(404).json({ ok: false, error: 'Select a conversation thread to reply to.' });
          return;
        }
      } else {
        thread = store.pageThreads.find(
          (t) => t.pageId === pageId && t.visitorUid === authUser.uid
        );
        if (!thread) {
          const nowMs = Date.now();
          thread = {
            id: `pmsg_thr_${pageId}_${authUser.uid}`.slice(0, 140),
            pageId,
            pageName: verifiedPageName,
            pageHandle: verifiedPageHandle,
            pageAvatar: safePageAvatar.startsWith('data:') ? '' : safePageAvatar,
            pageOwnerUid: verifiedOwnerUid,
            visitorUid: authUser.uid,
            visitorName: senderName,
            visitorHandle: senderHandle,
            visitorAvatar: senderAvatar.startsWith('data:') ? '' : senderAvatar,
            messages: [],
            lastMessage: '',
            ownerUnread: 0,
            visitorUnread: 0,
            createdAtMs: nowMs,
            updatedAtMs: nowMs,
          };
          store.pageThreads.push(thread);
        }
      }

      const nowMs = Date.now();
      const msg: PageDirectMessage = {
        id: `pmsg_${nowMs.toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
        senderUid: authUser.uid,
        senderRole: requestedRole,
        senderName: requestedRole === 'page' ? verifiedPageName : senderName,
        senderHandle: requestedRole === 'page' ? verifiedPageHandle : senderHandle,
        senderAvatar: requestedRole === 'page' ? thread.pageAvatar : senderAvatar.startsWith('data:') ? '' : senderAvatar,
        text,
        createdAtMs: nowMs,
      };

      thread.messages.push(msg);
      if (thread.messages.length > 200) {
        thread.messages = thread.messages.slice(-200);
      }
      thread.lastMessage = text.slice(0, 200);
      thread.updatedAtMs = nowMs;
      if (requestedRole === 'user') {
        thread.ownerUnread += 1;
        thread.visitorUnread = 0;
      } else {
        thread.visitorUnread += 1;
        thread.ownerUnread = 0;
      }
      saveStoreSync();

      const recipientUid = requestedRole === 'user' ? thread.pageOwnerUid : thread.visitorUid;
      if (recipientUid && recipientUid !== authUser.uid) {
        void deps.dispatchBackgroundAlert(recipientUid, {
          type: 'message',
          title: requestedRole === 'user' ? `${senderName} messaged ${verifiedPageName}` : `${verifiedPageName} replied`,
          body: text.slice(0, 120),
          url: '/?tab=pages',
        });
      }

      res.json({ ok: true, thread, message: msg });
    }
  );

  app.post(
    '/api/community/pages/:pageId/threads/:threadId/read',
    express.json({ limit: '4kb' }),
    deps.stripPrototypePollution,
    async (req: Request, res: Response) => {
      const authUser = await deps.verifyFirebaseAuth(deps.extractFirebaseAuthHeader(req));
      if (!authUser) {
        res.status(401).json({ ok: false, error: 'Sign in required.' });
        return;
      }
      const pageId = String(req.params.pageId || '').trim();
      const threadId = String(req.params.threadId || '').trim();
      const thread = store.pageThreads.find((t) => t.id === threadId && t.pageId === pageId);
      if (!thread) {
        res.json({ ok: true });
        return;
      }
      if (thread.pageOwnerUid === authUser.uid) {
        thread.ownerUnread = 0;
      }
      if (thread.visitorUid === authUser.uid) {
        thread.visitorUnread = 0;
      }
      saveStore();
      res.json({ ok: true });
    }
  );
}
