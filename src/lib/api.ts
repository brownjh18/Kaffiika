export type ApiUser = {
  id: string;
  name: string;
  email: string;
  provider: 'email' | 'google';
  photoUrl?: string;
  phone?: string;
  verified?: boolean;
  emailOptIn?: boolean;
  role?: 'user' | 'admin' | 'superadmin';
};

const TOKEN_KEY = 'kaffiika_auth_token';
const USER_KEY = 'kaffiika_auth_user';
const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');

export function getToken() { return localStorage.getItem(TOKEN_KEY) || sessionStorage.getItem(TOKEN_KEY) || ''; }
export function setToken(t: string, remember = true) {
  localStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(TOKEN_KEY);
  if (t) (remember ? localStorage : sessionStorage).setItem(TOKEN_KEY, t);
  if (!t) { localStorage.removeItem(USER_KEY); sessionStorage.removeItem(USER_KEY); }
}
export function getCachedUser() {
  try {
    const raw = localStorage.getItem(USER_KEY) || sessionStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}
export function setCachedUser(user: any, remember = true) {
  localStorage.removeItem(USER_KEY);
  sessionStorage.removeItem(USER_KEY);
  if (user) (remember ? localStorage : sessionStorage).setItem(USER_KEY, JSON.stringify(user));
}

async function request(path: string, opts: RequestInit = {}) {
  const token = getToken();
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(opts.headers as any || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  const url = `${API_BASE}${path}`;
  let res: Response;
  try {
    res = await fetch(url, { ...opts, headers });
  } catch {
    throw new Error('Cannot reach backend API. Start the server locally or set VITE_API_URL to your deployed backend.');
  }
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    if (res.status === 401 && token && !(opts as any)._skipAuthExpired) {
      setToken('');
      try { window.dispatchEvent(new Event('kaffiika:auth-expired')); } catch {}
    }
    const msg = (res.status === 401 && token)
      ? 'Your session has expired. Please sign in again.'
      : ((data && typeof data === 'object' && (data.error || data.message))
        || (res.status === 404 || res.status === 405 ? 'Backend API not available on this deployment. Deploy the backend and set VITE_API_URL, or run the API server locally.' : `Request failed (${res.status})`));
    const err: any = new Error(msg);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  bootstrap: () => request('/api/bootstrap'),
  products: () => request('/api/products'),
  register: (body: any) => request('/api/auth/register', { method: 'POST', body: JSON.stringify(body) }),
  login: (body: any) => request('/api/auth/login', { method: 'POST', body: JSON.stringify(body) }),
  verify: (body: any) => request('/api/auth/verify', { method: 'POST', body: JSON.stringify(body) }),
  resendCode: (body: any) => request('/api/auth/resend-code', { method: 'POST', body: JSON.stringify(body) }),
  google: (body: any) => request('/api/auth/google', { method: 'POST', body: JSON.stringify(body) }),
  me: () => request('/api/auth/me', { _skipAuthExpired: true } as any),
  updateProfile: (body: any) => request('/api/auth/profile', { method: 'PUT', body: JSON.stringify(body) }),
  subscribeEmail: (body: any) => request('/api/email/subscribe', { method: 'POST', body: JSON.stringify(body) }),
  createOrder: (body: any) => request('/api/orders', { method: 'POST', body: JSON.stringify(body) }),
  initiatePesapalPayment: (body: any) => request('/api/payments/pesapal/initiate', { method: 'POST', body: JSON.stringify(body) }),
  initiateDeliveryFeePayment: (orderId: string) => request('/api/payments/pesapal/initiate-delivery-fee', { method: 'POST', body: JSON.stringify({ orderId }) }),
  pesapalPaymentStatus: (orderId: string) => request(`/api/payments/pesapal/status/${encodeURIComponent(orderId)}`),
  myOrders: () => request('/api/orders/mine'),
  cancelOrderRefund: (id: string, reason?: string) => request(`/api/orders/${id}/cancel-refund`, { method: 'POST', body: JSON.stringify({ reason }) }),
  receiveOrder: (id: string, deliveryFeePaymentMethod?: 'cash' | 'pesapal') => request(`/api/orders/${id}/receive`, { method: 'POST', body: JSON.stringify({ deliveryFeePaymentMethod }) }),

  adminMe: () => request('/api/admin/me'),
  adminUpdateUserRole: (id: string, role: 'user' | 'admin') => request(`/api/admin/users/${id}/role`, { method: 'PUT', body: JSON.stringify({ role }) }),
  adminUsers: () => request('/api/admin/users'),
  adminOrders: () => request('/api/admin/orders'),
  adminLogs: () => request('/api/admin/logs'),
  adminUpdateOrderStatus: (id: string, status: string) => request(`/api/admin/orders/${id}/status`, { method: 'PUT', body: JSON.stringify({ status }) }),
  adminUpdateOrderRefund: (id: string, body: any) => request(`/api/admin/orders/${id}/refund`, { method: 'PUT', body: JSON.stringify(body) }),
  adminUpdateOrderPayment: (id: string, body: any) => request(`/api/admin/orders/${id}/payment`, { method: 'PUT', body: JSON.stringify(body) }),
  adminUpdateOrderDelivery: (id: string, body: any) => request(`/api/admin/orders/${id}/delivery`, { method: 'PUT', body: JSON.stringify(body) }),
  adminSendOrderUpdateEmail: (id: string) => request(`/api/admin/orders/${id}/send-update`, { method: 'POST' }),
  adminEmailOverview: () => request('/api/admin/email/overview'),
  adminSendTestEmail: (body: any) => request('/api/admin/email/test', { method: 'POST', body: JSON.stringify(body) }),
  adminBroadcastEmail: (body: any) => request('/api/admin/email/broadcast', { method: 'POST', body: JSON.stringify(body) }),
  adminDeleteOrder: (id: string) => request(`/api/admin/orders/${id}`, { method: 'DELETE' }),
  adminUpsert: (entity: 'products'|'branches'|'blogs'|'team'|'gallery', item: any) => request(`/api/admin/${entity}`, { method: 'POST', body: JSON.stringify(item) }),
  adminDelete: (entity: 'products'|'branches'|'blogs'|'team'|'gallery'|'users', id: string) => request(`/api/admin/${entity}/${id}`, { method: 'DELETE' }),
  upload: (dataUrl: string, folder = 'uploads', filename = 'file') => request('/api/uploads', { method: 'POST', body: JSON.stringify({ dataUrl, folder, filename }) }),
};
