import 'dotenv/config';
import pg from 'pg';
import crypto from 'crypto';

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL && !/localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL) ? { rejectUnauthorized: false } : undefined,
});

const statements = [
  'alter table public.users add column if not exists verification_sent_at bigint',
  'alter table public.users add column if not exists email_opt_in boolean not null default true',
  'alter table public.users add column if not exists unsubscribe_token text',
  'alter table public.users add column if not exists last_email_sent_at timestamptz',
  `create table if not exists public.email_subscribers (
    id text primary key,
    email text not null unique,
    name text,
    confirmed boolean not null default false,
    opt_in boolean not null default true,
    confirm_token text,
    unsubscribe_token text,
    created_at timestamptz not null default now(),
    confirmed_at timestamptz,
    last_email_sent_at timestamptz,
    updated_at timestamptz not null default now()
  )`,
  'create index if not exists idx_email_subscribers_confirm_token on public.email_subscribers(confirm_token)',
  'create index if not exists idx_email_subscribers_unsubscribe_token on public.email_subscribers(unsubscribe_token)',
  'create index if not exists idx_users_unsubscribe_token on public.users(unsubscribe_token)',
];

const client = await pool.connect();
try {
  await client.query('begin');
  for (const sql of statements) {
    await client.query(sql);
  }
  const { rows } = await client.query('select id from public.users where unsubscribe_token is null or unsubscribe_token = \'\'');
  for (const row of rows) {
    const token = crypto.randomBytes(24).toString('hex');
    await client.query('update public.users set unsubscribe_token = $1 where id = $2', [token, row.id]);
  }
  await client.query('commit');
  console.log(`Email schema applied. Backfilled unsubscribe tokens for ${rows.length} user(s).`);
} catch (e) {
  await client.query('rollback');
  throw e;
} finally {
  client.release();
  await pool.end();
}
