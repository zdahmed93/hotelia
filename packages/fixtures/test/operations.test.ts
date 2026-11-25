import { describe, expect, it } from 'vitest';
import { addDays } from '../src/dates.js';
import { generateDataset, LOW_STOCK_SKUS, MARC_HOTEL } from '../src/index.js';

const dataset = generateDataset();
const day0 = dataset.meta.anchorDate;
const roomKey = (hotel: string, number: string) => `${hotel}/${number}`;
const rooms = new Set(dataset.rooms.map((r) => roomKey(r.hotel, r.number)));
const products = new Map(dataset.products.map((p) => [p.sku, p]));
const suppliers = new Map(dataset.suppliers.map((s) => [s.id, s]));

describe('maintenance tickets', () => {
  const tickets = dataset.tickets;

  it('has 40 tickets with unique ids, in existing rooms or a named place', () => {
    expect(tickets).toHaveLength(40);
    expect(new Set(tickets.map((t) => t.id)).size).toBe(40);
    for (const t of tickets) {
      if (t.roomNumber) expect(rooms.has(roomKey(t.hotel, t.roomNumber)), t.id).toBe(true);
      expect(t.createdOn <= day0, t.id).toBe(true);
      expect(t.createdOn >= addDays(day0, -60), t.id).toBe(true);
      if (t.resolvedOn) expect(t.resolvedOn <= day0, t.id).toBe(true);
    }
  });

  it('opens a ticket for every out-of-order room, with a matching category', () => {
    const outOfOrder = dataset.roomStatuses.filter((s) => s.housekeeping === 'outOfOrder');
    expect(outOfOrder.length).toBeGreaterThan(0);
    for (const room of outOfOrder) {
      const ticket = tickets.find(
        (t) => t.hotel === room.hotel && t.roomNumber === room.number && t.status !== 'resolved',
      );
      expect(ticket, roomKey(room.hotel, room.number)).toBeDefined();
      if (room.outOfOrderReason?.startsWith('Fuite')) expect(ticket?.category).toBe('plumbing');
      if (room.outOfOrderReason?.startsWith('Climatisation')) expect(ticket?.category).toBe('hvac');
      if (room.outOfOrderReason?.startsWith('Serrure')) expect(ticket?.category).toBe('locksmith');
    }
  });

  it('gives Marc’s hotel the most tickets, open and resolved, but none on room 312 (3.4)', () => {
    const marc = tickets.filter((t) => t.hotel === MARC_HOTEL);
    expect(marc.length).toBeGreaterThanOrEqual(8);
    expect(marc.some((t) => t.status === 'resolved')).toBe(true);
    expect(marc.some((t) => t.status === 'open')).toBe(true);
    expect(marc.some((t) => t.roomNumber === '312')).toBe(false);
    for (const hotel of dataset.hotels) {
      expect(
        tickets.some((t) => t.hotel === hotel.code),
        hotel.code,
      ).toBe(true);
    }
  });

  it('uses most categories and every priority', () => {
    expect(new Set(tickets.map((t) => t.category)).size).toBeGreaterThanOrEqual(6);
    expect(new Set(tickets.map((t) => t.priority)).size).toBe(4);
  });
});

describe('suppliers and products', () => {
  it('has fictional suppliers, each selling at least 2 products of its categories', () => {
    expect(dataset.suppliers.length).toBeGreaterThanOrEqual(5);
    for (const s of dataset.suppliers) {
      const own = dataset.products.filter((p) => p.supplier === s.id);
      expect(own.length, s.id).toBeGreaterThanOrEqual(2);
      for (const p of own) expect(s.categories, p.sku).toContain(p.category);
    }
  });

  it('has unique SKUs, among them the milk and the butter of the delivery example (3.5)', () => {
    expect(new Set(dataset.products.map((p) => p.sku)).size).toBe(dataset.products.length);
    for (const p of dataset.products) expect(suppliers.has(p.supplier), p.sku).toBe(true);
    expect(dataset.products.some((p) => /^Lait/.test(p.name) && p.unit === 'carton')).toBe(true);
    expect(dataset.products.some((p) => /^Beurre/.test(p.name))).toBe(true);
  });
});

