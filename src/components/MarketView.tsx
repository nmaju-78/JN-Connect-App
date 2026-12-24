import React, { useEffect, useMemo, useState } from 'react';
import {
  Banknote,
  CheckCircle2,
  Fingerprint,
  ImagePlus,
  Loader2,
  MapPin,
  Package,
  Plus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import type { MarketPayoutRecord } from '../hooks/useCommunityFeatures';
import { preparePhotoForPost } from '../lib/media';
import type {
  MarketCategory,
  MarketCondition,
  MarketListing,
  MarketOrder,
  MarketSellerBalance,
  Page,
  PublicProfile,
} from '../types';
import { Avatar } from './Avatar';

interface SimpleBankItem {
  code: string;
  name: string;
}

const CATEGORIES: Array<'All' | MarketCategory> = [
  'All',
  'Electronics',
  'Phones & Gadgets',
  'Fashion',
  'Food & Drinks',
  'Home & Beauty',
  'Services',
];

const STATUS_STYLE: Record<string, { label: string; cls: string }> = {
  in_escrow: { label: 'In Escrow', cls: 'bg-amber-100 text-amber-900' },
  shipped: { label: 'Shipped', cls: 'bg-blue-100 text-blue-900' },
  completed: { label: 'Completed', cls: 'bg-emerald-100 text-emerald-800' },
  disputed: { label: 'Disputed', cls: 'bg-rose-100 text-rose-800' },
  refunded: { label: 'Refunded', cls: 'bg-slate-200 text-slate-700' },
};

interface MarketViewProps {
  currentUser: PublicProfile;
  ownedPages: Page[];
  listings: MarketListing[];
  orders: MarketOrder[];
  sellerBalance: MarketSellerBalance;
  payouts: MarketPayoutRecord[];
  paymentMode: 'live' | 'test' | 'unconfigured';
  pinSet: boolean;
  hasBiometric: boolean;
  busy: boolean;
  error: string | null;
  info: string | null;
  onVerifyBiometric?: () => Promise<string | null>;
  onCreateListing: (input: {
    title: string;
    description: string;
    priceNgn: number;
    category: MarketCategory;
    condition: MarketCondition;
    location: string;
    imageUrl: string;
    pageId?: string;
    pageName?: string;
  }) => Promise<MarketListing>;
  onDeleteListing: (id: string) => Promise<void>;
  onPlaceWalletOrder: (input: {
    listing: MarketListing;
    deliveryNote: string;
    pin?: string;
    biometricToken?: string;
  }) => Promise<MarketOrder>;
  onStartPaystackOrder: (input: {
    listing: MarketListing;
    deliveryNote: string;
  }) => Promise<void>;
  onShipOrder: (id: string) => Promise<void>;
  onConfirmOrder: (id: string) => Promise<void>;
  onDisputeOrder: (id: string, reason: string) => Promise<void>;
  onRefundOrder: (id: string) => Promise<void>;
  onWithdrawBalance: (input: {
    amountNgn: number;
    bankCode: string;
    bankName: string;
    accountNumber: string;
    accountName: string;
  }) => Promise<void>;
  onGetBanks: () => Promise<SimpleBankItem[]>;
  onResolveBankAccount: (
    accountNumber: string,
    bankCode: string
  ) => Promise<{ accountName: string }>;
  onRefreshOrders: () => Promise<void>;
}

type MarketTab = 'browse' | 'orders' | 'payouts';

export function MarketView({
  currentUser,
  ownedPages,
  listings,
  orders,
  sellerBalance,
  payouts,
  paymentMode,
  pinSet,
  hasBiometric,
  busy,
  error,
  info,
  onVerifyBiometric,
  onCreateListing,
  onDeleteListing,
  onPlaceWalletOrder,
  onStartPaystackOrder,
  onShipOrder,
  onConfirmOrder,
  onDisputeOrder,
  onRefundOrder,
  onWithdrawBalance,
  onGetBanks,
  onResolveBankAccount,
  onRefreshOrders,
}: MarketViewProps) {
  const [tab, setTab] = useState<MarketTab>('browse');
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'All' | MarketCategory>('All');
  const [showSellModal, setShowSellModal] = useState(false);
  const [selectedListing, setSelectedListing] = useState<MarketListing | null>(null);

  // Sell form
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [price, setPrice] = useState('');
  const [sellCategory, setSellCategory] = useState<MarketCategory>('Electronics');
  const [condition, setCondition] = useState<MarketCondition>('New');
  const [location, setLocation] = useState(currentUser.location || 'Lagos, Nigeria');
  const [selectedPageId, setSelectedPageId] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [sellErr, setSellErr] = useState<string | null>(null);

  // Checkout state
  const [payMethod, setPayMethod] = useState<'wallet' | 'paystack'>('wallet');
  const [deliveryNote, setDeliveryNote] = useState('');
  const [pin, setPin] = useState('');
  const [checkoutErr, setCheckoutErr] = useState<string | null>(null);

  // Dispute state
  const [disputeOrderId, setDisputeOrderId] = useState<string | null>(null);
  const [disputeReason, setDisputeReason] = useState('');

  // Payout form
  const [banks, setBanks] = useState<SimpleBankItem[]>([]);
  const [bankCode, setBankCode] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountName, setAccountName] = useState('');
  const [resolvingAcct, setResolvingAcct] = useState(false);
  const [withdrawAmount, setWithdrawAmount] = useState('');
  const [payoutErr, setPayoutErr] = useState<string | null>(null);

  useEffect(() => {
    if (tab === 'payouts' && banks.length === 0) {
      void onGetBanks()
        .then((list) => setBanks(list))
        .catch(() => {});
    }
    if (tab === 'orders' || tab === 'payouts') {
      void onRefreshOrders();
    }
  }, [tab, banks.length, onGetBanks, onRefreshOrders]);

  useEffect(() => {
    if (accountNumber.length === 10 && bankCode) {
      setResolvingAcct(true);
      setAccountName('');
      setPayoutErr(null);
      void onResolveBankAccount(accountNumber, bankCode)
        .then((res) => setAccountName(res.accountName))
        .catch((err) => setPayoutErr(err instanceof Error ? err.message : 'Could not verify account.'))
        .finally(() => setResolvingAcct(false));
    } else {
      setAccountName('');
    }
  }, [accountNumber, bankCode, onResolveBankAccount]);

  const filteredListings = useMemo(() => {
    const q = search.trim().toLowerCase();
    return listings.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (q) {
        return (
          item.title.toLowerCase().includes(q) ||
          item.description.toLowerCase().includes(q) ||
          item.location.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [listings, category, search]);

  const handlePhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploadingPhoto(true);
    setSellErr(null);
    try {
      const url = await preparePhotoForPost(file);
      setImageUrl(url);
    } catch (err) {
      setSellErr(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handlePublishListing = async (e: React.FormEvent) => {
    e.preventDefault();
    setSellErr(null);
    const priceNgn = Math.floor(Number(price.replace(/[^0-9]/g, '')));
    if (title.trim().length < 3) {
      setSellErr('Add an item title.');
      return;
    }
    if (!Number.isFinite(priceNgn) || priceNgn < 100) {
      setSellErr('Price must be at least ₦100.');
      return;
    }
    const page = ownedPages.find((p) => p.id === selectedPageId);
    try {
      await onCreateListing({
        title: title.trim(),
        description: desc.trim(),
        priceNgn,
        category: sellCategory,
        condition,
        location: location.trim() || 'Nigeria',
        imageUrl,
        pageId: page?.id,
        pageName: page?.name,
      });
      setTitle('');
      setDesc('');
      setPrice('');
      setImageUrl('');
      setSelectedPageId('');
      setShowSellModal(false);
    } catch (err) {
      setSellErr(err instanceof Error ? err.message : 'Could not publish listing.');
    }
  };

  const handleBuySubmit = async (biometricToken?: string) => {
    if (!selectedListing) return;
    setCheckoutErr(null);
    if (payMethod === 'paystack') {
      try {
        await onStartPaystackOrder({
          listing: selectedListing,
          deliveryNote: deliveryNote.trim(),
        });
      } catch (err) {
        setCheckoutErr(err instanceof Error ? err.message : 'Paystack checkout unavailable.');
      }
      return;
    }
    if (!biometricToken && pinSet && pin.trim().length !== 4) {
      setCheckoutErr('Enter your 4-digit Wallet PIN or use Biometric.');
      return;
    }
    try {
      await onPlaceWalletOrder({
        listing: selectedListing,
        deliveryNote: deliveryNote.trim(),
        pin: !biometricToken ? pin.trim() : undefined,
        biometricToken,
      });
      setSelectedListing(null);
      setDeliveryNote('');
      setPin('');
      setTab('orders');
    } catch (err) {
      setCheckoutErr(err instanceof Error ? err.message : 'Escrow order failed.');
    }
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    setPayoutErr(null);
    const amountNgn = Math.floor(Number(withdrawAmount.replace(/[^0-9]/g, '')));
    if (!Number.isFinite(amountNgn) || amountNgn < 100) {
      setPayoutErr('Minimum withdrawal is ₦100.');
      return;
    }
    if (amountNgn > sellerBalance.availableNgn) {
      setPayoutErr('Amount exceeds your available balance.');
      return;
    }
    const bank = banks.find((b) => b.code === bankCode);
    if (!bank || !accountName) {
      setPayoutErr('Select a bank and verify your 10-digit account number.');
      return;
    }
    try {
      await onWithdrawBalance({
        amountNgn,
        bankCode: bank.code,
        bankName: bank.name,
        accountNumber,
        accountName,
      });
      setWithdrawAmount('');
    } catch (err) {
      setPayoutErr(err instanceof Error ? err.message : 'Withdrawal failed.');
    }
  };

  return (
    <div className="space-y-4 pb-24 lg:pb-10">
      {/* Header */}
      <div className="bg-white rounded-2xl border border-slate-200/85 p-4 sm:p-5 flex items-center justify-between gap-3 shadow-2xs">
        <div className="min-w-0">
          <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900 flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-emerald-600 shrink-0" />
            <span>JN Market</span>
          </h1>
          <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-1">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
            <span>Protected by Escrow — seller paid only after delivery</span>
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setSellErr(null);
            setShowSellModal(true);
          }}
          className="min-h-[42px] px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Sell Item</span>
        </button>
      </div>

      {/* Sub-navigation */}
      <div className="grid grid-cols-3 gap-1 p-1 bg-white rounded-2xl border border-slate-200/85 shadow-2xs">
        {(
          [
            { id: 'browse', label: 'Browse' },
            { id: 'orders', label: `Orders (${orders.length})` },
            { id: 'payouts', label: 'Payouts' },
          ] as Array<{ id: MarketTab; label: string }>
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`min-h-[40px] rounded-xl text-xs font-bold cursor-pointer transition-colors whitespace-nowrap ${
              tab === t.id
                ? 'bg-emerald-600 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {info && (
        <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{info}</span>
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs text-rose-700">
          {error}
        </div>
      )}

      {/* BROWSE TAB */}
      {tab === 'browse' && (
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search phones, fashion, services, locations..."
              className="w-full min-h-[44px] pl-10 pr-4 rounded-2xl bg-white border border-slate-200 text-sm focus:outline-none focus:border-emerald-600 shadow-2xs"
            />
          </div>

          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold shrink-0 cursor-pointer border transition-colors ${
                  category === cat
                    ? 'bg-slate-900 border-slate-900 text-white'
                    : 'bg-white border-slate-200 text-slate-700 hover:border-emerald-400'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {filteredListings.map((item) => {
              const isMine = item.sellerUid === currentUser.uid;
              return (
                <article
                  key={item.id}
                  className="bg-white rounded-2xl border border-slate-200/85 overflow-hidden shadow-2xs flex flex-col"
                >
                  <div className="aspect-[4/3] bg-slate-100 relative overflow-hidden">
                    {item.imageUrl ? (
                      <img
                        src={item.imageUrl}
                        alt={item.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-slate-400">
                        <Package className="w-10 h-10" />
                      </div>
                    )}
                    <span className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-md bg-white/95 text-slate-800 text-[10px] font-bold shadow-xs">
                      {item.condition}
                    </span>
                    <span className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-slate-900/90 text-white text-xs font-bold font-mono-num">
                      ₦{item.priceNgn.toLocaleString()}
                    </span>
                  </div>
                  <div className="p-3.5 flex-1 flex flex-col gap-2">
                    <div>
                      <p className="font-display text-sm font-bold text-slate-900 line-clamp-1">
                        {item.title}
                      </p>
                      <p className="text-xs text-slate-500 line-clamp-2 mt-0.5">
                        {item.description || item.category}
                      </p>
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 mt-auto">
                      <span className="inline-flex items-center gap-1 truncate">
                        <MapPin className="w-3 h-3 shrink-0" />
                        {item.location}
                      </span>
                      <span className="truncate font-medium">@{item.sellerHandle}</span>
                    </div>
                    <div className="pt-1 flex gap-2">
                      {isMine ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void onDeleteListing(item.id)}
                          className="w-full min-h-[40px] rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Remove Listing</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setCheckoutErr(null);
                            setPin('');
                            setDeliveryNote('');
                            setPayMethod('wallet');
                            setSelectedListing(item);
                          }}
                          className="w-full min-h-[40px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <ShieldCheck className="w-3.5 h-3.5" />
                          <span>Buy with Escrow</span>
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
            {filteredListings.length === 0 && (
              <div className="col-span-full bg-white rounded-2xl border border-slate-200 p-8 text-center space-y-2">
                <ShoppingBag className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="text-sm font-bold text-slate-800">No items listed yet</p>
                <p className="text-xs text-slate-500">Tap Sell Item to list a product or service with escrow protection.</p>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ORDERS TAB */}
      {tab === 'orders' && (
        <div className="space-y-3">
          {orders.map((order) => {
            const isBuyer = order.buyerUid === currentUser.uid;
            const badge = STATUS_STYLE[order.status] || { label: order.status, cls: 'bg-slate-200 text-slate-700' };
            return (
              <div
                key={order.id}
                className="bg-white rounded-2xl border border-slate-200/85 p-4 space-y-3 shadow-2xs"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <span className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold mb-1 ${badge.cls}`}>
                      {badge.label}
                    </span>
                    <p className="font-display text-sm font-bold text-slate-900 truncate">
                      {order.listingTitle}
                    </p>
                    <p className="text-xs text-slate-500">
                      {isBuyer ? `Seller: @${order.sellerHandle}` : `Buyer: @${order.buyerHandle}`}
                      {order.deliveryNote ? ` · ${order.deliveryNote}` : ''}
                    </p>
                  </div>
                  <p className="font-mono-num text-sm font-bold text-slate-900 shrink-0">
                    ₦{order.amountNgn.toLocaleString()}
                  </p>
                </div>

                {order.disputeReason && (
                  <p className="text-xs bg-rose-50 border border-rose-200 text-rose-700 rounded-xl px-3 py-2">
                    Dispute note: {order.disputeReason}
                  </p>
                )}

                <div className="flex flex-wrap gap-2">
                  {!isBuyer && order.status === 'in_escrow' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onShipOrder(order.id)}
                      className="min-h-[40px] px-4 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Truck className="w-3.5 h-3.5" />
                      <span>Mark Shipped</span>
                    </button>
                  )}

                  {isBuyer && (order.status === 'in_escrow' || order.status === 'shipped') && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void onConfirmOrder(order.id)}
                        className="min-h-[40px] px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Confirm Delivery &amp; Release</span>
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          setDisputeOrderId(order.id);
                          setDisputeReason('');
                        }}
                        className="min-h-[40px] px-4 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold cursor-pointer"
                      >
                        Dispute
                      </button>
                    </>
                  )}

                  {!isBuyer && (order.status === 'in_escrow' || order.status === 'disputed') && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onRefundOrder(order.id)}
                      className="min-h-[40px] px-4 rounded-xl bg-slate-200 hover:bg-slate-300 text-slate-800 text-xs font-bold cursor-pointer"
                    >
                      Refund Buyer
                    </button>
                  )}
                </div>

                {disputeOrderId === order.id && (
                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      value={disputeReason}
                      onChange={(e) => setDisputeReason(e.target.value)}
                      placeholder="Explain the issue..."
                      className="flex-1 min-h-[40px] px-3 rounded-xl border border-rose-200 text-xs focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        if (!disputeReason.trim()) return;
                        await onDisputeOrder(order.id, disputeReason.trim());
                        setDisputeOrderId(null);
                      }}
                      className="min-h-[40px] px-3.5 rounded-xl bg-rose-600 text-white text-xs font-bold cursor-pointer"
                    >
                      Submit
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          {orders.length === 0 && (
            <div className="bg-white rounded-2xl border border-slate-200 p-8 text-center text-xs text-slate-500">
              No market orders yet. Buy or sell with escrow protection to track orders here.
            </div>
          )}
        </div>
      )}

      {/* PAYOUTS TAB */}
      {tab === 'payouts' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-amber-800">Locked in Escrow</p>
              <p className="font-display text-xl font-bold font-mono-num text-amber-950 mt-0.5">
                ₦{sellerBalance.escrowPendingNgn.toLocaleString()}
              </p>
            </div>
            <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-4">
              <p className="text-[11px] font-semibold text-emerald-800">Available to Withdraw</p>
              <p className="font-display text-xl font-bold font-mono-num text-emerald-950 mt-0.5">
                ₦{sellerBalance.availableNgn.toLocaleString()}
              </p>
            </div>
          </div>

          <form
            onSubmit={handleWithdraw}
            className="bg-white rounded-2xl border border-slate-200/85 p-4 space-y-3 shadow-2xs"
          >
            <h2 className="font-display text-sm font-bold text-slate-900 flex items-center gap-2">
              <Banknote className="w-4 h-4 text-emerald-600" />
              <span>Withdraw to Nigerian Bank</span>
            </h2>
            <select
              value={bankCode}
              onChange={(e) => setBankCode(e.target.value)}
              className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm bg-white focus:outline-none focus:border-emerald-600"
            >
              <option value="">Select Bank</option>
              {banks.map((b) => (
                <option key={b.code} value={b.code}>
                  {b.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              inputMode="numeric"
              maxLength={10}
              value={accountNumber}
              onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
              placeholder="10-digit account number"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-emerald-600"
            />
            {resolvingAcct && <p className="text-xs text-slate-500">Verifying account name...</p>}
            {accountName && (
              <p className="text-xs font-bold text-emerald-700 bg-emerald-50 rounded-xl px-3 py-2">
                ✓ {accountName}
              </p>
            )}
            <input
              type="text"
              inputMode="numeric"
              value={withdrawAmount}
              onChange={(e) => setWithdrawAmount(e.target.value.replace(/\D/g, '').slice(0, 8))}
              placeholder="Amount in ₦"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-emerald-600"
            />
            {payoutErr && <p className="text-xs text-rose-600">{payoutErr}</p>}
            <button
              type="submit"
              disabled={busy || !accountName || sellerBalance.availableNgn < 100}
              className="w-full min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              {busy && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Withdraw Funds</span>
            </button>
          </form>

          {payouts.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-200/85 p-4 space-y-2 shadow-2xs">
              <p className="text-xs font-bold text-slate-800">Recent Payouts</p>
              {payouts.map((p) => (
                <div key={p.id} className="flex items-center justify-between text-xs py-1.5 border-b border-slate-100 last:border-0">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-800 truncate">{p.bankName} · {p.accountNumber}</p>
                    <p className="text-[11px] text-slate-500 truncate">{p.accountName}</p>
                  </div>
                  <span className="font-mono-num font-bold text-emerald-700 shrink-0">
                    ₦{p.amountNgn.toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* SELL ITEM MODAL */}
      {showSellModal && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center"
          onClick={() => setShowSellModal(false)}
        >
          <div
            className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl max-h-[92dvh] overflow-y-auto p-5 space-y-3.5 shadow-2xl pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900">List Item on JN Market</h3>
              <button
                type="button"
                onClick={() => setShowSellModal(false)}
                className="min-h-[38px] min-w-[38px] rounded-full bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handlePublishListing} className="space-y-3">
              <label className="block rounded-2xl border-2 border-dashed border-slate-200 hover:border-emerald-400 p-4 text-center cursor-pointer bg-slate-50">
                {imageUrl ? (
                  <img src={imageUrl} alt="Preview" className="max-h-48 mx-auto rounded-xl object-cover" />
                ) : (
                  <div className="flex flex-col items-center gap-1.5 text-slate-500 text-xs">
                    {uploadingPhoto ? (
                      <Loader2 className="w-6 h-6 animate-spin text-emerald-600" />
                    ) : (
                      <ImagePlus className="w-6 h-6 text-emerald-600" />
                    )}
                    <span className="font-semibold">
                      {uploadingPhoto ? 'Uploading photo...' : 'Add product photo'}
                    </span>
                  </div>
                )}
                <input type="file" accept="image/*" onChange={handlePhotoPick} className="sr-only" />
              </label>

              <input
                type="text"
                maxLength={80}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Item title (e.g. iPhone 13 Pro 256GB)"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-emerald-600"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <input
                  type="text"
                  inputMode="numeric"
                  value={price}
                  onChange={(e) => setPrice(e.target.value.replace(/\D/g, '').slice(0, 8))}
                  placeholder="Price in ₦"
                  className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm font-mono-num focus:outline-none focus:border-emerald-600"
                />
                <select
                  value={sellCategory}
                  onChange={(e) => setSellCategory(e.target.value as MarketCategory)}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  {CATEGORIES.filter((c) => c !== 'All').map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <select
                  value={condition}
                  onChange={(e) => setCondition(e.target.value as MarketCondition)}
                  className="min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="New">New</option>
                  <option value="UK Used">UK Used</option>
                  <option value="Pre-owned">Pre-owned</option>
                  <option value="Service">Service</option>
                </select>
                <input
                  type="text"
                  maxLength={50}
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="City / State"
                  className="min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              {ownedPages.length > 0 && (
                <select
                  value={selectedPageId}
                  onChange={(e) => setSelectedPageId(e.target.value)}
                  className="w-full min-h-[44px] px-3 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="">Sell as {currentUser.displayName}</option>
                  {ownedPages.map((pg) => (
                    <option key={pg.id} value={pg.id}>
                      Sell via Page: {pg.name}
                    </option>
                  ))}
                </select>
              )}
              <textarea
                rows={3}
                maxLength={500}
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                placeholder="Describe condition, delivery options, or details..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-emerald-600 resize-none"
              />
              {sellErr && <p className="text-xs text-rose-600">{sellErr}</p>}
              <button
                type="submit"
                disabled={busy || uploadingPhoto}
                className="w-full min-h-[46px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Publish Listing</span>
              </button>
            </form>
          </div>
        </div>
      )}

      {/* BUY WITH ESCROW MODAL */}
      {selectedListing && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center"
          onClick={() => setSelectedListing(null)}
        >
          <div
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-5 space-y-4 shadow-2xl pb-safe"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Avatar src={selectedListing.sellerAvatar} name={selectedListing.sellerName} size="sm" />
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-bold text-slate-900 truncate">
                    {selectedListing.title}
                  </h3>
                  <p className="text-xs font-bold font-mono-num text-emerald-700">
                    ₦{selectedListing.priceNgn.toLocaleString()} · Escrow Protected
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedListing(null)}
                className="min-h-[38px] min-w-[38px] rounded-full bg-slate-100 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
              <button
                type="button"
                onClick={() => setPayMethod('wallet')}
                className={`min-h-[40px] rounded-lg text-xs font-bold cursor-pointer ${
                  payMethod === 'wallet' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                JN Wallet
              </button>
              <button
                type="button"
                onClick={() => setPayMethod('paystack')}
                disabled={paymentMode === 'unconfigured'}
                className={`min-h-[40px] rounded-lg text-xs font-bold cursor-pointer disabled:opacity-45 ${
                  payMethod === 'paystack' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600'
                }`}
              >
                Paystack
              </button>
            </div>

            <input
              type="text"
              maxLength={120}
              value={deliveryNote}
              onChange={(e) => setDeliveryNote(e.target.value)}
              placeholder="Delivery note / pickup address / phone"
              className="w-full min-h-[44px] px-3.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-emerald-600"
            />

            {payMethod === 'wallet' && pinSet && (
              <div className="flex gap-2">
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
                  placeholder="4-digit PIN"
                  className="flex-1 min-h-[44px] px-3 rounded-xl border border-slate-200 text-center tracking-[0.35em] font-mono-num focus:outline-none focus:border-emerald-600"
                />
                {hasBiometric && onVerifyBiometric && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      const token = await onVerifyBiometric();
                      if (token) await handleBuySubmit(token);
                    }}
                    className="min-h-[44px] px-3.5 rounded-xl bg-slate-900 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Fingerprint className="w-4 h-4" />
                    <span>Unlock</span>
                  </button>
                )}
              </div>
            )}

            {checkoutErr && <p className="text-xs text-rose-600">{checkoutErr}</p>}

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleBuySubmit()}
              className="w-full min-h-[48px] rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ShieldCheck className="w-4 h-4" />}
              <span className="font-mono-num">
                Lock ₦{selectedListing.priceNgn.toLocaleString()} in Escrow
              </span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
