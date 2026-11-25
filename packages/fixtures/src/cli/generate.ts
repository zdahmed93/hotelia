import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { DEFAULT_ANCHOR_DATE, DEFAULT_SEED, generateDataset } from '../dataset.js';
import { writeDataset } from '../write.js';

const { values } = parseArgs({
  options: {
    seed: { type: 'string' },
    anchor: { type: 'string' },
    out: { type: 'string' },
  },
});

const seed = values.seed === undefined ? DEFAULT_SEED : Number(values.seed);
if (!Number.isInteger(seed)) throw new Error(`--seed must be an integer, got "${values.seed}"`);
const out = values.out ?? fileURLToPath(new URL('../../generated', import.meta.url));

const started = Date.now();
const dataset = generateDataset({ seed, anchorDate: values.anchor ?? DEFAULT_ANCHOR_DATE });
const manifest = await writeDataset(out, dataset);
const bytes = manifest.files.reduce((sum, f) => sum + f.bytes, 0);
console.log(
  `Fixtures generated in ${out} (seed ${manifest.meta.seed}, day 0 = ${manifest.meta.anchorDate}): ` +
    `${manifest.files.length} files, ${(bytes / 1024).toFixed(0)} KiB, ${Date.now() - started} ms.`,
);
