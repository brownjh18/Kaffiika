import nodemailer from 'nodemailer';
import { supabase } from './db.js';

const COMPANY_NAME = 'Kaffiika Animal Feeds';
const COMPANY_EMAIL_FALLBACK = 'kaffiikanimalfeeds@gmail.com';
const COMPANY_PHONE = '+256 755 247149';
const COMPANY_ADDRESS = 'Kaffiika Animal Feeds Headoffice Mengo, Sentema Road, Kampala, Uganda';
const FRONTEND_FALLBACK = 'https://kaffiikaanimalfeeds.netlify.app';

export function isProductionRuntime() {
  return (
    process.env.NODE_ENV === 'production' ||
    process.env.NETLIFY === 'true' ||
    !!process.env.AWS_LAMBDA_FUNCTION_NAME
  );
}

export function smtpConfigured() {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

export function getFrontendBase() {
  const raw = process.env.FRONTEND_URL || process.env.PUBLIC_SITE_URL || process.env.CORS_ORIGIN?.split(',')[0]?.trim() || '';
  return String(raw).trim().replace(/\/$/, '');
}

export function getEmailConfigInfo() {
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = String(process.env.SMTP_SECURE || '').toLowerCase() === 'true' || port === 465;
  return {
    configured: smtpConfigured(),
    host: process.env.SMTP_HOST || null,
    port,
    secure,
    user: process.env.SMTP_USER || null,
    from: process.env.SMTP_FROM || process.env.SMTP_USER || COMPANY_EMAIL_FALLBACK,
    replyTo: process.env.SMTP_REPLY_TO || process.env.SMTP_USER || COMPANY_EMAIL_FALLBACK,
    frontendUrl: getFrontendBase() || null,
    production: isProductionRuntime(),
  };
}

let transporter = null;
let transporterKey = '';

function getTransporter() {
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = String(process.env.SMTP_SECURE || '').toLowerCase() === 'true' || port === 465;
  const key = [process.env.SMTP_HOST || '', port, secure, process.env.SMTP_USER || '', process.env.SMTP_PASS || ''].join('|');
  if (transporter && transporterKey === key) return transporter;
  if (transporter && typeof transporter.close === 'function') {
    try { transporter.close(); } catch {}
  }
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  transporterKey = key;
  return transporter;
}

function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtUgx(n) {
  return `UGX ${Number(n || 0).toLocaleString('en-UG')}`;
}

function absoluteUrl(src) {
  const v = String(src || '').trim();
  if (!v) return '';
  if (/^(https?:|mailto:|tel:|data:)/i.test(v)) return v;
  const base = getFrontendBase() || FRONTEND_FALLBACK;
  return `${base}${v.startsWith('/') ? '' : '/'}${v}`;
}

function paragraphs(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `<p style="margin:0 0 12px;font-size:14px;line-height:1.65;color:#334155;">${esc(line)}</p>`)
    .join('');
}

async function sendMail({ to, subject, html, text, headers = {} }) {
  const recipient = String(to || '').trim();
  if (!recipient) return { sent: false, reason: 'no-recipient' };
  if (!smtpConfigured()) {
    console.warn('[email] SMTP not configured; skipping email', { to: recipient, subject });
    return { sent: false, reason: 'smtp-not-configured' };
  }
  const cfg = getEmailConfigInfo();
  await getTransporter().sendMail({
    from: cfg.from,
    replyTo: cfg.replyTo,
    to: recipient,
    subject,
    text,
    html,
    headers,
  });
  return { sent: true };
}

