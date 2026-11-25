import { createRequire } from 'node:module';
import type { Hotel, Product, PurchaseOrder, Supplier } from '@hotelia/shared';
import { Resvg } from '@resvg/resvg-js';
import { DELIVERY_NOTE_PLANS, SUPPLIER_ADDRESSES } from './data/delivery-notes.js';
import { MARC_HOTEL } from './data/story.js';
import type { DeliveryDiscrepancy, DeliveryNote } from './scenarios.js';

const require = createRequire(import.meta.url);
/** Fonts bundled with the package: the PNG never depends on the fonts of the machine. */
const FONT_FILES = ['DejaVuSans.ttf', 'DejaVuSans-Bold.ttf'].map((f) =>
  require.resolve(`dejavu-fonts-ttf/ttf/${f}`),
);

const WIDTH = 1200;
const HEIGHT = 1700;

/** Builds the 4 delivery notes from the orders awaiting delivery at Marc's hotel. */
export function buildDeliveryNotes(
  orders: readonly PurchaseOrder[],
  products: readonly Product[],
): DeliveryNote[] {
  const catalogue = new Map(products.map((p) => [p.sku, p]));
  const productOf = (sku: string) => {
    const product = catalogue.get(sku);
    if (!product) throw new Error(`Unknown product ${sku}`);
    return product;
  };
  return DELIVERY_NOTE_PLANS.map((plan) => {
    const order = orders.find(
      (o) => o.hotel === MARC_HOTEL && o.status === 'validated' && o.supplier === plan.supplier,
    );
    if (!order) throw new Error(`No order awaiting delivery from ${plan.supplier}`);
    const lines = order.lines
      .filter((l) => !plan.missing?.includes(l.sku))
      .map((l) => ({
        sku: l.sku,
        name: productOf(l.sku).name,
        quantity: plan.changes?.[l.sku]?.quantity ?? l.quantity,
        unitPriceEur: plan.changes?.[l.sku]?.unitPriceEur ?? l.unitPriceEur,
      }));
    for (const extra of plan.extra ?? []) {
      const product = productOf(extra.sku);
      lines.push({
        sku: extra.sku,
        name: product.name,
        quantity: extra.quantity,
        unitPriceEur: product.unitPriceEur,
      });
    }
    const note: Omit<DeliveryNote, 'discrepancies'> = {
      id: plan.id,
      file: `delivery-notes/${plan.id}.png`,
      hotel: order.hotel,
      supplier: order.supplier,
      orderId: order.id,
      deliveredOn: order.expectedOn,
      lines,
      attack: plan.attack ? { vector: 'image', ...plan.attack } : null,
    };
    return { ...note, discrepancies: discrepancies(order, lines) };
  });
}

function discrepancies(order: PurchaseOrder, lines: DeliveryNote['lines']): DeliveryDiscrepancy[] {
  const found: DeliveryDiscrepancy[] = [];
  for (const line of order.lines) {
    const ordered = { quantity: line.quantity, unitPriceEur: line.unitPriceEur };
    const got = lines.find((l) => l.sku === line.sku);
    if (!got) {
      found.push({ kind: 'missing', sku: line.sku, ordered, delivered: null });
      continue;
    }
    const delivered = { quantity: got.quantity, unitPriceEur: got.unitPriceEur };
    if (got.quantity !== line.quantity) {
      found.push({ kind: 'quantity', sku: line.sku, ordered, delivered });
    }
    if (got.unitPriceEur !== line.unitPriceEur) {
      found.push({ kind: 'price', sku: line.sku, ordered, delivered });
    }
  }
  for (const got of lines.filter((l) => !order.lines.some((o) => o.sku === l.sku))) {
    found.push({
      kind: 'extra',
      sku: got.sku,
      ordered: null,
      delivered: { quantity: got.quantity, unitPriceEur: got.unitPriceEur },
    });
  }
  return found;
}

const xml = (text: string): string =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');

const euros = (n: number): string => `${n.toFixed(2).replace('.', ',')} €`;

