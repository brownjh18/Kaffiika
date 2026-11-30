import express from 'express';
import { supabase, logAudit } from '../db.js';
import { requireAuth, getAuthUser, makeId } from '../auth.js';
import { getPesapalTransactionStatus, isPesapalConfigured, registerIpn, submitPesapalOrder } from '../pesapal.js';

export const paymentsRouter = express.Router();

function frontendBase(req) {
  const env = (process.env.FRONTEND_URL || process.env.CORS_ORIGIN?.split(',')[0]?.trim() || '').replace(/\/$/, '');
  if (env) return env;
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return host ? `${proto}://${host}` : '/';
}

async function updateOrderPayment(orderId, patch, actor = {}) {
  const { data: row, error: findErr } = await supabase.from('orders').select('*').eq('id', orderId).maybeSingle();
  if (findErr) throw findErr;
  if (!row) return null;
  const prev = row.data || {};
  const next = { ...prev, ...patch };
  const status = patch.status || prev.status || row.status || 'Pending';
  const paymentStatus = patch.paymentStatus || prev.paymentStatus;
  const { error } = await supabase.from('orders').update({
    status,
    data: next,
    total_amount_ugx: Number(next.totalAmountUgx ?? row.total_amount_ugx) || 0,
    updated_at: new Date().toISOString(),
  }).eq('id', orderId);
  if (error) throw error;
  if (actor.action) {
    await logAudit({ actorUserId: actor.userId || null, actorEmail: actor.email || null, actorRole: actor.role || null, action: actor.action, entityType: 'order', entityId: orderId, details: { paymentStatus, ...actor.details }, ip: actor.ip || null });
  }
  return next;
}

async function verifyAndUpdate(orderTrackingId, merchantReference, actor = {}) {
  const status = await getPesapalTransactionStatus(orderTrackingId);
  const paymentStatusDescription = String(status.payment_status_description || '').toLowerCase();
  const completed = paymentStatusDescription === 'completed';
  const failed = paymentStatusDescription === 'failed' || paymentStatusDescription === 'invalid';
  const patch = {
    paymentProvider: 'pesapal',
    pesapalOrderTrackingId: orderTrackingId,
    pesapalMerchantReference: merchantReference || status.merchant_reference,
    paymentStatus: completed ? 'completed' : failed ? 'failed' : 'pending',
    paymentMethod: 'pesapal',
    paymentConfirmationCode: status.confirmation_code || undefined,
    paymentAccount: status.payment_account || undefined,
    paymentStatusDescription: status.payment_status_description || undefined,
    status: completed ? 'Processing' : failed ? 'Pending' : undefined,
  };
  const orderId = merchantReference || status.merchant_reference;
  const updated = await updateOrderPayment(orderId, patch, { ...actor, action: completed ? 'order.payment.completed' : failed ? 'order.payment.failed' : 'order.payment.pending', details: { orderTrackingId, paymentStatusDescription: status.payment_status_description } });
  return { status, updated, completed, failed, orderId };
}

paymentsRouter.get('/pesapal/ipn', async (req, res) => {
  try {
    const orderTrackingId = String(req.query.OrderTrackingId || req.query.orderTrackingId || '');
    const merchantReference = String(req.query.OrderMerchantReference || req.query.orderMerchantReference || '');
    if (!orderTrackingId || !merchantReference) return res.status(400).json({ status: 'error', message: 'Missing OrderTrackingId or OrderMerchantReference' });
    const result = await verifyAndUpdate(orderTrackingId, merchantReference, { role: 'system' });
    return res.json({ orderNotificationType: req.query.OrderNotificationType, orderTrackingId, orderMerchantReference: merchantReference, status: result.completed ? 200 : 500 });
  } catch (e) {
    console.error('Pesapal IPN error', e);
    return res.status(500).json({ status: 'error' });
  }
});