function renderEmailLayout({ badge, badgeColor = '#065AA7', title, preheader, bodyHtml, footerExtraHtml = '' }) {
  return `
  <div style="margin:0;padding:24px 12px;background:#F4F7FB;font-family:Arial,Helvetica,sans-serif;color:#0A1E3C;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader || title || COMPANY_NAME)}</div>
    <div style="max-width:680px;margin:0 auto;background:#ffffff;border:1px solid #dbe7f3;border-radius:16px;overflow:hidden;">
      <div style="padding:24px;background:linear-gradient(135deg,#061A36,#065AA7);color:#ffffff;">
        <div style="font-size:22px;font-weight:800;letter-spacing:-0.01em;">${esc(COMPANY_NAME)}</div>
        <div style="display:inline-block;margin-top:8px;padding:4px 10px;border-radius:999px;background:${esc(badgeColor)};color:#ffffff;font-size:11px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;">${esc(badge)}</div>
      </div>
      <div style="padding:24px;">
        ${title ? `<h1 style="margin:0 0 14px;font-size:21px;line-height:1.3;color:#0A1E3C;">${esc(title)}</h1>` : ''}
        ${bodyHtml || ''}
        <div style="margin-top:22px;padding-top:16px;border-top:1px solid #e5edf5;font-size:12px;color:#64748b;line-height:1.7;">
          <div><strong>${esc(COMPANY_NAME)}</strong></div>
          <div>${esc(COMPANY_ADDRESS)}</div>
          <div>Tel: ${esc(COMPANY_PHONE)} | Email: ${esc(COMPANY_EMAIL_FALLBACK)}</div>
          ${footerExtraHtml || ''}
        </div>
      </div>
    </div>
  </div>`;
}

function ctaButton(url, label) {
  if (!url) return '';
  return `
    <div style="margin:22px 0 4px;">
      <a href="${esc(absoluteUrl(url))}" style="display:inline-block;padding:12px 20px;border-radius:12px;background:#065AA7;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;">${esc(label || 'Learn more')}</a>
    </div>`;
}

// ---------------------------------------------------------------------------
// Verification + subscription emails
// ---------------------------------------------------------------------------

export async function sendVerificationCodeEmail({ to, name, code, expiresMinutes = 15 }) {
  const recipient = String(to || '').trim();
  if (!recipient) return { sent: false, reason: 'no-recipient' };
  const bodyHtml = `
    <p style="margin:0 0 12px;font-size:14px;color:#334155;">Hello ${esc(name || 'there')},</p>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#334155;">Use the verification code below to confirm your email address and activate your Kaffiika Animal Feeds account.</p>
    <div style="margin:0 0 18px;padding:18px 16px;background:#F4F7FB;border:1px solid #dbe7f3;border-radius:12px;text-align:center;">
      <div style="font-size:12px;font-weight:700;color:#475569;text-transform:uppercase;letter-spacing:.08em;margin-bottom:8px;">Your verification code</div>
      <div style="font-size:34px;line-height:1.1;font-weight:800;letter-spacing:0.28em;color:#065AA7;font-family:Consolas,Menlo,monospace;">${esc(code)}</div>
    </div>
    <p style="margin:0 0 12px;font-size:14px;line-height:1.65;color:#334155;">This code expires in <strong>${esc(expiresMinutes)} minutes</strong>. Do not share it with anyone.</p>
    <p style="margin:0 0 12px;font-size:13px;line-height:1.65;color:#64748b;">If you did not request this code, you can safely ignore this email.</p>`;

  const html = renderEmailLayout({
    badge: 'Email Verification',
    badgeColor: '#065AA7',
    title: 'Verify your email address',
    preheader: `Your Kaffiika Animal Feeds verification code is ${code}`,
    bodyHtml,
  });

  const text = [
    `${COMPANY_NAME} - Verify your email`,
    '',
    `Hello ${name || 'there'},`,
    'Use the verification code below to confirm your email address:',
    '',
    `    ${code}`,
    '',
    `This code expires in ${expiresMinutes} minutes. Do not share it with anyone.`,
    'If you did not request this code, you can safely ignore this email.',
    '',
    COMPANY_NAME,
    COMPANY_ADDRESS,
    `Tel: ${COMPANY_PHONE} | Email: ${COMPANY_EMAIL_FALLBACK}`,
  ].join('\n');

  return sendMail({
    to: recipient,
    subject: `${COMPANY_NAME} verification code: ${code}`,
    html,
    text,
  });
}

export async function safeSendVerificationCodeEmail(args) {
  try {
    return await sendVerificationCodeEmail(args);
  } catch (e) {
    console.error('[email] Failed to send verification code email', { to: args?.to, error: e?.message || e });
    return { sent: false, reason: 'error', error: e?.message || String(e) };
  }
}

