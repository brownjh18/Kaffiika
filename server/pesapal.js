const BASE = (process.env.PESAPAL_BASE_URL || (process.env.PESAPAL_ENV === 'live' ? 'https://pay.pesapal.com/v3/api' : 'https://cybqa.pesapal.com/pesapalv3/api')).replace(/\/$/, '');
const KEY = process.env.PESAPAL_CONSUMER_KEY || '';
const SECRET = process.env.PESAPAL_CONSUMER_SECRET || '';

let cachedToken = null;
let tokenExp = 0;
let cachedIpnId = process.env.PESAPAL_IPN_ID || null;

function ensureConfigured() {
  if (!KEY || !SECRET) throw new Error('Pesapal is not configured. Set PESAPAL_CONSUMER_KEY and PESAPAL_CONSUMER_SECRET.');
}

async function pesapalFetch(path, { method = 'GET', token, body } = {}) {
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

export async function registerIpn(ipnUrl) {
  if (cachedIpnId) return cachedIpnId;
  const token = await getPesapalToken();
  const data = await pesapalFetch('/URLSetup/RegisterIPN', {
    method: 'POST',
    token,
    body: { url: ipnUrl, ipn_notification_type: 'GET' },
  });
  cachedIpnId = data.ipn_id;
  return cachedIpnId;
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
  return pesapalFetch(`/Transactions/GetTransactionStatus?orderTrackingId=${encodeURIComponent(orderTrackingId)}`, { method: 'GET', token });
}

export function isPesapalConfigured() {
  return !!(KEY && SECRET);
}