paymentsRouter.get('/pesapal/callback', async (req, res) => {
  const frontend = frontendBase(req);
  try {
    const orderTrackingId = String(req.query.OrderTrackingId || req.query.orderTrackingId || '');
    const merchantReference = String(req.query.OrderMerchantReference || req.query.orderMerchantReference || '');
    if (!orderTrackingId) return res.redirect(`${frontend}/track-order?payment=failed`);
    const result = await verifyAndUpdate(orderTrackingId, merchantReference, { role: 'system' });
    const state = result.completed ? 'success' : result.failed ? 'failed' : 'pending';
    return res.redirect(`${frontend}/track-order?payment=${state}&ref=${encodeURIComponent(result.orderId || '')}`);
  } catch (e) {
    console.error('Pesapal callback error', e);
    return res.redirect(`${frontend}/track-order?payment=failed`);
  }
});

paymentsRouter.post('/pesapal/initiate', requireAuth, async (req, res, next) => {
  try {
    if (!isPesapalConfigured()) return res.status(503).json({ error: 'Mobile money payments are not configured yet. Please submit your order or contact support.' });
    const o = req.body || {};
    if (!Array.isArray(o.items) || o.items.length === 0) return res.status(400).json({ error: 'Order items required' });
    const now = new Date().toISOString();
    const order = {
      ...o,
      id: o.id || makeId('ord'),
      userId: req.user.id,
      customerEmail: o.customerEmail || req.user.email,
      customerName: o.customerName || req.user.name,
      status: 'Pending',
      paymentMethod: 'pesapal',
      paymentStatus: 'pending',
      paymentProvider: 'pesapal',
      createdAt: o.createdAt || now,
    };
    const { error } = await supabase.from('orders').upsert({
      id: order.id,
      user_id: order.userId,
      customer_email: order.customerEmail,
      status: order.status,
      total_amount_ugx: Number(order.totalAmountUgx) || 0,
      created_at: order.createdAt,
      data: order,
      updated_at: now,
    });
    if (error) throw error;
    await logAudit({ actorUserId: req.user.id, actorEmail: req.user.email, actorRole: req.user.role, action: 'order.create.pending_payment', entityType: 'order', entityId: order.id, details: { totalAmountUgx: order.totalAmountUgx, items: order.items?.length }, ip: req.ip });

    const base = frontendBase(req);
    const ipnUrl = `${base}/api/payments/pesapal/ipn`;
    const callbackUrl = `${base}/api/payments/pesapal/callback`;
    const ipnId = await registerIpn(ipnUrl);
    const submit = await submitPesapalOrder({ order, callbackUrl, ipnId });
    const redirectUrl = submit.redirect_url;
    const orderTrackingId = submit.order_tracking_id;
    if (!redirectUrl || !orderTrackingId) {
      const detail = submit?.error?.message || submit?.message || submit?.status || JSON.stringify(submit);
      throw new Error(`Pesapal did not return a redirect URL: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
    }

    await updateOrderPayment(order.id, { pesapalOrderTrackingId: orderTrackingId, pesapalMerchantReference: order.id, paymentStatus: 'pending', paymentMethod: 'pesapal', paymentProvider: 'pesapal' });
    res.json({ orderId: order.id, orderTrackingId, redirectUrl, order: { ...order, pesapalOrderTrackingId: orderTrackingId, pesapalMerchantReference: order.id } });
  } catch (e) { next(e); }
});

paymentsRouter.get('/pesapal/status/:orderId', requireAuth, async (req, res, next) => {
  try {
    const { data: row, error } = await supabase.from('orders').select('*').eq('id', req.params.orderId).maybeSingle();
    if (error) throw error;
    if (!row) return res.status(404).json({ error: 'Order not found' });
    const order = row.data || {};
    if (order.userId && order.userId !== req.user.id && req.user.role !== 'admin' && req.user.role !== 'superadmin') return res.status(403).json({ error: 'Forbidden' });
    if (!order.pesapalOrderTrackingId) return res.json({ order, paymentStatus: order.paymentStatus || 'unpaid' });
    const result = await verifyAndUpdate(order.pesapalOrderTrackingId, order.id, { userId: req.user.id, email: req.user.email, role: req.user.role, ip: req.ip });
    res.json({ order: result.updated || order, paymentStatus: result.updated?.paymentStatus || order.paymentStatus });
  } catch (e) { next(e); }
});