import express from 'express';
import { supabase, logAudit } from '../db.js';
import { requireAuth, getAuthUser, makeId } from '../auth.js';
import { getPesapalEnvInfo, getPesapalTransactionStatus, isInvalidIpnError, isPesapalConfigured, normalizePublicUrl, registerIpn, submitPesapalOrder } from '../pesapal.js';
import { repriceOrder } from '../pricing.js';
import { safeSendOrderUpdateEmail } from '../email.js';

export const paymentsRouter = express.Router();

function frontendBase(req) {
  const env = normalizePublicUrl(process.env.FRONTEND_URL || process.env.CORS_ORIGIN?.split(',')[0]?.trim() || '');
  if (env) return env;
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return host ? `${proto}://${host}` : '/';
}

function pesapalCredentialHint(message) {
  const m = String(message || '');
  // IPN problems are configuration issues, not bad keys — never mislabel them.
  if (/ipn/i.test(m)) return null;
  if (!/consumer|credential|invalid|unauthor|forbidden|token|401|403/i.test(m)) return null;
  const info = getPesapalEnvInfo();
  return `Pesapal rejected the API credentials for the ${info.env} environment (${info.host}). Use the ${info.env} consumer key and secret — sandbox and live keys are not interchangeable.`;
}

// A PESAPAL_IPN_ID pinned for the wrong environment is rejected by Pesapal with
// "InvalidIpnId", which would otherwise break every checkout. Register a fresh IPN
// for this environment and retry once.
async function submitOrderWithIpn({ order, callbackUrl, ipnUrl }) {
  let ipnId = await registerIpn(ipnUrl);
  try {
    return await submitPesapalOrder({ order, callbackUrl, ipnId });
  } catch (e) {
    if (!isInvalidIpnError(e?.message)) throw e;
    console.warn('[pesapal] PESAPAL_IPN_ID is not valid for this environment; registering a fresh IPN');
    const freshId = await registerIpn(ipnUrl, { force: true });
    return submitPesapalOrder({ order, callbackUrl, ipnId: freshId });
  }
}

async function updateOrderPayment(orderId, patch, actor = {}) {
  const { data: row, error: findErr } = await supabase.from('orders').select('*').eq('id', orderId).maybeSingle();
  if (findErr) throw findErr;
  if (!row) return null;
  const prev = row.data || {};
  const cleanPatch = Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined));
  const next = { ...prev, ...cleanPatch };
  const status = cleanPatch.status || prev.status || row.status || 'Pending';
  const paymentStatus = cleanPatch.paymentStatus || prev.paymentStatus;
  next.status = status;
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
  const paymentChanged = (prev.paymentStatus || 'unpaid') !== (next.paymentStatus || 'unpaid');
  const statusChanged = (prev.status || 'Pending') !== (next.status || 'Pending');
  if (paymentChanged) {
    if (['completed', 'failed'].includes(String(next.paymentStatus || '').toLowerCase())) {
      await safeSendOrderUpdateEmail(next, { type: 'payment', previousStatus: prev.status || 'Pending', previousPaymentStatus: prev.paymentStatus || 'unpaid' });
    }
  } else if (statusChanged) {
    await safeSendOrderUpdateEmail(next, { type: 'status', previousStatus: prev.status || 'Pending', previousPaymentStatus: prev.paymentStatus || 'unpaid' });
  }
  return next;
}

function parseDeliveryFeeMerchantReference(ref) {
  const m = String(ref || '').match(/^delfee__(.+)__\d+$/);
  return m ? m[1] : null;
}

async function updateOrderDeliveryFee(orderId, patch, actor = {}) {
  const { data: row, error: findErr } = await supabase.from('orders').select('*').eq('id', orderId).maybeSingle();
  if (findErr) throw findErr;
  if (!row) return null;
  const prev = row.data || {};
  const cleanPatch = Object.fromEntries(Object.entries(patch).filter(([, value]) => value !== undefined));
  const next = { ...prev, ...cleanPatch };
  const status = prev.status || row.status || 'Pending';
  next.status = status;
  const { error } = await supabase.from('orders').update({
    status,
    data: next,
    total_amount_ugx: Number(next.totalAmountUgx ?? row.total_amount_ugx) || 0,
    updated_at: new Date().toISOString(),
  }).eq('id', orderId);
  if (error) throw error;
  if (actor.action) {
    await logAudit({ actorUserId: actor.userId || null, actorEmail: actor.email || null, actorRole: actor.role || null, action: actor.action, entityType: 'order', entityId: orderId, details: { deliveryFeeStatus: next.deliveryFeeStatus, ...actor.details }, ip: actor.ip || null });
  }
  const prevFeeStatus = prev.deliveryFeeStatus || 'unpaid';
  const nextFeeStatus = next.deliveryFeeStatus || 'unpaid';
  if (prevFeeStatus !== nextFeeStatus && ['completed', 'failed'].includes(String(nextFeeStatus).toLowerCase())) {
    await safeSendOrderUpdateEmail(next, {
      type: 'delivery',
      previousStatus: prev.status || 'Pending',
      previousPaymentStatus: prev.paymentStatus || 'unpaid',
      previousDeliveryFeeStatus: prevFeeStatus,
    });
  }
  return next;
}

