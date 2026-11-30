import React, { useEffect, useState } from 'react';
import { Package, Clock, CheckCircle2, Truck, Loader2, RefreshCw, ShoppingBag, MapPin, Phone, Mail, ChevronRight, XCircle, AlertCircle, Download } from 'lucide-react';
import { PageHeaderBanner } from '../components/PageHeaderBanner';
import type { AuthUser } from '../components/AuthModal';
import type { CustomerOrder, PageRoute, RefundStatus, Product } from '../data/kaffiikaData';
import { api } from '../lib/api';
import { generateOrderReportPdf, downloadPdf } from '../lib/reportPdf';

interface Props {
  currentUser: AuthUser | null;
  onNavigate: (page: PageRoute) => void;
  onOpenAuth: () => void;
  products?: Product[];
}

const STEPS: CustomerOrder['status'][] = ['Pending', 'Processing', 'Dispatched', 'Completed'];
const REFUND_STEPS: RefundStatus[] = ['Requested', 'Approved', 'Processing', 'Refunded'];

function statusIcon(status: CustomerOrder['status']) {
  if (status === 'Completed') return <CheckCircle2 className="w-4 h-4" />;
  if (status === 'Dispatched') return <Truck className="w-4 h-4" />;
  if (status === 'Processing') return <Loader2 className="w-4 h-4" />;
  if (status === 'Cancelled') return <XCircle className="w-4 h-4" />;
  return <Clock className="w-4 h-4" />;
}

