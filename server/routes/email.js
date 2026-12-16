import express from 'express';
import { supabase, logAudit } from '../db.js';
import { requireAdmin, isSuperAdmin, makeUnsubscribeToken } from '../auth.js';
import {
  BROADCAST_TYPE_KEYS,
  defaultBroadcastSubject,
  getBroadcastTypeMeta,
  getEmailConfigInfo,
  getFrontendBase,
  normalizeBroadcastItems,
  renderEmailActionPage,
  sendBroadcastEmail,
  sendSubscriptionConfirmationEmail,
  sendTestEmail,
  smtpConfigured,
} from '../email.js';

export const emailPublicRouter = express.Router();
export const emailAdminRouter = express.Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SITE_FALLBACK = 'https://kaffiikaanimalfeeds.netlify.app';

function nowIso() { return new Date().toISOString(); }

function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

function isValidEmail(value) {
  return !!value && value.length <= 254 && EMAIL_RE.test(value);
}

function requestBase(req) {
  const env = getFrontendBase();
  if (env) return env;
  const proto = req.headers['x-forwarded-proto'] || req.protocol || 'https';
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  return host ? `${proto}://${host}` : SITE_FALLBACK;
}

function isAdminUser(u) {
  if (!u) return true;
  if (u.role === 'admin' || u.role === 'superadmin') return true;
  if (isSuperAdmin(u)) return true;
  const adminEmail = String(process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  return !!adminEmail && normalizeEmail(u.email) === adminEmail;
}

function isBroadcastableUser(u) {
  if (!u) return false;
  const email = normalizeEmail(u.email);
  return isValidEmail(email) && !!u.verified && u.email_opt_in !== false && !isAdminUser(u);
}

function sendActionPage(res, status, opts) {
  res.status(status).type('html').send(renderEmailActionPage(opts));
}

function validateBroadcastPayload(body = {}) {
  const type = BROADCAST_TYPE_KEYS.includes(body.type) ? body.type : 'announcement';
  const title = String(body.title || '').trim().slice(0, 180);
  const intro = String(body.intro || '').trim().slice(0, 1200);
  const message = String(body.message || '').trim().slice(0, 8000);
  const subjectOverride = String(body.subject || '').trim().slice(0, 200);
  const ctaUrl = String(body.ctaUrl || '').trim().slice(0, 800);
  const ctaLabel = String(body.ctaLabel || '').trim().slice(0, 80);
  const imageUrl = String(body.imageUrl || '').trim().slice(0, 800);
  const items = normalizeBroadcastItems(body.items);

  if (!title) return { error: 'Headline is required.' };
  if (!message && items.length === 0) return { error: 'Add a message or product highlights before sending.' };
  if (ctaUrl && !/^(https?:\/\/|\/)/i.test(ctaUrl)) return { error: 'Button URL must start with http(s):// or /.' };
  if (imageUrl && !/^(https?:\/\/|\/)/i.test(imageUrl)) return { error: 'Image URL must start with http(s):// or /.' };

  const subject = subjectOverride || defaultBroadcastSubject(type, title);
  return { type, title, intro, message, subject, ctaUrl, ctaLabel, imageUrl, items };
}

async function buildRecipientList() {
  const [{ data: usersData }, { data: subsData }] = await Promise.all([
    supabase.from('users').select('*'),
    supabase.from('email_subscribers').select('*'),
  ]);
  const users = usersData || [];
  const subs = subsData || [];
  const userByEmail = new Map(users.map((u) => [normalizeEmail(u.email), u]));
  const recipients = [];

  for (const u of users) {
    const email = normalizeEmail(u.email);
    if (!isBroadcastableUser(u)) continue;
    recipients.push({
      email,
      name: u.name || '',
      source: 'user',
      userId: u.id,
      subscriberId: null,
      unsubscribeToken: u.unsubscribe_token || null,
    });
  }

  for (const s of subs) {
    const email = normalizeEmail(s.email);
    if (!isValidEmail(email)) continue;
    // A registered account always governs delivery preferences for that email.
    if (userByEmail.has(email)) continue;
    if (!s.confirmed || s.opt_in === false) continue;
    recipients.push({
      email,
      name: s.name || '',
      source: 'subscriber',
      userId: null,
      subscriberId: s.id,
      unsubscribeToken: s.unsubscribe_token || null,
    });
  }

  recipients.sort((a, b) => (a.email < b.email ? -1 : a.email > b.email ? 1 : 0));
  return { recipients, users, subs };
}

// ---------------------------------------------------------------------------
// Public: subscribe / confirm / unsubscribe
// ---------------------------------------------------------------------------

emailPublicRouter.post('/subscribe', async (req, res, next) => {
  try {
    const email = normalizeEmail(req.body?.email);
    const name = String(req.body?.name || '').trim().slice(0, 120);
    if (!isValidEmail(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
    if (!smtpConfigured()) {
      return res.status(503).json({ error: 'Email updates are not available yet. Please try again later.' });
    }

    const { data: user } = await supabase.from('users').select('*').eq('email', email).maybeSingle();
    if (user && user.email_opt_in !== false) {
      return res.json({ ok: true, alreadySubscribed: true, message: 'This email is already subscribed to Kaffiika Animal Feeds updates.' });
    }

    const { data: existingSub } = await supabase.from('email_subscribers').select('*').eq('id', email).maybeSingle();
    if (existingSub && existingSub.confirmed && existingSub.opt_in !== false) {
      return res.json({ ok: true, alreadySubscribed: true, message: 'This email is already subscribed to Kaffiika Animal Feeds updates.' });
    }

    const confirmToken = makeUnsubscribeToken();
    const unsubscribeToken = existingSub?.unsubscribe_token || makeUnsubscribeToken();
    const now = nowIso();
    if (existingSub) {
      const { error } = await supabase.from('email_subscribers').update({
        name: name || existingSub.name || null,
        confirmed: false,
        opt_in: true,
        confirm_token: confirmToken,
        unsubscribe_token: unsubscribeToken,
        updated_at: now,
      }).eq('id', email);
      if (error) throw error;
    } else {
      const { error } = await supabase.from('email_subscribers').insert({
        id: email,
        email,
        name: name || null,
        confirmed: false,
        opt_in: true,
        confirm_token: confirmToken,
        unsubscribe_token: unsubscribeToken,
        created_at: now,
        updated_at: now,
      });
      if (error) throw error;
    }

    const confirmUrl = `${requestBase(req)}/api/email/confirm?token=${encodeURIComponent(confirmToken)}`;
    try {
      const send = await sendSubscriptionConfirmationEmail({ to: email, name: name || existingSub?.name || '', confirmUrl });
      if (!send.sent) {
        return res.status(503).json({ error: 'Email service is not available right now. Please try again later.' });
      }
    } catch (e) {
      console.error('[email] Subscription confirmation send failed', { email, error: e?.message || e });
      return res.status(502).json({ error: 'Could not send the confirmation email right now. Please try again shortly.' });
    }

    await logAudit({ actorEmail: email, action: 'email.subscribe.request', entityType: 'subscriber', entityId: email, ip: req.ip });
    res.json({ ok: true, message: 'Please check your inbox and click the confirmation link to subscribe.' });
  } catch (e) { next(e); }
});

emailPublicRouter.get('/confirm', async (req, res, next) => {
  try {
    const token = String(req.query.token || '').trim();
    const base = requestBase(req);
    if (!token) {
      return sendActionPage(res, 400, { ok: false, title: 'Invalid confirmation link', message: 'This confirmation link is missing or invalid.', siteUrl: base });
    }
    const { data: sub, error } = await supabase.from('email_subscribers').select('*').eq('confirm_token', token).maybeSingle();
    if (error) throw error;
    if (!sub) {
      return sendActionPage(res, 400, {
        ok: false,
        title: 'Link expired or already used',
        message: 'This confirmation link is no longer valid. If you already confirmed, you are all set. Otherwise please subscribe again.',
        siteUrl: base,
      });
    }
    const now = nowIso();
    const email = normalizeEmail(sub.email);
    await supabase.from('email_subscribers').update({
      confirmed: true,
      opt_in: true,
      confirm_token: null,
      confirmed_at: now,
      updated_at: now,
    }).eq('id', sub.id);

    const { data: user } = await supabase.from('users').select('*').eq('email', email).maybeSingle();
    if (user) {
      await supabase.from('users').update({
        email_opt_in: true,
        unsubscribe_token: user.unsubscribe_token || sub.unsubscribe_token || makeUnsubscribeToken(),
        updated_at: now,
      }).eq('id', user.id);
    }
    await logAudit({ actorEmail: email, action: 'email.subscribe.confirm', entityType: 'subscriber', entityId: email, ip: req.ip });
    return sendActionPage(res, 200, {
      ok: true,
      title: 'You are subscribed!',
      message: 'Thank you for subscribing to Kaffiika Animal Feeds email updates. You will now receive product news, price updates, blog posts and seasonal announcements.',
      siteUrl: `${base}/media-gallery`,
      ctaLabel: 'Read Latest Updates',
    });
  } catch (e) { next(e); }
});

async function handleUnsubscribe(req, res, next, wantsJson) {
  try {
    const token = String(req.query.token || req.body?.token || '').trim();
    const base = requestBase(req);
    if (!token) {
      if (wantsJson) return res.status(400).json({ error: 'Unsubscribe token is required.' });
      return sendActionPage(res, 400, { ok: false, title: 'Invalid unsubscribe link', message: 'This unsubscribe link is missing or invalid.', siteUrl: base });
    }
    const now = nowIso();

    const { data: sub, error: subErr } = await supabase.from('email_subscribers').select('*').eq('unsubscribe_token', token).maybeSingle();
    if (subErr) throw subErr;
    if (sub) {
      const email = normalizeEmail(sub.email);
      await supabase.from('email_subscribers').update({ opt_in: false, confirmed: false, updated_at: now }).eq('id', sub.id);
      const { data: user } = await supabase.from('users').select('*').eq('email', email).maybeSingle();
      if (user) await supabase.from('users').update({ email_opt_in: false, updated_at: now }).eq('id', user.id);
      await logAudit({ actorEmail: email, action: 'email.unsubscribe', entityType: 'subscriber', entityId: email, ip: req.ip });
      if (wantsJson) return res.json({ ok: true, unsubscribed: true });
      return sendActionPage(res, 200, { ok: true, title: 'You have been unsubscribed', message: 'You will no longer receive Kaffiika Animal Feeds email updates. You can subscribe again at any time from the blog page or your profile.', siteUrl: base });
    }

    const { data: user, error: userErr } = await supabase.from('users').select('*').eq('unsubscribe_token', token).maybeSingle();
    if (userErr) throw userErr;
    if (user) {
      await supabase.from('users').update({ email_opt_in: false, updated_at: now }).eq('id', user.id);
      await supabase.from('email_subscribers').update({ opt_in: false, confirmed: false, updated_at: now }).eq('id', normalizeEmail(user.email));
      await logAudit({ actorUserId: user.id, actorEmail: user.email, actorRole: user.role, action: 'email.unsubscribe', entityType: 'user', entityId: user.id, ip: req.ip });
      if (wantsJson) return res.json({ ok: true, unsubscribed: true });
      return sendActionPage(res, 200, { ok: true, title: 'You have been unsubscribed', message: 'You will no longer receive Kaffiika Animal Feeds email updates. You can subscribe again at any time from the blog page or your profile.', siteUrl: base });
    }

    if (wantsJson) return res.status(400).json({ error: 'This unsubscribe link is invalid or has expired.' });
    return sendActionPage(res, 400, { ok: false, title: 'Invalid unsubscribe link', message: 'This unsubscribe link is invalid or has expired.', siteUrl: base });
  } catch (e) { next(e); }
}

emailPublicRouter.get('/unsubscribe', (req, res, next) => handleUnsubscribe(req, res, next, false));
emailPublicRouter.post('/unsubscribe', (req, res, next) => handleUnsubscribe(req, res, next, true));

// ---------------------------------------------------------------------------
// Admin: overview / test / broadcast (batched)
// ---------------------------------------------------------------------------

emailAdminRouter.use(requireAdmin);

emailAdminRouter.get('/overview', async (_req, res, next) => {
  try {
    const { recipients, users, subs } = await buildRecipientList();
    const recentSubscribers = (subs || [])
      .slice()
      .sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))
      .slice(0, 10)
      .map((s) => ({
        email: s.email,
        name: s.name || '',
        confirmed: !!s.confirmed,
        optIn: s.opt_in !== false,
        createdAt: s.created_at,
        confirmedAt: s.confirmed_at || null,
      }));

    const { data: logsData } = await supabase.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(250);
    const recentActivity = (logsData || [])
      .filter((l) => String(l.action || '').startsWith('email.'))
      .slice(0, 20)
      .map((l) => ({
        id: l.id,
        action: l.action,
        actorEmail: l.actor_email || null,
        entityType: l.entity_type || null,
        entityId: l.entity_id || null,
        details: l.details_json ?? null,
        createdAt: l.created_at,
      }));

    const pendingSubscribers = (subs || []).filter((s) => !s.confirmed && s.opt_in !== false).length;
    const totalUsers = (users || []).length;
    res.json({
      config: getEmailConfigInfo(),
      audience: {
        registered: recipients.filter((r) => r.source === 'user').length,
        subscribers: recipients.filter((r) => r.source === 'subscriber').length,
        total: recipients.length,
        totalUsers,
        pendingSubscribers,
      },
      recentSubscribers,
      recentActivity,
    });
  } catch (e) { next(e); }
});

emailAdminRouter.post('/test', async (req, res, next) => {
  try {
    const to = normalizeEmail(req.body?.to);
    if (!isValidEmail(to)) return res.status(400).json({ error: 'Enter a valid test email address.' });
    if (!smtpConfigured()) return res.status(503).json({ error: 'Email is not configured on the server. Add SMTP_HOST, SMTP_USER and SMTP_PASS, then redeploy.' });
    try {
      const result = await sendTestEmail({ to, name: req.user.name || 'Kaffiika Admin' });
      if (!result.sent) return res.status(400).json({ error: `Test email was not sent (${result.reason || 'unknown reason'}).` });
    } catch (e) {
      console.error('[email] Test email failed', { to, error: e?.message || e });
      return res.status(502).json({ error: `Could not send test email: ${e?.message || 'SMTP error'}` });
    }
    await logAudit({ actorUserId: req.user.id, actorEmail: req.user.email, actorRole: req.user.role, action: 'email.test.send', entityType: 'email', entityId: to, details: { to }, ip: req.ip });
    res.json({ ok: true, sent: true, to });
  } catch (e) { next(e); }
});

emailAdminRouter.post('/broadcast', async (req, res, next) => {
  try {
    if (!smtpConfigured()) return res.status(503).json({ error: 'Email is not configured on the server. Add SMTP_HOST, SMTP_USER and SMTP_PASS, then redeploy.' });
    const payload = validateBroadcastPayload(req.body || {});
    if (payload.error) return res.status(400).json({ error: payload.error });
    const meta = getBroadcastTypeMeta(payload.type);
    const base = requestBase(req);

    const testTo = normalizeEmail(req.body?.testTo);
    if (testTo) {
      if (!isValidEmail(testTo)) return res.status(400).json({ error: 'Enter a valid test email address.' });
      try {
        const result = await sendBroadcastEmail({
          to: testTo,
          name: req.user.name || 'Kaffiika Admin',
          unsubscribeUrl: '',
          type: payload.type,
          subject: payload.subject.startsWith('[TEST]') ? payload.subject : `[TEST] ${payload.subject}`,
          title: payload.title,
          intro: payload.intro,
          message: payload.message,
          items: payload.items,
          ctaUrl: payload.ctaUrl || meta.defaultCtaUrl,
          ctaLabel: payload.ctaLabel || meta.defaultCta,
          imageUrl: payload.imageUrl,
          isTest: true,
        });
        if (!result.sent) return res.status(400).json({ error: `Test email was not sent (${result.reason || 'unknown reason'}).` });
      } catch (e) {
        console.error('[email] Broadcast test failed', { to: testTo, error: e?.message || e });
        return res.status(502).json({ error: `Could not send test email: ${e?.message || 'SMTP error'}` });
      }
      await logAudit({ actorUserId: req.user.id, actorEmail: req.user.email, actorRole: req.user.role, action: 'email.broadcast.test', entityType: 'email', entityId: payload.type, details: { to: testTo, subject: payload.subject, title: payload.title }, ip: req.ip });
      return res.json({ ok: true, test: true, sent: 1, to: testTo, subject: `[TEST] ${payload.subject}` });
    }

    const { recipients } = await buildRecipientList();
    const cursor = String(req.body?.cursor || '');
    const after = cursor ? recipients.filter((r) => r.email > cursor) : recipients;
    const batchSize = Math.min(10, Math.max(1, Number(req.body?.batchSize) || 5));
    const batch = after.slice(0, batchSize);
    if (!batch.length) {
      return res.json({
        ok: true,
        type: payload.type,
        subject: payload.subject,
        audienceTotal: recipients.length,
        batch: { attempted: 0, sent: 0, failed: 0, failures: [], nextCursor: cursor || null, remaining: 0, done: true },
      });
    }

    let sent = 0;
    const failures = [];
    for (const recipient of batch) {
      let token = recipient.unsubscribeToken;
      try {
        if (!token) {
          token = makeUnsubscribeToken();
          if (recipient.source === 'user') {
            await supabase.from('users').update({ unsubscribe_token: token, updated_at: nowIso() }).eq('id', recipient.userId);
          } else {
            await supabase.from('email_subscribers').update({ unsubscribe_token: token, updated_at: nowIso() }).eq('id', recipient.subscriberId);
          }
        }
        const unsubscribeUrl = `${base}/api/email/unsubscribe?token=${encodeURIComponent(token)}`;
        const result = await sendBroadcastEmail({
          to: recipient.email,
          name: recipient.name,
          unsubscribeUrl,
          type: payload.type,
          subject: payload.subject,
          title: payload.title,
          intro: payload.intro,
          message: payload.message,
          items: payload.items,
          ctaUrl: payload.ctaUrl || meta.defaultCtaUrl,
          ctaLabel: payload.ctaLabel || meta.defaultCta,
          imageUrl: payload.imageUrl,
        });
        if (result.sent) {
          sent += 1;
          try {
            if (recipient.source === 'user') {
              await supabase.from('users').update({ last_email_sent_at: nowIso() }).eq('id', recipient.userId);
            } else {
              await supabase.from('email_subscribers').update({ last_email_sent_at: nowIso() }).eq('id', recipient.subscriberId);
            }
          } catch {}
        } else {
          failures.push({ email: recipient.email, reason: result.reason || 'not-sent' });
        }
      } catch (e) {
        console.error('[email] Broadcast recipient failed', { email: recipient.email, error: e?.message || e });
        failures.push({ email: recipient.email, error: e?.message || String(e) });
      }
    }

    const attempted = batch.length;
    const remaining = Math.max(0, after.length - attempted);
    const nextCursor = batch[attempted - 1].email;
    const done = remaining === 0;
    await logAudit({
      actorUserId: req.user.id,
      actorEmail: req.user.email,
      actorRole: req.user.role,
      action: 'email.broadcast.batch',
      entityType: 'email',
      entityId: payload.type,
      details: {
        type: payload.type,
        subject: payload.subject,
        title: payload.title,
        audienceTotal: recipients.length,
        attempted,
        sent,
        failed: failures.length,
        remaining,
        cursorFrom: cursor || null,
        cursorTo: nextCursor,
        failures: failures.slice(0, 10),
      },
      ip: req.ip,
    });

    res.json({
      ok: true,
      type: payload.type,
      subject: payload.subject,
      audienceTotal: recipients.length,
      batch: { attempted, sent, failed: failures.length, failures, nextCursor, remaining, done },
    });
  } catch (e) { next(e); }
});