async function verifyAndUpdate(orderTrackingId, merchantReference, actor = {}) {
  const status = await getPesapalTransactionStatus(orderTrackingId);
  const paymentStatusDescription = String(status.payment_status_description || '').toLowerCase();
  const completed = paymentStatusDescription === 'completed';
  const failed = paymentStatusDescription === 'failed' || paymentStatusDescription === 'invalid';
  const ref = merchantReference || status.merchant_reference;
  const deliveryFeeOrderId = parseDeliveryFeeMerchantReference(ref);

  if (deliveryFeeOrderId) {
    const patch = {
      deliveryFeePaymentMethod: 'pesapal',
      deliveryFeePesapalOrderTrackingId: orderTrackingId,
      deliveryFeePesapalMerchantReference: ref,
      deliveryFeeStatus: completed ? 'completed' : failed ? 'failed' : 'pending',
      deliveryFeeConfirmationCode: status.confirmation_code || undefined,
      deliveryFeePaymentAccount: status.payment_account || undefined,
      deliveryFeePaidAt: completed ? new Date().toISOString() : undefined,
    };
    const updated = await updateOrderDeliveryFee(deliveryFeeOrderId, patch, { ...actor, action: completed ? 'order.delivery_fee.completed' : failed ? 'order.delivery_fee.failed' : 'order.delivery_fee.pending', details: { orderTrackingId, paymentStatusDescription: status.payment_status_description } });
    return { status, updated, completed, failed, orderId: deliveryFeeOrderId, type: 'delivery_fee' };
  }

  const patch = {
    paymentProvider: 'pesapal',
    pesapalOrderTrackingId: orderTrackingId,
    pesapalMerchantReference: ref,
    paymentStatus: completed ? 'completed' : failed ? 'failed' : 'pending',
    paymentMethod: 'pesapal',
    paymentConfirmationCode: status.confirmation_code || undefined,
    paymentAccount: status.payment_account || undefined,
    paymentStatusDescription: status.payment_status_description || undefined,
    status: completed ? 'Processing' : failed ? 'Pending' : undefined,
  };
  const orderId = ref;
  const updated = await updateOrderPayment(orderId, patch, { ...actor, action: completed ? 'order.payment.completed' : failed ? 'order.payment.failed' : 'order.payment.pending', details: { orderTrackingId, paymentStatusDescription: status.payment_status_description } });
  return { status, updated, completed, failed, orderId, type: 'order_payment' };
}

