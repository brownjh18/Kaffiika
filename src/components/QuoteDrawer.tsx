import React, { useEffect, useState } from 'react';
import {
  X,
  Trash2,
  Plus,
  Minus,
  ShoppingBag,
  MessageCircle,
  CheckCircle2,
  MapPin,
  Scale,
  Send,
  AlertCircle,
  User,
} from 'lucide-react';
import {
  Product,
  Branch,
  COMPANY_INFO,
  CustomerOrder,
  PageRoute,
} from '../data/kaffiikaData';
import type { AuthUser } from './AuthModal';

export interface QuoteItem {
  product: Product;
  quantity: number;
}

interface QuoteDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  items: QuoteItem[];
  branches: Branch[];
  onUpdateQuantity: (productId: number, quantity: number) => void;
  onRemoveItem: (productId: number) => void;
  onClearItems: () => void;
  selectedBranchId: string;
  onSelectBranch: (branchId: string) => void;
  onCreateOrder: (order: CustomerOrder) => void | Promise<void>;
  onPayWithMobileMoney?: (order: CustomerOrder) => Promise<string | void>;
  onOpenProfile?: () => void;
  onNavigate?: (page: PageRoute) => void;
  currentUser?: AuthUser | null;
  productCount?: number;
}

export const QuoteDrawer: React.FC<QuoteDrawerProps> = ({
  isOpen,
  onClose,
  items,
  branches,
  onUpdateQuantity,
  onRemoveItem,
  onClearItems,
  selectedBranchId,
  onSelectBranch,
  onCreateOrder,
  onPayWithMobileMoney,
  onOpenProfile,
  onNavigate,
  currentUser,
  productCount = 29,
}) => {
  const [farmerName, setFarmerName] = useState('');
  const [farmerPhone, setFarmerPhone] = useState('');
  const [farmerEmail, setFarmerEmail] = useState('');
  const [deliveryMode, setDeliveryMode] = useState<'Branch Pickup' | 'Farm Delivery'>(
    'Branch Pickup'
  );
  const [submittedOrderRef, setSubmittedOrderRef] = useState<string | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<'pay_later' | 'pesapal'>('pay_later');
  const [busy, setBusy] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  useEffect(() => {
    if (currentUser) {
      setFarmerName((v) => v || currentUser.name || '');
      setFarmerEmail((v) => v || currentUser.email || '');
      setFarmerPhone((v) => v || currentUser.phone || '');
    }
  }, [currentUser]);

  if (!isOpen) return null;

  const selectedBranch =
    branches.find((b) => b.id === selectedBranchId) || branches[0];

  const totalBags = items.reduce((sum, item) => sum + item.quantity, 0);
  const totalWeightKg = items.reduce(
    (sum, item) => sum + item.quantity * (Number(item.product.weightKg) || 0),
    0
  );
  const totalAmountUgx = items.reduce(
    (sum, item) => sum + item.quantity * (Number(item.product.priceUgx) || 0),
    0
  );

  const buildWhatsAppUrl = () => {
    const rawBranchPhone = selectedBranch.phones[0].replace(/\D/g, '');
    const targetPhone = rawBranchPhone.startsWith('0')
      ? '256' + rawBranchPhone.slice(1)
      : rawBranchPhone.length >= 10
      ? rawBranchPhone
      : COMPANY_INFO.primaryPhoneClean;

    const lines = [
      `*KAFFIIKA ANIMAL FEEDS — FARM ORDER / QUOTE*`,
      `Branch: ${selectedBranch.name} (${selectedBranch.manager})`,
      `Fulfillment: ${deliveryMode}`,
      farmerName ? `Farmer/Farm: ${farmerName}` : '',
      farmerPhone ? `Contact: ${farmerPhone}` : '',
      farmerEmail ? `Email: ${farmerEmail}` : '',
      ``,
      `*Ordered Feed Bags:*`,
      ...items.map(
        (item, idx) =>
          `${idx + 1}. ${item.quantity}× ${item.product.name} (${item.product.code}, ${
            item.product.units
          }) — UGX ${(item.quantity * (Number(item.product.priceUgx) || 0)).toLocaleString()}`
      ),
      ``,
      `*Total Bags:* ${totalBags} bags (${totalWeightKg.toLocaleString()} kg)`,
      `*Estimated Total:* UGX ${totalAmountUgx.toLocaleString()}`,
    ]
      .filter(Boolean)
      .join('\n');

    return `https://wa.me/${targetPhone}?text=${encodeURIComponent(lines)}`;
  };

  const handleProformaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPayError(null);
    if (!currentUser) { setPayError('Please sign in to place an order or pay with mobile money.'); return; }
    const ref = `KAF-${Math.floor(100000 + Math.random() * 900000)}`;
    const now = new Date();
    const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

    const newOrder: CustomerOrder = {
      id: `ord-${Date.now()}`,
      reference: ref,
      userId: currentUser?.id,
      customerName: farmerName.trim() || currentUser?.name || 'Walk-in / Online Farmer',
      customerPhone: farmerPhone.trim(),
      customerEmail: farmerEmail.trim() || currentUser?.email || undefined,
      branchId: selectedBranch.id,
      branchName: selectedBranch.name,
      deliveryMode,
      createdAt: dateStr,
      status: 'Pending',
      paymentMethod: paymentMethod,
      paymentStatus: paymentMethod === 'pesapal' ? 'pending' : 'unpaid',
      paymentProvider: paymentMethod === 'pesapal' ? 'pesapal' : undefined,
      items: items.map((i) => ({
        productId: i.product.id,
        productName: i.product.name,
        productCode: i.product.code,
        units: i.product.units,
        quantity: i.quantity,
        unitPriceUgx: Number(i.product.priceUgx) || 0,
      })),
      totalBags,
      totalWeightKg,
      totalAmountUgx,
    };

    if (paymentMethod === 'pesapal' && onPayWithMobileMoney) {
      try {
        setBusy(true);
        const redirectUrl = await onPayWithMobileMoney(newOrder);
        if (redirectUrl) {
          window.location.href = redirectUrl;
          return;
        }
        setPayError('Could not start mobile money payment. Please try again or submit order instead.');
      } catch (err: any) {
        setPayError(err?.message || 'Mobile money payment failed to start.');
      } finally {
        setBusy(false);
      }
      return;
    }

    try {
      setBusy(true);
      await onCreateOrder(newOrder);
      setSubmittedOrderRef(ref);
    } catch (err: any) {
      setPayError(err?.message || 'Could not save your order. Please refresh and try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Farm Feed Order & Wholesale Quote"
      className="absolute right-[-3.5rem] lg:right-0 top-full mt-2 z-[60] w-[min(calc(100vw-1.5rem),32rem)] max-h-[calc(100vh-10rem)] bg-[#F4F7FB] text-[#0A1E3C] flex flex-col shadow-2xl border border-sky-200 rounded-2xl overflow-hidden"
    >
        {/* Header */}
        <div className="px-5 sm:px-6 py-4 bg-[#061A36] text-white flex items-center justify-between gap-3 border-b border-sky-400/20 shrink-0">
          <div className="flex items-center gap-2.5">
            <ShoppingBag className="w-5 h-5 text-[#F59E0B]" />
            <div>
              <h3 className="font-bold text-base">
                Farm Feed Order & Wholesale Quote
              </h3>
              <p className="text-xs text-sky-200 font-mono-tech">
                {totalBags} {totalBags === 1 ? 'bag' : 'bags'} •{' '}
                {totalWeightKg.toLocaleString()} kg total
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
          {submittedOrderRef ? (
            <div className="bg-white rounded-2xl p-6 border border-[#065AA7]/30 text-center space-y-4 my-6 shadow-sm">
              <div className="w-14 h-14 rounded-full bg-sky-100 text-[#065AA7] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <span className="font-mono-tech text-xs font-bold px-3 py-1 rounded-full bg-[#E6EFF8] text-[#065AA7]">
                PROFORMA REF: {submittedOrderRef}
              </span>
              <h4 className="text-2xl font-bold text-[#0A1E3C]">
                Order Logged for {selectedBranch.name}
              </h4>
              <p className="text-sm text-slate-600 leading-relaxed">
                Thank you{farmerName ? `, ${farmerName}` : ''}! Your feed order of{' '}
                <strong>
                  {totalBags} bags ({totalWeightKg.toLocaleString()} kg)
                </strong>{' '}
                totaling{' '}
                <strong className="font-mono-tech text-[#065AA7]">
                  UGX {totalAmountUgx.toLocaleString()}
                </strong>{' '}
                has been recorded in the Kaffiika Admin System and assigned to{' '}
                <strong>
                  {selectedBranch.name} ({selectedBranch.manager})
                </strong>
                .
              </p>
              <div className="pt-2 flex flex-col gap-2.5">
                <a
                  href={buildWhatsAppUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white font-bold text-sm"
                >
                  <MessageCircle className="w-4 h-4" />
                  Send Instant Copy via WhatsApp to Branch
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setSubmittedOrderRef(null);
                    onClearItems();
                    onClose();
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#E6EFF8] text-[#0A1E3C] text-xs font-bold cursor-pointer"
                >
                  Start a New Quote
                </button>
              </div>
            </div>
          ) : items.length === 0 ? (
            <div className="text-center py-14 px-4">
              <div className="w-16 h-16 rounded-2xl bg-[#E6EFF8] text-[#065AA7] flex items-center justify-center mx-auto mb-4">
                <ShoppingBag className="w-8 h-8" />
              </div>
              <h4 className="text-xl font-bold text-[#0A1E3C] mb-2">
                Your Feed Quote List is Empty
              </h4>
              <p className="text-sm text-slate-600 max-w-xs mx-auto mb-6">
                Browse our {productCount} Kaffiika & Koudijs feed products or use the On-Farm Ration
                Calculator to add bags to your order.
              </p>
              <button
                type="button"
                onClick={() => { onClose(); onNavigate?.('/products'); }}
                className="px-5 py-2.5 rounded-xl bg-[#065AA7] text-white text-sm font-bold cursor-pointer"
              >
                Explore Feed Catalog
              </button>
            </div>
          ) : (
            <>
              {/* Item List */}
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-slate-500">
                  <span>Selected Products ({items.length})</span>
                  <button
                    type="button"
                    onClick={onClearItems}
                    className="text-rose-600 hover:underline cursor-pointer"
                  >
                    Clear All
                  </button>
                </div>

                {items.map(({ product, quantity }) => {
                  const unitPrice = Number(product.priceUgx) || 0;
                  const lineTotal = unitPrice * quantity;
                  return (
                  <div
                    key={product.id}
                    className="p-3.5 rounded-xl bg-white border border-sky-200 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <img
                        src={product.imageUrl}
                        alt={product.name}
                        className="w-12 h-12 rounded-lg object-cover border border-sky-200 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono-tech text-[11px] font-bold px-2 py-0.5 rounded bg-[#E6EFF8] text-[#065AA7]">
                            {product.code}
                          </span>
                          <span className="text-xs font-mono-tech text-slate-500">
                            {product.units}
                          </span>
                        </div>
                        <h5 className="font-bold text-sm text-[#0A1E3C] truncate mt-0.5">
                          {product.name}
                        </h5>
                        <div className="font-mono-tech text-xs font-semibold text-[#065AA7]">
                          UGX {unitPrice.toLocaleString()} / bag
                          {quantity > 1 && (
                            <span className="text-slate-500 font-normal">
                              {' '}· {quantity} × = UGX {lineTotal.toLocaleString()}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <div className="inline-flex items-center rounded-lg bg-[#E6EFF8] border border-sky-200">
                        <button
                          type="button"
                          onClick={() =>
                            onUpdateQuantity(product.id, Math.max(1, quantity - 1))
                          }
                          className="p-1.5 text-[#0A1E3C] hover:bg-white rounded-l-lg cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-8 text-center font-mono-tech text-xs font-bold">
                          {quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(product.id, quantity + 1)}
                          className="p-1.5 text-[#0A1E3C] hover:bg-white rounded-r-lg cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => onRemoveItem(product.id)}
                        className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                        title="Remove item"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  );
                })}
              </div>

              {/* Branch Selection */}
              <div className="bg-[#E6EFF8] p-4 rounded-xl border border-sky-200 space-y-3">
                <label className="block text-xs font-bold uppercase tracking-wider text-[#0A1E3C]">
                  <MapPin className="w-3.5 h-3.5 inline mr-1 text-[#065AA7]" />
                  Select Nearest Kaffiika Branch for Dispatch
                </label>
                <select
                  value={selectedBranchId}
                  onChange={(e) => onSelectBranch(e.target.value)}
                  className="w-full p-2.5 rounded-lg bg-white border border-sky-300 text-sm font-medium text-[#0A1E3C]"
                >
                  {branches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name} — {b.manager} ({b.phones[0]})
                    </option>
                  ))}
                </select>

                <div className="grid grid-cols-2 gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setDeliveryMode('Branch Pickup')}
                    className={`py-2 px-3 rounded-lg text-xs font-bold border cursor-pointer ${
                      deliveryMode === 'Branch Pickup'
                        ? 'bg-[#065AA7] text-white border-[#065AA7]'
                        : 'bg-white text-[#0A1E3C] border-sky-200'
                    }`}
                  >
                    Branch Pickup
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeliveryMode('Farm Delivery')}
                    className={`py-2 px-3 rounded-lg text-xs font-bold border cursor-pointer ${
                      deliveryMode === 'Farm Delivery'
                        ? 'bg-[#065AA7] text-white border-[#065AA7]'
                        : 'bg-white text-[#0A1E3C] border-sky-200'
                    }`}
                  >
                    Farm Delivery
                  </button>
                </div>
              </div>

              {/* Farmer Details Form */}
              <form onSubmit={handleProformaSubmit} className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Farmer or Farm Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={farmerName}
                    onChange={(e) => setFarmerName(e.target.value)}
                    placeholder="e.g. Kintu Isaac / GreenAcres Poultry Farm"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-sky-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Phone Number
                  </label>
                  <input
                    type="tel"
                    value={farmerPhone}
                    onChange={(e) => setFarmerPhone(e.target.value)}
                    placeholder="e.g. +256 772 000 000"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-sky-300 text-sm font-mono-tech"
                  />
                  {currentUser && !currentUser.phone && (
                    <div className="mt-2 flex items-start gap-2 text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2.5">
                      <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
                      <div>
                        <span>Add your mobile phone number to your profile for easy order purchase. </span>
                        {onOpenProfile && <button type="button" onClick={onOpenProfile} className="font-bold text-[#065AA7] hover:underline cursor-pointer">Complete profile</button>}
                        <div className="text-slate-500 mt-0.5">You can still use a different number for this transaction.</div>
                      </div>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-600 mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={farmerEmail}
                    onChange={(e) => setFarmerEmail(e.target.value)}
                    placeholder="e.g. farmer@email.com"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-sky-300 text-sm"
                  />
                </div>

                <div className="bg-white p-4 rounded-xl border border-sky-200 space-y-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Payment Option</div>
                  <label className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer ${paymentMethod === 'pesapal' ? 'border-[#065AA7] bg-[#F4F7FB]' : 'border-sky-200'}`}>
                    <input type="radio" name="paymentMethod" checked={paymentMethod === 'pesapal'} onChange={() => setPaymentMethod('pesapal')} className="mt-1" />
                    <div>
                      <div className="font-bold text-sm text-[#0A1E3C]">Pay Now with Mobile Money</div>
                      <div className="text-xs text-slate-500">MTN Mobile Money or Airtel Money via Pesapal secure checkout.</div>
                    </div>
                  </label>
                  <label className={`flex items-start gap-3 p-3 rounded-xl border cursor-pointer ${paymentMethod === 'pay_later' ? 'border-[#065AA7] bg-[#F4F7FB]' : 'border-sky-200'}`}>
                    <input type="radio" name="paymentMethod" checked={paymentMethod === 'pay_later'} onChange={() => setPaymentMethod('pay_later')} className="mt-1" />
                    <div>
                      <div className="font-bold text-sm text-[#0A1E3C]">Submit Order / Request Proforma</div>
                      <div className="text-xs text-slate-500">Place your order now and pay later at branch or on delivery.</div>
                    </div>
                  </label>
                </div>

                {/* Totals Card */}
                <div className="p-4 rounded-xl bg-[#061A36] text-white space-y-2 mt-4">
                  <div className="flex justify-between text-xs text-sky-200">
                    <span className="flex items-center gap-1"><Scale className="w-3.5 h-3.5 text-[#F59E0B]" />Total Tonnage / Weight:</span>
                    <span className="font-mono-tech font-bold text-white">{totalWeightKg.toLocaleString()} kg ({totalBags} bags)</span>
                  </div>
                  <div className="flex justify-between items-baseline pt-2 border-t border-white/15">
                    <span className="text-xs uppercase tracking-wider text-sky-200 font-bold">Estimated Total:</span>
                    <span className="font-mono-tech text-xl font-bold text-[#F59E0B]">UGX {totalAmountUgx.toLocaleString()}</span>
                  </div>
                </div>

                {payError && <div className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg p-2.5">{payError}</div>}

                <div className="pt-2 space-y-2.5">
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full inline-flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl bg-[#065AA7] hover:bg-[#044685] disabled:opacity-60 text-white font-bold text-sm shadow-md transition-all cursor-pointer"
                  >
                    <Send className="w-4 h-4" />
                    {busy ? 'Processing...' : paymentMethod === 'pesapal' ? 'Pay with Mobile Money (MTN/Airtel)' : 'Submit Order & Generate Proforma Quote'}
                  </button>
                  <a
                    href={buildWhatsAppUrl()}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full inline-flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#061A36] font-bold text-sm shadow-md transition-all"
                  >
                    <MessageCircle className="w-4 h-4" />
                    Send Order to {selectedBranch.name} on WhatsApp
                  </a>
                </div>
              </form>
            </>
          )}
        </div>
    </div>
  );
};
