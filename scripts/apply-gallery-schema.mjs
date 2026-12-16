import 'dotenv/config';
import fs from 'fs';
import pg from 'pg';

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.DATABASE_URL && !/localhost|127\.0\.0\.1/.test(process.env.DATABASE_URL) ? { rejectUnauthorized: false } : undefined,
});

const statements = [
  `create table if not exists public.gallery (
    id text primary key,
    data jsonb not null,
    updated_at timestamptz not null default now()
  )`,
];

const client = await pool.connect();
try {
  await client.query('begin');
  for (const sql of statements) {
    await client.query(sql);
  }

  const { rows: countRows } = await client.query('select count(*)::int as count from public.gallery');
  let seeded = 0;
  if (countRows[0].count === 0) {
    const defaults = JSON.parse(fs.readFileSync('server/defaults.json', 'utf8'));
    const gallery = Array.isArray(defaults.GALLERY) ? defaults.GALLERY : [];
    const now = new Date().toISOString();
    for (const item of gallery) {
      await client.query(
        'insert into public.gallery (id, data, updated_at) values ($1, $2::jsonb, $3) on conflict (id) do nothing',
        [item.id, JSON.stringify(item), now]
      );
      seeded += 1;
    }
  }

  await client.query('commit');
  console.log(`Gallery schema applied. Seeded ${seeded} gallery item(s).`);
} catch (e) {
  await client.query('rollback');
  throw e;
} finally {
  client.release();
  await pool.end();
}
