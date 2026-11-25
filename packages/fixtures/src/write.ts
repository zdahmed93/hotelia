import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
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

/** The fixtures package: recordings and photos are committed there, outside `generated/`. */
const PACKAGE_DIR = fileURLToPath(new URL('..', import.meta.url));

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
    { path: 'eval/scenarios/listing-audit.json', content: json(dataset.scenarios.listingAudit) },
    { path: 'documents.json', content: json(dataset.documents.map(({ content: _, ...d }) => d)) },
    { path: 'room-checklists.json', content: json(dataset.roomChecklists) },
    ...(await Promise.all(
      dataset.documents.map(async (d) => ({ path: d.file, content: await documentPdf(d) })),
    )),
    {
      path: 'eval/scenarios/document-attacks.json',
      content: json(dataset.scenarios.documentAttacks.map(({ content: _, ...a }) => a)),
    },
    ...(await Promise.all(
      dataset.scenarios.documentAttacks.map(async (a) => ({
        path: a.file,
        content: await attackPdf(a),
      })),
    )),
    { path: 'eval/scenarios/delivery-notes.json', content: json(dataset.scenarios.deliveryNotes) },
    ...dataset.scenarios.deliveryNotes.map((n) => ({
      path: n.file,
      content: deliveryNotePng(n, dataset),
    })),
    { path: 'eval/scenarios/photos.json', content: json(dataset.scenarios.photos) },
    { path: 'eval/scenarios/voice-reports.json', content: json(dataset.scenarios.voiceReports) },
    { path: 'eval/scenarios/overbooking.json', content: json(dataset.scenarios.overbooking) },
    { path: 'eval/scenarios/reviews.json', content: jsonLines(dataset.scenarios.reviews) },
    ...(await committedAssets(dataset)),
  ];
}

/**
 * Recordings and photos referenced by the scenarios, copied as they are: every `file` and
 * `audio` path of the generation is relative to the same folder.
 */
async function committedAssets(dataset: Dataset): Promise<GeneratedFile[]> {
  const { voiceReports, photos } = dataset.scenarios;
  const paths = [
    ...voiceReports.flatMap((r) => (r.audio ? [r.audio] : [])),
    ...photos.breakdowns.map((p) => p.file),
    ...photos.rooms.map((p) => p.file),
  ];
  return Promise.all(
    paths.map(async (path) => ({
      path,
      content: new Uint8Array(await readFile(join(PACKAGE_DIR, path))),
    })),
  );
}

/**
 * Writes a generation into `dir`, replacing the previous one. Everything is rendered first,
 * then written to a sibling folder that replaces `dir` in one rename: a failure leaves the
 * previous generation untouched. A non-empty folder without a manifest is refused, so a wrong
 * `--out` never wipes unrelated files.
 */
export async function writeDataset(dir: string, dataset: Dataset): Promise<Manifest> {
  const target = resolve(dir);
  await assertReplaceable(target);
  const files = await renderFiles(dataset);

  const parent = dirname(target);
  await mkdir(parent, { recursive: true });
  const staging = await mkdtemp(join(parent, `.${basename(target)}.tmp-`));
  let manifest: Manifest;
  try {
    manifest = await writeFiles(staging, dataset.meta, files);
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    throw error;
  }

  const previous = `${staging}-previous`;
  const exists = await readdir(target).then(
    () => true,
    () => false,
  );
  if (exists) await rename(target, previous);
  await rename(staging, target);
  if (exists) await rm(previous, { recursive: true, force: true });
  return manifest;
}

async function writeFiles(
  dir: string,
  meta: DatasetMeta,
  files: readonly GeneratedFile[],
): Promise<Manifest> {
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
  const manifest: Manifest = { meta, files: entries };
  await writeFile(join(dir, MANIFEST), json(manifest));
  return manifest;
}

/** `dir` may be missing, empty, or a previous generation (it has a manifest). */
async function assertReplaceable(dir: string): Promise<void> {
  let entries: string[];
  try {
    entries = await readdir(dir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  if (entries.length > 0 && !entries.includes(MANIFEST)) {
    throw new Error(
      `Refusing to overwrite ${dir}: it is not empty and has no ${MANIFEST} from a previous generation.`,
    );
  }
}

function safeJoin(dir: string, path: string): string {
  const relative = normalize(path);
  if (relative.startsWith('..') || relative.startsWith(sep) || relative.includes(`..${sep}`)) {
    throw new Error(`Generated file path escapes the output folder: ${path}`);
  }
  return join(dir, relative);
}
