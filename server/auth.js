import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { supabase } from './db.js';

const JWT_SECRET = process.env.JWT_SECRET || 'dev-insecure-change-me';
const TOKEN_TTL = '7d';

export function hashPassword(password) { return bcrypt.hashSync(password, 10); }
export function verifyPassword(password, hash) { return !!hash && bcrypt.compareSync(password, hash); }
export function signToken(user) {
  return jwt.sign({ sub: user.id, email: user.email, role: user.role, name: user.name }, JWT_SECRET, { expiresIn: TOKEN_TTL });
}
export function verifyToken(token) { return jwt.verify(token, JWT_SECRET); }

export async function getAuthUser(req) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return null;
  try {
    const payload = verifyToken(token);
    const { data } = await supabase.from('users').select('*').eq('id', payload.sub).maybeSingle();
    return data || null;
  } catch { return null; }
}

export async function requireAuth(req, res, next) {
  const user = await getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Authentication required' });
  req.user = user;
  next();
}

export function isSuperAdmin(user) {
  return !!user && (user.role === 'superadmin' || String(user.email || '').toLowerCase() === 'brownjh18@gmail.com');
}

export async function requireAdmin(req, res, next) {
  const user = await getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Authentication required' });
  if (user.role !== 'admin' && user.role !== 'superadmin' && !isSuperAdmin(user)) return res.status(403).json({ error: 'Admin access required' });
  req.user = user;
  next();
}

export async function requireSuperAdmin(req, res, next) {
  const user = await getAuthUser(req);
  if (!user) return res.status(401).json({ error: 'Authentication required' });
  if (!isSuperAdmin(user)) return res.status(403).json({ error: 'Super admin access required' });
  req.user = user;
  next();
}

export function makeId(prefix = 'id') { return `${prefix}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`; }
export function makeVerificationCode() { return String(crypto.randomInt(100000, 1000000)); }
export function hashVerificationCode(code) { return crypto.createHash('sha256').update(String(code || '').trim()).digest('hex'); }
export function makeSecureToken(bytes = 24) { return crypto.randomBytes(bytes).toString('hex'); }
export function makeUnsubscribeToken() { return crypto.randomBytes(24).toString('hex'); }
export function publicUser(u) {
  if (!u) return null;
  return { id: u.id, name: u.name, email: u.email, provider: u.provider, photoUrl: u.photo_url || undefined, phone: u.phone || undefined, verified: !!u.verified, emailOptIn: u.email_opt_in !== false, role: u.role, createdAt: u.created_at, updatedAt: u.updated_at };
}