describe('stock', () => {
  const stock = dataset.stock;
  const below = (hotel: string) =>
    stock.filter((s) => s.hotel === hotel && s.onHand < s.reorderPoint).map((s) => s.sku);

  it('counts every product in every hotel, on or before day 0', () => {
    expect(stock).toHaveLength(dataset.hotels.length * dataset.products.length);
    expect(new Set(stock.map((s) => `${s.hotel}/${s.sku}`)).size).toBe(stock.length);
    for (const s of stock) {
      expect(products.has(s.sku)).toBe(true);
      expect(s.lastCountedOn <= day0).toBe(true);
    }
  });

  it('scales the par level with the size of the hotel', () => {
    const bySize = [...dataset.hotels].sort(
      (a, b) => a.floors * a.roomsPerFloor - b.floors * b.roomsPerFloor,
    );
    const par = (hotel: string | undefined) =>
      stock.filter((s) => s.hotel === hotel).reduce((sum, s) => sum + s.parLevel, 0);
    expect(par(bySize.at(-1)?.code)).toBeGreaterThan(par(bySize[0]?.code));
  });

  it('puts exactly the story products below their reorder point at Marc’s hotel (3.2)', () => {
    expect([...below(MARC_HOTEL)].sort()).toEqual([...LOW_STOCK_SKUS].sort());
    const low = stock.filter((s) => s.hotel === MARC_HOTEL && LOW_STOCK_SKUS.includes(s.sku));
    expect(low.some((s) => s.onHand === 0)).toBe(true);
    const lowSuppliers = new Set(LOW_STOCK_SKUS.map((sku) => products.get(sku)?.supplier));
    expect(lowSuppliers.size).toBeGreaterThanOrEqual(2);
  });

  it('leaves at most 2 products below their reorder point in the other hotels', () => {
    for (const hotel of dataset.hotels.filter((h) => h.code !== MARC_HOTEL)) {
      expect(below(hotel.code).length, hotel.code).toBeLessThanOrEqual(2);
    }
  });
});

describe('purchase orders', () => {
  const orders = dataset.purchaseOrders;
  const pending = orders.filter((o) => o.status === 'validated');

  it('has unique ids and lines of products sold by the order’s supplier', () => {
    expect(new Set(orders.map((o) => o.id)).size).toBe(orders.length);
    for (const o of orders) {
      expect(new Set(o.lines.map((l) => l.sku)).size, o.id).toBe(o.lines.length);
      for (const line of o.lines) expect(products.get(line.sku)?.supplier, o.id).toBe(o.supplier);
      expect(o.orderedOn <= day0, o.id).toBe(true);
    }
  });

  it('has delivered orders in every hotel over the last 4 weeks', () => {
    for (const hotel of dataset.hotels) {
      const delivered = orders.filter((o) => o.hotel === hotel.code && o.status === 'delivered');
      expect(delivered.length, hotel.code).toBeGreaterThanOrEqual(4);
      for (const o of delivered) {
        expect(o.orderedOn >= addDays(day0, -28), o.id).toBe(true);
        expect(o.deliveredOn && o.deliveredOn <= day0, o.id).toBeTruthy();
      }
    }
  });

  it('has 4 validated orders awaiting delivery at Marc’s hotel, validated by Marc (3.5)', () => {
    expect(pending).toHaveLength(4);
    expect(new Set(pending.map((o) => o.supplier)).size).toBe(4);
    for (const o of pending) {
      expect(o.hotel).toBe(MARC_HOTEL);
      expect(o.validatedBy).toBe('marc@hotelia.example');
      expect(o.expectedOn >= day0 && o.expectedOn <= addDays(day0, 1), o.id).toBe(true);
    }
    const dairy = pending.find((o) =>
      o.lines.some((l) => products.get(l.sku)?.name.startsWith('Lait')),
    );
    expect(dairy?.lines.some((l) => products.get(l.sku)?.name.startsWith('Beurre'))).toBe(true);
  });

  it('never has a pending order for a product that is below its reorder point', () => {
    const ordered = new Set(pending.flatMap((o) => o.lines.map((l) => l.sku)));
    for (const sku of LOW_STOCK_SKUS) expect(ordered.has(sku), sku).toBe(false);
  });
});
