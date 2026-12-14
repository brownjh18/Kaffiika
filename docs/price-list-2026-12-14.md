# Price list — effective 14 December 2026

Source: Kaffiika Animal Feeds complete price list supplied 14 December 2026.
Coverage: Kampala–Jinja (Eastern Region) and Kampala–Masaka. Currency: UGX.

## What is in the repo

| File | Purpose |
| --- | --- |
| `src/data/priceList2026.json` | The single source of truth: every sheet line, its catalog `productId` (or a full new product), article code, pack size, price and any copy overrides. |
| `src/data/priceList2026.ts` | `withPriceList()` layers the sheet over the bundled fallback catalog, so the shop can never quote an old price when the API is down. |
| `scripts/apply-price-list-2026-12-14.mjs` | Applies the JSON to the `products` table and refreshes `server/defaults.json`. Idempotent; supports `--dry-run`. |

Production prices come from the database. The script and the fallback overlay are the
only places that define them.

## Applying or re-applying

```bash
node scripts/apply-price-list-2026-12-14.mjs --dry-run   # show every change
node scripts/apply-price-list-2026-12-14.mjs             # write to the database
npm run build
```

The script matches existing products by `productId`, prints old → new for price, pack
and code, refuses to overwrite an unrelated product id, and needs no deploy: the API
reads the new prices immediately. A deploy is only needed when the JSON/UI changes.

## Sheet contents

29 rows across seven supplier groups: AQUA 8, Broilers 2, Broiler Complete Feed 3,
Layers 5, Specialties 3, Pigs 5, Dairy/Beef 3. The covering note said 34 entries; the
tables contain 29 and all 29 are applied.

23 rows updated existing catalog products, 6 were added:

| New SKU | Code | Pack | Price |
| --- | --- | --- | --- |
| Starter Crumble | 601002 | 50 kg | 150,000 |
| Grower Pellet | 612001 | 50 kg | 140,000 |
| Finisher Pellet | 614001 | 50 kg | 135,000 |
| KLC 2.5 | 969577 | 25 kg | 177,000 |
| Mycoguard Focus | 960917 | 25 kg | 160,000 |
| Knursemeal (1 kg) | 960003-1KG | 1 kg | 17,000 |

The shop keeps its existing species categories: Starter Crumble sits under Chicks,
the Grower/Finisher pellets and KBPF Galdus under Broilers.

## Decisions and anomalies

- **KPLC50 is 20 kg on the sheet** (UGX 143,000 ≈ 7,200/kg). The old catalog row was
  50 kg at 280,000, so the pack size, copy and price were changed. KPLC20 (20 kg,
  106,000) is a separate, older SKU and was left untouched.
- **Knursemeal 1 kg reuses article 960003.** The catalog `code` is `960003-1KG` so
  SKUs stay unique; `articleNo` still shows 960003 on both packs.
- **Per-kilogram prices on the site are derived** (`bag price ÷ weight`), which is
  why they can differ from the sheet's rounded column by a few shillings.
- **AQUA rows replaced older generic fish feeds** in place (same size class, new
  Koudijs KT formulation, 20 kg → 25 kg for the 2/3/4/6 mm pellets). Product ids did
  not change, so carts and order history still resolve.
- **22 products that are not on the sheet were removed** from the catalog and the database
  on 14 December 2026, at the owner's request, so the shop now carries exactly the 29
  listed lines. Removed: KBC10, KPLC20, KPSC 20/22, Koudijs Romelko, Galdus Layer, UZIMA,
  Soya, Koudijs Aflatox-binder, KPC 10/7,5/5 and the older C-series fish feeds
  (C1–C9, Catfish Powder, the generic `Fish Feed` sizes and Tilapia Powder's old row).
  Order history keeps its own name and price snapshots. Six pending test orders still
  reference removed SKUs and can no longer be paid through Pesapal; they can be deleted
  from the admin panel.
- **The bundled fallback catalog was pruned to the same 29 rows**, so the offline copy
  and the database now agree exactly. Species-guide badges and ration-calculator presets
  were re-pointed at the surviving SKUs (soya is now treated as a farm ingredient, and
  the weaner preset uses KPLC50).
- **`KPC 10/7,5/5` (id 48) had been UGX 1,000 in the database** while the bundled catalog
  said 176,000. It was restored to UGX 176,000 on 14 December 2026, then removed with the
  rest of the off-list SKUs. If Kaffiika re-lists it, re-enter it at a confirmed price.
