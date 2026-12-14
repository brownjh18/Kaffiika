/**
 * Applies the official Kaffiika price list effective 14 December 2026 to the
 * products table, then refreshes server/defaults.json so a cold seed uses the
 * same catalog.
 *
 * Idempotent: safe to re-run. Existing products are matched by id (the price
 * list JSON records which catalog row each sheet line belongs to); new SKUs are
 * matched by code before inserting so a re-run never duplicates them.
 *
 *   node scripts/apply-price-list-2026-12-14.mjs
 *   node scripts/apply-price-list-2026-12-14.mjs --dry-run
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

const list = JSON.parse(fs.readFileSync(path.join(root, 'src', 'data', 'priceList2026.json'), 'utf8'));
const client = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await client.connect();

const { rows } = await client.query('select id, data from products order by id');
const byId = new Map(rows.map((row) => [Number(row.id), row.data]));
const byCode = new Map(rows.map((row) => [String(row.data?.code || '').trim().toLowerCase(), row.data]));

function describe(oldPrice, newPrice) {
  const money = (value) => `UGX ${Number(value || 0).toLocaleString('en-UG')}`;
  return `${money(oldPrice)} -> ${money(newPrice)}`;
}

let updated = 0;
let inserted = 0;
const report = [];

for (const row of list.items) {
  const base = byId.get(row.productId);
  if (!base) {
    console.warn(`! product #${row.productId} (${row.name}) is not in the database — skipped`);
    continue;
  }
  const next = {
    ...base,
    name: row.name,
    code: row.code,
    category: row.category,
    units: row.units,
    weightKg: row.weightKg,
    priceUgx: row.priceUgx,
    ...(row.articleNo ? { articleNo: row.articleNo } : {}),
    ...(row.overrides || {}),
  };
  delete next.pricePerKgUgx;

  report.push({
    id: row.productId,
    name: row.name,
    change: describe(base.priceUgx, row.priceUgx),
    pack: `${base.units} / ${base.weightKg}kg -> ${row.units} / ${row.weightKg}kg`,
    code: `${base.code} -> ${row.code}`,
  });

  if (!dryRun) {
    await client.query('update products set data = $2::jsonb, updated_at = now() where id = $1', [
      row.productId,
      JSON.stringify(next),
    ]);
    byId.set(row.productId, next);
    byCode.set(row.code.trim().toLowerCase(), next);
  }
  updated += 1;
}

for (const product of list.newProducts) {
  const codeKey = product.code.trim().toLowerCase();
  const existing = byCode.get(codeKey) || byId.get(product.id);

  if (existing && existing.code !== product.code) {
    throw new Error(
      `id ${product.id} is already used by "${existing.name}" (${existing.code}); refusing to overwrite it with "${product.name}"`
    );
  }

  if (existing) {
    const next = { ...existing, ...product };
    delete next.group;
    delete next.pricePerKgUgx;
    if (!dryRun) {
      await client.query('update products set data = $2::jsonb, updated_at = now() where id = $1', [existing.id, JSON.stringify(next)]);
    }
    console.log(`= ${product.name} already exists as #${existing.id} — updated in place`);
  } else {
    console.log(`+ ${product.name} (#${product.id}) ${product.units} @ UGX ${product.priceUgx.toLocaleString('en-UG')}`);
    if (!dryRun) {
      const { group, pricePerKgUgx, ...persisted } = product;
      await client.query('insert into products (id, data) values ($1, $2::jsonb)', [product.id, JSON.stringify(persisted)]);
    }
    inserted += 1;
  }
  byId.set(product.id, product);
  byCode.set(codeKey, product);
}

console.log(`\n${updated} catalog rows matched the price list, ${inserted} new products added${dryRun ? ' (dry run)' : ''}\n`);
for (const line of report) {
  console.log(`#${String(line.id).padEnd(3)} ${line.name.padEnd(30)} ${line.change.padEnd(34)} | ${line.pack} | ${line.code}`);
}

if (!dryRun) {
  const fresh = await client.query('select id, data from products order by id');
  const defaultsPath = path.join(root, 'server', 'defaults.json');
  const defaults = JSON.parse(fs.readFileSync(defaultsPath, 'utf8'));
  defaults.PRODUCTS = fresh.rows.map((row) => row.data);
  fs.writeFileSync(defaultsPath, JSON.stringify(defaults));
  console.log(`\nserver/defaults.json refreshed with ${defaults.PRODUCTS.length} products`);
}

await client.end();
