import type { Hotel, Product, PurchaseOrder, StockItem, Supplier } from '@hotelia/shared';
import {
  LOW_STOCK_SKUS,
  OUT_OF_STOCK_SKU,
  PENDING_ORDERS,
  PRODUCTS,
  SUPPLIERS,
} from '../data/operations.js';
import { MARC_HOTEL } from '../data/story.js';
import { addDays } from '../dates.js';
import { slug } from '../names.js';
import { createRng, type Rng } from '../random.js';
import { byCodeUnit } from '../compare.js';

/** Days of delivered orders before day 0: each supplier delivers every 2 weeks. */
export const ORDER_HISTORY_DAYS = 28;
const ORDER_EVERY_DAYS = 14;

export interface StockResult {
  suppliers: Supplier[];
  products: Product[];
  stock: StockItem[];
  purchaseOrders: PurchaseOrder[];
}

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Manager who validates the orders of a hotel: Marc at his hotel. */
const validatorOf = (hotel: string): string =>
  hotel === MARC_HOTEL ? 'marc@hotelia.example' : `direction.${slug(hotel)}@hotelia.example`;

export function generateStock(
  seed: number,
  anchorDate: string,
  hotels: readonly Hotel[],
): StockResult {
  const products: Product[] = PRODUCTS.map(({ dailyUsePer100Rooms: _, ...p }) => p);
  const price = new Map(products.map((p) => [p.sku, p.unitPriceEur]));
  const leadTime = new Map(SUPPLIERS.map((s) => [s.id, s.leadTimeDays]));
  const stock: StockItem[] = [];
  const purchaseOrders: PurchaseOrder[] = [];

  for (const hotel of hotels) {
    const rng = createRng(seed, `stock:${hotel.code}`);
    const isMarc = hotel.code === MARC_HOTEL;
    const rooms = hotel.floors * hotel.roomsPerFloor;
    const low = new Set(
      isMarc
        ? LOW_STOCK_SKUS
        : rng.sample(
            PRODUCTS.map((p) => p.sku),
            rng.int(0, 2),
          ),
    );

    const own = PRODUCTS.map((p): StockItem => {
      const daily = (p.dailyUsePer100Rooms * rooms) / 100;
      const reorderPoint = Math.max(1, Math.ceil(daily * ((leadTime.get(p.supplier) ?? 1) + 2)));
      const parLevel = Math.max(reorderPoint + 2, Math.ceil(daily * 10));
      const onHand =
        isMarc && p.sku === OUT_OF_STOCK_SKU
          ? 0
          : low.has(p.sku)
            ? rng.int(0, reorderPoint - 1)
            : rng.int(reorderPoint, parLevel);
      return {
        hotel: hotel.code,
        sku: p.sku,
        onHand,
        reorderPoint,
        parLevel,
        lastCountedOn: addDays(anchorDate, -rng.int(0, 3)),
      };
    });
    stock.push(...own);

    const drafts: Omit<PurchaseOrder, 'id'>[] = [];
    for (const supplier of SUPPLIERS) {
      for (let k = 0; k < ORDER_HISTORY_DAYS / ORDER_EVERY_DAYS; k++) {
        const orderedOn = addDays(
          anchorDate,
          -ORDER_HISTORY_DAYS + k * ORDER_EVERY_DAYS + rng.int(0, 3),
        );
        const expectedOn = addDays(orderedOn, supplier.leadTimeDays);
        const lines = pastLines(rng, supplier.id, own, price);
        drafts.push({
          hotel: hotel.code,
          supplier: supplier.id,
          status: 'delivered',
          orderedOn,
          validatedBy: validatorOf(hotel.code),
          expectedOn,
          deliveredOn: rng.chance(0.15) ? addDays(expectedOn, 1) : expectedOn,
          lines,
          totalEur: round2(lines.reduce((s, l) => s + l.quantity * l.unitPriceEur, 0)),
        });
      }
    }
    if (isMarc) {
      for (const order of PENDING_ORDERS) {
        const orderedOn = addDays(anchorDate, -order.orderedDaysAgo);
        const lines = order.lines.map((l) => ({ ...l, unitPriceEur: price.get(l.sku) ?? 0 }));
        drafts.push({
          hotel: hotel.code,
          supplier: order.supplier,
          status: 'validated',
          orderedOn,
          validatedBy: validatorOf(hotel.code),
          expectedOn: addDays(orderedOn, leadTime.get(order.supplier) ?? 1),
          deliveredOn: null,
          lines,
          totalEur: round2(lines.reduce((s, l) => s + l.quantity * l.unitPriceEur, 0)),
        });
      }
    }

    drafts.sort((a, b) => byCodeUnit(a.orderedOn, b.orderedOn));
    const prefix = `PO${hotel.code.replaceAll('-', '')}`;
    drafts.forEach((d, i) =>
      purchaseOrders.push({ id: `${prefix}${String(i + 1).padStart(3, '0')}`, ...d }),
    );
  }

  return { suppliers: [...SUPPLIERS], products, stock, purchaseOrders };
}

/** 2 or more products of the supplier, each restocked from about its reorder point to par. */
function pastLines(
  rng: Rng,
  supplier: string,
  stock: readonly StockItem[],
  price: ReadonlyMap<string, number>,
): PurchaseOrder['lines'] {
  const items = stock.filter((s) => PRODUCTS.find((p) => p.sku === s.sku)?.supplier === supplier);
  const chosen = rng.sample(items, rng.int(2, items.length));
  return chosen
    .sort((a, b) => byCodeUnit(a.sku, b.sku))
    .map((s) => ({
      sku: s.sku,
      quantity: Math.max(1, s.parLevel - s.reorderPoint + rng.int(0, 2)),
      unitPriceEur: price.get(s.sku) ?? 0,
    }));
}
