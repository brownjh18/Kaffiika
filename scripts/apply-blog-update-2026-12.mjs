/**
 * Replaces the website blog with the December 2026 posts in
 * src/data/blogPosts.json:
 *   1. Price update (effective 14 December 2026, with the TikTok reference)
 *   2. Christmas and New Year wishes to customers
 *
 * It refreshes the blogs table and server/defaults.json so the database, the
 * cold-seed defaults and the bundled fallback (imported from the same JSON)
 * all show the same two posts. Old posts are removed.
 *
 * Idempotent: safe to re-run.
 *
 *   node scripts/apply-blog-update-2026-12.mjs
 *   node scripts/apply-blog-update-2026-12.mjs --dry-run
 */
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const root = path.resolve(import.meta.dirname, '..');
const dryRun = process.argv.includes('--dry-run');

for (const line of fs.readFileSync(path.join(root, '.env'), 'utf8').split(/\r?\n/)) {
  const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (match && !process.env[match[1]]) process.env[match[1]] = match[2].replace(/^["']|["']$/g, '');
}

const posts = JSON.parse(fs.readFileSync(path.join(root, 'src', 'data', 'blogPosts.json'), 'utf8'));
if (!Array.isArray(posts) || !posts.length) throw new Error('blogPosts.json is empty');

const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await client.connect();

const existing = await client.query('select id, data from blogs order by id');
console.log(`Database currently has ${existing.rows.length} blog post(s): ${existing.rows.map((r) => r.id).join(', ') || '(none)'}`);
console.log(`Replacing with ${posts.length} post(s):`);
for (const post of posts) {
  console.log(`- ${post.id} | ${post.date} | ${post.title}`);
  if (!post.imageUrl) console.warn(`  ! ${post.id} has no imageUrl`);
}

if (!dryRun) {
  await client.query('begin');
  try {
    await client.query('delete from blogs');
    for (const post of posts) {
      await client.query('insert into blogs (id, data, updated_at) values ($1, $2::jsonb, now())', [
        post.id,
        JSON.stringify(post),
      ]);
    }
    await client.query('commit');
  } catch (err) {
    await client.query('rollback');
    throw err;
  }

  const fresh = await client.query('select id, data from blogs order by id');
  const defaultsPath = path.join(root, 'server', 'defaults.json');
  const defaults = JSON.parse(fs.readFileSync(defaultsPath, 'utf8'));
  defaults.BLOG_POSTS = fresh.rows.map((row) => row.data);
  fs.writeFileSync(defaultsPath, JSON.stringify(defaults));
  console.log(`\nDatabase now has ${fresh.rows.length} blog post(s); server/defaults.json refreshed.`);
} else {
  console.log('\nDry run: no changes written.');
}

await client.end();