paymentsRouter.get('/pesapal/ipn', async (req, res) => {
  try {
    const orderTrackingId = String(req.query.OrderTrackingId || req.query.orderTrackingId || '');
    const merchantReference = String(req.query.OrderMerchantReference || req.query.orderMerchantReference || '');
    if (!orderTrackingId || !merchantReference) return res.status(400).json({ status: 'error', message: 'Missing OrderTrackingId or OrderMerchantReference' });
    const result = await verifyAndUpdate(orderTrackingId, merchantReference, { role: 'system' });
    // Pesapal expects a 200 acknowledgement from the IPN listener; the payment state is
    // reported separately. Returning 500 made Pesapal retry (and risk disabling the IPN).
    return res.json({
      orderNotificationType: req.query.OrderNotificationType,
      orderTrackingId,
      orderMerchantReference: merchantReference,
      status: 200,
      paymentStatus: result.completed ? 'completed' : result.failed ? 'failed' : 'pending',
    });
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
    const type = result.type === 'delivery_fee' ? '&type=delivery_fee' : '';
    return res.redirect(`${frontend}/track-order?payment=${state}&ref=${encodeURIComponent(result.orderId || '')}${type}`);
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
    const { order: priced, changed, missing } = await repriceOrder({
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
    });
    if (missing.length) {
      return res.status(409).json({
        error: 'Some items are no longer available. Please refresh your quote before paying.',
        unavailableItems: missing,
      });
    }
    const order = { ...priced, pricingAdjusted: changed };
    const { data: existingOrderRow } = await supabase.from('orders').select('id').eq('id', order.id).maybeSingle();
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
    const submit = await submitOrderWithIpn({ order, callbackUrl, ipnUrl });
    const redirectUrl = submit.redirect_url;
    const orderTrackingId = submit.order_tracking_id;
    if (!redirectUrl || !orderTrackingId) {
      const detail = submit?.error?.message || submit?.message || submit?.status || JSON.stringify(submit);
      throw new Error(`Pesapal did not return a redirect URL: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
    }

    const updatedOrder = await updateOrderPayment(order.id, { pesapalOrderTrackingId: orderTrackingId, pesapalMerchantReference: order.id, paymentStatus: 'pending', paymentMethod: 'pesapal', paymentProvider: 'pesapal' });
    if (!existingOrderRow) {
      await safeSendOrderUpdateEmail(updatedOrder || { ...order, pesapalOrderTrackingId: orderTrackingId, pesapalMerchantReference: order.id }, { type: 'created' });
    }
    res.json({ orderId: order.id, orderTrackingId, redirectUrl, order: { ...order, pesapalOrderTrackingId: orderTrackingId, pesapalMerchantReference: order.id } });
  } catch (e) {
    const hint = pesapalCredentialHint(e?.message);
    if (hint) return res.status(502).json({ error: hint, detail: e?.message });
    next(e);
  }
});

paymentsRouter.post('/pesapal/initiate-delivery-fee', requireAuth, async (req, res, next) => {
  try {
    if (!isPesapalConfigured()) return res.status(503).json({ error: 'Mobile money payments are not configured yet. Please contact support.' });
    const orderId = String(req.body?.orderId || '').trim();
    if (!orderId) return res.status(400).json({ error: 'orderId is required' });
    const { data: row, error } = await supabase.from('orders').select('*').eq('id', orderId).maybeSingle();
    if (error) throw error;
    if (!row) return res.status(404).json({ error: 'Order not found' });
    const order = row.data || {};
    if (order.userId && order.userId !== req.user.id) return res.status(403).json({ error: 'Forbidden' });
    const fee = Number(order.deliveryFeeUgx) || 0;
    if (fee <= 0) return res.status(400).json({ error: 'No delivery fee set for this order.' });
    if (order.deliveryFeeStatus === 'completed') return res.status(400).json({ error: 'Delivery fee already paid.' });

    const now = new Date().toISOString();
    const merchantRef = `delfee__${order.id}__${Date.now()}`;
    const base = frontendBase(req);
    const ipnUrl = `${base}/api/payments/pesapal/ipn`;
    const callbackUrl = `${base}/api/payments/pesapal/callback`;
    const submit = await submitOrderWithIpn({
      order: {
        id: merchantRef,
        reference: `${order.reference || order.id}-DELIVERY`,
        totalAmountUgx: fee,
        customerName: order.customerName,
        customerPhone: order.customerPhone,
        customerEmail: order.customerEmail,
        branchName: order.branchName,
      },
      callbackUrl,
      ipnUrl,
    });
    const redirectUrl = submit.redirect_url;
    const orderTrackingId = submit.order_tracking_id;
    if (!redirectUrl || !orderTrackingId) {
      const detail = submit?.error?.message || submit?.message || submit?.status || JSON.stringify(submit);
      throw new Error(`Pesapal did not return a redirect URL: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`);
    }

    const updated = await updateOrderDeliveryFee(order.id, {
      deliveryFeePaymentMethod: 'pesapal',
      deliveryFeeStatus: 'pending',
      deliveryFeePesapalOrderTrackingId: orderTrackingId,
      deliveryFeePesapalMerchantReference: merchantRef,
    }, { userId: req.user.id, email: req.user.email, role: req.user.role, ip: req.ip, action: 'order.delivery_fee.pending', details: { amount: fee, orderTrackingId } });

    res.json({ orderId: order.id, orderTrackingId, redirectUrl, order: updated });
  } catch (e) {
    const hint = pesapalCredentialHint(e?.message);
    if (hint) return res.status(502).json({ error: hint, detail: e?.message });
    next(e);
  }
});

paymentsRouter.get('/pesapal/status/:orderId', requireAuth, async (req, res, next) => {
  try {
    const { data: row, error } = await supabase.from('orders').select('*').eq('id', req.params.orderId).maybeSingle();
    if (error) throw error;
    if (!row) return res.status(404).json({ error: 'Order not found' });
    let order = row.data || {};
    if (order.userId && order.userId !== req.user.id && req.user.role !== 'admin' && req.user.role !== 'superadmin') return res.status(403).json({ error: 'Forbidden' });

    if (order.pesapalOrderTrackingId) {
      const result = await verifyAndUpdate(order.pesapalOrderTrackingId, order.id, { userId: req.user.id, email: req.user.email, role: req.user.role, ip: req.ip });
      if (result.updated) order = result.updated;
    }
    if (order.deliveryFeePesapalOrderTrackingId && order.deliveryFeeStatus === 'pending') {
      const ref = order.deliveryFeePesapalMerchantReference || `delfee__${order.id}__0`;
      const result = await verifyAndUpdate(order.deliveryFeePesapalOrderTrackingId, ref, { userId: req.user.id, email: req.user.email, role: req.user.role, ip: req.ip });
      if (result.updated) order = result.updated;
    }

    res.json({ order, paymentStatus: order.paymentStatus || 'unpaid', deliveryFeeStatus: order.deliveryFeeStatus || 'unpaid' });
  } catch (e) {
    const hint = pesapalCredentialHint(e?.message);
    if (hint) return res.status(502).json({ error: hint, detail: e?.message });
    next(e);
  }
});