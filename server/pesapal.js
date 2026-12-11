const ENV = process.env.PESAPAL_ENV === 'live' ? 'live' : 'sandbox';
const BASE = (process.env.PESAPAL_BASE_URL || (ENV === 'live' ? 'https://pay.pesapal.com/v3/api' : 'https://cybqa.pesapal.com/pesapalv3/api')).replace(/\/$/, '');
const KEY = process.env.PESAPAL_CONSUMER_KEY || '';
const SECRET = process.env.PESAPAL_CONSUMER_SECRET || '';
const IS_SANDBOX_HOST = BASE.includes('cybqa.pesapal.com');

// Catch the most common live-deployment mistake early: live mode pointed at the
// sandbox host, or sandbox mode pointed at the live host. Either way the keys and
// the API host disagree, and Pesapal answers with a 401/403 rather than a clear hint.
if (KEY && SECRET) {
  if (ENV === 'live' && IS_SANDBOX_HOST) {
    console.warn('[pesapal] PESAPAL_ENV=live but PESAPAL_BASE_URL points at the sandbox host (cybqa). Payments will fail.');
  } else if (ENV !== 'live' && !IS_SANDBOX_HOST) {
    console.warn('[pesapal] PESAPAL_ENV is not "live" but the base URL points at the live host (pay.pesapal.com). Payments will fail.');
  }
} else if (KEY || SECRET) {
  console.warn('[pesapal] Only one of PESAPAL_CONSUMER_KEY / PESAPAL_CONSUMER_SECRET is set. Both are required.');
}

let cachedToken = null;
let tokenExp = 0;
let cachedIpnId = process.env.PESAPAL_IPN_ID || null;

function ensureConfigured() {
  if (!KEY || !SECRET) throw new Error('Pesapal is not configured. Set PESAPAL_CONSUMER_KEY and PESAPAL_CONSUMER_SECRET.');
}

async function pesapalFetch(path, { method = 'GET', token, body, raw = false } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Accept': 'application/json',
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await res.text();
  let data;
  try { data = text ? JSON.parse(text) : {}; } catch { data = { raw: text }; }
  if (raw) return { ok: res.ok, status: res.status, data };
  if (!res.ok) {
    const msg = data?.error?.message || data?.message || data?.error || `Pesapal request failed (${res.status})`;
    throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
  }
  if (data?.error && (data.error.message || data.error.code)) {
    const msg = data.error.message || data.error.code;
    throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
  }
  return data;
}

export async function getPesapalToken() {
  ensureConfigured();
  if (cachedToken && Date.now() < tokenExp - 30_000) return cachedToken;
  const data = await pesapalFetch('/Auth/RequestToken', { method: 'POST', body: { consumer_key: KEY, consumer_secret: SECRET } });
  cachedToken = data.token;
  tokenExp = Date.now() + 4.5 * 60 * 1000;
  return cachedToken;
}

// Collapses duplicated slashes in the path (e.g. "site.app//api/x" -> "site.app/api/x")
// while leaving the scheme separator alone. A double slash in the registered IPN URL
// makes the callback miss the /api/* rewrite, so the payment lands but the order never updates.
export function normalizePublicUrl(url) {
  return String(url || '')
    .trim()
    .replace(/\/{2,}/g, (match, offset, full) => (offset === 0 || full[offset - 1] === ':' ? match : '/'))
    .replace(/\/+$/, '');
}

export async function registerIpn(ipnUrl, { force = false } = {}) {
  if (cachedIpnId && !force) return cachedIpnId;
  const token = await getPesapalToken();
  const data = await pesapalFetch('/URLSetup/RegisterIPN', {
    method: 'POST',
    token,
    body: { url: normalizePublicUrl(ipnUrl), ipn_notification_type: 'GET' },
  });
  cachedIpnId = data.ipn_id;
  return cachedIpnId;
}

// Pesapal rejects an IPN ID that was registered in the other environment
// ("InvalidIpnId"). Detect that so the caller can recover instead of failing checkout.
export function isInvalidIpnError(message) {
  const m = String(message || '');
  return /InvalidIpnId|IPN ID is invalid|invalid.*ipn/i.test(m);
}

