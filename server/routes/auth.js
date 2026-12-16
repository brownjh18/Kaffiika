import express from 'express';
import { supabase, logAudit } from '../db.js';
import { hashPassword, verifyPassword, signToken, makeId, makeVerificationCode, hashVerificationCode, makeUnsubscribeToken, publicUser, requireAuth } from '../auth.js';
import { safeSendVerificationCodeEmail, smtpConfigured, isProductionRuntime } from '../email.js';

export const authRouter = express.Router();
function nowIso() { return new Date().toISOString(); }

const CODE_TTL_MS = 15 * 60 * 1000;
const RESEND_COOLDOWN_MS = 30 * 1000;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function sentAtMs(user) {
  return user?.verification_sent_at ? Number(user.verification_sent_at) : 0;
}

function verificationPayload({ email, send, code }) {
  const demoCode = !send.sent && !isProductionRuntime() ? code : undefined;
  return {
    requiresVerification: true,
    email,
    emailSent: !!send.sent,
    message: send.sent
      ? `We sent a 6-digit verification code to ${email}. It expires in 15 minutes.`
      : 'We could not send the verification email right now. Please tap Resend Code to try again.',
    ...(demoCode ? { demoCode } : {}),
  };
}

authRouter.post('/register', async (req, res, next) => {
  try {
    const { name, email, password } = req.body || {};
    const normalizedEmail = String(email || '').trim().toLowerCase();
    if (!name || !normalizedEmail || !password) return res.status(400).json({ error: 'Name, email, and password are required' });
    if (!EMAIL_RE.test(normalizedEmail)) return res.status(400).json({ error: 'Enter a valid email address' });
    if (String(password).length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });
    const { data: existing } = await supabase.from('users').select('id').eq('email', normalizedEmail).maybeSingle();
    if (existing) return res.status(409).json({ error: 'An account with this email already exists' });

    if (!smtpConfigured() && isProductionRuntime()) {
      return res.status(503).json({ error: 'Email verification is temporarily unavailable. Please try again later or contact Kaffiika support.' });
    }

    const t = nowIso();
    const code = makeVerificationCode();
    const user = {
      id: makeId('u'), name: String(name).trim(), email: normalizedEmail,
      password_hash: hashPassword(String(password)), provider: 'email', photo_url: null, phone: null,
      verified: false,
      verification_code: hashVerificationCode(code),
      verification_expires: Date.now() + CODE_TTL_MS,
      verification_sent_at: null,
      email_opt_in: true,
      unsubscribe_token: makeUnsubscribeToken(),
      role: 'user', created_at: t, updated_at: t,
    };
    let { error } = await supabase.from('users').insert(user);
    if (error && /phone|column/i.test(String(error.message || ''))) {
      const { phone: _phone, ...userNoPhone } = user;
      ({ error } = await supabase.from('users').insert(userNoPhone));
    }
    if (error) throw error;

    const send = await safeSendVerificationCodeEmail({ to: normalizedEmail, name: user.name, code });
    if (send.sent) {
      await supabase.from('users').update({ verification_sent_at: Date.now(), updated_at: nowIso() }).eq('id', user.id);
    }
    await logAudit({ actorUserId: user.id, actorEmail: user.email, actorRole: 'user', action: 'auth.register', entityType: 'user', entityId: user.id, ip: req.ip });
    await logAudit({ actorUserId: user.id, actorEmail: user.email, actorRole: 'user', action: 'auth.verification.sent', entityType: 'user', entityId: user.id, details: { sent: !!send.sent, reason: send.reason || null }, ip: req.ip });
    res.status(201).json(verificationPayload({ email: normalizedEmail, send, code }));
  } catch (e) { next(e); }
});

authRouter.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const { data: user } = await supabase.from('users').select('*').eq('email', normalizedEmail).maybeSingle();
    if (!user || user.provider !== 'email' || !verifyPassword(String(password || ''), user.password_hash)) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    if (!user.verified) {
      if (!smtpConfigured() && isProductionRuntime()) {
        return res.status(503).json({ error: 'Email verification is temporarily unavailable. Please try again later or contact Kaffiika support.' });
      }
      const code = makeVerificationCode();
      const t = nowIso();
      await supabase.from('users').update({
        verification_code: hashVerificationCode(code),
        verification_expires: Date.now() + CODE_TTL_MS,
        verification_sent_at: null,
        updated_at: t,
      }).eq('id', user.id);
      const send = await safeSendVerificationCodeEmail({ to: user.email, name: user.name, code });
      if (send.sent) {
        await supabase.from('users').update({ verification_sent_at: Date.now(), updated_at: nowIso() }).eq('id', user.id);
      }
      await logAudit({ actorUserId: user.id, actorEmail: user.email, actorRole: user.role, action: 'auth.login.verification_required', entityType: 'user', entityId: user.id, details: { sent: !!send.sent, reason: send.reason || null }, ip: req.ip });
      return res.json(verificationPayload({ email: normalizedEmail, send, code }));
    }

    await logAudit({ actorUserId: user.id, actorEmail: user.email, actorRole: user.role, action: 'auth.login.success', entityType: 'user', entityId: user.id, ip: req.ip });
    const token = signToken(user);
    res.json({ token, user: publicUser(user) });
  } catch (e) { next(e); }
});

