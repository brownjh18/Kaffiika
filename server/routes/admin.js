import express from 'express';
import bcrypt from 'bcryptjs';
import { supabase, logAudit } from '../db.js';
import { requireAdmin, requireSuperAdmin, isSuperAdmin, publicUser, hashPassword, signToken } from '../auth.js';
import { safeSendOrderUpdateEmail } from '../email.js';
import { getPesapalEnvInfo, listRegisteredIpns, normalizePublicUrl } from '../pesapal.js';

// True when the URL's path contains a duplicated slash ("host//path"), which breaks
// Netlify's /api/* rewrite and every Express route match.
function hasDoubleSlashPath(url) {
  const s = String(url || '');
  const rest = s.includes('://') ? s.slice(s.indexOf('://') + 3) : s;
  return rest.includes('//');
}

export const adminRouter = express.Router();

function nowIso() { return new Date().toISOString(); }

async function readTable(table) {
  const { data, error } = await supabase.from(table).select('data').order('updated_at', { ascending: false });
  if (error) throw error;
  return (data || []).map((r) => r.data);
}

adminRouter.post('/login', async (req, res, next) => {
  try {
    const { password, email } = req.body || {};
    const adminEmail = String(email || process.env.ADMIN_EMAIL || 'admin@kaffiikafeeds.com').toLowerCase();
    const { data: found, error } = await supabase.from('users').select('*').eq('email', adminEmail).maybeSingle();
    if (error) throw error;
    let user = found;
    if (user && isSuperAdmin(user) && user.role !== 'superadmin') {
      const { data: up } = await supabase.from('users').update({ role: 'superadmin', updated_at: nowIso() }).eq('id', user.id).select('*').single();
      if (up) user = up;
    }
    const allowed = !!user && (user.role === 'admin' || user.role === 'superadmin' || isSuperAdmin(user));
    if (!allowed || !bcrypt.compareSync(String(password || ''), user.password_hash || '')) {
      await logAudit({ actorEmail: adminEmail, actorRole: 'admin', action: 'admin.login.failed', entityType: 'user', ip: req.ip });
      return res.status(401).json({ error: 'Invalid admin credentials' });
    }
    const token = signToken(user);
    await logAudit({ actorUserId: user.id, actorEmail: user.email, actorRole: user.role, action: 'admin.login.success', entityType: 'user', entityId: user.id, ip: req.ip });
    res.json({ token, user: publicUser(user) });
  } catch (e) { next(e); }
});

adminRouter.use(requireAdmin);

adminRouter.get('/me', async (req, res) => {
  res.json({ ...publicUser(req.user), isSuperAdmin: isSuperAdmin(req.user) });
});

// Payments diagnostics: confirms environment/host, credential acceptance and IPN registration.
// Never returns the consumer key or secret.
adminRouter.get('/payments/pesapal', async (_req, res) => {
  const info = getPesapalEnvInfo();
  const frontend = normalizePublicUrl(process.env.FRONTEND_URL || '');
  const expectedIpnUrl = frontend ? `${frontend}/api/payments/pesapal/ipn` : null;
  const result = {
    ...info,
    expectedIpnUrl,
    tokenOk: false,
    ipns: [],
    ipnMatch: null,
    pinnedIpn: null,
    pinnedIpnMatchesExpected: null,
    malformedIpns: [],
    error: null,
  };

  if (!info.configured) {
    result.error = 'PESAPAL_CONSUMER_KEY / PESAPAL_CONSUMER_SECRET are not set';
    return res.json(result);
  }

  try {
    result.ipns = await listRegisteredIpns();
    result.tokenOk = true;
    if (expectedIpnUrl) {
      result.ipnMatch = result.ipns.some(
        (ipn) => normalizePublicUrl(ipn.url) === expectedIpnUrl
      );
      // IPNs registered with a doubled slash (e.g. "site.app//api/...") never reach the
      // /api/* rewrite, so payments complete but orders stay pending.
      result.malformedIpns = result.ipns
        .filter((ipn) => hasDoubleSlashPath(ipn.url))
        .map((ipn) => ({ ipn_id: ipn.ipn_id, url: ipn.url }));
      if (info.pinnedIpnId) {
        result.pinnedIpn = result.ipns.find((ipn) => ipn.ipn_id === info.pinnedIpnId) || null;
        result.pinnedIpnMatchesExpected = !!result.pinnedIpn
          && normalizePublicUrl(result.pinnedIpn.url) === expectedIpnUrl;
      }
    }
  } catch (e) {
    result.error = e?.message || 'Pesapal request failed';
  }
  res.json(result);
});