function pesapalSafe(value, fallback = '') {
  const cleaned = String(value ?? '').replace(/[^a-zA-Z0-9\-_.:@]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');
  return cleaned || fallback;
}

export async function submitPesapalOrder({ order, callbackUrl, ipnId }) {
  const token = await getPesapalToken();
  const phone = String(order.customerPhone || '').replace(/\s+/g, '');
  const [firstName, ...rest] = String(order.customerName || 'Customer').trim().split(/\s+/);
  const body = {
    id: order.id,
    currency: 'UGX',
    amount: Number(order.totalAmountUgx) || 0,
    description: pesapalSafe(`Kaffiika Order ${order.reference}`, 'Kaffiika-Order'),
    callback_url: callbackUrl,
    notification_id: ipnId,
    billing_address: {
      email_address: String(order.customerEmail || '').trim(),
      phone_number: phone,
      country_code: 'UG',
      first_name: pesapalSafe(firstName || 'Customer', 'Customer'),
      last_name: pesapalSafe(rest.join(' ') || 'Customer', 'Customer'),
      line_1: pesapalSafe(order.branchName || 'Kaffiika', 'Kaffiika'),
      city: pesapalSafe(order.district || 'Kampala', 'Kampala'),
      state: pesapalSafe(order.region || 'Uganda', 'Uganda'),
      postal_code: '',
      zip_code: '',
    },
  };
  return pesapalFetch('/Transactions/SubmitOrderRequest', { method: 'POST', token, body });
}

export async function getPesapalTransactionStatus(orderTrackingId) {
  const token = await getPesapalToken();
  const { ok, status: httpStatus, data } = await pesapalFetch(
    `/Transactions/GetTransactionStatus?orderTrackingId=${encodeURIComponent(orderTrackingId)}`,
    { method: 'GET', token, raw: true }
  );

  // Pesapal answers "200 + error.payment_details_not_found / Pending Payment" while a
  // transaction is still in flight. That is a status, not a failure: treat it as pending
  // so the IPN/callback returns 200 instead of a 500 (which makes Pesapal retry forever).
  const errorCode = String(data?.error?.code || '');
  const errorMessage = String(data?.error?.message || errorCode).toLowerCase();
  const isPending = errorCode === 'payment_details_not_found' || errorMessage.includes('pending');

  if (isPending) {
    return {
      ...(data?.order_tracking_id ? data : {}),
      payment_status_description: 'PENDING',
      message: data?.error?.message || 'Pending Payment',
      pending: true,
    };
  }

  if (data?.payment_status_description) {
    return {
      ...data,
      payment_status_description: String(data.payment_status_description).toUpperCase(),
    };
  }

  if (!ok) {
    const msg = data?.error?.message || data?.message || `Pesapal request failed (${httpStatus})`;
    throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
  }
  if (data?.error && (data.error.message || data.error.code)) {
    const msg = data.error.message || data.error.code;
    throw new Error(typeof msg === 'string' ? msg : JSON.stringify(msg));
  }
  return data;
}

export function isPesapalConfigured() {
  return !!(KEY && SECRET);
}

// Safe to expose: no key material, only which environment/host is configured.
export function getPesapalEnvInfo() {
  let host = BASE;
  try { host = new URL(BASE).host; } catch { /* keep raw base */ }
  return {
    env: ENV,
    live: ENV === 'live',
    baseUrl: BASE,
    host,
    configured: !!(KEY && SECRET),
    ipnIdPinned: !!process.env.PESAPAL_IPN_ID,
    pinnedIpnId: process.env.PESAPAL_IPN_ID || null,
    configMismatch: !!(KEY && SECRET) && ((ENV === 'live' && IS_SANDBOX_HOST) || (ENV !== 'live' && !IS_SANDBOX_HOST)),
  };
}

// Returns the IPNs registered for this Pesapal account (current environment only).
export async function listRegisteredIpns() {
  const token = await getPesapalToken();
  const data = await pesapalFetch('/URLSetup/GetIpnList', { method: 'GET', token });
  return Array.isArray(data) ? data : [];
}