authRouter.post('/verify', async (req, res, next) => {
  try {
    const { email, code } = req.body || {};
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const { data: user } = await supabase.from('users').select('*').eq('email', normalizedEmail).maybeSingle();
    if (!user) return res.status(400).json({ error: 'User not found' });
    if (user.verified) return res.status(400).json({ error: 'This email is already verified. Please sign in.' });
    if (!user.verification_code || !user.verification_expires) return res.status(400).json({ error: 'No verification is pending. Please request a new code.' });
    if (Date.now() > Number(user.verification_expires)) return res.status(400).json({ error: 'Verification code expired. Please request a new code.' });
    if (hashVerificationCode(code) !== String(user.verification_code)) return res.status(400).json({ error: 'Invalid verification code' });

    const t = nowIso();
    const patch = {
      verified: true,
      verification_code: null,
      verification_expires: null,
      verification_sent_at: null,
      updated_at: t,
    };
    if (!user.unsubscribe_token) patch.unsubscribe_token = makeUnsubscribeToken();
    const { error: upErr } = await supabase.from('users').update(patch).eq('id', user.id);
    if (upErr) throw upErr;
    const { data: updated } = await supabase.from('users').select('*').eq('id', user.id).single();
    const token = signToken(updated);
    await logAudit({ actorUserId: updated.id, actorEmail: updated.email, actorRole: updated.role, action: 'auth.verify.success', entityType: 'user', entityId: updated.id, ip: req.ip });
    res.json({ token, user: publicUser(updated) });
  } catch (e) { next(e); }
});

authRouter.post('/resend-code', async (req, res, next) => {
  try {
    const { email } = req.body || {};
    const normalizedEmail = String(email || '').trim().toLowerCase();
    const { data: user } = await supabase.from('users').select('*').eq('email', normalizedEmail).maybeSingle();
    if (!user) return res.status(400).json({ error: 'User not found' });
    if (user.verified) return res.status(400).json({ error: 'This email is already verified. You can sign in.' });
    if (!smtpConfigured() && isProductionRuntime()) {
      return res.status(503).json({ error: 'Email verification is temporarily unavailable. Please try again later or contact Kaffiika support.' });
    }
    if (sentAtMs(user) && Date.now() - sentAtMs(user) < RESEND_COOLDOWN_MS) {
      return res.status(429).json({ error: 'Please wait a few seconds before requesting another code.' });
    }
    const code = makeVerificationCode();
    await supabase.from('users').update({
      verification_code: hashVerificationCode(code),
      verification_expires: Date.now() + CODE_TTL_MS,
      verification_sent_at: null,
      updated_at: nowIso(),
    }).eq('id', user.id);
    const send = await safeSendVerificationCodeEmail({ to: user.email, name: user.name, code });
    if (send.sent) {
      await supabase.from('users').update({ verification_sent_at: Date.now(), updated_at: nowIso() }).eq('id', user.id);
    }
    await logAudit({ actorUserId: user.id, actorEmail: user.email, actorRole: user.role, action: 'auth.verification.resent', entityType: 'user', entityId: user.id, details: { sent: !!send.sent, reason: send.reason || null }, ip: req.ip });
    if (!send.sent && send.reason && send.reason !== 'smtp-not-configured') {
      return res.status(502).json({ error: 'We could not send the verification email right now. Please try again shortly.' });
    }
    const demoCode = !send.sent && !isProductionRuntime() ? code : undefined;
    res.json({
      ok: true,
      emailSent: !!send.sent,
      message: send.sent ? 'A new verification code has been sent.' : 'Email service is not configured; use the demo code.',
      ...(demoCode ? { demoCode } : {}),
    });
  } catch (e) { next(e); }
});

