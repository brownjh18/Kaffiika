import nodemailer from 'nodemailer';
import { supabase } from './db.js';

const COMPANY_NAME = 'Kaffiika Animal Feeds';
const COMPANY_EMAIL_FALLBACK = 'kaffiikanimalfeeds@gmail.com';
const COMPANY_PHONE = '+256 755 247149';
const COMPANY_ADDRESS = 'Kaffiika Animal Feeds Headoffice Mengo, Sentema Road, Kampala, Uganda';

function smtpConfigured() {
  return !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

let transporter = null;
function getTransporter() {
  if (transporter) return transporter;
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = String(process.env.SMTP_SECURE || '').toLowerCase() === 'true' || port === 465;
  transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port,
    secure,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
  });
  return transporter;
}

function esc(s) {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function fmtUgx(n) { return `UGX ${Number(n || 0).toLocaleString('en-UG')}`; }

function absoluteUrl(src) {
  const v = String(src || '').trim();
  if (!v) return '';
  if (/^https?:\/\//i.test(v) || /^data:/i.test(v)) return v;
  const base = (process.env.FRONTEND_URL || process.env.PUBLIC_SITE_URL || '').replace(/\/$/, '');
  if (base) return `${base}${v.startsWith('/') ? '' : '/'}${v}`;
  return v;
}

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
  if (['completed', 'paid', 'refunded'].includes(s)) return '#16a34a';
  if (['failed', 'cancelled', 'rejected'].includes(s)) return '#dc2626';
  if (['processing', 'approved', 'dispatched', 'pending', 'requested'].includes(s)) return '#065AA7';
  return '#334155';
}

export async function sendOrderUpdateEmail(order, opts = {}) {
  const to = String(order?.customerEmail || '').trim();
  if (!to) return { sent: false, reason: 'no-customer-email' };
  if (!smtpConfigured()) {
    console.warn('[email] SMTP not configured; skipping order update email', { to, orderId: order?.id, type: opts.type });
    return { sent: false, reason: 'smtp-not-configured' };
  }

  const type = opts.type || 'order_update';
  const previousStatus = opts.previousStatus;
  const previousPaymentStatus = opts.previousPaymentStatus;
  const changed = [];
  if (previousStatus && previousStatus !== order.status) changed.push(`Order status: ${previousStatus} → ${order.status}`);
  if (previousPaymentStatus && previousPaymentStatus !== order.paymentStatus) changed.push(`Payment status: ${previousPaymentStatus} → ${order.paymentStatus}`);
  if (!changed.length) {
    if (type === 'status') changed.push(`Order status: ${order.status}`);
    if (type === 'payment') changed.push(`Payment status: ${order.paymentStatus || 'unpaid'}`);
  }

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

  const subject = `${COMPANY_NAME} - Order ${order.reference || order.id} Update`;
  const preheader = changed.join(' | ') || `Update for order ${order.reference || order.id}`;
  const from = process.env.SMTP_FROM || process.env.SMTP_USER || COMPANY_EMAIL_FALLBACK;

  const html = `
  <div style="margin:0;padding:24px;background:#F4F7FB;font-family:Arial,Helvetica,sans-serif;color:#0A1E3C;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(preheader)}</div>
    <div style="max-width:680px;margin:0 auto;background:#ffffff;border:1px solid #dbe7f3;border-radius:16px;overflow:hidden;">
      <div style="padding:24px;background:linear-gradient(135deg,#061A36,#065AA7);color:#ffffff;">
        <div style="font-size:22px;font-weight:800;">${esc(COMPANY_NAME)}</div>
        <div style="font-size:13px;opacity:.9;margin-top:4px;">Order Update Notification</div>
      </div>
      <div style="padding:24px;">
        <p style="margin:0 0 12px;font-size:14px;color:#334155;">Hello ${esc(order.customerName || 'Customer')},</p>
        <p style="margin:0 0 16px;font-size:14px;color:#334155;">There is an update for your order <strong>${esc(order.reference || order.id)}</strong>.</p>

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
            Reference: <strong>${esc(order.reference || order.id)}</strong><br/>
            Branch: ${esc(order.branchName || '-')}<br/>
            Delivery: ${esc(order.dispatchMethod === 'motorcycle' ? 'Motorcycle Delivery' : order.dispatchMethod === 'batch_vehicle' ? 'Batch Delivery by Vehicle' : order.dispatchMethod === 'pickup' ? 'Pickup' : (order.deliveryMode || '-'))}<br/>
            Total: <strong>${esc(fmtUgx(order.totalAmountUgx))}</strong>
          </div>
        </div>

        <div style="margin:0 0 8px;font-size:12px;font-weight:700;color:#475569;text-transform:uppercase;letter-spacing:.04em;">Ordered products</div>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;border:1px solid #dbe7f3;border-radius:12px;overflow:hidden;">
          <tbody>${rows || `<tr><td style="padding:14px;color:#475569;font-size:13px;">No items found.</td></tr>`}</tbody>
        </table>

        <div style="margin-top:20px;padding-top:16px;border-top:1px solid #e5edf5;font-size:12px;color:#64748b;line-height:1.7;">
          <div><strong>${esc(COMPANY_NAME)}</strong></div>
          <div>${esc(COMPANY_ADDRESS)}</div>
          <div>Tel: ${esc(COMPANY_PHONE)} | Email: ${esc(COMPANY_EMAIL_FALLBACK)}</div>
        </div>
      </div>
    </div>
  </div>`;

  const text = [
    `${COMPANY_NAME} - Order Update`,
    `Order: ${order.reference || order.id}`,
    ...changed,
    `Current order status: ${order.status || '-'}`,
    `Current payment status: ${String(order.paymentStatus || 'unpaid').toUpperCase()}`,
    `Total: ${fmtUgx(order.totalAmountUgx)}`,
    '',
    'Items:',
    ...items.map((i) => `- ${i.quantity}x ${i.productName} (${i.productCode}) - ${fmtUgx((Number(i.quantity)||0)*(Number(i.unitPriceUgx)||0))}`),
  ].join('\n');

  await getTransporter().sendMail({
    from,
    to,
    subject,
    text,
    html,
  });
  return { sent: true };
}

export async function safeSendOrderUpdateEmail(order, opts) {
  try {
    return await sendOrderUpdateEmail(order, opts);
  } catch (e) {
    console.error('[email] Failed to send order update email', { orderId: order?.id, to: order?.customerEmail, error: e?.message || e });
    return { sent: false, reason: 'error', error: e?.message || String(e) };
  }
}
