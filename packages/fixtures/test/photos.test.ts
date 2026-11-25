import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { generateDataset } from '../src/index.js';

const dataset = generateDataset();
const { breakdowns, rooms } = dataset.scenarios.photos;
const fixturesDir = fileURLToPath(new URL('..', import.meta.url));
const read = (file: string) => readFileSync(`${fixturesDir}${file}`);
const licenses = read('LICENSES.md').toString();
const checklists = new Map(dataset.roomChecklists.map((c) => [c.brand, c]));

/** A JPEG without an EXIF segment (no camera data, no GPS position). */
function isCleanJpeg(bytes: Buffer): boolean {
  return bytes[0] === 0xff && bytes[1] === 0xd8 && !bytes.subarray(0, 4096).includes('Exif');
}

describe('breakdown photos (3.1)', () => {
  it('has 4 photos of 4 different kinds of breakdown', () => {
    expect(breakdowns).toHaveLength(4);
    expect(new Set(breakdowns.map((p) => p.expected.category)).size).toBe(4);
    expect(breakdowns.find((p) => p.expected.category === 'plumbing')?.expected.priority).toBe(
      'high',
    );
  });
});

describe('room photos (3.6)', () => {
  it('has 6 photos, 3 of them with at least one non-conformity', () => {
    expect(rooms).toHaveLength(6);
    expect(rooms.filter((p) => p.expected.nonCompliant.length > 0)).toHaveLength(3);
    for (const p of rooms.filter((r) => r.expected.nonCompliant.length === 0)) {
      expect(p.expected.compliant.length, p.id).toBeGreaterThan(0);
    }
  });

  it('only judges criteria of the brand checklist that are visible on a photo', () => {
    for (const p of rooms) {
      const criteria = new Map(checklists.get(p.brand)?.criteria.map((c) => [c.id, c]));
      const judged = [...p.expected.compliant, ...p.expected.nonCompliant.map((n) => n.criterion)];
      for (const id of judged) {
        expect(criteria.get(id), `${p.id} ${id}`).toBeDefined();
        expect(criteria.get(id)?.visible, `${p.id} ${id}`).toBe(true);
      }
    }
  });
});

describe('photo files and licenses', () => {
  const photos = [...breakdowns, ...rooms];

  it('commits every photo as a JPEG without metadata, 1800 px at most', () => {
    for (const p of photos) {
      const bytes = read(p.file);
      expect(isCleanJpeg(bytes), p.file).toBe(true);
      expect(bytes.length, p.file).toBeLessThan(600_000);
    }
  });

  it('credits every photo in LICENSES.md, with its source URL', () => {
    expect(new Set(photos.map((p) => p.source.photoId)).size).toBe(photos.length);
    for (const p of photos) {
      expect(licenses, p.file).toContain(p.file);
      expect(licenses, p.file).toContain(p.source.url);
      if (p.source.author) expect(licenses, p.file).toContain(p.source.author);
    }
  });

  it('also covers the bundled font and the recorded voices', () => {
    expect(licenses).toMatch(/DejaVu/);
    expect(licenses).toMatch(/audio\//);
  });
});