export async function sendSubscriptionConfirmationEmail({ to, name, confirmUrl }) {
  const recipient = String(to || '').trim();
  if (!recipient) return { sent: false, reason: 'no-recipient' };
  const bodyHtml = `
    <p style="margin:0 0 12px;font-size:14px;color:#334155;">Hello ${esc(name || 'there')},</p>
    <p style="margin:0 0 14px;font-size:14px;line-height:1.65;color:#334155;">Please confirm that you would like to receive product updates, price updates, blog news and seasonal announcements from Kaffiika Animal Feeds.</p>
    ${ctaButton(confirmUrl, 'Confirm My Subscription')}
    <p style="margin:16px 0 0;font-size:12px;line-height:1.65;color:#64748b;">If the button does not work, copy and paste this link into your browser:<br/><span style="word-break:break-all;color:#065AA7;">${esc(confirmUrl)}</span></p>
    <p style="margin:12px 0 0;font-size:13px;line-height:1.65;color:#64748b;">If you did not request this, you can safely ignore this email and you will not be subscribed.</p>`;

  const html = renderEmailLayout({
    badge: 'Email Updates',
    badgeColor: '#065AA7',
    title: 'Confirm your Kaffiika email updates',
    preheader: 'Confirm your subscription to Kaffiika Animal Feeds updates',
    bodyHtml,
  });

  const text = [
    `${COMPANY_NAME} - Confirm your email updates`,
    '',
    `Hello ${name || 'there'},`,
    'Please confirm that you would like to receive updates from Kaffiika Animal Feeds:',
    confirmUrl,
    '',
    'If you did not request this, you can safely ignore this email.',
  ].join('\n');

  return sendMail({
    to: recipient,
    subject: `Confirm your ${COMPANY_NAME} email updates`,
    html,
    text,
  });
}

