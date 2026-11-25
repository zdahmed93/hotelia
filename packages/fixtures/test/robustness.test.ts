import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import * as catalog from '../src/catalog.js';
import {
  BRANDS,
  generateDataset,
  HOTELS,
  OWNER_PORTFOLIO,
  renderFiles,
  writeDataset,
  type Dataset,
} from '../src/index.js';
import { spokenText } from '../src/voice-reports.js';

const fixturesDir = fileURLToPath(new URL('..', import.meta.url));
const dataset = generateDataset();
const sha256 = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })));
});

describe('atomic generation', () => {
  it('keeps the previous generation intact when rendering fails, without leftovers', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'hotelia-atomic-'));
    dirs.push(parent);
    const out = join(parent, 'generated');
    const before = await writeDataset(out, dataset);

    // A page far too long for one PDF page: the renderer refuses it.
    const [first, ...others] = dataset.documents;
    if (!first) throw new Error('no document');
    const broken: Dataset = {
      ...dataset,
      documents: [
        {
          ...first,
          content: [
            { heading: 'Trop long', paragraphs: Array(80).fill('Texte très long. '.repeat(20)) },
          ],
          pages: 1,
        },
        ...others,
      ],
    };
    await expect(writeDataset(out, broken)).rejects.toThrow(/overflow/);

    expect(JSON.parse(await readFile(join(out, 'manifest.json'), 'utf8'))).toEqual(before);
    expect(await readdir(parent)).toEqual(['generated']);
  });
});

describe('one base for every file path', () => {
  it('copies the recordings and the photos into the generation, byte for byte', async () => {
    const files = new Map((await renderFiles(dataset)).map((f) => [f.path, f.content]));
    const { voiceReports, photos } = dataset.scenarios;
    const paths = [
      ...voiceReports.flatMap((r) => (r.audio ? [r.audio] : [])),
      ...photos.breakdowns.map((p) => p.file),
      ...photos.rooms.map((p) => p.file),
    ];
    expect(paths.length).toBe(16);
    for (const path of paths) {
      const copied = files.get(path);
      expect(copied, path).toBeDefined();
      expect(sha256(copied ?? ''), path).toBe(sha256(readFileSync(join(fixturesDir, path))));
    }
  });
});

describe('recordings', () => {
  it('records in audio/manifest.json the text each recording reads, still up to date', () => {
    const manifest = JSON.parse(readFileSync(join(fixturesDir, 'audio/manifest.json'), 'utf8')) as {
      file: string;
      textSha256: string;
    }[];
    const recorded = dataset.scenarios.voiceReports.filter((r) => r.audio);
    expect(manifest.map((m) => m.file).sort()).toEqual(recorded.map((r) => r.audio).sort());
    for (const r of recorded) {
      const entry = manifest.find((m) => m.file === r.audio);
      expect(entry?.textSha256, `${r.id}: run pnpm fixtures:audio`).toBe(
        sha256(spokenText(r.transcript)),
      );
    }
  });
});

describe('light catalogue entry point (seed and API)', () => {
  it('exposes the brands, the hotels and Sophie’s portfolio', () => {
    expect(catalog.BRANDS).toBe(BRANDS);
    expect(catalog.HOTELS).toBe(HOTELS);
    expect(catalog.OWNER_PORTFOLIO).toBe(OWNER_PORTFOLIO);
  });

  it('loads no generator, renderer or faker: only local data, @hotelia/shared and zod', () => {
    const packages = new Set<string>();
    const seen = new Set<string>();
    const visit = (file: string) => {
      if (seen.has(file)) return;
      seen.add(file);
      const source = readFileSync(file, 'utf8');
      for (const [, spec] of source.matchAll(
        /^(?:import|export)(?!\s+type\b)[^'"]*from\s+'([^']+)'/gm,
      )) {
        if (!spec) continue;
        if (spec.startsWith('.')) visit(resolve(dirname(file), spec.replace(/\.js$/, '.ts')));
        else packages.add(spec);
      }
    };
    visit(join(fixturesDir, 'src/catalog.ts'));
    expect([...packages].filter((p) => !['@hotelia/shared', 'zod'].includes(p))).toEqual([]);
    expect(existsSync(join(fixturesDir, 'src/catalog.ts'))).toBe(true);
  });

  it('is exported as @hotelia/fixtures/catalog and used by the database seed', () => {
    const pkg = JSON.parse(readFileSync(join(fixturesDir, 'package.json'), 'utf8')) as {
      exports: Record<string, string>;
    };
    expect(pkg.exports['./catalog']).toBe('./src/catalog.ts');
    const seed = readFileSync(join(fixturesDir, '../db/src/seed.ts'), 'utf8');
    expect(seed).toMatch(/from '@hotelia\/fixtures\/catalog'/);
    expect(seed).not.toMatch(/from '@hotelia\/fixtures'/);
  });
});
