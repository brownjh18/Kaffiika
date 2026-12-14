import priceList from './priceList2026.json';
import type { Product } from './kaffiikaData';

export const PRICE_LIST_EFFECTIVE = priceList.effective;
export const PRICE_LIST_CURRENCY = priceList.currency;
export const PRICE_LIST_COVERAGE = priceList.coverage;

export interface PriceListRow {
  productId: number;
  group: string;
  code: string;
  articleNo?: string;
  name: string;
  category: Product['category'];
  units: string;
  weightKg: number;
  priceUgx: number;
  pricePerKgUgx?: number;
  overrides?: Partial<Product>;
}

const ROWS = priceList.items as unknown as PriceListRow[];
const NEW_PRODUCTS = priceList.newProducts as unknown as Product[];

export const PRICE_LIST_ROWS = ROWS;

/**
 * Applies the official Kaffiika price list to the bundled fallback catalog.
 *
 * The database is the source of truth in production, but the static PRODUCTS array
 * is what the shop renders when the API is unreachable. Keeping the dated list in
 * one JSON file and layering it here means the fallback can never quote an old
 * price, and keeps names, pack sizes, codes and categories aligned with the sheet.
 *
 * Rows are matched by product id, so admin renames never break the mapping. An
 * update-only row whose product is missing from the fallback is skipped rather
 * than guessed at; new SKUs are appended with their full product definition.
 */
export function withPriceList(products: Product[]): Product[] {
  const byId = new Map(products.map((product) => [product.id, product]));
  const applied = new Map<number, Product>();

  for (const row of ROWS) {
    const base = byId.get(row.productId);
    if (!base) continue;
    applied.set(row.productId, {
      ...base,
      name: row.name,
      code: row.code,
      category: row.category,
      units: row.units,
      weightKg: row.weightKg,
      priceUgx: row.priceUgx,
      ...(row.articleNo ? { articleNo: row.articleNo } : {}),
      ...(row.overrides ?? {}),
    });
  }

  const additions: Product[] = NEW_PRODUCTS.map((product) => ({
    id: product.id,
    name: product.name,
    code: product.code,
    articleNo: product.articleNo,
    category: product.category,
    units: product.units,
    weightKg: product.weightKg,
    priceUgx: product.priceUgx,
    feedType: product.feedType,
    brand: product.brand,
    summary: product.summary,
    targetStage: product.targetStage,
    keySpec: product.keySpec,
    inclusionOrDosage: product.inclusionOrDosage,
    benefits: product.benefits,
    mixingTip: product.mixingTip,
    imageUrl: product.imageUrl,
    featured: product.featured,
    stockStatus: product.stockStatus,
    stockBags: product.stockBags,
  }));

  return [...products.map((product) => applied.get(product.id) ?? product), ...additions];
}