export function renderEmailActionPage({ title, message, ok = true, siteUrl, ctaLabel = 'Back to Kaffiika Animal Feeds' }) {
  const link = siteUrl || getFrontendBase() || FRONTEND_FALLBACK;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${esc(title)} - ${esc(COMPANY_NAME)}</title>
</head>
<body style="margin:0;padding:32px 16px;background:#F4F7FB;font-family:Arial,Helvetica,sans-serif;color:#0A1E3C;">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #dbe7f3;border-radius:18px;overflow:hidden;">
    <div style="padding:22px 24px;background:linear-gradient(135deg,#061A36,#065AA7);color:#ffffff;">
      <div style="font-size:20px;font-weight:800;">${esc(COMPANY_NAME)}</div>
    </div>
    <div style="padding:26px 24px;">
      <div style="display:inline-block;margin-bottom:12px;padding:5px 10px;border-radius:999px;background:${ok ? '#dcfce7' : '#fee2e2'};color:${ok ? '#166534' : '#991b1b'};font-size:12px;font-weight:700;">${ok ? 'Confirmed' : 'Not completed'}</div>
      <h1 style="margin:0 0 10px;font-size:20px;line-height:1.3;">${esc(title)}</h1>
      <p style="margin:0 0 20px;font-size:14px;line-height:1.65;color:#475569;">${esc(message)}</p>
      <a href="${esc(link)}" style="display:inline-block;padding:12px 20px;border-radius:12px;background:#065AA7;color:#ffffff;text-decoration:none;font-size:14px;font-weight:700;">${esc(ctaLabel)}</a>
    </div>
  </div>
</body>
</html>`;
}

// ---------------------------------------------------------------------------
// Order / transaction / status emails
// ---------------------------------------------------------------------------

async function getProductImageMap() {
  try {
    const { data, error } = await supabase.from('products').select('data');
    if (error) throw error;
    const map = new Map();
    for (const row of data || []) {
      const p = row.data || {};
      if (p.id !== undefined) map.set(String(p.id), p.imageUrl || '');
      if (p.code) map.set(String(p.code), p.imageUrl || '');
    }
    return map;
  } catch {
    return new Map();
  }
}

function statusColor(status) {
  const s = String(status || '').toLowerCase();
  if (['completed', 'paid', 'refunded', 'approved'].includes(s)) return '#16a34a';
  if (['failed', 'cancelled', 'rejected'].includes(s)) return '#dc2626';
  if (['processing', 'dispatched', 'pending', 'requested'].includes(s)) return '#065AA7';
  return '#334155';
}

function dispatchLabel(method) {
  if (method === 'motorcycle') return 'Motorcycle Delivery';
  if (method === 'batch_vehicle') return 'Batch Delivery by Vehicle';
  if (method === 'pickup') return 'Pickup';
  return method || '-';
}

function orderEmailCopy(order, type) {
  const ref = order.reference || order.id;
  const name = order.customerName || 'Customer';
  const payment = String(order.paymentStatus || 'unpaid').toLowerCase();
  if (type === 'created') {
    return {
      badge: 'Order Received',
      badgeColor: '#065AA7',
      title: `We have received your order ${ref}`,
      intro: payment === 'pending'
        ? `Thank you, ${name}. Your order ${ref} has been received and is awaiting payment confirmation.`
        : `Thank you, ${name}. Your order ${ref} has been received and our team will follow up with you shortly.`,
      subject: `${COMPANY_NAME} - Order ${ref} received`,
    };
  }
  if (type === 'payment') {
    if (payment === 'completed') {
      return {
        badge: 'Transaction Update',
        badgeColor: '#16a34a',
        title: `Payment received for order ${ref}`,
        intro: `We have received your payment for order ${ref}. Your order is now being processed.`,
        subject: `${COMPANY_NAME} - Payment received for order ${ref}`,
      };
    }
    if (payment === 'failed') {
      return {
        badge: 'Transaction Update',
        badgeColor: '#dc2626',
        title: `Payment failed for order ${ref}`,
        intro: `Your payment attempt for order ${ref} was not successful. You can retry payment from your account or contact us for assistance.`,
        subject: `${COMPANY_NAME} - Payment failed for order ${ref}`,
      };
    }
    return {
      badge: 'Transaction Update',
      badgeColor: '#065AA7',
      title: `Payment pending for order ${ref}`,
      intro: `The payment status for order ${ref} is currently pending.`,
      subject: `${COMPANY_NAME} - Payment pending for order ${ref}`,
    };
  }
  if (type === 'refund') {
    return {
      badge: 'Refund Update',
      badgeColor: order.refundStatus === 'Refunded' || order.refundStatus === 'Approved' ? '#16a34a' : order.refundStatus === 'Rejected' ? '#dc2626' : '#065AA7',
      title: `Refund update for order ${ref}`,
      intro: `There is an update on the refund for order ${ref}.`,
      subject: `${COMPANY_NAME} - Refund ${order.refundStatus || 'update'} for order ${ref}`,
    };
  }
  if (type === 'delivery') {
    return {
      badge: 'Delivery Update',
      badgeColor: '#065AA7',
      title: `Delivery update for order ${ref}`,
      intro: `There is a delivery update for order ${ref}.`,
      subject: `${COMPANY_NAME} - Delivery update for order ${ref}`,
    };
  }
  if (type === 'status') {
    return {
      badge: 'Order Status Update',
      badgeColor: statusColor(order.status),
      title: `Order ${ref} is now ${order.status || 'updated'}`,
      intro: `The status of your order ${ref} has been updated.`,
      subject: `${COMPANY_NAME} - Order ${ref}: ${order.status || 'Update'}`,
    };
  }
  return {
    badge: 'Order Update',
    badgeColor: '#065AA7',
    title: `Update for order ${ref}`,
    intro: `There is an update for your order ${ref}.`,
    subject: `${COMPANY_NAME} - Order ${ref} update`,
  };
}

function buildOrderChanges(order, opts = {}) {
  const changed = [];
  if (opts.previousStatus && opts.previousStatus !== order.status) {
    changed.push(`Order status: ${opts.previousStatus} → ${order.status}`);
  }
  if (opts.previousPaymentStatus && opts.previousPaymentStatus !== order.paymentStatus) {
    changed.push(`Payment status: ${opts.previousPaymentStatus} → ${order.paymentStatus}`);
  }
  if (opts.previousRefundStatus && opts.previousRefundStatus !== (order.refundStatus || 'None')) {
    changed.push(`Refund status: ${opts.previousRefundStatus} → ${order.refundStatus || 'None'}`);
  }
  if (opts.previousDeliveryFeeStatus !== undefined && (opts.previousDeliveryFeeStatus || 'unpaid') !== (order.deliveryFeeStatus || 'unpaid')) {
    changed.push(`Delivery fee status: ${opts.previousDeliveryFeeStatus || 'unpaid'} → ${order.deliveryFeeStatus || 'unpaid'}`);
  }
  if (opts.previousDeliveryFeeUgx !== undefined && Number(opts.previousDeliveryFeeUgx || 0) !== Number(order.deliveryFeeUgx || 0)) {
    changed.push(`Delivery fee: ${fmtUgx(opts.previousDeliveryFeeUgx)} → ${fmtUgx(order.deliveryFeeUgx)}`);
  }
  if (Array.isArray(opts.extraChanges)) {
    for (const line of opts.extraChanges) {
      if (String(line || '').trim()) changed.push(String(line).trim());
    }
  }
  if (!changed.length) {
    const type = opts.type || 'order_update';
    if (type === 'status') changed.push(`Order status: ${order.status || '-'}`);
    else if (type === 'payment') changed.push(`Payment status: ${String(order.paymentStatus || 'unpaid').toUpperCase()}`);
    else if (type === 'refund') changed.push(`Refund status: ${order.refundStatus || 'None'}`);
    else if (type === 'delivery') changed.push(`Order status: ${order.status || '-'}`);
    else if (type === 'created') changed.push(`Order status: ${order.status || 'Pending'}`);
  }
  return changed;
}

export async function sendOrderUpdateEmail(order, opts = {}) {
  const to = String(order?.customerEmail || '').trim();
  if (!to) return { sent: false, reason: 'no-customer-email' };

  const type = opts.type || 'order_update';
  const copy = orderEmailCopy(order, type);
  const changed = buildOrderChanges(order, { ...opts, type });
  const imageMap = await getProductImageMap();
  const items = Array.isArray(order.items) ? order.items : [];
  const rows = items.map((item) => {
    const img = absoluteUrl(imageMap.get(String(item.productId)) || imageMap.get(String(item.productCode)) || '');
    const lineTotal = (Number(item.quantity) || 0) * (Number(item.unitPriceUgx) || 0);
    return `
      <tr>
        <td style="padding:12px;border-bottom:1px solid #e5edf5;vertical-align:top;width:88px;">
          ${img ? `<img src="${esc(img)}" alt="${esc(item.productName || 'Product')}" width="72" height="72" style="display:block;width:72px;height:72px;object-fit:cover;border-radius:10px;border:1px solid #dbe7f3;background:#f4f7fb;" />` : `<div style="width:72px;height:72px;border-radius:10px;background:#e6eff8;border:1px solid #dbe7f3;"></div>`}
        </td>
        <td style="padding:12px;border-bottom:1px solid #e5edf5;vertical-align:top;">
          <div style="font-weight:700;color:#0A1E3C;font-size:14px;">${esc(item.productName || 'Product')}</div>
          <div style="color:#475569;font-size:12px;margin-top:4px;">Code: ${esc(item.productCode || '-')} • ${esc(item.units || '')}</div>
          <div style="color:#475569;font-size:12px;margin-top:2px;">Qty: ${Number(item.quantity) || 0} × ${esc(fmtUgx(item.unitPriceUgx))}</div>
        </td>
        <td style="padding:12px;border-bottom:1px solid #e5edf5;vertical-align:top;text-align:right;font-weight:700;color:#065AA7;font-size:13px;white-space:nowrap;">${esc(fmtUgx(lineTotal))}</td>
      </tr>`;
  }).join('');

  const ref = order.reference || order.id;
  const deliveryFee = Number(order.deliveryFeeUgx) || 0;
  const refundLine = order.refundStatus && order.refundStatus !== 'None'
    ? `<br/>Refund: <strong>${esc(order.refundStatus)}</strong> — ${esc(fmtUgx(order.refundAmountUgx ?? order.totalAmountUgx))}${order.refundReason ? `<br/>Refund note: ${esc(order.refundReason)}` : ''}`
    : '';

  const bodyHtml = `
    <p style="margin:0 0 12px;font-size:14px;color:#334155;">Hello ${esc(order.customerName || 'Customer')},</p>
    <p style="margin:0 0 16px;font-size:14px;line-height:1.65;color:#334155;">${esc(copy.intro)}</p>

    <div style="margin:0 0 20px;padding:14px 16px;background:#F4F7FB;border:1px solid #dbe7f3;border-radius:12px;">
      <div style="font-size:12px;font-weight:700;color:#475569;text-transform:uppercase;letter-spacing:.04em;margin-bottom:8px;">What changed</div>
      ${changed.map((c) => `<div style="font-size:14px;color:#0A1E3C;margin:4px 0;">• ${esc(c)}</div>`).join('')}
      <div style="margin-top:10px;font-size:13px;color:#334155;">
        Current order status: <span style="font-weight:700;color:${statusColor(order.status)};">${esc(order.status || '-')}</span><br/>
        Current payment status: <span style="font-weight:700;color:${statusColor(order.paymentStatus || 'unpaid')};">${esc(String(order.paymentStatus || 'unpaid').toUpperCase())}</span>
      </div>
    </div>

    <div style="margin:0 0 20px;">
      <div style="font-size:12px;font-weight:700;color:#475569;text-transform:uppercase;letter-spacing:.04em;margin-bottom:8px;">Order summary</div>
      <div style="font-size:13px;color:#334155;line-height:1.7;">
        Reference: <strong>${esc(ref)}</strong><br/>
        Branch: ${esc(order.branchName || '-')}<br/>
        Delivery: ${esc(dispatchLabel(order.dispatchMethod) !== '-' ? dispatchLabel(order.dispatchMethod) : (order.deliveryMode || '-'))}${order.deliveryPersonnelContact ? `<br/>Delivery contact: ${esc(order.deliveryPersonnelContact)}` : ''}<br/>
        Total: <strong>${esc(fmtUgx(order.totalAmountUgx))}</strong>${deliveryFee > 0 ? `<br/>Delivery fee: ${esc(fmtUgx(deliveryFee))} (${esc(order.deliveryFeeStatus || 'unpaid')})` : ''}${refundLine}
      </div>
    </div>

    <div style="margin:0 0 8px;font-size:12px;font-weight:700;color:#475569;text-transform:uppercase;letter-spacing:.04em;">Ordered products</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #dbe7f3;border-radius:12px;overflow:hidden;">
      <tbody>${rows || `<tr><td style="padding:14px;color:#475569;font-size:13px;">No items found.</td></tr>`}</tbody>
    </table>`;

  const html = renderEmailLayout({
    badge: copy.badge,
    badgeColor: copy.badgeColor,
    title: copy.title,
    preheader: changed.join(' | ') || copy.subject,
    bodyHtml,
  });

  const text = [
    `${COMPANY_NAME} - ${copy.badge}`,
    copy.title,
    '',
    `Hello ${order.customerName || 'Customer'},`,
    copy.intro,
    '',
    'What changed:',
    ...changed.map((c) => `- ${c}`),
    '',
    `Order status: ${order.status || '-'}`,
    `Payment status: ${String(order.paymentStatus || 'unpaid').toUpperCase()}`,
    `Reference: ${ref}`,
    `Branch: ${order.branchName || '-'}`,
    `Delivery: ${dispatchLabel(order.dispatchMethod)}`,
    `Total: ${fmtUgx(order.totalAmountUgx)}`,
    ...(deliveryFee > 0 ? [`Delivery fee: ${fmtUgx(deliveryFee)} (${order.deliveryFeeStatus || 'unpaid'})`] : []),
    ...(order.refundStatus && order.refundStatus !== 'None' ? [`Refund: ${order.refundStatus} - ${fmtUgx(order.refundAmountUgx ?? order.totalAmountUgx)}`] : []),
    '',
    'Items:',
    ...items.map((i) => `- ${i.quantity}x ${i.productName} (${i.productCode}) - ${fmtUgx((Number(i.quantity) || 0) * (Number(i.unitPriceUgx) || 0))}`),
    '',
    COMPANY_NAME,
    COMPANY_ADDRESS,
    `Tel: ${COMPANY_PHONE} | Email: ${COMPANY_EMAIL_FALLBACK}`,
  ].join('\n');

  try {
    return await sendMail({ to, subject: copy.subject, html, text });
  } catch (e) {
    console.error('[email] Failed to send order update email', { orderId: order?.id, to, type, error: e?.message || e });
    return { sent: false, reason: 'error', error: e?.message || String(e) };
  }
}

export async function safeSendOrderUpdateEmail(order, opts) {
  try {
    return await sendOrderUpdateEmail(order, opts);
  } catch (e) {
    console.error('[email] Failed to send order update email', { orderId: order?.id, to: order?.customerEmail, error: e?.message || e });
    return { sent: false, reason: 'error', error: e?.message || String(e) };
  }
}

// ---------------------------------------------------------------------------
// Admin broadcasts (product / price / blog / general updates)
// ---------------------------------------------------------------------------

export const BROADCAST_TYPES = {
  product_update: { label: 'Product Update', subjectPrefix: 'Product Update', defaultCta: 'View Products', defaultCtaUrl: '/products', badgeColor: '#065AA7' },
  price_update: { label: 'Price Update', subjectPrefix: 'Price Update', defaultCta: 'View Price List', defaultCtaUrl: '/products', badgeColor: '#B45309' },
  blog_update: { label: 'Blog Update', subjectPrefix: 'Blog Update', defaultCta: 'Read More', defaultCtaUrl: '/media-gallery', badgeColor: '#065AA7' },
  announcement: { label: 'General Announcement', subjectPrefix: 'Kaffiika Update', defaultCta: 'Visit Our Website', defaultCtaUrl: '/', badgeColor: '#065AA7' },
};

export const BROADCAST_TYPE_KEYS = Object.keys(BROADCAST_TYPES);

export function getBroadcastTypeMeta(type) {
  return BROADCAST_TYPES[type] || BROADCAST_TYPES.announcement;
}

export function defaultBroadcastSubject(type, title) {
  const meta = getBroadcastTypeMeta(type);
  const t = String(title || '').trim();
  return t ? `${meta.subjectPrefix}: ${t}` : `${COMPANY_NAME} ${meta.subjectPrefix}`;
}

export function normalizeBroadcastItems(items) {
  if (!Array.isArray(items)) return [];
  return items
    .slice(0, 60)
    .map((raw) => {
      const item = raw && typeof raw === 'object' ? raw : {};
      const title = String(item.title || '').trim().slice(0, 180);
      if (!title) return null;
      return {
        title,
        subtitle: String(item.subtitle || '').trim().slice(0, 180),
        meta: String(item.meta || '').trim().slice(0, 160),
        price: item.price === undefined || item.price === null || item.price === '' ? '' : item.price,
        imageUrl: String(item.imageUrl || '').trim().slice(0, 800),
        url: String(item.url || '').trim().slice(0, 800),
      };
    })
    .filter(Boolean);
}

function renderBroadcastItems(items) {
  return items.map((item) => {
    const img = absoluteUrl(item.imageUrl || '');
    const price = item.price !== '' && item.price !== undefined && item.price !== null
      ? (typeof item.price === 'number' ? fmtUgx(item.price) : esc(String(item.price)))
      : '';
    const titleHtml = item.url
      ? `<a href="${esc(absoluteUrl(item.url))}" style="color:#065AA7;text-decoration:none;">${esc(item.title)}</a>`
      : esc(item.title);
    return `
      <tr>
        ${img ? `<td style="padding:10px 12px;border-bottom:1px solid #e5edf5;width:76px;vertical-align:top;"><img src="${esc(img)}" alt="${esc(item.title)}" width="64" height="64" style="display:block;width:64px;height:64px;object-fit:cover;border-radius:10px;border:1px solid #dbe7f3;background:#f4f7fb;" /></td>` : ''}
        <td style="padding:10px 12px;border-bottom:1px solid #e5edf5;vertical-align:top;">
          <div style="font-size:14px;font-weight:700;color:#0A1E3C;">${titleHtml}</div>
          ${item.subtitle ? `<div style="font-size:12px;color:#475569;margin-top:3px;">${esc(item.subtitle)}</div>` : ''}
          ${item.meta ? `<div style="font-size:12px;color:#64748b;margin-top:2px;">${esc(item.meta)}</div>` : ''}
        </td>
        ${price ? `<td style="padding:10px 12px;border-bottom:1px solid #e5edf5;text-align:right;vertical-align:top;white-space:nowrap;font-size:13px;font-weight:700;color:#065AA7;">${price}</td>` : ''}
      </tr>`;
  }).join('');
}

export async function sendBroadcastEmail({
  to,
  name,
  unsubscribeUrl,
  type = 'announcement',
  subject,
  title,
  intro,
  message,
  items = [],
  ctaUrl,
  ctaLabel,
  imageUrl,
  isTest = false,
}) {
  const meta = getBroadcastTypeMeta(type);
  const cleanItems = normalizeBroadcastItems(items);
  const finalTitle = String(title || '').trim() || `${COMPANY_NAME} update`;
  const finalSubject = String(subject || '').trim() || defaultBroadcastSubject(type, finalTitle);
  const finalCtaUrl = String(ctaUrl || '').trim() || meta.defaultCtaUrl;
  const finalCtaLabel = String(ctaLabel || '').trim() || meta.defaultCta;
  const finalImage = absoluteUrl(imageUrl || '');
  const introHtml = intro ? paragraphs(intro) : '';
  const messageHtml = message ? paragraphs(message) : '';
  const itemsHtml = cleanItems.length
    ? `
      <div style="margin:0 0 8px;font-size:12px;font-weight:700;color:#475569;text-transform:uppercase;letter-spacing:.04em;">Highlights</div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #dbe7f3;border-radius:12px;overflow:hidden;">
        <tbody>${renderBroadcastItems(cleanItems)}</tbody>
      </table>`
    : '';
  const imageHtml = finalImage
    ? `<div style="margin:0 0 18px;"><img src="${esc(finalImage)}" alt="${esc(finalTitle)}" width="100%" style="display:block;width:100%;max-height:320px;object-fit:cover;border-radius:12px;border:1px solid #dbe7f3;background:#f4f7fb;" /></div>`
    : '';

  const bodyHtml = `
    <p style="margin:0 0 12px;font-size:14px;color:#334155;">Hello ${esc(name || 'there')},</p>
    ${imageHtml}
    ${introHtml}
    ${messageHtml ? `<div style="margin:0 0 16px;">${messageHtml}</div>` : ''}
    ${itemsHtml}
    ${ctaButton(finalCtaUrl, finalCtaLabel)}
    ${isTest ? '<p style="margin:16px 0 0;font-size:12px;color:#64748b;">This is a test email sent from the Kaffiika Animal Feeds admin dashboard.</p>' : ''}`;

  const footerExtraHtml = !isTest && unsubscribeUrl
    ? `<div style="margin-top:12px;font-size:11px;color:#94a3b8;line-height:1.65;">You are receiving this email because you subscribed to Kaffiika Animal Feeds updates or have a Kaffiika account. <a href="${esc(unsubscribeUrl)}" style="color:#065AA7;text-decoration:underline;">Unsubscribe from these emails</a></div>`
    : '';

  const html = renderEmailLayout({
    badge: isTest ? 'Test Email' : meta.label,
    badgeColor: isTest ? '#64748b' : meta.badgeColor,
    title: finalTitle,
    preheader: intro || message || finalTitle,
    bodyHtml,
    footerExtraHtml,
  });

  const textLines = [
    `${COMPANY_NAME} - ${meta.label}`,
    finalTitle,
    '',
    `Hello ${name || 'there'},`,
  ];
  if (intro) textLines.push('', String(intro));
  if (message) textLines.push('', String(message));
  if (cleanItems.length) {
    textLines.push('', 'Highlights:');
    for (const item of cleanItems) {
      const bits = [item.title, item.subtitle, item.meta].filter(Boolean);
      const price = item.price !== '' && item.price !== undefined && item.price !== null
        ? (typeof item.price === 'number' ? fmtUgx(item.price) : String(item.price))
        : '';
      textLines.push(`- ${bits.join(' | ')}${price ? ` | ${price}` : ''}`);
    }
  }
  textLines.push('', `${finalCtaLabel}: ${absoluteUrl(finalCtaUrl)}`);
  if (!isTest && unsubscribeUrl) textLines.push('', `Unsubscribe: ${unsubscribeUrl}`);
  textLines.push('', COMPANY_NAME, COMPANY_ADDRESS, `Tel: ${COMPANY_PHONE} | Email: ${COMPANY_EMAIL_FALLBACK}`);

  const headers = {};
  if (!isTest && unsubscribeUrl) {
    headers['List-Unsubscribe'] = `<${unsubscribeUrl}>`;
    headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click';
  }

  return sendMail({
    to,
    subject: finalSubject,
    html,
    text: textLines.join('\n'),
    headers,
  });
}

export async function sendTestEmail({ to, name = 'Kaffiika Admin' }) {
  const cfg = getEmailConfigInfo();
  return sendBroadcastEmail({
    to,
    name,
    type: 'announcement',
    subject: `[TEST] ${COMPANY_NAME} email connection test`,
    title: 'Email connection test successful',
    intro: 'This is a test email from the Kaffiika Animal Feeds website admin dashboard.',
    message: `If you received this message, outgoing email is working from ${cfg.user || COMPANY_EMAIL_FALLBACK}. Order updates, verification codes and announcements can now be delivered to customers.`,
    isTest: true,
  });
}
