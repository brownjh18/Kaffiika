import express from 'express';
import { supabase, logAudit } from '../db.js';
import { requireAuth, makeId } from '../auth.js';
import { repriceOrder } from '../pricing.js';
import { safeSendOrderUpdateEmail } from '../email.js';

function nowIso() { return new Date().toISOString(); }

export const ordersRouter = express.Router();
ordersRouter.use(requireAuth);

ordersRouter.post('/', async (req, res, next) => {
  try {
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
      createdAt: o.createdAt || now,
    });
    if (missing.length) {
      return res.status(409).json({
        error: 'Some items are no longer available. Please refresh your quote.',
        unavailableItems: missing,
      });
    }
    const order = { ...priced, pricingAdjusted: changed };
    const { data: existingRow } = await supabase.from('orders').select('id').eq('id', order.id).maybeSingle();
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
    await logAudit({ actorUserId: req.user.id, actorEmail: req.user.email, actorRole: req.user.role, action: 'order.create', entityType: 'order', entityId: order.id, details: { totalAmountUgx: order.totalAmountUgx, pricingAdjusted: changed, items: order.items?.length }, ip: req.ip });
    if (!existingRow) {
      await safeSendOrderUpdateEmail(order, { type: 'created' });
    }
    res.status(201).json(order);
  } catch (e) { next(e); }
});

ordersRouter.get('/mine', async (req, res, next) => {
  try {
    const { data, error } = await supabase.from('orders').select('data').eq('user_id', req.user.id).order('created_at', { ascending: false });
    if (error) throw error;
    res.json((data || []).map((r) => r.data));
  } catch (e) { next(e); }
});

ordersRouter.post('/:id/cancel-refund', async (req, res, next) => {
  try {
    const { reason } = req.body || {};
    const { data: row, error } = await supabase.from('orders').select('*').eq('id', req.params.id).maybeSingle();
    if (error) throw error;
    if (!row) return res.status(404).json({ error: 'Order not found' });
    const order = row.data || {};
    if (order.userId !== req.user.id) return res.status(403).json({ error: 'Forbidden' });
    if (order.paymentStatus !== 'completed') return res.status(400).json({ error: 'Refund is only available for successfully paid orders.' });
    if (order.status !== 'Pending') return res.status(400).json({ error: 'Refund can only be requested when the order is still Pending.' });
    if (order.refundStatus && order.refundStatus !== 'None') return res.status(400).json({ error: 'Refund has already been requested for this order.' });

    const now = nowIso();
    const updated = {
      ...order,
      status: 'Cancelled',
      cancelledWhilePending: true,
      refundStatus: 'Requested',
      refundAmountUgx: Number(order.totalAmountUgx) || 0,
      refundReason: String(reason || '').trim() || 'Cancelled by customer while pending',
      refundRequestedAt: now,
      refundUpdatedAt: now,
      refundHistory: [...(Array.isArray(order.refundHistory) ? order.refundHistory : []), { status: 'Requested', note: String(reason || '').trim() || 'Cancelled by customer while pending', at: now, by: req.user.email || req.user.id }],
    };
    const { error: upErr } = await supabase.from('orders').update({ status: 'Cancelled', data: updated, total_amount_ugx: Number(updated.totalAmountUgx) || 0, updated_at: now }).eq('id', req.params.id);
    if (upErr) throw upErr;
    await logAudit({ actorUserId: req.user.id, actorEmail: req.user.email, actorRole: req.user.role, action: 'order.cancel_refund.request', entityType: 'order', entityId: req.params.id, details: { refundStatus: 'Requested', amount: updated.refundAmountUgx }, ip: req.ip });
    await safeSendOrderUpdateEmail(updated, {
      type: 'refund',
      previousStatus: order.status,
      previousPaymentStatus: order.paymentStatus,
      previousRefundStatus: order.refundStatus || 'None',
      extraChanges: ['Your cancellation and refund request has been received.'],
    });
    res.json(updated);
  } catch (e) { next(e); }
});

ordersRouter.post('/:id/receive', async (req, res, next) => {
  try {
    const { deliveryFeePaymentMethod } = req.body || {};
    const { data: row, error } = await supabase.from('orders').select('*').eq('id', req.params.id).maybeSingle();
    if (error) throw error;
    if (!row) return res.status(404).json({ error: 'Order not found' });
    const order = row.data || {};
    if (order.userId !== req.user.id) return res.status(403).json({ error: 'Forbidden' });
    if (!['Dispatched', 'Completed'].includes(order.status)) return res.status(400).json({ error: 'Only dispatched orders can be marked as received.' });
    if (order.receivedAt) return res.status(400).json({ error: 'Order already marked as received.' });

    const fee = Number(order.deliveryFeeUgx) || 0;
    const needsFee = fee > 0 && order.dispatchMethod !== 'pickup';
    if (needsFee && !['cash', 'pesapal'].includes(deliveryFeePaymentMethod)) {
      return res.status(400).json({ error: 'Select cash or mobile money for delivery fee payment.' });
    }

    const now = nowIso();
    const updated = {
      ...order,
      receivedAt: now,
      status: 'Completed',
    };

    if (needsFee) {
      updated.deliveryFeePaymentMethod = deliveryFeePaymentMethod;
      if (deliveryFeePaymentMethod === 'cash') {
        updated.deliveryFeeStatus = 'completed';
        updated.deliveryFeePaidAt = now;
        updated.deliveryFeeConfirmationCode = updated.deliveryFeeConfirmationCode || 'CASH';
      } else if (deliveryFeePaymentMethod === 'pesapal') {
        updated.deliveryFeeStatus = updated.deliveryFeeStatus === 'completed' ? 'completed' : 'pending';
      }
    }

    const { error: upErr } = await supabase.from('orders').update({ status: 'Completed', data: updated, updated_at: now }).eq('id', req.params.id);
    if (upErr) throw upErr;
    await logAudit({ actorUserId: req.user.id, actorEmail: req.user.email, actorRole: req.user.role, action: 'order.received', entityType: 'order', entityId: req.params.id, details: { deliveryFeePaymentMethod: updated.deliveryFeePaymentMethod || null, deliveryFeeStatus: updated.deliveryFeeStatus || null }, ip: req.ip });
    await safeSendOrderUpdateEmail(updated, {
      type: 'status',
      previousStatus: order.status,
      previousPaymentStatus: order.paymentStatus,
      previousDeliveryFeeStatus: order.deliveryFeeStatus || 'unpaid',
      extraChanges: needsFee && updated.deliveryFeePaymentMethod === 'pesapal' && updated.deliveryFeeStatus !== 'completed'
        ? ['Delivery fee: payment pending confirmation.']
        : [],
    });
    res.json(updated);
  } catch (e) { next(e); }
});