authRouter.post('/google', async (req, res, next) => {
  try {
    const { credential } = req.body || {};
    if (!credential) return res.status(400).json({ error: 'Missing Google credential' });
    const r = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
    if (!r.ok) return res.status(401).json({ error: 'Invalid Google credential' });
    const payload = await r.json();
    const aud = process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID;
    if (aud && payload.aud !== aud) return res.status(401).json({ error: 'Google credential audience mismatch' });
    const email = String(payload.email || '').toLowerCase().trim();
    if (!email) return res.status(401).json({ error: 'Google account email missing' });
    if (String(payload.email_verified) !== 'true' && payload.email_verified !== true) return res.status(401).json({ error: 'Google email not verified' });
    let { data: user } = await supabase.from('users').select('*').eq('email', email).maybeSingle();
    const t = nowIso();
    if (!user) {
      const newUser = {
        id: makeId('u'), name: String(payload.name || email), email, password_hash: null, provider: 'google',
        photo_url: payload.picture || null, phone: null, verified: true, verification_code: null, verification_expires: null,
        email_opt_in: true, unsubscribe_token: makeUnsubscribeToken(), role: 'user', created_at: t, updated_at: t,
      };
      let { error } = await supabase.from('users').insert(newUser);
      if (error && /phone|column/i.test(String(error.message || ''))) {
        const { phone: _phone, ...userNoPhone } = newUser;
        ({ error } = await supabase.from('users').insert(userNoPhone));
      }
      if (error) throw error;
      user = newUser;
      await logAudit({ actorUserId: user.id, actorEmail: user.email, actorRole: 'user', action: 'auth.google.register', entityType: 'user', entityId: user.id, ip: req.ip });
    } else {
      await supabase.from('users').update({ name: user.name || String(payload.name || email), photo_url: user.photo_url || payload.picture || null, verified: true, updated_at: t }).eq('id', user.id);
      const { data: updated } = await supabase.from('users').select('*').eq('id', user.id).single();
      user = updated;
      await logAudit({ actorUserId: user.id, actorEmail: user.email, actorRole: user.role, action: 'auth.google.login', entityType: 'user', entityId: user.id, ip: req.ip });
    }
    const token = signToken(user);
    res.json({ token, user: publicUser(user) });
  } catch (e) { next(e); }
});

authRouter.get('/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user) }));

authRouter.put('/profile', requireAuth, async (req, res, next) => {
  try {
    const { name, photoUrl, phone, currentPassword, newPassword, emailOptIn } = req.body || {};
    const { data: user } = await supabase.from('users').select('*').eq('id', req.user.id).single();
    if (!user) return res.status(404).json({ error: 'User not found' });
    const nextName = String(name || '').trim();
    if (!nextName) return res.status(400).json({ error: 'Name is required' });
    const nextPhone = String(phone || '').trim().replace(/\s+/g, ' ');
    let passwordHash = user.password_hash;
    if (newPassword) {
      if (user.provider !== 'email') return res.status(400).json({ error: 'Password cannot be changed for this account' });
      if (!verifyPassword(String(currentPassword || ''), user.password_hash)) return res.status(400).json({ error: 'Current password is incorrect' });
      if (String(newPassword).length < 6) return res.status(400).json({ error: 'New password must be at least 6 characters' });
      passwordHash = hashPassword(String(newPassword));
    }
    const t = nowIso();
    const updates = { name: nextName, photo_url: photoUrl || null, phone: nextPhone || null, password_hash: passwordHash, updated_at: t };
    if (typeof emailOptIn === 'boolean') {
      updates.email_opt_in = emailOptIn;
      updates.unsubscribe_token = user.unsubscribe_token || makeUnsubscribeToken();
    }
    let { error: upErr } = await supabase.from('users').update(updates).eq('id', user.id);
    if (upErr && /phone|column/i.test(String(upErr.message || ''))) {
      const { phone: _phone, ...rest } = updates;
      const retry = await supabase.from('users').update(rest).eq('id', user.id);
      upErr = retry.error;
    }
    if (upErr) throw upErr;
    if (typeof emailOptIn === 'boolean') {
      try {
        await supabase.from('email_subscribers').update({
          opt_in: emailOptIn,
          confirmed: emailOptIn,
          updated_at: t,
        }).eq('id', user.email);
      } catch (e) {
        console.warn('[auth] Could not sync subscriber preference', e?.message || e);
      }
    }
    const { data: updated } = await supabase.from('users').select('*').eq('id', user.id).single();
    await logAudit({ actorUserId: updated.id, actorEmail: updated.email, actorRole: updated.role, action: 'user.profile.update', entityType: 'user', entityId: updated.id, ip: req.ip });
    res.json({ user: publicUser(updated) });
  } catch (e) { next(e); }
});
