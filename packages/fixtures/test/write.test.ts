import { mkdtemp, readFile, readdir, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { generateDataset, writeDataset, type Manifest } from '../src/index.js';

const dirs: string[] = [];
async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'hotelia-fixtures-'));
  dirs.push(dir);
  return dir;
}
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

/** Real brands of existing hotel groups: never in the fictional data (CLAUDE.md). */
const REAL_BRANDS =
  /\b(accor|ibis|novotel|mercure|sofitel|pullman|fairmont|raffles|mgallery|swiss[oô]tel|m[oö]venpick|adagio|mama shelter|marriott|hilton|hyatt|ihg|radisson|b&b hotels|louvre hotels|campanile|kyriad)\b/i;

describe('writeDataset', () => {
  it('is deterministic: two runs write byte-identical files', async () => {
    const [a, b] = [await tempDir(), await tempDir()];
    const first = await writeDataset(a, generateDataset());
    const second = await writeDataset(b, generateDataset());
    expect(first.files.length).toBeGreaterThan(0);
    expect(second).toEqual(first);
    for (const file of first.files) {
      const [x, y] = await Promise.all([
        readFile(join(a, file.path)),
        readFile(join(b, file.path)),
      ]);
      expect(x.equals(y)).toBe(true);
    }
  });

  it('writes a manifest that lists every file with its sha256 and size', async () => {
    const dir = await tempDir();
    const manifest = await writeDataset(dir, generateDataset());
    const onDisk = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8')) as Manifest;
    expect(onDisk).toEqual(manifest);
    const paths = manifest.files.map((f) => f.path);
    expect(paths).toEqual([...paths].sort());
    expect(paths).toEqual(expect.arrayContaining(['meta.json', 'brands.json', 'hotels.json']));
    for (const file of manifest.files) {
      expect(file.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(file.bytes).toBe((await readFile(join(dir, file.path))).length);
    }
  });

  it('replaces a previous generation, without leftovers', async () => {
    const dir = await tempDir();
    await writeDataset(dir, generateDataset());
    await writeFile(join(dir, 'stale.json'), '{}');
    await writeDataset(dir, generateDataset());
    expect(await readdir(dir)).not.toContain('stale.json');
  });

  it('refuses to wipe a non-empty folder that is not a previous generation', async () => {
    const dir = await tempDir();
    await mkdir(join(dir, 'src'));
    await writeFile(join(dir, 'src', 'important.ts'), 'export {};');
    await expect(writeDataset(dir, generateDataset())).rejects.toThrow(/manifest\.json/);
    expect(await readdir(join(dir, 'src'))).toEqual(['important.ts']);
  });

  it('never mentions a real hotel brand', async () => {
    const dir = await tempDir();
    const manifest = await writeDataset(dir, generateDataset());
    for (const file of manifest.files.filter((f) => f.path.endsWith('.json'))) {
      const text = await readFile(join(dir, file.path), 'utf8');
      expect(text, file.path).not.toMatch(REAL_BRANDS);
    }
  });
});
