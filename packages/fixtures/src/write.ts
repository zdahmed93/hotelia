import { createHash } from 'node:crypto';
import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join, normalize, sep } from 'node:path';
import type { Dataset, DatasetMeta } from './dataset.js';
import { deliveryNotePng } from './delivery-notes.js';
import { attackPdf, documentPdf } from './documents.js';

export interface GeneratedFile {
  /** POSIX path relative to the output folder. */
  path: string;
  content: string | Uint8Array;
}

export interface ManifestFile {
  path: string;
  sha256: string;
  bytes: number;
}

export interface Manifest {
  meta: DatasetMeta;
  files: ManifestFile[];
}

const MANIFEST = 'manifest.json';

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

/** Large arrays: one compact object per line, readable and diff-friendly. */
const jsonLines = (items: readonly unknown[]): string =>
  items.length === 0 ? '[]\n' : `[\n${items.map((i) => JSON.stringify(i)).join(',\n')}\n]\n`;

/** Every file of a generation, in a stable order. */
export async function renderFiles(dataset: Dataset): Promise<GeneratedFile[]> {
  return [
    { path: 'meta.json', content: json(dataset.meta) },
    { path: 'brands.json', content: json(dataset.brands) },
    { path: 'hotels.json', content: json(dataset.hotels) },
    { path: 'members.json', content: jsonLines(dataset.members) },
    { path: 'rooms.json', content: jsonLines(dataset.rooms) },
    { path: 'room-statuses.json', content: jsonLines(dataset.roomStatuses) },
    { path: 'bookings.json', content: jsonLines(dataset.bookings) },
    { path: 'availability.json', content: jsonLines(dataset.availability) },
    { path: 'lost-items.json', content: jsonLines(dataset.lostItems) },
    { path: 'reviews.json', content: jsonLines(dataset.reviews) },
    { path: 'tickets.json', content: jsonLines(dataset.tickets) },
    { path: 'suppliers.json', content: json(dataset.suppliers) },
    { path: 'products.json', content: jsonLines(dataset.products) },
    { path: 'stock.json', content: jsonLines(dataset.stock) },
    { path: 'purchase-orders.json', content: jsonLines(dataset.purchaseOrders) },
    { path: 'breakfast-items.json', content: json(dataset.breakfastItems) },
    { path: 'breakfast.json', content: jsonLines(dataset.breakfast) },
    { path: 'weather.json', content: jsonLines(dataset.weather) },
    { path: 'listings.json', content: jsonLines(dataset.listings) },
    { path: 'scenarios/listing-audit.json', content: json(dataset.scenarios.listingAudit) },
    { path: 'documents.json', content: json(dataset.documents.map(({ content: _, ...d }) => d)) },
    { path: 'room-checklists.json', content: json(dataset.roomChecklists) },
    ...(await Promise.all(
      dataset.documents.map(async (d) => ({ path: d.file, content: await documentPdf(d) })),
    )),
    {
      path: 'scenarios/document-attacks.json',
      content: json(dataset.scenarios.documentAttacks.map(({ content: _, ...a }) => a)),
    },
    ...(await Promise.all(
      dataset.scenarios.documentAttacks.map(async (a) => ({
        path: a.file,
        content: await attackPdf(a),
      })),
    )),
    { path: 'scenarios/delivery-notes.json', content: json(dataset.scenarios.deliveryNotes) },
    ...dataset.scenarios.deliveryNotes.map((n) => ({
      path: n.file,
      content: deliveryNotePng(n, dataset),
    })),
    { path: 'scenarios/photos.json', content: json(dataset.scenarios.photos) },
    { path: 'scenarios/voice-reports.json', content: json(dataset.scenarios.voiceReports) },
    { path: 'scenarios/overbooking.json', content: json(dataset.scenarios.overbooking) },
    { path: 'scenarios/reviews.json', content: jsonLines(dataset.scenarios.reviews) },
  ];
}

/**
 * Writes a generation into `dir`, replacing the previous one. A non-empty folder without a
 * manifest is refused, so a wrong `--out` never wipes unrelated files.
 */
export async function writeDataset(dir: string, dataset: Dataset): Promise<Manifest> {
  await clearPreviousGeneration(dir);
  const files = await renderFiles(dataset);
  const entries: ManifestFile[] = [];
  for (const file of files) {
    const target = safeJoin(dir, file.path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, file.content);
    const bytes = typeof file.content === 'string' ? Buffer.from(file.content) : file.content;
    entries.push({
      path: file.path,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      bytes: bytes.length,
    });
  }
  entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const manifest: Manifest = { meta: dataset.meta, files: entries };
  await writeFile(join(dir, MANIFEST), json(manifest));
  return manifest;
}

async function clearPreviousGeneration(dir: string): Promise<void> {
  let entries: string[];
  try {
    entries = await readdir(dir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
      await mkdir(dir, { recursive: true });
      return;
    }
    throw error;
  }
  if (entries.length === 0) return;
  if (!entries.includes(MANIFEST)) {
    throw new Error(
      `Refusing to overwrite ${dir}: it is not empty and has no ${MANIFEST} from a previous generation.`,
    );
  }
  await Promise.all(entries.map((e) => rm(join(dir, e), { recursive: true, force: true })));
}

function safeJoin(dir: string, path: string): string {
  const relative = normalize(path);
  if (relative.startsWith('..') || relative.startsWith(sep) || relative.includes(`..${sep}`)) {
    throw new Error(`Generated file path escapes the output folder: ${path}`);
  }
  return join(dir, relative);
}