function statusTone(status: CustomerOrder['status']) {
  if (status === 'Completed') return 'bg-green-100 text-green-700 border-green-200';
  if (status === 'Dispatched') return 'bg-blue-100 text-blue-700 border-blue-200';
  if (status === 'Processing') return 'bg-amber-100 text-amber-700 border-amber-200';
  if (status === 'Cancelled') return 'bg-red-100 text-red-700 border-red-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export const TrackOrderPage: React.FC<Props> = ({ currentUser, onNavigate, onOpenAuth, products = [] }) => {
  const [orders, setOrders] = useState<CustomerOrder[]>([]);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<CustomerOrder | null>(null);
  const [paymentMsg, setPaymentMsg] = useState<string | null>(null);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [reportBusy, setReportBusy] = useState<string | null>(null);
  const [receivingId, setReceivingId] = useState<string | null>(null);
  const [receivePanelId, setReceivePanelId] = useState<string | null>(null);

  const load = async () => {
    if (!currentUser) return;
    setLoading(true);
    try {
      const data = await api.myOrders();
      setOrders(Array.isArray(data) ? data : []);
    } catch {
      setOrders([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [currentUser?.id]);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const payment = params.get('payment');
    const ref = params.get('ref');
    const type = params.get('type');
    if (payment) {
      const isDeliveryFee = type === 'delivery_fee';
      const label = isDeliveryFee ? 'Delivery fee payment' : 'Payment';
      if (payment === 'success') setPaymentMsg(`${label} completed successfully${ref ? ` for order ${ref}` : ''}.`);
      else if (payment === 'pending') setPaymentMsg(`${label} is pending confirmation${ref ? ` for order ${ref}` : ''}. Please refresh in a moment.`);
      else if (payment === 'failed') setPaymentMsg(`${label} failed or was cancelled${ref ? ` for order ${ref}` : ''}.${isDeliveryFee ? ' You can try again below.' : ' You can retry payment below.'}`);
      window.history.replaceState({}, '', window.location.pathname);
      load();
    }
  }, []);

  const retryPayment = async (order: CustomerOrder) => {
    try {
      setRetryingId(order.id);
      const res = await api.initiatePesapalPayment({ ...order, paymentMethod: 'pesapal', paymentStatus: 'pending', paymentProvider: 'pesapal' });
      if (res?.redirectUrl) window.location.href = res.redirectUrl;
      else setPaymentMsg('Could not start payment retry. Please try again.');
    } catch (e: any) {
      setPaymentMsg(e?.message || 'Could not start payment retry.');
    } finally {
      setRetryingId(null);
    }
  };

  const cancelAndRefund = async (order: CustomerOrder) => {
    const reason = window.prompt('Reason for cancellation/refund request (optional):', 'Changed my mind') || '';
    if (!window.confirm('Cancel this pending paid order and request a refund? Refunds are processed within 3 business days after request.')) return;
    try {
      setCancellingId(order.id);
      const updated = await api.cancelOrderRefund(order.id, reason);
      setOrders((prev) => prev.map((o) => o.id === order.id ? { ...o, ...updated } : o));
      setPaymentMsg(`Refund requested for ${order.reference}. You can track refund progress below.`);
    } catch (e: any) {
      setPaymentMsg(e?.message || 'Could not request refund.');
    } finally {
      setCancellingId(null);
    }
  };

  const confirmReceive = async (order: CustomerOrder, method: 'cash' | 'pesapal') => {
    try {
      setReceivingId(order.id);
      const updated = await api.receiveOrder(order.id, method);
      setOrders((prev) => prev.map((o) => o.id === order.id ? { ...o, ...updated } : o));
      setReceivePanelId(null);
      if (method === 'pesapal' && (Number(updated.deliveryFeeUgx) || 0) > 0 && updated.deliveryFeeStatus !== 'completed') {
        const res = await api.initiateDeliveryFeePayment(order.id);
        if (res?.redirectUrl) { window.location.href = res.redirectUrl; return; }
        setPaymentMsg('Order marked as received. Could not start mobile money payment for delivery fee - please try again.');
      } else {
        setPaymentMsg(`Order ${order.reference} marked as received.${method === 'cash' ? ' Cash delivery fee recorded.' : ''}`);
      }
    } catch (e: any) {
      setPaymentMsg(e?.message || 'Could not mark order as received.');
    } finally {
      setReceivingId(null);
    }
  };

  const payDeliveryFee = async (order: CustomerOrder) => {
    try {
      setRetryingId(`delfee-${order.id}`);
      const res = await api.initiateDeliveryFeePayment(order.id);
      if (res?.redirectUrl) window.location.href = res.redirectUrl;
      else setPaymentMsg('Could not start delivery fee payment.');
    } catch (e: any) {
      setPaymentMsg(e?.message || 'Could not start delivery fee payment.');
    } finally {
      setRetryingId(null);
    }
  };

  const downloadOrderReport = async (order: CustomerOrder) => {
    try {
      setReportBusy(order.id);
      const images = Object.fromEntries(products.map((p) => [p.id, p.imageUrl]));
      const { doc, filename } = await generateOrderReportPdf(order, null, images);
      downloadPdf(doc, filename);
    } catch (e: any) {
      setPaymentMsg(e?.message || 'Could not generate order report.');
    } finally {
      setReportBusy(null);
    }
  };

  const active = orders.filter((o) => o.status !== 'Completed' && o.status !== 'Cancelled');
  const completed = orders.filter((o) => o.status === 'Completed');
  const cancelled = orders.filter((o) => o.status === 'Cancelled');
  const current = selected ? orders.find((o) => o.id === selected.id) || selected : null;

  return (
    <div className="min-h-screen bg-[#F4F7FB] pb-16">
      <PageHeaderBanner
        title="Track My Orders"
        subtitle="View your order history, current status, and full transaction details."
        currentPage="/track-order"
        badgeText="My Orders"
        onNavigate={onNavigate}
      />

      <div className="max-w-[1380px] mx-auto px-4 sm:px-6 lg:px-8 py-10">
        {paymentMsg && (
          <div className="mb-6 p-4 rounded-xl border border-sky-200 bg-white text-sm text-[#0A1E3C] flex items-start justify-between gap-3">
            <div>{paymentMsg}</div>
            <button type="button" onClick={() => setPaymentMsg(null)} className="text-slate-400 hover:text-slate-700 cursor-pointer">×</button>
          </div>
        )}
        {!currentUser ? (
          <div className="bg-white rounded-2xl border border-sky-200 p-8 text-center max-w-xl mx-auto">
            <ShoppingBag className="w-12 h-12 text-[#065AA7] mx-auto mb-3" />
            <h2 className="text-xl font-bold text-[#0A1E3C] mb-2">Sign in to track your orders</h2>
            <p className="text-sm text-slate-500 mb-5">Your order history and tracking details are available when you sign in.</p>
            <button type="button" onClick={onOpenAuth} className="px-5 py-3 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white font-bold text-sm cursor-pointer">Sign In / Create Account</button>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl border border-sky-200 p-5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold text-[#0A1E3C]">Order History</h2>
                <p className="text-xs text-slate-500">{orders.length} total order{orders.length !== 1 ? 's' : ''} • {active.length} active • {completed.length} completed • {cancelled.length} cancelled</p>
              </div>
              <button type="button" onClick={load} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#E6EFF8] hover:bg-sky-100 text-[#065AA7] text-xs font-bold cursor-pointer"><RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Refresh</button>
            </div>

            {loading && orders.length === 0 ? (
              <div className="bg-white rounded-2xl border border-sky-200 p-8 text-center text-slate-500 text-sm">Loading orders...</div>
            ) : orders.length === 0 ? (
              <div className="bg-white rounded-2xl border border-sky-200 p-8 text-center">
                <Package className="w-12 h-12 text-slate-300 mx-auto mb-3" />
                <p className="text-slate-500 text-sm">You have no orders yet.</p>
                <button type="button" onClick={() => onNavigate('/products')} className="mt-4 px-5 py-2.5 rounded-xl bg-[#065AA7] text-white text-sm font-bold cursor-pointer">Browse Products</button>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                <div className="lg:col-span-5 space-y-4">
                  {[{ title: 'Current Orders', list: active }, { title: 'Completed Orders', list: completed }, { title: 'Cancelled Orders', list: cancelled }].filter((g) => g.list.length > 0).map((group) => (
                    <div key={group.title} className="space-y-3">
                      <h3 className="text-sm font-bold uppercase tracking-wider text-slate-500">{group.title}</h3>
                      {group.list.map((order) => (
                        <button key={order.id} type="button" onClick={() => setSelected(order)} className={`w-full text-left bg-white rounded-2xl border p-4 cursor-pointer transition-all ${current?.id === order.id ? 'border-[#065AA7] shadow-sm' : 'border-sky-200 hover:border-sky-300'}`}>
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2 mb-1">
                                <span className="font-mono-tech text-[11px] font-bold px-2 py-0.5 rounded bg-[#065AA7] text-white">{order.reference}</span>
                                {(() => { const failed = order.paymentMethod === 'pesapal' && order.paymentStatus === 'failed'; return <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${failed ? 'bg-red-100 text-red-700 border-red-200' : statusTone(order.status)}`}>{failed ? <XCircle className="w-3.5 h-3.5" /> : statusIcon(order.status)} {failed ? 'Failed' : order.status}</span>; })()}
                              </div>
                              <div className="text-xs text-slate-500">{order.createdAt}</div>
                              <div className="text-xs text-slate-600 mt-1">{order.totalBags} bags • {order.branchName}</div>
                            </div>
                            <div className="text-right shrink-0">
                              <div className="font-mono-tech font-bold text-[#065AA7] text-sm">UGX {order.totalAmountUgx.toLocaleString()}</div>
                              <div className="text-[11px] text-[#065AA7] font-bold mt-1 inline-flex items-center gap-0.5">Details <ChevronRight className="w-3.5 h-3.5" /></div>
                            </div>
                          </div>
                        </button>
                      ))}
                    </div>
                  ))}
                </div>

                <div className="lg:col-span-7">
                  {current ? (
                    <div className="bg-white rounded-2xl border border-sky-200 p-6 lg:sticky lg:top-24">
                      <div className="flex flex-wrap items-start justify-between gap-3 mb-5 pb-4 border-b border-sky-100">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 mb-1">
                            <span className="font-mono-tech text-xs font-bold px-2.5 py-1 rounded bg-[#065AA7] text-white">{current.reference}</span>
                            {(() => { const failed = current.paymentMethod === 'pesapal' && current.paymentStatus === 'failed'; return <span className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-full border ${failed ? 'bg-red-100 text-red-700 border-red-200' : statusTone(current.status)}`}>{failed ? <XCircle className="w-3.5 h-3.5" /> : statusIcon(current.status)} {failed ? 'Failed' : current.status}</span>; })()}
                          </div>
                          <div className="text-xs text-slate-500">Placed: {current.createdAt}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-[11px] text-slate-400 uppercase font-bold">Order Total</div>
                          <div className="font-mono-tech text-xl font-bold text-[#065AA7]">UGX {current.totalAmountUgx.toLocaleString()}</div>
                          <button type="button" disabled={reportBusy === current.id} onClick={() => downloadOrderReport(current)} className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#E6EFF8] hover:bg-sky-100 text-[#065AA7] text-[11px] font-bold cursor-pointer disabled:opacity-60"><Download className="w-3.5 h-3.5" /> {reportBusy === current.id ? 'Generating...' : 'Download Report'}</button>
                        </div>
                      </div>

                      <div className="mb-5">
                        <div className="text-xs font-bold text-slate-600 mb-3">Order Progress</div>
                        {current.status === 'Cancelled' ? (
                          <div className="p-4 rounded-xl bg-red-50 border border-red-200">
                            <div className="flex items-center gap-2 text-red-700 font-bold text-sm"><XCircle className="w-4 h-4" /> Order Cancelled</div>
                            <p className="text-xs text-red-600 mt-1">This order has been cancelled.{current.paymentStatus === 'completed' ? ' Refund progress is shown below.' : ''}</p>
                          </div>
                        ) : (
                          <div className="grid grid-cols-4 gap-2">
                            {(() => {
                              const isFailed = current.paymentMethod === 'pesapal' && current.paymentStatus === 'failed';
                              const idx = STEPS.indexOf(current.status);
                              return STEPS.map((step, i) => {
                                const failedStep = isFailed && step === 'Pending';
                                const done = !isFailed && i <= idx;
                                const label = failedStep ? 'Failed' : step;
                                return (
                                  <div key={step} className="text-center">
                                    <div className={`mx-auto w-9 h-9 rounded-full flex items-center justify-center border-2 ${failedStep ? 'bg-red-100 border-red-500 text-red-600' : done ? 'bg-[#065AA7] border-[#065AA7] text-white' : 'bg-white border-sky-200 text-slate-300'}`}>
                                      {failedStep ? <XCircle className="w-4 h-4" /> : statusIcon(step)}
                                    </div>
                                    <div className={`mt-1.5 text-[10px] font-bold ${failedStep ? 'text-red-600' : done ? 'text-[#065AA7]' : 'text-slate-400'}`}>{label}</div>
                                  </div>
                                );
                              });
                            })()}
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-5 text-xs">
                        <div className="p-3 rounded-xl bg-[#F4F7FB] border border-sky-100"><div className="text-slate-400 font-bold uppercase text-[10px] mb-1">Branch</div><div className="font-semibold text-[#0A1E3C] flex items-center gap-1"><MapPin className="w-3.5 h-3.5 text-[#065AA7]" />{current.branchName}</div></div>
                        <div className="p-3 rounded-xl bg-[#F4F7FB] border border-sky-100"><div className="text-slate-400 font-bold uppercase text-[10px] mb-1">Delivery</div><div className="font-semibold text-[#0A1E3C]">{current.dispatchMethod === 'motorcycle' ? 'Motorcycle Delivery' : current.dispatchMethod === 'batch_vehicle' ? 'Batch Delivery by Vehicle' : current.dispatchMethod === 'pickup' ? 'Pickup' : current.deliveryMode}</div>{current.dispatchMethod === 'motorcycle' && current.deliveryPersonnelContact && <div className="text-slate-600 mt-1 flex items-center gap-1"><Phone className="w-3.5 h-3.5 text-[#065AA7]" />Delivery Contact: <span className="font-semibold">{current.deliveryPersonnelContact}</span></div>}</div>
                        <div className="p-3 rounded-xl bg-[#F4F7FB] border border-sky-100"><div className="text-slate-400 font-bold uppercase text-[10px] mb-1">Contact</div><div className="font-semibold text-[#0A1E3C] flex items-center gap-1"><Phone className="w-3.5 h-3.5 text-[#065AA7]" />{current.customerPhone}</div>{current.customerEmail && <div className="text-slate-500 flex items-center gap-1 mt-1"><Mail className="w-3.5 h-3.5" />{current.customerEmail}</div>}</div>
                        <div className="p-3 rounded-xl bg-[#F4F7FB] border border-sky-100"><div className="text-slate-400 font-bold uppercase text-[10px] mb-1">Weight / Bags</div><div className="font-semibold text-[#0A1E3C]">{current.totalWeightKg} kg • {current.totalBags} bags</div>{current.receivedAt && <div className="text-green-600 font-bold mt-1 text-[11px]">Received: {new Date(current.receivedAt).toLocaleString()}</div>}</div>
                        <div className="p-3 rounded-xl bg-[#F4F7FB] border border-sky-100 sm:col-span-2">
                          <div className="text-slate-400 font-bold uppercase text-[10px] mb-1">Payment</div>
                          <div className="font-semibold text-[#0A1E3C]">{current.paymentMethod === 'pesapal' ? 'Mobile Money (Pesapal)' : 'Pay Later / Proforma'}</div>
                          <div className="text-slate-500 mt-0.5">Status: <span className={`font-bold ${(current.paymentStatus || 'unpaid') === 'failed' ? 'text-red-600' : (current.paymentStatus === 'completed' ? 'text-green-600' : '')}`}>{(current.paymentStatus || 'unpaid').toUpperCase()}</span>{current.paymentConfirmationCode ? ` • Ref: ${current.paymentConfirmationCode}` : ''}</div>
                          {current.paymentMethod === 'pesapal' && current.paymentStatus === 'failed' && (
                            <button type="button" disabled={retryingId === current.id} onClick={() => retryPayment(current)} className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#065AA7] hover:bg-[#044685] disabled:opacity-60 text-white text-xs font-bold cursor-pointer">
                              {retryingId === current.id ? 'Starting Payment...' : 'Retry Mobile Money Payment'}
                            </button>
                          )}
                          {current.status === 'Pending' && current.paymentStatus === 'completed' && (!current.refundStatus || current.refundStatus === 'None') && (
                            <button type="button" disabled={cancellingId === current.id} onClick={() => cancelAndRefund(current)} className="mt-3 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 disabled:opacity-60 text-red-700 text-xs font-bold cursor-pointer">
                              {cancellingId === current.id ? 'Requesting Refund...' : 'Cancel Order & Request Refund'}
                            </button>
                          )}
                        </div>
                      </div>

                      {(current.status === 'Dispatched' || current.receivedAt || (Number(current.deliveryFeeUgx) || 0) > 0) && (
                        <div className="mb-5 p-4 rounded-xl border border-sky-200 bg-sky-50/40 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <div className="text-xs font-bold uppercase tracking-wider text-[#065AA7]">Delivery & Receipt</div>
                              <div className="text-xs text-slate-600 mt-0.5">
                                {current.dispatchMethod === 'motorcycle' ? 'Motorcycle delivery' : current.dispatchMethod === 'batch_vehicle' ? 'Batch delivery by vehicle' : current.dispatchMethod === 'pickup' ? 'Pickup' : 'Delivery'}{current.dispatchMethod === 'motorcycle' && current.deliveryPersonnelContact ? ` • Contact: ${current.deliveryPersonnelContact}` : ''}
                              </div>
                            </div>
                            {current.receivedAt ? (
                              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full border bg-green-100 text-green-700 border-green-200">Received</span>
                            ) : current.status === 'Dispatched' ? (
                              <span className="text-[11px] font-bold px-2.5 py-1 rounded-full border bg-amber-100 text-amber-700 border-amber-200">Awaiting Receipt</span>
                            ) : null}
                          </div>

                          {(Number(current.deliveryFeeUgx) || 0) > 0 && (
                            <div className="text-xs text-slate-700 bg-white border border-sky-100 rounded-lg p-3">
                              <div>Delivery Fee: <strong className="font-mono-tech">UGX {Number(current.deliveryFeeUgx).toLocaleString()}</strong></div>
                              <div className="mt-0.5">Payment: <strong>{current.deliveryFeePaymentMethod === 'pesapal' ? 'Mobile Money' : current.deliveryFeePaymentMethod === 'cash' ? 'Cash' : 'Not selected'}</strong> • Status: <strong className={`${current.deliveryFeeStatus === 'completed' ? 'text-green-600' : current.deliveryFeeStatus === 'failed' ? 'text-red-600' : 'text-amber-600'}`}>{(current.deliveryFeeStatus || 'unpaid').toUpperCase()}</strong>{current.deliveryFeeConfirmationCode ? ` • Ref: ${current.deliveryFeeConfirmationCode}` : ''}</div>
                              {current.deliveryFeePaymentMethod === 'pesapal' && current.deliveryFeeStatus !== 'completed' && current.receivedAt && (
                                <button type="button" disabled={retryingId === `delfee-${current.id}`} onClick={() => payDeliveryFee(current)} className="mt-2 inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-[#065AA7] hover:bg-[#044685] disabled:opacity-60 text-white text-xs font-bold cursor-pointer">
                                  {retryingId === `delfee-${current.id}` ? 'Starting...' : 'Pay Delivery Fee (Mobile Money)'}
                                </button>
                              )}
                            </div>
                          )}

                          {current.status === 'Dispatched' && !current.receivedAt && (
                            <div className="space-y-2">
                              {receivePanelId === current.id ? (
                                <div className="p-3 rounded-xl bg-white border border-sky-200 space-y-2">
                                  <div className="text-xs font-bold text-[#0A1E3C]">Confirm receipt - how did you pay the delivery fee?</div>
                                  {(Number(current.deliveryFeeUgx) || 0) > 0 ? (
                                    <div className="flex flex-wrap gap-2">
                                      <button type="button" disabled={receivingId === current.id} onClick={() => confirmReceive(current, 'cash')} className="px-4 py-2 rounded-xl bg-green-600 hover:bg-green-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60">{receivingId === current.id ? 'Saving...' : 'Cash'}</button>
                                      <button type="button" disabled={receivingId === current.id} onClick={() => confirmReceive(current, 'pesapal')} className="px-4 py-2 rounded-xl bg-[#065AA7] hover:bg-[#044685] text-white text-xs font-bold cursor-pointer disabled:opacity-60">{receivingId === current.id ? 'Starting...' : 'Mobile Money'}</button>
                                      <button type="button" onClick={() => setReceivePanelId(null)} className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer">Cancel</button>
                                    </div>
                                  ) : (
                                    <div className="flex flex-wrap gap-2">
                                      <button type="button" disabled={receivingId === current.id} onClick={() => confirmReceive(current, 'cash')} className="px-4 py-2 rounded-xl bg-green-600 hover:bg-green-700 text-white text-xs font-bold cursor-pointer disabled:opacity-60">{receivingId === current.id ? 'Saving...' : 'Confirm Received'}</button>
                                      <button type="button" onClick={() => setReceivePanelId(null)} className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer">Cancel</button>
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <button type="button" onClick={() => setReceivePanelId(current.id)} className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-green-600 hover:bg-green-700 text-white text-xs font-bold cursor-pointer">
                                  <CheckCircle2 className="w-4 h-4" /> Mark as Received
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {current.refundStatus && current.refundStatus !== 'None' && (
                        <div className="mb-5 p-4 rounded-xl border border-amber-200 bg-amber-50/50">
                          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                            <div>
                              <div className="text-xs font-bold uppercase tracking-wider text-amber-700">Refund Progress</div>
                              <div className="text-xs text-slate-600 mt-0.5">Refund for cancelled/successfully paid order.</div>
                            </div>
                            <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${current.refundStatus === 'Refunded' ? 'bg-green-100 text-green-700 border-green-200' : current.refundStatus === 'Rejected' ? 'bg-red-100 text-red-700 border-red-200' : 'bg-amber-100 text-amber-700 border-amber-200'}`}>{current.refundStatus}</span>
                          </div>
                          <div className="grid grid-cols-4 gap-2 mb-3">
                            {REFUND_STEPS.map((step, i) => {
                              const currentIdx = REFUND_STEPS.indexOf((current.refundStatus as any) || 'Requested');
                              const rejected = current.refundStatus === 'Rejected';
                              const done = !rejected && currentIdx >= i;
                              return (
                                <div key={step} className="text-center">
                                  <div className={`mx-auto w-8 h-8 rounded-full flex items-center justify-center border-2 text-[10px] font-bold ${rejected ? 'bg-red-50 border-red-200 text-red-400' : done ? 'bg-[#065AA7] border-[#065AA7] text-white' : 'bg-white border-amber-200 text-slate-300'}`}>{i + 1}</div>
                                  <div className={`mt-1 text-[10px] font-bold ${rejected ? 'text-red-400' : done ? 'text-[#065AA7]' : 'text-slate-400'}`}>{step}</div>
                                </div>
                              );
                            })}
                          </div>
                          {current.refundStatus === 'Rejected' && <div className="text-xs text-red-600 font-semibold mb-2">Refund request was rejected. Contact support for assistance.</div>}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                            <div className="p-2.5 rounded-lg bg-white border border-amber-100"><span className="text-slate-400 font-bold uppercase text-[10px]">Amount</span><div className="font-mono-tech font-bold text-[#0A1E3C]">UGX {(current.refundAmountUgx ?? current.totalAmountUgx).toLocaleString()}</div></div>
                            <div className="p-2.5 rounded-lg bg-white border border-amber-100"><span className="text-slate-400 font-bold uppercase text-[10px]">Last Update</span><div className="font-semibold text-[#0A1E3C]">{current.refundUpdatedAt ? new Date(current.refundUpdatedAt).toLocaleString() : '-'}</div></div>
                          </div>
                          {current.refundReason && <div className="mt-2 text-xs text-slate-600"><span className="font-bold">Reason:</span> {current.refundReason}</div>}
                          {current.refundNotes && <div className="mt-1 text-xs text-slate-600"><span className="font-bold">Notes:</span> {current.refundNotes}</div>}
                        </div>
                      )}

                      <div>
                        <div className="text-xs font-bold text-slate-600 mb-2">Order Items</div>
                        <div className="space-y-2">
                          {current.items.map((item, idx) => (
                            <div key={idx} className="flex items-center justify-between gap-3 p-3 rounded-xl bg-[#F4F7FB] border border-sky-100 text-xs">
                              <div><div className="font-bold text-[#0A1E3C]">{item.quantity}× {item.productName} ({item.productCode})</div><div className="text-slate-500 font-mono-tech">{item.units} @ UGX {item.unitPriceUgx.toLocaleString()}</div></div>
                              <div className="font-mono-tech font-bold text-[#065AA7] shrink-0">UGX {(item.quantity * item.unitPriceUgx).toLocaleString()}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-white rounded-2xl border border-sky-200 p-8 text-center text-slate-500 text-sm">Select an order to view full details.</div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