// Users
adminRouter.get('/users', async (_req, res, next) => {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('*')
      .order('created_at', { ascending: false });
    if (error) throw error;
    res.json((data || []).map(publicUser));
  } catch (e) { next(e); }
});

adminRouter.delete('/users/:id', async (req, res, next) => {
  try {
    if (req.params.id === req.user.id) return res.status(400).json({ error: 'Cannot delete your own admin account' });
    const { error } = await supabase.from('users').delete().eq('id', req.params.id);
    if (error) throw error;
    await logAudit({ actorUserId: req.user.id, actorEmail: req.user.email, actorRole: req.user.role, action: 'user.delete', entityType: 'user', entityId: req.params.id, ip: req.ip });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

adminRouter.put('/users/:id/role', requireSuperAdmin, async (req, res, next) => {
  try {
    const { role } = req.body || {};
    if (!['user', 'admin'].includes(role)) return res.status(400).json({ error: 'Role must be user or admin' });
    if (req.params.id === req.user.id) return res.status(400).json({ error: 'Cannot change your own role' });
    const { data: target, error: findErr } = await supabase.from('users').select('*').eq('id', req.params.id).maybeSingle();
    if (findErr) throw findErr;
    if (!target) return res.status(404).json({ error: 'User not found' });
    if (isSuperAdmin(target) && role !== 'admin') return res.status(400).json({ error: 'Cannot demote super admin' });
    const { data, error } = await supabase.from('users').update({ role, updated_at: nowIso() }).eq('id', req.params.id).select('*').single();
    if (error) throw error;
    await logAudit({ actorUserId: req.user.id, actorEmail: req.user.email, actorRole: req.user.role, action: 'user.role.update', entityType: 'user', entityId: req.params.id, details: { role, email: target.email }, ip: req.ip });
    res.json(publicUser(data));
  } catch (e) { next(e); }
});

// Orders
adminRouter.get('/orders', async (_req, res, next) => {
  try {
    const { data, error } = await supabase.from('orders').select('data').order('created_at', { ascending: false });
    if (error) throw error;
    res.json((data || []).map((r) => r.data));
  } catch (e) { next(e); }
});

adminRouter.put('/orders/:id/status', async (req, res, next) => {
  try {
    const { status } = req.body || {};
    const allowed = ['Pending', 'Processing', 'Dispatched', 'Completed', 'Cancelled'];
    if (!allowed.includes(status)) return res.status(400).json({ error: 'Invalid status' });
    const { data: row, error } = await supabase.from('orders').select('data').eq('id', req.params.id).maybeSingle();
    if (error) throw error;
    if (!row) return res.status(404).json({ error: 'Order not found' });
    const prev = row.data || {};
    const now = nowIso();
    const order = {
      ...prev,
      status,
      ...(status === 'Cancelled' && prev.status === 'Pending' && prev.paymentStatus === 'completed' ? { cancelledWhilePending: true } : {}),
    };
    const { error: upErr } = await supabase.from('orders').update({ status, data: order, updated_at: now }).eq('id', req.params.id);
    if (upErr) throw upErr;
    await logAudit({ actorUserId: req.user.id, actorEmail: req.user.email, actorRole: req.user.role, action: 'order.status.update', entityType: 'order', entityId: req.params.id, details: { status }, ip: req.ip });
    if (prev.status !== status) {
      await safeSendOrderUpdateEmail(order, { type: 'status', previousStatus: prev.status, previousPaymentStatus: prev.paymentStatus });
    }
    res.json(order);
  } catch (e) { next(e); }
});

adminRouter.put('/orders/:id/refund', async (req, res, next) => {
  try {
    const { refundStatus, refundAmountUgx, refundReason, refundNotes } = req.body || {};
    const allowed = ['None', 'Requested', 'Approved', 'Processing', 'Refunded', 'Rejected'];
    if (!allowed.includes(refundStatus)) return res.status(400).json({ error: 'Invalid refund status' });
    const { data: row, error } = await supabase.from('orders').select('data,status').eq('id', req.params.id).maybeSingle();
    if (error) throw error;
    if (!row) return res.status(404).json({ error: 'Order not found' });
    const prev = row.data || {};
    const isEligible = prev.paymentStatus === 'completed' && prev.status === 'Cancelled' && prev.cancelledWhilePending === true;
    if (!isEligible && refundStatus !== 'None') {
      return res.status(400).json({ error: 'Refund is only available for orders cancelled while Pending after successful payment.' });
    }
    const now = nowIso();
    const historyEntry = { status: refundStatus, note: refundNotes || refundReason || '', at: now, by: req.user.email || req.user.id };
    const order = {
      ...prev,
      status: refundStatus === 'None' ? prev.status : 'Cancelled',
      refundStatus,
      refundAmountUgx: refundAmountUgx !== undefined && refundAmountUgx !== null && refundAmountUgx !== '' ? Number(refundAmountUgx) : (prev.refundAmountUgx ?? prev.totalAmountUgx),
      refundReason: refundReason ?? prev.refundReason ?? '',
      refundNotes: refundNotes ?? prev.refundNotes ?? '',
      refundRequestedAt: prev.refundRequestedAt || (refundStatus !== 'None' ? now : undefined),
      refundUpdatedAt: now,
      refundHistory: [...(Array.isArray(prev.refundHistory) ? prev.refundHistory : []), historyEntry],
    };
    if (refundStatus === 'None') {
      order.refundAmountUgx = undefined;
      order.refundReason = undefined;
      order.refundNotes = undefined;
      order.refundRequestedAt = undefined;
      order.refundUpdatedAt = undefined;
      order.refundHistory = [];
    }
    const { error: upErr } = await supabase.from('orders').update({ status: order.status, data: order, updated_at: now }).eq('id', req.params.id);
    if (upErr) throw upErr;
    await logAudit({ actorUserId: req.user.id, actorEmail: req.user.email, actorRole: req.user.role, action: 'order.refund.update', entityType: 'order', entityId: req.params.id, details: { refundStatus, refundAmountUgx: order.refundAmountUgx }, ip: req.ip });
    const refundChanged = (prev.refundStatus || 'None') !== refundStatus;
    if (prev.status !== order.status || prev.paymentStatus !== order.paymentStatus || refundChanged) {
      await safeSendOrderUpdateEmail(order, {
        type: refundChanged ? 'refund' : 'status',
        previousStatus: prev.status,
        previousPaymentStatus: prev.paymentStatus,
        ...(refundChanged ? { previousRefundStatus: prev.refundStatus || 'None' } : {}),
      });
    }
    res.json(order);
  } catch (e) { next(e); }
});

adminRouter.put('/orders/:id/payment', async (req, res, next) => {
  try {
    const { paymentStatus, paymentConfirmationCode } = req.body || {};
    const allowed = ['unpaid', 'pending', 'completed', 'failed'];
    if (!allowed.includes(paymentStatus)) return res.status(400).json({ error: 'Invalid payment status' });
    const { data: row, error } = await supabase.from('orders').select('data,status').eq('id', req.params.id).maybeSingle();
    if (error) throw error;
    if (!row) return res.status(404).json({ error: 'Order not found' });
    const prev = row.data || {};
    const now = nowIso();
    const order = {
      ...prev,
      paymentStatus,
      paymentConfirmationCode: paymentConfirmationCode !== undefined ? String(paymentConfirmationCode || '').trim() : prev.paymentConfirmationCode,
      paymentUpdatedAt: now,
    };
    const { error: upErr } = await supabase.from('orders').update({ data: order, updated_at: now }).eq('id', req.params.id);
    if (upErr) throw upErr;
    await logAudit({ actorUserId: req.user.id, actorEmail: req.user.email, actorRole: req.user.role, action: 'order.payment.update', entityType: 'order', entityId: req.params.id, details: { paymentStatus }, ip: req.ip });
    if (prev.paymentStatus !== paymentStatus) {
      await safeSendOrderUpdateEmail(order, { type: 'payment', previousStatus: prev.status, previousPaymentStatus: prev.paymentStatus });
    }
    res.json(order);
  } catch (e) { next(e); }
});

adminRouter.put('/orders/:id/delivery', async (req, res, next) => {
  try {
    const { dispatchMethod, deliveryPersonnelContact, deliveryFeeUgx, status } = req.body || {};
    const allowedMethods = ['motorcycle', 'pickup', 'batch_vehicle'];
    if (dispatchMethod !== undefined && !allowedMethods.includes(dispatchMethod)) return res.status(400).json({ error: 'Invalid dispatch method' });
    const allowedStatuses = ['Pending', 'Processing', 'Dispatched', 'Completed', 'Cancelled'];
    if (status !== undefined && !allowedStatuses.includes(status)) return res.status(400).json({ error: 'Invalid status' });

    const { data: row, error } = await supabase.from('orders').select('data,status').eq('id', req.params.id).maybeSingle();
    if (error) throw error;
    if (!row) return res.status(404).json({ error: 'Order not found' });
    const prev = row.data || {};
    const now = nowIso();

    const nextFee = deliveryFeeUgx !== undefined ? Math.max(0, Number(deliveryFeeUgx) || 0) : prev.deliveryFeeUgx;
    const feeChanged = deliveryFeeUgx !== undefined && Number(nextFee) !== Number(prev.deliveryFeeUgx || 0);
    const order = {
      ...prev,
      ...(dispatchMethod !== undefined ? { dispatchMethod } : {}),
      ...(deliveryPersonnelContact !== undefined ? { deliveryPersonnelContact: String(deliveryPersonnelContact || '').trim() } : {}),
      ...(deliveryFeeUgx !== undefined ? { deliveryFeeUgx: nextFee } : {}),
      ...(status !== undefined ? { status } : {}),
    };

    // Reset delivery fee payment state if fee changed and not already paid via a matching completed amount? keep simple: if changed, mark unpaid unless zero
    if (feeChanged) {
      if (nextFee > 0) {
        if (prev.deliveryFeeStatus !== 'completed' || Number(prev.deliveryFeeUgx || 0) !== Number(nextFee)) {
          order.deliveryFeeStatus = 'unpaid';
          order.deliveryFeePaymentMethod = undefined;
          order.deliveryFeeConfirmationCode = undefined;
          order.deliveryFeePesapalOrderTrackingId = undefined;
          order.deliveryFeePesapalMerchantReference = undefined;
          order.deliveryFeePaidAt = undefined;
          order.deliveryFeePaymentAccount = undefined;
        }
      } else {
        order.deliveryFeeStatus = undefined;
        order.deliveryFeePaymentMethod = undefined;
        order.deliveryFeeConfirmationCode = undefined;
        order.deliveryFeePesapalOrderTrackingId = undefined;
        order.deliveryFeePesapalMerchantReference = undefined;
        order.deliveryFeePaidAt = undefined;
        order.deliveryFeePaymentAccount = undefined;
      }
    }

    const nextStatus = order.status || row.status || 'Pending';
    const { error: upErr } = await supabase.from('orders').update({ status: nextStatus, data: order, updated_at: now }).eq('id', req.params.id);
    if (upErr) throw upErr;
    await logAudit({ actorUserId: req.user.id, actorEmail: req.user.email, actorRole: req.user.role, action: 'order.delivery.update', entityType: 'order', entityId: req.params.id, details: { dispatchMethod: order.dispatchMethod, deliveryFeeUgx: order.deliveryFeeUgx, status: nextStatus }, ip: req.ip });
    const dispatchMethodLabel = (m) => m === 'motorcycle' ? 'Motorcycle Delivery' : m === 'batch_vehicle' ? 'Batch Delivery by Vehicle' : m === 'pickup' ? 'Pickup' : (m || '-');
    const statusChanged = status !== undefined && (prev.status || 'Pending') !== nextStatus;
    const dispatchChanged = dispatchMethod !== undefined && (prev.dispatchMethod || '') !== (order.dispatchMethod || '');
    const contactChanged = deliveryPersonnelContact !== undefined && (prev.deliveryPersonnelContact || '') !== (order.deliveryPersonnelContact || '');
    if (statusChanged || dispatchChanged || contactChanged || feeChanged) {
      const extraChanges = [];
      if (dispatchChanged) extraChanges.push(`Delivery method: ${dispatchMethodLabel(prev.dispatchMethod)} → ${dispatchMethodLabel(order.dispatchMethod)}`);
      if (contactChanged) extraChanges.push(order.deliveryPersonnelContact ? `Delivery contact: ${order.deliveryPersonnelContact}` : 'Delivery contact removed');
      await safeSendOrderUpdateEmail(order, {
        type: statusChanged ? 'status' : 'delivery',
        previousStatus: prev.status,
        previousPaymentStatus: prev.paymentStatus,
        ...(feeChanged ? { previousDeliveryFeeUgx: prev.deliveryFeeUgx || 0 } : {}),
        extraChanges,
      });
    }
    res.json(order);
  } catch (e) { next(e); }
});

adminRouter.post('/orders/:id/send-update', async (req, res, next) => {
  try {
    const { data: row, error } = await supabase.from('orders').select('data').eq('id', req.params.id).maybeSingle();
    if (error) throw error;
    if (!row) return res.status(404).json({ error: 'Order not found' });
    const order = row.data || {};
    const result = await safeSendOrderUpdateEmail(order, { type: 'manual' });
    await logAudit({ actorUserId: req.user.id, actorEmail: req.user.email, actorRole: req.user.role, action: 'order.update_email.send', entityType: 'order', entityId: req.params.id, details: result, ip: req.ip });
    if (!result.sent) return res.status(400).json({ error: result.reason === 'no-customer-email' ? 'Customer email is missing for this order.' : result.reason === 'smtp-not-configured' ? 'Email is not configured on the server (SMTP settings missing).' : (result.error || 'Failed to send update email.') });
    res.json({ ok: true, ...result });
  } catch (e) { next(e); }
});

adminRouter.delete('/orders/:id', async (req, res, next) => {
  try {
    const { error } = await supabase.from('orders').delete().eq('id', req.params.id);
    if (error) throw error;
    await logAudit({ actorUserId: req.user.id, actorEmail: req.user.email, actorRole: req.user.role, action: 'order.delete', entityType: 'order', entityId: req.params.id, ip: req.ip });
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// Generic CRUD for simple tables
function crud(table, entityType) {
  return {
    list: async (_req, res, next) => { try { res.json(await readTable(table)); } catch (e) { next(e); } },
    upsert: async (req, res, next) => {
      try {
        const item = req.body;
        if (!item || !item.id) return res.status(400).json({ error: 'id required' });
        const { error } = await supabase.from(table).upsert({ id: item.id, data: item, updated_at: nowIso() });
        if (error) throw error;
        await logAudit({ actorUserId: req.user.id, actorEmail: req.user.email, actorRole: req.user.role, action: `${entityType}.upsert`, entityType, entityId: item.id, ip: req.ip });
        res.json(item);
      } catch (e) { next(e); }
    },
    remove: async (req, res, next) => {
      try {
        const { error } = await supabase.from(table).delete().eq('id', req.params.id);
        if (error) throw error;
        await logAudit({ actorUserId: req.user.id, actorEmail: req.user.email, actorRole: req.user.role, action: `${entityType}.delete`, entityType, entityId: req.params.id, ip: req.ip });
        res.json({ ok: true });
      } catch (e) { next(e); }
    },
  };
}

for (const [routePath, table, type] of [
  ['products', 'products', 'product'],
  ['branches', 'branches', 'branch'],
  ['blogs', 'blogs', 'blog'],
  ['team', 'team_members', 'team'],
  ['gallery', 'gallery', 'gallery'],
]) {
  const c = crud(table, type);
  adminRouter.get(`/${routePath}`, c.list);
  adminRouter.post(`/${routePath}`, c.upsert);
  adminRouter.put(`/${routePath}/:id`, (req, res, next) => { req.body.id = req.body.id || req.params.id; return c.upsert(req, res, next); });
  adminRouter.delete(`/${routePath}/:id`, c.remove);
}

// Audit logs
adminRouter.get('/logs', async (req, res, next) => {
  try {
    const limit = Math.min(500, Math.max(1, Number(req.query.limit) || 200));
    const { data, error } = await supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(limit);
    if (error) throw error;
    res.json((data || []).map((l) => ({ ...l, details: l.details_json ?? null })));
  } catch (e) { next(e); }
});

// Settings / admin password
adminRouter.post('/change-password', async (req, res, next) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    const { data: user, error } = await supabase.from('users').select('*').eq('id', req.user.id).single();
    if (error) throw error;
    if (!bcrypt.compareSync(String(currentPassword || ''), user.password_hash || '')) {
      return res.status(400).json({ error: 'Current password is incorrect' });
    }
    if (String(newPassword || '').length < 6) return res.status(400).json({ error: 'New password must be at least 6 characters' });
    const { error: upErr } = await supabase.from('users').update({ password_hash: hashPassword(String(newPassword)), updated_at: nowIso() }).eq('id', user.id);
    if (upErr) throw upErr;
    await logAudit({ actorUserId: user.id, actorEmail: user.email, actorRole: user.role, action: 'admin.password.change', entityType: 'user', entityId: user.id, ip: req.ip });
    res.json({ ok: true });
  } catch (e) { next(e); }
});