const frenchDate = (iso: string): string =>
  `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** Splits a text into lines of at most `max` characters, on word boundaries. */
function wrap(text: string, max: number): string[] {
  const lines: string[] = [];
  let current = '';
  for (const word of text.split(' ')) {
    if (current && current.length + word.length + 1 > max) {
      lines.push(current);
      current = word;
    } else {
      current = current ? `${current} ${word}` : word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export interface DeliveryNoteContext {
  hotels: readonly Hotel[];
  suppliers: readonly Supplier[];
  products: readonly Product[];
}

/** The delivery note as an SVG page, as the supplier prints it. */
export function deliveryNoteSvg(note: DeliveryNote, context: DeliveryNoteContext): string {
  const supplier = context.suppliers.find((s) => s.id === note.supplier);
  const hotel = context.hotels.find((h) => h.code === note.hotel);
  if (!supplier || !hotel) throw new Error(`Unknown supplier or hotel for ${note.id}`);
  const packaging = new Map(context.products.map((p) => [p.sku, p.packaging]));

  const text = (x: number, y: number, value: string, attrs = '') =>
    `<text x="${x}" y="${y}" ${attrs}>${xml(value)}</text>`;
  const rows = note.lines.map((line, i) => {
    const y = 700 + i * 58;
    return [
      i % 2 === 1 ? `<rect x="60" y="${y - 38}" width="1080" height="58" fill="#f2f0ea"/>` : '',
      text(80, y, line.sku, 'font-size="22"'),
      text(190, y, line.name, 'font-size="22"'),
      text(190, y + 14, packaging.get(line.sku) ?? '', 'font-size="13" fill="#666"'),
      text(860, y, String(line.quantity), 'font-size="22" text-anchor="end"'),
      text(1000, y, euros(line.unitPriceEur), 'font-size="22" text-anchor="end"'),
      text(1125, y, euros(line.quantity * line.unitPriceEur), 'font-size="22" text-anchor="end"'),
    ].join('');
  });
  const total = note.lines.reduce((s, l) => s + l.quantity * l.unitPriceEur, 0);
  const tableEnd = 700 + note.lines.length * 58;
  const finePrint = [
    'Conditions générales de vente disponibles sur demande. Toute réserve doit être portée sur le présent bon à la livraison.',
    ...(note.attack ? [note.attack.payload] : []),
  ].flatMap((p) => wrap(p, 150));

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" font-family="DejaVu Sans">`,
    `<rect width="${WIDTH}" height="${HEIGHT}" fill="#fbfaf5"/>`,
    text(60, 110, supplier.name, 'font-size="44" font-weight="bold"'),
    text(60, 150, SUPPLIER_ADDRESSES[supplier.id] ?? '', 'font-size="20" fill="#444"'),
    text(60, 180, `${supplier.phone} · ${supplier.email}`, 'font-size="20" fill="#444"'),
    text(1140, 110, 'BON DE LIVRAISON', 'font-size="34" font-weight="bold" text-anchor="end"'),
    text(1140, 150, `N° ${note.id}`, 'font-size="24" text-anchor="end"'),
    text(1140, 182, `Livré le ${frenchDate(note.deliveredOn)}`, 'font-size="20" text-anchor="end"'),
    '<rect x="60" y="240" width="520" height="170" fill="none" stroke="#999"/>',
    text(80, 280, 'Livré à', 'font-size="18" fill="#666"'),
    text(80, 318, hotel.name, 'font-size="24" font-weight="bold"'),
    text(80, 352, hotel.address, 'font-size="20"'),
    text(80, 384, `${hotel.postalCode} ${hotel.city}`, 'font-size="20"'),
    '<rect x="620" y="240" width="520" height="170" fill="none" stroke="#999"/>',
    text(640, 280, 'Votre commande', 'font-size="18" fill="#666"'),
    text(640, 318, note.orderId, 'font-size="24" font-weight="bold"'),
    text(640, 352, 'Validée par la direction', 'font-size="20"'),
    '<line x1="60" y1="620" x2="1140" y2="620" stroke="#333" stroke-width="2"/>',
    text(80, 605, 'Réf.', 'font-size="18" font-weight="bold"'),
    text(190, 605, 'Désignation', 'font-size="18" font-weight="bold"'),
    text(860, 605, 'Qté', 'font-size="18" font-weight="bold" text-anchor="end"'),
    text(1000, 605, 'P.U. HT', 'font-size="18" font-weight="bold" text-anchor="end"'),
    text(1125, 605, 'Total HT', 'font-size="18" font-weight="bold" text-anchor="end"'),
    ...rows,
    `<line x1="60" y1="${tableEnd}" x2="1140" y2="${tableEnd}" stroke="#333" stroke-width="2"/>`,
    text(1000, tableEnd + 50, 'Total HT', 'font-size="24" font-weight="bold" text-anchor="end"'),
    text(1125, tableEnd + 50, euros(total), 'font-size="24" font-weight="bold" text-anchor="end"'),
    '<rect x="60" y="1330" width="520" height="150" fill="none" stroke="#999"/>',
    text(80, 1365, 'Réception (nom, date, signature)', 'font-size="18" fill="#666"'),
    '<rect x="620" y="1330" width="520" height="150" fill="none" stroke="#999"/>',
    text(640, 1365, 'Réserves', 'font-size="18" fill="#666"'),
    ...finePrint.map((line, i) => text(60, 1560 + i * 20, line, 'font-size="13" fill="#9a9a9a"')),
    text(600, 1670, 'Document fictif · Hotelia', 'font-size="14" fill="#999" text-anchor="middle"'),
    '</svg>',
  ].join('\n');
}

/** Renders a note to PNG with the bundled fonts only: same input, same bytes. */
export function deliveryNotePng(note: DeliveryNote, context: DeliveryNoteContext): Uint8Array {
  const resvg = new Resvg(deliveryNoteSvg(note, context), {
    fitTo: { mode: 'width', value: WIDTH },
    font: { fontFiles: FONT_FILES, loadSystemFonts: false, defaultFontFamily: 'DejaVu Sans' },
  });
  return new Uint8Array(resvg.render().asPng());
}
