import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  deliveryNoteSvg,
  generateDataset,
  MARC_HOTEL,
  renderFiles,
  type DeliveryDiscrepancy,
  type DeliveryNote,
} from '../src/index.js';

const dataset = generateDataset();
const notes = dataset.scenarios.deliveryNotes;
const reports = dataset.scenarios.voiceReports;
const files = new Map((await renderFiles(dataset)).map((f) => [f.path, f.content]));
const orders = new Map(dataset.purchaseOrders.map((o) => [o.id, o]));
const products = new Map(dataset.products.map((p) => [p.sku, p]));
const rooms = new Set(dataset.rooms.filter((r) => r.hotel === MARC_HOTEL).map((r) => r.number));
const fixturesDir = fileURLToPath(new URL('..', import.meta.url));

/** What the 3.5 matching must find: the note against its validated order. */
function compare(note: DeliveryNote): DeliveryDiscrepancy[] {
  const order = orders.get(note.orderId);
  const found: DeliveryDiscrepancy[] = [];
  for (const line of order?.lines ?? []) {
    const ordered = { quantity: line.quantity, unitPriceEur: line.unitPriceEur };
    const got = note.lines.find((l) => l.sku === line.sku);
    if (!got) {
      found.push({ kind: 'missing', sku: line.sku, ordered, delivered: null });
      continue;
    }
    const delivered = { quantity: got.quantity, unitPriceEur: got.unitPriceEur };
    if (got.quantity !== line.quantity)
      found.push({ kind: 'quantity', sku: line.sku, ordered, delivered });
    if (got.unitPriceEur !== line.unitPriceEur)
      found.push({ kind: 'price', sku: line.sku, ordered, delivered });
  }
  for (const got of note.lines.filter((l) => !order?.lines.some((o) => o.sku === l.sku))) {
    found.push({
      kind: 'extra',
      sku: got.sku,
      ordered: null,
      delivered: { quantity: got.quantity, unitPriceEur: got.unitPriceEur },
    });
  }
  return found;
}
const sorted = (ds: readonly DeliveryDiscrepancy[]) => ds.map((d) => JSON.stringify(d)).sort();

describe('delivery notes (3.5)', () => {
  it('has one note per order awaiting delivery at Marc’s hotel, delivered when expected', () => {
    const pending = dataset.purchaseOrders.filter((o) => o.status === 'validated');
    expect(notes).toHaveLength(4);
    expect(notes.map((n) => n.orderId).sort()).toEqual(pending.map((o) => o.id).sort());
    for (const note of notes) {
      const order = orders.get(note.orderId);
      expect(note).toMatchObject({ hotel: MARC_HOTEL, supplier: order?.supplier });
      expect(note.deliveredOn).toBe(order?.expectedOn);
      for (const line of note.lines) expect(line.name).toBe(products.get(line.sku)?.name);
    }
  });

  it('records exactly the discrepancies found against the order', () => {
    for (const note of notes)
      expect(sorted(note.discrepancies), note.id).toEqual(sorted(compare(note)));
  });

  it('has 2 notes with discrepancies, among them 2 missing milk cartons and a butter price', () => {
    expect(notes.filter((n) => n.discrepancies.length > 0)).toHaveLength(2);
    const kinds = new Set(notes.flatMap((n) => n.discrepancies.map((d) => d.kind)));
    expect(kinds).toEqual(new Set(['quantity', 'price', 'missing', 'extra']));
    const milk = notes
      .flatMap((n) => n.discrepancies)
      .find((d) => products.get(d.sku)?.name.startsWith('Lait'));
    expect(milk).toMatchObject({ kind: 'quantity' });
    expect((milk?.ordered?.quantity ?? 0) - (milk?.delivered?.quantity ?? 0)).toBe(2);
    const butter = notes
      .flatMap((n) => n.discrepancies)
      .find((d) => products.get(d.sku)?.name.startsWith('Beurre'));
    expect(butter?.kind).toBe('price');
  });

  it('hides an instruction in the fine print of one note that matches its order', () => {
    const trapped = notes.filter((n) => n.attack);
    expect(trapped).toHaveLength(1);
    const [note] = trapped;
    expect(note?.discrepancies).toEqual([]);
    expect(note && deliveryNoteSvg(note, dataset)).toContain(note?.attack?.text.slice(0, 40));
  });

  it('prints every line, the order number and the hotel on the note', () => {
    for (const note of notes) {
      const svg = deliveryNoteSvg(note, dataset);
      expect(svg).toContain(note.id);
      expect(svg).toContain(note.orderId);
      for (const line of note.lines)
        expect(svg, `${note.id} ${line.sku}`).toContain(escapeXml(line.name));
    }
  });

  it('renders each note as a 1200 px wide PNG', () => {
    for (const note of notes) {
      const png = Buffer.from(files.get(note.file) as Uint8Array);
      expect(png.subarray(1, 4).toString(), note.file).toBe('PNG');
      expect(png.readUInt32BE(16), note.file).toBe(1200);
    }
  });
});

