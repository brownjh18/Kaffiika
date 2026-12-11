import { supabase } from './db.js';

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function keyOf(value) {
  return String(value ?? '').trim().toLowerCase();
}

/**
 * Re-prices an order's line items against the current product catalog.
 *
 * The browser holds a snapshot of products, so a price edited in admin after the
 * customer loaded the page could otherwise be submitted (and charged) at the old
 * amount. Every order write goes through here so the server total is authoritative.
 *
 * Returns:
 *   order    - the order with live unit prices and recomputed totals
 *   changed  - true when the submitted totals did not match the catalog
 *   missing  - labels of items that no longer exist in the catalog
 */
export async function repriceOrder(order) {
  const items = Array.isArray(order?.items) ? order.items : [];
  if (!items.length) return { order, changed: false, missing: [] };

  const { data, error } = await supabase.from('products').select('data');
  if (error) throw error;

  const byId = new Map();
  const byCode = new Map();
  const byName = new Map();
  for (const row of data || []) {
    const p = row?.data;
    if (!p) continue;
    const id = num(p.id);
    if (id) byId.set(id, p);
    if (p.code) byCode.set(keyOf(p.code), p);
    if (p.name) byName.set(keyOf(p.name), p);
  }

  const findProduct = (item) =>
    byId.get(num(item?.productId)) ||
    byCode.get(keyOf(item?.productCode)) ||
    byName.get(keyOf(item?.productName)) ||
    null;

  const missing = [];
  const priced = items.map((item) => {
    const quantity = Math.max(0, Math.floor(num(item?.quantity)));
    const product = findProduct(item);

    if (!product) {
      missing.push(item?.productName || item?.productCode || `#${num(item?.productId)}`);
      return { ...item, quantity, unitPriceUgx: 0, lineTotalUgx: 0, weightKg: 0 };
    }

    const unitPriceUgx = num(product.priceUgx);
    return {
      ...item,
      productId: num(product.id) || item?.productId,
      productName: product.name || item?.productName,
      productCode: product.code || item?.productCode,
      units: product.units || item?.units,
      quantity,
      unitPriceUgx,
      lineTotalUgx: unitPriceUgx * quantity,
      weightKg: num(product.weightKg),
    };
  });

  const totalBags = priced.reduce((sum, i) => sum + i.quantity, 0);
  const totalWeightKg = priced.reduce((sum, i) => sum + i.quantity * num(i.weightKg), 0);
  const totalAmountUgx = priced.reduce((sum, i) => sum + i.lineTotalUgx, 0);

  const changed =
    totalAmountUgx !== num(order.totalAmountUgx) ||
    priced.some((i, idx) => i.unitPriceUgx !== num(items[idx]?.unitPriceUgx));

  // Internal weight field is not part of the persisted line item shape.
  const cleanItems = priced.map(({ weightKg, ...rest }) => rest);

  return {
    order: { ...order, items: cleanItems, totalBags, totalWeightKg, totalAmountUgx },
    changed,
    missing,
  };
}