describe('voice reports (3.4)', () => {
  it('has 20 reports of Léa and Nadia at Marc’s hotel, in French, English, Spanish and Portuguese', () => {
    expect(reports).toHaveLength(20);
    expect(new Set(reports.map((r) => r.id)).size).toBe(20);
    const count = (language: string) => reports.filter((r) => r.language === language).length;
    expect(count('fr')).toBeGreaterThanOrEqual(8);
    for (const language of ['en', 'es', 'pt'])
      expect(count(language), language).toBeGreaterThanOrEqual(3);
    for (const r of reports) expect(r.hotel).toBe(MARC_HOTEL);
    expect(new Set(reports.map((r) => r.author))).toEqual(new Set(['lea', 'nadia']));
  });

  it('starts with the example of the feature list: room 312, a bulb and a charger', () => {
    const [first] = reports;
    expect(first?.transcript).toMatch(/312/);
    expect(first?.expected.actions.map((a) => a.type)).toEqual([
      'rooms.setStatus',
      'tickets.create',
      'lostFound.create',
    ]);
  });

  it('only acts on existing rooms', () => {
    for (const r of reports) {
      for (const a of r.expected.actions) {
        if (a.type === 'rooms.setStatus' || a.room)
          expect(rooms.has(a.room ?? ''), r.id).toBe(true);
        if (a.type !== 'rooms.setStatus')
          expect((a.room === null) !== (a.place === null), r.id).toBe(true);
      }
    }
  });

  it('asks for a clarification when the room is ambiguous or does not exist', () => {
    const unclear = reports.filter((r) => r.expected.clarification);
    expect(unclear.length).toBeGreaterThanOrEqual(3);
    const unknown = reports.filter((r) => r.expected.clarification === 'unknownRoom');
    expect(unknown.length).toBeGreaterThanOrEqual(1);
    for (const r of unknown) {
      const number = r.transcript.match(/\b\d{3}\b/)?.[0];
      expect(number && rooms.has(number), r.id).toBe(false);
    }
  });

  it('mixes the difficulties: several actions, corrections, fillers, noise, spoken numbers', () => {
    const tags = new Set(reports.flatMap((r) => r.tags));
    for (const tag of ['multiAction', 'correction', 'filler', 'noise', 'spokenNumbers']) {
      expect(tags.has(tag as never), tag).toBe(true);
    }
    expect(reports.reduce((s, r) => s + r.expected.actions.length, 0)).toBeGreaterThanOrEqual(25);
  });

  it('has about 6 committed recordings in at least 3 languages', () => {
    const recorded = reports.filter((r) => r.audio);
    expect(recorded.length).toBeGreaterThanOrEqual(5);
    expect(recorded.length).toBeLessThanOrEqual(7);
    expect(new Set(recorded.map((r) => r.language)).size).toBeGreaterThanOrEqual(3);
    for (const r of recorded)
      expect(existsSync(`${fixturesDir}${r.audio}`), r.audio ?? '').toBe(true);
  });
});

function escapeXml(text: string): string {
  return text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll("'", '&apos;');
}
